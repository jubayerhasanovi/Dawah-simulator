/**
 * Custom Scenario Schema Sanitizer, .dawah.json File Export/Import,
 * Compact URL-Safe Share Codes (DAWAH1: deflate-raw / DAWAH1R: raw fallback),
 * and 2 Pre-Loaded Sample Custom Scenarios for Islamic Community & Dawah Tycoon v2.2.0.
 *
 * SECURITY INVARIANTS:
 *  - Safe declarative logic only (no dynamic code execution).
 *  - Strict spriteKey whitelist against ALL_SPRITE_KEYS & sprites_manifest.json.
 *  - Explicit rejection of forbidden burial-ground sprite keys.
 *  - Strict 2D multi-tile (1x1/2x2/3x3) non-overlap check on all imports.
 *  - All user-authored/imported strings are sanitized (control chars & angle brackets stripped)
 *    and MUST be rendered via textContent (never raw innerHTML).
 */

import {
  ALL_SPRITE_KEYS,
  CITY_2X2_SPRITE_KEYS,
  CITY_3X3_SPRITE_KEYS,
  DISTRICT_TYPES,
  FACING_DIRECTIONS,
  GAME_VERSION,
  LEASABLE_STOREFRONT_KEYS,
  PLAYER_SPRITE_KEYS,
} from './config.js';

export const SCENARIO_FILE_FORMAT = 'islamic-dawah-tycoon-scenario';
export const SCENARIO_SCHEMA_VERSION = 1;
export const SHARE_CODE_PREFIX = 'DAWAH1:';
export const SHARE_CODE_PREFIX_RAW = 'DAWAH1R:';

export const MAX_CUSTOM_RULES = 12;
export const MAX_REQUIRED_BUILDINGS = 6;
export const MIN_MAP_SIZE = 14;
export const MAX_MAP_SIZE = 40;

export const RULE_TRIGGERS = Object.freeze([
  'day_eq',
  'trust_gte',
  'trust_lte',
  'ikhlas_gte',
  'ikhlas_lte',
  'funds_lte',
  'funds_gte',
  'old_muslims_gte',
  'new_muslims_gte',
  'building_completed',
  'ramadan_start',
]);

export const RULE_ACTIONS = Object.freeze([
  'show_notice',
  'set_weather',
  'shift_funds',
  'shift_trust',
  'shift_ikhlas',
  'unlock_building',
  'spawn_city_construction',
]);

export const RULE_REPEAT_MODES = Object.freeze(['once', 'yearly']);
export const WEATHER_CHOICES = Object.freeze(['monsoon', 'cold_snap', 'heatwave', 'clear']);

export const STARTER_6_BUILDINGS = Object.freeze([
  'musalla',
  'water_station',
  'food_tent',
  'dawah_stall',
  'waqf_shop',
  'maktab',
]);

const ALL_SPRITE_SET = new Set(ALL_SPRITE_KEYS);
const PLAYER_SPRITE_SET = new Set(PLAYER_SPRITE_KEYS);
const CITY_2X2_SET = new Set(CITY_2X2_SPRITE_KEYS);
const CITY_3X3_SET = new Set(CITY_3X3_SPRITE_KEYS);
const LEASABLE_SET = new Set(LEASABLE_STOREFRONT_KEYS);
const DISTRICT_SET = new Set(DISTRICT_TYPES);
const TRIGGER_SET = new Set(RULE_TRIGGERS);
const ACTION_SET = new Set(RULE_ACTIONS);
const REPEAT_SET = new Set(RULE_REPEAT_MODES);
const WEATHER_SET = new Set(WEATHER_CHOICES);
const FORBIDDEN_RE = new RegExp(['grave' + 'yard', 'kobor' + 'sthan', 'ceme' + 'tery'].join('|'), 'i');

const DIST_TO_CODE = {
  commercial_hub: 'c',
  low_income_residential: 'l',
  university_quarter: 'u',
  quiet_suburbs: 'q',
  high_skepticism: 'h',
};
const CODE_TO_DIST = {
  c: 'commercial_hub',
  l: 'low_income_residential',
  u: 'university_quarter',
  q: 'quiet_suburbs',
  h: 'high_skepticism',
};

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function clampInt(val, min, max, fallback = min) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(clamp(n, min, max));
}

function clampNum(val, min, max, fallback = min) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return clamp(n, min, max);
}

export function sanitizeText(str, maxLen = 160) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function slugifyFilename(title) {
  const base = sanitizeText(title || 'custom_scenario', 64)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return base || 'custom_scenario';
}

export function getSpriteSize(spriteKey, spriteManifest = null) {
  const meta = spriteManifest?.sprites?.[spriteKey];
  if (meta?.footprint === '3x3') return 3;
  if (meta?.footprint === '2x2') return 2;
  if (spriteKey === 'grand_masjid' || CITY_3X3_SET.has(spriteKey)) return 3;
  if (
    CITY_2X2_SET.has(spriteKey) ||
    spriteKey === 'neighborhood_masjid' ||
    spriteKey === 'new_muslim_hub' ||
    spriteKey === 'mahfil_stage' ||
    spriteKey === 'iftar_pavilion' ||
    spriteKey === 'workshop_hall' ||
    spriteKey === 'waqf_apartment'
  ) {
    return 2;
  }
  return 1;
}

export function normalizeBilingualField(val, fallbackEn = '', fallbackBn = '', maxLen = 200) {
  if (typeof val === 'string') {
    const cleaned = sanitizeText(val, maxLen);
    return { en: cleaned || fallbackEn, bn: cleaned || fallbackBn };
  }
  const en = sanitizeText(val?.en, maxLen);
  const bn = sanitizeText(val?.bn, maxLen);
  if (en && !bn) return { en, bn: en };
  if (bn && !en) return { en: bn, bn };
  return {
    en: en || fallbackEn,
    bn: bn || fallbackBn,
  };
}

function sanitizeCustomRule(raw, idx) {
  if (!raw || typeof raw !== 'object') return null;
  const triggerType = TRIGGER_SET.has(raw.triggerType) ? raw.triggerType : null;
  const actionType = ACTION_SET.has(raw.actionType) ? raw.actionType : null;
  if (!triggerType || !actionType) return null;

  const repeatMode = REPEAT_SET.has(raw.repeatMode) ? raw.repeatMode : 'once';
  const triggerValue = clampNum(raw.triggerValue, 0, 1000000, 1);
  const triggerBuildingId = PLAYER_SPRITE_SET.has(raw.triggerBuildingId)
    ? raw.triggerBuildingId
    : 'musalla';
  const triggerCount = clampInt(raw.triggerCount, 1, 20, 1);

  const actionWeather = WEATHER_SET.has(raw.actionWeather) ? raw.actionWeather : 'monsoon';
  const actionDurationDays = clampInt(raw.actionDurationDays, 1, 12, 3);
  const actionAmount = clampNum(raw.actionAmount, -50000, 50000, 0);
  const actionBuildingId = PLAYER_SPRITE_SET.has(raw.actionBuildingId)
    ? raw.actionBuildingId
    : 'musalla';
  const actionNotice = normalizeBilingualField(raw.actionNotice, '', '', 220);

  return {
    id: sanitizeText(raw.id || `rule_${idx + 1}`, 40) || `rule_${idx + 1}`,
    triggerType,
    triggerValue,
    triggerBuildingId,
    triggerCount,
    repeatMode,
    actionType,
    actionWeather,
    actionDurationDays,
    actionAmount,
    actionBuildingId,
    actionNotice,
  };
}

/**
 * Strictly validate, whitelist & sanitize any custom scenario payload.
 */
export function sanitizeAndValidateScenario(raw, spriteManifest = null) {
  const errors = [];
  const warnings = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, scenario: null, errors: ['Scenario must be a valid JSON object.'], warnings, stats: null };
  }

  const size = Number(raw.size);
  if (!Number.isInteger(size) || size < MIN_MAP_SIZE || size > MAX_MAP_SIZE) {
    errors.push(`Map size must be an integer between ${MIN_MAP_SIZE} and ${MAX_MAP_SIZE}.`);
    return { ok: false, scenario: null, errors, warnings, stats: null };
  }

  if (!raw.map || typeof raw.map !== 'object') {
    errors.push('Scenario is missing map definition.');
    return { ok: false, scenario: null, errors, warnings, stats: null };
  }

  const validSprites =
    spriteManifest?.sprites ? new Set(Object.keys(spriteManifest.sprites)) : ALL_SPRITE_SET;
  const inBounds = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < size && y < size;

  const id = sanitizeText(raw.id || `custom_${Date.now()}`, 64)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_') || `custom_${Date.now()}`;

  const title = normalizeBilingualField(raw.title, 'Custom Scenario', 'কাস্টম সিনারিও', 90);
  const brief = normalizeBilingualField(
    raw.brief,
    'Serve the community with sincerity, trust, and sustainable Waqf.',
    'ইখলাস, আস্থা ও টেকসই ওয়াকফের মাধ্যমে সমাজের সেবা করুন।',
    260
  );

  // Validate districtZones & optional districtGrid
  const defaultDistrict = DISTRICT_SET.has(raw.map.defaultDistrict)
    ? raw.map.defaultDistrict
    : 'quiet_suburbs';

  const districtZones = [];
  if (Array.isArray(raw.map.districtZones)) {
    for (const z of raw.map.districtZones) {
      if (!z || !DISTRICT_SET.has(z.district)) continue;
      districtZones.push({
        x1: clampInt(z.x1, 0, size - 1, 0),
        y1: clampInt(z.y1, 0, size - 1, 0),
        x2: clampInt(z.x2, 0, size - 1, size - 1),
        y2: clampInt(z.y2, 0, size - 1, size - 1),
        district: z.district,
      });
    }
  }

  let districtGrid = null;
  if (Array.isArray(raw.map.districtGrid) && raw.map.districtGrid.length === size) {
    const cleanRows = [];
    let okGrid = true;
    for (let y = 0; y < size; y++) {
      const row = String(raw.map.districtGrid[y] || '');
      if (row.length !== size) {
        okGrid = false;
        break;
      }
      let outRow = '';
      for (let x = 0; x < size; x++) {
        const ch = row[x];
        outRow += CODE_TO_DIST[ch] ? ch : (DIST_TO_CODE[defaultDistrict] || 'q');
      }
      cleanRows.push(outRow);
    }
    if (okGrid) districtGrid = cleanRows;
  }

  // Terrain arrays
  const terrainSet = (arr) => {
    const out = [];
    const seen = new Set();
    for (const pt of Array.isArray(arr) ? arr : []) {
      const x = Number(Array.isArray(pt) ? pt[0] : pt?.gx);
      const y = Number(Array.isArray(pt) ? pt[1] : pt?.gy);
      if (!inBounds(x, y)) continue;
      const k = `${x},${y}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push([x, y]);
    }
    return out;
  };

  const seas = terrainSet(raw.map.seas);
  const canals = terrainSet(raw.map.canals);
  const roads = terrainSet(raw.map.roads);
  const seaKeySet = new Set(seas.map(([x, y]) => `${x},${y}`));
  const canalKeySet = new Set(canals.map(([x, y]) => `${x},${y}`));
  const roadKeySet = new Set(roads.map(([x, y]) => `${x},${y}`));

  const sidewalks = [];
  const swSeen = new Set();
  for (const sw of Array.isArray(raw.map.sidewalks) ? raw.map.sidewalks : []) {
    const gx = Number(sw?.gx);
    const gy = Number(sw?.gy);
    if (!inBounds(gx, gy)) continue;
    const k = `${gx},${gy}`;
    if (swSeen.has(k)) continue;
    swSeen.add(k);
    sidewalks.push({ gx, gy, type: sw.type === 'plaza' ? 'plaza' : 'sidewalk' });
  }

  // Multi-tile reservation grid
  const occ = Array.from({ length: size }, () => new Uint8Array(size));
  const checkAndMark = (gx, gy, sz, label) => {
    if (!inBounds(gx, gy) || !inBounds(gx + sz - 1, gy + sz - 1)) {
      errors.push(`${label} at (${gx},${gy}) is out of bounds for ${size}×${size} map.`);
      return false;
    }
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        if (occ[gy + dy][gx + dx]) {
          errors.push(`Multi-tile overlap detected for ${label} at (${gx + dx},${gy + dy}).`);
          return false;
        }
      }
    }
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        occ[gy + dy][gx + dx] = 1;
      }
    }
    return true;
  };

  // Vacant Waqf clusters
  const vacantClusters = [];
  for (const vc of Array.isArray(raw.map.vacantClusters) ? raw.map.vacantClusters : []) {
    const gx = Number(vc?.gx);
    const gy = Number(vc?.gy);
    const sz = clampInt(vc?.size, 1, 3, 1);
    if (!inBounds(gx, gy) || !inBounds(gx + sz - 1, gy + sz - 1)) {
      errors.push(`Vacant lot at (${gx},${gy}) is out of bounds.`);
      continue;
    }
    if (checkAndMark(gx, gy, sz, 'vacant_lot')) {
      vacantClusters.push({ gx, gy, size: sz });
    }
  }

  // cityDevLots
  const cityDevLots = [];
  const devSeen = new Set();
  for (const dl of Array.isArray(raw.map.cityDevLots) ? raw.map.cityDevLots : []) {
    const x = Number(Array.isArray(dl) ? dl[0] : dl?.gx);
    const y = Number(Array.isArray(dl) ? dl[1] : dl?.gy);
    if (!inBounds(x, y) || occ[y][x] || roadKeySet.has(`${x},${y}`) || canalKeySet.has(`${x},${y}`) || seaKeySet.has(`${x},${y}`)) continue;
    const k = `${x},${y}`;
    if (devSeen.has(k)) continue;
    devSeen.add(k);
    cityDevLots.push([x, y]);
  }

  // cityStructures (strict whitelist!)
  const cityStructures = [];
  let leasableCount = 0;
  for (const cs of Array.isArray(raw.map.cityStructures) ? raw.map.cityStructures : []) {
    const key = typeof cs?.spriteKey === 'string' ? cs.spriteKey.trim() : '';
    if (!key || FORBIDDEN_RE.test(key) || !validSprites.has(key) || !ALL_SPRITE_SET.has(key)) {
      errors.push(`Rejected invalid or forbidden spriteKey: "${sanitizeText(key, 48)}".`);
      continue;
    }
    if (key === 'vacant_lot') continue;
    const sz = getSpriteSize(key, spriteManifest);
    const gx = Number(cs.gx);
    const gy = Number(cs.gy);
    if (!checkAndMark(gx, gy, sz, key)) continue;

    const cDays = clampInt(cs.constructionDaysLeft ?? 0, 0, 9, 0);
    const leasable = sz === 1 && cDays === 0 && Boolean(cs.leasable) && LEASABLE_SET.has(key);
    if (leasable) leasableCount += 1;

    const entry = {
      gx,
      gy,
      spriteKey: key,
      facing: cs.facing === FACING_DIRECTIONS.SE ? FACING_DIRECTIONS.SE : FACING_DIRECTIONS.SW,
      leasable,
    };
    if (sz > 1) entry.size = sz;
    if (cDays > 0) entry.constructionDaysLeft = cDays;
    cityStructures.push(entry);
  }

  // initialPlayerBuildings (strict whitelist!)
  const initialPlayerBuildings = [];
  for (const pb of Array.isArray(raw.initialPlayerBuildings) ? raw.initialPlayerBuildings : []) {
    const bId = typeof pb?.id === 'string' ? pb.id.trim() : '';
    if (!bId || FORBIDDEN_RE.test(bId) || !PLAYER_SPRITE_SET.has(bId)) {
      errors.push(`Rejected invalid player building ID: "${sanitizeText(bId, 48)}".`);
      continue;
    }
    const sz = getSpriteSize(bId, spriteManifest);
    const gx = Number(pb.gx);
    const gy = Number(pb.gy);
    if (!checkAndMark(gx, gy, sz, bId)) continue;
    initialPlayerBuildings.push({
      id: bId,
      gx,
      gy,
      facing: pb.facing === FACING_DIRECTIONS.SE ? FACING_DIRECTIONS.SE : FACING_DIRECTIONS.SW,
    });
  }

  // Count buildable empty_land + vacant_lot tiles
  let buildableCount = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = `${x},${y}`;
      if (roadKeySet.has(k) || canalKeySet.has(k) || seaKeySet.has(k) || devSeen.has(k)) continue;
      if (!occ[y][x]) buildableCount += 1;
    }
  }
  for (const vc of vacantClusters) {
    buildableCount += vc.size * vc.size;
  }
  if (buildableCount === 0 && leasableCount === 0) {
    warnings.push('No buildable land, vacant lots, or leasable storefronts remain on this map.');
  }

  // Starting stats
  const st = raw.startingStats || {};
  const startingStats = {
    funds: clampInt(st.funds, 1000, 100000, 10000),
    trust: clampInt(st.trust, 0, 95, 28),
    ikhlas: clampInt(st.ikhlas, 50, 100, 75),
    oldMuslims: clampInt(st.oldMuslims, 0, 1500, 45),
    newMuslims: clampInt(st.newMuslims, 0, 500, 2),
    targetOldMuslimBenchmark: clampInt(st.targetOldMuslimBenchmark, 40, 1000, 180),
  };

  const startingMonth = clampInt(raw.startingMonth, 1, 12, 1);

  // Unlock mode
  const unlockMode =
    raw.unlockMode === 'starter6' || raw.unlockMode === 'custom' ? raw.unlockMode : 'standard';
  let initialUnlockedBuildings;
  let progressiveUnlocks = [];

  if (unlockMode === 'starter6') {
    initialUnlockedBuildings = [...STARTER_6_BUILDINGS];
  } else if (unlockMode === 'custom' && Array.isArray(raw.initialUnlockedBuildings)) {
    const clean = Array.from(
      new Set(raw.initialUnlockedBuildings.filter((b) => PLAYER_SPRITE_SET.has(b)))
    );
    initialUnlockedBuildings = clean.length > 0 ? clean : [...STARTER_6_BUILDINGS];
  } else {
    initialUnlockedBuildings = [...STARTER_6_BUILDINGS];
    progressiveUnlocks = [
      { popularity: 300, trust: 0, unlock: ['medical_outpost', 'inquiry_desk', 'library_annex', 'waqf_bakery'] },
      { popularity: 700, trust: 0, unlock: ['neighborhood_masjid', 'relief_depot', 'support_office', 'mahfil_stage'] },
      { popularity: 1200, trust: 0, unlock: ['new_muslim_hub', 'print_room', 'iftar_pavilion', 'workshop_hall', 'waqf_apartment'] },
      { popularity: 1800, trust: 0, unlock: ['grand_masjid'] },
    ];
  }

  // Victory targets (>= 1 milestone required)
  const vtRaw = raw.victoryTargets || {};
  const victoryTargets = {};
  let goalsCount = 0;

  if (Number(vtRaw.popularity) > 0) {
    victoryTargets.popularity = clampInt(vtRaw.popularity, 100, 500000, 3000);
    goalsCount += 1;
  }
  if (Number(vtRaw.trust) > 0) {
    victoryTargets.trust = clampInt(vtRaw.trust, 10, 100, 50);
    goalsCount += 1;
  }
  if (Number(vtRaw.minDistrictTrust) > 0) {
    victoryTargets.minDistrictTrust = clampInt(vtRaw.minDistrictTrust, 10, 100, 40);
    goalsCount += 1;
  }
  if (Number(vtRaw.oldMuslims) > 0) {
    victoryTargets.oldMuslims = clampInt(vtRaw.oldMuslims, 10, 5000, 150);
    goalsCount += 1;
  }
  if (Number(vtRaw.newMuslims) > 0) {
    victoryTargets.newMuslims = clampInt(vtRaw.newMuslims, 1, 1000, 15);
    goalsCount += 1;
  }
  if (Array.isArray(vtRaw.requiredBuildings) && vtRaw.requiredBuildings.length > 0) {
    const cleanReq = [];
    for (const rb of vtRaw.requiredBuildings.slice(0, MAX_REQUIRED_BUILDINGS)) {
      if (!rb || !PLAYER_SPRITE_SET.has(rb.id)) continue;
      cleanReq.push({ id: rb.id, count: clampInt(rb.count, 1, 20, 1) });
    }
    if (cleanReq.length > 0) {
      victoryTargets.requiredBuildings = cleanReq;
      goalsCount += cleanReq.length;
    }
  }
  if (vtRaw.waqfSelfSufficient) {
    victoryTargets.waqfSelfSufficient = true;
    victoryTargets.minActiveFacilitiesForWaqf = clampInt(vtRaw.minActiveFacilitiesForWaqf, 2, 30, 4);
    goalsCount += 1;
  }
  if (vtRaw.zeroActiveLoanGoal || vtRaw.zeroActiveLoan) {
    victoryTargets.zeroActiveLoanGoal = true;
    goalsCount += 1;
  }

  const msRaw = vtRaw.maintainedStandards || {};
  const maintainedStandards = {};
  if (Number(msRaw.ikhlas) > 0) {
    maintainedStandards.ikhlas = clampInt(msRaw.ikhlas, 50, 100, 75);
  }
  if (msRaw.noBankDefault !== false) {
    maintainedStandards.noBankDefault = true;
  }
  if (msRaw.zeroActiveLoan) {
    maintainedStandards.zeroActiveLoan = true;
  }
  if (Number(msRaw.timeLimitDays) > 0) {
    maintainedStandards.timeLimitDays = clampInt(msRaw.timeLimitDays, 3, 180, 20);
  }
  victoryTargets.maintainedStandards = maintainedStandards;

  if (goalsCount < 1) {
    errors.push('Scenario must include at least 1 Victory Milestone Goal.');
  }

  // Custom logic rules (max 12)
  const customRules = [];
  if (Array.isArray(raw.customRules)) {
    if (raw.customRules.length > MAX_CUSTOM_RULES) {
      warnings.push(`Custom rules capped at ${MAX_CUSTOM_RULES}.`);
    }
    for (let i = 0; i < Math.min(raw.customRules.length, MAX_CUSTOM_RULES); i++) {
      const cleaned = sanitizeCustomRule(raw.customRules[i], i);
      if (cleaned) customRules.push(cleaned);
    }
  }

  const scenario = {
    id,
    order: 100,
    isCustom: true,
    isEndless: false,
    size,
    title,
    brief,
    startingMonth,
    unlockMode,
    startingStats,
    bank: {
      facilityAmount: clampInt(raw.bank?.facilityAmount, 2000, 12000, 4000),
      voluntaryOptions: [2000, 4000],
    },
    initialUnlockedBuildings,
    progressiveUnlocks,
    initialPlayerBuildings,
    victoryTargets,
    customRules,
    rules: raw.rules && typeof raw.rules === 'object' ? { ...raw.rules } : {},
    map: {
      defaultDistrict,
      districtZones,
      ...(districtGrid ? { districtGrid } : {}),
      seas,
      canals,
      roads,
      sidewalks,
      vacantClusters,
      cityDevLots,
      cityStructures,
    },
  };

  return {
    ok: errors.length === 0,
    scenario: errors.length === 0 ? scenario : null,
    errors,
    warnings,
    stats: {
      titleEn: title.en,
      titleBn: title.bn,
      size,
      goalsCount,
      rulesCount: customRules.length,
      buildableCount,
      leasableCount,
    },
  };
}

// ---------------------------------------------------------------------------
// .dawah.json File Export & Import
// ---------------------------------------------------------------------------

export function exportScenarioToJson(scenario) {
  const payload = {
    format: SCENARIO_FILE_FORMAT,
    schemaVersion: SCENARIO_SCHEMA_VERSION,
    gameVersion: GAME_VERSION,
    scenario,
  };
  const filename = `${slugifyFilename(scenario?.title?.en || scenario?.id)}.dawah.json`;
  return { json: JSON.stringify(payload, null, 2), filename };
}

export function importScenarioFromJson(jsonText, spriteManifest = null) {
  const cleanedText = String(jsonText || '').replace(/^\uFEFF/, '').trim();
  if (!cleanedText) {
    return {
      ok: false,
      scenario: null,
      errors: ['Selected file is empty. Please choose a valid .dawah.json file.'],
      warnings: [],
      stats: null,
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(cleanedText);
  } catch (err) {
    return {
      ok: false,
      scenario: null,
      errors: [`Invalid JSON file: ${err.message}`],
      warnings: [],
      stats: null,
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      scenario: null,
      errors: ['Invalid .dawah.json header: root JSON value must be an object.'],
      warnings: [],
      stats: null,
    };
  }

  if (parsed.format !== undefined && parsed.format !== SCENARIO_FILE_FORMAT) {
    return {
      ok: false,
      scenario: null,
      errors: [`Unrecognized scenario format header: "${sanitizeText(String(parsed.format), 48)}".`],
      warnings: [],
      stats: null,
    };
  }

  if (
    parsed.schemaVersion !== undefined &&
    (!Number.isInteger(Number(parsed.schemaVersion)) ||
      Number(parsed.schemaVersion) < 1 ||
      Number(parsed.schemaVersion) > SCENARIO_SCHEMA_VERSION)
  ) {
    return {
      ok: false,
      scenario: null,
      errors: [`Unsupported scenario schemaVersion: "${sanitizeText(String(parsed.schemaVersion), 24)}".`],
      warnings: [],
      stats: null,
    };
  }

  let candidate = parsed;
  if (parsed.format === SCENARIO_FILE_FORMAT) {
    if (!parsed.scenario || typeof parsed.scenario !== 'object' || Array.isArray(parsed.scenario)) {
      return {
        ok: false,
        scenario: null,
        errors: ['Invalid .dawah.json header: missing "scenario" object payload.'],
        warnings: [],
        stats: null,
      };
    }
    candidate = parsed.scenario;
  } else if (parsed.scenario && typeof parsed.scenario === 'object' && !Array.isArray(parsed.scenario)) {
    candidate = parsed.scenario;
  } else if (!candidate.map || typeof candidate.map !== 'object') {
    return {
      ok: false,
      scenario: null,
      errors: ['Unrecognized JSON file: missing Dawah Tycoon scenario header or map definition.'],
      warnings: [],
      stats: null,
    };
  }

  return sanitizeAndValidateScenario(candidate, spriteManifest);
}

export const CAP_DIRECTORY = Object.freeze({
  Documents: 'DOCUMENTS',
  Cache: 'CACHE',
});

export const CAP_ENCODING = Object.freeze({
  UTF8: 'utf8',
});

function getNativeCapacitorPlugins() {
  if (typeof window === 'undefined') return null;
  const cap = window.Capacitor;
  const isNative = Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  if (!isNative) return null;

  const Filesystem =
    cap.Plugins?.Filesystem ||
    (typeof cap.registerPlugin === 'function' ? cap.registerPlugin('Filesystem') : null);
  const Share =
    cap.Plugins?.Share ||
    (typeof cap.registerPlugin === 'function' ? cap.registerPlugin('Share') : null);

  return { Filesystem, Share };
}

export async function shareNativeUri(uri, scenario = null) {
  if (!uri) return { shared: false, error: 'Missing file URI.' };
  const native = getNativeCapacitorPlugins();
  if (!native?.Share || typeof native.Share.share !== 'function') {
    return { shared: false, error: 'Native Share plugin unavailable.' };
  }
  const title = scenario?.title?.en || scenario?.title?.bn || 'Dawah Tycoon Scenario';
  try {
    await native.Share.share({
      title,
      url: uri,
      dialogTitle: title,
    });
    return { shared: true, uri };
  } catch (err) {
    return { shared: false, cancelled: true, error: String(err?.message || '') };
  }
}

export async function downloadScenarioFile(scenario) {
  const { json, filename } = exportScenarioToJson(scenario);
  const native = getNativeCapacitorPlugins();

  // Native Capacitor Android path: write <sanitized_title>.dawah.json to Directory.Documents
  // (falling back to Directory.Cache if Documents permission is restricted on target Android version)
  if (native?.Filesystem && typeof native.Filesystem.writeFile === 'function') {
    try {
      if (typeof native.Filesystem.requestPermissions === 'function') {
        try {
          await native.Filesystem.requestPermissions();
        } catch {
          // Ignore on scoped-storage Android 11+ where runtime prompt is unnecessary
        }
      }
      const fileResult = await native.Filesystem.writeFile({
        path: filename,
        data: json,
        directory: CAP_DIRECTORY.Documents,
        encoding: CAP_ENCODING.UTF8,
        recursive: true,
      });
      return {
        ok: true,
        native: true,
        filename,
        directory: CAP_DIRECTORY.Documents,
        directoryLabel: 'Documents',
        uri: fileResult?.uri || null,
      };
    } catch {
      try {
        const cacheResult = await native.Filesystem.writeFile({
          path: filename,
          data: json,
          directory: CAP_DIRECTORY.Cache,
          encoding: CAP_ENCODING.UTF8,
          recursive: true,
        });
        return {
          ok: true,
          native: true,
          filename,
          directory: CAP_DIRECTORY.Cache,
          directoryLabel: 'App Cache',
          uri: cacheResult?.uri || null,
        };
      } catch (cacheErr) {
        return {
          ok: false,
          native: true,
          filename,
          error: String(cacheErr?.message || cacheErr),
        };
      }
    }
  }

  // Standard Web Preview / PC browser Blob download fallback
  if (typeof document === 'undefined' || typeof Blob === 'undefined') {
    return { ok: false, native: false, filename };
  }
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { ok: true, native: false, filename, directoryLabel: 'Downloads', uri: null };
}

export async function shareScenarioFile(scenario) {
  const { json, filename } = exportScenarioToJson(scenario);
  const title = scenario?.title?.en || scenario?.title?.bn || 'Dawah Tycoon Scenario';
  const native = getNativeCapacitorPlugins();

  // Native Capacitor Android path: write <sanitized_title>.dawah.json to Directory.Cache
  // and open Android's native Share sheet with the actual .dawah.json file URI attached!
  if (
    native?.Filesystem &&
    typeof native.Filesystem.writeFile === 'function' &&
    native?.Share &&
    typeof native.Share.share === 'function'
  ) {
    try {
      const fileResult = await native.Filesystem.writeFile({
        path: filename,
        data: json,
        directory: CAP_DIRECTORY.Cache,
        encoding: CAP_ENCODING.UTF8,
        recursive: true,
      });
      await native.Share.share({
        title,
        url: fileResult.uri,
        dialogTitle: title,
      });
      return { ok: true, shared: true, native: true, uri: fileResult.uri, fallback: false };
    } catch (err) {
      return { ok: false, shared: false, native: true, error: String(err?.message || '') };
    }
  }

  // Web Preview / PC navigator.share fallback -> Blob download fallback
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File !== 'undefined') {
    try {
      const file = new File([json], filename, { type: 'application/json' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          title,
          files: [file],
        });
        return { ok: true, shared: true, native: false, fallback: false };
      }
    } catch {
      // User cancelled or file share unsupported — fall through to Blob download
    }
  }
  await downloadScenarioFile(scenario);
  return { ok: true, shared: false, native: false, fallback: true };
}

// ---------------------------------------------------------------------------
// Compact RLE Share Codes (DAWAH1: deflate-raw / DAWAH1R: raw Base64URL)
// ---------------------------------------------------------------------------

function rleEncode(str) {
  if (!str) return '';
  let out = '';
  let prev = str[0];
  let count = 1;
  for (let i = 1; i < str.length; i++) {
    if (str[i] === prev) {
      count += 1;
    } else {
      out += count > 2 ? `${count}${prev}` : prev.repeat(count);
      prev = str[i];
      count = 1;
    }
  }
  out += count > 2 ? `${count}${prev}` : prev.repeat(count);
  return out;
}

function rleDecode(encoded, expectedLen) {
  let out = '';
  let numStr = '';
  for (let i = 0; i < encoded.length; i++) {
    const ch = encoded[i];
    if (ch >= '0' && ch <= '9') {
      numStr += ch;
    } else {
      const count = numStr ? Number(numStr) : 1;
      out += ch.repeat(count);
      numStr = '';
      if (out.length > expectedLen) break;
    }
  }
  return out.padEnd(expectedLen, out[0] || 'g').slice(0, expectedLen);
}

export function packScenarioCompact(scenario) {
  const s = scenario.size;
  const terrainChars = Array(s * s).fill('g');
  for (const [x, y] of scenario.map.seas || []) {
    if (x >= 0 && y >= 0 && x < s && y < s) terrainChars[y * s + x] = 'o';
  }
  for (const [x, y] of scenario.map.canals || []) {
    if (x >= 0 && y >= 0 && x < s && y < s) terrainChars[y * s + x] = 'w';
  }
  for (const [x, y] of scenario.map.roads || []) {
    if (x >= 0 && y >= 0 && x < s && y < s) {
      const idx = y * s + x;
      if (terrainChars[idx] === 'o') terrainChars[idx] = 'k';
      else if (terrainChars[idx] === 'w') terrainChars[idx] = 'b';
      else terrainChars[idx] = 'r';
    }
  }
  for (const sw of scenario.map.sidewalks || []) {
    if (sw.gx >= 0 && sw.gy >= 0 && sw.gx < s && sw.gy < s) {
      terrainChars[sw.gy * s + sw.gx] = sw.type === 'plaza' ? 'p' : 's';
    }
  }
  for (const [x, y] of scenario.map.cityDevLots || []) {
    if (x >= 0 && y >= 0 && x < s && y < s) terrainChars[y * s + x] = 'd';
  }

  let distRle = null;
  if (Array.isArray(scenario.map.districtGrid) && scenario.map.districtGrid.length === s) {
    distRle = rleEncode(scenario.map.districtGrid.join(''));
  }

  return {
    v: SCENARIO_SCHEMA_VERSION,
    id: scenario.id,
    s,
    t: scenario.title,
    b: scenario.brief,
    sm: scenario.startingMonth || 1,
    um: scenario.unlockMode || 'standard',
    ul: scenario.unlockMode === 'custom' ? scenario.initialUnlockedBuildings : undefined,
    st: scenario.startingStats,
    vt: scenario.victoryTargets,
    cr: scenario.customRules || [],
    dd: scenario.map.defaultDistrict,
    dz: scenario.map.districtZones || [],
    dg: distRle,
    tr: rleEncode(terrainChars.join('')),
    vc: (scenario.map.vacantClusters || []).map((c) => [c.gx, c.gy, c.size]),
    cs: (scenario.map.cityStructures || []).map((c) => [
      c.gx,
      c.gy,
      c.spriteKey,
      c.facing === 'se' ? 1 : 0,
      c.leasable ? 1 : 0,
      c.constructionDaysLeft || 0,
      c.size || 1,
    ]),
    ip: (scenario.initialPlayerBuildings || []).map((p) => [
      p.gx,
      p.gy,
      p.id,
      p.facing === 'se' ? 1 : 0,
    ]),
    bk: scenario.bank,
  };
}

export function unpackScenarioCompact(packed) {
  const s = packed.s;
  const tStr = rleDecode(String(packed.tr || ''), s * s);
  const seas = [];
  const canals = [];
  const roads = [];
  const sidewalks = [];
  const cityDevLots = [];

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const ch = tStr[y * s + x];
      if (ch === 'o') seas.push([x, y]);
      else if (ch === 'k') {
        seas.push([x, y]);
        roads.push([x, y]);
      } else if (ch === 'w') canals.push([x, y]);
      else if (ch === 'b') {
        canals.push([x, y]);
        roads.push([x, y]);
      } else if (ch === 'r') roads.push([x, y]);
      else if (ch === 'p') sidewalks.push({ gx: x, gy: y, type: 'plaza' });
      else if (ch === 's') sidewalks.push({ gx: x, gy: y, type: 'sidewalk' });
      else if (ch === 'd') cityDevLots.push([x, y]);
    }
  }

  let districtGrid = undefined;
  if (typeof packed.dg === 'string' && packed.dg.length > 0) {
    const dStr = rleDecode(packed.dg, s * s);
    districtGrid = [];
    for (let y = 0; y < s; y++) {
      districtGrid.push(dStr.slice(y * s, (y + 1) * s));
    }
  }

  return {
    id: packed.id,
    size: s,
    title: packed.t,
    brief: packed.b,
    startingMonth: packed.sm || 1,
    unlockMode: packed.um || 'standard',
    initialUnlockedBuildings: packed.ul,
    startingStats: packed.st,
    victoryTargets: packed.vt,
    customRules: packed.cr || [],
    bank: packed.bk,
    initialPlayerBuildings: (packed.ip || []).map(([gx, gy, id, f]) => ({
      gx,
      gy,
      id,
      facing: f === 1 ? 'se' : 'sw',
    })),
    map: {
      defaultDistrict: packed.dd || 'quiet_suburbs',
      districtZones: packed.dz || [],
      ...(districtGrid ? { districtGrid } : {}),
      seas,
      canals,
      roads,
      sidewalks,
      cityDevLots,
      vacantClusters: (packed.vc || []).map(([gx, gy, size]) => ({ gx, gy, size })),
      cityStructures: (packed.cs || []).map(([gx, gy, spriteKey, f, l, cd, sz]) => ({
        gx,
        gy,
        spriteKey,
        facing: f === 1 ? 'se' : 'sw',
        leasable: l === 1,
        ...(cd > 0 ? { constructionDaysLeft: cd } : {}),
        ...(sz > 1 ? { size: sz } : {}),
      })),
    },
  };
}

function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(bin)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
  const clean = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
  if (typeof atob === 'function') {
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

async function compressDeflateRaw(bytes) {
  if (typeof CompressionStream === 'function') {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const out = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(out);
  }
  return null;
}

async function decompressDeflateRaw(bytes) {
  if (typeof DecompressionStream === 'function') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(out);
  }
  throw new Error('DecompressionStream deflate-raw unavailable in this environment.');
}

export async function encodeShareCode(scenario) {
  const compact = packScenarioCompact(scenario);
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  try {
    const compressed = await compressDeflateRaw(bytes);
    if (compressed) {
      return `${SHARE_CODE_PREFIX}${bytesToBase64Url(compressed)}`;
    }
  } catch {
    // Fallback to raw Base64URL below
  }
  return `${SHARE_CODE_PREFIX_RAW}${bytesToBase64Url(bytes)}`;
}

export async function decodeShareCode(code, spriteManifest = null) {
  const trimmed = String(code || '').trim().replace(/\s+/g, '');
  let bytes;
  try {
    if (trimmed.startsWith(SHARE_CODE_PREFIX)) {
      const payload = base64UrlToBytes(trimmed.slice(SHARE_CODE_PREFIX.length));
      bytes = await decompressDeflateRaw(payload);
    } else if (trimmed.startsWith(SHARE_CODE_PREFIX_RAW)) {
      bytes = base64UrlToBytes(trimmed.slice(SHARE_CODE_PREFIX_RAW.length));
    } else {
      return {
        ok: false,
        scenario: null,
        errors: ['Share code must start with "DAWAH1:" or "DAWAH1R:".'],
        warnings: [],
        stats: null,
      };
    }
  } catch (err) {
    return {
      ok: false,
      scenario: null,
      errors: [`Failed to decode share code: ${err.message}`],
      warnings: [],
      stats: null,
    };
  }

  let packed;
  try {
    const jsonText = new TextDecoder().decode(bytes);
    packed = JSON.parse(jsonText);
  } catch (err) {
    return {
      ok: false,
      scenario: null,
      errors: [`Corrupted share code payload: ${err.message}`],
      warnings: [],
      stats: null,
    };
  }

  const unpacked = unpackScenarioCompact(packed);
  return sanitizeAndValidateScenario(unpacked, spriteManifest);
}

// ---------------------------------------------------------------------------
// 2 Pre-Loaded Sample Custom Scenarios (Showcasing Custom Weather & Logic Rules)
// ---------------------------------------------------------------------------

export function createDefaultSampleCustomScenarios() {
  // Sample 1: Monsoon Canal Rescue (24x24)
  const canals1 = [];
  for (let x = 0; x < 24; x++) canals1.push([x, 16]);
  const roads1 = [];
  for (let y = 1; y < 23; y++) {
    roads1.push([7, y]);
    roads1.push([15, y]);
  }
  for (let x = 1; x < 23; x++) {
    roads1.push([x, 7]);
    roads1.push([x, 12]);
  }

  const sample1 = {
    id: 'sample_monsoon_relief',
    order: 100,
    isCustom: true,
    isEndless: false,
    size: 24,
    title: {
      en: 'Monsoon Canal Rescue',
      bn: 'বর্ষার খাল উদ্ধার',
    },
    brief: {
      en: 'Monsoon rains arrive on Day 2! Deploy relief, clean water, and Waqf shops to sustain the riverside community.',
      bn: '২য় দিনেই বর্ষা নামবে! ত্রাণ, বিশুদ্ধ পানি ও ওয়াকফ দোকান গড়ে খালপাড়ের জনপদ রক্ষা করুন।',
    },
    startingMonth: 1,
    unlockMode: 'custom',
    startingStats: {
      funds: 11500,
      trust: 26,
      ikhlas: 80,
      oldMuslims: 50,
      newMuslims: 2,
      targetOldMuslimBenchmark: 120,
    },
    bank: { facilityAmount: 4000, voluntaryOptions: [2000, 4000] },
    initialUnlockedBuildings: [
      'musalla', 'water_station', 'food_tent', 'relief_depot',
      'medical_outpost', 'waqf_shop', 'dawah_stall', 'maktab',
    ],
    progressiveUnlocks: [],
    initialPlayerBuildings: [],
    victoryTargets: {
      popularity: 2200,
      trust: 45,
      oldMuslims: 110,
      requiredBuildings: [{ id: 'relief_depot', count: 1 }],
      maintainedStandards: { ikhlas: 75, noBankDefault: true },
    },
    customRules: [
      {
        id: 'monsoon_day2',
        triggerType: 'day_eq',
        triggerValue: 2,
        triggerBuildingId: 'musalla',
        triggerCount: 1,
        repeatMode: 'once',
        actionType: 'set_weather',
        actionWeather: 'monsoon',
        actionDurationDays: 4,
        actionAmount: 0,
        actionBuildingId: 'musalla',
        actionNotice: {
          en: 'Monsoon clouds gather! Relief Depots & Food Tents gain 2.5× Trust.',
          bn: 'বর্ষার মেঘ জমেছে! ত্রাণ ডিপো ও খাদ্য তাঁবু ২.৫× আস্থা অর্জন করবে।',
        },
      },
      {
        id: 'relief_grant',
        triggerType: 'building_completed',
        triggerValue: 1,
        triggerBuildingId: 'relief_depot',
        triggerCount: 1,
        repeatMode: 'once',
        actionType: 'shift_funds',
        actionWeather: 'monsoon',
        actionDurationDays: 2,
        actionAmount: 1200,
        actionBuildingId: 'musalla',
        actionNotice: {
          en: 'Neighbors contributed +$1,200 Sadaqah after seeing the Relief Depot open!',
          bn: 'ত্রাণ ডিপো চালু হওয়ায় প্রতিবেশীরা সাদাকাহ সহায়তা প্রদান করেছেন!',
        },
      },
      {
        id: 'trust_cheer',
        triggerType: 'trust_gte',
        triggerValue: 45,
        triggerBuildingId: 'musalla',
        triggerCount: 1,
        repeatMode: 'once',
        actionType: 'show_notice',
        actionWeather: 'clear',
        actionDurationDays: 2,
        actionAmount: 0,
        actionBuildingId: 'musalla',
        actionNotice: {
          en: 'Hearts are softened — Community Trust reached 45%!',
          bn: 'হৃদয় নরম হয়েছে — সমাজের আস্থা ৪৫% পৌঁছেছে!',
        },
      },
    ],
    map: {
      defaultDistrict: 'low_income_residential',
      districtZones: [
        { x1: 0, y1: 0, x2: 11, y2: 11, district: 'commercial_hub' },
        { x1: 12, y1: 0, x2: 23, y2: 11, district: 'quiet_suburbs' },
      ],
      canals: canals1,
      roads: roads1,
      sidewalks: [
        { gx: 8, gy: 8, type: 'plaza' },
        { gx: 9, gy: 8, type: 'plaza' },
      ],
      vacantClusters: [
        { gx: 10, gy: 8, size: 2 },
        { gx: 5, gy: 8, size: 1 },
      ],
      cityDevLots: [[4, 6], [17, 6], [10, 14]],
      cityStructures: [
        { gx: 17, gy: 9, spriteKey: 'bd_pukur_ghat', facing: 'sw', leasable: false, size: 2 },
        { gx: 3, gy: 9, spriteKey: 'bd_kacha_bazar', facing: 'sw', leasable: false, size: 2 },
        { gx: 6, gy: 6, spriteKey: 'bd_mudir_dokan', facing: 'sw', leasable: true },
        { gx: 8, gy: 6, spriteKey: 'city_shop', facing: 'se', leasable: true },
        { gx: 14, gy: 6, spriteKey: 'bd_tong_stall', facing: 'sw', leasable: false },
        { gx: 12, gy: 13, spriteKey: 'bd_rickshaw_stand', facing: 'se', leasable: false },
        { gx: 16, gy: 4, spriteKey: 'city_house_suburban', facing: 'sw', leasable: false },
        { gx: 18, gy: 4, spriteKey: 'city_park', facing: 'sw', leasable: false },
        { gx: 4, gy: 14, spriteKey: 'bd_tin_shed_house', facing: 'sw', leasable: false },
      ],
    },
  };

  // Sample 2: Ramadan Endowment Town (22x22)
  const canals2 = [];
  for (let x = 0; x < 22; x++) canals2.push([x, 18]);
  const roads2 = [];
  for (let y = 1; y < 21; y++) {
    roads2.push([6, y]);
    roads2.push([14, y]);
  }
  for (let x = 1; x < 21; x++) {
    roads2.push([x, 6]);
    roads2.push([x, 13]);
  }

  const sample2 = {
    id: 'sample_ramadan_waqf',
    order: 101,
    isCustom: true,
    isEndless: false,
    size: 22,
    title: {
      en: 'Ramadan Endowment Town',
      bn: 'রমযানের ওয়াকফ জনপদ',
    },
    brief: {
      en: 'Begins in Blessed Ramadan (Month 9)! Host an Iftar Pavilion and build sustainable Waqf income within 15 days.',
      bn: 'পবিত্র রমযান মাসে (৯ম মাস) শুরু! ১৫ দিনের মধ্যে ইফতার প্যান্ডেল ও টেকসই ওয়াকফ আয় গড়ে তুলুন।',
    },
    startingMonth: 9,
    unlockMode: 'custom',
    startingStats: {
      funds: 12000,
      trust: 34,
      ikhlas: 84,
      oldMuslims: 65,
      newMuslims: 3,
      targetOldMuslimBenchmark: 130,
    },
    bank: { facilityAmount: 4500, voluntaryOptions: [2000, 4500] },
    initialUnlockedBuildings: [
      'musalla', 'neighborhood_masjid', 'iftar_pavilion', 'food_tent',
      'water_station', 'waqf_shop', 'waqf_bakery', 'dawah_stall',
    ],
    progressiveUnlocks: [],
    initialPlayerBuildings: [],
    victoryTargets: {
      popularity: 1800,
      oldMuslims: 120,
      waqfSelfSufficient: true,
      minActiveFacilitiesForWaqf: 3,
      maintainedStandards: { ikhlas: 80, noBankDefault: true, timeLimitDays: 15 },
    },
    customRules: [
      {
        id: 'ramadan_gift',
        triggerType: 'ramadan_start',
        triggerValue: 1,
        triggerBuildingId: 'musalla',
        triggerCount: 1,
        repeatMode: 'yearly',
        actionType: 'shift_funds',
        actionWeather: 'clear',
        actionDurationDays: 2,
        actionAmount: 1500,
        actionBuildingId: 'musalla',
        actionNotice: {
          en: 'Ramadan Mubarak! Early community Sadaqah added to the treasury.',
          bn: 'রমযান মুবারক! প্রাথমিক সাদাকাহ তহবিলে যোগ হয়েছে।',
        },
      },
      {
        id: 'iftar_ikhlas',
        triggerType: 'building_completed',
        triggerValue: 1,
        triggerBuildingId: 'iftar_pavilion',
        triggerCount: 1,
        repeatMode: 'once',
        actionType: 'shift_ikhlas',
        actionWeather: 'clear',
        actionDurationDays: 2,
        actionAmount: 8,
        actionBuildingId: 'iftar_pavilion',
        actionNotice: {
          en: 'Sincere Iftar service lifted community Ikhlas by +8%!',
          bn: 'আন্তরিক ইফতার সেবায় ইখলাস +৮% বৃদ্ধি পেয়েছে!',
        },
      },
      {
        id: 'low_funds_tip',
        triggerType: 'funds_lte',
        triggerValue: 1500,
        triggerBuildingId: 'musalla',
        triggerCount: 1,
        repeatMode: 'once',
        actionType: 'show_notice',
        actionWeather: 'clear',
        actionDurationDays: 2,
        actionAmount: 0,
        actionBuildingId: 'musalla',
        actionNotice: {
          en: 'Funds are low — add a Waqf Shop or visit Islami Bank (0% riba).',
          bn: 'তহবিল কম — ওয়াকফ দোকান গড়ুন বা ইসলামী ব্যাংক (০% সুদ) দেখুন।',
        },
      },
    ],
    map: {
      defaultDistrict: 'commercial_hub',
      districtZones: [
        { x1: 11, y1: 0, x2: 21, y2: 21, district: 'quiet_suburbs' },
      ],
      canals: canals2,
      roads: roads2,
      sidewalks: [{ gx: 10, gy: 10, type: 'plaza' }],
      vacantClusters: [{ gx: 7, gy: 7, size: 3 }],
      cityDevLots: [[4, 4], [17, 4], [12, 14]],
      cityStructures: [
        { gx: 16, gy: 8, spriteKey: 'bd_pukur_ghat', facing: 'sw', leasable: false, size: 2 },
        { gx: 5, gy: 5, spriteKey: 'bd_mudir_dokan', facing: 'sw', leasable: true },
        { gx: 7, gy: 5, spriteKey: 'city_shop', facing: 'se', leasable: true },
        { gx: 10, gy: 10, spriteKey: 'bd_botgach_chattar', facing: 'sw', leasable: false },
        { gx: 16, gy: 5, spriteKey: 'city_house_suburban', facing: 'sw', leasable: false },
        { gx: 3, gy: 8, spriteKey: 'bd_tong_stall', facing: 'se', leasable: false },
      ],
    },
  };

  return [sample1, sample2];
}
