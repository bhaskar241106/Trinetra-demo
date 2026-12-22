const API = '/api';

export async function fetchScenarios() {
  const r = await fetch(`${API}/scenarios`);
  if (!r.ok) throw new Error('Scenarios failed');
  return r.json();
}

export async function fetchTerrainDem(nx = 64, nz = 52) {
  const r = await fetch(`${API}/terrain-dem?nx=${nx}&nz=${nz}`);
  if (!r.ok) throw new Error('DEM failed');
  return r.json();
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
  const r = await fetch(`${API}/pipeline?${p.toString()}`);
  if (!r.ok) throw new Error('Pipeline failed');
  return r.json();
}

export async function submitPoliceReport(payload) {
  const r = await fetch(`${API}/reports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error('Report failed');
  return r.json();
}

export async function resetPoliceReports(scenarioId) {
  const r = await fetch(`${API}/reports/${encodeURIComponent(scenarioId)}`, { method: 'DELETE' });
  if (!r.ok) throw new Error('Reset failed');
  return r.json();
}

export function exportUrl(fmt, scenarioId, earthquakeActive) {
  return `${API}/export/${fmt}?scenario_id=${encodeURIComponent(scenarioId)}&earthquake_active=${earthquakeActive}`;
}
