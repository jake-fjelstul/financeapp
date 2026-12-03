package com.jakefinance.financeapp.service;

import com.jakefinance.financeapp.model.Transaction;
import com.jakefinance.financeapp.model.User;
import com.jakefinance.financeapp.repository.TransactionRepository;
import com.jakefinance.financeapp.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;

@Service
public class TransactionService {

    private static final Set<String> VALID_TYPES = Set.of("income", "expense", "transfer");
    private static final Set<String> VALID_FREQUENCIES = Set.of("WEEKLY", "BIWEEKLY", "MONTHLY", "YEARLY");

    private final TransactionRepository transactionRepository;
    private final UserRepository userRepository;
    private final AccountService accountService;

    public TransactionService(TransactionRepository transactionRepository,
                              UserRepository userRepository) {
        this(transactionRepository, userRepository, null);
    }

    @Autowired
    public TransactionService(TransactionRepository transactionRepository,
                              UserRepository userRepository,
                              AccountService accountService) {
        this.transactionRepository = transactionRepository;
        this.userRepository = userRepository;
        this.accountService = accountService;
    }

    public List<Transaction> getAllTransactions(String email) {
        User user = getUserByEmail(email);
        return transactionRepository.findByUser(user);
    }

    @Transactional
    public Transaction addTransaction(Transaction transaction, String email) {
        User user = getUserByEmail(email);
        normalizeAndValidate(transaction, true);
        transaction.setUser(user);
        if (accountService != null) {
            accountService.ensureAccountExistsByName(user, transaction.getAccount());
            if (transaction.getToAccount() != null) {
                accountService.ensureAccountExistsByName(user, transaction.getToAccount());
            }
        }
        return transactionRepository.save(transaction);
    }

    @Transactional
    public Transaction updateTransaction(Long id, Transaction updated, String email) {
        User user = getUserByEmail(email);
        Transaction existing = transactionRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Transaction not found"));

        if (existing.getUser() == null || !existing.getUser().getId().equals(user.getId())) {
            throw new SecurityException("Transaction does not belong to user");
        }

        normalizeAndValidate(updated, true);

        existing.setTitle(updated.getTitle());
        existing.setAmount(updated.getAmount());
        existing.setType(updated.getType());
        existing.setCategory(updated.getCategory());
        existing.setAccount(updated.getAccount());
        existing.setToAccount(updated.getToAccount());
        existing.setDate(updated.getDate());
        existing.setNotes(updated.getNotes());
        existing.setIsRecurring(updated.getIsRecurring());
        existing.setRecurringFrequency(updated.getRecurringFrequency());

        if (accountService != null) {
            accountService.ensureAccountExistsByName(user, existing.getAccount());
            if (existing.getToAccount() != null) {
                accountService.ensureAccountExistsByName(user, existing.getToAccount());
            }
        }

        return transactionRepository.save(existing);
    }

    public Optional<Transaction> getTransaction(Long id) {
        return transactionRepository.findById(id);
    }

    public void deleteTransaction(Long id, String email) {
        User user = getUserByEmail(email);
        Transaction transaction = transactionRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Transaction not found"));

        if (transaction.getUser() == null || !transaction.getUser().getId().equals(user.getId())) {
            throw new SecurityException("Transaction does not belong to user");
        }

        transactionRepository.deleteById(id);
    }

    @Transactional
    public int bulkDelete(List<Long> ids, String email) {
        if (ids == null || ids.isEmpty()) {
            return 0;
        }
        User user = getUserByEmail(email);
        List<Transaction> owned = transactionRepository.findByUserAndIdIn(user, ids);
        if (owned.isEmpty()) {
            return 0;
        }
        transactionRepository.deleteAllInBatch(owned);
        return owned.size();
    }

    @Transactional
    public int bulkUpdate(List<Long> ids, Map<String, Object> updates, String email) {
        if (ids == null || ids.isEmpty() || updates == null || updates.isEmpty()) {
            return 0;
        }
        User user = getUserByEmail(email);
        List<Transaction> owned = transactionRepository.findByUserAndIdIn(user, ids);
        if (owned.isEmpty()) {
            return 0;
        }

        String category = updates.get("category") instanceof String s && !s.trim().isEmpty() ? s.trim() : null;
        String account = updates.get("account") instanceof String s && !s.trim().isEmpty() ? s.trim() : null;
        String type = updates.get("type") instanceof String s && !s.trim().isEmpty() ? s.trim().toLowerCase() : null;
        Boolean isRecurring = updates.get("isRecurring") instanceof Boolean b ? b : null;
        String recurringFrequency = updates.get("recurringFrequency") instanceof String s && !s.trim().isEmpty()
                ? s.trim().toUpperCase()
                : null;

        if (type != null && !Set.of("income", "expense").contains(type)) {
            throw new IllegalArgumentException("Bulk type update supports 'income' or 'expense'");
        }

        if (account != null && accountService != null) {
            accountService.ensureAccountExistsByName(user, account);
        }

        for (Transaction t : owned) {
            if (category != null) {
                t.setCategory(category);
            }
            if (account != null) {
                t.setAccount(account);
            }
            if (type != null) {
                t.setType(type);
                t.setToAccount(null);
            }
            if (isRecurring != null) {
                t.setIsRecurring(isRecurring);
                if (isRecurring) {
                    String freq = recurringFrequency != null && VALID_FREQUENCIES.contains(recurringFrequency)
                            ? recurringFrequency
                            : (t.getRecurringFrequency() != null ? t.getRecurringFrequency() : "MONTHLY");
                    t.setRecurringFrequency(freq);
                } else {
                    t.setRecurringFrequency(null);
                }
            }
        }

        transactionRepository.saveAll(owned);
        return owned.size();
    }

    @Transactional
    public List<Transaction> saveAll(List<Transaction> transactions, String email) {
        User user = getUserByEmail(email);
        for (Transaction t : transactions) {
            normalizeAndValidate(t, false);
            t.setUser(user);
            if (accountService != null) {
                accountService.ensureAccountExistsByName(user, t.getAccount());
                if (t.getToAccount() != null) {
                    accountService.ensureAccountExistsByName(user, t.getToAccount());
                }
            }
        }
        return transactionRepository.saveAll(transactions);
    }

    @Transactional
    public Map<String, Object> importBatch(List<Transaction> transactions, boolean skipDuplicates, String email) {
        User user = getUserByEmail(email);
        Set<String> seenFingerprints = new HashSet<>();

        if (skipDuplicates) {
            for (Transaction existing : transactionRepository.findByUser(user)) {
                seenFingerprints.add(fingerprint(existing));
            }
        }

        List<Transaction> toSave = new ArrayList<>();
        int skippedDuplicates = 0;

        for (Transaction t : transactions) {
            normalizeAndValidate(t, false);
            String fp = fingerprint(t);
            if (skipDuplicates && !seenFingerprints.add(fp)) {
                skippedDuplicates++;
                continue;
            }
            t.setUser(user);
            if (accountService != null) {
                accountService.ensureAccountExistsByName(user, t.getAccount());
                if (t.getToAccount() != null) {
                    accountService.ensureAccountExistsByName(user, t.getToAccount());
                }
            }
            toSave.add(t);
        }

        List<Transaction> saved = toSave.isEmpty() ? List.of() : transactionRepository.saveAll(toSave);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("imported", saved.size());
        result.put("skippedDuplicates", skippedDuplicates);
        result.put("message", "Imported successfully");
        String details = saved.size() + " transaction(s) imported.";
        if (skippedDuplicates > 0) {
            details += " " + skippedDuplicates + " duplicate(s) skipped.";
        }
        result.put("details", details);
        return result;
    }

    private String fingerprint(Transaction t) {
        String datePart = t.getDate() != null ? t.getDate().toString() : "";
        long cents = t.getAmount() != null ? Math.round(t.getAmount() * 100) : 0L;
        String titlePart = t.getTitle() != null ? t.getTitle().trim().toLowerCase() : "";
        String typePart = t.getType() != null ? t.getType().trim().toLowerCase() : "";
        return datePart + "|" + cents + "|" + typePart + "|" + titlePart;
    }

    private void normalizeAndValidate(Transaction t, boolean requirePositiveAmount) {
        if (t == null) {
            throw new IllegalArgumentException("Transaction payload is required");
        }
        if (t.getAmount() == null || !Double.isFinite(t.getAmount())
                || (requirePositiveAmount ? t.getAmount() <= 0 : t.getAmount() < 0)) {
            throw new IllegalArgumentException("Amount must be a valid positive number");
        }
        if (t.getType() == null || t.getType().trim().isEmpty()) {
            throw new IllegalArgumentException("Transaction type is required");
        }
        String normalizedType = t.getType().trim().toLowerCase();
        if (!VALID_TYPES.contains(normalizedType)) {
            throw new IllegalArgumentException("Invalid transaction type: " + t.getType());
        }
        t.setType(normalizedType);

        if (t.getAccount() == null || t.getAccount().trim().isEmpty()) {
            throw new IllegalArgumentException("Account is required");
        }
        t.setAccount(t.getAccount().trim());

        if ("transfer".equals(normalizedType)) {
            if (t.getToAccount() != null && !t.getToAccount().trim().isEmpty()) {
                String trimmedTo = t.getToAccount().trim();
                if (trimmedTo.equalsIgnoreCase(t.getAccount())) {
                    throw new IllegalArgumentException("Destination account must be different from source account");
                }
                t.setToAccount(trimmedTo);
            } else {
                t.setToAccount(null);
            }
        } else {
            t.setToAccount(null);
        }

        if (t.getTitle() == null || t.getTitle().trim().isEmpty()) {
            t.setTitle("Untitled");
        } else {
            t.setTitle(t.getTitle().trim());
        }

        if (t.getCategory() == null || t.getCategory().trim().isEmpty()) {
            t.setCategory("transfer".equals(normalizedType) ? "Transfer" : "Uncategorized");
        } else {
            t.setCategory(t.getCategory().trim());
        }

        if (t.getDate() == null) {
            t.setDate(LocalDate.now());
        }

        if (t.getNotes() != null) {
            t.setNotes(t.getNotes().trim());
        }

        boolean recurring = Boolean.TRUE.equals(t.getIsRecurring());
        t.setIsRecurring(recurring);
        if (recurring) {
            String freq = t.getRecurringFrequency() != null
                    ? t.getRecurringFrequency().trim().toUpperCase()
                    : "MONTHLY";
            if (!VALID_FREQUENCIES.contains(freq)) {
                freq = "MONTHLY";
            }
            t.setRecurringFrequency(freq);
        } else {
            t.setRecurringFrequency(null);
        }
    }

    private User getUserByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("User not found for email: " + email));
    }
}
