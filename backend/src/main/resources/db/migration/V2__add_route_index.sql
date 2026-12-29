DROP INDEX IF EXISTS flights_origin_destination_flight_date_idx;
DROP INDEX IF EXISTS idx_flights_route_date;
CREATE INDEX idx_flights_route_date ON flights (origin, destination, flight_date);