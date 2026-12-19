import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMBO_HITS,
  COMBO_WINDOW_SEC,
  createComboState,
  resetComboState,
  triggerComboAttack,
  updateComboState,
} from './combatCombo';

test('chains 1 -> 2 -> 3 -> 1 inside combo window', () => {
  const s = createComboState();
  assert.equal(triggerComboAttack(s), 1);
  assert.equal(s.activeStep, 1);

  const fin1 = updateComboState(s, COMBO_HITS[1].duration + 0.01);
  assert.equal(fin1.finishedStep, 1);
  assert.equal(s.activeStep, 0);
  assert.ok(s.windowTimer > 0);

  assert.equal(triggerComboAttack(s), 2);
  updateComboState(s, COMBO_HITS[2].duration + 0.01);
  assert.equal(triggerComboAttack(s), 3);
  updateComboState(s, COMBO_HITS[3].duration + 0.01);
  assert.equal(s.windowTimer, 0);
  assert.equal(triggerComboAttack(s), 1);
});

test('buffers follow-up click during swing and auto-advances on cancel window', () => {
  const s = createComboState();
  assert.equal(triggerComboAttack(s), 1);

  // Advance to 50% of hit 1 and buffer click for hit 2
  updateComboState(s, COMBO_HITS[1].duration * 0.5);
  assert.equal(triggerComboAttack(s), null);
  assert.equal(s.queuedNext, true);

  // Advance past 72% cancel threshold -> auto-chains into hit 2
  const res = updateComboState(s, COMBO_HITS[1].duration * 0.25);
  assert.equal(res.finishedStep, 1);
  assert.equal(res.startedStep, 2);
  assert.equal(s.activeStep, 2);
  assert.equal(s.queuedNext, false);
});

test('resets back to hit 1 after combo window expires', () => {
  const s = createComboState();
  triggerComboAttack(s);
  updateComboState(s, COMBO_HITS[1].duration + 0.01);
  updateComboState(s, COMBO_WINDOW_SEC + 0.05);
  assert.equal(s.lastCompletedStep, 0);
  assert.equal(triggerComboAttack(s), 1);
});

test('forceStep starts finisher 3 immediately and reset clears everything', () => {
  const s = createComboState();
  assert.equal(triggerComboAttack(s, 3), 3);
  assert.equal(COMBO_HITS[3].stateName, 'COMBO_3');
  resetComboState(s);
  assert.equal(s.activeStep, 0);
  assert.equal(s.windowTimer, 0);
  assert.equal(s.queuedNext, false);
});
