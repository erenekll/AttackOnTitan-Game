import * as THREE from 'three';
import type { TitanJointZone, TitanPoseMode } from '../utils/titanCombat';

export type ScoutAnimState =
  | 'IDLE'
  | 'RUN'
  | 'JUMP'
  | 'LAND'
  | 'AIR_GLIDE'
  | 'GRAPPLE_PULL'
  | 'DRAW_BLADES'
  | 'SHEATHE_BLADES'
  | 'COMBO_1'
  | 'COMBO_2'
  | 'COMBO_3'
  | 'SPIN_SLASH'
  | 'BITE_HAND';

export type TitanVariant = 0 | 1 | 2; // 0: HEAVY_15M, 1: PURE_15M, 2: FAST_SMALL

export interface ScoutJoints {
  root: THREE.Group;
  hips: THREE.Group;
  waist: THREE.Group;
  torso: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  hair_back: THREE.Group;
  skirt_l: THREE.Group;
  skirt_r: THREE.Group;
  cape_upper: THREE.Group;
  cape_mid: THREE.Group;
  cape_lower: THREE.Group;
  l_clavicle: THREE.Group;
  l_shoulder: THREE.Group;
  l_elbow: THREE.Group;
  l_wrist: THREE.Group;
  r_clavicle: THREE.Group;
  r_shoulder: THREE.Group;
  r_elbow: THREE.Group;
  r_wrist: THREE.Group;
  scabbard_l: THREE.Group;
  scabbard_r: THREE.Group;
  l_blade: THREE.Group;
  r_blade: THREE.Group;
  sheathed_hilt_l: THREE.Group;
  sheathed_hilt_r: THREE.Group;
  l_hip: THREE.Group;
  l_knee: THREE.Group;
  l_ankle: THREE.Group;
  l_toe: THREE.Group;
  r_hip: THREE.Group;
  r_knee: THREE.Group;
  r_ankle: THREE.Group;
  r_toe: THREE.Group;
  glint_l: THREE.Mesh;
  glint_r: THREE.Mesh;
  slash_ring: THREE.Mesh;
  slash_vortex: THREE.Mesh;
  slash_helix_a: THREE.Mesh;
  slash_helix_b: THREE.Mesh;
  shock_ring: THREE.Mesh;
  trail_x1: THREE.Mesh;
  trail_x2: THREE.Mesh;
  trail_rise_l: THREE.Mesh;
  trail_rise_r: THREE.Mesh;
  hipsBaseY: number;
}

export interface TitanJoints {
  root: THREE.Group;
  variant: TitanVariant;
  heightM: number;
  hips: THREE.Group;
  waist: THREE.Group;
  torso: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  tongue: THREE.Group;
  l_clavicle: THREE.Group;
  l_shoulder: THREE.Group;
  l_elbow: THREE.Group;
  l_wrist: THREE.Group;
  l_fingers: THREE.Group;
  r_clavicle: THREE.Group;
  r_shoulder: THREE.Group;
  r_elbow: THREE.Group;
  r_wrist: THREE.Group;
  r_fingers: THREE.Group;
  l_hip: THREE.Group;
  l_knee: THREE.Group;
  l_ankle: THREE.Group;
  l_toe: THREE.Group;
  r_hip: THREE.Group;
  r_knee: THREE.Group;
  r_ankle: THREE.Group;
  r_toe: THREE.Group;
  napeMarker: THREE.Mesh;
  hipsBaseY: number;
}

interface LoftRing {
  y: number;
  rx: number;
  rz: number;
  ox?: number;
  oz?: number;
  /** Scale multiplier on front (-Z) half for sculpted chests/bellies/skulls */
  frontScale?: number;
  /** Scale multiplier on back (+Z) half for shoulders/glutes/calves */
  backScale?: number;
  /**
   * Optional high-poly radial cross-section sculptor.
   * theta = 0 (+X right), PI/2 (+Z back), PI (-X left), 3PI/2 (-Z front).
   */
  shapeMod?: (theta: number) => number;
}

const DEG = Math.PI / 180;

function dampAngle(current: number, targetDeg: number, blend: number): number {
  const target = targetDeg * DEG;
  let diff = (target - current + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  diff -= Math.PI;
  return current + diff * blend;
}

export function setJointDeg(g: THREE.Group, x: number, y: number, z: number, blend: number): void {
  g.rotation.x = dampAngle(g.rotation.x, x, blend);
  g.rotation.y = dampAngle(g.rotation.y, y, blend);
  g.rotation.z = dampAngle(g.rotation.z, z, blend);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function countObjectTriangles(obj: THREE.Object3D): number {
  let total = 0;
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry) {
      const geo = child.geometry;
      if (geo.index) total += geo.index.count / 3;
      else if (geo.attributes.position) total += geo.attributes.position.count / 3;
    }
  });
  return Math.round(total);
}

/**
 * High-poly watertight smooth-normal lofted triangle mesh with optional
 * per-ring radial cross-section sculpting (pectoral cleft, 6-pack abs, spine furrow,
 * fabric pleats, contoured jawline). Outward CCW winding for Three.js.
 */
export function createLoftGeometry(
  rings: LoftRing[],
  segs = 20,
  capBottom = true,
  capTop = true
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const ringCount = rings.length;
  const stride = segs + 1;

  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const ox = ring.ox ?? 0;
    const oz = ring.oz ?? 0;
    const v = ringCount > 1 ? r / (ringCount - 1) : 0;
    const frontMult = ring.frontScale ?? 1;
    const backMult = ring.backScale ?? 1;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const theta = u * Math.PI * 2;
      const mod = ring.shapeMod ? ring.shapeMod(theta) : 1;
      const cx = Math.cos(theta);
      const sz = Math.sin(theta);
      const zMod = sz < 0 ? frontMult : backMult;
      positions.push(
        ox + cx * ring.rx * mod,
        ring.y,
        oz + sz * ring.rz * zMod * mod
      );
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    const r0 = r * stride;
    const r1 = (r + 1) * stride;
    for (let s = 0; s < segs; s++) {
      const a = r0 + s;
      const b = r0 + s + 1;
      const c = r1 + s;
      const d = r1 + s + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const ascending = ringCount < 2 || rings[ringCount - 1].y >= rings[0].y;
  if (!ascending) {
    for (let i = 0; i < indices.length; i += 3) {
      const tmp = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = tmp;
    }
  }

  if (capBottom && ringCount >= 1) {
    const first = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(first.ox ?? 0, first.y, first.oz ?? 0);
    uvs.push(0.5, 0.5);
    for (let s = 0; s < segs; s++) {
      if (ascending) indices.push(centerIdx, s, s + 1);
      else indices.push(centerIdx, s + 1, s);
    }
  }

  if (capTop && ringCount >= 1) {
    const last = rings[ringCount - 1];
    const base = (ringCount - 1) * stride;
    const centerIdx = positions.length / 3;
    positions.push(last.ox ?? 0, last.y, last.oz ?? 0);
    uvs.push(0.5, 0.5);
    for (let s = 0; s < segs; s++) {
      if (ascending) indices.push(centerIdx, base + s + 1, base + s);
      else indices.push(centerIdx, base + s, base + s + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved, flared, pleated cloth triangle mesh for the Survey Corps cape & leather hip skirts.
 */
function createDrapedPanelGeometry(
  topW: number,
  botW: number,
  height: number,
  thick: number,
  curveBack: number,
  archDepth: number,
  rows = 8,
  cols = 14,
  pleatAmp = 0.012,
  pleatFreq = 5
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const gridStride = cols + 1;

  for (let side = 0; side < 2; side++) {
    const zSign = side === 0 ? 1 : -1;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const y = -t * height;
      const w = lerp(topW, botW, Math.pow(t, 0.9));
      const sag = Math.pow(t, 1.35) * curveBack;
      const hemTatter = t > 0.92 ? Math.sin(t * Math.PI) * 0.004 : 0;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const xNorm = u * 2 - 1;
        const x = xNorm * (w * 0.5);
        const arch = (1 - xNorm * xNorm) * archDepth * (0.42 + t * 0.58);
        const primaryFold = Math.sin(u * Math.PI * pleatFreq) * pleatAmp * (0.25 + t * 0.95);
        const fineFold = Math.sin(u * Math.PI * (pleatFreq * 2 + 1) + t * 2.2) * (pleatAmp * 0.35) * t;
        const z = sag + arch + primaryFold + fineFold + hemTatter + zSign * (thick * 0.5);
        positions.push(x, y, z);
        uvs.push(u, t);
      }
    }
  }

  const backOff = (rows + 1) * gridStride;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a0 = r * gridStride + c;
      const b0 = a0 + 1;
      const c0 = a0 + gridStride;
      const d0 = c0 + 1;
      indices.push(a0, c0, b0, b0, c0, d0);
      const a1 = backOff + a0;
      const b1 = backOff + b0;
      const c1 = backOff + c0;
      const d1 = backOff + d0;
      indices.push(a1, b1, c1, b1, d1, c1);
    }
  }

  for (let r = 0; r < rows; r++) {
    const l0 = r * gridStride;
    const l1 = l0 + gridStride;
    indices.push(l0, backOff + l0, l1, l1, backOff + l0, backOff + l1);
    const r0 = l0 + cols;
    const r1 = l1 + cols;
    indices.push(r0, r1, backOff + r0, r1, backOff + r1, backOff + r0);
  }
  for (let c = 0; c < cols; c++) {
    const t0 = c;
    const t1 = c + 1;
    indices.push(t0, t1, backOff + t0, t1, backOff + t1, backOff + t0);
    const b0 = rows * gridStride + c;
    const b1 = b0 + 1;
    indices.push(b0, backOff + b0, b1, b1, backOff + b0, backOff + b1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * High-poly razor-edged diamond-beveled ODM snap-blade pointing forward along -Z.
 * Parameterized proportionally from z = 0 to z = -length so sheathed stubs stay compact.
 */
function createSnapBladeGeometry(length = 1.06, spineH = 0.084, spineW = 0.024): THREE.BufferGeometry {
  const stations = [
    { z: 0, topY: spineH * 0.62, botY: -spineH * 0.45, w: spineW },
    { z: -length * 0.16, topY: spineH * 0.6, botY: -spineH * 0.46, w: spineW * 0.98 },
    { z: -length * 0.34, topY: spineH * 0.56, botY: -spineH * 0.46, w: spineW * 0.94 },
    { z: -length * 0.52, topY: spineH * 0.52, botY: -spineH * 0.46, w: spineW * 0.89 },
    { z: -length * 0.7, topY: spineH * 0.48, botY: -spineH * 0.45, w: spineW * 0.81 },
    { z: -length * 0.86, topY: spineH * 0.42, botY: -spineH * 0.42, w: spineW * 0.69 },
    { z: -length * 0.98, topY: spineH * 0.24, botY: -spineH * 0.08, w: Math.min(spineW * 0.16, 0.0035) },
  ];
  const positions: number[] = [];
  const indices: number[] = [];

  for (const st of stations) {
    const hw = st.w * 0.5;
    const fullerY = st.botY + (st.topY - st.botY) * 0.76;
    const midY = st.botY + (st.topY - st.botY) * 0.48;
    positions.push(
      -hw * 0.9, st.topY, st.z, // 0 spine L
      hw * 0.9, st.topY, st.z,  // 1 spine R
      hw * 0.75, fullerY, st.z, // 2 hollow fuller R
      hw * 1.18, midY, st.z,    // 3 bevel ridge R
      0, st.botY, st.z,         // 4 razor cutting edge
      -hw * 1.18, midY, st.z,   // 5 bevel ridge L
      -hw * 0.75, fullerY, st.z // 6 hollow fuller L
    );
  }
  const sCount = 7;
  for (let i = 0; i < stations.length - 1; i++) {
    const r0 = i * sCount;
    const r1 = (i + 1) * sCount;
    for (let k = 0; k < sCount; k++) {
      const kn = (k + 1) % sCount;
      indices.push(r0 + k, r0 + kn, r1 + k);
      indices.push(r0 + kn, r1 + kn, r1 + k);
    }
  }
  const baseIdx = positions.length / 3;
  positions.push(0, (stations[0].topY + stations[0].botY) * 0.5, stations[0].z);
  for (let k = 0; k < sCount; k++) {
    const kn = (k + 1) % sCount;
    indices.push(baseIdx, kn, k);
  }
  const tipIdx = positions.length / 3;
  positions.push(0, spineH * 0.14, -length * 1.09);
  const last = (stations.length - 1) * sCount;
  for (let k = 0; k < sCount; k++) {
    const kn = (k + 1) % sCount;
    indices.push(last + k, last + kn, tipIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved conical tapered spike/fang/hair lock with crisp anime silhouette.
 */
function createCurvedSpikeGeometry(
  baseRx: number,
  baseRz: number,
  length: number,
  curveX = 0,
  curveZ = 0,
  segs = 10,
  rings = 6,
  flattenBack = 1.0
): THREE.BufferGeometry {
  const loft: LoftRing[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const swell = Math.sin(t * Math.PI * 0.45) * 0.14 + 0.88;
    const taper = Math.max(0.025, Math.pow(1 - t, 1.18) * (t < 0.35 ? swell : 1.0));
    loft.push({
      y: -t * length,
      rx: baseRx * taper,
      rz: baseRz * taper,
      ox: t * t * curveX,
      oz: t * t * curveZ,
      backScale: flattenBack,
    });
  }
  return createLoftGeometry(loft, segs, true, true);
}

/**
 * Curved crescent slash trail ribbon mesh for cool combo attacks!
 */
function createSlashRibbonGeometry(
  innerR: number,
  outerR: number,
  arcAngle: number,
  segs = 28,
  twist = 0.25
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const ang = -arcAngle * 0.5 + u * arcAngle;
    const taper = Math.pow(Math.sin(u * Math.PI), 0.72);
    const rOut = lerp(innerR + (outerR - innerR) * 0.15, outerR, taper);
    const yWave = Math.sin(ang * 1.1) * twist * (u - 0.5);
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);

    positions.push(ca * innerR, yWave * 0.35, -sa * innerR);
    uvs.push(u, 0);
    positions.push(ca * rOut, yWave, -sa * rOut);
    uvs.push(u, 1);
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted anatomical palm & tapered wrist base.
 */
function createHandGeometry(w: number, h: number, d: number, segs = 14): THREE.BufferGeometry {
  return createLoftGeometry(
    [
      { y: 0, rx: w * 0.42, rz: d * 0.38 },
      { y: -h * 0.28, rx: w * 0.52, rz: d * 0.44, frontScale: 1.06 },
      { y: -h * 0.58, rx: w * 0.54, rz: d * 0.46, backScale: 1.1 },
      { y: -h * 0.84, rx: w * 0.48, rz: d * 0.38 },
      { y: -h, rx: w * 0.32, rz: d * 0.26 },
    ],
    segs
  );
}

/**
 * Anatomical torso radial modulators so a single smooth high-poly loft sculpts
 * real chest cleft, split pectorals, 6-pack abs, spine furrow, and wide lats!
 */
function titanChestMod(theta: number): number {
  const s = Math.sin(theta); // -1 front (-Z), +1 back (+Z)
  const c = Math.cos(theta); // -1 left (-X), +1 right (+X)
  if (s < 0) {
    // Front (-Z): split pectorals + deep sternum cleft!
    const pecBulge = Math.pow(Math.abs(c), 0.72) * Math.pow(-s, 1.3) * 0.14;
    const sternumCleft = Math.exp(-c * c * 28) * Math.pow(-s, 2) * 0.09;
    return 1 + pecBulge - sternumCleft;
  }
  // Back (+Z): bulging shoulder blades + central spinal furrow!
  const scapula = Math.pow(Math.abs(c), 0.8) * Math.pow(s, 1.2) * 0.11;
  const spineGroove = Math.exp(-c * c * 26) * Math.pow(s, 2) * 0.085;
  return 1 + scapula - spineGroove;
}

function titanAbsMod(theta: number, rowAmp = 1): number {
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  if (s < 0) {
    // Subtle 2-column rectus abdominis + linea alba valley + obliques
    const abPair = Math.exp(-Math.pow(Math.abs(c) - 0.34, 2) * 22) * Math.pow(-s, 1.5) * 0.085 * rowAmp;
    const centerLine = Math.exp(-c * c * 36) * Math.pow(-s, 2) * 0.055;
    const oblique = Math.exp(-Math.pow(Math.abs(c) - 0.86, 2) * 16) * 0.06;
    return 1 + abPair - centerLine + oblique;
  }
  const erector = Math.exp(-Math.pow(Math.abs(c) - 0.32, 2) * 18) * Math.pow(s, 1.4) * 0.07;
  const groove = Math.exp(-c * c * 30) * Math.pow(s, 2) * 0.065;
  return 1 + erector - groove;
}

function limbMuscleMod(peak = 0.07): (theta: number) => number {
  return (theta: number) => {
    const s = Math.sin(theta);
    const c = Math.cos(theta);
    return 1 + Math.max(0, -s) * peak * (1 - 0.35 * c * c) + Math.max(0, s) * peak * 0.65;
  };
}

function makeMat(
  color: number,
  roughness = 0.85,
  metalness = 0,
  emissive = 0x000000,
  emissiveIntensity = 0,
  map?: THREE.Texture | null,
  bumpMap?: THREE.Texture | null,
  bumpScale = 0.015
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: map ? 0xffffff : color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
    map: map ?? null,
    bumpMap: bumpMap ?? null,
    bumpScale: bumpMap ? bumpScale : 0,
  });
}

function addMesh(
  parent: THREE.Object3D,
  name: string,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  px = 0,
  py = 0,
  pz = 0,
  rxDeg = 0,
  ryDeg = 0,
  rzDeg = 0
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.position.set(px, py, pz);
  mesh.rotation.set(rxDeg * DEG, ryDeg * DEG, rzDeg * DEG);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function addLoft(
  parent: THREE.Object3D,
  name: string,
  rings: LoftRing[],
  mat: THREE.Material,
  segs = 20,
  px = 0,
  py = 0,
  pz = 0,
  rxDeg = 0,
  ryDeg = 0,
  rzDeg = 0
): THREE.Mesh {
  return addMesh(parent, name, createLoftGeometry(rings, segs), mat, px, py, pz, rxDeg, ryDeg, rzDeg);
}

function addSphere(
  parent: THREE.Object3D,
  name: string,
  r: number,
  sx: number,
  sy: number,
  sz: number,
  px: number,
  py: number,
  pz: number,
  mat: THREE.Material,
  wSegs = 16,
  hSegs = 12
): THREE.Mesh {
  const m = addMesh(parent, name, new THREE.SphereGeometry(r, wSegs, hSegs), mat, px, py, pz);
  m.scale.set(sx, sy, sz);
  return m;
}

function addCyl(
  parent: THREE.Object3D,
  name: string,
  topR: number,
  botR: number,
  h: number,
  px: number,
  py: number,
  pz: number,
  mat: THREE.Material,
  rxDeg = 0,
  ryDeg = 0,
  rzDeg = 0,
  segs = 16
): THREE.Mesh {
  return addMesh(parent, name, new THREE.CylinderGeometry(topR, botR, h, segs), mat, px, py, pz, rxDeg, ryDeg, rzDeg);
}

export function addPivot(parent: THREE.Object3D, name: string, px: number, py: number, pz: number): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(px, py, pz);
  parent.add(g);
  return g;
}

export function createGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#736c59';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4800; i++) {
    const x = (i * 73) % 512;
    const y = ((i * 151) + Math.floor(i / 8) * 19) % 512;
    const shade = (i % 7) - 3;
    ctx.fillStyle =
      i % 4 === 0
        ? `rgba(82, 98, 62, ${0.15 + (i % 3) * 0.05})`
        : `rgba(${118 + shade * 6}, ${108 + shade * 5}, ${84 + shade * 4}, 0.24)`;
    ctx.fillRect(x, y, 3 + (i % 9), 3 + ((i * 3) % 7));
  }

  ctx.strokeStyle = 'rgba(54, 50, 41, 0.14)';
  ctx.lineWidth = 2;
  for (let p = 0; p < 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  return tex;
}

export function createJacketTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8b5733';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const x = (i * 41) % 256;
    const y = (i * 67) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(54,30,14,0.16)' : 'rgba(176,118,72,0.15)';
    ctx.fillRect(x, y, 3 + (i % 6), 2 + (i % 4));
  }
  // Subtle leather jacket seam lines
  ctx.strokeStyle = 'rgba(42, 24, 12, 0.34)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.moveTo(64, 0);
  ctx.lineTo(64, 256);
  ctx.moveTo(192, 0);
  ctx.lineTo(192, 256);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  return tex;
}

function createAnimeEyeTexture(irisMain: string, irisLight: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 192);

  // Sharp anime almond eye clip (male charismatic AoT eye contour)
  const drawEyePath = () => {
    ctx.beginPath();
    ctx.moveTo(14, 108);
    ctx.bezierCurveTo(56, 36, 178, 28, 244, 96);
    ctx.bezierCurveTo(192, 162, 68, 164, 14, 108);
    ctx.closePath();
  };

  ctx.save();
  drawEyePath();
  ctx.clip();

  // Warm-cool anime sclera
  ctx.fillStyle = '#fafcff';
  ctx.fillRect(0, 0, 256, 192);

  // Soft upper eyelid cast shadow
  const topShadow = ctx.createLinearGradient(0, 34, 0, 108);
  topShadow.addColorStop(0, 'rgba(34, 48, 66, 0.44)');
  topShadow.addColorStop(0.5, 'rgba(54, 72, 92, 0.14)');
  topShadow.addColorStop(1, 'rgba(54, 72, 92, 0)');
  ctx.fillStyle = topShadow;
  ctx.fillRect(0, 0, 256, 118);

  // Vivid layered emerald-turquoise iris
  const cx = 130;
  const cy = 102;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 50, 56, 0, 0, Math.PI * 2);
  const irisGrad = ctx.createLinearGradient(cx, cy - 54, cx, cy + 56);
  irisGrad.addColorStop(0, '#092420');
  irisGrad.addColorStop(0.28, irisMain);
  irisGrad.addColorStop(0.68, irisLight);
  irisGrad.addColorStop(1, '#12463a');
  ctx.fillStyle = irisGrad;
  ctx.fill();

  // Deep limbal outer ring
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#091b18';
  ctx.stroke();

  // Fine anime iris radial striations
  ctx.strokeStyle = 'rgba(220, 255, 245, 0.28)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 18, cy + Math.sin(a) * 20);
    ctx.lineTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 48);
    ctx.stroke();
  }

  // Sharp confident dark pupil
  ctx.fillStyle = '#071112';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 2, 18, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Luminous lower emerald crescent
  ctx.fillStyle = 'rgba(176, 255, 232, 0.72)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 28, 24, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp anime specular catchlights
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx - 20, cy - 18, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + 18, cy + 16, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Bold tapered upper lash line directly framing the almond
  ctx.strokeStyle = '#120d0b';
  ctx.lineCap = 'round';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(10, 104);
  ctx.bezierCurveTo(56, 32, 178, 24, 248, 94);
  ctx.stroke();

  // Subtle tapered lower lash line
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#251a15';
  ctx.beginPath();
  ctx.moveTo(46, 134);
  ctx.quadraticCurveTo(132, 158, 214, 126);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a silky smooth tapered anime hair strand hugging a 3D CatmullRom spline.
 * Oval cross-section tapers cleanly to a sharp tip with outward-facing normals.
 */
export function createTaperedStrandGeo(
  pts: Array<[number, number, number]>,
  widthBase: number,
  thickBase: number,
  segs = 14,
  radial = 8
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const frames = curve.computeFrenetFrames(segs, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPointAt(t);
    const n = frames.normals[i];
    const b = frames.binormals[i];
    // Silky fuller mid-body tapering smoothly to fine anime point
    const profile = t < 0.18 ? 0.72 + (t / 0.18) * 0.28 : Math.pow(Math.max(0, 1 - (t - 0.18) / 0.82), 1.08);
    const rw = Math.max(0.0012, widthBase * profile);
    const rt = Math.max(0.001, thickBase * profile);

    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(
        p.x + n.x * ca * rw + b.x * sa * rt,
        p.y + n.y * ca * rw + b.y * sa * rt,
        p.z + n.z * ca * rw + b.z * sa * rt
      );
      uvs.push(j / radial, t);
    }
  }

  const stride = radial + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createGaugeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e7edf2';
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#252c35';
  ctx.lineWidth = 8;
  ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i >= 8 ? '#c9382c' : '#252c35';
    ctx.lineWidth = i % 2 === 0 ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * 38, 64 + Math.sin(a) * 38);
    ctx.lineTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50);
    ctx.stroke();
  }
  // Needle
  ctx.strokeStyle = '#b91f1f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 64);
  ctx.lineTo(96, 38);
  ctx.stroke();
  ctx.fillStyle = '#20262e';
  ctx.beginPath();
  ctx.arc(64, 64, 7, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSlashTrailTexture(edgeHex: string, glowHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  for (let x = 0; x < 256; x++) {
    const u = x / 255;
    const alphaAlong = Math.pow(Math.sin(u * Math.PI), 0.85);
    const grad = ctx.createLinearGradient(x, 0, x, 128);
    grad.addColorStop(0.0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.32, `${glowHex}${Math.round(alphaAlong * 0.25 * 255).toString(16).padStart(2, '0')}`);
    grad.addColorStop(0.72, `${glowHex}${Math.round(alphaAlong * 0.72 * 255).toString(16).padStart(2, '0')}`);
    grad.addColorStop(0.92, `${edgeHex}${Math.round(alphaAlong * 0.98 * 255).toString(16).padStart(2, '0')}`);
    grad.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 1, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTitanSkinTexture(variant: TitanVariant, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const base = variant === 0 ? '#b27d5c' : variant === 1 ? '#d8a58a' : '#b8765f';
  const vein = variant === 0 ? 'rgba(78,34,20,0.09)' : variant === 1 ? 'rgba(154,72,58,0.07)' : 'rgba(132,36,28,0.10)';
  const highlight = 'rgba(255,232,212,0.05)';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);

  // Flowing organic vertical muscle striations + faint capillary veins
  for (let i = 0; i < 360; i++) {
    const x = (i * 71 + (i % 9) * 13) % 512;
    const y = (i * 113) % 512;
    const w = 8 + (i % 14);
    const h = 110 + (i % 160);
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, i % 3 === 0 ? vein : highlight);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    if (y + h > 512) ctx.fillRect(x, y - 512, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  return tex;
}

function createMuscleBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 280; i++) {
    const x = (i * 89) % 512;
    const y = (i * 127) % 512;
    const w = 12 + (i % 18);
    const h = 130 + (i % 150);
    const grad = ctx.createLinearGradient(x, y, x + w, y);
    const shade = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.09)';
    grad.addColorStop(0, 'rgba(128,128,128,0)');
    grad.addColorStop(0.5, shade);
    grad.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    if (y + h > 512) ctx.fillRect(x, y - 512, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWingsCrestTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  // Shield backing
  ctx.fillStyle = '#1b5f3d';
  ctx.beginPath();
  ctx.moveTo(64, 48);
  ctx.lineTo(448, 48);
  ctx.lineTo(424, 276);
  ctx.quadraticCurveTo(384, 412, 256, 472);
  ctx.quadraticCurveTo(128, 412, 88, 276);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#0d2217';
  ctx.lineWidth = 16;
  ctx.stroke();

  // Inner metallic border trim
  ctx.strokeStyle = 'rgba(232, 240, 245, 0.35)';
  ctx.lineWidth = 4;
  ctx.stroke();

  const drawWing = (fill: string, ox: number, oy: number) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(256 + ox, 408 + oy);
    ctx.quadraticCurveTo(192 + ox, 304 + oy, 112 + ox, 128 + oy);
    ctx.quadraticCurveTo(176 + ox, 156 + oy, 236 + ox, 248 + oy);
    ctx.quadraticCurveTo(264 + ox, 296 + oy, 256 + ox, 408 + oy);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(256 + ox, 408 + oy);
    ctx.quadraticCurveTo(320 + ox, 304 + oy, 400 + ox, 128 + oy);
    ctx.quadraticCurveTo(336 + ox, 156 + oy, 276 + ox, 248 + oy);
    ctx.quadraticCurveTo(248 + ox, 296 + oy, 256 + ox, 408 + oy);
    ctx.fill();

    ctx.strokeStyle = '#143827';
    ctx.lineWidth = 6;
    for (let f = 0; f < 5; f++) {
      const t = f * 30;
      ctx.beginPath();
      ctx.moveTo(256 + ox - 14, 348 + oy - t * 1.15);
      ctx.lineTo(144 + ox + f * 18, 174 + oy + t * 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(256 + ox + 14, 348 + oy - t * 1.15);
      ctx.lineTo(368 + ox - f * 18, 174 + oy + t * 0.85);
      ctx.stroke();
    }
  };
  drawWing('#1d5699', -16, -8);
  drawWing('#f5f8fc', 12, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHairTexture(baseHex: string, highlightHex: string, shadowHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, shadowHex);
  bg.addColorStop(0.28, baseHex);
  bg.addColorStop(0.54, highlightHex);
  bg.addColorStop(0.76, baseHex);
  bg.addColorStop(1, shadowHex);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 160; i++) {
    const x = (i * 17 + (i % 7) * 5) % 256;
    const bright = i % 3 === 0;
    ctx.strokeStyle = bright ? 'rgba(130, 98, 82, 0.22)' : 'rgba(12, 8, 7, 0.28)';
    ctx.lineWidth = bright ? 1.5 : 2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (i % 5) - 2, 170, x - (i % 5) + 2, 340, x, 512);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

let cachedWoundTex: THREE.CanvasTexture | null = null;
function getWoundTexture(): THREE.CanvasTexture {
  if (cachedWoundTex) return cachedWoundTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  // Outer dried-crimson smear halo
  const halo = ctx.createRadialGradient(128, 64, 12, 128, 64, 120);
  halo.addColorStop(0, 'rgba(92, 6, 8, 0.92)');
  halo.addColorStop(0.42, 'rgba(128, 12, 16, 0.62)');
  halo.addColorStop(0.75, 'rgba(72, 4, 6, 0.22)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.save();
  ctx.translate(128, 64);
  ctx.scale(1.0, 0.44);
  ctx.translate(-128, -64);
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 256, 128);
  ctx.restore();

  // Sharp tapered diagonal blade gash
  ctx.fillStyle = '#1f0203';
  ctx.beginPath();
  ctx.moveTo(10, 64);
  ctx.quadraticCurveTo(128, 28, 246, 64);
  ctx.quadraticCurveTo(128, 100, 10, 64);
  ctx.closePath();
  ctx.fill();

  // Raw arterial red inner muscle strip
  ctx.fillStyle = '#b91019';
  ctx.beginPath();
  ctx.moveTo(30, 64);
  ctx.quadraticCurveTo(128, 42, 226, 64);
  ctx.quadraticCurveTo(128, 86, 30, 64);
  ctx.closePath();
  ctx.fill();

  // Hot glowing edge near center (Titan heat / regeneration)
  const core = ctx.createLinearGradient(50, 64, 206, 64);
  core.addColorStop(0, 'rgba(255,70,56,0)');
  core.addColorStop(0.5, 'rgba(255,112,84,0.88)');
  core.addColorStop(1, 'rgba(255,70,56,0)');
  ctx.strokeStyle = core;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(48, 64);
  ctx.quadraticCurveTo(128, 56, 208, 64);
  ctx.stroke();

  // Drip streaks below gash
  ctx.strokeStyle = 'rgba(130, 8, 12, 0.72)';
  for (let i = 0; i < 6; i++) {
    const dx = 62 + i * 26;
    const len = 18 + (i % 3) * 14;
    ctx.lineWidth = 2.5 + (i % 2);
    ctx.beginPath();
    ctx.moveTo(dx, 68);
    ctx.lineTo(dx + (i % 2 === 0 ? -3 : 3), 68 + len);
    ctx.stroke();
  }

  cachedWoundTex = new THREE.CanvasTexture(canvas);
  cachedWoundTex.colorSpace = THREE.SRGBColorSpace;
  return cachedWoundTex;
}

let cachedNapeWoundTex: THREE.CanvasTexture | null = null;
function getNapeCritWoundTexture(): THREE.CanvasTexture {
  if (cachedNapeWoundTex) return cachedNapeWoundTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  const halo = ctx.createRadialGradient(128, 64, 10, 128, 64, 120);
  halo.addColorStop(0, 'rgba(130, 8, 12, 0.96)');
  halo.addColorStop(0.5, 'rgba(180, 18, 22, 0.58)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 256, 128);

  // Crossed X critical nape slash mask
  const drawCrossSlash = (angle: number) => {
    ctx.save();
    ctx.translate(128, 64);
    ctx.rotate(angle);
    ctx.fillStyle = '#190102';
    ctx.beginPath();
    ctx.moveTo(-110, 0);
    ctx.quadraticCurveTo(0, -24, 110, 0);
    ctx.quadraticCurveTo(0, 24, -110, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#d91620';
    ctx.beginPath();
    ctx.moveTo(-88, 0);
    ctx.quadraticCurveTo(0, -13, 88, 0);
    ctx.quadraticCurveTo(0, 13, -88, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 165, 120, 0.92)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-66, 0);
    ctx.lineTo(66, 0);
    ctx.stroke();
    ctx.restore();
  };
  drawCrossSlash(0.32);
  drawCrossSlash(-0.36);

  cachedNapeWoundTex = new THREE.CanvasTexture(canvas);
  cachedNapeWoundTex.colorSpace = THREE.SRGBColorSpace;
  return cachedNapeWoundTex;
}

let cachedWoundNormalTex: THREE.CanvasTexture | null = null;
function getWoundNormalTexture(): THREE.CanvasTexture {
  if (cachedWoundNormalTex) return cachedWoundNormalTex;
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const ny = (y / (h - 1)) * 2 - 1;
    for (let x = 0; x < w; x++) {
      const nx = (x / (w - 1)) * 2 - 1;
      const taper = Math.max(0.05, 1 - nx * nx * 0.92);
      const dist = ny / taper;
      // Raised lip normal ridges flanking recessed central cavity
      let gx = 0;
      let gy = 0;
      const lipBand = Math.exp(-Math.pow((Math.abs(dist) - 0.56) / 0.24, 2));
      if (Math.abs(dist) < 1.15) {
        gy = Math.sign(dist) * (Math.abs(dist) < 0.52 ? -0.68 : 0.54) * lipBand;
        gx = nx * 0.16 * lipBand;
      }
      const gz = Math.sqrt(Math.max(0.1, 1 - gx * gx - gy * gy));
      const idx = (y * w + x) * 4;
      img.data[idx] = Math.round((gx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((gy * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((gz * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  cachedWoundNormalTex = new THREE.CanvasTexture(canvas);
  return cachedWoundNormalTex;
}

let cachedWoundRoughTex: THREE.CanvasTexture | null = null;
function getWoundRoughnessTexture(): THREE.CanvasTexture {
  if (cachedWoundRoughTex) return cachedWoundRoughTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  // Dry outer rim -> wet glossy interior cavity
  ctx.fillStyle = '#cfcfcf';
  ctx.fillRect(0, 0, 256, 128);
  const grad = ctx.createRadialGradient(128, 64, 10, 128, 64, 118);
  grad.addColorStop(0, '#121212');
  grad.addColorStop(0.45, '#2b2b2b');
  grad.addColorStop(0.78, '#8a8a8a');
  grad.addColorStop(1, '#d8d8d8');
  ctx.save();
  ctx.translate(128, 64);
  ctx.scale(1.0, 0.48);
  ctx.translate(-128, -64);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  ctx.restore();
  cachedWoundRoughTex = new THREE.CanvasTexture(canvas);
  return cachedWoundRoughTex;
}

export function getTitanJointPivot(rig: TitanJoints, zone: TitanJointZone): THREE.Group {
  switch (zone) {
    case 'l_knee':
      return rig.l_knee;
    case 'r_knee':
      return rig.r_knee;
    case 'l_ankle':
      return rig.l_ankle;
    case 'r_ankle':
      return rig.r_ankle;
    case 'l_shoulder':
      return rig.l_shoulder;
    case 'r_shoulder':
      return rig.r_shoulder;
    case 'l_elbow':
      return rig.l_elbow;
    case 'r_elbow':
      return rig.r_elbow;
    case 'head':
      return rig.head;
    case 'nape':
    case 'torso':
    default:
      return rig.torso;
  }
}

export interface AttachWoundOptions {
  isNapeCrit?: boolean;
  bladeTangent?: { x: number; y: number; z: number };
  hitNormal?: { x: number; y: number; z: number };
  depth?: number;
}

export interface AttachedTitanWound {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  zone: TitanJointZone;
  baseScaleX: number;
  baseScaleY: number;
  isNapeCrit: boolean;
}

export function attachTitanWound(
  rig: TitanJoints,
  zone: TitanJointZone,
  angleDeg: number,
  lengthScale: number,
  options?: AttachWoundOptions
): AttachedTitanWound {
  const pivot = getTitanJointPivot(rig, zone);
  const s = rig.heightM / 15.0;
  const isNapeCrit = Boolean(options?.isNapeCrit || zone === 'nape');
  const depthScale = clamp(options?.depth ?? (isNapeCrit ? 1.35 : 1.0), 0.6, 2.0);
  const wWidth =
    (zone === 'torso' ? 2.8 : zone === 'nape' ? 2.35 : zone === 'head' ? 1.8 : 1.75) *
    lengthScale *
    s;
  const wHeight = wWidth * (isNapeCrit ? 0.52 : 0.44);
  const geo = new THREE.PlaneGeometry(wWidth, wHeight, 8, 2);
  // Gently wrap slash ribbon around curved cylindrical limb surface
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const nx = x / (wWidth * 0.5);
    pos.setZ(i, -nx * nx * wWidth * 0.14);
  }
  geo.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    map: isNapeCrit ? getNapeCritWoundTexture() : getWoundTexture(),
    normalMap: getWoundNormalTexture(),
    normalScale: new THREE.Vector2(1.4 * depthScale, 1.8 * depthScale),
    roughnessMap: getWoundRoughnessTexture(),
    roughness: 0.48,
    metalness: 0.08,
    emissive: new THREE.Color(isNapeCrit ? 0xff4b2b : 0x6b0b0c),
    emissiveIntensity: isNapeCrit ? 0.85 : 0.24,
    transparent: true,
    opacity: 0.96,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = 4;
  if (zone === 'l_knee' || zone === 'r_knee') {
    const wSide = zone === 'l_knee' ? -0.14 * s : 0.14 * s;
    mesh.position.set(wSide, 0.04 * s, -0.92 * s);
    mesh.rotation.set(0.08, Math.PI + (zone === 'l_knee' ? -0.22 : 0.22), angleDeg * DEG);
  } else if (zone === 'l_ankle' || zone === 'r_ankle') {
    mesh.position.set(0, 0.15 * s, 0.76 * s);
    mesh.rotation.set(0, 0, angleDeg * DEG);
  } else if (zone === 'nape') {
    mesh.position.set(0, 1.85 * s, 1.15 * s);
    mesh.rotation.set(0, 0, angleDeg * DEG);
  } else if (zone === 'l_shoulder' || zone === 'r_shoulder') {
    const sx = zone === 'l_shoulder' ? -0.92 * s : 0.92 * s;
    mesh.position.set(sx, -0.25 * s, -0.62 * s);
    mesh.rotation.set(0, Math.PI + (zone === 'l_shoulder' ? 0.45 : -0.45), angleDeg * DEG);
  } else if (zone === 'l_elbow' || zone === 'r_elbow') {
    mesh.position.set(0, -0.1 * s, -0.68 * s);
    mesh.rotation.set(0, Math.PI, angleDeg * DEG);
  } else if (zone === 'head') {
    mesh.position.set(0, 1.3 * s, -1.32 * s);
    mesh.rotation.set(0, Math.PI, -8 * DEG);
  } else {
    mesh.position.set(0, 1.25 * s, -1.68 * s);
    mesh.rotation.set(0, Math.PI, angleDeg * DEG);
  }

  // Optional precise alignment to blade_tangent & hit_normal on surface plane
  if (options?.bladeTangent && options?.hitNormal) {
    const nVec = new THREE.Vector3(options.hitNormal.x, options.hitNormal.y, options.hitNormal.z);
    if (nVec.lengthSq() > 0.001) {
      nVec.normalize();
      const tVec = new THREE.Vector3(
        options.bladeTangent.x,
        options.bladeTangent.y,
        options.bladeTangent.z
      );
      tVec.addScaledVector(nVec, -tVec.dot(nVec));
      if (tVec.lengthSq() > 0.001) {
        tVec.normalize();
        const upAxis = new THREE.Vector3().crossVectors(nVec, tVec).normalize();
        const basis = new THREE.Matrix4().makeBasis(tVec, upAxis, nVec);
        mesh.quaternion.setFromRotationMatrix(basis);
      }
    }
  }

  pivot.add(mesh);
  return {
    mesh,
    material,
    zone,
    baseScaleX: 1,
    baseScaleY: 1,
    isNapeCrit,
  };
}

function buildHandBlade(
  parent: THREE.Group,
  name: string,
  sideSign: number,
  matGrip: THREE.Material,
  matGunmetal: THREE.Material,
  matSteel: THREE.Material,
  matEdge: THREE.Material,
  matNotch: THREE.Material,
  matBrass: THREE.Material
): THREE.Group {
  const pivot = addPivot(parent, name, 0, -0.06, -0.025);
  pivot.rotation.set(-12 * DEG, sideSign * -22 * DEG, 0);

  // Ergonomic anime ODM trigger grip + braided leather contour + brake trigger + gas rods
  addLoft(
    pivot,
    'Grip',
    [
      { y: -0.032, rx: 0.02, rz: 0.125 },
      { y: -0.012, rx: 0.024, rz: 0.132 },
      { y: 0.012, rx: 0.026, rz: 0.134 },
      { y: 0.034, rx: 0.022, rz: 0.122 },
    ],
    matGrip,
    14,
    0,
    0,
    -0.025
  );
  addMesh(pivot, 'TriggerLever', new THREE.BoxGeometry(0.016, 0.056, 0.145), matGunmetal, 0, -0.044, -0.078, 16, 0, 0);
  addMesh(pivot, 'HandGuardBar', new THREE.BoxGeometry(0.016, 0.02, 0.22), matSteel, 0, -0.066, -0.03, 0, 0, 0);
  addLoft(
    pivot,
    'Guard',
    [
      { y: -0.062, rx: 0.034, rz: 0.022 },
      { y: -0.02, rx: 0.054, rz: 0.026 },
      { y: 0.025, rx: 0.056, rz: 0.026 },
      { y: 0.06, rx: 0.038, rz: 0.022 },
    ],
    matGunmetal,
    14,
    0,
    0.008,
    -0.145
  );
  addCyl(pivot, 'BrakeArmL', 0.01, 0.012, 0.19, sideSign * 0.034, 0.045, -0.042, matSteel, 90, 0, 0, 10);
  addCyl(pivot, 'GasRod', 0.007, 0.007, 0.21, sideSign * -0.03, -0.025, -0.03, matBrass, 90, 0, 0, 10);
  addSphere(pivot, 'Pommel', 0.032, 0.85, 1.05, 0.72, 0, 0, 0.105, matSteel, 12, 10);
  addMesh(pivot, 'PommelRing', new THREE.TorusGeometry(0.022, 0.006, 8, 14), matBrass, 0, -0.008, 0.125, 0, 90, 0);

  // Gleaming hollow-ground diamond-beveled snap-blade (1.06 m)
  const bladeGeo = createSnapBladeGeometry(1.06, 0.088, 0.025);
  addMesh(pivot, 'BladeMesh', bladeGeo, matSteel, 0, 0, -0.145);
  const edgeGeo = createSnapBladeGeometry(1.056, 0.026, 0.014);
  addMesh(pivot, 'BladeEdge', edgeGeo, matEdge, 0, -0.029, -0.145);
  // 6 authentic diagonal snap-blade segment grooves
  for (let ni = 0; ni < 6; ni++) {
    addMesh(pivot, `SnapNotch_${ni}`, new THREE.BoxGeometry(0.03, 0.072, 0.009), matNotch, 0, 0.008, -0.27 - ni * 0.148, 16, 0, 0);
  }
  return pivot;
}

export function buildScoutRig(maxAnisotropy: number): ScoutJoints {
  const root = new THREE.Group();
  root.name = 'ScoutProceduralRig';

  const jacketTex = createJacketTexture(maxAnisotropy);
  const eyeTex = createAnimeEyeTexture('#0f7c61', '#38eab3');
  const hairTex = createHairTexture('#261c18', '#523c31', '#140e0c');
  const gaugeTex = createGaugeTexture();
  const wingsTex = createWingsCrestTexture();
  const slashTexCyan = createSlashTrailTexture('#ffffff', '#63f5dc');
  const slashTexGold = createSlashTrailTexture('#fffdf0', '#6ef5ff');

  const matJacket = makeMat(0x8e5934, 0.76, 0.04, 0, 0, jacketTex);
  const matJacketDark = makeMat(0x5c361e, 0.78, 0.05);
  const matShirt = makeMat(0xf0eadb, 0.85);
  const matCravat = makeMat(0xf6f6f2, 0.82);
  const matPants = makeMat(0xf1ece0, 0.86);
  const matLeather = makeMat(0x362115, 0.52, 0.08);
  const matBoot = makeMat(0x281710, 0.46, 0.1);
  const matCloak = makeMat(0x1a5f3e, 0.84, 0);
  const matSkin = makeMat(0xf5cbb0, 0.58);
  const matHair = makeMat(0xffffff, 0.42, 0.1, 0, 0, hairTex);
  const matHairDark = makeMat(0x1a1310, 0.46, 0.08);
  const matEye = new THREE.MeshBasicMaterial({
    map: eyeTex,
    transparent: true,
    alphaTest: 0.15,
    side: THREE.DoubleSide,
  });
  const matSteel = makeMat(0xe5effa, 0.12, 0.96);
  const matEdge = makeMat(0xf8fdff, 0.06, 0.98, 0xa8e2ff, 0.42);
  const matNotch = makeMat(0x343e4a, 0.36, 0.78);
  const matGunmetal = makeMat(0x424c58, 0.3, 0.84);
  const matGrip = makeMat(0x1a1c21, 0.48, 0.46);
  const matBrass = makeMat(0xcfa14b, 0.28, 0.86);
  const matCopper = makeMat(0x9b6442, 0.36, 0.78);
  const matGauge = new THREE.MeshStandardMaterial({ map: gaugeTex, roughness: 0.25, metalness: 0.2 });
  const matWingsCrest = new THREE.MeshStandardMaterial({
    map: wingsTex,
    transparent: true,
    roughness: 0.7,
    metalness: 0.04,
    alphaTest: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const hipsBaseY = 0.84;
  const hips = addPivot(root, 'Hips', 0, hipsBaseY, 0);

  // High-poly sculpted pelvis + tailored cream riding breeches
  addLoft(
    hips,
    'PelvisMesh',
    [
      { y: -0.075, rx: 0.156, rz: 0.1, backScale: 1.18 },
      { y: -0.015, rx: 0.17, rz: 0.109, backScale: 1.2 },
      { y: 0.045, rx: 0.168, rz: 0.108, backScale: 1.15 },
      { y: 0.095, rx: 0.152, rz: 0.096 },
    ],
    matPants,
    24
  );
  // Wide leather waist belt + sculpted double-prong steel buckle + side harness rings
  addLoft(
    hips,
    'WaistBelt',
    [
      { y: 0.048, rx: 0.175, rz: 0.114 },
      { y: 0.08, rx: 0.178, rz: 0.116 },
      { y: 0.112, rx: 0.17, rz: 0.11 },
    ],
    matLeather,
    24
  );
  addMesh(hips, 'BeltBuckle', new THREE.BoxGeometry(0.074, 0.06, 0.028), matSteel, 0, 0.08, -0.114);
  addMesh(hips, 'BeltBuckleIn', new THREE.BoxGeometry(0.048, 0.036, 0.032), matLeather, 0, 0.08, -0.114);
  addMesh(hips, 'BeltRingL', new THREE.TorusGeometry(0.028, 0.007, 8, 16), matSteel, -0.175, 0.072, 0.015, 0, 90, 0);
  addMesh(hips, 'BeltRingR', new THREE.TorusGeometry(0.028, 0.007, 8, 16), matSteel, 0.175, 0.072, 0.015, 0, 90, 0);

  // Iconic Survey Corps flared pleated leather hip-skirts (side & back panels)
  const skirt_l = addPivot(hips, 'SkirtL', -0.152, 0.068, 0);
  addMesh(skirt_l, 'SkirtMeshL', createDrapedPanelGeometry(0.22, 0.3, 0.23, 0.016, 0.012, 0.022, 6, 10, 0.008, 4), matLeather, -0.015, 0, 0, 0, -90, -11);
  const skirt_r = addPivot(hips, 'SkirtR', 0.152, 0.068, 0);
  addMesh(skirt_r, 'SkirtMeshR', createDrapedPanelGeometry(0.22, 0.3, 0.23, 0.016, 0.012, 0.022, 6, 10, 0.008, 4), matLeather, 0.015, 0, 0, 0, 90, 11);
  addMesh(hips, 'SkirtBack', createDrapedPanelGeometry(0.28, 0.36, 0.24, 0.015, 0.026, 0.024, 6, 10, 0.01, 4), matLeather, 0, 0.068, 0.105, -8, 0, 0);

  // Athletic tapered waist & crisp white pleated dress shirt
  const waist = addPivot(hips, 'Waist', 0, 0.09, 0);
  addLoft(
    waist,
    'WaistShirt',
    [
      { y: -0.012, rx: 0.148, rz: 0.098 },
      { y: 0.035, rx: 0.138, rz: 0.092 },
      { y: 0.075, rx: 0.14, rz: 0.094 },
      { y: 0.112, rx: 0.152, rz: 0.098 },
    ],
    matShirt,
    24
  );

  // Mid-torso with authentic criss-crossing AoT leather harness straps
  const torso = addPivot(waist, 'Torso', 0, 0.09, 0);
  addLoft(
    torso,
    'ShirtMid',
    [
      { y: -0.012, rx: 0.152, rz: 0.098 },
      { y: 0.05, rx: 0.162, rz: 0.104, frontScale: 1.07 },
      { y: 0.1, rx: 0.172, rz: 0.108, frontScale: 1.08 },
      { y: 0.135, rx: 0.178, rz: 0.112 },
    ],
    matShirt,
    24
  );
  // Crisp diagonal X harness straps + center buckle + brass rivets
  addMesh(torso, 'HarnessXL', new THREE.BoxGeometry(0.032, 0.32, 0.228), matLeather, -0.06, 0.095, 0, 0, 0, -24);
  addMesh(torso, 'HarnessXR', new THREE.BoxGeometry(0.032, 0.32, 0.228), matLeather, 0.06, 0.095, 0, 0, 0, 24);
  addMesh(torso, 'HarnessCenter', new THREE.BoxGeometry(0.044, 0.044, 0.02), matBrass, 0, 0.11, -0.115);

  // Iconic cropped waist-length brown Survey Corps jacket with lapels, buttons & Wings crest!
  const chest = addPivot(torso, 'Chest', 0, 0.11, 0);
  addLoft(
    chest,
    'JacketBody',
    [
      { y: -0.025, rx: 0.18, rz: 0.114 },
      { y: 0.035, rx: 0.194, rz: 0.12, frontScale: 1.1 },
      { y: 0.1, rx: 0.212, rz: 0.126, frontScale: 1.14, backScale: 1.08 },
      { y: 0.165, rx: 0.224, rz: 0.124, frontScale: 1.1, backScale: 1.12 },
      { y: 0.22, rx: 0.212, rz: 0.116, backScale: 1.08 },
      { y: 0.258, rx: 0.156, rz: 0.096 },
    ],
    matJacket,
    28
  );
  // Bottom cropped jacket trim band
  addLoft(
    chest,
    'JacketHem',
    [
      { y: -0.032, rx: 0.184, rz: 0.118 },
      { y: -0.008, rx: 0.186, rz: 0.119 },
    ],
    matJacketDark,
    24
  );
  // Open white shirt front V + sculpted jacket lapels + brass buttons
  addMesh(chest, 'ShirtFront', createDrapedPanelGeometry(0.118, 0.068, 0.24, 0.018, 0, 0.01, 4, 6, 0.004, 3), matShirt, 0, 0.23, -0.132, 0, 180, 0);
  addMesh(chest, 'LapelL', createDrapedPanelGeometry(0.055, 0.038, 0.16, 0.014, -0.006, 0.005, 3, 4, 0, 1), matJacketDark, -0.062, 0.235, -0.132, 4, 168, -22);
  addMesh(chest, 'LapelR', createDrapedPanelGeometry(0.055, 0.038, 0.16, 0.014, -0.006, 0.005, 3, 4, 0, 1), matJacketDark, 0.062, 0.235, -0.132, 4, -168, 22);
  // Tiny Wings of Freedom left-chest patch
  addMesh(chest, 'ChestWingsPatch', new THREE.PlaneGeometry(0.068, 0.072), matWingsCrest, -0.105, 0.14, -0.134, -4, 180, 0);
  // Brass jacket buttons
  for (let bi = 0; bi < 3; bi++) {
    addSphere(chest, `BtnL_${bi}`, 0.008, 1, 1, 0.55, -0.052, 0.04 + bi * 0.045, -0.134, matBrass, 8, 6);
    addSphere(chest, `BtnR_${bi}`, 0.008, 1, 1, 0.55, 0.052, 0.04 + bi * 0.045, -0.134, matBrass, 8, 6);
  }
  // Stand-up open jacket collar + iconic white Levi/Scout cravat neck ascot!
  addLoft(
    chest,
    'Collar',
    [
      { y: 0.238, rx: 0.118, rz: 0.098 },
      { y: 0.275, rx: 0.108, rz: 0.092 },
      { y: 0.302, rx: 0.1, rz: 0.088 },
    ],
    matJacket,
    20
  );
  addLoft(
    chest,
    'CravatBand',
    [
      { y: 0.24, rx: 0.092, rz: 0.082 },
      { y: 0.27, rx: 0.084, rz: 0.076 },
      { y: 0.296, rx: 0.086, rz: 0.078 },
    ],
    matCravat,
    18
  );
  addMesh(chest, 'CravatFold', createDrapedPanelGeometry(0.068, 0.046, 0.125, 0.022, -0.015, 0.012, 4, 6, 0.006, 3), matCravat, 0, 0.265, -0.088, 16, 180, 0);
  // Back Wings of Freedom crest beneath cape
  addMesh(chest, 'BackWingsBadge', new THREE.PlaneGeometry(0.14, 0.145), matWingsCrest, 0, 0.12, 0.134, 0, 0, 0);

  // High-poly 3-segment sweeping curved & pleated Survey Corps cape + hood mantle + brass clasp!
  const cape_upper = addPivot(chest, 'CapeUpper', 0, 0.258, 0.185);
  addLoft(
    cape_upper,
    'CapeMantle',
    [
      { y: -0.068, rx: 0.262, rz: 0.128, ox: 0, oz: -0.062 },
      { y: -0.02, rx: 0.252, rz: 0.122, ox: 0, oz: -0.066 },
      { y: 0.02, rx: 0.228, rz: 0.112, ox: 0, oz: -0.07 },
      { y: 0.056, rx: 0.138, rz: 0.088, ox: 0, oz: -0.075 },
    ],
    matCloak,
    24
  );
  // Brass cape clasp on front chest
  addMesh(cape_upper, 'CapeClasp', new THREE.BoxGeometry(0.055, 0.028, 0.022), matBrass, 0, 0.008, -0.255);
  addMesh(
    cape_upper,
    'CapeUpperMesh',
    createDrapedPanelGeometry(0.47, 0.52, 0.29, 0.02, 0.032, 0.048, 8, 16, 0.014, 5),
    matCloak,
    0,
    -0.01,
    0.012
  );
  const cape_mid = addPivot(cape_upper, 'CapeMid', 0, -0.245, 0.036);
  addMesh(
    cape_mid,
    'CapeMidMesh',
    createDrapedPanelGeometry(0.52, 0.585, 0.29, 0.018, 0.032, 0.052, 8, 16, 0.016, 5),
    matCloak
  );
  addMesh(cape_mid, 'CapeEmblemShield', new THREE.PlaneGeometry(0.255, 0.255), matWingsCrest, 0, -0.125, 0.068, -5, 0, 0);
  const cape_lower = addPivot(cape_mid, 'CapeLower', 0, -0.245, 0.028);
  addMesh(
    cape_lower,
    'CapeLowerMesh',
    createDrapedPanelGeometry(0.585, 0.67, 0.305, 0.016, 0.038, 0.058, 8, 16, 0.019, 5),
    matCloak
  );

  // High-poly neck + ANIME-FAITHFUL SCULPTED HEAD (sharp V-jaw, ears, glossy anime eyes, layered Levi/Eren hair!)
  const neck = addPivot(chest, 'Neck', 0, 0.27, 0);
  addLoft(
    neck,
    'NeckMesh',
    [
      { y: -0.01, rx: 0.064, rz: 0.06 },
      { y: 0.055, rx: 0.053, rz: 0.051 },
      { y: 0.11, rx: 0.056, rz: 0.054 },
    ],
    matSkin,
    18
  );

  const head = addPivot(neck, 'Head', 0, 0.095, 0);
  // Sculpted handsome anime Eren Yeager face: crisp V-jaw, refined cheekbones, slender nose, expressive eyes
  addLoft(
    head,
    'HeadSculpt',
    [
      { y: -0.018, rx: 0.036, rz: 0.052, oz: -0.025 }, // sharp handsome chin
      { y: 0.014, rx: 0.068, rz: 0.08, oz: -0.016, frontScale: 1.07 }, // clean tapered jawline
      { y: 0.052, rx: 0.095, rz: 0.102, oz: -0.008, frontScale: 1.06 }, // sleek cheeks
      { y: 0.096, rx: 0.112, rz: 0.116, oz: -0.002, frontScale: 1.05 }, // sculpted cheekbones
      { y: 0.144, rx: 0.117, rz: 0.121, frontScale: 1.03 }, // brow bone
      { y: 0.194, rx: 0.112, rz: 0.118 },
      { y: 0.232, rx: 0.086, rz: 0.095 },
      { y: 0.254, rx: 0.036, rz: 0.042 },
    ],
    matSkin,
    36
  );
  // Sculpted ears tucked nicely behind side hair locks
  addSphere(head, 'EarL', 0.025, 0.42, 1.18, 0.78, -0.113, 0.104, 0.012, matSkin, 14, 10);
  addSphere(head, 'EarR', 0.025, 0.42, 1.18, 0.78, 0.113, 0.104, 0.012, matSkin, 14, 10);
  // Sharp anime nose bridge & confident subtle smirk line
  addMesh(head, 'Nose', createCurvedSpikeGeometry(0.009, 0.015, 0.042, 0, -0.018, 10, 6), matSkin, 0, 0.114, -0.118, 16, 0, 0);
  const mouthCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.022, 0.046, -0.107),
    new THREE.Vector3(0, 0.043, -0.111),
    new THREE.Vector3(0.023, 0.048, -0.106),
  ]);
  addMesh(head, 'MouthLine', new THREE.TubeGeometry(mouthCurve, 12, 0.0022, 6, false), matHairDark);
  addMesh(head, 'LowerLipShade', new THREE.BoxGeometry(0.018, 0.0028, 0.004), makeMat(0xca8b78, 0.6), 0, 0.036, -0.107);

  // Vivid emerald-turquoise Eren Yeager anime eyes facing -Z cleanly outside HeadSculpt!
  const eyeCurveGeoL = new THREE.PlaneGeometry(0.06, 0.044, 8, 4);
  const eyeCurveGeoR = new THREE.PlaneGeometry(0.06, 0.044, 8, 4);
  for (const g of [eyeCurveGeoL, eyeCurveGeoR]) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const ex = pos.getX(i);
      pos.setZ(i, -(ex * ex) * 3.8);
    }
    g.computeVertexNormals();
  }
  // Flip right eye horizontally so outer tapered wing angles up toward temple on both eyes!
  const rUv = eyeCurveGeoR.attributes.uv;
  for (let i = 0; i < rUv.count; i++) {
    rUv.setX(i, 1 - rUv.getX(i));
  }
  const eyeL = addMesh(head, 'EyeL', eyeCurveGeoL, matEye, -0.044, 0.116, -0.1235, 0, Math.PI - 0.24 * (180 / Math.PI) * 1.0, 0);
  eyeL.rotation.set(0.03, Math.PI + 0.24, -0.04);
  const eyeR = addMesh(head, 'EyeR', eyeCurveGeoR, matEye, 0.044, 0.116, -0.1235, 0, Math.PI + 0.24 * (180 / Math.PI) * 1.0, 0);
  eyeR.rotation.set(0.03, Math.PI - 0.24, 0.04);

  // Sharp confident angled Eren brows following exact 3D brow-ridge curve
  const browPtsL = [
    new THREE.Vector3(-0.014, 0.145, -0.128),
    new THREE.Vector3(-0.042, 0.151, -0.126),
    new THREE.Vector3(-0.078, 0.149, -0.112),
  ];
  const browPtsR = browPtsL.map((p) => new THREE.Vector3(-p.x, p.y, p.z));
  addMesh(head, 'BrowL', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(browPtsL), 10, 0.0042, 6, false), matHairDark);
  addMesh(head, 'BrowR', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(browPtsR), 10, 0.0042, 6, false), matHairDark);

  // CHARISMATIC ANIME EREN YEAGER HAIR: sculpted silky crown + smooth CatmullRom layered curtains!
  addLoft(
    head,
    'HairBase',
    [
      { y: 0.156, rx: 0.121, rz: 0.124, oz: 0.016, frontScale: 0.9, backScale: 1.08 },
      { y: 0.194, rx: 0.132, rz: 0.135, oz: 0.014, frontScale: 0.98, backScale: 1.08 },
      { y: 0.23, rx: 0.125, rz: 0.129, oz: 0.012, frontScale: 1.0, backScale: 1.05 },
      { y: 0.26, rx: 0.09, rz: 0.096, oz: 0.012 },
      { y: 0.278, rx: 0.04, rz: 0.045, oz: 0.012 },
    ],
    matHair,
    36
  );

  // Silky smooth layered Eren hair strands (hugging the skull cleanly — eyes & brows 100% clear!)
  const erenStrands: Array<{ pts: Array<[number, number, number]>; w: number; t: number }> = [
    // Center-parted curtain bangs sweeping gracefully OUT around both eyes
    { pts: [[-0.008, 0.246, -0.072], [-0.042, 0.228, -0.118], [-0.074, 0.184, -0.122], [-0.092, 0.136, -0.106]], w: 0.022, t: 0.011 },
    { pts: [[-0.024, 0.248, -0.06], [-0.068, 0.226, -0.106], [-0.102, 0.172, -0.102], [-0.11, 0.112, -0.082]], w: 0.024, t: 0.012 },
    { pts: [[-0.046, 0.246, -0.04], [-0.092, 0.218, -0.082], [-0.122, 0.156, -0.072], [-0.116, 0.082, -0.056]], w: 0.025, t: 0.013 },
    { pts: [[-0.064, 0.242, -0.01], [-0.114, 0.208, -0.04], [-0.132, 0.142, -0.036], [-0.118, 0.068, -0.03]], w: 0.025, t: 0.013 },
    // Right side symmetrical curtain (slightly asymmetric center part for anime charisma!)
    { pts: [[0.012, 0.247, -0.074], [0.044, 0.226, -0.12], [0.076, 0.18, -0.121], [0.094, 0.128, -0.103]], w: 0.022, t: 0.011 },
    { pts: [[0.028, 0.248, -0.06], [0.07, 0.225, -0.106], [0.104, 0.17, -0.101], [0.111, 0.108, -0.08]], w: 0.024, t: 0.012 },
    { pts: [[0.048, 0.246, -0.04], [0.094, 0.218, -0.082], [0.122, 0.154, -0.072], [0.116, 0.08, -0.054]], w: 0.025, t: 0.013 },
    { pts: [[0.064, 0.242, -0.01], [0.114, 0.208, -0.04], [0.132, 0.14, -0.034], [0.118, 0.066, -0.028]], w: 0.025, t: 0.013 },
    // Subtle anime hero forehead wisp (tucked slightly between & above the brows, NOT over eyes)
    { pts: [[-0.004, 0.252, -0.066], [0.004, 0.222, -0.124], [0.022, 0.188, -0.128], [0.016, 0.16, -0.125]], w: 0.013, t: 0.008 },
    { pts: [[0.006, 0.254, -0.06], [-0.018, 0.228, -0.12], [-0.036, 0.194, -0.126], [-0.054, 0.164, -0.121]], w: 0.014, t: 0.008 },
    // Cheek-framing fine jawline tapered locks
    { pts: [[-0.095, 0.202, -0.062], [-0.118, 0.146, -0.062], [-0.106, 0.088, -0.064], [-0.084, 0.042, -0.06]], w: 0.016, t: 0.01 },
    { pts: [[0.095, 0.202, -0.062], [0.118, 0.146, -0.062], [0.106, 0.088, -0.064], [0.084, 0.042, -0.06]], w: 0.016, t: 0.01 },
    // Sweeping silky side-temple layers hugging around the ears
    { pts: [[-0.072, 0.24, 0.024], [-0.126, 0.204, 0.01], [-0.136, 0.138, 0.016], [-0.118, 0.068, 0.034]], w: 0.026, t: 0.014 },
    { pts: [[0.072, 0.24, 0.024], [0.126, 0.204, 0.01], [0.136, 0.138, 0.016], [0.118, 0.068, 0.034]], w: 0.026, t: 0.014 },
    // Layered crown volume swooping naturally back (zero stiff wings!)
    { pts: [[-0.012, 0.264, -0.042], [-0.048, 0.278, -0.006], [-0.082, 0.262, 0.056], [-0.092, 0.208, 0.118]], w: 0.032, t: 0.016 },
    { pts: [[0.012, 0.264, -0.042], [0.048, 0.278, -0.006], [0.082, 0.262, 0.056], [0.092, 0.208, 0.118]], w: 0.032, t: 0.016 },
    { pts: [[-0.008, 0.268, -0.016], [-0.028, 0.286, 0.032], [-0.048, 0.258, 0.096], [-0.054, 0.194, 0.138]], w: 0.034, t: 0.017 },
    { pts: [[0.008, 0.268, -0.016], [0.028, 0.286, 0.032], [0.048, 0.258, 0.096], [0.054, 0.194, 0.138]], w: 0.034, t: 0.017 },
    { pts: [[0, 0.272, 0.0], [0, 0.288, 0.048], [0, 0.254, 0.112], [0, 0.184, 0.146]], w: 0.036, t: 0.018 },
  ];
  erenStrands.forEach((s, i) => {
    addMesh(head, `HairLock_${i}`, createTaperedStrandGeo(s.pts, s.w, s.t, 12, 8), matHair);
  });

  // Dynamic feathered nape strands swaying gently in wind / movement
  const hair_back = addPivot(head, 'HairBackPivot', 0, 0.196, 0.104);
  for (let i = -4; i <= 4; i++) {
    const t = i / 4;
    const x = i * 0.024;
    const zBase = -Math.abs(t) * 0.022;
    addMesh(
      hair_back,
      `HairBackLock_${i + 4}`,
      createTaperedStrandGeo(
        [
          [x, 0.016, zBase],
          [x * 1.08, -0.045, zBase + 0.032],
          [x * 1.15, -0.112, zBase + 0.046],
          [x * 1.24, -0.168 - (1 - Math.abs(t)) * 0.028, zBase + 0.068],
        ],
        0.026,
        0.013,
        10,
        7
      ),
      matHair
    );
  }

  // Arms: epaulettes, rounded deltoids, sculpted biceps/forearms, leather cuffs & Wings sleeve patches!
  const buildArm = (sideSign: number, prefix: 'Left' | 'Right') => {
    const clavicle = addPivot(chest, `${prefix}Clavicle`, sideSign * 0.095, 0.22, 0);
    addLoft(
      clavicle,
      `Epaulet${prefix[0]}`,
      [
        { y: 0.005, rx: 0.072, rz: 0.068 },
        { y: 0.032, rx: 0.06, rz: 0.058 },
      ],
      matLeather,
      14,
      sideSign * 0.088,
      0.018,
      0
    );
    addSphere(clavicle, `EpauletBtn${prefix[0]}`, 0.009, 1, 0.6, 1, sideSign * 0.052, 0.035, 0, matBrass, 8, 6);
    const shoulder = addPivot(clavicle, `${prefix}Shoulder`, sideSign * 0.17, -0.025, 0);
    addSphere(shoulder, `Deltoid${prefix[0]}`, 0.068, 1.0, 1.15, 0.96, 0, -0.015, 0, matJacket, 16, 12);
    addLoft(
      shoulder,
      `UpperArm${prefix[0]}`,
      [
        { y: 0, rx: 0.062, rz: 0.06 },
        { y: -0.07, rx: 0.06, rz: 0.062, frontScale: 1.06 },
        { y: -0.14, rx: 0.056, rz: 0.058, frontScale: 1.08 },
        { y: -0.21, rx: 0.05, rz: 0.052 },
        { y: -0.255, rx: 0.046, rz: 0.048 },
      ],
      matJacket,
      18
    );
    // Tiny Wings of Freedom shoulder sleeve crest
    addMesh(shoulder, `SleeveCrest${prefix[0]}`, new THREE.PlaneGeometry(0.055, 0.06), matWingsCrest, sideSign * 0.061, -0.085, 0, 0, sideSign > 0 ? 90 : -90, 0);
    const elbow = addPivot(shoulder, `${prefix}Elbow`, 0, -0.255, 0);
    addSphere(elbow, `ElbowCap${prefix[0]}`, 0.048, 0.95, 0.9, 0.95, 0, 0, 0, matJacket, 12, 10);
    addLoft(
      elbow,
      `Forearm${prefix[0]}`,
      [
        { y: 0, rx: 0.051, rz: 0.052 },
        { y: -0.06, rx: 0.05, rz: 0.05 },
        { y: -0.13, rx: 0.044, rz: 0.044 },
        { y: -0.22, rx: 0.038, rz: 0.038 },
      ],
      matJacket,
      18
    );
    addLoft(
      elbow,
      `Cuff${prefix[0]}`,
      [
        { y: -0.172, rx: 0.051, rz: 0.049 },
        { y: -0.205, rx: 0.048, rz: 0.046 },
        { y: -0.224, rx: 0.044, rz: 0.042 },
      ],
      matLeather,
      16
    );
    const wrist = addPivot(elbow, `${prefix}Wrist`, 0, -0.225, 0);
    addMesh(wrist, `Hand${prefix[0]}`, createHandGeometry(0.088, 0.105, 0.082, 14), matSkin);
    // Thumb + curled finger block for crisp blade grip silhouette
    addMesh(wrist, `Thumb${prefix[0]}`, createCurvedSpikeGeometry(0.015, 0.015, 0.055, sideSign * -0.012, -0.018, 8, 4), matSkin, -sideSign * 0.038, -0.036, -0.025, 28, 0, sideSign * -22);
    return { clavicle, shoulder, elbow, wrist };
  };

  const lArm = buildArm(-1, 'Left');
  const rArm = buildArm(1, 'Right');

  // Detailed anime ODM waist winch turbine + cooling fins + exhaust nozzles + grapple anchor barrels!
  const odmCore = addPivot(torso, 'ODMCore', 0, 0.02, 0.145);
  addLoft(
    odmCore,
    'TurbineBody',
    [
      { y: -0.078, rx: 0.132, rz: 0.062 },
      { y: -0.025, rx: 0.148, rz: 0.076 },
      { y: 0.025, rx: 0.148, rz: 0.076 },
      { y: 0.074, rx: 0.125, rz: 0.058 },
    ],
    matGunmetal,
    20
  );
  // Central brass winch drum & cooling fins
  addCyl(odmCore, 'WinchDrum', 0.062, 0.062, 0.095, 0, 0.01, 0.065, matSteel, 90, 0, 0, 18);
  addCyl(odmCore, 'WinchCap', 0.032, 0.032, 0.11, 0, 0.01, 0.07, matBrass, 90, 0, 0, 14);
  for (let fi = -2; fi <= 2; fi++) {
    addMesh(odmCore, `Fin_${fi + 2}`, new THREE.BoxGeometry(0.012, 0.11, 0.055), matSteel, fi * 0.042, 0, 0.068);
  }
  addCyl(odmCore, 'NozzleL', 0.024, 0.048, 0.15, -0.088, -0.022, 0.086, matSteel, 90, -10, 0, 16);
  addCyl(odmCore, 'NozzleR', 0.024, 0.048, 0.15, 0.088, -0.022, 0.086, matSteel, 90, 10, 0, 16);
  addCyl(odmCore, 'AnchorL', 0.036, 0.036, 0.095, -0.19, 0.03, -0.04, matSteel, 0, 0, 90, 14);
  addCyl(odmCore, 'AnchorR', 0.036, 0.036, 0.095, 0.19, 0.03, -0.04, matSteel, 0, 0, 90, 14);

  // Authentic anime hip scabbards + spare stacked blades + ribbed gas cylinders + pressure gauges + fuel hoses!
  const scabbards: THREE.Group[] = [];
  const hilts: THREE.Group[] = [];
  for (let si = 0; si < 2; si++) {
    const signX = si === 0 ? -1 : 1;
    const sc = addPivot(hips, si === 0 ? 'ScabbardL' : 'ScabbardR', signX * 0.258, -0.038, 0.068);
    sc.rotation.set(-10 * DEG, signX * -8 * DEG, signX * 8 * DEG);
    addLoft(
      sc,
      'ScabbardShell',
      [
        { y: -0.35, rx: 0.048, rz: 0.085 },
        { y: -0.14, rx: 0.056, rz: 0.104 },
        { y: 0.14, rx: 0.056, rz: 0.104 },
        { y: 0.35, rx: 0.05, rz: 0.092 },
      ],
      matGunmetal,
      14,
      0,
      -0.03,
      0.08,
      90,
      0,
      0
    );
    // Scabbard reinforcement ribs & latch plates
    for (let ri = -1; ri <= 1; ri++) {
      addMesh(sc, `ScabRib_${ri + 1}`, new THREE.BoxGeometry(0.118, 0.195, 0.024), matSteel, 0, -0.03, 0.08 + ri * 0.18);
    }
    // Ribbed cylindrical gas tank + domes + brass collar + pressure gauge!
    addCyl(sc, 'GasCyl', 0.048, 0.048, 0.58, signX * 0.028, 0.1, 0.095, matSteel, 90, 0, 0, 20);
    addSphere(sc, 'GasCapF', 0.048, 1, 1, 0.62, signX * 0.028, 0.1, -0.195, matSteel, 14, 10);
    addSphere(sc, 'GasCapB', 0.048, 1, 1, 0.62, signX * 0.028, 0.1, 0.385, matSteel, 14, 10);
    addCyl(sc, 'GasCollarF', 0.052, 0.052, 0.028, signX * 0.028, 0.1, -0.14, matBrass, 90, 0, 0, 18);
    addCyl(sc, 'GasCollarB', 0.052, 0.052, 0.028, signX * 0.028, 0.1, 0.32, matBrass, 90, 0, 0, 18);
    addCyl(sc, 'GaugeHousing', 0.022, 0.022, 0.018, signX * 0.058, 0.125, -0.155, matBrass, 90, 0, 0, 12);
    addMesh(sc, 'GaugeFace', new THREE.CircleGeometry(0.018, 14), matGauge, signX * 0.058, 0.125, -0.165, 0, 180, 0);
    // Curved copper/steel fuel hose linking tank rear to back turbine
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(signX * 0.028, 0.11, 0.39),
      new THREE.Vector3(signX * -0.02, 0.17, 0.34),
      new THREE.Vector3(signX * -0.11, 0.18, 0.19),
      new THREE.Vector3(signX * -0.16, 0.14, 0.12),
    ]);
    addMesh(sc, 'GasHose', new THREE.TubeGeometry(hoseCurve, 14, 0.011, 8, false), matCopper);

    // Compact stacked spare blade stubs (zero lance protrusion!)
    addMesh(sc, 'SpareSlot', new THREE.BoxGeometry(0.098, 0.115, 0.055), matGrip, 0, -0.04, -0.265);
    for (let sp = 0; sp < 4; sp++) {
      const ox = (sp - 1.5) * 0.02;
      addMesh(sc, `SpareBlade_${sp}`, createSnapBladeGeometry(0.082, 0.05, 0.01), matSteel, ox, -0.02, -0.255);
    }

    const hilt = addPivot(sc, 'SheathedHilt', 0, -0.02, -0.32);
    addMesh(hilt, 'HiltBladeNeck', createSnapBladeGeometry(0.09, 0.058, 0.016), matEdge, 0, 0, 0.09);
    addMesh(hilt, 'HiltGuard', new THREE.BoxGeometry(0.086, 0.102, 0.028), matSteel, 0, 0, 0.01);
    addCyl(hilt, 'HiltBar', 0.026, 0.024, 0.22, 0, 0, -0.11, matGrip, 90, 0, 0, 12);
    addSphere(hilt, 'HiltPommel', 0.032, 0.85, 1.05, 0.72, 0, 0, -0.225, matSteel, 10, 8);
    hilt.visible = true;
    scabbards.push(sc);
    hilts.push(hilt);
  }

  // Hand Blades (HIDDEN at start until X / 1 or left-click combo!)
  const l_blade = buildHandBlade(lArm.wrist, 'LeftBladePivot', -1, matGrip, matGunmetal, matSteel, matEdge, matNotch, matBrass);
  const r_blade = buildHandBlade(rArm.wrist, 'RightBladePivot', 1, matGrip, matGunmetal, matSteel, matEdge, matNotch, matBrass);
  l_blade.visible = false;
  r_blade.visible = false;

  // Compact steel glint burst on draw
  const glintMat = new THREE.MeshBasicMaterial({
    color: 0xdff8ff,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glintGeo = new THREE.OctahedronGeometry(0.072, 0);
  const glint_l = new THREE.Mesh(glintGeo, glintMat);
  glint_l.position.set(0, -0.06, -0.26);
  glint_l.visible = false;
  lArm.wrist.add(glint_l);

  const glint_r = new THREE.Mesh(glintGeo, glintMat.clone());
  glint_r.position.set(0, -0.06, -0.26);
  glint_r.visible = false;
  rArm.wrist.add(glint_r);

  // Additive glowing slash arc ribbons for 3-HIT COMBO + SPIN_SLASH!
  const makeTrailMat = (tex: THREE.CanvasTexture, opacity = 0.9) =>
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

  const ribbonGeoWide = createSlashRibbonGeometry(0.95, 2.05, Math.PI * 1.15, 28, 0.22);
  const ribbonGeoRise = createSlashRibbonGeometry(0.75, 1.85, Math.PI * 1.0, 26, 0.16);

  const trail_x1 = new THREE.Mesh(ribbonGeoWide, makeTrailMat(slashTexCyan, 0.92));
  trail_x1.position.set(0, 1.12, -0.55);
  trail_x1.rotation.set(0.28, -0.3, 0.56);
  trail_x1.visible = false;
  root.add(trail_x1);

  const trail_x2 = new THREE.Mesh(ribbonGeoWide, makeTrailMat(slashTexGold, 0.92));
  trail_x2.position.set(0, 1.12, -0.55);
  trail_x2.rotation.set(0.28, 0.3, -0.56);
  trail_x2.visible = false;
  root.add(trail_x2);

  const trail_rise_l = new THREE.Mesh(ribbonGeoRise, makeTrailMat(slashTexCyan, 0.92));
  trail_rise_l.position.set(-0.42, 1.05, -0.45);
  trail_rise_l.rotation.set(1.25, -0.18, 1.25);
  trail_rise_l.visible = false;
  root.add(trail_rise_l);

  const trail_rise_r = new THREE.Mesh(ribbonGeoRise, makeTrailMat(slashTexGold, 0.92));
  trail_rise_r.position.set(0.42, 1.05, -0.45);
  trail_rise_r.rotation.set(1.25, 0.18, -1.25);
  trail_rise_r.visible = false;
  root.add(trail_rise_r);

  const ringMat = new THREE.MeshBasicMaterial({
    map: slashTexCyan,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const slash_ring = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.24, 12, 48), ringMat);
  slash_ring.position.set(0, 0.95, 0);
  slash_ring.rotation.x = Math.PI / 2;
  slash_ring.visible = false;
  root.add(slash_ring);

  const vortexMat = new THREE.MeshBasicMaterial({
    map: slashTexGold,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const slash_vortex = new THREE.Mesh(createSlashRibbonGeometry(1.05, 2.38, Math.PI * 1.9, 40, 0.55), vortexMat);
  slash_vortex.position.set(0, 1.05, 0);
  slash_vortex.visible = false;
  root.add(slash_vortex);

  const helixMatA = new THREE.MeshBasicMaterial({
    map: slashTexCyan,
    color: 0x45d6f5,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const slash_helix_a = new THREE.Mesh(
    createSlashRibbonGeometry(0.95, 2.15, Math.PI * 2.2, 40, 0.72),
    helixMatA
  );
  slash_helix_a.position.set(0, 1.08, 0);
  slash_helix_a.visible = false;
  root.add(slash_helix_a);

  const helixMatB = new THREE.MeshBasicMaterial({
    map: slashTexGold,
    color: 0xf5c453,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const slash_helix_b = new THREE.Mesh(
    createSlashRibbonGeometry(0.95, 2.15, Math.PI * 2.2, 40, -0.72),
    helixMatB
  );
  slash_helix_b.position.set(0, 1.08, 0);
  slash_helix_b.visible = false;
  root.add(slash_helix_b);

  const shockMat = new THREE.MeshBasicMaterial({
    color: 0xdffaff,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shock_ring = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.075, 10, 44), shockMat);
  shock_ring.position.set(0, 1.05, 0);
  shock_ring.rotation.x = Math.PI / 2;
  shock_ring.visible = false;
  root.add(shock_ring);

  // Legs: tailored cream riding breeches + wrapping leather thigh harness + knee-high riding boots (exact y = 0.00 m!)
  const buildLeg = (sideSign: number, prefix: 'Left' | 'Right') => {
    const hip = addPivot(hips, `${prefix}Hip`, sideSign * 0.105, -0.02, 0);
    addLoft(
      hip,
      `Thigh${prefix[0]}`,
      [
        { y: 0.025, rx: 0.088, rz: 0.094, backScale: 1.18 },
        { y: -0.09, rx: 0.088, rz: 0.092, frontScale: 1.08 },
        { y: -0.2, rx: 0.082, rz: 0.086, frontScale: 1.12 },
        { y: -0.31, rx: 0.072, rz: 0.075 },
        { y: -0.39, rx: 0.066, rz: 0.068 },
      ],
      matPants,
      20
    );
    // Double wrapping leather thigh harness straps + brass buckles
    addLoft(
      hip,
      `StrapTop${prefix[0]}`,
      [
        { y: -0.1, rx: 0.091, rz: 0.096 },
        { y: -0.132, rx: 0.09, rz: 0.094 },
      ],
      matLeather,
      18
    );
    addLoft(
      hip,
      `StrapBot${prefix[0]}`,
      [
        { y: -0.21, rx: 0.085, rz: 0.089 },
        { y: -0.242, rx: 0.082, rz: 0.086 },
      ],
      matLeather,
      18
    );
    addMesh(hip, `StrapBuckle${prefix[0]}`, new THREE.BoxGeometry(0.024, 0.036, 0.016), matBrass, sideSign * 0.085, -0.226, 0);
    const knee = addPivot(hip, `${prefix}Knee`, 0, -0.4, 0);
    addSphere(knee, `KneeCap${prefix[0]}`, 0.066, 0.98, 0.95, 1.05, 0, -0.01, -0.012, matLeather, 14, 10);
    addLoft(
      knee,
      `Boot${prefix[0]}`,
      [
        { y: 0.02, rx: 0.078, rz: 0.08 }, // flared leather boot cuff
        { y: -0.025, rx: 0.073, rz: 0.076 },
        { y: -0.11, rx: 0.072, rz: 0.078, backScale: 1.18 }, // calf muscle
        { y: -0.21, rx: 0.062, rz: 0.066 },
        { y: -0.29, rx: 0.056, rz: 0.06 },
        { y: -0.35, rx: 0.058, rz: 0.064 },
      ],
      matBoot,
      20
    );
    const ankle = addPivot(knee, `${prefix}Ankle`, 0, -0.34, 0);
    addLoft(
      ankle,
      `Heel${prefix[0]}`,
      [
        { y: 0, rx: 0.058, rz: 0.064 },
        { y: -0.045, rx: 0.06, rz: 0.068 },
        { y: -0.08, rx: 0.058, rz: 0.066 },
      ],
      matBoot,
      16,
      0,
      0,
      0.005
    );
    addMesh(ankle, `BootStrap${prefix[0]}`, new THREE.BoxGeometry(0.125, 0.018, 0.13), matLeather, 0, -0.012, 0.0);
    const toe = addPivot(ankle, `${prefix}Toe`, 0, -0.04, -0.055);
    addLoft(
      toe,
      `ToeBox${prefix[0]}`,
      [
        { y: -0.04, rx: 0.06, rz: 0.084, frontScale: 1.08 },
        { y: -0.01, rx: 0.058, rz: 0.08 },
        { y: 0.025, rx: 0.044, rz: 0.062 },
      ],
      matBoot,
      16,
      0,
      0,
      -0.055
    );
    return { hip, knee, ankle, toe };
  };

  const lLeg = buildLeg(-1, 'Left');
  const rLeg = buildLeg(1, 'Right');

  return {
    root,
    hips,
    waist,
    torso,
    chest,
    neck,
    head,
    hair_back,
    skirt_l,
    skirt_r,
    cape_upper,
    cape_mid,
    cape_lower,
    l_clavicle: lArm.clavicle,
    l_shoulder: lArm.shoulder,
    l_elbow: lArm.elbow,
    l_wrist: lArm.wrist,
    r_clavicle: rArm.clavicle,
    r_shoulder: rArm.shoulder,
    r_elbow: rArm.elbow,
    r_wrist: rArm.wrist,
    scabbard_l: scabbards[0],
    scabbard_r: scabbards[1],
    l_blade,
    r_blade,
    sheathed_hilt_l: hilts[0],
    sheathed_hilt_r: hilts[1],
    l_hip: lLeg.hip,
    l_knee: lLeg.knee,
    l_ankle: lLeg.ankle,
    l_toe: lLeg.toe,
    r_hip: rLeg.hip,
    r_knee: rLeg.knee,
    r_ankle: rLeg.ankle,
    r_toe: rLeg.toe,
    glint_l,
    glint_r,
    slash_ring,
    slash_vortex,
    slash_helix_a,
    slash_helix_b,
    shock_ring,
    trail_x1,
    trail_x2,
    trail_rise_l,
    trail_rise_r,
    hipsBaseY,
  };
}

export function buildTitanRig(
  variant: TitanVariant,
  heightM: number,
  maxAnisotropy: number
): TitanJoints {
  const root = new THREE.Group();
  root.name = `Titan_${variant}`;

  const skinTex = createTitanSkinTexture(variant, maxAnisotropy);
  const bumpTex = createMuscleBumpTexture();
  const skinMat = makeMat(0xffffff, 0.78, 0.02, 0, 0, skinTex, bumpTex, 0.026 * (heightM / 15));
  const matHair = makeMat(variant === 0 ? 0x221710 : variant === 1 ? 0x3b2418 : 0x1d120e, 0.9);
  const matSocket = makeMat(0x090404, 0.96);
  const matEyeWhite = makeMat(0xf8eee2, 0.18);
  const matPupil = makeMat(variant === 0 ? 0xe04a0c : variant === 1 ? 0x0e0707 : 0xf21610, 0.12);
  const matMouthDark = makeMat(0x160203, 0.97);
  const matGums = makeMat(0x6e1015, 0.56);
  const matTongue = makeMat(0xa81c26, 0.36);
  const matTeeth = makeMat(0xf4ecd2, 0.22);

  const wScale = variant === 0 ? 1.26 : variant === 2 ? 1.05 : 0.94;
  const bellyD = variant === 0 ? 1.12 : variant === 1 ? 1.32 : 0.84;
  const armLenMult = variant === 0 ? 1.08 : variant === 1 ? 1.26 : 1.22;
  const armThick = variant === 0 ? 1.34 : variant === 1 ? 0.88 : 1.05;
  const legThick = variant === 0 ? 1.3 : variant === 1 ? 0.9 : 1.06;
  const headMult = variant === 0 ? 1.18 : variant === 1 ? 1.26 : 1.34;
  const s = Math.max(2.5, heightM) / 15.0;

  const hipsBaseY = 6.9 * s;
  const hips = addPivot(root, 'Hips', 0, hipsBaseY, 0);

  // High-poly sculpted muscular pelvis & glutes
  addLoft(
    hips,
    'Pelvis',
    [
      { y: -0.75 * s, rx: 1.54 * wScale * s, rz: 1.0 * bellyD * s, backScale: 1.22, shapeMod: (t) => titanAbsMod(t, 0.4) },
      { y: -0.1 * s, rx: 1.66 * wScale * s, rz: 1.12 * bellyD * s, backScale: 1.26, shapeMod: (t) => titanAbsMod(t, 0.5) },
      { y: 0.45 * s, rx: 1.7 * wScale * s, rz: 1.15 * bellyD * s, backScale: 1.24, shapeMod: (t) => titanAbsMod(t, 0.6) },
      { y: 1.12 * s, rx: 1.58 * wScale * s, rz: 1.12 * bellyD * s, frontScale: 1.12 },
    ],
    skinMat,
    24
  );

  // Sculpted lower belly with subtle 6-pack abs / pot-belly variation for Pure Titan
  const waist = addPivot(hips, 'Waist', 0, 0.72 * s, 0);
  const absAmp = variant === 1 ? 0.25 : 1.0;
  addLoft(
    waist,
    'LowerBelly',
    [
      { y: -0.35 * s, rx: 1.56 * wScale * s, rz: 1.1 * bellyD * s, frontScale: 1.14, shapeMod: (t) => titanAbsMod(t, 0.6 * absAmp) },
      { y: 0.25 * s, rx: 1.65 * wScale * s, rz: 1.24 * bellyD * s, frontScale: variant === 1 ? 1.42 : 1.18, shapeMod: (t) => titanAbsMod(t, 1.0 * absAmp) },
      { y: 0.85 * s, rx: 1.68 * wScale * s, rz: 1.22 * bellyD * s, frontScale: variant === 1 ? 1.38 : 1.16, shapeMod: (t) => titanAbsMod(t, 0.9 * absAmp) },
      { y: 1.44 * s, rx: 1.64 * wScale * s, rz: 1.16 * bellyD * s, frontScale: variant === 1 ? 1.26 : 1.12 },
    ],
    skinMat,
    24
  );

  // Upper abdomen & flared ribcage with sculpted serratus
  const torso = addPivot(waist, 'Torso', 0, 1.05 * s, 0);
  addLoft(
    torso,
    'UpperBelly',
    [
      { y: -0.35 * s, rx: 1.6 * wScale * s, rz: 1.12 * bellyD * s, frontScale: 1.14, shapeMod: (t) => titanAbsMod(t, 0.8 * absAmp) },
      { y: 0.35 * s, rx: 1.72 * wScale * s, rz: 1.16 * bellyD * s, frontScale: 1.16, shapeMod: (t) => titanAbsMod(t, 1.05 * absAmp) },
      { y: 1.0 * s, rx: 1.88 * wScale * s, rz: 1.19 * s, frontScale: 1.13, shapeMod: (t) => titanAbsMod(t, 0.85 * absAmp) },
      { y: 1.64 * s, rx: 2.0 * wScale * s, rz: 1.21 * s, frontScale: 1.1, shapeMod: titanChestMod },
    ],
    skinMat,
    26
  );

  // Massive high-poly sculpted chest (sternum cleft + split pecs + lat wings + spinal furrow!)
  const chest = addPivot(torso, 'Chest', 0, 1.28 * s, 0);
  addLoft(
    chest,
    'ChestSculpt',
    [
      { y: -0.35 * s, rx: 1.96 * wScale * s, rz: 1.18 * s, shapeMod: titanChestMod },
      { y: 0.55 * s, rx: 2.24 * wScale * s, rz: 1.28 * s, frontScale: 1.18, backScale: 1.12, shapeMod: titanChestMod },
      { y: 1.45 * s, rx: 2.46 * wScale * s, rz: 1.32 * s, frontScale: 1.18, backScale: 1.16, shapeMod: titanChestMod },
      { y: 2.15 * s, rx: 2.54 * wScale * s, rz: 1.25 * s, frontScale: 1.1, backScale: 1.18, shapeMod: titanChestMod },
      { y: 2.65 * s, rx: 2.1 * wScale * s, rz: 1.12 * s, backScale: 1.14 },
      { y: 2.88 * s, rx: 1.72 * wScale * s, rz: 0.98 * s },
    ],
    skinMat,
    30
  );
  // Subtle clavicles on chest top & muscular trapezius hood
  addCyl(chest, 'ClavicleL', 0.14 * s, 0.16 * s, 1.5 * wScale * s, -0.95 * wScale * s, 2.38 * s, -0.92 * s, skinMat, 0, -14, 78, 10);
  addCyl(chest, 'ClavicleR', 0.14 * s, 0.16 * s, 1.5 * wScale * s, 0.95 * wScale * s, 2.38 * s, -0.92 * s, skinMat, 0, 14, -78, 10);
  addSphere(chest, 'TrapL', 1.05 * s, 1.12 * wScale, 0.8, 0.86, -1.16 * wScale * s, 2.58 * s, 0.16 * s, skinMat, 14, 10);
  addSphere(chest, 'TrapR', 1.05 * s, 1.12 * wScale, 0.8, 0.86, 1.16 * wScale * s, 2.58 * s, 0.16 * s, skinMat, 14, 10);

  // Glowing nape weak-point marker on back (+Z)
  const napeMat = new THREE.MeshBasicMaterial({
    color: 0xf23838,
    transparent: true,
    opacity: 0.82,
  });
  const napeMarker = addSphere(chest, 'NapeMarker', 0.72 * s, 1.0, 1.0, 0.25, 0, 2.65 * s, 1.24 * s, napeMat, 12, 10);
  napeMarker.castShadow = false;

  // Muscular neck with sculpted sternocleidomastoid tendons & Adam's apple
  const neck = addPivot(chest, 'Neck', 0, 2.65 * s, -0.2 * s);
  addLoft(
    neck,
    'NeckSculpt',
    [
      { y: -0.1 * s, rx: 0.98 * s, rz: 0.92 * s },
      { y: 0.35 * s, rx: 0.82 * s, rz: 0.76 * s, frontScale: 1.08 },
      { y: 0.72 * s, rx: 0.74 * s, rz: 0.72 * s },
      { y: 1.02 * s, rx: 0.72 * s, rz: 0.72 * s },
    ],
    skinMat,
    18
  );
  addCyl(neck, 'TendonL', 0.13 * s, 0.16 * s, 0.98 * s, -0.4 * s, 0.44 * s, -0.58 * s, skinMat, 14, 0, -16, 10);
  addCyl(neck, 'TendonR', 0.13 * s, 0.16 * s, 0.98 * s, 0.4 * s, 0.44 * s, -0.58 * s, skinMat, 14, 0, 16, 10);

  // ANIME-TERRIFYING HIGH-POLY TITAN SKULL, BULGING EYES, GAPING JAW & 11+11 SHARP TEETH!
  const head = addPivot(neck, 'Head', 0, 0.85 * s, -0.16 * s);
  const hs = s * headMult;
  addLoft(
    head,
    'Cranium',
    [
      { y: 0.62 * hs, rx: 1.12 * hs, rz: 1.08 * hs, frontScale: 0.82 },
      { y: 1.08 * hs, rx: 1.2 * hs, rz: 1.15 * hs, frontScale: 1.04 },
      { y: 1.48 * hs, rx: 1.23 * hs, rz: 1.2 * hs, frontScale: 1.06 },
      { y: 1.92 * hs, rx: 1.16 * hs, rz: 1.16 * hs },
      { y: 2.34 * hs, rx: 0.72 * hs, rz: 0.78 * hs },
      { y: 2.48 * hs, rx: 0.25 * hs, rz: 0.28 * hs },
    ],
    skinMat,
    24
  );
  // Gaunt back-skull, cheekbones & sculpted ears
  addLoft(
    head,
    'BackSkull',
    [
      { y: 0.1 * hs, rx: 1.02 * hs, rz: 0.64 * hs },
      { y: 0.95 * hs, rx: 1.12 * hs, rz: 0.72 * hs },
    ],
    skinMat,
    18,
    0,
    0,
    0.52 * hs
  );
  // Sculpted gaunt cheekbones tucked flush into jawline + pronounced brow ridge + sharp nose
  addSphere(head, 'CheekL', 0.28 * hs, 0.68, 1.15, 1.18, -0.84 * hs, 0.88 * hs, -0.28 * hs, skinMat, 14, 10);
  addSphere(head, 'CheekR', 0.28 * hs, 0.68, 1.15, 1.18, 0.84 * hs, 0.88 * hs, -0.28 * hs, skinMat, 14, 10);
  addSphere(head, 'EarL', 0.22 * hs, 0.4, 1.12, 0.82, -1.16 * hs, 1.2 * hs, 0.14 * hs, skinMat, 10, 8);
  addSphere(head, 'EarR', 0.22 * hs, 0.4, 1.12, 0.82, 1.16 * hs, 1.2 * hs, 0.14 * hs, skinMat, 10, 8);
  addSphere(head, 'BrowRidge', 1.16 * hs, 1.12, 0.26, 0.56, 0, 1.54 * hs, -0.82 * hs, skinMat, 14, 10);
  addMesh(head, 'Nose', createCurvedSpikeGeometry(0.2 * hs, 0.28 * hs, 0.62 * hs, 0, -0.28 * hs, 10, 5), skinMat, 0, 1.44 * hs, -1.08 * hs, 18, 0, 0);

  // Deeper sunken dark sockets framing menacing staring anime eyes + furrowed angry brows
  addSphere(head, 'SocketL', 0.36 * hs, 1.12, 0.72, 0.56, -0.52 * hs, 1.28 * hs, -0.96 * hs, matSocket, 14, 10);
  addSphere(head, 'SocketR', 0.36 * hs, 1.12, 0.72, 0.56, 0.52 * hs, 1.28 * hs, -0.96 * hs, matSocket, 14, 10);
  addSphere(head, 'EyeWL', 0.24 * hs, 1.08, 0.74, 0.68, -0.52 * hs, 1.28 * hs, -1.04 * hs, matEyeWhite, 16, 12);
  addSphere(head, 'EyeWR', 0.24 * hs, 1.08, 0.74, 0.68, 0.52 * hs, 1.28 * hs, -1.04 * hs, matEyeWhite, 16, 12);
  addSphere(head, 'PupilL', 0.088 * hs, 1, 1, 0.45, -0.52 * hs, 1.28 * hs, -1.175 * hs, matPupil, 10, 8);
  addSphere(head, 'PupilR', 0.088 * hs, 1, 1, 0.45, 0.52 * hs, 1.28 * hs, -1.175 * hs, matPupil, 10, 8);
  addMesh(head, 'BrowL', createCurvedSpikeGeometry(0.12 * hs, 0.14 * hs, 0.76 * hs, 0.1 * hs, 0, 8, 4), matHair, -0.2 * hs, 1.44 * hs, -1.22 * hs, 0, 0, variant !== 1 ? -114 : -104);
  addMesh(head, 'BrowR', createCurvedSpikeGeometry(0.12 * hs, 0.14 * hs, 0.76 * hs, -0.1 * hs, 0, 8, 4), matHair, 0.2 * hs, 1.44 * hs, -1.22 * hs, 0, 0, variant !== 1 ? 114 : 104);

  // Wild layered anime Titan hair mane framing forehead & temples seamlessly
  addLoft(
    head,
    'HairCap',
    [
      { y: 1.42 * hs, rx: 1.32 * hs, rz: 1.28 * hs, oz: 0.08 * hs, frontScale: 1.02, backScale: 1.15 },
      { y: 2.04 * hs, rx: 1.36 * hs, rz: 1.32 * hs, oz: 0.08 * hs },
      { y: 2.48 * hs, rx: 0.9 * hs, rz: 0.88 * hs, oz: 0.06 * hs },
      { y: 2.64 * hs, rx: 0.38 * hs, rz: 0.38 * hs, oz: 0.04 * hs },
    ],
    matHair,
    22
  );
  for (let i = -4; i <= 4; i++) {
    addMesh(
      head,
      `HairBackSpike_${i + 4}`,
      createCurvedSpikeGeometry(0.3 * hs, 0.26 * hs, (1.8 + (4 - Math.abs(i)) * 0.16) * hs, i * 0.1 * hs, 0.34 * hs, 8, 5),
      matHair,
      i * 0.27 * hs,
      1.84 * hs,
      0.92 * hs
    );
  }
  addMesh(head, 'HairBangL', createCurvedSpikeGeometry(0.28 * hs, 0.2 * hs, 1.05 * hs, -0.16 * hs, -0.22 * hs, 8, 4), matHair, -0.68 * hs, 2.0 * hs, -0.96 * hs, 8, 0, 14);
  addMesh(head, 'HairBangMid', createCurvedSpikeGeometry(0.26 * hs, 0.18 * hs, 0.82 * hs, 0.08 * hs, -0.2 * hs, 8, 4), matHair, -0.06 * hs, 2.06 * hs, -1.04 * hs, 8, 0, 6);
  addMesh(head, 'HairBangR', createCurvedSpikeGeometry(0.28 * hs, 0.2 * hs, 1.05 * hs, 0.16 * hs, -0.22 * hs, 8, 4), matHair, 0.68 * hs, 2.0 * hs, -0.96 * hs, 8, 0, -14);
  addMesh(head, 'HairSideL', createCurvedSpikeGeometry(0.28 * hs, 0.26 * hs, 1.55 * hs, -0.12 * hs, 0.06 * hs, 8, 5), matHair, -1.16 * hs, 1.84 * hs, -0.14 * hs, 0, 0, 10);
  addMesh(head, 'HairSideR', createCurvedSpikeGeometry(0.28 * hs, 0.26 * hs, 1.55 * hs, 0.12 * hs, 0.06 * hs, 8, 5), matHair, 1.16 * hs, 1.84 * hs, -0.14 * hs, 0, 0, -10);

  // Dark gaping throat cavity + upper skin lip rim + recessed red gum arch + 11 sharp conical teeth & fangs!
  addSphere(head, 'ThroatCavity', 0.94 * hs, 1.04, 0.72, 0.78, 0, 0.62 * hs, -0.32 * hs, matMouthDark, 14, 10);
  addLoft(
    head,
    'UpperLipRim',
    [
      { y: 0.86 * hs, rx: 1.09 * hs, rz: 0.98 * hs, frontScale: 1.06 },
      { y: 1.06 * hs, rx: 1.08 * hs, rz: 0.98 * hs, frontScale: 1.04 },
    ],
    skinMat,
    22,
    0,
    0,
    -0.22 * hs
  );
  addLoft(
    head,
    'UpperGumArch',
    [
      { y: 0.72 * hs, rx: 0.94 * hs, rz: 0.82 * hs, frontScale: 1.02 },
      { y: 0.92 * hs, rx: 0.92 * hs, rz: 0.8 * hs, frontScale: 1.0 },
    ],
    matGums,
    18,
    0,
    0,
    -0.24 * hs
  );
  const toothCount = 11;
  for (let ti = 0; ti < toothCount; ti++) {
    const frac = (ti / (toothCount - 1)) * 2 - 1;
    const isFang = ti === 2 || ti === toothCount - 3;
    const th = (isFang ? 0.44 : 0.25) * hs;
    const ang = frac * 1.16;
    const tx = Math.sin(ang) * 0.85 * hs;
    const tz = (-0.24 - Math.cos(ang) * 0.78) * hs;
    addMesh(head, `UTooth_${ti}`, new THREE.ConeGeometry((isFang ? 0.105 : 0.08) * hs, th, 8), matTeeth, tx, 0.74 * hs - th * 0.45, tz, 180, 0, 0);
  }

  // Huge gaping lower jaw + forward curved red tongue + recessed lower gums & 11 teeth!
  const jaw = addPivot(head, 'Jaw', 0, 0.56 * hs, 0.05 * hs);
  addLoft(
    jaw,
    'JawSculpt',
    [
      { y: -0.62 * hs, rx: 0.96 * hs, rz: 1.0 * hs, oz: -0.45 * hs, frontScale: 1.24 },
      { y: -0.22 * hs, rx: 1.1 * hs, rz: 1.04 * hs, oz: -0.42 * hs, frontScale: 1.22 },
      { y: 0.0 * hs, rx: 1.02 * hs, rz: 0.94 * hs, oz: -0.34 * hs, frontScale: 1.12 },
    ],
    skinMat,
    22
  );
  addLoft(
    jaw,
    'LowerGumArch',
    [
      { y: -0.14 * hs, rx: 0.9 * hs, rz: 0.78 * hs, frontScale: 1.02 },
      { y: 0.05 * hs, rx: 0.88 * hs, rz: 0.76 * hs, frontScale: 1.0 },
    ],
    matGums,
    18,
    0,
    0,
    -0.24 * hs
  );
  const tongue = addPivot(jaw, 'TonguePivot', 0, -0.02 * hs, -0.22 * hs);
  addLoft(
    tongue,
    'TongueSculpt',
    [
      { y: 0.0, rx: 0.52 * hs, rz: 0.14 * hs },
      { y: -0.58 * hs, rx: 0.46 * hs, rz: 0.12 * hs },
      { y: -1.18 * hs, rx: 0.24 * hs, rz: 0.08 * hs },
    ],
    matTongue,
    16,
    0,
    0,
    0,
    82,
    0,
    0
  );
  for (let ti = 0; ti < toothCount; ti++) {
    const frac = (ti / (toothCount - 1)) * 2 - 1;
    const isFang = ti === 2 || ti === toothCount - 3;
    const th = (isFang ? 0.4 : 0.23) * hs;
    const ang = frac * 1.12;
    const tx = Math.sin(ang) * 0.88 * hs;
    const tz = (-0.3 - Math.cos(ang) * 0.82) * hs;
    addMesh(jaw, `LTooth_${ti}`, new THREE.ConeGeometry((isFang ? 0.105 : 0.08) * hs, th, 8), matTeeth, tx, 0.02 * hs + th * 0.45, tz);
  }

  // Muscular high-poly arms with deltoids, bicep/tricep peaks, forearm flexors & 5-digit clawed hands!
  const shoulderX = 2.75 * wScale * s;
  const upperArmLen = 3.3 * armLenMult * s;
  const forearmLen = 3.15 * armLenMult * s;

  const buildTitanArm = (sideSign: number, prefix: 'Left' | 'Right') => {
    const clavicle = addPivot(chest, `${prefix}Clavicle`, sideSign * 1.15 * wScale * s, 2.25 * s, 0);
    const shoulder = addPivot(clavicle, `${prefix}Shoulder`, sideSign * (shoulderX - 1.15 * wScale * s), -0.05 * s, 0);
    addSphere(shoulder, `Deltoid${prefix[0]}`, 0.9 * armThick * s, 1.0, 1.08, 0.96, 0, -0.2 * s, 0, skinMat, 16, 12);
    addLoft(
      shoulder,
      `UpperArm${prefix[0]}`,
      [
        { y: -0.1 * s, rx: 0.72 * armThick * s, rz: 0.72 * armThick * s },
        { y: -upperArmLen * 0.35, rx: 0.8 * armThick * s, rz: 0.84 * armThick * s, frontScale: 1.18, shapeMod: limbMuscleMod(0.08) },
        { y: -upperArmLen * 0.65, rx: 0.7 * armThick * s, rz: 0.72 * armThick * s, shapeMod: limbMuscleMod(0.06) },
        { y: -upperArmLen * 0.92, rx: 0.56 * armThick * s, rz: 0.58 * armThick * s },
      ],
      skinMat,
      18
    );
    const elbow = addPivot(shoulder, `${prefix}Elbow`, 0, -upperArmLen * 0.92, 0);
    addSphere(elbow, `ElbowJoint${prefix[0]}`, 0.58 * armThick * s, 1, 0.9, 1, 0, 0, 0, skinMat, 14, 10);
    addLoft(
      elbow,
      `Forearm${prefix[0]}`,
      [
        { y: 0, rx: 0.62 * armThick * s, rz: 0.64 * armThick * s },
        { y: -forearmLen * 0.3, rx: 0.7 * armThick * s, rz: 0.72 * armThick * s, shapeMod: limbMuscleMod(0.06) },
        { y: -forearmLen * 0.65, rx: 0.58 * armThick * s, rz: 0.58 * armThick * s },
        { y: -forearmLen * 0.95, rx: 0.48 * armThick * s, rz: 0.46 * armThick * s },
      ],
      skinMat,
      18
    );
    const wrist = addPivot(elbow, `${prefix}Wrist`, 0, -forearmLen * 0.95, 0);
    addMesh(wrist, `Hand${prefix[0]}`, createHandGeometry(1.36 * armThick * s, 1.15 * s, 1.05 * armThick * s, 16), skinMat);
    addMesh(
      wrist,
      `Thumb${prefix[0]}`,
      createCurvedSpikeGeometry(0.18 * armThick * s, 0.2 * armThick * s, 0.98 * s, sideSign * -0.18 * s, -0.25 * s, 8, 4),
      skinMat,
      -sideSign * 0.58 * armThick * s,
      -0.4 * s,
      -0.25 * s,
      24,
      0,
      sideSign * -28
    );
    const fingers = addPivot(wrist, `${prefix}Fingers`, 0, -0.95 * s, -0.16 * s);
    for (let fi = 0; fi < 4; fi++) {
      const spread = (fi - 1.5) * 0.32 * armThick * s;
      const fLen = (fi === 1 || fi === 2 ? 1.28 : 1.08) * s;
      addMesh(
        fingers,
        `Claw${prefix[0]}${fi}`,
        createCurvedSpikeGeometry(0.145 * armThick * s, 0.145 * armThick * s, fLen, 0, -0.26 * s, 8, 4),
        skinMat,
        spread,
        0,
        -0.06 * s
      );
    }
    return { clavicle, shoulder, elbow, wrist, fingers };
  };

  const lArm = buildTitanArm(-1, 'Left');
  const rArm = buildTitanArm(1, 'Right');

  // High-poly sculpted legs with hip sockets, quads, rounded knees, double-belly calves & rounded toes (exact y = 0.0!)
  const hipX = 1.18 * wScale * s;
  const buildTitanLeg = (sideSign: number, prefix: 'Left' | 'Right') => {
    const hip = addPivot(hips, `${prefix}Hip`, sideSign * hipX, -0.15 * s, 0);
    addSphere(hip, `HipJoint${prefix[0]}`, 0.98 * legThick * s, 1.0, 0.92, 1.04, 0, 0.05 * s, 0, skinMat, 14, 10);
    addLoft(
      hip,
      `Thigh${prefix[0]}`,
      [
        { y: 0.25 * s, rx: 0.94 * legThick * s, rz: 0.98 * legThick * s, backScale: 1.22 },
        { y: -1.1 * s, rx: 0.92 * legThick * s, rz: 0.96 * legThick * s, frontScale: 1.18, shapeMod: limbMuscleMod(0.08) },
        { y: -2.3 * s, rx: 0.8 * legThick * s, rz: 0.84 * legThick * s, frontScale: 1.12 },
        { y: -3.4 * s, rx: 0.66 * legThick * s, rz: 0.68 * legThick * s },
      ],
      skinMat,
      20
    );
    const knee = addPivot(hip, `${prefix}Knee`, 0, -3.45 * s, 0);
    addSphere(knee, `KneeJoint${prefix[0]}`, 0.68 * legThick * s, 1, 0.92, 1.06, 0, -0.05 * s, -0.1 * s, skinMat, 14, 10);
    addLoft(
      knee,
      `Shin${prefix[0]}`,
      [
        { y: 0, rx: 0.66 * legThick * s, rz: 0.68 * legThick * s },
        { y: -0.75 * s, rx: 0.74 * legThick * s, rz: 0.82 * legThick * s, backScale: 1.28, shapeMod: limbMuscleMod(0.07) },
        { y: -1.45 * s, rx: 0.68 * legThick * s, rz: 0.72 * legThick * s, backScale: 1.18 },
        { y: -2.2 * s, rx: 0.54 * legThick * s, rz: 0.58 * legThick * s },
        { y: -2.65 * s, rx: 0.58 * legThick * s, rz: 0.62 * legThick * s },
      ],
      skinMat,
      20
    );
    const ankle = addPivot(knee, `${prefix}Ankle`, 0, -2.65 * s, 0);
    addLoft(
      ankle,
      `Heel${prefix[0]}`,
      [
        { y: 0.0, rx: 0.62 * legThick * s, rz: 0.66 * s },
        { y: -0.36 * s, rx: 0.68 * legThick * s, rz: 0.74 * s },
        { y: -0.65 * s, rx: 0.66 * legThick * s, rz: 0.7 * s },
      ],
      skinMat,
      16,
      0,
      0,
      0.04 * s
    );
    const toe = addPivot(ankle, `${prefix}Toe`, 0, -0.34 * s, -0.58 * s);
    addLoft(
      toe,
      `ToeBox${prefix[0]}`,
      [
        { y: -0.31 * s, rx: 0.7 * legThick * s, rz: 0.76 * s, frontScale: 1.08 },
        { y: -0.02 * s, rx: 0.66 * legThick * s, rz: 0.7 * s },
        { y: 0.2 * s, rx: 0.48 * legThick * s, rz: 0.52 * s },
      ],
      skinMat,
      16,
      0,
      0,
      -0.46 * s
    );
    return { hip, knee, ankle, toe };
  };

  const lLeg = buildTitanLeg(-1, 'Left');
  const rLeg = buildTitanLeg(1, 'Right');

  return {
    root,
    variant,
    heightM,
    hips,
    waist,
    torso,
    chest,
    neck,
    head,
    jaw,
    tongue,
    l_clavicle: lArm.clavicle,
    l_shoulder: lArm.shoulder,
    l_elbow: lArm.elbow,
    l_wrist: lArm.wrist,
    l_fingers: lArm.fingers,
    r_clavicle: rArm.clavicle,
    r_shoulder: rArm.shoulder,
    r_elbow: rArm.elbow,
    r_wrist: rArm.wrist,
    r_fingers: rArm.fingers,
    l_hip: lLeg.hip,
    l_knee: lLeg.knee,
    l_ankle: lLeg.ankle,
    l_toe: lLeg.toe,
    r_hip: rLeg.hip,
    r_knee: rLeg.knee,
    r_ankle: rLeg.ankle,
    r_toe: rLeg.toe,
    napeMarker,
    hipsBaseY,
  };
}

export interface ScoutAnimParams {
  state: ScoutAnimState;
  gaitPhase: number;
  flutterTime: number;
  horizSpeed: number;
  bladesDrawn: boolean;
  isDrawing: boolean;
  drawTarget: boolean;
  drawProgress: number;
  landProgress: number;
  comboProgress: number;
  glintTimer: number;
  spinRoll: number;
  spinYaw: number;
  delta: number;
  kasirgaTorque?: number;
  kasirgaPhase?: string;
  helixDensity?: number;
  ribbonThickness?: number;
  shockPulse?: number;
  grappleLeanX?: number;
}

export function updateScoutAnimation(rig: ScoutJoints, p: ScoutAnimParams): void {
  const blend = clamp(1 - Math.exp(-15 * p.delta), 0.08, 1);
  const atkBlend = clamp(1 - Math.exp(-26 * p.delta), 0.2, 1);
  const s = Math.sin(p.gaitPhase);
  const c = Math.cos(p.gaitPhase);
  const runAmp = clamp(p.horizSpeed / 10.5, 0.45, 1.2);
  const wave1 = Math.sin(p.flutterTime * 1.45);
  const wave2 = Math.sin(p.flutterTime * 1.45 - 0.95);
  const wave3 = Math.sin(p.flutterTime * 1.45 - 1.9);
  let hipY = rig.hipsBaseY;

  let bladeExt = 1;
  if (p.isDrawing) {
    bladeExt = p.drawTarget
      ? clamp((p.drawProgress - 0.42) / 0.42, 0.06, 1)
      : clamp((0.58 - p.drawProgress) / 0.42, 0.06, 1);
  }
  rig.l_blade.visible = p.bladesDrawn;
  rig.r_blade.visible = p.bladesDrawn;
  rig.l_blade.scale.set(1, 1, bladeExt);
  rig.r_blade.scale.set(1, 1, bladeExt);
  rig.sheathed_hilt_l.visible = !p.bladesDrawn;
  rig.sheathed_hilt_r.visible = !p.bladesDrawn;

  if (p.glintTimer > 0) {
    const gs = (p.glintTimer / 0.24) * 1.45;
    rig.glint_l.visible = true;
    rig.glint_r.visible = true;
    rig.glint_l.scale.set(gs * 0.42, gs * 0.42, gs * 2.2);
    rig.glint_r.scale.set(gs * 0.42, gs * 0.42, gs * 2.2);
  } else {
    rig.glint_l.visible = false;
    rig.glint_r.visible = false;
  }

  // Update glowing slash ribbons for each combo step!
  const cp = p.comboProgress;
  const flash = Math.sin(clamp(cp, 0, 1) * Math.PI);

  rig.trail_x1.visible = p.state === 'COMBO_1';
  rig.trail_x2.visible = p.state === 'COMBO_1';
  if (p.state === 'COMBO_1') {
    const sweep = -1.1 + cp * 2.3;
    rig.trail_x1.rotation.set(0.28, -0.3 + sweep * 0.72, 0.56);
    rig.trail_x2.rotation.set(0.28, 0.3 - sweep * 0.72, -0.56);
    const sc = 0.85 + flash * 0.38;
    rig.trail_x1.scale.setScalar(sc);
    rig.trail_x2.scale.setScalar(sc);
    (rig.trail_x1.material as THREE.MeshBasicMaterial).opacity = flash * 0.95;
    (rig.trail_x2.material as THREE.MeshBasicMaterial).opacity = flash * 0.95;
  }

  rig.trail_rise_l.visible = p.state === 'COMBO_2';
  rig.trail_rise_r.visible = p.state === 'COMBO_2';
  if (p.state === 'COMBO_2') {
    const rise = -1.35 + cp * 2.4;
    rig.trail_rise_l.rotation.set(0.55 + rise * 0.65, -0.22, 1.18);
    rig.trail_rise_r.rotation.set(0.55 + rise * 0.65, 0.22, -1.18);
    rig.trail_rise_l.position.set(-0.38, 0.88 + cp * 0.7, -0.52);
    rig.trail_rise_r.position.set(0.38, 0.88 + cp * 0.7, -0.52);
    const sc = 0.9 + flash * 0.35;
    rig.trail_rise_l.scale.setScalar(sc);
    rig.trail_rise_r.scale.setScalar(sc);
    (rig.trail_rise_l.material as THREE.MeshBasicMaterial).opacity = flash * 0.95;
    (rig.trail_rise_r.material as THREE.MeshBasicMaterial).opacity = flash * 0.95;
  }

  const kTorque = clamp(p.kasirgaTorque ?? 0, 0, 1);
  const helixDensity = clamp(p.helixDensity ?? 0, 0, 1);
  const ribbonThick = clamp(p.ribbonThickness ?? 1, 1, 2.8);
  const shockPulse = clamp(p.shockPulse ?? 0, 0, 1);
  const isCyclone = p.state === 'COMBO_3' || p.state === 'SPIN_SLASH' || kTorque > 0.06;
  rig.slash_ring.visible = isCyclone;
  rig.slash_vortex.visible = isCyclone;
  if (isCyclone) {
    const spinRate = 24 + kTorque * 30;
    rig.slash_ring.rotation.z += p.delta * spinRate;
    rig.slash_vortex.rotation.y += p.delta * (spinRate + 4);
    rig.slash_vortex.rotation.x = 0.32 + Math.sin(cp * Math.PI * 2 + p.flutterTime) * 0.22;
    const sc = (p.state === 'COMBO_3' ? 0.92 + flash * 0.42 : 0.98) * (0.9 + ribbonThick * 0.16);
    rig.slash_ring.scale.set(sc, sc, 0.8 + ribbonThick * 0.32);
    rig.slash_vortex.scale.setScalar(sc * (1.02 + kTorque * 0.2));
  }

  const showHelix = helixDensity > 0.18 || (p.state === 'SPIN_SLASH' && kTorque > 0.15);
  rig.slash_helix_a.visible = showHelix;
  rig.slash_helix_b.visible = showHelix;
  if (showHelix) {
    rig.slash_helix_a.rotation.y += p.delta * (20 + helixDensity * 28);
    rig.slash_helix_a.rotation.z = 0.42 + kTorque * 0.28;
    rig.slash_helix_b.rotation.y -= p.delta * (22 + helixDensity * 30);
    rig.slash_helix_b.rotation.z = -0.42 - kTorque * 0.28;
    const hScale = 0.85 + ribbonThick * 0.26;
    rig.slash_helix_a.scale.set(hScale, 1 + helixDensity * 0.45, hScale);
    rig.slash_helix_b.scale.set(hScale, 1 + helixDensity * 0.45, hScale);
    (rig.slash_helix_a.material as THREE.MeshBasicMaterial).opacity = clamp(helixDensity * 0.56, 0, 0.6);
    (rig.slash_helix_b.material as THREE.MeshBasicMaterial).opacity = clamp(helixDensity * 0.52, 0, 0.56);
    (rig.slash_ring.material as THREE.MeshBasicMaterial).opacity = 0.42 + kTorque * 0.24;
    (rig.slash_vortex.material as THREE.MeshBasicMaterial).opacity = 0.36 + kTorque * 0.22;
  } else {
    (rig.slash_ring.material as THREE.MeshBasicMaterial).opacity = 0.55;
    (rig.slash_vortex.material as THREE.MeshBasicMaterial).opacity = 0.48;
  }

  rig.shock_ring.visible = shockPulse > 0.02;
  if (shockPulse > 0.02) {
    const prog = 1 - shockPulse;
    const sScale = 0.85 + prog * 3.1;
    rig.shock_ring.scale.setScalar(sScale);
    (rig.shock_ring.material as THREE.MeshBasicMaterial).opacity = shockPulse * 0.85;
  }

  switch (p.state) {
    case 'IDLE': {
      hipY = rig.hipsBaseY + s * 0.015;
      setJointDeg(rig.waist, -1.5 - s * 0.9, s * 1.8, 0, blend);
      setJointDeg(rig.torso, -2 - s * 1.2, -s * 1, 0, blend);
      setJointDeg(rig.chest, -s * 1.8, s * 1.5, 0, blend);
      setJointDeg(rig.neck, 1.5 + s * 0.8, c * 1.8, 0, blend);
      setJointDeg(rig.head, 2.5 + s * 1, c * 4, 0, blend);
      setJointDeg(rig.hair_back, -8 - wave1 * 3.5, 0, c * 2, blend);
      setJointDeg(rig.skirt_l, -3, 0, -5 - s * 1.5, blend);
      setJointDeg(rig.skirt_r, -3, 0, 5 + s * 1.5, blend);
      setJointDeg(rig.l_clavicle, 0, 0, -2 - s * 1.2, blend);
      setJointDeg(rig.r_clavicle, 0, 0, 2 + s * 1.2, blend);
      const rp = p.bladesDrawn ? 16 : -6;
      const rf = p.bladesDrawn ? 24 : 13;
      const re = p.bladesDrawn ? 38 : 18;
      setJointDeg(rig.l_shoulder, rp, 0, -rf - s * 2, blend);
      setJointDeg(rig.l_elbow, re, 0, 0, blend);
      setJointDeg(rig.l_wrist, p.bladesDrawn ? -8 : 0, p.bladesDrawn ? 10 : 0, p.bladesDrawn ? -10 : 0, blend);
      setJointDeg(rig.r_shoulder, rp, 0, rf + s * 2, blend);
      setJointDeg(rig.r_elbow, re, 0, 0, blend);
      setJointDeg(rig.r_wrist, p.bladesDrawn ? -8 : 0, p.bladesDrawn ? -10 : 0, p.bladesDrawn ? 10 : 0, blend);
      setJointDeg(rig.scabbard_l, -10, 8, -8, blend);
      setJointDeg(rig.scabbard_r, -10, -8, 8, blend);
      setJointDeg(rig.l_hip, 5, 0, -3.5, blend);
      setJointDeg(rig.l_knee, -8, 0, 0, blend);
      setJointDeg(rig.l_ankle, 3, 0, 3.5, blend);
      setJointDeg(rig.l_toe, 0, 0, 0, blend);
      setJointDeg(rig.r_hip, -4, 0, 3.5, blend);
      setJointDeg(rig.r_knee, -8, 0, 0, blend);
      setJointDeg(rig.r_ankle, 12, 0, -3.5, blend);
      setJointDeg(rig.r_toe, -4, 0, 0, blend);
      setJointDeg(rig.cape_upper, -14 - wave1 * 3.5, 0, c * 2, blend);
      setJointDeg(rig.cape_mid, -9 - wave2 * 5, 0, -s * 2.5, blend);
      setJointDeg(rig.cape_lower, -7 - wave3 * 7, 0, wave2 * 3.5, blend);
      break;
    }
    case 'RUN': {
      hipY = rig.hipsBaseY + Math.abs(s) * 0.072 * runAmp - 0.025;
      setJointDeg(rig.waist, -6 * runAmp, -s * 7 * runAmp, c * 2.5, blend);
      setJointDeg(rig.torso, -10 * runAmp, s * 9 * runAmp, -c * 2, blend);
      setJointDeg(rig.chest, -8 * runAmp, s * 13 * runAmp, c * 3, blend);
      setJointDeg(rig.neck, 10 * runAmp, -s * 6, 0, blend);
      setJointDeg(rig.head, 14 * runAmp, -s * 7, 0, blend);
      setJointDeg(rig.hair_back, -28 - wave1 * 9, 0, s * 6, blend);
      setJointDeg(rig.skirt_l, -14 - Math.max(0, -s) * 16, 0, -10, blend);
      setJointDeg(rig.skirt_r, -14 - Math.max(0, s) * 16, 0, 10, blend);
      setJointDeg(rig.l_clavicle, 0, -s * 8 * runAmp, -4, blend);
      setJointDeg(rig.r_clavicle, 0, -s * 8 * runAmp, 4, blend);
      setJointDeg(rig.l_hip, s * 50 * runAmp, 0, -2, blend);
      setJointDeg(rig.l_knee, -Math.max(0, -s) * 76 * runAmp - 8, 0, 0, blend);
      setJointDeg(rig.l_ankle, Math.max(0, s) * 18 - Math.max(0, -s) * 24, 0, 0, blend);
      setJointDeg(rig.l_toe, Math.max(0, -s) * 28, 0, 0, blend);
      setJointDeg(rig.r_hip, -s * 50 * runAmp, 0, 2, blend);
      setJointDeg(rig.r_knee, -Math.max(0, s) * 76 * runAmp - 8, 0, 0, blend);
      setJointDeg(rig.r_ankle, Math.max(0, -s) * 18 - Math.max(0, s) * 24, 0, 0, blend);
      setJointDeg(rig.r_toe, Math.max(0, s) * 28, 0, 0, blend);
      const abp = p.bladesDrawn ? -22 : -8;
      const af = p.bladesDrawn ? 26 : 16;
      setJointDeg(rig.l_shoulder, abp - s * 28 * runAmp, 0, -af, blend);
      setJointDeg(rig.l_elbow, 38 + Math.max(0, -s) * 18, 0, 0, blend);
      setJointDeg(rig.l_wrist, -12 + s * 8, p.bladesDrawn ? 14 : 0, -8, blend);
      setJointDeg(rig.r_shoulder, abp + s * 28 * runAmp, 0, af, blend);
      setJointDeg(rig.r_elbow, 38 + Math.max(0, s) * 18, 0, 0, blend);
      setJointDeg(rig.r_wrist, -12 - s * 8, p.bladesDrawn ? -14 : 0, 8, blend);
      setJointDeg(rig.scabbard_l, -14 + s * 5, 8, -10, blend);
      setJointDeg(rig.scabbard_r, -14 - s * 5, -8, 10, blend);
      setJointDeg(rig.cape_upper, -34 - wave1 * 7, 0, s * 4.5, blend);
      setJointDeg(rig.cape_mid, -18 - wave2 * 10, 0, c * 6.5, blend);
      setJointDeg(rig.cape_lower, -10 - wave3 * 13, 0, -s * 8, blend);
      break;
    }
    case 'JUMP': {
      hipY = rig.hipsBaseY + 0.06;
      setJointDeg(rig.waist, -6, 0, 0, blend);
      setJointDeg(rig.torso, -8, 0, 0, blend);
      setJointDeg(rig.chest, -6, 0, 0, blend);
      setJointDeg(rig.neck, 8, 0, 0, blend);
      setJointDeg(rig.head, 10, 0, 0, blend);
      setJointDeg(rig.hair_back, -20 - wave1 * 6, 0, c * 3, blend);
      setJointDeg(rig.skirt_l, -22, 0, -18, blend);
      setJointDeg(rig.skirt_r, -14, 0, 16, blend);
      setJointDeg(rig.l_clavicle, 0, 0, -8, blend);
      setJointDeg(rig.r_clavicle, 0, 0, 8, blend);
      setJointDeg(rig.l_shoulder, 36, 0, -34, blend);
      setJointDeg(rig.l_elbow, 44, 0, 0, blend);
      setJointDeg(rig.l_wrist, -12, 14, -12, blend);
      setJointDeg(rig.r_shoulder, 26, 0, 34, blend);
      setJointDeg(rig.r_elbow, 40, 0, 0, blend);
      setJointDeg(rig.r_wrist, -12, -14, 12, blend);
      setJointDeg(rig.scabbard_l, -18, 10, -14, blend);
      setJointDeg(rig.scabbard_r, -18, -10, 14, blend);
      setJointDeg(rig.l_hip, 58, 0, -4, blend);
      setJointDeg(rig.l_knee, -88, 0, 0, blend);
      setJointDeg(rig.l_ankle, -24, 0, 0, blend);
      setJointDeg(rig.l_toe, -14, 0, 0, blend);
      setJointDeg(rig.r_hip, -26, 0, 4, blend);
      setJointDeg(rig.r_knee, -34, 0, 0, blend);
      setJointDeg(rig.r_ankle, -32, 0, 0, blend);
      setJointDeg(rig.r_toe, -18, 0, 0, blend);
      setJointDeg(rig.cape_upper, -24 - wave1 * 6, 0, c * 4, blend);
      setJointDeg(rig.cape_mid, -16 - wave2 * 9, 0, s * 6, blend);
      setJointDeg(rig.cape_lower, -10 - wave3 * 12, 0, -c * 7, blend);
      break;
    }
    case 'LAND': {
      const crouch = Math.sin(p.landProgress * Math.PI);
      const fb = clamp(1 - Math.exp(-22 * p.delta), 0.16, 1);
      hipY = rig.hipsBaseY - 0.18 * crouch;
      setJointDeg(rig.waist, -14 * crouch, 0, 0, fb);
      setJointDeg(rig.torso, -12 * crouch, 0, 0, fb);
      setJointDeg(rig.chest, -8 * crouch, 0, 0, fb);
      setJointDeg(rig.neck, 14 * crouch, 0, 0, fb);
      setJointDeg(rig.head, 18 * crouch, 0, 0, fb);
      setJointDeg(rig.hair_back, -14 - 18 * crouch, 0, 0, fb);
      setJointDeg(rig.skirt_l, -16 * crouch, 0, -18 * crouch, fb);
      setJointDeg(rig.skirt_r, -16 * crouch, 0, 18 * crouch, fb);
      setJointDeg(rig.l_clavicle, 0, 0, -6 * crouch, fb);
      setJointDeg(rig.r_clavicle, 0, 0, 6 * crouch, fb);
      setJointDeg(rig.l_shoulder, -18 * crouch, 0, -34 * crouch - 16, fb);
      setJointDeg(rig.l_elbow, 36 * crouch + 24, 0, 0, fb);
      setJointDeg(rig.l_wrist, -10, 14, -10, fb);
      setJointDeg(rig.r_shoulder, -18 * crouch, 0, 34 * crouch + 16, fb);
      setJointDeg(rig.r_elbow, 36 * crouch + 24, 0, 0, fb);
      setJointDeg(rig.r_wrist, -10, -14, 10, fb);
      setJointDeg(rig.scabbard_l, -12, 8, -14 * crouch - 8, fb);
      setJointDeg(rig.scabbard_r, -12, -8, 14 * crouch + 8, fb);
      setJointDeg(rig.l_hip, 44 * crouch, 0, -6, fb);
      setJointDeg(rig.l_knee, -78 * crouch, 0, 0, fb);
      setJointDeg(rig.l_ankle, 34 * crouch, 0, 6, fb);
      setJointDeg(rig.l_toe, 14 * crouch, 0, 0, fb);
      setJointDeg(rig.r_hip, 44 * crouch, 0, 6, fb);
      setJointDeg(rig.r_knee, -78 * crouch, 0, 0, fb);
      setJointDeg(rig.r_ankle, 34 * crouch, 0, -6, fb);
      setJointDeg(rig.r_toe, 14 * crouch, 0, 0, fb);
      setJointDeg(rig.cape_upper, -28 - 20 * crouch - wave1 * 6, 0, 0, fb);
      setJointDeg(rig.cape_mid, -18 - wave2 * 9, 0, 0, fb);
      setJointDeg(rig.cape_lower, -12 - wave3 * 12, 0, 0, fb);
      break;
    }
    case 'DRAW_BLADES': {
      const prog = p.drawProgress;
      const reach = prog < 0.52 ? Math.sin(clamp(prog / 0.52, 0, 1) * Math.PI * 0.5) : 1 - smoothstep(0.52, 0.92, prog);
      const flareOut = smoothstep(0.45, 0.95, prog);
      const sb = clamp(1 - Math.exp(-26 * p.delta), 0.18, 1);
      setJointDeg(rig.waist, -7 * reach, 9 * Math.sin(prog * Math.PI * 2), 0, sb);
      setJointDeg(rig.torso, -9 * reach, -9 * Math.sin(prog * Math.PI * 2), 0, sb);
      setJointDeg(rig.chest, -6 * reach, -12 * Math.sin(prog * Math.PI * 2), 0, sb);
      setJointDeg(rig.neck, 8 * reach, 0, 0, sb);
      setJointDeg(rig.head, 8 * reach, 0, 0, sb);
      setJointDeg(rig.hair_back, -16 - wave1 * 5, 0, 0, sb);
      setJointDeg(rig.l_clavicle, 0, 16 * reach, -10 * flareOut, sb);
      setJointDeg(rig.r_clavicle, 0, -16 * reach, 10 * flareOut, sb);
      const ap = lerp(-30 * reach, 26, flareOut);
      const af = lerp(10, 50, flareOut);
      setJointDeg(rig.l_shoulder, ap, -16 * reach, -af, sb);
      setJointDeg(rig.l_elbow, 72 * reach + 20, 0, 0, sb);
      setJointDeg(rig.l_wrist, -22 * flareOut, 28 * flareOut, -18 * flareOut, sb);
      setJointDeg(rig.r_shoulder, ap, 16 * reach, af, sb);
      setJointDeg(rig.r_elbow, 72 * reach + 20, 0, 0, sb);
      setJointDeg(rig.r_wrist, -22 * flareOut, -28 * flareOut, 18 * flareOut, sb);
      setJointDeg(rig.scabbard_l, -14 - 12 * reach, 12, -14 * reach - 8, sb);
      setJointDeg(rig.scabbard_r, -14 - 12 * reach, -12, 14 * reach + 8, sb);
      setJointDeg(rig.skirt_l, -6, 0, -10 - 8 * reach, sb);
      setJointDeg(rig.skirt_r, -6, 0, 10 + 8 * reach, sb);
      setJointDeg(rig.l_hip, 8, 0, -4, sb);
      setJointDeg(rig.l_knee, -16, 0, 0, sb);
      setJointDeg(rig.l_ankle, 8, 0, 4, sb);
      setJointDeg(rig.r_hip, -6, 0, 4, sb);
      setJointDeg(rig.r_knee, -14, 0, 0, sb);
      setJointDeg(rig.r_ankle, 12, 0, -4, sb);
      setJointDeg(rig.cape_upper, -22 - wave1 * 6, 0, 0, sb);
      setJointDeg(rig.cape_mid, -14 - wave2 * 8, 0, 0, sb);
      setJointDeg(rig.cape_lower, -8 - wave3 * 10, 0, 0, sb);
      break;
    }
    case 'SHEATHE_BLADES': {
      const sprog = p.drawProgress;
      const tuck = sprog < 0.62 ? Math.sin(clamp(sprog / 0.62, 0, 1) * Math.PI * 0.5) : 1 - smoothstep(0.62, 1, sprog);
      const relax = smoothstep(0.58, 1, sprog);
      const sb = clamp(1 - Math.exp(-24 * p.delta), 0.16, 1);
      setJointDeg(rig.waist, -8 * tuck, -7 * Math.sin(sprog * Math.PI), 0, sb);
      setJointDeg(rig.torso, -7 * tuck, 7 * Math.sin(sprog * Math.PI), 0, sb);
      setJointDeg(rig.chest, -5 * tuck, 10 * Math.sin(sprog * Math.PI), 0, sb);
      setJointDeg(rig.neck, 6 * tuck, 0, 0, sb);
      setJointDeg(rig.head, 12 * tuck, 0, 0, sb);
      setJointDeg(rig.hair_back, -12 - wave1 * 4, 0, 0, sb);
      setJointDeg(rig.l_clavicle, 0, 14 * tuck, -4 * (1 - relax), sb);
      setJointDeg(rig.r_clavicle, 0, -14 * tuck, 4 * (1 - relax), sb);
      const sap = lerp(16, -32, tuck) * (1 - relax) + -6 * relax;
      const saf = lerp(24, 9, tuck) * (1 - relax) + 13 * relax;
      setJointDeg(rig.l_shoulder, sap, -14 * tuck, -saf, sb);
      setJointDeg(rig.l_elbow, lerp(32, 78, tuck) * (1 - relax) + 18 * relax, 0, 0, sb);
      setJointDeg(rig.l_wrist, 10 * tuck, -8 * tuck, 0, sb);
      setJointDeg(rig.r_shoulder, sap, 14 * tuck, saf, sb);
      setJointDeg(rig.r_elbow, lerp(32, 78, tuck) * (1 - relax) + 18 * relax, 0, 0, sb);
      setJointDeg(rig.r_wrist, 10 * tuck, 8 * tuck, 0, sb);
      setJointDeg(rig.scabbard_l, -14 - 12 * tuck, 12, -12 * tuck - 8, sb);
      setJointDeg(rig.scabbard_r, -14 - 12 * tuck, -12, 12 * tuck + 8, sb);
      setJointDeg(rig.skirt_l, -5, 0, -8 - 6 * tuck, sb);
      setJointDeg(rig.skirt_r, -5, 0, 8 + 6 * tuck, sb);
      setJointDeg(rig.l_hip, 6, 0, -4, sb);
      setJointDeg(rig.l_knee, -12, 0, 0, sb);
      setJointDeg(rig.l_ankle, 6, 0, 4, sb);
      setJointDeg(rig.r_hip, -4, 0, 4, sb);
      setJointDeg(rig.r_knee, -10, 0, 0, sb);
      setJointDeg(rig.r_ankle, 10, 0, -4, sb);
      setJointDeg(rig.cape_upper, -14 - wave1 * 5, 0, 0, sb);
      setJointDeg(rig.cape_mid, -10 - wave2 * 6, 0, 0, sb);
      setJointDeg(rig.cape_lower, -6 - wave3 * 8, 0, 0, sb);
      break;
    }
    case 'COMBO_1': {
      // Hit 1: Çapraz Çift Kesim (Dramatic twin diagonal X-slash!)
      const swing = smoothstep(0.12, 0.72, cp);
      hipY = rig.hipsBaseY - 0.08 * flash;
      setJointDeg(rig.waist, -14 * flash, lerp(-28, 30, swing), -6 * flash, atkBlend);
      setJointDeg(rig.torso, -14 * flash, lerp(-24, 28, swing), 4 * flash, atkBlend);
      setJointDeg(rig.chest, -10 * flash, lerp(-22, 34, swing), 0, atkBlend);
      setJointDeg(rig.neck, 10 * flash, lerp(16, -24, swing), 0, atkBlend);
      setJointDeg(rig.head, 12 * flash, lerp(20, -28, swing), 0, atkBlend);
      setJointDeg(rig.hair_back, -42 - wave1 * 8, 0, lerp(14, -14, swing), atkBlend);
      setJointDeg(rig.l_clavicle, 0, lerp(22, -26, swing), -14, atkBlend);
      setJointDeg(rig.r_clavicle, 0, lerp(-22, 26, swing), 14, atkBlend);
      setJointDeg(rig.l_shoulder, lerp(78, -28, swing), lerp(44, -56, swing), lerp(-58, -82, swing), atkBlend);
      setJointDeg(rig.l_elbow, lerp(44, 10, swing), 0, 0, atkBlend);
      setJointDeg(rig.l_wrist, lerp(-24, 18, swing), lerp(-32, 38, swing), -18, atkBlend);
      setJointDeg(rig.r_shoulder, lerp(78, -28, swing), lerp(-44, 56, swing), lerp(58, 82, swing), atkBlend);
      setJointDeg(rig.r_elbow, lerp(44, 10, swing), 0, 0, atkBlend);
      setJointDeg(rig.r_wrist, lerp(-24, 18, swing), lerp(32, -38, swing), 18, atkBlend);
      setJointDeg(rig.scabbard_l, -24, 12, -18, atkBlend);
      setJointDeg(rig.scabbard_r, -24, -12, 18, atkBlend);
      setJointDeg(rig.skirt_l, -22, 0, -24, atkBlend);
      setJointDeg(rig.skirt_r, -22, 0, 24, atkBlend);
      setJointDeg(rig.l_hip, 38, 0, -8, atkBlend);
      setJointDeg(rig.l_knee, -48, 0, 0, atkBlend);
      setJointDeg(rig.l_ankle, 12, 0, 6, atkBlend);
      setJointDeg(rig.r_hip, -30, 0, 8, atkBlend);
      setJointDeg(rig.r_knee, -32, 0, 0, atkBlend);
      setJointDeg(rig.r_ankle, 24, 0, -6, atkBlend);
      setJointDeg(rig.cape_upper, -48 - wave1 * 9, lerp(16, -22, swing), lerp(10, -14, swing), atkBlend);
      setJointDeg(rig.cape_mid, -24 - wave2 * 12, 0, lerp(12, -18, swing), atkBlend);
      setJointDeg(rig.cape_lower, -14 - wave3 * 16, 0, lerp(14, -22, swing), atkBlend);
      break;
    }
    case 'COMBO_2': {
      // Hit 2: Ters Yükselen Kesim (Low coil -> twin explosive rising uppercut!)
      const rise = smoothstep(0.14, 0.78, cp);
      hipY = rig.hipsBaseY - 0.16 * (1 - rise) + 0.08 * rise;
      setJointDeg(rig.waist, lerp(-22, 14, rise), lerp(26, -28, rise), 6 * flash, atkBlend);
      setJointDeg(rig.torso, lerp(-18, 12, rise), lerp(22, -24, rise), -4 * flash, atkBlend);
      setJointDeg(rig.chest, lerp(-16, 18, rise), lerp(18, -28, rise), 0, atkBlend);
      setJointDeg(rig.neck, lerp(16, -8, rise), 0, 0, atkBlend);
      setJointDeg(rig.head, lerp(18, -10, rise), 0, 0, atkBlend);
      setJointDeg(rig.hair_back, -38 - 16 * rise, 0, lerp(-12, 12, rise), atkBlend);
      setJointDeg(rig.l_clavicle, 0, lerp(-20, 18, rise), -16, atkBlend);
      setJointDeg(rig.r_clavicle, 0, lerp(20, -18, rise), 16, atkBlend);
      setJointDeg(rig.l_shoulder, lerp(-44, 128, rise), lerp(-22, 18, rise), lerp(-68, -26, rise), atkBlend);
      setJointDeg(rig.l_elbow, lerp(58, 12, rise), 0, 0, atkBlend);
      setJointDeg(rig.l_wrist, lerp(28, -32, rise), 24, -14, atkBlend);
      setJointDeg(rig.r_shoulder, lerp(-44, 128, rise), lerp(22, -18, rise), lerp(68, 26, rise), atkBlend);
      setJointDeg(rig.r_elbow, lerp(58, 12, rise), 0, 0, atkBlend);
      setJointDeg(rig.r_wrist, lerp(28, -32, rise), -24, 14, atkBlend);
      setJointDeg(rig.scabbard_l, -28, 14, -22, atkBlend);
      setJointDeg(rig.scabbard_r, -28, -14, 22, atkBlend);
      setJointDeg(rig.skirt_l, -28, 0, -28, atkBlend);
      setJointDeg(rig.skirt_r, -28, 0, 28, atkBlend);
      setJointDeg(rig.l_hip, lerp(48, 18, rise), 0, -6, atkBlend);
      setJointDeg(rig.l_knee, lerp(-76, -34, rise), 0, 0, atkBlend);
      setJointDeg(rig.l_ankle, 22, 0, 4, atkBlend);
      setJointDeg(rig.r_hip, lerp(44, -24, rise), 0, 6, atkBlend);
      setJointDeg(rig.r_knee, lerp(-68, -22, rise), 0, 0, atkBlend);
      setJointDeg(rig.r_ankle, 16, 0, -4, atkBlend);
      setJointDeg(rig.cape_upper, -52 - 14 * rise - wave1 * 9, 0, lerp(-14, 14, rise), atkBlend);
      setJointDeg(rig.cape_mid, -26 - wave2 * 12, 0, lerp(-16, 16, rise), atkBlend);
      setJointDeg(rig.cape_lower, -16 - wave3 * 16, 0, lerp(-18, 18, rise), atkBlend);
      break;
    }
    case 'COMBO_3':
    case 'SPIN_SLASH': {
      // Hit 3 & F: Levi Kasırga Bitirici (High-speed double-axis vortex cyclone!)
      setJointDeg(rig.waist, -10, 0, 0, blend);
      setJointDeg(rig.torso, -16, 0, 0, blend);
      setJointDeg(rig.chest, -10, 0, 0, blend);
      setJointDeg(rig.neck, 12, 0, 0, blend);
      setJointDeg(rig.head, 14, 0, 0, blend);
      setJointDeg(rig.hair_back, -66 - wave1 * 12, 0, 0, blend);
      setJointDeg(rig.skirt_l, -38, 0, -34, blend);
      setJointDeg(rig.skirt_r, -38, 0, 34, blend);
      setJointDeg(rig.l_clavicle, 0, 0, -16, blend);
      setJointDeg(rig.r_clavicle, 0, 0, 16, blend);
      setJointDeg(rig.l_shoulder, 8, 0, -88, blend);
      setJointDeg(rig.l_elbow, 8, 0, 0, blend);
      setJointDeg(rig.l_wrist, -22, 30, -16, blend);
      setJointDeg(rig.r_shoulder, 8, 0, 88, blend);
      setJointDeg(rig.r_elbow, 8, 0, 0, blend);
      setJointDeg(rig.r_wrist, -22, -30, 16, blend);
      setJointDeg(rig.scabbard_l, -34, 14, -26, blend);
      setJointDeg(rig.scabbard_r, -34, -14, 26, blend);
      setJointDeg(rig.l_hip, 58, 0, -4, blend);
      setJointDeg(rig.l_knee, -88, 0, 0, blend);
      setJointDeg(rig.l_ankle, -30, 0, 0, blend);
      setJointDeg(rig.l_toe, -16, 0, 0, blend);
      setJointDeg(rig.r_hip, 48, 0, 4, blend);
      setJointDeg(rig.r_knee, -80, 0, 0, blend);
      setJointDeg(rig.r_ankle, -28, 0, 0, blend);
      setJointDeg(rig.r_toe, -16, 0, 0, blend);
      setJointDeg(rig.cape_upper, -72 - wave1 * 9, 0, 0, blend);
      setJointDeg(rig.cape_mid, -26 - wave2 * 13, 0, 0, blend);
      setJointDeg(rig.cape_lower, -14 - wave3 * 18, 0, 0, blend);
      break;
    }
    case 'BITE_HAND': {
      // Eren transformation hand-bite stance
      setJointDeg(rig.waist, -8, 6, 0, blend);
      setJointDeg(rig.torso, -10, -8, 0, blend);
      setJointDeg(rig.chest, -8, -10, 0, blend);
      setJointDeg(rig.neck, -12, 8, -6, blend);
      setJointDeg(rig.head, -16, 12, -8, blend);
      setJointDeg(rig.hair_back, -22 - wave1 * 8, 0, c * 4, blend);
      setJointDeg(rig.r_shoulder, 68, -24, 16, blend);
      setJointDeg(rig.r_elbow, 96, 0, 0, blend);
      setJointDeg(rig.r_wrist, 18, -14, 10, blend);
      setJointDeg(rig.l_shoulder, 14, 10, -22, blend);
      setJointDeg(rig.l_elbow, 38, 0, 0, blend);
      setJointDeg(rig.l_hip, 12, 0, -8, blend);
      setJointDeg(rig.r_hip, -10, 0, 8, blend);
      setJointDeg(rig.cape_upper, -26 - wave1 * 12, 0, c * 8, blend);
      setJointDeg(rig.cape_mid, -18 - wave2 * 14, 0, s * 10, blend);
      setJointDeg(rig.cape_lower, -14 - wave3 * 16, 0, 0, blend);
      break;
    }
    case 'AIR_GLIDE': {
      hipY = rig.hipsBaseY + s * 0.025;
      setJointDeg(rig.waist, -8, 0, c * 2, blend);
      setJointDeg(rig.torso, -14, 0, 0, blend);
      setJointDeg(rig.chest, -10, 0, c * 2.5, blend);
      setJointDeg(rig.neck, 14, 0, 0, blend);
      setJointDeg(rig.head, 16, 0, 0, blend);
      setJointDeg(rig.hair_back, -42 - wave1 * 10, 0, c * 5, blend);
      setJointDeg(rig.skirt_l, -24 - wave1 * 6, 0, -16, blend);
      setJointDeg(rig.skirt_r, -24 + wave1 * 6, 0, 16, blend);
      setJointDeg(rig.l_clavicle, 0, 0, -8, blend);
      setJointDeg(rig.r_clavicle, 0, 0, 8, blend);
      setJointDeg(rig.l_shoulder, -34, 0, -34, blend);
      setJointDeg(rig.l_elbow, 26, 0, 0, blend);
      setJointDeg(rig.l_wrist, -16, 18, -10, blend);
      setJointDeg(rig.r_shoulder, -34, 0, 34, blend);
      setJointDeg(rig.r_elbow, 26, 0, 0, blend);
      setJointDeg(rig.r_wrist, -16, -18, 10, blend);
      setJointDeg(rig.scabbard_l, -22, 8, -14, blend);
      setJointDeg(rig.scabbard_r, -22, -8, 14, blend);
      setJointDeg(rig.l_hip, -16 + s * 6, 0, -4, blend);
      setJointDeg(rig.l_knee, -46, 0, 0, blend);
      setJointDeg(rig.l_ankle, -28, 0, 0, blend);
      setJointDeg(rig.l_toe, -18, 0, 0, blend);
      setJointDeg(rig.r_hip, -28 - s * 6, 0, 4, blend);
      setJointDeg(rig.r_knee, -58, 0, 0, blend);
      setJointDeg(rig.r_ankle, -32, 0, 0, blend);
      setJointDeg(rig.r_toe, -18, 0, 0, blend);
      setJointDeg(rig.cape_upper, -54 - wave1 * 8, 0, c * 4, blend);
      setJointDeg(rig.cape_mid, -20 - wave2 * 12, 0, s * 6, blend);
      setJointDeg(rig.cape_lower, -10 - wave3 * 16, 0, wave2 * 8, blend);
      break;
    }
    case 'GRAPPLE_PULL': {
      hipY = rig.hipsBaseY + s * 0.02;
      setJointDeg(rig.waist, -12, 0, s * 2, blend);
      setJointDeg(rig.torso, -18, 0, 0, blend);
      setJointDeg(rig.chest, -12, 0, s * 2.5, blend);
      setJointDeg(rig.neck, 18, 0, 0, blend);
      setJointDeg(rig.head, 22, 0, 0, blend);
      setJointDeg(rig.hair_back, -56 - wave1 * 12, 0, s * 6, blend);
      setJointDeg(rig.skirt_l, -34 - wave1 * 7, 0, -20, blend);
      setJointDeg(rig.skirt_r, -34 + wave1 * 7, 0, 20, blend);
      setJointDeg(rig.l_clavicle, 0, -10, -10, blend);
      setJointDeg(rig.r_clavicle, 0, 10, 10, blend);
      setJointDeg(rig.l_shoulder, -42, 0, -48, blend);
      setJointDeg(rig.l_elbow, 32, 0, 0, blend);
      setJointDeg(rig.l_wrist, -18, 20, -12, blend);
      setJointDeg(rig.r_shoulder, -42, 0, 48, blend);
      setJointDeg(rig.r_elbow, 32, 0, 0, blend);
      setJointDeg(rig.r_wrist, -18, -20, 12, blend);
      setJointDeg(rig.scabbard_l, -28, 10, -18, blend);
      setJointDeg(rig.scabbard_r, -28, -10, 18, blend);
      setJointDeg(rig.l_hip, 44, 0, -5, blend);
      setJointDeg(rig.l_knee, -76, 0, 0, blend);
      setJointDeg(rig.l_ankle, -32, 0, 0, blend);
      setJointDeg(rig.l_toe, -20, 0, 0, blend);
      setJointDeg(rig.r_hip, 32, 0, 5, blend);
      setJointDeg(rig.r_knee, -64, 0, 0, blend);
      setJointDeg(rig.r_ankle, -28, 0, 0, blend);
      setJointDeg(rig.r_toe, -20, 0, 0, blend);
      setJointDeg(rig.cape_upper, -62 - wave1 * 9, 0, c * 5, blend);
      setJointDeg(rig.cape_mid, -22 - wave2 * 13, 0, s * 8, blend);
      setJointDeg(rig.cape_lower, -12 - wave3 * 18, 0, wave2 * 9, blend);
      break;
    }
  }

  // Layered upper/lower body separation: spine twist, grapple lean & follow-through
  const leanX = clamp(p.grappleLeanX ?? 0, -1, 1);
  if (Math.abs(leanX) > 0.02 || kTorque > 0.05) {
    const twistRad = (leanX * 14 + kTorque * 22 * Math.sin(p.flutterTime * 2.4)) * DEG;
    rig.waist.rotation.y += twistRad * 0.35;
    rig.chest.rotation.y += twistRad * 0.65;
    rig.waist.rotation.z += -leanX * 11 * DEG;
    const ftBoost = kTorque * 16 * DEG;
    rig.cape_upper.rotation.x -= ftBoost * 0.6;
    rig.cape_mid.rotation.x -= ftBoost * 0.9;
    rig.cape_lower.rotation.x -= ftBoost * 1.2;
    rig.hair_back.rotation.x -= ftBoost * 0.7;
  }

  rig.hips.position.y = lerp(rig.hips.position.y, hipY, blend);

  if (p.state === 'COMBO_3' || p.state === 'SPIN_SLASH' || p.kasirgaPhase === 'DECAY') {
    rig.hips.rotation.y = p.spinYaw;
    rig.hips.rotation.z = p.spinRoll;
    rig.hips.rotation.x = -24 * DEG * (p.kasirgaPhase === 'DECAY' ? clamp(kTorque + 0.2, 0.2, 1) : 1);
  } else {
    rig.hips.rotation.y = dampAngle(rig.hips.rotation.y, 0, blend);
    rig.hips.rotation.z = dampAngle(rig.hips.rotation.z, 0, blend);
    rig.hips.rotation.x = dampAngle(rig.hips.rotation.x, 0, blend);
  }
}

export function updateTitanAnimation(
  rig: TitanJoints,
  bobTime: number,
  walking: boolean,
  delta: number,
  poseMode: TitanPoseMode = 'normal',
  hitFlash = 0,
  hitReactTimer = 0,
  hitDirX = 0,
  hitDirY = 0,
  dissolveProgress = 0
): void {
  // Clean limp collapse when defeated: NO accumulating +=/*=, NO tremor, NO jaw/tongue spasm
  if (dissolveProgress > 0) {
    const dp = clamp(dissolveProgress, 0, 1);
    const dBlend = clamp(1 - Math.exp(-7.5 * delta), 0.06, 0.45);
    const fall = Math.min(1, dp * 1.45);
    setJointDeg(rig.waist, -18 * fall, 0, 4 * fall, dBlend);
    setJointDeg(rig.torso, -22 * fall, 0, 3 * fall, dBlend);
    setJointDeg(rig.chest, -14 * fall, 0, 0, dBlend);
    setJointDeg(rig.neck, -18 * fall, 0, 0, dBlend);
    setJointDeg(rig.head, -24 * fall, 6 * fall, 8 * fall, dBlend);
    setJointDeg(rig.jaw, -14 * fall, 0, 0, dBlend);
    setJointDeg(rig.tongue, 4, 0, 0, dBlend);
    setJointDeg(rig.l_clavicle, 0, 0, -6 * fall, dBlend);
    setJointDeg(rig.r_clavicle, 0, 0, 6 * fall, dBlend);
    setJointDeg(rig.l_shoulder, 28 * fall, 0, -14 * fall, dBlend);
    setJointDeg(rig.l_elbow, 18 * fall, 0, 0, dBlend);
    setJointDeg(rig.l_wrist, -12 * fall, 0, 0, dBlend);
    setJointDeg(rig.l_fingers, 16, 0, 0, dBlend);
    setJointDeg(rig.r_shoulder, 24 * fall, 0, 14 * fall, dBlend);
    setJointDeg(rig.r_elbow, 22 * fall, 0, 0, dBlend);
    setJointDeg(rig.r_wrist, -12 * fall, 0, 0, dBlend);
    setJointDeg(rig.r_fingers, 16, 0, 0, dBlend);
    setJointDeg(rig.l_hip, 48 * fall, 0, -8 * fall, dBlend);
    setJointDeg(rig.l_knee, -92 * fall, 0, 0, dBlend);
    setJointDeg(rig.l_ankle, 28 * fall, 0, 0, dBlend);
    setJointDeg(rig.l_toe, -14 * fall, 0, 0, dBlend);
    setJointDeg(rig.r_hip, 44 * fall, 0, 8 * fall, dBlend);
    setJointDeg(rig.r_knee, -88 * fall, 0, 0, dBlend);
    setJointDeg(rig.r_ankle, 28 * fall, 0, 0, dBlend);
    setJointDeg(rig.r_toe, -14 * fall, 0, 0, dBlend);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY * (1 - fall * 0.42), dBlend);
    return;
  }

  const blend = clamp(1 - Math.exp(-(poseMode === 'normal' ? 11 : 13) * delta), 0.05, 1);
  const s = Math.sin(bobTime);
  const c = Math.cos(bobTime);
  const s2 = Math.sin(bobTime * 2);
  const bounceScale = clamp(rig.heightM / 15, 0.35, 1.15);
  const tremor = Math.sin(bobTime * 7.5) * (hitFlash > 0 ? 5.2 : 2.0);

  // Apply additive directional hit_react recoil offset at end (never accumulates during dissolve)
  const applyHitReactAndDissolve = () => {
    if (hitReactTimer > 0) {
      const rw = clamp(hitReactTimer / 0.36, 0, 1) * 0.38;
      rig.torso.rotation.z += (-hitDirX * 14 * rw) * DEG;
      rig.torso.rotation.x += (hitDirY * 10 * rw) * DEG;
      rig.head.rotation.z += (-hitDirX * 18 * rw) * DEG;
      rig.head.rotation.y += (hitDirX * 12 * rw) * DEG;
    }
  };

  if (poseMode === 'kneel_left' || poseMode === 'kneel_right') {
    const kSign = poseMode === 'kneel_left' ? 1 : -1;
    // Dramatic anime knee-cut collapse: Titan plunges down onto cut knee, nape drops into blade range!
    setJointDeg(rig.waist, -16 + tremor * 0.5, kSign * 14, -kSign * 12, blend);
    setJointDeg(rig.torso, -22, kSign * 10, -kSign * 8, blend);
    setJointDeg(rig.chest, -18, -kSign * 8, kSign * 6, blend);
    setJointDeg(rig.neck, 24, -kSign * 6, 0, blend);
    setJointDeg(rig.head, 28 + Math.sin(bobTime * 4) * 5, kSign * 12, -kSign * 10, blend);
    setJointDeg(rig.jaw, -56 - Math.abs(s) * 14, 0, 0, blend);
    setJointDeg(rig.tongue, 32 + Math.abs(s2) * 12, s * 14, 0, blend);

    // Cut knee slams backward onto ground; opposite leg braces forward
    if (poseMode === 'kneel_left') {
      setJointDeg(rig.l_hip, 52, 0, -8, blend);
      setJointDeg(rig.l_knee, -112, 0, 0, blend);
      setJointDeg(rig.l_ankle, 32, 0, 0, blend);
      setJointDeg(rig.r_hip, -52, 0, 10, blend);
      setJointDeg(rig.r_knee, -76, 0, 0, blend);
      setJointDeg(rig.r_ankle, 28, 0, 0, blend);
      setJointDeg(rig.l_shoulder, 78, 0, -28, blend);
      setJointDeg(rig.l_elbow, 18, 0, 0, blend);
      setJointDeg(rig.r_shoulder, -12, 0, 42, blend);
      setJointDeg(rig.r_elbow, 38, 0, 0, blend);
    } else {
      setJointDeg(rig.r_hip, 52, 0, 8, blend);
      setJointDeg(rig.r_knee, -112, 0, 0, blend);
      setJointDeg(rig.r_ankle, 32, 0, 0, blend);
      setJointDeg(rig.l_hip, -52, 0, -10, blend);
      setJointDeg(rig.l_knee, -76, 0, 0, blend);
      setJointDeg(rig.l_ankle, 28, 0, 0, blend);
      setJointDeg(rig.r_shoulder, 78, 0, 28, blend);
      setJointDeg(rig.r_elbow, 18, 0, 0, blend);
      setJointDeg(rig.l_shoulder, -12, 0, -42, blend);
      setJointDeg(rig.l_elbow, 38, 0, 0, blend);
    }
    setJointDeg(rig.l_clavicle, 0, 0, -10, blend);
    setJointDeg(rig.r_clavicle, 0, 0, 10, blend);
    setJointDeg(rig.l_wrist, -24, 0, 0, blend);
    setJointDeg(rig.r_wrist, -24, 0, 0, blend);
    setJointDeg(rig.l_fingers, 38 + Math.abs(s) * 18, 0, 0, blend);
    setJointDeg(rig.r_fingers, 38 + Math.abs(c) * 18, 0, 0, blend);
    setJointDeg(rig.l_toe, -22, 0, 0, blend);
    setJointDeg(rig.r_toe, -22, 0, 0, blend);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY * 0.61 + Math.abs(s2) * 0.08 * bounceScale, blend);
    applyHitReactAndDissolve();
    return;
  }

  if (poseMode === 'stagger_fall') {
    // Both legs severed: collapses flat forward on hands & knees with nape fully exposed!
    setJointDeg(rig.waist, -28 + tremor * 0.6, s * 5, 0, blend);
    setJointDeg(rig.torso, -26, -s * 4, 0, blend);
    setJointDeg(rig.chest, -16, 0, 0, blend);
    setJointDeg(rig.neck, 34, 0, 0, blend);
    setJointDeg(rig.head, 28, s * 10, 0, blend);
    setJointDeg(rig.jaw, -62, 0, 0, blend);
    setJointDeg(rig.tongue, 34, s * 16, 0, blend);
    setJointDeg(rig.l_hip, 64, 0, -14, blend);
    setJointDeg(rig.l_knee, -108, 0, 0, blend);
    setJointDeg(rig.l_ankle, 34, 0, 0, blend);
    setJointDeg(rig.r_hip, 64, 0, 14, blend);
    setJointDeg(rig.r_knee, -108, 0, 0, blend);
    setJointDeg(rig.r_ankle, 34, 0, 0, blend);
    setJointDeg(rig.l_shoulder, 94, 0, -34, blend);
    setJointDeg(rig.l_elbow, 14, 0, 0, blend);
    setJointDeg(rig.r_shoulder, 94, 0, 34, blend);
    setJointDeg(rig.r_elbow, 14, 0, 0, blend);
    setJointDeg(rig.l_wrist, -38, 0, 0, blend);
    setJointDeg(rig.r_wrist, -38, 0, 0, blend);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY * 0.43, blend);
    applyHitReactAndDissolve();
    return;
  }

  if (poseMode === 'arm_recoil_l' || poseMode === 'arm_recoil_r') {
    const aSign = poseMode === 'arm_recoil_l' ? 1 : -1;
    setJointDeg(rig.waist, 10, -aSign * 22, aSign * 14, blend);
    setJointDeg(rig.torso, 12, -aSign * 18, aSign * 10, blend);
    setJointDeg(rig.chest, 8, -aSign * 14, 0, blend);
    setJointDeg(rig.neck, -8, aSign * 18, 0, blend);
    setJointDeg(rig.head, -14, aSign * 24, aSign * 12, blend);
    setJointDeg(rig.jaw, -52, 0, 0, blend);
    setJointDeg(rig.l_shoulder, poseMode === 'arm_recoil_l' ? -48 + tremor : 28, 0, poseMode === 'arm_recoil_l' ? -38 : -16, blend);
    setJointDeg(rig.l_elbow, poseMode === 'arm_recoil_l' ? 12 : 76, 0, 0, blend);
    setJointDeg(rig.r_shoulder, poseMode === 'arm_recoil_r' ? -48 + tremor : 28, 0, poseMode === 'arm_recoil_r' ? 38 : 16, blend);
    setJointDeg(rig.r_elbow, poseMode === 'arm_recoil_r' ? 12 : 76, 0, 0, blend);
    setJointDeg(rig.l_hip, -10, 0, -6, blend);
    setJointDeg(rig.l_knee, -18, 0, 0, blend);
    setJointDeg(rig.r_hip, 14, 0, 6, blend);
    setJointDeg(rig.r_knee, -24, 0, 0, blend);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY * 0.91, blend);
    applyHitReactAndDissolve();
    return;
  }

  if (poseMode === 'blind') {
    // Classic anime eye-cut blind stagger: slams both hands up over face!
    setJointDeg(rig.waist, 12, s * 10, 0, blend);
    setJointDeg(rig.torso, 10, -s * 8, 0, blend);
    setJointDeg(rig.chest, 8, 0, 0, blend);
    setJointDeg(rig.neck, -18, s * 18, 0, blend);
    setJointDeg(rig.head, -22, -s * 24, s * 12, blend);
    setJointDeg(rig.jaw, -58, 0, 0, blend);
    setJointDeg(rig.l_shoulder, 118, 18, -14, blend);
    setJointDeg(rig.l_elbow, 94, 0, 0, blend);
    setJointDeg(rig.r_shoulder, 118, -18, 14, blend);
    setJointDeg(rig.r_elbow, 94, 0, 0, blend);
    setJointDeg(rig.l_hip, -14 + s * 10, 0, -6, blend);
    setJointDeg(rig.l_knee, -28, 0, 0, blend);
    setJointDeg(rig.r_hip, 16 - s * 10, 0, 6, blend);
    setJointDeg(rig.r_knee, -24, 0, 0, blend);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY * 0.85, blend);
    applyHitReactAndDissolve();
    return;
  }

  if (!walking) {
    setJointDeg(rig.waist, -1.5 - s * 1.4, c * 2.5, s * 1.2, blend);
    setJointDeg(rig.torso, -2 - s * 1.8, -c * 2, -s, blend);
    setJointDeg(rig.chest, -s * 2.6, c * 4, 0, blend);
    setJointDeg(rig.neck, 2 + s * 1.8, -c * 3.5, s * 2, blend);
    setJointDeg(rig.head, s * 3, c * 9, s * 2.5, blend);
    setJointDeg(rig.jaw, -26 - Math.abs(s) * 24, 0, 0, blend);
    setJointDeg(rig.tongue, 16 + Math.abs(s) * 14, s2 * 18, c * 8, blend);
    setJointDeg(rig.l_clavicle, 0, 0, -2 - s * 2, blend);
    setJointDeg(rig.r_clavicle, 0, 0, 2 + s * 2, blend);
    setJointDeg(rig.l_shoulder, 12 + s * 4, 0, -11, blend);
    setJointDeg(rig.l_elbow, 22, 0, 0, blend);
    setJointDeg(rig.l_wrist, -8 + s * 6, 0, -8, blend);
    setJointDeg(rig.l_fingers, 18 + Math.abs(s) * 22, 0, 0, blend);
    setJointDeg(rig.r_shoulder, 12 - s * 4, 0, 11, blend);
    setJointDeg(rig.r_elbow, 22, 0, 0, blend);
    setJointDeg(rig.r_wrist, -8 - s * 6, 0, 8, blend);
    setJointDeg(rig.r_fingers, 18 + Math.abs(c) * 22, 0, 0, blend);
    setJointDeg(rig.l_hip, 2, 0, -2, blend);
    setJointDeg(rig.l_knee, -4, 0, 0, blend);
    setJointDeg(rig.l_ankle, 2, 0, 2, blend);
    setJointDeg(rig.l_toe, 0, 0, 0, blend);
    setJointDeg(rig.r_hip, -2, 0, 2, blend);
    setJointDeg(rig.r_knee, -4, 0, 0, blend);
    setJointDeg(rig.r_ankle, 6, 0, -2, blend);
    setJointDeg(rig.r_toe, -2, 0, 0, blend);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY + s * 0.07 * bounceScale, blend);
    applyHitReactAndDissolve();
    return;
  }

  if (rig.variant === 0) {
    setJointDeg(rig.waist, -5, -s * 6, s * 4.5, blend);
    setJointDeg(rig.torso, -6, s * 10, -s * 5, blend);
    setJointDeg(rig.chest, -5, s * 12, c * 4, blend);
    setJointDeg(rig.neck, 5, -s * 5, -s * 2.5, blend);
    setJointDeg(rig.head, 6, -s * 10, s * 4.5, blend);
    setJointDeg(rig.jaw, -32 - Math.abs(s) * 28, 0, 0, blend);
    setJointDeg(rig.tongue, 22 + Math.abs(s) * 14, s * 22, c * 8, blend);
    setJointDeg(rig.l_clavicle, 0, -s * 8, -5 - Math.max(0, s) * 6, blend);
    setJointDeg(rig.r_clavicle, 0, s * 8, 5 + Math.max(0, -s) * 6, blend);
    setJointDeg(rig.l_hip, s * 30, 0, -2, blend);
    setJointDeg(rig.l_knee, -Math.max(0, -s) * 44 - 6, 0, 0, blend);
    setJointDeg(rig.l_ankle, Math.max(0, s) * 16 - Math.max(0, -s) * 18, 0, 2, blend);
    setJointDeg(rig.l_toe, Math.max(0, -s) * 24, 0, 0, blend);
    setJointDeg(rig.r_hip, -s * 30, 0, 2, blend);
    setJointDeg(rig.r_knee, -Math.max(0, s) * 44 - 6, 0, 0, blend);
    setJointDeg(rig.r_ankle, Math.max(0, -s) * 16 - Math.max(0, s) * 18, 0, -2, blend);
    setJointDeg(rig.r_toe, Math.max(0, s) * 24, 0, 0, blend);
    setJointDeg(rig.l_shoulder, -s * 30 + 14, 0, -14, blend);
    setJointDeg(rig.l_elbow, 26 + Math.max(0, s) * 16, 0, 0, blend);
    setJointDeg(rig.l_wrist, -12 + c * 10, 0, -10, blend);
    setJointDeg(rig.l_fingers, 28 + Math.abs(s) * 26, 0, 0, blend);
    setJointDeg(rig.r_shoulder, s * 30 + 14, 0, 14, blend);
    setJointDeg(rig.r_elbow, 26 + Math.max(0, -s) * 16, 0, 0, blend);
    setJointDeg(rig.r_wrist, -12 - c * 10, 0, 10, blend);
    setJointDeg(rig.r_fingers, 28 + Math.abs(c) * 26, 0, 0, blend);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY + Math.abs(s) * 0.36 * bounceScale, blend);
  } else if (rig.variant === 2) {
    setJointDeg(rig.waist, -12, -s * 10, s * 6, blend);
    setJointDeg(rig.torso, -14, s * 16, -s * 6, blend);
    setJointDeg(rig.chest, -14, s * 18, c * 6, blend);
    setJointDeg(rig.neck, 12, -s * 8, c * 5, blend);
    setJointDeg(rig.head, 14, -s * 16, c * 11, blend);
    setJointDeg(rig.jaw, -42 - Math.abs(s) * 24, 0, 0, blend);
    setJointDeg(rig.tongue, 28 + Math.abs(s) * 18, s2 * 28, c * 12, blend);
    setJointDeg(rig.l_clavicle, 0, -s * 12, -8, blend);
    setJointDeg(rig.r_clavicle, 0, s * 12, 8, blend);
    setJointDeg(rig.l_hip, s * 50, 0, -3, blend);
    setJointDeg(rig.l_knee, -Math.max(0, -s) * 70 - 10, 0, 0, blend);
    setJointDeg(rig.l_ankle, Math.max(0, s) * 20 - Math.max(0, -s) * 24, 0, 0, blend);
    setJointDeg(rig.l_toe, Math.max(0, -s) * 30, 0, 0, blend);
    setJointDeg(rig.r_hip, -s * 50, 0, 3, blend);
    setJointDeg(rig.r_knee, -Math.max(0, s) * 70 - 10, 0, 0, blend);
    setJointDeg(rig.r_ankle, Math.max(0, -s) * 20 - Math.max(0, s) * 24, 0, 0, blend);
    setJointDeg(rig.r_toe, Math.max(0, s) * 30, 0, 0, blend);
    setJointDeg(rig.l_shoulder, 48 - s * 42, 0, -24, blend);
    setJointDeg(rig.l_elbow, 38 + Math.max(0, s) * 22, 0, 0, blend);
    setJointDeg(rig.l_wrist, -16 + s * 18, 0, -16, blend);
    setJointDeg(rig.l_fingers, -12 + Math.abs(s) * 48, 0, 0, blend);
    setJointDeg(rig.r_shoulder, 48 + s * 42, 0, 24, blend);
    setJointDeg(rig.r_elbow, 38 + Math.max(0, -s) * 22, 0, 0, blend);
    setJointDeg(rig.r_wrist, -16 - s * 18, 0, 16, blend);
    setJointDeg(rig.r_fingers, -12 + Math.abs(c) * 48, 0, 0, blend);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY + Math.abs(s) * 0.46 * bounceScale, blend);
  } else {
    setJointDeg(rig.waist, -5, -s * 7, s * 4.5, blend);
    setJointDeg(rig.torso, -6, s * 11, -s * 4.5, blend);
    setJointDeg(rig.chest, -7, s * 12, c * 4, blend);
    setJointDeg(rig.neck, 5, -s * 7, c * 4.5, blend);
    setJointDeg(rig.head, 8, -s * 14, c * 9, blend);
    setJointDeg(rig.jaw, -38 - Math.abs(s) * 24, 0, 0, blend);
    setJointDeg(rig.tongue, 24 + Math.abs(c) * 16, s * 26, c * 10, blend);
    setJointDeg(rig.l_clavicle, 0, -s * 6, -4, blend);
    setJointDeg(rig.r_clavicle, 0, s * 6, 4, blend);
    setJointDeg(rig.l_hip, s * 36, 0, -2, blend);
    setJointDeg(rig.l_knee, -Math.max(0, -s) * 48 - 6, 0, 0, blend);
    setJointDeg(rig.l_ankle, Math.max(0, s) * 14 - Math.max(0, -s) * 18, 0, 2, blend);
    setJointDeg(rig.l_toe, Math.max(0, -s) * 22, 0, 0, blend);
    setJointDeg(rig.r_hip, -s * 36, 0, 2, blend);
    setJointDeg(rig.r_knee, -Math.max(0, s) * 48 - 6, 0, 0, blend);
    setJointDeg(rig.r_ankle, Math.max(0, -s) * 14 - Math.max(0, s) * 18, 0, -2, blend);
    setJointDeg(rig.r_toe, Math.max(0, s) * 22, 0, 0, blend);
    setJointDeg(rig.l_shoulder, 38 - s * 22, 0, -14, blend);
    setJointDeg(rig.l_elbow, 26, 0, 0, blend);
    setJointDeg(rig.l_wrist, -20 + s * 14, 0, -12, blend);
    setJointDeg(rig.l_fingers, 12 + Math.abs(s) * 32, 0, 0, blend);
    setJointDeg(rig.r_shoulder, 38 + s * 22, 0, 14, blend);
    setJointDeg(rig.r_elbow, 26, 0, 0, blend);
    setJointDeg(rig.r_wrist, -20 - s * 14, 0, 12, blend);
    setJointDeg(rig.r_fingers, 12 + Math.abs(c) * 32, 0, 0, blend);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY + Math.abs(s) * 0.3 * bounceScale, blend);
  }
  applyHitReactAndDissolve();
}

export interface AttackTitanJoints {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  hairBack: THREE.Group;
  hairL: THREE.Group;
  hairR: THREE.Group;
  lClavicle: THREE.Group;
  lShoulder: THREE.Group;
  lElbow: THREE.Group;
  lWrist: THREE.Group;
  lFistCrystal: THREE.Group;
  rClavicle: THREE.Group;
  rShoulder: THREE.Group;
  rElbow: THREE.Group;
  rWrist: THREE.Group;
  rFistCrystal: THREE.Group;
  lHip: THREE.Group;
  lKnee: THREE.Group;
  lAnkle: THREE.Group;
  rHip: THREE.Group;
  rKnee: THREE.Group;
  rAnkle: THREE.Group;
  skinMat: THREE.MeshStandardMaterial;
  muscleMat: THREE.MeshStandardMaterial;
  crystalMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshBasicMaterial;
  eyeGlowMat: THREE.MeshBasicMaterial;
  hipsBaseY: number;
}

/**
 * Generates seamless 512px procedural maps faithful to the Eren Attack Titan reference art:
 * warm sandy golden-tan ochre skin (#b8956c), fine dry parchment crackled mottling,
 * bold dark-umber inked muscle contour striations, subtle sheen roughness, and restrained amber veins.
 */
function createAttackTitanPbrMaps(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const S = 512;
  const albedoC = document.createElement('canvas');
  const bumpC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  const emiC = document.createElement('canvas');
  albedoC.width = bumpC.width = roughC.width = emiC.width = S;
  albedoC.height = bumpC.height = roughC.height = emiC.height = S;

  const actx = albedoC.getContext('2d')!;
  const bctx = bumpC.getContext('2d')!;
  const rctx = roughC.getContext('2d')!;
  const ectx = emiC.getContext('2d')!;

  // Reference-faithful warm sandy golden-tan ochre skin base
  actx.fillStyle = '#b9966c';
  actx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#b8b8b8'; // ~0.72 matte parchment skin with lighter highlight patches
  rctx.fillRect(0, 0, S, S);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, S, S);

  // Subtle organic mottled tone washes matching the painterly ochre shading
  for (let i = 0; i < 160; i++) {
    const cx = (i * 97 + (i % 7) * 41) % S;
    const cy = (i * 139 + (i % 11) * 29) % S;
    const rad = 22 + (i % 5) * 14;
    const g = actx.createRadialGradient(cx, cy, 2, cx, cy, rad);
    const light = i % 2 === 0;
    g.addColorStop(0, light ? 'rgba(228, 198, 158, 0.16)' : 'rgba(96, 68, 42, 0.15)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = g;
    actx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }

  // Soft painterly vertical-diagonal muscle fibers (avoids horizontal ring banding across torso/limbs)
  for (let i = 0; i < 360; i++) {
    const x = (i * 67 + (i % 13) * 17) % S;
    const y = (i * 83 + (i % 9) * 23) % S;
    const w = 10 + (i % 18);
    const h = 42 + (i % 95);
    const dark = i % 3 === 0;
    const ag = actx.createRadialGradient(x, y, 2, x, y, Math.max(w, h) * 0.45);
    ag.addColorStop(0, dark ? 'rgba(64, 42, 24, 0.14)' : 'rgba(232, 206, 166, 0.14)');
    ag.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = ag;
    actx.fillRect(x - w * 2, y - h * 0.5, w * 4, h);

    const bg = bctx.createRadialGradient(x, y, 1, x, y, Math.max(w, h) * 0.35);
    bg.addColorStop(0, dark ? 'rgba(86,86,86,0.18)' : 'rgba(182,182,182,0.18)');
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    bctx.fillStyle = bg;
    bctx.fillRect(x - w * 2, y - h * 0.5, w * 4, h);

    if (!dark && i % 2 === 0) {
      rctx.fillStyle = 'rgba(118, 118, 118, 0.18)';
      rctx.fillRect(x, y, w * 1.1, h * 0.55);
    }
  }

  // Fine crackled dry-parchment skin grain / inked surface veins seen on forearms, chest & legs
  const drawCrackVein = (startX: number, startY: number, seed: number, depth: number) => {
    let cx = startX;
    let cy = startY;
    let ang = (seed * 1.9) % (Math.PI * 2);
    actx.beginPath();
    bctx.beginPath();
    ectx.beginPath();
    actx.moveTo(cx, cy);
    bctx.moveTo(cx, cy);
    ectx.moveTo(cx, cy);
    const steps = depth === 0 ? 14 : 7;
    for (let st = 1; st <= steps; st++) {
      ang += Math.sin(seed * 3.4 + st * 1.85) * 0.78;
      cx += Math.cos(ang) * (depth === 0 ? 11 : 7);
      cy += Math.sin(ang) * (depth === 0 ? 13 : 8);
      actx.lineTo(cx, cy);
      bctx.lineTo(cx, cy);
      ectx.lineTo(cx, cy);
      if (depth === 0 && st % 4 === 0) {
        drawCrackVein(cx, cy, seed + st * 5.7, 1);
      }
    }
    actx.strokeStyle = depth === 0 ? 'rgba(52, 34, 18, 0.30)' : 'rgba(52, 34, 18, 0.18)';
    actx.lineWidth = depth === 0 ? 1.5 : 0.85;
    actx.stroke();

    bctx.strokeStyle = 'rgba(92, 92, 92, 0.32)';
    bctx.lineWidth = depth === 0 ? 1.5 : 0.9;
    bctx.stroke();

    if (depth === 0) {
      ectx.strokeStyle = 'rgba(255, 112, 34, 0.45)';
      ectx.lineWidth = 1.0;
      ectx.stroke();
    }
  };

  for (let v = 0; v < 36; v++) {
    drawCrackVein((v * 113 + 31) % S, (v * 79 + 47) % S, v * 6.31 + 1.1, 0);
  }

  const wrap = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 1);
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  return {
    map: wrap(albedoC, true),
    bumpMap: wrap(bumpC, false),
    roughnessMap: wrap(roughC, false),
    emissiveMap: wrap(emiC, true),
  };
}

export function createEyeGlowSpriteTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1.5, 32, 32, 28);
  g.addColorStop(0, 'rgba(220, 255, 232, 1.0)');
  g.addColorStop(0.20, 'rgba(72, 255, 136, 0.85)');
  g.addColorStop(0.55, 'rgba(20, 200, 86, 0.24)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Generates an inverted-hull anime ink contour outline mesh by pushing vertices
 * uniformly along their smoothed normals. Gives razor-sharp Attack on Titan
 * illustrated linework around muscles, jaw, ears, claws, and hair strands.
 */
export function addInkHull(
  mesh: THREE.Mesh,
  inkMat: THREE.Material,
  thickness: number
): THREE.Mesh {
  const src = mesh.geometry;
  const clone = src.clone();
  if (!clone.getAttribute('normal')) {
    clone.computeVertexNormals();
  }
  const pos = clone.getAttribute('position') as THREE.BufferAttribute;
  const norm = clone.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + norm.getX(i) * thickness,
      pos.getY(i) + norm.getY(i) * thickness,
      pos.getZ(i) + norm.getZ(i) * thickness
    );
  }
  pos.needsUpdate = true;
  const hull = new THREE.Mesh(clone, inkMat);
  hull.castShadow = false;
  hull.receiveShadow = false;
  hull.raycast = () => {};
  mesh.add(hull);
  return hull;
}

/**
 * Helper to draw crisp recessed dark-umber inked muscle contour lines
 * directly onto the torso/limbs for authentic anime anatomy definition.
 */
export function addContourLine(
  parent: THREE.Object3D,
  pts: Array<[number, number, number]>,
  radiusStart: number,
  radiusEnd: number,
  mat: THREE.Material,
  tubularSegs = 12
): THREE.Mesh {
  const geo = createTaperedStrandGeo(pts, radiusStart, radiusEnd, tubularSegs, 5);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false;
  parent.add(m);
  return m;
}

function createHardeningGauntlet(s: number, crystalMat: THREE.Material): THREE.Group {
  const grp = new THREE.Group();
  grp.visible = false;

  const shellGeo = createLoftGeometry(
    [
      { y: 1.55 * s, rx: 0.66 * s, rz: 0.60 * s, shapeMod: (th) => 1 + 0.11 * Math.cos(th * 6) },
      { y: 0.95 * s, rx: 0.74 * s, rz: 0.68 * s, shapeMod: (th) => 1 + 0.13 * Math.cos(th * 5 + 0.4) },
      { y: 0.15 * s, rx: 0.68 * s, rz: 0.62 * s, shapeMod: (th) => 1 + 0.14 * Math.cos(th * 6 + 0.8) },
      { y: -0.55 * s, rx: 0.76 * s, rz: 0.70 * s, shapeMod: (th) => 1 + 0.16 * Math.cos(th * 5) },
      { y: -1.12 * s, rx: 0.50 * s, rz: 0.48 * s },
    ],
    14,
    true,
    true
  );
  const shell = new THREE.Mesh(shellGeo, crystalMat);
  grp.add(shell);

  const spikeData: Array<[number, number, number, number, number, number, number]> = [
    [0.0, 0.95, 0.56, 0.24, 1.85, 0.48, 0.0],
    [-0.46, 0.45, 0.40, 0.20, 1.48, 0.44, -0.55],
    [0.46, 0.45, 0.40, 0.20, 1.48, 0.44, 0.55],
    [-0.34, -0.42, 0.52, 0.19, 1.15, 0.65, -0.45],
    [0.34, -0.42, 0.52, 0.19, 1.15, 0.65, 0.45],
    [0.0, -0.78, -0.60, 0.22, 0.95, -0.92, 0.0],
    [-0.33, -0.76, -0.54, 0.16, 0.80, -0.92, -0.22],
    [0.33, -0.76, -0.54, 0.16, 0.80, -0.92, 0.22],
  ];
  for (const [px, py, pz, r, h, rx, rz] of spikeData) {
    const sp = new THREE.Mesh(new THREE.ConeGeometry(r * s, h * s, 5), crystalMat);
    sp.position.set(px * s, py * s, pz * s);
    sp.rotation.set(rx, 0, rz);
    grp.add(sp);
  }
  return grp;
}

export function buildAttackTitanRig(heightM = 15): AttackTitanJoints {
  const s = heightM / 15.0;
  const root = new THREE.Group();
  root.name = 'ErenAttackTitanRig';

  const pbr = createAttackTitanPbrMaps();

  // Authentic sandy golden-tan ochre skin matching /public/assets/aistudio/image_51f18a59.png
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd8bd96,
    map: pbr.map,
    bumpMap: pbr.bumpMap,
    bumpScale: 0.10 * s,
    roughnessMap: pbr.roughnessMap,
    roughness: 0.72,
    metalness: 0.04,
    emissive: new THREE.Color(0xff6b24),
    emissiveMap: pbr.emissiveMap,
    emissiveIntensity: 0.08,
  });

  // Deeper shaded ochre-umber tone for recessed crevices, tendons & neck hollows
  const muscleMat = new THREE.MeshStandardMaterial({
    color: 0x5c3e24,
    bumpMap: pbr.bumpMap,
    bumpScale: 0.08 * s,
    roughness: 0.68,
    metalness: 0.03,
    emissive: new THREE.Color(0x8a300e),
    emissiveIntensity: 0.04,
  });

  // Crisp dark-espresso anime ink contour material for inverted hulls & muscle crease lines
  const inkMat = new THREE.MeshBasicMaterial({
    color: 0x1b120b,
    side: THREE.BackSide,
  });
  const lineInkMat = new THREE.MeshBasicMaterial({
    color: 0x26180d,
  });

  // Dark espresso-brown messy hair with warm chestnut highlight tint
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x241911,
    roughness: 0.68,
    metalness: 0.08,
  });
  const hairHighlightMat = new THREE.MeshStandardMaterial({
    color: 0x3b2a1b,
    roughness: 0.62,
    metalness: 0.10,
  });

  // Clenched exposed ivory teeth & muted dark-brown gum crevices (NO bright red lipstick mouth)
  const toothMat = new THREE.MeshStandardMaterial({
    color: 0xe6dcc6,
    roughness: 0.34,
    metalness: 0.02,
  });
  const gumMat = new THREE.MeshStandardMaterial({
    color: 0x2a1a14,
    roughness: 0.52,
    metalness: 0.02,
  });
  const socketMat = new THREE.MeshBasicMaterial({
    color: 0x150e09,
  });

  // Pinpoint glowing emerald-green eyes + tight bloom halo
  const eyeMat = new THREE.MeshBasicMaterial({
    color: 0x6dff9e,
  });
  const eyeGlowMat = new THREE.MeshBasicMaterial({
    map: createEyeGlowSpriteTex(),
    color: 0x4bff88,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0xdff8ff,
    emissive: new THREE.Color(0x28bfff),
    emissiveIntensity: 2.6,
    roughness: 0.06,
    metalness: 0.48,
    transparent: true,
    opacity: 0.0,
  });

  // Lean towering 8.5-head Attack Titan proportions (longer athletic legs, narrow waist, wide flat shoulders)
  const hipsBaseY = 7.86 * s;
  const hips = addPivot(root, 'Hips', 0, hipsBaseY, 0);
  const inkThin = 0.036 * s;
  const inkMed = 0.052 * s;

  // Seamless pelvis / iliac crest / pubic wedge flowing directly into thighs (zero horizontal seam)
  const pelvisMesh = addLoft(
    hips,
    'Pelvis',
    [
      { y: -1.16 * s, rx: 1.18 * s, rz: 0.84 * s, backScale: 1.18, frontScale: 0.92 },
      {
        y: -0.52 * s,
        rx: 1.56 * s,
        rz: 0.98 * s,
        backScale: 1.28,
        frontScale: 0.98,
        shapeMod: (th) => (Math.sin(th) > 0 ? 1 + 0.14 * Math.abs(Math.sin(th * 2)) : 1),
      },
      { y: 0.22 * s, rx: 1.58 * s, rz: 0.96 * s, backScale: 1.10 },
      { y: 0.78 * s, rx: 1.48 * s, rz: 0.92 * s, frontScale: 0.98 },
    ],
    skinMat,
    36
  );
  pelvisMesh.castShadow = true;
  addInkHull(pelvisMesh, inkMat, inkMed);

  // Lower spine / sculpted narrow V-taper abdomen (iconic 8-pack + deep Apollo's Belt V-lines)
  const torso = addPivot(hips, 'SpineLower', 0, 0.56 * s, 0);
  const abdomenMesh = addLoft(
    torso,
    'Abdomen',
    [
      { y: -0.24 * s, rx: 1.48 * s, rz: 0.92 * s },
      {
        y: 0.52 * s,
        rx: 1.38 * s,
        rz: 0.92 * s,
        shapeMod: (th) => {
          const front = Math.sin(th) < -0.25;
          const back = Math.sin(th) > 0.35;
          if (front) return 1 + 0.05 * Math.cos(th * 6);
          if (back) return 1 - 0.10 * Math.pow(Math.sin(th), 6);
          return 1 + 0.06 * Math.abs(Math.cos(th));
        },
      },
      {
        y: 1.34 * s,
        rx: 1.52 * s,
        rz: 0.98 * s,
        shapeMod: (th) => {
          const front = Math.sin(th) < -0.25;
          const back = Math.sin(th) > 0.35;
          if (front) return 1 + 0.055 * Math.cos(th * 6);
          if (back) return 1 - 0.11 * Math.pow(Math.sin(th), 6);
          return 1 + 0.07 * Math.abs(Math.cos(th));
        },
      },
      {
        y: 2.18 * s,
        rx: 1.78 * s,
        rz: 1.08 * s,
        frontScale: 1.06,
        backScale: 1.10,
        shapeMod: (th) => (Math.sin(th) > 0.35 ? 1 - 0.11 * Math.pow(Math.sin(th), 6) : 1 + 0.05 * Math.cos(th * 4)),
      },
    ],
    skinMat,
    38
  );
  abdomenMesh.castShadow = true;
  addInkHull(abdomenMesh, inkMat, inkMed);

  // Crisp flat-fronted beveled 8-pack abdominal slabs (4 stacked rows) with inked division lines
  for (let row = 0; row < 4; row++) {
    const abY = (0.34 + row * 0.48) * s;
    const widthScale = row === 3 ? 1.14 : row === 0 ? 0.90 : 1.04;
    for (const side of [-1, 1]) {
      const ab = addLoft(
        torso,
        `Ab_${row}_${side}`,
        [
          { y: -0.18 * s, rx: 0.24 * widthScale * s, rz: 0.12 * s },
          { y: -0.11 * s, rx: 0.28 * widthScale * s, rz: 0.17 * s },
          { y: 0.11 * s, rx: 0.28 * widthScale * s, rz: 0.17 * s },
          { y: 0.18 * s, rx: 0.24 * widthScale * s, rz: 0.12 * s },
        ],
        skinMat,
        14
      );
      ab.position.set(side * 0.31 * widthScale * s, abY, -0.88 * s);
      ab.rotation.set(0.04, side * -0.14, side * (row === 0 ? -0.14 : 0));
      addInkHull(ab, inkMat, 0.020 * s);
    }
    // Horizontal dark ab crease line
    addContourLine(
      torso,
      [
        [-0.64 * widthScale * s, abY - 0.21 * s, -0.98 * s],
        [0, abY - 0.22 * s, -1.03 * s],
        [0.64 * widthScale * s, abY - 0.21 * s, -0.98 * s],
      ],
      0.032 * s,
      0.032 * s,
      lineInkMat,
      8
    );
  }
  // Vertical center linea alba ink crease down the 8-pack
  addContourLine(
    torso,
    [
      [0, -0.16 * s, -0.96 * s],
      [0, 1.05 * s, -1.04 * s],
      [0, 2.28 * s, -1.14 * s],
    ],
    0.034 * s,
    0.034 * s,
    lineInkMat,
    10
  );
  // Deep Apollo's Belt V-lines sweeping down across pelvis front
  for (const side of [-1, 1]) {
    addContourLine(
      torso,
      [
        [side * 1.18 * s, 0.52 * s, -0.78 * s],
        [side * 0.72 * s, -0.14 * s, -0.95 * s],
        [side * 0.28 * s, -0.84 * s, -0.88 * s],
      ],
      0.042 * s,
      0.026 * s,
      lineInkMat,
      10
    );
    // Lateral serratus rib notches framing upper waist
    for (let r = 0; r < 3; r++) {
      addContourLine(
        torso,
        [
          [side * 1.48 * s, (1.42 + r * 0.34) * s, -0.44 * s],
          [side * 1.10 * s, (1.30 + r * 0.34) * s, -0.84 * s],
          [side * 0.78 * s, (1.22 + r * 0.34) * s, -0.98 * s],
        ],
        0.028 * s,
        0.018 * s,
        lineInkMat,
        7
      );
    }
  }

  // Broad Lean Heroic Upper Chest (flared lats + wide flat angular shoulders)
  const chest = addPivot(torso, 'Chest', 0, 2.02 * s, 0);
  const chestMesh = addLoft(
    chest,
    'Ribcage',
    [
      {
        y: -0.18 * s,
        rx: 1.72 * s,
        rz: 1.06 * s,
        frontScale: 1.05,
        backScale: 1.08,
        shapeMod: (th) => (Math.sin(th) > 0.35 ? 1 - 0.11 * Math.pow(Math.sin(th), 6) : 1 + 0.04 * Math.cos(th * 6)),
      },
      {
        y: 0.76 * s,
        rx: 2.38 * s,
        rz: 1.24 * s,
        frontScale: 1.12,
        backScale: 1.14,
        shapeMod: (th) => {
          const isBack = Math.sin(th) > 0.25;
          const isFront = Math.sin(th) < -0.25;
          if (isBack) return 1 - 0.14 * Math.pow(Math.sin(th), 8) + 0.06 * Math.abs(Math.sin(th * 2));
          if (isFront) return 1 - 0.08 * Math.pow(-Math.sin(th), 10) + 0.07 * Math.abs(Math.sin(th * 2));
          return 1 + 0.09; // wide athletic lat flare
        },
      },
      {
        y: 1.66 * s,
        rx: 2.66 * s,
        rz: 1.22 * s,
        frontScale: 1.14,
        backScale: 1.12,
        shapeMod: (th) => {
          const isBack = Math.sin(th) > 0.25;
          const isFront = Math.sin(th) < -0.25;
          if (isBack) return 1 - 0.13 * Math.pow(Math.sin(th), 8) + 0.06 * Math.abs(Math.sin(th * 2));
          if (isFront) return 1 - 0.09 * Math.pow(-Math.sin(th), 10) + 0.08 * Math.abs(Math.sin(th * 2));
          return 1 + 0.04;
        },
      },
      { y: 2.28 * s, rx: 2.12 * s, rz: 0.98 * s, frontScale: 0.96, backScale: 1.04 },
      { y: 2.68 * s, rx: 1.08 * s, rz: 0.80 * s },
    ],
    skinMat,
    40
  );
  chestMesh.castShadow = true;
  addInkHull(chestMesh, inkMat, inkMed);

  // Flat beveled sculpted heroic pectorals (matching reference illustration's angular horizontal slabs!)
  for (const side of [-1, 1]) {
    const pec = addLoft(
      chest,
      side < 0 ? 'PecL' : 'PecR',
      [
        { y: -0.46 * s, rx: 0.82 * s, rz: 0.18 * s },
        { y: -0.26 * s, rx: 0.96 * s, rz: 0.28 * s },
        { y: 0.26 * s, rx: 0.96 * s, rz: 0.28 * s },
        { y: 0.46 * s, rx: 0.78 * s, rz: 0.18 * s },
      ],
      skinMat,
      20
    );
    pec.position.set(side * 1.04 * s, 1.38 * s, -1.12 * s);
    pec.rotation.set(0.08, side * -0.20, side * 0.08);
    pec.castShadow = true;
    addInkHull(pec, inkMat, 0.028 * s);

    // Crisp horizontal lower pec ink line curving up toward the armpit
    addContourLine(
      chest,
      [
        [side * 0.08 * s, 0.94 * s, -1.36 * s],
        [side * 1.15 * s, 0.86 * s, -1.32 * s],
        [side * 1.96 * s, 1.24 * s, -0.96 * s],
      ],
      0.046 * s,
      0.030 * s,
      lineInkMat,
      10
    );
    // Diagonal pectoral fiber striations fanning from sternum toward deltoid
    for (let f = 0; f < 3; f++) {
      addContourLine(
        chest,
        [
          [side * 0.22 * s, (1.16 + f * 0.22) * s, -1.39 * s],
          [side * 1.04 * s, (1.28 + f * 0.16) * s, -1.38 * s],
          [side * 1.88 * s, (1.42 + f * 0.10) * s, -1.06 * s],
        ],
        0.022 * s,
        0.014 * s,
        lineInkMat,
        7
      );
    }

    // Prominent collarbone / clavicle ridge
    addContourLine(
      chest,
      [
        [side * 0.18 * s, 2.08 * s, -1.08 * s],
        [side * 1.22 * s, 2.20 * s, -0.98 * s],
        [side * 2.22 * s, 2.12 * s, -0.48 * s],
      ],
      0.036 * s,
      0.028 * s,
      lineInkMat,
      8
    );

    // Sweeping high arched trapezius ridge connecting shoulders cleanly to neck
    const trap = new THREE.Mesh(new THREE.SphereGeometry(0.96 * s, 18, 12), skinMat);
    trap.scale.set(1.36, 0.56, 0.72);
    trap.position.set(side * 1.24 * s, 2.34 * s, 0.10 * s);
    trap.rotation.z = side * -0.40;
    chest.add(trap);
    addInkHull(trap, inkMat, inkThin);

    // Exposed dorsal scapula blade ridge on upper back
    const scapula = new THREE.Mesh(new THREE.SphereGeometry(1.06 * s, 16, 12), skinMat);
    scapula.scale.set(0.92, 1.12, 0.48);
    scapula.position.set(side * 1.14 * s, 1.44 * s, 1.02 * s);
    scapula.rotation.z = side * -0.20;
    chest.add(scapula);
    addInkHull(scapula, inkMat, inkThin);
  }
  // Vertical sternum cleft ink shadow between the squared pectorals
  addContourLine(
    chest,
    [
      [0, 0.84 * s, -1.32 * s],
      [0, 1.45 * s, -1.38 * s],
      [0, 2.05 * s, -1.16 * s],
    ],
    0.045 * s,
    0.035 * s,
    lineInkMat,
    8
  );

  // Muscular corded neck with crisp sternocleidomastoid V-tendons
  const neck = addPivot(chest, 'Neck', 0, 2.42 * s, -0.06 * s);
  const neckMesh = addLoft(
    neck,
    'NeckMesh',
    [
      { y: -0.14 * s, rx: 1.00 * s, rz: 0.86 * s },
      {
        y: 0.54 * s,
        rx: 0.68 * s,
        rz: 0.68 * s,
        shapeMod: (th) => 1 + 0.08 * Math.cos(th * 4),
      },
      { y: 1.24 * s, rx: 0.58 * s, rz: 0.62 * s },
    ],
    skinMat,
    24
  );
  neckMesh.castShadow = true;
  addInkHull(neckMesh, inkMat, inkThin);

  for (const side of [-1, 1]) {
    const tendon = new THREE.Mesh(new THREE.CylinderGeometry(0.085 * s, 0.13 * s, 1.22 * s, 8), muscleMat);
    tendon.position.set(side * 0.34 * s, 0.52 * s, -0.50 * s);
    tendon.rotation.set(0.18, 0, side * -0.28);
    neck.add(tendon);
  }

  // === ICONIC GAUNT V-CHIN EREN ATTACK TITAN HEAD (matching /public/assets/aistudio/image_51f18a59.png) ===
  const head = addPivot(neck, 'Head', 0, 1.02 * s, -0.14 * s);

  const craniumMesh = addLoft(
    head,
    'Cranium',
    [
      { y: -0.06 * s, rx: 0.56 * s, rz: 0.72 * s, frontScale: 1.18 }, // narrow gaunt maxilla
      {
        y: 0.48 * s,
        rx: 0.82 * s,
        rz: 0.96 * s,
        frontScale: 1.18,
        shapeMod: (th) => (Math.sin(th) < -0.25 ? 1 + 0.09 * Math.abs(Math.cos(th * 2)) : 1), // razor cheekbones
      },
      { y: 1.04 * s, rx: 0.96 * s, rz: 1.08 * s, frontScale: 1.08, backScale: 1.12 }, // temples / angry brow
      { y: 1.56 * s, rx: 0.94 * s, rz: 1.04 * s, backScale: 1.14 },
      { y: 1.96 * s, rx: 0.62 * s, rz: 0.72 * s },
    ],
    skinMat,
    32
  );
  craniumMesh.castShadow = true;
  addInkHull(craniumMesh, inkMat, 0.036 * s);

  // Fierce slanted heavy brow ridges + sharp narrow nose bridge
  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.11 * s, 0.44 * s, 4, 8), skinMat);
    brow.position.set(side * 0.36 * s, 1.02 * s, -1.04 * s);
    brow.rotation.set(0.14, side * -0.24, Math.PI * 0.5 + side * -0.36);
    head.add(brow);
    addInkHull(brow, inkMat, 0.022 * s);

    // Deep gaunt cheek tendon lines sloping down past mouth corners (key signature feature!)
    addContourLine(
      head,
      [
        [side * 0.74 * s, 0.72 * s, -0.78 * s],
        [side * 0.56 * s, 0.42 * s, -0.94 * s],
        [side * 0.42 * s, 0.06 * s, -0.84 * s],
      ],
      0.030 * s,
      0.018 * s,
      lineInkMat,
      8
    );
    addContourLine(
      head,
      [
        [side * 0.66 * s, 0.64 * s, -0.84 * s],
        [side * 0.46 * s, 0.36 * s, -0.98 * s],
      ],
      0.020 * s,
      0.014 * s,
      lineInkMat,
      6
    );
  }

  // Sharp gaunt nose bridge
  const nose = addLoft(
    head,
    'NoseBridge',
    [
      { y: 0.48 * s, rx: 0.16 * s, rz: 0.20 * s, oz: -1.16 * s },
      { y: 0.72 * s, rx: 0.11 * s, rz: 0.15 * s, oz: -1.24 * s },
      { y: 0.98 * s, rx: 0.10 * s, rz: 0.11 * s, oz: -1.06 * s },
    ],
    skinMat,
    12
  );
  nose.rotation.x = 0.06;
  addInkHull(nose, inkMat, 0.018 * s);

  // Iconic sharp pointed elf-like Attack Titan ears angled ~35° upward & outward peeking cleanly through hair!
  for (const side of [-1, 1]) {
    const ear = addLoft(
      head,
      side < 0 ? 'EarL' : 'EarR',
      [
        { y: 0, rx: 0.16 * s, rz: 0.22 * s },
        { y: 0.42 * s, rx: 0.11 * s, rz: 0.14 * s },
        { y: 0.86 * s, rx: 0.025 * s, rz: 0.04 * s },
      ],
      skinMat,
      12
    );
    ear.position.set(side * 0.90 * s, 0.82 * s, 0.04 * s);
    ear.rotation.set(0.22, side * -0.18, side * -0.98);
    addInkHull(ear, inkMat, 0.022 * s);
  }

  // Deeply shadowed dark eye sockets + fierce pinpoint emerald-green glowing eyes (CLEARLY VISIBLE!)
  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.27 * s, 14, 10), socketMat);
    socket.scale.set(1.26, 0.70, 0.56);
    socket.position.set(side * 0.35 * s, 0.86 * s, -0.96 * s);
    head.add(socket);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.095 * s, 12, 10), eyeMat);
    eye.scale.set(1.25, 0.82, 0.65);
    eye.position.set(side * 0.35 * s, 0.86 * s, -1.16 * s);
    head.add(eye);

    const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.92 * s, 0.54 * s), eyeGlowMat);
    halo.position.set(side * 0.35 * s, 0.86 * s, -1.24 * s);
    halo.rotation.y = side * 0.10;
    head.add(halo);
  }

  // Tightly grimacing exposed clenched upper teeth (muted dark umber gum crevice, crisp ivory teeth)
  const upperGum = new THREE.Mesh(new THREE.TorusGeometry(0.42 * s, 0.075 * s, 8, 18, Math.PI), gumMat);
  upperGum.position.set(0, 0.25 * s, -0.52 * s);
  upperGum.rotation.x = Math.PI * 0.5;
  upperGum.rotation.z = Math.PI;
  head.add(upperGum);
  for (let i = -4; i <= 4; i++) {
    const a = (i / 4.2) * (Math.PI * 0.44);
    const tooth = new THREE.Mesh(
      new THREE.BoxGeometry(0.078 * s, (Math.abs(i) === 2 ? 0.18 : 0.14) * s, 0.055 * s),
      toothMat
    );
    tooth.position.set(Math.sin(a) * 0.42 * s, 0.16 * s, -0.52 * s - Math.cos(a) * 0.42 * s);
    tooth.rotation.y = -a;
    head.add(tooth);
    addInkHull(tooth, inkMat, 0.010 * s);
  }

  // Razor-sharp pointed V-shaped gaunt Mandible / Jaw (signature Eren Attack Titan chin!)
  const jaw = addPivot(head, 'Jaw', 0, 0.22 * s, -0.14 * s);
  const jawMesh = addLoft(
    jaw,
    'Mandible',
    [
      { y: -0.78 * s, rx: 0.16 * s, rz: 0.32 * s, oz: -0.60 * s }, // razor-sharp pointed V-chin
      { y: -0.44 * s, rx: 0.44 * s, rz: 0.56 * s, oz: -0.40 * s },
      { y: -0.06 * s, rx: 0.62 * s, rz: 0.66 * s, oz: -0.22 * s },
    ],
    skinMat,
    24
  );
  jawMesh.castShadow = true;
  addInkHull(jawMesh, inkMat, 0.032 * s);

  const lowerGum = new THREE.Mesh(new THREE.TorusGeometry(0.39 * s, 0.070 * s, 8, 18, Math.PI), gumMat);
  lowerGum.position.set(0, -0.02 * s, -0.40 * s);
  lowerGum.rotation.x = Math.PI * 0.5;
  lowerGum.rotation.z = Math.PI;
  jaw.add(lowerGum);

  const mouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.38 * s, 10, 8), socketMat);
  mouthCavity.scale.set(1.02, 0.44, 1.06);
  mouthCavity.position.set(0, 0.04 * s, -0.34 * s);
  jaw.add(mouthCavity);

  for (let i = -4; i <= 4; i++) {
    const a = (i / 4.2) * (Math.PI * 0.44);
    const tooth = new THREE.Mesh(
      new THREE.BoxGeometry(0.072 * s, (Math.abs(i) === 2 ? 0.16 : 0.13) * s, 0.052 * s),
      toothMat
    );
    tooth.position.set(Math.sin(a) * 0.39 * s, 0.08 * s, -0.40 * s - Math.cos(a) * 0.39 * s);
    tooth.rotation.y = -a;
    jaw.add(tooth);
    addInkHull(tooth, inkMat, 0.010 * s);
  }

  // === DARK ESPRESSO SHOULDER-LENGTH HAIR (parted forehead bangs NOT covering emerald eyes, pointed ears peeking through!) ===
  const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(1.08 * s, 24, 18), hairMat);
  hairCrown.scale.set(1.08, 0.90, 1.16);
  hairCrown.position.set(0, 1.38 * s, 0.10 * s);
  head.add(hairCrown);
  addInkHull(hairCrown, inkMat, 0.030 * s);

  // Subtle top chestnut sheen tuft locks on crown matching sunlit hair highlight in reference art
  for (let h = -2; h <= 2; h++) {
    const geo = createTaperedStrandGeo(
      [
        [h * 0.16 * s, 2.28 * s, 0.06 * s],
        [h * 0.38 * s, 2.12 * s, -0.34 * s],
        [h * 0.56 * s, 1.72 * s, -0.82 * s],
      ],
      0.16 * s,
      0.06 * s,
      8,
      6
    );
    const tuft = new THREE.Mesh(geo, h % 2 === 0 ? hairHighlightMat : hairMat);
    head.add(tuft);
  }

  // Parted wispy forehead fringe — cleanly parted above eyes so both emerald eyes burn fiercely!
  for (let b = 0; b < 8; b++) {
    const frac = b / 7 - 0.5;
    const bx = frac * 1.48 * s;
    const partSign = frac < 0 ? -1 : 1;
    // Center pair forms thin wispy V-strands down nose bridge; outer locks sweep outside eye sockets!
    const isOuter = Math.abs(frac) > 0.22;
    const sweep = partSign * (isOuter ? 0.34 : 0.10) * s;
    const drop = (isOuter ? 0.72 + (b % 2) * 0.22 : 0.36 + (b % 2) * 0.08) * s;
    const geo = createTaperedStrandGeo(
      [
        [bx * 0.72, 1.82 * s, -0.44 * s],
        [bx + sweep * 0.35, 1.54 * s, -1.00 * s],
        [bx + sweep * 0.85, 1.40 * s - drop * 0.52, -1.16 * s],
        [bx + sweep * 1.25, 1.32 * s - drop, -1.06 * s],
      ],
      (isOuter ? 0.17 : 0.095) * s,
      0.03 * s,
      10,
      6
    );
    const bang = new THREE.Mesh(geo, b % 3 === 1 ? hairHighlightMat : hairMat);
    head.add(bang);
    addInkHull(bang, inkMat, 0.015 * s);
  }

  // Full layered dark back locks ending at upper traps / shoulder blades
  const hairBack = addPivot(head, 'HairBack', 0, 1.42 * s, 0.42 * s);
  for (let i = 0; i < 24; i++) {
    const frac = i / 23 - 0.5;
    const x = frac * 1.98 * s;
    const zBack = Math.cos(frac * 1.8) * 0.64 * s + 0.14 * s;
    const len = (2.35 + (i % 3) * 0.38 + (1 - Math.abs(frac) * 1.1) * 0.42) * s;
    const flare = (Math.sin(i * 2.3) * 0.22 + frac * 0.48) * s;
    const geo = createTaperedStrandGeo(
      [
        [x * 0.72, 0.20 * s, zBack * 0.55],
        [x * 0.94, -len * 0.35, zBack + 0.18 * s],
        [x * 1.06 + flare * 0.45, -len * 0.74, zBack + 0.36 * s],
        [x * 1.14 + flare, -len, zBack + 0.46 * s + Math.cos(i) * 0.14 * s],
      ],
      0.22 * s,
      0.05 * s,
      12,
      6
    );
    const strand = new THREE.Mesh(geo, i % 5 === 0 ? hairHighlightMat : hairMat);
    strand.castShadow = true;
    hairBack.add(strand);
    addInkHull(strand, inkMat, 0.018 * s);
  }

  // Messy straight shoulder-length face-framing side locks (gapped slightly at temple height so pointed ears peek out!)
  const hairL = addPivot(head, 'HairL', -0.82 * s, 1.38 * s, -0.32 * s);
  const hairR = addPivot(head, 'HairR', 0.82 * s, 1.38 * s, -0.32 * s);
  for (const side of [-1, 1] as const) {
    const grp = side < 0 ? hairL : hairR;
    for (let k = 0; k < 8; k++) {
      const zOff = (-0.64 + k * 0.21) * s;
      const isFront = k < 4;
      const len = (isFront ? 2.15 + (k % 2) * 0.28 : 2.55 + (k % 3) * 0.30) * s;
      const earClearanceZ = !isFront ? 0.32 * s : -0.18 * s;
      const geo = createTaperedStrandGeo(
        [
          [side * -0.12 * s, 0.32 * s, zOff * 0.45],
          [side * (0.20 + (isFront ? 0.08 : 0.02)) * s, -len * 0.28, zOff * 0.92 + earClearanceZ * 0.65],
          [side * (0.28 + (isFront ? -0.10 : 0.12)) * s, -len * 0.68, zOff * 0.98 + earClearanceZ],
          [side * (0.16 + (isFront ? -0.22 : 0.20)) * s, -len, zOff * 1.02 + earClearanceZ],
        ],
        (isFront ? 0.15 : 0.19) * s,
        0.04 * s,
        11,
        6
      );
      const lock = new THREE.Mesh(geo, k % 3 === 0 ? hairHighlightMat : hairMat);
      grp.add(lock);
      addInkHull(lock, inkMat, 0.016 * s);
    }
  }

  // === LONG HEROIC ARMS (hanging past hips to mid-thigh with clawed grasping hands!) ===
  const buildArm = (side: -1 | 1) => {
    const clavicle = addPivot(chest, side < 0 ? 'ClavicleL' : 'ClavicleR', side * 1.54 * s, 2.04 * s, 0);
    const shoulder = addPivot(clavicle, side < 0 ? 'ShoulderL' : 'ShoulderR', side * 1.12 * s, -0.06 * s, 0);

    // Sculpted upper arm: wide capped deltoid → lean peaked bicep & horseshoe tricep → clean elbow
    const upperArmMesh = addLoft(
      shoulder,
      side < 0 ? 'UpperArmL' : 'UpperArmR',
      [
        { y: -3.28 * s, rx: 0.46 * s, rz: 0.48 * s }, // lean elbow hinge
        {
          y: -2.18 * s,
          rx: 0.62 * s,
          rz: 0.78 * s,
          frontScale: 1.22, // lean sculpted bicep peak
          backScale: 1.18, // crisp tricep cut
        },
        {
          y: -1.10 * s,
          rx: 0.74 * s,
          rz: 0.80 * s,
          frontScale: 1.14,
          backScale: 1.14,
        },
        { y: 0.08 * s, rx: 0.96 * s, rz: 0.88 * s }, // capped rounded deltoid dome
        { y: 0.74 * s, rx: 0.62 * s, rz: 0.62 * s },
      ],
      skinMat,
      30
    );
    upperArmMesh.castShadow = true;
    addInkHull(upperArmMesh, inkMat, inkMed);

    // Crisp dark deltoid separation line & bicep vein crease
    addContourLine(
      shoulder,
      [
        [side * 0.28 * s, 0.36 * s, -0.78 * s],
        [side * 0.78 * s, -0.52 * s, -0.44 * s],
        [side * 0.56 * s, -1.04 * s, 0.26 * s],
      ],
      0.032 * s,
      0.022 * s,
      lineInkMat,
      8
    );
    addContourLine(
      shoulder,
      [
        [side * -0.10 * s, -0.96 * s, -0.74 * s],
        [side * -0.04 * s, -2.06 * s, -0.88 * s],
        [side * 0.08 * s, -3.02 * s, -0.46 * s],
      ],
      0.026 * s,
      0.018 * s,
      lineInkMat,
      8
    );

    const elbow = addPivot(shoulder, side < 0 ? 'ElbowL' : 'ElbowR', 0, -3.28 * s, 0);

    // Long sinewy forearm (thick upper brachioradialis tapering to slender wrist)
    const forearmMesh = addLoft(
      elbow,
      side < 0 ? 'ForearmL' : 'ForearmR',
      [
        { y: -3.06 * s, rx: 0.36 * s, rz: 0.30 * s }, // slender wrist
        { y: -1.92 * s, rx: 0.49 * s, rz: 0.46 * s, shapeMod: (th) => 1 + 0.06 * Math.cos(th * 4) },
        { y: -0.70 * s, rx: 0.66 * s, rz: 0.60 * s, frontScale: 1.10 },
        { y: 0.16 * s, rx: 0.48 * s, rz: 0.48 * s },
      ],
      skinMat,
      28
    );
    forearmMesh.castShadow = true;
    addInkHull(forearmMesh, inkMat, inkThin);

    // Bold inked forearm tendon crease
    addContourLine(
      elbow,
      [
        [side * 0.28 * s, -0.42 * s, -0.58 * s],
        [side * 0.14 * s, -1.68 * s, -0.46 * s],
        [side * 0.04 * s, -2.86 * s, -0.28 * s],
      ],
      0.026 * s,
      0.016 * s,
      lineInkMat,
      8
    );

    const wrist = addPivot(elbow, side < 0 ? 'WristL' : 'WristR', 0, -3.12 * s, -0.02 * s);

    // Tapered sculpted palm + 5 articulated predatory curled clawed fingers!
    const palm = addLoft(
      wrist,
      side < 0 ? 'PalmL' : 'PalmR',
      [
        { y: -0.82 * s, rx: 0.40 * s, rz: 0.17 * s },
        { y: -0.34 * s, rx: 0.36 * s, rz: 0.19 * s },
        { y: 0.08 * s, rx: 0.30 * s, rz: 0.20 * s },
      ],
      skinMat,
      16
    );
    palm.castShadow = true;
    addInkHull(palm, inkMat, 0.024 * s);

    for (let f = 0; f < 4; f++) {
      const fx = (-0.27 + f * 0.18) * s;
      const fLen = (f === 1 || f === 2 ? 0.56 : 0.48) * s;
      // Proximal finger joint angled outward-down
      const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.068 * s, fLen * 0.52, 4, 8), skinMat);
      seg1.position.set(fx, -0.94 * s, -0.08 * s);
      seg1.rotation.set(0.45, 0, (f - 1.5) * -0.08);
      wrist.add(seg1);
      addInkHull(seg1, inkMat, 0.016 * s);

      // Distal clawed tip curled sharply inward (iconic Eren grasping claw silhouette!)
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.064 * s, fLen * 0.62, 6), skinMat);
      claw.position.set(fx * 0.92, -1.24 * s, -0.26 * s);
      claw.rotation.set(2.05, 0, 0);
      wrist.add(claw);
      addInkHull(claw, inkMat, 0.014 * s);
    }
    // Opposable clawed thumb curled opposite the fingers
    const thumbBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.078 * s, 0.38 * s, 4, 8), skinMat);
    thumbBase.position.set(side * -0.34 * s, -0.58 * s, -0.18 * s);
    thumbBase.rotation.set(0.55, 0, side * 0.65);
    wrist.add(thumbBase);
    addInkHull(thumbBase, inkMat, 0.016 * s);
    const thumbClaw = new THREE.Mesh(new THREE.ConeGeometry(0.064 * s, 0.30 * s, 6), skinMat);
    thumbClaw.position.set(side * -0.44 * s, -0.84 * s, -0.32 * s);
    thumbClaw.rotation.set(1.75, 0, side * -0.38);
    wrist.add(thumbClaw);
    addInkHull(thumbClaw, inkMat, 0.014 * s);

    // Multi-shard faceted crystal hardening gauntlet attached cleanly across forearm → knuckles
    const crystal = createHardeningGauntlet(s, crystalMat);
    crystal.position.set(0, -2.55 * s, -0.02 * s);
    elbow.add(crystal);

    return { clavicle, shoulder, elbow, wrist, crystal };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // === LONG LEAN HEROIC LEGS (seamless pelvis-thigh blend, teardrop quads, diamond calves, arched bare toes) ===
  const buildLeg = (side: -1 | 1) => {
    const hip = addPivot(hips, side < 0 ? 'HipL' : 'HipR', side * 0.86 * s, -0.14 * s, 0);

    const thighMesh = addLoft(
      hip,
      side < 0 ? 'ThighL' : 'ThighR',
      [
        { y: -3.96 * s, rx: 0.60 * s, rz: 0.66 * s }, // lean knee base
        { y: -2.62 * s, rx: 0.84 * s, rz: 0.90 * s, frontScale: 1.18, backScale: 1.10 },
        { y: -1.12 * s, rx: 1.06 * s, rz: 1.08 * s, frontScale: 1.16, backScale: 1.14 },
        { y: 0.28 * s, rx: 1.00 * s, rz: 0.98 * s }, // fuses seamlessly inside pelvis
      ],
      skinMat,
      32
    );
    thighMesh.castShadow = true;
    addInkHull(thighMesh, inkMat, inkMed);

    // Crisp teardrop quadriceps contour line on thigh front
    addContourLine(
      hip,
      [
        [side * -0.18 * s, -0.68 * s, -1.04 * s],
        [side * -0.22 * s, -2.18 * s, -0.96 * s],
        [side * -0.16 * s, -3.52 * s, -0.62 * s],
      ],
      0.032 * s,
      0.020 * s,
      lineInkMat,
      8
    );

    const knee = addPivot(hip, side < 0 ? 'KneeL' : 'KneeR', 0, -3.96 * s, 0);

    // Sculpted angular patella kneecap
    const kneecap = new THREE.Mesh(new THREE.SphereGeometry(0.40 * s, 12, 10), skinMat);
    kneecap.scale.set(0.95, 1.08, 0.56);
    kneecap.position.set(0, -0.02 * s, -0.56 * s);
    knee.add(kneecap);
    addInkHull(kneecap, inkMat, 0.022 * s);

    // Slim muscular diamond calves sweeping down to lean ankles
    const shinMesh = addLoft(
      knee,
      side < 0 ? 'ShinL' : 'ShinR',
      [
        { y: -3.38 * s, rx: 0.36 * s, rz: 0.44 * s }, // slender ankle
        { y: -2.28 * s, rx: 0.46 * s, rz: 0.54 * s, backScale: 1.14 }, // Achilles taper
        {
          y: -1.16 * s,
          rx: 0.72 * s,
          rz: 0.80 * s,
          backScale: 1.38, // sharp high gastrocnemius calf peak
          shapeMod: (th) => (Math.sin(th) > 0.25 ? 1 - 0.08 * Math.pow(Math.sin(th), 6) : 1),
        },
        { y: 0.14 * s, rx: 0.60 * s, rz: 0.64 * s },
      ],
      skinMat,
      28
    );
    shinMesh.castShadow = true;
    addInkHull(shinMesh, inkMat, inkThin);

    // Crisp inked anterior shin/calf muscle split line
    addContourLine(
      knee,
      [
        [side * 0.12 * s, -0.32 * s, -0.62 * s],
        [side * 0.18 * s, -1.48 * s, -0.66 * s],
        [side * 0.08 * s, -3.12 * s, -0.44 * s],
      ],
      0.026 * s,
      0.016 * s,
      lineInkMat,
      8
    );

    const ankle = addPivot(knee, side < 0 ? 'AnkleL' : 'AnkleR', 0, -3.38 * s, 0);

    // Bare arched Titan foot angled slightly outward + 5 distinct sculpted toes
    const footBody = addLoft(
      ankle,
      side < 0 ? 'FootL' : 'FootR',
      [
        { y: -0.38 * s, rx: 0.46 * s, rz: 0.90 * s, oz: -0.46 * s },
        { y: -0.14 * s, rx: 0.40 * s, rz: 0.76 * s, oz: -0.34 * s },
        { y: 0.08 * s, rx: 0.34 * s, rz: 0.42 * s, oz: -0.02 * s },
      ],
      skinMat,
      20
    );
    footBody.castShadow = true;
    footBody.rotation.y = side * -0.14;
    addInkHull(footBody, inkMat, 0.024 * s);

    for (let t = 0; t < 5; t++) {
      const tx = side * (-0.28 + t * 0.145) * s;
      const toeLen = (0.34 - t * 0.032) * s;
      const toe = new THREE.Mesh(new THREE.CapsuleGeometry((0.072 - t * 0.007) * s, toeLen, 3, 6), skinMat);
      toe.position.set(tx, -0.29 * s, -1.32 * s + t * 0.042 * s);
      toe.rotation.set(Math.PI * 0.5, 0, side * 0.12);
      ankle.add(toe);
      addInkHull(toe, inkMat, 0.014 * s);
    }

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  return {
    root,
    hips,
    torso,
    chest,
    neck,
    head,
    jaw,
    hairBack,
    hairL,
    hairR,
    lClavicle: leftArm.clavicle,
    lShoulder: leftArm.shoulder,
    lElbow: leftArm.elbow,
    lWrist: leftArm.wrist,
    lFistCrystal: leftArm.crystal,
    rClavicle: rightArm.clavicle,
    rShoulder: rightArm.shoulder,
    rElbow: rightArm.elbow,
    rWrist: rightArm.wrist,
    rFistCrystal: rightArm.crystal,
    lHip: leftLeg.hip,
    lKnee: leftLeg.knee,
    lAnkle: leftLeg.ankle,
    rHip: rightLeg.hip,
    rKnee: rightLeg.knee,
    rAnkle: rightLeg.ankle,
    skinMat,
    muscleMat,
    crystalMat,
    eyeMat,
    eyeGlowMat,
    hipsBaseY,
  };
}

export interface AttackTitanAnimParams {
  time: number;
  speed: number;
  sprinting: boolean;
  skill: 'NONE' | 'PUNCH_1' | 'PUNCH_2' | 'PUNCH_3' | 'HARDENED_SMASH' | 'WAR_CRY' | 'EJECT' | 'ROAR';
  skillProgress: number; // 0..1 normalized playback for multi-phase keyframed animations
  hardeningGlow: number;
  dt: number;
}

function easeOutCubic(x: number): number {
  const t = clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(x: number): number {
  const t = clamp(x, 0, 1);
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function sampleKeyframes(t: number, keys: number[], vals: number[]): number {
  if (t <= keys[0]) return vals[0];
  const last = keys.length - 1;
  if (t >= keys[last]) return vals[last];
  for (let i = 0; i < last; i++) {
    if (t >= keys[i] && t <= keys[i + 1]) {
      const u = easeInOutQuad((t - keys[i]) / Math.max(0.0001, keys[i + 1] - keys[i]));
      return lerp(vals[i], vals[i + 1], u);
    }
  }
  return vals[last];
}

export function updateAttackTitanAnimation(rig: AttackTitanJoints, p: AttackTitanAnimParams): void {
  const blend = clamp(1 - Math.exp(-16 * p.dt), 0.14, 1);
  const walking = p.speed > 0.8;
  const gaitFreq = p.sprinting ? 8.8 : 5.4;
  const g = p.time * gaitFreq;
  const s = Math.sin(g);
  const c = Math.cos(g);
  const tp = clamp(p.skillProgress, 0, 1);

  // Restrained amber crack glow idle (keeps faithful sandy golden-tan ochre tone); surges during roar/hardening
  const hGlow = clamp(p.hardeningGlow, 0, 1);
  const roaring = p.skill === 'ROAR' || p.skill === 'WAR_CRY';
  rig.skinMat.emissiveIntensity = 0.08 + Math.sin(p.time * 4.2) * 0.05 + (roaring ? 0.34 : 0) + hGlow * 0.28;
  rig.eyeGlowMat.opacity = 0.78 + Math.sin(p.time * 7.2) * 0.14 + (roaring ? 0.22 : 0) + hGlow * 0.18;
  rig.crystalMat.opacity = hGlow * 0.88;
  rig.crystalMat.emissiveIntensity = 1.6 + hGlow * 2.8;
  rig.lFistCrystal.visible = hGlow > 0.04;
  rig.rFistCrystal.visible = hGlow > 0.04;

  // Reset ankles & clavicles smoothly inside skill branches
  const snapJoint = (j: THREE.Group, rx: number, ry: number, rz: number, alpha = 0.88) =>
    setJointDeg(j, rx, ry, rz, alpha);

  if (p.skill === 'ROAR' || p.skill === 'WAR_CRY') {
    const u = p.skill === 'ROAR' ? clamp(Math.sin(p.time * 2.2) * 0.5 + 0.5, 0.25, 0.78) : tp;
    const keys = [0, 0.18, 0.32, 0.78, 1];
    const chestRx = sampleKeyframes(u, keys, [-18, -22, 24, 20, -4]);
    const headRx = sampleKeyframes(u, keys, [-14, -18, 34, 30, 0]);
    const jawRx = sampleKeyframes(u, keys, [-10, -18, -56, -52, -10]);
    const tremble = u > 0.22 && u < 0.82 ? Math.sin(p.time * 42) * 3.5 : 0;
    snapJoint(rig.torso, chestRx * 0.55, 0, tremble * 0.4, blend);
    snapJoint(rig.chest, chestRx * 0.75, 0, 0, blend);
    snapJoint(rig.neck, headRx * 0.35, 0, 0, blend);
    snapJoint(rig.head, headRx * 0.75, tremble, 0, blend);
    snapJoint(rig.jaw, jawRx, 0, 0, blend);
    snapJoint(rig.hairBack, -26 - Math.abs(tremble) * 3, 0, tremble * 1.4, blend);
    snapJoint(rig.hairL, -16, 0, -14 - Math.abs(tremble) * 2, blend);
    snapJoint(rig.hairR, -16, 0, 14 + Math.abs(tremble) * 2, blend);
    snapJoint(rig.lClavicle, 0, 18, 0, blend);
    snapJoint(rig.rClavicle, 0, -18, 0, blend);
    snapJoint(rig.lShoulder, sampleKeyframes(u, keys, [38, 44, -46, -40, 10]), 0, sampleKeyframes(u, keys, [-22, -26, -54, -48, -16]), blend);
    snapJoint(rig.lElbow, sampleKeyframes(u, keys, [82, 88, 48, 52, 28]), 0, 0, blend);
    snapJoint(rig.rShoulder, sampleKeyframes(u, keys, [38, 44, -46, -40, 10]), 0, sampleKeyframes(u, keys, [22, 26, 54, 48, 16]), blend);
    snapJoint(rig.rElbow, sampleKeyframes(u, keys, [82, 88, 48, 52, 28]), 0, 0, blend);
    snapJoint(rig.lHip, 12, 0, -10, blend);
    snapJoint(rig.rHip, 8, 0, 10, blend);
    snapJoint(rig.lKnee, -26, 0, 0, blend);
    snapJoint(rig.rKnee, -22, 0, 0, blend);
    snapJoint(rig.lAnkle, 14, 0, 0, blend);
    snapJoint(rig.rAnkle, 14, 0, 0, blend);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY * sampleKeyframes(u, keys, [0.92, 0.86, 0.96, 0.95, 1.0]), blend);
    rig.hips.position.z = lerp(rig.hips.position.z, 0, blend);
    return;
  }

  if (p.skill === 'PUNCH_1') {
    const k = [0, 0.24, 0.36, 0.56, 1.0];
    snapJoint(rig.torso, sampleKeyframes(tp, k, [0, 8, -18, -14, -2]), sampleKeyframes(tp, k, [0, -34, 42, 32, 0]), 0, 0.86);
    snapJoint(rig.chest, sampleKeyframes(tp, k, [0, 6, -14, -10, 0]), sampleKeyframes(tp, k, [0, -24, 34, 24, 0]), 0, 0.88);
    snapJoint(rig.head, sampleKeyframes(tp, k, [0, 6, 18, 12, 2]), sampleKeyframes(tp, k, [0, 32, -46, -34, 0]), 0, 0.88);
    snapJoint(rig.jaw, sampleKeyframes(tp, k, [-8, -22, -44, -36, -8]), 0, 0, 0.9);
    snapJoint(rig.hairBack, sampleKeyframes(tp, k, [-12, -20, -34, -26, -10]), sampleKeyframes(tp, k, [0, 18, -28, -18, 0]), 0, 0.85);
    snapJoint(rig.hairL, -10, 0, sampleKeyframes(tp, k, [-6, -12, -22, -14, -4]), 0.85);
    snapJoint(rig.hairR, -10, 0, sampleKeyframes(tp, k, [6, 12, 22, 14, 4]), 0.85);
    snapJoint(rig.rClavicle, 0, sampleKeyframes(tp, k, [0, -18, 28, 22, 0]), 0, 0.9);
    snapJoint(rig.rShoulder, sampleKeyframes(tp, k, [14, -38, 102, 92, 14]), 0, sampleKeyframes(tp, k, [16, 26, 8, 12, 16]), 0.92);
    snapJoint(rig.rElbow, sampleKeyframes(tp, k, [36, 98, 8, 18, 34]), 0, 0, 0.92);
    snapJoint(rig.rWrist, 0, sampleKeyframes(tp, k, [0, 0, -90, -70, 0]), 0, 0.92);
    snapJoint(rig.lClavicle, 0, 10, 0, 0.85);
    snapJoint(rig.lShoulder, sampleKeyframes(tp, k, [18, 52, -26, -16, 14]), 0, sampleKeyframes(tp, k, [-16, -24, -36, -28, -16]), 0.88);
    snapJoint(rig.lElbow, sampleKeyframes(tp, k, [36, 78, 92, 82, 34]), 0, 0, 0.88);
    snapJoint(rig.lHip, sampleKeyframes(tp, k, [0, 24, 34, 24, 2]), 0, -6, 0.84);
    snapJoint(rig.lKnee, sampleKeyframes(tp, k, [-10, -28, -38, -28, -8]), 0, 0, 0.84);
    snapJoint(rig.rHip, sampleKeyframes(tp, k, [0, -16, -32, -22, -2]), 0, 6, 0.84);
    snapJoint(rig.rKnee, sampleKeyframes(tp, k, [-10, -18, -14, -18, -8]), 0, 0, 0.84);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY * sampleKeyframes(tp, k, [1, 0.90, 0.84, 0.88, 1]), 0.86);
    rig.hips.position.z = lerp(rig.hips.position.z, sampleKeyframes(tp, k, [0, 0.8 * (rig.hipsBaseY / 7.86), -1.4 * (rig.hipsBaseY / 7.86), -0.9 * (rig.hipsBaseY / 7.86), 0]), 0.86);
    return;
  }

  if (p.skill === 'PUNCH_2') {
    const k = [0, 0.28, 0.40, 0.64, 1.0];
    snapJoint(rig.torso, sampleKeyframes(tp, k, [-6, -24, 14, 10, -2]), sampleKeyframes(tp, k, [0, 32, -38, -26, 0]), sampleKeyframes(tp, k, [0, -10, 12, 8, 0]), 0.86);
    snapJoint(rig.chest, sampleKeyframes(tp, k, [-4, -18, 16, 12, 0]), sampleKeyframes(tp, k, [0, 26, -32, -20, 0]), 0, 0.88);
    snapJoint(rig.head, sampleKeyframes(tp, k, [0, 22, 24, 14, 0]), sampleKeyframes(tp, k, [0, -28, 34, 24, 0]), 0, 0.88);
    snapJoint(rig.jaw, sampleKeyframes(tp, k, [-8, -20, -52, -38, -8]), 0, 0, 0.9);
    snapJoint(rig.hairBack, sampleKeyframes(tp, k, [-10, -22, -38, -24, -10]), 0, sampleKeyframes(tp, k, [0, 14, -18, -10, 0]), 0.85);
    snapJoint(rig.lClavicle, 0, sampleKeyframes(tp, k, [0, 12, -24, -16, 0]), 0, 0.9);
    snapJoint(rig.lShoulder, sampleKeyframes(tp, k, [16, -42, 134, 118, 16]), 0, sampleKeyframes(tp, k, [-16, -26, -10, -16, -16]), 0.92);
    snapJoint(rig.lElbow, sampleKeyframes(tp, k, [34, 104, 22, 34, 32]), 0, 0, 0.92);
    snapJoint(rig.rShoulder, sampleKeyframes(tp, k, [18, 42, -34, -22, 16]), 0, sampleKeyframes(tp, k, [16, 22, 36, 24, 16]), 0.88);
    snapJoint(rig.rElbow, sampleKeyframes(tp, k, [34, 68, 90, 74, 34]), 0, 0, 0.88);
    snapJoint(rig.rHip, sampleKeyframes(tp, k, [0, 26, 8, 6, 0]), 0, 6, 0.86);
    snapJoint(rig.rKnee, sampleKeyframes(tp, k, [-10, -48, -12, -14, -8]), 0, 0, 0.86);
    snapJoint(rig.lHip, sampleKeyframes(tp, k, [0, 18, -12, -8, 0]), 0, -6, 0.86);
    snapJoint(rig.lKnee, sampleKeyframes(tp, k, [-10, -44, -8, -12, -8]), 0, 0, 0.86);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY * sampleKeyframes(tp, k, [1, 0.78, 1.04, 0.98, 1]), 0.88);
    rig.hips.position.z = lerp(rig.hips.position.z, sampleKeyframes(tp, k, [0, 0.4, -1.2, -0.7, 0]), 0.86);
    return;
  }

  if (p.skill === 'PUNCH_3' || p.skill === 'HARDENED_SMASH') {
    const isHard = p.skill === 'HARDENED_SMASH';
    const k = [0, 0.30, 0.46, 0.72, 1.0];
    const shake = tp > 0.44 && tp < 0.72 ? Math.sin(p.time * 52) * 3.8 : 0;
    snapJoint(rig.torso, sampleKeyframes(tp, k, [-6, 26, -34, -28, -2]), 0, shake * 0.4, 0.88);
    snapJoint(rig.chest, sampleKeyframes(tp, k, [-4, 22, -26, -20, 0]), 0, shake * 0.5, 0.9);
    snapJoint(rig.head, sampleKeyframes(tp, k, [0, 26, 28, 22, 0]), shake, 0, 0.9);
    snapJoint(rig.jaw, sampleKeyframes(tp, k, [-8, -48, -56, -44, -8]), 0, 0, 0.92);
    snapJoint(rig.hairBack, sampleKeyframes(tp, k, [-12, -32, 8, -8, -10]), 0, shake * 1.6, 0.86);
    snapJoint(rig.hairL, sampleKeyframes(tp, k, [-8, -18, 12, 4, -6]), 0, -12, 0.86);
    snapJoint(rig.hairR, sampleKeyframes(tp, k, [-8, -18, 12, 4, -6]), 0, 12, 0.86);
    snapJoint(rig.lClavicle, 0, sampleKeyframes(tp, k, [0, -10, 22, 18, 0]), 0, 0.9);
    snapJoint(rig.rClavicle, 0, sampleKeyframes(tp, k, [0, 10, -22, -18, 0]), 0, 0.9);
    snapJoint(rig.lShoulder, sampleKeyframes(tp, k, [16, 152, 58, 62, 16]), 0, sampleKeyframes(tp, k, [-16, -26, -14, -18, -16]), 0.92);
    snapJoint(rig.lElbow, sampleKeyframes(tp, k, [32, 34, 14, 18, 30]), 0, 0, 0.92);
    snapJoint(rig.rShoulder, sampleKeyframes(tp, k, [16, 152, 58, 62, 16]), 0, sampleKeyframes(tp, k, [16, 26, 14, 18, 16]), 0.92);
    snapJoint(rig.rElbow, sampleKeyframes(tp, k, [32, 34, 14, 18, 30]), 0, 0, 0.92);
    snapJoint(rig.lHip, sampleKeyframes(tp, k, [0, -8, 42, 36, 2]), 0, -10, 0.88);
    snapJoint(rig.lKnee, sampleKeyframes(tp, k, [-10, -14, -62, -52, -8]), 0, 0, 0.88);
    snapJoint(rig.rHip, sampleKeyframes(tp, k, [0, -8, 42, 36, 2]), 0, 10, 0.88);
    snapJoint(rig.rKnee, sampleKeyframes(tp, k, [-10, -14, -62, -52, -8]), 0, 0, 0.88);
    snapJoint(rig.lAnkle, sampleKeyframes(tp, k, [4, 6, 22, 18, 4]), 0, 0, 0.86);
    snapJoint(rig.rAnkle, sampleKeyframes(tp, k, [4, 6, 22, 18, 4]), 0, 0, 0.86);
    const slamDip = isHard ? 0.68 : 0.72;
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY * sampleKeyframes(tp, k, [1, 1.05, slamDip, slamDip + 0.04, 1]), 0.9);
    rig.hips.position.z = lerp(rig.hips.position.z, sampleKeyframes(tp, k, [0, 0.6, isHard ? -2.2 : -1.5, -1.2, 0]), 0.88);
    return;
  }

  // Locomotion & Idle — iconic lean tall Attack Titan stance from reference art
  if (walking) {
    const amp = p.sprinting ? 1.24 : 0.82;
    const bounce = Math.abs(s) * 0.56 * amp;
    setJointDeg(rig.torso, -12 * amp, -s * 10 * amp, s * 3.5, blend);
    setJointDeg(rig.chest, -8 * amp, s * 12 * amp, c * 3.5, blend);
    setJointDeg(rig.neck, 10 * amp, 0, 0, blend);
    setJointDeg(rig.head, 16 * amp, -s * 8, 0, blend);
    setJointDeg(rig.jaw, -12 - Math.abs(s) * 18, 0, 0, blend);
    setJointDeg(rig.hairBack, -28 - Math.abs(s) * 16, 0, s * 8, blend);
    setJointDeg(rig.hairL, -14, 0, -10 + c * 6, blend);
    setJointDeg(rig.hairR, -14, 0, 10 - c * 6, blend);
    setJointDeg(rig.lClavicle, 0, s * 8, 0, blend);
    setJointDeg(rig.rClavicle, 0, -s * 8, 0, blend);
    setJointDeg(rig.lShoulder, -s * 38 * amp + 14, 0, -16, blend);
    setJointDeg(rig.lElbow, 46 + Math.max(0, s) * 30, 0, 0, blend);
    setJointDeg(rig.rShoulder, s * 38 * amp + 14, 0, 16, blend);
    setJointDeg(rig.rElbow, 46 + Math.max(0, -s) * 30, 0, 0, blend);
    setJointDeg(rig.lHip, s * 42 * amp, 0, -3, blend);
    setJointDeg(rig.lKnee, -Math.max(0, -s) * 58 * amp - 6, 0, 0, blend);
    setJointDeg(rig.lAnkle, Math.max(0, -s) * 18 * amp, 0, 0, blend);
    setJointDeg(rig.rHip, -s * 42 * amp, 0, 3, blend);
    setJointDeg(rig.rKnee, -Math.max(0, s) * 58 * amp - 6, 0, 0, blend);
    setJointDeg(rig.rAnkle, Math.max(0, s) * 18 * amp, 0, 0, blend);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY - 0.18 * amp + bounce, blend);
    rig.hips.position.z = lerp(rig.hips.position.z, 0, blend);
  } else {
    // Classic Eren Attack Titan menacing upright-bow standing pose matching /public/assets/aistudio/image_51f18a59.png
    const br = Math.sin(p.time * 2.0);
    setJointDeg(rig.torso, -2 - br * 1.4, 0, 0, blend);
    setJointDeg(rig.chest, -2 - br * 1.8, 0, 0, blend);
    setJointDeg(rig.neck, 4, 0, 0, blend);
    setJointDeg(rig.head, -4 + br * 1.2, Math.sin(p.time * 0.7) * 4, 0, blend);
    setJointDeg(rig.jaw, -4 - Math.abs(br) * 3, 0, 0, blend); // tight clenched snarl
    setJointDeg(rig.hairBack, -6 - br * 3, 0, 0, blend);
    setJointDeg(rig.hairL, -2, 0, -3 - br * 1.5, blend);
    setJointDeg(rig.hairR, -2, 0, 3 + br * 1.5, blend);
    setJointDeg(rig.lClavicle, 0, 2, -2, blend);
    setJointDeg(rig.rClavicle, 0, -2, 2, blend);
    // Long clawed arms bowed slightly outward from ribs hanging straight past hips to mid-thigh
    setJointDeg(rig.lShoulder, 4 + br * 2.0, 0, -14, blend);
    setJointDeg(rig.lElbow, 18 + br * 1.5, 0, 12, blend);
    setJointDeg(rig.rShoulder, 4 + br * 2.0, 0, 14, blend);
    setJointDeg(rig.rElbow, 18 + br * 1.5, 0, -12, blend);
    setJointDeg(rig.lWrist, 4, 0, 12, blend);
    setJointDeg(rig.rWrist, 4, 0, -12, blend);
    setJointDeg(rig.lHip, 2, 0, -3.5, blend);
    setJointDeg(rig.lKnee, -4, 0, 0, blend);
    setJointDeg(rig.lAnkle, 2, 0, 0, blend);
    setJointDeg(rig.rHip, 2, 0, 3.5, blend);
    setJointDeg(rig.rKnee, -4, 0, 0, blend);
    setJointDeg(rig.rAnkle, 2, 0, 0, blend);
    rig.hips.position.y = lerp(rig.hips.position.y, rig.hipsBaseY + br * 0.12, blend);
    rig.hips.position.z = lerp(rig.hips.position.z, 0, blend);
  }
}
