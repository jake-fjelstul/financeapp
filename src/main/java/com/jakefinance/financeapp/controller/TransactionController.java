package com.jakefinance.financeapp.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jakefinance.financeapp.model.Transaction;
import com.jakefinance.financeapp.service.TransactionService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.*;

@RestController
@RequestMapping("/api/transactions")
public class TransactionController {

    private final TransactionService transactionService;
    private final ObjectMapper objectMapper;

    private static final List<DateTimeFormatter> CSV_DATE_FORMATS = List.of(
            DateTimeFormatter.ISO_LOCAL_DATE,
            DateTimeFormatter.ofPattern("M/d/yyyy"),
            DateTimeFormatter.ofPattern("MM/dd/yyyy"),
            DateTimeFormatter.ofPattern("yyyy/MM/dd")
    );

    private static final Set<String> VALID_TYPES = Set.of("income", "expense", "transfer");

    public TransactionController(TransactionService transactionService, ObjectMapper objectMapper) {
        this.transactionService = transactionService;
        this.objectMapper = objectMapper;
    }

    @GetMapping
    public ResponseEntity<List<Transaction>> getAllTransactions(Principal principal) {
        String email = principal.getName();
        List<Transaction> transactions = transactionService.getAllTransactions(email);
        return ResponseEntity.ok(transactions);
    }

    @PostMapping
    public ResponseEntity<?> addTransaction(@RequestBody Transaction transaction,
                                            Principal principal) {
        try {
            String email = principal.getName();
            Transaction saved = transactionService.addTransaction(transaction, email);
            return ResponseEntity.status(HttpStatus.CREATED).body(saved);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", e.getMessage()));
        }
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateTransaction(@PathVariable Long id,
                                               @RequestBody Transaction transaction,
                                               Principal principal) {
        try {
            Transaction updated = transactionService.updateTransaction(id, transaction, principal.getName());
            return ResponseEntity.ok(updated);
        } catch (SecurityException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", e.getMessage()));
        } catch (IllegalArgumentException e) {
            HttpStatus status = "Transaction not found".equals(e.getMessage())
                    ? HttpStatus.NOT_FOUND
                    : HttpStatus.BAD_REQUEST;
            return ResponseEntity.status(status)
                    .body(Map.of("error", e.getMessage()));
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteTransaction(@PathVariable Long id, Principal principal) {
        try {
            transactionService.deleteTransaction(id, principal.getName());
            return ResponseEntity.ok(Map.of("message", "Transaction deleted successfully"));
        } catch (SecurityException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", e.getMessage()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/bulk-delete")
    public ResponseEntity<?> bulkDelete(@RequestBody Map<String, Object> payload, Principal principal) {
        try {
            List<Long> ids = extractIdList(payload != null ? payload.get("ids") : null);
            int deleted = transactionService.bulkDelete(ids, principal.getName());
            return ResponseEntity.ok(Map.of("deleted", deleted, "message", deleted + " transaction(s) deleted"));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/bulk-update")
    public ResponseEntity<?> bulkUpdate(@RequestBody Map<String, Object> payload, Principal principal) {
        try {
            List<Long> ids = extractIdList(payload != null ? payload.get("ids") : null);
            @SuppressWarnings("unchecked")
            Map<String, Object> updates = payload != null && payload.get("updates") instanceof Map<?, ?> m
                    ? (Map<String, Object>) m
                    : Map.of();
            int updated = transactionService.bulkUpdate(ids, updates, principal.getName());
            return ResponseEntity.ok(Map.of("updated", updated, "message", updated + " transaction(s) updated"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/import-batch")
    public ResponseEntity<?> importBatch(@RequestBody Map<String, Object> payload, Principal principal) {
        try {
            Object rawTransactions = payload != null ? payload.get("transactions") : null;
            if (!(rawTransactions instanceof List<?> rawList) || rawList.isEmpty()) {
                return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                        .body(Map.of("error", "No transactions provided for import", "imported", 0));
            }

            List<Transaction> transactions = new ArrayList<>();
            for (Object item : rawList) {
                transactions.add(objectMapper.convertValue(item, Transaction.class));
            }

            boolean skipDuplicates = payload.get("skipDuplicates") instanceof Boolean b ? b : true;
            Map<String, Object> result = transactionService.importBatch(transactions, skipDuplicates, principal.getName());
            return ResponseEntity.ok(result);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", e.getMessage(), "imported", 0));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", "Batch import failed: " + e.getMessage(), "imported", 0));
        }
    }

    @GetMapping("/export")
    public ResponseEntity<List<Transaction>> exportTransactions(Principal principal) {
        String email = principal.getName();
        List<Transaction> transactions = transactionService.getAllTransactions(email);
        return ResponseEntity.ok(transactions);
    }

    @PostMapping("/import")
    public ResponseEntity<Map<String, Object>> importTransactions(@RequestParam("file") MultipartFile file,
                                                                   Principal principal) {
        try {
            String filename = file.getOriginalFilename();
            List<Transaction> transactions;
            int skippedRows = 0;

            if (filename != null && filename.toLowerCase().endsWith(".csv")) {
                CsvParseResult parseResult = parseCsv(file);
                transactions = parseResult.transactions;
                skippedRows = parseResult.skippedRows;
            } else {
                transactions = Arrays.asList(objectMapper.readValue(file.getInputStream(), Transaction[].class));
            }

            if (transactions.isEmpty()) {
                return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                        .body(Map.of(
                                "error", "No valid transactions found in file",
                                "imported", 0,
                                "skipped", skippedRows,
                                "details", "Please check that your file contains valid data with the required columns (Amount, Type, Account)."
                        ));
            }

            String email = principal.getName();
            List<Transaction> saved = transactionService.saveAll(transactions, email);

            String details = saved.size() + " transaction(s) were imported and saved to your account.";
            if (skippedRows > 0) {
                details += " " + skippedRows + " invalid row(s) were skipped.";
            }

            return ResponseEntity.ok(Map.of(
                    "message", "Imported successfully",
                    "imported", saved.size(),
                    "skipped", skippedRows,
                    "details", details
            ));
        } catch (IOException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of(
                            "error", "Invalid file: " + e.getMessage(),
                            "imported", 0,
                            "details", "Please check your file format and ensure it matches the required structure."
                    ));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of(
                            "error", "Import failed: " + e.getMessage(),
                            "imported", 0,
                            "details", "Please verify your file contents and try again."
                    ));
        }
    }

    private List<Long> extractIdList(Object rawIds) {
        if (!(rawIds instanceof List<?> list)) return List.of();
        List<Long> ids = new ArrayList<>();
        for (Object o : list) {
            if (o instanceof Number n) {
                ids.add(n.longValue());
            } else if (o != null) {
                ids.add(Long.parseLong(o.toString()));
            }
        }
        return ids;
    }

    private static class CsvParseResult {
        final List<Transaction> transactions;
        final int skippedRows;

        CsvParseResult(List<Transaction> transactions, int skippedRows) {
            this.transactions = transactions;
            this.skippedRows = skippedRows;
        }
    }

    private CsvParseResult parseCsv(MultipartFile file) throws IOException {
        List<Transaction> transactions = new ArrayList<>();
        int skippedRows = 0;

        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
            String headerLine = reader.readLine();
            if (headerLine == null || headerLine.trim().isEmpty()) {
                throw new IOException("CSV file is empty");
            }

            if (headerLine.startsWith("\uFEFF")) {
                headerLine = headerLine.substring(1);
            }

            List<String> rawHeaders = parseCsvLine(headerLine);
            List<String> headers = new ArrayList<>(rawHeaders.size());
            for (String h : rawHeaders) {
                headers.add(h.trim().toLowerCase());
            }

            String line;
            while ((line = reader.readLine()) != null) {
                if (line.trim().isEmpty()) {
                    continue;
                }

                List<String> tokens = parseCsvLine(line);
                if (tokens.size() != headers.size()) {
                    skippedRows++;
                    continue;
                }

                try {
                    Transaction t = new Transaction();
                    t.setTitle("Untitled");
                    t.setCategory("Uncategorized");
                    t.setDate(LocalDate.now());

                    for (int i = 0; i < headers.size(); i++) {
                        String header = headers.get(i);
                        String value = tokens.get(i).trim();

                        switch (header) {
                            case "title":
                            case "description":
                                t.setTitle(value.isEmpty() ? "Untitled" : value);
                                break;
                            case "amount":
                                if (value.isEmpty()) {
                                    throw new IllegalArgumentException("Amount required");
                                }
                                String cleanedAmount = value.replaceAll("[^\\d.-]", "");
                                if (cleanedAmount.isEmpty()) {
                                    throw new IllegalArgumentException("Invalid amount");
                                }
                                double parsedAmount = Double.parseDouble(cleanedAmount);
                                if (!Double.isFinite(parsedAmount) || parsedAmount < 0) {
                                    throw new IllegalArgumentException("Amount must be non-negative");
                                }
                                t.setAmount(parsedAmount);
                                break;
                            case "type":
                                if (value.isEmpty()) {
                                    throw new IllegalArgumentException("Type required");
                                }
                                String normalizedType = value.toLowerCase();
                                if (!VALID_TYPES.contains(normalizedType)) {
                                    throw new IllegalArgumentException("Invalid type: " + value);
                                }
                                t.setType(normalizedType);
                                break;
                            case "category":
                                t.setCategory(value.isEmpty() ? "Uncategorized" : value);
                                break;
                            case "account":
                                if (value.isEmpty()) {
                                    throw new IllegalArgumentException("Account required");
                                }
                                t.setAccount(value);
                                break;
                            case "toaccount":
                            case "to_account":
                            case "destination":
                                if (!value.isEmpty()) {
                                    t.setToAccount(value);
                                }
                                break;
                            case "date":
                                if (!value.isEmpty()) {
                                    t.setDate(parseCsvDate(value));
                                }
                                break;
                            case "notes":
                            case "note":
                                t.setNotes(value);
                                break;
                            case "recurring":
                            case "isrecurring":
                                t.setIsRecurring(Boolean.parseBoolean(value));
                                break;
                            case "frequency":
                            case "recurringfrequency":
                                if (!value.isEmpty()) {
                                    t.setRecurringFrequency(value.toUpperCase());
                                }
                                break;
                            default:
                                break;
                        }
                    }

                    if (t.getAmount() == null || t.getType() == null || t.getAccount() == null) {
                        skippedRows++;
                        continue;
                    }

                    transactions.add(t);
                } catch (Exception e) {
                    skippedRows++;
                }
            }
        }

        return new CsvParseResult(transactions, skippedRows);
    }

    private LocalDate parseCsvDate(String value) {
        for (DateTimeFormatter formatter : CSV_DATE_FORMATS) {
            try {
                return LocalDate.parse(value, formatter);
            } catch (DateTimeParseException ignored) {
            }
        }
        throw new IllegalArgumentException("Unrecognized date format: " + value);
    }

    private List<String> parseCsvLine(String line) {
        List<String> fields = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        boolean inQuotes = false;

        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (c == '"') {
                if (inQuotes && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    current.append('"');
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (c == ',' && !inQuotes) {
                fields.add(current.toString());
                current.setLength(0);
            } else {
                current.append(c);
            }
        }
        fields.add(current.toString());
        return fields;
    }
}
