# FlightOps Telemetry

Full-stack flight telemetry and search system backed by PostgreSQL 16 (monthly partitions + Flyway migrations), Redis 7 JSON caching, Spring Boot 3.4.1 (Java 23), and React 19 + Vite + TypeScript + Tailwind CSS v4.

## Current Dataset & Migrations
- **Loaded data:** 515,037 rows in `flights_2026_02` (February 2026 partition; January is not currently loaded).
- **Migrations:**
  - `V1` creates partitioned `flights` tables and composite uniqueness constraints.
  - `V2__add_route_index.sql` drops any legacy route index and creates `idx_flights_route_date` on `(origin, destination, flight_date)`.
- **Query plans:** February `EXPLAIN (ANALYZE, BUFFERS)` artifacts for `ATL -> LAX` on `2026-02-10` are stored in `docs/explain_feb_before.txt` (`5.914 ms`) and `docs/explain_feb_after.txt` (`0.474 ms`).

## API Endpoints
- `GET /api/flights/search?origin=ATL&destination=LAX&date=2026-02-10&limit=50`
  - Redis key: `flights:search:{origin}:{destination}:{date}:{limit}` (TTL 10m).
- `GET /api/flights/connections?origin=ATL&destination=LAX&date=2026-02-10&minLayoverMin=45&maxLayoverMin=360&limit=50`
  - Same-day and next-day 1-stop connections filtered by layover minutes.
  - Redis key: `flights:conn:{origin}:{destination}:{date}:{minLayoverMin}:{maxLayoverMin}:{limit}` (TTL 10m).
- CORS is locked to `http://localhost:5173` with `exposedHeaders = "X-Cache"`.

## Frontend Features
- Direct vs. 1-Stop Connections toggle with airport code autocomplete (`datalist`).
- Summary cards for result count, average duration/delay, and layover range.
- Formatted UTC display times and `N/A` for null delays.
