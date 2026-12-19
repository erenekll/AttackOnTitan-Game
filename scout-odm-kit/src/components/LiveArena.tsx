import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Download, RotateCcw, Swords } from 'lucide-react';
import {
  attachTitanWound,
  buildScoutRig,
  buildTitanRig,
  countObjectTriangles,
  createGroundTexture,
  getTitanJointPivot,
  updateScoutAnimation,
  updateTitanAnimation,
  type AttachedTitanWound,
  type ScoutAnimState,
  type ScoutJoints,
  type TitanJoints,
  type TitanVariant,
} from '../three/aotRigs';
import {
  COMBO_HITS,
  createComboState,
  resetComboState,
  triggerComboAttack,
  updateComboState,
  type ComboStep,
} from '../utils/combatCombo';
import {
  applyJointHit,
  createTitanDamageState,
  resetTitanDamageState,
  updateTitanDamage,
  type TitanDamageState,
  type TitanJointZone,
} from '../utils/titanCombat';

type CameraPreset = 'play' | 'face' | 'closeup' | 'titan';

interface HudSnapshot {
  state: ScoutAnimState;
  speed: number;
  gas: number;
  bladesDrawn: boolean;
  kills: number;
  grappleActive: boolean;
  comboStep: ComboStep;
  comboLabel: string | null;
  activeWounds: number;
  staggeredTitans: number;
  toast: string | null;
}

interface TitanEntity {
  rig: TitanJoints;
  spawnPos: THREE.Vector3;
  pos: THREE.Vector3;
  yaw: number;
  bobTime: number;
  alive: boolean;
  respawnTimer: number;
  moveSpeed: number;
  standoffDist: number;
  damage: TitanDamageState;
  woundMeshes: Map<number, AttachedTitanWound>;
  woundSteamTimer: number;
}

interface SteamPuff {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

interface BloodDrop {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
  splatted: boolean;
}

interface BloodPuddle {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  active: boolean;
}

interface LiveArenaProps {
  onDownloadZip: () => void;
}

const TITAN_SPAWNS: Array<{ variant: TitanVariant; heightM: number; x: number; z: number; speed: number }> = [
  { variant: 0, heightM: 15.0, x: -16, z: -31, speed: 2.2 },
  { variant: 1, heightM: 15.0, x: 0, z: -40, speed: 2.5 },
  { variant: 0, heightM: 15.0, x: 17, z: -33, speed: 2.1 },
  { variant: 1, heightM: 15.0, x: -29, z: -46, speed: 2.4 },
  { variant: 2, heightM: 6.2, x: 9, z: -17, speed: 4.1 },
];

const STATE_LABELS: Record<ScoutAnimState, string> = {
  IDLE: 'IDLE',
  RUN: 'RUN',
  JUMP: 'JUMP',
  LAND: 'LAND',
  AIR_GLIDE: 'AIR_GLIDE',
  GRAPPLE_PULL: 'GRAPPLE_PULL',
  DRAW_BLADES: 'DRAW_BLADES',
  SHEATHE_BLADES: 'SHEATHE_BLADES',
  COMBO_1: 'COMBO_1',
  COMBO_2: 'COMBO_2',
  COMBO_3: 'COMBO_3',
  SPIN_SLASH: 'SPIN_SLASH',
};

const DRAW_DURATION = 0.52;
const LAND_DURATION = 0.34;
const GRAVITY = 24.0;

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
      return /swiftshader|llvmpipe|software|mesa offscreen/.test(renderer);
    }
  } catch {
    return false;
  }
  return false;
}

function disposeObjectTree(obj: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  obj.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
      if (child.geometry) geometries.add(child.geometry);
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (!m) continue;
        materials.add(m);
        if (m instanceof THREE.MeshStandardMaterial) {
          if (m.map) textures.add(m.map);
          if (m.normalMap) textures.add(m.normalMap);
          if (m.roughnessMap) textures.add(m.roughnessMap);
        }
      }
    }
  });

  for (const t of textures) t.dispose();
  for (const m of materials) m.dispose();
  for (const g of geometries) g.dispose();
}

export function LiveArena({ onDownloadZip }: LiveArenaProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const actionsRef = useRef<{
    toggleBlades: () => void;
    jump: () => void;
    comboAttack: () => void;
    spinSlash: () => void;
    cutLegJoint: () => void;
    toggleGrapple: (side: 'left' | 'right') => void;
    setPreset: (preset: CameraPreset) => void;
    reset: () => void;
  } | null>(null);

  const [dockOpen, setDockOpen] = useState(true);
  const [preset, setPreset] = useState<CameraPreset>('play');
  const [triangleCount, setTriangleCount] = useState(0);
  const [hud, setHud] = useState<HudSnapshot>({
    state: 'IDLE',
    speed: 0,
    gas: 100,
    bladesDrawn: false,
    kills: 0,
    grappleActive: false,
    comboStep: 0,
    comboLabel: null,
    activeWounds: 0,
    staggeredTitans: 0,
    toast: null,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const gl = renderer.getContext();
    const isSoftwareGl = detectSoftwareGl(gl);

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const skyColor = new THREE.Color(0xaec0ce);
    scene.background = skyColor;
    scene.fog = new THREE.FogExp2(0xb8c3be, 0.0044);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(54, width / height, 0.1, 420);

    // Lighting: warm daylight key + cool sky/earth hemisphere + subtle back rim
    const hemi = new THREE.HemisphereLight(0xdcebf7, 0x6b604e, 0.85);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 2.15);
    sun.position.set(34, 52, 30);
    sun.castShadow = !isSoftwareGl;
    if (sun.castShadow) {
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 5;
      sun.shadow.camera.far = 160;
      const d = 46;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0005;
    }
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0x9bc4e8, 0.55);
    rim.position.set(-28, 18, -32);
    scene.add(rim);

    // Natural flat Shiganshina steppe ground + subtle horizon ring
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const groundTex = createGroundTexture(maxAniso);
    const groundMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      color: 0xd0c9ba,
      roughness: 0.95,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const hillMat = new THREE.MeshStandardMaterial({
      color: 0x6f7366,
      roughness: 0.96,
      metalness: 0,
    });
    const hillGeo = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const hillPos = hillGeo.attributes.position;
    for (let i = 0; i < hillPos.count; i++) {
      const x = hillPos.getX(i);
      const y = hillPos.getY(i);
      const z = hillPos.getZ(i);
      const ridge = 1 + Math.sin(x * 3.1 + z * 2.4) * 0.14 * y;
      hillPos.setY(i, y * ridge);
    }
    hillGeo.computeVertexNormals();
    const hillsGroup = new THREE.Group();
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2 + (i % 3) * 0.14;
      const radius = 135 + (i % 4) * 18;
      const h = 15 + ((i * 7) % 16);
      const w = 34 + ((i * 11) % 24);
      const hill = new THREE.Mesh(hillGeo, hillMat);
      hill.position.set(Math.cos(angle) * radius, -1, Math.sin(angle) * radius);
      hill.scale.set(w, h, w * 0.85);
      hill.rotation.y = angle * 1.3;
      hillsGroup.add(hill);
    }
    scene.add(hillsGroup);

    // Subtle distance rings on the steppe near origin so scale reads clearly
    const markerMat = new THREE.MeshStandardMaterial({ color: 0x5c584a, roughness: 0.95 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45 + (i % 3) * 0.25, 0), markerMat);
      rock.position.set(Math.cos(a) * (18 + (i % 4) * 9), 0.18, Math.sin(a) * (18 + (i % 4) * 9) - 10);
      rock.scale.set(1.2, 0.55, 1.0);
      rock.receiveShadow = true;
      rock.castShadow = !isSoftwareGl;
      scene.add(rock);
    }

    // Scout rig (1.75 m, blades START SHEATHED!)
    const scout: ScoutJoints = buildScoutRig(maxAniso);
    scene.add(scout.root);

    // 5 Titans facing toward Scout (+Z)
    const titans: TitanEntity[] = TITAN_SPAWNS.map((spec, idx) => {
      const rig = buildTitanRig(spec.variant, spec.heightM, maxAniso);
      const spawnPos = new THREE.Vector3(spec.x, 0, spec.z);
      rig.root.position.copy(spawnPos);
      rig.root.rotation.y = Math.PI; // model front is -Z; rotate to face +Z (Scout)
      scene.add(rig.root);
      return {
        rig,
        spawnPos,
        pos: spawnPos.clone(),
        yaw: Math.PI,
        bobTime: idx * 1.35,
        alive: true,
        respawnTimer: 0,
        moveSpeed: spec.speed,
        standoffDist: spec.variant === 2 ? 7.5 : 13.5,
        damage: createTitanDamageState(),
        woundMeshes: new Map(),
        woundSteamTimer: 0,
      };
    });

    const totalRigTriangles =
      countObjectTriangles(scout.root) +
      titans.reduce((sum, t) => sum + countObjectTriangles(t.rig.root), 0);
    setTriangleCount(totalRigTriangles);

    // Pooled steam puffs (for gas boost, landing, evaporating Titan blood, and wound regen)
    const steamGeo = new THREE.SphereGeometry(0.28, 7, 6);
    const steamPuffs: SteamPuff[] = [];
    for (let i = 0; i < 48; i++) {
      const m = new THREE.MeshBasicMaterial({
        color: 0xeef6f9,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(steamGeo, m);
      mesh.visible = false;
      scene.add(mesh);
      steamPuffs.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.6,
        active: false,
      });
    }
    let nextPuff = 0;

    const emitSteam = (
      origin: THREE.Vector3,
      count: number,
      spread: number,
      baseScale: number,
      colorHex = 0xeef6f9
    ) => {
      for (let i = 0; i < count; i++) {
        const p = steamPuffs[nextPuff];
        nextPuff = (nextPuff + 1) % steamPuffs.length;
        p.active = true;
        p.life = 0;
        p.maxLife = 0.55 + Math.random() * 0.55;
        p.mesh.visible = true;
        p.mesh.position.set(
          origin.x + (Math.random() - 0.5) * spread,
          origin.y + Math.random() * spread * 0.5,
          origin.z + (Math.random() - 0.5) * spread
        );
        p.mesh.scale.setScalar(baseScale * (0.7 + Math.random() * 0.65));
        p.vel.set(
          (Math.random() - 0.5) * 3.0,
          1.4 + Math.random() * 2.8,
          (Math.random() - 0.5) * 3.0
        );
        const mat = p.mesh.material as THREE.MeshBasicMaterial;
        mat.color.setHex(colorHex);
        mat.opacity = 0.68;
      }
    };

    // Realistic organic ground blood splatter texture
    const createBloodSplatterTex = () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, 256, 256);
      const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 96);
      grad.addColorStop(0, 'rgba(68, 3, 6, 0.96)');
      grad.addColorStop(0.5, 'rgba(116, 8, 12, 0.88)');
      grad.addColorStop(0.84, 'rgba(92, 6, 9, 0.45)');
      grad.addColorStop(1, 'rgba(68, 3, 6, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        const r = 60 + Math.sin(a * 5 + 0.4) * 18 + Math.cos(a * 9 - 0.8) * 12;
        const x = 128 + Math.cos(a) * r;
        const y = 128 + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      // Satellite splatter drops
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + (i % 3) * 0.21;
        const d = 74 + (i * 19) % 42;
        const rad = 4 + (i * 7) % 10;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(92, 6, 9, 0.85)' : 'rgba(130, 10, 14, 0.72)';
        ctx.beginPath();
        ctx.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };
    const bloodSplatterTex = createBloodSplatterTex();

    // High-pressure arterial Titan blood burst droplet pool (fine realistic streaks)
    const bloodGeo = new THREE.SphereGeometry(0.052, 6, 5);
    const bloodColors = [0x8c080e, 0xb8111b, 0x5c0408, 0xd11b22];
    const bloodDrops: BloodDrop[] = [];
    for (let i = 0; i < 110; i++) {
      const m = new THREE.MeshBasicMaterial({
        color: bloodColors[i % bloodColors.length],
        transparent: true,
        opacity: 0.94,
      });
      const mesh = new THREE.Mesh(bloodGeo, m);
      mesh.visible = false;
      scene.add(mesh);
      bloodDrops.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.8,
        active: false,
        splatted: false,
      });
    }
    let nextBlood = 0;

    const puddleGeo = new THREE.PlaneGeometry(1.75, 1.75);
    puddleGeo.rotateX(-Math.PI / 2);
    const bloodPuddles: BloodPuddle[] = [];
    for (let i = 0; i < 24; i++) {
      const m = new THREE.MeshBasicMaterial({
        map: bloodSplatterTex,
        color: i % 2 === 0 ? 0xffffff : 0xd4a2a4,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const mesh = new THREE.Mesh(puddleGeo, m);
      mesh.visible = false;
      mesh.position.y = 0.03;
      scene.add(mesh);
      bloodPuddles.push({
        mesh,
        life: 0,
        maxLife: 10.0,
        active: false,
      });
    }
    let nextPuddle = 0;

    const spawnBloodPuddle = (x: number, z: number, scale: number) => {
      const p = bloodPuddles[nextPuddle];
      nextPuddle = (nextPuddle + 1) % bloodPuddles.length;
      p.active = true;
      p.life = 0;
      p.maxLife = 8.0 + Math.random() * 4.0;
      p.mesh.visible = true;
      p.mesh.position.set(x, 0.03 + nextPuddle * 0.0005, z);
      p.mesh.rotation.y = Math.random() * Math.PI * 2;
      p.mesh.scale.set(scale * (0.85 + Math.random() * 0.5), 1, scale * (0.8 + Math.random() * 0.5));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.92;
    };

    const emitBloodBurst = (
      origin: THREE.Vector3,
      outDir: THREE.Vector3,
      intensity: number
    ) => {
      const count = Math.min(46, Math.round(28 * intensity));
      for (let i = 0; i < count; i++) {
        const d = bloodDrops[nextBlood];
        nextBlood = (nextBlood + 1) % bloodDrops.length;
        d.active = true;
        d.splatted = false;
        d.life = 0;
        d.maxLife = 0.55 + Math.random() * 0.55;
        d.mesh.visible = true;
        d.mesh.position.set(
          origin.x + (Math.random() - 0.5) * 0.42,
          origin.y + (Math.random() - 0.5) * 0.42,
          origin.z + (Math.random() - 0.5) * 0.42
        );
        const speed = (6.8 + Math.random() * 12.2) * Math.min(1.4, intensity);
        d.vel.set(
          outDir.x * speed + (Math.random() - 0.5) * 7.8,
          Math.abs(outDir.y) * speed * 0.45 + 2.2 + Math.random() * 6.0,
          outDir.z * speed + (Math.random() - 0.5) * 7.8
        );
        const sz = (0.45 + Math.random() * 0.65) * Math.min(1.25, intensity);
        d.mesh.scale.set(sz * 0.56, sz * 0.56, sz * 2.9);
        (d.mesh.material as THREE.MeshBasicMaterial).opacity = 0.95;
      }
      // Evaporating hot Titan blood mist (signature pink-white steam!)
      emitSteam(origin, Math.round(8 * intensity), 1.35 * intensity, 1.25 * intensity, 0xf2d4d6);
      emitSteam(origin, Math.round(5 * intensity), 1.75 * intensity, 1.65 * intensity, 0xf7f2f2);
    };

    const removeWoundMesh = (t: TitanEntity, id: number) => {
      const w = t.woundMeshes.get(id);
      if (!w) return;
      w.mesh.parent?.remove(w.mesh);
      w.mesh.geometry.dispose();
      w.material.dispose();
      t.woundMeshes.delete(id);
    };

    const clearTitanWounds = (t: TitanEntity) => {
      for (const id of Array.from(t.woundMeshes.keys())) {
        removeWoundMesh(t, id);
      }
    };

    // Grapple steel cables (left & right)
    const makeCable = () => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const mat = new THREE.LineBasicMaterial({ color: 0xe6f0fa });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      scene.add(line);
      return line;
    };
    const cableL = makeCable();
    const cableR = makeCable();

    // Simulation state
    const scoutPos = new THREE.Vector3(0, 0, 12);
    const scoutVel = new THREE.Vector3();
    let scoutYaw = 0; // facing -Z toward Titans
    let onGround = true;
    let fallSpeedPeak = 0;
    let gas = 100;
    let kills = 0;
    let gaitPhase = 0;
    let flutterTime = 0;

    let bladesDrawn = false;
    let isDrawing = false;
    let drawTarget = false;
    let drawTimer = 0;
    let drawSwapped = false;
    let glintTimer = 0;

    let landTimer = 0;
    const comboState = createComboState();
    let comboProgress = 0;
    let spinRoll = 0;
    let spinYaw = 0;
    let slashHitIds = new Set<number>();
    let hitstopTimer = 0;
    let camTrauma = 0;

    let grappleL: THREE.Vector3 | null = null;
    let grappleR: THREE.Vector3 | null = null;
    let activePreset: CameraPreset = 'play';
    let toastText: string | null = null;
    let toastTimer = 0;

    // Camera orbit controls
    let camYaw = 0;
    let camPitch = -0.04;
    let camDist = 5.0;
    let targetCamYaw = 0;
    let targetCamPitch = -0.04;
    let targetCamDist = 5.0;
    let transitionActive = false;
    const camTargetCur = new THREE.Vector3(0, 1.62, 12);
    const camTargetGoal = new THREE.Vector3(0, 1.62, 12);

    // Pre-allocated temp vectors for zero per-frame GC
    const tmpForward = new THREE.Vector3();
    const tmpRight = new THREE.Vector3();
    const tmpMove = new THREE.Vector3();
    const tmpPull = new THREE.Vector3();
    const tmpDiff = new THREE.Vector3();
    const tmpAnchor = new THREE.Vector3();
    const tmpHipWorld = new THREE.Vector3();
    const tmpCamPos = new THREE.Vector3();
    const tmpHeadPos = new THREE.Vector3();

    const setToast = (msg: string) => {
      toastText = msg;
      toastTimer = 2.4;
    };

    const getNearestAliveTitan = (): { entity: TitanEntity; index: number; dist: number } | null => {
      let best: { entity: TitanEntity; index: number; dist: number } | null = null;
      for (let i = 0; i < titans.length; i++) {
        const t = titans[i];
        if (!t.alive) continue;
        const d = t.pos.distanceTo(scoutPos);
        if (!best || d < best.dist) {
          best = { entity: t, index: i, dist: d };
        }
      }
      return best;
    };

    const startBladeToggle = (forceDraw = false) => {
      if (comboState.activeStep !== 0) return;
      if (forceDraw && bladesDrawn && !isDrawing) return;
      if (isDrawing) return;
      const target = forceDraw ? true : !bladesDrawn;
      if (target === bladesDrawn) return;
      isDrawing = true;
      drawTarget = target;
      drawTimer = 0;
      drawSwapped = false;
      setToast(target ? 'Bıçaklar çekiliyor… (X)' : 'Bıçaklar kına konuyor… (X)');
    };

    const triggerJump = () => {
      if (onGround) {
        scoutVel.y = 10.6;
        onGround = false;
        fallSpeedPeak = 0;
        landTimer = 0;
        emitSteam(scoutPos, 4, 0.6, 0.7);
      } else if (gas > 4) {
        scoutVel.y = Math.max(scoutVel.y, 7.8);
        gas = Math.max(0, gas - 8);
        emitSteam(scoutPos, 5, 0.5, 0.85);
      }
    };

    const beginComboHitEffects = (step: 1 | 2 | 3) => {
      const meta = COMBO_HITS[step];
      slashHitIds = new Set<number>();
      spinRoll = 0;
      spinYaw = 0;
      tmpForward.set(-Math.sin(scoutYaw), 0, -Math.cos(scoutYaw));
      scoutVel.x *= 0.45;
      scoutVel.z *= 0.45;
      scoutVel.addScaledVector(tmpForward, meta.forwardLunge);
      if (meta.upwardLift > 0) {
        scoutVel.y = Math.max(scoutVel.y, meta.upwardLift);
        onGround = false;
      }
      comboState.lungeApplied = true;
      camTrauma = Math.min(1, camTrauma + (step === 3 ? 0.34 : 0.14));
      emitSteam(scoutPos, step === 3 ? 9 : 4, step === 3 ? 0.95 : 0.55, step === 3 ? 1.05 : 0.68);
      setToast(meta.labelTr);
    };

    const triggerComboClick = (forceStep?: 1 | 2 | 3) => {
      if (!bladesDrawn) {
        bladesDrawn = true;
        isDrawing = false;
        drawSwapped = true;
        glintTimer = 0.26;
      } else if (isDrawing) {
        isDrawing = false;
        drawSwapped = true;
        bladesDrawn = true;
      }
      const started = triggerComboAttack(comboState, forceStep);
      if (started !== null) {
        beginComboHitEffects(started);
      }
    };

    const triggerSpinSlash = () => {
      triggerComboClick(3);
    };

    const toggleGrapple = (side: 'left' | 'right') => {
      const current = side === 'left' ? grappleL : grappleR;
      if (current) {
        if (side === 'left') grappleL = null;
        else grappleR = null;
        return;
      }
      const nearest = getNearestAliveTitan();
      if (!nearest) {
        setToast('Kanca için dev bekleniyor…');
        return;
      }
      const s = nearest.entity.rig.heightM / 15.0;
      const sideOff = side === 'left' ? -2.2 * s : 2.2 * s;
      const anchor = new THREE.Vector3(
        nearest.entity.pos.x + Math.cos(nearest.entity.yaw) * sideOff,
        nearest.entity.rig.heightM * 0.68,
        nearest.entity.pos.z - Math.sin(nearest.entity.yaw) * sideOff
      );
      if (side === 'left') grappleL = anchor;
      else grappleR = anchor;
      emitSteam(scoutPos, 5, 0.4, 0.7);
      setToast(side === 'left' ? 'Sol kanca ateşlendi (Q)' : 'Sağ kanca ateşlendi (E)');
    };

    const tmpJointWorld = new THREE.Vector3();
    const tmpBloodDir = new THREE.Vector3();

    const strikeTitanJoint = (
      titanIdx: number,
      zone: TitanJointZone,
      hitWorldPos: THREE.Vector3,
      slashAngleDeg = -28
    ) => {
      const t = titans[titanIdx];
      if (!t || !t.alive) return;
      const res = applyJointHit(t.damage, zone, slashAngleDeg);
      tmpBloodDir.subVectors(hitWorldPos, t.pos);
      if (tmpBloodDir.lengthSq() < 0.01) tmpBloodDir.set(0, 0.35, 1);
      tmpBloodDir.normalize();

      emitBloodBurst(hitWorldPos, tmpBloodDir, res.bloodIntensity);
      spawnBloodPuddle(
        hitWorldPos.x + tmpBloodDir.x * 1.4,
        hitWorldPos.z + tmpBloodDir.z * 1.4,
        0.95 * res.bloodIntensity
      );
      hitstopTimer = res.killed ? 0.065 : 0.048;
      camTrauma = Math.min(1, camTrauma + (res.killed ? 0.72 : 0.38));

      for (const expId of res.expiredWoundIds) {
        removeWoundMesh(t, expId);
      }

      if (res.killed) {
        t.alive = false;
        t.respawnTimer = 8.0;
        clearTitanWounds(t);
        resetTitanDamageState(t.damage);
        t.rig.root.visible = false;
        kills += 1;
        grappleL = null;
        grappleR = null;
        emitSteam(hitWorldPos, 20, 4.8, 3.6, 0xf2e4e4);
        setToast(`ENSE KESİLDİ! Toplam: ${kills}`);
        return;
      }

      if (res.wound) {
        const attached = attachTitanWound(t.rig, zone, res.wound.angleDeg, res.wound.lengthScale);
        t.woundMeshes.set(res.wound.id, attached);
      }
      setToast(res.labelTr);
    };

    const demoLegJointCut = () => {
      const nearest = getNearestAliveTitan();
      if (!nearest) return;
      const t = nearest.entity;
      const zone: TitanJointZone = !t.damage.leftLegDamaged
        ? 'l_knee'
        : !t.damage.rightLegDamaged
          ? 'r_knee'
          : 'l_ankle';
      const pivot = getTitanJointPivot(t.rig, zone);
      pivot.getWorldPosition(tmpJointWorld);

      // Dash Eren close in front of the Titan's knee for a dramatic slash!
      const fwdX = -Math.sin(t.yaw);
      const fwdZ = -Math.cos(t.yaw);
      scoutPos.set(tmpJointWorld.x + fwdX * 1.75, Math.max(0, tmpJointWorld.y - 0.8), tmpJointWorld.z + fwdZ * 1.75);
      scoutYaw = Math.atan2(-t.pos.x + scoutPos.x, -t.pos.z + scoutPos.z);
      scoutVel.set(0, 2.2, 0);
      onGround = false;

      triggerComboClick(1);
      slashHitIds.add(nearest.index);
      strikeTitanJoint(nearest.index, zone, tmpJointWorld, zone === 'r_knee' ? 28 : -28);

      // Frame camera dramatically on the kneeling Titan + blood & slash wound!
      activePreset = 'titan';
      setPreset('titan');
      transitionActive = true;
      targetCamYaw = t.yaw + Math.PI + 0.34;
      targetCamPitch = -0.14;
      targetCamDist = Math.max(7.2, t.rig.heightM * 0.68);
    };

    const applyPreset = (p: CameraPreset) => {
      activePreset = p;
      setPreset(p);
      transitionActive = true;
      if (p === 'play') {
        targetCamYaw = scoutYaw;
        targetCamPitch = -0.04;
        targetCamDist = 5.0;
      } else if (p === 'face') {
        // Handsome front-3/4 portrait framing Eren Yeager's emerald eyes & layered hair!
        targetCamYaw = scoutYaw + Math.PI + 0.16;
        targetCamPitch = -0.02;
        targetCamDist = 0.88;
      } else if (p === 'closeup') {
        // Front-3/4 angle so waist scabbards, hilts, AND drawn steel blades read unmistakably!
        targetCamYaw = scoutYaw + 2.52;
        targetCamPitch = -0.08;
        targetCamDist = 2.75;
      } else if (p === 'titan') {
        const nearest = getNearestAliveTitan();
        if (nearest) {
          const t = nearest.entity;
          targetCamYaw = t.yaw + Math.PI + 0.14; // face front of Titan
          targetCamPitch = -0.08;
          targetCamDist = Math.max(6.4, t.rig.heightM * 0.56);
        }
      }
    };

    const resetArena = () => {
      scoutPos.set(0, 0, 12);
      scoutVel.set(0, 0, 0);
      scoutYaw = 0;
      onGround = true;
      fallSpeedPeak = 0;
      gas = 100;
      bladesDrawn = false;
      isDrawing = false;
      drawTarget = false;
      drawTimer = 0;
      glintTimer = 0;
      landTimer = 0;
      resetComboState(comboState);
      comboProgress = 0;
      hitstopTimer = 0;
      camTrauma = 0;
      grappleL = null;
      grappleR = null;
      for (const p of bloodDrops) {
        p.active = false;
        p.mesh.visible = false;
      }
      for (const pd of bloodPuddles) {
        pd.active = false;
        pd.mesh.visible = false;
      }
      for (const t of titans) {
        t.pos.copy(t.spawnPos);
        t.yaw = Math.PI;
        t.alive = true;
        t.respawnTimer = 0;
        clearTitanWounds(t);
        resetTitanDamageState(t.damage);
        t.rig.root.visible = true;
        t.rig.root.position.copy(t.spawnPos);
        t.rig.root.rotation.y = Math.PI;
      }
      applyPreset('play');
      setToast('Arena sıfırlandı — bıçaklar kında (X)');
    };

    actionsRef.current = {
      toggleBlades: () => startBladeToggle(false),
      jump: triggerJump,
      comboAttack: () => triggerComboClick(),
      spinSlash: triggerSpinSlash,
      cutLegJoint: demoLegJointCut,
      toggleGrapple,
      setPreset: applyPreset,
      reset: resetArena,
    };

    // Keyboard & mouse listeners
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (code === 'KeyX' || code === 'Digit1') startBladeToggle(false);
        else if (code === 'Space') triggerJump();
        else if (code === 'KeyJ' || code === 'KeyC') triggerComboClick();
        else if (code === 'KeyF') triggerSpinSlash();
        else if (code === 'KeyL') demoLegJointCut();
        else if (code === 'KeyQ') toggleGrapple('left');
        else if (code === 'KeyE') toggleGrapple('right');
        else if (code === 'KeyR') resetArena();
      }
      keys.add(code);
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);

    let dragging = false;
    let movedDist = 0;
    let downX = 0;
    let downY = 0;
    let downTime = 0;
    let downButton = -1;
    let lastX = 0;
    let lastY = 0;
    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      movedDist = 0;
      downX = e.clientX;
      downY = e.clientY;
      downTime = performance.now();
      downButton = e.button;
      lastX = e.clientX;
      lastY = e.clientY;
      transitionActive = false;
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic or non-capturable pointer event
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      movedDist = Math.hypot(e.clientX - downX, e.clientY - downY);
      lastX = e.clientX;
      lastY = e.clientY;
      camYaw -= dx * 0.0065;
      camPitch = Math.max(-1.05, Math.min(0.45, camPitch - dy * 0.0055));
      targetCamYaw = camYaw;
      targetCamPitch = camPitch;
    };
    const onPointerUp = (e: PointerEvent) => {
      const wasClick =
        dragging &&
        downButton === 0 &&
        movedDist < 8 &&
        performance.now() - downTime < 480;
      dragging = false;
      downButton = -1;
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
      if (wasClick) {
        triggerComboClick();
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      transitionActive = false;
      camDist = Math.max(2.0, Math.min(28.0, camDist + e.deltaY * 0.01));
      targetCamDist = camDist;
    };

    const dom = renderer.domElement;
    dom.style.touchAction = 'none';
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 320);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    // Software WebGL friendly frame scheduler
    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;
    let lastClockMs = performance.now();
    let hudEmitTimer = 0;
    let steamEmitTimer = 0;

    const afterDraw = (cb: () => void) => {
      if (!isSoftwareGl) {
        rafId = window.requestAnimationFrame(cb);
        return;
      }
      const gl2 = gl as WebGL2RenderingContext;
      if (typeof gl2.fenceSync === 'function') {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl2.deleteSync(sync);
            return;
          }
          if (!sync) {
            timeoutId = window.setTimeout(cb, 80);
            return;
          }
          const status = gl2.clientWaitSync(sync, 0, 0);
          if (status === gl2.TIMEOUT_EXPIRED) {
            timeoutId = window.setTimeout(poll, 16);
          } else {
            gl2.deleteSync(sync);
            timeoutId = window.setTimeout(cb, 80);
          }
        };
        timeoutId = window.setTimeout(poll, 16);
      } else {
        timeoutId = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastClockMs) / 1000));
      lastClockMs = now;
      camTrauma = Math.max(0, camTrauma - rawDt * 2.4);

      if (hitstopTimer > 0) {
        hitstopTimer = Math.max(0, hitstopTimer - rawDt);
      }
      const dt = hitstopTimer > 0 ? rawDt * 0.14 : rawDt;
      flutterTime += dt * 3.8;

      if (toastTimer > 0) {
        toastTimer = Math.max(0, toastTimer - rawDt);
        if (toastTimer === 0) toastText = null;
      }

      if (glintTimer > 0) {
        glintTimer = Math.max(0, glintTimer - rawDt);
      }

      // Blade draw / sheathe transition timer
      if (isDrawing) {
        drawTimer += dt;
        const swapFrac = drawTarget ? 0.58 : 0.42;
        if (!drawSwapped && drawTimer >= DRAW_DURATION * swapFrac) {
          bladesDrawn = drawTarget;
          drawSwapped = true;
          if (drawTarget) glintTimer = 0.24;
        }
        if (drawTimer >= DRAW_DURATION) {
          isDrawing = false;
          bladesDrawn = drawTarget;
        }
      }

      // Movement input relative to camera yaw
      let inX = 0;
      let inZ = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) inZ += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) inZ -= 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) inX -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) inX += 1;

      tmpForward.set(-Math.sin(camYaw), 0, -Math.cos(camYaw));
      tmpRight.set(Math.cos(camYaw), 0, -Math.sin(camYaw));
      tmpMove.set(0, 0, 0);
      tmpMove.addScaledVector(tmpForward, inZ);
      tmpMove.addScaledVector(tmpRight, inX);
      const hasInput = tmpMove.lengthSq() > 0.001;
      if (hasInput) tmpMove.normalize();

      const boosting = keys.has('ShiftLeft') || keys.has('ShiftRight');
      const moveSpeed = boosting && gas > 1 ? 15.5 : 9.4;

      if (grappleL || grappleR) {
        tmpAnchor.set(0, 0, 0);
        let cnt = 0;
        if (grappleL) {
          tmpAnchor.add(grappleL);
          cnt++;
        }
        if (grappleR) {
          tmpAnchor.add(grappleR);
          cnt++;
        }
        tmpAnchor.multiplyScalar(1 / cnt);
        tmpPull.subVectors(tmpAnchor, scoutPos);
        const dist = tmpPull.length();
        if (dist > 3.2) {
          tmpPull.normalize();
          scoutVel.addScaledVector(tmpPull, (boosting ? 42 : 28) * dt);
          scoutVel.y += 12.0 * dt;
          onGround = false;
          gas = Math.max(0, gas - 12 * dt);
          steamEmitTimer += dt;
          if (steamEmitTimer > 0.08) {
            steamEmitTimer = 0;
            emitSteam(scoutPos, 2, 0.35, 0.65);
          }
          if (dist < 4.5 && comboState.activeStep === 0) {
            triggerSpinSlash();
            grappleL = null;
            grappleR = null;
          }
        } else {
          grappleL = null;
          grappleR = null;
        }
        if (hasInput) scoutVel.addScaledVector(tmpMove, 14 * dt);
        scoutVel.multiplyScalar(Math.pow(0.86, dt * 6));
      } else if (onGround) {
        if (hasInput) {
          scoutVel.x = THREE.MathUtils.lerp(scoutVel.x, tmpMove.x * moveSpeed, 1 - Math.exp(-12 * dt));
          scoutVel.z = THREE.MathUtils.lerp(scoutVel.z, tmpMove.z * moveSpeed, 1 - Math.exp(-12 * dt));
          if (boosting && gas > 1) {
            gas = Math.max(0, gas - 16 * dt);
            steamEmitTimer += dt;
            if (steamEmitTimer > 0.09) {
              steamEmitTimer = 0;
              emitSteam(scoutPos, 1, 0.3, 0.55);
            }
          }
        } else {
          scoutVel.x *= Math.exp(-12 * dt);
          scoutVel.z *= Math.exp(-12 * dt);
        }
        gas = Math.min(100, gas + 20 * dt);
      } else {
        if (hasInput) {
          scoutVel.x += tmpMove.x * (boosting ? 18 : 10) * dt;
          scoutVel.z += tmpMove.z * (boosting ? 18 : 10) * dt;
        }
        if (boosting && gas > 1) {
          scoutVel.y += 10.5 * dt;
          gas = Math.max(0, gas - 18 * dt);
          steamEmitTimer += dt;
          if (steamEmitTimer > 0.07) {
            steamEmitTimer = 0;
            emitSteam(scoutPos, 2, 0.35, 0.72);
          }
        }
        scoutVel.x *= Math.pow(0.92, dt * 4);
        scoutVel.z *= Math.pow(0.92, dt * 4);
      }

      if (!onGround) {
        scoutVel.y -= GRAVITY * dt;
        if (scoutVel.y < fallSpeedPeak) fallSpeedPeak = scoutVel.y;
      }

      // 3-hit combo update + Titan nape hit check
      const comboTick = updateComboState(comboState, dt);
      comboProgress = comboTick.progress;
      if (comboTick.startedStep !== null) {
        beginComboHitEffects(comboTick.startedStep);
      }

      if (comboState.activeStep !== 0) {
        const hitMeta = COMBO_HITS[comboState.activeStep];
        if (comboState.activeStep === 3) {
          spinRoll = comboProgress * Math.PI * 4;
          spinYaw = comboProgress * Math.PI * 4;
        } else {
          spinRoll = 0;
          spinYaw = 0;
        }

        if (comboProgress >= 0.16 && comboProgress <= 0.88) {
          const checkZones: TitanJointZone[] = [
            'nape',
            'l_knee',
            'r_knee',
            'l_ankle',
            'r_ankle',
            'l_shoulder',
            'r_shoulder',
            'l_elbow',
            'r_elbow',
            'head',
            'torso',
          ];
          const scoutCenterY = scoutPos.y + 1.05;
          for (let i = 0; i < titans.length; i++) {
            const t = titans[i];
            if (!t.alive || slashHitIds.has(i)) continue;
            const s = t.rig.heightM / 15.0;
            const maxReach = 3.2 + hitMeta.reachBonus + 1.65 * s;
            let bestZone: TitanJointZone | null = null;
            let bestDist = maxReach;
            const bestPos = new THREE.Vector3();
            for (const z of checkZones) {
              if (z === 'nape') {
                t.rig.napeMarker.getWorldPosition(tmpJointWorld);
              } else {
                getTitanJointPivot(t.rig, z).getWorldPosition(tmpJointWorld);
              }
              const d = Math.hypot(
                scoutPos.x - tmpJointWorld.x,
                (scoutCenterY - tmpJointWorld.y) * 0.85,
                scoutPos.z - tmpJointWorld.z
              );
              const bonus = z === 'nape' ? 0.45 : z === 'l_knee' || z === 'r_knee' ? 0.35 : 0;
              if (d - bonus < bestDist) {
                bestDist = d - bonus;
                bestZone = z;
                bestPos.copy(tmpJointWorld);
              }
            }
            if (bestZone) {
              slashHitIds.add(i);
              const slashAngle =
                comboState.activeStep === 1 ? -32 : comboState.activeStep === 2 ? 32 : -14;
              strikeTitanJoint(i, bestZone, bestPos, slashAngle);
            }
          }
        }
      }

      scoutPos.addScaledVector(scoutVel, dt);
      scoutPos.x = Math.max(-72, Math.min(72, scoutPos.x));
      scoutPos.z = Math.max(-72, Math.min(72, scoutPos.z));

      if (scoutPos.y <= 0) {
        if (!onGround && fallSpeedPeak < -5.5) {
          landTimer = LAND_DURATION;
          emitSteam(scoutPos, 4, 0.7, 0.65);
        }
        scoutPos.y = 0;
        scoutVel.y = 0;
        onGround = true;
        fallSpeedPeak = 0;
      }

      if (landTimer > 0) landTimer = Math.max(0, landTimer - dt);

      const horizSpeed = Math.hypot(scoutVel.x, scoutVel.z);
      if (horizSpeed > 0.6 && comboState.activeStep === 0) {
        const desiredYaw = Math.atan2(-scoutVel.x, -scoutVel.z);
        let diff = ((desiredYaw - scoutYaw + Math.PI) % (Math.PI * 2));
        if (diff < 0) diff += Math.PI * 2;
        diff -= Math.PI;
        scoutYaw += diff * (1 - Math.exp(-12 * dt));
      }

      // Scout animation state selection
      let animState: ScoutAnimState = 'IDLE';
      if (comboState.activeStep === 1) animState = 'COMBO_1';
      else if (comboState.activeStep === 2) animState = 'COMBO_2';
      else if (comboState.activeStep === 3) animState = 'COMBO_3';
      else if (isDrawing) animState = drawTarget ? 'DRAW_BLADES' : 'SHEATHE_BLADES';
      else if (grappleL || grappleR) animState = 'GRAPPLE_PULL';
      else if (!onGround) animState = scoutVel.y > 0.8 ? 'JUMP' : 'AIR_GLIDE';
      else if (landTimer > 0) animState = 'LAND';
      else if (horizSpeed > 0.7) animState = 'RUN';

      if (animState === 'RUN') {
        gaitPhase += dt * (4.2 + horizSpeed * 0.72);
      } else if (animState === 'IDLE') {
        gaitPhase += dt * 1.9;
      } else {
        gaitPhase += dt * 3.0;
      }

      scout.root.position.copy(scoutPos);
      scout.root.rotation.y = scoutYaw;
      updateScoutAnimation(scout, {
        state: animState,
        gaitPhase,
        flutterTime,
        horizSpeed,
        bladesDrawn,
        isDrawing,
        drawTarget,
        drawProgress: isDrawing ? Math.min(1, drawTimer / DRAW_DURATION) : 1,
        landProgress: landTimer > 0 ? 1 - landTimer / LAND_DURATION : 0,
        comboProgress,
        glintTimer,
        spinRoll,
        spinYaw,
        delta: dt,
      });

      // Update grapple lines
      const updateCable = (line: THREE.Line, target: THREE.Vector3 | null, sideSign: number) => {
        if (!target) {
          line.visible = false;
          return;
        }
        line.visible = true;
        tmpHipWorld.set(
          scoutPos.x + Math.cos(scoutYaw) * sideSign * 0.24,
          scoutPos.y + 0.94,
          scoutPos.z - Math.sin(scoutYaw) * sideSign * 0.24
        );
        const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
        posAttr.setXYZ(0, tmpHipWorld.x, tmpHipWorld.y, tmpHipWorld.z);
        posAttr.setXYZ(1, target.x, target.y, target.z);
        posAttr.needsUpdate = true;
      };
      updateCable(cableL, grappleL, -1);
      updateCable(cableR, grappleR, 1);

      // Update Titans (joint stagger/kneeling, wound regeneration steam, slow turn + approach)
      let activeWounds = 0;
      let staggeredTitans = 0;
      for (const t of titans) {
        if (!t.alive) {
          t.respawnTimer -= dt;
          if (t.respawnTimer <= 0) {
            t.alive = true;
            t.pos.copy(t.spawnPos);
            clearTitanWounds(t);
            resetTitanDamageState(t.damage);
            t.rig.root.position.copy(t.pos);
            t.rig.root.visible = true;
            emitSteam(t.pos, 10, 2.5, 2.2);
          }
          continue;
        }

        const dmgTick = updateTitanDamage(t.damage, dt);
        for (const expId of dmgTick.expiredWoundIds) {
          removeWoundMesh(t, expId);
        }
        if (dmgTick.recovered) {
          setToast('Titan eklemi yenilendi — ayağa kalktı!');
        }
        activeWounds += t.damage.wounds.length;
        if (t.damage.poseMode !== 'normal') staggeredTitans += 1;

        // Animate wound healing + rising evaporating Titan steam!
        for (const w of t.damage.wounds) {
          const wm = t.woundMeshes.get(w.id);
          if (!wm) continue;
          const frac = w.life / w.maxLife;
          const scale = Math.max(0.15, 1 - frac * 0.72);
          wm.mesh.scale.set(scale, Math.max(0.12, 1 - frac * 0.85), 1);
          wm.material.opacity = (1 - frac * frac) * 0.96;
        }
        if (t.damage.wounds.length > 0) {
          t.woundSteamTimer += dt;
          if (t.woundSteamTimer >= 0.24) {
            t.woundSteamTimer = 0;
            const sample = t.damage.wounds[Math.floor(Math.random() * t.damage.wounds.length)];
            const wm = t.woundMeshes.get(sample.id);
            if (wm) {
              wm.mesh.getWorldPosition(tmpJointWorld);
              emitSteam(tmpJointWorld, 1, 0.45, 0.85, 0xf7e7e8);
            }
          }
        }

        const isStaggered = t.damage.poseMode !== 'normal';
        tmpDiff.subVectors(scoutPos, t.pos);
        tmpDiff.y = 0;
        const dist = tmpDiff.length();
        const desiredYaw = Math.atan2(-tmpDiff.x, -tmpDiff.z);
        let yDiff = ((desiredYaw - t.yaw + Math.PI) % (Math.PI * 2));
        if (yDiff < 0) yDiff += Math.PI * 2;
        yDiff -= Math.PI;
        t.yaw += yDiff * (1 - Math.exp(-(isStaggered ? 0.35 : 1.4) * dt));

        const walking = !isStaggered && dist > t.standoffDist && activePreset !== 'titan';
        if (walking) {
          tmpDiff.normalize();
          t.pos.addScaledVector(tmpDiff, t.moveSpeed * 0.55 * dt);
          t.bobTime += dt * (t.rig.variant === 2 ? 5.6 : 2.3);
        } else {
          t.bobTime += dt * (isStaggered ? 2.4 : t.rig.variant === 2 ? 2.8 : 1.75);
        }

        t.rig.root.position.copy(t.pos);
        t.rig.root.rotation.y = t.yaw;
        updateTitanAnimation(t.rig, t.bobTime, walking, dt, t.damage.poseMode, t.damage.hitFlashTimer);
      }

      // Update steam puffs
      for (const p of steamPuffs) {
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        p.mesh.position.addScaledVector(p.vel, dt);
        const frac = p.life / p.maxLife;
        p.mesh.scale.addScalar(dt * 1.4);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - frac) * 0.56;
      }

      // Update high-pressure arterial blood burst droplets
      for (const d of bloodDrops) {
        if (!d.active) continue;
        d.life += dt;
        if (d.life >= d.maxLife) {
          d.active = false;
          d.mesh.visible = false;
          continue;
        }
        d.vel.y -= 29.0 * dt;
        d.mesh.position.addScaledVector(d.vel, dt);
        if (d.mesh.position.y <= 0.06) {
          if (!d.splatted) {
            d.splatted = true;
            if (Math.random() < 0.35) spawnBloodPuddle(d.mesh.position.x, d.mesh.position.z, 0.55 + Math.random() * 0.45);
          }
          d.active = false;
          d.mesh.visible = false;
          continue;
        }
        const frac = d.life / d.maxLife;
        (d.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - frac * 0.85) * 0.96;
        d.mesh.lookAt(
          d.mesh.position.x + d.vel.x,
          d.mesh.position.y + d.vel.y,
          d.mesh.position.z + d.vel.z
        );
      }

      // Update ground blood splatters (slowly evaporate)
      for (const pd of bloodPuddles) {
        if (!pd.active) continue;
        pd.life += dt;
        if (pd.life >= pd.maxLife) {
          pd.active = false;
          pd.mesh.visible = false;
          continue;
        }
        const frac = pd.life / pd.maxLife;
        (pd.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - frac) * 0.84);
      }

      // Camera target & smooth transitions
      if (activePreset === 'titan') {
        const nearest = getNearestAliveTitan();
        if (nearest) {
          const t = nearest.entity;
          t.rig.torso.getWorldPosition(tmpHeadPos);
          camTargetGoal.copy(tmpHeadPos).add(new THREE.Vector3(0, t.damage.poseMode === 'normal' ? 1.8 * (t.rig.heightM / 15) : -1.0 * (t.rig.heightM / 15), 0));
          if (transitionActive) {
            targetCamYaw = t.yaw + Math.PI + (t.damage.poseMode !== 'normal' ? 0.34 : 0.14);
          }
        }
      } else if (activePreset === 'face') {
        scout.head.getWorldPosition(tmpHeadPos);
        camTargetGoal.copy(tmpHeadPos).add(new THREE.Vector3(0, 0.125, 0));
      } else if (activePreset === 'closeup') {
        camTargetGoal.set(scoutPos.x, scoutPos.y + 1.02, scoutPos.z);
      } else {
        camTargetGoal.set(scoutPos.x, scoutPos.y + 1.62, scoutPos.z);
      }

      camTargetCur.lerp(camTargetGoal, 1 - Math.exp(-8 * dt));
      if (transitionActive) {
        const k = 1 - Math.exp(-6 * dt);
        let dyaw = ((targetCamYaw - camYaw + Math.PI) % (Math.PI * 2));
        if (dyaw < 0) dyaw += Math.PI * 2;
        dyaw -= Math.PI;
        camYaw += dyaw * k;
        camPitch = THREE.MathUtils.lerp(camPitch, targetCamPitch, k);
        camDist = THREE.MathUtils.lerp(camDist, targetCamDist, k);
      }

      const cosP = Math.cos(camPitch);
      const shakeAmt = camTrauma * camTrauma * 0.24;
      tmpCamPos.set(
        camTargetCur.x + Math.sin(camYaw) * cosP * camDist + (Math.random() - 0.5) * shakeAmt,
        Math.max(0.45, camTargetCur.y - Math.sin(camPitch) * camDist) + (Math.random() - 0.5) * shakeAmt,
        camTargetCur.z + Math.cos(camYaw) * cosP * camDist + (Math.random() - 0.5) * shakeAmt
      );
      camera.position.copy(tmpCamPos);
      camera.lookAt(camTargetCur);

      renderer.render(scene, camera);

      // Throttled HUD React sync (no per-frame setState!)
      hudEmitTimer += rawDt;
      if (hudEmitTimer >= 0.06 || comboTick.startedStep !== null || comboTick.finishedStep !== 0) {
        hudEmitTimer = 0;
        const activeComboStep: ComboStep =
          comboState.activeStep !== 0 ? comboState.activeStep : comboState.windowTimer > 0 ? comboState.lastCompletedStep : 0;
        setHud({
          state: animState,
          speed: horizSpeed,
          gas,
          bladesDrawn,
          kills,
          grappleActive: Boolean(grappleL || grappleR),
          comboStep: activeComboStep,
          comboLabel: comboState.activeStep !== 0 ? COMBO_HITS[comboState.activeStep].labelTr : null,
          activeWounds,
          staggeredTitans,
          toast: toastText,
        });
      }

      afterDraw(tick);
    };

    // Kick off first render immediately
    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      actionsRef.current = null;
      disposeObjectTree(scene);
      groundTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const gasPct = Math.round(hud.gas);

  return (
    <section id="test" className="pt-4 pb-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-3">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#4CC093]">
              Tarayıcıda Canlı 3D Test · Godot 4.8 İle Birebir Rig
            </p>
            <h1 className="mt-0.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7FA]">
              Shingeki: Kanatlar — Canlı Arena
            </h1>
          </div>
          <p className="text-xs text-[#96A7B8]">
            Önce buradan test et; memnun kalınca sağ üstten ZIP indir.
          </p>
        </div>

        <div
          data-testid="live-arena"
          data-state={hud.state}
          data-combo={hud.comboStep}
          data-blades={hud.bladesDrawn ? 'drawn' : 'sheathed'}
          data-triangles={triangleCount}
          data-wounds={hud.activeWounds}
          data-staggered={hud.staggeredTitans}
          className="relative rounded-xl overflow-hidden border border-[#242E38] bg-[#9eb1bf] h-[500px] sm:h-[520px] lg:h-[calc(100vh-158px)] lg:min-h-[480px] lg:max-h-[620px] select-none"
        >
          {/* Isolated WebGL mount */}
          <div ref={mountRef} className="w-full h-full" aria-label="Etkileşimli 3D AoT test arenası" />

          {/* Minimal top-left HUD matching Godot hud.gd (NO backdrop-blur over WebGL) */}
          <div className="pointer-events-none absolute top-3.5 left-3.5 rounded-lg bg-[#0E1216]/82 border border-[#25303B] px-3.5 py-2.5 text-[12px] leading-snug text-[#EAF0F5] min-w-[205px]">
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#9CB0C4]">Durum:</span>
              <span className="font-mono font-semibold text-[#F6FAFD]">{STATE_LABELS[hud.state]}</span>
            </div>
            <div className="flex items-center justify-between gap-4 mt-0.5">
              <span className="text-[#9CB0C4]">Hız:</span>
              <span className="font-mono tabular-nums">{hud.speed.toFixed(1)} m/s</span>
            </div>
            <div className="flex items-center justify-between gap-4 mt-0.5">
              <span className="text-[#9CB0C4]">Bıçaklar:</span>
              <span
                className={
                  hud.bladesDrawn
                    ? 'font-mono font-semibold text-[#7CE5BA]'
                    : 'font-mono font-semibold text-[#F0C878]'
                }
              >
                {hud.bladesDrawn ? 'ÇEKİLİ (X)' : 'KINDA (X)'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 mt-0.5">
              <span className="text-[#9CB0C4]">Kesilen Titan:</span>
              <span className="font-mono tabular-nums font-semibold">{hud.kills}</span>
            </div>
            <div className="flex items-center justify-between gap-4 mt-0.5">
              <span className="text-[#9CB0C4]">Kombo (Sol Tık):</span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                {([1, 2, 3] as const).map((step) => {
                  const active = hud.comboStep >= step;
                  return (
                    <span
                      key={step}
                      className={`inline-flex items-center justify-center w-4 h-4 rounded-sm font-bold ${
                        active
                          ? 'bg-[#4CC093] text-[#08120D]'
                          : 'bg-[#212B35] text-[#7D90A3]'
                      }`}
                    >
                      {step}
                    </span>
                  );
                })}
              </span>
            </div>
            <div className="mt-2">
              <div className="flex items-center justify-between text-[11px] text-[#9CB0C4] mb-1">
                <span>Gaz Basıncı</span>
                <span className="tabular-nums">{gasPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#24303B] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#3CA87F] transition-all duration-100"
                  style={{ width: `${gasPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Transient top-right action feedback toast */}
          {hud.toast && (
            <div
              role="status"
              className="pointer-events-none absolute top-3.5 right-3.5 rounded-lg bg-[#0E1216]/88 border border-[#3CA87F]/60 px-3.5 py-2 text-xs font-medium text-[#DFF7ED]"
            >
              {hud.toast}
            </div>
          )}

          {/* Sleek single-row collapsible bottom control dock */}
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[98%]">
            <button
              type="button"
              onClick={() => setDockOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0E1216]/88 border border-[#2B3744] text-[11px] font-medium text-[#CFD9E3] hover:text-white hover:border-[#4CC093]/60 whitespace-nowrap cursor-pointer"
            >
              {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              <span>{dockOpen ? 'Kontrolleri Gizle' : 'Kontrolleri Göster'}</span>
            </button>

            {dockOpen && (
              <div className="flex flex-nowrap items-center gap-1.5 rounded-xl bg-[#0E1216]/90 border border-[#2B3744] px-2.5 py-1.5 overflow-x-auto max-w-full">
                <button
                  type="button"
                  onClick={() => actionsRef.current?.toggleBlades()}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    hud.bladesDrawn
                      ? 'bg-[#3CA87F] text-[#0B120F] hover:bg-[#4CC093]'
                      : 'bg-[#222E39] text-[#F0C878] hover:bg-[#2C3B49]'
                  }`}
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>{hud.bladesDrawn ? 'X Bıçak Koy' : 'X Bıçak Çek'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => actionsRef.current?.jump()}
                  className="px-2.5 py-1.5 rounded-md bg-[#1B242E] hover:bg-[#273442] text-[11px] font-medium text-[#DCE5EE] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Space Zıpla
                </button>

                <button
                  type="button"
                  onClick={() => actionsRef.current?.comboAttack()}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    hud.comboStep > 0
                      ? 'bg-[#4CC093] text-[#08120D] hover:bg-[#61D2A5]'
                      : 'bg-[#22343D] text-[#B8F0D8] hover:bg-[#2B434F] border border-[#3CA87F]/40'
                  }`}
                >
                  Sol Tık · Kombo
                </button>

                <button
                  type="button"
                  onClick={() => actionsRef.current?.spinSlash()}
                  className="px-2.5 py-1.5 rounded-md bg-[#1B242E] hover:bg-[#273442] text-[11px] font-medium text-[#DCE5EE] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  F Kasırga Bitirici
                </button>

                <button
                  type="button"
                  onClick={() => actionsRef.current?.cutLegJoint()}
                  className="px-2.5 py-1.5 rounded-md bg-[#3D161A] hover:bg-[#571D23] border border-[#C93B47]/50 text-[11px] font-semibold text-[#FFD6DA] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  L Bacak Kes
                </button>

                <button
                  type="button"
                  onClick={() => actionsRef.current?.toggleGrapple('left')}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    hud.grappleActive
                      ? 'bg-[#3CA87F]/25 text-[#7CE5BA] border border-[#3CA87F]/50'
                      : 'bg-[#1B242E] hover:bg-[#273442] text-[#DCE5EE]'
                  }`}
                >
                  Q/E Kanca
                </button>

                <span className="h-4 w-px bg-[#2D3946] mx-0.5 shrink-0" aria-hidden="true" />

                {(
                  [
                    ['play', 'Oyun'],
                    ['face', 'Eren Yüzü'],
                    ['closeup', 'Yakın (Bıçak)'],
                    ['titan', 'Dev Yüzü'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => actionsRef.current?.setPreset(id)}
                    className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      preset === id
                        ? 'bg-[#4CC093]/22 text-[#7CE5BA] border border-[#4CC093]/55'
                        : 'bg-[#1B242E] hover:bg-[#273442] text-[#B8C7D6]'
                    }`}
                  >
                    {label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => actionsRef.current?.reset()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1B242E] hover:bg-[#273442] text-[11px] text-[#B8C7D6] whitespace-nowrap shrink-0 cursor-pointer"
                  title="Sıfırla (R)"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Sıfırla</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Compact inline hint & download strip below the arena */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#8CA0B4]">
          <p>
            <strong className="text-[#D4DEE8]">WASD</strong> yürü ·{' '}
            <strong className="text-[#D4DEE8]">Mouse sürükle</strong> kamera ·{' '}
            <strong className="text-[#D4DEE8]">Scroll</strong> yakınlaştır ·{' '}
            <strong className="text-[#D4DEE8]">Shift</strong> gaz ·{' '}
            <strong className="text-[#D4DEE8]">Sol Tık / J</strong> 3&apos;lü kombo ·{' '}
            <strong className="text-[#D4DEE8]">L</strong> eklem kes (diz/bacak) ·{' '}
            <strong className="text-[#D4DEE8]">X / 1</strong> bıçak çek / kına koy ·{' '}
            <strong className="text-[#D4DEE8]">F</strong> kasırga bitirici
          </p>
          <button
            type="button"
            onClick={onDownloadZip}
            className="inline-flex items-center gap-1.5 text-[#4CC093] hover:text-[#7CE5BA] font-medium cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Son Godot 4.8 ZIP&apos;ini İndir</span>
          </button>
        </div>
      </div>
    </section>
  );
}
