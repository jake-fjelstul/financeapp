package com.jakefinance.financeapp.service;

import com.jakefinance.financeapp.model.Account;
import com.jakefinance.financeapp.model.Transaction;
import com.jakefinance.financeapp.model.User;
import com.jakefinance.financeapp.repository.AccountRepository;
import com.jakefinance.financeapp.repository.TransactionRepository;
import com.jakefinance.financeapp.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
public class AccountService {

    private static final Set<String> VALID_TYPES = Set.of("CHECKING", "SAVINGS", "CREDIT", "INVESTMENT", "CASH");

    private final AccountRepository accountRepository;
    private final TransactionRepository transactionRepository;
    private final UserRepository userRepository;

    public AccountService(AccountRepository accountRepository,
                          TransactionRepository transactionRepository,
                          UserRepository userRepository) {
        this.accountRepository = accountRepository;
        this.transactionRepository = transactionRepository;
        this.userRepository = userRepository;
    }

    @Transactional
    public List<Map<String, Object>> getAccountsWithBalances(String email) {
        User user = getUserByEmail(email);
        List<Account> accounts = ensureAccountsForUser(user);
        List<Transaction> transactions = transactionRepository.findByUser(user);

        Map<String, double[]> statsByName = new HashMap<>();
        Map<String, Integer> countsByName = new HashMap<>();

        for (Transaction t : transactions) {
            double amt = t.getAmount() != null ? t.getAmount() : 0.0;
            String type = t.getType() != null ? t.getType().trim().toLowerCase() : "";
            String src = t.getAccount() != null ? t.getAccount().trim().toLowerCase() : "";
            String dst = t.getToAccount() != null ? t.getToAccount().trim().toLowerCase() : "";

            if (!src.isEmpty()) {
                double[] s = statsByName.computeIfAbsent(src, k -> new double[3]); // [netDelta, income, expenses]
                countsByName.put(src, countsByName.getOrDefault(src, 0) + 1);
                if ("income".equals(type)) {
                    s[0] += amt;
                    s[1] += amt;
                } else if ("expense".equals(type)) {
                    s[0] -= amt;
                    s[2] += amt;
                } else if ("transfer".equals(type) && !dst.isEmpty()) {
                    s[0] -= amt;
                }
            }

            if ("transfer".equals(type) && !dst.isEmpty()) {
                double[] d = statsByName.computeIfAbsent(dst, k -> new double[3]);
                countsByName.put(dst, countsByName.getOrDefault(dst, 0) + 1);
                d[0] += amt;
            }
        }

        List<Map<String, Object>> result = new ArrayList<>();
        for (Account acc : accounts) {
            String key = acc.getName().trim().toLowerCase();
            double[] stats = statsByName.getOrDefault(key, new double[3]);
            double starting = acc.getStartingBalance() != null ? acc.getStartingBalance() : 0.0;
            double balance = starting + stats[0];

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", acc.getId());
            item.put("name", acc.getName());
            item.put("type", acc.getType());
            item.put("startingBalance", starting);
            item.put("balance", Math.round(balance * 100.0) / 100.0);
            item.put("totalIncome", Math.round(stats[1] * 100.0) / 100.0);
            item.put("totalExpenses", Math.round(stats[2] * 100.0) / 100.0);
            item.put("transactionCount", countsByName.getOrDefault(key, 0));
            item.put("archived", Boolean.TRUE.equals(acc.getArchived()));
            item.put("createdAt", acc.getCreatedAt());
            result.add(item);
        }

        return result;
    }

    @Transactional
    public Account createAccount(Account request, String email) {
        User user = getUserByEmail(email);
        if (request.getName() == null || request.getName().trim().isEmpty()) {
            throw new IllegalArgumentException("Account name is required");
        }
        String trimmedName = request.getName().trim();
        if (accountRepository.findByUserAndNameIgnoreCase(user, trimmedName).isPresent()) {
            throw new IllegalArgumentException("An account with this name already exists");
        }

        String normalizedType = normalizeType(request.getType(), trimmedName);
        double startingBalance = request.getStartingBalance() != null && Double.isFinite(request.getStartingBalance())
                ? request.getStartingBalance()
                : 0.0;

        Account account = new Account(trimmedName, normalizedType, startingBalance, user);
        return accountRepository.save(account);
    }

    @Transactional
    public Account updateAccount(Long id, Account update, String email) {
        User user = getUserByEmail(email);
        Account existing = accountRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Account not found"));

        if (existing.getUser() == null || !existing.getUser().getId().equals(user.getId())) {
            throw new SecurityException("Account does not belong to user");
        }

        String oldName = existing.getName();
        if (update.getName() != null && !update.getName().trim().isEmpty()) {
            String newName = update.getName().trim();
            if (!newName.equalsIgnoreCase(oldName)
                    && accountRepository.findByUserAndNameIgnoreCase(user, newName).isPresent()) {
                throw new IllegalArgumentException("Another account with this name already exists");
            }
            existing.setName(newName);

            if (!newName.equals(oldName)) {
                List<Transaction> userTx = transactionRepository.findByUser(user);
                List<Transaction> modified = new ArrayList<>();
                for (Transaction t : userTx) {
                    boolean changed = false;
                    if (t.getAccount() != null && t.getAccount().trim().equalsIgnoreCase(oldName)) {
                        t.setAccount(newName);
                        changed = true;
                    }
                    if (t.getToAccount() != null && t.getToAccount().trim().equalsIgnoreCase(oldName)) {
                        t.setToAccount(newName);
                        changed = true;
                    }
                    if (changed) {
                        modified.add(t);
                    }
                }
                if (!modified.isEmpty()) {
                    transactionRepository.saveAll(modified);
                }
            }
        }

        if (update.getType() != null && !update.getType().trim().isEmpty()) {
            existing.setType(normalizeType(update.getType(), existing.getName()));
        }

        if (update.getStartingBalance() != null && Double.isFinite(update.getStartingBalance())) {
            existing.setStartingBalance(update.getStartingBalance());
        }

        if (update.getArchived() != null) {
            existing.setArchived(update.getArchived());
        }

        return accountRepository.save(existing);
    }

    @Transactional
    public void deleteOrArchiveAccount(Long id, String email) {
        User user = getUserByEmail(email);
        Account existing = accountRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Account not found"));

        if (existing.getUser() == null || !existing.getUser().getId().equals(user.getId())) {
            throw new SecurityException("Account does not belong to user");
        }

        List<Transaction> userTx = transactionRepository.findByUser(user);
        boolean hasTransactions = userTx.stream().anyMatch(t ->
                (t.getAccount() != null && t.getAccount().trim().equalsIgnoreCase(existing.getName())) ||
                (t.getToAccount() != null && t.getToAccount().trim().equalsIgnoreCase(existing.getName()))
        );

        if (hasTransactions) {
            existing.setArchived(true);
            accountRepository.save(existing);
        } else {
            accountRepository.deleteById(id);
        }
    }

    @Transactional
    public List<Account> ensureAccountsForUser(User user) {
        List<Account> existing = new ArrayList<>(accountRepository.findByUserOrderByIdAsc(user));
        Set<String> knownLower = new HashSet<>();
        for (Account a : existing) {
            knownLower.add(a.getName().trim().toLowerCase());
        }

        if (existing.isEmpty()) {
            List<Account> defaults = List.of(
                    new Account("Checking", "CHECKING", 0.0, user),
                    new Account("Savings", "SAVINGS", 0.0, user),
                    new Account("Investing", "INVESTMENT", 0.0, user)
            );
            for (Account def : defaults) {
                existing.add(accountRepository.save(def));
                knownLower.add(def.getName().toLowerCase());
            }
        }

        // Backfill any custom account names already referenced in historical transactions
        List<Transaction> transactions = transactionRepository.findByUser(user);
        for (Transaction t : transactions) {
            for (String candidate : new String[]{t.getAccount(), t.getToAccount()}) {
                if (candidate != null && !candidate.trim().isEmpty()) {
                    String trimmed = candidate.trim();
                    String lower = trimmed.toLowerCase();
                    if (!knownLower.contains(lower)) {
                        Account migrated = new Account(trimmed, inferTypeFromName(trimmed), 0.0, user);
                        existing.add(accountRepository.save(migrated));
                        knownLower.add(lower);
                    }
                }
            }
        }

        return existing;
    }

    public void ensureAccountExistsByName(User user, String accountName) {
        if (accountName == null || accountName.trim().isEmpty()) return;
        String trimmed = accountName.trim();
        if (accountRepository.findByUserAndNameIgnoreCase(user, trimmed).isEmpty()) {
            accountRepository.save(new Account(trimmed, inferTypeFromName(trimmed), 0.0, user));
        }
    }

    private String normalizeType(String rawType, String name) {
        if (rawType != null && !rawType.trim().isEmpty()) {
            String upper = rawType.trim().toUpperCase();
            if (VALID_TYPES.contains(upper)) {
                return upper;
            }
        }
        return inferTypeFromName(name);
    }

    private String inferTypeFromName(String name) {
        if (name == null) return "CHECKING";
        String lower = name.toLowerCase();
        if (lower.contains("saving") || lower.contains("hysa")) return "SAVINGS";
        if (lower.contains("invest") || lower.contains("brokerage") || lower.contains("401") || lower.contains("ira")) return "INVESTMENT";
        if (lower.contains("credit") || lower.contains("card") || lower.contains("amex") || lower.contains("visa")) return "CREDIT";
        if (lower.contains("cash") || lower.contains("wallet")) return "CASH";
        return "CHECKING";
    }

    private User getUserByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("User not found for email: " + email));
    }
}
