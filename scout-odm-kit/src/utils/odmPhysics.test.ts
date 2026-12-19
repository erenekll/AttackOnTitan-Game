import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canSliceNape,
  computeDynamicFov,
  computeHookMidpoint,
  computeModelTilt,
  resolveAnimState,
  simulateOdmFrame,
} from './odmPhysics';

test('computeDynamicFov maps 0..48+ m/s to 75..95 degrees', () => {
  assert.equal(computeDynamicFov(0), 75);
  assert.equal(computeDynamicFov(24), 85);
  assert.equal(computeDynamicFov(48), 95);
  assert.equal(computeDynamicFov(72), 95);
  assert.equal(computeDynamicFov(-10), 75);
});

test('resolveAnimState respects exact priority order', () => {
  assert.equal(
    resolveAnimState({ speed: 0, onFloor: true, leftHookActive: false, rightHookActive: false, isSlashing: false }),
    'IDLE'
  );
  assert.equal(
    resolveAnimState({ speed: 9, onFloor: true, leftHookActive: false, rightHookActive: false, isSlashing: false }),
    'RUN'
  );
  assert.equal(
    resolveAnimState({ speed: 12, onFloor: false, leftHookActive: false, rightHookActive: false, isSlashing: false }),
    'AIR_GLIDE'
  );
  assert.equal(
    resolveAnimState({ speed: 25, onFloor: false, leftHookActive: true, rightHookActive: false, isSlashing: false }),
    'GRAPPLE_PULL'
  );
  assert.equal(
    resolveAnimState({ speed: 35, onFloor: false, leftHookActive: true, rightHookActive: true, isSlashing: true }),
    'SPIN_SLASH'
  );
});

test('computeHookMidpoint averages dual anchor coordinates', () => {
  assert.deepEqual(computeHookMidpoint({ x: -30, y: -20 }, { x: 30, y: -40 }), { x: 0, y: -30 });
});

test('canSliceNape enforces 22 m/s threshold', () => {
  assert.equal(canSliceNape(21.9), false);
  assert.equal(canSliceNape(22.0), true);
  assert.equal(canSliceNape(42.5), true);
});

test('computeModelTilt banks properly during grapple pull and run', () => {
  const idle = computeModelTilt({ state: 'IDLE', speed: 0, verticalVelocity: 0, lateralVelocity: 0 });
  assert.equal(idle.pitchDeg, 0);
  assert.equal(idle.rollDeg, 0);

  const grapple = computeModelTilt({ state: 'GRAPPLE_PULL', speed: 40, verticalVelocity: 5, lateralVelocity: 10 });
  assert.ok(grapple.pitchDeg < -20, `expected steep forward tuck, got ${grapple.pitchDeg}`);
  assert.ok(grapple.rollDeg < -10, `expected banking roll into velocity, got ${grapple.rollDeg}`);
});

test('simulateOdmFrame computes midpoint pull and gas boost speed increase', () => {
  const res = simulateOdmFrame({
    speed: 14,
    verticalVelocity: 2,
    lateralVelocity: 0,
    onFloor: false,
    leftHookActive: true,
    rightHookActive: true,
    isBoosting: true,
    isSlashing: false,
  });
  assert.equal(res.state, 'GRAPPLE_PULL');
  assert.equal(res.pullMode, 'MIDPOINT');
  assert.equal(res.effectiveSpeed, 28);
  assert.equal(res.napeCutAllowed, true);
  assert.ok(res.fovDeg > 85 && res.fovDeg < 90);
});
