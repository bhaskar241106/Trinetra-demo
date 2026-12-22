import * as THREE from 'three';
import { addSharpMesh, bevelBox } from '../cadUtils';

export const TECH_STACK = [
  {
    id: 'python', name: 'Python 3.11', role: 'Core Intelligence Runtime',
    summary: 'Powers the entire geospatial, computer vision, NLP classification, and multimodal fusion backend.',
    usage: 'Runs NumPy, OpenCV, Scikit-learn, SciPy, and ReportLab pipelines with strict Pydantic validation.',
  },
  {
    id: 'react', name: 'React 18 + Vite', role: 'Interactive Presentation Engine',
    summary: 'Manages the 1280×720 stage-scaled presentation deck, zero-clutter slide state, and synchronized on-demand Inspector.',
    usage: 'Coordinates WebGL Three.js scenes, OpenLayers GIS maps, and real-time FastAPI state updates.',
  },
  {
    id: 'threejs', name: 'Three.js (WebGL)', role: 'AutoCAD/Blender-Grade 3D Engine',
    summary: 'Renders all 31 multi-floor OSM buildings of Raghu College, seismic dismantling physics, 3D pipeline, and 3D tech logos.',
    usage: 'Uses ExtrudeGeometry, EdgesGeometry CAD hairlines, RoomEnvironment studio IBL, GSAP cameras, and GLTFExporter.',
  },
  {
    id: 'openlayers', name: 'OpenLayers (ol)', role: 'Authoritative GIS Map Engine',
    summary: 'Renders Raghu College OSM GeoJSON polygons, roads, ponds, and Esri satellite tiles directly inside an interactive vector map.',
    usage: 'Bidirectionally synchronized with 3D building selection and damage severity styling.',
  },
  {
    id: 'fastapi', name: 'FastAPI', role: 'High-Speed REST & Export API',
    summary: 'Serves DEM meshes, processed satellite imagery, live police report ingestion, and instant CSV / GeoJSON / PDF exports.',
    usage: 'Enforces strict coordinate bounds, file/text sanitization, and modular stage separation.',
  },
  {
    id: 'opencv', name: 'OpenCV + NumPy', role: 'Satellite Damage Vision',
    summary: 'Executes bi-temporal pre/post structural edge loss (Laplacian) and debris spectral change detection over Esri z17 imagery.',
    usage: 'Generates aligned change heatmaps, damage polygon overlays, and per-building ROI triptychs.',
  },
  {
    id: 'sklearn', name: 'Scikit-Learn + SciPy', role: 'NLP & Evaluation Metrics',
    summary: 'Trains the TF-IDF + Logistic Regression report classifier and computes Precision, Recall, F1, IoU, and Spearman Rank ρ.',
    usage: 'Quantifies reliability honestly and withholds metrics whenever reference ground truth is absent.',
  },
];

function buildPythonLogo(group, M, ud) {
  // Interlocking dual curved serpent shapes
  const s1 = new THREE.Shape();
  s1.moveTo(-0.9, 0.2); s1.lineTo(-0.9, 1.0); s1.quadraticCurveTo(-0.9, 1.5, 0, 1.5);
  s1.quadraticCurveTo(0.9, 1.5, 0.9, 1.0); s1.lineTo(0.9, 0.1); s1.lineTo(-0.2, 0.1);
  s1.lineTo(-0.2, -0.15); s1.lineTo(-1.3, -0.15); s1.quadraticCurveTo(-1.6, -0.15, -1.6, 0.55);
  s1.quadraticCurveTo(-1.6, 1.05, -0.9, 1.05);
  const g1 = new THREE.ExtrudeGeometry(s1, { depth: 0.48, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 2 });
  g1.center();
  addSharpMesh(group, g1, M.pythonBlue, { pos: [-0.12, 0.35, 0], userData: ud, edgeColor: 0xf2ede2, edgeOpacity: 0.35 });
  addSharpMesh(group, g1.clone(), M.pythonGold, { pos: [0.12, -0.35, 0], rot: [0, 0, Math.PI], userData: ud, edgeColor: 0xf2ede2, edgeOpacity: 0.35 });
}

function buildReactLogo(group, M, ud) {
  addSharpMesh(group, new THREE.SphereGeometry(0.42, 20, 20), M.reactBlue, { userData: ud, edges: false });
  const ringGeom = new THREE.TorusGeometry(1.55, 0.09, 12, 48);
  for (const rz of [0, Math.PI / 3, -Math.PI / 3]) {
    const ring = addSharpMesh(group, ringGeom, M.reactBlue, { rot: [0, 0, rz], userData: ud, edgeOpacity: 0.15 });
    ring.scale.set(1.15, 0.45, 1.0);
  }
}

function buildThreeLogo(group, M, ud) {
  const tri = new THREE.Shape();
  tri.moveTo(0, 1.55); tri.lineTo(-1.45, -1.15); tri.lineTo(1.45, -1.15); tri.closePath();
  const gOuter = new THREE.ExtrudeGeometry(tri, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06 });
  gOuter.center();
  addSharpMesh(group, gOuter, M.ivoryFacade, { userData: ud, edgeColor: 0xc87a4b, edgeOpacity: 0.7 });
  const gInner = new THREE.OctahedronGeometry(0.75, 0);
  addSharpMesh(group, gInner, M.copper, { pos: [0, -0.1, 0.45], userData: ud, edgeColor: 0xf2ede2, edgeOpacity: 0.8 });
}

function buildOpenLayersLogo(group, M, ud) {
  addSharpMesh(group, bevelBox(2.2, 0.2, 2.2, 0.05), M.sageGreen, { pos: [0, -0.55, 0], rot: [0.3, Math.PI / 4, 0], userData: ud });
  addSharpMesh(group, bevelBox(2.2, 0.2, 2.2, 0.05), M.reactBlue, { pos: [0, 0.05, 0], rot: [0.3, Math.PI / 4, 0], userData: ud });
  addSharpMesh(group, new THREE.SphereGeometry(0.68, 20, 20), M.ivoryFacade, { pos: [0, 0.85, 0], userData: ud, edgeOpacity: 0.35 });
}

function buildFastApiLogo(group, M, ud) {
  addSharpMesh(group, new THREE.CylinderGeometry(1.45, 1.45, 0.38, 32), M.sageGreen, { rot: [Math.PI / 2, 0, 0], userData: ud });
  const bolt = new THREE.Shape();
  bolt.moveTo(0.25, 1.05); bolt.lineTo(-0.55, 0.05); bolt.lineTo(0.05, 0.05);
  bolt.lineTo(-0.25, -1.05); bolt.lineTo(0.55, -0.05); bolt.lineTo(-0.05, -0.05); bolt.closePath();
  const bg = new THREE.ExtrudeGeometry(bolt, { depth: 0.52, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04 });
  bg.center();
  addSharpMesh(group, bg, M.ivoryFacade, { pos: [0, 0, 0.05], userData: ud });
}

function buildOpenCvLogo(group, M, ud) {
  const arcG = new THREE.TorusGeometry(0.58, 0.2, 12, 32, Math.PI * 1.55);
  addSharpMesh(group, arcG, M.alertRed, { pos: [0, 0.72, 0], rot: [0, 0, -Math.PI * 0.28], userData: ud });
  addSharpMesh(group, arcG, M.sageGreen, { pos: [-0.72, -0.52, 0], rot: [0, 0, Math.PI * 0.45], userData: ud });
  addSharpMesh(group, arcG, M.pythonBlue, { pos: [0.72, -0.52, 0], rot: [0, 0, Math.PI * 1.05], userData: ud });
}

function buildSklearnLogo(group, M, ud) {
  addSharpMesh(group, new THREE.CylinderGeometry(1.3, 1.3, 0.35, 6), M.copper, { rot: [Math.PI / 2, 0, 0], userData: ud });
  for (const [nx, ny] of [[-0.6, 0.45], [0.6, 0.45], [0, -0.55]]) {
    addSharpMesh(group, new THREE.SphereGeometry(0.28, 14, 14), M.ivoryFacade, { pos: [nx, ny, 0.28], userData: ud, edges: false });
  }
}

export function buildTechLogos3DScene(materials) {
  const root = new THREE.Group();
  root.name = 'TECH_STACK_3D_LOGOS';

  const grid = new THREE.GridHelper(54, 22, 0x263442, 0x131b23);
  grid.position.y = -3.0;
  root.add(grid);

  const logoHolders = [];
  const positions = [
    [-9.6, 1.8, 0], [-3.2, 1.8, 0], [3.2, 1.8, 0], [9.6, 1.8, 0],
    [-6.4, -1.6, 2.8], [0, -1.6, 2.8], [6.4, -1.6, 2.8],
  ];

  TECH_STACK.forEach((tech, idx) => {
    const [x, y, z] = positions[idx];
    const ud = { pickType: 'tech_logo', techId: tech.id, partName: tech.name };

    // Studio Pedestal
    addSharpMesh(root, new THREE.CylinderGeometry(1.8, 2.0, 0.35, 24), materials.darkConcrete, {
      pos: [x, y - 2.15, z], userData: ud, edgeColor: 0xc87a4b, edgeOpacity: 0.4,
    });

    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    if (tech.id === 'python') buildPythonLogo(holder, materials, ud);
    else if (tech.id === 'react') buildReactLogo(holder, materials, ud);
    else if (tech.id === 'threejs') buildThreeLogo(holder, materials, ud);
    else if (tech.id === 'openlayers') buildOpenLayersLogo(holder, materials, ud);
    else if (tech.id === 'fastapi') buildFastApiLogo(holder, materials, ud);
    else if (tech.id === 'opencv') buildOpenCvLogo(holder, materials, ud);
    else buildSklearnLogo(holder, materials, ud);

    root.add(holder);
    logoHolders.push({ holder, baseY: y, phase: idx * 0.9 });
  });

  function update(t) {
    logoHolders.forEach(({ holder, baseY, phase }) => {
      holder.rotation.y = Math.sin(t * 0.65 + phase) * 0.45;
      holder.position.y = baseY + Math.sin(t * 1.1 + phase) * 0.16;
    });
  }

  return { root, update };
}
