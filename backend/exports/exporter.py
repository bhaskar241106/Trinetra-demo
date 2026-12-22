from __future__ import annotations

import csv
import io
import json
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from backend.schemas.models import PipelineResponse


def export_csv_bytes(p: PipelineResponse) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Rank", "Building ID", "Name", "Floors", "Occupants Est", "Classification", "Damage Score", "Priority Score", "Confidence", "Verification", "Disagreement"])
    for b in p.buildings:
        w.writerow([b.priority_rank, b.building_id, b.name, b.floors, b.occupants_est, b.damage_classification.value, b.structural_damage_score, b.priority_score, b.confidence_score, b.verification_status.value, "FLAGGED" if b.has_disagreement else "ALIGNED"])
    return buf.getvalue().encode("utf-8")


def export_geojson_bytes(p: PipelineResponse) -> bytes:
    return json.dumps(p.geojson_collection, indent=2).encode("utf-8")


def export_pdf_bytes(p: PipelineResponse) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), leftMargin=14 * mm, rightMargin=14 * mm, topMargin=14 * mm, bottomMargin=14 * mm)
    st = getSampleStyleSheet()
    story = [
        Paragraph("<b>TRINETRA — Raghu Engineering College Seismic Intelligence Report</b>", st["Title"]),
        Paragraph(f"Scenario: <b>{p.scenario_title}</b> (Mw {p.magnitude_mw}) | Earthquake Active: {p.earthquake_active}", st["Normal"]),
        Spacer(1, 6),
    ]
    rows = [["Rank", "ID", "Campus Building", "Floors", "Classification", "Priority", "Conf", "Verification"]]
    for b in p.buildings[:16]:
        rows.append([str(b.priority_rank), b.building_id, b.name[:32], str(b.floors), b.damage_classification.value[:24], f"{b.priority_score:.1f}", f"{int(b.confidence_score*100)}%", b.verification_status.value[:22]])
    t = Table(rows, repeatRows=1)
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0B1014")), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white), ("FONTSIZE", (0, 0), (-1, -1), 8), ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")), ("PADDING", (0, 0), (-1, -1), 4)]))
    story.append(t)
    doc.build(story)
    return buf.getvalue()
