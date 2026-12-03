package com.jakefinance.financeapp;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.jakefinance.financeapp.controller.TransactionController;
import com.jakefinance.financeapp.controller.UserController;
import com.jakefinance.financeapp.model.Account;
import com.jakefinance.financeapp.model.Budget;
import com.jakefinance.financeapp.model.Goal;
import com.jakefinance.financeapp.model.PlaidConnection;
import com.jakefinance.financeapp.model.Transaction;
import com.jakefinance.financeapp.model.User;
import com.jakefinance.financeapp.repository.AccountRepository;
import com.jakefinance.financeapp.repository.BudgetRepository;
import com.jakefinance.financeapp.repository.GoalRepository;
import com.jakefinance.financeapp.repository.PlaidConnectionRepository;
import com.jakefinance.financeapp.repository.TransactionRepository;
import com.jakefinance.financeapp.repository.UserRepository;
import com.jakefinance.financeapp.service.AccountService;
import com.jakefinance.financeapp.service.BudgetService;
import com.jakefinance.financeapp.service.GoalService;
import com.jakefinance.financeapp.service.JwtService;
import com.jakefinance.financeapp.service.PlaidService;
import com.jakefinance.financeapp.service.RecommendationService;
import com.jakefinance.financeapp.service.TransactionService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.*;

class BackendFixesTest {

    @Test
    void jwtServiceValidatesAndExtractsSubject() {
        JwtService jwtService = new JwtService("test-secret-key-that-is-over-256-bits-long-1234");
        String token = jwtService.generateToken("alice@example.com");

        assertTrue(jwtService.isTokenValid(token));
        assertTrue(jwtService.isTokenValid(token, "alice@example.com"));
        assertEquals("alice@example.com", jwtService.extractEmail(token));
        assertFalse(jwtService.isTokenValid("invalid.token.value"));
    }

    @Test
    void deleteTransactionRejectsDifferentOwner() {
        TransactionRepository txRepo = mock(TransactionRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        TransactionService service = new TransactionService(txRepo, userRepo);

        User owner = new User("owner@example.com", "hashed");
        User attacker = new User("attacker@example.com", "hashed");
        setId(owner, 1L);
        setId(attacker, 2L);

        Transaction tx = new Transaction("Coffee", 5.0, "expense", "Food", "Checking", LocalDate.now(), "", owner);
        when(userRepo.findByEmail("attacker@example.com")).thenReturn(Optional.of(attacker));
        when(txRepo.findById(10L)).thenReturn(Optional.of(tx));

        assertThrows(SecurityException.class, () -> service.deleteTransaction(10L, "attacker@example.com"));
        verify(txRepo, never()).deleteById(any());
    }

    @Test
    void updateTransactionRejectsSameAccountTransferAndUpdatesValidFields() {
        TransactionRepository txRepo = mock(TransactionRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        TransactionService service = new TransactionService(txRepo, userRepo);

        User user = new User("user@example.com", "hashed");
        setId(user, 1L);

        Transaction existing = new Transaction("Old", 10.0, "expense", "Food", "Checking", LocalDate.now(), "", user);
        setId(existing, 5L);

        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(txRepo.findById(5L)).thenReturn(Optional.of(existing));
        when(txRepo.save(any(Transaction.class))).thenAnswer(inv -> inv.getArgument(0));

        Transaction invalidTransfer = new Transaction("Move", 50.0, "transfer", "Transfer", "Checking", LocalDate.now(), "", user);
        invalidTransfer.setToAccount("Checking");
        assertThrows(IllegalArgumentException.class, () -> service.updateTransaction(5L, invalidTransfer, "user@example.com"));

        Transaction validUpdate = new Transaction("Rent", 1200.0, "expense", "Housing", "Checking", LocalDate.of(2025, 12, 1), "Dec rent", user);
        validUpdate.setIsRecurring(true);
        validUpdate.setRecurringFrequency("MONTHLY");

        Transaction saved = service.updateTransaction(5L, validUpdate, "user@example.com");
        assertEquals("Rent", saved.getTitle());
        assertEquals(1200.0, saved.getAmount());
        assertTrue(saved.getIsRecurring());
        assertEquals("MONTHLY", saved.getRecurringFrequency());
    }

    @Test
    void accountServiceComputesTwoSidedTransfersAndStartingBalances() {
        AccountRepository accRepo = mock(AccountRepository.class);
        TransactionRepository txRepo = mock(TransactionRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        User user = new User("user@example.com", "hashed");
        setId(user, 1L);

        Account checking = new Account("Checking", "CHECKING", 1000.0, user);
        setId(checking, 1L);
        Account savings = new Account("Savings", "SAVINGS", 500.0, user);
        setId(savings, 2L);

        Transaction transfer = new Transaction("Monthly Save", 250.0, "transfer", "Transfer", "Checking", LocalDate.now(), "", user);
        transfer.setToAccount("Savings");

        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(accRepo.findByUserOrderByIdAsc(user)).thenReturn(List.of(checking, savings));
        when(transactionRepositoryFind(txRepo, user)).thenReturn(List.of(transfer));

        AccountService accountService = new AccountService(accRepo, txRepo, userRepo);
        List<Map<String, Object>> result = accountService.getAccountsWithBalances("user@example.com");

        assertEquals(2, result.size());
        assertEquals(750.0, result.get(0).get("balance"));
        assertEquals(750.0, result.get(1).get("balance"));
    }

    private List<Transaction> transactionRepositoryFind(TransactionRepository txRepo, User user) {
        return txRepo.findByUser(user);
    }

    @Test
    void budgetServiceUpsertsAndReadsMonthlyBudgets() {
        BudgetRepository budgetRepo = mock(BudgetRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        User user = new User("user@example.com", "hashed");
        setId(user, 1L);

        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(budgetRepo.findByUserAndMonthKey(user, "2026-12")).thenReturn(Optional.empty());
        when(budgetRepo.save(any(Budget.class))).thenAnswer(inv -> {
            Budget b = inv.getArgument(0);
            setId(b, 9L);
            return b;
        });

        BudgetService budgetService = new BudgetService(budgetRepo, userRepo, new ObjectMapper());
        Map<String, Object> saved = budgetService.upsertBudget(
                "2026-12",
                Map.of("expectedIncome", 5500, "categories", Map.of("Food", Map.of("value", 600, "isPercentage", false))),
                "user@example.com"
        );

        assertEquals("2026-12", saved.get("monthKey"));
        assertEquals(5500.0, saved.get("expectedIncome"));
        assertNotNull(saved.get("categories"));
    }

    @Test
    void csvImportSupportsIsoDatesAliasesAndQuotedCommas() {
        TransactionRepository txRepo = mock(TransactionRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        User user = new User("user@example.com", "hashed");
        setId(user, 1L);

        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(txRepo.saveAll(anyList())).thenAnswer(inv -> inv.getArgument(0));

        TransactionService txService = new TransactionService(txRepo, userRepo);
        ObjectMapper mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        TransactionController controller = new TransactionController(txService, mapper);

        String csv = "\uFEFFDate,Amount,Description,Category,Type,Account,Note\n"
                + "2025-12-01,24.50,\"Groceries, snacks\",Food,expense,Checking,\"Weekly, essentials\"\n"
                + "12/2/2025,100.00,Bonus,Salary,income,Savings,\n";

        MockMultipartFile file = new MockMultipartFile(
                "file", "transactions.csv", "text/csv", csv.getBytes(StandardCharsets.UTF_8));
        Principal principal = () -> "user@example.com";

        ResponseEntity<Map<String, Object>> response = controller.importTransactions(file, principal);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(2, response.getBody().get("imported"));
    }

    @Test
    void goalServiceHandlesCreationAndContributions() {
        GoalRepository goalRepo = mock(GoalRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        User user = new User("user@example.com", "hashed");
        setId(user, 1L);
        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(goalRepo.save(any(Goal.class))).thenAnswer(inv -> inv.getArgument(0));

        GoalService goalService = new GoalService(goalRepo, userRepo);
        Goal goal = new Goal();
        goal.setText("Emergency fund");
        goal.setTargetAmount(1000.0);
        goal.setCurrentAmount(800.0);
        goal.setUser(user);
        setId(goal, 12L);

        when(goalRepo.findById(12L)).thenReturn(Optional.of(goal));

        Goal updated = goalService.contributeToGoal(12L, 250.0, "user@example.com");
        assertEquals(1050.0, updated.getCurrentAmount());
        assertTrue(updated.getCompleted());
        assertNotNull(updated.getCompletedAt());
    }

    @Test
    void recommendationServiceHandlesNullGoalCompletedAndCaseInsensitiveCategories() {
        TransactionRepository txRepo = mock(TransactionRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        GoalRepository goalRepo = mock(GoalRepository.class);
        User user = new User("user@example.com", "hashed");
        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.of(user));

        Transaction tx = new Transaction("Lunch", 15.0, "expense", "food", "Checking", LocalDate.now(), "", user);
        when(txRepo.findByUser(user)).thenReturn(List.of(tx));

        Goal goalWithNullCompleted = new Goal();
        goalWithNullCompleted.setText("Save for travel");
        goalWithNullCompleted.setCompleted(null);
        when(goalRepo.findByUser(user)).thenReturn(List.of(goalWithNullCompleted));

        TransactionService txService = new TransactionService(txRepo, userRepo);
        RecommendationService recService = new RecommendationService(
                txService, goalRepo, userRepo, new ObjectMapper());

        Map<String, Object> result = recService.getRecommendations("user@example.com", 0, 12);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> products = (List<Map<String, Object>>) result.get("products");
        assertFalse(products.isEmpty());
        assertEquals(1, products.get(0).get("id"));
        assertNotNull(products.get(0).get("reason"));
    }

    @Test
    void userControllerUpdatesProfile() {
        UserRepository userRepo = mock(UserRepository.class);
        User user = new User("user@example.com", "hashed", "Old", "Name");
        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(userRepo.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        UserController controller = new UserController(userRepo);
        Principal principal = () -> "user@example.com";

        ResponseEntity<?> resp = controller.updateProfile(
                Map.of("firstName", "Jake", "lastName", "Smith"),
                principal
        );
        assertEquals(HttpStatus.OK, resp.getStatusCode());
        @SuppressWarnings("unchecked")
        Map<String, Object> body = (Map<String, Object>) resp.getBody();
        assertEquals("Jake", body.get("firstName"));
        assertEquals("Smith", body.get("lastName"));
    }

    @Test
    void transactionServiceBulkOperationsAndImportBatchSkipDuplicates() {
        TransactionRepository txRepo = mock(TransactionRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        User user = new User("user@example.com", "hashed");
        setId(user, 1L);

        Transaction t1 = new Transaction("Coffee", 5.0, "expense", "Food", "Checking", LocalDate.of(2026, 12, 1), "", user);
        setId(t1, 1L);
        Transaction t2 = new Transaction("Bagel", 4.0, "expense", "Food", "Checking", LocalDate.of(2026, 12, 2), "", user);
        setId(t2, 2L);

        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(txRepo.findByUserAndIdIn(user, List.of(1L, 2L))).thenReturn(List.of(t1, t2));
        when(txRepo.findByUser(user)).thenReturn(List.of(t1));
        when(txRepo.saveAll(anyList())).thenAnswer(inv -> inv.getArgument(0));

        TransactionService service = new TransactionService(txRepo, userRepo);

        int updated = service.bulkUpdate(List.of(1L, 2L), Map.of("category", "Dining", "isRecurring", true), "user@example.com");
        assertEquals(2, updated);
        assertEquals("Dining", t1.getCategory());
        assertTrue(t2.getIsRecurring());

        int deleted = service.bulkDelete(List.of(1L, 2L), "user@example.com");
        assertEquals(2, deleted);
        verify(txRepo).deleteAllInBatch(List.of(t1, t2));

        Transaction dup = new Transaction("Coffee", 5.0, "expense", "Food", "Checking", LocalDate.of(2026, 12, 1), "", null);
        Transaction fresh = new Transaction("Groceries", 50.0, "expense", "Groceries", "Checking", LocalDate.of(2026, 12, 3), "", null);
        Map<String, Object> importRes = service.importBatch(List.of(dup, fresh), true, "user@example.com");
        assertEquals(1, importRes.get("imported"));
        assertEquals(1, importRes.get("skippedDuplicates"));
    }

    @Test
    void plaidServiceDemoConnectAndSyncCreatesAccountsAndDeduplicates() throws Exception {
        PlaidConnectionRepository connRepo = mock(PlaidConnectionRepository.class);
        AccountRepository accRepo = mock(AccountRepository.class);
        TransactionRepository txRepo = mock(TransactionRepository.class);
        UserRepository userRepo = mock(UserRepository.class);

        User user = new User("user@example.com", "hashed");
        setId(user, 1L);

        when(userRepo.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(connRepo.save(any(PlaidConnection.class))).thenAnswer(inv -> {
            PlaidConnection c = inv.getArgument(0);
            if (c.getId() == null) setId(c, 7L);
            return c;
        });
        when(accRepo.findByUserAndNameIgnoreCase(eq(user), anyString())).thenReturn(Optional.empty());
        when(accRepo.save(any(Account.class))).thenAnswer(inv -> inv.getArgument(0));
        when(txRepo.findByUserAndExternalId(eq(user), anyString())).thenReturn(Optional.empty());
        when(txRepo.save(any(Transaction.class))).thenAnswer(inv -> inv.getArgument(0));

        PlaidService plaidService = new PlaidService(
                connRepo, accRepo, txRepo, userRepo, new ObjectMapper(), "", "", "sandbox");

        assertFalse(plaidService.isConfigured());
        Map<String, Object> linkResp = plaidService.createLinkToken("user@example.com");
        assertEquals(true, linkResp.get("demoMode"));

        Map<String, Object> exchangeResp = plaidService.exchangePublicToken(
                Map.of("institutionName", "Chase", "demoMode", "true"),
                "user@example.com"
        );
        assertEquals("Chase", exchangeResp.get("institutionName"));
        assertTrue(((Integer) exchangeResp.get("added")) >= 9);
    }

    private static void setId(Object entity, Long id) {
        try {
            var field = entity.getClass().getDeclaredField("id");
            field.setAccessible(true);
            field.set(entity, id);
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }
}
