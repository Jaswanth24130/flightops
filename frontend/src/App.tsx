import { useEffect, useMemo, useState } from "react";
import { DelaysDashboard } from "./components/DelaysDashboard";

type Flight = {
  flight_id: number;
  flight_date: string;
  carrier_code: string;
  flight_no: string;
  origin: string;
  destination: string;
};

type Seat = {
  flight_id: number;
  flight_date: string;
  seat_no: string;
  status: "AVAILABLE" | "HELD" | "BOOKED";
  held_until: string | null;
  held_by: number | null;
  fare: number;
};

type BookingRow = {
  booking_id: number;
  status: "PENDING" | "CONFIRMED" | "CANCELLED" | "EXPIRED";
  created_at: string;
  flight_id: number;
  flight_date: string;
  seat_no: string;
  carrier_code: string;
  flight_no: string;
  origin: string;
  destination: string;
  amount: number | null;
  payment_status: string | null;
};

const API_BASE = "http://localhost:8080";
const AIRPORTS = [
  { code: "ATL", name: "Atlanta (Hartsfield-Jackson)" },
  { code: "LAX", name: "Los Angeles (LAX)" },
  { code: "JFK", name: "New York (JFK)" },
  { code: "ORD", name: "Chicago (O'Hare)" },
  { code: "DFW", name: "Dallas/Fort Worth" },
  { code: "SFO", name: "San Francisco" },
  { code: "BLR", name: "Bengaluru (Kempegowda)" },
  { code: "HYD", name: "Hyderabad (Rajiv Gandhi)" },
];

export default function App() {
  const [view, setView] = useState<"ops" | "delays">("ops");
  const [origin, setOrigin] = useState("ATL");
  const [destination, setDestination] = useState("LAX");
  const [flightDate, setFlightDate] = useState("2026-02-10");
  const [flights, setFlights] = useState<Flight[]>([]);
  const [cacheHeader, setCacheHeader] = useState<string>("—");
  const [searchError, setSearchError] = useState<string>("");

  const [email, setEmail] = useState("passenger@flightops.dev");
  const [password, setPassword] = useState("Password123!");
  const [token, setToken] = useState<string>(() => localStorage.getItem("flightops_token") || "");
  const [authUser, setAuthUser] = useState<string>(() => localStorage.getItem("flightops_email") || "");
  const [authMsg, setAuthMsg] = useState<string>("");

  const [selectedFlight, setSelectedFlight] = useState<Flight | null>(null);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [selectedSeat, setSelectedSeat] = useState<string>("");
  const [holdExpiresAt, setHoldExpiresAt] = useState<string>("");
  const [bookingMsg, setBookingMsg] = useState<string>("");
  const [bookingErr, setBookingErr] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);

  const authHeaders = useMemo<Record<string, string>>(
    (): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : ({} as Record<string, string>)),
    [token]
  );

  async function searchFlights(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setSearchError("");
    try {
      const qs = new URLSearchParams({ origin, destination, date: flightDate });
      const res = await fetch(`${API_BASE}/api/flights/search?${qs.toString()}`);
      setCacheHeader(res.headers.get("X-Cache") || "NONE");
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setSearchError(err.error || `Search failed (${res.status})`);
        setFlights([]);
        return;
      }
      const data: Flight[] = await res.json();
      setFlights(data);
      if (data.length > 0) {
        await openFlightSeats(data[0]);
      } else {
        setSelectedFlight(null);
        setSeats([]);
      }
    } catch {
      setSearchError("Unable to reach backend API.");
    }
  }

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setAuthMsg("");
    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.token) {
      setAuthMsg(data.error || "Login failed");
      return;
    }
    localStorage.setItem("flightops_token", data.token);
    localStorage.setItem("flightops_email", email);
    setToken(data.token);
    setAuthUser(email);
    setAuthMsg("Signed in.");
    await loadMyBookings(data.token);
  }

  function logout() {
    localStorage.removeItem("flightops_token");
    localStorage.removeItem("flightops_email");
    setToken("");
    setAuthUser("");
    setBookings([]);
    setHoldExpiresAt("");
    setAuthMsg("Signed out.");
  }

  async function openFlightSeats(flight: Flight) {
    setSelectedFlight(flight);
    setSelectedSeat("");
    setHoldExpiresAt("");
    setBookingMsg("");
    setBookingErr("");
    const qs = new URLSearchParams({
      flightId: String(flight.flight_id),
      flightDate: flight.flight_date,
    });
    const res = await fetch(`${API_BASE}/api/bookings/seats?${qs.toString()}`);
    setSeats(res.ok ? await res.json() : []);
  }

  async function handleSeatClick(seat: Seat) {
    if (!selectedFlight || seat.status === "BOOKED") return;
    setSelectedSeat(seat.seat_no);
    setBookingMsg("");
    setBookingErr("");

    if (!token) {
      setBookingErr("Sign in first to place a 120s seat hold.");
      return;
    }

    const res = await fetch(`${API_BASE}/api/bookings/hold`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders },
      body: JSON.stringify({
        flightId: selectedFlight.flight_id,
        flightDate: selectedFlight.flight_date,
        seatNo: seat.seat_no,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBookingErr(data.error || `Hold failed (${res.status})`);
      await openFlightSeats(selectedFlight);
      return;
    }
    setHoldExpiresAt(data.heldUntil || "");
    setBookingMsg(`Held seat ${seat.seat_no} for 120s.`);
    await openFlightSeats(selectedFlight);
    setSelectedSeat(seat.seat_no);
  }

  async function loadMyBookings(activeToken = token) {
    if (!activeToken) return;
    setLoadingBookings(true);
    try {
      const res = await fetch(`${API_BASE}/api/bookings/me`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (res.ok) setBookings(await res.json());
    } finally {
      setLoadingBookings(false);
    }
  }

  async function bookSelectedSeat() {
    if (!selectedFlight || !selectedSeat || !token) return;
    setSubmitting(true);
    setBookingMsg("");
    setBookingErr("");
    const requestKey = `ui-${selectedFlight.flight_id}-${selectedFlight.flight_date}-${selectedSeat}`;
    try {
      const res = await fetch(`${API_BASE}/api/bookings`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          flightId: selectedFlight.flight_id,
          flightDate: selectedFlight.flight_date,
          seatNo: selectedSeat,
          requestKey,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBookingErr(data.error || `Booking failed (${res.status})`);
        return;
      }
      setHoldExpiresAt("");
      setBookingMsg(
        `${data.idempotentReplay ? "Replayed" : "Confirmed"} booking #${data.bookingId} for seat ${selectedSeat} ($${data.amount}).`
      );
      await openFlightSeats(selectedFlight);
      await loadMyBookings();
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelBooking(bookingId: number) {
    if (!token) return;
    setBookingMsg("");
    setBookingErr("");
    const res = await fetch(`${API_BASE}/api/bookings/${bookingId}/cancel`, {
      method: "POST",
      headers: authHeaders,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBookingErr(data.error || `Cancel failed (${res.status})`);
      return;
    }
    setBookingMsg(`Booking #${bookingId} cancelled and refunded.`);
    if (selectedFlight) await openFlightSeats(selectedFlight);
    await loadMyBookings();
  }

  useEffect(() => {
    searchFlights();
    if (token) loadMyBookings(token);
  }, []);

  const activeSeatObj = seats.find((s) => s.seat_no === selectedSeat);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <datalist id="airport-list">
        {AIRPORTS.map((a) => (
          <option key={a.code} value={a.code}>
            {a.name}
          </option>
        ))}
      </datalist>

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">FlightOps Telemetry & Booking</h1>
            <p className="text-xs text-slate-500">
              PostgreSQL 16 Partitioned • Redis 7 Cache (<span className="font-mono">{cacheHeader}</span>) • 120s Hold + FOR UPDATE
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <button type="button" onClick={() => setView("ops")} className={view === "ops" ? "rounded-lg border border-slate-900 bg-slate-900 px-3 py-1.5 text-white" : "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700"}>Ops &amp; Booking</button>
            <button type="button" onClick={() => setView("delays")} className={view === "delays" ? "rounded-lg border border-slate-900 bg-slate-900 px-3 py-1.5 text-white" : "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-700"}>Delays</button>
          </div>

          {token ? (
            <div className="flex items-center gap-3 text-sm">
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-emerald-700">
                {authUser || "Authenticated"}
              </span>
              <button
                onClick={logout}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-100"
              >
                Sign out
              </button>
            </div>
          ) : (
            <form onSubmit={login} className="flex flex-wrap items-center gap-2 text-sm">
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="rounded-lg border border-slate-300 px-2.5 py-1.5"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="rounded-lg border border-slate-300 px-2.5 py-1.5"
              />
              <button type="submit" className="rounded-lg bg-slate-900 px-3.5 py-1.5 font-medium text-white hover:bg-slate-800">
                Sign in
              </button>
              {authMsg && <span className="text-xs text-slate-600">{authMsg}</span>}
            </form>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-6">
        {view === "ops" ? (
          <div className="space-y-6">
<form onSubmit={searchFlights} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              list="airport-list"
              value={origin}
              onChange={(e) => setOrigin(e.target.value.toUpperCase())}
              placeholder="Origin (e.g. ATL)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              list="airport-list"
              value={destination}
              onChange={(e) => setDestination(e.target.value.toUpperCase())}
              placeholder="Destination (e.g. LAX)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="date"
              value={flightDate}
              onChange={(e) => setFlightDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
              Search Flights
            </button>
          </div>
          {searchError && <p className="mt-3 text-sm text-rose-600">{searchError}</p>}

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4">Flight</th>
                  <th className="py-2 pr-4">Route</th>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 pr-4">Action</th>
                </tr>
              </thead>
              <tbody>
                {flights.map((f) => (
                  <tr key={`${f.flight_id}-${f.flight_date}`} className="border-b border-slate-100">
                    <td className="py-2.5 pr-4 font-mono font-medium">
                      {f.carrier_code} {f.flight_no} (#{f.flight_id})
                    </td>
                    <td className="py-2.5 pr-4">{f.origin} → {f.destination}</td>
                    <td className="py-2.5 pr-4">{f.flight_date}</td>
                    <td className="py-2.5 pr-4">
                      <button
                        type="button"
                        onClick={() => openFlightSeats(f)}
                        className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-100"
                      >
                        Select Seats
                      </button>
                    </td>
                  </tr>
                ))}
                {flights.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-4 text-center text-slate-500">No flights returned.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </form>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">
                Seat Picker {selectedFlight ? `— ${selectedFlight.carrier_code} ${selectedFlight.flight_no}` : ""}
              </h2>
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="h-3 w-3 rounded border border-emerald-400 bg-emerald-100" /> Available
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-3 w-3 rounded border border-amber-400 bg-amber-100" /> Held
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-3 w-3 rounded border border-slate-400 bg-slate-200" /> Booked
                </span>
              </div>
            </div>

            {seats.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                No seat inventory seeded for this flight. Run <code>infra/etl/seed_seats.sql</code> after ETL.
              </p>
            ) : (
              <>
                <div className="mt-4 grid grid-cols-6 gap-2">
                  {seats.map((seat) => {
                    const isBooked = seat.status === "BOOKED";
                    const isHeld = seat.status === "HELD";
                    const isSelected = selectedSeat === seat.seat_no;
                    return (
                      <button
                        key={seat.seat_no}
                        disabled={isBooked}
                        onClick={() => handleSeatClick(seat)}
                        className={`rounded-lg border px-2 py-2 text-center font-mono text-xs transition ${
                          isBooked
                            ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
                            : isSelected
                              ? "border-blue-600 bg-blue-600 font-semibold text-white"
                              : isHeld
                                ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                                : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                        }`}
                      >
                        <div>{seat.seat_no}</div>
                        <div className="text-[10px] opacity-80">{isHeld ? "HELD" : `$${seat.fare}`}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <div className="text-sm text-slate-700">
                    {activeSeatObj ? (
                      <>
                        Selected: <strong className="font-mono">{activeSeatObj.seat_no}</strong> (${activeSeatObj.fare})
                        {holdExpiresAt && (
                          <span className="ml-2 text-xs text-amber-700">
                            Hold expires: {new Date(holdExpiresAt).toLocaleTimeString()}
                          </span>
                        )}
                      </>
                    ) : (
                      "Click an available seat to hold for 120s"
                    )}
                  </div>
                  <button
                    disabled={!activeSeatObj || submitting}
                    onClick={bookSelectedSeat}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {submitting ? "Confirming..." : "Confirm Booking"}
                  </button>
                </div>
              </>
            )}

            {bookingMsg && <p className="mt-3 text-sm font-medium text-emerald-700">{bookingMsg}</p>}
            {bookingErr && <p className="mt-3 text-sm font-medium text-rose-600">{bookingErr}</p>}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">My Bookings</h2>
              <button
                onClick={() => loadMyBookings()}
                className="rounded-md border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-100"
              >
                Refresh
              </button>
            </div>
            {!token ? (
              <p className="mt-4 text-sm text-slate-500">Sign in to view and manage your bookings.</p>
            ) : loadingBookings ? (
              <p className="mt-4 text-sm text-slate-500">Loading bookings...</p>
            ) : bookings.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">No bookings yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {bookings.map((b) => (
                  <div
                    key={b.booking_id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm"
                  >
                    <div>
                      <div className="font-mono font-semibold">
                        #{b.booking_id} • {b.carrier_code} {b.flight_no} • Seat {b.seat_no}
                      </div>
                      <div className="text-xs text-slate-500">
                        {b.origin} → {b.destination} ({b.flight_date}) • {b.status} • Payment: {b.payment_status || "—"}
                      </div>
                    </div>
                    {b.status === "CONFIRMED" && (
                      <button
                        onClick={() => cancelBooking(b.booking_id)}
                        className="rounded-md border border-rose-300 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <DelaysDashboard />
          </div>
        )}
      </main>
    </div>
  );
}