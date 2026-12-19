import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyJointHit,
  createTitanDamageState,
  getTitanPoseDropFactor,
  TITAN_MAX_WOUNDS,
  TITAN_WOUND_MAX_LIFE,
  updateTitanDamage,
} from './titanCombat';

test('cutting left knee forces Titan to kneel left and adds regenerating wound', () => {
  const s = createTitanDamageState();
  const res = applyJointHit(s, 'l_knee', -24);
  assert.equal(res.killed, false);
  assert.equal(res.newPose, 'kneel_left');
  assert.equal(s.poseMode, 'kneel_left');
  assert.ok(s.staggerTimer > 4.0);
  assert.equal(s.wounds.length, 1);
  assert.equal(s.wounds[0].zone, 'l_knee');
  assert.ok(getTitanPoseDropFactor(s.poseMode) > 0.3);
});

test('cutting both legs triggers full stagger fall', () => {
  const s = createTitanDamageState();
  applyJointHit(s, 'l_ankle');
  const res = applyJointHit(s, 'r_knee');
  assert.equal(res.newPose, 'stagger_fall');
  assert.ok(getTitanPoseDropFactor(s.poseMode) > 0.5);
  assert.equal(s.wounds.length, 2);
});

test('cutting nape is lethal even when kneeling', () => {
  const s = createTitanDamageState();
  applyJointHit(s, 'l_knee');
  const res = applyJointHit(s, 'nape');
  assert.equal(res.killed, true);
});

test('arm recoil does not cancel kneeling state', () => {
  const s = createTitanDamageState();
  applyJointHit(s, 'r_knee');
  const res = applyJointHit(s, 'l_shoulder');
  assert.equal(res.newPose, 'kneel_right');
});

test('stagger and slash wounds regenerate after timers expire', () => {
  const s = createTitanDamageState();
  applyJointHit(s, 'l_knee');
  const mid = updateTitanDamage(s, 3.0);
  assert.equal(mid.recovered, false);
  assert.equal(s.wounds.length, 1);

  const end = updateTitanDamage(s, TITAN_WOUND_MAX_LIFE);
  assert.equal(end.recovered, true);
  assert.equal(s.poseMode, 'normal');
  assert.equal(s.wounds.length, 0);
  assert.equal(end.expiredWoundIds.length, 1);
});

test('wound list caps at TITAN_MAX_WOUNDS', () => {
  const s = createTitanDamageState();
  let removed = 0;
  for (let i = 0; i < TITAN_MAX_WOUNDS + 4; i++) {
    removed += applyJointHit(s, 'torso').expiredWoundIds.length;
  }
  assert.equal(s.wounds.length, TITAN_MAX_WOUNDS);
  assert.equal(removed, 4);
});
