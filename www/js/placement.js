/**
 * Data-driven building catalog loader and 3-mode placement, storefront lease,
 * auto-road orientation, and temporary event lifecycle engine.
 *
 * Placement Modes:
 *  - Mode A ('open_land'): Contiguous empty_land for regular structures.
 *  - Mode B ('rent_plot'): Contiguous vacant_lot tiles (1x1, 2x2, 3x3 clusters with full subdivision freedom).
 *  - Mode C ('lease_storefront'): 1x1 indoor-compatible structures leasing unleased city_shop / city_office tiles.
 */

import {
  CITY_DEV_LOT_POOLS,
  CONSTRUCTION_DURATION_DAYS,
  DAWAH_MIN_TRUST,
  DEFAULT_CONSTRUCTION_DAYS_BY_ID,
  FACING_DIRECTIONS,
  FRAME_INDEX,
  GRAND_MASJID_FULL_COST,
  GRAND_MASJID_IKHLAS_COST,
  LEASABLE_STOREFRONT_KEYS,
  PLAYER_SPRITE_KEYS,
} from './config.js';

const LEASABLE_STOREFRONT_SET = new Set(LEASABLE_STOREFRONT_KEYS);

export function isLeasableStorefrontKey(spriteKey) {
  return LEASABLE_STOREFRONT_SET.has(spriteKey);
}

export function getBuildingConstructionDays(def) {
  if (!def) return CONSTRUCTION_DURATION_DAYS;
  const val = def.constructionDays ?? DEFAULT_CONSTRUCTION_DAYS_BY_ID[def.id] ?? CONSTRUCTION_DURATION_DAYS;
  return Math.max(1, Number(val) || CONSTRUCTION_DURATION_DAYS);
}

let catalogList = [];
const catalogById = new Map();
let nextInstanceSeq = 1;

export const PLACEMENT_MODES = Object.freeze({
  OPEN_LAND: 'open_land',
  RENT_PLOT: 'rent_plot',
  LEASE_STOREFRONT: 'lease_storefront',
});

export const SPEAKER_VOLUME_RADIUS = Object.freeze({
  low: 1,
  balanced: 3,
  loud: 5,
});

export function setBuildingsCatalog(data) {
  const list = Array.isArray(data) ? data : data?.buildings;
  if (!Array.isArray(list) || list.length !== PLAYER_SPRITE_KEYS.length) {
    throw new Error(
      `Invalid buildings catalog: expected ${PLAYER_SPRITE_KEYS.length} entries, got ${list ? list.length : 0}`
    );
  }

  catalogById.clear();
  const allowedSet = new Set(PLAYER_SPRITE_KEYS);

  for (const def of list) {
    if (!def || !def.id || !allowedSet.has(def.spriteKey)) {
      throw new Error(`Invalid building catalog entry: ${def?.id} / ${def?.spriteKey}`);
    }
    if (!Array.isArray(def.upgrades) || def.upgrades.length !== 2) {
      throw new Error(`Building "${def.id}" must define exactly 2 upgrades`);
    }
    catalogById.set(def.id, def);
  }

  for (const key of PLAYER_SPRITE_KEYS) {
    if (!catalogById.has(key)) {
      throw new Error(`Missing required player building definition for "${key}"`);
    }
  }

  catalogList = list.slice();
  return catalogList;
}

export async function loadBuildingsCatalog(url = './data/buildings.json') {
  if (catalogList.length === PLAYER_SPRITE_KEYS.length) {
    return catalogList;
  }
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Failed to fetch buildings catalog (${res.status}): ${url}`);
  }
  const data = await res.json();
  return setBuildingsCatalog(data);
}

export function getBuildingDef(id) {
  return catalogById.get(id) || null;
}

export function getAllBuildingDefs() {
  return catalogList;
}

export function getBuildingsByCategory(category) {
  return catalogList.filter((b) => b.category === category);
}

export function computeEventUpfrontCost(def, durationDays) {
  if (!def || !def.isTemporaryEvent || !Array.isArray(def.durationOptions) || def.durationOptions.length === 0) {
    return def ? def.buildCost : 0;
  }
  const baseDays = def.durationOptions[0];
  const days = durationDays ?? baseDays;
  return Math.round(def.buildCost * (0.5 + 0.5 * (days / baseDays)));
}

export function getEffectiveBuildCost(def, { ikhlas100Unlocked = false, durationDays = null } = {}) {
  if (!def) return { cost: 0, isIkhlasDiscounted: false };
  if (def.id === 'grand_masjid' && ikhlas100Unlocked) {
    return {
      cost: def.ikhlasDiscountCost ?? GRAND_MASJID_IKHLAS_COST,
      fullCost: def.buildCost ?? GRAND_MASJID_FULL_COST,
      isIkhlasDiscounted: true,
    };
  }
  if (def.isTemporaryEvent) {
    return {
      cost: computeEventUpfrontCost(def, durationDays),
      isIkhlasDiscounted: false,
    };
  }
  return {
    cost: def.buildCost,
    isIkhlasDiscounted: false,
  };
}

export function getEffectiveNoiseRadius(def, speakerVolume = 'balanced') {
  if (!def) return 0;
  if (def.id === 'mahfil_stage') {
    return SPEAKER_VOLUME_RADIUS[speakerVolume] ?? def.noiseRadius ?? 3;
  }
  return def.noiseRadius || 0;
}

/**
 * Auto-orient a footprint toward the nearest adjacent road tile ('sw' or 'se').
 * 'sw' faces +Y edge (bottom-left); 'se' faces +X edge (bottom-right).
 */
export function computeAutoFacing(scene, gx, gy, size = 1) {
  if (!scene || !scene.tiles) return FACING_DIRECTIONS.SW;
  const w = scene.width;
  const h = scene.height;
  const isRoad = (x, y) => x >= 0 && y >= 0 && x < w && y < h && scene.tiles[y][x].terrain === 'road';

  let swScore = 0;
  let seScore = 0;

  for (let i = 0; i < size; i++) {
    if (isRoad(gx + i, gy + size)) swScore += 2; // bottom-left road
    if (isRoad(gx + i, gy - 1)) swScore += 1;
    if (isRoad(gx + size, gy + i)) seScore += 2; // bottom-right road
    if (isRoad(gx - 1, gy + i)) seScore += 1;
  }

  if (seScore > swScore) return FACING_DIRECTIONS.SE;
  if (swScore > seScore) return FACING_DIRECTIONS.SW;

  // Fallback: check nearest road within Manhattan distance 4
  let bestDist = Infinity;
  let bestDir = FACING_DIRECTIONS.SW;
  const cx = gx + (size - 1) / 2;
  const cy = gy + (size - 1) / 2;
  for (let ry = Math.max(0, gy - 4); ry <= Math.min(h - 1, gy + size + 3); ry++) {
    for (let rx = Math.max(0, gx - 4); rx <= Math.min(w - 1, gx + size + 3); rx++) {
      if (!isRoad(rx, ry)) continue;
      const dx = Math.abs(rx - cx);
      const dy = Math.abs(ry - cy);
      const d = dx + dy;
      if (d < bestDist) {
        bestDist = d;
        bestDir = dx > dy ? FACING_DIRECTIONS.SE : FACING_DIRECTIONS.SW;
      }
    }
  }
  return bestDir;
}

function isTileVacantLotSprite(tile) {
  return (
    tile.slotType === 'vacant_lot' &&
    (!tile.occupiedBy || tile.occupiedBy.spriteKey === 'vacant_lot')
  );
}

function isTileLeasableCityStorefront(tile) {
  const occ = tile.occupiedBy;
  const daysLeft = occ ? (occ.constructionDaysLeft ?? occ.constructionDaysRemaining ?? 0) : 0;
  return (
    tile.leasable === true &&
    !tile.leasedBy &&
    occ &&
    !occ.isPlayer &&
    (occ.size || 1) === 1 &&
    !occ.isConstructing &&
    daysLeft <= 0 &&
    isLeasableStorefrontKey(occ.spriteKey)
  );
}

/**
 * Validate placement across Mode A (open_land), Mode B (rent_plot), and Mode C (lease_storefront).
 */
export function validatePlacement(scene, def, gx, gy, options = {}) {
  const {
    funds = Infinity,
    popularity = Infinity,
    unlockedIds = null,
    ikhlas100Unlocked = false,
    durationDays = null,
    speakerVolume = 'balanced',
    districtTrustMap = null,
    cityTrust = 50,
  } = options;

  const size = def?.size || 1;
  const { cost: upfrontCost, isIkhlasDiscounted } = getEffectiveBuildCost(def, {
    ikhlas100Unlocked,
    durationDays,
  });

  const makeFail = (reasonKey, extra = {}) => ({
    valid: false,
    placementMode: null,
    upfrontCost,
    dailyCost: def ? def.dailyUpkeep : 0,
    isIkhlasDiscounted,
    reasonKey,
    warnings: [],
    ...extra,
  });

  if (!scene || !scene.tiles || !def) {
    return makeFail('place.err.blocked');
  }

  const grandIkhlasUnlocked = def.id === 'grand_masjid' && ikhlas100Unlocked;
  if (!grandIkhlasUnlocked) {
    if (unlockedIds && !unlockedIds.has(def.id)) {
      return makeFail('place.err.locked');
    }
    if (!unlockedIds && popularity < (def.unlockPopularity || 0)) {
      return makeFail('place.err.locked');
    }
  }

  if (gx < 0 || gy < 0 || gx + size > scene.width || gy + size > scene.height) {
    return makeFail('place.err.blocked');
  }

  const footprintTiles = [];
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      footprintTiles.push(scene.tiles[gy + dy][gx + dx]);
    }
  }

  // Check Mode C first: 1x1 leasable existing city storefront
  if (size === 1 && isTileLeasableCityStorefront(footprintTiles[0])) {
    if (!def.canLeaseStorefront || !def.allowedTileTypes.includes('leasable_storefront')) {
      return makeFail('place.err.cannotLease2x2');
    }
    const dailyCost = def.dailyUpkeep + (def.leaseExtraRent || 0);
    if (funds < upfrontCost) {
      return makeFail('place.err.insufficientFunds', {
        placementMode: PLACEMENT_MODES.LEASE_STOREFRONT,
        dailyCost,
      });
    }
    const warnings = collectGuidedWarnings(scene, def, gx, gy, {
      speakerVolume,
      districtTrustMap,
      cityTrust,
    });
    return {
      valid: true,
      placementMode: PLACEMENT_MODES.LEASE_STOREFRONT,
      upfrontCost,
      dailyCost,
      isIkhlasDiscounted,
      reasonKey: null,
      warnings,
    };
  }

  // If a >1x1 or non-leasable building touches a leasable storefront, return specific error
  if (footprintTiles.some((tile) => isTileLeasableCityStorefront(tile))) {
    return makeFail('place.err.cannotLease2x2');
  }

  // Check obstructions (roads, water, or non-vacant occupied structures)
  let allVacantLots = true;
  let hasEmptyLand = false;

  for (const tile of footprintTiles) {
    if (tile.terrain === 'road' || tile.terrain === 'water' || tile.terrain === 'sea' || tile.slotType === 'city_dev_lot') {
      return makeFail('place.err.blocked');
    }
    if (tile.occupiedBy && tile.occupiedBy.spriteKey !== 'vacant_lot') {
      return makeFail('place.err.blocked');
    }
    if (isTileVacantLotSprite(tile)) {
      continue;
    }
    allVacantLots = false;
    if (tile.terrain === 'empty_land' || tile.terrain === 'plaza' || tile.terrain === 'sidewalk') {
      hasEmptyLand = true;
    } else {
      return makeFail('place.err.blocked');
    }
  }

  let placementMode = null;
  if (allVacantLots) {
    if (!def.allowedTileTypes.includes('vacant_lot')) {
      return makeFail('place.err.blocked');
    }
    placementMode = PLACEMENT_MODES.RENT_PLOT;
  } else if (hasEmptyLand) {
    if (!def.allowedTileTypes.includes('empty_land')) {
      return makeFail('place.err.needsWaqfPlot');
    }
    placementMode = PLACEMENT_MODES.OPEN_LAND;
  } else {
    return makeFail('place.err.blocked');
  }

  const dailyCost = def.dailyUpkeep;
  if (funds < upfrontCost) {
    return makeFail('place.err.insufficientFunds', { placementMode, dailyCost });
  }

  const warnings = collectGuidedWarnings(scene, def, gx, gy, {
    speakerVolume,
    districtTrustMap,
    cityTrust,
  });

  return {
    valid: true,
    placementMode,
    upfrontCost,
    dailyCost,
    isIkhlasDiscounted,
    reasonKey: null,
    warnings,
  };
}

function collectGuidedWarnings(scene, def, gx, gy, { speakerVolume, districtTrustMap, cityTrust }) {
  const warnings = [];
  const size = def.size || 1;
  const centerTile = scene.tiles[gy]?.[gx];
  const district = centerTile?.district;
  const dTrust =
    district && districtTrustMap && typeof districtTrustMap[district] === 'number'
      ? districtTrustMap[district]
      : cityTrust;

  if (def.minEffectiveTrust && dTrust < (def.minEffectiveTrust || DAWAH_MIN_TRUST)) {
    warnings.push({
      key: 'place.warn.lowTrustDetail',
      params: { trust: Math.round(dTrust), min: def.minEffectiveTrust || DAWAH_MIN_TRUST },
    });
  }

  const noiseRadius = getEffectiveNoiseRadius(def, speakerVolume);
  if (noiseRadius > 0) {
    const minX = Math.max(0, gx - noiseRadius);
    const maxX = Math.min(scene.width - 1, gx + size - 1 + noiseRadius);
    const minY = Math.max(0, gy - noiseRadius);
    const maxY = Math.min(scene.height - 1, gy + size - 1 + noiseRadius);
    let touchesSuburb = false;
    for (let y = minY; y <= maxY && !touchesSuburb; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (scene.tiles[y][x].district === 'quiet_suburbs') {
          touchesSuburb = true;
          break;
        }
      }
    }
    if (touchesSuburb) {
      warnings.push({
        key: 'place.warn.noiseSuburbs',
        params: null,
      });
    }
  }

  return warnings;
}

/**
 * Search outward from (centerGx, centerGy) in Chebyshev rings for the nearest
 * geometrically valid placement tile for def. Falls back to clamped center.
 */
export function findNearestValidPlacement(scene, def, centerGx, centerGy, options = {}) {
  if (!scene || !def) return { gx: 0, gy: 0 };
  const size = def.size || 1;
  const maxGx = Math.max(0, scene.width - size);
  const maxGy = Math.max(0, scene.height - size);
  const cx = Math.max(0, Math.min(maxGx, Math.round(centerGx)));
  const cy = Math.max(0, Math.min(maxGy, Math.round(centerGy)));
  const checkOpts = { ...options, funds: Infinity };

  if (validatePlacement(scene, def, cx, cy, checkOpts).valid) {
    return { gx: cx, gy: cy };
  }

  const maxR = Math.max(scene.width, scene.height);
  for (let r = 1; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const tx = cx + dx;
        const ty = cy + dy;
        if (tx < 0 || ty < 0 || tx > maxGx || ty > maxGy) continue;
        if (validatePlacement(scene, def, tx, ty, checkOpts).valid) {
          return { gx: tx, gy: ty };
        }
      }
    }
  }
  return { gx: cx, gy: cy };
}

/**
 * Compute Set of "gx,gy" keys belonging to any valid placement footprint for def.
 * Note: ignores funds shortage so player still sees where the structure fits geometrically.
 */
export function computeValidPlacementTiles(scene, def, options = {}) {
  const validTiles = new Set();
  if (!scene || !def) return validTiles;

  const size = def.size || 1;
  const checkOpts = { ...options, funds: Infinity };

  for (let gy = 0; gy <= scene.height - size; gy++) {
    for (let gx = 0; gx <= scene.width - size; gx++) {
      const res = validatePlacement(scene, def, gx, gy, checkOpts);
      if (res.valid) {
        for (let dy = 0; dy < size; dy++) {
          for (let dx = 0; dx < size; dx++) {
            validTiles.add(`${gx + dx},${gy + dy}`);
          }
        }
      }
    }
  }
  return validTiles;
}

/**
 * Place a validated player building onto the scene, recording exact underlying
 * tile/lot/storefront state for lossless lease ending or event pack-down.
 */
export function placeBuilding(scene, def, gx, gy, options = {}) {
  const validation = validatePlacement(scene, def, gx, gy, options);
  if (!validation.valid) {
    return { ok: false, validation, building: null };
  }

  const size = def.size || 1;
  const facing = options.facing || computeAutoFacing(scene, gx, gy, size);
  const durationDays = def.isTemporaryEvent
    ? options.durationDays ?? def.durationOptions[0]
    : null;
  const speakerVolume =
    def.id === 'mahfil_stage' ? options.speakerVolume || 'balanced' : null;

  const underlyingTiles = [];
  const removedBgIds = new Set();

  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      const tx = gx + dx;
      const ty = gy + dy;
      const tile = scene.tiles[ty][tx];

      const priorOccupied = tile.occupiedBy;
      const priorCityBuilding =
        validation.placementMode === PLACEMENT_MODES.LEASE_STOREFRONT ? priorOccupied : null;
      const priorVacantLot =
        priorOccupied && priorOccupied.spriteKey === 'vacant_lot' ? priorOccupied : null;

      if (priorOccupied) {
        removedBgIds.add(priorOccupied.id);
      }

      underlyingTiles.push({
        gx: tx,
        gy: ty,
        priorTerrain: tile.terrain,
        priorSlotType: tile.slotType,
        priorLeasable: Boolean(tile.leasable),
        priorVacantLot,
        priorCityBuilding,
      });
    }
  }

  if (removedBgIds.size > 0) {
    scene.structures = scene.structures.filter((s) => !removedBgIds.has(s.id));
  }

  const constructionDaysTotal = getBuildingConstructionDays(def);
  const id = options.id || `b_${def.id}_${nextInstanceSeq++}`;
  const building = {
    id,
    defId: def.id,
    spriteKey: def.spriteKey,
    category: def.category,
    gx,
    gy,
    size,
    facing,
    isPlayer: true,
    placementMode: validation.placementMode,
    originalCityType:
      validation.placementMode === PLACEMENT_MODES.LEASE_STOREFRONT
        ? underlyingTiles[0].priorCityBuilding.spriteKey
        : null,
    isConstructing: constructionDaysTotal > 0,
    isConstructed: constructionDaysTotal <= 0,
    constructionDaysTotal,
    constructionDaysLeft: constructionDaysTotal,
    constructionDaysRemaining: constructionDaysTotal,
    frameIndex: constructionDaysTotal > 0 ? FRAME_INDEX.CONSTRUCTION : null,
    isPaused: false,
    upgradesPurchased: [],
    isTemporaryEvent: Boolean(def.isTemporaryEvent),
    eventDurationDays: durationDays,
    eventDaysRemaining: durationDays,
    speakerVolume,
    upfrontPaid: validation.upfrontCost,
    dailyCost: validation.dailyCost,
    underlyingTiles,
  };

  for (const snap of underlyingTiles) {
    const tile = scene.tiles[snap.gy][snap.gx];
    tile.occupiedBy = building;
    if (validation.placementMode === PLACEMENT_MODES.LEASE_STOREFRONT) {
      tile.leasedBy = building.id;
    }
  }

  scene.structures.push(building);

  return {
    ok: true,
    validation,
    building,
  };
}

/**
 * Remove a player building (demolish, end lease, or automatic temporary event pack-down)
 * and restore every underlying tile to its exact prior state.
 */
export function removeBuilding(scene, buildingId) {
  if (!scene || !scene.structures) return null;
  const idx = scene.structures.findIndex((s) => s.id === buildingId);
  if (idx === -1) return null;

  const building = scene.structures[idx];
  scene.structures.splice(idx, 1);

  if (scene.selectedStructure && scene.selectedStructure.id === buildingId) {
    scene.selectedStructure = null;
  }

  const snaps = building.underlyingTiles || [];
  for (const snap of snaps) {
    const tile = scene.tiles[snap.gy]?.[snap.gx];
    if (!tile) continue;

    tile.terrain = snap.priorTerrain;
    tile.slotType = snap.priorSlotType;
    tile.leasable = snap.priorLeasable;
    tile.leasedBy = null;

    if (snap.priorCityBuilding) {
      tile.occupiedBy = snap.priorCityBuilding;
      if (!scene.structures.some((s) => s.id === snap.priorCityBuilding.id)) {
        scene.structures.push(snap.priorCityBuilding);
      }
    } else if (snap.priorVacantLot) {
      tile.occupiedBy = snap.priorVacantLot;
      if (!scene.structures.some((s) => s.id === snap.priorVacantLot.id)) {
        scene.structures.push(snap.priorVacantLot);
      }
    } else {
      tile.occupiedBy = null;
    }
  }

  return building;
}

/**
 * Advance scaled construction timers (player 1-10d + living city 2-9d),
 * temporary event expiration timers (starting only after setup finishes),
 * and background city_dev_lot organic development (every ~8-10 in-game days).
 */
export function advanceBuildingTimers(scene, deltaDays) {
  if (!scene || !scene.structures || deltaDays <= 0) {
    return {
      completedConstructions: [],
      expiredEvents: [],
      completedCityConstructions: [],
      startedCityDevelopments: [],
    };
  }

  const completedConstructions = [];
  const completedCityConstructions = [];
  const expiredEventIds = [];
  const startedCityDevelopments = [];

  for (const b of scene.structures) {
    if (!b.isPlayer) {
      const cityLeft = b.constructionDaysLeft ?? b.constructionDaysRemaining ?? 0;
      if (b.isConstructing || cityLeft > 0) {
        const nextLeft = cityLeft - deltaDays;
        if (nextLeft <= 0) {
          b.isConstructing = false;
          b.isConstructed = true;
          b.constructionDaysLeft = 0;
          b.constructionDaysRemaining = 0;
          b.frameIndex = null;
          completedCityConstructions.push(b);
        } else {
          b.isConstructing = true;
          b.isConstructed = false;
          b.constructionDaysLeft = Math.round(nextLeft * 1000) / 1000;
          b.constructionDaysRemaining = b.constructionDaysLeft;
        }
      }
      continue;
    }

    const leftNow = b.constructionDaysLeft ?? b.constructionDaysRemaining ?? 0;
    if (b.isConstructing || leftNow > 0) {
      const nextLeft = leftNow - deltaDays;
      if (nextLeft <= 0) {
        const overflowDays = -nextLeft;
        b.isConstructing = false;
        b.isConstructed = true;
        b.constructionDaysLeft = 0;
        b.constructionDaysRemaining = 0;
        b.frameIndex = null; // Follow strict busyMode/day-night frame rule
        completedConstructions.push(b);

        if (b.isTemporaryEvent && overflowDays > 0 && typeof b.eventDaysRemaining === 'number') {
          b.eventDaysRemaining -= overflowDays;
          if (b.eventDaysRemaining <= 0) {
            expiredEventIds.push(b.id);
          }
        }
      } else {
        b.isConstructing = true;
        b.isConstructed = false;
        b.constructionDaysLeft = Math.round(nextLeft * 1000) / 1000;
        b.constructionDaysRemaining = b.constructionDaysLeft;
      }
      continue;
    }

    if (b.isTemporaryEvent && typeof b.eventDaysRemaining === 'number') {
      b.eventDaysRemaining -= deltaDays;
      if (b.eventDaysRemaining <= 0) {
        expiredEventIds.push(b.id);
      }
    }
  }

  const expiredEvents = [];
  for (const id of expiredEventIds) {
    const removed = removeBuilding(scene, id);
    if (removed) expiredEvents.push(removed);
  }

  // Living city background urban growth on dedicated city_dev_lot plots (NEVER touches vacant_lot)
  scene.cityDevTimerDays = (scene.cityDevTimerDays || 0) + deltaDays;
  scene.cityDevSeq = scene.cityDevSeq || 0;

  while (true) {
    const intervalDays = 8 + (scene.cityDevSeq % 3); // 8, 9, or 10 in-game days
    if (scene.cityDevTimerDays + 1e-9 < intervalDays) break;
    scene.cityDevTimerDays = Math.max(0, scene.cityDevTimerDays - intervalDays);

    const openDevTiles = [];
    if (Array.isArray(scene.tiles)) {
      for (let gy = 0; gy < scene.height; gy++) {
        for (let gx = 0; gx < scene.width; gx++) {
          const tile = scene.tiles[gy]?.[gx];
          if (
            tile &&
            tile.slotType === 'city_dev_lot' &&
            !tile.occupiedBy &&
            tile.terrain !== 'road' &&
            tile.terrain !== 'water' &&
            tile.terrain !== 'sea'
          ) {
            openDevTiles.push(tile);
          }
        }
      }
    }
    if (openDevTiles.length === 0) break;

    const pickedTile = openDevTiles[scene.cityDevSeq % openDevTiles.length];
    const pool =
      CITY_DEV_LOT_POOLS[pickedTile.district] ||
      CITY_DEV_LOT_POOLS.commercial_hub ||
      ['city_shop'];
    const spriteKey = pool[scene.cityDevSeq % pool.length];
    const buildDays = 3 + (scene.cityDevSeq % 3); // 3-5 in-game days
    scene.cityDevSeq += 1;

    const devBuilding = {
      id: `city_dev_${scene.cityDevSeq}_${pickedTile.gx}_${pickedTile.gy}`,
      gx: pickedTile.gx,
      gy: pickedTile.gy,
      size: 1,
      spriteKey,
      facing: computeAutoFacing(scene, pickedTile.gx, pickedTile.gy, 1),
      leasable: false,
      leasedBy: null,
      isPlayer: false,
      fromCityDevLot: true,
      isConstructing: true,
      isConstructed: false,
      constructionDaysTotal: buildDays,
      constructionDaysLeft: buildDays,
      constructionDaysRemaining: buildDays,
      frameIndex: FRAME_INDEX.CONSTRUCTION,
    };

    pickedTile.occupiedBy = devBuilding;
    scene.structures.push(devBuilding);
    startedCityDevelopments.push(devBuilding);
  }

  return {
    completedConstructions,
    expiredEvents,
    completedCityConstructions,
    startedCityDevelopments,
  };
}

/**
 * Toggle pause state on a placed player building (halving upkeep and halting output).
 */
export function togglePauseBuilding(building) {
  if (!building || !building.isPlayer) return false;
  building.isPaused = !building.isPaused;
  return building.isPaused;
}

/**
 * Restore a previously serialized player building onto a deterministic scenario scene,
 * capturing exact underlying tiles/lots/storefronts so ending a lease or event pack-down
 * still restores the original map cleanly.
 */
export function restorePlacedBuilding(scene, saved) {
  if (!scene || !saved) return null;
  const def = getBuildingDef(saved.defId || saved.spriteKey);
  if (!def) return null;

  const size = saved.size || def.size || 1;
  const gx = saved.gx;
  const gy = saved.gy;
  if (gx < 0 || gy < 0 || gx + size > scene.width || gy + size > scene.height) {
    return null;
  }

  // Keep nextInstanceSeq ahead of any restored numeric suffix
  const suffixMatch = typeof saved.id === 'string' ? saved.id.match(/_(\d+)$/) : null;
  if (suffixMatch) {
    nextInstanceSeq = Math.max(nextInstanceSeq, Number(suffixMatch[1]) + 1);
  }

  const underlyingTiles = [];
  const removedBgIds = new Set();

  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      const tx = gx + dx;
      const ty = gy + dy;
      const tile = scene.tiles[ty][tx];

      const priorOccupied = tile.occupiedBy;
      const priorCityBuilding =
        saved.placementMode === PLACEMENT_MODES.LEASE_STOREFRONT &&
        priorOccupied &&
        !priorOccupied.isPlayer
          ? priorOccupied
          : null;
      const priorVacantLot =
        priorOccupied && priorOccupied.spriteKey === 'vacant_lot' ? priorOccupied : null;

      if (priorOccupied) {
        removedBgIds.add(priorOccupied.id);
      }

      underlyingTiles.push({
        gx: tx,
        gy: ty,
        priorTerrain: tile.terrain,
        priorSlotType: tile.slotType,
        priorLeasable: Boolean(tile.leasable),
        priorVacantLot,
        priorCityBuilding,
      });
    }
  }

  if (removedBgIds.size > 0) {
    scene.structures = scene.structures.filter((s) => !removedBgIds.has(s.id));
  }

  const defaultDays = getBuildingConstructionDays(def);
  const restoredDaysLeft = saved.constructionDaysLeft ?? saved.constructionDaysRemaining ?? 0;
  const restoredConstructing = Boolean(saved.isConstructing || restoredDaysLeft > 0);
  const restoredDaysTotal = saved.constructionDaysTotal ?? Math.max(defaultDays, restoredDaysLeft || defaultDays);

  const building = {
    id: saved.id || `b_${def.id}_${nextInstanceSeq++}`,
    defId: def.id,
    spriteKey: def.spriteKey,
    category: def.category,
    gx,
    gy,
    size,
    facing: saved.facing || FACING_DIRECTIONS.SW,
    isPlayer: true,
    placementMode: saved.placementMode || PLACEMENT_MODES.OPEN_LAND,
    originalCityType:
      saved.placementMode === PLACEMENT_MODES.LEASE_STOREFRONT
        ? underlyingTiles[0]?.priorCityBuilding?.spriteKey || null
        : null,
    isConstructing: restoredConstructing,
    isConstructed: !restoredConstructing,
    constructionDaysTotal: restoredDaysTotal,
    constructionDaysLeft: restoredConstructing ? restoredDaysLeft : 0,
    constructionDaysRemaining: restoredConstructing ? restoredDaysLeft : 0,
    frameIndex: restoredConstructing ? FRAME_INDEX.CONSTRUCTION : null,
    isPaused: Boolean(saved.isPaused),
    upgradesPurchased: Array.isArray(saved.upgradesPurchased) ? [...saved.upgradesPurchased] : [],
    isTemporaryEvent: Boolean(saved.isTemporaryEvent ?? def.isTemporaryEvent),
    eventDurationDays: saved.eventDurationDays ?? null,
    eventDaysRemaining: saved.eventDaysRemaining ?? null,
    speakerVolume: saved.speakerVolume ?? null,
    upfrontPaid: saved.upfrontPaid ?? def.buildCost,
    dailyCost: saved.dailyCost ?? def.dailyUpkeep,
    underlyingTiles,
  };

  for (const snap of underlyingTiles) {
    const tile = scene.tiles[snap.gy][snap.gx];
    tile.occupiedBy = building;
    if (building.placementMode === PLACEMENT_MODES.LEASE_STOREFRONT) {
      tile.leasedBy = building.id;
    }
  }

  scene.structures.push(building);
  return building;
}

/**
 * Toggle facing orientation ('sw' <-> 'se') on a placed building.
 */
export function rotateBuilding(building) {
  if (!building) return null;
  building.facing =
    building.facing === FACING_DIRECTIONS.SW
      ? FACING_DIRECTIONS.SE
      : FACING_DIRECTIONS.SW;
  return building.facing;
}

/**
 * Update speaker volume ('low' | 'balanced' | 'loud') on a Mahfil Stage.
 */
export function setSpeakerVolume(building, volume) {
  if (!building || building.defId !== 'mahfil_stage') return null;
  if (!Object.prototype.hasOwnProperty.call(SPEAKER_VOLUME_RADIUS, volume)) return null;
  building.speakerVolume = volume;
  return building.speakerVolume;
}

/**
 * Purchase one of a building's 2 functional upgrades (no sprite change).
 */
export function purchaseUpgrade(building, upgradeId, simState, { bankFrozen = false } = {}) {
  if (!building || !building.isPlayer || !simState) {
    return { ok: false, reason: 'invalid_building' };
  }
  if (bankFrozen) {
    return { ok: false, reason: 'bank_frozen' };
  }
  const def = getBuildingDef(building.defId || building.spriteKey);
  if (!def) return { ok: false, reason: 'unknown_building' };

  const upgrade = (def.upgrades || []).find((u) => u.id === upgradeId);
  if (!upgrade) return { ok: false, reason: 'unknown_upgrade' };

  const purchased = Array.isArray(building.upgradesPurchased) ? building.upgradesPurchased : [];
  if (purchased.includes(upgrade.id)) {
    return { ok: false, reason: 'already_purchased' };
  }

  const cost = upgrade.cost || 0;
  if (!simState.unlimitedFunds) {
    if ((simState.funds || 0) < cost) {
      return { ok: false, reason: 'insufficient_funds', needed: cost };
    }
    simState.funds = Math.round(((simState.funds || 0) - cost) * 100) / 100;
  }
  if (!Array.isArray(building.upgradesPurchased)) {
    building.upgradesPurchased = [];
  }
  building.upgradesPurchased.push(upgrade.id);

  return { ok: true, upgrade, cost };
}

/**
 * Compute partial material salvage (35%) when demolishing a permanent non-leased structure.
 */
export function computeDemolishSalvage(building) {
  if (
    !building ||
    !building.isPlayer ||
    building.isTemporaryEvent ||
    building.placementMode === PLACEMENT_MODES.LEASE_STOREFRONT
  ) {
    return 0;
  }
  return Math.round((building.upfrontPaid || 0) * 0.35);
}
