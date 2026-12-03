package com.jakefinance.financeapp.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;

@Entity
@Table(
    name = "budgets",
    uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "monthKey"})
)
public class Budget {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 7)
    private String monthKey; // YYYY-MM

    @Column(nullable = false)
    private Double expectedIncome = 0.0;

    @Column(columnDefinition = "TEXT")
    private String categoriesJson = "{}"; // JSON map: { category: { value: number, isPercentage: boolean } }

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id")
    @JsonIgnore
    private User user;

    public Budget() {}

    public Budget(String monthKey, Double expectedIncome, String categoriesJson, User user) {
        this.monthKey = monthKey;
        this.expectedIncome = expectedIncome != null ? expectedIncome : 0.0;
        this.categoriesJson = categoriesJson != null ? categoriesJson : "{}";
        this.user = user;
    }

    public Long getId() { return id; }
    public String getMonthKey() { return monthKey; }
    public Double getExpectedIncome() { return expectedIncome; }
    public String getCategoriesJson() { return categoriesJson; }
    public User getUser() { return user; }

    public void setId(Long id) { this.id = id; }
    public void setMonthKey(String monthKey) { this.monthKey = monthKey; }
    public void setExpectedIncome(Double expectedIncome) { this.expectedIncome = expectedIncome; }
    public void setCategoriesJson(String categoriesJson) { this.categoriesJson = categoriesJson; }
    public void setUser(User user) { this.user = user; }
}
