-- Keep V6 checksums intact; add observation-gap metadata and 7-day calendar window.
CREATE OR REPLACE VIEW v_route_delay_metrics_v2 AS
SELECT
    m.*,
    LAG(m.flight_date) OVER (
        PARTITION BY m.origin, m.destination, m.carrier_code
        ORDER BY m.flight_date
    ) AS prev_flight_date,
    (m.flight_date - LAG(m.flight_date) OVER (
        PARTITION BY m.origin, m.destination, m.carrier_code
        ORDER BY m.flight_date
    )) AS days_since_prev_observation,
    ROUND(AVG(m.avg_dep_delay_min) OVER (
        PARTITION BY m.origin, m.destination, m.carrier_code
        ORDER BY m.flight_date
        RANGE BETWEEN INTERVAL '6 days' PRECEDING AND CURRENT ROW
    )::numeric, 2) AS rolling_7d_calendar_avg_dep_delay_min
FROM mv_route_delay_metrics m;