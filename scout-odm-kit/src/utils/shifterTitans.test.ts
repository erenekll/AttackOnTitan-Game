import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHIFTER_ORDER,
  SHIFTER_ROSTER,
  applyArmoredPlateDamage,
  computeArmoredDefensePct,
  computeBoulderBarrageRays,
  createArmoredPlateState,
  resolveFemaleCrystalHit,
  stepColossalSteamShield,
  triggerArmorShed,
} from './shifterTitans';

test('SHIFTER_ROSTER contains all 5 playable shifters matching spec table', () => {
  assert.deepEqual(SHIFTER_ORDER, ['attack', 'beast', 'armored', 'female', 'colossal']);
  assert.equal(SHIFTER_ROSTER.beast.stats.heightM, 17);
  assert.equal(SHIFTER_ROSTER.beast.stats.maxHp, 1800);
  assert.equal(SHIFTER_ROSTER.beast.stats.defensePct, 15);
  assert.equal(SHIFTER_ROSTER.armored.stats.heightM, 15);
  assert.equal(SHIFTER_ROSTER.armored.stats.maxHp, 2600);
  assert.equal(SHIFTER_ROSTER.armored.stats.defensePct, 75);
  assert.equal(SHIFTER_ROSTER.female.stats.heightM, 14);
  assert.equal(SHIFTER_ROSTER.female.stats.maxHp, 1900);
  assert.equal(SHIFTER_ROSTER.female.stats.defensePct, 30);
  assert.equal(SHIFTER_ROSTER.colossal.stats.heightM, 60);
  assert.equal(SHIFTER_ROSTER.colossal.stats.maxHp, 5000);
  assert.equal(SHIFTER_ROSTER.colossal.stats.defensePct, 50);
  for (const id of SHIFTER_ORDER) {
    assert.ok(SHIFTER_ROSTER[id].humanSkills.length >= 3);
    assert.ok(SHIFTER_ROSTER[id].titanSkills.length >= 3);
    assert.ok(SHIFTER_ROSTER[id].audioHooks.length >= 3);
  }
});

test('Armored Titan plates block 75% damage until broken and shed raises speed +45%', () => {
  const st = createArmoredPlateState();
  assert.equal(computeArmoredDefensePct(st, 'chest'), 75);
  const blocked = applyArmoredPlateDamage(st, 'chest', 100, false);
  assert.equal(blocked.hpDamage, 25);
  assert.equal(blocked.plateBrokenNow, false);

  const breakHit = applyArmoredPlateDamage(st, 'chest', 200, true);
  assert.equal(breakHit.plateBrokenNow, true);
  assert.equal(computeArmoredDefensePct(st, 'chest'), 0);
  const exposed = applyArmoredPlateDamage(st, 'chest', 100, false);
  assert.equal(exposed.hpDamage, 100);

  const shed = triggerArmorShed(st);
  assert.equal(shed.triggered, true);
  assert.equal(shed.speedMultiplier, 1.45);
  assert.equal(shed.newDefensePct, 25);
  assert.equal(computeArmoredDefensePct(st, 'arms'), 25);
});

test('Female Titan crystallization raises defense to 95% and deflects blades', () => {
  const defHit = resolveFemaleCrystalHit('nape', 'nape', 200);
  assert.equal(defHit.deflected, true);
  assert.equal(defHit.defensePct, 95);
  assert.equal(defHit.hpDamage, 10);

  const openHit = resolveFemaleCrystalHit('nape', 'leg', 200);
  assert.equal(openHit.deflected, false);
  assert.equal(openHit.defensePct, 30);
  assert.equal(openHit.hpDamage, 140);
});

test('Colossal Titan steam shield detaches nearby ODM hooks and gradually melts HP', () => {
  const res = stepColossalSteamShield(5000, 5000, true, 1.0, 24);
  assert.ok(res.nextHp < 5000);
  assert.ok(res.nextMaxHp < 5000);
  assert.equal(res.detachesOdm, true);
  assert.ok(res.burnDps > 0);
  assert.ok(res.pushForce > 0);

  const far = stepColossalSteamShield(5000, 5000, true, 1.0, 80);
  assert.equal(far.detachesOdm, false);
  assert.equal(far.burnDps, 0);
});

test('Beast Titan boulder barrage generates bounded cone rays', () => {
  const rays = computeBoulderBarrageRays(12, 0.36, 92);
  assert.equal(rays.length, 12);
  for (const r of rays) {
    assert.ok(Math.abs(r.yawOffsetRad) <= 0.36);
    assert.ok(r.speed >= 80);
  }
});
