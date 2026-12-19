export type ShifterId = 'attack' | 'beast' | 'armored' | 'female' | 'colossal';
export type ShifterFormPreview = 'human' | 'titan';
export type ArmoredPlateZone = 'chest' | 'arms' | 'legs' | 'nape';
export type FemaleCrystalZone = 'nape' | 'hand' | 'leg' | 'none';

export interface ShifterSkillInfo {
  key: string;
  name: string;
  desc: string;
  cooldownSec: number;
  vfxTag: string;
}

export interface ShifterStats {
  heightM: number;
  maxHp: number;
  defensePct: number;
  speedRating: string;
  speedMult: number;
  walkSpeed: number;
  sprintSpeed: number;
  maxStamina: number;
  napeTrait: string;
  hpBarPct: number;
  armorBarPct: number;
  speedBarPct: number;
  staminaBarPct: number;
}

export interface ShifterDefinition {
  id: ShifterId;
  titanName: string;
  titanNameEn: string;
  humanName: string;
  archetype: string;
  accentHex: string;
  summary: string;
  humanSummary: string;
  humanTraits: string[];
  humanSkills: ShifterSkillInfo[];
  titanSkills: ShifterSkillInfo[];
  stats: ShifterStats;
  audioHooks: string[];
}

export const SHIFTER_ORDER: ShifterId[] = ['attack', 'beast', 'armored', 'female', 'colossal'];

export const SHIFTER_ROSTER: Record<ShifterId, ShifterDefinition> = {
  attack: {
    id: 'attack',
    titanName: 'Savaş Titanı',
    titanNameEn: 'Attack Titan',
    humanName: 'Eren Yeager',
    archetype: 'Yakın Dövüş / Dengeli',
    accentHex: '#4bff88',
    summary: 'Yüksek öfke ve kristal sertleşme kombolarıyla yakın mesafe yıkıcısı.',
    humanSummary: 'Keşif Birliği izcisi; yüksek azim, dengeli ODM hızı ve Kasırga Bitirici ustası.',
    humanTraits: ['Dengeli ODM Hızı', 'Kasırga Bitirici (F)', 'Space Gaz Jetpack', 'T ile Sarı Yıldırım Dönüşümü'],
    humanSkills: [
      { key: 'Sol Tık', name: 'İkili Bıçak Kombo', desc: 'Çift kılıçla hızlı 3 aşamalı kesim.', cooldownSec: 0, vfxTag: 'slash' },
      { key: 'Q / E', name: 'ODM Çift Kanca', desc: 'Binalara veya Titanlara kanca atıp çekil.', cooldownSec: 0, vfxTag: 'grapple' },
      { key: 'F', name: 'Kasırga Bitirici', desc: 'Basılı tutunca hızlanan sarmal ense kesimi.', cooldownSec: 0, vfxTag: 'kasirga' },
      { key: 'T', name: 'Sarı Yıldırım Dönüşümü', desc: 'Elini ısırarak 15m Savaş Titanı olur.', cooldownSec: 0, vfxTag: 'lightning' },
    ],
    titanSkills: [
      { key: 'Sol Tık', name: '3\'lü Yumruk Kombo', desc: 'Sağ Direkt, Sol Aparkat, Çift El Balyoz.', cooldownSec: 0, vfxTag: 'punch' },
      { key: 'E', name: 'Sertleşmiş Kristal Yumruk', desc: 'Mavi kristal zırhla ileri atılıp 14 diken çıkarır.', cooldownSec: 5, vfxTag: 'crystal' },
      { key: 'Q', name: 'Savaş Kükremesi', desc: '4 şok halkası yayar, devleri sersemletir.', cooldownSec: 8.5, vfxTag: 'roar' },
      { key: 'Shift', name: 'Ağır Koşu / Çiğneme', desc: 'Yüksek hızda rakip devlerin içinden geçer.', cooldownSec: 0, vfxTag: 'sprint' },
    ],
    stats: {
      heightM: 15,
      maxHp: 1750,
      defensePct: 25,
      speedRating: 'Yüksek',
      speedMult: 1.0,
      walkSpeed: 13.5,
      sprintSpeed: 24.5,
      maxStamina: 100,
      napeTrait: 'Standart ense — sertleşmeyle geçici koruma',
      hpBarPct: 35,
      armorBarPct: 25,
      speedBarPct: 76,
      staminaBarPct: 78,
    },
    audioHooks: [
      'res://audio/transform_bite.wav',
      'res://audio/transform_lightning.wav',
      'res://audio/eren_titan_roar.wav',
      'res://audio/titan_punch.wav',
    ],
  },
  beast: {
    id: 'beast',
    titanName: 'Canavar Titan',
    titanNameEn: 'Beast Titan',
    humanName: 'Zeke Yeager',
    archetype: 'Menzilli / Kontrol',
    accentHex: '#e0a94d',
    summary: '17m kürklü dev; süpersonik kaya şarapneli yağmuru ve komuta kükremesiyle alan kontrolü.',
    humanSummary: 'Kraliyet kanlı stratejist; yüksek menzil algısı ve güçlü dönüşüm komutası.',
    humanTraits: ['Uzak Mesafe Nişan', 'Yüksek Dayanıklılık', 'Komuta Kükremesi Erişimi', 'T ile 17m Dönüşüm'],
    humanSkills: [
      { key: 'Sol Tık', name: 'Taktik Bıçak', desc: 'Temkinli yakın savunma kesimi.', cooldownSec: 0, vfxTag: 'slash' },
      { key: 'Q / E', name: 'ODM Kanca', desc: 'Yüksek görüş noktalarına tırmanış.', cooldownSec: 0, vfxTag: 'grapple' },
      { key: 'Space', name: 'Gaz Jetpack', desc: 'Basılı tutunca dikey yükselme.', cooldownSec: 0, vfxTag: 'jetpack' },
      { key: 'T', name: 'Canavar Dönüşümü', desc: '17m Canavar Titan formuna geçer.', cooldownSec: 0, vfxTag: 'lightning' },
    ],
    titanSkills: [
      { key: 'Sol Tık', name: 'Geniş Süpürme', desc: 'Uzun kollarla yarım daire savurma ve itiş.', cooldownSec: 0, vfxTag: 'sweep' },
      { key: 'E', name: 'Kaya Yağmuru', desc: 'Dev kayayı ezip konik şarapnel yağmuru fırlatır.', cooldownSec: 4.5, vfxTag: 'boulder_barrage' },
      { key: 'Q', name: 'Komuta Kükremesi', desc: 'Altın-kırmızı dalgayla saf titanları uyandırıp yönlendirir.', cooldownSec: 9.0, vfxTag: 'command_scream' },
      { key: 'R', name: 'Hassas Tekli Atış', desc: 'Uzak hedefe maksimum hızlı tek parça kaya fırlatır.', cooldownSec: 5.5, vfxTag: 'snipe' },
    ],
    stats: {
      heightM: 17,
      maxHp: 1800,
      defensePct: 15,
      speedRating: 'Orta-Düşük',
      speedMult: 0.85,
      walkSpeed: 11.2,
      sprintSpeed: 18.8,
      maxStamina: 120,
      napeTrait: 'Uzun kollar arkayı kısmen korur',
      hpBarPct: 36,
      armorBarPct: 15,
      speedBarPct: 48,
      staminaBarPct: 86,
    },
    audioHooks: [
      'res://audio/beast_roar.wav',
      'res://audio/rock_crush.wav',
      'res://audio/rock_throw_sonic.wav',
    ],
  },
  armored: {
    id: 'armored',
    titanName: 'Zırhlı Titan',
    titanNameEn: 'Armored Titan',
    humanName: 'Reiner Braun',
    archetype: 'Tank / Yıkıcı',
    accentHex: '#e3c878',
    summary: 'Kırılabilir kemik plakalarla %75 savunma; Koçbaşı hücumuyla surları parçalar.',
    humanSummary: 'Dayanıklı ön saflar askeri; ağır darbe toleransı ve yüksek çarpışma gücü.',
    humanTraits: ['Yüksek Direnç', 'Koçbaşı Hücum Eğilimi', 'Zırh Dökme Faz 2', 'T ile 15m Dönüşüm'],
    humanSkills: [
      { key: 'Sol Tık', name: 'Ağır Kesim', desc: 'Güçlü fakat kontrollü yakın saldırı.', cooldownSec: 0, vfxTag: 'slash' },
      { key: 'Q / E', name: 'ODM Kanca', desc: 'Cephe geçişi ve tutunma.', cooldownSec: 0, vfxTag: 'grapple' },
      { key: 'Space', name: 'Gaz Jetpack', desc: 'Yüksek sıçrama desteği.', cooldownSec: 0, vfxTag: 'jetpack' },
      { key: 'T', name: 'Zırhlı Dönüşüm', desc: '15m Zırhlı Titan formuna geçer.', cooldownSec: 0, vfxTag: 'lightning' },
    ],
    titanSkills: [
      { key: 'Sol Tık', name: 'Ağır Zırh Yumruğu', desc: '2 aşamalı krater açan ağır darbe / omuz vuruşu.', cooldownSec: 0, vfxTag: 'armor_punch' },
      { key: 'E', name: 'Koçbaşı Hücumu', desc: 'Sıcak buhar iziyle yüksek hızda ileri atılır.', cooldownSec: 6.0, vfxTag: 'charge' },
      { key: 'Q', name: 'Zırh Dökme (Faz 2)', desc: 'Dış plakaları patlatır: hız +%45, savunma %75 → %25.', cooldownSec: 12.0, vfxTag: 'armor_shed' },
      { key: 'Shift', name: 'Ağır Hücum Koşusu', desc: 'Yüksek kütleli koşu, toprak parçaları fırlatır.', cooldownSec: 0, vfxTag: 'sprint' },
    ],
    stats: {
      heightM: 15,
      maxHp: 2600,
      defensePct: 75,
      speedRating: 'Orta (Hücumda Çok Yüksek)',
      speedMult: 0.92,
      walkSpeed: 12.0,
      sprintSpeed: 29.0,
      maxStamina: 95,
      napeTrait: 'Zırh plakaları kırılmadan düşük hasar alır',
      hpBarPct: 52,
      armorBarPct: 75,
      speedBarPct: 68,
      staminaBarPct: 64,
    },
    audioHooks: [
      'res://audio/armor_step.wav',
      'res://audio/armor_charge_roar.wav',
      'res://audio/armor_crack.wav',
    ],
  },
  female: {
    id: 'female',
    titanName: 'Dişi Titan',
    titanNameEn: 'Female Titan',
    humanName: 'Annie Leonhart',
    archetype: 'Suikastçı / Çevik',
    accentHex: '#68d5ff',
    summary: '4 vuruşlu dövüş sanatları serisi, kristalize ense koruması ve çekim çığlığı.',
    humanSummary: 'Dövüş sanatları ustası; en çevik ODM dönüşleri ve kusursuz refleksler.',
    humanTraits: ['Çok Yüksek Çeviklik', 'Dövüş Sanatları Stili', 'Ense Kristalleşme', 'T ile 14m Dönüşüm'],
    humanSkills: [
      { key: 'Sol Tık', name: 'Hızlı Çift Kesim', desc: 'Çok seri yakın menzil bıçak darbeleri.', cooldownSec: 0, vfxTag: 'slash' },
      { key: 'Q / E', name: 'Çevik Kanca', desc: 'Hızlı yön değişimli ODM hareketi.', cooldownSec: 0, vfxTag: 'grapple' },
      { key: 'Space', name: 'Gaz Jetpack', desc: 'Atik hava kontrolü ve yükselme.', cooldownSec: 0, vfxTag: 'jetpack' },
      { key: 'T', name: 'Dişi Titan Dönüşümü', desc: '14m Dişi Titan formuna geçer.', cooldownSec: 0, vfxTag: 'lightning' },
    ],
    titanSkills: [
      { key: 'Sol Tık', name: 'Dövüş Sanatları (4\'lü)', desc: 'Yüksek tekme, döner tekme, dirsek, yere çarpma.', cooldownSec: 0, vfxTag: 'martial' },
      { key: 'E', name: 'Kristalize Koruma', desc: 'Ense/el/bacağı %95 savunmalı kristal zırhla kaplar.', cooldownSec: 6.5, vfxTag: 'crystallize' },
      { key: 'Q', name: 'Çekim Çığlığı', desc: 'Tiz şok dalgalarıyla saf titanları kendine çeker.', cooldownSec: 9.5, vfxTag: 'attract_scream' },
      { key: 'Shift', name: 'Akrobatik Koşu & Sıçrama', desc: 'Hızlı ileri/yukarı leap attack sıçraması.', cooldownSec: 0, vfxTag: 'leap' },
    ],
    stats: {
      heightM: 14,
      maxHp: 1900,
      defensePct: 30,
      speedRating: 'Çok Yüksek',
      speedMult: 1.24,
      walkSpeed: 16.5,
      sprintSpeed: 31.0,
      maxStamina: 135,
      napeTrait: 'Ense kristallenebilir (Geçici %95 koruma)',
      hpBarPct: 38,
      armorBarPct: 30,
      speedBarPct: 96,
      staminaBarPct: 95,
    },
    audioHooks: [
      'res://audio/female_scream.wav',
      'res://audio/crystal_harden.wav',
      'res://audio/martial_hit.wav',
    ],
  },
  colossal: {
    id: 'colossal',
    titanName: 'Devasa Titan',
    titanNameEn: 'Colossal Titan',
    humanName: 'Bertholdt Hoover',
    archetype: 'Felaket / Boss',
    accentHex: '#ff693d',
    summary: '60m sur yüksekliğinde yıkım devi; nükleer mantar bulutu dönüşümü ve kavurucu buhar kalkanı.',
    humanSummary: 'Sakin ama yıkıcı güç; dönüşüm anında 100m yarıçapında nükleer şok dalgası yaratır.',
    humanTraits: ['Nükleer Dönüşüm Patlaması', '60m Dev Boy', 'Kavurucu Buhar Kalkanı', 'T ile 60m Dönüşüm'],
    humanSkills: [
      { key: 'Sol Tık', name: 'Savunma Kesimi', desc: 'Mesafeyi koruyan standart ODM hamlesi.', cooldownSec: 0, vfxTag: 'slash' },
      { key: 'Q / E', name: 'ODM Kanca', desc: 'Sur tepesine hızlı konumlanma.', cooldownSec: 0, vfxTag: 'grapple' },
      { key: 'Space', name: 'Gaz Jetpack', desc: 'Yüksekte patlama hazırlığı.', cooldownSec: 0, vfxTag: 'jetpack' },
      { key: 'T', name: 'Nükleer Dönüşüm', desc: 'Mantar bulutuyla 60m Devasa Titan olur.', cooldownSec: 0, vfxTag: 'nuke' },
    ],
    titanSkills: [
      { key: 'Sol Tık', name: 'Yıkıcı El Süpürmesi', desc: 'Çatıları ve sur üstünü tek hamlede temizler.', cooldownSec: 0, vfxTag: 'colossal_sweep' },
      { key: 'E', name: 'Kavurucu Buhar Kalkanı', desc: 'ODM halatlarını söker, yakma DoT verir (HP eritir).', cooldownSec: 8.0, vfxTag: 'steam_shield' },
      { key: 'Q', name: 'Deprem Adımı', desc: 'Geniş sismik şok dalgasıyla çevreyi sersemletir.', cooldownSec: 10.0, vfxTag: 'seismic_stomp' },
      { key: 'Shift', name: 'Ağır İlerleyiş', desc: 'Yavaş fakat durdurulamaz adım sarsıntısı.', cooldownSec: 0, vfxTag: 'sprint' },
    ],
    stats: {
      heightM: 60,
      maxHp: 5000,
      defensePct: 50,
      speedRating: 'Çok Düşük',
      speedMult: 0.42,
      walkSpeed: 6.2,
      sprintSpeed: 9.0,
      maxStamina: 75,
      napeTrait: 'Sadece aşırı yüksek ODM rotalarıyla ulaşılabilir',
      hpBarPct: 100,
      armorBarPct: 50,
      speedBarPct: 22,
      staminaBarPct: 38,
    },
    audioHooks: [
      'res://audio/colossal_nuke.wav',
      'res://audio/colossal_steam.wav',
      'res://audio/colossal_step.wav',
    ],
  },
};

export interface ArmoredPlateState {
  chest: number; // 0..100 plate integrity
  arms: number;
  legs: number;
  nape: number;
  shedActive: boolean;
}

export function createArmoredPlateState(): ArmoredPlateState {
  return { chest: 100, arms: 100, legs: 100, nape: 100, shedActive: false };
}

export function computeArmoredDefensePct(state: ArmoredPlateState, zone: ArmoredPlateZone): number {
  if (state.shedActive) return 25;
  return state[zone] > 0 ? 75 : 0;
}

export function applyArmoredPlateDamage(
  state: ArmoredPlateState,
  zone: ArmoredPlateZone,
  rawDamage: number,
  isArmorBreaker = false
): { hpDamage: number; plateBrokenNow: boolean; defensePct: number } {
  const prevIntegrity = state[zone];
  const dmg = Math.max(0, rawDamage);
  let plateBrokenNow = false;

  if (!state.shedActive && prevIntegrity > 0 && isArmorBreaker) {
    state[zone] = Math.max(0, prevIntegrity - dmg * 0.85);
    if (prevIntegrity > 0 && state[zone] === 0) {
      plateBrokenNow = true;
    }
  }

  const defensePct = computeArmoredDefensePct(state, zone);
  const hpDamage = Math.round(dmg * (1 - defensePct / 100));
  return { hpDamage, plateBrokenNow, defensePct };
}

export function triggerArmorShed(state: ArmoredPlateState): {
  speedMultiplier: number;
  newDefensePct: number;
  triggered: boolean;
} {
  if (state.shedActive) {
    return { speedMultiplier: 1.45, newDefensePct: 25, triggered: false };
  }
  state.shedActive = true;
  state.arms = 0;
  state.legs = 0;
  return { speedMultiplier: 1.45, newDefensePct: 25, triggered: true };
}

export function resolveFemaleCrystalHit(
  activeZone: FemaleCrystalZone,
  hitZone: Exclude<FemaleCrystalZone, 'none'>,
  rawDamage: number
): { hpDamage: number; deflected: boolean; defensePct: number } {
  const hardened = activeZone === hitZone;
  const defensePct = hardened ? 95 : 30;
  return {
    hpDamage: Math.round(Math.max(0, rawDamage) * (1 - defensePct / 100)),
    deflected: hardened,
    defensePct,
  };
}

export function stepColossalSteamShield(
  currentHp: number,
  maxHp: number,
  steamActive: boolean,
  dt: number,
  targetDistM: number
): {
  nextHp: number;
  nextMaxHp: number;
  detachesOdm: boolean;
  burnDps: number;
  pushForce: number;
} {
  if (!steamActive) {
    return { nextHp: currentHp, nextMaxHp: maxHp, detachesOdm: false, burnDps: 0, pushForce: 0 };
  }
  const safeDt = Math.max(0, dt);
  const selfMelt = 115 * safeDt;
  const nextMaxHp = Math.max(1200, maxHp - 42 * safeDt);
  const nextHp = Math.max(1, Math.min(nextMaxHp, currentHp - selfMelt));
  const inSteamWall = targetDistM <= 42;
  return {
    nextHp,
    nextMaxHp,
    detachesOdm: inSteamWall,
    burnDps: inSteamWall ? 36 : 0,
    pushForce: inSteamWall ? 26 * Math.max(0.35, 1 - targetDistM / 46) : 0,
  };
}

export interface ShrapnelRay {
  yawOffsetRad: number;
  pitchOffsetRad: number;
  speed: number;
}

export function computeBoulderBarrageRays(count: number, coneAngleRad = 0.34, baseSpeed = 88): ShrapnelRay[] {
  const n = Math.max(1, Math.min(18, Math.floor(count)));
  const out: ShrapnelRay[] = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
    const ring = ((i % 3) - 1) * 0.42;
    out.push({
      yawOffsetRad: t * coneAngleRad * 0.85,
      pitchOffsetRad: ring * coneAngleRad * 0.55 + Math.sin(i * 1.9) * 0.04,
      speed: baseSpeed * (0.9 + (i % 4) * 0.045),
    });
  }
  return out;
}
