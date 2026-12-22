from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple
import numpy as np
from scipy.stats import spearmanr
from sklearn.metrics import f1_score, precision_score, recall_score

from backend.imagery.cv_pipeline import lonlat_to_px
from backend.reports.nlp_extractor import NLP_MACRO_F1
from backend.schemas.models import (
    BuildingAssessment,
    DamageSeverity,
    EvaluationMetrics,
    ExtractedReport,
    FloorTelemetry,
    ModalityContribution,
    PriorityWeights,
    VerificationStatus,
)


def run_building_fusion(
    scenario_id: str,
    earthquake_active: bool,
    buildings_raw: List[Dict[str, Any]],
    damage_profile: Dict[int, float],
    roi_map: Dict[str, Tuple[float, str]],
    matched_reports: List[ExtractedReport],
    weights: PriorityWeights,
    pred_mask: np.ndarray,
    ref_mask: Optional[np.ndarray],
) -> Tuple[List[BuildingAssessment], EvaluationMetrics]:
    assessments: List[BuildingAssessment] = []
    w_sum = max(weights.structural_damage + weights.occupant_exposure + weights.criticality + weights.access_blockage, 1e-6)

    for b in buildings_raw:
        bid = b["building_id"]
        sat_score, roi_url = roi_map[bid]
        reps = [r for r in matched_reports if r.matched_building_id == bid]
        base_dmg = float(damage_profile.get(b["osm_id"], 0.14)) if earthquake_active else 0.0

        if earthquake_active:
            if reps:
                rel_sum = sum(r.reliability for r in reps)
                rep_score = sum(r.severity_score * r.reliability for r in reps) / max(rel_sum, 1e-6)
                rep_rel = rel_sum / len(reps)
                op_cue = any(r.operational_cue for r in reps)
            else:
                rep_score, rep_rel, op_cue = base_dmg, 0.0, False
        else:
            rep_score, rep_rel, op_cue = 0.0, 1.0, True

        # Geospatial seismic risk (slope + soil + adjacency to pond/bund)
        geo_risk = round(min(1.0, max(0.15, (48.0 - b["elevation_m"]) / 26.0 * 0.75 + 0.25)), 3) if earthquake_active else 0.05

        gap = round(abs(sat_score - rep_score), 3) if (earthquake_active and reps) else 0.0
        polarity = earthquake_active and reps and ((sat_score >= 0.35 and (rep_score <= 0.20 or op_cue)) or (rep_score >= 0.60 and sat_score <= 0.20))
        has_disagree = bool(polarity or gap >= 0.52)
        penalty = round(min(0.35, 0.16 + 0.26 * gap), 3) if has_disagree else 0.0

        if has_disagree:
            d_reason = (
                f"Satellite CV detected optical dust/debris anomaly ({sat_score:.2f}), while Police Mobile Unit "
                f"({reps[0].officer_unit}) confirmed structure at {b['elevation_m']}m MSL is intact & operational ({rep_score:.2f}). "
                "System retains both records, lowers confidence, and flags for verification."
            )
        else:
            d_reason = "Satellite CV, Police Mobile reports, and GeoJSON/DEM context align."

        w_sat, w_rep, w_geo = 0.38, (0.44 if reps else 0.0), 0.18
        if has_disagree and rep_rel >= 0.85 and sat_score > rep_score:
            w_sat *= 0.35
            w_rep *= 1.40
        wt = max(w_sat + w_rep + w_geo, 1e-6)
        nw_sat, nw_rep, nw_geo = w_sat / wt, w_rep / wt, w_geo / wt

        fused_dmg = round(float(np.clip(nw_sat * sat_score + nw_rep * rep_score + nw_geo * geo_risk, 0, 1)), 3) if earthquake_active else 0.0

        if not earthquake_active:
            cls = DamageSeverity.INTACT
        elif fused_dmg >= 0.65:
            cls = DamageSeverity.COLLAPSED
        elif fused_dmg >= 0.38:
            cls = DamageSeverity.MODERATE
        elif fused_dmg >= 0.18:
            cls = DamageSeverity.MINOR
        else:
            cls = DamageSeverity.INTACT

        # Per-floor structural telemetry (GF .. Roof)
        floors_tel: List[FloorTelemetry] = []
        n_floors = b["floors"]
        for fi in range(n_floors):
            lbl = "Ground Floor" if fi == 0 else f"Floor {fi}"
            if not earthquake_active:
                floors_tel.append(FloorTelemetry(floor_index=fi, floor_label=lbl, structural_state="Intact", drift_deg=0.0, crack_index=0.0))
            else:
                # Upper floors & soft-story ground floor experience characteristic seismic drift
                mult = 1.15 if (fi == 0 and fused_dmg >= 0.65) else (0.75 + 0.35 * (fi / max(n_floors - 1, 1)))
                f_dmg = min(1.0, fused_dmg * mult)
                state = "Collapsed / Sheared" if f_dmg >= 0.72 else "Cracked / Tilted" if f_dmg >= 0.42 else "Minor Hairline" if f_dmg >= 0.2 else "Intact"
                floors_tel.append(FloorTelemetry(floor_index=fi, floor_label=lbl, structural_state=state, drift_deg=round(f_dmg * 8.5, 2), crack_index=round(f_dmg, 2)))

        occ_norm = min(1.0, b["occupants_est"] / 950.0)
        crit_norm = 0.95 if b["floors"] >= 4 else 0.82
        acc_blk = min(1.0, fused_dmg * 1.1)
        p_raw = (
            (weights.structural_damage / w_sum) * fused_dmg
            + (weights.occupant_exposure / w_sum) * occ_norm
            + (weights.criticality / w_sum) * crit_norm
            + (weights.access_blockage / w_sum) * acc_blk
        )
        priority_score = round(float(np.clip(p_raw * 100.0, 0, 100)), 1)

        c_sat = (weights.structural_damage / w_sum) * (nw_sat * sat_score)
        c_pol = (weights.structural_damage / w_sum) * (nw_rep * rep_score) + (weights.access_blockage / w_sum) * acc_blk * (0.6 if reps else 0.0)
        c_geo = (weights.occupant_exposure / w_sum) * occ_norm + (weights.criticality / w_sum) * crit_norm + (weights.structural_damage / w_sum) * (nw_geo * geo_risk)
        ctot = max(c_sat + c_pol + c_geo, 1e-6)

        contribs = [
            ModalityContribution(modality="Satellite CV Imagery", raw_score=sat_score, weight=round(nw_sat, 3), priority_share_pct=round(c_sat / ctot * 100, 1), summary=f"OpenCV structural edge/debris change: {sat_score:.2f}"),
            ModalityContribution(modality="Police Mobile App", raw_score=round(rep_score, 3), weight=round(nw_rep, 3), priority_share_pct=round(c_pol / ctot * 100, 1), summary=f"{reps[0].officer_unit} ({reps[0].channel})" if reps else "No ground report yet"),
            ModalityContribution(modality="OSM GeoJSON + DEM", raw_score=geo_risk, weight=round(nw_geo, 3), priority_share_pct=round(c_geo / ctot * 100, 1), summary=f"{b['floors']} floors, ~{b['occupants_est']} occupants, {b['elevation_m']}m MSL"),
        ]

        raw_conf = (0.40 * (1.0 if reps else 0.62) + 0.35 * (1.0 - min(1.0, gap)) + 0.25 * (rep_rel if reps else 0.5) - penalty) if earthquake_active else 0.98
        conf = round(float(np.clip(raw_conf, 0.18, 0.98)), 3)

        if has_disagree:
            v_stat = VerificationStatus.DISPUTED
        elif reps and rep_rel >= 0.88 and conf >= 0.72:
            v_stat = VerificationStatus.VERIFIED
        else:
            v_stat = VerificationStatus.PENDING

        assessments.append(
            BuildingAssessment(
                building_id=bid, osm_id=b["osm_id"], name=b["name"], zone_group=b["zone_group"],
                floors=b["floors"], floor_height_m=b["floor_height_m"], lon=b["lon"], lat=b["lat"],
                elevation_m=b["elevation_m"], local_x_m=b["local_x_m"], local_z_m=b["local_z_m"],
                polygon_local_m=b["polygon_local_m"], holes_local_m=b.get("holes_local_m", []), polygon_lonlat=b["polygon_lonlat"],
                damage_classification=cls, structural_damage_score=fused_dmg,
                satellite_damage_score=sat_score, police_report_score=round(rep_score, 3),
                geospatial_risk_score=geo_risk, confidence_score=conf, verification_status=v_stat,
                has_disagreement=has_disagree, disagreement_reason=d_reason, confidence_penalty=penalty,
                priority_rank=0, priority_score=priority_score, occupants_est=b["occupants_est"],
                roi_crop_url=roi_url, floor_telemetry=floors_tel, modality_contributions=contribs,
                related_reports=reps,
            )
        )

    assessments.sort(key=lambda a: a.priority_score, reverse=True)
    for idx, a in enumerate(assessments, start=1):
        a.priority_rank = idx

    if ref_mask is None:
        ev = EvaluationMetrics(
            available=False,
            reason="No labelled ground-truth reference exists for this mode/scenario; metrics withheld rather than fabricated.",
            nlp_macro_f1=NLP_MACRO_F1,
        )
    else:
        yt, yp = ref_mask.flatten().astype(np.uint8), pred_mask.flatten().astype(np.uint8)
        tp = int(np.sum((yt == 1) & (yp == 1)))
        fp = int(np.sum((yt == 0) & (yp == 1)))
        fn = int(np.sum((yt == 1) & (yp == 0)))
        ref_scores, pred_scores = [], []
        for a in assessments:
            px, py = lonlat_to_px(a.lon, a.lat)
            rf = float(np.mean(ref_mask[max(0, py - 18):min(ref_mask.shape[0], py + 18), max(0, px - 18):min(ref_mask.shape[1], px + 18)]))
            ref_scores.append(0.6 * rf + 0.4 * min(1.0, a.occupants_est / 950.0))
            pred_scores.append(a.priority_score)
        rho, _ = spearmanr(pred_scores, ref_scores)
        ev = EvaluationMetrics(
            available=True,
            reference_source="Prepared Seismic Structural Damage Reference Polygons (Raghu Campus)",
            precision=round(float(precision_score(yt, yp, zero_division=0)), 3),
            recall=round(float(recall_score(yt, yp, zero_division=0)), 3),
            f1_score=round(float(f1_score(yt, yp, zero_division=0)), 3),
            iou=round(float(tp / max(tp + fp + fn, 1)), 3),
            ranking_agreement_spearman=round(float(rho), 3) if not np.isnan(rho) else 0.0,
            nlp_macro_f1=NLP_MACRO_F1,
        )

    return assessments, ev
