CREATE MATERIALIZED VIEW IF NOT EXISTS mv_route_delay_metrics AS
WITH daily_route AS (
    SELECT
        flight_date,
        origin,
        destination,
        carrier_code,
        COUNT(*) AS total_flights,
        COUNT(*) FILTER (WHERE dep_delay_min >= 15) AS delayed_flights,
        ROUND(AVG(dep_delay_min)::numeric, 2) AS avg_dep_delay_min,
        ROUND(AVG(arr_delay_min)::numeric, 2) AS avg_arr_delay_min,
        PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY dep_delay_min) AS p95_dep_delay_min
    FROM flights
    WHERE dep_delay_min IS NOT NULL
    GROUP BY flight_date, origin, destination, carrier_code
)
SELECT
    flight_date,
    origin,
    destination,
    carrier_code,
    total_flights,
    delayed_flights,
    ROUND((delayed_flights::numeric / NULLIF(total_flights, 0)) * 100, 2) AS delay_rate_pct,
    avg_dep_delay_min,
    avg_arr_delay_min,
    ROUND(p95_dep_delay_min::numeric, 2) AS p95_dep_delay_min,
    LAG(avg_dep_delay_min) OVER (
        PARTITION BY origin, destination, carrier_code
        ORDER BY flight_date
    ) AS prev_day_avg_dep_delay_min,
    ROUND(AVG(avg_dep_delay_min) OVER (
        PARTITION BY origin, destination, carrier_code
        ORDER BY flight_date
        ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
    )::numeric, 2) AS rolling_7d_avg_dep_delay_min
FROM daily_route;

CREATE UNIQUE INDEX IF NOT EXISTS ux_mv_route_delay_metrics
    ON mv_route_delay_metrics (flight_date, origin, destination, carrier_code);

CREATE INDEX IF NOT EXISTS ix_mv_route_delay_lookup
    ON mv_route_delay_metrics (origin, destination, carrier_code, flight_date DESC);
