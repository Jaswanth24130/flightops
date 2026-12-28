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
import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/flights")
@CrossOrigin(origins = "http://localhost:5173", exposedHeaders = "X-Cache")
public class FlightController {

    private final JdbcTemplate jdbc;
    private final CacheService cache;
    private final ObjectMapper mapper;

    public FlightController(JdbcTemplate jdbc, CacheService cache, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.cache = cache;
        this.mapper = mapper;
    }

    @GetMapping("/search")
    public ResponseEntity searchFlights(
            @RequestParam String origin,
            @RequestParam String destination,
            @RequestParam String date,
            @RequestParam(defaultValue = "50") int limit) throws Exception {

        LocalDate flightDate = LocalDate.parse(date);
        int safeLimit = Math.min(Math.max(limit, 1), 200);
        String orig = origin.trim().toUpperCase();
        String dest = destination.trim().toUpperCase();
        String key = "flights:v1:" + orig + ":" + dest + ":" + flightDate + ":" + safeLimit;

        String cached = cache.getJson(key);
        if (cached != null) {
            return ResponseEntity.ok()
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("X-Cache", "HIT")
                    .body(cached);
        }

        List rows = jdbc.queryForList(
                "SELECT flight_id, flight_date, carrier_code, flight_no, origin, destination, scheduled_dep_utc, scheduled_arr_utc, dep_delay_min, arr_delay_min, cancelled FROM flights WHERE flight_date = ? AND origin = ? AND destination = ? ORDER BY scheduled_dep_utc LIMIT ?",
                flightDate, orig, dest, safeLimit
        );
        String json = mapper.writeValueAsString(rows);
        cache.putJson(key, json, Duration.ofMinutes(5));

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_JSON)
                .header("X-Cache", "MISS")
                .body(json);
    }
}
