import * as THREE from 'three';
import { addSharpMesh, bevelBox } from '../cadUtils';

export const ACQ_NODES = [
  {
    id: 'satellite',
    title: 'Sentinel-1/2 & Esri Satellite Node',
    subtitle: 'Orbital Optical + SAR Acquisition',
    summary: 'Captures wide-area pre/post imagery (1.2m–10m GSD), computes structural edge delta & debris change maps across all 31 Raghu buildings.',
    details: [
      'Pre-event baseline: Esri z17 + Sentinel-2A optical reference',
      'Post-quake detection: OpenCV Laplacian edge loss + spectral shift',
      'Limitation: Dust plumes & cloud shadows can cause false-positive collapse flags (e.g. West Gate Substation).',
    ],
  },
  {
    id: 'police',
    title: 'AP Police Mobile App Node',
    subtitle: 'Ground Truth & Offline Relay (4G / SMS / Mesh)',
    summary: 'First responders at Raghu College capture GPS-tagged photos, floor damage severity, trapped-occupant counts, and verification checks.',
    details: [
      'Normal 4G: Direct photo + GPS upload to FastAPI backend',
      'SMS Fallback: Compact <120B packet (ID, Severity, GPS) when cellular data drops',
      'Wi-Fi Direct Mesh: Multi-hop store-and-forward relay across officer devices until uplink returns.',
    ],
  },
  {
    id: 'desktop',
    title: 'TRINETRA Command Desktop Workstation',
    subtitle: 'AI Multimodal Fusion & PS4 Report Engine',
    summary: 'Ingests both orbital imagery and police mobile streams, runs TF-IDF NLP + spatial fusion, detects modality conflicts, and ranks rescue priorities.',
    details: [
      'Combines Satellite CV + Police Mobile + OSM GeoJSON + DEM elevation',
      'Flags disagreements (e.g., West Gate dust plume vs Police operational confirmation)',
      'Outputs ranked response list, confidence scores, NDEM evaluation & CSV/GeoJSON/PDF exports.',
    ],
  },
];

export function buildDataAcquisitionScene(materials) {
  const root = new THREE.Group();
  root.name = 'DATA_ACQUISITION_3D';

  const grid = new THREE.GridHelper(64, 24, 0x263442, 0x131b23);
  grid.position.y = -4;
  root.add(grid);

  // Miniature Raghu Campus Relief Pad (Center-Left Ground)
  const groundPad = addSharpMesh(root, bevelBox(10, 0.5, 8, 0.08), materials.darkConcrete, {
    pos: [-8, -3.7, 2], edgeColor: 0xc87a4b, edgeOpacity: 0.35,
  });
  for (const [bx, bz, bh] of [[-9.5, 1.2, 1.2], [-7.2, 1.5, 1.5], [-6.5, 3.0, 0.9], [-9.2, 3.2, 1.1]]) {
    addSharpMesh(root, bevelBox(1.3, bh, 1.1, 0.03), materials.ivoryFacade, { pos: [bx, -3.45 + bh / 2, bz], rot: [0.06, 0.1, -0.05] });
  }

  // 1. SATELLITE NODE (High Orbit Top-Left)
  const satGroup = new THREE.Group();
  satGroup.position.set(-9, 8.5, -2);
  const satData = { pickType: 'acq_node', nodeId: 'satellite', partName: 'Orbital Satellite Node' };
  addSharpMesh(satGroup, new THREE.CylinderGeometry(0.95, 0.95, 2.4, 8), materials.brushedAlu, { userData: satData, edgeColor: 0xc87a4b, edgeOpacity: 0.55 });
  addSharpMesh(satGroup, new THREE.CylinderGeometry(0.98, 0.98, 0.45, 8), materials.copper, { pos: [0, 0.65, 0], userData: satData, edgeColor: 0xf2ede2, edgeOpacity: 0.4 });
  addSharpMesh(satGroup, bevelBox(5.4, 0.08, 1.65, 0.02), materials.solarPv, { pos: [-3.8, 0, 0], userData: satData, edgeColor: 0xc2cad2, edgeOpacity: 0.45 });
  addSharpMesh(satGroup, bevelBox(5.4, 0.08, 1.65, 0.02), materials.solarPv, { pos: [3.8, 0, 0], userData: satData, edgeColor: 0xc2cad2, edgeOpacity: 0.45 });
  addSharpMesh(satGroup, bevelBox(11.0, 0.12, 0.16, 0.02), materials.brushedAlu, { pos: [0, -0.06, 0], userData: satData });
  addSharpMesh(satGroup, new THREE.CylinderGeometry(1.15, 0.32, 0.72, 16), materials.brushedAlu, { pos: [0, -1.5, 0], userData: satData });
  // Scan cone toward campus
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(4.2, 10.5, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x6a99c2, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false })
  );
  cone.position.set(0, -6.5, 1.2);
  cone.rotation.x = 0.22;
  satGroup.add(cone);
  root.add(satGroup);

  // 2. POLICE MOBILE APP NODE (Ground Foreground-Left)
  const polGroup = new THREE.Group();
  polGroup.position.set(-3.5, -1.4, 6.5);
  const polData = { pickType: 'acq_node', nodeId: 'police', partName: 'Police Mobile App Unit' };
  // 3D Smartphone Chassis
  addSharpMesh(polGroup, bevelBox(2.2, 4.1, 0.26, 0.08), materials.steel, { rot: [-0.22, 0.35, 0], userData: polData, edgeColor: 0xf2ede2, edgeOpacity: 0.45 });
  // Glowing Viewfinder Screen
  addSharpMesh(polGroup, bevelBox(1.85, 3.3, 0.06, 0.02), materials.glass, { pos: [0.05, 0, 0.14], rot: [-0.22, 0.35, 0], userData: polData });
  // Patrol Beacon Plinth
  addSharpMesh(polGroup, new THREE.CylinderGeometry(1.4, 1.7, 0.35, 16), materials.darkConcrete, { pos: [0, -2.35, 0], userData: polData });
  addSharpMesh(polGroup, bevelBox(0.9, 0.28, 0.4, 0.04), materials.alertRed, { pos: [-0.5, -2.05, 0.4], userData: polData });
  addSharpMesh(polGroup, bevelBox(0.9, 0.28, 0.4, 0.04), materials.reactBlue, { pos: [0.5, -2.05, 0.4], userData: polData });
  root.add(polGroup);

  // 3. COMMAND DESKTOP WORKSTATION (Right)
  const deskGroup = new THREE.Group();
  deskGroup.position.set(9.5, -2.0, 0);
  const deskData = { pickType: 'acq_node', nodeId: 'desktop', partName: 'TRINETRA Command Desktop' };
  // Workstation Table
  addSharpMesh(deskGroup, bevelBox(7.2, 0.28, 4.4, 0.05), materials.darkConcrete, { pos: [0, -0.3, 0], userData: deskData });
  addSharpMesh(deskGroup, bevelBox(0.28, 1.7, 3.8, 0.03), materials.steel, { pos: [-3.2, -1.2, 0], userData: deskData });
  addSharpMesh(deskGroup, bevelBox(0.28, 1.7, 3.8, 0.03), materials.steel, { pos: [3.2, -1.2, 0], userData: deskData });
  // Dual Curved CAD Monitors
  addSharpMesh(deskGroup, bevelBox(3.6, 2.2, 0.16, 0.04), materials.steel, { pos: [-1.7, 1.25, -0.5], rot: [0, 0.2, 0], userData: deskData, edgeColor: 0xc87a4b, edgeOpacity: 0.5 });
  addSharpMesh(deskGroup, bevelBox(3.6, 2.2, 0.16, 0.04), materials.steel, { pos: [1.9, 1.25, -0.5], rot: [0, -0.2, 0], userData: deskData, edgeColor: 0xc87a4b, edgeOpacity: 0.5 });
  addSharpMesh(deskGroup, bevelBox(3.2, 1.85, 0.05, 0.01), materials.glass, { pos: [-1.68, 1.25, -0.4], rot: [0, 0.2, 0], userData: deskData });
  addSharpMesh(deskGroup, bevelBox(3.2, 1.85, 0.05, 0.01), materials.glass, { pos: [1.88, 1.25, -0.4], rot: [0, -0.2, 0], userData: deskData });
  // Tower Chassis & Keyboard
  addSharpMesh(deskGroup, bevelBox(1.1, 2.1, 2.2, 0.05), materials.brushedAlu, { pos: [2.7, 0.9, 0.9], userData: deskData });
  addSharpMesh(deskGroup, bevelBox(2.4, 0.12, 0.8, 0.02), materials.ivoryFacade, { pos: [-0.4, -0.08, 1.0], userData: deskData });
  root.add(deskGroup);

  // Curved Telemetry Transfer Splines (Satellite -> Desktop & Police Mobile -> Desktop)
  const cSat = new THREE.CatmullRomCurve3([new THREE.Vector3(-8, 8, -2), new THREE.Vector3(1, 7.5, -1.5), new THREE.Vector3(9, -0.5, -0.4)]);
  const cPol = new THREE.CatmullRomCurve3([new THREE.Vector3(-3, -0.5, 6), new THREE.Vector3(3.2, 2.0, 3.2), new THREE.Vector3(9, -0.5, 0.2)]);
  root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(cSat.getPoints(36)), new THREE.LineBasicMaterial({ color: 0x6a99c2, transparent: true, opacity: 0.7 })));
  root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(cPol.getPoints(36)), new THREE.LineBasicMaterial({ color: 0xc87a4b, transparent: true, opacity: 0.75 })));

  // Animated Data Packets
  const pktGeom = new THREE.SphereGeometry(0.22, 10, 10);
  const pktSat = new THREE.InstancedMesh(pktGeom, new THREE.MeshBasicMaterial({ color: 0x6a99c2 }), 4);
  const pktPol = new THREE.InstancedMesh(pktGeom, new THREE.MeshBasicMaterial({ color: 0xc87a4b }), 4);
  root.add(pktSat, pktPol);

  const tmpM = new THREE.Matrix4();
  const tmpV = new THREE.Vector3();
  function update(t) {
    satGroup.position.y = 8.5 + Math.sin(t * 0.9) * 0.35;
    for (let i = 0; i < 4; i++) {
      const u1 = (t * 0.32 + i * 0.25) % 1;
      cSat.getPoint(u1, tmpV); tmpM.makeTranslation(tmpV.x, tmpV.y, tmpV.z); pktSat.setMatrixAt(i, tmpM);
      const u2 = (t * 0.38 + i * 0.25) % 1;
      cPol.getPoint(u2, tmpV); tmpM.makeTranslation(tmpV.x, tmpV.y, tmpV.z); pktPol.setMatrixAt(i, tmpM);
    }
    pktSat.instanceMatrix.needsUpdate = true;
    pktPol.instanceMatrix.needsUpdate = true;
  }

  return { root, update };
}
