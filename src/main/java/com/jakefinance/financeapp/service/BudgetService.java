package com.jakefinance.financeapp.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jakefinance.financeapp.model.Budget;
import com.jakefinance.financeapp.model.User;
import com.jakefinance.financeapp.repository.BudgetRepository;
import com.jakefinance.financeapp.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
public class BudgetService {

    private final BudgetRepository budgetRepository;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    public BudgetService(BudgetRepository budgetRepository,
                         UserRepository userRepository,
                         ObjectMapper objectMapper) {
        this.budgetRepository = budgetRepository;
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
    }

    public Map<String, Object> getAllBudgets(String email) {
        User user = getUserByEmail(email);
        List<Budget> budgets = budgetRepository.findByUser(user);
        Map<String, Object> result = new LinkedHashMap<>();

        for (Budget b : budgets) {
            result.put(b.getMonthKey(), toResponseMap(b));
        }
        return result;
    }

    @Transactional
    public Map<String, Object> upsertBudget(String monthKey, Map<String, Object> payload, String email) {
        if (monthKey == null || !monthKey.matches("^\\d{4}-\\d{2}$")) {
            throw new IllegalArgumentException("Invalid month format. Expected YYYY-MM");
        }

        User user = getUserByEmail(email);
        Budget budget = budgetRepository.findByUserAndMonthKey(user, monthKey)
                .orElseGet(() -> new Budget(monthKey, 0.0, "{}", user));

        Object expectedIncomeObj = payload.get("expectedIncome");
        if (expectedIncomeObj instanceof Number num) {
            budget.setExpectedIncome(Math.max(0.0, num.doubleValue()));
        } else if (expectedIncomeObj != null) {
            budget.setExpectedIncome(Math.max(0.0, Double.parseDouble(expectedIncomeObj.toString())));
        }

        Object categoriesObj = payload.get("categories");
        if (categoriesObj != null) {
            try {
                budget.setCategoriesJson(objectMapper.writeValueAsString(categoriesObj));
            } catch (Exception e) {
                throw new IllegalArgumentException("Invalid categories payload");
            }
        }

        Budget saved = budgetRepository.save(budget);
        return toResponseMap(saved);
    }

    private Map<String, Object> toResponseMap(Budget budget) {
        Map<String, Object> categories = new LinkedHashMap<>();
        try {
            if (budget.getCategoriesJson() != null && !budget.getCategoriesJson().isBlank()) {
                categories = objectMapper.readValue(
                        budget.getCategoriesJson(),
                        new TypeReference<Map<String, Object>>() {}
                );
            }
        } catch (Exception ignored) {
            categories = new LinkedHashMap<>();
        }

        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", budget.getId());
        map.put("monthKey", budget.getMonthKey());
        map.put("expectedIncome", budget.getExpectedIncome() != null ? budget.getExpectedIncome() : 0.0);
        map.put("categories", categories);
        return map;
    }

    private User getUserByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("User not found for email: " + email));
    }
}
