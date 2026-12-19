import * as THREE from 'three';
import {
  addContourLine,
  addInkHull,
  addLoft,
  addPivot,
  buildScoutRig,
  createEyeGlowSpriteTex,
  createLoftGeometry,
  createTaperedStrandGeo,
  setJointDeg,
} from './aotRigs';
import type { ShifterId } from '../utils/shifterTitans';

export interface ShifterTitanRig {
  id: ShifterId;
  root: THREE.Group;
  heightM: number;
  hipsBaseY: number;
  hips: THREE.Group;
  torso: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  lShoulder: THREE.Group;
  lElbow: THREE.Group;
  lWrist: THREE.Group;
  rShoulder: THREE.Group;
  rElbow: THREE.Group;
  rWrist: THREE.Group;
  lHip: THREE.Group;
  lKnee: THREE.Group;
  lAnkle: THREE.Group;
  rHip: THREE.Group;
  rKnee: THREE.Group;
  rAnkle: THREE.Group;
  /** Breakable/sheddable outer armor plates (Armored Titan Faz 2). */
  armorPlates: THREE.Object3D[];
  /** Ice-blue hardening crystal shells (Female Titan E skill). */
  crystalShells: THREE.Mesh[];
  /** Local shoulder/nape offsets where steam emits continuously. */
  steamOffsets: THREE.Vector3[];
  /** World-space scale factor (heightM / 15). */
  scaleFactor: number;
}

export interface ShifterAnimParams {
  time: number;
  speed: number;
  sprinting: boolean;
  /** 'NONE' | 'SWEEP' | 'ATTACK_1' | 'ATTACK_2' | 'ATTACK_3' | 'ATTACK_4' | 'CHARGE' | 'ROAR' | 'THROW' | 'STOMP' | 'LEAP' | 'CRYSTAL' | 'STEAM' */
  action: string;
  actionProgress: number;
  hardeningLevel?: number;
  armorShed?: boolean;
  dt: number;
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeToonInkMat(colorHex = 0x160e0b): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.BackSide,
  });
}

function makeContourMat(colorHex = 0x1d120c): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: colorHex });
}

function createFurTexture(): THREE.CanvasTexture {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#3f2516';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 620; i++) {
      const x = (i * 47) % w;
      const y = (i * 83) % h;
      const len = 12 + (i % 16);
      const dark = i % 3 === 0;
      ctx.strokeStyle = dark ? 'rgba(32,16,9,0.75)' : i % 2 === 0 ? 'rgba(84,52,32,0.7)' : 'rgba(104,67,41,0.55)';
      ctx.lineWidth = 1.6 + (i % 3) * 0.7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + ((i % 5) - 2) * 3, y + len * 0.5, x + ((i % 3) - 1) * 4, y + len);
      ctx.stroke();
    }
  });
}

function createCrimsonMuscleTexture(): THREE.CanvasTexture {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8b1f1c';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const x = (i / 160) * w;
      const shade = i % 3 === 0 ? 'rgba(54,9,8,0.62)' : i % 2 === 0 ? 'rgba(154,40,34,0.55)' : 'rgba(196,92,76,0.32)';
      ctx.strokeStyle = shade;
      ctx.lineWidth = 1.6 + (i % 3) * 0.7;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + Math.sin(i) * 5, h * 0.35, x - Math.cos(i) * 5, h * 0.65, x, h);
      ctx.stroke();
    }
    // Subtle painterly radial warmth (zero horizontal stripe banding)
    const g = ctx.createRadialGradient(w * 0.5, h * 0.45, 10, w * 0.5, h * 0.5, w * 0.7);
    g.addColorStop(0, 'rgba(220,96,72,0.16)');
    g.addColorStop(1, 'rgba(42,6,6,0.28)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function createBonePlateTexture(): THREE.CanvasTexture {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d4c188';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 36; i++) {
      const gx = (i * 59) % w;
      const gy = (i * 97) % h;
      const rg = ctx.createRadialGradient(gx, gy, 4, gx, gy, 48);
      rg.addColorStop(0, i % 2 === 0 ? 'rgba(244,232,190,0.42)' : 'rgba(154,132,78,0.28)');
      rg.addColorStop(1, 'rgba(212,193,136,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    }
    // Hairline bone striations
    ctx.strokeStyle = 'rgba(92,74,40,0.24)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 48; i++) {
      const y = (i * 19) % h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.quadraticCurveTo(w * 0.5, y + Math.sin(i) * 8, w, y + Math.cos(i) * 4);
      ctx.stroke();
    }
  });
}

function createPaleSkinTexture(baseHex: string, shadowHex: string): THREE.CanvasTexture {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 32; i++) {
      const x = (i * 73) % w;
      const y = (i * 41) % h;
      const r = 34 + (i % 5) * 14;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, shadowHex);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  });
}

function addEyeWithGlow(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  colorHex: number,
  glowHex: number
): void {
  const mat = new THREE.MeshBasicMaterial({ color: colorHex });
  const eye = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 8), mat);
  eye.position.set(x, y, z);
  eye.scale.set(1.25, 0.72, 0.65);
  parent.add(eye);

  const glowTex = createEyeGlowSpriteTex();
  const spriteMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: glowHex,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.position.set(x, y, z - radius * 0.45);
  sprite.scale.set(radius * 5.2, radius * 3.1, 1);
  parent.add(sprite);
}

/** Shared articulated hand builder (front is -Z). */
function addClawedHand(
  parent: THREE.Object3D,
  s: number,
  mat: THREE.Material,
  inkMat: THREE.Material,
  fingerLenMult = 1.0,
  dorsalPlateMat?: THREE.Material,
  platesOut?: THREE.Object3D[]
): void {
  const palm = addLoft(
    parent,
    'palm',
    [
      { y: 0.0, rx: 0.42 * s, rz: 0.24 * s },
      { y: -0.45 * s, rx: 0.50 * s, rz: 0.26 * s },
      { y: -0.92 * s, rx: 0.44 * s, rz: 0.22 * s },
    ],
    mat,
    12
  );
  addInkHull(palm, inkMat, 0.032 * s);
  if (dorsalPlateMat) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.76 * s, 0.68 * s, 0.14 * s), dorsalPlateMat);
    p.position.set(0, -0.44 * s, 0.20 * s);
    parent.add(p);
    platesOut?.push(p);
  }
  const fOffsets = [-0.30, -0.10, 0.10, 0.29];
  const fLens = [0.78, 0.92, 0.88, 0.68];
  for (let i = 0; i < 4; i++) {
    const fl = fLens[i] * fingerLenMult * s;
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.082 * s, fl, 4, 8), mat);
    f.position.set(fOffsets[i] * s, -0.92 * s - fl * 0.48, -0.04 * s);
    f.rotation.x = 0.22;
    addInkHull(f, inkMat, 0.022 * s);
    parent.add(f);
  }
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.09 * s, 0.52 * fingerLenMult * s, 4, 8), mat);
  thumb.position.set(0.46 * s, -0.52 * s, -0.14 * s);
  thumb.rotation.set(0.28, 0, -0.55);
  addInkHull(thumb, inkMat, 0.022 * s);
  parent.add(thumb);
}

/** Shared articulated foot builder (toes face -Z). */
function addFootMesh(
  parent: THREE.Object3D,
  s: number,
  mat: THREE.Material,
  inkMat: THREE.Material,
  wide = 1.0,
  dorsalMat?: THREE.Material,
  platesOut?: THREE.Object3D[]
): void {
  const foot = addLoft(
    parent,
    'foot',
    [
      { y: 0.45 * s, rx: 0.46 * wide * s, rz: 0.54 * s, oz: 0.15 * s },
      { y: 0.12 * s, rx: 0.58 * wide * s, rz: 1.05 * s, oz: -0.35 * s },
      { y: -0.18 * s, rx: 0.64 * wide * s, rz: 1.18 * s, oz: -0.45 * s },
    ],
    mat,
    14
  );
  addInkHull(foot, inkMat, 0.032 * s);
  if (dorsalMat) {
    const dp = new THREE.Mesh(new THREE.BoxGeometry(0.84 * wide * s, 0.16 * s, 0.92 * s), dorsalMat);
    dp.position.set(0, 0.18 * s, -0.34 * s);
    dp.rotation.x = 0.24;
    parent.add(dp);
    platesOut?.push(dp);
  }
  for (let i = 0; i < 5; i++) {
    const x = ((i - 2) * 0.22 * wide) * s;
    const toe = new THREE.Mesh(new THREE.CapsuleGeometry(0.08 * s, (0.34 - Math.abs(i - 2) * 0.05) * s, 3, 6), mat);
    toe.position.set(x, -0.06 * s, -1.52 * s);
    toe.rotation.x = Math.PI * 0.48;
    addInkHull(toe, inkMat, 0.018 * s);
    parent.add(toe);
  }
}

// =========================================================================
// 1. BEAST TITAN (Canavar Titan — 17m)
// =========================================================================
export function buildBeastTitanRig(heightM = 17): ShifterTitanRig {
  const s = heightM / 15.0; // ~1.133
  const root = new THREE.Group();
  root.name = 'BeastTitanRoot';

  const furTex = createFurTexture();
  const furMat = new THREE.MeshStandardMaterial({
    map: furTex,
    color: 0x5c3621,
    roughness: 0.94,
    metalness: 0.02,
  });
  const darkFurMat = new THREE.MeshStandardMaterial({
    map: furTex,
    color: 0x3b2113,
    roughness: 0.96,
    metalness: 0.01,
  });
  const bellyTex = createPaleSkinTexture('#c0a78b', 'rgba(92,70,50,0.22)');
  const bellyMat = new THREE.MeshStandardMaterial({
    map: bellyTex,
    color: 0xcab296,
    roughness: 0.80,
    metalness: 0.04,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xbda78f,
    roughness: 0.78,
    metalness: 0.03,
  });
  const inkMat = makeToonInkMat(0x160d08);
  const lineMat = makeContourMat(0x28180e);

  const hipsBaseY = 7.42 * s;
  const hips = addPivot(root, 'hips', 0, hipsBaseY, 0);

  // Shaggy furry pelvis curving cleanly into pale belly (no harsh belt skirt)
  const pelvis = addLoft(
    hips,
    'pelvis',
    [
      { y: -1.15 * s, rx: 1.56 * s, rz: 1.32 * s, shapeMod: (th) => 1 + 0.06 * Math.cos(th * 9) },
      { y: -0.15 * s, rx: 1.98 * s, rz: 1.62 * s, frontScale: 1.14, shapeMod: (th) => 1 + 0.07 * Math.sin(th * 11) },
      { y: 0.78 * s, rx: 2.18 * s, rz: 1.78 * s, frontScale: 1.18, shapeMod: (th) => 1 + 0.05 * Math.cos(th * 8) },
      { y: 1.25 * s, rx: 1.96 * s, rz: 1.64 * s, frontScale: 0.96 },
    ],
    darkFurMat,
    22
  );
  addInkHull(pelvis, inkMat, 0.048 * s);

  const torso = addPivot(hips, 'torso', 0, 0.8 * s, 0);
  // Iconic round pot-belly barrel torso in pale exposed ash-beige skin
  const belly = addLoft(
    torso,
    'belly_barrel',
    [
      { y: -0.35 * s, rx: 1.92 * s, rz: 1.68 * s, frontScale: 1.28 },
      { y: 0.92 * s, rx: 2.38 * s, rz: 2.02 * s, frontScale: 1.40 },
      { y: 2.32 * s, rx: 2.66 * s, rz: 2.04 * s, frontScale: 1.32 },
      { y: 3.55 * s, rx: 2.94 * s, rz: 1.94 * s, frontScale: 1.20 },
      { y: 4.35 * s, rx: 2.86 * s, rz: 1.82 * s },
    ],
    bellyMat,
    24
  );
  addInkHull(belly, inkMat, 0.044 * s);

  // Crisp inked 6-pack & rib lines on exposed belly (matching reference art)
  addContourLine(torso, [[0, 3.65 * s, -2.36 * s], [0, 2.35 * s, -2.74 * s], [0, 0.55 * s, -2.84 * s]], 0.045 * s, 0.032 * s, lineMat);
  for (const rowY of [3.25, 2.55, 1.95]) {
    addContourLine(torso, [[-1.08 * s, rowY * s, -2.38 * s], [0, (rowY - 0.14) * s, -2.62 * s], [1.08 * s, rowY * s, -2.38 * s]], 0.04 * s, 0.038 * s, lineMat);
  }
  for (const side of [-1, 1]) {
    addContourLine(torso, [[side * 1.4 * s, 3.1 * s, -2.18 * s], [side * 2.15 * s, 2.5 * s, -1.86 * s]], 0.035 * s, 0.025 * s, lineMat);
    addContourLine(torso, [[side * 1.3 * s, 2.3 * s, -2.28 * s], [side * 2.05 * s, 1.75 * s, -1.96 * s]], 0.035 * s, 0.025 * s, lineMat);
    addContourLine(torso, [[side * 0.92 * s, 3.4 * s, -2.35 * s], [side * 1.05 * s, 1.8 * s, -2.55 * s]], 0.03 * s, 0.028 * s, lineMat);
  }

  // Heavy dark-brown shaggy fur mantle arching organically into massive hunched ape traps
  const chest = addPivot(torso, 'chest', 0, 3.68 * s, 0.08 * s);
  const furMantle = addLoft(
    chest,
    'fur_mantle',
    [
      { y: -1.05 * s, rx: 3.04 * s, rz: 1.92 * s, frontScale: 0.72, backScale: 1.28, shapeMod: (th) => 1 + 0.09 * Math.cos(th * 12) },
      { y: 0.05 * s, rx: 3.44 * s, rz: 2.14 * s, frontScale: 1.12, backScale: 1.34, shapeMod: (th) => 1 + 0.09 * Math.sin(th * 10) },
      { y: 0.98 * s, rx: 3.38 * s, rz: 2.10 * s, frontScale: 1.14, backScale: 1.32, shapeMod: (th) => 1 + 0.08 * Math.cos(th * 14) },
      { y: 1.66 * s, rx: 2.74 * s, rz: 1.82 * s, frontScale: 1.08, backScale: 1.22, shapeMod: (th) => 1 + 0.07 * Math.sin(th * 11) },
      { y: 2.14 * s, rx: 1.92 * s, rz: 1.44 * s, frontScale: 1.04, backScale: 1.12 },
      { y: 2.42 * s, rx: 1.24 * s, rz: 1.10 * s },
    ],
    furMat,
    24
  );
  addInkHull(furMantle, inkMat, 0.056 * s);

  // Shaggy hanging chest fur spikes framing pale pectorals
  for (let i = -5; i <= 5; i++) {
    const x = i * 0.44 * s;
    const drop = (0.78 + Math.abs(i) * 0.14) * s;
    const tuft = new THREE.Mesh(
      createTaperedStrandGeo(
        [[x, 0.52 * s, -2.18 * s], [x * 1.06, 0.52 * s - drop * 0.5, -2.38 * s], [x * 1.1, 0.52 * s - drop, -2.28 * s]],
        0.28 * s,
        0.16 * s,
        6,
        5
      ),
      darkFurMat
    );
    chest.add(tuft);
  }
  // Soft V-shaped pelvic fur tuft rising slightly onto lower belly (no spiky belt)
  const groinV = new THREE.Mesh(new THREE.ConeGeometry(1.18 * s, 1.35 * s, 10), darkFurMat);
  groinV.position.set(0, 0.42 * s, -1.96 * s);
  groinV.scale.set(1.22, 1.0, 0.45);
  groinV.rotation.x = -0.18;
  hips.add(groinV);
  for (const side of [-1, 1]) {
    const hipFur = new THREE.Mesh(new THREE.SphereGeometry(1.05 * s, 10, 8), darkFurMat);
    hipFur.position.set(side * 1.32 * s, 0.34 * s, -1.42 * s);
    hipFur.scale.set(0.95, 0.92, 0.72);
    hips.add(hipFur);
  }

  // Head — stern bearded ape face nestled cleanly into massive furry traps
  const neck = addPivot(chest, 'neck', 0, 1.98 * s, -0.45 * s);
  const neckFur = addLoft(neck, 'neck_fur', [
    { y: -0.2 * s, rx: 1.18 * s, rz: 1.08 * s },
    { y: 0.62 * s, rx: 0.92 * s, rz: 0.88 * s },
  ], darkFurMat, 14);
  addInkHull(neckFur, inkMat, 0.042 * s);

  const head = addPivot(neck, 'head', 0, 0.72 * s, -0.26 * s);
  const cranium = addLoft(
    head,
    'cranium',
    [
      { y: -0.56 * s, rx: 0.48 * s, rz: 0.54 * s },
      { y: -0.05 * s, rx: 0.64 * s, rz: 0.68 * s },
      { y: 0.54 * s, rx: 0.66 * s, rz: 0.72 * s },
      { y: 1.02 * s, rx: 0.48 * s, rz: 0.56 * s },
    ],
    skinMat,
    18
  );
  addInkHull(cranium, inkMat, 0.036 * s);

  // Full dark-brown beard & sideburns wrapping chin, jaw and cheeks
  const beard = addLoft(
    head,
    'beard',
    [
      { y: -0.78 * s, rx: 0.42 * s, rz: 0.44 * s, oz: -0.24 * s },
      { y: -0.32 * s, rx: 0.66 * s, rz: 0.64 * s, oz: -0.14 * s },
      { y: 0.08 * s, rx: 0.69 * s, rz: 0.56 * s, oz: 0.04 * s },
    ],
    darkFurMat,
    16
  );
  addInkHull(beard, inkMat, 0.03 * s);

  // Thick shaggy hair cap framing forehead and temples
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.72 * s, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.60), furMat);
  hairCap.position.set(0, 0.44 * s, 0.08 * s);
  hairCap.scale.set(1.02, 1.08, 1.12);
  addInkHull(hairCap, inkMat, 0.025 * s);
  head.add(hairCap);
  for (const side of [-1, 1]) {
    const sideBurn = new THREE.Mesh(new THREE.BoxGeometry(0.24 * s, 0.72 * s, 0.42 * s), darkFurMat);
    sideBurn.position.set(side * 0.56 * s, 0.14 * s, -0.24 * s);
    head.add(sideBurn);
  }

  // Pointed ape ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.16 * s, 0.50 * s, 6), skinMat);
    ear.position.set(side * 0.68 * s, 0.18 * s, 0.02 * s);
    ear.rotation.z = side * -1.16;
    addInkHull(ear, inkMat, 0.02 * s);
    head.add(ear);
  }
  // Furrowed brow shadow + recessed dark sockets + glowing amber-red eyes visible from front
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.86 * s, 0.18 * s, 0.28 * s), darkFurMat);
  brow.position.set(0, 0.36 * s, -0.62 * s);
  head.add(brow);
  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.13 * s, 8, 8), new THREE.MeshBasicMaterial({ color: 0x1e0e08 }));
    socket.position.set(side * 0.24 * s, 0.20 * s, -0.64 * s);
    socket.scale.set(1.25, 0.85, 0.45);
    head.add(socket);
  }
  addEyeWithGlow(head, -0.24 * s, 0.20 * s, -0.71 * s, 0.088 * s, 0xffaa33, 0xff4518);
  addEyeWithGlow(head, 0.24 * s, 0.20 * s, -0.71 * s, 0.088 * s, 0xffaa33, 0xff4518);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.14 * s, 0.22 * s, 0.14 * s), new THREE.MeshStandardMaterial({ color: 0x8f7762, roughness: 0.85 }));
  nose.position.set(0, 0.04 * s, -0.70 * s);
  head.add(nose);

  const jaw = addPivot(head, 'jaw', 0, -0.22 * s, -0.20 * s);
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.48 * s, 0.11 * s, 0.18 * s), new THREE.MeshBasicMaterial({ color: 0xeee5d5 }));
  teeth.position.set(0, -0.02 * s, -0.44 * s);
  jaw.add(teeth);

  // EXTRA-LONG APE ARMS reaching past the knees with rounded shaggy shoulder caps!
  const buildBeastArm = (side: -1 | 1) => {
    const shoulder = addPivot(chest, side < 0 ? 'l_shoulder' : 'r_shoulder', side * 3.12 * s, 0.62 * s, 0.04 * s);
    const shCap = new THREE.Mesh(new THREE.SphereGeometry(1.16 * s, 14, 10), furMat);
    shCap.position.set(side * -0.06 * s, 0.24 * s, 0);
    shCap.scale.set(1.06, 1.18, 1.04);
    addInkHull(shCap, inkMat, 0.045 * s);
    shoulder.add(shCap);
    const deltoid = addLoft(
      shoulder,
      'deltoid',
      [
        { y: 0.45 * s, rx: 1.02 * s, rz: 1.02 * s },
        { y: -0.65 * s, rx: 1.12 * s, rz: 1.08 * s, shapeMod: (th) => 1 + 0.09 * Math.cos(th * 9) },
        { y: -2.4 * s, rx: 0.90 * s, rz: 0.88 * s, shapeMod: (th) => 1 + 0.08 * Math.sin(th * 10) },
        { y: -4.25 * s, rx: 0.76 * s, rz: 0.74 * s },
      ],
      furMat,
      18
    );
    addInkHull(deltoid, inkMat, 0.048 * s);

    const elbow = addPivot(shoulder, side < 0 ? 'l_elbow' : 'r_elbow', 0, -4.15 * s, 0);
    const forearm = addLoft(
      elbow,
      'forearm',
      [
        { y: 0.25 * s, rx: 0.80 * s, rz: 0.78 * s, shapeMod: (th) => 1 + 0.11 * Math.cos(th * 8) },
        { y: -1.85 * s, rx: 0.72 * s, rz: 0.70 * s, shapeMod: (th) => 1 + 0.10 * Math.sin(th * 10) },
        { y: -4.15 * s, rx: 0.56 * s, rz: 0.54 * s },
        { y: -5.25 * s, rx: 0.42 * s, rz: 0.40 * s },
      ],
      darkFurMat,
      16
    );
    addInkHull(forearm, inkMat, 0.048 * s);

    // Shaggy elbow fur fringe
    const cuff = new THREE.Mesh(new THREE.ConeGeometry(0.95 * s, 1.3 * s, 9, 1, true), furMat);
    cuff.position.set(0, -0.5 * s, 0);
    cuff.rotation.x = Math.PI;
    elbow.add(cuff);

    const wrist = addPivot(elbow, side < 0 ? 'l_wrist' : 'r_wrist', 0, -5.2 * s, 0);
    addClawedHand(wrist, s * 1.15, skinMat, inkMat, 1.48);
    return { shoulder, elbow, wrist };
  };
  const la = buildBeastArm(-1);
  const ra = buildBeastArm(1);

  const buildBeastLeg = (side: -1 | 1) => {
    const hip = addPivot(hips, side < 0 ? 'l_hip' : 'r_hip', side * 1.16 * s, -0.52 * s, 0);
    const thigh = addLoft(
      hip,
      'thigh',
      [
        { y: 0.35 * s, rx: 1.05 * s, rz: 1.08 * s },
        { y: -1.55 * s, rx: 0.98 * s, rz: 1.02 * s, shapeMod: (th) => 1 + 0.09 * Math.cos(th * 9) },
        { y: -3.45 * s, rx: 0.72 * s, rz: 0.75 * s },
      ],
      darkFurMat,
      16
    );
    addInkHull(thigh, inkMat, 0.048 * s);

    const knee = addPivot(hip, side < 0 ? 'l_knee' : 'r_knee', 0, -3.45 * s, 0);
    const calf = addLoft(
      knee,
      'calf',
      [
        { y: 0.25 * s, rx: 0.74 * s, rz: 0.78 * s },
        { y: -1.25 * s, rx: 0.80 * s, rz: 0.86 * s, shapeMod: (th) => 1 + 0.09 * Math.sin(th * 10) },
        { y: -3.10 * s, rx: 0.50 * s, rz: 0.52 * s },
      ],
      furMat,
      16
    );
    addInkHull(calf, inkMat, 0.042 * s);

    const ankle = addPivot(knee, side < 0 ? 'l_ankle' : 'r_ankle', 0, -3.15 * s, 0);
    addFootMesh(ankle, s * 1.08, skinMat, inkMat, 1.18);
    return { hip, knee, ankle };
  };
  const ll = buildBeastLeg(-1);
  const rl = buildBeastLeg(1);

  return {
    id: 'beast',
    root,
    heightM,
    hipsBaseY,
    hips,
    torso,
    chest,
    neck,
    head,
    jaw,
    lShoulder: la.shoulder,
    lElbow: la.elbow,
    lWrist: la.wrist,
    rShoulder: ra.shoulder,
    rElbow: ra.elbow,
    rWrist: ra.wrist,
    lHip: ll.hip,
    lKnee: ll.knee,
    lAnkle: ll.ankle,
    rHip: rl.hip,
    rKnee: rl.knee,
    rAnkle: rl.ankle,
    armorPlates: [],
    crystalShells: [],
    steamOffsets: [new THREE.Vector3(-2.1 * s, 12.2 * s, 0.8 * s), new THREE.Vector3(2.1 * s, 12.2 * s, 0.8 * s)],
    scaleFactor: s,
  };
}

// =========================================================================
// 2. ARMORED TITAN (Zırhlı Titan — 15m)
// =========================================================================
export function buildArmoredTitanRig(heightM = 15): ShifterTitanRig {
  const s = heightM / 15.0;
  const root = new THREE.Group();
  root.name = 'ArmoredTitanRoot';

  const muscleTex = createCrimsonMuscleTexture();
  const muscleMat = new THREE.MeshStandardMaterial({
    map: muscleTex,
    color: 0xa42822,
    roughness: 0.38,
    metalness: 0.06,
  });
  const plateTex = createBonePlateTexture();
  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    color: 0xd9c78b,
    roughness: 0.82,
    metalness: 0.08,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0xdeded8,
    roughness: 0.88,
    metalness: 0.02,
  });
  const inkMat = makeToonInkMat(0x1f140e);
  const armorPlates: THREE.Object3D[] = [];

  const hipsBaseY = 7.72 * s;
  const hips = addPivot(root, 'hips', 0, hipsBaseY, 0);

  // Crimson muscle core pelvis
  const pelvisCore = addLoft(hips, 'pelvis_core', [
    { y: -0.9 * s, rx: 1.35 * s, rz: 1.12 * s },
    { y: 0.1 * s, rx: 1.72 * s, rz: 1.30 * s },
    { y: 0.9 * s, rx: 1.68 * s, rz: 1.24 * s },
  ], muscleMat, 18);
  addInkHull(pelvisCore, inkMat, 0.04 * s);

  // Pelvic armor belt / codpiece plate
  const beltPlate = new THREE.Mesh(new THREE.BoxGeometry(1.15 * s, 1.45 * s, 0.65 * s), plateMat);
  beltPlate.position.set(0, 0.15 * s, -1.16 * s);
  addInkHull(beltPlate, inkMat, 0.03 * s);
  hips.add(beltPlate);
  armorPlates.push(beltPlate);

  const torso = addPivot(hips, 'torso', 0, 0.72 * s, 0);
  const absCore = addLoft(torso, 'abs_core', [
    { y: -0.3 * s, rx: 1.45 * s, rz: 1.18 * s },
    { y: 1.2 * s, rx: 1.76 * s, rz: 1.32 * s },
    { y: 2.8 * s, rx: 2.38 * s, rz: 1.56 * s, frontScale: 1.18 },
    { y: 4.1 * s, rx: 2.52 * s, rz: 1.52 * s },
  ], muscleMat, 22);
  addInkHull(absCore, inkMat, 0.042 * s);

  // 6-pack interlocking armor plates
  for (let row = 0; row < 3; row++) {
    for (const side of [-1, 1]) {
      const ab = new THREE.Mesh(new THREE.BoxGeometry(0.68 * s, 0.56 * s, 0.24 * s), plateMat);
      ab.position.set(side * 0.42 * s, (0.72 + row * 0.66) * s, -1.32 * s);
      ab.rotation.set(-0.08, side * 0.22, side * -0.06);
      addInkHull(ab, inkMat, 0.025 * s);
      torso.add(ab);
      armorPlates.push(ab);
    }
  }
  const chest = addPivot(torso, 'chest', 0, 2.7 * s, 0);
  // Central sternum bone plate
  const sternum = new THREE.Mesh(new THREE.BoxGeometry(0.56 * s, 2.0 * s, 0.30 * s), plateMat);
  sternum.position.set(0, 0.62 * s, -1.66 * s);
  addInkHull(sternum, inkMat, 0.028 * s);
  chest.add(sternum);
  armorPlates.push(sternum);

  // Sculpted rib-plate bands arching across crimson pectorals
  for (let r = 0; r < 4; r++) {
    for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry((1.55 - r * 0.14) * s, 0.28 * s, 0.26 * s), plateMat);
      rib.position.set(side * (1.05 - r * 0.06) * s, (1.28 - r * 0.44) * s, -1.48 * s + r * 0.08 * s);
      rib.rotation.set(-0.1, side * 0.44, side * (-0.18 + r * 0.04));
      addInkHull(rib, inkMat, 0.024 * s);
      chest.add(rib);
      armorPlates.push(rib);
    }
  }
  // Rounded sculpted back armor shell (replaces flat sticking-out box)
  const backCarapace = addLoft(chest, 'back_carapace', [
    { y: -0.78 * s, rx: 1.56 * s, rz: 0.72 * s, oz: 1.08 * s, backScale: 1.15, frontScale: 0.2 },
    { y: 0.32 * s, rx: 2.15 * s, rz: 0.88 * s, oz: 1.18 * s, backScale: 1.18, frontScale: 0.2 },
    { y: 1.38 * s, rx: 1.88 * s, rz: 0.74 * s, oz: 1.12 * s, backScale: 1.1, frontScale: 0.2 },
  ], plateMat, 16);
  addInkHull(backCarapace, inkMat, 0.032 * s);
  armorPlates.push(backCarapace);

  // Armored nape shield plate tucked organically at collar
  const napePlate = addLoft(chest, 'nape_plate', [
    { y: 1.25 * s, rx: 0.86 * s, rz: 0.32 * s, oz: 0.92 * s },
    { y: 1.98 * s, rx: 0.64 * s, rz: 0.28 * s, oz: 0.86 * s },
  ], plateMat, 12);
  addInkHull(napePlate, inkMat, 0.025 * s);
  armorPlates.push(napePlate);

  // Neck & armored skeletal face visor + spiky ash-white hair
  const neck = addPivot(chest, 'neck', 0, 1.65 * s, -0.05 * s);
  const neckMesh = addLoft(neck, 'neck_muscle', [
    { y: -0.2 * s, rx: 0.88 * s, rz: 0.86 * s },
    { y: 0.82 * s, rx: 0.72 * s, rz: 0.74 * s },
  ], muscleMat, 14);
  addInkHull(neckMesh, inkMat, 0.032 * s);

  const head = addPivot(neck, 'head', 0, 0.92 * s, -0.08 * s);
  const headCore = addLoft(head, 'head_core', [
    { y: -0.52 * s, rx: 0.46 * s, rz: 0.54 * s },
    { y: 0.05 * s, rx: 0.58 * s, rz: 0.66 * s },
    { y: 0.62 * s, rx: 0.60 * s, rz: 0.68 * s },
    { y: 1.05 * s, rx: 0.46 * s, rz: 0.54 * s },
  ], muscleMat, 16);
  addInkHull(headCore, inkMat, 0.032 * s);

  // Face visor bone plates (leaving narrow red nasal strip & fierce eye slits!)
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.46 * s, 0.76 * s, 0.28 * s), plateMat);
    cheek.position.set(side * 0.34 * s, 0.02 * s, -0.52 * s);
    cheek.rotation.y = side * 0.32;
    addInkHull(cheek, inkMat, 0.022 * s);
    head.add(cheek);
    armorPlates.push(cheek);
  }
  const browPlate = new THREE.Mesh(new THREE.BoxGeometry(0.96 * s, 0.28 * s, 0.26 * s), plateMat);
  browPlate.position.set(0, 0.46 * s, -0.58 * s);
  addInkHull(browPlate, inkMat, 0.022 * s);
  head.add(browPlate);
  armorPlates.push(browPlate);

  // Glowing bright yellow eyes inside skeletal mask
  addEyeWithGlow(head, -0.22 * s, 0.24 * s, -0.65 * s, 0.072 * s, 0xfff070, 0xffd026);
  addEyeWithGlow(head, 0.22 * s, 0.24 * s, -0.65 * s, 0.072 * s, 0xfff070, 0xffd026);

  // Spiky ash-white hair tufts
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.64 * s, 12, 9, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  hairCap.position.set(0, 0.48 * s, 0.06 * s);
  hairCap.scale.set(1.0, 1.04, 1.06);
  head.add(hairCap);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.18 * s, 0.52 * s, 5), hairMat);
    spike.position.set(Math.sin(a) * 0.42 * s, 0.92 * s, Math.cos(a) * 0.40 * s);
    spike.rotation.set(Math.cos(a) * 0.55, 0, -Math.sin(a) * 0.55);
    addInkHull(spike, inkMat, 0.018 * s);
    head.add(spike);
  }

  const jaw = addPivot(head, 'jaw', 0, -0.24 * s, -0.18 * s);
  const chinArmor = new THREE.Mesh(new THREE.BoxGeometry(0.64 * s, 0.28 * s, 0.26 * s), plateMat);
  chinArmor.position.set(0, -0.14 * s, -0.38 * s);
  addInkHull(chinArmor, inkMat, 0.02 * s);
  jaw.add(chinArmor);
  armorPlates.push(chinArmor);

  const buildArmoredArm = (side: -1 | 1) => {
    const shoulder = addPivot(chest, side < 0 ? 'l_shoulder' : 'r_shoulder', side * 2.48 * s, 0.96 * s, 0);
    // Low-profile layered shoulder pauldron wrapping flush over deltoid
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(1.06 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), plateMat);
    pauldron.position.set(side * 0.08 * s, -0.04 * s, 0);
    pauldron.scale.set(1.04, 0.78, 0.98);
    pauldron.rotation.z = side * -0.44;
    addInkHull(pauldron, inkMat, 0.03 * s);
    shoulder.add(pauldron);
    armorPlates.push(pauldron);

    const upperArm = addLoft(shoulder, 'upper_arm', [
      { y: 0.25 * s, rx: 0.88 * s, rz: 0.86 * s },
      { y: -1.65 * s, rx: 0.76 * s, rz: 0.74 * s },
      { y: -3.10 * s, rx: 0.64 * s, rz: 0.62 * s },
    ], muscleMat, 14);
    addInkHull(upperArm, inkMat, 0.034 * s);

    const bicepArmor = new THREE.Mesh(new THREE.BoxGeometry(0.82 * s, 1.55 * s, 0.48 * s), plateMat);
    bicepArmor.position.set(side * 0.44 * s, -1.75 * s, -0.26 * s);
    addInkHull(bicepArmor, inkMat, 0.024 * s);
    shoulder.add(bicepArmor);
    armorPlates.push(bicepArmor);

    const elbow = addPivot(shoulder, side < 0 ? 'l_elbow' : 'r_elbow', 0, -3.10 * s, 0);
    const forearm = addLoft(elbow, 'forearm', [
      { y: 0.25 * s, rx: 0.72 * s, rz: 0.70 * s },
      { y: -1.45 * s, rx: 0.62 * s, rz: 0.58 * s },
      { y: -2.85 * s, rx: 0.48 * s, rz: 0.46 * s },
    ], muscleMat, 14);
    addInkHull(forearm, inkMat, 0.032 * s);

    const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.74 * s, 0.52 * s, 2.25 * s, 8), plateMat);
    bracer.position.set(0, -1.45 * s, 0);
    bracer.scale.set(0.95, 1, 0.88);
    addInkHull(bracer, inkMat, 0.026 * s);
    elbow.add(bracer);
    armorPlates.push(bracer);

    const wrist = addPivot(elbow, side < 0 ? 'l_wrist' : 'r_wrist', 0, -2.85 * s, 0);
    addClawedHand(wrist, s * 1.06, muscleMat, inkMat, 1.02, plateMat, armorPlates);
    return { shoulder, elbow, wrist };
  };
  const la = buildArmoredArm(-1);
  const ra = buildArmoredArm(1);

  const buildArmoredLeg = (side: -1 | 1) => {
    const hip = addPivot(hips, side < 0 ? 'l_hip' : 'r_hip', side * 1.06 * s, -0.45 * s, 0);
    const thigh = addLoft(hip, 'thigh', [
      { y: 0.35 * s, rx: 1.02 * s, rz: 1.08 * s },
      { y: -1.85 * s, rx: 0.90 * s, rz: 0.96 * s },
      { y: -3.65 * s, rx: 0.66 * s, rz: 0.72 * s },
    ], muscleMat, 14);
    addInkHull(thigh, inkMat, 0.034 * s);

    const thighPlate = new THREE.Mesh(new THREE.BoxGeometry(1.18 * s, 2.85 * s, 0.68 * s), plateMat);
    thighPlate.position.set(side * 0.16 * s, -1.72 * s, -0.58 * s);
    addInkHull(thighPlate, inkMat, 0.028 * s);
    hip.add(thighPlate);
    armorPlates.push(thighPlate);

    const knee = addPivot(hip, side < 0 ? 'l_knee' : 'r_knee', 0, -3.65 * s, 0);
    const kneeCap = new THREE.Mesh(new THREE.OctahedronGeometry(0.66 * s, 0), plateMat);
    kneeCap.position.set(0, 0, -0.54 * s);
    kneeCap.scale.set(0.95, 1.15, 0.65);
    addInkHull(kneeCap, inkMat, 0.028 * s);
    knee.add(kneeCap);
    armorPlates.push(kneeCap);

    const calf = addLoft(knee, 'calf', [
      { y: 0.25 * s, rx: 0.68 * s, rz: 0.72 * s },
      { y: -1.55 * s, rx: 0.72 * s, rz: 0.78 * s },
      { y: -3.45 * s, rx: 0.46 * s, rz: 0.48 * s },
    ], muscleMat, 14);
    addInkHull(calf, inkMat, 0.032 * s);

    const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.76 * s, 0.50 * s, 2.85 * s, 8), plateMat);
    greave.position.set(0, -1.75 * s, -0.14 * s);
    greave.scale.set(0.92, 1, 0.85);
    addInkHull(greave, inkMat, 0.026 * s);
    knee.add(greave);
    armorPlates.push(greave);

    const ankle = addPivot(knee, side < 0 ? 'l_ankle' : 'r_ankle', 0, -3.45 * s, 0);
    addFootMesh(ankle, s * 1.04, muscleMat, inkMat, 1.06, plateMat, armorPlates);
    return { hip, knee, ankle };
  };
  const ll = buildArmoredLeg(-1);
  const rl = buildArmoredLeg(1);

  return {
    id: 'armored',
    root,
    heightM,
    hipsBaseY,
    hips,
    torso,
    chest,
    neck,
    head,
    jaw,
    lShoulder: la.shoulder,
    lElbow: la.elbow,
    lWrist: la.wrist,
    rShoulder: ra.shoulder,
    rElbow: ra.elbow,
    rWrist: ra.wrist,
    lHip: ll.hip,
    lKnee: ll.knee,
    lAnkle: ll.ankle,
    rHip: rl.hip,
    rKnee: rl.knee,
    rAnkle: rl.ankle,
    armorPlates,
    crystalShells: [],
    steamOffsets: [new THREE.Vector3(-1.8 * s, 11.4 * s, 0.7 * s), new THREE.Vector3(1.8 * s, 11.4 * s, 0.7 * s)],
    scaleFactor: s,
  };
}

// =========================================================================
// 3. FEMALE TITAN (Dişi Titan — 14m)
// =========================================================================
export function buildFemaleTitanRig(heightM = 14): ShifterTitanRig {
  const s = heightM / 15.0; // ~0.933
  const root = new THREE.Group();
  root.name = 'FemaleTitanRoot';

  const muscleTex = createCrimsonMuscleTexture();
  const muscleMat = new THREE.MeshStandardMaterial({
    map: muscleTex,
    color: 0x992326,
    roughness: 0.40,
    metalness: 0.05,
  });
  const skinTex = createPaleSkinTexture('#ebd2c4', 'rgba(182,126,112,0.22)');
  const skinMat = new THREE.MeshStandardMaterial({
    map: skinTex,
    color: 0xebd3c6,
    roughness: 0.62,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0xeee26b,
    emissive: new THREE.Color(0x2a2406),
    emissiveIntensity: 0.25,
    roughness: 0.68,
    metalness: 0.02,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0xcdf6ff,
    emissive: new THREE.Color(0x28bfff),
    emissiveIntensity: 1.85,
    roughness: 0.08,
    metalness: 0.35,
    transparent: true,
    opacity: 0.84,
  });
  const inkMat = makeToonInkMat(0x221010);
  const crystalShells: THREE.Mesh[] = [];

  const hipsBaseY = 7.95 * s;
  const hips = addPivot(root, 'hips', 0, hipsBaseY, 0);

  // Hourglass athletic hips (smoothly curving pale skin panel into thighs)
  const pelvis = addLoft(hips, 'pelvis', [
    { y: -1.15 * s, rx: 1.02 * s, rz: 0.88 * s },
    { y: -0.58 * s, rx: 1.54 * s, rz: 1.12 * s, backScale: 1.18 },
    { y: 0.14 * s, rx: 1.66 * s, rz: 1.18 * s, backScale: 1.24 },
    { y: 0.92 * s, rx: 1.32 * s, rz: 0.96 * s },
  ], skinMat, 22);
  addInkHull(pelvis, inkMat, 0.032 * s);

  const torso = addPivot(hips, 'torso', 0, 0.78 * s, 0);
  const core = addLoft(torso, 'core_muscle', [
    { y: -0.1 * s, rx: 1.26 * s, rz: 0.94 * s },
    { y: 1.35 * s, rx: 1.08 * s, rz: 0.86 * s },
    { y: 2.85 * s, rx: 1.72 * s, rz: 1.16 * s, frontScale: 1.22 },
    { y: 4.10 * s, rx: 1.86 * s, rz: 1.12 * s },
  ], muscleMat, 22);
  addInkHull(core, inkMat, 0.036 * s);

  // Pale porcelain-ivory skin panels across chest & sculpted ab strip
  const chest = addPivot(torso, 'chest', 0, 2.7 * s, 0);
  for (const side of [-1, 1]) {
    const bust = new THREE.Mesh(new THREE.SphereGeometry(0.86 * s, 14, 12), skinMat);
    bust.position.set(side * 0.68 * s, 0.56 * s, -0.92 * s);
    bust.scale.set(0.95, 0.86, 0.88);
    addInkHull(bust, inkMat, 0.028 * s);
    chest.add(bust);
  }
  const sternumSkin = new THREE.Mesh(new THREE.BoxGeometry(1.1 * s, 1.5 * s, 0.35 * s), skinMat);
  sternumSkin.position.set(0, 1.0 * s, -1.06 * s);
  chest.add(sternumSkin);
  for (let row = 0; row < 3; row++) {
    for (const side of [-1, 1]) {
      const abSkin = new THREE.Mesh(new THREE.BoxGeometry(0.42 * s, 0.42 * s, 0.18 * s), skinMat);
      abSkin.position.set(side * 0.28 * s, (0.9 + row * 0.54) * s, -0.96 * s);
      torso.add(abSkin);
    }
  }
  // Nape crystal hardening overlay (toggled on E)
  const napeCrystal = new THREE.Mesh(new THREE.DodecahedronGeometry(0.92 * s, 0), crystalMat);
  napeCrystal.position.set(0, 1.56 * s, 0.96 * s);
  napeCrystal.scale.set(1.12, 0.86, 0.72);
  napeCrystal.visible = false;
  chest.add(napeCrystal);
  crystalShells.push(napeCrystal);

  const neck = addPivot(chest, 'neck', 0, 1.58 * s, -0.02 * s);
  const neckMesh = addLoft(neck, 'neck', [
    { y: -0.2 * s, rx: 0.62 * s, rz: 0.60 * s },
    { y: 0.85 * s, rx: 0.50 * s, rz: 0.52 * s },
  ], muscleMat, 14);
  addInkHull(neckMesh, inkMat, 0.026 * s);

  const head = addPivot(neck, 'head', 0, 0.94 * s, -0.05 * s);
  const cranium = addLoft(head, 'cranium', [
    { y: -0.52 * s, rx: 0.36 * s, rz: 0.44 * s },
    { y: 0.02 * s, rx: 0.50 * s, rz: 0.58 * s },
    { y: 0.58 * s, rx: 0.54 * s, rz: 0.62 * s },
    { y: 1.02 * s, rx: 0.38 * s, rz: 0.48 * s },
  ], skinMat, 18);
  addInkHull(cranium, inkMat, 0.026 * s);

  // Dark shadowed eye sockets + sharp glowing cyan eyes
  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.14 * s, 8, 8), new THREE.MeshBasicMaterial({ color: 0x220f12 }));
    socket.position.set(side * 0.21 * s, 0.16 * s, -0.56 * s);
    socket.scale.set(1.22, 0.92, 0.38);
    head.add(socket);
  }
  addEyeWithGlow(head, -0.21 * s, 0.16 * s, -0.62 * s, 0.068 * s, 0x99eeff, 0x35b8ff);
  addEyeWithGlow(head, 0.21 * s, 0.16 * s, -0.62 * s, 0.068 * s, 0x99eeff, 0x35b8ff);

  // Iconic bright messy blonde bob hair framing face cleanly outside cranium!
  const bobCap = new THREE.Mesh(new THREE.SphereGeometry(0.68 * s, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
  bobCap.position.set(0, 0.54 * s, 0.05 * s);
  bobCap.scale.set(1.06, 1.02, 1.10);
  head.add(bobCap);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const isFront = Math.sin(a) < -0.35;
    const isBang = isFront && Math.abs(Math.cos(a)) < 0.45;
    const r = 0.66 * s;
    const sx = Math.cos(a) * r;
    const sz = Math.sin(a) * r;
    const drop = isBang ? 0.66 * s : isFront ? 1.18 * s : 1.24 * s;
    const flare = isBang ? 1.04 : 1.22;
    const strand = new THREE.Mesh(
      createTaperedStrandGeo(
        [
          [sx * 0.72, 0.90 * s, sz * 0.72],
          [sx * flare, 0.24 * s, sz * flare],
          [sx * 0.98, 0.90 * s - drop, sz * 0.98],
        ],
        0.22 * s,
        0.09 * s,
        7,
        5
      ),
      hairMat
    );
    head.add(strand);
  }

  const jaw = addPivot(head, 'jaw', 0, -0.24 * s, -0.14 * s);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.46 * s, 0.12 * s, 0.18 * s), muscleMat);
  mouth.position.set(0, -0.02 * s, -0.36 * s);
  jaw.add(mouth);

  const buildFemaleArm = (side: -1 | 1) => {
    const shoulder = addPivot(chest, side < 0 ? 'l_shoulder' : 'r_shoulder', side * 1.72 * s, 0.96 * s, 0);
    const shoulderSkin = new THREE.Mesh(new THREE.SphereGeometry(0.58 * s, 14, 10), skinMat);
    shoulderSkin.position.set(side * 0.04 * s, 0.08 * s, 0);
    shoulderSkin.scale.set(0.98, 1.12, 0.98);
    addInkHull(shoulderSkin, inkMat, 0.024 * s);
    shoulder.add(shoulderSkin);
    const upperArm = addLoft(shoulder, 'upper_arm', [
      { y: 0.22 * s, rx: 0.54 * s, rz: 0.52 * s },
      { y: -0.65 * s, rx: 0.52 * s, rz: 0.50 * s },
      { y: -1.85 * s, rx: 0.45 * s, rz: 0.44 * s },
      { y: -3.25 * s, rx: 0.37 * s, rz: 0.36 * s },
    ], muscleMat, 16);
    addInkHull(upperArm, inkMat, 0.024 * s);

    const elbow = addPivot(shoulder, side < 0 ? 'l_elbow' : 'r_elbow', 0, -3.22 * s, 0);
    const forearm = addLoft(elbow, 'forearm', [
      { y: 0.25 * s, rx: 0.46 * s, rz: 0.44 * s },
      { y: -1.45 * s, rx: 0.38 * s, rz: 0.36 * s },
      { y: -2.95 * s, rx: 0.28 * s, rz: 0.26 * s },
    ], skinMat, 14);
    addInkHull(forearm, inkMat, 0.024 * s);

    // Crystal forearm overlay (toggled on E)
    const armCrystal = new THREE.Mesh(new THREE.CylinderGeometry(0.56 * s, 0.38 * s, 2.85 * s, 6), crystalMat);
    armCrystal.position.set(0, -1.45 * s, 0);
    armCrystal.visible = false;
    elbow.add(armCrystal);
    crystalShells.push(armCrystal);

    const wrist = addPivot(elbow, side < 0 ? 'l_wrist' : 'r_wrist', 0, -2.92 * s, 0);
    addClawedHand(wrist, s * 0.88, new THREE.MeshStandardMaterial({ color: 0xe6e0d8, roughness: 0.52 }), inkMat, 1.12);
    return { shoulder, elbow, wrist };
  };
  const la = buildFemaleArm(-1);
  const ra = buildFemaleArm(1);

  const buildFemaleLeg = (side: -1 | 1) => {
    const hip = addPivot(hips, side < 0 ? 'l_hip' : 'r_hip', side * 0.92 * s, -0.52 * s, 0);
    const thigh = addLoft(hip, 'thigh', [
      { y: 0.35 * s, rx: 0.84 * s, rz: 0.88 * s },
      { y: -1.95 * s, rx: 0.72 * s, rz: 0.76 * s },
      { y: -3.78 * s, rx: 0.48 * s, rz: 0.52 * s },
    ], skinMat, 16);
    addInkHull(thigh, inkMat, 0.03 * s);

    const innerMuscle = new THREE.Mesh(new THREE.CapsuleGeometry(0.32 * s, 2.35 * s, 4, 8), muscleMat);
    innerMuscle.position.set(side * -0.34 * s, -1.85 * s, -0.26 * s);
    hip.add(innerMuscle);

    const knee = addPivot(hip, side < 0 ? 'l_knee' : 'r_knee', 0, -3.78 * s, 0);
    const calf = addLoft(knee, 'calf', [
      { y: 0.25 * s, rx: 0.50 * s, rz: 0.52 * s },
      { y: -1.45 * s, rx: 0.58 * s, rz: 0.62 * s },
      { y: -3.55 * s, rx: 0.32 * s, rz: 0.34 * s },
    ], muscleMat, 16);
    addInkHull(calf, inkMat, 0.026 * s);

    const shinPanel = new THREE.Mesh(new THREE.CapsuleGeometry(0.24 * s, 2.55 * s, 4, 8), skinMat);
    shinPanel.position.set(0, -1.65 * s, -0.32 * s);
    knee.add(shinPanel);

    const legCrystal = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * s, 0.44 * s, 3.1 * s, 6), crystalMat);
    legCrystal.position.set(0, -1.75 * s, 0);
    legCrystal.visible = false;
    knee.add(legCrystal);
    crystalShells.push(legCrystal);

    const ankle = addPivot(knee, side < 0 ? 'l_ankle' : 'r_ankle', 0, -3.55 * s, 0);
    addFootMesh(ankle, s * 0.90, muscleMat, inkMat, 0.88);
    return { hip, knee, ankle };
  };
  const ll = buildFemaleLeg(-1);
  const rl = buildFemaleLeg(1);

  return {
    id: 'female',
    root,
    heightM,
    hipsBaseY,
    hips,
    torso,
    chest,
    neck,
    head,
    jaw,
    lShoulder: la.shoulder,
    lElbow: la.elbow,
    lWrist: la.wrist,
    rShoulder: ra.shoulder,
    rElbow: ra.elbow,
    rWrist: ra.wrist,
    lHip: ll.hip,
    lKnee: ll.knee,
    lAnkle: ll.ankle,
    rHip: rl.hip,
    rKnee: rl.knee,
    rAnkle: rl.ankle,
    armorPlates: [],
    crystalShells,
    steamOffsets: [new THREE.Vector3(-1.3 * s, 11.4 * s, 0.6 * s), new THREE.Vector3(1.3 * s, 11.4 * s, 0.6 * s)],
    scaleFactor: s,
  };
}

// =========================================================================
// 4. COLOSSAL TITAN (Devasa Titan — 60m)
// =========================================================================
export function buildColossalTitanRig(heightM = 60): ShifterTitanRig {
  const s = heightM / 15.0; // 4.0× towering scale!
  const root = new THREE.Group();
  root.name = 'ColossalTitanRoot';

  const muscleTex = createCrimsonMuscleTexture();
  const muscleMat = new THREE.MeshStandardMaterial({
    map: muscleTex,
    color: 0xa6231e,
    roughness: 0.44,
    metalness: 0.05,
  });
  const tendonMat = new THREE.MeshStandardMaterial({
    color: 0xe3d5be,
    roughness: 0.72,
    metalness: 0.02,
  });
  const skullMat = new THREE.MeshStandardMaterial({
    color: 0xe2d6c2,
    roughness: 0.68,
    metalness: 0.04,
  });
  const inkMat = makeToonInkMat(0x210808);

  const hipsBaseY = 7.65 * s;
  const hips = addPivot(root, 'hips', 0, hipsBaseY, 0);

  const pelvis = addLoft(hips, 'pelvis', [
    { y: -1.1 * s, rx: 1.48 * s, rz: 1.18 * s },
    { y: 0.05 * s, rx: 1.92 * s, rz: 1.38 * s },
    { y: 0.92 * s, rx: 1.84 * s, rz: 1.32 * s },
  ], muscleMat, 20);
  addInkHull(pelvis, inkMat, 0.032 * s);

  const torso = addPivot(hips, 'torso', 0, 0.72 * s, 0);
  const body = addLoft(torso, 'body_muscle', [
    { y: -0.3 * s, rx: 1.62 * s, rz: 1.26 * s },
    { y: 1.35 * s, rx: 1.94 * s, rz: 1.44 * s },
    { y: 3.10 * s, rx: 2.66 * s, rz: 1.72 * s, frontScale: 1.20 },
    { y: 4.45 * s, rx: 2.86 * s, rz: 1.68 * s },
  ], muscleMat, 24);
  addInkHull(body, inkMat, 0.035 * s);

  // Iconic pale ivory-bone tendon bands (sternum, clavicles, ribs, iliac V-lines!)
  addContourLine(torso, [[0, 4.32 * s, -1.74 * s], [0, 2.25 * s, -1.96 * s], [0, 0.15 * s, -1.48 * s]], 0.16 * s, 0.09 * s, tendonMat, 12);
  for (const side of [-1, 1]) {
    addContourLine(torso, [[0, 4.22 * s, -1.70 * s], [side * 1.45 * s, 4.02 * s, -1.48 * s], [side * 2.65 * s, 3.85 * s, -0.78 * s]], 0.14 * s, 0.10 * s, tendonMat, 10);
    // Iliac V-line tendons
    addContourLine(torso, [[side * 1.66 * s, 0.92 * s, -1.28 * s], [side * 0.42 * s, -0.25 * s, -1.36 * s]], 0.12 * s, 0.08 * s, tendonMat, 8);
    // Side oblique tendon bands
    for (const ry of [2.65, 1.95, 1.35]) {
      addContourLine(torso, [[side * 0.25 * s, ry * s, -1.85 * s], [side * 1.85 * s, (ry + 0.15) * s, -1.42 * s]], 0.085 * s, 0.065 * s, tendonMat, 8);
    }
  }

  const chest = addPivot(torso, 'chest', 0, 2.95 * s, 0);
  // Broad muscular trapezius bridge smoothly connecting neck into shoulders
  const traps = addLoft(chest, 'trapezius', [
    { y: 0.72 * s, rx: 2.96 * s, rz: 1.62 * s },
    { y: 1.48 * s, rx: 2.08 * s, rz: 1.28 * s },
    { y: 1.98 * s, rx: 1.12 * s, rz: 1.00 * s },
  ], muscleMat, 16);
  addInkHull(traps, inkMat, 0.028 * s);

  const neck = addPivot(chest, 'neck', 0, 1.72 * s, -0.02 * s);
  const neckMesh = addLoft(neck, 'neck', [
    { y: -0.25 * s, rx: 0.96 * s, rz: 0.94 * s },
    { y: 0.88 * s, rx: 0.78 * s, rz: 0.78 * s },
  ], muscleMat, 14);
  addInkHull(neckMesh, inkMat, 0.025 * s);

  // Iconic skeletal bone-white skull head with nasal cavity, red cheek muscle strips & grinning teeth!
  const head = addPivot(neck, 'head', 0, 1.02 * s, -0.06 * s);
  const skull = addLoft(head, 'skull', [
    { y: -0.62 * s, rx: 0.56 * s, rz: 0.62 * s },
    { y: 0.04 * s, rx: 0.74 * s, rz: 0.82 * s },
    { y: 0.78 * s, rx: 0.78 * s, rz: 0.84 * s },
    { y: 1.32 * s, rx: 0.56 * s, rz: 0.66 * s },
  ], skullMat, 18);
  addInkHull(skull, inkMat, 0.028 * s);
  // Exposed crimson jaw/temple muscle strips wrapping sides of skull
  for (const side of [-1, 1]) {
    const cheekMuscle = new THREE.Mesh(new THREE.BoxGeometry(0.22 * s, 0.76 * s, 0.56 * s), muscleMat);
    cheekMuscle.position.set(side * 0.64 * s, -0.06 * s, -0.18 * s);
    head.add(cheekMuscle);
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.20 * s, 8, 8), new THREE.MeshBasicMaterial({ color: 0x1a0909 }));
    socket.position.set(side * 0.28 * s, 0.30 * s, -0.76 * s);
    socket.scale.set(1.18, 0.88, 0.45);
    head.add(socket);
  }
  const nasal = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.26 * s, 4), new THREE.MeshBasicMaterial({ color: 0x260c0c }));
  nasal.position.set(0, 0.06 * s, -0.82 * s);
  nasal.scale.set(1.0, 1.0, 0.45);
  head.add(nasal);
  const mouthGap = new THREE.Mesh(new THREE.BoxGeometry(0.68 * s, 0.16 * s, 0.22 * s), new THREE.MeshBasicMaterial({ color: 0x2a0808 }));
  mouthGap.position.set(0, -0.26 * s, -0.68 * s);
  head.add(mouthGap);
  const upperTeeth = new THREE.Mesh(new THREE.BoxGeometry(0.62 * s, 0.10 * s, 0.16 * s), skullMat);
  upperTeeth.position.set(0, -0.16 * s, -0.74 * s);
  head.add(upperTeeth);
  addEyeWithGlow(head, -0.28 * s, 0.30 * s, -0.83 * s, 0.072 * s, 0xffaa33, 0xff4512);
  addEyeWithGlow(head, 0.28 * s, 0.30 * s, -0.83 * s, 0.072 * s, 0xffaa33, 0xff4512);

  const jaw = addPivot(head, 'jaw', 0, -0.28 * s, -0.18 * s);
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.60 * s, 0.14 * s, 0.22 * s), skullMat);
  teeth.position.set(0, -0.06 * s, -0.54 * s);
  jaw.add(teeth);

  const buildColossalArm = (side: -1 | 1) => {
    const shoulder = addPivot(chest, side < 0 ? 'l_shoulder' : 'r_shoulder', side * 2.50 * s, 0.96 * s, 0);
    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(1.08 * s, 16, 12), muscleMat);
    deltoid.position.set(side * -0.06 * s, 0.08 * s, 0);
    deltoid.scale.set(0.98, 1.24, 1.04);
    addInkHull(deltoid, inkMat, 0.025 * s);
    shoulder.add(deltoid);

    const upperArm = addLoft(shoulder, 'upper_arm', [
      { y: 0.24 * s, rx: 0.96 * s, rz: 0.94 * s },
      { y: -1.8 * s, rx: 0.78 * s, rz: 0.76 * s },
      { y: -3.2 * s, rx: 0.64 * s, rz: 0.62 * s },
    ], muscleMat, 14);
    addInkHull(upperArm, inkMat, 0.024 * s);

    const elbow = addPivot(shoulder, side < 0 ? 'l_elbow' : 'r_elbow', 0, -3.2 * s, 0);
    const forearm = addLoft(elbow, 'forearm', [
      { y: 0.22 * s, rx: 0.66 * s, rz: 0.64 * s },
      { y: -1.65 * s, rx: 0.54 * s, rz: 0.52 * s },
      { y: -2.95 * s, rx: 0.42 * s, rz: 0.40 * s },
    ], muscleMat, 14);
    addInkHull(forearm, inkMat, 0.024 * s);

    // Pale bone wrist wrap band
    const wristBand = new THREE.Mesh(new THREE.TorusGeometry(0.42 * s, 0.10 * s, 6, 12), tendonMat);
    wristBand.rotation.x = Math.PI * 0.5;
    wristBand.position.set(0, -2.78 * s, 0);
    elbow.add(wristBand);

    const wrist = addPivot(elbow, side < 0 ? 'l_wrist' : 'r_wrist', 0, -2.95 * s, 0);
    addClawedHand(wrist, s * 1.04, muscleMat, inkMat, 1.05);
    return { shoulder, elbow, wrist };
  };
  const la = buildColossalArm(-1);
  const ra = buildColossalArm(1);

  const buildColossalLeg = (side: -1 | 1) => {
    const hip = addPivot(hips, side < 0 ? 'l_hip' : 'r_hip', side * 1.18 * s, -0.45 * s, 0);
    const thigh = addLoft(hip, 'thigh', [
      { y: 0.35 * s, rx: 1.08 * s, rz: 1.12 * s },
      { y: -1.85 * s, rx: 0.96 * s, rz: 1.02 * s },
      { y: -3.65 * s, rx: 0.72 * s, rz: 0.78 * s },
    ], muscleMat, 16);
    addInkHull(thigh, inkMat, 0.026 * s);

    // Front tendon strip down quadriceps
    addContourLine(hip, [[0, -0.2 * s, -1.12 * s], [0, -3.55 * s, -0.82 * s]], 0.13 * s, 0.11 * s, tendonMat, 8);

    const knee = addPivot(hip, side < 0 ? 'l_knee' : 'r_knee', 0, -3.65 * s, 0);
    const kneecap = new THREE.Mesh(new THREE.SphereGeometry(0.48 * s, 10, 8), tendonMat);
    kneecap.position.set(0, 0, -0.56 * s);
    kneecap.scale.set(0.86, 1.16, 0.46);
    knee.add(kneecap);

    const calf = addLoft(knee, 'calf', [
      { y: 0.25 * s, rx: 0.74 * s, rz: 0.78 * s },
      { y: -1.55 * s, rx: 0.80 * s, rz: 0.86 * s },
      { y: -3.45 * s, rx: 0.54 * s, rz: 0.56 * s },
    ], muscleMat, 16);
    addInkHull(calf, inkMat, 0.024 * s);

    addContourLine(knee, [[0, -0.1 * s, -0.78 * s], [0, -3.35 * s, -0.58 * s]], 0.12 * s, 0.09 * s, tendonMat, 8);

    const ankle = addPivot(knee, side < 0 ? 'l_ankle' : 'r_ankle', 0, -3.45 * s, 0);
    addFootMesh(ankle, s * 1.12, muscleMat, inkMat, 1.15);
    return { hip, knee, ankle };
  };
  const ll = buildColossalLeg(-1);
  const rl = buildColossalLeg(1);

  return {
    id: 'colossal',
    root,
    heightM,
    hipsBaseY,
    hips,
    torso,
    chest,
    neck,
    head,
    jaw,
    lShoulder: la.shoulder,
    lElbow: la.elbow,
    lWrist: la.wrist,
    rShoulder: ra.shoulder,
    rElbow: ra.elbow,
    rWrist: ra.wrist,
    lHip: ll.hip,
    lKnee: ll.knee,
    lAnkle: ll.ankle,
    rHip: rl.hip,
    rKnee: rl.knee,
    rAnkle: rl.ankle,
    armorPlates: [],
    crystalShells: [],
    steamOffsets: [
      new THREE.Vector3(-2.3 * s, 12.6 * s, 0.6 * s),
      new THREE.Vector3(2.3 * s, 12.6 * s, 0.6 * s),
      new THREE.Vector3(0, 13.8 * s, 0.8 * s),
    ],
    scaleFactor: s,
  };
}

export function buildShifterRigById(id: Exclude<ShifterId, 'attack'>, heightM?: number): ShifterTitanRig {
  switch (id) {
    case 'beast':
      return buildBeastTitanRig(heightM ?? 17);
    case 'armored':
      return buildArmoredTitanRig(heightM ?? 15);
    case 'female':
      return buildFemaleTitanRig(heightM ?? 14);
    case 'colossal':
      return buildColossalTitanRig(heightM ?? 60);
  }
}

/**
 * Character Select Human Form turntable preview: builds a styled Scout humanoid
 * customized per Shifter (hair tint, accent cloak/trim) using the existing Scout rig.
 */
export function buildHumanShifterRig(id: ShifterId, maxAnisotropy = 1): THREE.Group {
  const rig = buildScoutRig(maxAnisotropy);
  const hairTint: Record<ShifterId, number> = {
    attack: 0x241712,
    beast: 0xd0bb76,
    armored: 0xe6debe,
    female: 0xe8dd72,
    colossal: 0x2c2019,
  };
  const capeTint: Record<ShifterId, number> = {
    attack: 0x234f3b,
    beast: 0x4f3822,
    armored: 0x5c4f31,
    female: 0x2a4459,
    colossal: 0x592622,
  };
  rig.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
      const name = (obj.name || '').toLowerCase();
      if (name.includes('hair')) {
        obj.material = obj.material.clone();
        obj.material.color.setHex(hairTint[id]);
      } else if (name.includes('cape')) {
        obj.material = obj.material.clone();
        obj.material.color.setHex(capeTint[id]);
      }
    }
  });
  return rig.root;
}

/**
 * Smooth procedural animation driver for all 4 new Shifter Titans.
 */
export function updateShifterAnimation(rig: ShifterTitanRig, p: ShifterAnimParams): void {
  const b = Math.min(1, p.dt * 12);
  const walkAmt = Math.min(1, p.speed / (rig.id === 'colossal' ? 6 : 12));
  const freq = rig.id === 'colossal' ? 1.85 : rig.id === 'female' ? 6.4 : p.sprinting ? 5.6 : 3.6;
  const ph = p.time * freq;
  const breath = Math.sin(p.time * 2.2);

  // Sync Armored shed & Female crystal shell visibilities
  if (rig.armorPlates.length > 0 && p.armorShed !== undefined) {
    for (const plate of rig.armorPlates) {
      plate.visible = !p.armorShed;
    }
  }
  if (rig.crystalShells.length > 0) {
    const showCrystal = (p.hardeningLevel ?? 0) > 0.08;
    for (const c of rig.crystalShells) {
      c.visible = showCrystal;
    }
  }

  let hipsY = rig.hipsBaseY + breath * 0.06 * rig.scaleFactor;
  let torsoX = rig.id === 'beast' ? 8 : rig.id === 'armored' && p.sprinting ? 18 : 2;
  let torsoY = 0;
  let jawX = 0;
  // Sign convention matches aotRigs.ts (-Z front, -X left arm):
  //   lShoulder z < 0 spreads outward left; rShoulder z > 0 spreads outward right.
  //   shoulder/elbow x > 0 swings/bends limb forward toward -Z.
  let lShX = rig.id === 'beast' ? 8 : 5;
  let lShZ = -(rig.id === 'beast' ? 16 : rig.id === 'female' ? 13 : 14);
  let lElX = rig.id === 'beast' ? 14 : 18;
  let rShX = rig.id === 'beast' ? 8 : 5;
  let rShZ = rig.id === 'beast' ? 16 : rig.id === 'female' ? 13 : 14;
  let rElX = rig.id === 'beast' ? 14 : 18;
  let lHipX = 0;
  let lKneeX = -3;
  let rHipX = 0;
  let rKneeX = -3;

  if (walkAmt > 0.06) {
    const stride = Math.sin(ph) * (rig.id === 'colossal' ? 18 : p.sprinting ? 38 : 26) * walkAmt;
    lHipX = stride;
    rHipX = -stride;
    lKneeX = -Math.max(3, Math.max(0, -Math.sin(ph - 0.55)) * 34 * walkAmt);
    rKneeX = -Math.max(3, Math.max(0, Math.sin(ph - 0.55)) * 34 * walkAmt);
    lShX = -stride * 0.68 + 6;
    rShX = stride * 0.68 + 6;
    hipsY += Math.abs(Math.cos(ph)) * 0.34 * rig.scaleFactor * walkAmt;
    torsoY = Math.sin(ph) * 8 * walkAmt;
  }

  // Shifter skill keyframes
  const u = Math.min(1, Math.max(0, p.actionProgress));
  const swing = Math.sin(u * Math.PI);
  if (p.action === 'SWEEP') {
    torsoY = -42 + u * 86;
    rShX = 68;
    rShZ = 58 - u * 116;
    rElX = 22;
    jawX = 16 * swing;
  } else if (p.action === 'THROW') {
    torsoY = -46 + u * 98;
    rShX = u < 0.45 ? -115 : 82;
    rShZ = 26;
    rElX = u < 0.45 ? 44 : 12;
    lShX = 44;
    jawX = 18 * swing;
  } else if (p.action === 'CHARGE') {
    torsoX = 34;
    lShX = 82;
    rShX = 64;
    lElX = 68;
    rElX = 76;
    jawX = 12;
  } else if (p.action === 'ROAR') {
    torsoX = -16 * swing;
    lShX = 28;
    lShZ = -52 * swing;
    rShX = 28;
    rShZ = 52 * swing;
    jawX = 34 * swing;
  } else if (p.action === 'ATTACK_1' || p.action === 'ATTACK_2' || p.action === 'ATTACK_3' || p.action === 'ATTACK_4') {
    if (rig.id === 'female') {
      // High kick / spin kick / elbow / slam combo!
      if (p.action === 'ATTACK_1' || p.action === 'ATTACK_2') {
        rHipX = 88 * swing;
        rKneeX = -16;
        torsoX = -18 * swing;
        torsoY = p.action === 'ATTACK_2' ? u * 360 : -24 * swing;
      } else {
        rShX = 96 * swing;
        rElX = p.action === 'ATTACK_3' ? 92 : 22;
        torsoY = -36 + u * 72;
      }
    } else {
      rShX = p.action === 'ATTACK_2' ? 24 : 92 * swing;
      lShX = p.action === 'ATTACK_2' ? 96 * swing : 24;
      torsoY = (p.action === 'ATTACK_2' ? 1 : -1) * (-30 + u * 64);
      jawX = 18 * swing;
    }
  } else if (p.action === 'STOMP') {
    rHipX = u < 0.5 ? 68 : -12;
    rKneeX = u < 0.5 ? -64 : -6;
    hipsY -= u >= 0.5 ? 0.55 * rig.scaleFactor * (1 - u) * 2 : 0;
    jawX = 18 * swing;
  } else if (p.action === 'STEAM') {
    torsoX = -8 * swing;
    lShZ = -34;
    rShZ = 34;
    lElX = 32;
    rElX = 32;
    jawX = 24 * swing;
  }

  rig.hips.position.y = THREE.MathUtils.lerp(rig.hips.position.y, hipsY, b);
  setJointDeg(rig.torso, torsoX, torsoY, 0, b);
  setJointDeg(rig.jaw, jawX, 0, 0, b);
  setJointDeg(rig.lShoulder, lShX, 0, lShZ, b);
  setJointDeg(rig.lElbow, lElX, 0, 0, b);
  setJointDeg(rig.rShoulder, rShX, 0, rShZ, b);
  setJointDeg(rig.rElbow, rElX, 0, 0, b);
  setJointDeg(rig.lHip, lHipX, 0, 0, b);
  setJointDeg(rig.lKnee, lKneeX, 0, 0, b);
  setJointDeg(rig.rHip, rHipX, 0, 0, b);
  setJointDeg(rig.rKnee, rKneeX, 0, 0, b);
}
