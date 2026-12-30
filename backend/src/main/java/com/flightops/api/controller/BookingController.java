package com.flightops.api.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/bookings")
@CrossOrigin(origins = "http://localhost:5173", exposedHeaders = "X-Cache")
public class BookingController {

    private static final long HOLD_SECONDS = 120;

    private final JdbcTemplate jdbc;

    public BookingController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record HoldSeatRequest(
            Long flightId,
            String flightDate,
            String seatNo
    ) {}

    public record CreateBookingRequest(
            Long flightId,
            String flightDate,
            String seatNo,
            String requestKey
    ) {}

    private Long currentUserId(Authentication auth) {
        return jdbc.queryForObject(
                "SELECT user_id FROM users WHERE email = ?",
                Long.class,
                auth.getName()
        );
    }

    @Scheduled(fixedDelay = 30000)
    @Transactional
    public void releaseExpiredHolds() {
        jdbc.update(
                "UPDATE seat_inventory SET status = 'AVAILABLE', held_until = NULL, held_by = NULL " +
                "WHERE status = 'HELD' AND held_until IS NOT NULL AND held_until <= NOW()"
        );
    }

    @GetMapping("/seats")
    public ResponseEntity<?> listSeats(
            @RequestParam Long flightId,
            @RequestParam String flightDate
    ) {
        Date sqlDate;
        try {
            sqlDate = Date.valueOf(flightDate.trim());
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "flightDate must be YYYY-MM-DD"));
        }

        releaseExpiredHolds();

        var seats = jdbc.queryForList(
                "SELECT flight_id, flight_date, seat_no, status, held_until, held_by, fare " +
                "FROM seat_inventory WHERE flight_id = ? AND flight_date = ? ORDER BY seat_no",
                flightId, sqlDate
        );
        return ResponseEntity.ok(seats);
    }

    @PostMapping("/hold")
    @Transactional
    public ResponseEntity<?> holdSeat(
            @RequestBody HoldSeatRequest req,
            Authentication auth
    ) {
        if (auth == null || !auth.isAuthenticated()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
        }
        if (req.flightId() == null || req.flightDate() == null || req.seatNo() == null || req.seatNo().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "flightId, flightDate, and seatNo are required"));
        }

        Date sqlDate;
        try {
            sqlDate = Date.valueOf(req.flightDate().trim());
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "flightDate must be YYYY-MM-DD"));
        }
        String seatNo = req.seatNo().trim().toUpperCase();
        Long userId = currentUserId(auth);

        var seatRows = jdbc.queryForList(
                "SELECT status, held_until, held_by, fare FROM seat_inventory " +
                "WHERE flight_id = ? AND flight_date = ? AND seat_no = ? FOR UPDATE",
                req.flightId(), sqlDate, seatNo
        );
        if (seatRows.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Seat not found for flight"));
        }

        var row = seatRows.get(0);
        String status = (String) row.get("status");
        Timestamp heldUntil = (Timestamp) row.get("held_until");
        Long heldBy = row.get("held_by") == null ? null : ((Number) row.get("held_by")).longValue();
        boolean activeHold = "HELD".equals(status) && heldUntil != null && heldUntil.toInstant().isAfter(Instant.now());

        if ("BOOKED".equals(status) || (activeHold && heldBy != null && !userId.equals(heldBy))) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Seat " + seatNo + " is already " + status));
        }

        Instant expiresAt = Instant.now().plus(HOLD_SECONDS, ChronoUnit.SECONDS);
        jdbc.update(
                "UPDATE seat_inventory SET status = 'HELD', held_until = ?, held_by = ? " +
                "WHERE flight_id = ? AND flight_date = ? AND seat_no = ?",
                Timestamp.from(expiresAt), userId, req.flightId(), sqlDate, seatNo
        );

        return ResponseEntity.ok(Map.of(
                "flightId", req.flightId(),
                "flightDate", sqlDate.toString(),
                "seatNo", seatNo,
                "status", "HELD",
                "heldBy", userId,
                "heldUntil", expiresAt.toString(),
                "fare", row.get("fare")
        ));
    }

    @PostMapping
    @Transactional
    public ResponseEntity<?> createBooking(
            @RequestBody CreateBookingRequest req,
            Authentication auth
    ) {
        if (auth == null || !auth.isAuthenticated()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
        }
        if (req.flightId() == null || req.flightDate() == null || req.seatNo() == null || req.seatNo().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "flightId, flightDate, and seatNo are required"));
        }

        Date sqlDate;
        try {
            sqlDate = Date.valueOf(req.flightDate().trim());
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "flightDate must be YYYY-MM-DD"));
        }
        String seatNo = req.seatNo().trim().toUpperCase();
        String requestKey = (req.requestKey() != null && !req.requestKey().isBlank())
                ? req.requestKey().trim()
                : UUID.randomUUID().toString();

        var existingPay = jdbc.queryForList(
                "SELECT booking_id, amount, status FROM payments WHERE request_key = ?",
                requestKey
        );
        if (!existingPay.isEmpty()) {
            var p = existingPay.get(0);
            return ResponseEntity.ok(Map.of(
                    "bookingId", p.get("booking_id"),
                    "amount", p.get("amount"),
                    "paymentStatus", p.get("status"),
                    "idempotentReplay", true
            ));
        }

        Long userId = currentUserId(auth);

        var seatRows = jdbc.queryForList(
                "SELECT status, held_until, held_by, fare FROM seat_inventory " +
                "WHERE flight_id = ? AND flight_date = ? AND seat_no = ? FOR UPDATE",
                req.flightId(), sqlDate, seatNo
        );
        if (seatRows.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Seat not found for flight"));
        }

        var row = seatRows.get(0);
        String status = (String) row.get("status");
        Timestamp heldUntil = (Timestamp) row.get("held_until");
        Long heldBy = row.get("held_by") == null ? null : ((Number) row.get("held_by")).longValue();
        BigDecimal fare = (BigDecimal) row.get("fare");
        boolean activeHold = "HELD".equals(status) && heldUntil != null && heldUntil.toInstant().isAfter(Instant.now());

        if ("BOOKED".equals(status) || (activeHold && !userId.equals(heldBy))) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Seat " + seatNo + " is already " + status));
        }

        jdbc.update(
                "UPDATE seat_inventory SET status = 'BOOKED', held_until = NULL, held_by = NULL " +
                "WHERE flight_id = ? AND flight_date = ? AND seat_no = ?",
                req.flightId(), sqlDate, seatNo
        );

        Long bookingId = jdbc.queryForObject(
                "INSERT INTO bookings (user_id, status) VALUES (?, 'CONFIRMED') RETURNING booking_id",
                Long.class, userId
        );

        jdbc.update(
                "INSERT INTO booking_segments (booking_id, segment_order, flight_id, flight_date, seat_no) " +
                "VALUES (?, 1, ?, ?, ?)",
                bookingId, req.flightId(), sqlDate, seatNo
        );

        jdbc.update(
                "INSERT INTO payments (booking_id, amount, status, request_key) " +
                "VALUES (?, ?, 'SUCCEEDED', ?)",
                bookingId, fare, requestKey
        );

        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "bookingId", bookingId,
                "flightId", req.flightId(),
                "flightDate", sqlDate.toString(),
                "seatNo", seatNo,
                "amount", fare,
                "status", "CONFIRMED",
                "paymentStatus", "SUCCEEDED",
                "requestKey", requestKey,
                "idempotentReplay", false
        ));
    }

    @GetMapping("/me")
    public ResponseEntity<?> myBookings(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
        }
        Long userId = currentUserId(auth);

        var rows = jdbc.queryForList(
                "SELECT b.booking_id, b.status, b.created_at, bs.flight_id, bs.flight_date, bs.seat_no, " +
                "f.carrier_code, f.flight_no, f.origin, f.destination, p.amount, p.status AS payment_status " +
                "FROM bookings b " +
                "JOIN booking_segments bs ON bs.booking_id = b.booking_id AND bs.segment_order = 1 " +
                "JOIN flights f ON f.flight_id = bs.flight_id AND f.flight_date = bs.flight_date " +
                "LEFT JOIN payments p ON p.booking_id = b.booking_id " +
                "WHERE b.user_id = ? ORDER BY b.created_at DESC",
                userId
        );
        return ResponseEntity.ok(rows);
    }

    @PostMapping("/{bookingId}/cancel")
    @Transactional
    public ResponseEntity<?> cancelBooking(
            @PathVariable Long bookingId,
            Authentication auth
    ) {
        if (auth == null || !auth.isAuthenticated()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Authentication required"));
        }
        Long userId = currentUserId(auth);

        var bookingRows = jdbc.queryForList(
                "SELECT booking_id, user_id, status FROM bookings WHERE booking_id = ? FOR UPDATE",
                bookingId
        );
        if (bookingRows.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Booking not found"));
        }
        var b = bookingRows.get(0);
        Long ownerId = ((Number) b.get("user_id")).longValue();
        if (!ownerId.equals(userId)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Not your booking"));
        }
        if ("CANCELLED".equals(b.get("status"))) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Booking already cancelled"));
        }

        var segments = jdbc.queryForList(
                "SELECT flight_id, flight_date, seat_no FROM booking_segments WHERE booking_id = ?",
                bookingId
        );
        for (var seg : segments) {
            jdbc.update(
                    "UPDATE seat_inventory SET status = 'AVAILABLE', held_until = NULL, held_by = NULL " +
                    "WHERE flight_id = ? AND flight_date = ? AND seat_no = ?",
                    seg.get("flight_id"), seg.get("flight_date"), seg.get("seat_no")
            );
        }

        jdbc.update("UPDATE bookings SET status = 'CANCELLED' WHERE booking_id = ?", bookingId);
        jdbc.update("UPDATE payments SET status = 'REFUNDED' WHERE booking_id = ? AND status = 'SUCCEEDED'", bookingId);

        return ResponseEntity.ok(Map.of(
                "bookingId", bookingId,
                "status", "CANCELLED",
                "paymentStatus", "REFUNDED"
        ));
    }
}