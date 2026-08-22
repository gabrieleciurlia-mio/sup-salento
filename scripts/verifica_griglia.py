#!/usr/bin/env python3
"""Sceglie, per ogni spot, il punto da usare sulla marine API e ne misura l'errore.

I modelli d'onda hanno celle da 5 a 25 km: la cella assegnata a uno spot puo' cadere
molto lontano. Lo script prova il punto in acqua davanti alla spiaggia e alcuni punti
spostati al largo lungo la normale, poi tiene quello la cui cella cade piu' vicina
allo spot. Stampa anche la copertura di ogni variabile (ore non nulle su 168).

Uso:  python3 verifica_griglia.py
Nota: su questo Mac i certificati di Python non sono configurati, quindi si passa da curl.
"""
import json
import math
import subprocess

R_TERRA = 6371.0
# le variabili d'onda esistono in tutti i modelli d'onda; temperatura del mare e correnti
# NON esistono nei modelli d'onda (0/168) e arrivano solo dalla chiamata senza `models`
VARIABILI = ["wave_height", "wave_period", "wave_direction", "wind_wave_height"]

# nome, lat/lon punto in acqua (da orientamento_costa.py), normale verso il mare
SPOTS = [
    ("san-cataldo", 40.390, 18.320, 50),
    ("torre-chianca", 40.43650, 18.25400, 42),
    ("san-foca", 40.313, 18.423, 53),
    ("torre-dell-orso", 40.271, 18.434, 50),
    ("otranto", 40.154, 18.500, 59),
    ("punta-prosciutto", 40.28765, 17.79072, 201),
    ("torre-lapillo", 40.267, 17.830, 210),
    ("porto-cesareo", 40.251, 17.887, 225),
    ("sant-isidoro", 40.205, 17.901, 236),
    ("porto-selvaggio", 40.154, 17.930, 244),
    ("gallipoli-baia-verde", 40.035, 17.971, 236),
]


def sposta(lat, lon, bearing, km):
    b = math.radians(bearing)
    dlat = math.degrees(km * math.cos(b) / R_TERRA)
    dlon = math.degrees(km * math.sin(b) / (R_TERRA * math.cos(math.radians(lat))))
    return lat + dlat, lon + dlon


def distanza(lat1, lon1, lat2, lon2):
    x = math.radians(lon2 - lon1) * math.cos(math.radians((lat1 + lat2) / 2))
    y = math.radians(lat2 - lat1)
    return R_TERRA * math.hypot(x, y)


def marine(lat, lon, modello=None):
    url = ("https://marine-api.open-meteo.com/v1/marine"
           f"?latitude={lat:.5f}&longitude={lon:.5f}"
           f"&hourly={','.join(VARIABILI)}&forecast_days=7&timezone=Europe%2FRome"
           + (f"&models={modello}" if modello else ""))
    out = subprocess.run(["curl", "-s", "-m", "40", url], capture_output=True, text=True).stdout
    return json.loads(out)


def main():
    scelte = {}
    for nome, lat, lon, normale in SPOTS:
        candidati = [(0, lat, lon)]
        for km in (3, 6, 10):
            la, lo = sposta(lat, lon, normale, km)
            candidati.append((km, la, lo))

        migliore = None
        for km, la, lo in candidati:
            j = marine(la, lo)
            if "hourly" not in j:
                continue
            d = distanza(lat, lon, j["latitude"], j["longitude"])
            copertura = {v: sum(1 for x in j["hourly"][v] if x is not None) for v in VARIABILI}
            piene = min(copertura.values())
            if piene == 0:
                continue
            if migliore is None or d < migliore["distanzaKm"]:
                migliore = {"offsetKm": km, "lat": round(la, 4), "lon": round(lo, 4),
                            "cellaLat": j["latitude"], "cellaLon": j["longitude"],
                            "distanzaKm": round(d, 1), "oreCoperte": piene,
                            "oreTotali": len(j["hourly"]["time"])}
        if migliore is None:
            print(f"{nome:22} NESSUN PUNTO VALIDO")
            continue
        scelte[nome] = migliore
        print(f"{nome:22} punto {migliore['lat']:.4f},{migliore['lon']:.4f} "
              f"(al largo {migliore['offsetKm']} km)  cella a {migliore['distanzaKm']:5.1f} km  "
              f"copertura {migliore['oreCoperte']}/{migliore['oreTotali']} ore")

    with open("punti_mare.json", "w") as f:
        json.dump(scelte, f, indent=2)
    print("\nScritto punti_mare.json")


if __name__ == "__main__":
    main()
