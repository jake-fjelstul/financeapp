package com.jakefinance.financeapp.service;

import com.jakefinance.financeapp.model.Goal;
import com.jakefinance.financeapp.model.User;
import com.jakefinance.financeapp.repository.GoalRepository;
import com.jakefinance.financeapp.repository.UserRepository;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

@Service
public class GoalService {

    private final GoalRepository goalRepository;
    private final UserRepository userRepository;

    public GoalService(GoalRepository goalRepository, UserRepository userRepository) {
        this.goalRepository = goalRepository;
        this.userRepository = userRepository;
    }

    public List<Goal> getAllGoals(String email) {
        User user = getUserByEmail(email);
        return goalRepository.findByUser(user);
    }

    public Goal addGoal(Goal goal, String email) {
        User user = getUserByEmail(email);
        goal.setUser(user);

        if (goal.getCreatedAt() == null) {
            goal.setCreatedAt(LocalDate.now());
        }

        if (goal.getCurrentAmount() == null || !Double.isFinite(goal.getCurrentAmount())) {
            goal.setCurrentAmount(0.0);
        } else {
            goal.setCurrentAmount(Math.max(0.0, goal.getCurrentAmount()));
        }

        if (goal.getTargetAmount() != null) {
            if (!Double.isFinite(goal.getTargetAmount()) || goal.getTargetAmount() < 0) {
                goal.setTargetAmount(null);
            }
        }

        if (goal.getCompleted() == null) {
            goal.setCompleted(false);
        }

        if (goal.getTargetAmount() != null && goal.getTargetAmount() > 0
                && goal.getCurrentAmount() >= goal.getTargetAmount()) {
            goal.setCompleted(true);
        }

        if (Boolean.TRUE.equals(goal.getCompleted())) {
            if (goal.getCompletedAt() == null) {
                goal.setCompletedAt(LocalDate.now());
            }
        } else {
            goal.setCompletedAt(null);
        }

        return goalRepository.save(goal);
    }

    public Optional<Goal> getGoal(Long id) {
        return goalRepository.findById(id);
    }

    public Goal updateGoal(Long id, Goal goalUpdate, String email) {
        User user = getUserByEmail(email);
        Goal goal = goalRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Goal not found"));

        if (goal.getUser() == null || !goal.getUser().getId().equals(user.getId())) {
            throw new SecurityException("Goal does not belong to user");
        }

        if (goalUpdate.getText() != null && !goalUpdate.getText().trim().isEmpty()) {
            goal.setText(goalUpdate.getText().trim());
        }
        if (goalUpdate.getSteps() != null) {
            goal.setSteps(goalUpdate.getSteps());
        }
        if (goalUpdate.getTimeframe() != null) {
            goal.setTimeframe(goalUpdate.getTimeframe());
        }
        if (goalUpdate.getTargetAmount() != null) {
            goal.setTargetAmount(Math.max(0.0, goalUpdate.getTargetAmount()));
        }
        if (goalUpdate.getCurrentAmount() != null) {
            goal.setCurrentAmount(Math.max(0.0, goalUpdate.getCurrentAmount()));
        }
        if (goalUpdate.getTargetDate() != null) {
            goal.setTargetDate(goalUpdate.getTargetDate());
        }
        if (goalUpdate.getCompleted() != null) {
            goal.setCompleted(goalUpdate.getCompleted());
            if (goalUpdate.getCompleted() && goal.getCompletedAt() == null) {
                goal.setCompletedAt(LocalDate.now());
            } else if (!goalUpdate.getCompleted()) {
                goal.setCompletedAt(null);
            }
        }

        return goalRepository.save(goal);
    }

    public Goal contributeToGoal(Long id, double amount, String email) {
        if (!Double.isFinite(amount) || amount <= 0) {
            throw new IllegalArgumentException("Contribution amount must be positive");
        }

        User user = getUserByEmail(email);
        Goal goal = goalRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Goal not found"));

        if (goal.getUser() == null || !goal.getUser().getId().equals(user.getId())) {
            throw new SecurityException("Goal does not belong to user");
        }

        double current = goal.getCurrentAmount() != null ? goal.getCurrentAmount() : 0.0;
        double updatedAmount = Math.round((current + amount) * 100.0) / 100.0;
        goal.setCurrentAmount(updatedAmount);

        if (goal.getTargetAmount() != null && goal.getTargetAmount() > 0 && updatedAmount >= goal.getTargetAmount()) {
            goal.setCompleted(true);
            if (goal.getCompletedAt() == null) {
                goal.setCompletedAt(LocalDate.now());
            }
        }

        return goalRepository.save(goal);
    }

    public void deleteGoal(Long id, String email) {
        User user = getUserByEmail(email);
        Goal goal = goalRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Goal not found"));

        if (goal.getUser() == null || !goal.getUser().getId().equals(user.getId())) {
            throw new SecurityException("Goal does not belong to user");
        }

        goalRepository.deleteById(id);
    }

    private User getUserByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new IllegalArgumentException("User not found for email: " + email));
    }
}
