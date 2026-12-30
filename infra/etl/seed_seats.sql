-- Run after flights ETL loader completes
INSERT INTO seat_inventory (flight_id, flight_date, seat_no, status, held_until, held_by, fare)
SELECT
    f.flight_id,
    f.flight_date,
    r.row_num || s.seat_col AS seat_no,
    'AVAILABLE',
    NULL,
    NULL,
    CASE WHEN r.row_num = 1 THEN 349.00 ELSE 199.00 END AS fare
FROM flights f
CROSS JOIN (VALUES (1), (2), (3), (4)) AS r(row_num)
CROSS JOIN (VALUES ('A'), ('B'), ('C'), ('D'), ('E'), ('F')) AS s(seat_col)
WHERE f.flight_date = DATE '2026-02-10'
  AND f.origin = 'ATL'
  AND f.destination = 'LAX'
ON CONFLICT (flight_id, flight_date, seat_no) DO NOTHING;