import * as THREE from 'three';

const edgeMatCache = new Map();
function getSharedEdgeMat(color, opacity) {
  const key = `${color}_${opacity}`;
  let mat = edgeMatCache.get(key);
  if (!mat) {
    mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    edgeMatCache.set(key, mat);
  }
  return mat;
}

export function addSharpMesh(
  parent,
  geometry,
  material,
  {
    pos = [0, 0, 0],
    rot = [0, 0, 0],
    edges = true,
    edgeColor = 0x222b34,
    edgeOpacity = 0.24,
    edgeThreshold = 22,
    userData = {},
  } = {}
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = { ...userData, basePos: [...pos], baseRot: [...rot] };

  if (edges) {
    const eg = new THREE.EdgesGeometry(geometry, edgeThreshold);
    const lines = new THREE.LineSegments(eg, getSharedEdgeMat(edgeColor, edgeOpacity));
    lines.userData = { ...userData, isEdge: true };
    mesh.add(lines);
  }
  parent.add(mesh);
  return mesh;
}

export function bevelBox(w, h, d, bevel = 0.04) {
  const s = new THREE.Shape();
  const hw = Math.max(0.02, w / 2 - bevel);
  const hd = Math.max(0.02, d / 2 - bevel);
  s.moveTo(-hw, -hd);
  s.lineTo(hw, -hd);
  s.lineTo(hw, hd);
  s.lineTo(-hw, hd);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.02, h - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  g.center();
  g.rotateX(Math.PI / 2);
  return g;
}

function makeConcreteTexture(baseHex = '#cdc6b8', panelHex = '#b3ab9b') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = panelHex;
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(35,40,48,0.16)';
  for (let x = 16; x < 256; x += 64) {
    for (let y = 16; y < 256; y += 64) {
      ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 32, y + 32, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (let i = 0; i < 1600; i++) {
    const gx = (i * 73) % 256;
    const gy = (i * 137) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(15,20,25,0.04)';
    ctx.fillRect(gx, gy, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

function makeFacadeWindowTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b2630';
  ctx.fillRect(0, 0, 1024, 256);

  const bays = 10;
  const bayW = 1024 / bays;
  for (let i = 0; i < bays; i++) {
    const bx = i * bayW + 8;
    const bw = bayW - 16;
    const grad = ctx.createLinearGradient(bx, 18, bx, 238);
    grad.addColorStop(0, i % 3 === 0 ? '#4e6f86' : '#355064');
    grad.addColorStop(0.55, '#223848');
    grad.addColorStop(1, '#162531');
    ctx.fillStyle = grad;
    ctx.fillRect(bx, 18, bw, 220);

    ctx.fillStyle = 'rgba(220, 232, 240, 0.2)';
    ctx.fillRect(bx, 112, bw, 4);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(bx + 4, 22, bw * 0.32, 72);

    // Dual-stage brushed aluminum mullions
    ctx.fillStyle = '#7f8f9e';
    ctx.fillRect(i * bayW, 0, 7, 256);
    ctx.fillStyle = '#4f5d6b';
    ctx.fillRect(i * bayW + bw * 0.5 + 8, 18, 3, 220);
  }
  ctx.fillStyle = '#53616e';
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillRect(0, 242, 1024, 14);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

function makeSolarCellTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d7dde3';
  ctx.fillRect(0, 0, 1024, 1024);

  // 8x16 crisp monocrystalline notched silicon wafers
  const cols = 8, rows = 16;
  const cw = 1024 / cols, ch = 1024 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw + 3, y = r * ch + 2;
      const w = cw - 6, h = ch - 4, k = 8;
      ctx.fillStyle = (r + col) % 2 === 0 ? '#0d1b2d' : '#102136';
      ctx.beginPath();
      ctx.moveTo(x + k, y); ctx.lineTo(x + w - k, y);
      ctx.lineTo(x + w, y + k); ctx.lineTo(x + w, y + h - k);
      ctx.lineTo(x + w - k, y + h); ctx.lineTo(x + k, y + h);
      ctx.lineTo(x, y + h - k); ctx.lineTo(x, y + k);
      ctx.closePath();
      ctx.fill();

      // Twin crisp silver busbars + fine metallic fingers
      ctx.fillStyle = 'rgba(205, 222, 238, 0.72)';
      ctx.fillRect(x + w * 0.28, y + 2, 2, h - 4);
      ctx.fillRect(x + w * 0.72, y + 2, 2, h - 4);
      ctx.fillStyle = 'rgba(170, 195, 218, 0.25)';
      for (let fy = y + 8; fy < y + h - 4; fy += 8) {
        ctx.fillRect(x + 4, fy, w - 8, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

function makeKaptonFoilTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#b9893d';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = (i * 53) % 256;
    const y = (i * 97) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(245,215,140,0.22)' : 'rgba(92,58,18,0.24)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 14, y + (i % 9) - 4);
    ctx.lineTo(x + 6, y + 12);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCorrugatedRoofTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4e5861';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 14) {
    ctx.fillStyle = '#68737e';
    ctx.fillRect(x, 0, 5, 256);
    ctx.fillStyle = '#363e46';
    ctx.fillRect(x + 5, 0, 4, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(4, 4);
  return tex;
}

function makeAsphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b2128';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8000; i++) {
    const x = (i * 59) % 512;
    const y = (i * 97) % 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(8, 8);
  tex.anisotropy = 16;
  return tex;
}

function makeGrassTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3c5434';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16000; i++) {
    const x = (i * 71) % 512;
    const y = (i * 113) % 512;
    const h = 4 + (i % 5);
    ctx.fillStyle = i % 4 === 0 ? '#4f6b41' : i % 4 === 1 ? '#2c3f26' : '#5f784a';
    ctx.fillRect(x, y, 1.5, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(14, 14);
  tex.anisotropy = 16;
  return tex;
}

function makeSandGravelTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8b775c';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const x = (i * 83) % 512;
    const y = (i * 149) % 512;
    const sz = 1 + (i % 3);
    ctx.fillStyle = i % 5 === 0 ? '#ad9a7d' : i % 5 === 1 ? '#645441' : i % 5 === 2 ? '#987d5b' : '#736552';
    ctx.fillRect(x, y, sz, sz);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(18, 18);
  tex.anisotropy = 16;
  return tex;
}

function makePaverTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6d6962';
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 32) {
    const off = (y / 32) % 2 === 0 ? 0 : 16;
    for (let x = -16; x < 512; x += 32) {
      ctx.fillStyle = ((x + y) / 32) % 3 === 0 ? '#8c7e70' : '#78736c';
      ctx.fillRect(x + off + 2, y + 2, 28, 28);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(10, 10);
  tex.anisotropy = 16;
  return tex;
}

function makeBarkTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4a3c30';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? '#33281f' : '#5e4e3f';
    ctx.fillRect(x, 0, 3, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLeafClusterTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  let s = 31;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const greens = ['#334e2c', '#415f35', '#51713f', '#283f22', '#627d46'];
  for (let i = 0; i < 420; i++) {
    const a = rnd() * Math.PI * 2;
    const rad = Math.sqrt(rnd()) * 210;
    const cx = 256 + Math.cos(a) * rad;
    const cy = 256 + Math.sin(a) * rad;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rnd() * Math.PI);
    ctx.fillStyle = greens[i % greens.length];
    ctx.beginPath();
    ctx.ellipse(0, 0, 18 + rnd() * 14, 7 + rnd() * 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function makeSignageTexture(mainText, subText = '') {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b222a';
  ctx.fillRect(0, 0, 2048, 256);
  ctx.strokeStyle = '#c87a4b';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 2028, 236);
  ctx.fillStyle = '#f2ede2';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = subText ? 'bold 92px "Segoe UI", Arial, sans-serif' : 'bold 110px "Segoe UI", Arial, sans-serif';
  ctx.fillText(mainText, 1024, subText ? 98 : 128);
  if (subText) {
    ctx.fillStyle = '#d4a44a';
    ctx.font = 'bold 46px "Segoe UI", Arial, sans-serif';
    ctx.fillText(subText, 1024, 192);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

export function createCadMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const concreteTex = makeConcreteTexture('#cdc6b8', '#b5ad9d');
  const warmStoneTex = makeConcreteTexture('#e1d9ca', '#c7bfb0');
  const roofTex = makeCorrugatedRoofTexture();
  const windowTex = makeFacadeWindowTexture();
  const asphaltTex = makeAsphaltTexture();
  const solarTex = makeSolarCellTexture();
  const kaptonTex = makeKaptonFoilTexture();
  const grassTex = makeGrassTexture();
  const sandGravelTex = makeSandGravelTexture();
  const paverTex = makePaverTexture();
  const barkTex = makeBarkTexture();
  const leafTex = makeLeafClusterTexture();

  return {
    slabConcrete: std({ map: concreteTex, bumpMap: concreteTex, bumpScale: 0.04, color: 0xcbc4b7, roughness: 0.78, metalness: 0.05 }),
    darkConcrete: std({ map: concreteTex, bumpMap: concreteTex, bumpScale: 0.05, color: 0x384048, roughness: 0.86, metalness: 0.1 }),
    ivoryFacade: std({ map: warmStoneTex, bumpMap: warmStoneTex, bumpScale: 0.032, color: 0xe6dfd1, roughness: 0.62, metalness: 0.04 }),
    sandstoneFacade: std({ map: warmStoneTex, bumpMap: warmStoneTex, bumpScale: 0.035, color: 0xd4c5b0, roughness: 0.66, metalness: 0.04 }),
    terracottaTrim: std({ map: warmStoneTex, bumpMap: warmStoneTex, bumpScale: 0.03, color: 0x935d47, roughness: 0.7, metalness: 0.06 }),
    roofMetal: std({ map: roofTex, bumpMap: roofTex, bumpScale: 0.05, color: 0x6f7a85, roughness: 0.42, metalness: 0.62 }),
    facadeGlassBand: new THREE.MeshPhysicalMaterial({
      map: windowTex,
      color: 0x9ab8cf,
      roughness: 0.05,
      metalness: 0.34,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.45,
    }),
    steel: std({ color: 0x2a333d, roughness: 0.3, metalness: 0.84 }),
    brushedAlu: std({ color: 0xc5cdd6, roughness: 0.24, metalness: 0.86 }),
    kaptonGold: std({ map: kaptonTex, color: 0xe0b25a, roughness: 0.28, metalness: 0.82 }),
    copper: std({ color: 0xc87a4b, roughness: 0.34, metalness: 0.82 }),
    rebarSteel: std({ color: 0x6e7680, roughness: 0.28, metalness: 0.88 }),
    rebarRusted: std({ color: 0x7a4834, roughness: 0.45, metalness: 0.78 }),
    solarPv: new THREE.MeshPhysicalMaterial({
      map: solarTex,
      color: 0xc8dbf0,
      roughness: 0.14,
      metalness: 0.45,
      clearcoat: 0.86,
    }),
    curbstone: std({ color: 0xa1a7ad, roughness: 0.76, metalness: 0.04 }),
    grassLawn: std({ map: grassTex, color: 0xffffff, roughness: 0.94, metalness: 0.01 }),
    sandGravel: std({ map: sandGravelTex, color: 0xffffff, roughness: 0.96, metalness: 0.01 }),
    paverQuad: std({ map: paverTex, color: 0xffffff, roughness: 0.82, metalness: 0.04 }),
    trunk: std({ map: barkTex, color: 0xffffff, roughness: 0.94, metalness: 0.01 }),
    leafCard: std({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.86, metalness: 0.02 }),
    khakiUniform: std({ color: 0x9b865c, roughness: 0.85, metalness: 0.02 }),
    navyCap: std({ color: 0x192536, roughness: 0.7, metalness: 0.08 }),
    leatherBelt: std({ color: 0x3b2416, roughness: 0.45, metalness: 0.15 }),
    skinTone: std({ color: 0xb67b56, roughness: 0.75, metalness: 0.02 }),
    foliage: std({ color: 0x435b43, roughness: 0.9, metalness: 0.01 }),
    foliageAlt: std({ color: 0x526b4b, roughness: 0.9, metalness: 0.01 }),
    pythonBlue: std({ color: 0x3b6e9c, roughness: 0.35, metalness: 0.45 }),
    pythonGold: std({ color: 0xd4a44a, roughness: 0.35, metalness: 0.45 }),
    reactBlue: std({ color: 0x5d9ab8, roughness: 0.3, metalness: 0.5 }),
    sageGreen: std({ color: 0x5b9976, roughness: 0.4, metalness: 0.35 }),
    alertRed: std({ color: 0xc85546, roughness: 0.48, metalness: 0.25 }),
    warnAmber: std({ color: 0xd69e36, roughness: 0.45, metalness: 0.25 }),
    asphalt: std({ map: asphaltTex, color: 0xffffff, roughness: 0.9, metalness: 0.04 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x5f8ba6,
      roughness: 0.09,
      metalness: 0.16,
      clearcoat: 0.88,
      transparent: true,
      opacity: 0.78,
    }),
    water: new THREE.MeshPhysicalMaterial({
      color: 0x1b4c64,
      roughness: 0.12,
      metalness: 0.12,
      clearcoat: 0.92,
      transparent: true,
      opacity: 0.88,
    }),
  };
}

/**
 * Aerospace-grade Sentinel-1/2 Optical + SAR Spacecraft CAD Model
 * Octagonal Kapton MLI bus, optical telescope aperture baffle, star trackers,
 * flat C-band SAR waveguide array wing, X-band parabolic dish, and 3-panel articulated solar wings.
 */
export function buildAerospaceSatellite(materials, userData = {}, scale = 1.0) {
  const g = new THREE.Group();
  g.scale.setScalar(scale);

  // Main Octagonal Bus wrapped in Kapton MLI gold foil + brushed Al structural ribs
  addSharpMesh(g, new THREE.CylinderGeometry(1.75, 1.75, 4.6, 8), materials.kaptonGold, {
    userData, edgeColor: 0xf2ede2, edgeOpacity: 0.35,
  });
  for (const yOff of [-2.15, -0.7, 0.7, 2.15]) {
    addSharpMesh(g, new THREE.CylinderGeometry(1.86, 1.86, 0.18, 8), materials.steel, {
      pos: [0, yOff, 0], userData, edgeColor: 0xc2cad2, edgeOpacity: 0.45,
    });
  }

  // Forward Sensor Deck: Carbon-fiber Multispectral Optical Baffle + Primary Lens + Star Trackers
  addSharpMesh(g, new THREE.CylinderGeometry(0.95, 1.1, 1.65, 16), materials.steel, {
    pos: [0, 2.9, 0.25], userData, edgeColor: 0xc87a4b, edgeOpacity: 0.55,
  });
  addSharpMesh(g, new THREE.CylinderGeometry(0.75, 0.75, 0.25, 16), materials.glass, {
    pos: [0, 3.65, 0.25], userData, edges: false,
  });
  for (const sx of [-1.1, 1.1]) {
    addSharpMesh(g, new THREE.CylinderGeometry(0.24, 0.18, 0.75, 12), materials.brushedAlu, {
      pos: [sx, 2.65, -0.35], rot: [0.45, 0, sx > 0 ? -0.35 : 0.35], userData,
    });
  }

  // Nadir C-Band Phased-Array SAR Waveguide Plank (suspended cleanly below bus)
  addSharpMesh(g, bevelBox(8.6, 0.18, 2.1, 0.03), materials.brushedAlu, {
    pos: [0, -2.85, 0], userData, edgeColor: 0x2a333d, edgeOpacity: 0.5,
  });
  addSharpMesh(g, bevelBox(8.1, 0.08, 1.7, 0.02), materials.copper, {
    pos: [0, -2.97, 0], userData, edgeColor: 0xf2ede2, edgeOpacity: 0.35,
  });
  for (const sx of [-2.4, 0, 2.4]) {
    addSharpMesh(g, new THREE.CylinderGeometry(0.11, 0.11, 0.65, 8), materials.steel, {
      pos: [sx, -2.5, 0], userData, edges: false,
    });
  }

  // Gimbaled X-Band Downlink Parabolic Dish + Feed Horn
  addSharpMesh(g, new THREE.CylinderGeometry(1.05, 0.28, 0.6, 20), materials.brushedAlu, {
    pos: [0, -1.35, 2.05], rot: [Math.PI * 0.4, 0, 0], userData,
  });
  addSharpMesh(g, new THREE.CylinderGeometry(0.06, 0.06, 0.75, 8), materials.copper, {
    pos: [0, -1.65, 2.55], rot: [Math.PI * 0.4, 0, 0], userData, edges: false,
  });

  // Dual 3-Segment Articulated Photovoltaic Solar Arrays with Rotary SADA Drive Yokes & CFRP Lattice
  for (const side of [-1, 1]) {
    addSharpMesh(g, new THREE.CylinderGeometry(0.32, 0.32, 1.1, 12), materials.brushedAlu, {
      pos: [side * 2.25, 0, 0], rot: [0, 0, Math.PI / 2], userData,
    });
    // CFRP Truss Yoke Boom
    addSharpMesh(g, bevelBox(2.0, 0.12, 0.18, 0.02), materials.steel, {
      pos: [side * 3.1, 0, 0.45], rot: [0, side * 0.25, 0], userData,
    });
    addSharpMesh(g, bevelBox(2.0, 0.12, 0.18, 0.02), materials.steel, {
      pos: [side * 3.1, 0, -0.45], rot: [0, -side * 0.25, 0], userData,
    });
    // 3 Hinged Ultra-Sharp Wafer PV Panels per wing
    for (let seg = 0; seg < 3; seg++) {
      const px = side * (5.6 + seg * 3.55);
      addSharpMesh(g, bevelBox(3.38, 0.11, 2.9, 0.02), materials.brushedAlu, {
        pos: [px, 0, 0], userData, edgeColor: 0x18222c, edgeOpacity: 0.55,
      });
      addSharpMesh(g, new THREE.BoxGeometry(3.2, 0.13, 2.7), materials.solarPv, {
        pos: [px, 0.015, 0], userData, edges: true, edgeColor: 0x8ea4b8, edgeOpacity: 0.45,
      });
      // Center aluminum cross-stiffener mullion
      addSharpMesh(g, new THREE.BoxGeometry(3.22, 0.15, 0.07), materials.brushedAlu, {
        pos: [px, 0.015, 0], userData, edges: false,
      });
      if (seg < 2) {
        addSharpMesh(g, new THREE.CylinderGeometry(0.09, 0.09, 2.6, 8), materials.copper, {
          pos: [px + side * 1.77, 0, 0], rot: [Math.PI / 2, 0, 0], userData, edges: false,
        });
      }
    }
  }

  // RCS Reaction Thruster Quads on Bus Corners
  for (const [rx, rz] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]]) {
    addSharpMesh(g, new THREE.ConeGeometry(0.18, 0.45, 10), materials.steel, {
      pos: [rx, -1.8, rz], rot: [Math.PI, 0, 0], userData,
    });
  }

  return g;
}

/**
 * Blender-Grade Sculpted AP Police Patrol SUV (Wheels, Alloy Rims, Lightbar, Headlamps, Tinted Cabin)
 */
export function buildPolicePatrolSUV(materials, userData = {}) {
  const g = new THREE.Group();
  // Lower Body Chassis & Bumper Bullbar
  addSharpMesh(g, bevelBox(2.2, 0.76, 4.9, 0.08), materials.ivoryFacade, { pos: [0, 0.66, 0], userData });
  addSharpMesh(g, bevelBox(2.26, 0.16, 4.7, 0.02), materials.navyCap, { pos: [0, 0.72, 0], userData, edges: false });
  addSharpMesh(g, bevelBox(1.8, 0.24, 0.25, 0.03), materials.steel, { pos: [0, 0.54, 2.52], userData });
  // Angled Greenhouse Cabin
  addSharpMesh(g, bevelBox(1.9, 0.66, 2.65, 0.07), materials.facadeGlassBand, { pos: [0, 1.32, -0.25], userData });
  addSharpMesh(g, bevelBox(1.92, 0.1, 2.55, 0.02), materials.ivoryFacade, { pos: [0, 1.66, -0.25], userData });
  // Roof Red / Blue Strobe Lightbar
  addSharpMesh(g, bevelBox(0.68, 0.18, 0.34, 0.03), materials.alertRed, { pos: [-0.36, 1.78, -0.15], userData, edges: false });
  addSharpMesh(g, bevelBox(0.68, 0.18, 0.34, 0.03), materials.reactBlue, { pos: [0.36, 1.78, -0.15], userData, edges: false });
  // Warm Halogen Headlamps
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });
  for (const sx of [-0.72, 0.72]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.1), lampMat);
    h.position.set(sx, 0.78, 2.46);
    g.add(h);
  }
  // 4 Rugged Tires + Brushed Aluminum Alloy Hubs
  const wheelG = new THREE.CylinderGeometry(0.42, 0.42, 0.26, 16);
  const rimG = new THREE.CylinderGeometry(0.24, 0.24, 0.28, 12);
  for (const [wx, wz] of [[-1.06, 1.5], [1.06, 1.5], [-1.06, -1.45], [1.06, -1.45]]) {
    addSharpMesh(g, wheelG, materials.darkConcrete, { pos: [wx, 0.42, wz], rot: [0, 0, Math.PI / 2], userData, edges: false });
    addSharpMesh(g, rimG, materials.brushedAlu, { pos: [wx, 0.42, wz], rot: [0, 0, Math.PI / 2], userData, edges: false });
  }
  return g;
}

/**
 * Blender-Sculpted Uniformed Khaki AP Police Officer (Capsule Limbs, Peaked Cap, Sam Browne Belt, Rugged Camera Tablet)
 */
export function buildSculptedPoliceOfficer(materials, userData = {}) {
  const rig = new THREE.Group();

  const legL = new THREE.Group();
  legL.position.set(-0.18, 1.12, 0);
  addSharpMesh(legL, new THREE.CapsuleGeometry(0.125, 0.74, 4, 10), materials.khakiUniform, { pos: [0, -0.48, 0], userData, edges: false });
  addSharpMesh(legL, bevelBox(0.24, 0.2, 0.38, 0.03), materials.leatherBelt, { pos: [0, -1.0, 0.06], userData, edges: false });

  const legR = new THREE.Group();
  legR.position.set(0.18, 1.12, 0);
  addSharpMesh(legR, new THREE.CapsuleGeometry(0.125, 0.74, 4, 10), materials.khakiUniform, { pos: [0, -0.48, 0], userData, edges: false });
  addSharpMesh(legR, bevelBox(0.24, 0.2, 0.38, 0.03), materials.leatherBelt, { pos: [0, -1.0, 0.06], userData, edges: false });
  rig.add(legL, legR);

  // Tapered Capsule Uniform Torso + Sam Browne Cross Belt + Epaulettes
  addSharpMesh(rig, new THREE.CapsuleGeometry(0.28, 0.62, 6, 12), materials.khakiUniform, { pos: [0, 1.66, 0], userData, edges: false });
  rig.children[rig.children.length - 1].scale.set(1.25, 1.0, 0.72);
  addSharpMesh(rig, new THREE.CylinderGeometry(0.32, 0.32, 0.12, 12), materials.leatherBelt, { pos: [0, 1.24, 0], userData, edges: false });
  addSharpMesh(rig, bevelBox(0.11, 1.15, 0.44, 0.01), materials.leatherBelt, { pos: [0, 1.68, 0], rot: [0, 0, -0.46], userData, edges: false });
  for (const sx of [-0.28, 0.28]) {
    addSharpMesh(rig, bevelBox(0.22, 0.06, 0.18, 0.01), materials.navyCap, { pos: [sx, 2.22, 0], userData, edges: false });
  }

  // Sculpted Head + Peaked AP Police Cap + Gold Brass Crest
  addSharpMesh(rig, new THREE.SphereGeometry(0.22, 14, 14), materials.skinTone, { pos: [0, 2.48, 0.02], userData, edges: false });
  addSharpMesh(rig, new THREE.CylinderGeometry(0.32, 0.26, 0.18, 16), materials.navyCap, { pos: [0, 2.72, 0], userData, edges: false });
  addSharpMesh(rig, bevelBox(0.38, 0.04, 0.28, 0.01), materials.leatherBelt, { pos: [0, 2.62, 0.19], rot: [0.18, 0, 0], userData, edges: false });
  addSharpMesh(rig, new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8), materials.pythonGold, { pos: [0, 2.74, 0.3], rot: [Math.PI / 2, 0, 0], userData, edges: false });

  // Articulated Khaki Arms + Ruggedized Mobile Field Tablet Aimed Forward
  const armL = new THREE.Group();
  armL.position.set(-0.44, 2.08, 0);
  addSharpMesh(armL, new THREE.CapsuleGeometry(0.09, 0.6, 4, 8), materials.khakiUniform, { pos: [0, -0.34, 0], userData, edges: false });

  const armR = new THREE.Group();
  armR.position.set(0.44, 2.08, 0);
  addSharpMesh(armR, new THREE.CapsuleGeometry(0.09, 0.6, 4, 8), materials.khakiUniform, { pos: [0, -0.3, 0.2], rot: [-0.85, 0, 0], userData, edges: false });
  addSharpMesh(armR, bevelBox(0.68, 0.44, 0.06, 0.015), materials.steel, { pos: [-0.28, -0.18, 0.66], rot: [-0.25, 0, 0], userData, edgeColor: 0xc87a4b, edgeOpacity: 0.8 });
  addSharpMesh(armR, new THREE.BoxGeometry(0.56, 0.34, 0.03), materials.reactBlue, { pos: [-0.28, -0.18, 0.69], rot: [-0.25, 0, 0], userData, edges: false });

  rig.add(armL, armR);
  return { rig, legL, legR, armL, armR };
}
