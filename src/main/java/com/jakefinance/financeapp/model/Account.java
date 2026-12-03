package com.jakefinance.financeapp.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;

import java.time.LocalDate;

@Entity
@Table(name = "accounts")
public class Account {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    private String type = "CHECKING"; // CHECKING, SAVINGS, CREDIT, INVESTMENT, CASH

    @Column(nullable = false)
    private Double startingBalance = 0.0;

    @Column(nullable = false)
    private Boolean archived = false;

    @Column(nullable = false)
    private LocalDate createdAt = LocalDate.now();

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id")
    @JsonIgnore
    private User user;

    public Account() {}

    public Account(String name, String type, Double startingBalance, User user) {
        this.name = name;
        this.type = type != null ? type : "CHECKING";
        this.startingBalance = startingBalance != null ? startingBalance : 0.0;
        this.archived = false;
        this.createdAt = LocalDate.now();
        this.user = user;
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    public String getType() { return type; }
    public Double getStartingBalance() { return startingBalance; }
    public Boolean getArchived() { return archived; }
    public LocalDate getCreatedAt() { return createdAt; }
    public User getUser() { return user; }

    public void setId(Long id) { this.id = id; }
    public void setName(String name) { this.name = name; }
    public void setType(String type) { this.type = type; }
    public void setStartingBalance(Double startingBalance) { this.startingBalance = startingBalance; }
    public void setArchived(Boolean archived) { this.archived = archived; }
    public void setCreatedAt(LocalDate createdAt) { this.createdAt = createdAt; }
    public void setUser(User user) { this.user = user; }
}
