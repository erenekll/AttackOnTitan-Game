import test from 'node:test';
import assert from 'node:assert/strict';
import {
  JETPACK_CONFIG,
  TITAN_CONFIG,
  TRANSFORM_TIMINGS,
  computeJetpackStep,
  createInitialAttackTitanState,
  startTransformation,
  stepAttackTitan,
  triggerHardenedSmash,
  triggerTitanEject,
  triggerTitanPunch,
  triggerWarCry,
  type AttackTitanState,
} from './attackTitan.ts';

test('jetpack lifts player upward while holding Space with gas', () => {
  const step = computeJetpackStep({
    gas: 100,
    holdingSpace: true,
    onGround: true,
    currentVy: 0,
    gravity: 22,
    dt: 0.016,
  });
  assert.equal(step.active, true);
  assert.equal(step.steamActive, true);
  assert.ok(step.nextVy >= JETPACK_CONFIG.liftOffImpulse);
  assert.ok(step.nextGas < 100);
});

test('jetpack stops safely when gas is empty', () => {
  const step = computeJetpackStep({
    gas: 0.1,
    holdingSpace: true,
    onGround: false,
    currentVy: 4,
    gravity: 22,
    dt: 0.016,
  });
  assert.equal(step.active, false);
  assert.equal(step.steamActive, false);
  assert.equal(step.nextVy, 4);
  assert.equal(step.gasBurned, 0);
});

test('transformation sequence runs bite -> 0.15x hit-stop -> lightning FOV 50..100 -> roar -> playable TITAN', () => {
  let s = createInitialAttackTitanState();
  s = startTransformation(s);
  assert.equal(s.form, 'TRANSFORMING');
  assert.equal(s.transformPhase, 'BITE_HAND');

  // Advance into HIT_STOP
  s = stepAttackTitan(s, { rawDt: 0.08, sprinting: false });
  while (s.transformTime < TRANSFORM_TIMINGS.biteEnd + 0.04) {
    s = stepAttackTitan(s, { rawDt: 0.04, sprinting: false });
  }
  assert.equal(s.transformPhase, 'HIT_STOP');
  assert.equal(s.timeScale, TRANSFORM_TIMINGS.hitStopScale);
  assert.equal(s.lightningActive, true);
  assert.ok(s.flashAlpha > 0.8);

  // Advance into LIGHTNING_STRIKE
  while (s.transformTime < TRANSFORM_TIMINGS.hitStopEnd + 0.5) {
    s = stepAttackTitan(s, { rawDt: 0.05, sprinting: false });
  }
  assert.equal(s.transformPhase, 'LIGHTNING_STRIKE');
  assert.equal(s.timeScale, 1);
  assert.ok(s.cameraFovTarget > TRANSFORM_TIMINGS.fovStart);

  // Advance into RISE_ROAR (roar pulse fires once on entry)
  let sawRoarPulse = false;
  while (s.transformPhase !== 'COMPLETE') {
    s = stepAttackTitan(s, { rawDt: 0.08, sprinting: false });
    if (s.roarPulseReady) sawRoarPulse = true;
  }
  assert.equal(sawRoarPulse, true);
  assert.equal(s.form, 'TITAN');
  assert.equal(s.titanScale, 1);
});

test('playable Attack Titan supports 3-hit punch combo', () => {
  let s: AttackTitanState = { ...createInitialAttackTitanState(), form: 'TITAN', transformPhase: 'COMPLETE' };
  s = triggerTitanPunch(s);
  assert.equal(s.activeSkill, 'PUNCH_1');
  assert.equal(s.comboStep, 1);
  assert.equal(s.punchImpactReady, true);

  s = stepAttackTitan(s, { rawDt: 0.08, sprinting: false });
  while (s.skillTimer > 0) s = stepAttackTitan(s, { rawDt: 0.08, sprinting: false });

  s = triggerTitanPunch(s);
  assert.equal(s.activeSkill, 'PUNCH_2');
  assert.equal(s.comboStep, 2);

  while (s.skillTimer > 0) s = stepAttackTitan(s, { rawDt: 0.08, sprinting: false });

  s = triggerTitanPunch(s);
  assert.equal(s.activeSkill, 'PUNCH_3');
  assert.equal(s.comboStep, 3);
});

test('Hardened Smash and War Cry enforce cooldowns and set glow/stun pulses', () => {
  let s: AttackTitanState = { ...createInitialAttackTitanState(), form: 'TITAN', transformPhase: 'COMPLETE' };
  s = triggerHardenedSmash(s);
  assert.equal(s.activeSkill, 'HARDENED_SMASH');
  assert.equal(s.hardeningGlow, 1);
  assert.equal(s.smashImpactReady, true);
  assert.equal(s.smashCooldown, TITAN_CONFIG.smashCooldownSec);

  // Calling again while on cooldown should not re-trigger
  const blocked = triggerHardenedSmash({ ...s, smashImpactReady: false });
  assert.equal(blocked.smashImpactReady, false);

  s = triggerWarCry(s);
  assert.equal(s.activeSkill, 'WAR_CRY');
  assert.equal(s.roarPulseReady, true);
  assert.equal(s.roarCooldown, TITAN_CONFIG.roarCooldownSec);
  assert.equal(s.trauma, 1);
});

test('stamina depletion automatically ejects Eren back to HUMAN form', () => {
  let s: AttackTitanState = {
    ...createInitialAttackTitanState(),
    form: 'TITAN',
    transformPhase: 'COMPLETE',
    stamina: 0.2,
  };
  s = stepAttackTitan(s, { rawDt: 0.1, sprinting: true });
  assert.equal(s.form, 'HUMAN');
  assert.equal(s.ejectTriggered, true);
  assert.equal(s.titanScale, 0);

  // Manual eject also works
  const t = { ...createInitialAttackTitanState(), form: 'TITAN' as const, transformPhase: 'COMPLETE' as const };
  const ejected = triggerTitanEject(t, 'manual');
  assert.equal(ejected.form, 'HUMAN');
  assert.equal(ejected.ejectTriggered, true);
});

test('contact-frame impactKeyframeReady fires once with hit-stop and FOV kick', () => {
  let s: AttackTitanState = { ...createInitialAttackTitanState(), form: 'TITAN', transformPhase: 'COMPLETE' };
  s = triggerHardenedSmash(s);
  assert.equal(s.skillImpactFired, false);
  assert.equal(s.impactKeyframeReady, false);

  let impactCount = 0;
  let sawHitStop = false;
  let maxFovKick = 0;
  let impactProgress = -1;

  for (let i = 0; i < 60 && s.activeSkill === 'HARDENED_SMASH'; i++) {
    s = stepAttackTitan(s, { rawDt: 0.03, sprinting: false });
    if (s.impactKeyframeReady) {
      impactCount += 1;
      impactProgress = s.skillProgress;
      sawHitStop = s.hitStopTimer > 0;
      assert.equal(s.impactFlashHex, '#63e3ff');
    }
    if (s.fovKick > maxFovKick) maxFovKick = s.fovKick;
  }

  assert.equal(impactCount, 1);
  assert.ok(impactProgress >= TITAN_CONFIG.punchImpactFrac.HARDENED_SMASH);
  assert.equal(sawHitStop, true);
  assert.ok(maxFovKick >= 7.0);
});

