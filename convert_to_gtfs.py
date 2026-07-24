"""
Convert mitradarat.json (data trayek Suroboyo Bus + Trans Jatim area Surabaya)
menjadi GTFS ZIP standar, siap dipakai OpenTripPlanner.

Asumsi yang dipakai (karena data sumber tidak punya jadwal real):
- Hanya rute dengan isOperating == True yang dimasukkan
- Semua rute (pref 3501 = Suroboyo Bus, pref 5 = Trans Jatim) dimasukkan
- Headway (interval kedatangan bus) diasumsikan rata 15 menit -> frequencies.txt
- Waktu tempuh antar halte diestimasi dari jarak sepanjang shape (bukan garis lurus),
  dengan asumsi kecepatan rata-rata 20 km/jam + dwell time 30 detik per halte
- Layanan dianggap beroperasi setiap hari (calendar.txt: all days = 1)
- stop_times menggunakan waktu relatif dari 00:00:00 (dipakai bersama frequencies.txt
  sesuai spesifikasi GTFS untuk frequency-based service)
"""

import json
import csv
import math
import zipfile
import os

SRC = "/mnt/user-data/uploads/mitradarat.json"
OUT_DIR = "/home/claude/gtfs_build/gtfs_out"
AVG_SPEED_KMH = 20.0
DWELL_SECONDS = 30
HEADWAY_SECONDS = 15 * 60

os.makedirs(OUT_DIR, exist_ok=True)

with open(SRC, encoding="utf-8") as f:
    data = json.load(f)

all_stops = data["stops"]
routes_raw = [r for r in data["routes"] if r["pref"] in ("3501", "5") and r["isOperating"]]

print(f"Memakai {len(routes_raw)} rute aktif")


def haversine_m(lat1, lon1, lat2, lon2):
    R = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def cumulative_distances(shape_lnglat):
    """shape_lnglat: list of [lng, lat]. Returns list of cumulative distance (m) per point."""
    cum = [0.0]
    for i in range(1, len(shape_lnglat)):
        lon1, lat1 = shape_lnglat[i - 1]
        lon2, lat2 = shape_lnglat[i]
        cum.append(cum[-1] + haversine_m(lat1, lon1, lat2, lon2))
    return cum


def nearest_point_index(shape_lnglat, lat, lon, start_from=0):
    """Cari titik terdekat, tapi hanya di antara index >= start_from.
    Ini memaksa hasil selalu maju sepanjang shape, menghindari shape yang
    loop/muter balik ke-match ke titik yang lebih awal (menyebabkan waktu
    tempuh jadi mundur / non-monotonic)."""
    best_i, best_d = start_from, float("inf")
    for i in range(start_from, len(shape_lnglat)):
        slon, slat = shape_lnglat[i]
        d = (slat - lat) ** 2 + (slon - lon) ** 2  # cheap proxy, ok for nearest search
        if d < best_d:
            best_d = d
            best_i = i
    return best_i


def seconds_to_gtfs_time(total_seconds):
    h = int(total_seconds // 3600)
    m = int((total_seconds % 3600) // 60)
    s = int(total_seconds % 60)
    return f"{h:02d}:{m:02d}:{s:02d}"


def parse_operating_hours(s):
    # format: "05:30 - 21:00"
    try:
        start, end = [p.strip() for p in s.split("-")]
        return start + ":00", end + ":00"
    except Exception:
        return "05:00:00", "21:00:00"


# ---------- Build in-memory tables ----------

agencies = [
    {
        "agency_id": "suroboyobus",
        "agency_name": "Suroboyo Bus",
        "agency_url": "https://dishub.surabaya.go.id/",
        "agency_timezone": "Asia/Jakarta",
        "agency_lang": "id",
    },
    {
        "agency_id": "transjatim",
        "agency_name": "Trans Jatim",
        "agency_url": "https://dephub.go.id/",
        "agency_timezone": "Asia/Jakarta",
        "agency_lang": "id",
    },
]

used_stop_ids = set()
for r in routes_raw:
    used_stop_ids.update(r["stopIds"])

stops_rows = []
for sid in used_stop_ids:
    s = all_stops.get(sid)
    if not s:
        continue
    stops_rows.append(
        {
            "stop_id": sid,
            "stop_name": s["name"],
            "stop_lat": s["lat"],
            "stop_lon": s["lng"],
        }
    )

routes_rows = []
trips_rows = []
stop_times_rows = []
shapes_rows = []
frequencies_rows = []
calendar_rows = [
    {
        "service_id": "everyday",
        "monday": 1, "tuesday": 1, "wednesday": 1, "thursday": 1,
        "friday": 1, "saturday": 1, "sunday": 1,
        "start_date": "20260101", "end_date": "20271231",
    }
]

for r in routes_raw:
    route_id = r["id"]
    agency_id = "suroboyobus" if r["pref"] == "3501" else "transjatim"

    routes_rows.append(
        {
            "route_id": route_id,
            "agency_id": agency_id,
            "route_short_name": r["shortName"],
            "route_long_name": r["fullName"],
            "route_desc": f"{r['origin']} - {r['toward']}",
            "route_type": 3,  # bus
            "route_color": r["color"],
            "route_text_color": "FFFFFF",
        }
    )

    shape_id = f"{route_id}-shp"
    shape_pts = r["shape"]  # list of [lng, lat]
    for seq, (lon, lat) in enumerate(shape_pts):
        shapes_rows.append(
            {
                "shape_id": shape_id,
                "shape_pt_lat": lat,
                "shape_pt_lon": lon,
                "shape_pt_sequence": seq,
            }
        )
    cum = cumulative_distances(shape_pts)
    total_dist_m = cum[-1] if cum else 0.0

    trip_id = f"{route_id}-trip1"
    trips_rows.append(
        {
            "route_id": route_id,
            "service_id": "everyday",
            "trip_id": trip_id,
            "trip_headsign": r["toward"],
            "shape_id": shape_id,
            "direction_id": 0,
        }
    )

    # estimate arrival time at each stop along the route based on distance-along-shape
    last_idx = 0
    for seq, sid in enumerate(r["stopIds"]):
        s = all_stops.get(sid)
        if not s:
            continue
        idx = nearest_point_index(shape_pts, s["lat"], s["lng"], start_from=last_idx)
        last_idx = idx
        dist_at_stop = cum[idx] if idx < len(cum) else total_dist_m
        travel_time_s = (dist_at_stop / 1000.0) / AVG_SPEED_KMH * 3600.0
        arrival = travel_time_s + seq * DWELL_SECONDS
        stop_times_rows.append(
            {
                "trip_id": trip_id,
                "arrival_time": seconds_to_gtfs_time(arrival),
                "departure_time": seconds_to_gtfs_time(arrival + DWELL_SECONDS),
                "stop_id": sid,
                "stop_sequence": seq,
            }
        )

    start_t, end_t = parse_operating_hours(r["operatingHours"])
    frequencies_rows.append(
        {
            "trip_id": trip_id,
            "start_time": start_t,
            "end_time": end_t,
            "headway_secs": HEADWAY_SECONDS,
        }
    )

# ---------- Write CSV files ----------

def write_csv(filename, rows, fieldnames):
    path = os.path.join(OUT_DIR, filename)
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        w.writeheader()
        for row in rows:
            w.writerow(row)


write_csv("agency.txt", agencies, ["agency_id", "agency_name", "agency_url", "agency_timezone", "agency_lang"])
write_csv("stops.txt", stops_rows, ["stop_id", "stop_name", "stop_lat", "stop_lon"])
write_csv("routes.txt", routes_rows, ["route_id", "agency_id", "route_short_name", "route_long_name", "route_desc", "route_type", "route_color", "route_text_color"])
write_csv("trips.txt", trips_rows, ["route_id", "service_id", "trip_id", "trip_headsign", "shape_id", "direction_id"])
write_csv("stop_times.txt", stop_times_rows, ["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence"])
write_csv("shapes.txt", shapes_rows, ["shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence"])
write_csv("frequencies.txt", frequencies_rows, ["trip_id", "start_time", "end_time", "headway_secs"])
write_csv("calendar.txt", calendar_rows, ["service_id", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "start_date", "end_date"])

# ---------- Zip ----------
zip_path = "/home/claude/gtfs_build/suratransit_gtfs.zip"
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
    for fname in ["agency.txt", "stops.txt", "routes.txt", "trips.txt", "stop_times.txt", "shapes.txt", "frequencies.txt", "calendar.txt"]:
        zf.write(os.path.join(OUT_DIR, fname), fname)

print("Selesai.")
print("stops:", len(stops_rows))
print("routes:", len(routes_rows))
print("trips:", len(trips_rows))
print("stop_times:", len(stop_times_rows))
print("shapes points:", len(shapes_rows))
print("Output:", zip_path)
