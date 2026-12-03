package com.jakefinance.financeapp.controller;

import com.jakefinance.financeapp.model.User;
import com.jakefinance.financeapp.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.HashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/user")
public class UserController {

    private final UserRepository userRepository;

    public UserController(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @GetMapping("/profile")
    public ResponseEntity<?> getProfile(Principal principal) {
        User user = userRepository.findByEmail(principal.getName())
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        Map<String, Object> response = new HashMap<>();
        response.put("email", user.getEmail());
        response.put("firstName", user.getFirstName() != null ? user.getFirstName() : "");
        response.put("lastName", user.getLastName() != null ? user.getLastName() : "");
        return ResponseEntity.ok(response);
    }

    @PutMapping("/profile")
    public ResponseEntity<?> updateProfile(@RequestBody Map<String, String> payload, Principal principal) {
        User user = userRepository.findByEmail(principal.getName())
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        String firstName = payload != null ? payload.get("firstName") : null;
        String lastName = payload != null ? payload.get("lastName") : null;

        if (firstName != null) {
            if (firstName.trim().isEmpty()) {
                return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                        .body(Map.of("error", "First name cannot be empty"));
            }
            user.setFirstName(firstName.trim());
        }
        if (lastName != null) {
            user.setLastName(lastName.trim());
        }

        User saved = userRepository.save(user);
        Map<String, Object> response = new HashMap<>();
        response.put("email", saved.getEmail());
        response.put("firstName", saved.getFirstName() != null ? saved.getFirstName() : "");
        response.put("lastName", saved.getLastName() != null ? saved.getLastName() : "");
        return ResponseEntity.ok(response);
    }
}
