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
  computeDeterministicInteriorVariant,
  CONSTRUCTION_DURATION_DAYS,
  DAWAH_MIN_TRUST,
  DEFAULT_CONSTRUCTION_DAYS_BY_ID,
  DONATION_FATIGUE_COOLDOWN_DAYS,
  DONATION_FATIGUE_DURATION_DAYS,
  FACING_DIRECTIONS,
  FRAME_INDEX,
  FULL_DAY_DURATION_SEC,
  GRAND_MASJID_FULL_COST,
  GRAND_MASJID_IKHLAS_COST,
  HADIYA_TIERS,
  isLeasedPrayerSpaceId,
  isPermanentWaqfMasjidId,
  isPrayerSpaceId,
  LEASABLE_STOREFRONT_KEYS,
  MASJID_NAME_MAX_LEN,
  PLAYER_SPRITE_KEYS,
  RAMADAN_MONTH,
  resolveInteriorVariantIndex,
  SUGGESTED_MASJID_NAMES,
  UPGRADE_FUNDING_MODES,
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
  EMPTY_RENT_LOT: 'empty_rent_lot',
  LEASE_STOREFRONT: 'lease_storefront',
});

export function isPermanentWaqfBuilding(target) {
  if (!target) return false;
  const defId = typeof target === 'string' ? target : (target.defId || target.id || target.spriteKey);
  return isPermanentWaqfMasjidId(defId);
}

export function canDemolishOrVacateBuilding(building) {
  if (!building || !building.isPlayer) return false;
  if (isPermanentWaqfBuilding(building)) return false;
  return true;
}

/**
 * Soft Road Access check: returns true if any cardinal perimeter tile around the
 * [gx..gx+size-1, gy..gy+size-1] footprint is a road, plaza, or sidewalk.
 */
export function hasSoftRoadAccess(scene, gx, gy, size = 1) {
  if (!scene || !Array.isArray(scene.tiles)) return true;
  const w = scene.width;
  const h = scene.height;
  const isAccessSurface = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const t = scene.tiles[y]?.[x]?.terrain;
    return t === 'road' || t === 'plaza' || t === 'sidewalk';
  };
  for (let i = 0; i < size; i++) {
    if (isAccessSurface(gx + i, gy - 1)) return true;
    if (isAccessSurface(gx + i, gy + size)) return true;
    if (isAccessSurface(gx - 1, gy + i)) return true;
    if (isAccessSurface(gx + size, gy + i)) return true;
  }
  return false;
}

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
    if (!Array.isArray(def.upgrades) || def.upgrades.length < 2) {
      throw new Error(`Building "${def.id}" must define at least 2 upgrades`);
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

function isTileEmptyRentLot(tile) {
  return Boolean(
    tile &&
      tile.slotType === 'empty_rent_lot' &&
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
      hasRoadAccess: hasSoftRoadAccess(scene, gx, gy, size),
    };
  }

  // If a >1x1 or non-leasable building touches a leasable storefront, return specific error
  if (footprintTiles.some((tile) => isTileLeasableCityStorefront(tile))) {
    return makeFail('place.err.cannotLease2x2');
  }

  // Check obstructions (roads, water, or non-vacant occupied structures)
  let allPreparedLots = true;
  let allEmptyRentLots = true;
  let hasEmptyLand = false;

  for (const tile of footprintTiles) {
    if (tile.terrain === 'road' || tile.terrain === 'water' || tile.terrain === 'sea' || tile.slotType === 'city_dev_lot') {
      return makeFail('place.err.blocked');
    }
    if (tile.occupiedBy && tile.occupiedBy.spriteKey !== 'vacant_lot') {
      return makeFail('place.err.blocked');
    }
    if (isTileEmptyRentLot(tile)) {
      continue;
    }
    allEmptyRentLots = false;
    if (isTileVacantLotSprite(tile)) {
      continue;
    }
    allPreparedLots = false;
    if (tile.terrain === 'empty_land' || tile.terrain === 'plaza' || tile.terrain === 'sidewalk') {
      hasEmptyLand = true;
    } else {
      return makeFail('place.err.blocked');
    }
  }

  let placementMode = null;
  if (allEmptyRentLots) {
    placementMode = PLACEMENT_MODES.EMPTY_RENT_LOT;
  } else if (allPreparedLots) {
    if (!def.allowedTileTypes.includes('vacant_lot') && !def.allowedTileTypes.includes('empty_rent_lot')) {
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

  const roadAccess = hasSoftRoadAccess(scene, gx, gy, size);
  const warnings = collectGuidedWarnings(scene, def, gx, gy, {
    speakerVolume,
    districtTrustMap,
    cityTrust,
    hasRoadAccess: roadAccess,
  });

  return {
    valid: true,
    placementMode,
    upfrontCost,
    dailyCost,
    isIkhlasDiscounted,
    reasonKey: null,
    warnings,
    hasRoadAccess: roadAccess,
  };
}

function collectGuidedWarnings(scene, def, gx, gy, { speakerVolume, districtTrustMap, cityTrust, hasRoadAccess = true }) {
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

  if (!hasRoadAccess) {
    warnings.push({
      key: 'place.warn.offRoad',
      params: null,
    });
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
  const isPrayer = isPrayerSpaceId(def.id);
  const interiorVariant = isPrayer
    ? Number.isInteger(options.interiorVariant) && options.interiorVariant >= 0 && options.interiorVariant < 3
      ? options.interiorVariant
      : options.deterministicInterior
        ? computeDeterministicInteriorVariant(gx, gy)
        : Math.floor(Math.random() * 3)
    : null;
  const rawName = typeof options.customName === 'string' ? options.customName.trim().slice(0, MASJID_NAME_MAX_LEN) : '';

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
    totalBuildSeconds: constructionDaysTotal * FULL_DAY_DURATION_SEC,
    remainingBuildSeconds: constructionDaysTotal * FULL_DAY_DURATION_SEC,
    frameIndex: constructionDaysTotal > 0 ? FRAME_INDEX.CONSTRUCTION : null,
    isPaused: false,
    upgradesPurchased: [],
    activeUpgradeDrive: null,
    interiorVariant,
    customName: isPrayer && rawName ? rawName : null,
    hadiyaTier: isPrayer ? HADIYA_TIERS.MODEST : null,
    hadiyaArrears: 0,
    unpaidHadiyaDays: 0,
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
export function removeBuilding(scene, buildingId, options = {}) {
  if (!scene || !scene.structures) return null;
  const idx = scene.structures.findIndex((s) => s.id === buildingId);
  if (idx === -1) return null;

  const building = scene.structures[idx];
  if (options.enforceWaqfProtection && isPermanentWaqfBuilding(building)) {
    return null;
  }

  scene.structures.splice(idx, 1);

  if (scene.selectedStructure && scene.selectedStructure.id === buildingId) {
    scene.selectedStructure = null;
  }

  const convertToEmptyRentLot = Boolean(options.convertToEmptyRentLot);
  const snaps = building.underlyingTiles || [];

  if (convertToEmptyRentLot) {
    const bgIdsToPurge = new Set();
    for (const snap of snaps) {
      if (snap.priorCityBuilding?.id) bgIdsToPurge.add(snap.priorCityBuilding.id);
      if (snap.priorVacantLot?.id) bgIdsToPurge.add(snap.priorVacantLot.id);
      const tile = scene.tiles[snap.gy]?.[snap.gx];
      if (!tile) continue;
      if (tile.terrain !== 'road' && tile.terrain !== 'water' && tile.terrain !== 'sea') {
        tile.terrain = 'empty_land';
      }
      tile.slotType = 'empty_rent_lot';
      tile.leasable = false;
      tile.leasedBy = null;
      tile.occupiedBy = null;
    }
    if (bgIdsToPurge.size > 0) {
      scene.structures = scene.structures.filter((s) => !bgIdsToPurge.has(s.id));
    }
    return building;
  }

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
 * End lease / vacate a placed Corner Musalla into a dedicated prepared Empty Rent Lot (`empty_rent_lot`)
 * rather than reverting to raw grass or prior terrain, ready to re-lease or construct a building later.
 */
export function endLeaseToEmptyRentLot(scene, buildingId) {
  return removeBuilding(scene, buildingId, {
    convertToEmptyRentLot: true,
    enforceWaqfProtection: true,
  });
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

  const deltaSeconds = deltaDays * FULL_DAY_DURATION_SEC;

  const resolveRemainingSec = (b, fallbackDays) => {
    if (
      typeof b.remainingBuildSeconds === 'number' &&
      Number.isFinite(b.remainingBuildSeconds) &&
      Math.abs(b.remainingBuildSeconds - fallbackDays * FULL_DAY_DURATION_SEC) <= 0.25
    ) {
      return b.remainingBuildSeconds;
    }
    return fallbackDays * FULL_DAY_DURATION_SEC;
  };

  for (const b of scene.structures) {
    if (!b.isPlayer) {
      const cityLeft = b.constructionDaysLeft ?? b.constructionDaysRemaining ?? 0;
      const citySecNow = resolveRemainingSec(b, cityLeft);
      if (b.isConstructing || citySecNow > 0) {
        const nextSec = citySecNow - deltaSeconds;
        if (nextSec <= 0.001) {
          b.isConstructing = false;
          b.isConstructed = true;
          b.remainingBuildSeconds = 0;
          b.constructionDaysLeft = 0;
          b.constructionDaysRemaining = 0;
          b.frameIndex = null;
          completedCityConstructions.push(b);
        } else {
          b.isConstructing = true;
          b.isConstructed = false;
          b.remainingBuildSeconds = Math.round(nextSec * 1000) / 1000;
          b.constructionDaysLeft = Math.round((b.remainingBuildSeconds / FULL_DAY_DURATION_SEC) * 1000) / 1000;
          b.constructionDaysRemaining = b.constructionDaysLeft;
        }
      }
      continue;
    }

    const leftNow = b.constructionDaysLeft ?? b.constructionDaysRemaining ?? 0;
    const secNow = resolveRemainingSec(b, leftNow);
    if (b.isConstructing || secNow > 0) {
      const nextSec = secNow - deltaSeconds;
      if (nextSec <= 0.001) {
        const overflowDays = Math.max(0, -nextSec / FULL_DAY_DURATION_SEC);
        b.isConstructing = false;
        b.isConstructed = true;
        b.remainingBuildSeconds = 0;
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
        b.remainingBuildSeconds = Math.round(nextSec * 1000) / 1000;
        b.constructionDaysLeft = Math.round((b.remainingBuildSeconds / FULL_DAY_DURATION_SEC) * 1000) / 1000;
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
      totalBuildSeconds: buildDays * FULL_DAY_DURATION_SEC,
      remainingBuildSeconds: buildDays * FULL_DAY_DURATION_SEC,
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
 * Continuous elapsed in-game seconds construction & event timer tick (fixes midnight skip bug).
 * `scaledElapsedSec` is already scaled by `1x / 2x / 4x` simulation speed (`0` when paused `||`).
 */
export function advanceBuildingTimersSeconds(scene, scaledElapsedSec) {
  if (!scene) {
    return {
      completedConstructions: [],
      expiredEvents: [],
      completedCityConstructions: [],
      startedCityDevelopments: [],
    };
  }
  scene._continuousBuildTimersActive = true;
  if (!(scaledElapsedSec > 0)) {
    return {
      completedConstructions: [],
      expiredEvents: [],
      completedCityConstructions: [],
      startedCityDevelopments: [],
    };
  }
  return advanceBuildingTimers(scene, scaledElapsedSec / FULL_DAY_DURATION_SEC);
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
  const restoredSeconds =
    typeof saved.remainingBuildSeconds === 'number' && Number.isFinite(saved.remainingBuildSeconds)
      ? Math.max(0, saved.remainingBuildSeconds)
      : Math.max(0, (saved.constructionDaysLeft ?? saved.constructionDaysRemaining ?? 0) * FULL_DAY_DURATION_SEC);
  const restoredDaysLeft = Math.round((restoredSeconds / FULL_DAY_DURATION_SEC) * 1000) / 1000;
  const restoredConstructing = Boolean((saved.isConstructing && restoredSeconds > 0.001) || restoredSeconds > 0.001);
  const restoredDaysTotal = saved.constructionDaysTotal ?? Math.max(defaultDays, Math.ceil(restoredDaysLeft) || defaultDays);

  const isPrayer = isPrayerSpaceId(def.id);
  const restoredInteriorVariant = isPrayer
    ? resolveInteriorVariantIndex({ interiorVariant: saved.interiorVariant, gx, gy })
    : null;
  const restoredName =
    isPrayer && typeof saved.customName === 'string' && saved.customName.trim()
      ? saved.customName.trim().slice(0, MASJID_NAME_MAX_LEN)
      : null;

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
    totalBuildSeconds: restoredDaysTotal * FULL_DAY_DURATION_SEC,
    remainingBuildSeconds: restoredConstructing ? restoredSeconds : 0,
    frameIndex: restoredConstructing ? FRAME_INDEX.CONSTRUCTION : null,
    isPaused: Boolean(saved.isPaused),
    upgradesPurchased: Array.isArray(saved.upgradesPurchased) ? [...saved.upgradesPurchased] : [],
    activeUpgradeDrive: saved.activeUpgradeDrive ? { ...saved.activeUpgradeDrive } : null,
    interiorVariant: restoredInteriorVariant,
    customName: restoredName,
    hadiyaTier: isPrayer
      ? saved.hadiyaTier === HADIYA_TIERS.GENEROUS
        ? HADIYA_TIERS.GENEROUS
        : HADIYA_TIERS.MODEST
      : null,
    hadiyaArrears: isPrayer ? Math.max(0, Number(saved.hadiyaArrears) || 0) : 0,
    unpaidHadiyaDays: isPrayer ? Math.max(0, Number(saved.unpaidHadiyaDays) || 0) : 0,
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

export function isKhidmahUpgradeSplitEligible(def) {
  if (!def) return false;
  return def.category === 'masjids' || def.category === 'charity' || def.category === 'dawah';
}

export function setMasjidCustomName(building, rawName) {
  if (!building || !isPrayerSpaceId(building.defId || building.spriteKey)) return null;
  const cleaned = typeof rawName === 'string' ? rawName.trim().slice(0, MASJID_NAME_MAX_LEN) : '';
  building.customName = cleaned || null;
  return building.customName;
}

let suggestCursor = 0;

export function suggestUnusedMasjidName(scene, lang = 'en', currentName = '') {
  const used = new Set();
  for (const s of scene?.structures || []) {
    if (s.isPlayer && s.customName) {
      used.add(s.customName.trim().toLowerCase());
    }
  }
  const curLower = String(currentName || '').trim().toLowerCase();
  const list = SUGGESTED_MASJID_NAMES;
  const candidates = [];
  for (let i = 0; i < list.length; i++) {
    const entry = list[(suggestCursor + i) % list.length];
    const label = lang === 'bn' ? entry.bn : entry.en;
    const low = label.toLowerCase();
    if (low === curLower) continue;
    if (!used.has(low) && !used.has(entry.en.toLowerCase()) && !used.has(entry.bn.toLowerCase())) {
      candidates.push(label);
    }
  }
  suggestCursor = (suggestCursor + 1) % list.length;
  if (candidates.length > 0) {
    return candidates[0];
  }
  const fallback = list[suggestCursor % list.length];
  return lang === 'bn' ? fallback.bn : fallback.en;
}

export function setMasjidHadiyaTier(building, tier) {
  if (!building || !isPrayerSpaceId(building.defId || building.spriteKey)) return null;
  building.hadiyaTier =
    tier === HADIYA_TIERS.GENEROUS ? HADIYA_TIERS.GENEROUS : HADIYA_TIERS.MODEST;
  return building.hadiyaTier;
}

function deductUpgradeCost(simState, amount, { allowAmanah = false, preferAmanah = false } = {}) {
  const need = Math.round((Number(amount) || 0) * 100) / 100;
  if (need <= 0 || simState.unlimitedFunds) {
    return { ok: true, paidFromAmanah: 0, paidFromWaqf: 0 };
  }
  const availAmanah = allowAmanah ? Math.max(0, Math.round((simState.amanahPool || 0) * 100) / 100) : 0;
  const availWaqf = Math.max(0, Math.round((simState.funds || 0) * 100) / 100);
  if (availAmanah + availWaqf + 1e-6 < need) {
    return { ok: false, needed: need };
  }
  let rem = need;
  let paidFromAmanah = 0;
  let paidFromWaqf = 0;
  if (allowAmanah && preferAmanah && availAmanah > 0) {
    paidFromAmanah = Math.round(Math.min(availAmanah, rem) * 100) / 100;
    simState.amanahPool = Math.round(Math.max(0, (simState.amanahPool || 0) - paidFromAmanah) * 100) / 100;
    rem = Math.round(Math.max(0, rem - paidFromAmanah) * 100) / 100;
  }
  if (rem > 0 && availWaqf > 0) {
    paidFromWaqf = Math.round(Math.min(availWaqf, rem) * 100) / 100;
    simState.funds = Math.round(((simState.funds || 0) - paidFromWaqf) * 100) / 100;
    rem = Math.round(Math.max(0, rem - paidFromWaqf) * 100) / 100;
  }
  if (rem > 0 && allowAmanah && !preferAmanah && availAmanah > 0) {
    const extra = Math.round(Math.min(availAmanah, rem) * 100) / 100;
    paidFromAmanah = Math.round((paidFromAmanah + extra) * 100) / 100;
    simState.amanahPool = Math.round(Math.max(0, (simState.amanahPool || 0) - extra) * 100) / 100;
  }
  if (typeof simState.minWaqfReached === 'number') {
    simState.minWaqfReached = Math.min(simState.minWaqfReached, simState.funds);
  }
  return { ok: true, paidFromAmanah, paidFromWaqf };
}

/**
 * Purchase or start a Community Sadaqah Drive for a building modular upgrade.
 * Modes:
 *  - 'waqf_100': Immediate installation (100% Waqf, or Amanah+Waqf if useAmanah=true on eligible Masjid/Khidmah)
 *  - 'split_50_50': 50% upfront Waqf + 50% Post-Salah Notice & Upgrade Sadaqah Box drive
 *  - 'drive_100': 0% upfront + 100% Community Sadaqah Drive
 */
export function purchaseUpgrade(
  building,
  upgradeId,
  simState,
  {
    bankFrozen = false,
    mode = UPGRADE_FUNDING_MODES.WAQF_100,
    useAmanah = false,
    scene = null,
    clockState = null,
  } = {}
) {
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

  const splitEligible = isKhidmahUpgradeSplitEligible(def);
  const resolvedMode =
    splitEligible &&
    (mode === UPGRADE_FUNDING_MODES.SPLIT_50_50 || mode === UPGRADE_FUNDING_MODES.DRIVE_100)
      ? mode
      : UPGRADE_FUNDING_MODES.WAQF_100;

  if (resolvedMode !== UPGRADE_FUNDING_MODES.WAQF_100 && building.activeUpgradeDrive) {
    return { ok: false, reason: 'drive_already_active' };
  }
  if (building.activeUpgradeDrive && building.activeUpgradeDrive.upgradeId === upgrade.id) {
    return { ok: false, reason: 'drive_already_active' };
  }

  const cost = upgrade.cost || 0;
  // Commercial Waqf upgrades are strictly blocked from Amanah Pool
  const canUseAmanah = splitEligible && Boolean(useAmanah);

  if (resolvedMode === UPGRADE_FUNDING_MODES.WAQF_100) {
    const pay = deductUpgradeCost(simState, cost, {
      allowAmanah: canUseAmanah,
      preferAmanah: canUseAmanah,
    });
    if (!pay.ok) {
      return { ok: false, reason: 'insufficient_funds', needed: cost };
    }
    if (!Array.isArray(building.upgradesPurchased)) {
      building.upgradesPurchased = [];
    }
    building.upgradesPurchased.push(upgrade.id);
    if (def.id === 'grand_masjid' && clockState?.month === RAMADAN_MONTH) {
      simState.completedGrandMasjidUpgradeInRamadan = true;
    }
    return {
      ok: true,
      completed: true,
      mode: resolvedMode,
      upgrade,
      cost,
      upfrontPaid: cost,
      paidFromAmanah: pay.paidFromAmanah,
      paidFromWaqf: pay.paidFromWaqf,
    };
  }

  const upfrontCost =
    resolvedMode === UPGRADE_FUNDING_MODES.SPLIT_50_50 ? Math.floor(cost * 0.5) : 0;
  const targetAmount = Math.max(1, cost - upfrontCost);

  if (upfrontCost > 0) {
    const pay = deductUpgradeCost(simState, upfrontCost, {
      allowAmanah: canUseAmanah,
      preferAmanah: canUseAmanah,
    });
    if (!pay.ok) {
      return { ok: false, reason: 'insufficient_funds', needed: upfrontCost };
    }
  }

  // Donation Fatigue (Masjid Adab): simultaneous active drive OR < 6 days since previous drive
  const curDay = Number(clockState?.totalDaysElapsed) || 0;
  const otherActiveDrive = Boolean(
    scene?.structures?.some(
      (s) => s.isPlayer && s.id !== building.id && Boolean(s.activeUpgradeDrive)
    )
  );
  const recentDrive =
    typeof simState.lastCommunityDriveDay === 'number' &&
    curDay - simState.lastCommunityDriveDay < DONATION_FATIGUE_COOLDOWN_DAYS;
  let triggeredFatigue = false;
  if (otherActiveDrive || recentDrive) {
    simState.donationFatigueDays = Math.max(
      Number(simState.donationFatigueDays) || 0,
      DONATION_FATIGUE_DURATION_DAYS
    );
    triggeredFatigue = true;
  }
  simState.lastCommunityDriveDay = curDay;

  if (simState.buildFastActive) {
    if (!Array.isArray(building.upgradesPurchased)) {
      building.upgradesPurchased = [];
    }
    building.upgradesPurchased.push(upgrade.id);
    if (resolvedMode === UPGRADE_FUNDING_MODES.DRIVE_100 && isPrayerSpaceId(def.id)) {
      simState.completedFullDriveUpgrade = true;
    }
    if (def.id === 'grand_masjid' && clockState?.month === RAMADAN_MONTH) {
      simState.completedGrandMasjidUpgradeInRamadan = true;
    }
    return {
      ok: true,
      completed: true,
      mode: resolvedMode,
      upgrade,
      cost,
      upfrontPaid: upfrontCost,
      triggeredFatigue,
    };
  }

  building.activeUpgradeDrive = {
    upgradeId: upgrade.id,
    mode: resolvedMode,
    totalCost: cost,
    upfrontPaid: upfrontCost,
    targetAmount,
    collectedAmount: 0,
    startedDay: curDay,
    toppedOff: false,
  };

  return {
    ok: true,
    completed: false,
    mode: resolvedMode,
    upgrade,
    cost,
    upfrontPaid: upfrontCost,
    targetAmount,
    triggeredFatigue,
  };
}

export function topOffUpgradeDrive(
  building,
  simState,
  { bankFrozen = false, clockState = null } = {}
) {
  if (!building || !building.isPlayer || !building.activeUpgradeDrive || !simState) {
    return { ok: false, reason: 'no_active_drive' };
  }
  if (bankFrozen) {
    return { ok: false, reason: 'bank_frozen' };
  }
  const def = getBuildingDef(building.defId || building.spriteKey);
  if (!def) return { ok: false, reason: 'unknown_building' };

  const drive = building.activeUpgradeDrive;
  const remaining = Math.max(
    0,
    Math.round(((drive.targetAmount || 0) - (drive.collectedAmount || 0)) * 100) / 100
  );
  const canUseAmanah = isKhidmahUpgradeSplitEligible(def);
  const pay = deductUpgradeCost(simState, remaining, {
    allowAmanah: canUseAmanah,
    preferAmanah: canUseAmanah,
  });
  if (!pay.ok) {
    return { ok: false, reason: 'insufficient_funds', needed: remaining };
  }

  if (!Array.isArray(building.upgradesPurchased)) {
    building.upgradesPurchased = [];
  }
  if (!building.upgradesPurchased.includes(drive.upgradeId)) {
    building.upgradesPurchased.push(drive.upgradeId);
  }
  if (def.id === 'grand_masjid' && clockState?.month === RAMADAN_MONTH) {
    simState.completedGrandMasjidUpgradeInRamadan = true;
  }
  const upgrade = (def.upgrades || []).find((u) => u.id === drive.upgradeId) || null;
  building.activeUpgradeDrive = null;

  return {
    ok: true,
    upgrade,
    paid: remaining,
    paidFromAmanah: pay.paidFromAmanah,
    paidFromWaqf: pay.paidFromWaqf,
  };
}

/**
 * Compute partial material salvage (35%) when demolishing a permanent non-leased structure.
 */
export function computeDemolishSalvage(building) {
  if (
    !building ||
    !building.isPlayer ||
    building.isTemporaryEvent ||
    isPermanentWaqfBuilding(building) ||
    isLeasedPrayerSpaceId(building.defId || building.spriteKey) ||
    building.placementMode === PLACEMENT_MODES.LEASE_STOREFRONT
  ) {
    return 0;
  }
  return Math.round((building.upfrontPaid || 0) * 0.35);
}
