from __future__ import annotations

import html
import math
import re
from typing import Any, Dict, List, Optional, Tuple

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score
from sklearn.model_selection import train_test_split

from backend.geospatial.raghu_geo import lonlat_to_local_m
from backend.schemas.models import ExtractedReport, IncidentReportInput

_SAMPLES = [
    ("Severe column shear structural collapse slab tilted rescue trapped", "Structural Collapse"),
    ("Roof collapsed debris blocking corridor road impassable collapsed", "Structural Collapse"),
    ("Auditorium truss buckled structural collapse building sealed", "Structural Collapse"),
    ("Upper floor wall collapsed rubble concrete debris rescue", "Structural Collapse"),
    ("Building floor collapsed pancake structural failure debris", "Structural Collapse"),
    ("Concrete pillars fractured roof collapse structural debris", "Structural Collapse"),
    ("Students trapped stairwell urgent SDRF boat rescue needed", "Rescue Urgent"),
    ("Residents trapped in collapsed floor calling for rescue urgent", "Rescue Urgent"),
    ("Trapped occupants needing urgent rescue team extraction", "Rescue Urgent"),
    ("Urgent rescue required occupants trapped inside stairwell", "Rescue Urgent"),
    ("Rescue team requested for trapped students on floor", "Rescue Urgent"),
    ("Urgent medical extraction rescue needed for trapped people", "Rescue Urgent"),
    ("Parapet and glazing shattered evacuating personnel lane blocked", "Moderate Damage"),
    ("Moderate non-structural cracking upper floors shear cracks", "Moderate Damage"),
    ("Hairline cracks stair core students evacuated safely open", "Moderate Damage"),
    ("Aftershock widened cracks second floor access restricted", "Moderate Damage"),
    ("Moderate facade cracking broken windows evacuated safely", "Moderate Damage"),
    ("Non-structural wall cracks moderate damage floor evacuated", "Moderate Damage"),
    ("Physical inspection confirms substation dry energized intact operational", "Operational / Intact"),
    ("Ground floor verified intact and fully operational entry open", "Operational / Intact"),
    ("Building dry intact and operating normally road accessible", "Operational / Intact"),
    ("Structure sound intact clear access operational triage", "Operational / Intact"),
    ("Substation intact operational dry energized entry open", "Operational / Intact"),
    ("Campus gate intact fully operational clear access", "Operational / Intact"),
]

_VEC = TfidfVectorizer(ngram_range=(1, 2), min_df=1, sublinear_tf=True)
_X = _VEC.fit_transform([s[0] for s in _SAMPLES])
_Y = [s[1] for s in _SAMPLES]
_CLF = LogisticRegression(max_iter=500, C=4.0).fit(_X, _Y)
_Xtr, _Xte, _ytr, _yte = train_test_split(_X, _Y, test_size=0.33, random_state=42, stratify=_Y)
_EVAL = LogisticRegression(max_iter=500, C=4.0).fit(_Xtr, _ytr)
NLP_MACRO_F1 = round(float(f1_score(_yte, _EVAL.predict(_Xte), average="macro", zero_division=0)), 3)

CRIT_KW = {"collapse": 0.92, "collapsed": 0.92, "column shear": 0.94, "trapped": 0.95, "tilted": 0.88, "buckled": 0.86, "impassable": 0.85}
MOD_KW = {"moderate": 0.54, "shattered": 0.58, "cracking": 0.48, "cracks": 0.46, "widened": 0.60, "restricted": 0.52}
OP_PHRASES = ["intact, dry, energized, and fully operational", "verified intact and operational", "fully operational", "entry open"]
GENERIC = {"block", "wing", "campus", "raghu", "east", "west", "north", "south", "annex", "building", "shed", "gate", "wall"}


def _match_building(r: IncidentReportInput, buildings: List[Dict[str, Any]]) -> Tuple[Optional[str], str, bool]:
    if r.reported_lon is not None and r.reported_lat is not None:
        rx, rz = lonlat_to_local_m(r.reported_lon, r.reported_lat)
        best_id, best_d = None, 1e9
        for b in buildings:
            d = math.hypot(rx - b["local_x_m"], rz - b["local_z_m"])
            if d < best_d:
                best_d, best_id = d, b["building_id"]
        if best_id and best_d <= 95.0:
            return best_id, f"GPS Spatial Match ({round(best_d, 1)}m)", False
        return None, f"Outside campus radius ({round(best_d, 1)}m)", True

    comb = (r.building_hint + " " + r.raw_text).lower()
    best_id, best_hits = None, 0
    for b in buildings:
        toks = [t for t in re.split(r"[\s\-/&()]+", b["name"].lower()) if len(t) >= 4 and t not in GENERIC]
        hits = sum(1 for t in toks if t in comb)
        if hits > best_hits:
            best_hits, best_id = hits, b["building_id"]
    if best_hits >= 1 and best_id:
        return best_id, f"Building Name Match ({best_hits})", False
    return None, "Ambiguous reference (no GPS)", True


def process_police_reports(reports: List[IncidentReportInput], buildings: List[Dict[str, Any]]) -> Tuple[List[ExtractedReport], List[ExtractedReport]]:
    matched, ambig = [], []
    for r in reports:
        safe = re.sub(r"\s+", " ", html.escape(r.raw_text.strip(), quote=False))[:900]
        low = safe.lower()
        bid, method, is_amb = _match_building(r, buildings)

        probs = _CLF.predict_proba(_VEC.transform([low]))[0]
        idx = int(probs.argmax())
        cat = str(_CLF.classes_[idx])
        conf = round(float(probs[idx]), 3)

        op = any(p in low for p in OP_PHRASES)
        crit = [w for k, w in CRIT_KW.items() if k in low]
        mod = [w for k, w in MOD_KW.items() if k in low]
        sev = (max(mod) * 0.7 if mod else 0.08) if (op and not crit) else (max(crit + mod) if (crit or mod) else 0.25)

        item = ExtractedReport(
            report_id=r.report_id, matched_building_id=bid, match_method=method, ambiguous=is_amb,
            predicted_category=cat, classifier_confidence=conf, operational_cue=op and not bool(crit),
            severity_score=round(float(sev), 3), timestamp=r.timestamp, officer_unit=r.officer_unit,
            channel=r.channel, reliability=r.reliability, raw_text=safe,
        )
        (matched if bid else ambig).append(item)
    return matched, ambig
