package com.jakefinance.financeapp.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "plaid_connections")
public class PlaidConnection {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String itemId;

    @Column(nullable = false)
    @JsonIgnore
    private String accessToken;

    @Column(nullable = false)
    private String institutionName;

    private String institutionId;

    @Column(columnDefinition = "TEXT")
    private String syncCursor;

    private LocalDateTime lastSyncedAt;

    @Column(nullable = false)
    private Boolean demoMode = false;

    @Column(nullable = false)
    private LocalDate createdAt = LocalDate.now();

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id")
    @JsonIgnore
    private User user;

    public PlaidConnection() {}

    public Long getId() { return id; }
    public String getItemId() { return itemId; }
    public String getAccessToken() { return accessToken; }
    public String getInstitutionName() { return institutionName; }
    public String getInstitutionId() { return institutionId; }
    public String getSyncCursor() { return syncCursor; }
    public LocalDateTime getLastSyncedAt() { return lastSyncedAt; }
    public Boolean getDemoMode() { return demoMode; }
    public LocalDate getCreatedAt() { return createdAt; }
    public User getUser() { return user; }

    public void setId(Long id) { this.id = id; }
    public void setItemId(String itemId) { this.itemId = itemId; }
    public void setAccessToken(String accessToken) { this.accessToken = accessToken; }
    public void setInstitutionName(String institutionName) { this.institutionName = institutionName; }
    public void setInstitutionId(String institutionId) { this.institutionId = institutionId; }
    public void setSyncCursor(String syncCursor) { this.syncCursor = syncCursor; }
    public void setLastSyncedAt(LocalDateTime lastSyncedAt) { this.lastSyncedAt = lastSyncedAt; }
    public void setDemoMode(Boolean demoMode) { this.demoMode = demoMode; }
    public void setCreatedAt(LocalDate createdAt) { this.createdAt = createdAt; }
    public void setUser(User user) { this.user = user; }
}
