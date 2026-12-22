"""Generate pre-computed real Python CV/NLP/GIS fallback bundle in frontend/public/static-api/
so Vercel frontend-only deployments render the full 3D AutoCAD Raghu campus & PS4 evidence."""
from __future__ import annotations

import json
import shutil
from pathlib import Path

from backend.data.earthquake_scenarios import SCENARIOS
from backend.imagery.cv_pipeline import ARTIFACTS_DIR
from backend.geospatial.raghu_geo import DATA_DIR
from backend.main import execute_pipeline, get_scenarios, get_terrain_dem
from backend.schemas.models import PriorityWeights

STATIC_DIR = Path(__file__).resolve().parents[2] / "frontend" / "public" / "static-api"


def rewrite_urls(obj):
    raw = json.dumps(obj)
    raw = raw.replace('"/api/imagery/', '"/static-api/imagery/')
    raw = raw.replace('"/api/raghu-assets/', '"/static-api/')
    return raw


def main() -> None:
    if STATIC_DIR.exists():
        shutil.rmtree(STATIC_DIR)
    STATIC_DIR.mkdir(parents=True, exist_ok=True)

    (STATIC_DIR / "scenarios.json").write_text(json.dumps(get_scenarios()), encoding="utf-8")

    dem = get_terrain_dem(64, 52)
    (STATIC_DIR / "terrain_dem.json").write_text(rewrite_urls(dem), encoding="utf-8")

    for src_name in ("raghu_google_z19.jpg", "raghu_esri_z19.jpg", "raghu_esri_z17.png"):
        src_file = DATA_DIR / src_name
        if src_file.exists():
            shutil.copy2(src_file, STATIC_DIR / src_name)
            break

    for sid in SCENARIOS:
        resp = execute_pipeline(sid, True, PriorityWeights())
        payload = resp.model_dump(mode="json")
        (STATIC_DIR / f"pipeline_{sid}.json").write_text(rewrite_urls(payload), encoding="utf-8")

        src_rois = ARTIFACTS_DIR / f"{sid}_eq" / "rois"
        if src_rois.exists():
            dst_rois = STATIC_DIR / "imagery" / f"{sid}_eq" / "rois"
            dst_rois.mkdir(parents=True, exist_ok=True)
            for p in src_rois.glob("*.png"):
                shutil.copy2(p, dst_rois / p.name)

    print(f"Static API bundle exported to {STATIC_DIR}")


if __name__ == "__main__":
    main()
