package com.flightops.api.controller;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/flights")
@CrossOrigin(origins = "http://localhost:5173")
public class FlightController {

    private final JdbcTemplate jdbc;

    public FlightController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/search")
    public List searchFlights(
            @RequestParam String origin,
            @RequestParam String destination,
            @RequestParam String date,
            @RequestParam(defaultValue = "50") int limit) {

        LocalDate flightDate = LocalDate.parse(date);
        int safeLimit = Math.min(Math.max(limit, 1), 200);

        return jdbc.queryForList(
            "SELECT flight_id, flight_date, carrier_code, flight_no, origin, destination, scheduled_dep_utc, scheduled_arr_utc, dep_delay_min, arr_delay_min, cancelled FROM flights WHERE flight_date = ? AND origin = UPPER(?) AND destination = UPPER(?) ORDER BY scheduled_dep_utc LIMIT ?",
            flightDate, origin.trim(), destination.trim(), safeLimit
        );
    }
}
