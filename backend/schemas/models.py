from __future__ import annotations

from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class DamageSeverity(str, Enum):
    COLLAPSED = "Severe Structural Collapse"
    MODERATE = "Moderate / Partial Dismantling"
    MINOR = "Minor Hairline Cracking"
    INTACT = "Intact / Operational"


class VerificationStatus(str, Enum):
    VERIFIED = "Police Ground Verified"
    DISPUTED = "Modality Disagreement — Flagged"
    PENDING = "Requires Structural Inspection"


class FloorTelemetry(BaseModel):
    floor_index: int
    floor_label: str  # GF, F1, F2, F3, Roof
    structural_state: str
    drift_deg: float
    crack_index: float


class IncidentReportInput(BaseModel):
    report_id: str
    building_hint: str
    reported_lon: Optional[float] = None
    reported_lat: Optional[float] = None
    timestamp: str
    officer_unit: str
    channel: str  # Mobile 4G | SMS Fallback | Wi-Fi Direct Mesh
    reliability: float = Field(..., ge=0.0, le=1.0)
    raw_text: str


class ExtractedReport(BaseModel):
    report_id: str
    matched_building_id: Optional[str] = None
    match_method: str
    ambiguous: bool = False
    predicted_category: str
    classifier_confidence: float
    operational_cue: bool
    severity_score: float
    timestamp: str
    officer_unit: str
    channel: str
    reliability: float
    raw_text: str


class ModalityContribution(BaseModel):
    modality: str
    raw_score: float
    weight: float
    priority_share_pct: float
    summary: str


class BuildingAssessment(BaseModel):
    building_id: str
    osm_id: int
    name: str
    zone_group: str
    floors: int
    floor_height_m: float
    lon: float
    lat: float
    elevation_m: float
    local_x_m: float
    local_z_m: float
    polygon_local_m: List[List[float]]
    holes_local_m: List[List[List[float]]] = []
    polygon_lonlat: List[List[float]]
    damage_classification: DamageSeverity
    structural_damage_score: float
    satellite_damage_score: float
    police_report_score: float
    geospatial_risk_score: float
    confidence_score: float
    verification_status: VerificationStatus
    has_disagreement: bool
    disagreement_reason: str
    confidence_penalty: float
    priority_rank: int
    priority_score: float
    occupants_est: int
    roi_crop_url: str
    floor_telemetry: List[FloorTelemetry]
    modality_contributions: List[ModalityContribution]
    related_reports: List[ExtractedReport]


class PriorityWeights(BaseModel):
    structural_damage: float = Field(0.35, ge=0.0, le=1.0)
    occupant_exposure: float = Field(0.30, ge=0.0, le=1.0)
    criticality: float = Field(0.20, ge=0.0, le=1.0)
    access_blockage: float = Field(0.15, ge=0.0, le=1.0)


class EvaluationMetrics(BaseModel):
    available: bool
    reason: Optional[str] = None
    reference_source: Optional[str] = None
    precision: Optional[float] = None
    recall: Optional[float] = None
    f1_score: Optional[float] = None
    iou: Optional[float] = None
    ranking_agreement_spearman: Optional[float] = None
    nlp_macro_f1: float


class PipelineResponse(BaseModel):
    scenario_id: str
    scenario_title: str
    magnitude_mw: float
    earthquake_active: bool
    has_ground_truth: bool
    provenance_notice: str
    imagery_urls: Dict[str, Optional[str]]
    imagery_stats: Dict[str, Any]
    buildings: List[BuildingAssessment]
    ambiguous_reports: List[ExtractedReport]
    disagreement_cases: List[BuildingAssessment]
    evaluation: EvaluationMetrics
    summary_stats: Dict[str, Any]
    geojson_collection: Dict[str, Any]
    osm_roads: List[Dict[str, Any]]
    osm_water: List[Dict[str, Any]]
    osm_walls: List[Dict[str, Any]] = []
    osm_pitches: List[Dict[str, Any]] = []
    osm_tree_rows: List[Dict[str, Any]] = []
    campus_boundary_local: List[List[float]]
