package com.jakefinance.financeapp.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jakefinance.financeapp.model.Goal;
import com.jakefinance.financeapp.model.Transaction;
import com.jakefinance.financeapp.repository.GoalRepository;
import com.jakefinance.financeapp.repository.UserRepository;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class RecommendationService {

    private final TransactionService transactionService;
    private final GoalRepository goalRepository;
    private final UserRepository userRepository;
    private final HttpClient httpClient;
    private final ObjectMapper objectMapper;

    private static final Map<String, List<Map<String, Object>>> PRODUCT_DATABASE = new LinkedHashMap<>();

    static {
        PRODUCT_DATABASE.put("Food", Arrays.asList(
            createProduct(1, "Meal Prep Containers Set", "BPA-free glass containers to batch-prep lunches and cut takeout spend.", 24.99, "Food", "Save on dining out", "https://images.unsplash.com/photo-1556910096-6f5e72db6803?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=meal+prep+containers"),
            createProduct(2, "Air Fryer", "Cook crisp, quick meals at home in minutes instead of ordering delivery.", 89.99, "Food", "Top Pick", "https://images.unsplash.com/photo-1556911220-bff31c812dba?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=air+fryer"),
            createProduct(3, "Programmable Coffee Maker", "Brew specialty coffee at home and save $100+/month vs cafe runs.", 49.99, "Food", "High ROI", "https://images.unsplash.com/photo-1517668808823-d6c8b0e3b2e3?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=coffee+maker")
        ));

        PRODUCT_DATABASE.put("Travel", Arrays.asList(
            createProduct(4, "Travel Rewards Credit Card", "Earn 2x-3x points on flights and dining with zero foreign transaction fees.", 0, "Travel", "Partner Offer", "https://images.unsplash.com/photo-1553729459-efe14ef6055d?w=400&h=300&fit=crop", "https://www.creditcards.com/travel/"),
            createProduct(5, "Carry-On Luggage Set", "Durable hardshell carry-on that avoids checked-baggage airline fees.", 129.99, "Travel", "Avoid bag fees", "https://images.unsplash.com/photo-1540979388789-6cee28a1cdc9?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=luggage+set"),
            createProduct(6, "Trip Protection Insurance", "Protect non-refundable flights and lodging against cancellations.", 29.99, "Travel", "Partner Offer", "https://images.unsplash.com/photo-1488646953014-85cb44e25828?w=400&h=300&fit=crop", "https://www.travelinsurance.com/")
        ));

        PRODUCT_DATABASE.put("Rent", Arrays.asList(
            createProduct(7, "Smart Thermostat", "Lower heating and cooling bills by up to 20% with automated schedules.", 199.99, "Rent", "Utility Saver", "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=smart+thermostat"),
            createProduct(8, "LED Light Bulbs (8-Pack)", "Use 75% less electricity than incandescent bulbs with multi-year lifespan.", 19.99, "Rent", "Quick Win", "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=led+light+bulbs"),
            createProduct(9, "Smart Outlet Timer", "Eliminate phantom standby power draw from home office and media gear.", 12.99, "Rent", "Energy Saver", "https://images.unsplash.com/photo-1581092160562-40aa08e78837?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=programmable+timer")
        ));

        PRODUCT_DATABASE.put("Groceries", Arrays.asList(
            createProduct(10, "Grocery Delivery Pass", "Save on delivery fees and stick to a list to curb impulse aisle spending.", 9.99, "Groceries", "Partner Offer", "https://images.unsplash.com/photo-1556910096-6f5e72db6803?w=400&h=300&fit=crop", "https://www.instacart.com/"),
            createProduct(11, "Insulated Reusable Tote Bags", "Heavy-duty washable grocery bags that replace single-use bag fees.", 14.99, "Groceries", "Everyday Saver", "https://images.unsplash.com/photo-1558618047-3c8c76ca7d13?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=reusable+shopping+bags")
        ));

        PRODUCT_DATABASE.put("default", Arrays.asList(
            createProduct(13, "High-Yield Savings Account", "Earn competitive APY on your emergency fund and short-term savings goals.", 0, "Finance", "Partner Offer", "https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?w=400&h=300&fit=crop", "https://www.bankrate.com/banking/savings/"),
            createProduct(14, "Automated Index Investing", "Low-fee diversified index portfolios tailored to your risk profile.", 0, "Finance", "Partner Offer", "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=400&h=300&fit=crop", "https://www.wealthfront.com/"),
            createProduct(27, "Free Credit Score Monitoring", "Track credit utilization, score changes, and lower-APR card offers.", 0, "Finance", "Free Tool", "https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?w=400&h=300&fit=crop", "https://www.creditkarma.com/"),
            createProduct(28, "Flat 2% Cashback Card", "Earn unlimited cash back on groceries, bills, and everyday purchases.", 0, "Finance", "Partner Offer", "https://images.unsplash.com/photo-1553729459-efe14ef6055d?w=400&h=300&fit=crop", "https://www.creditcards.com/cash-back/"),
            createProduct(22, "Water Filter Pitcher", "Cut bottled water spending with crisp filtered tap water at home.", 34.99, "Groceries", "Save Monthly", "https://images.unsplash.com/photo-1556911220-bff31c812dba?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=water+filter+pitcher"),
            createProduct(23, "Insulated Water Bottle", "Stay hydrated on the go without buying overpriced convenience-store drinks.", 24.99, "Food", "Everyday Saver", "https://images.unsplash.com/photo-1602143407151-7111542de6e8?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=reusable+water+bottle"),
            createProduct(25, "Programmable Slow Cooker", "Hands-off weeknight dinners that beat expensive food delivery.", 39.99, "Food", "Meal Saver", "https://images.unsplash.com/photo-1556911220-bff31c812dba?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=slow+cooker"),
            createProduct(26, "Bulk Pantry Storage Containers", "Buy dry staples in bulk and keep them fresh twice as long.", 29.99, "Groceries", "Bulk Savings", "https://images.unsplash.com/photo-1556910096-6f5e72db6803?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=bulk+food+storage"),
            createProduct(15, "Wireless Work Earbuds", "Clear call audio without spending $200+ on flagship headphones.", 79.99, "Tech", "Value Pick", "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=wireless+earbuds"),
            createProduct(16, "Standing Desk Converter", "Ergonomic home-office upgrade at a fraction of a full standing desk.", 149.99, "Home", "Value Pick", "https://images.unsplash.com/photo-1524758631624-e2822e304c36?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=standing+desk+converter"),
            createProduct(17, "Activity & Sleep Tracker", "Stay consistent with fitness goals without pricey boutique memberships.", 99.99, "Health", "Goal Match", "https://images.unsplash.com/photo-1576243345690-4e4b79b63288?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=fitness+tracker"),
            createProduct(18, "Portable Power Bank", "Avoid airport charger markups with fast USB-C backup power.", 29.99, "Travel", "Travel Essential", "https://images.unsplash.com/photo-1609091839311-d5365f5f087a?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=portable+phone+charger"),
            createProduct(20, "Noise Cancelling Headphones", "Work comfortably from home or transit instead of buying daily cafe passes.", 149.99, "Tech", "Focus Pick", "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=400&h=300&fit=crop", "https://www.amazon.com/s?k=noise+cancelling+headphones"),
            createProduct(21, "Meal Planning Subscription", "Weekly grocery lists matched to recipes to reduce wasted food.", 9.99, "Food", "Partner Offer", "https://images.unsplash.com/photo-1556910096-6f5e72db6803?w=400&h=300&fit=crop", "https://www.mealime.com/")
        ));
    }

    private static Map<String, Object> createProduct(int id, String name, String description, double price, String category, String badge, String image, String url) {
        Map<String, Object> product = new LinkedHashMap<>();
        product.put("id", id);
        product.put("name", name);
        product.put("description", description);
        product.put("price", price);
        product.put("category", category);
        product.put("badge", badge);
        product.put("image", image);
        product.put("url", url);
        return product;
    }

    public RecommendationService(TransactionService transactionService,
                                 GoalRepository goalRepository,
                                 UserRepository userRepository,
                                 ObjectMapper objectMapper) {
        this.transactionService = transactionService;
        this.goalRepository = goalRepository;
        this.userRepository = userRepository;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
        this.objectMapper = objectMapper;
    }

    public Map<String, Object> getRecommendations(String email, int page, int size) {
        var user = userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        int safePage = Math.max(0, page);
        int safeSize = Math.max(1, size);

        List<Transaction> transactions = transactionService.getAllTransactions(email);
        List<Goal> goals = goalRepository.findByUser(user);

        Map<String, Double> categorySpending = new HashMap<>();
        for (Transaction t : transactions) {
            if ("expense".equalsIgnoreCase(t.getType()) && t.getCategory() != null && !t.getCategory().isBlank()) {
                String category = t.getCategory().trim();
                double amt = t.getAmount() != null ? t.getAmount() : 0.0;
                categorySpending.put(category, categorySpending.getOrDefault(category, 0.0) + amt);
            }
        }

        List<String> goalTexts = goals.stream()
                .filter(g -> !Boolean.TRUE.equals(g.getCompleted()) && g.getText() != null)
                .map(Goal::getText)
                .collect(Collectors.toList());

        String searchQuery = generateSearchQuery(categorySpending, goalTexts);
        List<Map<String, Object>> allProducts = getProductsByQuery(searchQuery, categorySpending, goalTexts);

        int start = safePage * safeSize;
        int end = Math.min(start + safeSize, allProducts.size());
        List<Map<String, Object>> paginatedProducts = start < allProducts.size()
                ? allProducts.subList(start, end)
                : new ArrayList<>();

        boolean hasMoreProducts = end < allProducts.size();

        Map<String, Object> response = new HashMap<>();
        response.put("products", paginatedProducts);
        response.put("page", safePage);
        response.put("size", safeSize);
        response.put("total", allProducts.size());
        response.put("hasMore", hasMoreProducts);

        return response;
    }

    private String generateSearchQuery(Map<String, Double> categorySpending, List<String> goalTexts) {
        String geminiApiKey = System.getenv("GEMINI_API_KEY");
        if (geminiApiKey != null && !geminiApiKey.isEmpty()) {
            try {
                return generateQueryWithGemini(categorySpending, goalTexts, geminiApiKey);
            } catch (Exception e) {
                System.err.println("Failed to use Gemini API: " + e.getMessage());
            }
        }

        return generateSimpleQuery(categorySpending, goalTexts);
    }

    private String generateQueryWithGemini(Map<String, Double> categorySpending, List<String> goalTexts, String apiKey)
            throws IOException, InterruptedException {
        StringBuilder context = new StringBuilder("Based on the following financial data, generate 3-5 product search keywords:\n\n");
        context.append("Top Spending Categories:\n");
        categorySpending.entrySet().stream()
                .sorted(Map.Entry.<String, Double>comparingByValue().reversed())
                .limit(5)
                .forEach(e -> context.append("- ").append(e.getKey()).append(": $").append(e.getValue()).append("\n"));

        if (!goalTexts.isEmpty()) {
            context.append("\nUser Goals:\n");
            goalTexts.forEach(g -> context.append("- ").append(g).append("\n"));
        }

        context.append("\nGenerate comma-separated product search keywords that would help this user save money or achieve their goals.");

        Map<String, Object> part = Map.of("text", context.toString());
        Map<String, Object> content = Map.of("parts", List.of(part));
        Map<String, Object> requestMap = Map.of("contents", List.of(content));
        String requestBody = objectMapper.writeValueAsString(requestMap);

        String apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + apiKey;
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(apiUrl))
                .timeout(Duration.ofSeconds(8))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(requestBody))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() == 200) {
            JsonNode rootNode = objectMapper.readTree(response.body());
            JsonNode candidates = rootNode.get("candidates");
            if (candidates != null && candidates.isArray() && candidates.size() > 0) {
                JsonNode parts = candidates.get(0).path("content").path("parts");
                if (parts.isArray() && parts.size() > 0) {
                    String generatedText = parts.get(0).path("text").asText("").trim();
                    if (!generatedText.isEmpty()) {
                        return generatedText.replace("```", "").replace("json", "").replace("\"", "").trim();
                    }
                }
            }
        }

        throw new IOException("Gemini API returned status " + response.statusCode());
    }

    private String generateSimpleQuery(Map<String, Double> categorySpending, List<String> goalTexts) {
        Set<String> keywords = new LinkedHashSet<>();

        categorySpending.entrySet().stream()
                .sorted(Map.Entry.<String, Double>comparingByValue().reversed())
                .limit(3)
                .forEach(e -> keywords.add(e.getKey().toLowerCase()));

        for (String goal : goalTexts) {
            String lowerGoal = goal.toLowerCase();
            if (lowerGoal.contains("travel")) keywords.add("travel");
            if (lowerGoal.contains("house") || lowerGoal.contains("home")) keywords.add("home");
            if (lowerGoal.contains("retire")) keywords.add("investment");
            if (lowerGoal.contains("debt")) keywords.add("debt");
            if (lowerGoal.contains("save")) keywords.add("savings");
            if (lowerGoal.contains("fitness") || lowerGoal.contains("health")) keywords.add("fitness");
        }

        return String.join(", ", keywords);
    }

    private Optional<String> findMatchingCategoryKey(String category) {
        if (category == null) return Optional.empty();
        for (String key : PRODUCT_DATABASE.keySet()) {
            if (!"default".equals(key) && key.equalsIgnoreCase(category.trim())) {
                return Optional.of(key);
            }
        }
        return Optional.empty();
    }

    private Map<String, Object> withReason(Map<String, Object> product, String reason) {
        Map<String, Object> copy = new LinkedHashMap<>(product);
        copy.put("reason", reason);
        return copy;
    }

    private List<Map<String, Object>> getProductsByQuery(String query, Map<String, Double> categorySpending, List<String> goalTexts) {
        Map<Integer, Map<String, Object>> uniqueProducts = new LinkedHashMap<>();

        // 1. Prioritize products matching top spending categories
        categorySpending.entrySet().stream()
                .sorted(Map.Entry.<String, Double>comparingByValue().reversed())
                .limit(3)
                .forEach(entry -> {
                    String userCategory = entry.getKey();
                    double spend = entry.getValue();
                    findMatchingCategoryKey(userCategory).ifPresent(key -> {
                        String reason = String.format("Based on $%.0f in %s spending", spend, userCategory);
                        for (Map<String, Object> product : PRODUCT_DATABASE.get(key)) {
                            uniqueProducts.putIfAbsent((Integer) product.get("id"), withReason(product, reason));
                        }
                    });
                });

        // 2. Prioritize products matching active goals
        for (String goal : goalTexts) {
            String lowerGoal = goal.toLowerCase();
            if (lowerGoal.contains("travel")) {
                for (Map<String, Object> product : PRODUCT_DATABASE.get("Travel")) {
                    uniqueProducts.putIfAbsent((Integer) product.get("id"), withReason(product, "Supports your \"" + goal + "\" goal"));
                }
            }
            if (lowerGoal.contains("house") || lowerGoal.contains("home")) {
                for (Map<String, Object> product : PRODUCT_DATABASE.get("Rent")) {
                    uniqueProducts.putIfAbsent((Integer) product.get("id"), withReason(product, "Supports your \"" + goal + "\" goal"));
                }
            }
            if (lowerGoal.contains("fitness") || lowerGoal.contains("health") || lowerGoal.contains("exercise")) {
                PRODUCT_DATABASE.get("default").stream()
                        .filter(p -> String.valueOf(p.get("name")).toLowerCase().contains("tracker"))
                        .forEach(p -> uniqueProducts.putIfAbsent((Integer) p.get("id"), withReason(p, "Matches your health goal")));
            }
        }

        // 3. Match products against search query keywords
        if (query != null && !query.isBlank()) {
            List<String> keywords = Arrays.stream(query.toLowerCase().split("[,\\s]+"))
                    .map(String::trim)
                    .filter(k -> k.length() >= 3)
                    .collect(Collectors.toList());

            if (!keywords.isEmpty()) {
                for (Map.Entry<String, List<Map<String, Object>>> entry : PRODUCT_DATABASE.entrySet()) {
                    for (Map<String, Object> product : entry.getValue()) {
                        String searchable = (product.get("name") + " " + product.get("description") + " " + product.get("category")).toLowerCase();
                        if (keywords.stream().anyMatch(searchable::contains)) {
                            uniqueProducts.putIfAbsent((Integer) product.get("id"), withReason(product, "Matches your spending profile"));
                        }
                    }
                }
            }
        }

        // 4. Fill remaining catalog
        for (List<Map<String, Object>> categoryProducts : PRODUCT_DATABASE.values()) {
            for (Map<String, Object> product : categoryProducts) {
                uniqueProducts.putIfAbsent((Integer) product.get("id"), withReason(product, "Recommended financial & savings pick"));
            }
        }

        return new ArrayList<>(uniqueProducts.values());
    }
}
