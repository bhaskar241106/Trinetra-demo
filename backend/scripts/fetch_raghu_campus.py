"""
Fetch tight high-resolution OpenStreetMap GeoJSON, Copernicus/Open-Meteo DEM,
and Zoom-17 Esri World Imagery mosaic centered directly on Raghu Engineering College
(17.9935 N, 83.4168 E) and immediate surroundings.
"""
from __future__ import annotations

import io
import json
import math
import time
import urllib.request
from pathlib import Path
from PIL import Image

OUT_DIR = Path(__file__).resolve().parent.parent / "data" / "raghu_geo"
OUT_DIR.mkdir(parents=True, exist_ok=True)

# Tight ~1.15 km x 1.0 km frame centered directly on Raghu Engineering College campus
SOUTH, WEST, NORTH, EAST = 17.9890, 83.4120, 17.9980, 83.4235


def fetch_osm() -> None:
    url = f"https://api.openstreetmap.org/api/0.6/map.json?bbox={WEST},{SOUTH},{EAST},{NORTH}"
    req = urllib.request.Request(url, headers={"User-Agent": "TRINETRA-3D-Campus/1.0"})
    with urllib.request.urlopen(req, timeout=35) as resp:
        raw = json.loads(resp.read().decode("utf-8"))
    (OUT_DIR / "raghu_osm.json").write_text(json.dumps(raw), encoding="utf-8")
    print("Saved raghu_osm.json:", len(raw.get("elements", [])), "elements")


def fetch_dem(nx: int = 12, nz: int = 8) -> None:
    lats = [NORTH - (j / (nz - 1)) * (NORTH - SOUTH) for j in range(nz)]
    lons = [WEST + (i / (nx - 1)) * (EAST - WEST) for i in range(nx)]
    coords = [(round(la, 6), round(lo, 6)) for la in lats for lo in lons]
    lat_s = ",".join(str(c[0]) for c in coords)
    lon_s = ",".join(str(c[1]) for c in coords)
    url = f"https://api.open-meteo.com/v1/elevation?latitude={lat_s}&longitude={lon_s}"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "TRINETRA-3D-Campus/1.0"})
        with urllib.request.urlopen(req, timeout=25) as resp:
            res = json.loads(resp.read().decode("utf-8"))
        elevs = [round(float(e), 2) for e in res["elevation"]]
    except Exception as exc:
        print(f"Open-Meteo fallback ({exc}); trying open-elevation...")
        req = urllib.request.Request(
            "https://api.open-elevation.com/api/v1/lookup",
            data=json.dumps({"locations": [{"latitude": c[0], "longitude": c[1]} for c in coords]}).encode("utf-8"),
            headers={"Content-Type": "application/json", "User-Agent": "TRINETRA-3D-Campus/1.0"},
        )
        with urllib.request.urlopen(req, timeout=25) as resp:
            res = json.loads(resp.read().decode("utf-8"))
        elevs = [round(float(r["elevation"]), 2) for r in res["results"]]
    (OUT_DIR / "raghu_dem.json").write_text(
        json.dumps({"south": SOUTH, "west": WEST, "north": NORTH, "east": EAST, "nx": nx, "nz": nz, "elevations_m": elevs}),
        encoding="utf-8",
    )
    print(f"Saved raghu_dem.json: min={min(elevs)}m max={max(elevs)}m")


def deg2num(lat_deg: float, lon_deg: float, zoom: int):
    lr = math.radians(lat_deg)
    n = 2.0 ** zoom
    return (lon_deg + 180.0) / 360.0 * n, (1.0 - math.asinh(math.tan(lr)) / math.pi) / 2.0 * n


def fetch_esri(zoom: int = 17) -> None:
    x0f, y0f = deg2num(NORTH, WEST, zoom)
    x1f, y1f = deg2num(SOUTH, EAST, zoom)
    xm, xM = int(math.floor(x0f)), int(math.floor(x1f))
    ym, yM = int(math.floor(y0f)), int(math.floor(y1f))
    stitched = Image.new("RGB", ((xM - xm + 1) * 256, (yM - ym + 1) * 256))
    for tx in range(xm, xM + 1):
        for ty in range(ym, yM + 1):
            url = f"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{zoom}/{ty}/{tx}"
            req = urllib.request.Request(url, headers={"User-Agent": "TRINETRA-3D-Campus/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                tile = Image.open(io.BytesIO(resp.read())).convert("RGB")
            stitched.paste(tile, ((tx - xm) * 256, (ty - ym) * 256))
    crop = stitched.crop((
        int(round((x0f - xm) * 256)),
        int(round((y0f - ym) * 256)),
        int(round((x1f - xm) * 256)),
        int(round((y1f - ym) * 256)),
    )).resize((1024, 840), Image.Resampling.LANCZOS)
    crop.save(OUT_DIR / "raghu_esri_z17.png")
    print("Saved raghu_esri_z17.png 1024x840")


if __name__ == "__main__":
    if not (OUT_DIR / "raghu_osm.json").exists():
        fetch_osm()
    if not (OUT_DIR / "raghu_dem.json").exists():
        fetch_dem()
    if not (OUT_DIR / "raghu_esri_z17.png").exists():
        fetch_esri(17)
