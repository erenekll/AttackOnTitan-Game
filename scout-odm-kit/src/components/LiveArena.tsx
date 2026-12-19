import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Download, RotateCcw, Swords } from 'lucide-react';
import {
  attachTitanWound,
  buildAttackTitanRig,
  buildScoutRig,
  buildTitanRig,
  countObjectTriangles,
  createGroundTexture,
  getTitanJointPivot,
  updateAttackTitanAnimation,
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
  TITAN_MAX_WOUNDS,
  updateTitanDamage,
  type TitanDamageState,
  type TitanJointZone,
} from '../utils/titanCombat';
import {
  computeAlignedSlashAngleDeg,
  createKasirgaState,
  KASIRGA_PHASE_LABELS_TR,
  resetKasirgaState,
  updateKasirgaState,
  type KasirgaPhase,
} from '../utils/kasirgaKinetics';
import {
  computeJetpackStep,
  createInitialAttackTitanState,
  getSkillLabel,
  startTransformation,
  stepAttackTitan,
  TITAN_CONFIG,
  triggerHardenedSmash,
  triggerTitanEject,
  triggerTitanPunch,
  triggerWarCry,
  type FormMode,
  type TitanSkillId,
  type TransformPhase,
} from '../utils/attackTitan';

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
  kasirgaPhase: KasirgaPhase;
  kasirgaTorque: number;
  kasirgaHoldTime: number;
  speedLineIntensity: number;
  fovDeg: number;
  toast: string | null;
  jetpackActive: boolean;
  form: FormMode;
  transformPhase: TransformPhase;
  flashAlpha: number;
  titanStamina: number;
  titanSkill: TitanSkillId;
  titanComboStep: 0 | 1 | 2 | 3;
  titanSmashCd: number;
  titanRoarCd: number;
  titanHardened: boolean;
  impactFlashHex: string;
}

interface TitanEntity {
  rig: TitanJoints;
  spawnPos: THREE.Vector3;
  pos: THREE.Vector3;
  yaw: number;
  bobTime: number;
  alive: boolean;
  dissolving: boolean;
  dissolveProgress: number;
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
  BITE_HAND: 'BITE_HAND',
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
    setJetpackHold: (holding: boolean) => void;
    comboAttack: () => void;
    spinSlash: () => void;
    setKasirgaHold: (holding: boolean) => void;
    cutLegJoint: () => void;
    toggleGrapple: (side: 'left' | 'right') => void;
    toggleTransform: () => void;
    titanSmash: () => void;
    titanRoar: () => void;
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
    kasirgaPhase: 'IDLE',
    kasirgaTorque: 0,
    kasirgaHoldTime: 0,
    speedLineIntensity: 0,
    fovDeg: 54,
    toast: null,
    jetpackActive: false,
    form: 'HUMAN',
    transformPhase: 'NONE',
    flashAlpha: 0,
    titanStamina: 100,
    titanSkill: 'NONE',
    titanComboStep: 0,
    titanSmashCd: 0,
    titanRoarCd: 0,
    titanHardened: false,
    impactFlashHex: '#ffd76a',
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
        dissolving: false,
        dissolveProgress: 0,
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

    // Pooled hook anchor spark / stone chip bursts (hard cap 24)
    const sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.24);
    const sparkPool: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number; maxLife: number; active: boolean }> = [];
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xffe49e : i % 3 === 1 ? 0xffae52 : 0xc6cfd6,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(sparkGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      sparkPool.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 0.4, active: false });
    }
    let nextSpark = 0;
    const emitHookSparks = (origin: THREE.Vector3, count = 8) => {
      for (let i = 0; i < count; i++) {
        const sp = sparkPool[nextSpark];
        nextSpark = (nextSpark + 1) % sparkPool.length;
        sp.active = true;
        sp.life = 0;
        sp.maxLife = 0.28 + Math.random() * 0.26;
        sp.mesh.visible = true;
        sp.mesh.position.copy(origin);
        sp.vel.set(
          (Math.random() - 0.5) * 14,
          2 + Math.random() * 8,
          (Math.random() - 0.5) * 14
        );
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = 0.98;
      }
    };

    // Pooled low-altitude ground dust puffs (hard cap 18)
    const dustGeo = new THREE.DodecahedronGeometry(0.32, 0);
    const dustPool: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number; maxLife: number; active: boolean }> = [];
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xbcae97,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(dustGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      dustPool.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 0.55, active: false });
    }
    let nextDust = 0;
    const emitDustPuff = (x: number, z: number, intensity: number) => {
      const dp = dustPool[nextDust];
      nextDust = (nextDust + 1) % dustPool.length;
      dp.active = true;
      dp.life = 0;
      dp.maxLife = 0.45 + Math.random() * 0.35;
      dp.mesh.visible = true;
      dp.mesh.position.set(x + (Math.random() - 0.5) * 0.5, 0.16, z + (Math.random() - 0.5) * 0.5);
      dp.mesh.scale.setScalar(0.65 + intensity * 0.8);
      dp.vel.set((Math.random() - 0.5) * 2.4, 0.8 + Math.random() * 1.4, (Math.random() - 0.5) * 2.4);
      (dp.mesh.material as THREE.MeshBasicMaterial).opacity = 0.42;
    };

    // Pooled Blade Arc Trail Ribbon (tracks recent frames of right blade root/tip)
    const RIBBON_SAMPLES = 14;
    const ribbonPositions = new Float32Array(RIBBON_SAMPLES * 2 * 3);
    const ribbonIndices: number[] = [];
    for (let i = 0; i < RIBBON_SAMPLES - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      ribbonIndices.push(a, b, c, b, d, c);
    }
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(ribbonPositions, 3));
    ribbonGeo.setIndex(ribbonIndices);
    const ribbonMat = new THREE.MeshBasicMaterial({
      color: 0x3ecbe8,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const bladeTrailMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    bladeTrailMesh.frustumCulled = false;
    scene.add(bladeTrailMesh);
    const trailRoots: THREE.Vector3[] = Array.from({ length: RIBBON_SAMPLES }, () => new THREE.Vector3());
    const trailTips: THREE.Vector3[] = Array.from({ length: RIBBON_SAMPLES }, () => new THREE.Vector3());
    let trailFilled = 0;
    const tmpBladeRoot = new THREE.Vector3();
    const tmpBladeTip = new THREE.Vector3();
    const tmpBladeDir = new THREE.Vector3();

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
    let dustEmitTimer = 0;
    let shockRingPulse = 0;
    const kasirga = createKasirgaState();
    let kasirgaInputHeld = false;
    let kasirgaPrevToastCancel = false;
    let currentFovDeg = 54;
    let jetpackInputHeld = false;
    let jetpackActive = false;

    // Eren Attack Titan rig & transformation VFX pools
    const attackTitan = buildAttackTitanRig(15.0);
    attackTitan.root.visible = false;
    scene.add(attackTitan.root);
    let attackState = createInitialAttackTitanState();
    const titanPlayerPos = new THREE.Vector3(0, 0, 12);
    let titanPlayerYaw = 0;
    let titanAnimTime = 0;

    // Jagged multi-branch golden/white sky lightning (#FFD700 halo / #FFFFFF crisp zigzag core)
    const lightningGroup = new THREE.Group();
    lightningGroup.visible = false;
    const goldBoltMat = new THREE.MeshBasicMaterial({
      color: 0xffc81a,
      transparent: true,
      opacity: 0.90,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreBoltMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const buildZigzagBolt = (start: THREE.Vector3, end: THREE.Vector3, jitter: number, segs: number, radius: number, mat: THREE.Material) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const p = new THREE.Vector3().lerpVectors(start, end, t);
        if (i > 0 && i < segs) {
          p.x += Math.sin(i * 4.7 + start.x) * jitter * (1 - Math.abs(t - 0.5) * 1.4);
          p.z += Math.cos(i * 3.9 + start.z) * jitter * (1 - Math.abs(t - 0.5) * 1.4);
        }
        pts.push(p);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      return new THREE.Mesh(new THREE.TubeGeometry(curve, segs * 2, radius, 6, false), mat);
    };
    // Central trunk (bright white core + golden outer corona)
    lightningGroup.add(buildZigzagBolt(new THREE.Vector3(0, 96, 0), new THREE.Vector3(0, 0, 0), 3.6, 12, 0.58, coreBoltMat));
    lightningGroup.add(buildZigzagBolt(new THREE.Vector3(0, 96, 0), new THREE.Vector3(0, 0, 0), 3.6, 12, 1.45, goldBoltMat));
    // 6 secondary branching forks crackling outward around impact epicenter
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const startY = 36 + (i % 3) * 18;
      const startP = new THREE.Vector3(Math.cos(angle) * 2.2, startY, Math.sin(angle) * 2.2);
      const endP = new THREE.Vector3(Math.cos(angle) * (10 + (i % 2) * 5), 0.2, Math.sin(angle) * (10 + (i % 2) * 5));
      lightningGroup.add(buildZigzagBolt(startP, endP, 2.2, 8, 0.28, coreBoltMat));
      lightningGroup.add(buildZigzagBolt(startP, endP, 2.2, 8, 0.72, goldBoltMat));
    }
    scene.add(lightningGroup);

    // Pooled Punch Slash Crescent Arcs (visceral fist trajectory ribbons)
    const punchArcPool: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; maxLife: number; active: boolean }> = [];
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffc668,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const arcGeo = new THREE.TorusGeometry(6.8, 0.62, 6, 28, Math.PI * 0.92);
      const mesh = new THREE.Mesh(arcGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      punchArcPool.push({ mesh, mat, life: 0, maxLife: 0.34, active: false });
    }
    let nextPunchArc = 0;
    const emitPunchArc = (origin: THREE.Vector3, yaw: number, tiltZ: number, colorHex: number, scale = 1.0) => {
      const a = punchArcPool[nextPunchArc];
      nextPunchArc = (nextPunchArc + 1) % punchArcPool.length;
      a.active = true;
      a.life = 0;
      a.maxLife = 0.34;
      a.mat.color.setHex(colorHex);
      a.mat.opacity = 0.92;
      a.mesh.position.copy(origin);
      a.mesh.rotation.set(Math.PI * 0.5 + tiltZ * 0.35, yaw - Math.PI * 0.45, tiltZ);
      a.mesh.scale.setScalar(scale * 0.72);
      a.mesh.visible = true;
    };

    // Pooled Air-Pressure Vertical Compression Cone (for Hardened Smash / Double Hammer / Transformation)
    const pressureConeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pressureCone = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 2.2, 12.0, 24, 1, true), pressureConeMat);
    pressureCone.visible = false;
    scene.add(pressureCone);
    let pressureConeProg = 0;
    const emitPressureCone = (origin: THREE.Vector3, colorHex: number) => {
      pressureCone.position.set(origin.x, 5.2, origin.z);
      pressureConeMat.color.setHex(colorHex);
      pressureConeMat.opacity = 0.28;
      pressureCone.scale.set(0.42, 0.50, 0.42);
      pressureCone.visible = true;
      pressureConeProg = 0.001;
    };

    // Pooled Erupting Ice-Blue Crystal Spikes for Hardened Smash (E)
    const crystalSpikeMat = new THREE.MeshStandardMaterial({
      color: 0xdff8ff,
      emissive: new THREE.Color(0x22bcff),
      emissiveIntensity: 2.1,
      roughness: 0.08,
      metalness: 0.45,
      transparent: true,
      opacity: 0.92,
    });
    const crystalSpikePool: Array<{
      mesh: THREE.Mesh;
      basePos: THREE.Vector3;
      targetH: number;
      life: number;
      maxLife: number;
      active: boolean;
    }> = [];
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.95, 5.5, 5), crystalSpikeMat);
      sp.visible = false;
      scene.add(sp);
      crystalSpikePool.push({ mesh: sp, basePos: new THREE.Vector3(), targetH: 1, life: 0, maxLife: 2.2, active: false });
    }
    const emitCrystalSpikes = (origin: THREE.Vector3, yaw: number) => {
      const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      for (let i = 0; i < crystalSpikePool.length; i++) {
        const sp = crystalSpikePool[i];
        const row = Math.floor(i / 5);
        const col = (i % 5) - 2;
        const dist = 2.6 + row * 3.8 + Math.random() * 1.1;
        const spread = col * (1.8 + row * 0.95) + (Math.random() - 0.5) * 0.8;
        sp.basePos.copy(origin).addScaledVector(fwd, dist).addScaledVector(right, spread);
        sp.targetH = 0.9 + row * 0.42 + Math.random() * 0.55;
        sp.life = 0;
        sp.maxLife = 1.9 + row * 0.25;
        sp.active = true;
        sp.mesh.position.set(sp.basePos.x, -2.5, sp.basePos.z);
        sp.mesh.rotation.set(
          -fwd.z * (0.32 + Math.random() * 0.22),
          Math.random() * Math.PI,
          fwd.x * (0.32 + Math.random() * 0.22)
        );
        sp.mesh.scale.set(0.85 + Math.random() * 0.45, 0.2, 0.85 + Math.random() * 0.45);
        sp.mesh.visible = true;
      }
    };

    // Pooled Concentric Sonic Roar Rings (WAR_CRY / RISE_ROAR)
    const roarRingPool: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; maxLife: number; delay: number; active: boolean }> = [];
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffdf6b : 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.35, 36), mat);
      mesh.visible = false;
      scene.add(mesh);
      roarRingPool.push({ mesh, mat, life: 0, maxLife: 0.72, delay: i * 0.10, active: false });
    }
    const emitRoarSonicWaves = (mouthPos: THREE.Vector3, yaw: number) => {
      for (let i = 0; i < roarRingPool.length; i++) {
        const r = roarRingPool[i];
        r.active = true;
        r.life = -r.delay;
        r.maxLife = 0.72;
        r.mesh.position.copy(mouthPos);
        r.mesh.rotation.set(0, yaw, 0);
        r.mesh.scale.setScalar(0.5);
        r.mat.opacity = 0;
        r.mesh.visible = false;
      }
    };

    let titanSteamTimer = 0;
    let titanStepTimer = 0;

    // Transformation crater disc (radial scorched earth + crack texture) & expanding golden shock ring
    const craterCanvas = document.createElement('canvas');
    craterCanvas.width = 256;
    craterCanvas.height = 256;
    const cctx = craterCanvas.getContext('2d');
    if (cctx) {
      const grad = cctx.createRadialGradient(128, 128, 6, 128, 128, 124);
      grad.addColorStop(0.0, 'rgba(32, 20, 14, 0.72)');
      grad.addColorStop(0.32, 'rgba(62, 44, 30, 0.56)');
      grad.addColorStop(0.65, 'rgba(104, 82, 58, 0.30)');
      grad.addColorStop(1.0, 'rgba(130, 106, 76, 0.0)');
      cctx.fillStyle = grad;
      cctx.fillRect(0, 0, 256, 256);

      // Organic dusty rock rim scatter
      for (let d = 0; d < 64; d++) {
        const a = d * 2.399;
        const r = 24 + (d % 9) * 10;
        const s = 3 + (d % 7);
        cctx.fillStyle = d % 3 === 0 ? 'rgba(44, 32, 22, 0.30)' : 'rgba(148, 122, 92, 0.24)';
        cctx.beginPath();
        cctx.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, s, 0, Math.PI * 2);
        cctx.fill();
      }
      // Subtle feathered ground fissures fading smoothly outward
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2 + (k % 3) * 0.19;
        const x1 = 128 + Math.cos(a) * 18;
        const y1 = 128 + Math.sin(a) * 18;
        const x2 = 128 + Math.cos(a + 0.09) * 56;
        const y2 = 128 + Math.sin(a + 0.09) * 56;
        const x3 = 128 + Math.cos(a - 0.07) * (82 + (k % 4) * 6);
        const y3 = 128 + Math.sin(a - 0.07) * (82 + (k % 4) * 6);
        const fg = cctx.createLinearGradient(x1, y1, x3, y3);
        fg.addColorStop(0, 'rgba(24, 15, 10, 0.50)');
        fg.addColorStop(0.55, 'rgba(38, 24, 16, 0.26)');
        fg.addColorStop(1, 'rgba(38, 24, 16, 0.0)');
        cctx.strokeStyle = fg;
        cctx.lineWidth = k % 2 === 0 ? 2.2 : 1.3;
        cctx.beginPath();
        cctx.moveTo(x1, y1);
        cctx.lineTo(x2, y2);
        cctx.lineTo(x3, y3);
        cctx.stroke();
      }
      // Warm glowing molten ember haze at the epicenter
      const eg = cctx.createRadialGradient(128, 128, 4, 128, 128, 38);
      eg.addColorStop(0, 'rgba(255, 178, 52, 0.36)');
      eg.addColorStop(0.5, 'rgba(255, 112, 24, 0.14)');
      eg.addColorStop(1, 'rgba(255, 90, 12, 0.0)');
      cctx.fillStyle = eg;
      cctx.fillRect(90, 90, 76, 76);
    }
    const craterTex = new THREE.CanvasTexture(craterCanvas);
    craterTex.colorSpace = THREE.SRGBColorSpace;
    const craterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshBasicMaterial({ map: craterTex, transparent: true, depthWrite: false })
    );
    craterMesh.rotation.x = -Math.PI / 2;
    craterMesh.visible = false;
    scene.add(craterMesh);

    const transformShockMat = new THREE.MeshBasicMaterial({
      color: 0xffd966,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const transformShockRing = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.5, 32), transformShockMat);
    transformShockRing.rotation.x = -Math.PI / 2;
    transformShockRing.visible = false;
    scene.add(transformShockRing);
    let transformShockProg = 0;

    // Pooled flying rock debris for transformation & Hardened Smash
    const debrisGeo = new THREE.DodecahedronGeometry(0.45, 0);
    const debrisMat = new THREE.MeshStandardMaterial({ color: 0x52493f, roughness: 0.9 });
    const debrisPool: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number; maxLife: number; active: boolean }> = [];
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(debrisGeo, debrisMat);
      mesh.visible = false;
      scene.add(mesh);
      debrisPool.push({ mesh, vel: new THREE.Vector3(), life: 0, maxLife: 1.4, active: false });
    }
    let nextDebris = 0;
    const emitRockDebris = (origin: THREE.Vector3, count = 20, power = 1.0) => {
      for (let i = 0; i < count; i++) {
        const d = debrisPool[nextDebris];
        nextDebris = (nextDebris + 1) % debrisPool.length;
        d.active = true;
        d.life = 0;
        d.maxLife = 0.9 + Math.random() * 0.7;
        d.mesh.visible = true;
        const a = Math.random() * Math.PI * 2;
        const spd = (8 + Math.random() * 14) * power;
        d.mesh.position.set(origin.x + Math.cos(a) * 1.4, origin.y + 0.4, origin.z + Math.sin(a) * 1.4);
        d.mesh.scale.setScalar(0.7 + Math.random() * 1.3);
        d.vel.set(Math.cos(a) * spd, (10 + Math.random() * 14) * power, Math.sin(a) * spd);
      }
    };
    const triggerShockRing = (origin: THREE.Vector3, colorHex = 0xffd966) => {
      transformShockRing.position.set(origin.x, 0.25, origin.z);
      transformShockRing.scale.setScalar(1.0);
      transformShockMat.color.setHex(colorHex);
      transformShockMat.opacity = 0.88;
      transformShockRing.visible = true;
      transformShockProg = 0.001;
    };
    const knockbackPureTitans = (origin: THREE.Vector3, radius: number, _impulse: number, stunSec: number) => {
      for (const t of titans) {
        if (!t.alive || t.dissolving) continue;
        const dx = t.pos.x - origin.x;
        const dz = t.pos.z - origin.z;
        const d = Math.hypot(dx, dz);
        if (d <= radius) {
          // No knockback pushback — pure Titans stay planted while reacting & getting stunned!
          t.damage.poseMode = stunSec >= 2.2 ? 'stagger_fall' : 'arm_recoil_l';
          t.damage.staggerTimer = Math.max(t.damage.staggerTimer, stunSec);
          t.damage.hitFlashTimer = 0.35;
          t.damage.hitReactTimer = 0.24;
          const inv = d > 0.1 ? 1 / d : 1;
          t.damage.lastHitDirX = (dx * inv) * 0.4;
          t.damage.lastHitDirY = -0.25;
          emitSteam(t.pos, 6, 1.4, 1.6, 0xf2e4e4);
        }
      }
    };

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

    const setKasirgaHold = (holding: boolean) => {
      if (holding) {
        if (!bladesDrawn) {
          bladesDrawn = true;
          isDrawing = false;
          drawSwapped = true;
          glintTimer = 0.24;
        }
        if (!kasirgaInputHeld) {
          kasirgaInputHeld = true;
          kasirgaPrevToastCancel = false;
          setToast('Kasırga ivmeleniyor — basılı tut! (F)');
        }
      } else {
        kasirgaInputHeld = false;
      }
    };

    const triggerSpinSlash = () => {
      triggerComboClick(3);
    };

    const toggleTransform = () => {
      if (attackState.form === 'HUMAN') {
        grappleL = null;
        grappleR = null;
        kasirgaInputHeld = false;
        jetpackInputHeld = false;
        attackState = startTransformation(attackState);
        titanPlayerPos.copy(scoutPos);
        titanPlayerPos.y = 0;
        titanPlayerYaw = scoutYaw;
        attackTitan.root.position.copy(titanPlayerPos);
        attackTitan.root.rotation.y = titanPlayerYaw;
        setToast(attackState.lastFeedback);
      } else if (attackState.form === 'TITAN') {
        attackState = triggerTitanEject(attackState, 'manual');
        scoutPos.set(titanPlayerPos.x, 11.5, titanPlayerPos.z);
        scoutVel.set(0, 9.5, 0);
        onGround = false;
        scout.root.visible = true;
        attackTitan.root.visible = false;
        emitSteam(scoutPos, 18, 2.8, 2.4, 0xf5f5f5);
        setToast(attackState.lastFeedback);
      }
    };

    const triggerPrimaryAction = () => {
      if (attackState.form === 'TITAN') {
        attackState = triggerTitanPunch(attackState);
        if (attackState.punchImpactReady) {
          setToast(attackState.lastFeedback);
        }
        return;
      }
      if (attackState.form === 'HUMAN') {
        triggerComboClick();
      }
    };

    const triggerTitanSmashSkill = () => {
      if (attackState.form !== 'TITAN') return;
      attackState = triggerHardenedSmash(attackState);
      if (attackState.smashImpactReady) {
        setToast(attackState.lastFeedback);
      }
    };

    const triggerTitanRoarSkill = () => {
      if (attackState.form !== 'TITAN') return;
      attackState = triggerWarCry(attackState);
      if (attackState.roarPulseReady) {
        setToast(attackState.lastFeedback);
      }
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
      emitHookSparks(anchor, 9);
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
      if (!t || !t.alive || t.dissolving) return;

      tmpBloodDir.subVectors(hitWorldPos, t.pos);
      if (tmpBloodDir.lengthSq() < 0.01) tmpBloodDir.set(0, 0.35, 1);
      tmpBloodDir.normalize();

      // Compute blade tangent from Scout velocity or facing direction
      const rad = (slashAngleDeg * Math.PI) / 180;
      const bladeTangent =
        scoutVel.lengthSq() > 4
          ? { x: scoutVel.x, y: scoutVel.y + Math.sin(rad) * 4, z: scoutVel.z }
          : { x: Math.cos(rad), y: Math.sin(rad), z: -0.25 };
      const hitNormal = { x: tmpBloodDir.x, y: tmpBloodDir.y * 0.4, z: tmpBloodDir.z };
      const alignedAngle = computeAlignedSlashAngleDeg(bladeTangent, hitNormal);
      const isNapeCrit = zone === 'nape';
      const depth = isNapeCrit ? 1.4 : 1.0 + kasirga.torque * 0.45;

      const res = applyJointHit(t.damage, zone, alignedAngle, {
        bladeTangent,
        hitNormal,
        isNapeCrit,
        depth,
      });

      emitBloodBurst(hitWorldPos, tmpBloodDir, res.bloodIntensity * (1 + kasirga.torque * 0.35));
      spawnBloodPuddle(
        hitWorldPos.x + tmpBloodDir.x * 1.4,
        hitWorldPos.z + tmpBloodDir.z * 1.4,
        0.95 * res.bloodIntensity
      );
      hitstopTimer = res.killed ? 0.085 : 0.052;
      camTrauma = Math.min(1, camTrauma + (res.killed ? 0.78 : 0.38));

      for (const expId of res.expiredWoundIds) {
        removeWoundMesh(t, expId);
      }

      if (res.killed) {
        // Staged defeat evaporation: attach glowing cross nape wound & dissolve smoothly
        attachTitanWound(t.rig, 'nape', alignedAngle, 1.35, {
          isNapeCrit: true,
          bladeTangent,
          hitNormal,
          depth: 1.45,
        });
        t.dissolving = true;
        t.dissolveProgress = 0;
        t.respawnTimer = 8.0;
        t.damage.hitReactTimer = 0;
        t.damage.hitFlashTimer = 0;
        t.damage.staggerTimer = 0;
        t.damage.poseMode = 'normal';
        kills += 1;
        grappleL = null;
        grappleR = null;
        shockRingPulse = 1.0;
        emitSteam(hitWorldPos, 24, 5.2, 3.8, 0xf2e4e4);
        setToast(`ENSE KRİTİK KESİM! Toplam: ${kills}`);
        return;
      }

      if (res.wound) {
        const attached = attachTitanWound(t.rig, zone, res.wound.angleDeg, res.wound.lengthScale, {
          isNapeCrit: res.wound.isNapeCrit,
          bladeTangent: res.wound.bladeTangent,
          hitNormal: res.wound.hitNormal,
          depth: res.wound.depth,
        });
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
      trailFilled = 0;
      bladeTrailMesh.visible = false;
      ribbonMat.opacity = 0;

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
      shockRingPulse = 0;
      kasirgaInputHeld = false;
      resetKasirgaState(kasirga);
      jetpackInputHeld = false;
      jetpackActive = false;
      attackState = createInitialAttackTitanState();
      scout.root.visible = true;
      hideAllShifterRigs();
      shifterAction = 'NONE';
      shifterActionTimer = 0;
      shifterCdE = 0;
      shifterCdQ = 0;
      shifterCdR = 0;
      shifterSkillLabel = 'Hazır';
      shifterHp = SHIFTER_ROSTER[activeShifterId].stats.maxHp;
      shifterMaxHp = SHIFTER_ROSTER[activeShifterId].stats.maxHp;
      shifterDefPct = SHIFTER_ROSTER[activeShifterId].stats.defensePct;
      armoredPlates = createArmoredPlateState();
      femaleCrystalTimer = 0;
      colossalSteamTimer = 0;
      chargeActiveTimer = 0;
      nukeGroup.visible = false;
      nukeProg = 0;
      for (const b of boulderPool) {
        b.active = false;
        b.mesh.visible = false;
      }
      for (const sh of armorShardPool) {
        sh.active = false;
        sh.mesh.visible = false;
      }
      lightningGroup.visible = false;
      craterMesh.visible = false;
      transformShockRing.visible = false;
      for (const d of debrisPool) {
        d.active = false;
        d.mesh.visible = false;
      }
      for (const a of punchArcPool) {
        a.active = false;
        a.mesh.visible = false;
      }
      for (const sp of crystalSpikePool) {
        sp.active = false;
        sp.mesh.visible = false;
      }
      for (const rr of roarRingPool) {
        rr.active = false;
        rr.mesh.visible = false;
      }
      pressureCone.visible = false;
      pressureConeProg = 0;
      currentFovDeg = 54;
      trailFilled = 0;
      ribbonMat.opacity = 0;
      grappleL = null;
      grappleR = null;
      for (const sp of sparkPool) {
        sp.active = false;
        sp.mesh.visible = false;
      }
      for (const dp of dustPool) {
        dp.active = false;
        dp.mesh.visible = false;
      }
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
        t.dissolving = false;
        t.dissolveProgress = 0;
        t.respawnTimer = 0;
        clearTitanWounds(t);
        resetTitanDamageState(t.damage);
        t.rig.root.visible = true;
        t.rig.root.scale.setScalar(1);
        t.rig.root.position.copy(t.spawnPos);
        t.rig.root.rotation.y = Math.PI;
      }
      applyPreset('play');
      setToast('Arena sıfırlandı — bıçaklar kında (X)');
    };

    actionsRef.current = {
      toggleBlades: () => startBladeToggle(false),
      jump: triggerJump,
      setJetpackHold: (holding: boolean) => {
        jetpackInputHeld = holding;
      },
      comboAttack: () => triggerPrimaryAction(),
      spinSlash: triggerSpinSlash,
      setKasirgaHold,
      cutLegJoint: demoLegJointCut,
      toggleGrapple,
      toggleTransform,
      titanSmash: triggerTitanSmashSkill,
      titanRoar: triggerTitanRoarSkill,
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
        if (code === 'KeyT') toggleTransform();
        else if (code === 'KeyJ' || code === 'KeyC') triggerPrimaryAction();
        else if (code === 'KeyE') {
          if (attackState.form === 'TITAN') triggerTitanSmashSkill();
          else toggleGrapple('right');
        } else if (code === 'KeyQ') {
          if (attackState.form === 'TITAN') triggerTitanRoarSkill();
          else toggleGrapple('left');
        } else if (code === 'KeyX' || code === 'Digit1') startBladeToggle(false);
        else if (code === 'Space') {
          jetpackInputHeld = true;
          if (attackState.form === 'HUMAN' && onGround) triggerJump();
        } else if (code === 'KeyF') setKasirgaHold(true);
        else if (code === 'KeyL') demoLegJointCut();
        else if (code === 'KeyR') resetArena();
      }
      keys.add(code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyF') setKasirgaHold(false);
      if (e.code === 'Space') jetpackInputHeld = false;
      keys.delete(e.code);
    };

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
        triggerPrimaryAction();
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      transitionActive = false;
      camDist = Math.max(2.0, Math.min(115.0, camDist + e.deltaY * 0.02));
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

      // Advance Attack Titan transformation / combat state machine
      const prevForm = attackState.form;
      const prevTransformPhase = attackState.transformPhase;
      const sprintingTitan = keys.has('ShiftLeft') || keys.has('ShiftRight');
      attackState = stepAttackTitan(attackState, { rawDt, sprinting: sprintingTitan });
      if (attackState.trauma > camTrauma) {
        camTrauma = attackState.trauma;
      }
      // Flicker jagged branching lightning dynamically while active
      if (lightningGroup.visible) {
        lightningGroup.rotation.y += rawDt * 22;
        const flick = 0.72 + Math.random() * 0.45;
        goldBoltMat.opacity = Math.min(0.95, flick * 0.9);
        coreBoltMat.opacity = Math.min(1.0, flick);
      }
      if (attackState.transformPhase !== prevTransformPhase) {
        if (attackState.transformPhase === 'HIT_STOP') {
          lightningGroup.position.copy(titanPlayerPos);
          lightningGroup.visible = true;
          emitBloodBurst(scoutPos.clone().add(new THREE.Vector3(0, 1.3, 0)), new THREE.Vector3(0, 1, 0), 0.85);
          emitHookSparks(scoutPos.clone().add(new THREE.Vector3(0, 1.35, 0)), 18);
          setToast(attackState.lastFeedback);
        } else if (attackState.transformPhase === 'LIGHTNING_STRIKE') {
          craterMesh.position.set(titanPlayerPos.x, 0.08, titanPlayerPos.z);
          craterMesh.visible = true;
          triggerShockRing(titanPlayerPos, 0xffd700);
          emitPressureCone(titanPlayerPos, 0xffe47c);
          emitRockDebris(titanPlayerPos, 28, 1.35);
          emitSteam(titanPlayerPos, 24, 5.2, 4.2, 0xfaf0d8);
          attackTitan.root.visible = true;
          setToast('SARI YILDIRIM! Savaş Titanı yükseliyor!');
        } else if (attackState.transformPhase === 'RISE_ROAR') {
          lightningGroup.visible = false;
          scout.root.visible = false;
          knockbackPureTitans(titanPlayerPos, TITAN_CONFIG.roarRadius, 18, 2.8);
          triggerShockRing(titanPlayerPos, 0xffd700);
          emitRoarSonicWaves(new THREE.Vector3(titanPlayerPos.x, 12.8, titanPlayerPos.z), titanPlayerYaw);
          emitPressureCone(titanPlayerPos, activeShifterId === 'colossal' ? 0xff9b3d : 0xffdd72);
          setToast(`${SHIFTER_ROSTER[activeShifterId].titanName.toUpperCase()} YÜKSELDİ — KÜKREME!`);
        }
      }
      // Execute EXACT keyframe impact juice (punch/slam/roar connect frame!)
      if (attackState.impactKeyframeReady) {
        tmpForward.set(-Math.sin(titanPlayerYaw), 0, -Math.cos(titanPlayerYaw));
        const sk = attackState.activeSkill;
        if (sk === 'PUNCH_1' || sk === 'PUNCH_2' || sk === 'PUNCH_3') {
          const step = sk === 'PUNCH_1' ? 1 : sk === 'PUNCH_2' ? 2 : 3;
          const hitCenter = titanPlayerPos.clone().addScaledVector(tmpForward, step === 3 ? 6.8 : 7.6);
          knockbackPureTitans(hitCenter, TITAN_CONFIG.punchReach[step - 1], TITAN_CONFIG.punchKnockback[step - 1], step === 3 ? 2.4 : 1.3);
          triggerShockRing(hitCenter, step === 3 ? 0xff9238 : 0xffdf8c);
          emitPunchArc(
            new THREE.Vector3(hitCenter.x, step === 3 ? 4.2 : 9.4, hitCenter.z),
            titanPlayerYaw,
            step === 1 ? -0.18 : step === 2 ? 0.92 : Math.PI * 0.5,
            step === 3 ? 0xff7b29 : 0xffe49e,
            step === 3 ? 1.45 : 1.05
          );
          if (step === 3) {
            emitPressureCone(hitCenter, 0xffb35c);
            emitRockDebris(hitCenter, 22, 1.15);
            emitDustPuff(hitCenter.x, hitCenter.z, 2.2);
          } else {
            emitRockDebris(hitCenter, 8, 0.65);
          }
          emitHookSparks(new THREE.Vector3(hitCenter.x, step === 3 ? 2.2 : 9.0, hitCenter.z), step === 3 ? 24 : 12);
          emitSteam(hitCenter, step === 3 ? 14 : 7, 2.4, 2.2, step === 3 ? 0xffead1 : 0xf4eee6);
        } else if (sk === 'HARDENED_SMASH') {
          const hitCenter = titanPlayerPos.clone().addScaledVector(tmpForward, 7.2);
          knockbackPureTitans(hitCenter, TITAN_CONFIG.smashAoeRadius, 44, 3.0);
          triggerShockRing(hitCenter, 0x3ed4ff);
          emitPressureCone(hitCenter, 0x6ce8ff);
          emitCrystalSpikes(titanPlayerPos, titanPlayerYaw);
          emitPunchArc(new THREE.Vector3(hitCenter.x, 4.6, hitCenter.z), titanPlayerYaw, Math.PI * 0.48, 0x5be2ff, 1.65);
          emitRockDebris(hitCenter, 26, 1.3);
          emitHookSparks(new THREE.Vector3(hitCenter.x, 2.8, hitCenter.z), 24);
          emitSteam(hitCenter, 18, 3.0, 2.8, 0xd8f6ff);
        } else if (sk === 'WAR_CRY') {
          knockbackPureTitans(titanPlayerPos, TITAN_CONFIG.roarRadius, 22, TITAN_CONFIG.roarStunSec);
          triggerShockRing(titanPlayerPos, 0xffd700);
          emitPressureCone(titanPlayerPos, 0xffe47c);
          emitRoarSonicWaves(new THREE.Vector3(titanPlayerPos.x, 12.6, titanPlayerPos.z), titanPlayerYaw);
          emitSteam(titanPlayerPos, 20, 4.0, 3.2, 0xfff3d8);
          emitDustPuff(titanPlayerPos.x, titanPlayerPos.z, 2.6);
        }
        camTrauma = Math.max(camTrauma, attackState.trauma);
      }
      if (attackState.ejectTriggered && prevForm === 'TITAN') {
        scoutPos.set(titanPlayerPos.x, activeShifterId === 'colossal' ? 42 : 11.5, titanPlayerPos.z);
        scoutVel.set(0, 9.5, 0);
        onGround = false;
        scout.root.visible = true;
        hideAllShifterRigs();
        nukeGroup.visible = false;
        colossalSteamTimer = 0;
        femaleCrystalTimer = 0;
        emitSteam(scoutPos, 18, 2.8, 2.4, 0xf5f5f5);
        setToast(attackState.lastFeedback);
      }

      const dt = (hitstopTimer > 0 ? rawDt * 0.14 : rawDt) * attackState.timeScale;
      flutterTime += dt * 3.8;
      titanAnimTime += rawDt;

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

      // Space-hold Gas Tank Jetpack (HUMAN mode only)
      if (attackState.form === 'HUMAN') {
        const jp = computeJetpackStep({
          gas,
          holdingSpace: jetpackInputHeld,
          onGround,
          currentVy: scoutVel.y,
          gravity: GRAVITY,
          dt,
        });
        jetpackActive = jp.active;
        if (jp.active) {
          scoutVel.y = jp.nextVy;
          gas = jp.nextGas;
          onGround = false;
          steamEmitTimer += dt;
          if (steamEmitTimer > 0.045) {
            steamEmitTimer = 0;
            emitSteam(scoutPos.clone().add(new THREE.Vector3(0, 0.35, 0)), 2, 0.55, 0.85, 0xeef7fa);
          }
        }
      } else {
        jetpackActive = false;
      }

      if (!onGround && attackState.form === 'HUMAN') {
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
      const hitArenaWall = Math.abs(scoutPos.x) >= 72 || Math.abs(scoutPos.z) >= 72;
      scoutPos.x = Math.max(-72, Math.min(72, scoutPos.x));
      scoutPos.z = Math.max(-72, Math.min(72, scoutPos.z));

      // Advance hold-to-accelerate Kasırga Bitirici state machine (no cooldown!)
      const kRes = updateKasirgaState(kasirga, {
        isHolding: kasirgaInputHeld,
        dt,
        gas,
        hitObstacle: hitArenaWall,
      });
      if (kRes.gasConsumed > 0) {
        gas = Math.max(0, gas - kRes.gasConsumed);
      }
      if (kRes.cancelled && !kasirgaPrevToastCancel) {
        kasirgaPrevToastCancel = true;
        setToast(
          kRes.cancelReason === 'gas_empty'
            ? 'Gaz tükendi — Kasırga güvenli çıkış!'
            : 'Engel çarpışması — Kasırga iptal!'
        );
      }
      if (kasirga.isHolding) {
        tmpForward.set(-Math.sin(scoutYaw), 0, -Math.cos(scoutYaw));
        scoutVel.addScaledVector(tmpForward, kasirga.linearAccelBonus * 0.42 * dt);
        if (kasirga.overdriveActive && onGround) {
          scoutVel.y = 4.6;
          onGround = false;
        }
        steamEmitTimer += dt;
        if (steamEmitTimer > (kasirga.overdriveActive ? 0.045 : 0.075)) {
          steamEmitTimer = 0;
          emitSteam(
            scoutPos,
            kasirga.overdriveActive ? 3 : 2,
            0.55 + kasirga.torque * 0.4,
            0.72 + kasirga.torque * 0.55,
            kasirga.overdriveActive ? 0xcff8ff : 0xeef6f9
          );
        }
      }
      if (kasirga.shockPulse) {
        shockRingPulse = 1.0;
        camTrauma = Math.min(1, camTrauma + 0.28);
      } else {
        shockRingPulse = Math.max(0, shockRingPulse - rawDt * 2.1);
      }
      if (kasirga.phase !== 'IDLE') {
        const degDelta = (kasirga.angularSpeedDegSec * Math.PI) / 180;
        spinRoll += degDelta * dt;
        spinYaw += degDelta * 0.85 * dt;
      }

      if (scoutPos.y <= 0) {
        if (!onGround && fallSpeedPeak < -5.5) {
          landTimer = LAND_DURATION;
          emitSteam(scoutPos, 4, 0.7, 0.65);
          emitDustPuff(scoutPos.x, scoutPos.z, 0.9);
        }
        scoutPos.y = 0;
        scoutVel.y = 0;
        onGround = true;
        fallSpeedPeak = 0;
      }

      if (landTimer > 0) landTimer = Math.max(0, landTimer - dt);

      const horizSpeed = Math.hypot(scoutVel.x, scoutVel.z);
      // Low-altitude ground dust interaction when moving fast
      if (scoutPos.y < 2.2 && horizSpeed > 7.2) {
        dustEmitTimer += dt;
        if (dustEmitTimer > 0.085) {
          dustEmitTimer = 0;
          emitDustPuff(scoutPos.x, scoutPos.z, Math.min(1.4, horizSpeed / 18));
        }
      }

      if (horizSpeed > 0.6 && comboState.activeStep === 0 && kasirga.phase === 'IDLE') {
        const desiredYaw = Math.atan2(-scoutVel.x, -scoutVel.z);
        let diff = ((desiredYaw - scoutYaw + Math.PI) % (Math.PI * 2));
        if (diff < 0) diff += Math.PI * 2;
        diff -= Math.PI;
        scoutYaw += diff * (1 - Math.exp(-12 * dt));
      }

      // Scout animation state selection
      let animState: ScoutAnimState = 'IDLE';
      if (attackState.transformPhase === 'BITE_HAND' || attackState.transformPhase === 'HIT_STOP') animState = 'BITE_HAND';
      else if (kasirga.isHolding) animState = 'SPIN_SLASH';
      else if (comboState.activeStep === 1) animState = 'COMBO_1';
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

      const grappleLeanX = grappleL && !grappleR ? -0.85 : grappleR && !grappleL ? 0.85 : 0;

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
        kasirgaTorque: kasirga.torque,
        kasirgaPhase: kasirga.phase,
        helixDensity: kasirga.helixDensity,
        ribbonThickness: kasirga.ribbonThickness,
        shockPulse: shockRingPulse,
        grappleLeanX,
      });

      // Update dynamic Blade Arc Trail Ribbon from right blade world transform
      const showRibbon =
        bladesDrawn && (comboState.activeStep !== 0 || kasirga.phase !== 'IDLE');
      if (showRibbon) {
        scout.r_blade.getWorldPosition(tmpBladeRoot);
        tmpBladeDir.set(0, 0, -0.82 * Math.min(1.8, kasirga.ribbonThickness)).applyQuaternion(
          scout.r_blade.getWorldQuaternion(new THREE.Quaternion())
        );
        tmpBladeTip.copy(tmpBladeRoot).add(tmpBladeDir);
        // Guard against teleports / large frame jumps so no streak stretches across the arena
        if (trailFilled > 0 && trailRoots[0].distanceTo(tmpBladeRoot) > 3.5) {
          trailFilled = 0;
        }
        if (trailFilled === 0) {
          for (let i = 0; i < RIBBON_SAMPLES; i++) {
            trailRoots[i].copy(tmpBladeRoot);
            trailTips[i].copy(tmpBladeTip);
          }
          trailFilled = 1;
        } else {
          for (let i = RIBBON_SAMPLES - 1; i > 0; i--) {
            trailRoots[i].copy(trailRoots[i - 1]);
            trailTips[i].copy(trailTips[i - 1]);
          }
          trailRoots[0].copy(tmpBladeRoot);
          trailTips[0].copy(tmpBladeTip);
          trailFilled = Math.min(RIBBON_SAMPLES, trailFilled + 1);
        }
        const rAttr = ribbonGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < RIBBON_SAMPLES; i++) {
          const idx = Math.min(i, Math.max(0, trailFilled - 1));
          rAttr.setXYZ(i * 2, trailRoots[idx].x, trailRoots[idx].y, trailRoots[idx].z);
          rAttr.setXYZ(i * 2 + 1, trailTips[idx].x, trailTips[idx].y, trailTips[idx].z);
        }
        rAttr.needsUpdate = true;
        ribbonMat.color.setHex(kasirga.overdriveActive ? 0xf5b942 : 0x3ecbe8);
        ribbonMat.opacity = Math.min(0.54, 0.24 + kasirga.torque * 0.30);
        bladeTrailMesh.visible = true;
      } else {
        trailFilled = 0;
        ribbonMat.opacity = Math.max(0, ribbonMat.opacity - dt * 6);
        bladeTrailMesh.visible = ribbonMat.opacity > 0.02;
      }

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
        if (t.dissolving) {
          t.dissolveProgress = Math.min(1, t.dissolveProgress + dt * 0.72);
          t.rig.root.scale.setScalar(Math.max(0.18, 1 - t.dissolveProgress * 0.16));
          updateTitanAnimation(
            t.rig,
            t.bobTime,
            false,
            dt,
            t.damage.poseMode,
            t.damage.hitFlashTimer,
            t.damage.hitReactTimer,
            t.damage.lastHitDirX,
            t.damage.lastHitDirY,
            t.dissolveProgress
          );
          if (Math.random() < 0.35) {
            emitSteam(t.pos.clone().add(new THREE.Vector3(0, t.rig.heightM * 0.45, 0)), 1, 2.2, 2.0, 0xf2e4e4);
          }
          if (t.dissolveProgress >= 1) {
            t.dissolving = false;
            t.alive = false;
            t.rig.root.visible = false;
            t.rig.root.scale.setScalar(1);
            clearTitanWounds(t);
            resetTitanDamageState(t.damage);
          }
          continue;
        }

        if (!t.alive) {
          t.respawnTimer -= dt;
          if (t.respawnTimer <= 0) {
            t.alive = true;
            t.dissolving = false;
            t.dissolveProgress = 0;
            t.pos.copy(t.spawnPos);
            clearTitanWounds(t);
            resetTitanDamageState(t.damage);
            t.rig.root.scale.setScalar(1);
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
          const scale = Math.max(0.22, 1 - frac * 0.62);
          wm.mesh.scale.set(scale, Math.max(0.18, 1 - frac * 0.72), 1);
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
        updateTitanAnimation(
          t.rig,
          t.bobTime,
          walking,
          dt,
          t.damage.poseMode,
          t.damage.hitFlashTimer,
          t.damage.hitReactTimer,
          t.damage.lastHitDirX,
          t.damage.lastHitDirY,
          0
        );
      }

      // Update steam puffs (with subtle turbulence drift)
      for (const p of steamPuffs) {
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        p.vel.x += Math.sin(flutterTime * 2.1 + p.life * 8) * dt * 2.2;
        p.mesh.position.addScaledVector(p.vel, dt);
        const frac = p.life / p.maxLife;
        p.mesh.scale.addScalar(dt * (1.4 + kasirga.torque * 1.2));
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - frac) * 0.56;
      }

      // Update hook anchor sparks
      for (const sp of sparkPool) {
        if (!sp.active) continue;
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sp.active = false;
          sp.mesh.visible = false;
          continue;
        }
        sp.vel.y -= 24 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.mesh.lookAt(sp.mesh.position.x + sp.vel.x, sp.mesh.position.y + sp.vel.y, sp.mesh.position.z + sp.vel.z);
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - sp.life / sp.maxLife) * 0.98;
      }

      // Update low-altitude dust puffs
      for (const dp of dustPool) {
        if (!dp.active) continue;
        dp.life += dt;
        if (dp.life >= dp.maxLife) {
          dp.active = false;
          dp.mesh.visible = false;
          continue;
        }
        dp.mesh.position.addScaledVector(dp.vel, dt);
        dp.mesh.scale.addScalar(dt * 1.2);
        (dp.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - dp.life / dp.maxLife) * 0.42;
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

      // Update playable Eren Attack Titan movement, animation & transformation VFX pools
      if (attackState.form === 'TRANSFORMING' || attackState.form === 'TITAN') {
        let titanMoveSpeed = 0;
        if (attackState.form === 'TITAN') {
          const tSpd = sprintingTitan ? TITAN_CONFIG.sprintSpeed : TITAN_CONFIG.walkSpeed;
          if (attackState.activeSkill === 'HARDENED_SMASH') {
            tmpForward.set(-Math.sin(titanPlayerYaw), 0, -Math.cos(titanPlayerYaw));
            titanPlayerPos.addScaledVector(tmpForward, TITAN_CONFIG.smashDashSpeed * rawDt);
            titanMoveSpeed = TITAN_CONFIG.smashDashSpeed;
            knockbackPureTitans(titanPlayerPos, 8.5, 28, 2.2);
          } else if (hasInput) {
            titanPlayerPos.addScaledVector(tmpMove, tSpd * rawDt);
            titanMoveSpeed = tSpd;
            const desiredY = Math.atan2(-tmpMove.x, -tmpMove.z);
            let dy = (desiredY - titanPlayerYaw + Math.PI) % (Math.PI * 2);
            if (dy < 0) dy += Math.PI * 2;
            titanPlayerYaw += (dy - Math.PI) * (1 - Math.exp(-8 * rawDt));
            if (sprintingTitan) {
              knockbackPureTitans(titanPlayerPos, TITAN_CONFIG.trampleRadius, 16, 1.4);
              camTrauma = Math.max(camTrauma, 0.16);
            }
          }
          titanPlayerPos.x = Math.max(-68, Math.min(68, titanPlayerPos.x));
          titanPlayerPos.z = Math.max(-68, Math.min(68, titanPlayerPos.z));
          scoutPos.copy(titanPlayerPos);
        }
        // Continuous anime-style hot Titan steam rising from nape & shoulders
        titanSteamTimer += rawDt;
        if (titanSteamTimer > 0.14) {
          titanSteamTimer = 0;
          emitSteam(
            new THREE.Vector3(
              titanPlayerPos.x + (Math.random() - 0.5) * 3.4,
              11.5 + Math.random() * 2.2,
              titanPlayerPos.z + (Math.random() - 0.5) * 2.8
            ),
            2,
            1.6,
            2.4,
            0xf6efe6
          );
        }
        // Heavy Titan footstep dust puffs + micro camera shake during walk/sprint
        if (titanMoveSpeed > 2 && attackState.activeSkill === 'NONE') {
          titanStepTimer += rawDt;
          const stepInterval = sprintingTitan ? 0.34 : 0.54;
          if (titanStepTimer >= stepInterval) {
            titanStepTimer = 0;
            emitDustPuff(titanPlayerPos.x, titanPlayerPos.z, sprintingTitan ? 1.85 : 1.15);
            camTrauma = Math.max(camTrauma, sprintingTitan ? 0.24 : 0.12);
          }
        }
        attackTitan.root.position.copy(titanPlayerPos);
        attackTitan.root.rotation.y = titanPlayerYaw;
        attackTitan.root.scale.setScalar(Math.max(0.08, attackState.titanScale));
        updateAttackTitanAnimation(attackTitan, {
          time: titanAnimTime,
          speed: titanMoveSpeed,
          sprinting: sprintingTitan,
          skill: attackState.transformPhase === 'RISE_ROAR' ? 'ROAR' : attackState.activeSkill,
          skillProgress: attackState.skillProgress,
          hardeningGlow: attackState.hardeningGlow,
          dt: rawDt,
        });
      }

      if (transformShockProg > 0) {
        transformShockProg += rawDt * 1.65;
        if (transformShockProg >= 1) {
          transformShockProg = 0;
          transformShockRing.visible = false;
        } else {
          transformShockRing.scale.setScalar(1 + transformShockProg * 16);
          transformShockMat.opacity = (1 - transformShockProg) * 0.88;
        }
      }

      // Advance vertical air-pressure cone flare
      if (pressureConeProg > 0) {
        pressureConeProg += rawDt * 2.15;
        if (pressureConeProg >= 1) {
          pressureConeProg = 0;
          pressureCone.visible = false;
        } else {
          const e = 1 - Math.pow(1 - pressureConeProg, 3);
          pressureCone.scale.set(0.45 + e * 1.85, 0.52 + e * 1.15, 0.45 + e * 1.85);
          pressureConeMat.opacity = (1 - pressureConeProg) * 0.28;
        }
      }

      // Advance punch slash crescent arcs
      for (const a of punchArcPool) {
        if (!a.active) continue;
        a.life += rawDt;
        if (a.life >= a.maxLife) {
          a.active = false;
          a.mesh.visible = false;
          continue;
        }
        const u = a.life / a.maxLife;
        a.mesh.scale.setScalar(0.75 + u * 1.55);
        a.mat.opacity = (1 - u) * 0.92;
      }

      // Advance erupting ice-blue ground crystal spikes (Hardened Smash)
      for (const sp of crystalSpikePool) {
        if (!sp.active) continue;
        sp.life += rawDt;
        if (sp.life >= sp.maxLife) {
          sp.active = false;
          sp.mesh.visible = false;
          continue;
        }
        const rise = Math.min(1, sp.life / 0.14);
        const sink = sp.life > sp.maxLife - 0.55 ? (sp.life - (sp.maxLife - 0.55)) / 0.55 : 0;
        const h = sp.targetH * (rise * rise * (3 - 2 * rise)) * (1 - sink);
        sp.mesh.scale.y = Math.max(0.05, h);
        sp.mesh.position.y = sp.basePos.y + h * 2.1;
      }

      // Advance concentric roar sonic rings
      for (const rr of roarRingPool) {
        if (!rr.active) continue;
        rr.life += rawDt;
        if (rr.life < 0) continue;
        if (rr.life >= rr.maxLife) {
          rr.active = false;
          rr.mesh.visible = false;
          continue;
        }
        const u = rr.life / rr.maxLife;
        rr.mesh.visible = true;
        rr.mesh.scale.setScalar(0.8 + u * 11.5);
        rr.mat.opacity = (1 - u) * 0.85;
      }

      for (const d of debrisPool) {
        if (!d.active) continue;
        d.life += rawDt;
        if (d.life >= d.maxLife) {
          d.active = false;
          d.mesh.visible = false;
          continue;
        }
        d.vel.y -= 28 * rawDt;
        d.mesh.position.addScaledVector(d.vel, rawDt);
        d.mesh.rotation.x += rawDt * 3.5;
        d.mesh.rotation.y += rawDt * 2.8;
        if (d.mesh.position.y < 0.2) {
          d.mesh.position.y = 0.2;
          d.vel.y *= -0.25;
          d.vel.x *= 0.65;
          d.vel.z *= 0.65;
        }
      }

      // Camera target & smooth transitions + dynamic FOV (Kasırga / Transformation / Titan)
      if (attackState.form === 'TRANSFORMING') {
        if (attackState.transformPhase === 'BITE_HAND' || attackState.transformPhase === 'HIT_STOP') {
          camTargetGoal.set(scoutPos.x, scoutPos.y + 1.45, scoutPos.z);
        } else {
          // Dramatic low-angle hero shot looking up at rising roaring Attack Titan
          camTargetGoal.set(titanPlayerPos.x, 8.8, titanPlayerPos.z);
          targetCamDist = 23.0;
          camDist = THREE.MathUtils.lerp(camDist, 23.0, 1 - Math.exp(-5 * rawDt));
          camPitch = THREE.MathUtils.lerp(camPitch, 0.16, 1 - Math.exp(-5 * rawDt));
        }
      } else if (attackState.form === 'TITAN') {
        camTargetGoal.set(titanPlayerPos.x, 10.6, titanPlayerPos.z);
        if (camDist < 14) {
          camDist = THREE.MathUtils.lerp(camDist, 22.0, 1 - Math.exp(-6 * rawDt));
        }
      } else if (activePreset === 'titan') {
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

      const desiredFov =
        attackState.form !== 'HUMAN'
          ? attackState.cameraFovTarget
          : kasirga.phase !== 'IDLE'
            ? kasirga.targetFovDeg
            : activePreset === 'play'
              ? Math.min(72, 54 + horizSpeed * 0.65)
              : 54;
      currentFovDeg = THREE.MathUtils.lerp(currentFovDeg, desiredFov, 1 - Math.exp(-7 * rawDt));
      if (Math.abs(camera.fov - currentFovDeg) > 0.05) {
        camera.fov = currentFovDeg;
        camera.updateProjectionMatrix();
      }

      camTargetCur.lerp(camTargetGoal, 1 - Math.exp(-8 * rawDt));
      if (transitionActive) {
        const k = 1 - Math.exp(-6 * rawDt);
        let dyaw = ((targetCamYaw - camYaw + Math.PI) % (Math.PI * 2));
        if (dyaw < 0) dyaw += Math.PI * 2;
        dyaw -= Math.PI;
        camYaw += dyaw * k;
        camPitch = THREE.MathUtils.lerp(camPitch, targetCamPitch, k);
        camDist = THREE.MathUtils.lerp(camDist, targetCamDist, k);
      }

      const cosP = Math.cos(camPitch);
      const shakeAmt = camTrauma * camTrauma * (attackState.form === 'HUMAN' ? 0.24 : 0.72);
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
      if (hudEmitTimer >= 0.06 || comboTick.startedStep !== null || comboTick.finishedStep !== 0 || kasirga.shockPulse) {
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
          kasirgaPhase: kasirga.phase,
          kasirgaTorque: kasirga.torque,
          kasirgaHoldTime: kasirga.holdTime,
          speedLineIntensity: kasirga.speedLineIntensity,
          fovDeg: currentFovDeg,
          toast: toastText,
          jetpackActive,
          form: attackState.form,
          transformPhase: attackState.transformPhase,
          flashAlpha: attackState.flashAlpha,
          titanStamina: attackState.stamina,
          titanSkill: attackState.activeSkill,
          titanComboStep: attackState.comboStep,
          titanSmashCd: attackState.smashCooldown,
          titanRoarCd: attackState.roarCooldown,
          titanHardened: attackState.hardeningGlow > 0.08,
          impactFlashHex: attackState.impactFlashHex,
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
          data-kasirga-phase={hud.kasirgaPhase}
          data-kasirga-torque={hud.kasirgaTorque.toFixed(2)}
          data-fov={hud.fovDeg.toFixed(1)}
          data-form={hud.form}
          data-transform-phase={hud.transformPhase}
          data-titan-stamina={Math.round(hud.titanStamina)}
          data-hardened={hud.titanHardened ? '1' : '0'}
          data-jetpack={hud.jetpackActive ? '1' : '0'}
          className="relative rounded-xl overflow-hidden border border-[#242E38] bg-[#9eb1bf] h-[500px] sm:h-[520px] lg:h-[calc(100vh-158px)] lg:min-h-[480px] lg:max-h-[620px] select-none"
        >
          {/* Isolated WebGL mount */}
          <div ref={mountRef} className="w-full h-full" aria-label="Etkileşimli 3D AoT test arenası" />

          {/* Golden-white Attack Titan transformation full-screen flash overlay */}
          {hud.flashAlpha > 0.02 && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(circle at 50% 45%, rgba(255,255,255,0.72) 0%, ${hud.impactFlashHex}88 42%, ${hud.impactFlashHex}18 100%)`,
                opacity: Math.min(0.42, hud.flashAlpha * 0.48),
              }}
              aria-hidden="true"
            />
          )}

          {/* Lightweight SVG radial speed-lines overlay (zero WebGL post-processing overhead) */}
          {hud.speedLineIntensity > 0.04 && (
            <svg
              className="pointer-events-none absolute inset-0 w-full h-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              style={{ opacity: Math.min(0.85, hud.speedLineIntensity * 0.9) }}
              aria-hidden="true"
            >
              {Array.from({ length: 24 }).map((_, i) => {
                const a = (i / 24) * Math.PI * 2;
                const inner = 34 - hud.speedLineIntensity * 9 + (i % 3) * 4;
                const outer = 62;
                return (
                  <line
                    key={i}
                    x1={50 + Math.cos(a) * inner}
                    y1={50 + Math.sin(a) * inner}
                    x2={50 + Math.cos(a) * outer}
                    y2={50 + Math.sin(a) * outer}
                    stroke={hud.kasirgaPhase === 'OVERDRIVE' ? '#ffe8a8' : '#d6f7ff'}
                    strokeWidth={0.28 + hud.speedLineIntensity * 0.35}
                    strokeOpacity={0.35 + (i % 2) * 0.35}
                  />
                );
              })}
            </svg>
          )}

          {/* Minimal top-left HUD matching Godot hud.gd (NO backdrop-blur over WebGL) */}
          <div className="pointer-events-none absolute top-3.5 left-3.5 rounded-lg bg-[#0E1216]/82 border border-[#25303B] px-3.5 py-2.5 text-[12px] leading-snug text-[#EAF0F5] min-w-[235px]">
            <div className="flex items-center justify-between gap-4 pb-1 mb-1 border-b border-[#25303B]">
              <span className="text-[#9CB0C4]">Form:</span>
              <span
                className={`font-mono font-bold ${
                  hud.form === 'TITAN'
                    ? 'text-[#63FF84]'
                    : hud.form === 'TRANSFORMING'
                      ? 'text-[#FFE26A]'
                      : hud.jetpackActive
                        ? 'text-[#7BE6FF]'
                        : 'text-[#F6FAFD]'
                }`}
              >
                {hud.form === 'TITAN'
                  ? 'SAVAŞ TİTANI (15m)'
                  : hud.form === 'TRANSFORMING'
                    ? `DÖNÜŞÜM: ${hud.transformPhase}`
                    : hud.jetpackActive
                      ? 'İZCİ · JETPACK'
                      : 'İZCİ (T: Titan)'}
              </span>
            </div>

            {hud.form === 'TITAN' ? (
              <>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#9CB0C4]">Yetenek:</span>
                  <span className="font-mono font-semibold text-[#FFE291]">
                    {getSkillLabel(hud.titanSkill)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 mt-0.5">
                  <span className="text-[#9CB0C4]">Sertleşme (E):</span>
                  <span className="font-mono tabular-nums text-[#7BE6FF]">
                    {hud.titanSmashCd > 0 ? `${hud.titanSmashCd.toFixed(1)}s` : 'HAZIR'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 mt-0.5">
                  <span className="text-[#9CB0C4]">Kükreme (Q):</span>
                  <span className="font-mono tabular-nums text-[#FFD76A]">
                    {hud.titanRoarCd > 0 ? `${hud.titanRoarCd.toFixed(1)}s` : 'HAZIR'}
                  </span>
                </div>
                <div className="mt-2">
                  <div className="flex items-center justify-between text-[11px] text-[#9CB0C4] mb-1">
                    <span>Titan Enerjisi</span>
                    <span className="tabular-nums">{Math.round(hud.titanStamina)}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#24303B] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#52F27C] transition-all duration-100"
                      style={{ width: `${Math.round(hud.titanStamina)}%` }}
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#9CB0C4]">Durum:</span>
                  <span className="font-mono font-semibold text-[#F6FAFD]">{STATE_LABELS[hud.state]}</span>
                </div>
                <div className="flex items-center justify-between gap-4 mt-0.5">
                  <span className="text-[#9CB0C4]">Hız / FOV:</span>
                  <span className="font-mono tabular-nums">
                    {hud.speed.toFixed(1)} m/s · {hud.fovDeg.toFixed(0)}°
                  </span>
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
                  <span className="text-[#9CB0C4]">Kesilen / Kesik:</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {hud.kills} · {hud.activeWounds}/{TITAN_MAX_WOUNDS}
                  </span>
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
                <div className="mt-2">
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-[#9CB0C4]">Kasırga Torku</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        hud.kasirgaPhase === 'OVERDRIVE'
                          ? 'text-[#FFE291]'
                          : hud.kasirgaPhase !== 'IDLE'
                            ? 'text-[#7BE6FF]'
                            : 'text-[#8C9FB1]'
                      }`}
                    >
                      {KASIRGA_PHASE_LABELS_TR[hud.kasirgaPhase]} {Math.round(hud.kasirgaTorque * 100)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#24303B] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-75 ${
                        hud.kasirgaPhase === 'OVERDRIVE' ? 'bg-[#F5C55C]' : 'bg-[#5AD6F5]'
                      }`}
                      style={{ width: `${Math.round(hud.kasirgaTorque * 100)}%` }}
                    />
                  </div>
                </div>
              </>
            )}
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
                  onClick={() => actionsRef.current?.toggleTransform()}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    hud.form === 'TITAN'
                      ? 'bg-[#48E06C] text-[#06180B] hover:bg-[#66F588]'
                      : 'bg-[#57410B] text-[#FFE885] border border-[#FFD700]/55 hover:bg-[#6E530F]'
                  }`}
                >
                  {hud.form === 'TITAN' ? 'T Formdan Çık' : 'T Savaş Titanı'}
                </button>

                {hud.form === 'TITAN' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => actionsRef.current?.comboAttack()}
                      className="px-2.5 py-1.5 rounded-md bg-[#2A333E] hover:bg-[#384452] text-[11px] font-semibold text-[#F6FAFD] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Sol Tık · 3&apos;lü Yumruk
                    </button>
                    <button
                      type="button"
                      onClick={() => actionsRef.current?.titanSmash()}
                      className="px-2.5 py-1.5 rounded-md bg-[#12374A] hover:bg-[#194E69] border border-[#5AD6F5]/50 text-[11px] font-semibold text-[#D6F7FF] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      E Sertleşme Yumruğu
                    </button>
                    <button
                      type="button"
                      onClick={() => actionsRef.current?.titanRoar()}
                      className="px-2.5 py-1.5 rounded-md bg-[#4A320C] hover:bg-[#634310] border border-[#FFD76A]/50 text-[11px] font-semibold text-[#FFF0C2] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Q Savaş Kükremesi
                    </button>
                  </>
                ) : (
                  <>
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
                      onPointerDown={() => {
                        actionsRef.current?.setJetpackHold(true);
                        actionsRef.current?.jump();
                      }}
                      onPointerUp={() => actionsRef.current?.setJetpackHold(false)}
                      onPointerLeave={() => actionsRef.current?.setJetpackHold(false)}
                      onPointerCancel={() => actionsRef.current?.setJetpackHold(false)}
                      className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                        hud.jetpackActive
                          ? 'bg-[#5AD6F5] text-[#06181F] font-semibold'
                          : 'bg-[#1B242E] hover:bg-[#273442] text-[#DCE5EE]'
                      }`}
                    >
                      Space · Jetpack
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
                      onPointerDown={() => actionsRef.current?.setKasirgaHold(true)}
                      onPointerUp={() => actionsRef.current?.setKasirgaHold(false)}
                      onPointerLeave={() => actionsRef.current?.setKasirgaHold(false)}
                      onPointerCancel={() => actionsRef.current?.setKasirgaHold(false)}
                      className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        hud.kasirgaPhase === 'OVERDRIVE'
                          ? 'bg-[#F5C55C] text-[#1A1304]'
                          : hud.kasirgaPhase !== 'IDLE'
                            ? 'bg-[#5AD6F5] text-[#06181F]'
                            : 'bg-[#1B242E] hover:bg-[#273442] text-[#DCE5EE]'
                      }`}
                    >
                      F · Kasırga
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
                  </>
                )}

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
            <strong className="text-[#D4DEE8]">Space Basılı</strong> gaz jetpack ·{' '}
            <strong className="text-[#D4DEE8]">T</strong> Savaş Titanı dönüşümü ·{' '}
            <strong className="text-[#D4DEE8]">Sol Tık / J</strong> kombo / yumruk ·{' '}
            <strong className="text-[#D4DEE8]">E</strong> sertleşme / kanca ·{' '}
            <strong className="text-[#D4DEE8]">Q</strong> kükreme / kanca ·{' '}
            <strong className="text-[#D4DEE8]">F</strong> kasırga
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
