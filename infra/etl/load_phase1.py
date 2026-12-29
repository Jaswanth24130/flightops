import csv
import glob
import os
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
import psycopg

PG_DSN = "postgresql://flightops:flightops_dev_password@localhost:5432/flightops"
DOWNLOADS = os.path.expanduser("~/Downloads")
UTC = ZoneInfo("UTC")


def load_openflights_tz(path: str) -> dict[str, str]:
    tz_map = {}
    if not os.path.exists(path):
        return tz_map
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        for row in csv.reader(f):
            if len(row) >= 12:
                iata = row[4].strip()
                tz = row[11].strip()
                if len(iata) == 3 and tz and tz != r"\N":
                    tz_map[iata] = tz
    return tz_map


def load_airports(conn, tz_map: dict[str, str]) -> int:
    path = os.path.join(DOWNLOADS, "airports.csv")
    if not os.path.exists(path):
        raise FileNotFoundError(f"Missing {path}. Check that OurAirports is saved as airports.csv in Downloads.")
    rows = []
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        for row in csv.DictReader(f):
            iata = (row.get("iata_code") or "").strip()
            if len(iata) != 3:
                continue
            tz = tz_map.get(iata, "UTC")
            elev = (row.get("elevation_ft") or "").strip()
            lat = (row.get("latitude_deg") or "").strip()
            lon = (row.get("longitude_deg") or "").strip()
            rows.append((
                iata,
                (row.get("name") or iata).strip(),
                (row.get("municipality") or "").strip() or None,
                (row.get("iso_country") or "").strip()[:2] or None,
                float(lat) if lat else None,
                float(lon) if lon else None,
                int(float(elev)) if elev else None,
                tz,
            ))
    with conn.cursor() as cur:
        cur.executemany(
            """
            INSERT INTO airports (iata_code, name, city, country_code, latitude, longitude, elevation_ft, time_zone)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (iata_code) DO NOTHING
            """,
            rows,
        )
    conn.commit()
    return len(rows)


def parse_hhmm(flight_date_str: str, hhmm: str | None, tz_name: str):
    if not hhmm:
        return None
    s = hhmm.strip().replace(".0", "").zfill(4)
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = UTC
    base = datetime.strptime(flight_date_str[:10], "%Y-%m-%d")
    if s == "2400":
        base += timedelta(days=1)
        hh, mm = 0, 0
    else:
        hh, mm = int(s[:2]), int(s[2:4])
        if hh >= 24 or mm >= 60:
            return None
    return base.replace(hour=hh, minute=mm, tzinfo=tz).astimezone(UTC)


def pick_latest_bts_csv() -> str:
    matches = glob.glob(os.path.join(DOWNLOADS, "T_ONTIME_REPORTING_*", "*.csv"))
    if not matches:
        matches = [
            m for m in glob.glob(os.path.join(DOWNLOADS, "*.csv"))
            if os.path.basename(m).lower() != "airports.csv"
        ]
    if not matches:
        raise FileNotFoundError("No extracted BTS CSV found in Downloads.")
    matches.sort(key=os.path.getmtime, reverse=True)
    return matches[0]


def load_flights(conn, tz_map: dict[str, str]) -> tuple[str, int]:
    bts_path = pick_latest_bts_csv()

    with conn.cursor() as cur:
        cur.execute("SELECT iata_code, time_zone FROM airports")
        db_tz = {code: tz for code, tz in cur.fetchall()}
        cur.execute("SELECT COALESCE(MAX(flight_id), 0) FROM flights")
        id_offset = cur.fetchone()[0]

    for k, v in tz_map.items():
        db_tz.setdefault(k, v)

    batch = []
    total = 0
    with open(bts_path, "r", encoding="utf-8", errors="replace") as f:
        reader = csv.DictReader(f)
        for idx, row in enumerate(reader, start=1):
            raw_date = (row.get("FL_DATE") or row.get("FlightDate") or "").strip()
            if not raw_date:
                continue
            if "/" in raw_date:
                fdate = datetime.strptime(raw_date.split(" ")[0], "%m/%d/%Y").strftime("%Y-%m-%d")
            else:
                fdate = raw_date[:10]

            carrier = (row.get("OP_UNIQUE_CARRIER") or row.get("Reporting_Airline") or "").strip()
            flight_no = (row.get("OP_CARRIER_FL_NUM") or row.get("Flight_Number_Reporting_Airline") or "").strip()
            origin = (row.get("ORIGIN") or row.get("Origin") or "").strip()
            dest = (row.get("DEST") or row.get("Dest") or "").strip()
            if not (fdate and carrier and origin and dest):
                continue

            tail = (row.get("TAIL_NUM") or row.get("Tail_Number") or "").strip() or None
            o_tz = db_tz.get(origin, "UTC")
            d_tz = db_tz.get(dest, "UTC")

            sched_dep = parse_hhmm(fdate, row.get("CRS_DEP_TIME") or row.get("CRSDepTime"), o_tz)
            sched_arr = parse_hhmm(fdate, row.get("CRS_ARR_TIME") or row.get("CRSArrTime"), d_tz)
            if not sched_dep or not sched_arr:
                continue
            if sched_arr < sched_dep:
                sched_arr += timedelta(days=1)

            def to_int(val):
                if val is None or str(val).strip() == "":
                    return None
                return int(float(val))

            dep_delay = to_int(row.get("DEP_DELAY") or row.get("DepDelay"))
            arr_delay = to_int(row.get("ARR_DELAY") or row.get("ArrDelay"))
            act_dep = sched_dep + timedelta(minutes=dep_delay) if dep_delay is not None else None
            act_arr = sched_arr + timedelta(minutes=arr_delay) if arr_delay is not None else None
                return int(float(str(val).strip()))

            cancelled = str(row.get("CANCELLED") or row.get("Cancelled") or "0").strip() in ("1", "1.0", "true", "True")

            batch.append((
                id_offset + idx, fdate, carrier, flight_no, tail, origin, dest,
                sched_dep, act_dep, sched_arr, act_arr,
                to_int(row.get("DEP_DELAY") or row.get("DepDelay")),
                to_int(row.get("ARR_DELAY") or row.get("ArrDelay")),
                cancelled,
            ))

            if len(batch) >= 5000:
                _flush_flights(conn, batch)
                total += len(batch)
                batch.clear()

    if batch:
        _flush_flights(conn, batch)
        total += len(batch)
    return bts_path, total


def _flush_flights(conn, batch):
    airports_needed = sorted({r[5] for r in batch} | {r[6] for r in batch})
    carriers = sorted({r[2] for r in batch})
    with conn.cursor() as cur:
        cur.executemany(
            "INSERT INTO airlines (carrier_code, name) VALUES (%s, %s) ON CONFLICT DO NOTHING",
            [(c, c) for c in carriers],
        )
        cur.executemany(
            "INSERT INTO airports (iata_code, name, time_zone) VALUES (%s, %s, 'UTC') ON CONFLICT DO NOTHING",
            [(a, a) for a in airports_needed],
        )
        cur.executemany(
            """
            INSERT INTO flights (
                flight_id, flight_date, carrier_code, flight_no, tail_no,
                origin, destination, scheduled_dep_utc, actual_dep_utc,
                scheduled_arr_utc, actual_arr_utc, dep_delay_min, arr_delay_min, cancelled
            )
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
            ON CONFLICT (flight_date, carrier_code, flight_no, origin, destination, scheduled_dep_utc) DO NOTHING
            """,
            batch,
        )
    conn.commit()


def main():
    tz_map = load_openflights_tz(os.path.join(DOWNLOADS, "airports.dat"))
    with psycopg.connect(PG_DSN) as conn:
        airport_count = load_airports(conn, tz_map)
        bts_path, flight_count = load_flights(conn, tz_map)
    print(f"File: {bts_path}")
    print(f"Loaded airports (processed): {airport_count}, flights (processed): {flight_count}")


if __name__ == "__main__":
    main()