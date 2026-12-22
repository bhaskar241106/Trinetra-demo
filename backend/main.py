from __future__ import annotations

from typing import Any, Dict, List, Optional
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.data.earthquake_scenarios import SCENARIOS
from backend.exports.exporter import export_csv_bytes, export_geojson_bytes, export_pdf_bytes
from backend.fusion.assessment_engine import run_building_fusion
from backend.geospatial.raghu_geo import (
    DATA_DIR,
    EAST,
    M_PER_LAT,
    M_PER_LON,
    NORTH,
    ORIG_LAT,
    ORIG_LON,
    RAGHU_GEO,
    SOUTH,
    WEST,
    WIDTH_M,
    DEPTH_M,
    elevation_at,
)
from backend.imagery.cv_pipeline import ARTIFACTS_DIR, run_earthquake_cv
from backend.reports.nlp_extractor import process_police_reports
from backend.schemas.models import IncidentReportInput, PipelineResponse, PriorityWeights

app = FastAPI(title="TRINETRA — Raghu College 3D Seismic Intelligence", version="4.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
app.mount("/api/imagery", StaticFiles(directory=str(ARTIFACTS_DIR)), name="imagery")
app.mount("/api/raghu-assets", StaticFiles(directory=str(DATA_DIR)), name="raghu_assets")

CUSTOM_REPORTS: Dict[str, List[IncidentReportInput]] = {sid: [] for sid in SCENARIOS}


class CustomPoliceReport(BaseModel):
    scenario_id: str = "raghu_eq_mw64"
    building_hint: str = Field(..., min_length=2, max_length=120)
    officer_unit: str = Field("AP Police Mobile Unit-09", min_length=2, max_length=80)
    channel: str = Field("Mobile 4G")
    reliability: float = Field(0.92, ge=0.1, le=1.0)
    raw_text: str = Field(..., min_length=8, max_length=800)


def _geofence_damage_profile(
    base_profile: Dict[int, float],
    gf_lon: Optional[float],
    gf_lat: Optional[float],
    gf_radius_m: float,
    gf_cleared: bool,
) -> Dict[int, float]:
    if gf_cleared:
        return {b["osm_id"]: 0.0 for b in RAGHU_GEO["buildings"]}
    if gf_lon is None or gf_lat is None:
        return base_profile
    profile: Dict[int, float] = {}
    for b in RAGHU_GEO["buildings"]:
        # Distance from geofence center to nearest point among centroid & polygon vertices
        cand_pts = [[b["lon"], b["lat"]]] + list(b.get("polygon_lonlat") or [])
        min_d = min(
            ((p[0] - gf_lon) * M_PER_LON) ** 2 + ((p[1] - gf_lat) * M_PER_LAT) ** 2
            for p in cand_pts
        ) ** 0.5
        if min_d <= gf_radius_m:
            falloff = 1.0 - (min_d / max(gf_radius_m, 1.0)) * 0.52
            gf_sev = round(min(0.95, max(0.45, 0.92 * falloff)), 3)
            # Keep baseline profile peak if building is inside, otherwise use radial geofence severity
            profile[b["osm_id"]] = max(gf_sev, float(base_profile.get(b["osm_id"], 0.0))) if min_d <= gf_radius_m * 0.65 else gf_sev
        else:
            profile[b["osm_id"]] = 0.08
    return profile


def execute_pipeline(
    scenario_id: str,
    earthquake_active: bool,
    weights: PriorityWeights,
    geofence_lon: Optional[float] = None,
    geofence_lat: Optional[float] = None,
    geofence_radius_m: float = 60.0,
    geofence_cleared: bool = False,
) -> PipelineResponse:
    if scenario_id not in SCENARIOS:
        raise HTTPException(status_code=404, detail="Unknown scenario")
    sc = SCENARIOS[scenario_id]
    effective_eq = bool(earthquake_active and not geofence_cleared)
    effective_profile = _geofence_damage_profile(
        sc["damage_profile"], geofence_lon, geofence_lat, geofence_radius_m, geofence_cleared
    )
    urls, stats, roi_map, pred_mask, ref_mask = run_earthquake_cv(
        scenario_id,
        effective_eq,
        RAGHU_GEO["buildings"],
        effective_profile,
        sc["glare_or_dust_osm_id"] if effective_eq else None,
        sc["has_ground_truth"],
    )
    all_reports = (list(sc["reports"]) + CUSTOM_REPORTS.get(scenario_id, [])) if effective_eq else []
    matched, ambig = process_police_reports(all_reports, RAGHU_GEO["buildings"])
    buildings, ev = run_building_fusion(
        scenario_id, effective_eq, RAGHU_GEO["buildings"], effective_profile,
        roi_map, matched, weights, pred_mask, ref_mask,
    )

    geojson_collection = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "building_id": b.building_id, "osm_id": b.osm_id, "name": b.name,
                    "floors": b.floors, "priority_rank": b.priority_rank, "priority_score": b.priority_score,
                    "damage_classification": b.damage_classification.value, "damage_score": b.structural_damage_score,
                    "confidence_score": b.confidence_score, "has_disagreement": b.has_disagreement,
                },
                "geometry": {"type": "Polygon", "coordinates": [b.polygon_lonlat]},
            }
            for b in buildings
        ],
    }

    disputed = [b for b in buildings if b.has_disagreement]
    summary = {
        "total_buildings": len(buildings),
        "collapsed_count": sum(1 for b in buildings if "Severe" in b.damage_classification.value),
        "moderate_count": sum(1 for b in buildings if "Moderate" in b.damage_classification.value),
        "intact_count": sum(1 for b in buildings if "Intact" in b.damage_classification.value),
        "disputed_count": len(disputed),
        "mean_confidence": round(sum(b.confidence_score for b in buildings) / max(len(buildings), 1), 3),
        "matched_reports": len(matched),
        "ambiguous_reports": len(ambig),
    }

    return PipelineResponse(
        scenario_id=scenario_id, scenario_title=sc["title"], magnitude_mw=sc["magnitude_mw"],
        earthquake_active=earthquake_active, has_ground_truth=sc["has_ground_truth"],
        provenance_notice=sc["provenance"], imagery_urls=urls, imagery_stats=stats,
        buildings=buildings, ambiguous_reports=ambig, disagreement_cases=disputed,
        evaluation=ev, summary_stats=summary, geojson_collection=geojson_collection,
        osm_roads=RAGHU_GEO["roads"], osm_water=RAGHU_GEO["water"],
        osm_walls=RAGHU_GEO["walls"], osm_pitches=RAGHU_GEO["pitches"], osm_tree_rows=RAGHU_GEO["tree_rows"],
        campus_boundary_local=RAGHU_GEO["campus_poly"],
    )


@app.get("/api/scenarios")
def get_scenarios() -> List[Dict[str, Any]]:
    return [{"scenario_id": k, "title": v["title"], "magnitude_mw": v["magnitude_mw"], "has_ground_truth": v["has_ground_truth"]} for k, v in SCENARIOS.items()]


@app.get("/api/terrain-dem")
def get_terrain_dem(nx: int = Query(64, ge=24, le=100), nz: int = Query(52, ge=20, le=80)) -> Dict[str, Any]:
    emin, emax = -WIDTH_M / 2.0, WIDTH_M / 2.0
    nmin, nmax = -DEPTH_M / 2.0, DEPTH_M / 2.0
    elevs = [
        elevation_at(
            ORIG_LON + (emin + (i / (nx - 1)) * (emax - emin)) / 105875.5,
            ORIG_LAT + (nmax - (j / (nz - 1)) * (nmax - nmin)) / 110680.0,
        )
        for j in range(nz)
        for i in range(nx)
    ]
    sat_file = (
        "raghu_google_z19.jpg"
        if (DATA_DIR / "raghu_google_z19.jpg").exists()
        else "raghu_esri_z19.jpg"
        if (DATA_DIR / "raghu_esri_z19.jpg").exists()
        else "raghu_esri_z17.png"
    )
    return {
        "origin_lon": ORIG_LON, "origin_lat": ORIG_LAT,
        "lon_bounds": [WEST, EAST], "lat_bounds": [SOUTH, NORTH],
        "width_m": round(WIDTH_M, 2), "depth_m": round(DEPTH_M, 2),
        "nx": nx, "nz": nz, "elevations_m": elevs,
        "satellite_texture_url": f"/api/raghu-assets/{sat_file}",
    }


@app.get("/api/pipeline", response_model=PipelineResponse)
def get_pipeline(
    scenario_id: str = Query("raghu_eq_mw64"),
    earthquake_active: bool = Query(True),
    w_damage: float = Query(0.35),
    w_occ: float = Query(0.30),
    w_crit: float = Query(0.20),
    w_acc: float = Query(0.15),
    geofence_lon: Optional[float] = Query(None),
    geofence_lat: Optional[float] = Query(None),
    geofence_radius_m: float = Query(60.0, ge=15.0, le=300.0),
    geofence_cleared: bool = Query(False),
) -> PipelineResponse:
    return execute_pipeline(
        scenario_id,
        earthquake_active,
        PriorityWeights(structural_damage=w_damage, occupant_exposure=w_occ, criticality=w_crit, access_blockage=w_acc),
        geofence_lon=geofence_lon,
        geofence_lat=geofence_lat,
        geofence_radius_m=geofence_radius_m,
        geofence_cleared=geofence_cleared,
    )


@app.post("/api/reports")
def ingest_police_report(req: CustomPoliceReport) -> Dict[str, str]:
    rid = f"POL-LIVE-{len(CUSTOM_REPORTS.get(req.scenario_id, [])) + 1:02d}"
    CUSTOM_REPORTS.setdefault(req.scenario_id, []).append(
        IncidentReportInput(
            report_id=rid, building_hint=req.building_hint, timestamp="2026-12-22T15:25:00+05:30",
            officer_unit=req.officer_unit, channel=req.channel, reliability=req.reliability, raw_text=req.raw_text,
        )
    )
    return {"status": "ingested", "report_id": rid}


@app.delete("/api/reports/{scenario_id}")
def reset_police_reports(scenario_id: str) -> Dict[str, str]:
    if scenario_id in CUSTOM_REPORTS:
        CUSTOM_REPORTS[scenario_id].clear()
    return {"status": "cleared"}


@app.get("/api/export/{fmt}")
def export_report(fmt: str, scenario_id: str = Query("raghu_eq_mw64"), earthquake_active: bool = Query(True)) -> Response:
    p = execute_pipeline(scenario_id, earthquake_active, PriorityWeights())
    f = fmt.lower()
    if f == "csv":
        return Response(content=export_csv_bytes(p), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="TRINETRA_Raghu_{scenario_id}.csv"'})
    if f == "geojson":
        return Response(content=export_geojson_bytes(p), media_type="application/geo+json", headers={"Content-Disposition": f'attachment; filename="TRINETRA_Raghu_{scenario_id}.geojson"'})
    if f == "pdf":
        return Response(content=export_pdf_bytes(p), media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="TRINETRA_Raghu_{scenario_id}.pdf"'})
    raise HTTPException(status_code=400, detail="Supported: csv, geojson, pdf")
