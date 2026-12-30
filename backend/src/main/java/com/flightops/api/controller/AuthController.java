package com.flightops.api.controller;

import com.flightops.api.security.JwtService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
@CrossOrigin(origins = "http://localhost:5173", exposedHeaders = "X-Cache")
public class AuthController {

    private final JdbcTemplate jdbc;
    private final PasswordEncoder encoder;
    private final JwtService jwtService;

    public AuthController(JdbcTemplate jdbc, PasswordEncoder encoder, JwtService jwtService) {
        this.jdbc = jdbc;
        this.encoder = encoder;
        this.jwtService = jwtService;
    }

    public record RegisterRequest(String email, String password, String fullName) {}
    public record LoginRequest(String email, String password) {}

    private String toAuthority(String dbRole) {
        if (dbRole == null) return "ROLE_PASSENGER";
        return dbRole.startsWith("ROLE_") ? dbRole : "ROLE_" + dbRole;
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@RequestBody RegisterRequest req) {
        if (req.email() == null || req.password() == null
                || req.email().isBlank() || req.password().length() < 8) {
            return ResponseEntity.badRequest().body(Map.of("error", "Valid email and 8+ char password required"));
        }

        String email = req.email().trim().toLowerCase();
        Integer existing = jdbc.queryForObject(
                "SELECT COUNT(*) FROM users WHERE email = ?", Integer.class, email);
        if (existing != null && existing > 0) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Email already registered"));
        }

        String hash = encoder.encode(req.password());
        Long userId = jdbc.queryForObject(
                """
                INSERT INTO users (email, password_hash, role)
                VALUES (?, ?, 'PASSENGER')
                RETURNING user_id
                """,
                Long.class, email, hash
        );

        String authority = "ROLE_PASSENGER";
        String token = jwtService.generateToken(userId, email, authority);
        String displayName = (req.fullName() != null && !req.fullName().isBlank())
                ? req.fullName().trim()
                : email;

        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "token", token,
                "userId", userId,
                "email", email,
                "fullName", displayName,
                "role", authority
        ));
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest req) {
        if (req.email() == null || req.password() == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Email and password are required"));
        }

        String email = req.email().trim().toLowerCase();
        var rows = jdbc.queryForList(
                "SELECT user_id, email, password_hash, role FROM users WHERE email = ?",
                email
        );
        if (rows.isEmpty()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Invalid credentials"));
        }

        var user = rows.get(0);
        String hash = (String) user.get("password_hash");
        if (!encoder.matches(req.password(), hash)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Invalid credentials"));
        }

        Long userId = ((Number) user.get("user_id")).longValue();
        String dbRole = (String) user.get("role");
        String authority = toAuthority(dbRole);
        String token = jwtService.generateToken(userId, email, authority);

        return ResponseEntity.ok(Map.of(
                "token", token,
                "userId", userId,
                "email", email,
                "fullName", email,
                "role", authority
        ));
    }

    @GetMapping("/me")
    public ResponseEntity<?> me(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        String email = auth.getName();
        var rows = jdbc.queryForList(
                "SELECT user_id, email, role, created_at FROM users WHERE email = ?",
                email
        );
        if (rows.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
        }
        var user = rows.get(0);
        String authority = toAuthority((String) user.get("role"));
        return ResponseEntity.ok(Map.of(
                "user_id", user.get("user_id"),
                "email", user.get("email"),
                "full_name", user.get("email"),
                "role", authority,
                "created_at", user.get("created_at")
        ));
    }
}
