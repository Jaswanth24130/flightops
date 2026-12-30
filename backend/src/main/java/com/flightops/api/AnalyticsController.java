package com.flightops.api;

import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/analytics")
public class AnalyticsController {

    private final JdbcTemplate jdbcTemplate;

    public AnalyticsController(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @GetMapping("/delays")
    public List<Map<String, Object>> getDelays(
            @RequestParam(required = false) String origin,
            @RequestParam(required = false) String destination,
            @RequestParam(required = false) String carrier,
            @RequestParam(required = false) LocalDate from,
            @RequestParam(required = false) LocalDate to,
            @RequestParam(defaultValue = "200") int limit
    ) {
        int safeLimit = Math.max(1, Math.min(limit, 1000));
        StringBuilder sql = new StringBuilder("""
                SELECT
                    flight_date,
                    origin,
                    destination,
                    carrier_code,
                    total_flights,
                    delayed_flights,
                    delay_rate_pct,
                    avg_dep_delay_min,
                    avg_arr_delay_min,
                    p95_dep_delay_min,
                    prev_day_avg_dep_delay_min,
                    rolling_7d_avg_dep_delay_min
                FROM mv_route_delay_metrics
                WHERE 1=1
                """);
        List<Object> params = new ArrayList<>();

        if (origin != null && !origin.isBlank()) {
            sql.append(" AND origin = ?");
            params.add(origin.trim().toUpperCase());
        }
        if (destination != null && !destination.isBlank()) {
            sql.append(" AND destination = ?");
            params.add(destination.trim().toUpperCase());
        }
        if (carrier != null && !carrier.isBlank()) {
            sql.append(" AND carrier_code = ?");
            params.add(carrier.trim().toUpperCase());
        }
        if (from != null) {
            sql.append(" AND flight_date >= ?");
            params.add(from);
        }
        if (to != null) {
            sql.append(" AND flight_date <= ?");
            params.add(to);
        }

        sql.append(" ORDER BY flight_date DESC, delay_rate_pct DESC LIMIT ?");
        params.add(safeLimit);

        return jdbcTemplate.queryForList(sql.toString(), params.toArray());
    }

    @PostMapping("/delays/refresh")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> refreshDelays() {
        long start = System.currentTimeMillis();
        jdbcTemplate.execute("REFRESH MATERIALIZED VIEW CONCURRENTLY mv_route_delay_metrics");
        return ResponseEntity.ok(Map.of(
                "status", "refreshed",
                "concurrent", true,
                "elapsedMs", System.currentTimeMillis() - start
        ));
    }
}
