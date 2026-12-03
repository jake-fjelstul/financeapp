package com.jakefinance.financeapp.repository;

import com.jakefinance.financeapp.model.PlaidConnection;
import com.jakefinance.financeapp.model.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface PlaidConnectionRepository extends JpaRepository<PlaidConnection, Long> {
    List<PlaidConnection> findByUserOrderByIdDesc(User user);
}
