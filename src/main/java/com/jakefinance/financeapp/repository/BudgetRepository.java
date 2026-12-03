package com.jakefinance.financeapp.repository;

import com.jakefinance.financeapp.model.Budget;
import com.jakefinance.financeapp.model.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface BudgetRepository extends JpaRepository<Budget, Long> {
    List<Budget> findByUser(User user);
    Optional<Budget> findByUserAndMonthKey(User user, String monthKey);
}
