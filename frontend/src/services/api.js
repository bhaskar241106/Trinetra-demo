const API = '/api';
const STATIC_API = '/static-api';

const M_PER_LAT = 110680.0;
const M_PER_LON = 111320.0 * Math.cos((17.9932 * Math.PI) / 180.0);

const clientCustomReports = {};
let usingStaticFallback = false;

async function fetchJsonWithFallback(liveUrl, staticUrl) {
  try {
    const r = await fetch(liveUrl);
    if (r.ok) {
      usingStaticFallback = false;
      return await r.json();
    }
  } catch (_) {
    // Live FastAPI unavailable (e.g., static Vercel frontend deployment); fall back cleanly
  }
  usingStaticFallback = true;
  const sr = await fetch(staticUrl);
  if (!sr.ok) throw new Error(`Request failed: ${liveUrl}`);
  return sr.json();
}

function applyClientFallbackTransform(basePipeline, { scenarioId, earthquakeActive, geofence, geofenceCleared }) {
  const data = structuredClone(basePipeline);
  const customList = clientCustomReports[scenarioId] || [];

  if (geofenceCleared || !earthquakeActive) {
    data.earthquake_active = false;
    data.buildings.forEach((b, i) => {
      b.structural_damage_score = 0;
      b.damage_classification = 'Intact';
      b.priority_score = 5.0;
      b.priority_rank = i + 1;
    });
    data.summary_stats.collapsed_count = 0;
    data.summary_stats.moderate_count = 0;
    data.summary_stats.intact_count = data.buildings.length;
    return data;
  }

  // Apply custom injected reports in static fallback mode
  if (customList.length) {
    customList.forEach((rep) => {
      const target = data.buildings.find((b) =>
        b.name.toLowerCase().includes((rep.building_hint || '').toLowerCase()) ||
        b.building_id.toLowerCase() === (rep.building_hint || '').toLowerCase()
      ) || data.buildings[0];
      if (target) {
        target.related_reports = [
          {
            report_id: rep.report_id,
            timestamp: new Date().toISOString(),
            officer_unit: rep.officer_unit || 'AP Police Mobile Unit-09',
            channel: rep.channel || 'Mobile 4G',
            raw_text: rep.raw_text,
            matched_building_id: target.building_id,
            match_method: 'Direct Client Match',
            nlp_category: 'Structural Assessment',
            severity_score: 0.72,
            reliability: 0.92,
            operational_cue: false,
            is_ambiguous: false,
          },
          ...(target.related_reports || []),
        ];
        target.structural_damage_score = Math.min(0.95, Math.max(target.structural_damage_score, 0.72));
      }
    });
  }

  // Apply client-side Haversine geofence damage localization matching backend logic
  if (geofence && Number.isFinite(geofence.lon) && Number.isFinite(geofence.lat)) {
    const rad = Math.max(15, geofence.radiusM || 58);
    data.buildings.forEach((b) => {
      const pts = [[b.lon, b.lat], ...(b.polygon_lonlat || [])];
      let minD = Infinity;
      for (const p of pts) {
        const d = Math.hypot((p[0] - geofence.lon) * M_PER_LON, (p[1] - geofence.lat) * M_PER_LAT);
        if (d < minD) minD = d;
      }
      if (minD <= rad) {
        const falloff = 1.0 - (minD / Math.max(rad, 1.0)) * 0.52;
        const gfSev = Number(Math.min(0.95, Math.max(0.45, 0.92 * falloff)).toFixed(3));
        b.structural_damage_score = minD <= rad * 0.65 ? Math.max(gfSev, b.structural_damage_score || 0) : gfSev;
      } else {
        b.structural_damage_score = 0.08;
      }
      const dScore = b.structural_damage_score;
      b.damage_classification =
        dScore >= 0.65 ? 'Severe Structural Collapse' :
        dScore >= 0.38 ? 'Moderate Structural Damage' :
        dScore >= 0.18 ? 'Minor Crack / Non-Structural' : 'Intact';
      b.priority_score = Number(
        Math.min(
          99,
          dScore * 56 +
            Math.min(1, (b.occupants_est || 120) / 920) * 26 +
            (b.floors >= 3 ? 12 : 6)
        ).toFixed(1)
      );
      if (Array.isArray(b.floor_telemetry)) {
        b.floor_telemetry.forEach((ft) => {
          ft.crack_index = Number(Math.min(1, dScore * 1.05).toFixed(2));
          ft.structural_state = dScore >= 0.65 ? 'Collapsed / Buckled' : dScore >= 0.38 ? 'Shear Cracks' : 'Intact';
        });
      }
    });
    data.buildings.sort((a, b) => b.priority_score - a.priority_score);
    data.buildings.forEach((b, idx) => { b.priority_rank = idx + 1; });
    data.summary_stats.collapsed_count = data.buildings.filter((b) => b.damage_classification.includes('Severe')).length;
    data.summary_stats.moderate_count = data.buildings.filter((b) => b.damage_classification.includes('Moderate')).length;
    data.summary_stats.intact_count = data.buildings.filter((b) => b.damage_classification === 'Intact').length;
    if (data.geojson_collection?.features) {
      const byId = new Map(data.buildings.map((b) => [b.building_id, b]));
      data.geojson_collection.features.forEach((f) => {
        const mb = byId.get(f.properties?.building_id);
        if (mb) {
          f.properties.damage_score = mb.structural_damage_score;
          f.properties.priority_score = mb.priority_score;
          f.properties.priority_rank = mb.priority_rank;
          f.properties.damage_classification = mb.damage_classification;
        }
      });
    }
  }
  return data;
}

export async function fetchScenarios() {
  return fetchJsonWithFallback(`${API}/scenarios`, `${STATIC_API}/scenarios.json`);
}

export async function fetchTerrainDem(nx = 64, nz = 52) {
  return fetchJsonWithFallback(`${API}/terrain-dem?nx=${nx}&nz=${nz}`, `${STATIC_API}/terrain_dem.json`);
}

export async function fetchPipeline({
  scenarioId = 'raghu_eq_mw64',
  earthquakeActive = true,
  geofence = null,
  geofenceCleared = false,
  weights = { structural_damage: 0.35, occupant_exposure: 0.30, criticality: 0.20, access_blockage: 0.15 },
} = {}) {
  const p = new URLSearchParams({
    scenario_id: scenarioId,
    earthquake_active: String(earthquakeActive),
    w_damage: String(weights.structural_damage),
    w_occ: String(weights.occupant_exposure),
    w_crit: String(weights.criticality),
    w_acc: String(weights.access_blockage),
    geofence_cleared: String(Boolean(geofenceCleared)),
  });
  if (geofence && Number.isFinite(geofence.lon) && Number.isFinite(geofence.lat)) {
    p.set('geofence_lon', String(geofence.lon));
    p.set('geofence_lat', String(geofence.lat));
    p.set('geofence_radius_m', String(geofence.radiusM || 58));
  }
  const safeSc = scenarioId === 'raghu_eq_aftershock' ? 'raghu_eq_aftershock' : 'raghu_eq_mw64';
  const raw = await fetchJsonWithFallback(`${API}/pipeline?${p.toString()}`, `${STATIC_API}/pipeline_${safeSc}.json`);
  return usingStaticFallback
    ? applyClientFallbackTransform(raw, { scenarioId, earthquakeActive, geofence, geofenceCleared })
    : raw;
}

export async function submitPoliceReport(payload) {
  try {
    const r = await fetch(`${API}/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (r.ok) return r.json();
  } catch (_) {}
  const sid = payload.scenario_id || 'raghu_eq_mw64';
  const list = (clientCustomReports[sid] ||= []);
  const rid = `POL-LIVE-${String(list.length + 1).padStart(2, '0')}`;
  list.push({ ...payload, report_id: rid });
  return { status: 'ingested', report_id: rid };
}

export async function resetPoliceReports(scenarioId) {
  try {
    const r = await fetch(`${API}/reports/${encodeURIComponent(scenarioId)}`, { method: 'DELETE' });
    if (r.ok) return r.json();
  } catch (_) {}
  delete clientCustomReports[scenarioId];
  return { status: 'cleared' };
}

export function exportUrl(fmt, scenarioId, earthquakeActive) {
  return `${API}/export/${fmt}?scenario_id=${encodeURIComponent(scenarioId)}&earthquake_active=${earthquakeActive}`;
}

export function downloadExportFallback(fmt, pipeline, scenarioId) {
  if (!pipeline) return;
  if (fmt === 'csv') {
    const rows = [
      ['Rank', 'Building ID', 'Name', 'Floors', 'Occupants Est', 'Classification', 'Damage Score', 'Priority Score', 'Confidence', 'Verification'],
      ...(pipeline.buildings || []).map((b) => [
        b.priority_rank, b.building_id, `"${(b.name || '').replace(/"/g, '""')}"`, b.floors, b.occupants_est,
        `"${b.damage_classification}"`, b.structural_damage_score, b.priority_score, b.confidence_score, `"${b.verification_status}"`,
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TRINETRA_Raghu_${scenarioId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } else if (fmt === 'geojson') {
    const blob = new Blob([JSON.stringify(pipeline.geojson_collection, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TRINETRA_Raghu_${scenarioId}.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  } else if (fmt === 'pdf') {
    window.print();
  }
}
