# FlightOps

Full-stack flight schedule and delay telemetry console backed by partitioned PostgreSQL, Redis caching, Spring Boot, and React (Vite + TypeScript).

## Architecture
- Database: PostgreSQL 16 (docker-compose.yml) with monthly partitioned flights tables (1.05M+ BTS rows) and airports lookup.
- Cache: Redis 7 with TTL-based JSON caching and X-Cache: HIT|MISS response headers.
- Backend: Java 23 + Spring Boot 3.4.1 (JdbcTemplate, StringRedisTemplate) on http://localhost:8080.
- Frontend: React + Vite + TypeScript + Tailwind CSS v4 on http://localhost:5173.

## Quick Start (Windows PowerShell)
1. docker compose up -d
2. cd backend && mvn spring-boot:run
3. cd frontend && npm run dev

## API Endpoints
- GET /api/health
- GET /api/airports?q=ATL
- GET /api/flights/search?origin=ATL&destination=LAX&date=2026-01-15&limit=50

## Screenshot
![FlightOps UI with Redis Cache HIT](docs/flightops-ui.png)
