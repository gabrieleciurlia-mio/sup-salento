#!/usr/bin/env python3
"""Calcola, per ogni spot, l'orientamento reale della costa e il fetch per settore.

Non stima a occhio: parte da un punto in acqua davanti alla spiaggia, lancia raggi
ogni 10 gradi contro la linea di costa di OpenStreetMap (natural=coastline) e ricava:

  - fetch[b]         km di mare libero nella direzione b (max 30) -> quanto puo' crescere l'onda
  - normaleMare      centro del settore aperto = direzione del mare aperto vista dallo spot
  - settoreOffshore  provenienza del vento che spinge al largo (= normaleMare + 180)

Il punto in acqua viene verificato con l'API elevation di Open-Meteo: deve dare 0 m.

Uso:  python3 orientamento_costa.py coastline.json
La coastline si scarica con:
  curl -s -X POST -d '[out:json][timeout:90];way["natural"="coastline"](39.90,17.70,40.65,18.60);out geom;' \
       https://overpass-api.de/api/interpreter -o coastline.json

Nota: su questo Mac i certificati di Python non sono configurati (urllib fallisce con
CERTIFICATE_VERIFY_FAILED), quindi le chiamate HTTP passano da curl.
"""
import json
import math
import subprocess
import sys

R_TERRA = 6371.0
FETCH_MAX = 30.0

# nome, lat/lon del punto di partenza a riva, lat/lon di un punto in acqua davanti alla spiaggia
SPOTS = [
    ("san-cataldo", 40.386, 18.315, 40.390, 18.320),
    ("torre-chianca", 40.43374, 18.25072, 40.43650, 18.25400),
    ("san-foca", 40.311, 18.417, 40.313, 18.423),
    ("torre-dell-orso", 40.271, 18.428, 40.271, 18.434),
    ("otranto", 40.152, 18.494, 40.154, 18.500),
    ("punta-prosciutto", 40.29082, 17.79488, 40.28765, 17.79072),
    ("torre-lapillo", 40.271, 17.834, 40.267, 17.830),
    ("porto-cesareo", 40.256, 17.892, 40.251, 17.887),
    ("sant-isidoro", 40.208, 17.906, 40.205, 17.901),
    ("porto-selvaggio", 40.155, 17.936, 40.154, 17.930),
    ("gallipoli-baia-verde", 40.037, 17.977, 40.035, 17.971),
]


def proietta(lat, lon, lat0, lon0):
    x = math.radians(lon - lon0) * math.cos(math.radians(lat0)) * R_TERRA
    y = math.radians(lat - lat0) * R_TERRA
    return x, y


def elevazioni(punti):
    """Quota in metri per una lista di (lat, lon). 0 = mare."""
    lats = ",".join(f"{p[0]:.5f}" for p in punti)
    lons = ",".join(f"{p[1]:.5f}" for p in punti)
    url = f"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={lons}"
    out = subprocess.run(["curl", "-s", "-m", "30", url], capture_output=True, text=True).stdout
    return json.loads(out).get("elevation", [])


def segmenti_vicini(elements, lat0, lon0, raggio_km):
    segs = []
    dlat = raggio_km / 111.0
    dlon = raggio_km / (111.0 * math.cos(math.radians(lat0)))
    for el in elements:
        geo = el.get("geometry") or []
        for a, b in zip(geo, geo[1:]):
            if (min(a["lat"], b["lat"]) > lat0 + dlat or max(a["lat"], b["lat"]) < lat0 - dlat
                    or min(a["lon"], b["lon"]) > lon0 + dlon or max(a["lon"], b["lon"]) < lon0 - dlon):
                continue
            segs.append((proietta(a["lat"], a["lon"], lat0, lon0),
                         proietta(b["lat"], b["lon"], lat0, lon0)))
    return segs


def interseca(dx, dy, seg, max_km):
    """Distanza dall'origine all'intersezione del raggio col segmento (o None)."""
    (x1, y1), (x2, y2) = seg
    ex, ey = x2 - x1, y2 - y1
    den = dx * ey - dy * ex
    if abs(den) < 1e-12:
        return None
    t = (-x1 * ey + y1 * ex) / -den if False else ((x1 * ey - y1 * ex) / den)
    u = ((x1 * dy - y1 * dx) / den)
    if 0 < t <= max_km and 0 <= u <= 1:
        return t
    return None


def calcola(elements, lat_acqua, lon_acqua):
    segs = segmenti_vicini(elements, lat_acqua, lon_acqua, FETCH_MAX + 2)
    fetch = {}
    for b in range(0, 360, 10):
        rad = math.radians(b)
        dx, dy = math.sin(rad), math.cos(rad)
        dmin = FETCH_MAX
        for seg in segs:
            d = interseca(dx, dy, seg, FETCH_MAX)
            if d is not None and d < dmin:
                dmin = d
        fetch[b] = round(dmin, 1)
    # direzione del mare = media vettoriale delle direzioni pesata per il fetch
    sx = sum(f * math.sin(math.radians(b)) for b, f in fetch.items())
    sy = sum(f * math.cos(math.radians(b)) for b, f in fetch.items())
    normale = math.degrees(math.atan2(sx, sy)) % 360
    return fetch, normale


def main():
    coast = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "coastline.json"))
    elements = coast["elements"]
    quote = elevazioni([(s[3], s[4]) for s in SPOTS])
    risultati = {}

    print(f"{'spot':22} {'mare verso':>11} {'offshore da':>12} {'fetch medio':>12}  quota punto acqua")
    for i, (nome, lat_r, lon_r, lat_a, lon_a) in enumerate(SPOTS):
        quota = quote[i] if i < len(quote) else None
        fetch, normale = calcola(elements, lat_a, lon_a)
        aperti = [b for b, d in fetch.items() if d >= FETCH_MAX - 0.1]
        medio = sum(fetch.values()) / len(fetch)
        avviso = ""
        if quota is None or quota > 0:
            avviso += "  <-- PUNTO NON IN ACQUA"
        if medio < 3:
            avviso += "  <-- punto troppo chiuso, spostare al largo"
        risultati[nome] = {
            "normaleMare": round(normale),
            "settoreOffshore": round((normale + 180) % 360),
            "fetchKm": fetch,
            "fetchMedioKm": round(medio, 1),
            "orizzonteApertoGradi": len(aperti) * 10,
            "quotaPuntoAcqua": quota,
        }
        print(f"{nome:22} {normale:10.0f}° {(normale+180)%360:11.0f}° {medio:11.1f} km  {quota}{avviso}")

    with open("orientamenti.json", "w") as f:
        json.dump(risultati, f, indent=2)
    print("\nScritto orientamenti.json")


if __name__ == "__main__":
    main()
