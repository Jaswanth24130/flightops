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

import java.sql.Date;
import java.time.Duration;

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
    public ResponseEntity<String> search(
            @RequestParam String origin,
            @RequestParam String destination,
            @RequestParam String date,
            @RequestParam(defaultValue = "50") int limit) {

        String o = origin.trim().toUpperCase();
        String d = destination.trim().toUpperCase();
        int safeLimit = Math.min(Math.max(limit, 1), 100);

        String cacheKey = String.format("flights:search:%s:%s:%s:%d", o, d, date, safeLimit);
        String cachedJson = cache.getJson(cacheKey);
        if (cachedJson != null) {
            return ResponseEntity.ok()
                    .header("X-Cache", "HIT")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(cachedJson);
        }

        String sql = """
            SELECT
                flight_id,
                flight_date,
                carrier_code,
                flight_no,
                tail_no,
                origin,
                destination,
                scheduled_dep_utc,
                actual_dep_utc,
                scheduled_arr_utc,
                actual_arr_utc,
                dep_delay_min,
                arr_delay_min,
                cancelled
            FROM flights
            WHERE origin = ?
              AND destination = ?
              AND flight_date = ?::date
            ORDER BY scheduled_dep_utc ASC
            LIMIT ?
            """;

        var rows = jdbc.queryForList(sql, o, d, Date.valueOf(date), safeLimit);
        try {
            String json = mapper.writeValueAsString(rows);
            cache.putJson(cacheKey, json, Duration.ofMinutes(10));
            return ResponseEntity.ok()
                    .header("X-Cache", "MISS")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(json);
        } catch (Exception ex) {
            return ResponseEntity.internalServerError().body("[]");
        }
    }

    @GetMapping("/connections")
    public ResponseEntity<String> searchConnections(
            @RequestParam String origin,
            @RequestParam String destination,
            @RequestParam String date,
            @RequestParam(defaultValue = "45") int minLayoverMin,
            @RequestParam(defaultValue = "360") int maxLayoverMin,
            @RequestParam(defaultValue = "50") int limit) {

        String o = origin.trim().toUpperCase();
        String d = destination.trim().toUpperCase();
        int safeLimit = Math.min(Math.max(limit, 1), 100);
        int safeMin = Math.max(minLayoverMin, 15);
        int safeMax = Math.max(maxLayoverMin, safeMin);

        String cacheKey = String.format("flights:conn:%s:%s:%s:%d:%d:%d", o, d, date, safeMin, safeMax, safeLimit);
        String cachedJson = cache.getJson(cacheKey);
        if (cachedJson != null) {
            return ResponseEntity.ok()
                    .header("X-Cache", "HIT")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(cachedJson);
        }

        String sql = """
            SELECT
                f1.flight_id AS leg1_flight_id,
                f1.carrier_code AS leg1_carrier,
                f1.flight_no AS leg1_flight_no,
                f1.origin AS leg1_origin,
                f1.destination AS layover_airport,
                f1.scheduled_dep_utc AS leg1_dep_utc,
                f1.scheduled_arr_utc AS leg1_arr_utc,
                f1.arr_delay_min AS leg1_arr_delay_min,
                f2.flight_id AS leg2_flight_id,
                f2.carrier_code AS leg2_carrier,
                f2.flight_no AS leg2_flight_no,
                f2.origin AS leg2_origin,
                f2.destination AS leg2_destination,
                f2.scheduled_dep_utc AS leg2_dep_utc,
                f2.scheduled_arr_utc AS leg2_arr_utc,
                f2.dep_delay_min AS leg2_dep_delay_min,
                ROUND(EXTRACT(EPOCH FROM (f2.scheduled_dep_utc - f1.scheduled_arr_utc)) / 60.0)::int AS layover_min,
                ROUND(EXTRACT(EPOCH FROM (f2.scheduled_arr_utc - f1.scheduled_dep_utc)) / 60.0)::int AS total_duration_min
            FROM flights f1
            JOIN flights f2
              ON f1.destination = f2.origin
             AND f2.flight_date BETWEEN f1.flight_date AND (f1.flight_date + INTERVAL '1 day')
            WHERE f1.origin = ?
              AND f2.destination = ?
              AND f1.flight_date = ?::date
              AND f1.cancelled = FALSE
              AND f2.cancelled = FALSE
              AND f2.scheduled_dep_utc >= f1.scheduled_arr_utc + make_interval(mins => ?)
              AND f2.scheduled_dep_utc <= f1.scheduled_arr_utc + make_interval(mins => ?)
            ORDER BY total_duration_min ASC, layover_min ASC
            LIMIT ?
            """;

        var rows = jdbc.queryForList(sql, o, d, Date.valueOf(date), safeMin, safeMax, safeLimit);
        try {
            String json = mapper.writeValueAsString(rows);
            cache.putJson(cacheKey, json, Duration.ofMinutes(10));
            return ResponseEntity.ok()
                    .header("X-Cache", "MISS")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(json);
        } catch (Exception ex) {
            return ResponseEntity.internalServerError().body("[]");
        }
    }
}
