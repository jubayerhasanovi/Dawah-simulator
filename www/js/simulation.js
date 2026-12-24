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
  DAWAH_MIN_TRUST,
  DEFAULT_DIFFICULTY,
  DIFFICULTY_MODES,
  DISTRICT_TYPES,
  IKHLAS_DISCOUNT_THRESHOLD,
} from './config.js';
import { isJumuah, isRamadan } from './calendar.js';
import {
  advanceBuildingTimers,
  getBuildingDef,
  getEffectiveNoiseRadius,
} from './placement.js';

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

  return {
    funds: options.funds ?? 9000,
    popularity: Math.max(0, options.popularity ?? options.goodwill ?? options.goodwillXp ?? 0),
    ikhlas: clamp(options.ikhlas ?? 75, 0, 100),
    ikhlas100Unlocked: Boolean(options.ikhlas100Unlocked || (options.ikhlas ?? 75) >= IKHLAS_DISCOUNT_THRESHOLD),
    cityTrust: clamp(baseTrust, 0, 100),
    districtTrust,
    oldMuslims: Math.max(0, Math.floor(options.oldMuslims ?? 45)),
    newMuslims: Math.max(0, Math.floor(options.newMuslims ?? 2)),
    _oldFrac: Number.isFinite(options._oldFrac) ? options._oldFrac : 0,
    _newFrac: Number.isFinite(options._newFrac) ? options._newFrac : 0,
    targetOldMuslimBenchmark: options.targetOldMuslimBenchmark ?? 140,
    difficulty:
      options.difficulty === DIFFICULTY_MODES.CLASSIC
        ? DIFFICULTY_MODES.CLASSIC
        : DEFAULT_DIFFICULTY,
    unlockedBuildingIds,
    completedEventsByType: options.completedEventsByType ? { ...options.completedEventsByType } : {},
    scenarioRules: options.scenarioRules ? { ...options.scenarioRules } : {},
    activeSeasonalEvent: options.activeSeasonalEvent ?? null,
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
      dailyNetFunds: 0,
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
  }

  upkeep *= upkeepMult;
  waqfIncome *= waqfIncomeMult;

  if (building.isConstructing || (building.constructionDaysLeft ?? building.constructionDaysRemaining ?? 0) > 0) {
    return {
      operational: false,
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
    };
  }

  if (building.isPaused) {
    return {
      operational: false,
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

  // Pre-scan active Print Rooms & Waqf Bakeries
  let printRoomActive = false;
  let printRoomUpkeepReduction = 0;
  let printRoomDawahBonus = 0;
  const activeBakeries = [];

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
  }

  const ikhlasMultiplier = computeIkhlasMultiplier(simState.ikhlas);
  const communityExampleFactor = computeCommunityExampleFactor(
    simState.oldMuslims,
    simState.targetOldMuslimBenchmark
  );
  const newMuslimInspirationBonus = computeNewMuslimInspirationBonus(simState.newMuslims);

  let dailyWaqfIncome = 0;
  let dailyUpkeep = 0;
  let dailyPopularity = 0;
  let dailyIkhlasDelta = 0;
  let oldMuslimCapacity = 0;
  let newMuslimSupportCapacity = 0;
  let sadaqahBoostFactor = 1.0;

  let activeOperationalFacilities = 0;
  let activeCharityCount = 0;
  let activeMasjidCount = 0;
  let hasShowcaseActive = false;
  let rawDawahUnits = 0;
  let rawOldMuslimGrowth = 0;
  let lowTrustResistance = false;
  let noiseSuburbs = false;
  let riyaWarning = false;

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
    });

    dailyUpkeep += eff.upkeep;
    if (!eff.operational) continue;

    activeOperationalFacilities += 1;
    dailyWaqfIncome += eff.waqfIncome;
    oldMuslimCapacity += eff.oldMuslimCapacity;
    newMuslimSupportCapacity += eff.newMuslimSupportCapacity;
    if (eff.sadaqahMult > 1) {
      sadaqahBoostFactor += eff.sadaqahMult - 1;
    }

    if (def.category === 'charity') activeCharityCount += 1;
    if (def.id === 'musalla' || def.id === 'neighborhood_masjid' || def.id === 'grand_masjid') {
      activeMasjidCount += 1;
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
      rawOldMuslimGrowth += (eff.oldMuslimCapacity / 28) * oldMult;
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
      rawDawahUnits += baseConversionPower * eff.dawahMult * dawahSeasonalMult * trustBoost;
    }
  }

  // Uncovered weather hardship minor trust dip
  if (
    weatherType === SEASONAL_EVENT_TYPES.MONSOON_WINTER ||
    weatherType === SEASONAL_EVENT_TYPES.HEATWAVE
  ) {
    const weights = getCityDistrictWeights(scene);
    for (const dKey of Object.keys(weights)) {
      if (!weatherCoveredDistricts.has(dKey)) {
        districtTrustDeltas[dKey] -= 0.45;
      }
    }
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

  // Community Sadaqah donations (0% Riba; modest $12/d trickle when board has 0 active facilities)
  const fullCommunitySadaqah =
    (15 + simState.oldMuslims * 1.55 + simState.newMuslims * 2.2) *
    (0.4 + (simState.cityTrust / 100) * 0.9) *
    ikhlasMultiplier *
    newMuslimInspirationBonus *
    sadaqahBoostFactor;
  let baseSadaqah = 12;
  if (activeOperationalFacilities > 0) {
    const engagement = clamp(0.25 + activeOperationalFacilities * 0.25, 0.25, 1.0);
    baseSadaqah = Math.max(12, fullCommunitySadaqah * engagement);
  }
  const seasonalSadaqahMult = (ramadanActive ? 1.75 : 1.0) * (jumuahActive ? 1.35 : 1.0);
  const dailySadaqah = baseSadaqah * seasonalSadaqahMult;

  const dailyNetFunds = dailyWaqfIncome + dailySadaqah - dailyUpkeep;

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
    dailyNetFunds,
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
    },
  };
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

  setDifficulty(difficulty) {
    this.state.difficulty =
      difficulty === DIFFICULTY_MODES.CLASSIC
        ? DIFFICULTY_MODES.CLASSIC
        : DIFFICULTY_MODES.GUIDED;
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
   * Process one half-day (Morning->Night or Night->Morning) simulation step.
   */
  processHalfDayTick(scene, clockState, transition = null) {
    const dtDays = 0.5;

    // 1. Advance scaled construction & temporary event expiration timers
    const timerEvents = advanceBuildingTimers(scene, dtDays);
    for (const ev of timerEvents.expiredEvents || []) {
      const defId = ev.defId || ev.spriteKey;
      this.state.completedEventsByType[defId] = (this.state.completedEventsByType[defId] || 0) + 1;
    }

    // 2. Compute rates & apply half-day deltas
    const rates = computeDailyRates(scene, this.state, clockState);
    this.state.rates = rates;

    const deltaFunds = rates.dailyNetFunds * dtDays;
    const deltaPop = rates.dailyPopularity * dtDays;
    const deltaIkhlas = rates.dailyIkhlasDelta * dtDays;

    if (!this.state.unlimitedFunds || deltaFunds > 0) {
      this.state.funds = Math.round((this.state.funds + deltaFunds) * 100) / 100;
    }
    this.state.popularity = Math.max(0, Math.round(this.state.popularity + deltaPop));
    this.state.ikhlas = clamp(
      Math.round((this.state.ikhlas + deltaIkhlas) * 10) / 10,
      0,
      100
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
    if (totalW > 0) {
      this.state.cityTrust = clamp(Math.round((trustSum / totalW) * 10) / 10, 0, 100);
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
      this.state.activeSeasonalEvent.daysRemaining -= dtDays;
      if (this.state.activeSeasonalEvent.daysRemaining <= 0) {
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

    // Recompute rates post-tick for crisp HUD projection
    this.state.rates = computeDailyRates(scene, this.state, clockState);

    return {
      transition,
      deltaFunds,
      deltaPop,
      justUnlockedIkhlas100,
      startedSeasonalEvent,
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
