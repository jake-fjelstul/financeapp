package com.jakefinance.financeapp.controller;

import com.jakefinance.financeapp.service.PlaidService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.Map;

@RestController
@RequestMapping("/api/plaid")
public class PlaidController {

    private final PlaidService plaidService;

    public PlaidController(PlaidService plaidService) {
        this.plaidService = plaidService;
    }

    @GetMapping("/status")
    public ResponseEntity<?> getStatus(Principal principal) {
        return ResponseEntity.ok(plaidService.getStatus(principal.getName()));
    }

    @PostMapping("/create-link-token")
    public ResponseEntity<?> createLinkToken(Principal principal) {
        try {
            return ResponseEntity.ok(plaidService.createLinkToken(principal.getName()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/exchange-token")
    public ResponseEntity<?> exchangeToken(@RequestBody Map<String, String> payload, Principal principal) {
        try {
            return ResponseEntity.ok(plaidService.exchangePublicToken(payload, principal.getName()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/connections/{id}/sync")
    public ResponseEntity<?> syncConnection(@PathVariable Long id, Principal principal) {
        try {
            return ResponseEntity.ok(plaidService.syncConnection(id, principal.getName()));
        } catch (SecurityException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        }
    }

    @DeleteMapping("/connections/{id}")
    public ResponseEntity<?> disconnect(@PathVariable Long id, Principal principal) {
        try {
            plaidService.disconnect(id, principal.getName());
            return ResponseEntity.ok(Map.of("message", "Bank disconnected"));
        } catch (SecurityException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", e.getMessage()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        }
    }
}
