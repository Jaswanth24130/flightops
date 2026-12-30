import { useEffect, useState } from "react";

export interface DelayRow {
  flight_date: string;
  origin: string;
  destination: string;
  carrier_code: string;
  total_flights: number;
  delayed_flights: number;
  delay_rate_pct: number;
  avg_dep_delay_min: number;
  avg_arr_delay_min: number;
  p95_dep_delay_min: number;
  prev_day_avg_dep_delay_min: number | null;
  rolling_7d_avg_dep_delay_min: number | null;
}

export function DelaysDashboard() {
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [carrier, setCarrier] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [rows, setRows] = useState<DelayRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDelays = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: "200" });
      if (origin.trim()) params.set("origin", origin.trim().toUpperCase());
      if (destination.trim()) params.set("destination", destination.trim().toUpperCase());
      if (carrier.trim()) params.set("carrier", carrier.trim().toUpperCase());
      if (fromDate) params.set("from", fromDate);
      if (toDate) params.set("to", toDate);

      const res = await fetch(`http://localhost:8080/api/analytics/delays?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: DelayRow[] = await res.json();
      setRows(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load delay metrics");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDelays();
  }, []);

  const totalFlights = rows.reduce((acc, r) => acc + Number(r.total_flights || 0), 0);
  const delayedFlights = rows.reduce((acc, r) => acc + Number(r.delayed_flights || 0), 0);
  const avgDelayRate = totalFlights > 0 ? ((delayedFlights / totalFlights) * 100).toFixed(1) : "0.0";
  const maxP95 = rows.length > 0 ? Math.max(...rows.map((r) => Number(r.p95_dep_delay_min || 0))).toFixed(1) : "0.0";

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded border p-3">
          <div className="text-xs opacity-70">Delayed Rate (filtered)</div>
          <div className="text-2xl font-semibold">{avgDelayRate}%</div>
        </div>
        <div className="rounded border p-3">
          <div className="text-xs opacity-70">Peak P95 Dep Delay</div>
          <div className="text-2xl font-semibold">{maxP95} min</div>
        </div>
        <div className="rounded border p-3">
          <div className="text-xs opacity-70">Rows Returned (KPIs on returned rows)</div>
          <div className="text-2xl font-semibold">{rows.length}</div>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void loadDelays();
        }}
        className="flex flex-wrap items-end gap-2"
      >
        <input
          value={origin}
          onChange={(e) => setOrigin(e.target.value)}
          placeholder="Origin (e.g. BLR)"
          maxLength={3}
          className="w-28 rounded border px-2 py-1.5 text-sm uppercase"
        />
        <input
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
          placeholder="Dest (e.g. DEL)"
          maxLength={3}
          className="w-28 rounded border px-2 py-1.5 text-sm uppercase"
        />
        <input
          value={carrier}
          onChange={(e) => setCarrier(e.target.value)}
          placeholder="Carrier (DL)"
          maxLength={4}
          className="w-28 rounded border px-2 py-1.5 text-sm uppercase"
        />
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="rounded border px-2 py-1.5 text-sm"
        />
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="rounded border px-2 py-1.5 text-sm"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? "Loading..." : "Apply"}
        </button>
      </form>

      {error && <div className="rounded border border-red-400 bg-red-50 p-2 text-sm text-red-700">{error}</div>}

      <div className="overflow-x-auto rounded border">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b bg-slate-50">
            <tr>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Route</th>
              <th className="px-3 py-2">Carrier</th>
              <th className="px-3 py-2">Delay %</th>
              <th className="px-3 py-2">Avg Dep</th>
              <th className="px-3 py-2">P95</th>
              <th className="px-3 py-2">Prev Flight</th>
              <th className="px-3 py-2">7-flight Roll</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.flight_date}-${r.origin}-${r.destination}-${r.carrier_code}`} className="border-b">
                <td className="px-3 py-2">{r.flight_date}</td>
                <td className="px-3 py-2">{r.origin} → {r.destination}</td>
                <td className="px-3 py-2">{r.carrier_code}</td>
                <td className="px-3 py-2">{Number(r.delay_rate_pct).toFixed(1)}%</td>
                <td className="px-3 py-2">{Number(r.avg_dep_delay_min).toFixed(1)}m</td>
                <td className="px-3 py-2">{Number(r.p95_dep_delay_min).toFixed(1)}m</td>
                <td className="px-3 py-2">
                  {r.prev_day_avg_dep_delay_min == null ? "-" : `${Number(r.prev_day_avg_dep_delay_min).toFixed(1)}m`}
                </td>
                <td className="px-3 py-2">
                  {r.rolling_7d_avg_dep_delay_min == null ? "-" : `${Number(r.rolling_7d_avg_dep_delay_min).toFixed(1)}m`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}