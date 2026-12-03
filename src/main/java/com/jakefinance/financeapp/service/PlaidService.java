package com.jakefinance.financeapp.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jakefinance.financeapp.model.Account;
import com.jakefinance.financeapp.model.PlaidConnection;
import com.jakefinance.financeapp.model.Transaction;
import com.jakefinance.financeapp.model.User;
import com.jakefinance.financeapp.repository.AccountRepository;
import com.jakefinance.financeapp.repository.PlaidConnectionRepository;
import com.jakefinance.financeapp.repository.TransactionRepository;
import com.jakefinance.financeapp.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

@Service
public class PlaidService {

    private final PlaidConnectionRepository connectionRepository;
    private final AccountRepository accountRepository;
    private final TransactionRepository transactionRepository;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    private final String clientId;
    private final String secret;
    private final String env;

    public PlaidService(
            PlaidConnectionRepository connectionRepository,
            AccountRepository accountRepository,
            TransactionRepository transactionRepository,
            UserRepository userRepository,
            ObjectMapper objectMapper,
            @Value("${plaid.client-id:}") String clientId,
            @Value("${plaid.secret:}") String secret,
            @Value("${plaid.env:sandbox}") String env) {
        this.connectionRepository = connectionRepository;
        this.accountRepository = accountRepository;
        this.transactionRepository = transactionRepository;
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
        this.clientId = clientId != null ? clientId.trim() : "";
        this.secret = secret != null ? secret.trim() : "";
        this.env = (env != null && !env.trim().isEmpty()) ? env.trim().toLowerCase() : "sandbox";
    }

    public boolean isConfigured() {
        return !clientId.isEmpty() && !secret.isEmpty();
    }

    private String getBaseUrl() {
        return switch (env) {
            case "production" -> "https://production.plaid.com";
            case "development" -> "https://development.plaid.com";
            default -> "https://sandbox.plaid.com";
        };
    }

    public Map<String, Object> getStatus(String email) {
        User user = getUserByEmail(email);
        List<PlaidConnection> connections = connectionRepository.findByUserOrderByIdDesc(user);

        List<Map<String, Object>> connList = new ArrayList<>();
        for (PlaidConnection c : connections) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", c.getId());
            item.put("itemId", c.getItemId());
            item.put("institutionName", c.getInstitutionName());
            item.put("institutionId", c.getInstitutionId());
            item.put("lastSyncedAt", c.getLastSyncedAt());
            item.put("demoMode", Boolean.TRUE.equals(c.getDemoMode()));
            item.put("createdAt", c.getCreatedAt());
            connList.add(item);
        }

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("configured", isConfigured());
        resp.put("env", env);
        resp.put("connections", connList);
        return resp;
    }

    public Map<String, Object> createLinkToken(String email) throws IOException, InterruptedException {
        User user = getUserByEmail(email);
        if (!isConfigured()) {
            return Map.of(
                    "linkToken", "demo-link-token-" + UUID.randomUUID(),
                    "demoMode", true
            );
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("client_id", clientId);
        body.put("secret", secret);
        body.put("client_name", "Ledger Personal Finance");
        body.put("country_codes", List.of("US"));
        body.put("language", "en");
        body.put("products", List.of("transactions"));
        body.put("user", Map.of("client_user_id", String.valueOf(user.getId())));

        JsonNode resp = postPlaid("/link/token/create", body);
        return Map.of(
                "linkToken", resp.path("link_token").asText(),
                "demoMode", false
        );
    }

    @Transactional
    public Map<String, Object> exchangePublicToken(Map<String, String> payload, String email)
            throws IOException, InterruptedException {
        User user = getUserByEmail(email);
        String publicToken = payload != null ? payload.getOrDefault("publicToken", "") : "";
        String institutionName = payload != null && payload.get("institutionName") != null
                && !payload.get("institutionName").isBlank()
                ? payload.get("institutionName").trim()
                : "Connected Bank";
        String institutionId = payload != null ? payload.getOrDefault("institutionId", "") : "";

        boolean useDemo = !isConfigured() || publicToken.isBlank() || publicToken.startsWith("demo-");

        PlaidConnection conn = new PlaidConnection();
        conn.setUser(user);
        conn.setInstitutionName(institutionName);
        conn.setInstitutionId(institutionId);
        conn.setDemoMode(useDemo);

        if (useDemo) {
            conn.setItemId("demo-item-" + UUID.randomUUID());
            conn.setAccessToken("demo-access-" + UUID.randomUUID());
        } else {
            JsonNode exchangeResp = postPlaid("/item/public_token/exchange", Map.of(
                    "client_id", clientId,
                    "secret", secret,
                    "public_token", publicToken
            ));
            conn.setAccessToken(exchangeResp.path("access_token").asText());
            conn.setItemId(exchangeResp.path("item_id").asText());
        }

        PlaidConnection saved = connectionRepository.save(conn);
        Map<String, Object> syncStats = syncConnectionInternal(saved, user);

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("connectionId", saved.getId());
        response.put("institutionName", saved.getInstitutionName());
        response.put("demoMode", useDemo);
        response.putAll(syncStats);
        return response;
    }

    @Transactional
    public Map<String, Object> syncConnection(Long connectionId, String email)
            throws IOException, InterruptedException {
        User user = getUserByEmail(email);
        PlaidConnection conn = connectionRepository.findById(connectionId)
                .orElseThrow(() -> new IllegalArgumentException("Connection not found"));

        if (conn.getUser() == null || !conn.getUser().getId().equals(user.getId())) {
            throw new SecurityException("Connection does not belong to user");
        }

        return syncConnectionInternal(conn, user);
    }

    @Transactional
    public void disconnect(Long connectionId, String email) {
        User user = getUserByEmail(email);
        PlaidConnection conn = connectionRepository.findById(connectionId)
                .orElseThrow(() -> new IllegalArgumentException("Connection not found"));

        if (conn.getUser() == null || !conn.getUser().getId().equals(user.getId())) {
            throw new SecurityException("Connection does not belong to user");
        }

        if (!Boolean.TRUE.equals(conn.getDemoMode()) && isConfigured()) {
            try {
                postPlaid("/item/remove", Map.of(
                        "client_id", clientId,
                        "secret", secret,
                        "access_token", conn.getAccessToken()
                ));
            } catch (Exception ignored) {
                // Best-effort remote cleanup
            }
        }

        connectionRepository.delete(conn);
    }

    private Map<String, Object> syncConnectionInternal(PlaidConnection conn, User user)
            throws IOException, InterruptedException {
        if (Boolean.TRUE.equals(conn.getDemoMode()) || !isConfigured()) {
            return syncDemoConnection(conn, user);
        }

        // 1. Fetch Plaid accounts and ensure matching Account records exist
        JsonNode accountsResp = postPlaid("/accounts/get", Map.of(
                "client_id", clientId,
                "secret", secret,
                "access_token", conn.getAccessToken()
        ));

        Map<String, String> plaidAccountNames = new HashMap<>();
        for (JsonNode accNode : accountsResp.path("accounts")) {
            String plaidAccId = accNode.path("account_id").asText();
            String rawName = accNode.path("name").asText("Bank Account");
            String accName = conn.getInstitutionName() + " " + rawName;
            String plaidType = mapPlaidAccountType(accNode.path("type").asText("depository"),
                    accNode.path("subtype").asText("checking"));
            double rawCurrent = accNode.path("balances").path("current").asDouble(0.0);
            final double startingBalance = "CREDIT".equals(plaidType)
                    ? -Math.abs(rawCurrent)
                    : rawCurrent;

            plaidAccountNames.put(plaidAccId, accName);
            accountRepository.findByUserAndNameIgnoreCase(user, accName).orElseGet(() -> {
                Account created = new Account(accName, plaidType, startingBalance, user);
                return accountRepository.save(created);
            });
        }

        // 2. Sync incremental transactions
        String cursor = conn.getSyncCursor();
        boolean hasMore = true;
        int addedCount = 0;
        int modifiedCount = 0;
        int removedCount = 0;

        while (hasMore) {
            Map<String, Object> req = new LinkedHashMap<>();
            req.put("client_id", clientId);
            req.put("secret", secret);
            req.put("access_token", conn.getAccessToken());
            req.put("count", 100);
            if (cursor != null && !cursor.isBlank()) {
                req.put("cursor", cursor);
            }

            JsonNode syncResp = postPlaid("/transactions/sync", req);

            for (JsonNode txNode : syncResp.path("added")) {
                String extId = txNode.path("transaction_id").asText();
                if (transactionRepository.findByUserAndExternalId(user, extId).isPresent()) {
                    continue;
                }
                Transaction t = mapPlaidTransaction(txNode, plaidAccountNames, user);
                transactionRepository.save(t);
                addedCount++;
            }

            for (JsonNode txNode : syncResp.path("modified")) {
                String extId = txNode.path("transaction_id").asText();
                Optional<Transaction> existingOpt = transactionRepository.findByUserAndExternalId(user, extId);
                if (existingOpt.isPresent()) {
                    Transaction existing = existingOpt.get();
                    Transaction updated = mapPlaidTransaction(txNode, plaidAccountNames, user);
                    existing.setTitle(updated.getTitle());
                    existing.setAmount(updated.getAmount());
                    existing.setType(updated.getType());
                    existing.setCategory(updated.getCategory());
                    existing.setDate(updated.getDate());
                    transactionRepository.save(existing);
                    modifiedCount++;
                }
            }

            for (JsonNode remNode : syncResp.path("removed")) {
                String extId = remNode.path("transaction_id").asText();
                Optional<Transaction> existingOpt = transactionRepository.findByUserAndExternalId(user, extId);
                if (existingOpt.isPresent()) {
                    transactionRepository.delete(existingOpt.get());
                    removedCount++;
                }
            }

            cursor = syncResp.path("next_cursor").asText(cursor);
            hasMore = syncResp.path("has_more").asBoolean(false);
        }

        conn.setSyncCursor(cursor);
        conn.setLastSyncedAt(LocalDateTime.now());
        connectionRepository.save(conn);

        return Map.of(
                "added", addedCount,
                "modified", modifiedCount,
                "removed", removedCount
        );
    }

    private Map<String, Object> syncDemoConnection(PlaidConnection conn, User user) {
        String inst = conn.getInstitutionName();
        String checkingName = inst + " Checking";
        String cardName = inst + " Credit Card";

        accountRepository.findByUserAndNameIgnoreCase(user, checkingName)
                .orElseGet(() -> accountRepository.save(new Account(checkingName, "CHECKING", 3250.00, user)));
        accountRepository.findByUserAndNameIgnoreCase(user, cardName)
                .orElseGet(() -> accountRepository.save(new Account(cardName, "CREDIT", 0.00, user)));

        LocalDate today = LocalDate.now();
        List<DemoSeed> seeds = List.of(
                new DemoSeed("seed-1", today.minusDays(28), "Payroll Direct Deposit", 2850.00, "income", "Salary", checkingName),
                new DemoSeed("seed-2", today.minusDays(24), "Whole Foods Market", 112.45, "expense", "Groceries", cardName),
                new DemoSeed("seed-3", today.minusDays(21), "Con Edison Electric", 86.20, "expense", "Utilities", checkingName),
                new DemoSeed("seed-4", today.minusDays(18), "Blue Bottle Coffee", 6.75, "expense", "Food", cardName),
                new DemoSeed("seed-5", today.minusDays(14), "Payroll Direct Deposit", 2850.00, "income", "Salary", checkingName),
                new DemoSeed("seed-6", today.minusDays(11), "Trader Joe's", 74.80, "expense", "Groceries", cardName),
                new DemoSeed("seed-7", today.minusDays(7), "Spotify Premium", 11.99, "expense", "Entertainment", cardName, true),
                new DemoSeed("seed-8", today.minusDays(4), "Uber Trip", 24.30, "expense", "Transport", cardName),
                new DemoSeed("seed-9", today.minusDays(1), "Sweetgreen", 16.40, "expense", "Food", cardName)
        );

        int added = 0;
        for (DemoSeed s : seeds) {
            String extId = "demo-" + conn.getId() + "-" + s.key;
            if (transactionRepository.findByUserAndExternalId(user, extId).isEmpty()) {
                Transaction t = new Transaction(s.title, s.amount, s.type, s.category, s.account, s.date, "Synced from " + inst, user);
                t.setExternalId(extId);
                t.setIsRecurring(s.recurring);
                if (s.recurring) t.setRecurringFrequency("MONTHLY");
                transactionRepository.save(t);
                added++;
            }
        }

        // On subsequent syncs, allow adding a single today-stamped sample purchase once per day
        if (conn.getLastSyncedAt() != null) {
            String dailyExtId = "demo-" + conn.getId() + "-daily-" + today;
            if (transactionRepository.findByUserAndExternalId(user, dailyExtId).isEmpty()) {
                Transaction t = new Transaction(
                        "Local Bakery & Coffee",
                        9.50,
                        "expense",
                        "Food",
                        cardName,
                        today,
                        "Synced from " + inst,
                        user
                );
                t.setExternalId(dailyExtId);
                transactionRepository.save(t);
                added++;
            }
        }

        conn.setLastSyncedAt(LocalDateTime.now());
        connectionRepository.save(conn);

        return Map.of(
                "added", added,
                "modified", 0,
                "removed", 0
        );
    }

    private Transaction mapPlaidTransaction(JsonNode txNode, Map<String, String> plaidAccountNames, User user) {
        double rawAmount = txNode.path("amount").asDouble(0.0);
        // Plaid: positive = outflow (expense), negative = inflow (income)
        String type = rawAmount < 0 ? "income" : "expense";
        double absAmount = Math.abs(rawAmount);

        String title = txNode.path("merchant_name").asText("");
        if (title.isBlank()) {
            title = txNode.path("name").asText("Bank Transaction");
        }

        String category = "Uncategorized";
        JsonNode pfc = txNode.path("personal_finance_category").path("primary");
        if (!pfc.isMissingNode() && !pfc.asText("").isBlank()) {
            category = formatPlaidCategory(pfc.asText());
        } else if (txNode.path("category").isArray() && txNode.path("category").size() > 0) {
            category = txNode.path("category").get(0).asText("Uncategorized");
        }

        String accId = txNode.path("account_id").asText("");
        String accountName = plaidAccountNames.getOrDefault(accId, "Checking");

        LocalDate date = LocalDate.now();
        String dateStr = txNode.path("date").asText("");
        if (!dateStr.isBlank()) {
            date = LocalDate.parse(dateStr);
        }

        Transaction t = new Transaction(title, absAmount, type, category, accountName, date, "Synced via Plaid", user);
        t.setExternalId(txNode.path("transaction_id").asText());
        return t;
    }

    private String formatPlaidCategory(String raw) {
        String lower = raw.replace("_", " ").toLowerCase();
        if (lower.contains("food") || lower.contains("drink")) return "Food";
        if (lower.contains("grocer")) return "Groceries";
        if (lower.contains("travel")) return "Travel";
        if (lower.contains("transport")) return "Transport";
        if (lower.contains("rent") || lower.contains("utilities")) return "Utilities";
        if (lower.contains("entertainment")) return "Entertainment";
        if (lower.contains("income")) return "Salary";
        String[] words = lower.split(" ");
        return words[0].substring(0, 1).toUpperCase() + words[0].substring(1);
    }

    private String mapPlaidAccountType(String type, String subtype) {
        String t = type.toLowerCase();
        String s = subtype.toLowerCase();
        if ("credit".equals(t)) return "CREDIT";
        if ("investment".equals(t) || "brokerage".equals(t)) return "INVESTMENT";
        if (s.contains("saving") || s.contains("money market")) return "SAVINGS";
        return "CHECKING";
    }

    private JsonNode postPlaid(String path, Map<String, Object> body) throws IOException, InterruptedException {
        String json = objectMapper.writeValueAsString(body);
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(getBaseUrl() + path))
                .timeout(Duration.ofSeconds(15))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        JsonNode root = objectMapper.readTree(response.body());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            String errMsg = root.path("error_message").asText("Plaid API error (" + response.statusCode() + ")");
            throw new IllegalStateException(errMsg);
        }
        return root;
    }

    private User getUserByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("User not found for email: " + email));
    }

    private static class DemoSeed {
        final String key;
        final LocalDate date;
        final String title;
        final double amount;
        final String type;
        final String category;
        final String account;
        final boolean recurring;

        DemoSeed(String key, LocalDate date, String title, double amount, String type, String category, String account) {
            this(key, date, title, amount, type, category, account, false);
        }

        DemoSeed(String key, LocalDate date, String title, double amount, String type, String category, String account, boolean recurring) {
            this.key = key;
            this.date = date;
            this.title = title;
            this.amount = amount;
            this.type = type;
            this.category = category;
            this.account = account;
            this.recurring = recurring;
        }
    }
}
