package com.jakefinance.financeapp.controller;

import com.jakefinance.financeapp.model.User;
import com.jakefinance.financeapp.service.AuthService;
import com.jakefinance.financeapp.service.JwtService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final JwtService jwtService;

    public AuthController(AuthService authService, JwtService jwtService) {
        this.authService = authService;
        this.jwtService = jwtService;
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody Map<String, String> userData) {
        String email = userData != null ? userData.get("email") : null;
        String password = userData != null ? userData.get("password") : null;
        String firstName = userData != null ? userData.get("firstName") : null;
        String lastName = userData != null ? userData.get("lastName") : null;

        try {
            User newUser = authService.register(email, password, firstName, lastName);
            String newUserFirstName = newUser.getFirstName();

            Map<String, Object> response = new HashMap<>();
            response.put("message", "User registered successfully");
            response.put("email", newUser.getEmail());
            response.put("firstName", (newUserFirstName != null && !newUserFirstName.trim().isEmpty()) ? newUserFirstName.trim() : "");

            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> userData) {
        String email = userData != null ? userData.get("email") : null;
        String password = userData != null ? userData.get("password") : null;

        try {
            User user = authService.login(email, password);
            String token = jwtService.generateToken(user.getEmail());
            String userFirstName = user.getFirstName();

            Map<String, Object> response = new HashMap<>();
            response.put("message", "Login successful");
            response.put("email", user.getEmail());
            response.put("token", token);
            response.put("firstName", (userFirstName != null && !userFirstName.trim().isEmpty()) ? userFirstName.trim() : "");

            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
}
