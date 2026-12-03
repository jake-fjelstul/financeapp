package com.jakefinance.financeapp.controller;

import com.jakefinance.financeapp.service.BudgetService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.Map;

@RestController
@RequestMapping("/api/budgets")
public class BudgetController {

    private final BudgetService budgetService;

    public BudgetController(BudgetService budgetService) {
        this.budgetService = budgetService;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> getAllBudgets(Principal principal) {
        return ResponseEntity.ok(budgetService.getAllBudgets(principal.getName()));
    }

    @PutMapping("/{monthKey}")
    public ResponseEntity<?> upsertBudget(@PathVariable String monthKey,
                                          @RequestBody Map<String, Object> payload,
                                          Principal principal) {
        try {
            Map<String, Object> saved = budgetService.upsertBudget(monthKey, payload, principal.getName());
            return ResponseEntity.ok(saved);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        }
    }
}
