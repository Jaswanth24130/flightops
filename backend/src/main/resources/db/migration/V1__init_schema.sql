CREATE TABLE airports (
    iata_code       CHAR(3) PRIMARY KEY,
    name            TEXT NOT NULL,
    city            TEXT,
    country_code    VARCHAR(2),
    latitude        DOUBLE PRECISION,
    longitude       DOUBLE PRECISION,
    elevation_ft    INTEGER,
    time_zone       TEXT NOT NULL
);

CREATE TABLE airlines (
    carrier_code    VARCHAR(8) PRIMARY KEY,
    name            TEXT NOT NULL
);

CREATE TABLE flights (
    flight_id               BIGINT NOT NULL,
    flight_date             DATE NOT NULL,
    carrier_code            VARCHAR(8) NOT NULL REFERENCES airlines(carrier_code),
    flight_no               VARCHAR(10) NOT NULL,
    tail_no                 VARCHAR(16),
    origin                  CHAR(3) NOT NULL REFERENCES airports(iata_code),
    destination             CHAR(3) NOT NULL REFERENCES airports(iata_code),
    scheduled_dep_utc       TIMESTAMPTZ NOT NULL,
    actual_dep_utc          TIMESTAMPTZ,
    scheduled_arr_utc       TIMESTAMPTZ NOT NULL,
    actual_arr_utc          TIMESTAMPTZ,
    dep_delay_min           INTEGER,
    arr_delay_min           INTEGER,
    cancelled               BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (flight_id, flight_date),
    UNIQUE (flight_id, flight_date, carrier_code, flight_no, origin, destination, scheduled_dep_utc)
) PARTITION BY RANGE (flight_date);

CREATE TABLE users (
    user_id         BIGSERIAL PRIMARY KEY,
    email           TEXT NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,
    role            VARCHAR(16) NOT NULL CHECK (role IN ('PASSENGER', 'ADMIN')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE seat_inventory (
    flight_id       BIGINT NOT NULL,
    flight_date     DATE NOT NULL,
    seat_no         VARCHAR(6) NOT NULL,
    status          VARCHAR(16) NOT NULL CHECK (status IN ('AVAILABLE', 'HELD', 'BOOKED')),
    held_until      TIMESTAMPTZ,
    fare            NUMERIC(10, 2) NOT NULL,
    PRIMARY KEY (flight_id, flight_date, seat_no),
    FOREIGN KEY (flight_id, flight_date) REFERENCES flights(flight_id, flight_date)
);

CREATE TABLE bookings (
    booking_id      BIGSERIAL PRIMARY KEY,
    user_id         BIGINT NOT NULL REFERENCES users(user_id),
    status          VARCHAR(16) NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE booking_segments (
    booking_id      BIGINT NOT NULL REFERENCES bookings(booking_id) ON DELETE CASCADE,
    segment_order   SMALLINT NOT NULL CHECK (segment_order IN (1, 2)),
    flight_id       BIGINT NOT NULL,
    flight_date     DATE NOT NULL,
    seat_no         VARCHAR(6) NOT NULL,
    PRIMARY KEY (booking_id, segment_order),
    FOREIGN KEY (flight_id, flight_date, seat_no)
        REFERENCES seat_inventory(flight_id, flight_date, seat_no)
);

CREATE TABLE payments (
    payment_id      BIGSERIAL PRIMARY KEY,
    booking_id      BIGINT NOT NULL REFERENCES bookings(booking_id),
    amount          NUMERIC(10, 2) NOT NULL,
    status          VARCHAR(16) NOT NULL CHECK (status IN ('INITIATED', 'SUCCEEDED', 'FAILED', 'REFUNDED')),
    request_key     TEXT NOT NULL UNIQUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE flights_2026_01 PARTITION OF flights
    FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');

CREATE TABLE flights_2026_02 PARTITION OF flights
    FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');

ALTER TABLE flights
    ADD CONSTRAINT uq_flights_identity
    UNIQUE (flight_date, carrier_code, flight_no, origin, destination, scheduled_dep_utc);
