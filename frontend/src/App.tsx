import { useEffect, useMemo, useState } from "react";

type Mode = "direct" | "connections";

interface DirectFlight {
  flight_id: number;
  flight_date: string;
  carrier_code: string;
  flight_no: string;
  tail_no: string | null;
  origin: string;
  destination: string;
  scheduled_dep_utc: string;
  actual_dep_utc: string | null;
  scheduled_arr_utc: string;
  actual_arr_utc: string | null;
  dep_delay_min: number | null;
  arr_delay_min: number | null;
  cancelled: boolean;
}

interface ConnectionFlight {
  leg1_flight_id: number;
  leg1_carrier: string;
  leg1_flight_no: string;
  leg1_origin: string;
  layover_airport: string;
  leg1_dep_utc: string;
  leg1_arr_utc: string;
  leg1_arr_delay_min: number | null;
  leg2_flight_id: number;
  leg2_carrier: string;
  leg2_flight_no: string;
  leg2_origin: string;
  leg2_destination: string;
  leg2_dep_utc: string;
  leg2_arr_utc: string;
  leg2_dep_delay_min: number | null;
  layover_min: number;
  total_duration_min: number;
}

interface AuthUser {
  userId: number;
  email: string;
  fullName: string;
  role: string;
}

const API_ROOT = "http://localhost:8080/api";
const API_BASE = `${API_ROOT}/flights`;
const TOKEN_KEY = "flightops_jwt";

const COMMON_AIRPORTS = [
  "ATL", "LAX", "DFW", "DEN", "ORD", "JFK", "SFO", "SEA", "LAS", "PHX", "MIA", "BOS", "DAL", "IAH", "CLT", "AUS",
];

function formatMins(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function formatTime(iso: string | null): string {
  if (!iso) return "N/A";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d) + " UTC";
}

function formatDelay(delay: number | null): string {
  if (delay === null || delay === undefined) return "N/A";
  return `${delay > 0 ? "+" : ""}${delay}m`;
}

export default function App() {
  const [mode, setMode] = useState<Mode>("connections");
  const [origin, setOrigin] = useState("ATL");
  const [destination, setDestination] = useState("LAX");
  const [date, setDate] = useState("2026-02-10");
  const [minLayoverMin, setMinLayoverMin] = useState(45);
  const [maxLayoverMin, setMaxLayoverMin] = useState(360);
  const [limit, setLimit] = useState(20);

  const [directFlights, setDirectFlights] = useState<DirectFlight[]>([]);
  const [connections, setConnections] = useState<ConnectionFlight[]>([]);
  const [cacheHeader, setCacheHeader] = useState<string>("IDLE");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auth state
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      setUser(null);
      return;
    }
    let cancelled = false;
    fetch(`${API_ROOT}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Session expired");
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        setUser({
          userId: Number(data.user_id ?? data.userId),
          email: data.email,
          fullName: data.full_name ?? data.fullName,
          role: data.role,
        });
      })
      .catch(() => {
        if (cancelled) return;
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
        setUser(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    try {
      const endpoint = authMode === "login" ? "login" : "register";
      const body =
        authMode === "login"
          ? { email, password }
          : { email, password, fullName };

      const res = await fetch(`${API_ROOT}/auth/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const raw = await res.text();
      let data: Record<string, unknown> = {};
      if (raw) {
        try {
          data = JSON.parse(raw);
        } catch {
          data = { error: raw };
        }
      }
      if (!res.ok) {
        const msg = typeof data.error === "string" ? data.error : `Authentication failed (${res.status})`;
        throw new Error(msg);
      }

      localStorage.setItem(TOKEN_KEY, data.token);
      setToken(data.token);
      setUser({
        userId: Number(data.userId),
        email: data.email,
        fullName: data.fullName,
        role: data.role,
      });
      setPassword("");
      setAuthOpen(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setAuthLoading(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
  }

  const airportOptions = useMemo(() => {
    const set = new Set<string>(COMMON_AIRPORTS);
    for (const c of connections) {
      set.add(c.leg1_origin);
      set.add(c.layover_airport);
      set.add(c.leg2_destination);
    }
    for (const f of directFlights) {
      set.add(f.origin);
      set.add(f.destination);
    }
    return Array.from(set).sort();
  }, [connections, directFlights]);

  const summary = useMemo(() => {
    if (mode === "connections") {
      const count = connections.length;
      if (!count) return { count: 0, primaryLabel: "Avg duration", primaryValue: "N/A", secondaryLabel: "Layover range", secondaryValue: "N/A" };
      const avgDur = Math.round(connections.reduce((acc, c) => acc + c.total_duration_min, 0) / count);
      const minLay = Math.min(...connections.map((c) => c.layover_min));
      const maxLay = Math.max(...connections.map((c) => c.layover_min));
      return {
        count,
        primaryLabel: "Avg duration",
        primaryValue: formatMins(avgDur),
        secondaryLabel: "Layover range",
        secondaryValue: `${formatMins(minLay)} - ${formatMins(maxLay)}`,
      };
    }
    const count = directFlights.length;
    if (!count) return { count: 0, primaryLabel: "On-time / early", primaryValue: "N/A", secondaryLabel: "Cancelled", secondaryValue: "N/A" };
    const delays = directFlights.map((f) => f.arr_delay_min).filter((v): v is number => v !== null && v !== undefined);
    const avgDelay = delays.length ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length) : null;
    const cancelledCount = directFlights.filter((f) => f.cancelled).length;
    return {
      count,
      primaryLabel: "Avg arr delay",
      primaryValue: avgDelay === null ? "N/A" : formatDelay(avgDelay),
      secondaryLabel: "Cancelled",
      secondaryValue: String(cancelledCount),
    };
  }, [mode, connections, directFlights]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        origin: origin.trim().toUpperCase(),
        destination: destination.trim().toUpperCase(),
        date,
        limit: String(limit),
      });

      if (mode === "connections") {
        params.set("minLayoverMin", String(minLayoverMin));
        params.set("maxLayoverMin", String(maxLayoverMin));
      }

      const endpoint = mode === "direct" ? "search" : "connections";
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(`${API_BASE}/${endpoint}?${params.toString()}`, { headers });
      if (!res.ok) {
        throw new Error(`Request failed with status ${res.status}`);
      }

      setCacheHeader(res.headers.get("X-Cache") ?? "NONE");
      const data = await res.json();

      if (mode === "direct") {
        setDirectFlights(Array.isArray(data) ? data : []);
        setConnections([]);
      } else {
        setConnections(Array.isArray(data) ? data : []);
        setDirectFlights([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load flights");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">FlightOps Telemetry</h1>
            <p className="text-sm text-slate-400">
              Partitioned PostgreSQL 16 + Redis 7 cached search
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                cacheHeader === "HIT"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  : cacheHeader === "MISS"
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "bg-slate-800 text-slate-300 border border-slate-700"
              }`}
            >
              X-Cache: {cacheHeader}
            </span>

            {user ? (
              <div className="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs">
                <span className="font-medium text-slate-200">{user.email}</span>
                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40">
                  {user.role}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-slate-400 hover:text-slate-100 ml-1"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setAuthOpen((v) => !v);
                }}
                className="bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-medium"
              >
                {authOpen ? "Close Auth" : "Sign in / Register"}
              </button>
            )}
          </div>
        </header>

        {authOpen && !user && (
          <form
            onSubmit={handleAuthSubmit}
            className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-end gap-3"
          >
            <div className="w-full flex gap-2">
              <button
                type="button"
                onClick={() => setAuthMode("login")}
                className={`px-3 py-1 rounded text-xs font-medium ${
                  authMode === "login" ? "bg-sky-500 text-slate-950" : "bg-slate-800 text-slate-300"
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => setAuthMode("register")}
                className={`px-3 py-1 rounded text-xs font-medium ${
                  authMode === "register" ? "bg-sky-500 text-slate-950" : "bg-slate-800 text-slate-300"
                }`}
              >
                Register
              </button>
            </div>

            {authMode === "register" && (
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name"
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm flex-1 min-w-44"
              />
            )}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm flex-1 min-w-48"
            />
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (8+ chars)"
              className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm flex-1 min-w-44"
            />
            <button
              type="submit"
              disabled={authLoading}
              className="bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold rounded-lg px-4 py-2 text-sm"
            >
              {authLoading ? "Please wait..." : authMode === "login" ? "Login" : "Create account"}
            </button>

            {authError && (
              <div className="w-full text-xs text-rose-300">{authError}</div>
            )}
          </form>
        )}

        <datalist id="airport-codes">
          {airportOptions.map((code) => (
            <option key={code} value={code} />
          ))}
        </datalist>

        <form
          onSubmit={handleSearch}
          className="bg-slate-900 border border-slate-800 rounded-xl p-4 grid grid-cols-1 md:grid-cols-6 gap-3"
        >
          <div className="md:col-span-6 flex gap-2">
            <button
              type="button"
              onClick={() => setMode("direct")}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
                mode === "direct"
                  ? "bg-sky-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              Direct
            </button>
            <button
              type="button"
              onClick={() => setMode("connections")}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
                mode === "connections"
                  ? "bg-sky-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              1-Stop Connections
            </button>
          </div>

          <input
            list="airport-codes"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            placeholder="Origin (ATL)"
            maxLength={3}
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm uppercase"
          />
          <input
            list="airport-codes"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="Destination (LAX)"
            maxLength={3}
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm uppercase"
          />
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
          />

          {mode === "connections" ? (
            <>
              <input
                type="number"
                value={minLayoverMin}
                onChange={(e) => setMinLayoverMin(Number(e.target.value))}
                min={15}
                max={1440}
                placeholder="Min layover"
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
              />
              <input
                type="number"
                value={maxLayoverMin}
                onChange={(e) => setMaxLayoverMin(Number(e.target.value))}
                min={15}
                max={1440}
                placeholder="Max layover"
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm"
              />
            </>
          ) : (
            <input
              type="number"
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              min={1}
              max={100}
              placeholder="Limit"
              className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm md:col-span-2"
            />
          )}

          <button
            type="submit"
            disabled={loading}
            className="bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold rounded-lg px-4 py-2 text-sm"
          >
            {loading ? "Searching..." : "Search"}
          </button>
        </form>

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-400">Results</div>
            <div className="text-xl font-semibold mt-1">{summary.count}</div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-400">{summary.primaryLabel}</div>
            <div className="text-xl font-semibold mt-1">{summary.primaryValue}</div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-400">{summary.secondaryLabel}</div>
            <div className="text-xl font-semibold mt-1">{summary.secondaryValue}</div>
          </div>
        </section>

        {error && (
          <div className="bg-rose-950/60 border border-rose-700 text-rose-200 rounded-lg px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {mode === "connections" ? (
          <div className="space-y-3">
            {connections.map((c) => (
              <div
                key={`${c.leg1_flight_id}-${c.leg2_flight_id}`}
                className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-sky-300">
                    {c.leg1_carrier} {c.leg1_flight_no} ({c.leg1_origin} {"->"} {c.layover_airport})
                    {" + "}
                    {c.leg2_carrier} {c.leg2_flight_no} ({c.leg2_origin} {"->"} {c.leg2_destination})
                  </div>
                  <div className="text-xs text-slate-400">
                    Leg 1: {formatTime(c.leg1_dep_utc)} {"->"} {formatTime(c.leg1_arr_utc)} (delay: {formatDelay(c.leg1_arr_delay_min)}) |{" "}
                    Leg 2: {formatTime(c.leg2_dep_utc)} {"->"} {formatTime(c.leg2_arr_utc)} (delay: {formatDelay(c.leg2_dep_delay_min)})
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-semibold">{formatMins(c.total_duration_min)}</div>
                  <div className="text-xs text-amber-300">Layover {formatMins(c.layover_min)}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {directFlights.map((f) => (
              <div
                key={f.flight_id}
                className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <div className="text-sm font-semibold text-sky-300">
                    {f.carrier_code} {f.flight_no} | {f.origin} {"->"} {f.destination}
                  </div>
                  <div className="text-xs text-slate-400">
                    {formatTime(f.scheduled_dep_utc)} {"->"} {formatTime(f.scheduled_arr_utc)}
                  </div>
                </div>
                <div className="text-xs text-slate-300">
                  Arr delay: {formatDelay(f.arr_delay_min)} {f.cancelled ? "| CANCELLED" : ""}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
