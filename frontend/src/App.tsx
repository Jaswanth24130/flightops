import { useState } from "react";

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

export default function App() {
  const [origin, setOrigin] = useState("ATL");
  const [destination, setDestination] = useState("LAX");
  const [date, setDate] = useState("2026-01-15");
  const [flights, setFlights] = useState<Flight[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function searchFlights(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        origin: origin.trim().toUpperCase(),
        destination: destination.trim().toUpperCase(),
        date,
        limit: "25",
      });
      const res = await fetch(`http://localhost:8080/api/flights/search?${params}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: Flight[] = await res.json();
      setFlights(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="flex items-baseline justify-between border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">FlightOps</h1>
            <p className="text-sm text-slate-400">Schedule & delay telemetry console</p>
          </div>
          <span className="text-xs font-mono text-emerald-400">API :8080</span>
        </header>

        <form onSubmit={searchFlights} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            placeholder="Origin (ATL)"
            maxLength={3}
            className="rounded-lg bg-slate-900 border border-slate-800 px-3 py-2 font-mono uppercase"
          />
          <input
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="Destination (LAX)"
            maxLength={3}
            className="rounded-lg bg-slate-900 border border-slate-800 px-3 py-2 font-mono uppercase"
          />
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
