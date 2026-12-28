import { useEffect, useState } from "react";

interface Airport {
  iata_code: string;
  name: string;
  city: string;
  country_code: string;
}

interface Flight {
  flight_id: number;
  flight_date: string;
  carrier_code: string;
  flight_no: string;
  origin: string;
  destination: string;
  scheduled_dep_utc: string;
  scheduled_arr_utc: string;
  dep_delay_min: number | null;
  arr_delay_min: number | null;
  cancelled: boolean;
}

function useAirportLookup(query: string) {
  const [options, setOptions] = useState<Airport[]>([]);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setOptions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`http://localhost:8080/api/airports?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          setOptions(await res.json());
        }
      } catch {
        // ignore transient lookup errors
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);
  return options;
}

export default function App() {
  const [origin, setOrigin] = useState("ATL");
  const [destination, setDestination] = useState("LAX");
  const [date, setDate] = useState("2026-01-15");
  const [flights, setFlights] = useState<Flight[]>([]);
  const [cacheHeader, setCacheHeader] = useState<string>("—");
  const [lastMs, setLastMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const originOptions = useAirportLookup(origin);
  const destOptions = useAirportLookup(destination);

  async function runSearch(o = origin, d = destination, dt = date) {
    setLoading(true);
    setError("");
    const t0 = performance.now();
    try {
      const params = new URLSearchParams({
        origin: o.trim().toUpperCase(),
        destination: d.trim().toUpperCase(),
        date: dt,
        limit: "50",
      });
      const res = await fetch(`http://localhost:8080/api/flights/search?${params}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: Flight[] = await res.json();
      setCacheHeader(res.headers.get("X-Cache") ?? "—");
      setLastMs(Math.round(performance.now() - t0));
      setFlights(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    runSearch();
  }

  const total = flights.length;
  const cancelledCount = flights.filter((f) => f.cancelled).length;
  const depDelays = flights.map((f) => f.dep_delay_min).filter((v): v is number => v !== null);
  const arrDelays = flights.map((f) => f.arr_delay_min).filter((v): v is number => v !== null);
  const avgDep = depDelays.length ? (depDelays.reduce((a, b) => a + b, 0) / depDelays.length).toFixed(1) : "—";
  const avgArr = arrDelays.length ? (arrDelays.reduce((a, b) => a + b, 0) / arrDelays.length).toFixed(1) : "—";
  const cancelRate = total ? ((cancelledCount / total) * 100).toFixed(1) : "0.0";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">FlightOps</h1>
            <p className="text-sm text-slate-400">Partitioned BTS schedule & delay telemetry console</p>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="rounded bg-slate-900 border border-slate-800 px-2.5 py-1 text-slate-300">
              Cache: <strong className="text-emerald-400">{cacheHeader}</strong>
            </span>
            <span className="rounded bg-slate-900 border border-slate-800 px-2.5 py-1 text-slate-300">
              RTT: <strong className="text-sky-400">{lastMs !== null ? `${lastMs} ms` : "—"}</strong>
            </span>
          </div>
        </header>

        <div className="flex flex-wrap gap-2 text-xs">
          {[
            ["ATL", "LAX", "2026-01-15", "ATL → LAX (Jan 15)"],
            ["JFK", "MIA", "2026-01-20", "JFK → MIA (Jan 20)"],
            ["ORD", "SFO", "2026-02-10", "ORD → SFO (Feb 10)"],
          ].map(([o, d, dt, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                setOrigin(o);
                setDestination(d);
                setDate(dt);
                runSearch(o, d, dt);
              }}
              className="rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 px-3 py-1.5 text-slate-300"
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={onSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="relative">
            <input
              list="origin-airports"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="Origin (IATA or city)"
              className="w-full rounded-lg bg-slate-900 border border-slate-800 px-3 py-2 font-mono uppercase"
            />
            <datalist id="origin-airports">
              {originOptions.map((a) => (
                <option key={a.iata_code} value={a.iata_code}>
                  {a.city} — {a.name}
                </option>
              ))}
            </datalist>
          </div>
          <div className="relative">
            <input
              list="dest-airports"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="Destination (IATA or city)"
              className="w-full rounded-lg bg-slate-900 border border-slate-800 px-3 py-2 font-mono uppercase"
            />
            <datalist id="dest-airports">
              {destOptions.map((a) => (
                <option key={a.iata_code} value={a.iata_code}>
                  {a.city} — {a.name}
                </option>
              ))}
            </datalist>
          </div>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg bg-slate-900 border border-slate-800 px-3 py-2"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-medium px-4 py-2"
          >
            {loading ? "Searching..." : "Search"}
          </button>
        </form>

        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="text-xs text-slate-400">Flights</div>
            <div className="mt-1 text-2xl font-mono font-semibold">{total}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="text-xs text-slate-400">Avg Dep Delay</div>
            <div className="mt-1 text-2xl font-mono font-semibold">{avgDep === "—" ? "—" : `${avgDep}m`}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="text-xs text-slate-400">Avg Arr Delay</div>
            <div className="mt-1 text-2xl font-mono font-semibold">{avgArr === "—" ? "—" : `${avgArr}m`}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="text-xs text-slate-400">Cancel Rate</div>
            <div className="mt-1 text-2xl font-mono font-semibold">{cancelRate}%</div>
          </div>
        </section>

        {error && <p className="text-rose-400 text-sm">{error}</p>}

        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-3 px-4">Flight</th>
                <th className="py-3 px-4">Route</th>
                <th className="py-3 px-4">Dep (UTC)</th>
                <th className="py-3 px-4">Arr (UTC)</th>
                <th className="py-3 px-4">Dep Delay</th>
                <th className="py-3 px-4">Arr Delay</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody>
              {flights.map((f) => (
                <tr key={`${f.flight_date}-${f.flight_id}`} className="border-b border-slate-800/60">
                  <td className="py-2.5 px-4 font-mono">{f.carrier_code} {f.flight_no}</td>
                  <td className="py-2.5 px-4 font-mono">{f.origin} → {f.destination}</td>
                  <td className="py-2.5 px-4 font-mono text-xs">{f.scheduled_dep_utc.slice(11, 16)}</td>
                  <td className="py-2.5 px-4 font-mono text-xs">{f.scheduled_arr_utc.slice(11, 16)}</td>
                  <td className="py-2.5 px-4 font-mono">{f.dep_delay_min ?? "—"}m</td>
                  <td className="py-2.5 px-4 font-mono">{f.arr_delay_min ?? "—"}m</td>
                  <td className="py-2.5 px-4">{f.cancelled ? "Cancelled" : "Active"}</td>
                </tr>
              ))}
              {!loading && flights.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 px-4 text-center text-slate-500">
                    No flights loaded for this query yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
