export type ComboStep = 0 | 1 | 2 | 3;

export interface ComboState {
  /** Currently playing hit (1..3), or 0 when idle/ready. */
  activeStep: ComboStep;
  /** Elapsed time inside the currently playing hit (seconds). */
  timer: number;
  /** Duration of the currently playing hit (seconds). */
  duration: number;
  /** Next hit queued via click/key during the current swing. */
  queuedNext: boolean;
  /** Last completed hit (1..3) kept during the chain window. */
  lastCompletedStep: ComboStep;
  /** Remaining window (seconds) to continue chaining into the next hit. */
  windowTimer: number;
  /** True once the current hit already emitted its forward lunge impulse. */
  lungeApplied: boolean;
}

export interface ComboHitMeta {
  step: 1 | 2 | 3;
  stateName: 'COMBO_1' | 'COMBO_2' | 'COMBO_3';
  labelTr: string;
  duration: number;
  forwardLunge: number;
  upwardLift: number;
  reachBonus: number;
}

export const COMBO_WINDOW_SEC = 0.78;

export const COMBO_HITS: Record<1 | 2 | 3, ComboHitMeta> = {
  1: {
    step: 1,
    stateName: 'COMBO_1',
    labelTr: 'Çapraz Çift Kesim (1/3)',
    duration: 0.42,
    forwardLunge: 9.5,
    upwardLift: 0.0,
    reachBonus: 1.0,
  },
  2: {
    step: 2,
    stateName: 'COMBO_2',
    labelTr: 'Ters Yükselen Kesim (2/3)',
    duration: 0.46,
    forwardLunge: 11.2,
    upwardLift: 4.8,
    reachBonus: 1.2,
  },
  3: {
    step: 3,
    stateName: 'COMBO_3',
    labelTr: 'Levi Kasırga Bitirici (3/3)',
    duration: 0.62,
    forwardLunge: 15.8,
    upwardLift: 5.6,
    reachBonus: 2.0,
  },
};

export function createComboState(): ComboState {
  return {
    activeStep: 0,
    timer: 0,
    duration: 0,
    queuedNext: false,
    lastCompletedStep: 0,
    windowTimer: 0,
    lungeApplied: false,
  };
}

/**
 * Triggers the next hit in the 3-step blade combo.
 * If called mid-swing (past 22% of the animation), queues the follow-up hit seamlessly.
 * Returns the newly started hit step (1..3), or null if only buffered.
 */
export function triggerComboAttack(state: ComboState, forceStep?: 1 | 2 | 3): 1 | 2 | 3 | null {
  if (forceStep !== undefined) {
    const meta = COMBO_HITS[forceStep];
    state.activeStep = forceStep;
    state.timer = 0;
    state.duration = meta.duration;
    state.queuedNext = false;
    state.windowTimer = 0;
    state.lungeApplied = false;
    return forceStep;
  }

  if (state.activeStep !== 0) {
    const progress = state.duration > 0 ? state.timer / state.duration : 1;
    if (progress >= 0.18 && state.activeStep < 3) {
      state.queuedNext = true;
    } else if (progress >= 0.68 && state.activeStep === 3) {
      state.queuedNext = true;
    }
    return null;
  }

  const nextStep: 1 | 2 | 3 =
    state.windowTimer > 0 && state.lastCompletedStep === 1
      ? 2
      : state.windowTimer > 0 && state.lastCompletedStep === 2
        ? 3
        : 1;

  const meta = COMBO_HITS[nextStep];
  state.activeStep = nextStep;
  state.timer = 0;
  state.duration = meta.duration;
  state.queuedNext = false;
  state.windowTimer = 0;
  state.lungeApplied = false;
  return nextStep;
}

/**
 * Advances the combo timer by dt seconds.
 * Returns the step that just auto-started from buffer (if any), plus normalized progress (0..1).
 */
export function updateComboState(
  state: ComboState,
  dt: number
): { startedStep: 1 | 2 | 3 | null; finishedStep: ComboStep; progress: number } {
  const safeDt = Math.max(0, dt);

  if (state.activeStep === 0) {
    if (state.windowTimer > 0) {
      state.windowTimer = Math.max(0, state.windowTimer - safeDt);
      if (state.windowTimer === 0) {
        state.lastCompletedStep = 0;
      }
    }
    return { startedStep: null, finishedStep: 0, progress: 0 };
  }

  state.timer += safeDt;
  const allowCancel = state.queuedNext && state.timer >= state.duration * 0.72;
  if (state.timer >= state.duration || allowCancel) {
    const completed = state.activeStep;
    const wasQueued = state.queuedNext;
    state.lastCompletedStep = completed;
    state.activeStep = 0;
    state.timer = 0;
    state.duration = 0;
    state.queuedNext = false;
    state.lungeApplied = false;

    if (wasQueued) {
      const nextStep: 1 | 2 | 3 = completed === 1 ? 2 : completed === 2 ? 3 : 1;
      const meta = COMBO_HITS[nextStep];
      state.activeStep = nextStep;
      state.timer = 0;
      state.duration = meta.duration;
      state.windowTimer = 0;
      return { startedStep: nextStep, finishedStep: completed, progress: 0 };
    }

    state.windowTimer = completed === 3 ? 0 : COMBO_WINDOW_SEC;
    if (completed === 3) state.lastCompletedStep = 0;
    return { startedStep: null, finishedStep: completed, progress: 0 };
  }

  return {
    startedStep: null,
    finishedStep: 0,
    progress: state.duration > 0 ? Math.min(1, state.timer / state.duration) : 0,
  };
}

export function resetComboState(state: ComboState): void {
  state.activeStep = 0;
  state.timer = 0;
  state.duration = 0;
  state.queuedNext = false;
  state.lastCompletedStep = 0;
  state.windowTimer = 0;
  state.lungeApplied = false;
}
