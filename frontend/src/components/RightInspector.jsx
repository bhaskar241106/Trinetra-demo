import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, PlusCircle, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { downloadExportFallback, exportUrl, resetPoliceReports, submitPoliceReport } from '../services/api';
import { ACQ_NODES } from '../three/scenes/DataAcquisition3D';
import { PIPELINE_STAGES } from '../three/scenes/Pipeline3D';
import { TECH_STACK } from '../three/scenes/TechLogos3D';

export default function RightInspector({
  inspectorState, // null | { type: 'building_floor' | 'acq_node' | 'pipeline_stage' | 'tech_logo' | 'ps4_report', ... }
  onClose,
  pipeline,
  scenarios,
  scenarioId,
  onChangeScenario,
  earthquakeActive,
  minConfidence,
  setMinConfidence,
  selectedBuildingId,
  onSelectBuilding,
  onRefresh,
  onExportGLB,
}) {
  const [hint, setHint] = useState('');
  const [rawText, setRawText] = useState('Police Unit-09: Stairwell wall cracked on 2nd floor; ground access clear.');
  const [busy, setBusy] = useState(false);

  if (!inspectorState) return null;

  const renderBody = () => {
    if (inspectorState.type === 'acq_node') {
      const node = ACQ_NODES.find((n) => n.id === inspectorState.nodeId) || ACQ_NODES[0];
      return (
        <>
          <div className="cap" style={{ color: 'var(--copper)' }}>DATA ACQUISITION NODE</div>
          <div style={{ fontSize: 18, fontWeight: 600, color: 'var(--ivory)' }}>{node.title}</div>
          <div className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{node.subtitle}</div>
          <p style={{ margin: 0 }}>{node.summary}</p>
          <div className="card-flat">
            <div className="cap" style={{ marginBottom: 6 }}>OPERATIONAL MECHANICS</div>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12 }}>
              {node.details.map((d, i) => <li key={i} style={{ marginBottom: 4 }}>{d}</li>)}
            </ul>
          </div>
        </>
      );
    }

    if (inspectorState.type === 'pipeline_stage') {
      const st = PIPELINE_STAGES.find((s) => s.id === inspectorState.stageId) || PIPELINE_STAGES[0];
      return (
        <>
          <div className="cap" style={{ color: 'var(--copper)' }}>PIPELINE STAGE {st.step}</div>
          <div style={{ fontSize: 18, fontWeight: 600, color: 'var(--ivory)' }}>{st.name}</div>
          <p style={{ margin: 0 }}>{st.summary}</p>
          <div className="card-flat">
            <div className="cap" style={{ marginBottom: 6 }}>TECHNICAL SPECIFICATIONS</div>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12 }}>
              {st.specs.map((s, i) => <li key={i} style={{ marginBottom: 4 }}>{s}</li>)}
            </ul>
          </div>
        </>
      );
    }

    if (inspectorState.type === 'tech_logo') {
      const t = TECH_STACK.find((x) => x.id === inspectorState.techId) || TECH_STACK[0];
      return (
        <>
          <div className="cap" style={{ color: 'var(--copper)' }}>3D TECH STACK COMPONENT</div>
          <div style={{ fontSize: 20, fontWeight: 600, color: 'var(--ivory)' }}>{t.name}</div>
          <div className="mono" style={{ fontSize: 11, color: 'var(--safe)' }}>{t.role}</div>
          <p style={{ margin: 0 }}>{t.summary}</p>
          <div className="card-flat">
            <div className="cap" style={{ marginBottom: 4 }}>ROLE IN TRINETRA</div>
            <div style={{ fontSize: 12 }}>{t.usage}</div>
          </div>
        </>
      );
    }

    if (inspectorState.type === 'ps4_report') {
      const ev = pipeline?.evaluation;
      const filtered = (pipeline?.buildings || []).filter((b) => b.confidence_score >= minConfidence);
      const dispute = pipeline?.disagreement_cases?.[0];

      return (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span className="cap" style={{ color: 'var(--copper)' }}>PROBLEM STATEMENT 4 // AI REPORT</span>
            <select className="sel" value={scenarioId} onChange={(e) => onChangeScenario(e.target.value)} style={{ maxWidth: 165 }}>
              {(scenarios || []).map((s) => <option key={s.scenario_id} value={s.scenario_id}>{s.scenario_id}</option>)}
            </select>
          </div>

          <div className="card-flat" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }} >
            <div><div className="cap">Collapsed</div><b className="mono" style={{ fontSize: 16, color: 'var(--risk)' }}>{pipeline?.summary_stats?.collapsed_count}</b></div>
            <div><div className="cap">Moderate</div><b className="mono" style={{ fontSize: 16, color: 'var(--warn)' }}>{pipeline?.summary_stats?.moderate_count}</b></div>
            <div><div className="cap">Disputed</div><b className="mono" style={{ fontSize: 16, color: 'var(--copper)' }}>{pipeline?.summary_stats?.disputed_count}</b></div>
          </div>

          {ev?.available ? (
            <div className="card-flat">
              <div className="cap" style={{ color: 'var(--safe)', marginBottom: 5 }}>REFERENCE EVALUATION (NON-FABRICATED)</div>
              <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5, fontSize: 11 }}>
                <div>Prec: <b>{ev.precision}</b></div>
                <div>Rec: <b>{ev.recall}</b></div>
                <div>F1: <b>{ev.f1_score}</b></div>
                <div>IoU: <b>{ev.iou}</b></div>
                <div>Rank ρ: <b>{ev.ranking_agreement_spearman}</b></div>
                <div>NLP F1: <b>{ev.nlp_macro_f1}</b></div>
              </div>
            </div>
          ) : (
            <div className="card-flat" style={{ borderColor: 'rgba(224,176,76,0.5)', fontSize: 11, color: 'var(--warn)' }}>
              <AlertTriangle size={12} /> {ev?.reason}
            </div>
          )}

          {dispute && (
            <div className="card-flat" style={{ borderColor: 'rgba(224,176,76,0.5)' }}>
              <div className="mono" style={{ fontSize: 10, color: 'var(--warn)', fontWeight: 700 }}>
                DISAGREEMENT: {dispute.building_id} ({dispute.name})
              </div>
              <div style={{ fontSize: 11, marginTop: 3 }}>{dispute.disagreement_reason}</div>
            </div>
          )}

          <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10 }}>
            <span>CONFIDENCE ≥ {Math.round(minConfidence * 100)}%</span>
            <input type="range" min="0" max="0.9" step="0.05" value={minConfidence} onChange={(e) => setMinConfidence(parseFloat(e.target.value))} style={{ width: 150, accentColor: '#c87a4b' }} />
          </div>

          <div style={{ maxHeight: 165, overflowY: 'auto', border: '1px solid var(--line)' }}>
            <table className="ppt-table">
              <thead><tr><th>#</th><th>Building</th><th>Prio</th><th>Conf</th></tr></thead>
              <tbody>
                {filtered.slice(0, 12).map((b) => (
                  <tr key={b.building_id} className={b.building_id === selectedBuildingId ? 'is-sel' : ''} onClick={() => onSelectBuilding(b.building_id)}>
                    <td className="mono">{b.priority_rank}</td>
                    <td>{b.building_id} · {b.name.slice(0, 19)}</td>
                    <td className="mono" style={{ color: 'var(--copper)', fontWeight: 700 }}>{b.priority_score.toFixed(1)}</td>
                    <td className="mono">{Math.round(b.confidence_score * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await submitPoliceReport({ scenario_id: scenarioId, building_hint: hint || pipeline?.buildings?.[0]?.name || '', raw_text: rawText });
                await onRefresh();
              } finally {
                setBusy(false);
              }
            }}
            className="card-flat"
            style={{ display: 'flex', flexDirection: 'column', gap: 5 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="cap"><PlusCircle size={10} /> POLICE MOBILE INJECTION</span>
              <button type="button" onClick={async () => { await resetPoliceReports(scenarioId); await onRefresh(); }} className="mono" style={{ fontSize: 9.5, background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', textDecoration: 'underline' }}>Reset</button>
            </div>
            <select className="sel" value={hint || pipeline?.buildings?.[0]?.name || ''} onChange={(e) => setHint(e.target.value)} style={{ fontSize: 10 }}>
              {(pipeline?.buildings || []).slice(0, 12).map((b) => <option key={b.building_id} value={b.name}>{b.building_id}: {b.name}</option>)}
            </select>
            <textarea rows={2} value={rawText} onChange={(e) => setRawText(e.target.value)} style={{ background: '#0a0f14', color: 'var(--ivory)', border: '1px solid var(--line)', fontSize: 10.5, padding: 5, resize: 'none' }} />
            <button type="submit" className="btn btn--copper btn--sm" disabled={busy}><RefreshCw size={11} /> {busy ? 'Analyzing…' : 'Send Mobile Report'}</button>
          </form>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
            {['csv', 'geojson', 'pdf'].map((fmt) => (
              <button
                key={fmt}
                type="button"
                className="btn btn--sm"
                onClick={async () => {
                  const url = exportUrl(fmt, scenarioId, earthquakeActive);
                  try {
                    const r = await fetch(url);
                    if (r.ok) {
                      const blob = await r.blob();
                      const bUrl = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = bUrl;
                      a.download = `TRINETRA_Raghu_${scenarioId}.${fmt}`;
                      a.click();
                      URL.revokeObjectURL(bUrl);
                      return;
                    }
                  } catch (_) {}
                  downloadExportFallback(fmt, pipeline, scenarioId);
                }}
              >
                {fmt === 'geojson' ? 'GeoJSON' : fmt.toUpperCase()}
              </button>
            ))}
            <button className="btn btn--sm" onClick={onExportGLB}>GLB</button>
          </div>
        </>
      );
    }

    // Default: Building & Floor Telemetry Inspector
    const b = pipeline?.buildings?.find((x) => x.building_id === (inspectorState.buildingId || selectedBuildingId)) || pipeline?.buildings?.[0];
    if (!b) return null;
    const fIdx = inspectorState.floorIndex ?? 0;

    return (
      <>
        <div className="cap" style={{ color: 'var(--copper)' }}>{b.building_id} · OSM #{b.osm_id} · RANK #{b.priority_rank}</div>
        <div style={{ fontSize: 17, fontWeight: 600, color: 'var(--ivory)' }}>{b.name}</div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span className={`st ${b.damage_classification.includes('Severe') ? 'st--risk' : b.damage_classification.includes('Moderate') ? 'st--warn' : 'st--ok'}`}>
            {b.damage_classification}
          </span>
          <span className={`st ${b.has_disagreement ? 'st--warn' : 'st--ok'}`}>
            {b.has_disagreement ? <ShieldAlert size={10} /> : <CheckCircle2 size={10} />} {b.verification_status}
          </span>
        </div>

        <div className="card-flat mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
          <div><div className="cap">Priority</div><b>{b.priority_score.toFixed(1)}</b></div>
          <div><div className="cap">Confidence</div><b>{Math.round(b.confidence_score * 100)}%</b></div>
          <div><div className="cap">Occupants</div><b>~{b.occupants_est}</b></div>
        </div>

        <div className="card-flat">
          <div className="cap" style={{ marginBottom: 6 }}>FLOOR-BY-FLOOR STRUCTURAL TELEMETRY</div>
          {b.floor_telemetry.map((ft) => (
            <div key={ft.floor_index} className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, padding: '4px 6px', background: ft.floor_index === fIdx ? 'rgba(200,122,75,0.2)' : 'transparent', borderRadius: 3 }}>
              <span>{ft.floor_label}</span>
              <span style={{ color: ft.crack_index >= 0.7 ? 'var(--risk)' : ft.crack_index >= 0.4 ? 'var(--warn)' : 'var(--safe)' }}>
                {ft.structural_state} ({ft.drift_deg}°)
              </span>
            </div>
          ))}
        </div>

        {b.has_disagreement && (
          <div className="card-flat" style={{ borderColor: 'rgba(224,176,76,0.55)', fontSize: 11.5, color: '#fde68a' }}>
            <b>Modality Disagreement (-{Math.round(b.confidence_penalty * 100)}%):</b> {b.disagreement_reason}
          </div>
        )}

        <div className="card-flat">
          <div className="cap" style={{ marginBottom: 5 }}>MODALITY CONTRIBUTION TO RANKING</div>
          {b.modality_contributions.map((mc) => (
            <div key={mc.modality} style={{ marginBottom: 5 }}>
              <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10 }}>
                <span>{mc.modality}</span><span>{mc.priority_share_pct}%</span>
              </div>
              <div style={{ height: 3, background: 'rgba(255,255,255,0.08)', marginTop: 2 }}>
                <div style={{ height: '100%', width: `${Math.min(100, mc.priority_share_pct)}%`, background: 'var(--copper)' }} />
              </div>
            </div>
          ))}
        </div>

        <div className="card-flat">
          <div className="cap" style={{ marginBottom: 4 }}>SATELLITE ROI (PRE | POST | MASK)</div>
          <img src={b.roi_crop_url} alt="ROI" style={{ width: '100%', border: '1px solid var(--line)' }} />
        </div>

        {b.related_reports.map((r) => (
          <div key={r.report_id} className="card-flat" style={{ fontSize: 11.5 }}>
            <div className="mono" style={{ fontSize: 9.5, color: 'var(--copper)' }}>{r.report_id} · {r.officer_unit} ({r.channel})</div>
            <div style={{ marginTop: 3 }}>{r.raw_text}</div>
          </div>
        ))}
      </>
    );
  };

  return (
    <aside className="right-inspector">
      <div className="inspector-head">
        <div>
          <div className="cap">TRINETRA DETAIL INSPECTOR</div>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ivory)', marginTop: 2 }}>Click any 3D element to inspect</div>
        </div>
        <button className="btn btn--sm" onClick={onClose}><X size={12} /></button>
      </div>
      <div className="inspector-body">{renderBody()}</div>
    </aside>
  );
}
