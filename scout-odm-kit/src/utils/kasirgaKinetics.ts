export type KasirgaPhase = 'IDLE' | 'WINDUP' | 'ACCEL' | 'OVERDRIVE' | 'DECAY';

export interface KasirgaState {
  /** Whether the Kasırga input (F key / button) is currently held down. */
  isHolding: boolean;
  /** Accumulated hold duration in seconds (resets smoothly or on cancel). */
  holdTime: number;
  /** Normalized torque / acceleration curve output (0..1). */
  torque: number;
  /** Instantaneous axial/roll spin speed in degrees per second. */
  angularSpeedDegSec: number;
  /** Residual roll spin momentum kept after releasing the key (deg/s). */
  inertiaRollSpeedDegSec: number;
  /** Forward linear acceleration bonus (m/s^2). */
  linearAccelBonus: number;
  /** Radial speed-line screen intensity (0..1). */
  speedLineIntensity: number;
  /** Dynamic slash ribbon thickness multiplier (1.0..2.8). */
  ribbonThickness: number;
  /** Double-helix spiral density factor (0..1). */
  helixDensity: number;
  /** Target camera FOV in degrees (72 -> 94 during Kasırga). */
  targetFovDeg: number;
  /** Active phase label. */
  phase: KasirgaPhase;
  /** True while in Overdrive (1.1s+ continuous hold). */
  overdriveActive: boolean;
  /** One-shot shockwave pulse flag (true on transition into Overdrive or periodic surge). */
  shockPulse: boolean;
  /** Safe exit reason if force-cancelled (gas depleted or obstacle hit). */
  cancelReason: 'none' | 'gas_empty' | 'obstacle';
  /** Cooldown-free accumulator for periodic Overdrive shockwave rings. */
  _shockTimer: number;
}

export const KASIRGA_CONSTANTS = {
  /** 0.0 - 0.35s: rope pull + initial twist */
  windupEndSec: 0.35,
  /** 0.35 - 1.10s: angular ramp + FOV widening + speed lines */
  accelEndSec: 1.1,
  /** Camera FOV floor/ceiling for Kasırga kinetic curve (matches spec 72 -> 94). */
  minFovDeg: 72,
  maxFovDeg: 94,
  /** Angular speeds (deg/s) across curve stages. */
  baseAngularDegSec: 260,
  accelAngularDegSec: 760,
  overdriveAngularDegSec: 1280,
  /** Gas consumption per second across stages. */
  windupGasRate: 11,
  accelGasRate: 21,
  overdriveGasRate: 30,
  /** Linear acceleration bonuses (m/s^2). */
  maxLinearAccelBonus: 42,
  /** Inertia damping rates (1/s) when released. */
  inertiaDecayRate: 2.35,
  minInertiaThreshold: 22,
  /** Periodic shockwave ring interval while in Overdrive. */
  overdriveShockInterval: 0.42,
  /** Ring-buffer cap per Titan (spec: 24-32). */
  maxWoundDecalsPerTitan: 28,
} as const;

export const KASIRGA_PHASE_LABELS_TR: Record<KasirgaPhase, string> = {
  IDLE: 'HAZIR',
  WINDUP: 'BURULMA',
  ACCEL: 'İVMELENME',
  OVERDRIVE: 'OVERDRIVE',
  DECAY: 'MOMENTUM',
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Exponential-smooth ease curve used for gas/torque ramp-up.
 */
export function kasirgaEase(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.exp(-3.4 * x) * (1 - x * 0.25);
}

/**
 * Pure curve evaluator for a given holdTime (seconds) and active status.
 * Shared by LiveArena, OdmSimulator, and unit tests.
 */
export function evaluateKasirgaCurve(holdTime: number, gasPct = 100): {
  phase: KasirgaPhase;
  torque: number;
  angularSpeedDegSec: number;
  linearAccelBonus: number;
  speedLineIntensity: number;
  ribbonThickness: number;
  helixDensity: number;
  fovDeg: number;
  overdriveActive: boolean;
  gasBurnRate: number;
} {
  const t = Math.max(0, holdTime);
  if (t <= 0.001 || gasPct <= 0) {
    return {
      phase: 'IDLE',
      torque: 0,
      angularSpeedDegSec: 0,
      linearAccelBonus: 0,
      speedLineIntensity: 0,
      ribbonThickness: 1.0,
      helixDensity: 0,
      fovDeg: KASIRGA_CONSTANTS.minFovDeg,
      overdriveActive: false,
      gasBurnRate: 0,
    };
  }

  if (t < KASIRGA_CONSTANTS.windupEndSec) {
    const u = t / KASIRGA_CONSTANTS.windupEndSec;
    const e = u * u * (3 - 2 * u);
    return {
      phase: 'WINDUP',
      torque: lerp(0.08, 0.34, e),
      angularSpeedDegSec: lerp(140, KASIRGA_CONSTANTS.baseAngularDegSec, e),
      linearAccelBonus: lerp(6, 15, e),
      speedLineIntensity: lerp(0.05, 0.22, e),
      ribbonThickness: lerp(1.0, 1.35, e),
      helixDensity: lerp(0.12, 0.35, e),
      fovDeg: lerp(KASIRGA_CONSTANTS.minFovDeg, 76.5, e),
      overdriveActive: false,
      gasBurnRate: KASIRGA_CONSTANTS.windupGasRate,
    };
  }

  if (t < KASIRGA_CONSTANTS.accelEndSec) {
    const u =
      (t - KASIRGA_CONSTANTS.windupEndSec) /
      (KASIRGA_CONSTANTS.accelEndSec - KASIRGA_CONSTANTS.windupEndSec);
    const e = kasirgaEase(u);
    return {
      phase: 'ACCEL',
      torque: lerp(0.34, 0.84, e),
      angularSpeedDegSec: lerp(
        KASIRGA_CONSTANTS.baseAngularDegSec,
        KASIRGA_CONSTANTS.accelAngularDegSec,
        e
      ),
      linearAccelBonus: lerp(15, 31, e),
      speedLineIntensity: lerp(0.22, 0.72, e),
      ribbonThickness: lerp(1.35, 2.05, e),
      helixDensity: lerp(0.35, 0.78, e),
      fovDeg: lerp(76.5, 89.5, e),
      overdriveActive: false,
      gasBurnRate: lerp(KASIRGA_CONSTANTS.windupGasRate, KASIRGA_CONSTANTS.accelGasRate, e),
    };
  }

  // 1.1s+ Overdrive: smooth asymptotic push to max torque & FOV ceiling (94°)
  const over = clamp((t - KASIRGA_CONSTANTS.accelEndSec) / 0.85, 0, 1);
  const e = 1 - Math.exp(-2.8 * over);
  return {
    phase: 'OVERDRIVE',
    torque: lerp(0.84, 1.0, e),
    angularSpeedDegSec: lerp(
      KASIRGA_CONSTANTS.accelAngularDegSec,
      KASIRGA_CONSTANTS.overdriveAngularDegSec,
      e
    ),
    linearAccelBonus: lerp(31, KASIRGA_CONSTANTS.maxLinearAccelBonus, e),
    speedLineIntensity: lerp(0.72, 1.0, e),
    ribbonThickness: lerp(2.05, 2.8, e),
    helixDensity: lerp(0.78, 1.0, e),
    fovDeg: lerp(89.5, KASIRGA_CONSTANTS.maxFovDeg, e),
    overdriveActive: true,
    gasBurnRate: KASIRGA_CONSTANTS.overdriveGasRate,
  };
}

export function createKasirgaState(): KasirgaState {
  return {
    isHolding: false,
    holdTime: 0,
    torque: 0,
    angularSpeedDegSec: 0,
    inertiaRollSpeedDegSec: 0,
    linearAccelBonus: 0,
    speedLineIntensity: 0,
    ribbonThickness: 1.0,
    helixDensity: 0,
    targetFovDeg: KASIRGA_CONSTANTS.minFovDeg,
    phase: 'IDLE',
    overdriveActive: false,
    shockPulse: false,
    cancelReason: 'none',
    _shockTimer: 0,
  };
}

export function resetKasirgaState(state: KasirgaState): void {
  state.isHolding = false;
  state.holdTime = 0;
  state.torque = 0;
  state.angularSpeedDegSec = 0;
  state.inertiaRollSpeedDegSec = 0;
  state.linearAccelBonus = 0;
  state.speedLineIntensity = 0;
  state.ribbonThickness = 1.0;
  state.helixDensity = 0;
  state.targetFovDeg = KASIRGA_CONSTANTS.minFovDeg;
  state.phase = 'IDLE';
  state.overdriveActive = false;
  state.shockPulse = false;
  state.cancelReason = 'none';
  state._shockTimer = 0;
}

export interface KasirgaUpdateInput {
  isHolding: boolean;
  dt: number;
  gas: number;
  hitObstacle?: boolean;
}

export interface KasirgaUpdateResult {
  gasConsumed: number;
  enteredOverdrive: boolean;
  cancelled: boolean;
  cancelReason: 'none' | 'gas_empty' | 'obstacle';
  phase: KasirgaPhase;
}

/**
 * Advances the hold-to-accelerate Kasırga Bitirici state machine.
 * NO cooldown — purely controlled by held input, gas, and obstacle safety exit.
 */
export function updateKasirgaState(
  state: KasirgaState,
  input: KasirgaUpdateInput
): KasirgaUpdateResult {
  const dt = Math.max(0, input.dt);
  const wasOverdrive = state.overdriveActive;
  state.shockPulse = false;
  state.cancelReason = 'none';

  // Safe exit on obstacle collision while spinning fast
  if (input.hitObstacle && (state.isHolding || state.phase === 'DECAY')) {
    state.isHolding = false;
    state.holdTime = 0;
    state.torque *= 0.25;
    state.angularSpeedDegSec = 0;
    state.inertiaRollSpeedDegSec *= 0.22;
    state.speedLineIntensity *= 0.2;
    state.helixDensity = 0;
    state.overdriveActive = false;
    state.ribbonThickness = 1.0;
    state.targetFovDeg = KASIRGA_CONSTANTS.minFovDeg;
    state.phase = 'DECAY';
    state.cancelReason = 'obstacle';
    state._shockTimer = 0;
    return {
      gasConsumed: 0,
      enteredOverdrive: false,
      cancelled: true,
      cancelReason: 'obstacle',
      phase: 'DECAY',
    };
  }

  // Safe exit on gas depletion
  if (input.isHolding && input.gas <= 0.01) {
    state.isHolding = false;
    state.holdTime = 0;
    state.overdriveActive = false;
    state.cancelReason = 'gas_empty';
    state._shockTimer = 0;
    state.phase =
      Math.abs(state.inertiaRollSpeedDegSec) >= KASIRGA_CONSTANTS.minInertiaThreshold
        ? 'DECAY'
        : 'IDLE';
    return {
      gasConsumed: 0,
      enteredOverdrive: false,
      cancelled: true,
      cancelReason: 'gas_empty',
      phase: state.phase,
    };
  }

  if (input.isHolding) {
    state.isHolding = true;
    state.holdTime += dt;
    const curve = evaluateKasirgaCurve(state.holdTime, input.gas);
    state.phase = curve.phase;
    state.torque = curve.torque;
    state.angularSpeedDegSec = curve.angularSpeedDegSec;
    state.inertiaRollSpeedDegSec = curve.angularSpeedDegSec * 0.72;
    state.linearAccelBonus = curve.linearAccelBonus;
    state.speedLineIntensity = curve.speedLineIntensity;
    state.ribbonThickness = curve.ribbonThickness;
    state.helixDensity = curve.helixDensity;
    state.targetFovDeg = curve.fovDeg;
    state.overdriveActive = curve.overdriveActive;

    const enteredOverdrive = !wasOverdrive && curve.overdriveActive;
    if (enteredOverdrive) {
      state.shockPulse = true;
      state._shockTimer = 0;
    } else if (curve.overdriveActive) {
      state._shockTimer += dt;
      if (state._shockTimer >= KASIRGA_CONSTANTS.overdriveShockInterval) {
        state._shockTimer = 0;
        state.shockPulse = true;
      }
    }

    return {
      gasConsumed: curve.gasBurnRate * dt,
      enteredOverdrive,
      cancelled: false,
      cancelReason: 'none',
      phase: state.phase,
    };
  }

  // Key released: preserve decaying inertia/roll momentum instead of zeroing!
  state.isHolding = false;
  state.overdriveActive = false;
  state._shockTimer = 0;
  state.holdTime = Math.max(0, state.holdTime - dt * 2.8);

  const decay = Math.exp(-KASIRGA_CONSTANTS.inertiaDecayRate * dt);
  state.inertiaRollSpeedDegSec *= decay;
  state.torque *= Math.exp(-3.1 * dt);
  state.speedLineIntensity *= Math.exp(-4.2 * dt);
  state.helixDensity *= Math.exp(-3.6 * dt);
  state.linearAccelBonus *= Math.exp(-4.5 * dt);
  state.ribbonThickness = lerp(1.0, state.ribbonThickness, Math.exp(-4.0 * dt));
  state.targetFovDeg = lerp(
    KASIRGA_CONSTANTS.minFovDeg,
    state.targetFovDeg,
    Math.exp(-3.2 * dt)
  );

  if (Math.abs(state.inertiaRollSpeedDegSec) >= KASIRGA_CONSTANTS.minInertiaThreshold) {
    state.phase = 'DECAY';
    state.angularSpeedDegSec = state.inertiaRollSpeedDegSec;
  } else {
    state.phase = 'IDLE';
    state.inertiaRollSpeedDegSec = 0;
    state.angularSpeedDegSec = 0;
    state.torque = 0;
    state.speedLineIntensity = 0;
    state.helixDensity = 0;
    state.linearAccelBonus = 0;
    state.ribbonThickness = 1.0;
    state.targetFovDeg = KASIRGA_CONSTANTS.minFovDeg;
  }

  return {
    gasConsumed: 0,
    enteredOverdrive: false,
    cancelled: false,
    cancelReason: 'none',
    phase: state.phase,
  };
}

/**
 * Projects blade velocity onto the tangent plane defined by hitNormal
 * and returns a signed in-plane slash roll angle in degrees.
 */
export function computeAlignedSlashAngleDeg(
  bladeTangent: { x: number; y: number; z: number },
  surfaceNormal: { x: number; y: number; z: number }
): number {
  const nLen = Math.hypot(surfaceNormal.x, surfaceNormal.y, surfaceNormal.z) || 1;
  const nx = surfaceNormal.x / nLen;
  const ny = surfaceNormal.y / nLen;
  const nz = surfaceNormal.z / nLen;

  // Project tangent onto surface plane
  const dot = bladeTangent.x * nx + bladeTangent.y * ny + bladeTangent.z * nz;
  const tx = bladeTangent.x - nx * dot;
  const ty = bladeTangent.y - ny * dot;
  const tz = bladeTangent.z - nz * dot;
  const tLen = Math.hypot(tx, ty, tz);
  if (tLen < 1e-4) return -28;

  const upRef = Math.abs(ny) < 0.92 ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
  // right = normalize(upRef x normal)
  let rx = upRef.y * nz - upRef.z * ny;
  let ry = upRef.z * nx - upRef.x * nz;
  let rz = upRef.x * ny - upRef.y * nx;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen;
  ry /= rLen;
  rz /= rLen;

  // planeUp = normal x right
  const ux = ny * rz - nz * ry;
  const uy = nz * rx - nx * rz;
  const uz = nx * ry - ny * rx;

  const compX = (tx * rx + ty * ry + tz * rz) / tLen;
  const compY = (tx * ux + ty * uy + tz * uz) / tLen;
  return (Math.atan2(compY, compX) * 180) / Math.PI;
}

/**
 * Computes ring-buffer slot index and marks evicted oldest entry when full.
 */
export function advanceWoundRingBuffer<T>(
  buffer: T[],
  maxCapacity: number,
  nextItem: T
): { evicted: T | null; index: number } {
  const cap = Math.max(1, maxCapacity);
  let evicted: T | null = null;
  if (buffer.length >= cap) {
    evicted = buffer.shift() ?? null;
  }
  buffer.push(nextItem);
  return { evicted, index: buffer.length - 1 };
}
