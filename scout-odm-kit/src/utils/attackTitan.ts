/**
 * Pure simulation & state machine for:
 * 1) Space-hold Gas Tank Jetpack (human ODM mode)
 * 2) Eren Attack Titan Transformation sequence (T key: hand bite -> hit-stop -> golden lightning -> rise/roar)
 * 3) Playable Attack Titan combat & stamina (3-hit punch combo, E Hardened Smash, Q War Cry stun, Shift Sprint/Trample)
 */

export type FormMode = 'HUMAN' | 'TRANSFORMING' | 'TITAN';

export type TransformPhase =
  | 'NONE'
  | 'BITE_HAND'
  | 'HIT_STOP'
  | 'LIGHTNING_STRIKE'
  | 'RISE_ROAR'
  | 'COMPLETE';

export type TitanSkillId =
  | 'NONE'
  | 'PUNCH_1'
  | 'PUNCH_2'
  | 'PUNCH_3'
  | 'HARDENED_SMASH'
  | 'WAR_CRY'
  | 'EJECT';

export const JETPACK_CONFIG = {
  thrustAccel: 33.5,
  maxAscendSpeed: 19.5,
  gasBurnRate: 18.5,
  liftOffImpulse: 5.4,
  minGasToFire: 0.4,
} as const;

export const TRANSFORM_TIMINGS = {
  biteEnd: 0.48,
  hitStopEnd: 0.63, // 0.15s real-time hit-stop at 0.15x time scale
  lightningEnd: 1.55,
  riseRoarEnd: 2.85,
  hitStopScale: 0.15,
  fovStart: 50,
  fovPeak: 100,
  fovTitanPlay: 78,
} as const;

export const TITAN_CONFIG = {
  maxStamina: 100,
  passiveDrainPerSec: 2.1,
  sprintDrainPerSec: 5.8,
  punchStaminaCost: 4.5,
  smashStaminaCost: 11.0,
  roarStaminaCost: 9.0,
  smashCooldownSec: 5.0,
  roarCooldownSec: 8.5,
  smashDurationSec: 0.92,
  smashHardeningGlowSec: 3.4,
  smashDashSpeed: 32.0,
  smashAoeRadius: 15.0,
  roarDurationSec: 1.55,
  roarRadius: 32.0,
  roarStunSec: 3.0,
  punchWindowSec: 1.1,
  punchDurations: [0.54, 0.58, 0.80] as readonly [number, number, number],
  punchImpactFrac: {
    PUNCH_1: 0.36,
    PUNCH_2: 0.38,
    PUNCH_3: 0.48,
    HARDENED_SMASH: 0.44,
    WAR_CRY: 0.24,
  } as const,
  punchReach: [12.0, 12.8, 15.0] as readonly [number, number, number],
  punchKnockback: [22.0, 26.0, 42.0] as readonly [number, number, number],
  walkSpeed: 14.5,
  sprintSpeed: 26.5,
  trampleRadius: 6.4,
} as const;

export interface JetpackStepInput {
  gas: number;
  holdingSpace: boolean;
  onGround: boolean;
  currentVy: number;
  gravity: number;
  dt: number;
}

export interface JetpackStepResult {
  active: boolean;
  nextVy: number;
  nextGas: number;
  gasBurned: number;
  steamActive: boolean;
}

export function computeJetpackStep(input: JetpackStepInput): JetpackStepResult {
  const dt = Math.max(0, Math.min(input.dt, 0.1));
  const gas = Math.max(0, input.gas);
  const canFire = input.holdingSpace && gas > JETPACK_CONFIG.minGasToFire;

  if (!canFire) {
    return {
      active: false,
      nextVy: input.currentVy,
      nextGas: gas,
      gasBurned: 0,
      steamActive: false,
    };
  }

  let nextVy = input.currentVy;
  if (input.onGround && nextVy < JETPACK_CONFIG.liftOffImpulse) {
    nextVy = JETPACK_CONFIG.liftOffImpulse;
  } else {
    // Counter gravity and smoothly climb like an ODM gas jetpack
    nextVy += (JETPACK_CONFIG.thrustAccel + input.gravity * 0.45) * dt;
  }
  nextVy = Math.min(nextVy, JETPACK_CONFIG.maxAscendSpeed);

  const gasBurned = Math.min(gas, JETPACK_CONFIG.gasBurnRate * dt);
  return {
    active: true,
    nextVy,
    nextGas: Math.max(0, gas - gasBurned),
    gasBurned,
    steamActive: true,
  };
}

export interface AttackTitanState {
  form: FormMode;
  transformPhase: TransformPhase;
  transformTime: number;
  timeScale: number;
  cameraFovTarget: number;
  flashAlpha: number;
  trauma: number;
  lightningActive: boolean;
  titanScale: number;
  stamina: number;
  maxStamina: number;
  activeSkill: TitanSkillId;
  skillTimer: number;
  skillDuration: number;
  skillProgress: number; // 0..1 normalized playback progress
  skillImpactFired: boolean;
  comboStep: 0 | 1 | 2 | 3;
  comboWindow: number;
  smashCooldown: number;
  roarCooldown: number;
  hardeningGlow: number; // 0..1 crystalline blue/white shader factor
  roarPulseReady: boolean;
  smashImpactReady: boolean;
  punchImpactReady: boolean;
  impactKeyframeReady: boolean; // fires once at the exact animation contact frame
  impactFlashHex: string;
  hitStopTimer: number; // real-time micro freeze on heavy impacts
  fovKick: number; // instantaneous FOV punch decaying smoothly
  ejectTriggered: boolean;
  lastFeedback: string;
}

export function createInitialAttackTitanState(): AttackTitanState {
  return {
    form: 'HUMAN',
    transformPhase: 'NONE',
    transformTime: 0,
    timeScale: 1,
    cameraFovTarget: 72,
    flashAlpha: 0,
    trauma: 0,
    lightningActive: false,
    titanScale: 0,
    stamina: TITAN_CONFIG.maxStamina,
    maxStamina: TITAN_CONFIG.maxStamina,
    activeSkill: 'NONE',
    skillTimer: 0,
    skillDuration: 0,
    skillProgress: 0,
    skillImpactFired: false,
    comboStep: 0,
    comboWindow: 0,
    smashCooldown: 0,
    roarCooldown: 0,
    hardeningGlow: 0,
    roarPulseReady: false,
    smashImpactReady: false,
    punchImpactReady: false,
    impactKeyframeReady: false,
    impactFlashHex: '#ffd76a',
    hitStopTimer: 0,
    fovKick: 0,
    ejectTriggered: false,
    lastFeedback: '',
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep01(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

export function startTransformation(state: AttackTitanState): AttackTitanState {
  if (state.form !== 'HUMAN') return state;
  return {
    ...state,
    form: 'TRANSFORMING',
    transformPhase: 'BITE_HAND',
    transformTime: 0,
    timeScale: 1,
    cameraFovTarget: TRANSFORM_TIMINGS.fovStart,
    flashAlpha: 0,
    trauma: 0.16,
    lightningActive: false,
    titanScale: 0.08,
    stamina: TITAN_CONFIG.maxStamina,
    activeSkill: 'NONE',
    skillTimer: 0,
    skillDuration: 0,
    comboStep: 0,
    comboWindow: 0,
    hardeningGlow: 0,
    ejectTriggered: false,
    roarPulseReady: false,
    smashImpactReady: false,
    punchImpactReady: false,
    lastFeedback: 'Eren elini ısırdı — Dönüşüm başlıyor!',
  };
}

export function triggerTitanEject(
  state: AttackTitanState,
  reason: 'manual' | 'stamina_empty' = 'manual',
): AttackTitanState {
  if (state.form !== 'TITAN') return state;
  return {
    ...state,
    form: 'HUMAN',
    transformPhase: 'NONE',
    transformTime: 0,
    timeScale: 1,
    cameraFovTarget: 74,
    flashAlpha: 0.25,
    trauma: 0.35,
    lightningActive: false,
    titanScale: 0,
    activeSkill: 'EJECT',
    skillTimer: 0,
    skillDuration: 0,
    comboStep: 0,
    comboWindow: 0,
    hardeningGlow: 0,
    roarPulseReady: false,
    smashImpactReady: false,
    punchImpactReady: false,
    ejectTriggered: true,
    lastFeedback:
      reason === 'stamina_empty'
        ? 'Titan enerjisi tükendi — Buharla enseden çıkış!'
        : 'Savaş Titanı formundan çıkıldı!',
  };
}

export function triggerTitanPunch(state: AttackTitanState): AttackTitanState {
  if (state.form !== 'TITAN') return state;
  if (state.activeSkill === 'HARDENED_SMASH' || state.activeSkill === 'WAR_CRY') return state;
  if (state.skillTimer > state.skillDuration * 0.42 && state.activeSkill.startsWith('PUNCH_')) {
    return state;
  }

  const nextStep: 1 | 2 | 3 =
    state.comboWindow > 0 && state.comboStep === 1
      ? 2
      : state.comboWindow > 0 && state.comboStep === 2
        ? 3
        : 1;
  const dur = TITAN_CONFIG.punchDurations[nextStep - 1];
  const label =
    nextStep === 1
      ? 'Sağ Direkt (1/3)'
      : nextStep === 2
        ? 'Sol Aparkat (2/3)'
        : 'Çift El Balyoz (3/3)';

  return {
    ...state,
    activeSkill: nextStep === 1 ? 'PUNCH_1' : nextStep === 2 ? 'PUNCH_2' : 'PUNCH_3',
    comboStep: nextStep,
    comboWindow: TITAN_CONFIG.punchWindowSec,
    skillTimer: dur,
    skillDuration: dur,
    skillProgress: 0,
    skillImpactFired: false,
    punchImpactReady: true,
    impactKeyframeReady: false,
    impactFlashHex: nextStep === 3 ? '#ffaa44' : '#ffe6a3',
    stamina: Math.max(0, state.stamina - TITAN_CONFIG.punchStaminaCost),
    trauma: Math.min(1, state.trauma + (nextStep === 3 ? 0.28 : 0.14)),
    lastFeedback: label,
  };
}

export function triggerHardenedSmash(state: AttackTitanState): AttackTitanState {
  if (state.form !== 'TITAN') return state;
  if (state.smashCooldown > 0) return state;
  return {
    ...state,
    activeSkill: 'HARDENED_SMASH',
    skillTimer: TITAN_CONFIG.smashDurationSec,
    skillDuration: TITAN_CONFIG.smashDurationSec,
    skillProgress: 0,
    skillImpactFired: false,
    smashCooldown: TITAN_CONFIG.smashCooldownSec,
    hardeningGlow: 1,
    smashImpactReady: true,
    impactKeyframeReady: false,
    impactFlashHex: '#63e3ff',
    comboStep: 0,
    comboWindow: 0,
    stamina: Math.max(0, state.stamina - TITAN_CONFIG.smashStaminaCost),
    trauma: Math.min(1, state.trauma + 0.32),
    lastFeedback: 'Sertleşmiş Kristal Yumruk! (E)',
  };
}

export function triggerWarCry(state: AttackTitanState): AttackTitanState {
  if (state.form !== 'TITAN') return state;
  if (state.roarCooldown > 0) return state;
  return {
    ...state,
    activeSkill: 'WAR_CRY',
    skillTimer: TITAN_CONFIG.roarDurationSec,
    skillDuration: TITAN_CONFIG.roarDurationSec,
    skillProgress: 0,
    skillImpactFired: false,
    roarCooldown: TITAN_CONFIG.roarCooldownSec,
    roarPulseReady: true,
    impactKeyframeReady: false,
    impactFlashHex: '#ffdf6b',
    comboStep: 0,
    comboWindow: 0,
    stamina: Math.max(0, state.stamina - TITAN_CONFIG.roarStaminaCost),
    trauma: 1,
    lastFeedback: 'Savaş Kükremesi — Yakındaki Titanlar 3 sn sersemledi! (Q)',
  };
}

export interface StepAttackTitanInput {
  rawDt: number;
  sprinting: boolean;
}

export function stepAttackTitan(
  state: AttackTitanState,
  input: StepAttackTitanInput,
): AttackTitanState {
  const dt = Math.max(0, Math.min(input.rawDt, 0.1));
  const next: AttackTitanState = {
    ...state,
    roarPulseReady: false,
    smashImpactReady: false,
    punchImpactReady: false,
    impactKeyframeReady: false,
    ejectTriggered: false,
    trauma: Math.max(0, state.trauma - dt * 1.45),
    flashAlpha: Math.max(0, state.flashAlpha - dt * 2.4),
    fovKick: Math.max(0, state.fovKick - dt * 26),
    hitStopTimer: Math.max(0, state.hitStopTimer - dt),
  };

  if (next.form === 'HUMAN') {
    next.timeScale = 1;
    next.lightningActive = false;
    next.hardeningGlow = Math.max(0, next.hardeningGlow - dt * 1.6);
    if (next.activeSkill === 'EJECT') {
      next.activeSkill = 'NONE';
    }
    return next;
  }

  if (next.form === 'TRANSFORMING') {
    next.transformTime += dt;
    const t = next.transformTime;

    if (t < TRANSFORM_TIMINGS.biteEnd) {
      const u = smoothstep01(t / TRANSFORM_TIMINGS.biteEnd);
      next.transformPhase = 'BITE_HAND';
      next.timeScale = 1;
      next.cameraFovTarget = 72 + (TRANSFORM_TIMINGS.fovStart - 72) * u;
      next.lightningActive = false;
      next.titanScale = 0.08;
      next.trauma = Math.max(next.trauma, 0.14 + u * 0.12);
    } else if (t < TRANSFORM_TIMINGS.hitStopEnd) {
      next.transformPhase = 'HIT_STOP';
      next.timeScale = TRANSFORM_TIMINGS.hitStopScale;
      next.cameraFovTarget = TRANSFORM_TIMINGS.fovStart;
      next.lightningActive = true;
      next.flashAlpha = 0.92;
      next.trauma = 0.85;
      next.titanScale = 0.22;
      next.lastFeedback = 'Altın yıldırım çaktı!';
    } else if (t < TRANSFORM_TIMINGS.lightningEnd) {
      const u = smoothstep01(
        (t - TRANSFORM_TIMINGS.hitStopEnd) /
          (TRANSFORM_TIMINGS.lightningEnd - TRANSFORM_TIMINGS.hitStopEnd),
      );
      next.transformPhase = 'LIGHTNING_STRIKE';
      next.timeScale = 1;
      next.cameraFovTarget =
        TRANSFORM_TIMINGS.fovStart + (TRANSFORM_TIMINGS.fovPeak - TRANSFORM_TIMINGS.fovStart) * u;
      next.lightningActive = true;
      next.flashAlpha = Math.max(0, 1 - u * 1.15);
      next.trauma = Math.max(next.trauma, 0.95 - u * 0.35);
      next.titanScale = 0.22 + 0.78 * u;
    } else if (t < TRANSFORM_TIMINGS.riseRoarEnd) {
      const u = smoothstep01(
        (t - TRANSFORM_TIMINGS.lightningEnd) /
          (TRANSFORM_TIMINGS.riseRoarEnd - TRANSFORM_TIMINGS.lightningEnd),
      );
      if (state.transformPhase !== 'RISE_ROAR') {
        next.roarPulseReady = true;
        next.lastFeedback = 'SAVAŞ TİTANI YÜKSELDİ — KÜKREME!';
      }
      next.transformPhase = 'RISE_ROAR';
      next.timeScale = 1;
      next.cameraFovTarget =
        TRANSFORM_TIMINGS.fovPeak + (TRANSFORM_TIMINGS.fovTitanPlay - TRANSFORM_TIMINGS.fovPeak) * u;
      next.lightningActive = u < 0.25;
      next.titanScale = 1;
      next.trauma = Math.max(next.trauma, (1 - u) * 0.85);
    } else {
      next.form = 'TITAN';
      next.transformPhase = 'COMPLETE';
      next.timeScale = 1;
      next.cameraFovTarget = TRANSFORM_TIMINGS.fovTitanPlay;
      next.lightningActive = false;
      next.flashAlpha = 0;
      next.titanScale = 1;
      next.activeSkill = 'NONE';
      next.lastFeedback = 'Savaş Titanı aktif! Sol Tık/J Yumruk · E Sertleşme · Q Kükreme · Shift Koşu';
    }
    return next;
  }

  // Playable TITAN mode
  next.timeScale = 1;
  next.lightningActive = false;
  next.titanScale = 1;
  next.smashCooldown = Math.max(0, next.smashCooldown - dt);
  next.roarCooldown = Math.max(0, next.roarCooldown - dt);
  next.comboWindow = Math.max(0, next.comboWindow - dt);
  if (next.comboWindow <= 0 && next.skillTimer <= 0) {
    next.comboStep = 0;
  }

  if (next.skillTimer > 0 && next.skillDuration > 0) {
    // Slow down animation progression slightly during micro hit-stop for visceral heavy impact feel
    const animDt = next.hitStopTimer > 0 ? dt * 0.12 : dt;
    next.skillTimer = Math.max(0, next.skillTimer - animDt);
    next.skillProgress = clamp01(1 - next.skillTimer / next.skillDuration);

    // Fire exact keyframe impact once when fist/slam/roar hits peak
    const key = next.activeSkill;
    if (!next.skillImpactFired && key in TITAN_CONFIG.punchImpactFrac) {
      const targetFrac = TITAN_CONFIG.punchImpactFrac[key as keyof typeof TITAN_CONFIG.punchImpactFrac];
      if (next.skillProgress >= targetFrac) {
        next.skillImpactFired = true;
        next.impactKeyframeReady = true;
        if (key === 'PUNCH_3') {
          next.hitStopTimer = 0.085;
          next.fovKick = 7.5;
          next.flashAlpha = Math.max(next.flashAlpha, 0.36);
          next.trauma = Math.min(1, next.trauma + 0.72);
        } else if (key === 'HARDENED_SMASH') {
          next.hitStopTimer = 0.105;
          next.fovKick = 9.5;
          next.flashAlpha = Math.max(next.flashAlpha, 0.44);
          next.trauma = Math.min(1, next.trauma + 0.88);
        } else if (key === 'WAR_CRY') {
          next.fovKick = 8.5;
          next.flashAlpha = Math.max(next.flashAlpha, 0.30);
          next.trauma = 1;
        } else {
          next.hitStopTimer = 0.052;
          next.fovKick = 4.8;
          next.flashAlpha = Math.max(next.flashAlpha, 0.16);
          next.trauma = Math.min(1, next.trauma + 0.48);
        }
      }
    }

    if (next.skillTimer <= 0) {
      next.activeSkill = 'NONE';
      next.skillDuration = 0;
      next.skillProgress = 0;
      next.skillImpactFired = false;
    }
  }

  if (next.activeSkill !== 'HARDENED_SMASH') {
    next.hardeningGlow = Math.max(0, next.hardeningGlow - dt / TITAN_CONFIG.smashHardeningGlowSec);
  }

  const drain = input.sprinting ? TITAN_CONFIG.sprintDrainPerSec : TITAN_CONFIG.passiveDrainPerSec;
  next.stamina = Math.max(0, next.stamina - drain * dt);
  next.cameraFovTarget = (input.sprinting ? 88 : 78) + next.fovKick;

  if (next.stamina <= 0) {
    return triggerTitanEject(next, 'stamina_empty');
  }

  return next;
}

export function getSkillLabel(id: TitanSkillId): string {
  switch (id) {
    case 'PUNCH_1':
      return 'Sağ Direkt';
    case 'PUNCH_2':
      return 'Sol Aparkat';
    case 'PUNCH_3':
      return 'Çift El Balyoz';
    case 'HARDENED_SMASH':
      return 'Sertleşme Yumruğu';
    case 'WAR_CRY':
      return 'Savaş Kükremesi';
    case 'EJECT':
      return 'Enseden Çıkış';
    default:
      return 'Hazır';
  }
}
