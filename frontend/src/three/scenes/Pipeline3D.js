import * as THREE from 'three';
import { addSharpMesh, bevelBox } from '../cadUtils';

export const PIPELINE_STAGES = [
  {
    id: 'ingest', step: '01', name: 'Multimodal Ingestion',
    summary: 'Validates Esri/Sentinel rasters, 31 OSM GeoJSON building polygons, Copernicus DEM, and Police Mobile App dispatches (4G / SMS / Mesh).',
    specs: ['Schema: Pydantic v2 strict bounds', 'Spatial Ref: EPSG:4326 → Local Metric', 'Security: Text sanitization & GPS radius check'],
  },
  {
    id: 'preproc', step: '02', name: 'Spatial & Raster Preprocessing',
    summary: 'Gaussian radiometric smoothing, co-registration of pre/post imagery to DEM footprints, and duplicate/ambiguous report isolation.',
    specs: ['Raster: 1024×840 @ 1.19 m/px GSD', 'NLP Cleaning: Token normalization', 'Ambiguity: Un-geocoded tips flagged separately'],
  },
  {
    id: 'models', step: '03', name: 'OpenCV & Scikit-Learn Inference',
    summary: 'Computes pixel-wise Laplacian structural edge loss + debris spectral delta alongside TF-IDF + Logistic Regression report classification.',
    specs: ['CV: Bi-temporal change + Laplacian', 'NLP: TF-IDF (1,2)-gram + LogisticRegression', 'Output: Per-building ROI & severity [0..1]'],
  },
  {
    id: 'fusion', step: '04', name: 'Evidence Fusion Engine',
    summary: 'Combines Satellite CV, Police Mobile reports, and Geospatial/DEM context onto shared building IDs with transparent modality share percentages.',
    specs: ['Per-floor telemetry: GF..F3 drift & cracks', 'Tracks contribution to Priority Ranking', 'Zero hidden black-box weighting'],
  },
  {
    id: 'conflict', step: '05', name: 'Disagreement & Confidence Audit',
    summary: 'Detects polarity conflicts (e.g. Satellite dust plume vs Police operational confirmation), applies confidence penalty, and flags human review.',
    specs: ['Urgency ≠ Confidence (tracked separately)', 'Conflicting records preserved side-by-side', 'Flags West Gate & 33kV Substation'],
  },
  {
    id: 'eval', step: '06', name: 'Prioritisation, NDEM Eval & Export',
    summary: 'Ranks buildings (Damage 35%, Occupants 30%, Criticality 20%, Access 15%), computes Precision/Recall/F1/IoU, and exports CSV/GeoJSON/PDF.',
    specs: ['Metrics: Precision, Recall, F1, IoU, Spearman ρ', 'Honest withholding on unlabelled scenarios', 'Formats: CSV, GeoJSON, PDF, GLB, PNG'],
  },
];

export function buildPipeline3DScene(materials) {
  const root = new THREE.Group();
  root.name = 'AUTOCAD_PIPELINE_3D';

  const grid = new THREE.GridHelper(60, 24, 0x263442, 0x131b23);
  grid.position.y = -2.4;
  root.add(grid);

  // Twin Machined Structural Spine Rails
  addSharpMesh(root, bevelBox(30, 0.32, 0.45, 0.04), materials.steel, { pos: [0, -1.6, -1.4], edgeColor: 0xc87a4b, edgeOpacity: 0.4 });
  addSharpMesh(root, bevelBox(30, 0.32, 0.45, 0.04), materials.steel, { pos: [0, -1.6, 1.4], edgeColor: 0xc87a4b, edgeOpacity: 0.4 });

  const rotors = [];
  const curvePts = [];

  PIPELINE_STAGES.forEach((st, idx) => {
    const x = -12.5 + idx * 5.0;
    const ud = { pickType: 'pipeline_stage', stageId: st.id, partName: `${st.step} ${st.name}` };
    curvePts.push(new THREE.Vector3(x, 0.6, 0));

    // Machined Pedestal
    addSharpMesh(root, bevelBox(3.4, 0.7, 3.6, 0.06), materials.darkConcrete, { pos: [x, -1.2, 0], userData: ud, edgeColor: 0xf2ede2, edgeOpacity: 0.35 });
    // Precision Housing Frame
    addSharpMesh(root, bevelBox(2.8, 2.8, 2.8, 0.08), materials.steel, { pos: [x, 0.6, 0], userData: ud, edgeColor: 0xc87a4b, edgeOpacity: 0.45 });
    // Glass Viewing Aperture
    addSharpMesh(root, bevelBox(2.1, 1.8, 2.9, 0.02), materials.glass, { pos: [x, 0.6, 0], userData: ud });
    // Rotating Internal Machined Core (Gear / Octagonal Rotor)
    const rotor = addSharpMesh(root, new THREE.CylinderGeometry(0.78, 0.78, 1.4, 6), idx === 4 ? materials.warnAmber : materials.copper, {
      pos: [x, 0.6, 0], rot: [Math.PI / 2, 0, 0], userData: ud, edgeColor: 0xf2ede2, edgeOpacity: 0.6,
    });
    rotors.push(rotor);

    // Inter-stage Conduit Pipe
    if (idx < PIPELINE_STAGES.length - 1) {
      addSharpMesh(root, new THREE.CylinderGeometry(0.24, 0.24, 2.2, 12), materials.brushedAlu, {
        pos: [x + 2.5, 0.6, 0], rot: [0, 0, Math.PI / 2], userData: ud,
      });
    }
  });

  const pipeCurve = new THREE.CatmullRomCurve3(curvePts);
  const tokens = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: 0.2, metalness: 0.8 }), 6);
  root.add(tokens);

  const tmpM = new THREE.Matrix4();
  const tmpV = new THREE.Vector3();
  function update(t) {
    rotors.forEach((r, i) => { r.rotation.z = t * (0.6 + i * 0.12); });
    for (let k = 0; k < 6; k++) {
      const u = (t * 0.16 + k / 6) % 1;
      pipeCurve.getPoint(u, tmpV);
      tmpM.makeTranslation(tmpV.x, tmpV.y, tmpV.z);
      tokens.setMatrixAt(k, tmpM);
    }
    tokens.instanceMatrix.needsUpdate = true;
  }

  return { root, update };
}
