package com.flightops.api.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flightops.api.service.CacheService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "http://localhost:5173", exposedHeaders = "X-Cache")
public class AirportController {

    private final JdbcTemplate jdbc;
    private final CacheService cache;
    private final ObjectMapper mapper;

    public AirportController(JdbcTemplate jdbc, CacheService cache, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.cache = cache;
        this.mapper = mapper;
    }

    @GetMapping("/health")
    public Map health() {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM flights", Integer.class);
        return Map.of("status", "ok", "flightsLoaded", count != null ? count : 0);
    }

    @GetMapping("/airports")
    public ResponseEntity searchAirports(@RequestParam(defaultValue = "") String q) throws Exception {
        String normalized = q.trim().toLowerCase();
        String key = "airports:v1:" + normalized;

        String cached = cache.getJson(key);
        if (cached != null) {
            return ResponseEntity.ok()
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("X-Cache", "HIT")
                    .body(cached);
        }

        String pattern = "%" + q.trim() + "%";
        List rows = jdbc.queryForList(
                "SELECT iata_code, name, city, country_code, time_zone FROM airports WHERE iata_code ILIKE ? OR name ILIKE ? OR city ILIKE ? ORDER BY iata_code LIMIT 25",
                pattern, pattern, pattern
        );
        String json = mapper.writeValueAsString(rows);
        cache.putJson(key, json, Duration.ofMinutes(15));

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Cache", "MISS")
                .body(json);
    }
}
