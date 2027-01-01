/**
 * Core Simulation Engine for Islamic Community & Dawah Tycoon.
 * Handles:
 *  - Popularity (Goodwill XP — never spent on purchases, clamped >= 0)
 *  - Sincerity (Ikhlas 0%-100%, 0.5x-1.5x multiplier, Riya penalties, 100% Barakah Grand Masjid unlock)
 *  - Coupled Old Muslims & New Muslims community dynamics + <25% district Trust skepticism gate
 *  - Mahfil Speaker Volume vs Quiet Suburbs, Waqf Bakery (-40%), Print Room (-25%/+35%) synergies
 *  - Seasonal events (Ramadan, Monsoon/Winter, Heatwave, University Exam Week)
 *  - Guided-mode Community Pulse advisor queue (suppressed in Classic mode)
 */

import {
  DAILY_SADAQAH_BASE_BY_ID,
  DAWAH_MIN_TRUST,
  DEFAULT_DIFFICULTY,
  DIFFICULTY_MODES,
  DISTRICT_TYPES,
  DONATION_FATIGUE_RATE_MULT,
  GENEROUS_HADIYA_COST_MULT,
  GENEROUS_HADIYA_DAWAH_AURA_BONUS,
  GENEROUS_HADIYA_TRUST_MULT,
  HADIYA_GRACE_DAYS,
  HADIYA_TIERS,
  HARD_MODE_UPKEEP_MULT,
  IKHLAS_DISCOUNT_THRESHOLD,
  isLeasedPrayerSpaceId,
  isPrayerSpaceId,
  JUMUAH_SADAQAH_MULT_BY_ID,
  MAHALLA_EID_MUSLIM_PCT_THRESHOLD,
  MONTHLY_HADIYA_BASE_BY_ID,
  MONTHLY_RENT_BY_ID,
  normalizePrayerSpaceId,
  OFF_ROAD_STORM_MULT,
  OFF_ROAD_TRAFFIC_MULT,
  RAMADAN_SADAQAH_MULT,
  RESIDENTIAL_SPRITE_KEYS,
} from './config.js';
import { getEidType, isEid, isJumuah, isRamadan } from './calendar.js';
import {
  advanceBuildingTimers,
  getBuildingDef,
  getEffectiveNoiseRadius,
  hasSoftRoadAccess,
} from './placement.js';

const RESIDENTIAL_SPRITE_SET = new Set(RESIDENTIAL_SPRITE_KEYS);

export const SEASONAL_EVENT_TYPES = Object.freeze({
  MONSOON_WINTER: 'monsoon_winter',
  HEATWAVE: 'heatwave',
  EXAM_WEEK: 'exam_week',
});

const SEASONAL_ROTATION = [
  SEASONAL_EVENT_TYPES.MONSOON_WINTER,
  SEASONAL_EVENT_TYPES.HEATWAVE,
  SEASONAL_EVENT_TYPES.EXAM_WEEK,
];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function getAdvisorEntryId(entry) {
  if (!entry) return '';
  if (typeof entry.id === 'string' && entry.id) return entry.id;
  const paramSuffix = entry.params ? `:${JSON.stringify(entry.params)}` : '';
  return `${entry.key || ''}${paramSuffix}`;
}

export function deduplicateAdvisorQueue(queue) {
  if (!Array.isArray(queue)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of queue) {
    if (!entry || !entry.key) continue;
    const id = getAdvisorEntryId(entry);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ ...entry, id });
  }
  return out.slice(0, 12);
}

export function computeIkhlasMultiplier(ikhlas) {
  return 0.5 + clamp(ikhlas, 0, 100) / 100;
}

export function computeCommunityExampleFactor(oldMuslims, benchmark = 140) {
  const ratio = oldMuslims / Math.max(1, benchmark);
  return clamp(0.25 + ratio * 0.85, 0.25, 1.35);
}

export function computeNewMuslimInspirationBonus(newMuslims) {
  if (newMuslims <= 0) return 1.0;
  const bonus = 0.1 + Math.floor(newMuslims / 10) * 0.05;
  return 1.0 + clamp(bonus, 0, 0.3);
}

export const LEDGER_PURPOSES = Object.freeze({
  NEW_BUILDING: 'new_building',
  COMMERCIAL_WAQF: 'commercial_waqf',
  MASJID_HADIYA: 'masjid_hadiya',
  KHIDMAH_UPKEEP: 'khidmah_upkeep',
  KHIDMAH_UPGRADE: 'khidmah_upgrade',
});

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function isAmanahEligiblePurpose(purpose) {
  return (
    purpose === LEDGER_PURPOSES.MASJID_HADIYA ||
    purpose === LEDGER_PURPOSES.KHIDMAH_UPKEEP ||
    purpose === LEDGER_PURPOSES.KHIDMAH_UPGRADE
  );
}

/**
 * Central ring-fenced ledger affordability helper.
 * `amanahPool` is HARD-BLOCKED from `new_building` and `commercial_waqf`.
 */
export function canAffordFromLedger(
  simState,
  amount,
  purpose,
  { allowAmanah = true, allowWaqf = true } = {}
) {
  if (!simState) return false;
  const need = round2(Math.max(0, Number(amount) || 0));
  if (need <= 0 || simState.unlimitedFunds) return true;

  const canUseAmanah = allowAmanah && isAmanahEligiblePurpose(purpose);
  const availAmanah = canUseAmanah ? Math.max(0, Number(simState.amanahPool) || 0) : 0;
  const availWaqf = allowWaqf ? Math.max(0, Number(simState.funds) || 0) : 0;
  return availAmanah + availWaqf + 1e-6 >= need;
}

/**
 * Central ring-fenced ledger deduction helper.
 * Enforces that `amanahPool` can NEVER pay for commercial Waqf buildings or new map building construction.
 */
export function spendFromLedger(
  simState,
  amount,
  purpose,
  { preferAmanah = true, allowAmanah = true, allowWaqf = true, allowPartial = false } = {}
) {
  if (!simState) {
    return { ok: false, reason: 'no_state', paidFromAmanah: 0, paidFromWaqf: 0, shortfall: amount };
  }
  const need = round2(Math.max(0, Number(amount) || 0));
  if (need <= 0) {
    return { ok: true, paidFromAmanah: 0, paidFromWaqf: 0, shortfall: 0 };
  }
  if (simState.unlimitedFunds) {
    return { ok: true, paidFromAmanah: 0, paidFromWaqf: 0, shortfall: 0 };
  }

  const canUseAmanah = allowAmanah && isAmanahEligiblePurpose(purpose);
  const availAmanah = canUseAmanah ? Math.max(0, round2(simState.amanahPool)) : 0;
  const availWaqf = allowWaqf ? Math.max(0, round2(simState.funds)) : 0;

  if (!allowPartial && availAmanah + availWaqf + 1e-6 < need) {
    return {
      ok: false,
      reason:
        !isAmanahEligiblePurpose(purpose) && (simState.amanahPool || 0) + availWaqf >= need
          ? 'amanah_ringfenced'
          : 'insufficient_funds',
      paidFromAmanah: 0,
      paidFromWaqf: 0,
      shortfall: round2(need - (availAmanah + availWaqf)),
    };
  }

  let rem = need;
  let paidFromAmanah = 0;
  let paidFromWaqf = 0;

  if (preferAmanah && canUseAmanah && availAmanah > 0) {
    paidFromAmanah = round2(Math.min(availAmanah, rem));
    simState.amanahPool = round2(Math.max(0, simState.amanahPool - paidFromAmanah));
    rem = round2(Math.max(0, rem - paidFromAmanah));
  }

  if (rem > 0 && allowWaqf && availWaqf > 0) {
    paidFromWaqf = round2(Math.min(availWaqf, rem));
    simState.funds = round2(simState.funds - paidFromWaqf);
    rem = round2(Math.max(0, rem - paidFromWaqf));
  }

  if (rem > 0 && !preferAmanah && canUseAmanah && availAmanah > 0) {
    const extraAmanah = round2(Math.min(availAmanah, rem));
    paidFromAmanah = round2(paidFromAmanah + extraAmanah);
    simState.amanahPool = round2(Math.max(0, simState.amanahPool - extraAmanah));
    rem = round2(Math.max(0, rem - extraAmanah));
  }

  if (simState.funds <= 0) {
    simState.minWaqfReached = Math.min(simState.minWaqfReached ?? simState.funds, simState.funds);
  }

  return {
    ok: rem <= 0.009 || allowPartial,
    paidFromAmanah,
    paidFromWaqf,
    shortfall: rem,
  };
}

export function normalizeDifficultyMode(raw) {
  if (raw === DIFFICULTY_MODES.HARD) return DIFFICULTY_MODES.HARD;
  if (raw === DIFFICULTY_MODES.CLASSIC) return DIFFICULTY_MODES.CLASSIC;
  return DEFAULT_DIFFICULTY;
}

export function computeMasjidMonthlyHadiya(building, def, simState) {
  const resolvedDef = def || (building ? getBuildingDef(building.defId || building.spriteKey) : null);
  const canonicalId = normalizePrayerSpaceId(resolvedDef?.id || building?.defId || building?.spriteKey);
  if (!canonicalId) return 0;
  if (building) {
    const daysLeft = building.constructionDaysLeft ?? building.constructionDaysRemaining ?? 0;
    if (building.isConstructing || daysLeft > 0 || building.isPaused) return 0;
  }
  const base = MONTHLY_HADIYA_BASE_BY_ID[canonicalId] || 0;
  const tierMult =
    building?.hadiyaTier === HADIYA_TIERS.GENEROUS ? GENEROUS_HADIYA_COST_MULT : 1.0;
  const hardMult =
    simState?.difficulty === DIFFICULTY_MODES.HARD ? HARD_MODE_UPKEEP_MULT : 1.0;
  return Math.round(base * tierMult * hardMult);
}

export function computeMasjidMonthlyRent(building, def, simState) {
  const resolvedDef = def || (building ? getBuildingDef(building.defId || building.spriteKey) : null);
  const canonicalId = normalizePrayerSpaceId(resolvedDef?.id || building?.defId || building?.spriteKey);
  if (!canonicalId || !isLeasedPrayerSpaceId(canonicalId)) return 0;
  if (building) {
    const daysLeft = building.constructionDaysLeft ?? building.constructionDaysRemaining ?? 0;
    if (building.isConstructing || daysLeft > 0 || building.isPaused) return 0;
  }
  const baseRent = Number(resolvedDef?.monthlyRent ?? MONTHLY_RENT_BY_ID[canonicalId] ?? 0) || 0;
  if (baseRent <= 0) return 0;
  const hardMult =
    simState?.difficulty === DIFFICULTY_MODES.HARD ? HARD_MODE_UPKEEP_MULT : 1.0;
  return Math.round(baseRent * hardMult);
}

export function computeMahallaMuslimPercent(simState) {
  if (!simState) return 0;
  const totalMuslims = Math.max(0, (Number(simState.oldMuslims) || 0) + (Number(simState.newMuslims) || 0));
  const mahallaPop = Math.max(
    totalMuslims,
    Math.max(20, Math.round((Number(simState.targetOldMuslimBenchmark) || 140) * 1.15))
  );
  return Math.round(clamp((totalMuslims / mahallaPop) * 100, 0, 100) * 10) / 10;
}

export function computeWalkingReachMetrics(scene, building, coverageRadius, clockState) {
  const radius = Math.max(1, Number(coverageRadius) || 3);
  if (!scene || !Array.isArray(scene.structures) || !building) {
    return { nearbyHomes: 0, fartherHomes: 0, dailyPrayerTurnoutMult: 1.0 };
  }
  let nearbyHomes = 0;
  let fartherHomes = 0;
  for (const s of scene.structures) {
    if (!RESIDENTIAL_SPRITE_SET.has(s.spriteKey)) continue;
    if (s.isConstructing || s.isPaused) continue;
    const weight = (s.size || 1) >= 2 ? 2 : 1;
    const dist = footprintDistance(building, s);
    if (dist <= radius) {
      nearbyHomes += weight;
    } else {
      fartherHomes += weight;
    }
  }
  const fullCongregationDay = isJumuah(clockState) || isEid(clockState);
  if (nearbyHomes + fartherHomes === 0) {
    return {
      nearbyHomes: 0,
      fartherHomes: 0,
      dailyPrayerTurnoutMult: fullCongregationDay ? 1.12 : 1.0,
    };
  }
  // Homes inside Walking Reach attend the 5 daily prayers more frequently (1.0w);
  // farther homes still contribute a steady baseline attendance/Sadaqah trickle (0.35w) and full Friday Jumu'ah turnout (1.0w).
  if (fullCongregationDay) {
    return {
      nearbyHomes,
      fartherHomes,
      dailyPrayerTurnoutMult: clamp(1.04 + Math.min(0.14, (nearbyHomes + fartherHomes) * 0.006), 1.04, 1.18),
    };
  }
  const reachShare = nearbyHomes / Math.max(1, nearbyHomes + fartherHomes * 0.45);
  const dailyPrayerTurnoutMult = clamp(0.90 + reachShare * 0.24, 0.90, 1.16);
  return { nearbyHomes, fartherHomes, dailyPrayerTurnoutMult };
}

export function computePrayerSpaceDailySadaqah(building, def, eff, scene, simState, clockState) {
  if (!building || !def || !isPrayerSpaceId(def.id)) return 0;
  if (!eff || !eff.operational) return 0;

  const canonicalId = normalizePrayerSpaceId(def.id) || def.id;
  const tierBase = DAILY_SADAQAH_BASE_BY_ID[canonicalId] || 0;
  const district = scene?.tiles?.[building.gy]?.[building.gx]?.district || 'commercial_hub';
  const localTrust = simState?.districtTrust?.[district] ?? simState?.cityTrust ?? 28;
  const trustMult = 0.55 + (clamp(localTrust, 0, 100) / 100) * 0.95;
  const ikhlasMult = computeIkhlasMultiplier(simState?.ikhlas ?? 75);
  const upgradeMult = eff.sadaqahMult || 1.0;
  const accessMult = eff.footTrafficMult ?? 1.0;
  const reachMetrics = computeWalkingReachMetrics(scene, building, eff.coverageRadius || def.coverageRadius, clockState);

  const dayNum = Math.floor(clockState?.totalDaysElapsed || 0) + 1;
  const seed = Math.sin(dayNum * 12.9898 + (building.gx || 0) * 78.233 + (building.gy || 0) * 37.719) * 43758.5453;
  const frac = seed - Math.floor(seed);
  const dailyRipple = 0.90 + frac * 0.20;

  const jumuahMult = isJumuah(clockState) ? (JUMUAH_SADAQAH_MULT_BY_ID[canonicalId] || 2.2) : 1.0;
  const ramadanMult = isRamadan(clockState) ? RAMADAN_SADAQAH_MULT : 1.0;
  const eidMult = (isEid(clockState) || simState?.activeEidCelebration) ? 1.65 : 1.0;

  return round2(
    tierBase *
      trustMult *
      ikhlasMult *
      upgradeMult *
      accessMult *
      reachMetrics.dailyPrayerTurnoutMult *
      dailyRipple *
      jumuahMult *
      ramadanMult *
      eidMult
  );
}

export function settlePendingHadiyaArrears(scene, simState) {
  const settledMosques = [];
  if (!scene || !simState) return { settledMosques, totalSettled: 0 };

  let totalSettled = 0;
  for (const b of scene.structures || []) {
    if (!b.isPlayer || !isPrayerSpaceId(b.defId || b.spriteKey)) continue;
    const arrears = round2(b.hadiyaArrears || 0);
    if (arrears <= 0) {
      b.hadiyaArrears = 0;
      b.unpaidHadiyaDays = 0;
      continue;
    }

    if (simState.unlimitedFunds) {
      totalSettled = round2(totalSettled + arrears);
      b.hadiyaArrears = 0;
      b.unpaidHadiyaDays = 0;
      settledMosques.push(b);
      continue;
    }

    const res = spendFromLedger(simState, arrears, LEDGER_PURPOSES.MASJID_HADIYA, {
      preferAmanah: true,
      allowAmanah: true,
      allowWaqf: true,
      allowPartial: true,
    });
    const paid = round2(res.paidFromAmanah + res.paidFromWaqf);
    if (paid > 0) {
      totalSettled = round2(totalSettled + paid);
      b.hadiyaArrears = round2(Math.max(0, arrears - paid));
    }
    if (b.hadiyaArrears <= 0.009) {
      b.hadiyaArrears = 0;
      b.unpaidHadiyaDays = 0;
      settledMosques.push(b);
    }
  }
  return { settledMosques, totalSettled };
}

export function processMonthlyHadiyaPayday(scene, simState) {
  if (!scene || !simState) {
    return {
      totalDue: 0,
      totalHadiyaDue: 0,
      totalRentDue: 0,
      paidFromAmanah: 0,
      paidFromWaqf: 0,
      arrearsMosques: [],
      settledMosques: [],
    };
  }
  const preSettle = settlePendingHadiyaArrears(scene, simState);
  let totalDue = 0;
  let totalHadiyaDue = 0;
  let totalRentDue = 0;
  let paidFromAmanah = 0;
  let paidFromWaqf = 0;
  const arrearsMosques = [];

  for (const b of scene.structures || []) {
    if (!b.isPlayer) continue;
    const def = getBuildingDef(b.defId || b.spriteKey);
    if (!def || !isPrayerSpaceId(def.id)) continue;
    const stipend = computeMasjidMonthlyHadiya(b, def, simState);
    const monthlyRent = computeMasjidMonthlyRent(b, def, simState);
    const monthlyObligation = round2(stipend + monthlyRent);
    if (monthlyObligation <= 0) continue;

    totalHadiyaDue = round2(totalHadiyaDue + stipend);
    totalRentDue = round2(totalRentDue + monthlyRent);
    totalDue = round2(totalDue + monthlyObligation);
    const res = spendFromLedger(simState, monthlyObligation, LEDGER_PURPOSES.MASJID_HADIYA, {
      preferAmanah: true,
      allowAmanah: true,
      allowWaqf: true,
      allowPartial: true,
    });
    paidFromAmanah = round2(paidFromAmanah + res.paidFromAmanah);
    paidFromWaqf = round2(paidFromWaqf + res.paidFromWaqf);

    if (res.shortfall > 0.009) {
      b.hadiyaArrears = round2((b.hadiyaArrears || 0) + res.shortfall);
      if ((b.unpaidHadiyaDays || 0) <= 0) {
        b.unpaidHadiyaDays = 1;
      }
      simState.hadUnpaidHadiyaArrears = true;
      simState.totalUnpaidHadiyaDaysEver = Math.max(1, simState.totalUnpaidHadiyaDaysEver || 0);
      arrearsMosques.push({
        building: b,
        shortfall: res.shortfall,
        arrearsTotal: b.hadiyaArrears,
        unpaidDays: b.unpaidHadiyaDays,
        includedRent: monthlyRent,
      });
    }
  }

  return {
    totalDue,
    totalHadiyaDue,
    totalRentDue,
    paidFromAmanah,
    paidFromWaqf,
    arrearsMosques,
    settledMosques: preSettle.settledMosques,
  };
}

export function hasAnyUnpaidHadiyaArrears(scene) {
  for (const b of scene?.structures || []) {
    if (!b.isPlayer || !isPrayerSpaceId(b.defId || b.spriteKey)) continue;
    if ((b.hadiyaArrears || 0) > 0.009 || (b.unpaidHadiyaDays || 0) > 0) {
      return b;
    }
  }
  return null;
}

/**
 * Intentional Neglect Rule:
 * Drop Ikhlas ONLY if the player spends waqfTreasury to construct a commercial Waqf building
 * while any mosque currently has unpaidHadiyaDays > 0 / hadiyaArrears > 0.
 */
export function applyIntentionalNeglectIfCommercialWhileArrears(scene, simState, placedDef) {
  if (!scene || !simState || !placedDef || placedDef.category !== 'waqf') {
    return { triggered: false, ikhlasDrop: 0, mosque: null };
  }
  const arrearsMosque = hasAnyUnpaidHadiyaArrears(scene);
  if (!arrearsMosque) {
    return { triggered: false, ikhlasDrop: 0, mosque: null };
  }
  const drop = 8;
  simState.ikhlas = clamp(Math.round(((simState.ikhlas || 0) - drop) * 10) / 10, 0, 100);
  simState.minIkhlasReached = Math.min(simState.minIkhlasReached ?? simState.ikhlas, simState.ikhlas);
  if (simState.reachedIkhlas95 && simState.ikhlas < 95) {
    simState.droppedBelow95After95 = true;
  }
  if (simState.ikhlas + 0.1 < (simState.initialIkhlas ?? 75)) {
    simState.droppedBelowStartIkhlas = true;
  }
  return {
    triggered: true,
    ikhlasDrop: drop,
    mosque: arrearsMosque,
  };
}

export function createSimulationState(options = {}) {
  const baseTrust = options.cityTrust ?? 28;
  const districtTrust = {};
  for (const d of DISTRICT_TYPES) {
    districtTrust[d] = options.districtTrust?.[d] ?? baseTrust;
  }

  const rawUnlocked = options.unlockedBuildingIds;
  const unlockedBuildingIds =
    rawUnlocked instanceof Set
      ? new Set(rawUnlocked)
      : Array.isArray(rawUnlocked)
        ? new Set(rawUnlocked)
        : null;

  const initialWaqf = Number.isFinite(Number(options.waqfTreasury))
    ? Number(options.waqfTreasury)
    : Number(options.funds ?? 9000);
  const initialIkhlas = clamp(options.ikhlas ?? 75, 0, 100);

  const state = {
    funds: round2(initialWaqf),
    amanahPool: Math.max(0, round2(options.amanahPool ?? 0)),
    popularity: Math.max(0, options.popularity ?? options.goodwill ?? options.goodwillXp ?? 0),
    ikhlas: initialIkhlas,
    ikhlas100Unlocked: Boolean(options.ikhlas100Unlocked || initialIkhlas >= IKHLAS_DISCOUNT_THRESHOLD),
    cityTrust: clamp(baseTrust, 0, 100),
    districtTrust,
    oldMuslims: Math.max(0, Math.floor(options.oldMuslims ?? 45)),
    newMuslims: Math.max(0, Math.floor(options.newMuslims ?? 2)),
    _oldFrac: Number.isFinite(options._oldFrac) ? options._oldFrac : 0,
    _newFrac: Number.isFinite(options._newFrac) ? options._newFrac : 0,
    targetOldMuslimBenchmark: options.targetOldMuslimBenchmark ?? 140,
    difficulty: normalizeDifficultyMode(options.difficulty),
    difficultyLocked: Boolean(options.difficultyLocked),
    devCheatTainted: Boolean(options.devCheatTainted),
    buildFastActive: Boolean(options.buildFastActive),
    donationFatigueDays: Math.max(0, Number(options.donationFatigueDays) || 0),
    lastCommunityDriveDay: Number.isFinite(Number(options.lastCommunityDriveDay))
      ? Number(options.lastCommunityDriveDay)
      : null,
    hadUnpaidHadiyaArrears: Boolean(options.hadUnpaidHadiyaArrears),
    totalUnpaidHadiyaDaysEver: Math.max(0, Number(options.totalUnpaidHadiyaDaysEver) || 0),
    minIkhlasReached: Number.isFinite(Number(options.minIkhlasReached))
      ? Number(options.minIkhlasReached)
      : initialIkhlas,
    initialIkhlas: Number.isFinite(Number(options.initialIkhlas))
      ? Number(options.initialIkhlas)
      : initialIkhlas,
    reachedIkhlas95: Boolean(options.reachedIkhlas95 || initialIkhlas >= 95),
    droppedBelow95After95: Boolean(options.droppedBelow95After95),
    droppedBelowStartIkhlas: Boolean(options.droppedBelowStartIkhlas),
    minWaqfReached: Number.isFinite(Number(options.minWaqfReached))
      ? Number(options.minWaqfReached)
      : round2(initialWaqf),
    buildingsPlacedCount: Math.max(0, Math.trunc(Number(options.buildingsPlacedCount) || 0)),
    clearedNatureTile: Boolean(options.clearedNatureTile),
    completedStormWithoutTrustLoss: Boolean(options.completedStormWithoutTrustLoss),
    activeStormStartTrust: Number.isFinite(Number(options.activeStormStartTrust))
      ? Number(options.activeStormStartTrust)
      : null,
    activeStormLostTrust: Boolean(options.activeStormLostTrust),
    completedFullDriveUpgrade: Boolean(options.completedFullDriveUpgrade),
    completedGrandMasjidUpgradeInRamadan: Boolean(options.completedGrandMasjidUpgradeInRamadan),
    unlockedBuildingIds,
    completedEventsByType: options.completedEventsByType ? { ...options.completedEventsByType } : {},
    scenarioRules: options.scenarioRules ? { ...options.scenarioRules } : {},
    activeSeasonalEvent: options.activeSeasonalEvent ?? null,
    activeEidCelebration: options.activeEidCelebration ? { ...options.activeEidCelebration } : null,
    seasonalCooldownDays: options.seasonalCooldownDays ?? 3.5,
    seasonalSeq: options.seasonalSeq ?? 0,
    advisorQueue: [],
    lastAdvisorDayByKey: options.lastAdvisorDayByKey ? { ...options.lastAdvisorDayByKey } : {},
    triggeredCustomRules: options.triggeredCustomRules ? { ...options.triggeredCustomRules } : {},
    ruleCooldowns: options.ruleCooldowns ? { ...options.ruleCooldowns } : {},
    rates: {
      dailyWaqfIncome: 0,
      dailySadaqah: 0,
      dailyUpkeep: 0,
      dailyCommercialUpkeep: 0,
      dailyKhidmahUpkeep: 0,
      dailyNetFunds: 0,
      dailyNetWaqf: 0,
      dailyNetAmanah: 0,
      monthlyHadiyaTotal: 0,
      monthlyRentTotal: 0,
      pendingHadiyaArrearsTotal: 0,
      mahallaMuslimPercent: 30,
      dailyPopularity: 0,
      dailyTrustDelta: 0,
      dailyIkhlasDelta: 0,
      dailyOldMuslims: 0,
      dailyNewMuslims: 0,
      oldMuslimCapacity: 0,
      newMuslimSupportCapacity: 0,
      communityExampleFactor: 0.25,
      ikhlasMultiplier: 1.25,
      newMuslimInspirationBonus: 1.0,
    },
  };

  Object.defineProperty(state, 'waqfTreasury', {
    enumerable: true,
    configurable: true,
    get() {
      return this.funds;
    },
    set(val) {
      this.funds = round2(val);
    },
  });

  return state;
}

function footprintDistance(a, b) {
  const aMaxX = a.gx + (a.size || 1) - 1;
  const aMaxY = a.gy + (a.size || 1) - 1;
  const bMaxX = b.gx + (b.size || 1) - 1;
  const bMaxY = b.gy + (b.size || 1) - 1;

  const dx = aMaxX < b.gx ? b.gx - aMaxX : bMaxX < a.gx ? a.gx - bMaxX : 0;
  const dy = aMaxY < b.gy ? b.gy - aMaxY : bMaxY < a.gy ? a.gy - bMaxY : 0;
  return Math.max(dx, dy);
}

function scanDistrictPresence(scene, gx, gy, size, radius) {
  const counts = {};
  if (!scene || !scene.tiles) return counts;
  const minX = Math.max(0, gx - radius);
  const maxX = Math.min(scene.width - 1, gx + size - 1 + radius);
  const minY = Math.max(0, gy - radius);
  const maxY = Math.min(scene.height - 1, gy + size - 1 + radius);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d = scene.tiles[y][x]?.district;
      if (d) counts[d] = (counts[d] || 0) + 1;
    }
  }
  return counts;
}

function getCityDistrictWeights(scene) {
  const counts = {};
  let total = 0;
  if (!scene || !scene.tiles) {
    return { commercial_hub: 1 };
  }
  for (let y = 0; y < scene.height; y++) {
    for (let x = 0; x < scene.width; x++) {
      const d = scene.tiles[y][x]?.district;
      if (d) {
        counts[d] = (counts[d] || 0) + 1;
        total += 1;
      }
    }
  }
  if (total === 0) return { commercial_hub: 1 };
  return counts;
}

/**
 * Compute upgrade-adjusted stats & synergies for a single placed player building.
 */
export function computeEffectiveBuildingMetrics(building, def, scene, context) {
  const {
    printRoomUpkeepReduction = 0,
    printRoomDawahBonus = 0,
    activeBakeries = [],
  } = context;

  let upkeep = building.dailyCost ?? def.dailyUpkeep;
  let waqfIncome = def.dailyWaqfIncome || 0;
  let popularityPerDay = def.popularityPerDay || 0;
  let trustDeltaPerDay = def.trustDeltaPerDay || 0;
  let ikhlasImpact = def.ikhlasImpact || 0;
  let oldMuslimCapacity = def.oldMuslimCapacity || 0;
  let newMuslimSupportCapacity = def.newMuslimSupportCapacity || 0;
  let coverageRadius = def.coverageRadius || 0;
  let noiseRadius = getEffectiveNoiseRadius(def, building.speakerVolume || 'balanced');
  let noisePenaltyMult = 1.0;
  let dawahMult = 1.0;
  let sadaqahMult = 1.0;
  let weatherBonusMult = 1.0;
  let examWeekMult = 1.0;
  let waqfIncomeMult = 1.0;
  let upkeepMult = 1.0;
  let stormHeatMitigation = false;

  const purchased = new Set(building.upgradesPurchased || []);
  for (const upg of def.upgrades || []) {
    if (!purchased.has(upg.id)) continue;
    const m = upg.modifiers || {};
    if (m.oldMuslimCapacity) oldMuslimCapacity += m.oldMuslimCapacity;
    if (m.newMuslimSupportCapacity) newMuslimSupportCapacity += m.newMuslimSupportCapacity;
    if (m.popularityPerDay) popularityPerDay += m.popularityPerDay;
    if (m.trustDeltaPerDay) trustDeltaPerDay += m.trustDeltaPerDay;
    if (m.ikhlasImpact) ikhlasImpact += m.ikhlasImpact;
    if (m.coverageRadius) coverageRadius += m.coverageRadius;
    if (m.noiseRadius) noiseRadius = Math.max(0, noiseRadius + m.noiseRadius);
    if (m.noisePenaltyMultiplier) noisePenaltyMult *= m.noisePenaltyMultiplier;
    if (m.dawahMultiplier) dawahMult *= m.dawahMultiplier;
    if (m.sadaqahMultiplier) sadaqahMult *= m.sadaqahMultiplier;
    if (m.weatherBonusMultiplier) weatherBonusMult *= m.weatherBonusMultiplier;
    if (m.examWeekMultiplier) examWeekMult *= m.examWeekMultiplier;
    if (m.waqfIncomeMultiplier) waqfIncomeMult *= m.waqfIncomeMultiplier;
    if (m.dailyWaqfIncomeBonus) waqfIncome += m.dailyWaqfIncomeBonus;
    if (m.upkeepMultiplier) upkeepMult *= m.upkeepMultiplier;
    if (m.stormHeatMitigation) stormHeatMitigation = true;
  }

  const roadAccess = scene ? hasSoftRoadAccess(scene, building.gx, building.gy, building.size || def.size || 1) : true;
  const isStormActive = context?.weatherType === SEASONAL_EVENT_TYPES.MONSOON_WINTER;
  const footTrafficMult = roadAccess
    ? 1.0
    : (isStormActive ? OFF_ROAD_STORM_MULT : OFF_ROAD_TRAFFIC_MULT);

  upkeep *= upkeepMult;
  waqfIncome *= waqfIncomeMult * footTrafficMult;
  popularityPerDay *= footTrafficMult;

  if (building.isConstructing || (building.constructionDaysLeft ?? building.constructionDaysRemaining ?? 0) > 0) {
    return {
      operational: false,
      hasRoadAccess: roadAccess,
      footTrafficMult,
      upkeep: 0,
      waqfIncome: 0,
      popularityPerDay: 0,
      trustDeltaPerDay: 0,
      ikhlasImpact: 0,
      oldMuslimCapacity: 0,
      newMuslimSupportCapacity: 0,
      coverageRadius,
      noiseRadius,
      noisePenaltyMult,
      dawahMult: 0,
      sadaqahMult: 1,
      weatherBonusMult: 1,
      examWeekMult: 1,
      stormHeatMitigation: false,
    };
  }

  if (building.isPaused) {
    return {
      operational: false,
      hasRoadAccess: roadAccess,
      footTrafficMult,
      upkeep: upkeep * 0.5,
      waqfIncome: 0,
      popularityPerDay: 0,
      trustDeltaPerDay: 0,
      ikhlasImpact: 0,
      oldMuslimCapacity: 0,
      newMuslimSupportCapacity: 0,
      coverageRadius,
      noiseRadius: 0,
      noisePenaltyMult: 1,
      dawahMult: 0,
      sadaqahMult: 1,
      weatherBonusMult: 1,
      examWeekMult: 1,
      stormHeatMitigation: false,
    };
  }

  // Synergy 1: Waqf Bakery (-40% upkeep for nearby food_tent / iftar_pavilion)
  if ((def.id === 'food_tent' || def.id === 'iftar_pavilion') && activeBakeries.length > 0) {
    let bestFoodReduction = 0;
    for (const bak of activeBakeries) {
      const dist = footprintDistance(building, bak.building);
      if (dist <= bak.radius) {
        bestFoodReduction = Math.max(bestFoodReduction, bak.reduction);
      }
    }
    if (bestFoodReduction > 0) {
      upkeep *= Math.max(0.2, 1 - bestFoodReduction);
    }
  }

  // Synergy 2: Print Room (-25% upkeep & +35% effectiveness on Dawah buildings)
  if (def.id === 'dawah_stall' || def.id === 'inquiry_desk' || def.id === 'library_annex') {
    if (printRoomUpkeepReduction > 0) {
      upkeep *= Math.max(0.2, 1 - printRoomUpkeepReduction);
    }
    if (printRoomDawahBonus > 0) {
      dawahMult *= 1 + printRoomDawahBonus;
    }
  }

  return {
    operational: true,
    hasRoadAccess: roadAccess,
    footTrafficMult,
    upkeep,
    waqfIncome,
    popularityPerDay,
    trustDeltaPerDay,
    ikhlasImpact,
    oldMuslimCapacity,
    newMuslimSupportCapacity,
    coverageRadius,
    noiseRadius,
    noisePenaltyMult,
    dawahMult,
    sadaqahMult,
    weatherBonusMult,
    examWeekMult,
    stormHeatMitigation,
  };
}

/**
 * Pure snapshot projection of all daily rates, synergies, seasonal multipliers,
 * and diagnostic flags for HUD & half-day stepping.
 */
export function computeDailyRates(scene, simState, clockState) {
  const playerBuildings = (scene?.structures || []).filter((s) => s.isPlayer);
  const ramadanActive = isRamadan(clockState);
  const jumuahActive = isJumuah(clockState);
  const weatherType = simState.activeSeasonalEvent?.type || null;
  const isHardMode = simState.difficulty === DIFFICULTY_MODES.HARD;
  const isSevereWeather =
    weatherType === SEASONAL_EVENT_TYPES.MONSOON_WINTER ||
    weatherType === SEASONAL_EVENT_TYPES.HEATWAVE;

  // Pre-scan active Print Rooms, Waqf Bakeries & Generous-Hadiya Masjids (for Dawah service aura)
  let printRoomActive = false;
  let printRoomUpkeepReduction = 0;
  let printRoomDawahBonus = 0;
  const activeBakeries = [];
  const generousMasjidAuras = [];

  for (const b of playerBuildings) {
    if (b.isConstructing || b.isPaused) continue;
    const def = getBuildingDef(b.defId || b.spriteKey);
    if (!def) continue;

    if (def.id === 'print_room') {
      printRoomActive = true;
      let upkRed = def.synergy?.citywideDawahUpkeepReduction ?? 0.25;
      let effBonus = def.synergy?.citywideDawahEffectivenessBonus ?? 0.35;
      const purchased = new Set(b.upgradesPurchased || []);
      for (const upg of def.upgrades || []) {
        if (!purchased.has(upg.id)) continue;
        if (upg.modifiers?.extraDawahUpkeepReduction) upkRed += upg.modifiers.extraDawahUpkeepReduction;
        if (upg.modifiers?.extraDawahEffectivenessBonus) effBonus += upg.modifiers.extraDawahEffectivenessBonus;
      }
      printRoomUpkeepReduction = Math.max(printRoomUpkeepReduction, upkRed);
      printRoomDawahBonus = Math.max(printRoomDawahBonus, effBonus);
    }

    if (def.id === 'waqf_bakery') {
      let foodRed = def.synergy?.nearbyFoodUpkeepReduction ?? 0.4;
      const purchased = new Set(b.upgradesPurchased || []);
      for (const upg of def.upgrades || []) {
        if (!purchased.has(upg.id)) continue;
        if (upg.modifiers?.extraFoodUpkeepReduction) foodRed += upg.modifiers.extraFoodUpkeepReduction;
      }
      activeBakeries.push({
        building: b,
        radius: def.synergy?.radius ?? 4,
        reduction: foodRed,
      });
    }

    if (
      isPrayerSpaceId(def.id) &&
      (b.constructionDaysLeft ?? b.constructionDaysRemaining ?? 0) <= 0
    ) {
      const purchased = new Set(b.upgradesPurchased || []);
      const hasMaktabWing = (def.upgrades || []).some(
        (u) => purchased.has(u.id) && u.modifiers?.dawahAuraBonus
      );
      const isGenerous =
        b.hadiyaTier === HADIYA_TIERS.GENEROUS &&
        (b.unpaidHadiyaDays || 0) <= HADIYA_GRACE_DAYS;
      if (isGenerous || hasMaktabWing) {
        let auraBonus = isGenerous ? GENEROUS_HADIYA_DAWAH_AURA_BONUS : 0;
        for (const upg of def.upgrades || []) {
          if (purchased.has(upg.id) && upg.modifiers?.dawahAuraBonus) {
            auraBonus += upg.modifiers.dawahAuraBonus;
          }
        }
        generousMasjidAuras.push({
          building: b,
          radius: def.coverageRadius || 4,
          bonus: auraBonus,
        });
      }
    }
  }

  const ikhlasMultiplier = computeIkhlasMultiplier(simState.ikhlas);
  const communityExampleFactor = computeCommunityExampleFactor(
    simState.oldMuslims,
    simState.targetOldMuslimBenchmark
  );
  const newMuslimInspirationBonus = computeNewMuslimInspirationBonus(simState.newMuslims);

  let dailyWaqfIncome = 0;
  let dailyUpkeep = 0;
  let dailyCommercialUpkeep = 0;
  let dailyKhidmahUpkeep = 0;
  let dailySadaqah = 0;
  let monthlyHadiyaTotal = 0;
  let monthlyRentTotal = 0;
  let pendingHadiyaArrearsTotal = 0;
  let maxUnpaidHadiyaDays = 0;
  let dailyPopularity = 0;
  let dailyIkhlasDelta = 0;
  let oldMuslimCapacity = 0;
  let newMuslimSupportCapacity = 0;

  let activeOperationalFacilities = 0;
  let activeCharityCount = 0;
  let activeMasjidCount = 0;
  let activeCommercialWaqfCount = 0;
  let activeKhidmahServiceCount = 0;
  let hasShowcaseActive = false;
  let rawDawahUnits = 0;
  let rawOldMuslimGrowth = 0;
  let lowTrustResistance = false;
  let noiseSuburbs = false;
  let riyaWarning = false;
  let hadiyaGracePending = false;
  let hadiyaProlongedArrears = false;

  const rules = simState.scenarioRules || {};
  const noiseRuleMult = Number(rules.noisePenaltyMultiplier) || 1.0;
  const riyaRuleMult = Number(rules.riyaPenaltyMultiplier) || 1.0;

  const districtTrustDeltas = {};
  for (const d of DISTRICT_TYPES) {
    districtTrustDeltas[d] = 0;
  }

  const weatherCoveredDistricts = new Set();

  for (const b of playerBuildings) {
    const def = getBuildingDef(b.defId || b.spriteKey);
    if (!def) continue;

    const eff = computeEffectiveBuildingMetrics(b, def, scene, {
      printRoomUpkeepReduction,
      printRoomDawahBonus,
      activeBakeries,
      weatherType,
    });

    let bUpkeep = eff.upkeep;
    if (isHardMode && bUpkeep > 0) {
      bUpkeep *= HARD_MODE_UPKEEP_MULT;
      if (isSevereWeather && !eff.stormHeatMitigation) {
        bUpkeep *= 1.15;
      }
    }
    dailyUpkeep += bUpkeep;
    if (def.category === 'waqf') {
      dailyCommercialUpkeep += bUpkeep;
    } else {
      dailyKhidmahUpkeep += bUpkeep;
    }

    if (isPrayerSpaceId(def.id)) {
      const bArrears = round2(b.hadiyaArrears || 0);
      if (bArrears > 0) {
        pendingHadiyaArrearsTotal = round2(pendingHadiyaArrearsTotal + bArrears);
        const uDays = Number(b.unpaidHadiyaDays) || 1;
        maxUnpaidHadiyaDays = Math.max(maxUnpaidHadiyaDays, uDays);
        if (uDays > HADIYA_GRACE_DAYS) {
          hadiyaProlongedArrears = true;
          const cov = scanDistrictPresence(scene, b.gx, b.gy, b.size || 1, eff.coverageRadius);
          const covTotal = Object.values(cov).reduce((a, c) => a + c, 0);
          if (covTotal > 0) {
            for (const [dKey, cnt] of Object.entries(cov)) {
              districtTrustDeltas[dKey] -= 0.75 * (cnt / covTotal);
            }
          } else {
            const fbDist = scene?.tiles?.[b.gy]?.[b.gx]?.district || 'commercial_hub';
            districtTrustDeltas[fbDist] -= 0.75;
          }
        } else {
          hadiyaGracePending = true;
        }
      }
    }

    if (!eff.operational) continue;

    activeOperationalFacilities += 1;
    dailyWaqfIncome += eff.waqfIncome;
    oldMuslimCapacity += eff.oldMuslimCapacity;
    newMuslimSupportCapacity += eff.newMuslimSupportCapacity;

    if (def.category === 'waqf') {
      activeCommercialWaqfCount += 1;
    } else {
      activeKhidmahServiceCount += 1;
    }

    if (def.category === 'charity') activeCharityCount += 1;
    if (isPrayerSpaceId(def.id)) {
      activeMasjidCount += 1;
      monthlyHadiyaTotal += computeMasjidMonthlyHadiya(b, def, simState);
      monthlyRentTotal += computeMasjidMonthlyRent(b, def, simState);
      dailySadaqah = round2(
        dailySadaqah + computePrayerSpaceDailySadaqah(b, def, eff, scene, simState, clockState)
      );
      if (eff.stormHeatMitigation) {
        const cov = scanDistrictPresence(scene, b.gx, b.gy, b.size || 1, eff.coverageRadius);
        for (const dKey of Object.keys(cov)) {
          weatherCoveredDistricts.add(dKey);
        }
      }
    }
    if (def.id === 'grand_masjid' || def.id === 'mahfil_stage') {
      hasShowcaseActive = true;
    }

    const district = scene?.tiles?.[b.gy]?.[b.gx]?.district || 'commercial_hub';
    const localTrust = simState.districtTrust?.[district] ?? simState.cityTrust;
    const coverageCounts = scanDistrictPresence(scene, b.gx, b.gy, b.size || 1, eff.coverageRadius);

    // Skepticism Gate: dawah_stall & mahfil_stage in <25% Trust district backfire
    const hitsSkepticGate =
      (def.id === 'dawah_stall' || def.id === 'mahfil_stage') &&
      localTrust < DAWAH_MIN_TRUST;

    if (hitsSkepticGate) {
      lowTrustResistance = true;
      districtTrustDeltas[district] -= 1.6;
      dailyIkhlasDelta -= 0.4;
      continue;
    }

    // Seasonal multipliers
    let popMult = 1.0;
    let trustMult = 1.0;
    let oldMult = 1.0;
    let dawahSeasonalMult = 1.0;

    if (ramadanActive) {
      if (
        def.id === 'iftar_pavilion' ||
        def.id === 'musalla' ||
        def.id === 'neighborhood_masjid' ||
        def.id === 'grand_masjid'
      ) {
        popMult *= 2.0;
        oldMult *= 2.0;
      }
    }

    // Generous Hadiya frees masjid staff from financial stress -> steady Trust & local revival boost (ZERO Ikhlas purchase!)
    if (
      isPrayerSpaceId(def.id) &&
      b.hadiyaTier === HADIYA_TIERS.GENEROUS &&
      (b.unpaidHadiyaDays || 0) <= HADIYA_GRACE_DAYS
    ) {
      trustMult *= GENEROUS_HADIYA_TRUST_MULT;
      oldMult *= 1.15;
    }

    if (jumuahActive) {
      if (def.id === 'neighborhood_masjid') popMult *= 1.5;
      if (def.id === 'grand_masjid') popMult *= 2.0;
    }

    if (weatherType === SEASONAL_EVENT_TYPES.MONSOON_WINTER) {
      if (def.id === 'relief_depot' || def.id === 'food_tent') {
        popMult *= 2.5 * eff.weatherBonusMult;
        trustMult *= 2.5 * eff.weatherBonusMult;
        for (const dKey of Object.keys(coverageCounts)) {
          weatherCoveredDistricts.add(dKey);
        }
      }
    } else if (weatherType === SEASONAL_EVENT_TYPES.HEATWAVE) {
      if (def.id === 'water_station' || def.id === 'medical_outpost') {
        popMult *= 2.5 * eff.weatherBonusMult;
        trustMult *= 2.5 * eff.weatherBonusMult;
        for (const dKey of Object.keys(coverageCounts)) {
          weatherCoveredDistricts.add(dKey);
        }
      }
    } else if (weatherType === SEASONAL_EVENT_TYPES.EXAM_WEEK) {
      if (
        (def.id === 'library_annex' || def.id === 'inquiry_desk') &&
        (district === 'university_quarter' || coverageCounts.university_quarter > 0)
      ) {
        popMult *= 2.2 * eff.examWeekMult;
        dawahSeasonalMult *= 2.2;
      }
    }

    // Speaker Volume vs Quiet Suburbs on Mahfil Stage
    if (def.id === 'mahfil_stage') {
      const vol = b.speakerVolume || 'balanced';
      if (vol === 'loud') {
        if (district === 'commercial_hub' || district === 'low_income_residential') {
          popMult *= 1.3;
        }
        const noisePresence = scanDistrictPresence(scene, b.gx, b.gy, b.size || 1, eff.noiseRadius);
        if (noisePresence.quiet_suburbs > 0) {
          noiseSuburbs = true;
          districtTrustDeltas.quiet_suburbs -= 2.0 * eff.noisePenaltyMult * noiseRuleMult;
          dailyIkhlasDelta -= 1.0 * eff.noisePenaltyMult * noiseRuleMult;
        }
        if (noiseRuleMult > 1.0 && noisePresence.university_quarter > 0) {
          districtTrustDeltas.university_quarter -= 0.75 * eff.noisePenaltyMult * noiseRuleMult;
        }
      }
    }

    // University curiosity synergy on library_annex & inquiry_desk
    if (
      (def.id === 'library_annex' || def.id === 'inquiry_desk') &&
      (district === 'university_quarter' || coverageCounts.university_quarter > 0)
    ) {
      dawahSeasonalMult *= 1.35;
    }

    dailyPopularity += eff.popularityPerDay * popMult;

    // Distribute trust gains primarily to covered districts
    const coveredTotal = Object.values(coverageCounts).reduce((a, c) => a + c, 0);
    if (coveredTotal > 0) {
      for (const [dKey, cnt] of Object.entries(coverageCounts)) {
        districtTrustDeltas[dKey] += eff.trustDeltaPerDay * trustMult * (cnt / coveredTotal);
      }
    } else {
      districtTrustDeltas[district] += eff.trustDeltaPerDay * trustMult;
    }

    // Ikhlas impact (extra sincerity reward for serving needy/skeptical neighborhoods)
    const needyServiceMult =
      def.category === 'charity' &&
      (district === 'low_income_residential' || district === 'high_skepticism')
        ? 1.35
        : 1.0;
    dailyIkhlasDelta += eff.ikhlasImpact * 0.25 * needyServiceMult;

    // Old Muslim prayer/learning growth contribution
    if (
      def.id === 'musalla' ||
      def.id === 'neighborhood_masjid' ||
      def.id === 'grand_masjid' ||
      def.id === 'maktab' ||
      def.id === 'iftar_pavilion' ||
      def.id === 'workshop_hall'
    ) {
      const reachMult = isPrayerSpaceId(def.id)
        ? computeWalkingReachMetrics(scene, b, eff.coverageRadius || def.coverageRadius, clockState)
            .dailyPrayerTurnoutMult
        : 1.0;
      rawOldMuslimGrowth += (eff.oldMuslimCapacity / 28) * oldMult * (eff.footTrafficMult ?? 1.0) * reachMult;
    }

    // Dawah-capable New Muslim conversion driver (strictly Dawah-capable buildings)
    if (def.dawahCapable) {
      const baseConversionPower =
        def.id === 'new_muslim_hub'
          ? 0.45
          : def.id === 'inquiry_desk'
            ? 0.42
            : def.id === 'library_annex'
              ? 0.28
              : 0.36; // dawah_stall
      const trustBoost = 0.65 + (localTrust / 100) * 0.7;
      let masjidAuraMult = 1.0;
      for (const aura of generousMasjidAuras) {
        if (footprintDistance(b, aura.building) <= aura.radius) {
          masjidAuraMult = Math.max(masjidAuraMult, 1 + aura.bonus);
        }
      }
      rawDawahUnits +=
        baseConversionPower *
        eff.dawahMult *
        (eff.footTrafficMult ?? 1.0) *
        masjidAuraMult *
        dawahSeasonalMult *
        trustBoost;
    }
  }

  // Uncovered weather hardship trust dip (stronger strain on Hard Mode)
  if (
    weatherType === SEASONAL_EVENT_TYPES.MONSOON_WINTER ||
    weatherType === SEASONAL_EVENT_TYPES.HEATWAVE
  ) {
    const weatherPenalty = isHardMode ? 0.78 : 0.45;
    const weights = getCityDistrictWeights(scene);
    for (const dKey of Object.keys(weights)) {
      if (!weatherCoveredDistricts.has(dKey)) {
        districtTrustDeltas[dKey] -= weatherPenalty;
      }
    }
  }

  // Hard Mode: faster Ikhlas decay if commercial Waqf buildings outnumber active Khidmah/masjid service
  if (isHardMode && activeCommercialWaqfCount > activeKhidmahServiceCount) {
    const excess = activeCommercialWaqfCount - activeKhidmahServiceCount;
    dailyIkhlasDelta -= 1.35 * excess * riyaRuleMult;
  }

  // Riya penalty: showcase buildings without basic charity or severe overcrowding
  const overcrowdedMasjid =
    activeMasjidCount > 0 && simState.oldMuslims > oldMuslimCapacity * 1.15;
  if (hasShowcaseActive && (activeCharityCount === 0 || simState.oldMuslims > Math.max(20, oldMuslimCapacity * 1.25))) {
    riyaWarning = true;
    dailyIkhlasDelta -= 2.2 * riyaRuleMult;
  }

  // Old Muslim capacity clamping / overcrowding stall
  let dailyOldMuslims = 0;
  if (oldMuslimCapacity <= 0 && playerBuildings.length > 0) {
    dailyOldMuslims = 0;
  } else if (simState.oldMuslims >= oldMuslimCapacity && oldMuslimCapacity > 0) {
    // Severely overcrowded slows/stagnates
    dailyOldMuslims = simState.oldMuslims > oldMuslimCapacity * 1.25 ? -0.4 : 0;
  } else {
    dailyOldMuslims = rawOldMuslimGrowth * newMuslimInspirationBonus;
  }

  // New Muslim coupled conversion curve + >10 retention gate
  let needsNewMuslimHub = false;
  let retentionFactor = 1.0;
  if (simState.newMuslims > 10 && simState.newMuslims >= newMuslimSupportCapacity) {
    needsNewMuslimHub = true;
    retentionFactor = 0.05; // Stalls when revert mentorship/Masjid capacity is missing
    const weights = getCityDistrictWeights(scene);
    for (const dKey of Object.keys(weights)) {
      districtTrustDeltas[dKey] -= 0.2;
    }
  }

  const dailyNewMuslims =
    rawDawahUnits * communityExampleFactor * ikhlasMultiplier * retentionFactor;

  // Split Ledger Net Flow Projections:
  // - `amanahPool` receives `dailySadaqah` from active prayer spaces and absorbs `dailyKhidmahUpkeep` first.
  // - `waqfTreasury` (`funds`) receives `dailyWaqfIncome`, pays `dailyCommercialUpkeep`, and covers any Khidmah upkeep shortfall.
  const amanahBuffer = Math.max(0, Number(simState.amanahPool) || 0) + dailySadaqah;
  const khidmahCoveredByAmanah = Math.min(dailyKhidmahUpkeep, amanahBuffer);
  const khidmahSpillToWaqf = Math.max(0, dailyKhidmahUpkeep - khidmahCoveredByAmanah);

  const dailyNetAmanah = dailySadaqah - Math.min(dailyKhidmahUpkeep, dailySadaqah);
  const dailyNetWaqf = dailyWaqfIncome - dailyCommercialUpkeep - khidmahSpillToWaqf;
  const dailyNetFunds = dailyNetWaqf;

  // Compute weighted citywide daily Trust delta
  const districtWeights = getCityDistrictWeights(scene);
  let totalW = 0;
  let weightedTrustDelta = 0;
  for (const [dKey, w] of Object.entries(districtWeights)) {
    totalW += w;
    weightedTrustDelta += (districtTrustDeltas[dKey] ?? 0) * w;
  }
  const dailyTrustDelta = totalW > 0 ? weightedTrustDelta / totalW : 0;

  return {
    dailyWaqfIncome,
    dailySadaqah,
    dailyUpkeep,
    dailyCommercialUpkeep,
    dailyKhidmahUpkeep,
    dailyNetFunds,
    dailyNetWaqf,
    dailyNetAmanah,
    monthlyHadiyaTotal,
    monthlyRentTotal,
    pendingHadiyaArrearsTotal,
    mahallaMuslimPercent: computeMahallaMuslimPercent(simState),
    maxUnpaidHadiyaDays,
    dailyPopularity,
    dailyTrustDelta,
    dailyIkhlasDelta,
    dailyOldMuslims,
    dailyNewMuslims,
    oldMuslimCapacity,
    newMuslimSupportCapacity,
    communityExampleFactor,
    ikhlasMultiplier,
    newMuslimInspirationBonus,
    printRoomActive,
    districtTrustDeltas,
    diagnosticFlags: {
      lowTrustResistance,
      noiseSuburbs,
      riyaWarning,
      overcrowdedMasjid,
      needsNewMuslimHub,
      printRoomActive,
      hasActiveWaqf: dailyWaqfIncome > 0,
      hadiyaGracePending,
      hadiyaProlongedArrears,
    },
  };
}

export function triggerEidCelebration(
  scene,
  simState,
  clockState,
  { eidType = null, overrideMuslimPercent = null } = {}
) {
  if (!simState) return null;
  const resolvedType =
    eidType || getEidType(clockState) || 'eid_al_fitr';
  const computedPct = computeMahallaMuslimPercent(simState);
  const muslimPercent = Number.isFinite(Number(overrideMuslimPercent))
    ? clamp(Number(overrideMuslimPercent), 0, 100)
    : computedPct;
  const tier = muslimPercent >= MAHALLA_EID_MUSLIM_PCT_THRESHOLD ? 2 : 1;

  const activeMosques = (scene?.structures || []).filter(
    (s) =>
      s.isPlayer &&
      !s.isConstructing &&
      !s.isPaused &&
      (s.constructionDaysLeft ?? s.constructionDaysRemaining ?? 0) <= 0 &&
      isPrayerSpaceId(s.defId || s.spriteKey)
  );
  const rates = computeDailyRates(scene, simState, clockState);
  const baseSadaqahGift =
    activeMosques.length > 0
      ? 125 + activeMosques.length * 85 + (rates.dailySadaqah || 0) * 1.35
      : 90;
  const sadaqahBonus = round2(baseSadaqahGift * (tier === 2 ? 1.45 : 1.0));
  const trustBoost = tier === 2 ? 4.8 : 2.2;

  simState.amanahPool = round2((simState.amanahPool || 0) + sadaqahBonus);
  settlePendingHadiyaArrears(scene, simState);

  const clearedFatigue = (simState.donationFatigueDays || 0) > 0;
  simState.donationFatigueDays = 0;

  if (simState.districtTrust) {
    for (const dKey of DISTRICT_TYPES) {
      const cur = simState.districtTrust[dKey] ?? simState.cityTrust ?? 28;
      simState.districtTrust[dKey] = Math.round(clamp(cur + trustBoost, 0, 100) * 10) / 10;
    }
  }
  simState.cityTrust = Math.round(clamp((simState.cityTrust || 0) + trustBoost, 0, 100) * 10) / 10;

  simState.activeEidCelebration = {
    active: true,
    type: resolvedType === 'eid_al_adha' ? 'eid_al_adha' : 'eid_al_fitr',
    tier,
    muslimPercent: Math.round(muslimPercent * 10) / 10,
    sadaqahBonus,
    sadaqahBoost: sadaqahBonus,
    trustBoost,
    trustBump: trustBoost,
    clearedFatigue,
    daysRemaining: 1.0,
    leadMosqueId: activeMosques[0]?.id || null,
  };
  return simState.activeEidCelebration;
}

export function pruneResolvedAdvisorAlerts(scene, simState, clockState = null) {
  if (!simState || !Array.isArray(simState.advisorQueue) || simState.advisorQueue.length === 0) {
    return false;
  }
  const rates =
    simState.rates || (scene ? computeDailyRates(scene, simState, clockState) : null);
  const f = rates?.diagnosticFlags || {};
  const beforeLen = simState.advisorQueue.length;

  simState.advisorQueue = simState.advisorQueue.filter((entry) => {
    if (!entry || !entry.key) return false;
    switch (entry.key) {
      case 'pulse.weatherRelief':
        return Boolean(simState.activeSeasonalEvent);
      case 'pulse.lowTrustDawah':
        return Boolean(f.lowTrustResistance);
      case 'pulse.noiseSuburbs':
        return Boolean(f.noiseSuburbs);
      case 'pulse.riyaWarning':
        return Boolean(f.riyaWarning);
      case 'pulse.overcrowdedMasjid':
        return Boolean(f.overcrowdedMasjid);
      case 'pulse.needsNewMuslimHub':
        return Boolean(f.needsNewMuslimHub);
      case 'pulse.lowFunds':
        return !simState.unlimitedFunds && (simState.funds ?? 0) < 800;
      case 'pulse.ramadanSoon':
        return clockState ? clockState.month === 8 && clockState.day >= 5 : true;
      default:
        return true;
    }
  });

  return simState.advisorQueue.length !== beforeLen;
}

export class SimulationEngine {
  constructor(initialOptions = {}) {
    this.state = createSimulationState(initialOptions);
  }

  getState() {
    return this.state;
  }

  loadState(saved) {
    this.state = createSimulationState(saved || {});
    this.state.advisorQueue = deduplicateAdvisorQueue(saved?.advisorQueue);
    this.state.lastAdvisorDayByKey = saved?.lastAdvisorDayByKey ? { ...saved.lastAdvisorDayByKey } : {};
    this.state.triggeredCustomRules = saved?.triggeredCustomRules ? { ...saved.triggeredCustomRules } : {};
    this.state.ruleCooldowns = saved?.ruleCooldowns ? { ...saved.ruleCooldowns } : {};
    this.state.milestonesTriggered = saved?.milestonesTriggered ? { ...saved.milestonesTriggered } : {};
    return this.state;
  }

  setDifficulty(difficulty, { force = false } = {}) {
    if (this.state.difficultyLocked && !force) {
      return this.state.difficulty;
    }
    this.state.difficulty = normalizeDifficultyMode(difficulty);
    return this.state.difficulty;
  }

  pushAdvisorEntry(key, dayStamp, params = null) {
    if (this.state.difficulty !== DIFFICULTY_MODES.GUIDED) {
      return false;
    }
    const id = getAdvisorEntryId({ key, params });
    const lastDay = this.state.lastAdvisorDayByKey[key];
    const existingIdx = this.state.advisorQueue.findIndex((e) => getAdvisorEntryId(e) === id);
    if (typeof lastDay === 'number' && dayStamp - lastDay < 1.5 && existingIdx !== -1) {
      return false;
    }
    this.state.lastAdvisorDayByKey[key] = dayStamp;
    if (existingIdx !== -1) {
      this.state.advisorQueue.splice(existingIdx, 1);
    }
    this.state.advisorQueue.unshift({
      id,
      key,
      params,
      dayStamp,
    });
    if (this.state.advisorQueue.length > 12) {
      this.state.advisorQueue.length = 12;
    }
    return true;
  }

  triggerSeasonalEvent(type, durationDays = 2.5, variant = null) {
    let weatherVisual = null;
    if (type === SEASONAL_EVENT_TYPES.MONSOON_WINTER) {
      weatherVisual =
        variant ||
        (this.state.scenarioRules?.frequentMonsoon || this.state.seasonalSeq % 2 === 1
          ? 'monsoon'
          : 'cold_snap');
    } else if (type === SEASONAL_EVENT_TYPES.HEATWAVE) {
      weatherVisual = 'heatwave';
    }
    this.state.activeSeasonalEvent = {
      type,
      daysRemaining: durationDays,
      weatherVisual,
    };
    return this.state.activeSeasonalEvent;
  }

  /**
   * Trigger Two-Level Eid Celebration (1st Shawwal — Eid al-Fitr or 10th Dhul-Hijjah — Eid al-Adha):
   *  - Tier 1 (Standard Eid, any Muslim %): Festive banner, masjid lantern glow, Eid Sadaqah -> amanahPool,
   *    modest Trust bump, and immediate clearing of Donation Fatigue.
   *  - Tier 2 (Mahalla-Wide Eid, Muslim % >= 80%): Warm golden-amber ambient map tint, lit neighborhood windows,
   *    object-pooled golden light motes (disabled on Low graphics), and larger community unity/Trust boost.
   */
  triggerEidCelebration(scene, clockState, options = {}) {
    return triggerEidCelebration(scene, this.state, clockState, options);
  }

  /**
   * Immediately prune weather & diagnostic Community Pulse alerts whose underlying condition has resolved.
   */
  pruneResolvedAlerts(scene, clockState) {
    return pruneResolvedAdvisorAlerts(scene, this.state, clockState);
  }

  /**
   * Process one half-day (Morning->Night or Night->Morning) simulation step.
   */
  processHalfDayTick(scene, clockState, transition = null) {
    const dtDays = 0.5;

    // 1. Advance scaled construction & temporary event expiration timers
    // (Skipped here when continuous per-frame `advanceBuildingTimersSeconds` is active in live render loop!)
    const timerEvents = scene?._continuousBuildTimersActive
      ? {
          completedConstructions: [],
          expiredEvents: [],
          completedCityConstructions: [],
          startedCityDevelopments: [],
        }
      : advanceBuildingTimers(scene, dtDays);
    for (const ev of timerEvents.expiredEvents || []) {
      const defId = ev.defId || ev.spriteKey;
      this.state.completedEventsByType[defId] = (this.state.completedEventsByType[defId] || 0) + 1;
    }

    // 2. Compute rates & apply split-ledger half-day deltas
    const rates = computeDailyRates(scene, this.state, clockState);
    this.state.rates = rates;

    const halfSadaqah = round2(rates.dailySadaqah * dtDays);
    const halfWaqfIncome = round2(rates.dailyWaqfIncome * dtDays);
    const halfCommercialUpkeep = round2(rates.dailyCommercialUpkeep * dtDays);
    const halfKhidmahUpkeep = round2(rates.dailyKhidmahUpkeep * dtDays);

    const prevFunds = this.state.funds;
    const prevAmanah = this.state.amanahPool;

    // 2a. Voluntary Sadaqah flows strictly into ring-fenced amanahPool
    if (halfSadaqah > 0) {
      this.state.amanahPool = round2(this.state.amanahPool + halfSadaqah);
    }

    // 2b. Commercial Waqf income flows into waqfTreasury (`funds`)
    if (halfWaqfIncome > 0) {
      this.state.funds = round2(this.state.funds + halfWaqfIncome);
    }

    if (!this.state.unlimitedFunds) {
      // Commercial Waqf upkeep is paid strictly from waqfTreasury
      if (halfCommercialUpkeep > 0) {
        this.state.funds = round2(this.state.funds - halfCommercialUpkeep);
      }
      // Masjid & non-commercial Khidmah/Dawah upkeep draws from amanahPool first, spilling remainder to waqfTreasury
      if (halfKhidmahUpkeep > 0) {
        const fromAmanah = round2(Math.min(this.state.amanahPool, halfKhidmahUpkeep));
        this.state.amanahPool = round2(Math.max(0, this.state.amanahPool - fromAmanah));
        const remUpkeep = round2(Math.max(0, halfKhidmahUpkeep - fromAmanah));
        if (remUpkeep > 0) {
          this.state.funds = round2(this.state.funds - remUpkeep);
        }
      }
    }

    // 2c. Auto-settle any pending Hadiya arrears as soon as funds exist in amanahPool or waqfTreasury
    const midSettle = settlePendingHadiyaArrears(scene, this.state);

    // 2d. Advance unpaidHadiyaDays on any mosque still holding unpaid arrears
    for (const b of scene?.structures || []) {
      if (!b.isPlayer || !isPrayerSpaceId(b.defId || b.spriteKey)) continue;
      if ((b.hadiyaArrears || 0) > 0.009) {
        b.unpaidHadiyaDays = round2((Number(b.unpaidHadiyaDays) || 0) + dtDays);
        this.state.hadUnpaidHadiyaArrears = true;
        this.state.totalUnpaidHadiyaDaysEver = round2(
          (this.state.totalUnpaidHadiyaDaysEver || 0) + dtDays
        );
      } else {
        b.hadiyaArrears = 0;
        b.unpaidHadiyaDays = 0;
      }
    }

    // 2e. Monthly Staff Hadiya + Leased Musalla Rent Payday (once per Hijri month on Month Day 1 rollover)
    let monthlyHadiyaReport = null;
    if (transition?.type === 'night_to_morning' && clockState?.day === 1) {
      monthlyHadiyaReport = processMonthlyHadiyaPayday(scene, this.state);
    }

    // 2e-ii. Two-Level Eid Celebrations (1st Shawwal — Eid al-Fitr & 10th Dhul-Hijjah — Eid al-Adha)
    let eidReport = null;
    if (this.state.activeEidCelebration) {
      this.state.activeEidCelebration.daysRemaining = round2(
        Math.max(0, (this.state.activeEidCelebration.daysRemaining || 0) - dtDays)
      );
      if (this.state.activeEidCelebration.daysRemaining <= 0.001) {
        this.state.activeEidCelebration = null;
      }
    }
    const naturalEidType = transition?.type === 'night_to_morning' ? getEidType(clockState) : null;
    if (naturalEidType) {
      eidReport = this.triggerEidCelebration(scene, clockState, { eidType: naturalEidType });
    }

    // 2f. Advance active Community Sadaqah Upgrade Drives & Donation Fatigue timer
    if (this.state.donationFatigueDays > 0) {
      this.state.donationFatigueDays = round2(Math.max(0, this.state.donationFatigueDays - dtDays));
    }
    const completedUpgradeDrives = [];
    for (const b of scene?.structures || []) {
      if (!b.isPlayer || !b.activeUpgradeDrive) continue;
      if (b.isConstructing || b.isPaused) continue;
      const drive = b.activeUpgradeDrive;
      const def = getBuildingDef(b.defId || b.spriteKey);
      if (!def) continue;

      if (this.state.buildFastActive) {
        drive.collectedAmount = drive.targetAmount;
      } else {
        const district = scene?.tiles?.[b.gy]?.[b.gx]?.district || 'commercial_hub';
        const localTrust = this.state.districtTrust?.[district] ?? this.state.cityTrust ?? 28;
        const trustMult = 0.65 + (clamp(localTrust, 0, 100) / 100) * 0.95;
        const ikhlasMult = computeIkhlasMultiplier(this.state.ikhlas);
        const dayNum = Math.floor(clockState?.totalDaysElapsed || 0) + 1;
        const seed = Math.sin(dayNum * 19.13 + (b.gx || 0) * 41.7 + (b.gy || 0) * 23.9) * 15731.7;
        const ripple = 0.90 + (seed - Math.floor(seed)) * 0.20;
        const jumuahBoost = isJumuah(clockState) ? 1.85 : 1.0;
        const ramadanBoost = isRamadan(clockState) ? RAMADAN_SADAQAH_MULT : 1.0;
        const fatigueMult = this.state.donationFatigueDays > 0 ? DONATION_FATIGUE_RATE_MULT : 1.0;
        // Scale base pledge rate so a typical upgrade fills over ~4–8 days
        const driveBase = Math.max(75, (drive.targetAmount || 400) * 0.16);
        const pledgeDelta = round2(
          driveBase * trustMult * ikhlasMult * ripple * jumuahBoost * ramadanBoost * fatigueMult * dtDays
        );
        drive.collectedAmount = round2(
          Math.min(drive.targetAmount, (drive.collectedAmount || 0) + pledgeDelta)
        );
      }

      if (drive.collectedAmount + 0.009 >= drive.targetAmount) {
        if (!Array.isArray(b.upgradesPurchased)) b.upgradesPurchased = [];
        if (!b.upgradesPurchased.includes(drive.upgradeId)) {
          b.upgradesPurchased.push(drive.upgradeId);
        }
        if (drive.mode === 'drive_100' && !drive.toppedOff && isPrayerSpaceId(def.id)) {
          this.state.completedFullDriveUpgrade = true;
        }
        if (def.id === 'grand_masjid' && isRamadan(clockState)) {
          this.state.completedGrandMasjidUpgradeInRamadan = true;
        }
        completedUpgradeDrives.push({
          building: b,
          upgradeId: drive.upgradeId,
          mode: drive.mode,
        });
        b.activeUpgradeDrive = null;
      }
    }

    const deltaFunds = round2(this.state.funds - prevFunds);
    const deltaAmanah = round2(this.state.amanahPool - prevAmanah);
    const deltaPop = rates.dailyPopularity * dtDays;
    const deltaIkhlas = rates.dailyIkhlasDelta * dtDays;

    this.state.popularity = Math.max(0, Math.round(this.state.popularity + deltaPop));
    this.state.ikhlas = clamp(
      Math.round((this.state.ikhlas + deltaIkhlas) * 10) / 10,
      0,
      100
    );
    this.state.minIkhlasReached = Math.min(
      this.state.minIkhlasReached ?? this.state.ikhlas,
      this.state.ikhlas
    );
    if (this.state.ikhlas >= 95) {
      this.state.reachedIkhlas95 = true;
    } else if (this.state.reachedIkhlas95) {
      this.state.droppedBelow95After95 = true;
    }
    if (this.state.ikhlas + 0.1 < (this.state.initialIkhlas ?? 75)) {
      this.state.droppedBelowStartIkhlas = true;
    }
    this.state.minWaqfReached = Math.min(
      this.state.minWaqfReached ?? this.state.funds,
      this.state.funds
    );

    // Update per-district trust & weighted cityTrust
    const weights = getCityDistrictWeights(scene);
    let totalW = 0;
    let trustSum = 0;
    for (const dKey of DISTRICT_TYPES) {
      const nextDist = clamp(
        (this.state.districtTrust[dKey] ?? this.state.cityTrust) +
          (rates.districtTrustDeltas[dKey] ?? 0) * dtDays,
        0,
        100
      );
      this.state.districtTrust[dKey] = Math.round(nextDist * 10) / 10;
      const w = weights[dKey] || 0;
      if (w > 0) {
        totalW += w;
        trustSum += nextDist * w;
      }
    }
    const prevCityTrust = this.state.cityTrust;
    if (totalW > 0) {
      this.state.cityTrust = clamp(Math.round((trustSum / totalW) * 10) / 10, 0, 100);
    }
    if (
      this.state.activeSeasonalEvent?.type === SEASONAL_EVENT_TYPES.MONSOON_WINTER &&
      this.state.cityTrust + 1e-6 < prevCityTrust
    ) {
      this.state.activeStormLostTrust = true;
    }

    // Smooth fractional accumulation for integer Old/New Muslim HUD counters
    this.state._oldFrac += rates.dailyOldMuslims * dtDays;
    if (this.state._oldFrac >= 1) {
      const whole = Math.floor(this.state._oldFrac);
      this.state.oldMuslims += whole;
      this.state._oldFrac -= whole;
    } else if (this.state._oldFrac <= -1) {
      const whole = Math.ceil(this.state._oldFrac);
      this.state.oldMuslims = Math.max(0, this.state.oldMuslims + whole);
      this.state._oldFrac -= whole;
    }

    this.state._newFrac += rates.dailyNewMuslims * dtDays;
    if (this.state._newFrac >= 1) {
      const whole = Math.floor(this.state._newFrac);
      this.state.newMuslims += whole;
      this.state._newFrac -= whole;
    }

    // 3. Check 100% Ikhlas Barakah Endowment Milestone
    let justUnlockedIkhlas100 = false;
    if (this.state.ikhlas >= IKHLAS_DISCOUNT_THRESHOLD && !this.state.ikhlas100Unlocked) {
      this.state.ikhlas100Unlocked = true;
      justUnlockedIkhlas100 = true;
      if (this.state.unlockedBuildingIds instanceof Set) {
        this.state.unlockedBuildingIds.add('grand_masjid');
      }
      this.pushAdvisorEntry('pulse.ikhlas100', clockState.totalDaysElapsed);
    }

    // 4. Manage periodic seasonal weather/city events (outside Ramadan)
    let startedSeasonalEvent = null;
    const sRules = this.state.scenarioRules || {};
    const rotation = sRules.frequentMonsoon
      ? [SEASONAL_EVENT_TYPES.MONSOON_WINTER, SEASONAL_EVENT_TYPES.MONSOON_WINTER, SEASONAL_EVENT_TYPES.HEATWAVE]
      : sRules.examWeekBias
        ? [SEASONAL_EVENT_TYPES.EXAM_WEEK, SEASONAL_EVENT_TYPES.MONSOON_WINTER, SEASONAL_EVENT_TYPES.EXAM_WEEK, SEASONAL_EVENT_TYPES.HEATWAVE]
        : SEASONAL_ROTATION;
    const nextCooldown = sRules.frequentMonsoon ? 3 : sRules.examWeekBias ? 4 : 5;

    if (this.state.activeSeasonalEvent) {
      const wasStorm = this.state.activeSeasonalEvent.type === SEASONAL_EVENT_TYPES.MONSOON_WINTER;
      this.state.activeSeasonalEvent.daysRemaining -= dtDays;
      if (this.state.activeSeasonalEvent.daysRemaining <= 0) {
        if (
          wasStorm &&
          this.state.activeStormStartTrust !== null &&
          !this.state.activeStormLostTrust &&
          this.state.cityTrust >= this.state.activeStormStartTrust
        ) {
          this.state.completedStormWithoutTrustLoss = true;
        }
        this.state.activeStormStartTrust = null;
        this.state.activeStormLostTrust = false;
        this.state.activeSeasonalEvent = null;
        this.state.seasonalCooldownDays = nextCooldown;
      }
    } else if (!isRamadan(clockState)) {
      this.state.seasonalCooldownDays -= dtDays;
      if (this.state.seasonalCooldownDays <= 0) {
        const nextType = rotation[this.state.seasonalSeq % rotation.length];
        this.state.seasonalSeq += 1;
        const dur = nextType === SEASONAL_EVENT_TYPES.EXAM_WEEK ? 3 : 2.5;
        startedSeasonalEvent = this.triggerSeasonalEvent(nextType, dur);
        if (nextType === SEASONAL_EVENT_TYPES.MONSOON_WINTER) {
          this.state.activeStormStartTrust = this.state.cityTrust;
          this.state.activeStormLostTrust = false;
        }
        this.pushAdvisorEntry('pulse.weatherRelief', clockState.totalDaysElapsed);
      }
    }

    // 5. Guided-mode diagnostic pulse hints
    const dayStamp = clockState.totalDaysElapsed;
    const f = rates.diagnosticFlags;
    if (f.lowTrustResistance) this.pushAdvisorEntry('pulse.lowTrustDawah', dayStamp);
    if (f.noiseSuburbs) this.pushAdvisorEntry('pulse.noiseSuburbs', dayStamp);
    if (f.riyaWarning) this.pushAdvisorEntry('pulse.riyaWarning', dayStamp);
    if (f.overcrowdedMasjid) this.pushAdvisorEntry('pulse.overcrowdedMasjid', dayStamp);
    if (f.needsNewMuslimHub) this.pushAdvisorEntry('pulse.needsNewMuslimHub', dayStamp);
    if (this.state.funds < 800) this.pushAdvisorEntry('pulse.lowFunds', dayStamp);
    if (clockState.month === 8 && clockState.day >= 5) {
      this.pushAdvisorEntry('pulse.ramadanSoon', dayStamp);
    }

    // Recompute rates post-tick for crisp HUD projection & live-clear resolved Community Pulse alerts
    this.state.rates = computeDailyRates(scene, this.state, clockState);
    pruneResolvedAdvisorAlerts(scene, this.state, clockState);

    return {
      transition,
      deltaFunds,
      deltaAmanah,
      deltaPop,
      justUnlockedIkhlas100,
      startedSeasonalEvent,
      monthlyHadiyaReport,
      eidReport,
      settledArrearsMosques: [
        ...(midSettle.settledMosques || []),
        ...(monthlyHadiyaReport?.settledMosques || []),
      ],
      completedUpgradeDrives,
      ...timerEvents,
    };
  }
}

/**
 * Safe Declarative WHEN -> THEN Custom Logic Rule Evaluator (ZERO eval / Function).
 * Supports 10 triggers, repeat guards (once / yearly + cooldown), and 7 actions.
 */
export function evaluateCustomLogicRules(scenarioDef, scene, simEngine, clockState) {
  const fired = [];
  const rules = scenarioDef?.customRules;
  if (!Array.isArray(rules) || rules.length === 0 || !simEngine || !clockState) {
    return { fired };
  }

  const state = simEngine.getState();
  if (!state.triggeredCustomRules) state.triggeredCustomRules = {};
  if (!state.ruleCooldowns) state.ruleCooldowns = {};

  const currentDayNum = Math.floor(clockState.totalDaysElapsed || 0) + 1;
  const yearStamp = clockState.year || 1;
  const totalDays = clockState.totalDaysElapsed || 0;

  // Count completed player buildings by ID
  const completedCounts = new Map();
  for (const s of scene?.structures || []) {
    if (!s.isPlayer || s.isConstructing || (s.constructionDaysLeft ?? 0) > 0) continue;
    const key = s.defId || s.spriteKey;
    completedCounts.set(key, (completedCounts.get(key) || 0) + 1);
  }

  for (const rule of rules.slice(0, 12)) {
    if (!rule || !rule.id || !rule.triggerType || !rule.actionType) continue;

    // Repeat guard
    const prevYear = state.triggeredCustomRules[rule.id];
    if (rule.repeatMode === 'once' && prevYear !== undefined) continue;
    if (rule.repeatMode === 'yearly' && prevYear === yearStamp) continue;

    // Cooldown guard for threshold rules (prevents spamming within same day)
    const lastFiredDay = state.ruleCooldowns[rule.id];
    if (typeof lastFiredDay === 'number' && totalDays - lastFiredDay < 1.0) continue;

    let triggered = false;
    switch (rule.triggerType) {
      case 'day_eq':
        triggered = currentDayNum === Math.max(1, Math.round(rule.triggerValue || 1));
        break;
      case 'trust_gte':
        triggered = state.cityTrust >= Number(rule.triggerValue || 0);
        break;
      case 'trust_lte':
        triggered = state.cityTrust <= Number(rule.triggerValue || 0);
        break;
      case 'ikhlas_gte':
        triggered = state.ikhlas >= Number(rule.triggerValue || 0);
        break;
      case 'ikhlas_lte':
        triggered = state.ikhlas <= Number(rule.triggerValue || 0);
        break;
      case 'funds_lte':
        triggered = state.funds <= Number(rule.triggerValue || 0);
        break;
      case 'funds_gte':
        triggered = state.funds >= Number(rule.triggerValue || 0);
        break;
      case 'old_muslims_gte':
        triggered = state.oldMuslims >= Number(rule.triggerValue || 0);
        break;
      case 'new_muslims_gte':
        triggered = state.newMuslims >= Number(rule.triggerValue || 0);
        break;
      case 'building_completed':
        triggered = (completedCounts.get(rule.triggerBuildingId) || 0) >= Math.max(1, Number(rule.triggerCount || 1));
        break;
      case 'ramadan_start':
        triggered = clockState.month === 9 && clockState.day === 1;
        break;
      default:
        break;
    }

    if (!triggered) continue;

    state.triggeredCustomRules[rule.id] = yearStamp;
    state.ruleCooldowns[rule.id] = totalDays;

    const record = {
      ruleId: rule.id,
      notice: rule.actionNotice || null,
      weatherChanged: false,
      fundsDelta: 0,
      trustDelta: 0,
      ikhlasDelta: 0,
      unlockedId: null,
      spawnedCity: false,
    };

    switch (rule.actionType) {
      case 'show_notice':
        break;
      case 'set_weather': {
        const w = rule.actionWeather || 'monsoon';
        const dur = Math.max(1, Math.min(12, Math.round(rule.actionDurationDays || 3)));
        if (w === 'clear') {
          state.activeSeasonalEvent = null;
        } else if (w === 'heatwave') {
          simEngine.triggerSeasonalEvent(SEASONAL_EVENT_TYPES.HEATWAVE, dur, 'heatwave');
        } else {
          simEngine.triggerSeasonalEvent(SEASONAL_EVENT_TYPES.MONSOON_WINTER, dur, w);
        }
        record.weatherChanged = true;
        break;
      }
      case 'shift_funds': {
        const delta = clamp(Number(rule.actionAmount || 0), -50000, 50000);
        state.funds = Math.round((state.funds + delta) * 100) / 100;
        record.fundsDelta = delta;
        break;
      }
      case 'shift_trust': {
        const delta = clamp(Number(rule.actionAmount || 0), -50, 50);
        state.cityTrust = clamp(Math.round((state.cityTrust + delta) * 10) / 10, 0, 100);
        for (const d of DISTRICT_TYPES) {
          state.districtTrust[d] = clamp(
            Math.round(((state.districtTrust[d] ?? state.cityTrust) + delta) * 10) / 10,
            0,
            100
          );
        }
        record.trustDelta = delta;
        break;
      }
      case 'shift_ikhlas': {
        const delta = clamp(Number(rule.actionAmount || 0), -40, 40);
        state.ikhlas = clamp(Math.round((state.ikhlas + delta) * 10) / 10, 0, 100);
        if (state.ikhlas >= IKHLAS_DISCOUNT_THRESHOLD && !state.ikhlas100Unlocked) {
          state.ikhlas100Unlocked = true;
          if (state.unlockedBuildingIds instanceof Set) {
            state.unlockedBuildingIds.add('grand_masjid');
          }
        }
        record.ikhlasDelta = delta;
        break;
      }
      case 'unlock_building': {
        if (rule.actionBuildingId && state.unlockedBuildingIds instanceof Set) {
          state.unlockedBuildingIds.add(rule.actionBuildingId);
          record.unlockedId = rule.actionBuildingId;
        }
        break;
      }
      case 'spawn_city_construction': {
        if (scene?.tiles) {
          const openLots = [];
          for (let gy = 0; gy < scene.height; gy++) {
            for (let gx = 0; gx < scene.width; gx++) {
              const t = scene.tiles[gy][gx];
              if (t && !t.occupiedBy && t.terrain !== 'road' && t.terrain !== 'water' && t.terrain !== 'sea') {
                if (t.slotType === 'city_dev_lot') openLots.unshift(t);
                else if (!t.slotType && t.terrain === 'empty_land') openLots.push(t);
              }
            }
          }
          const picked = openLots[0];
          if (picked) {
            scene.cityDevSeq = (scene.cityDevSeq || 0) + 1;
            const devBuilding = {
              id: `city_rule_${scene.cityDevSeq}_${picked.gx}_${picked.gy}`,
              gx: picked.gx,
              gy: picked.gy,
              size: 1,
              spriteKey: 'city_shop',
              facing: 'sw',
              leasable: false,
              leasedBy: null,
              isPlayer: false,
              fromCityDevLot: true,
              isConstructing: true,
              isConstructed: false,
              constructionDaysTotal: 3,
              constructionDaysLeft: 3,
              constructionDaysRemaining: 3,
              frameIndex: 0,
            };
            picked.occupiedBy = devBuilding;
            scene.structures.push(devBuilding);
            record.spawnedCity = true;
          }
        }
        break;
      }
      default:
        break;
    }

    fired.push(record);
  }

  return { fired };
}
