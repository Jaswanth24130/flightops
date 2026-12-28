package com.flightops.api.controller;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "http://localhost:5173")
public class AirportController {

    private final JdbcTemplate jdbc;

    public AirportController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/health")
    public Map health() {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM flights", Integer.class);
        return Map.of("status", "ok", "flightsLoaded", count != null ? count : 0);
    }

    @GetMapping("/airports")
    public List searchAirports(@RequestParam(defaultValue = "") String q) {
        String pattern = "%" + q.trim() + "%";
        return jdbc.queryForList(
            "SELECT iata_code, name, city, country_code, time_zone FROM airports WHERE iata_code ILIKE ? OR name ILIKE ? OR city ILIKE ? ORDER BY iata_code LIMIT 25",
            pattern, pattern, pattern
        );
    }
}
