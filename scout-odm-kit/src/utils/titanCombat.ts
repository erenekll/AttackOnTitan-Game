export type TitanJointZone =
  | 'nape'
  | 'l_knee'
  | 'r_knee'
  | 'l_ankle'
  | 'r_ankle'
  | 'l_shoulder'
  | 'r_shoulder'
  | 'l_elbow'
  | 'r_elbow'
  | 'head'
  | 'torso';

export type TitanPoseMode =
  | 'normal'
  | 'kneel_left'
  | 'kneel_right'
  | 'stagger_fall'
  | 'arm_recoil_l'
  | 'arm_recoil_r'
  | 'blind';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface TitanWoundRecord {
  id: number;
  zone: TitanJointZone;
  life: number;
  maxLife: number;
  angleDeg: number;
  lengthScale: number;
  /** World-space direction of blade travel at impact (for tangent-aligned decal). */
  bladeTangent?: Vec3Like;
  /** Outward surface normal at impact point. */
  hitNormal?: Vec3Like;
  /** True for critical nape cross/spiral wound masks. */
  isNapeCrit?: boolean;
  /** Visual depth relief multiplier (0.6..1.6). */
  depth?: number;
}

export interface TitanDamageState {
  poseMode: TitanPoseMode;
  staggerTimer: number;
  maxStaggerTimer: number;
  leftLegDamaged: boolean;
  rightLegDamaged: boolean;
  leftArmDamaged: boolean;
  rightArmDamaged: boolean;
  lastHitZone: TitanJointZone | null;
  lastHitDirX: number;
  lastHitDirY: number;
  hitReactTimer: number;
  hitFlashTimer: number;
  nextWoundId: number;
  wounds: TitanWoundRecord[];
}

export interface TitanHitOutcome {
  killed: boolean;
  zone: TitanJointZone;
  newPose: TitanPoseMode;
  labelTr: string;
  bloodIntensity: number;
  wound: TitanWoundRecord | null;
  expiredWoundIds: number[];
}

export const TITAN_WOUND_MAX_LIFE = 18.0;
export const TITAN_MAX_WOUNDS = 28;

export const JOINT_LABELS_TR: Record<TitanJointZone, string> = {
  nape: 'ENSE KESİLDİ',
  l_knee: 'Sol Diz Eklemi',
  r_knee: 'Sağ Diz Eklemi',
  l_ankle: 'Sol Aşil Tendonu',
  r_ankle: 'Sağ Aşil Tendonu',
  l_shoulder: 'Sol Omuz Eklemi',
  r_shoulder: 'Sağ Omuz Eklemi',
  l_elbow: 'Sol Dirsek Eklemi',
  r_elbow: 'Sağ Dirsek Eklemi',
  head: 'Gözler / Yüz',
  torso: 'Gövde Yarası',
};

export function createTitanDamageState(): TitanDamageState {
  return {
    poseMode: 'normal',
    staggerTimer: 0,
    maxStaggerTimer: 0,
    leftLegDamaged: false,
    rightLegDamaged: false,
    leftArmDamaged: false,
    rightArmDamaged: false,
    lastHitZone: null,
    lastHitDirX: 0,
    lastHitDirY: 0,
    hitReactTimer: 0,
    hitFlashTimer: 0,
    nextWoundId: 1,
    wounds: [],
  };
}

export function resetTitanDamageState(state: TitanDamageState): void {
  state.poseMode = 'normal';
  state.staggerTimer = 0;
  state.maxStaggerTimer = 0;
  state.leftLegDamaged = false;
  state.rightLegDamaged = false;
  state.leftArmDamaged = false;
  state.rightArmDamaged = false;
  state.lastHitZone = null;
  state.lastHitDirX = 0;
  state.lastHitDirY = 0;
  state.hitReactTimer = 0;
  state.hitFlashTimer = 0;
  state.wounds = [];
}

function isLegZone(zone: TitanJointZone): boolean {
  return zone === 'l_knee' || zone === 'r_knee' || zone === 'l_ankle' || zone === 'r_ankle';
}

function isKneelingOrFallen(pose: TitanPoseMode): boolean {
  return pose === 'kneel_left' || pose === 'kneel_right' || pose === 'stagger_fall';
}

export interface JointHitOptions {
  bladeTangent?: Vec3Like;
  hitNormal?: Vec3Like;
  depth?: number;
  isNapeCrit?: boolean;
}

export function applyJointHit(
  state: TitanDamageState,
  zone: TitanJointZone,
  slashAngleDeg = -28,
  opts?: JointHitOptions
): TitanHitOutcome {
  state.lastHitZone = zone;
  state.hitFlashTimer = 0.24;
  state.hitReactTimer = zone === 'nape' ? 0.55 : 0.36;
  const tx = opts?.bladeTangent?.x ?? Math.cos((slashAngleDeg * Math.PI) / 180);
  const ty = opts?.bladeTangent?.y ?? Math.sin((slashAngleDeg * Math.PI) / 180);
  state.lastHitDirX = tx;
  state.lastHitDirY = ty;

  if (zone === 'nape') {
    return {
      killed: true,
      zone,
      newPose: state.poseMode,
      labelTr: JOINT_LABELS_TR.nape,
      bloodIntensity: 1.65,
      wound: null,
      expiredWoundIds: [],
    };
  }

  let newPose: TitanPoseMode = state.poseMode;
  let duration = 0;
  let bloodIntensity = 1.0;

  if (zone === 'l_knee' || zone === 'l_ankle') {
    state.leftLegDamaged = true;
    newPose = state.rightLegDamaged ? 'stagger_fall' : 'kneel_left';
    duration = state.rightLegDamaged ? 6.8 : 5.4;
    bloodIntensity = 1.25;
  } else if (zone === 'r_knee' || zone === 'r_ankle') {
    state.rightLegDamaged = true;
    newPose = state.leftLegDamaged ? 'stagger_fall' : 'kneel_right';
    duration = state.leftLegDamaged ? 6.8 : 5.4;
    bloodIntensity = 1.25;
  } else if (zone === 'l_shoulder' || zone === 'l_elbow') {
    state.leftArmDamaged = true;
    if (!isKneelingOrFallen(state.poseMode)) {
      newPose = 'arm_recoil_l';
      duration = 3.0;
    } else {
      duration = Math.max(state.staggerTimer, 2.2);
    }
    bloodIntensity = 1.1;
  } else if (zone === 'r_shoulder' || zone === 'r_elbow') {
    state.rightArmDamaged = true;
    if (!isKneelingOrFallen(state.poseMode)) {
      newPose = 'arm_recoil_r';
      duration = 3.0;
    } else {
      duration = Math.max(state.staggerTimer, 2.2);
    }
    bloodIntensity = 1.1;
  } else if (zone === 'head') {
    if (!isKneelingOrFallen(state.poseMode)) {
      newPose = 'blind';
      duration = 3.8;
    } else {
      duration = Math.max(state.staggerTimer, 2.5);
    }
    bloodIntensity = 1.2;
  } else {
    bloodIntensity = 0.85;
  }

  if (duration > 0) {
    state.poseMode = newPose;
    state.staggerTimer = Math.max(state.staggerTimer, duration);
    state.maxStaggerTimer = Math.max(state.maxStaggerTimer, duration);
  }

  const wound: TitanWoundRecord = {
    id: state.nextWoundId++,
    zone,
    life: 0,
    maxLife: TITAN_WOUND_MAX_LIFE,
    angleDeg: slashAngleDeg,
    lengthScale: isLegZone(zone) ? 1.18 : zone === 'torso' ? 1.42 : 1.0,
    bladeTangent: opts?.bladeTangent,
    hitNormal: opts?.hitNormal,
    isNapeCrit: opts?.isNapeCrit ?? false,
    depth: opts?.depth ?? (isLegZone(zone) ? 1.25 : 1.0),
  };
  state.wounds.push(wound);

  const expiredWoundIds: number[] = [];
  while (state.wounds.length > TITAN_MAX_WOUNDS) {
    const removed = state.wounds.shift();
    if (removed) expiredWoundIds.push(removed.id);
  }

  const labelTr =
    newPose === 'stagger_fall' && isLegZone(zone)
      ? 'İki Bacak Kesildi — Yere Çakıldı!'
      : isLegZone(zone)
        ? `${JOINT_LABELS_TR[zone]} — Denge Kaybı!`
        : zone === 'head'
          ? 'Gözler Kesildi — Körleşti!'
          : `${JOINT_LABELS_TR[zone]} Kesildi!`;

  return {
    killed: false,
    zone,
    newPose: state.poseMode,
    labelTr,
    bloodIntensity,
    wound,
    expiredWoundIds,
  };
}

export function updateTitanDamage(
  state: TitanDamageState,
  dt: number
): { recovered: boolean; expiredWoundIds: number[] } {
  const safeDt = Math.max(0, dt);
  if (state.hitFlashTimer > 0) {
    state.hitFlashTimer = Math.max(0, state.hitFlashTimer - safeDt);
  }
  if (state.hitReactTimer > 0) {
    state.hitReactTimer = Math.max(0, state.hitReactTimer - safeDt);
  }

  let recovered = false;
  if (state.staggerTimer > 0) {
    state.staggerTimer = Math.max(0, state.staggerTimer - safeDt);
    if (state.staggerTimer === 0) {
      state.poseMode = 'normal';
      state.leftLegDamaged = false;
      state.rightLegDamaged = false;
      state.leftArmDamaged = false;
      state.rightArmDamaged = false;
      state.maxStaggerTimer = 0;
      recovered = true;
    }
  }

  const expiredWoundIds: number[] = [];
  const nextWounds: TitanWoundRecord[] = [];
  for (const w of state.wounds) {
    w.life += safeDt;
    if (w.life >= w.maxLife) {
      expiredWoundIds.push(w.id);
    } else {
      nextWounds.push(w);
    }
  }
  state.wounds = nextWounds;

  return { recovered, expiredWoundIds };
}

export function getTitanPoseDropFactor(pose: TitanPoseMode): number {
  switch (pose) {
    case 'stagger_fall':
      return 0.56;
    case 'kneel_left':
    case 'kneel_right':
      return 0.38;
    case 'arm_recoil_l':
    case 'arm_recoil_r':
      return 0.08;
    case 'blind':
      return 0.14;
    default:
      return 0;
  }
}
