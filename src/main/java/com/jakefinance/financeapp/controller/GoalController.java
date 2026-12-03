package com.jakefinance.financeapp.controller;

import com.jakefinance.financeapp.model.Goal;
import com.jakefinance.financeapp.service.GoalService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/goals")
public class GoalController {

    private final GoalService goalService;

    public GoalController(GoalService goalService) {
        this.goalService = goalService;
    }

    @GetMapping
    public ResponseEntity<List<Goal>> getAllGoals(Principal principal) {
        String email = principal.getName();
        List<Goal> goals = goalService.getAllGoals(email);
        return ResponseEntity.ok(goals);
    }

    @PostMapping
    public ResponseEntity<?> addGoal(@RequestBody Goal goal, Principal principal) {
        try {
            String email = principal.getName();

            if (goal.getText() == null || goal.getText().trim().isEmpty()) {
                return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                        .body(Map.of("error", "Goal name is required"));
            }

            if (goal.getCompleted() == null) {
                goal.setCompleted(false);
            }

            Goal saved = goalService.addGoal(goal, email);
            return ResponseEntity.status(HttpStatus.CREATED).body(saved);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Failed to create goal: " + e.getMessage()));
        }
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateGoal(@PathVariable Long id,
                                        @RequestBody Goal goalUpdate,
                                        Principal principal) {
        try {
            String email = principal.getName();
            Goal updated = goalService.updateGoal(id, goalUpdate, email);
            return ResponseEntity.ok(updated);
        } catch (SecurityException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", e.getMessage()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/{id}/contribute")
    public ResponseEntity<?> contributeToGoal(@PathVariable Long id,
                                              @RequestBody Map<String, Object> payload,
                                              Principal principal) {
        try {
            Object rawAmt = payload != null ? payload.get("amount") : null;
            if (rawAmt == null) {
                return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                        .body(Map.of("error", "Amount is required"));
            }
            double amount = Double.parseDouble(rawAmt.toString());
            Goal updated = goalService.contributeToGoal(id, amount, principal.getName());
            return ResponseEntity.ok(updated);
        } catch (SecurityException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", e.getMessage()));
        } catch (IllegalArgumentException e) {
            HttpStatus status = "Goal not found".equals(e.getMessage())
                    ? HttpStatus.NOT_FOUND
                    : HttpStatus.BAD_REQUEST;
            return ResponseEntity.status(status)
                    .body(Map.of("error", e.getMessage()));
        }
    }

    @PutMapping("/{id}/complete")
    public ResponseEntity<?> completeGoal(@PathVariable Long id, Principal principal) {
        try {
            String email = principal.getName();
            Goal goalUpdate = new Goal();
            goalUpdate.setCompleted(true);
            Goal updated = goalService.updateGoal(id, goalUpdate, email);
            return ResponseEntity.ok(updated);
        } catch (SecurityException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", e.getMessage()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", e.getMessage()));
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, String>> deleteGoal(@PathVariable Long id, Principal principal) {
        try {
            String email = principal.getName();
            goalService.deleteGoal(id, email);
            return ResponseEntity.ok(Map.of("message", "Goal deleted successfully"));
        } catch (SecurityException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", e.getMessage()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", e.getMessage()));
        }
    }
}
