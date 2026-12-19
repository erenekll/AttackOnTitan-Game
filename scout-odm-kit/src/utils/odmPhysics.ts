import {
  evaluateKasirgaCurve,
  KASIRGA_CONSTANTS,
  type KasirgaPhase,
} from './kasirgaKinetics';

export type OdmAnimState =
  | 'IDLE'
  | 'RUN'
  | 'AIR_GLIDE'
  | 'GRAPPLE_PULL'
  | 'SPIN_SLASH';

export interface Vec2 {
  x: number;
  y: number;
}

export interface OdmSimulationInput {
  speed: number;
  verticalVelocity: number;
  lateralVelocity: number;
  onFloor: boolean;
  leftHookActive: boolean;
  rightHookActive: boolean;
  isBoosting: boolean;
  isSlashing: boolean;
  /** Optional Kasırga hold duration in seconds (0 = inactive). */
  kasirgaHoldTime?: number;
  /** Optional gas percentage (0..100). */
  gasPct?: number;
}

export interface OdmSimulationResult {
  state: OdmAnimState;
  effectiveSpeed: number;
  fovDeg: number;
  pitchDeg: number;
  rollDeg: number;
  napeCutAllowed: boolean;
  pullMode: 'NONE' | 'LEFT' | 'RIGHT' | 'MIDPOINT';
  leftAnchor: Vec2;
  rightAnchor: Vec2;
  pullTarget: Vec2 | null;
  kasirgaPhase: KasirgaPhase;
  kasirgaTorque: number;
  kasirgaAngularDegSec: number;
  speedLineIntensity: number;
  helixDensity: number;
  ribbonThickness: number;
  overdriveActive: boolean;
}

export const ODM_CONSTANTS = {
  minFov: 75,
  maxFov: 95,
  kasirgaMinFov: KASIRGA_CONSTANTS.minFovDeg,
  kasirgaMaxFov: KASIRGA_CONSTANTS.maxFovDeg,
  fovMaxSpeedRef: 48,
  minNapeSlashSpeed: 22,
  maxBoostSpeed: 56,
  maxBankRollDeg: 34,
  maxAirPitchDeg: 32,
  boostSpeedBonus: 14,
} as const;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Mirrors player_controller.gd::_update_camera_fov (75° -> 95°).
 */
export function computeDynamicFov(speed: number): number {
  const safeSpeed = Math.max(0, speed);
  const t = clamp(safeSpeed / ODM_CONSTANTS.fovMaxSpeedRef, 0, 1);
  return ODM_CONSTANTS.minFov + (ODM_CONSTANTS.maxFov - ODM_CONSTANTS.minFov) * t;
}

/**
 * Mirrors player_controller.gd::_update_animation_state priority order.
 */
export function resolveAnimState(input: {
  speed: number;
  onFloor: boolean;
  leftHookActive: boolean;
  rightHookActive: boolean;
  isSlashing: boolean;
}): OdmAnimState {
  if (input.isSlashing) return 'SPIN_SLASH';
  if (input.leftHookActive || input.rightHookActive) return 'GRAPPLE_PULL';
  if (!input.onFloor) return 'AIR_GLIDE';
  if (input.speed > 0.75) return 'RUN';
  return 'IDLE';
}

/**
 * Mirrors animation_controller.gd::_update_procedural_tilt.
 */
export function computeModelTilt(input: {
  state: OdmAnimState;
  speed: number;
  verticalVelocity: number;
  lateralVelocity: number;
}): { pitchDeg: number; rollDeg: number } {
  const forwardSpeed = Math.max(0, input.speed);
  switch (input.state) {
    case 'IDLE':
      return { pitchDeg: 0, rollDeg: 0 };
    case 'RUN':
      return {
        pitchDeg: -clamp(forwardSpeed * 0.75, 0, 10),
        rollDeg: clamp(-input.lateralVelocity * 0.9, -10, 10),
      };
    case 'AIR_GLIDE':
      return {
        pitchDeg: clamp(
          input.verticalVelocity * 0.95 - forwardSpeed * 0.35,
          -ODM_CONSTANTS.maxAirPitchDeg,
          22
        ),
        rollDeg: clamp(
          -input.lateralVelocity * 1.35,
          -ODM_CONSTANTS.maxBankRollDeg,
          ODM_CONSTANTS.maxBankRollDeg
        ),
      };
    case 'GRAPPLE_PULL':
      return {
        pitchDeg: -clamp(forwardSpeed * 0.85, 12, ODM_CONSTANTS.maxAirPitchDeg + 6),
        rollDeg: clamp(
          -input.lateralVelocity * 1.7,
          -(ODM_CONSTANTS.maxBankRollDeg + 6),
          ODM_CONSTANTS.maxBankRollDeg + 6
        ),
      };
    case 'SPIN_SLASH':
      return {
        pitchDeg: -28,
        rollDeg: 180,
      };
  }
}

export function computeHookMidpoint(left: Vec2, right: Vec2): Vec2 {
  return {
    x: (left.x + right.x) * 0.5,
    y: (left.y + right.y) * 0.5,
  };
}

export function canSliceNape(speed: number): boolean {
  return speed >= ODM_CONSTANTS.minNapeSlashSpeed;
}

export function simulateOdmFrame(input: OdmSimulationInput): OdmSimulationResult {
  const kasirgaHold = Math.max(0, input.kasirgaHoldTime ?? 0);
  const gasPct = input.gasPct ?? 100;
  const kasirga = evaluateKasirgaCurve(kasirgaHold, gasPct);

  const effectiveSpeed = clamp(
    input.speed +
      (input.isBoosting ? ODM_CONSTANTS.boostSpeedBonus : 0) +
      (kasirga.phase !== 'IDLE' ? kasirga.linearAccelBonus * 0.42 : 0),
    0,
    ODM_CONSTANTS.maxBoostSpeed
  );

  const leftAnchor: Vec2 = { x: -34, y: -32 };
  const rightAnchor: Vec2 = { x: 34, y: -38 };

  let pullMode: OdmSimulationResult['pullMode'] = 'NONE';
  let pullTarget: Vec2 | null = null;
  if (input.leftHookActive && input.rightHookActive) {
    pullMode = 'MIDPOINT';
    pullTarget = computeHookMidpoint(leftAnchor, rightAnchor);
  } else if (input.leftHookActive) {
    pullMode = 'LEFT';
    pullTarget = leftAnchor;
  } else if (input.rightHookActive) {
    pullMode = 'RIGHT';
    pullTarget = rightAnchor;
  }

  const state = resolveAnimState({
    speed: effectiveSpeed,
    onFloor: input.onFloor,
    leftHookActive: input.leftHookActive,
    rightHookActive: input.rightHookActive,
    isSlashing: input.isSlashing || kasirga.phase !== 'IDLE',
  });

  const tilt = computeModelTilt({
    state,
    speed: effectiveSpeed,
    verticalVelocity: input.verticalVelocity,
    lateralVelocity: input.lateralVelocity,
  });

  const fovDeg =
    kasirga.phase !== 'IDLE'
      ? Math.max(computeDynamicFov(effectiveSpeed) - 3, kasirga.fovDeg)
      : computeDynamicFov(effectiveSpeed);

  return {
    state,
    effectiveSpeed,
    fovDeg,
    pitchDeg: tilt.pitchDeg,
    rollDeg: tilt.rollDeg,
    napeCutAllowed: canSliceNape(effectiveSpeed),
    pullMode,
    leftAnchor,
    rightAnchor,
    pullTarget,
    kasirgaPhase: kasirga.phase,
    kasirgaTorque: kasirga.torque,
    kasirgaAngularDegSec: kasirga.angularSpeedDegSec,
    speedLineIntensity: kasirga.speedLineIntensity,
    helixDensity: kasirga.helixDensity,
    ribbonThickness: kasirga.ribbonThickness,
    overdriveActive: kasirga.overdriveActive,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return `${kb.toFixed(1)} KB`;
}
