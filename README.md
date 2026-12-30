# FlightOps — Partitioned Flight Telemetry & Transactional Booking System

Full-stack flight search, telemetry, and transactional seat-booking system built on **515K real flight records** using **PostgreSQL 16** (partitioned tables), **Redis 7**, **Spring Boot 3.4.1 (Java 23)**, **Spring Security 6 + JWT RBAC**, and **React 19 + TypeScript**.

## Key Endpoints
- `GET /api/flights/search?origin=ATL&destination=LAX&date=2026-02-10` — Redis-cached search (`X-Cache: HIT | MISS`).
- `GET /api/bookings/connections` (or actuator/pool health endpoints configured in backend) — DB connection/pool inspection.
- `GET /api/bookings/seats?flightId=...&flightDate=...` — seat map + active hold release.
- `POST /api/bookings/hold` — 120s `HELD` lock (`FOR UPDATE`, owner-tracked via `held_by`).
- `POST /api/bookings` — atomic booking + `request_key` idempotency.
- `GET /api/bookings/me` & `POST /api/bookings/{bookingId}/cancel` — booking history, cancellation, and refund.

## Data Loading & Seat Seeding
1. Start PostgreSQL 16 (`flightops-pg`) and Redis 7.
2. Run Flyway migrations (`V1`–`V5`) via `mvn spring-boot:run`.
3. Load the flight dataset via your ETL loader, then seed seat inventory:
   ```sql
   \i infra/etl/seed_seats.sql
