package com.jakefinance.financeapp.repository;

import com.jakefinance.financeapp.model.Account;
import com.jakefinance.financeapp.model.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface AccountRepository extends JpaRepository<Account, Long> {
    List<Account> findByUserOrderByIdAsc(User user);
    Optional<Account> findByUserAndNameIgnoreCase(User user, String name);
}
