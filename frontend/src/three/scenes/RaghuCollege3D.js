import * as THREE from 'three';
import gsap from 'gsap';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addSharpMesh, bevelBox, buildAerospaceSatellite, buildPolicePatrolSUV, buildSculptedPoliceOfficer, makeSignageTexture } from '../cadUtils';

// Architectural Maquette Scale: 1 Three.js unit = 2.5 meters
export const CAMP_H_SCALE = 1 / 2.5;
export const FLOOR_UNIT_H = 1.48;

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smoothstep01 = (v) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};

function makeSeededRand(seed = 19) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function makeDustSpriteTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(218, 206, 186, 0.85)');
  g.addColorStop(0.5, 'rgba(182, 170, 152, 0.36)');
  g.addColorStop(1, 'rgba(140, 132, 120, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function sampleDem(dem, wx, wz) {
  if (!dem) return 36.0;
  const em = wx / CAMP_H_SCALE;
  const nm = -wz / CAMP_H_SCALE;
  const u = THREE.MathUtils.clamp((em + dem.width_m / 2) / dem.width_m, 0, 0.999);
  const v = THREE.MathUtils.clamp((dem.depth_m / 2 - nm) / dem.depth_m, 0, 0.999);
  const ix = Math.floor(u * (dem.nx - 1));
  const iy = Math.floor(v * (dem.nz - 1));
  return dem.elevations_m[iy * dem.nx + ix];
}

export function elevY(elevM) {
  return (elevM - 24.0) * 0.38;
}

function getPolyMetrics(relVerts) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let longestLen = 0, longestAngle = 0, frontMid = [0, 0], frontNormal = [0, 1];
  for (let i = 0; i < relVerts.length; i++) {
    const [x, y] = relVerts[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (i < relVerts.length - 1) {
      const [nx, ny] = relVerts[i + 1];
      const dx = nx - x, dy = ny - y;
      const len = Math.hypot(dx, dy);
      if (len > longestLen) {
        longestLen = len;
        longestAngle = Math.atan2(dy, dx);
        frontMid = [(x + nx) * 0.5, (y + ny) * 0.5];
        frontNormal = [dy / (len || 1), -dx / (len || 1)];
      }
    }
  }
  return {
    spanX: maxX - minX,
    spanY: maxY - minY,
    areaApprox: (maxX - minX) * (maxY - minY),
    longestLen,
    longestAngle,
    frontMid,
    frontNormal,
  };
}

function subdividePerimeterColumns(relVerts, spacing = 3.0) {
  const cols = [];
  for (let i = 0; i < relVerts.length - 1; i++) {
    const [x0, y0] = relVerts[i];
    const [x1, y1] = relVerts[i + 1];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 0.4) continue;
    const steps = Math.max(1, Math.min(9, Math.round(len / spacing)));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      cols.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
    }
  }
  return cols.slice(0, 28);
}

function buildArchitecturalTree(materials, seedIdx) {
  const tg = new THREE.Group();
  const scale = 0.85 + (seedIdx % 4) * 0.14;
  tg.scale.setScalar(scale);

  // Main textured bark trunk + 3 forked natural limbs
  const trunkH = 2.0;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.27, trunkH, 8), materials.trunk);
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true;
  tg.add(trunk);

  const limbGeom = new THREE.CylinderGeometry(0.06, 0.11, 1.35, 6);
  const limbAngles = [
    { rx: 0.45, rz: 0.35, y: 1.85, x: 0.22, z: 0.25 },
    { rx: -0.42, rz: 0.3, y: 1.9, x: 0.2, z: -0.25 },
    { rx: 0.12, rz: -0.48, y: 1.95, x: -0.28, z: 0.05 },
  ];
  const cardGeom = new THREE.PlaneGeometry(2.6, 2.2);
  limbAngles.forEach((lb, bi) => {
    const limb = new THREE.Mesh(limbGeom, materials.trunk);
    limb.position.set(lb.x, lb.y, lb.z);
    limb.rotation.set(lb.rx, seedIdx + bi, lb.rz);
    limb.castShadow = true;
    tg.add(limb);

    // Crossed alpha-cutout botanical foliage cards (zero green plastic cones!)
    const crownX = lb.x * 2.2, crownY = 2.55 + (bi % 2) * 0.35, crownZ = lb.z * 2.2;
    for (const rotY of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
      const card = new THREE.Mesh(cardGeom, materials.leafCard);
      card.position.set(crownX, crownY, crownZ);
      card.rotation.set(0.12 * (bi - 1), rotY + seedIdx * 0.4, 0);
      card.castShadow = true;
      card.receiveShadow = true;
      tg.add(card);
    }
    const capCard = new THREE.Mesh(cardGeom, materials.leafCard);
    capCard.position.set(crownX, crownY + 0.32, crownZ);
    capCard.rotation.x = -Math.PI / 2 + 0.18;
    capCard.castShadow = true;
    tg.add(capCard);
  });
  return tg;
}

/**
 * Button-Triggered Interactive AutoCAD / Blender-Sharp 3D Raghu Engineering College
 * Built from all 31 real OSM building footprints + OSM walls + OSM cricket pitch + OSM tree rows + NH-26
 */
export function buildRaghuCollegeScene(dem, pipeline, materials, { flatMapMode = true } = {}) {
  const root = new THREE.Group();
  root.name = 'RAGHU_COLLEGE_3D';

  const rng = makeSeededRand(19);
  const wW = dem.width_m * CAMP_H_SCALE;
  const dW = dem.depth_m * CAMP_H_SCALE;
  const groundY = (wx, wz) => (flatMapMode ? 0.0 : elevY(sampleDem(dem, wx, wz)));
  const bldgGroundY = (b, wx, wz) => (flatMapMode ? 0.0 : elevY(b.elevation_m));

  let terrainMesh = null;
  let terrainSatMat = null;
  let terrainClayMat = null;

  if (flatMapMode) {
    // Transparent WebGL shadow receiver welded directly onto live 3D OpenStreetMap surface!
    const shGeom = new THREE.PlaneGeometry(wW * 1.4, dW * 1.4);
    shGeom.rotateX(-Math.PI / 2);
    const shMesh = new THREE.Mesh(shGeom, new THREE.ShadowMaterial({ opacity: 0.42 }));
    shMesh.position.y = 0.01;
    shMesh.receiveShadow = true;
    root.add(shMesh);
  } else {
    const tGeom = new THREE.PlaneGeometry(wW, dW, dem.nx - 1, dem.nz - 1);
    tGeom.rotateX(-Math.PI / 2);
    const pos = tGeom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, elevY(dem.elevations_m[i]));
    }
    tGeom.computeVertexNormals();

    const satTex = new THREE.TextureLoader().load(dem.satellite_texture_url);
    satTex.colorSpace = THREE.SRGBColorSpace;
    satTex.anisotropy = 16;

    terrainSatMat = new THREE.MeshStandardMaterial({ map: satTex, roughness: 0.9, metalness: 0.02 });
    terrainClayMat = new THREE.MeshStandardMaterial({ color: 0x1a222a, roughness: 0.86, metalness: 0.07 });
    terrainMesh = new THREE.Mesh(tGeom, terrainSatMat);
    terrainMesh.receiveShadow = true;
    root.add(terrainMesh);

    addSharpMesh(root, new THREE.BoxGeometry(wW, 4.2, dW), materials.darkConcrete, {
      pos: [0, -2.15, 0], edges: true, edgeColor: 0xc87a4b, edgeOpacity: 0.35,
    });
    const grid = new THREE.GridHelper(Math.max(wW, dW) * 1.03, 56, 0x2c3b4a, 0x141c24);
    grid.position.y = -0.05;
    root.add(grid);
  }

  // 2. Real OSM Campus Perimeter Walls + Piers (barrier=wall & college boundary)
  const wallList = pipeline?.osm_walls?.length ? pipeline.osm_walls : (pipeline?.campus_boundary_local?.length ? [{ local_pts: pipeline.campus_boundary_local }] : []);
  const pierGeom = new THREE.BoxGeometry(0.42, 1.15, 0.42);
  for (const wl of wallList) {
    const pts = wl.local_pts.map(([em, nm]) => {
      const wx = em * CAMP_H_SCALE, wz = -nm * CAMP_H_SCALE;
      return new THREE.Vector3(wx, groundY(wx, wz), wz);
    });
    for (let i = 0; i < pts.length - 1; i++) {
      const len = pts[i].distanceTo(pts[i + 1]);
      if (len < 0.25) continue;
      const seg = addSharpMesh(root, new THREE.BoxGeometry(0.24, 0.95, len), materials.sandstoneFacade, {
        pos: [
          (pts[i].x + pts[i + 1].x) * 0.5,
          (pts[i].y + pts[i + 1].y) * 0.5 + 0.47,
          (pts[i].z + pts[i + 1].z) * 0.5,
        ],
        edges: true, edgeColor: 0x3b444e, edgeOpacity: 0.22,
      });
      seg.lookAt(pts[i + 1].x, seg.position.y, pts[i + 1].z);

      const pier = new THREE.Mesh(pierGeom, materials.slabConcrete);
      pier.position.set(pts[i].x, pts[i].y + 0.58, pts[i].z);
      pier.castShadow = true;
      root.add(pier);
    }
  }

  // 3. Kotta Cheruvu & Pond — Crisp Water Specular Glaze matching OSM Contours
  for (const wb of pipeline?.osm_water || []) {
    if (!wb.is_poly || wb.local_pts.length < 3) continue;
    const sh = new THREE.Shape();
    let cx = 0, cz = 0;
    wb.local_pts.forEach(([em, nm], i) => {
      cx += em * CAMP_H_SCALE; cz -= nm * CAMP_H_SCALE;
      i === 0 ? sh.moveTo(em * CAMP_H_SCALE, nm * CAMP_H_SCALE) : sh.lineTo(em * CAMP_H_SCALE, nm * CAMP_H_SCALE);
    });
    const g = new THREE.ShapeGeometry(sh);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, materials.water);
    m.position.y = groundY(cx / wb.local_pts.length, cz / wb.local_pts.length) + 0.06;
    m.receiveShadow = true;
    root.add(m);
  }

  // 4. Stepped 3D Open-Air Amphitheatre bleachers visible beside Library
  const amphX = -44, amphZ = -58;
  const amphY = groundY(amphX, amphZ);
  const amphGroup = new THREE.Group();
  amphGroup.position.set(amphX, amphY + 0.04, amphZ);
  amphGroup.rotation.y = 0.25;
  for (let tier = 0; tier < 5; tier++) {
    const rInner = 4.2 + tier * 2.0;
    const rOuter = rInner + 1.65;
    const stepG = new THREE.CylinderGeometry(rOuter, rOuter, 0.45 + tier * 0.38, 18, 1, false, -Math.PI * 0.45, Math.PI * 0.9);
    const stepM = new THREE.Mesh(stepG, tier % 2 === 0 ? materials.slabConcrete : materials.curbstone);
    stepM.position.y = (0.45 + tier * 0.38) * 0.5;
    stepM.castShadow = true;
    stepM.receiveShadow = true;
    amphGroup.add(stepM);
  }
  root.add(amphGroup);

  // Campus Concrete Entrance Portal on NH-26 Frontage + Architectural Signage Board
  const gateSignMat = new THREE.MeshStandardMaterial({ map: makeSignageTexture('RAGHU ENGINEERING COLLEGE', 'AUTONOMOUS · DAKAMARRI · VISAKHAPATNAM'), roughness: 0.35, metalness: 0.25 });
  const mainSignMat = new THREE.MeshStandardMaterial({ map: makeSignageTexture('RAGHU ENGINEERING COLLEGE', 'MAIN ACADEMIC & ADMIN BLOCK'), roughness: 0.35, metalness: 0.3 });

  const gateX = -68, gateZ = 18;
  const gateY = groundY(gateX, gateZ);
  const gateGroup = new THREE.Group();
  gateGroup.position.set(gateX, gateY, gateZ);
  gateGroup.rotation.y = 0.28;
  addSharpMesh(gateGroup, bevelBox(1.1, 3.8, 1.4, 0.04), materials.sandstoneFacade, { pos: [-3.4, 1.9, 0] });
  addSharpMesh(gateGroup, bevelBox(1.1, 3.8, 1.4, 0.04), materials.sandstoneFacade, { pos: [3.4, 1.9, 0] });
  addSharpMesh(gateGroup, bevelBox(9.2, 0.6, 2.2, 0.05), materials.terracottaTrim, { pos: [0, 3.9, 0] });
  const gateSign = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.9, 0.14), gateSignMat);
  gateSign.position.set(0, 4.55, 0.85);
  gateSign.castShadow = true;
  gateGroup.add(gateSign);
  addSharpMesh(gateGroup, bevelBox(2.2, 2.2, 2.0, 0.04), materials.ivoryFacade, { pos: [-5.4, 1.1, 0] });
  root.add(gateGroup);

  // 6. Real OSM Tree Rows + Campus Avenue Botanical Canopy Trees (cleared strictly from buildings)
  const treeGroup = new THREE.Group();
  const occupiedCircles = (pipeline?.buildings || []).map((b) => ({
    x: b.local_x_m * CAMP_H_SCALE,
    z: -b.local_z_m * CAMP_H_SCALE,
    r: 11.5,
  }));
  const treeCoords = [];
  for (const tr of pipeline?.osm_tree_rows || []) {
    for (let i = 0; i < tr.local_pts.length - 1; i++) {
      const [e0, n0] = tr.local_pts[i];
      const [e1, n1] = tr.local_pts[i + 1];
      const x0 = e0 * CAMP_H_SCALE, z0 = -n0 * CAMP_H_SCALE;
      const x1 = e1 * CAMP_H_SCALE, z1 = -n1 * CAMP_H_SCALE;
      const d = Math.hypot(x1 - x0, z1 - z0);
      const count = Math.max(1, Math.floor(d / 6.5));
      for (let k = 0; k < count; k++) {
        const u = k / count;
        treeCoords.push([x0 + (x1 - x0) * u, z0 + (z1 - z0) * u]);
      }
    }
  }
  const manualAvenueTrees = [
    [-38, -26], [-22, -34], [-6, -32], [14, -34], [30, -28], [46, -20],
    [-46, -6], [-32, 10], [-10, 20], [18, 22], [36, 14], [52, 26],
    [-58, 24], [-36, 34], [-16, 42], [8, 44], [28, 38],
  ];
  [...treeCoords, ...manualAvenueTrees].forEach(([tx, tz], idx) => {
    if (occupiedCircles.some((c) => Math.hypot(tx - c.x, tz - c.z) < c.r)) return;
    const tMesh = buildArchitecturalTree(materials, idx);
    tMesh.position.set(tx, groundY(tx, tz), tz);
    treeGroup.add(tMesh);
  });
  root.add(treeGroup);

  // 7. Build All 31 Real OSM Architectural Buildings (Sunshades/Chajjas, Wainscots, Recessed Windows, Porticos, Pitched Workshops)
  const buildingRecords = [];
  const crackRecords = [];
  const spallPool = [];
  const prismRecords = [];

  const spallSlabG = bevelBox(2.0, 0.22, 1.45, 0.03);
  const rubbleChunkG = new THREE.DodecahedronGeometry(0.4, 0);
  const rebarRodG = new THREE.CylinderGeometry(0.035, 0.035, 1.55, 6);

  const edgeLineRedMat = new THREE.LineBasicMaterial({ color: 0xdf6b5a, transparent: true, opacity: 0.94 });
  const edgeLineAmberMat = new THREE.LineBasicMaterial({ color: 0xe0b04c, transparent: true, opacity: 0.88 });
  const edgeLineSafeMat = new THREE.LineBasicMaterial({ color: 0x78b894, transparent: true, opacity: 0.65 });
  const crackMat = new THREE.LineBasicMaterial({ color: 0x161a1f, transparent: true, opacity: 0.94 });
  const colGeom = new THREE.BoxGeometry(0.26, FLOOR_UNIT_H - 0.14, 0.26);

  for (const b of pipeline?.buildings || []) {
    if (!b.polygon_local_m || b.polygon_local_m.length < 3) continue;

    const cx = b.local_x_m * CAMP_H_SCALE;
    const cz = -b.local_z_m * CAMP_H_SCALE;
    const baseY = bldgGroundY(b, cx, cz);

    const bGroup = new THREE.Group();
    bGroup.position.set(cx, baseY, cz);
    bGroup.userData = { buildingId: b.building_id, building: b };

    const relVerts = b.polygon_local_m.map(([em, nm]) => [em * CAMP_H_SCALE - cx, nm * CAMP_H_SCALE + cz]);
    const relHoles = (b.holes_local_m || []).map((ring) =>
      ring.map(([em, nm]) => [em * CAMP_H_SCALE - cx, nm * CAMP_H_SCALE + cz])
    );
    const metrics = getPolyMetrics(relVerts);
    const colsPts = subdividePerimeterColumns(relVerts, 3.0);

    const buildScaledShape = (scaleFactor, includeHoles = true) => {
      const sh = new THREE.Shape();
      relVerts.forEach(([vx, vy], idx) => {
        const sx = vx * scaleFactor, sy = vy * scaleFactor;
        idx === 0 ? sh.moveTo(sx, sy) : sh.lineTo(sx, sy);
      });
      if (includeHoles && relHoles.length > 0) {
        relHoles.forEach((hVerts) => {
          const hp = new THREE.Path();
          const hScale = 2.0 - scaleFactor; // shrink outer -> slightly expand courtyard inner wall proportionally
          hVerts.forEach(([vx, vy], hi) => {
            const sx = vx * hScale, sy = vy * hScale;
            hi === 0 ? hp.moveTo(sx, sy) : hp.lineTo(sx, sy);
          });
          sh.holes.push(hp);
        });
      }
      return sh;
    };

    const plinthShape = buildScaledShape(1.035);
    const sunshadeShape = buildScaledShape(1.03);
    const slabShape = buildScaledShape(1.015);
    const wallShape = buildScaledShape(0.955);
    const glassRecessShape = buildScaledShape(0.935);

    // A. Concrete Foundation Podium & Plan Status Hairline
    const plinthG = new THREE.ExtrudeGeometry(plinthShape, {
      depth: 0.38, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1,
    });
    plinthG.rotateX(-Math.PI / 2);
    addSharpMesh(bGroup, plinthG, materials.darkConcrete, {
      pos: [0, 0, 0], edgeColor: 0xc87a4b, edgeOpacity: 0.3,
      userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: 0, building: b, partName: `${b.name} — RC Podium` },
    });

    const statusLinePts = relVerts.map(([vx, vy]) => new THREE.Vector3(vx * 1.07, 0.09, -vy * 1.07));
    const statusHalo = new THREE.Line(new THREE.BufferGeometry().setFromPoints(statusLinePts), edgeLineSafeMat.clone());
    statusHalo.name = `HALO_${b.building_id}`;
    bGroup.add(statusHalo);

    // Ground Floor Portico + Columns on major blocks
    if (metrics.longestLen > 4.2) {
      const pLen = Math.min(5.2, metrics.longestLen * 0.36);
      const cPosX = metrics.frontMid[0] + metrics.frontNormal[0] * 0.9;
      const cPosZ = -(metrics.frontMid[1] + metrics.frontNormal[1] * 0.9);
      addSharpMesh(bGroup, bevelBox(pLen, 0.18, 1.9, 0.02), materials.curbstone, {
        pos: [cPosX, FLOOR_UNIT_H * 0.95, cPosZ],
        rot: [0, metrics.longestAngle, 0],
        edgeOpacity: 0.35,
        userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: 0, building: b, partName: `${b.name} — Entrance Portico` },
      });
      // Portico support pillars
      for (const s of [-1, 1]) {
        const px = cPosX + Math.cos(metrics.longestAngle) * (s * pLen * 0.42);
        const pz = cPosZ - Math.sin(metrics.longestAngle) * (s * pLen * 0.42);
        addSharpMesh(bGroup, new THREE.CylinderGeometry(0.14, 0.16, FLOOR_UNIT_H * 0.95, 10), materials.ivoryFacade, {
          pos: [px, FLOOR_UNIT_H * 0.47, pz], edges: false,
        });
      }
    }

    const isWorkshop = b.name.includes('Mechanical & Civil');
    const isLibrary = b.name.includes('Library');
    const isMainBlock = b.name.includes('Main Academic');
    const facadeMat = isMainBlock ? materials.ivoryFacade : b.osm_id % 3 === 0 ? materials.sandstoneFacade : materials.ivoryFacade;
    const spandrelMat = isMainBlock ? materials.terracottaTrim : materials.sandstoneFacade;

    const floorGroups = [];
    for (let fi = 0; fi < b.floors; fi++) {
      const fGroup = new THREE.Group();
      const fy = 0.38 + fi * FLOOR_UNIT_H;
      fGroup.position.set(0, fy, 0);
      fGroup.userData = { baseY: fy, floorIndex: fi };
      const floorLabel = fi === 0 ? 'Ground Floor (GF)' : `Floor F${fi}`;

      // 1. Structural RC Floor Slab
      const slabG = new THREE.ExtrudeGeometry(slabShape, {
        depth: 0.18, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1,
      });
      slabG.rotateX(-Math.PI / 2);
      addSharpMesh(fGroup, slabG, materials.slabConcrete, {
        pos: [0, 0, 0], edgeColor: 0x222b34, edgeOpacity: 0.32,
        userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — ${floorLabel} RC Slab` },
      });

      // 2. Architectural Lower Spandrel / Masonry Wainscot Dado (eliminates uniform plastic stripes!)
      const dadoG = new THREE.ExtrudeGeometry(wallShape, { depth: 0.42, bevelEnabled: false });
      dadoG.rotateX(-Math.PI / 2);
      addSharpMesh(fGroup, dadoG, spandrelMat, {
        pos: [0, 0.18, 0], edgeColor: 0x2a333d, edgeOpacity: 0.24,
        userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — ${floorLabel} Spandrel` },
      });

      // 3. Deep Recessed Mullioned Window Curtain-Wall Core (recessed behind spandrel & chajja!)
      const glzG = new THREE.ExtrudeGeometry(glassRecessShape, { depth: FLOOR_UNIT_H * 0.50, bevelEnabled: false });
      glzG.rotateX(-Math.PI / 2);
      addSharpMesh(fGroup, glzG, materials.facadeGlassBand, {
        pos: [0, 0.60, 0], edges: true, edgeColor: 0x1e2933, edgeOpacity: 0.3,
        userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — ${floorLabel} Windows` },
      });

      // 4. Projecting Horizontal Concrete Sunshade Overhang (Chajja) above windows — casts sharp real shadows!
      const chajjaG = new THREE.ExtrudeGeometry(sunshadeShape, { depth: 0.14, bevelEnabled: false });
      chajjaG.rotateX(-Math.PI / 2);
      addSharpMesh(fGroup, chajjaG, materials.slabConcrete, {
        pos: [0, FLOOR_UNIT_H - 0.14, 0], edgeColor: 0x222b34, edgeOpacity: 0.3,
        userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — ${floorLabel} Sunshade` },
      });

      // 5. External Structural Concrete Columns / Brise-Soleil Fins (merged into 1 draw call per floor!)
      if (colsPts.length > 0) {
        const colParts = colsPts.map(([vx, vy]) => {
          const cg = colGeom.clone();
          cg.translate(vx * 0.995, FLOOR_UNIT_H * 0.52, -vy * 0.995);
          return cg;
        });
        const mergedCols = mergeGeometries(colParts, false);
        colParts.forEach((g) => g.dispose());
        if (mergedCols) {
          addSharpMesh(fGroup, mergedCols, facadeMat, {
            edges: false,
            userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — ${floorLabel} Columns` },
          });
        }
      }

      // 6. Cantilevered Walkways / Balconies & Brushed Steel Guardrails on upper academic/hostel floors
      if (fi >= 1 && metrics.longestLen > 5.0) {
        const balLen = Math.min(metrics.longestLen * 0.54, 8.6);
        const balX = metrics.frontMid[0] + metrics.frontNormal[0] * 0.44;
        const balZ = -(metrics.frontMid[1] + metrics.frontNormal[1] * 0.44);
        addSharpMesh(fGroup, bevelBox(balLen, 0.12, 0.85, 0.02), materials.curbstone, {
          pos: [balX, 0.08, balZ], rot: [0, metrics.longestAngle, 0], edgeOpacity: 0.32,
          userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — ${floorLabel} Balcony` },
        });
        const railX = metrics.frontMid[0] + metrics.frontNormal[0] * 0.82;
        const railZ = -(metrics.frontMid[1] + metrics.frontNormal[1] * 0.82);
        addSharpMesh(fGroup, new THREE.BoxGeometry(balLen, 0.06, 0.06), materials.brushedAlu, {
          pos: [railX, 0.56, railZ], rot: [0, metrics.longestAngle, 0], edges: false,
          userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — ${floorLabel} Railing` },
        });
      }

      // 7. Distinct Architectural Roof Typology on Top Floor
      if (fi === b.floors - 1) {
        const roofBaseY = FLOOR_UNIT_H;
        if (isWorkshop) {
          // Corrugated Pitched Steel Workshop Roof (proper inward apex gable)
          const pitchW = Math.min(metrics.spanX * 0.92, 10);
          const pitchD = Math.min(metrics.spanY * 0.92, 10);
          addSharpMesh(fGroup, bevelBox(pitchW, 0.16, pitchD * 0.54, 0.02), materials.roofMetal, {
            pos: [0, roofBaseY + 0.58, -pitchD * 0.24], rot: [-0.26, 0, 0],
            userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — Pitched Steel Roof` },
          });
          addSharpMesh(fGroup, bevelBox(pitchW, 0.16, pitchD * 0.54, 0.02), materials.roofMetal, {
            pos: [0, roofBaseY + 0.58, pitchD * 0.24], rot: [0.26, 0, 0],
            userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — Pitched Steel Roof` },
          });
          addSharpMesh(fGroup, bevelBox(pitchW, 0.14, 0.24, 0.02), materials.copper, {
            pos: [0, roofBaseY + 1.24, 0],
            userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — Ridge Cap` },
          });
        } else {
          // Parapet Coping Wall + Mechanical Terrace
          const parapetOuter = buildScaledShape(1.015, false);
          parapetOuter.holes.push(buildScaledShape(0.925, false));
          const parapetG = new THREE.ExtrudeGeometry(parapetOuter, { depth: 0.36, bevelEnabled: false });
          parapetG.rotateX(-Math.PI / 2);
          addSharpMesh(fGroup, parapetG, facadeMat, {
            pos: [0, roofBaseY, 0], edgeOpacity: 0.32,
            userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — Roof Parapet` },
          });
          // Brushed aluminum architectural coping flashing atop parapet
          const copingG = new THREE.ExtrudeGeometry(parapetOuter, { depth: 0.07, bevelEnabled: false });
          copingG.rotateX(-Math.PI / 2);
          addSharpMesh(fGroup, copingG, materials.brushedAlu, {
            pos: [0, roofBaseY + 0.36, 0], edgeColor: 0x1a222a, edgeOpacity: 0.45,
            userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — Aluminum Roof Coping` },
          });

          if (isLibrary) {
            addSharpMesh(fGroup, bevelBox(metrics.spanX * 0.42, 0.65, metrics.spanY * 0.36, 0.04), materials.glass, {
              pos: [0, roofBaseY + 0.35, 0], edgeColor: 0xc2cad2, edgeOpacity: 0.6,
              userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — Daylight Atrium Skylight` },
            });
          } else {
            const cX = Math.min(2.6, Math.max(1.1, metrics.spanX * 0.24));
            const cZ = Math.min(2.2, Math.max(1.0, metrics.spanY * 0.24));
            addSharpMesh(fGroup, bevelBox(cX, 1.05, cZ, 0.03), facadeMat, {
              pos: [-metrics.spanX * 0.16, roofBaseY + 0.52, -metrics.spanY * 0.12],
              userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — Stairwell Penthouse` },
            });
          }

          // Architectural Facade Nameplate on REC-20 Raghu Main Academic & Admin Block
          if (isMainBlock) {
            const signHolder = new THREE.Group();
            const sX = metrics.frontMid[0] + metrics.frontNormal[0] * 0.35;
            const sZ = -(metrics.frontMid[1] + metrics.frontNormal[1] * 0.35);
            signHolder.position.set(sX, roofBaseY + 0.72, sZ);
            signHolder.rotation.y = metrics.longestAngle;
            addSharpMesh(signHolder, bevelBox(11.4, 1.35, 0.28, 0.03), materials.steel, {
              userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: 'RAGHU ENGINEERING COLLEGE — Main Facade Sign' },
            });
            const signFace = new THREE.Mesh(new THREE.BoxGeometry(10.9, 1.15, 0.32), mainSignMat);
            signFace.userData = { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: 'RAGHU ENGINEERING COLLEGE — Main Facade Sign' };
            signHolder.add(signFace);
            fGroup.add(signHolder);
          }

          addSharpMesh(fGroup, new THREE.CylinderGeometry(0.42, 0.42, 0.85, 16), materials.darkConcrete, {
            pos: [metrics.spanX * 0.18, roofBaseY + 0.45, metrics.spanY * 0.14], edges: false,
            userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — Overhead Water Tank` },
          });
          addSharpMesh(fGroup, bevelBox(1.3, 0.55, 0.9, 0.02), materials.brushedAlu, {
            pos: [metrics.spanX * 0.14, roofBaseY + 0.3, -metrics.spanY * 0.15],
            userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — HVAC Chiller Unit` },
          });
          // Framed Multi-Strut Aluminum Solar PV Racks (1024px sharp wafer cells)
          if (metrics.areaApprox > 40) {
            for (let p = -1; p <= 1; p += 2) {
              const pvRack = new THREE.Group();
              pvRack.position.set(p * 1.55, roofBaseY + 0.44, 0.2);
              // Steel mounting struts
              for (const sx of [-0.9, 0.9]) {
                addSharpMesh(pvRack, new THREE.CylinderGeometry(0.035, 0.035, 0.55, 6), materials.steel, {
                  pos: [sx, -0.15, -0.45], edges: false,
                });
                addSharpMesh(pvRack, new THREE.CylinderGeometry(0.035, 0.035, 0.28, 6), materials.steel, {
                  pos: [sx, -0.25, 0.45], edges: false,
                });
              }
              addSharpMesh(pvRack, bevelBox(2.45, 0.07, 1.38, 0.015), materials.brushedAlu, {
                rot: [0.32, 0, 0], edgeColor: 0x1a242e, edgeOpacity: 0.55,
                userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — Aluminum Solar PV Frame` },
              });
              addSharpMesh(pvRack, new THREE.BoxGeometry(2.32, 0.09, 1.24), materials.solarPv, {
                pos: [0, 0.01, 0], rot: [0.32, 0, 0], edgeColor: 0x9eb4c8, edgeOpacity: 0.45,
                userData: { pickType: 'building_floor', buildingId: b.building_id, floorIndex: fi, building: b, partName: `${b.name} — Monocrystalline Solar Array` },
              });
              fGroup.add(pvRack);
            }
          }
        }
      }

      bGroup.add(fGroup);
      floorGroups.push(fGroup);
    }

    // TRUE MULTI-PIECE STRUCTURAL SHATTER & EXPOSED METALLIC REBAR RUIN ASSEMBLY
    const dmg = b.structural_damage_score || 0;
    const totalH = 0.38 + b.floors * FLOOR_UNIT_H;
    const shatterGroup = new THREE.Group();
    shatterGroup.visible = false;
    bGroup.add(shatterGroup);
    const shatterPieces = [];

    const rec = {
      b, bGroup, floorGroups, shatterGroup, shatterPieces,
      dmg, cx, cz, baseY, totalH, statusHalo: null,
      metrics, colsPts, facadeMat, spandrelMat, damageBuilt: false,
    };

    const buildDamageForRec = (targetRec) => {
      if (targetRec.damageBuilt) return;
      targetRec.damageBuilt = true;
      const tb = targetRec.b;
      const tdmg = targetRec.dmg;
      const isSevere = tdmg >= 0.60;
      const tMetrics = targetRec.metrics;
      const padW = Math.max(2.6, tMetrics.spanX * 0.44);
      const padD = Math.max(2.4, tMetrics.spanY * 0.44);
      const padGeom = bevelBox(padW, 0.28, padD, 0.04);
      const brokenWallGeom = bevelBox(padW * 0.88, 1.05, 0.28, 0.03);
      const brokenGlzGeom = bevelBox(padW * 0.78, 0.68, 0.12, 0.02);
      const beamGeom = bevelBox(padW * 0.96, 0.26, 0.22, 0.02);
      const colStubGeom = new THREE.BoxGeometry(0.32, 0.95, 0.32);
      const rodGeom = new THREE.CylinderGeometry(0.038, 0.038, 1.45, 7);

      const bayCount = isSevere ? Math.min(tb.floors * 2, 7) : 3;
      for (let bi = 0; bi < bayCount; bi++) {
        const quadX = (bi % 2 === 0 ? -1 : 1) * tMetrics.spanX * 0.23;
        const quadZ = (bi % 4 < 2 ? -1 : 1) * tMetrics.spanY * 0.22;
        const tierIdx = Math.floor(bi / 2);
        const startY = 0.8 + Math.min(tierIdx, tb.floors - 1) * FLOOR_UNIT_H;
        const landY = isSevere ? (0.45 + tierIdx * 0.58) : (targetRec.totalH - 1.1 + (bi % 2) * 0.35);

        const padUnit = new THREE.Group();
        addSharpMesh(padUnit, padGeom, bi % 3 === 0 ? materials.slabConcrete : materials.darkConcrete, {
          edgeColor: 0x222b34, edgeOpacity: 0.45,
          userData: { pickType: 'building_floor', buildingId: tb.building_id, floorIndex: Math.min(tierIdx, tb.floors - 1), building: tb, partName: `${tb.name} — Shattered RC Floor Pad` },
        });
        addSharpMesh(padUnit, beamGeom, materials.steel, {
          pos: [0, -0.22, 0], edgeColor: 0xc2cad2, edgeOpacity: 0.4,
          userData: { pickType: 'building_floor', buildingId: tb.building_id, floorIndex: Math.min(tierIdx, tb.floors - 1), building: tb, partName: `${tb.name} — Twisted Steel Girder` },
        });
        const padRebarParts = [];
        for (let r = 0; r < 6; r++) {
          const edgeSide = r < 3 ? 1 : -1;
          const xPos = ((r % 3) - 1.0) * (padW * 0.28);
          const rg = rodGeom.clone();
          rg.rotateX(Math.PI / 2 + (r % 2 === 0 ? 0.28 : -0.22));
          rg.rotateZ((r % 3 - 1) * 0.16);
          rg.translate(xPos, 0.04, edgeSide * (padD * 0.52 + 0.35));
          padRebarParts.push(rg);
        }
        const mergedPadRebar = mergeGeometries(padRebarParts, false);
        padRebarParts.forEach((g) => g.dispose());
        if (mergedPadRebar) {
          padUnit.add(new THREE.Mesh(mergedPadRebar, bi % 2 === 0 ? materials.rebarSteel : materials.rebarRusted));
        }

        const rxEnd = ((bi % 3) - 1) * (isSevere ? 0.44 : 0.18) + 0.22;
        const rzEnd = (bi % 2 === 0 ? 1 : -1) * (isSevere ? 0.38 : 0.16);
        padUnit.position.set(quadX, startY, quadZ);
        targetRec.shatterGroup.add(padUnit);
        targetRec.shatterPieces.push({
          obj: padUnit,
          startPos: [quadX, startY, quadZ],
          endPos: [quadX * (isSevere ? 1.18 : 1.05), landY, quadZ * (isSevere ? 1.18 : 1.05)],
          endRot: [rxEnd, (bi % 5 - 2) * 0.22, rzEnd],
          delay: bi * 0.06,
        });

        const wallPiece = new THREE.Group();
        addSharpMesh(wallPiece, brokenWallGeom, bi % 2 === 0 ? targetRec.facadeMat : targetRec.spandrelMat, {
          edgeColor: 0x222b34, edgeOpacity: 0.4,
          userData: { pickType: 'building_floor', buildingId: tb.building_id, floorIndex: 0, building: tb, partName: `${tb.name} — Torn Facade Piece` },
        });
        addSharpMesh(wallPiece, brokenGlzGeom, materials.facadeGlassBand, {
          pos: [0, 0.55, 0.04], edges: true, edgeColor: 0x9cb1c4, edgeOpacity: 0.45,
          userData: { pickType: 'building_floor', buildingId: tb.building_id, floorIndex: 0, building: tb, partName: `${tb.name} — Broken Curtain Wall` },
        });
        const wEndX = quadX * 1.48 + Math.cos(bi * 1.9) * 1.4;
        const wEndZ = quadZ * 1.48 + Math.sin(bi * 1.9) * 1.4;
        wallPiece.position.set(quadX * 1.05, startY + 0.4, quadZ * 1.05);
        targetRec.shatterGroup.add(wallPiece);
        targetRec.shatterPieces.push({
          obj: wallPiece,
          startPos: [quadX * 1.05, startY + 0.4, quadZ * 1.05],
          endPos: [wEndX, 0.45 + (bi % 3) * 0.28, wEndZ],
          endRot: [0.95 * (bi % 2 ? 1 : -1), bi * 0.7, 0.42],
          delay: 0.08 + bi * 0.05,
        });
      }

      const stubConParts = [];
      const stubRebarParts = [];
      targetRec.colsPts.slice(0, isSevere ? 10 : 5).forEach(([vx, vy], ci) => {
        const sx = vx * 0.96, sz = -vy * 0.96;
        const sg = colStubGeom.clone();
        sg.rotateX(0.18 * (ci % 2 ? 1 : -1));
        sg.rotateY(ci);
        sg.rotateZ(0.14);
        sg.translate(sx, 0.9, sz);
        stubConParts.push(sg);
        for (const [rx, rz] of [[-0.09, -0.09], [0.09, -0.09], [-0.09, 0.09], [0.09, 0.09]]) {
          const rg = rodGeom.clone();
          rg.rotateX((ci % 3 - 1) * 0.32);
          rg.rotateZ(((ci + 1) % 3 - 1) * 0.36);
          rg.translate(sx + rx, 1.8, sz + rz);
          stubRebarParts.push(rg);
        }
      });
      if (stubConParts.length) {
        const mg = mergeGeometries(stubConParts, false);
        stubConParts.forEach((g) => g.dispose());
        if (mg) addSharpMesh(targetRec.shatterGroup, mg, materials.slabConcrete, { edges: false, userData: { pickType: 'building_floor', buildingId: tb.building_id, floorIndex: 0, building: tb, partName: `${tb.name} — Sheared Columns` } });
      }
      if (stubRebarParts.length) {
        const mr = mergeGeometries(stubRebarParts, false);
        stubRebarParts.forEach((g) => g.dispose());
        if (mr) targetRec.shatterGroup.add(new THREE.Mesh(mr, materials.rebarSteel));
      }

      for (let c = 0; c < 3; c++) {
        const pts = [];
        let xRun = (c - 1) * tMetrics.spanX * 0.25;
        let yRun = targetRec.totalH * 0.92;
        const zFace = -tMetrics.frontMid[1] * 0.96 + (tMetrics.frontNormal[1] < 0 ? -0.18 : 0.18);
        while (yRun > 0.45) {
          pts.push(new THREE.Vector3(xRun, yRun, zFace));
          xRun += (rng() - 0.5) * 0.95;
          yRun -= 0.45 + rng() * 0.45;
        }
        if (pts.length >= 2) {
          const crack = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), crackMat);
          crack.visible = false;
          targetRec.bGroup.add(crack);
          crackRecords.push({ line: crack, count: pts.length });
        }
      }

      if (tdmg >= 0.55) {
        const apronR = Math.max(3.2, Math.min(tMetrics.spanX, tMetrics.spanY) * 0.55);
        for (let s = 0; s < 6; s++) {
          const ang = (s / 6) * Math.PI * 2 + (tb.osm_id % 4) * 0.4;
          const rStart = apronR * (0.45 + (s % 3) * 0.18);
          const rEnd = apronR + 0.6 + (s % 3) * 1.45;
          const startPos = [Math.cos(ang) * rStart, targetRec.totalH * (0.35 + (s % 3) * 0.24), Math.sin(ang) * rStart];
          const endPos = [Math.cos(ang) * rEnd, 0.35 + (s % 2) * 0.35, Math.sin(ang) * rEnd];
          const matCh = s % 3 === 0 ? materials.terracottaTrim : s % 3 === 1 ? materials.slabConcrete : materials.facadeGlassBand;
          const spall = addSharpMesh(targetRec.bGroup, spallSlabG, matCh, {
            pos: startPos, edgeOpacity: 0.42,
            userData: { pickType: 'building_floor', buildingId: tb.building_id, floorIndex: s % tb.floors, building: tb, partName: `${tb.name} — Fractured Bay Segment` },
          });
          spall.scale.set(0.85 + (s % 3) * 0.35, 0.9 + (s % 2) * 0.6, 0.8 + (s % 2) * 0.4);
          spall.visible = false;
          spallPool.push({ mesh: spall, startPos, endPos, rotEnd: [0.42 * (s % 2 ? 1 : -1), ang, 0.48 * (s % 3 - 1)] });
        }
        const rubbleRebarParts = [];
        for (let k = 0; k < 10; k++) {
          const ang = (k / 10) * Math.PI * 2 + (tb.osm_id % 7);
          const rEnd = apronR * 0.85 + 0.3 + (k % 5) * 0.82;
          const startPos = [Math.cos(ang) * (apronR * 0.55), 1.4 + rng() * (targetRec.totalH * 0.72), Math.sin(ang) * (apronR * 0.55)];
          const endPos = [Math.cos(ang) * rEnd, 0.24 + (k % 3) * 0.12, Math.sin(ang) * rEnd];
          const chunk = new THREE.Mesh(rubbleChunkG, k % 3 === 0 ? materials.darkConcrete : k % 3 === 1 ? materials.slabConcrete : materials.terracottaTrim);
          chunk.scale.set(0.85 + (k % 3) * 0.55, 0.55 + (k % 2) * 0.4, 0.9 + (k % 3) * 0.45);
          chunk.visible = false;
          chunk.userData = { pickType: 'building_floor', buildingId: tb.building_id, floorIndex: 0, building: tb, partName: `${tb.name} — Ruptured Concrete Rubble` };
          targetRec.bGroup.add(chunk);
          spallPool.push({ mesh: chunk, startPos, endPos, rotEnd: [k * 0.7, ang, k * 0.5] });

          const rg = rebarRodG.clone();
          rg.scale(1.15, 1.35, 1.15);
          rg.rotateX(Math.sin(ang) * 0.95);
          rg.rotateY(ang);
          rg.rotateZ(Math.cos(ang) * 0.85);
          rg.translate(endPos[0] * 0.92, 0.78, endPos[2] * 0.92);
          rubbleRebarParts.push(rg);
        }
        const mRubbleRebar = mergeGeometries(rubbleRebarParts, false);
        rubbleRebarParts.forEach((g) => g.dispose());
        if (mRubbleRebar) {
          const rm = new THREE.Mesh(mRubbleRebar, materials.rebarSteel);
          rm.visible = false;
          targetRec.shatterGroup.add(rm);
          targetRec.shatterPieces.push({ obj: rm, startPos: [0, 0, 0], endPos: [0, 0, 0], endRot: [0, 0, 0], delay: 0.25 });
        }
      }
    };

    if (dmg >= 0.38) {
      buildDamageForRec(rec);
    }

    // Translucent Architectural Priority Prism Column for Fusion & Decision
    const pColHex = dmg >= 0.65 ? 0xdf6b5a : dmg >= 0.42 ? 0xe0b04c : 0x78b894;
    const prismW = Math.max(4.0, Math.min(metrics.spanX * 0.92, 16));
    const prismD = Math.max(4.0, Math.min(metrics.spanY * 0.92, 16));
    const pMat = new THREE.MeshBasicMaterial({ color: pColHex, transparent: true, opacity: 0.62, depthWrite: false });
    const pMesh = new THREE.Mesh(new THREE.BoxGeometry(prismW, 1, prismD), pMat);
    pMesh.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(prismW, 1, prismD)),
      new THREE.LineBasicMaterial({ color: pColHex, transparent: true, opacity: 0.98 })
    ));
    pMesh.visible = false;
    pMesh.userData = { pickType: 'priority_prism', buildingId: b.building_id, floorIndex: 0, building: b, partName: `${b.name} — Priority Score Prism` };
    bGroup.add(pMesh);
    prismRecords.push({ b, mesh: pMesh, mat: pMat, maxRoofY: totalH, priorityNorm: (b.priority_score || 30) / 100 });

    const selRad = Math.max(3.6, Math.hypot(metrics.spanX, metrics.spanY) * 0.62);
    const selRing = new THREE.Mesh(
      new THREE.RingGeometry(selRad, selRad + 0.46, 64),
      new THREE.MeshBasicMaterial({ color: 0xc87a4b, transparent: true, opacity: 0.95, side: THREE.DoubleSide })
    );
    selRing.rotation.x = -Math.PI / 2;
    selRing.position.y = 0.12;
    selRing.visible = false;
    selRing.name = `SEL_${b.building_id}`;
    bGroup.add(selRing);

    root.add(bGroup);
    rec.statusHalo = statusHalo;
    rec.buildDamage = () => buildDamageForRec(rec);
    buildingRecords.push(rec);
  }

  // 8. Razor-Sharp Crystalline Concrete Nano-Shards (InstancedMesh replacing blurry points!)
  const shardCount = 420;
  const shardGeom = new THREE.OctahedronGeometry(0.24, 0);
  const shardMat = new THREE.MeshStandardMaterial({
    color: 0xd0c9bc,
    roughness: 0.78,
    metalness: 0.06,
    flatShading: true,
  });
  const nanoShards = new THREE.InstancedMesh(shardGeom, shardMat, shardCount);
  nanoShards.castShadow = true;
  const shardSeeds = [];
  for (let i = 0; i < shardCount; i++) {
    const a = rng() * Math.PI * 2;
    const rad = 2.0 + Math.pow(rng(), 0.75) * 28.0;
    const hMax = 2.5 + rng() * 14.0;
    const scl = 0.45 + rng() * 1.1;
    shardSeeds.push({ a, rad, hMax, scl, rx: rng() * 6, ry: rng() * 6 });
  }
  nanoShards.visible = false;
  root.add(nanoShards);

  const shockMat = new THREE.MeshBasicMaterial({ color: 0xdf6b5a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
  const shockRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 96), shockMat);
  shockRing.rotation.x = -Math.PI / 2;
  shockRing.position.set(16, 4.8, 28);
  shockRing.visible = false;
  root.add(shockRing);

  // 9. Orbiting Aerospace Sentinel-1/2 Satellite CAD Bus (Slide 02)
  const satUD = { pickType: 'acq_node', nodeId: 'satellite', partName: 'Sentinel-1/2 Aerospace Bus' };
  const satHolder = new THREE.Group();
  const satBus = buildAerospaceSatellite(materials, satUD, 1.45);
  satHolder.add(satBus);
  const satCone = new THREE.Mesh(
    new THREE.ConeGeometry(28, 50, 32, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x6a99c2, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
  );
  satCone.position.set(0, -28, 0);
  satHolder.add(satCone);
  const swathBeam = new THREE.Mesh(
    new THREE.BoxGeometry(115, 0.4, 1.8),
    new THREE.MeshBasicMaterial({ color: 0x6a99c2, transparent: true, opacity: 0.82 })
  );
  satHolder.add(swathBeam);
  satHolder.position.set(4, 48, 16);
  satHolder.visible = false;
  root.add(satHolder);

  // 9B. Interactive Geofence Disaster Perimeter Ring + Survey Beacons
  const activeGeofence = { cx: 12.7, cz: 26.6, radScene: 23.2, active: true };
  const geofenceGroup = new THREE.Group();
  const gfInnerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.975, 1.0, 72),
    new THREE.MeshBasicMaterial({ color: 0xdf6b5a, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false })
  );
  gfInnerRing.rotation.x = -Math.PI / 2;
  const gfOuterRing = new THREE.Mesh(
    new THREE.RingGeometry(1.03, 1.048, 72),
    new THREE.MeshBasicMaterial({ color: 0xc87a4b, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false })
  );
  gfOuterRing.rotation.x = -Math.PI / 2;
  const gfDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.975, 72),
    new THREE.MeshBasicMaterial({ color: 0xdf6b5a, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false })
  );
  gfDisc.rotation.x = -Math.PI / 2;
  geofenceGroup.add(gfDisc, gfInnerRing, gfOuterRing);

  const gfBeaconGeom = new THREE.CylinderGeometry(0.025, 0.025, 1, 8);
  const gfBeaconMat = new THREE.MeshBasicMaterial({ color: 0xdf6b5a, transparent: true, opacity: 0.85 });
  const gfBeacons = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([bx, bz]) => {
    const bm = new THREE.Mesh(gfBeaconGeom, gfBeaconMat);
    bm.position.set(bx, 0.5, bz);
    bm.scale.set(0.08, 6.0, 0.08);
    geofenceGroup.add(bm);
    return bm;
  });
  geofenceGroup.position.set(activeGeofence.cx, 0.14, activeGeofence.cz);
  geofenceGroup.scale.set(activeGeofence.radScene, 1, activeGeofence.radScene);
  root.add(geofenceGroup);

  // 10. Convoy of 2 AP Police Patrol SUVs + 5 Sculpted Khaki AP Police Officers Entering from OUTSIDE College (NH-26 -> Main Gate)
  const polUD = { pickType: 'acq_node', nodeId: 'police', partName: 'AP Police Squad (5 Officers + 2 Patrol SUVs from NH-26)' };
  const officerGroup = new THREE.Group();
  officerGroup.visible = false;
  root.add(officerGroup);

  const suv1 = buildPolicePatrolSUV(materials, polUD);
  const suv2 = buildPolicePatrolSUV(materials, polUD);
  suv1.scale.setScalar(1.38);
  suv2.scale.setScalar(1.38);
  officerGroup.add(suv1, suv2);

  function computeConvoyAnchors() {
    const gx = activeGeofence.cx;
    const gz = activeGeofence.cz;
    const gr = Math.max(8, activeGeofence.radScene);
    // Spine road exit node at [-22, 24] -> direction vector toward active Geofence center
    const dx = gx - (-22);
    const dz = gz - 24;
    const dLen = Math.hypot(dx, dz) || 1;
    const ux = dx / dLen;
    const uz = dz / dLen;
    const px = -uz;
    const pz = ux;
    const parkDist = Math.max(10, dLen - (gr + 8.5));
    const midParkX = -22 + ux * parkDist;
    const midParkZ = 24 + uz * parkDist;
    const suv1End = { x: midParkX + px * 2.4, z: midParkZ + pz * 2.4 };
    const suv2End = { x: midParkX - px * 2.8, z: midParkZ - pz * 2.8 };
    const headingYaw = Math.atan2(ux, uz);
    const offSpecs = [-0.62, -0.31, 0.0, 0.31, 0.62].map((angOff, i) => {
      const baseAng = Math.atan2(midParkZ - gz, midParkX - gx) + angOff;
      const ringR = gr * 0.72 + 1.8;
      const ex = gx + Math.cos(baseAng) * ringR;
      const ez = gz + Math.sin(baseAng) * ringR;
      return {
        start: [i < 3 ? suv1End.x + px * 1.4 : suv2End.x - px * 1.4, i < 3 ? suv1End.z + pz * 1.4 : suv2End.z - pz * 1.4],
        end: [ex, ez],
        aimYaw: Math.atan2(gx - ex, gz - ez),
      };
    });
    return { suv1End, suv2End, headingYaw, offSpecs };
  }

  const initialConvoy = computeConvoyAnchors();
  suv1.position.set(initialConvoy.suv1End.x, groundY(initialConvoy.suv1End.x, initialConvoy.suv1End.z), initialConvoy.suv1End.z);
  suv1.rotation.y = initialConvoy.headingYaw;
  suv2.position.set(initialConvoy.suv2End.x, groundY(initialConvoy.suv2End.x, initialConvoy.suv2End.z), initialConvoy.suv2End.z);
  suv2.rotation.y = initialConvoy.headingYaw;

  const squadMembers = initialConvoy.offSpecs.map((sp) => {
    const built = buildSculptedPoliceOfficer(materials, polUD);
    built.rig.scale.setScalar(1.35);
    const sy = groundY(sp.end[0], sp.end[1]);
    built.rig.position.set(sp.end[0], sy, sp.end[1]);
    built.rig.rotation.y = sp.aimYaw;
    officerGroup.add(built.rig);
    return { ...built, sp, sy };
  });

  function setGeofence(gf) {
    if (!gf || !Number.isFinite(gf.lon) || !Number.isFinite(gf.lat)) {
      activeGeofence.active = false;
      geofenceGroup.visible = false;
      return;
    }
    const M_PER_LAT = 110680.0;
    const M_PER_LON = 111320.0 * Math.cos((17.9932 * Math.PI) / 180.0);
    const em = (gf.lon - 83.4176) * M_PER_LON;
    const nm = (gf.lat - 17.9932) * M_PER_LAT;
    activeGeofence.cx = em * CAMP_H_SCALE;
    activeGeofence.cz = -nm * CAMP_H_SCALE;
    activeGeofence.radScene = Math.max(6.0, (gf.radiusM || 58) * CAMP_H_SCALE);
    activeGeofence.active = true;

    geofenceGroup.visible = true;
    geofenceGroup.position.set(activeGeofence.cx, 0.14, activeGeofence.cz);
    geofenceGroup.scale.set(activeGeofence.radScene, 1, activeGeofence.radScene);
    // Keep beacon cylinder aspect crisp even when ring radius grows
    const invS = 1 / Math.max(activeGeofence.radScene, 1);
    gfBeacons.forEach((bm) => bm.scale.set(1.6 * invS, 4.5, 1.6 * invS));

    const nextC = computeConvoyAnchors();
    suv1.position.set(nextC.suv1End.x, groundY(nextC.suv1End.x, nextC.suv1End.z), nextC.suv1End.z);
    suv1.rotation.y = nextC.headingYaw;
    suv2.position.set(nextC.suv2End.x, groundY(nextC.suv2End.x, nextC.suv2End.z), nextC.suv2End.z);
    suv2.rotation.y = nextC.headingYaw;
    squadMembers.forEach((m, idx) => {
      const sp = nextC.offSpecs[idx];
      m.sp = sp;
      m.sy = groundY(sp.end[0], sp.end[1]);
      m.rig.position.set(sp.end[0], m.sy, sp.end[1]);
      m.rig.rotation.y = sp.aimYaw;
    });
  }

  const recordById = new Map(buildingRecords.map((r) => [r.b.building_id, r]));
  const animState = { collapseP: 0, prismP: 0, satP: 0, shockP: 0, dustP: 0 };
  const tmpDummy = new THREE.Object3D();

  function syncMeshes({ explodeVal = 0, selectedId = null, filteredIds = null, showAllHelpers = true, simStage = 'normal' }) {
    const eqOn = animState.collapseP > 0.001;
    const collapseEase = smoothstep01(animState.collapseP);

    buildingRecords.forEach(({ b, bGroup, floorGroups, shatterGroup, shatterPieces, dmg, statusHalo }) => {
      const sel = bGroup.getObjectByName(`SEL_${b.building_id}`);
      if (sel) sel.visible = showAllHelpers && b.building_id === selectedId;

      const passesFilter = !filteredIds || filteredIds.has(b.building_id);
      bGroup.visible = passesFilter;

      statusHalo.visible = showAllHelpers;
      statusHalo.material = !eqOn
        ? edgeLineSafeMat
        : dmg >= 0.65 ? edgeLineRedMat
        : dmg >= 0.38 ? edgeLineAmberMat
        : edgeLineSafeMat;

      const dirAngle = ((b.osm_id % 11) / 11) * Math.PI * 2;
      const dirX = Math.cos(dirAngle);
      const dirZ = Math.sin(dirAngle);
      const isSevere = dmg >= 0.60;
      const isModerate = dmg >= 0.38 && dmg < 0.60;
      const shatteredNow = eqOn && explodeVal === 0 && collapseEase >= 0.24 && (isSevere || isModerate);

      shatterGroup.visible = shatteredNow;
      if (shatteredNow) {
        const dropP = clamp01((collapseEase - 0.24) / 0.76);
        shatterPieces.forEach((sp) => {
          const p = smoothstep01(clamp01((dropP - sp.delay * 0.45) / 0.65));
          const pG = p * p;
          sp.obj.position.set(
            sp.startPos[0] + (sp.endPos[0] - sp.startPos[0]) * p,
            sp.startPos[1] + (sp.endPos[1] - sp.startPos[1]) * pG,
            sp.startPos[2] + (sp.endPos[2] - sp.startPos[2]) * p
          );
          sp.obj.rotation.set(sp.endRot[0] * p, sp.endRot[1] * p, sp.endRot[2] * p);
        });
      }

      floorGroups.forEach((fg, fi) => {
        const expOffset = fi * explodeVal * 2.25;
        if (shatteredNow && isSevere) {
          // Ground floor shell compresses & tilts partially while upper bays shatter completely into broken pads & rebar!
          fg.visible = fi === 0;
          fg.position.set(dirX * 0.25, 0.2, dirZ * 0.25);
          fg.rotation.set(dirZ * 0.09, 0, -dirX * 0.09);
          return;
        }
        if (shatteredNow && isModerate && fi === floorGroups.length - 1) {
          // Moderate: top floor roof parapet shears/spalls into broken corner pads while lower floors hold!
          fg.visible = false;
          return;
        }
        fg.visible = true;
        if (!eqOn) {
          fg.position.set(0, fg.userData.baseY + expOffset, 0);
          fg.rotation.set(0, 0, 0);
        } else if (isSevere) {
          const preEase = clamp01(collapseEase / 0.24);
          fg.position.set(dirX * preEase * 0.45 * fi, fg.userData.baseY - preEase * fi * 0.22 + expOffset, dirZ * preEase * 0.45 * fi);
          fg.rotation.set(dirZ * preEase * 0.06, 0, -dirX * preEase * 0.06);
        } else if (isModerate) {
          const targetY = Math.max(0.28, fg.userData.baseY - fi * 0.14 + expOffset);
          const yNow = fg.userData.baseY + expOffset + (targetY - (fg.userData.baseY + expOffset)) * collapseEase;
          fg.position.set(dirX * fi * 0.14 * collapseEase, yNow, dirZ * fi * 0.14 * collapseEase);
          fg.rotation.set(dirZ * 0.025 * fi * collapseEase, 0, -dirX * 0.025 * fi * collapseEase);
        } else {
          fg.position.set(0, fg.userData.baseY + expOffset, 0);
          fg.rotation.set(0, 0, 0);
        }
      });
    });

    crackRecords.forEach(({ line, count }) => {
      line.visible = eqOn;
      line.geometry.setDrawRange(0, Math.floor(collapseEase * count));
    });

    spallPool.forEach(({ mesh, startPos, endPos, rotEnd, fixedPos }) => {
      if (!eqOn) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      if (fixedPos) return;
      const pGrav = collapseEase * collapseEase;
      mesh.position.set(
        startPos[0] + (endPos[0] - startPos[0]) * collapseEase,
        startPos[1] + (endPos[1] - startPos[1]) * pGrav,
        startPos[2] + (endPos[2] - startPos[2]) * collapseEase
      );
      mesh.rotation.set(rotEnd[0] * collapseEase, rotEnd[1] * collapseEase, rotEnd[2] * collapseEase);
    });

    // Crisp Faceted Nano-Shards & Shockwave during Earthquake
    nanoShards.visible = showAllHelpers && animState.dustP > 0.01 && animState.dustP < 0.99;
    if (nanoShards.visible) {
      const dp = animState.dustP;
      const arc = Math.sin(dp * Math.PI);
      for (let i = 0; i < shardCount; i++) {
        const s = shardSeeds[i];
        const r = s.rad * (0.25 + dp * 1.15);
        tmpDummy.position.set(22 + Math.cos(s.a) * r, 4.8 + s.hMax * arc, 32 + Math.sin(s.a) * r);
        tmpDummy.rotation.set(s.rx + dp * 4.0, s.ry + dp * 3.0, s.a);
        tmpDummy.scale.setScalar(s.scl * (1 - dp * 0.45));
        tmpDummy.updateMatrix();
        nanoShards.setMatrixAt(i, tmpDummy.matrix);
      }
      nanoShards.instanceMatrix.needsUpdate = true;
    }

    shockRing.visible = showAllHelpers && animState.shockP > 0.01 && animState.shockP < 0.99;
    if (shockRing.visible) {
      shockRing.scale.setScalar(8 + animState.shockP * 86);
      shockMat.opacity = (1 - animState.shockP) * 0.85;
    }

    satHolder.visible = showAllHelpers && simStage === 'satellite';
    officerGroup.visible = showAllHelpers && simStage === 'officer';

    const showPrisms = showAllHelpers && (simStage === 'analysis' || simStage === 'decision');
    prismRecords.forEach(({ b, mesh, mat, maxRoofY, priorityNorm }) => {
      if (!showPrisms || b.priority_rank > 8 || (filteredIds && !filteredIds.has(b.building_id))) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      const pEase = Math.max(0.18, smoothstep01(animState.prismP));
      const hNow = Math.max(maxRoofY + 6.0, 12.0 + priorityNorm * 32.0) * pEase;
      mesh.scale.y = hNow;
      mesh.position.y = hNow * 0.5;
      mat.opacity = simStage === 'decision' ? (b.priority_rank === 1 ? 0.72 : 0.24) : 0.62;
    });
  }

  function updateSatelliteOrbit(elapsedSec) {
    if (!satHolder.visible) return;
    const t = elapsedSec * 0.42;
    const sx = Math.cos(t) * 32;
    const sz = 16 + Math.sin(t) * 24;
    const sy = 48 + Math.sin(elapsedSec * 0.8) * 2.2;
    satHolder.position.set(sx, sy, sz);
    // Point solar arrays tangent along orbit
    satHolder.rotation.y = -t + Math.PI / 2;
    swathBeam.position.set(0, -44, Math.sin(elapsedSec * 2.8) * 26);
  }

  function getSatelliteCameraPose(povMode) {
    const sx = satHolder.position.x, sy = satHolder.position.y, sz = satHolder.position.z;
    if (povMode) {
      // Directly from Satellite Optical / SAR Gimbal looking downward over Raghu University
      return {
        pos: [sx, sy - 4.2, sz],
        target: [sx * 0.35 + 4, 4.0, sz * 0.35 + 10],
      };
    }
    return {
      pos: [sx + 34, sy + 12, sz + 36],
      target: [sx * 0.65, sy - 14, sz * 0.65],
    };
  }

  function triggerEarthquakeSimulation(onSyncNeeded) {
    gsap.killTweensOf(animState);
    gsap.to(animState, { collapseP: 1, duration: 2.2, ease: 'power3.inOut', onUpdate: onSyncNeeded });
    gsap.fromTo(animState, { dustP: 0 }, { dustP: 1, duration: 2.6, ease: 'power1.out', onUpdate: onSyncNeeded });
    gsap.fromTo(animState, { shockP: 0 }, { shockP: 1, duration: 2.2, ease: 'power2.out', onUpdate: onSyncNeeded });
    const tl = gsap.timeline();
    tl.to(root.position, { x: -1.4, z: 1.0, duration: 0.08 })
      .to(root.position, { x: 1.2, z: -0.9, duration: 0.08 })
      .to(root.position, { x: -0.8, z: 0.6, duration: 0.09 })
      .to(root.position, { x: 0.4, z: -0.35, duration: 0.1 })
      .to(root.position, { x: 0, z: 0, duration: 0.25 });
  }

  function resetEarthquakeSimulation(onSyncNeeded) {
    gsap.killTweensOf(animState);
    gsap.to(animState, { collapseP: 0, dustP: 0, shockP: 0, duration: 0.9, ease: 'power2.out', onUpdate: onSyncNeeded });
  }

  function triggerSatelliteSweep(onSyncNeeded, onComplete) {
    gsap.fromTo(animState, { satP: 0 }, { satP: 1, duration: 1.45, ease: 'power1.inOut', onUpdate: onSyncNeeded, onComplete });
  }

  function triggerOfficerAim(onUpdateTick, onComplete) {
    // Convoy of 2 AP Police Patrol SUVs arrives from OUTSIDE college walls (NH-26 External Highway),
    // turns through RAGHU ENGINEERING COLLEGE Main Entrance Gate (-68, 18), cruises along spine road,
    // stages cleanly outside active Geofence Zone, and deploys 5 Khaki Police Officers on foot!
    const anchors = computeConvoyAnchors();
    const walkState = { step: 0 };
    const tl = gsap.timeline({ onUpdate: onUpdateTick, onComplete });

    // Waypoints: NH-26 Outside Highway -> Gate Turnoff -> Entrance Portal -> Campus Spine -> Geofence Staging
    const route1 = [
      [-156, -4],
      [-116, 12],
      [-68, 17],
      [-21, 22],
      [anchors.suv1End.x, anchors.suv1End.z],
    ];
    const route2 = [
      [-165, -13],
      [-124, 10],
      [-74, 19],
      [-24, 26],
      [anchors.suv2End.x, anchors.suv2End.z],
    ];

    const animateVehicle = (veh, pts, finalYaw, startT) => {
      veh.position.set(pts[0][0], groundY(pts[0][0], pts[0][1]), pts[0][1]);
      veh.rotation.y = Math.atan2(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
      let tAcc = startT;
      for (let i = 1; i < pts.length; i++) {
        const segDur = i === 1 ? 0.42 : i === 2 ? 0.36 : 0.35;
        const yaw = i === pts.length - 1 ? finalYaw : Math.atan2(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        tl.to(veh.position, {
          x: pts[i][0],
          y: groundY(pts[i][0], pts[i][1]),
          z: pts[i][1],
          duration: segDur,
          ease: 'none',
        }, tAcc);
        tl.to(veh.rotation, { y: yaw, duration: 0.16, ease: 'power1.out' }, tAcc);
        tAcc += segDur;
      }
      return tAcc;
    };

    const tEnd1 = animateVehicle(suv1, route1, anchors.headingYaw, 0);
    const tEnd2 = animateVehicle(suv2, route2, anchors.headingYaw, 0.08);
    const disembarkT = Math.max(tEnd1, tEnd2) - 0.1;

    squadMembers.forEach((m, idx) => {
      const sp = anchors.offSpecs[idx];
      m.sp = sp;
      m.sy = groundY(sp.end[0], sp.end[1]);
      const sy0 = groundY(sp.start[0], sp.start[1]);
      m.rig.position.set(sp.start[0], sy0, sp.start[1]);
      m.rig.visible = false;
      tl.set(m.rig, { visible: true }, disembarkT);
      m.rig.rotation.y = Math.atan2(sp.end[0] - sp.start[0], sp.end[1] - sp.start[1]);
      tl.to(m.rig.position, { x: sp.end[0], y: m.sy, z: sp.end[1], duration: 0.95, ease: 'none' }, disembarkT + idx * 0.05);
      tl.to(m.rig.rotation, { y: sp.aimYaw, duration: 0.25, ease: 'power2.out' }, disembarkT + 0.95 + idx * 0.05);
    });

    tl.to(walkState, {
      step: 1,
      duration: 1.05,
      ease: 'none',
      onUpdate: () => {
        squadMembers.forEach(({ legL, legR, armL }, idx) => {
          const swing = Math.sin(walkState.step * Math.PI * 6 + idx * 0.9) * 0.48;
          legL.rotation.x = swing;
          legR.rotation.x = -swing;
          armL.rotation.x = -swing * 0.85;
        });
      },
      onComplete: () => {
        squadMembers.forEach(({ legL, legR, armL }) => {
          legL.rotation.x = 0;
          legR.rotation.x = 0;
          armL.rotation.x = 0;
        });
      },
    }, disembarkT);
  }

  function triggerFusionPrisms(onSyncNeeded) {
    gsap.fromTo(animState, { prismP: 0.05 }, { prismP: 1.0, duration: 1.35, ease: 'power2.out', onUpdate: onSyncNeeded });
  }

  function setInstantCollapse(active) {
    animState.collapseP = active ? 1 : 0;
    animState.dustP = 0;
    animState.shockP = 0;
  }

  function setInstantPrisms(active) {
    animState.prismP = active ? 1 : 0;
  }

  function getBuildingPinAnchor(bId) {
    const rec = recordById.get(bId);
    if (!rec) return null;
    const priorityNorm = (rec.b.priority_score || 30) / 100;
    const hNow = animState.prismP > 0.1
      ? Math.max(rec.totalH + 6.0, 12.0 + priorityNorm * 32.0) * smoothstep01(animState.prismP)
      : rec.totalH + 2.2;
    return new THREE.Vector3(rec.cx, rec.baseY + hNow + 2.5, rec.cz);
  }

  function setMapDrape(satOn) {
    if (terrainMesh) terrainMesh.material = satOn ? terrainSatMat : terrainClayMat;
  }

  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x0e1821, transparent: true, opacity: 0.45, depthWrite: false });
  function setGhostMode(on) {
    if (terrainMesh) terrainMesh.material = on ? terrainClayMat : terrainSatMat;
    buildingRecords.forEach(({ bGroup }) => {
      bGroup.traverse((ch) => {
        if (ch.isMesh && !ch.name.startsWith('SEL_') && ch.userData?.pickType === 'building_floor') {
          if (on) {
            if (!ch.userData._origMat) ch.userData._origMat = ch.material;
            ch.material = ghostMat;
          } else if (ch.userData._origMat) {
            ch.material = ch.userData._origMat;
          }
        }
        if (ch.isLineSegments && ch.material) {
          if (on) {
            if (ch.userData._origOp === undefined) {
              ch.userData._origOp = ch.material.opacity;
              ch.userData._origCol = ch.material.color.getHex();
            }
            ch.material.color.setHex(0xc87a4b);
            ch.material.opacity = 0.85;
          } else if (ch.userData._origOp !== undefined) {
            ch.material.color.setHex(ch.userData._origCol);
            ch.material.opacity = ch.userData._origOp;
          }
        }
      });
    });
  }

  function updateFromPipeline(nextPipeline) {
    if (!nextPipeline?.buildings) return;
    const byId = new Map(nextPipeline.buildings.map((nb) => [nb.building_id, nb]));
    buildingRecords.forEach((rec) => {
      const nb = byId.get(rec.b.building_id);
      if (!nb) return;
      rec.b = nb;
      rec.dmg = nb.structural_damage_score || 0;
      rec.bGroup.userData.building = nb;
      if (rec.dmg >= 0.38 && !rec.damageBuilt) {
        rec.buildDamage?.();
      }
    });
    prismRecords.forEach((pr) => {
      const nb = byId.get(pr.b.building_id);
      if (!nb) return;
      pr.b = nb;
      pr.priorityNorm = (nb.priority_score || 30) / 100;
      const dmg = nb.structural_damage_score || 0;
      const pColHex = dmg >= 0.65 ? 0xdf6b5a : dmg >= 0.42 ? 0xe0b04c : 0x78b894;
      pr.mat.color.setHex(pColHex);
    });
  }

  return {
    root, buildingRecords, syncMeshes, updateSatelliteOrbit, getSatelliteCameraPose,
    getBuildingPinAnchor, setMapDrape, setGhostMode, setGeofence, updateFromPipeline,
    triggerEarthquakeSimulation, resetEarthquakeSimulation,
    triggerSatelliteSweep, triggerOfficerAim, triggerFusionPrisms,
    setInstantCollapse, setInstantPrisms,
  };
}
