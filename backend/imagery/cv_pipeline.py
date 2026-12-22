from __future__ import annotations

import math
import os
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np

from backend.geospatial.raghu_geo import DATA_DIR, EAST, NORTH, SOUTH, WEST

ARTIFACTS_DIR = (
    Path("/tmp/trinetra_imagery")
    if os.environ.get("VERCEL")
    else Path(__file__).resolve().parent.parent / "generated_imagery"
)
ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

IMG_W, IMG_H = 1024, 840


def lonlat_to_px(lon: float, lat: float) -> Tuple[int, int]:
    u = (lon - WEST) / (EAST - WEST)
    v = (NORTH - lat) / (NORTH - SOUTH)
    return int(np.clip(round(u * (IMG_W - 1)), 0, IMG_W - 1)), int(np.clip(round(v * (IMG_H - 1)), 0, IMG_H - 1))


def run_earthquake_cv(
    scenario_id: str,
    earthquake_active: bool,
    buildings: List[Dict[str, Any]],
    damage_profile: Dict[int, float],
    glare_osm_id: Optional[int],
    has_ground_truth: bool,
) -> Tuple[Dict[str, Optional[str]], Dict[str, Any], Dict[str, Tuple[float, str]], np.ndarray, Optional[np.ndarray]]:
    src_img = DATA_DIR / "raghu_google_z19.jpg"
    if not src_img.exists():
        src_img = DATA_DIR / "raghu_esri_z19.jpg"
    if not src_img.exists():
        src_img = DATA_DIR / "raghu_esri_z17.png"
    pre = cv2.imread(str(src_img))
    pre = cv2.resize(pre, (IMG_W, IMG_H), interpolation=cv2.INTER_AREA)

    post = pre.astype(np.float32).copy()
    rng = np.random.default_rng(404 if scenario_id == "raghu_eq_mw64" else 505)
    gt_mask = np.zeros((IMG_H, IMG_W), dtype=np.uint8)

    if earthquake_active:
        post += rng.normal(0, 4.0, (IMG_H, IMG_W, 3))
        for b in buildings:
            sev = float(damage_profile.get(b["osm_id"], 0.12))
            if sev < 0.25:
                continue
            pts = np.array([lonlat_to_px(p[0], p[1]) for p in b["polygon_lonlat"]], dtype=np.int32)
            # Mark ground-truth structural damage polygon
            cv2.fillPoly(gt_mask, [pts], 1)
            # Dilate slightly for debris apron around severely collapsed structures
            if sev >= 0.72:
                cx, cy = lonlat_to_px(b["lon"], b["lat"])
                cv2.circle(gt_mask, (cx, cy), 14, 1, -1)

            # Synthesize debris / concrete rubble & roof edge shift on post-event satellite pass
            mask_b = np.zeros((IMG_H, IMG_W), dtype=np.uint8)
            cv2.fillPoly(mask_b, [pts], 1)
            if sev >= 0.65:
                cx, cy = lonlat_to_px(b["lon"], b["lat"])
                cv2.circle(mask_b, (cx, cy), 14, 1, -1)
            debris_noise = rng.uniform(110, 225, (IMG_H, IMG_W, 3)).astype(np.float32)
            debris_noise[:, :, 0] *= 0.75
            debris_noise[:, :, 1] *= 0.80
            alpha = cv2.GaussianBlur(mask_b.astype(np.float32), (5, 5), 1.0)[..., None] * min(0.92, sev + 0.18)
            post = post * (1.0 - alpha) + debris_noise * alpha

        # Simulated dust plume / optical artifact over glare_osm_id (triggers Modality Disagreement!)
        if glare_osm_id:
            gb = next((b for b in buildings if b["osm_id"] == glare_osm_id), None)
            if gb:
                gx, gy = lonlat_to_px(gb["lon"], gb["lat"])
                dust = np.zeros((IMG_H, IMG_W), dtype=np.float32)
                cv2.circle(dust, (gx, gy), 22, 0.78, -1)
                dust = cv2.GaussianBlur(dust, (15, 15), 5.0)[..., None]
                post = post * (1.0 - dust) + np.array([212, 204, 192], dtype=np.float32) * dust

    post_u8 = np.clip(post, 0, 255).astype(np.uint8)

    # OpenCV Structural Change + Laplacian Texture Anomaly Detector
    pre_b = cv2.GaussianBlur(pre.astype(np.float32), (5, 5), 1.0)
    post_b = cv2.GaussianBlur(post_u8.astype(np.float32), (5, 5), 1.0)
    diff_norm = np.clip(np.linalg.norm(np.abs(post_b - pre_b), axis=2) / (255.0 * math.sqrt(3)) * 3.8, 0, 1)

    lap_pre = np.abs(cv2.Laplacian(cv2.cvtColor(pre, cv2.COLOR_BGR2GRAY).astype(np.float32), cv2.CV_32F))
    lap_post = np.abs(cv2.Laplacian(cv2.cvtColor(post_u8, cv2.COLOR_BGR2GRAY).astype(np.float32), cv2.CV_32F))
    edge_delta = np.clip(np.abs(lap_pre - lap_post) / 38.0, 0, 1)

    combined = np.clip(0.68 * diff_norm + 0.32 * edge_delta, 0, 1)
    pred_mask = (combined >= 0.30).astype(np.uint8)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    pred_mask = cv2.morphologyEx(cv2.morphologyEx(pred_mask, cv2.MORPH_OPEN, k), cv2.MORPH_CLOSE, k)

    key = f"{scenario_id}_{'eq' if earthquake_active else 'intact'}"
    sc_dir = ARTIFACTS_DIR / key
    sc_dir.mkdir(parents=True, exist_ok=True)
    roi_dir = sc_dir / "rois"
    roi_dir.mkdir(parents=True, exist_ok=True)

    cv2.imwrite(str(sc_dir / "pre.png"), pre)
    cv2.imwrite(str(sc_dir / "post.png"), post_u8)
    cv2.imwrite(str(sc_dir / "heatmap.png"), cv2.applyColorMap((combined * 255).astype(np.uint8), cv2.COLORMAP_INFERNO))

    overlay = post_u8.copy()
    tint = np.zeros_like(overlay)
    tint[pred_mask == 1] = (75, 122, 200)  # Terracotta copper BGR
    overlay = cv2.addWeighted(overlay, 0.72, tint, 0.28, 0)
    cnts, _ = cv2.findContours(pred_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(overlay, cnts, -1, (90, 175, 235), 1)
    cv2.imwrite(str(sc_dir / "overlay.png"), overlay)

    ref_url = None
    ref_mask: Optional[np.ndarray] = None
    if has_ground_truth and earthquake_active:
        ref_mask = gt_mask
        rvis = post_u8.copy()
        rt = np.zeros_like(rvis)
        rt[ref_mask == 1] = (148, 184, 120)
        rvis = cv2.addWeighted(rvis, 0.65, rt, 0.35, 0)
        cv2.imwrite(str(sc_dir / "reference.png"), rvis)
        ref_url = f"/api/imagery/{key}/reference.png"

    roi_map: Dict[str, Tuple[float, str]] = {}
    for b in buildings:
        bid = b["building_id"]
        cx, cy = lonlat_to_px(b["lon"], b["lat"])
        x0, x1 = max(0, cx - 22), min(IMG_W, cx + 22)
        y0, y1 = max(0, cy - 22), min(IMG_H, cy + 22)
        sc = float(np.clip(0.55 * float(np.mean(pred_mask[y0:y1, x0:x1])) + 0.45 * float(np.mean(combined[y0:y1, x0:x1])), 0, 1))
        trip = np.hstack([
            cv2.resize(pre[y0:y1, x0:x1], (120, 120), interpolation=cv2.INTER_NEAREST),
            cv2.resize(post_u8[y0:y1, x0:x1], (120, 120), interpolation=cv2.INTER_NEAREST),
            cv2.resize(overlay[y0:y1, x0:x1], (120, 120), interpolation=cv2.INTER_NEAREST),
        ])
        cv2.imwrite(str(roi_dir / f"{bid}.png"), trip)
        roi_map[bid] = (round(sc, 3), f"/api/imagery/{key}/rois/{bid}.png")

    urls = {
        "pre": f"/api/imagery/{key}/pre.png",
        "post": f"/api/imagery/{key}/post.png",
        "heatmap": f"/api/imagery/{key}/heatmap.png",
        "overlay": f"/api/imagery/{key}/overlay.png",
        "reference": ref_url,
    }
    stats = {
        "affected_pct": round(float(np.mean(pred_mask) * 100.0), 2),
        "gsd_m": 1.19,
        "resolution": f"{IMG_W}×{IMG_H}",
    }
    return urls, stats, roi_map, pred_mask, ref_mask
