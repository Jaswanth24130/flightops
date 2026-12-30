# FlightOps — Partitioned Flight Telemetry & Transactional Booking System

Production-style full-stack flight operations platform built with **PostgreSQL 16** (partitioned tables), **Redis 7** (read caching with `X-Cache` observability), **Spring Boot 3.4.1 (Java 23)**, **Spring Security 6 + JWT RBAC**, **Flyway (`V1`–`V4`)**, and **React 19 + Vite + TypeScript + Tailwind CSS v4**.

## Architecture Highlights
- **Partitioned Storage & Migrations:** Flyway migrations `V1`–`V4` manage partitioned `flights`, `users`, `bookings`, `booking_segments`, `payments`, and `seat_inventory` (`1A`–`4F` seeded for `ATL -> LAX` on `2026-02-10`).
- **Cache-Aside Telemetry:** `GET /api/flights/search` uses Redis 7 with `X-Cache: HIT | MISS` exposed over CORS for `http://localhost:5173`.
- **Stateless Auth & RBAC:** JWT authentication (`/api/auth/login`) with `ROLE_PASSENGER` and `ROLE_ADMIN` guards.
- **Transactional Seat Holds & Booking:**
  - `POST /api/bookings/hold` — pessimistic `FOR UPDATE` lock with a 120s `HELD` TTL (`held_until`).
  - `@Scheduled` expired-hold sweeper + lazy release on `GET /api/bookings/seats`.
  - `POST /api/bookings` — atomic seat lock, `CONFIRMED` booking, `booking_segments` entry, `SUCCEEDED` payment, and `request_key` idempotency.
  - `POST /api/bookings/{bookingId}/cancel` — ownership check, `CANCELLED` booking, `REFUNDED` payment, and seat release.

## Verified Concurrency & Idempotency Proof
- **5-way parallel race on seat `2A`:** `1 × HTTP 201` (winner `bookingId: 3`), `4 × HTTP 409` (`Seat 2A is already BOOKED`).
- **Idempotent replay (`race-2a-winner`):** Returns `{"bookingId":3,"idempotentReplay":true,"paymentStatus":"SUCCEEDED","amount":199.00}` with zero duplicate rows.

## Local Runbook
1. **Database & Cache:** Start `flightops-pg` (PostgreSQL 16) and Redis 7 via Docker.
2. **Backend:** `cd backend && mvn spring-boot:run` (`http://localhost:8080`).
3. **Frontend:** `cd frontend && npm run dev` (`http://localhost:5173`).