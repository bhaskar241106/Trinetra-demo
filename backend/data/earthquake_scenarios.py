from __future__ import annotations

from typing import Any, Dict
from backend.schemas.models import IncidentReportInput

SCENARIOS: Dict[str, Dict[str, Any]] = {
    "raghu_eq_mw64": {
        "title": "Raghu Engineering College — Mw 6.4 Seismic Structural Dismantling",
        "magnitude_mw": 6.4,
        "has_ground_truth": True,
        "provenance": (
            "Real Raghu Engineering College OSM GeoJSON (31 footprints) + Open-Meteo DEM + "
            "Zoom-17 Esri World Imagery paired with simulated Mw 6.4 seismic damage, police mobile "
            "app reports, and reference structural damage polygons."
        ),
        # OSM IDs mapped to simulated seismic damage severity [0..1] when earthquake triggers
        "damage_profile": {
            1338594766: 0.92,  # East Boys Hostel Complex — severe column shear & floor tilt
            1338594761: 0.86,  # South Hostel/Workshop Annex — severe collapse
            1338594767: 0.84,  # South Annex 67
            1338594768: 0.82,  # South Annex 68
            1338594784: 0.78,  # Pharmacy & Research Wing — upper floor partial collapse
            1338594759: 0.74,  # Central Library & Auditorium — roof truss failure
            1338594771: 0.54,  # Main Academic & Admin Block — moderate F3/F4 drift
            1338594760: 0.49,  # CSE / ECE Engineering Tower — moderate facade cracking
            1338594776: 0.46,  # Mechanical & Civil Labs — moderate
            9002: 0.76,        # South-East Engineering Complex — severe roof slab & bay collapse
            18344313: 0.44,    # Central Research Courtyard Wing — moderate upper cracking
            18344314: 0.22,    # Pharmacy Courtyard Quadrangle — minor
            9004: 0.18,        # North-East Auditorium Annex — minor
            9005: 0.48,        # South-West Academic Annex — moderate shear
            9006: 0.26,        # North Quad Connector Link — minor
            9007: 0.15,        # South Sports & Utility Pavilion — intact
            1338594785: 0.36,  # First-Year Block — minor cracking
            1338594786: 0.08,  # West Gate & 33kV Substation — INTACT (but satellite dust/glare triggers disagreement!)
        },
        "glare_or_dust_osm_id": 1338594786,
        "reports": [
            IncidentReportInput(
                report_id="POL-101", building_hint="East Boys Hostel Complex",
                reported_lon=83.41863, reported_lat=17.99219,
                timestamp="2026-12-22T15:02:00+05:30", officer_unit="AP Police Patrol-04 (Mobile App)",
                channel="Wi-Fi Direct Mesh", reliability=0.95,
                raw_text="Severe column shear on Ground and 1st Floor of East Boys Hostel Complex. Upper slabs tilted; 18 students trapped near stairwell, urgent SDRF rescue needed.",
            ),
            IncidentReportInput(
                report_id="POL-102", building_hint="South Hostel & Workshop Annex",
                reported_lon=83.41733, reported_lat=17.99299,
                timestamp="2026-12-22T15:04:00+05:30", officer_unit="Campus Security & Police Unit-02",
                channel="Mobile 4G", reliability=0.93,
                raw_text="South Hostel and Workshop annex roof collapsed across central bay. Corridor blocked by concrete debris; road impassable.",
            ),
            IncidentReportInput(
                report_id="POL-103", building_hint="Raghu Pharmacy & Research Wing",
                reported_lon=83.41510, reported_lat=17.99408,
                timestamp="2026-12-22T15:06:00+05:30", officer_unit="Traffic & Campus Beat Officer",
                channel="Mobile 4G", reliability=0.91,
                raw_text="3rd floor parapet and glazing shattered on Pharmacy & Research Wing. Evacuating lab personnel; north access lane partially blocked.",
            ),
            IncidentReportInput(
                report_id="POL-104", building_hint="Central Library & Auditorium",
                reported_lon=83.41655, reported_lat=17.99388,
                timestamp="2026-12-22T15:08:00+05:30", officer_unit="SDRF First Responder",
                channel="SMS Fallback", reliability=0.92,
                raw_text="Auditorium roof truss buckled after strong S-wave tremor. Structural collapse on east portico; building evacuated and sealed.",
            ),
            IncidentReportInput(
                report_id="POL-105", building_hint="Raghu Main Academic & Admin Block",
                reported_lon=83.41708, reported_lat=17.99216,
                timestamp="2026-12-22T15:10:00+05:30", officer_unit="Civil Inspection & Police Desk",
                channel="Mobile 4G", reliability=0.94,
                raw_text="Moderate non-structural cracking on 3rd and 4th floors of Main Academic Block. Ground floor columns intact; courtyard open for triage.",
            ),
            IncidentReportInput(
                report_id="POL-106", building_hint="CSE / ECE Engineering Tower",
                reported_lon=83.41758, reported_lat=17.99359,
                timestamp="2026-12-22T15:11:00+05:30", officer_unit="AP Police Patrol-07",
                channel="Mobile 4G", reliability=0.90,
                raw_text="Moderate hairline shear cracks in CSE/ECE stair core; students evacuated safely to open ground.",
            ),
            IncidentReportInput(
                report_id="POL-107", building_hint="West Gate Security & 33kV Substation",
                reported_lon=83.41460, reported_lat=17.99365,
                timestamp="2026-12-22T15:13:00+05:30", officer_unit="AP Police Gate Commander + APEPDCL",
                channel="Mobile 4G", reliability=0.96,
                raw_text="Physical inspection confirms West Gate Security & 33kV Substation are intact, dry, energized, and fully operational. NH-26 entry open despite dust plume visible from satellite.",
            ),
            IncidentReportInput(
                report_id="POL-108-AMBIG", building_hint="Near Back Gate Shed",
                reported_lon=None, reported_lat=None,
                timestamp="2026-12-22T15:15:00+05:30", officer_unit="Citizen Mobile Tip",
                channel="SMS Fallback", reliability=0.42,
                raw_text="Cracks seen on compound wall near old back shed, exact block number unknown.",
            ),
        ],
    },
    "raghu_eq_aftershock": {
        "title": "Raghu Campus — Mw 5.2 Aftershock Assessment (No Reference Labels)",
        "magnitude_mw": 5.2,
        "has_ground_truth": False,
        "provenance": "Prepared unlabelled aftershock stress-test scenario; ground-truth evaluation metrics explicitly withheld.",
        "damage_profile": {
            1338594766: 0.62,
            1338594771: 0.42,
            1338594760: 0.56,
            1338594784: 0.50,
            1338594786: 0.12,
        },
        "glare_or_dust_osm_id": 1338594771,
        "reports": [
            IncidentReportInput(
                report_id="POL-201", building_hint="East Boys Hostel Complex",
                reported_lon=83.41863, reported_lat=17.99219,
                timestamp="2026-12-22T16:10:00+05:30", officer_unit="AP Police Patrol-04",
                channel="Wi-Fi Direct Mesh", reliability=0.93,
                raw_text="Aftershock widened cracks on East Hostel second floor; access restricted.",
            ),
            IncidentReportInput(
                report_id="POL-202", building_hint="Raghu Main Academic & Admin Block",
                reported_lon=83.41708, reported_lat=17.99216,
                timestamp="2026-12-22T16:15:00+05:30", officer_unit="Police Structural Team",
                channel="Mobile 4G", reliability=0.95,
                raw_text="Main Academic Block ground floor verified intact and operational as triage shelter despite dust haze overhead.",
            ),
        ],
    },
}
