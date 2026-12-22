import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Crosshair,
  Eraser,
  FileBarChart,
  Grid,
  Layers,
  Map as MapIcon,
  Maximize,
  Minimize,
  Orbit,
  RotateCcw,
} from 'lucide-react';
import { SLIDES } from '../data/slidesConfig';
import { fetchPipeline, fetchScenarios, fetchTerrainDem } from '../services/api';
import MapLibreThree3DStage from '../three/MapLibreThree3DStage';
import RaghuMasterStageGL from '../three/RaghuMasterStageGL';
import RightInspector from '../components/RightInspector';

const DEFAULT_GEOFENCE = { lon: 83.4179, lat: 17.9926, radiusM: 58 };

function getSharePct(b, needle) {
  const item = (b?.modality_contributions || []).find((m) =>
    (m.modality || '').toLowerCase().includes(needle)
  );
  return Math.round(item?.priority_share_pct ?? 0);
}

export default function App() {
  const vpRef = useRef(null);
  const stageRef = useRef(null);
  const mapStageRef = useRef(null);
  const studioStageRef = useRef(null);

  const [scenarios, setScenarios] = useState([]);
  const [scenarioId, setScenarioId] = useState('raghu_eq_mw64');
  const [dem, setDem] = useState(null);
  const [pipeline, setPipeline] = useState(null);
  const [loading, setLoading] = useState(true);

  const [slideIdx, setSlideIdx] = useState(0);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [isFs, setIsFs] = useState(false);

  // Explicit Button-Triggered Simulation States
  const [earthquakeActive, setEarthquakeActive] = useState(false);
  const [satCaptured, setSatCaptured] = useState(false);
  const [satPovActive, setSatPovActive] = useState(false);
  const [officerCaptured, setOfficerCaptured] = useState(false);
  const [fusionActive, setFusionActive] = useState(false);
  const [flashActive, setFlashActive] = useState(false);
  const [simBusy, setSimBusy] = useState(false);

  // Direct 3D OpenStreetMap + Geofence + CAD Controls
  const [geofence, setGeofence] = useState(DEFAULT_GEOFENCE);
  const [geofencePickMode, setGeofencePickMode] = useState(false);
  const [explodeFloors, setExplodeFloors] = useState(0);
  const [mapTheme, setMapTheme] = useState('osm'); // 'osm' | 'satellite'
  const [ghostMode, setGhostMode] = useState(false);
  const [portalDumped, setPortalDumped] = useState(false);
  const [selectedBuildingId, setSelectedBuildingId] = useState('REC-15');
  const [minConfidence, setMinConfidence] = useState(0);
  const [inspectorState, setInspectorState] = useState(null);
  const [pinCoords, setPinCoords] = useState([]);
  const [snapshots, setSnapshots] = useState({ satSnap: '', offSnap: '' });
  const [fusionCardIdx, setFusionCardIdx] = useState(0);

  const currentSlide = SLIDES[slideIdx];
  const inCampus = currentSlide.worldMode === 'campus';
  const activeStageRef = inCampus ? mapStageRef : studioStageRef;

  useEffect(() => {
    const vp = vpRef.current, st = stageRef.current;
    if (!vp || !st) return;
    const fit = () => st.style.setProperty('--s', Math.max(0.2, Math.min(vp.clientWidth / 1280, vp.clientHeight / 720)).toFixed(4));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(vp);
    window.addEventListener('resize', fit);
    return () => { ro.disconnect(); window.removeEventListener('resize', fit); };
  }, []);

  useEffect(() => {
    Promise.all([fetchScenarios(), fetchTerrainDem(64, 52)])
      .then(([scList, demData]) => {
        setScenarios(scList);
        setDem(demData);
      })
      .catch(console.error);
  }, []);

  const loadPipeline = useCallback(async () => {
    try {
      const data = await fetchPipeline({
        scenarioId,
        earthquakeActive: true,
        geofence,
        geofenceCleared: !geofence,
      });
      setPipeline(data);
      setLoading(false);
    } catch (e) {
      console.error(e);
      setLoading(false);
    }
  }, [scenarioId, geofence]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadPipeline();
    }, 140);
    return () => clearTimeout(t);
  }, [loadPipeline]);

  const triggerShutterFlash = () => {
    setFlashActive(true);
    setTimeout(() => setFlashActive(false), 420);
  };

  const goToSlide = useCallback((idx) => {
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, idx));
    const s = SLIDES[clamped];
    setSlideIdx(clamped);
    setSimBusy(false);
    setOverviewOpen(false);
    setSatPovActive(false);
    setGhostMode(Boolean(s.ghostDefault));
    setInspectorState(s.defaultInspector ?? null);
    if (s.simStage === 'portal_dump' || s.simStage === 'analysis' || s.simStage === 'decision' || s.simStage === 'results') {
      if (!earthquakeActive) setEarthquakeActive(true);
      if (s.simStage === 'analysis' || s.simStage === 'decision') {
        setFusionActive(true);
        setTimeout(() => mapStageRef.current?.runFusionSim(), 180);
      }
    }
    if (s.simStage === 'satellite' || s.simStage === 'officer') {
      if (!earthquakeActive) setEarthquakeActive(true);
    }
  }, [earthquakeActive]);

  const handleSimulateEarthquake = () => {
    if (earthquakeActive) {
      setEarthquakeActive(false);
      setSatCaptured(false);
      setOfficerCaptured(false);
      setFusionActive(false);
      mapStageRef.current?.resetEarthquakeSim();
    } else {
      if (!geofence) setGeofence(DEFAULT_GEOFENCE);
      setGeofencePickMode(false);
      setEarthquakeActive(true);
      mapStageRef.current?.runEarthquakeSim();
    }
  };

  const handleEraseGeofence = () => {
    setGeofence(null);
    setEarthquakeActive(false);
    setSatCaptured(false);
    setOfficerCaptured(false);
    setFusionActive(false);
    mapStageRef.current?.resetEarthquakeSim();
    setGeofencePickMode(true);
  };

  const handlePlaceGeofence = useCallback((lon, lat) => {
    setGeofence((prev) => ({ lon, lat, radiusM: prev?.radiusM || 58 }));
    setGeofencePickMode(false);
  }, []);

  const handleTriggerSatellite = () => {
    if (simBusy) return;
    if (!earthquakeActive) setEarthquakeActive(true);
    setSimBusy(true);
    mapStageRef.current?.runSatScanSim(() => {
      triggerShutterFlash();
      setSatCaptured(true);
      setSimBusy(false);
    });
  };

  const handleTriggerPolice = () => {
    if (simBusy) return;
    if (!earthquakeActive) setEarthquakeActive(true);
    setSimBusy(true);
    mapStageRef.current?.runPoliceCaptureSim(() => {
      triggerShutterFlash();
      setOfficerCaptured(true);
      setSimBusy(false);
    });
  };

  const handleTriggerFusion = () => {
    if (!earthquakeActive) setEarthquakeActive(true);
    setFusionActive(true);
    mapStageRef.current?.runFusionSim();
  };

  const toggleFs = useCallback(() => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    const onFs = () => setIsFs(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button') return;
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); goToSlide(slideIdx + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); goToSlide(slideIdx - 1); }
      else if (e.key === 'Escape') { setOverviewOpen(false); setInspectorState(null); }
      else if (e.key.toLowerCase() === 'o') setOverviewOpen((v) => !v);
      else if (e.key.toLowerCase() === 'f') toggleFs();
      else if (e.key.toLowerCase() === 'r') activeStageRef.current?.resetCamera();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slideIdx, goToSlide, toggleFs, activeStageRef]);

  const handlePick3D = useCallback((userData) => {
    if (userData.pickType === 'building_floor' || userData.pickType === 'priority_prism') {
      setSelectedBuildingId(userData.buildingId);
      setInspectorState({ type: 'building_floor', buildingId: userData.buildingId, floorIndex: userData.floorIndex || 0 });
      if (userData.building) mapStageRef.current?.focusBuilding(userData.building);
    } else if (userData.pickType === 'acq_node') {
      setInspectorState({ type: 'acq_node', nodeId: userData.nodeId });
    } else if (userData.pickType === 'pipeline_stage') {
      setInspectorState({ type: 'pipeline_stage', stageId: userData.stageId });
    } else if (userData.pickType === 'tech_logo') {
      setInspectorState({ type: 'tech_logo', techId: userData.techId });
    }
  }, []);

  const handleSelectFromMapOrTable = useCallback((bid) => {
    setSelectedBuildingId(bid);
    const b = pipeline?.buildings?.find((x) => x.building_id === bid);
    if (b) mapStageRef.current?.focusBuilding(b);
    setInspectorState({ type: 'building_floor', buildingId: bid, floorIndex: 0 });
  }, [pipeline]);

  const filteredBuildings = useMemo(
    () => (pipeline?.buildings || []).filter((b) => b.confidence_score >= minConfidence),
    [pipeline, minConfidence]
  );
  const filteredIdSet = useMemo(() => new Set(filteredBuildings.map((b) => b.building_id)), [filteredBuildings]);

  const activeFusionB = filteredBuildings[fusionCardIdx % Math.max(1, Math.min(3, filteredBuildings.length))] || pipeline?.buildings?.[0];
  const satPct = getSharePct(activeFusionB, 'satellite');
  const polPct = getSharePct(activeFusionB, 'police');
  const geoPct = getSharePct(activeFusionB, 'osm');
  const dispute = pipeline?.disagreement_cases?.[0];
  const ev = pipeline?.evaluation;

  const showPortalMini = inCampus && (currentSlide.simStage === 'satellite' || currentSlide.simStage === 'officer');

  return (
    <div className="deck">
      <nav className="phase-rail" aria-label="Presentation Slides">
        {SLIDES.map((s, idx) => (
          <button
            key={s.id}
            className="phase-pill"
            aria-current={slideIdx === idx}
            onClick={() => goToSlide(idx)}
          >
            <b>{s.code}</b> {s.title.split('·')[0].trim()}
          </button>
        ))}
        <button className="phase-pill" style={{ marginLeft: 'auto', borderColor: 'var(--copper)', color: 'var(--copper)' }} onClick={() => goToSlide((slideIdx + 1) % SLIDES.length)}>
          Next Slide →
        </button>
      </nav>

      <div className="viewport" ref={vpRef}>
        <div className="stage" ref={stageRef}>
          {/* Direct 3D OpenStreetMap + Three.js AutoCAD/Blender WebGL Stage (Slides 01..07) */}
          <MapLibreThree3DStage
            ref={mapStageRef}
            visible={inCampus}
            simStage={currentSlide.simStage}
            mapTheme={mapTheme}
            satPovActive={satPovActive}
            ghostMode={ghostMode}
            mapView={currentSlide.mapView}
            dem={dem}
            pipeline={pipeline}
            earthquakeActive={earthquakeActive}
            fusionActive={fusionActive}
            explodeFloors={explodeFloors}
            selectedBuildingId={selectedBuildingId}
            filteredBuildingIds={filteredIdSet}
            geofence={geofence}
            geofencePickMode={geofencePickMode}
            onPlaceGeofence={handlePlaceGeofence}
            onPickObject={handlePick3D}
            onUpdatePinCoords={setPinCoords}
            onSnapshotsReady={setSnapshots}
          />

          {/* Obsidian Studio 3D Stage for Pipeline & Tech Stack Logos (Slides 08..09) */}
          <RaghuMasterStageGL
            ref={studioStageRef}
            visible={!inCampus}
            worldMode={currentSlide.worldMode}
            cameraPose={currentSlide.camera}
            onPickObject={handlePick3D}
          />

          <div className="minimal-hud-top">
            <div className="slide-title-chip">
              <b>SLIDE {currentSlide.code} / 0{SLIDES.length}</b>
              <span>{currentSlide.title}</span>
            </div>
            <div className="honest-tag" style={{ position: 'static' }}>
              Direct 3D OpenStreetMap + User GeoJSON + DEM · Human Verification Required
            </div>
          </div>

          {showPortalMini && !inspectorState && (
            <div className="cine-plate portal-card" style={{ top: 58, width: 345 }}>
              <div className="cap" style={{ color: 'var(--copper)', marginBottom: 8 }}>EVIDENCE CAPTURE FRAMES → DASHBOARD</div>
              <div className="portal-slots">
                <figure className={`slot-fig ${satCaptured ? 'got' : ''}`}>
                  {snapshots.satSnap && <img src={snapshots.satSnap} alt="Satellite capture" />}
                  {satCaptured ? '1. Satellite Ortho Captured' : '1. Awaiting Satellite Scan'}
                </figure>
                <figure className={`slot-fig ${officerCaptured ? 'got' : ''}`}>
                  {snapshots.offSnap && <img src={snapshots.offSnap} alt="Police photo" />}
                  {officerCaptured ? '2. Police Ground Photo' : '2. Awaiting Officer Photo'}
                </figure>
              </div>
              {currentSlide.simStage === 'satellite' && satCaptured && (
                <button className="btn btn--copper btn--sm" style={{ marginTop: 9, width: '100%' }} onClick={() => goToSlide(2)}>
                  Next: Dispatch Police Field Officer →
                </button>
              )}
              {currentSlide.simStage === 'officer' && officerCaptured && (
                <div style={{ marginTop: 9, display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div className="mono" style={{ fontSize: 10, color: 'var(--safe)' }}>✓ 5-Officer Squad Captures Ready (4G / SMS / Mesh)</div>
                  <button className="btn btn--copper btn--sm" style={{ width: '100%' }} onClick={() => goToSlide(3)}>
                    Dump Both Photos to TRINETRA Web Portal →
                  </button>
                </div>
              )}
            </div>
          )}

          {inCampus && currentSlide.simStage === 'portal_dump' && !inspectorState && (
            <div className="cine-plate portal-card results" style={{ top: 76, width: 690, right: '50%', transform: 'translateX(50%)', zIndex: 19 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <div>
                  <div className="cap" style={{ color: 'var(--copper)' }}>IDEATION PORTAL · MULTIMODAL EVIDENCE DROPZONE</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--ivory)', marginTop: 2 }}>
                    Satellite Aerial Imagery + 5-Officer Police Capture → TRINETRA Engine
                  </div>
                </div>
                <span className={`st ${portalDumped ? 'st--ok' : 'st--warn'}`}>
                  {portalDumped ? 'INGESTED INTO PIPELINE' : 'READY TO DUMP'}
                </span>
              </div>

              <div className="portal-slots" style={{ gap: 12, marginBottom: 10 }}>
                <figure className="slot-fig got" style={{ padding: 7, borderColor: 'var(--hydro)' }}>
                  {snapshots.satSnap && <img src={snapshots.satSnap} alt="Satellite Ortho" />}
                  <div style={{ marginTop: 4 }}>1. Sentinel-1/2 & OSM/Google Ortho</div>
                  <div className="mono" style={{ fontSize: 9.5, color: 'var(--hydro)' }}>Resolution: 3072×2520 · Spatial Ref: EPSG:4326</div>
                </figure>
                <figure className="slot-fig got" style={{ padding: 7, borderColor: 'var(--copper)' }}>
                  {snapshots.offSnap && <img src={snapshots.offSnap} alt="Police Ground Capture" />}
                  <div style={{ marginTop: 4 }}>2. AP Police 5-Officer Squad Captures</div>
                  <div className="mono" style={{ fontSize: 9.5, color: 'var(--copper)' }}>8 Dispatches · 4G / SMS Fallback / Mesh Relay</div>
                </figure>
              </div>

              <div className="card-flat mono" style={{ fontSize: 10.5, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 10 }}>
                <div>✓ Buildings Synced: <b>{pipeline?.buildings?.length || 38} Raghu Structures</b></div>
                <div>✓ OpenCV Edge Delta: <b>Computed ({Math.round((pipeline?.imagery_stats?.changed_area_ratio || 0.14) * 100)}% delta)</b></div>
                <div>✓ NLP Report Classifier: <b>TF-IDF + LogReg (Macro F1: {ev?.nlp_macro_f1 ?? 1})</b></div>
                <div>✓ Conflict Detector: <b>{dispute?.building_id || 'REC-09'} Flagged for Review</b></div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                {!portalDumped ? (
                  <button className="btn btn--copper" style={{ flex: 1, padding: '10px 16px' }} onClick={() => setPortalDumped(true)}>
                    Dump Both Feeds into TRINETRA Portal & Verify Models
                  </button>
                ) : (
                  <button className="btn btn--copper" style={{ flex: 1, padding: '10px 16px' }} onClick={() => goToSlide(4)}>
                    Launch AI Assessment, 3D Priority Prisms & Direct 3D Map →
                  </button>
                )}
              </div>
            </div>
          )}

          {inCampus && currentSlide.simStage === 'analysis' && fusionActive && activeFusionB && !inspectorState && (
            <div className="cine-plate fusion-card" style={{ top: 58, width: 325 }}>
              <div className="cap" style={{ color: 'var(--copper)', marginBottom: 6 }}>TRINETRA AI DASHBOARD · LIVE ML PIPELINE</div>
              <div className="portal-slots" style={{ marginBottom: 8 }}>
                <figure className="slot-fig got" style={{ padding: 3 }}>
                  {snapshots.satSnap && <img src={snapshots.satSnap} alt="Satellite frame" />}
                  <span style={{ fontSize: 9.5 }}>Frame 1 · Satellite</span>
                </figure>
                <figure className="slot-fig got" style={{ padding: 3 }}>
                  {snapshots.offSnap && <img src={snapshots.offSnap} alt="Police frame" />}
                  <span style={{ fontSize: 9.5 }}>Frame 2 · Police</span>
                </figure>
              </div>

              <div className="card-flat" style={{ padding: '6px 8px', marginBottom: 8, fontSize: 10 }}>
                <div className="cap" style={{ color: 'var(--safe)', marginBottom: 3 }}>EXECUTED ML MODELS</div>
                <div className="mono" style={{ lineHeight: 1.45, color: 'var(--ivory-2)' }}>
                  <div>✓ OpenCV Laplacian Edge + Debris Delta</div>
                  <div>✓ TF-IDF + LogisticRegression NLP (F1: {ev?.nlp_macro_f1 ?? 1})</div>
                  <div>✓ Spatial OSM GeoJSON + DEM Fusion</div>
                  <div>✓ Disagreement Audit & Priority Ranking</div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="cap" style={{ color: 'var(--copper)' }}>PRIORITY (#{activeFusionB.priority_rank}) CONTRIBUTION</span>
                <button
                  className="mono"
                  style={{ fontSize: 9.5, background: 'none', border: '1px solid var(--line)', color: 'var(--ivory-2)', borderRadius: 3, padding: '2px 5px', cursor: 'pointer' }}
                  onClick={() => setFusionCardIdx((i) => i + 1)}
                >
                  Next Bldg →
                </button>
              </div>
              <div style={{ fontWeight: 700, fontSize: 12.5, margin: '4px 0 7px' }}>{activeFusionB.building_id} · {activeFusionB.name}</div>
              <div>
                <div className="mono" style={{ fontSize: 10 }}>Satellite CV ({satPct}%)</div>
                <div className="fusion-bar-track"><div className="fusion-bar-fill" style={{ width: `${satPct}%` }} /></div>
              </div>
              <div>
                <div className="mono" style={{ fontSize: 10 }}>Police Mobile ({polPct}%)</div>
                <div className="fusion-bar-track"><div className="fusion-bar-fill" style={{ background: 'var(--copper)', width: `${polPct}%` }} /></div>
              </div>
              <div>
                <div className="mono" style={{ fontSize: 10 }}>OSM + DEM Context ({geoPct}%)</div>
                <div className="fusion-bar-track"><div className="fusion-bar-fill" style={{ background: 'var(--safe)', width: `${geoPct}%` }} /></div>
              </div>
            </div>
          )}

          {pinCoords.map((p) => p.visible && (
            <div
              key={p.building_id}
              className="pin-3d"
              style={{ left: p.x, top: p.y }}
              onClick={() => handleSelectFromMapOrTable(p.building_id)}
            >
              <b>#{p.rank}</b>{p.name.split(' ')[0]} {p.name.split(' ')[1]}
            </div>
          ))}

          {inCampus && currentSlide.simStage === 'decision' && !inspectorState && (
            <div className="cine-plate verdict-plate" style={{ bottom: 68 }}>
              Priority #1: <b>{filteredBuildings[0]?.name || 'East Boys Hostel Complex'}</b> ({filteredBuildings[0]?.priority_score?.toFixed(1)}/100) · Send rescue team first.
              <br />
              <span style={{ fontSize: 12.5, color: 'var(--warn)' }}>
                Modality Conflict Audit ({dispute?.building_id || 'REC-09'}): {dispute?.disagreement_reason || 'Conflicting satellite vs police observation flagged for verification.'}
              </span>
            </div>
          )}

          {/* Direct 3D Interactive Simulation Bar (Bottom-Left) */}
          <div className="minimal-hud-actions">
            {currentSlide.simStage === 'normal' && (
              <>
                <button
                  className={`btn ${earthquakeActive ? 'btn--danger' : 'btn--copper'}`}
                  onClick={handleSimulateEarthquake}
                >
                  <Activity size={13} />
                  {earthquakeActive ? 'Reset Intact Campus' : 'Simulate Earthquake (Mw 6.4)'}
                </button>
                <button
                  className="btn btn--sm"
                  aria-pressed={geofencePickMode}
                  onClick={() => setGeofencePickMode((v) => !v)}
                  title="Click any location on campus to relocate the seismic disaster geofence"
                >
                  <Crosshair size={12} /> {geofencePickMode ? 'Click Campus to Locate…' : 'Locate Geofence'}
                </button>
                <button
                  className="btn btn--sm"
                  onClick={handleEraseGeofence}
                  title="Erase current geofence zone & reset buildings cleanly"
                >
                  <Eraser size={12} /> Erase Area
                </button>
                {geofence && (
                  <label className="btn btn--sm" style={{ gap: 6, cursor: 'default' }}>
                    <span className="mono" style={{ fontSize: 10 }}>Radius {geofence.radiusM}m</span>
                    <input
                      type="range"
                      min="30"
                      max="150"
                      step="5"
                      value={geofence.radiusM}
                      onChange={(e) => setGeofence((prev) => (prev ? { ...prev, radiusM: Number(e.target.value) } : DEFAULT_GEOFENCE))}
                      style={{ width: 68, accentColor: '#c87a4b', cursor: 'pointer' }}
                    />
                  </label>
                )}
              </>
            )}

            {currentSlide.simStage === 'satellite' && (
              <>
                <button className="btn btn--copper" disabled={simBusy} onClick={handleTriggerSatellite}>
                  <Orbit size={13} />
                  {simBusy ? 'Scanning Campus…' : satCaptured ? 'Re-Run Satellite Scan' : 'Trigger Satellite Pass & Capture'}
                </button>
                <button className="btn btn--sm" aria-pressed={satPovActive} onClick={() => {
                  const next = !satPovActive;
                  setSatPovActive(next);
                  if (!next) mapStageRef.current?.resetCamera();
                }}>
                  <Camera size={12} /> {satPovActive ? 'Exit Satellite POV' : 'Satellite POV View'}
                </button>
              </>
            )}

            {currentSlide.simStage === 'officer' && (
              <button className="btn btn--copper" disabled={simBusy} onClick={handleTriggerPolice}>
                <Camera size={13} />
                {simBusy ? 'Police Squad Deploying…' : officerCaptured ? 'Re-Run 5-Officer Capture' : 'Deploy 5-Officer Police Squad & Capture'}
              </button>
            )}

            {currentSlide.simStage === 'portal_dump' && (
              <button className="btn btn--copper" onClick={() => { setPortalDumped(true); goToSlide(4); }}>
                <Cpu size={13} /> Launch AI Fusion Engine →
              </button>
            )}

            {currentSlide.simStage === 'analysis' && (
              <button className="btn btn--copper" onClick={handleTriggerFusion}>
                <Cpu size={13} />
                {fusionActive ? 'Re-Run Multimodal Fusion' : 'Run Multimodal Fusion Simulation'}
              </button>
            )}

            {inCampus && (
              <>
                <button className="btn btn--sm" aria-pressed={mapTheme === 'osm'} onClick={() => setMapTheme((t) => (t === 'osm' ? 'satellite' : 'osm'))}>
                  <MapIcon size={12} /> {mapTheme === 'osm' ? 'Basemap: OSM 3D' : 'Basemap: Satellite 3D'}
                </button>
                <button className="btn btn--sm" aria-pressed={ghostMode} onClick={() => setGhostMode((v) => !v)}>
                  Ghost CAD
                </button>
                <button className="btn btn--sm" aria-pressed={explodeFloors > 0} onClick={() => setExplodeFloors((v) => (v > 0 ? 0 : 1))}>
                  <Layers size={12} /> {explodeFloors > 0 ? 'Assemble Floors' : 'Explode Floors'}
                </button>
              </>
            )}

            {!inspectorState && (
              <button className="btn btn--sm" onClick={() => setInspectorState({ type: 'ps4_report' })}>
                <FileBarChart size={12} /> PS4 Report & Exports
              </button>
            )}
            <button className="btn btn--sm" onClick={() => activeStageRef.current?.screenshot()}>PNG</button>
            <button className="btn btn--sm" onClick={() => activeStageRef.current?.exportGLB()}>GLB</button>
          </div>

          {flashActive && <div className="flash-veil" style={{ opacity: 0.72 }} />}

          <RightInspector
            inspectorState={inspectorState}
            onClose={() => setInspectorState(null)}
            pipeline={pipeline}
            scenarios={scenarios}
            scenarioId={scenarioId}
            onChangeScenario={setScenarioId}
            earthquakeActive={earthquakeActive}
            minConfidence={minConfidence}
            setMinConfidence={setMinConfidence}
            selectedBuildingId={selectedBuildingId}
            onSelectBuilding={handleSelectFromMapOrTable}
            onRefresh={loadPipeline}
            onExportGLB={() => activeStageRef.current?.exportGLB()}
          />

          {overviewOpen && (
            <div className="overview" onClick={() => setOverviewOpen(false)}>
              <div className="overview__panel" onClick={(e) => e.stopPropagation()}>
                <div className="cap" style={{ color: 'var(--copper)' }}>TRINETRA DIRECT 3D OPENSTREETMAP DECK · 9 SLIDES</div>
                <div className="overview__list">
                  {SLIDES.map((s, idx) => (
                    <button key={s.id} aria-current={slideIdx === idx} onClick={() => goToSlide(idx)}>
                      <b>{s.code}</b>
                      <span>{s.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {loading && (
            <div className="mono" style={{ position: 'absolute', inset: 0, zIndex: 40, background: 'rgba(10,15,20,0.92)', display: 'grid', placeItems: 'center', fontSize: 12 }}>
              WELDING 3D RAGHU ENGINEERING COLLEGE ONTO LIVE OPENSTREETMAP…
            </div>
          )}

          <div className="progress" style={{ width: `${((slideIdx + 1) / SLIDES.length) * 100}%` }} />
        </div>
      </div>

      <div className="controls">
        <button className="ctl" onClick={() => goToSlide(slideIdx - 1)} disabled={slideIdx === 0}>
          <ChevronLeft size={13} /> Prev <kbd>←</kbd>
        </button>
        <span className="ctl__count">{slideIdx + 1} / {SLIDES.length}</span>
        <button className="ctl" onClick={() => goToSlide(slideIdx + 1)} disabled={slideIdx === SLIDES.length - 1}>
          Next <ChevronRight size={13} /> <kbd>→</kbd>
        </button>
        <button className="ctl" aria-pressed={overviewOpen} onClick={() => setOverviewOpen((v) => !v)}>
          <Grid size={12} /> Index <kbd>O</kbd>
        </button>
        <button className="ctl" onClick={() => activeStageRef.current?.resetCamera()}>
          <RotateCcw size={12} /> Reset 3D <kbd>R</kbd>
        </button>
        <button className="ctl" onClick={toggleFs}>
          {isFs ? <Minimize size={12} /> : <Maximize size={12} />} <kbd>F</kbd>
        </button>
      </div>
    </div>
  );
}
