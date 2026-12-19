import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceWoundRingBuffer,
  computeAlignedSlashAngleDeg,
  createKasirgaState,
  evaluateKasirgaCurve,
  KASIRGA_CONSTANTS,
  updateKasirgaState,
} from './kasirgaKinetics';

test('Kasırga hold_time transitions WINDUP -> ACCEL -> OVERDRIVE with rising FOV', () => {
  const state = createKasirgaState();

  const s1 = updateKasirgaState(state, { isHolding: true, dt: 0.2, gas: 100 });
  assert.equal(s1.phase, 'WINDUP');
  assert.ok(state.torque > 0 && state.torque < 0.4);
  assert.ok(state.targetFovDeg >= 72 && state.targetFovDeg < 78);

  const s2 = updateKasirgaState(state, { isHolding: true, dt: 0.5, gas: 90 });
  assert.equal(s2.phase, 'ACCEL');
  assert.ok(state.targetFovDeg > 78 && state.targetFovDeg < 90);
  assert.ok(state.speedLineIntensity > 0.25);

  const s3 = updateKasirgaState(state, { isHolding: true, dt: 0.65, gas: 80 });
  assert.equal(s3.phase, 'OVERDRIVE');
  assert.equal(s3.enteredOverdrive, true);
  assert.equal(state.shockPulse, true);
  assert.ok(state.targetFovDeg > 89 && state.targetFovDeg <= KASIRGA_CONSTANTS.maxFovDeg);
  assert.ok(state.ribbonThickness >= 2.0);
  assert.ok(state.helixDensity >= 0.78);
});

test('releasing Kasırga preserves decaying inertia instead of snapping to zero', () => {
  const state = createKasirgaState();
  updateKasirgaState(state, { isHolding: true, dt: 1.25, gas: 100 });
  const peakSpin = state.angularSpeedDegSec;
  assert.ok(peakSpin > 750);

  const rel = updateKasirgaState(state, { isHolding: false, dt: 0.08, gas: 80 });
  assert.equal(rel.phase, 'DECAY');
  assert.ok(state.inertiaRollSpeedDegSec > 100);
  assert.ok(state.inertiaRollSpeedDegSec < peakSpin);

  // Decay over time returns cleanly to IDLE
  for (let i = 0; i < 30; i++) {
    updateKasirgaState(state, { isHolding: false, dt: 0.1, gas: 80 });
  }
  assert.equal(state.phase, 'IDLE');
  assert.equal(state.inertiaRollSpeedDegSec, 0);
});

test('gas depletion and obstacle collision trigger safe exit/cancel', () => {
  const state = createKasirgaState();
  updateKasirgaState(state, { isHolding: true, dt: 0.6, gas: 100 });

  const gasOut = updateKasirgaState(state, { isHolding: true, dt: 0.1, gas: 0 });
  assert.equal(gasOut.cancelled, true);
  assert.equal(gasOut.cancelReason, 'gas_empty');
  assert.equal(state.isHolding, false);

  updateKasirgaState(state, { isHolding: true, dt: 0.5, gas: 60 });
  const obs = updateKasirgaState(state, {
    isHolding: true,
    dt: 0.05,
    gas: 55,
    hitObstacle: true,
  });
  assert.equal(obs.cancelled, true);
  assert.equal(obs.cancelReason, 'obstacle');
  assert.equal(state.overdriveActive, false);
});

test('evaluateKasirgaCurve respects 72..94 FOV range', () => {
  const low = evaluateKasirgaCurve(0, 100);
  const mid = evaluateKasirgaCurve(0.75, 100);
  const high = evaluateKasirgaCurve(3.0, 100);
  assert.equal(low.fovDeg, 72);
  assert.ok(mid.fovDeg > 78 && mid.fovDeg < 91);
  assert.ok(high.fovDeg > 93 && high.fovDeg <= 94);
});

test('computeAlignedSlashAngleDeg projects blade_tangent onto surface normal plane', () => {
  const horiz = computeAlignedSlashAngleDeg({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  assert.ok(Math.abs(horiz) < 1);
  const diag = computeAlignedSlashAngleDeg({ x: 1, y: 1, z: 0 }, { x: 0, y: 0, z: 1 });
  assert.ok(Math.abs(diag - 45) < 1);
});

test('advanceWoundRingBuffer caps active decals and evicts oldest first', () => {
  const pool: number[] = [];
  let evictedCount = 0;
  for (let i = 1; i <= 32; i++) {
    const res = advanceWoundRingBuffer(pool, 28, i);
    if (res.evicted !== null) evictedCount++;
  }
  assert.equal(pool.length, 28);
  assert.equal(evictedCount, 4);
  assert.equal(pool[0], 5);
  assert.equal(pool[27], 32);
});
