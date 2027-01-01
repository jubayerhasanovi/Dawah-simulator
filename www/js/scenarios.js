/**
 * Scenario catalog loader, deterministic pre-built city map builder,
 * progressive unlock engine, and Victory/Failure outcome evaluator.
 */

import {
  ALLOW_DEV_UNLOCK_ALL,
  CITY_2X2_SPRITE_KEYS,
  CITY_3X3_SPRITE_KEYS,
  DISTRICT_TYPES,
  FACING_DIRECTIONS,
  FRAME_INDEX,
  isNatureLandscapeEntity,
  PLAYER_SPRITE_KEYS,
} from './config.js';
import { getSpriteAllowedSurfaces } from './assets.js';
import { computeAutoFacing, getBuildingDef, isLeasableStorefrontKey, placeBuilding } from './placement.js';

const CITY_2X2_SET = new Set(CITY_2X2_SPRITE_KEYS);
const CITY_3X3_SET = new Set(CITY_3X3_SPRITE_KEYS);

export const TUTORIAL_SCENARIO_ID = 'tutorial_0';
export const TUTORIAL_STEWARDSHIP_SCENARIO_ID = 'tutorial_0_5';
export const TUTORIAL_SCENARIO_IDS = Object.freeze([
  TUTORIAL_SCENARIO_ID,
  TUTORIAL_STEWARDSHIP_SCENARIO_ID,
]);

export const CAMPAIGN_SCENARIO_IDS = Object.freeze([
  's1',
  's2',
  's3',
  's4',
  's5',
  's6',
  's7',
  's8',
  's9',
  's10',
  's11',
  's12',
  's13',
]);

let sessionDevUnlockActive = false;
let sessionNoLimitActive = false;
let sessionBuildFastActive = false;

export function isDevUnlockActive() {
  return sessionDevUnlockActive;
}

export function setDevUnlockActive(active) {
  sessionDevUnlockActive = Boolean(active);
  if (!sessionDevUnlockActive) {
    sessionNoLimitActive = false;
  }
  return sessionDevUnlockActive;
}

export function isNoLimitActive() {
  return sessionNoLimitActive;
}

export function setNoLimitActive(active) {
  sessionNoLimitActive = Boolean(active);
  if (sessionNoLimitActive) {
    sessionDevUnlockActive = true;
  }
  return sessionNoLimitActive;
}

export function isBuildFastActive() {
  return sessionBuildFastActive;
}

export function setBuildFastActive(active) {
  sessionBuildFastActive = Boolean(active);
  return sessionBuildFastActive;
}

export function isEndlessNoLimit(scenarioDef) {
  if (!sessionNoLimitActive || !scenarioDef) return false;
  return Boolean(
    scenarioDef.id === 'endless' ||
      (scenarioDef.isEndless && !scenarioDef.isCustom)
  );
}

let scenariosList = [];
const scenariosById = new Map();
const customScenariosById = new Map();

const CODE_TO_DISTRICT = Object.freeze({
  c: 'commercial_hub',
  l: 'low_income_residential',
  u: 'university_quarter',
  q: 'quiet_suburbs',
  h: 'high_skepticism',
});

export function registerCustomScenario(sc) {
  if (!sc || !sc.id) return null;
  customScenariosById.set(sc.id, sc);
  return sc;
}

export function registerCustomScenarios(list) {
  customScenariosById.clear();
  for (const sc of Array.isArray(list) ? list : []) {
    if (sc && sc.id) customScenariosById.set(sc.id, sc);
  }
  return getAllCustomScenarios();
}

export function removeRegisteredCustomScenario(id) {
  customScenariosById.delete(id);
}

export function getCustomScenarioDef(id) {
  return customScenariosById.get(id) || null;
}

export function getAllCustomScenarios() {
  return Array.from(customScenariosById.values());
}

export function getScenarioTitle(sc, lang = 'en', translateFn = null) {
  if (!sc) return '';
  if (sc.title && typeof sc.title === 'object') {
    if (lang === 'bn') return sc.title.bn || sc.title.en || sc.id;
    return sc.title.en || sc.title.bn || sc.id;
  }
  if (typeof sc.title === 'string' && sc.title) return sc.title;
  if (sc.titleKey && typeof translateFn === 'function') return translateFn(sc.titleKey);
  return sc.titleKey || sc.id;
}

export function getScenarioBrief(sc, lang = 'en', translateFn = null) {
  if (!sc) return '';
  if (sc.brief && typeof sc.brief === 'object') {
    if (lang === 'bn') return sc.brief.bn || sc.brief.en || '';
    return sc.brief.en || sc.brief.bn || '';
  }
  if (typeof sc.brief === 'string' && sc.brief) return sc.brief;
  if (sc.briefKey && typeof translateFn === 'function') return translateFn(sc.briefKey);
  return sc.briefKey || '';
}

export function setScenariosData(data) {
  const list = Array.isArray(data) ? data : data?.scenarios;
  if (!Array.isArray(list) || list.length < 15) {
    throw new Error(`Invalid scenarios data: expected 15 scenarios, got ${list ? list.length : 0}`);
  }

  scenariosById.clear();
  const validDistricts = new Set(DISTRICT_TYPES);
  const validPlayerIds = new Set(PLAYER_SPRITE_KEYS);

  for (const sc of list) {
    if (!sc || !sc.id || !sc.size || !sc.map) {
      throw new Error(`Invalid scenario entry: ${sc?.id}`);
    }
    if (!validDistricts.has(sc.map.defaultDistrict)) {
      throw new Error(`Invalid defaultDistrict "${sc.map.defaultDistrict}" in scenario "${sc.id}"`);
    }
    for (const id of sc.initialUnlockedBuildings || []) {
      if (!validPlayerIds.has(id)) {
        throw new Error(`Unknown building ID "${id}" in scenario "${sc.id}"`);
      }
    }
    for (const m of sc.progressiveUnlocks || []) {
      for (const id of m.unlock || []) {
        if (!validPlayerIds.has(id)) {
          throw new Error(`Unknown progressive unlock ID "${id}" in scenario "${sc.id}"`);
        }
      }
    }
    for (const pb of sc.initialPlayerBuildings || []) {
      if (!validPlayerIds.has(pb.id)) {
        throw new Error(`Unknown initialPlayerBuilding ID "${pb.id}" in scenario "${sc.id}"`);
      }
    }
    scenariosById.set(sc.id, sc);
  }

  for (const reqId of [TUTORIAL_SCENARIO_ID, ...CAMPAIGN_SCENARIO_IDS, 'endless']) {
    if (!scenariosById.has(reqId)) {
      throw new Error(`Missing required scenario "${reqId}"`);
    }
  }

  scenariosList = list.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return scenariosList;
}

export async function loadScenariosData(url = './data/scenarios.json') {
  if (scenariosList.length >= 15) {
    return scenariosList;
  }
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Failed to fetch scenarios (${res.status}): ${url}`);
  }
  const data = await res.json();
  return setScenariosData(data);
}

export function getAllScenarios() {
  return scenariosList.slice();
}

export function getCampaignScenarios() {
  return scenariosList.filter((s) => !s.isEndless);
}

export function getScenarioDef(id) {
  return scenariosById.get(id) || customScenariosById.get(id) || null;
}

export function getNextScenarioId(currentId) {
  const idx = scenariosList.findIndex((s) => s.id === currentId);
  if (idx === -1 || idx + 1 >= scenariosList.length) return null;
  return scenariosList[idx + 1].id;
}

export const FINAL_CAMPAIGN_SCENARIO_ID = 's13';

export function isEndlessUnlocked(progression) {
  if (sessionDevUnlockActive) return true;
  if (ALLOW_DEV_UNLOCK_ALL && progression?.devUnlockAll === true) return true;
  const done = Array.isArray(progression?.completedScenarios)
    ? progression.completedScenarios
    : [];
  return done.includes(FINAL_CAMPAIGN_SCENARIO_ID);
}

export function getScenarioUnlockPrevNumber(scenarioId) {
  if (scenarioId === 'endless') {
    return CAMPAIGN_SCENARIO_IDS.length;
  }
  const idx = CAMPAIGN_SCENARIO_IDS.indexOf(scenarioId);
  return idx > 0 ? idx : 0;
}

export function isScenarioUnlocked(scenarioId, progression) {
  if (customScenariosById.has(scenarioId)) return true;
  if (sessionDevUnlockActive && scenariosById.has(scenarioId)) return true;
  if (scenarioId === 'endless') {
    return isEndlessUnlocked(progression);
  }
  if (
    scenarioId === TUTORIAL_SCENARIO_ID ||
    scenarioId === TUTORIAL_STEWARDSHIP_SCENARIO_ID ||
    scenariosById.get(scenarioId)?.isTutorial ||
    scenarioId === 's1'
  ) {
    return Boolean(scenariosById.has(scenarioId));
  }
  const idx = CAMPAIGN_SCENARIO_IDS.indexOf(scenarioId);
  if (idx > 0) {
    if (ALLOW_DEV_UNLOCK_ALL && progression?.devUnlockAll === true) return true;
    const done = new Set(
      Array.isArray(progression?.completedScenarios) ? progression.completedScenarios : []
    );
    const prevId = CAMPAIGN_SCENARIO_IDS[idx - 1];
    return done.has(prevId) || done.has(scenarioId);
  }
  return Boolean(scenariosById.has(scenarioId));
}

function resolveZoneDistrict(zones, gx, gy, fallback) {
  if (Array.isArray(zones)) {
    for (const z of zones) {
      if (gx >= z.x1 && gx <= z.x2 && gy >= z.y1 && gy <= z.y2) {
        return z.district;
      }
    }
  }
  return fallback;
}

/**
 * Deterministically construct the scene grid & pre-built structures from a scenario blueprint.
 */
export function buildScenarioScene(scenarioId) {
  const sc = getScenarioDef(scenarioId);
  if (!sc) {
    throw new Error(`Unknown scenario "${scenarioId}"`);
  }

  const size = sc.size;
  const map = sc.map;
  const grid = Array.from({ length: size }, (_, gy) =>
    Array.from({ length: size }, (__, gx) => {
      const dCode = map.districtGrid?.[gy]?.[gx];
      const dist =
        (dCode && CODE_TO_DISTRICT[dCode]) ||
        resolveZoneDistrict(map.districtZones, gx, gy, map.defaultDistrict);
      return {
        gx,
        gy,
        terrain: 'empty_land',
        isBridge: false,
        bridgeOver: null,
        district: dist,
        slotType: null,
        leasable: false,
        leasedBy: null,
        occupiedBy: null,
      };
    })
  );

  // Explicit multi-tile reservation grid so 1x1 buildings/gardens NEVER collide with 2x2/3x3 footprints
  const occupiedGrid = Array.from({ length: size }, () => new Uint8Array(size));

  const inBounds = (x, y) => x >= 0 && y >= 0 && x < size && y < size;

  // 1a. Coastal sea tiles
  for (const [sx, sy] of map.seas || []) {
    if (inBounds(sx, sy)) {
      grid[sy][sx].terrain = 'sea';
    }
  }

  // 1b. Water canals
  for (const [cx, cy] of map.canals || []) {
    if (inBounds(cx, cy)) {
      grid[cy][cx].terrain = 'water';
    }
  }

  // 2. Roads (bridges over canal or sea tiles cleanly)
  for (const [rx, ry] of map.roads || []) {
    if (inBounds(rx, ry)) {
      const prior = grid[ry][rx].terrain;
      if (prior === 'water' || prior === 'sea') {
        grid[ry][rx].isBridge = true;
        grid[ry][rx].bridgeOver = prior;
      }
      grid[ry][rx].terrain = 'road';
    }
  }

  // 3. Sidewalks & plazas
  for (const sw of map.sidewalks || []) {
    if (!inBounds(sw.gx, sw.gy)) continue;
    const t = grid[sw.gy][sw.gx];
    if (t.terrain === 'empty_land') {
      t.terrain = sw.type === 'plaza' ? 'plaza' : 'sidewalk';
    }
  }

  const structures = [];

  // 4. Vacant / Waqf lot clusters (1x1, 2x2, 3x3)
  for (const cl of map.vacantClusters || []) {
    const cSize = cl.size || 1;
    for (let dy = 0; dy < cSize; dy++) {
      for (let dx = 0; dx < cSize; dx++) {
        const vx = cl.gx + dx;
        const vy = cl.gy + dy;
        if (!inBounds(vx, vy)) continue;
        const tile = grid[vy][vx];
        if (tile.terrain === 'road' || tile.terrain === 'water' || tile.terrain === 'sea' || tile.occupiedBy || occupiedGrid[vy][vx]) continue;
        tile.slotType = 'vacant_lot';
        occupiedGrid[vy][vx] = 1;
        const lotItem = {
          id: `lot_${vx}_${vy}`,
          gx: vx,
          gy: vy,
          size: 1,
          spriteKey: 'vacant_lot',
          facing: FACING_DIRECTIONS.SW,
          leasable: false,
          leasedBy: null,
          isPlayer: false,
          frameIndex: null,
        };
        tile.occupiedBy = lotItem;
        structures.push(lotItem);
      }
    }
  }

  // 4b. Dedicated Empty Rent Lots (`empty_rent_lot` — prepared 1x1/NxN roadside buildable/leasable pads)
  for (const erl of map.emptyRentLots || []) {
    const ex = Array.isArray(erl) ? erl[0] : erl?.gx;
    const ey = Array.isArray(erl) ? erl[1] : erl?.gy;
    const eSize = Array.isArray(erl) ? (erl[2] || 1) : (erl?.size || 1);
    for (let dy = 0; dy < eSize; dy++) {
      for (let dx = 0; dx < eSize; dx++) {
        const tx = ex + dx;
        const ty = ey + dy;
        if (!inBounds(tx, ty)) continue;
        const tile = grid[ty][tx];
        if (tile.terrain === 'road' || tile.terrain === 'water' || tile.terrain === 'sea' || tile.occupiedBy || occupiedGrid[ty][tx]) {
          continue;
        }
        tile.slotType = 'empty_rent_lot';
        occupiedGrid[ty][tx] = 1;
      }
    }
  }

  // 5. Optional urban city_dev_lot plots (background city organic growth, separate from player vacant_lot)
  for (const dl of map.cityDevLots || []) {
    const dx = Array.isArray(dl) ? dl[0] : dl?.gx;
    const dy = Array.isArray(dl) ? dl[1] : dl?.gy;
    if (!inBounds(dx, dy)) continue;
    const tile = grid[dy][dx];
    if (
      tile.terrain === 'road' ||
      tile.terrain === 'water' ||
      tile.terrain === 'sea' ||
      tile.slotType === 'vacant_lot' ||
      tile.slotType === 'empty_rent_lot' ||
      tile.occupiedBy
    ) {
      continue;
    }
    tile.slotType = 'city_dev_lot';
  }

  const tempSceneForFacing = { width: size, height: size, tiles: grid };

  // 6. Pre-built city & nature structures (1x1, 2x2, and 3x3 landmarks), leasable storefronts & constructing sites
  let citySeq = 1;
  for (const cs of map.cityStructures || []) {
    const cSize =
      cs.size ||
      (CITY_3X3_SET.has(cs.spriteKey) ? 3 : CITY_2X2_SET.has(cs.spriteKey) ? 2 : 1);
    if (!inBounds(cs.gx, cs.gy) || !inBounds(cs.gx + cSize - 1, cs.gy + cSize - 1)) continue;

    const allowedSurfaces = getSpriteAllowedSurfaces(cs.spriteKey);
    let blocked = false;
    for (let dy = 0; dy < cSize && !blocked; dy++) {
      for (let dx = 0; dx < cSize; dx++) {
        const tx = cs.gx + dx;
        const ty = cs.gy + dy;
        const t = grid[ty][tx];
        if (
          t.terrain === 'road' ||
          t.occupiedBy ||
          occupiedGrid[ty][tx] ||
          t.slotType === 'vacant_lot' ||
          t.slotType === 'empty_rent_lot'
        ) {
          blocked = true;
          break;
        }
        if (allowedSurfaces) {
          if (!allowedSurfaces.includes(t.terrain)) {
            blocked = true;
            break;
          }
        } else if (t.terrain === 'water' || t.terrain === 'sea') {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) continue;

    const cDays = Number(cs.constructionDaysLeft ?? cs.constructionDaysRemaining ?? 0);
    const isConstructing = cDays > 0;
    const canLease =
      cSize === 1 &&
      !isConstructing &&
      Boolean(cs.leasable) &&
      isLeasableStorefrontKey(cs.spriteKey);

    const facing =
      cs.facing === FACING_DIRECTIONS.SE || cs.facing === FACING_DIRECTIONS.SW
        ? cs.facing
        : computeAutoFacing(tempSceneForFacing, cs.gx, cs.gy, cSize);

    const item = {
      id: `city_${cs.spriteKey}_${citySeq++}`,
      gx: cs.gx,
      gy: cs.gy,
      size: cSize,
      spriteKey: cs.spriteKey,
      facing,
      leasable: canLease,
      leasedBy: null,
      isPlayer: false,
      isConstructing,
      isConstructed: !isConstructing,
      constructionDaysTotal: isConstructing ? cDays : 0,
      constructionDaysLeft: isConstructing ? cDays : 0,
      constructionDaysRemaining: isConstructing ? cDays : 0,
      frameIndex: isConstructing ? FRAME_INDEX.CONSTRUCTION : null,
    };

    for (let dy = 0; dy < cSize; dy++) {
      for (let dx = 0; dx < cSize; dx++) {
        const t = grid[cs.gy + dy][cs.gx + dx];
        occupiedGrid[cs.gy + dy][cs.gx + dx] = 1;
        t.occupiedBy = item;
        if (canLease) {
          t.leasable = true;
        }
      }
    }
    structures.push(item);
  }

  // Defensive post-layout cleanup for built-in scenarios: remove isolated 1x1 orphan road/water tiles
  // (Skipped for custom/editor scenarios so single-tile Road, Canal, and Auto-Bridge clicks stay intact)
  if (!sc.isCustom) {
    const isRoadCell = (x, y) => inBounds(x, y) && grid[y][x].terrain === 'road';
    const isWaterCell = (x, y) =>
      inBounds(x, y) &&
      (grid[y][x].terrain === 'water' || grid[y][x].terrain === 'sea' || grid[y][x].isBridge);
    const touchesPukur = (x, y) => {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (inBounds(x + dx, y + dy) && grid[y + dy][x + dx].occupiedBy?.spriteKey === 'bd_pukur_ghat') {
          return true;
        }
      }
      return false;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const tile = grid[y][x];
        if (tile.terrain === 'road') {
          const rNbrs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => isRoadCell(x + dx, y + dy)).length;
          if (rNbrs === 0) {
            tile.terrain = tile.isBridge ? 'water' : 'empty_land';
            tile.isBridge = false;
          }
        }
        if (tile.terrain === 'water') {
          const wNbrs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => isWaterCell(x + dx, y + dy)).length;
          if (wNbrs === 0 && !touchesPukur(x, y)) {
            tile.terrain = 'empty_land';
          }
        }
      }
    }
  }

  // Keep District Zone tags strictly for civic/community/waqf/city buildings & buildable lots:
  // omit district zones on open sea/canal water, nature/landscape items, and unbuilt outer nature border strips.
  const hasNearbyUrbanFeature = (cx, cy) => {
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (!inBounds(cx + ox, cy + oy)) continue;
        const nt = grid[cy + oy][cx + ox];
        if (nt.terrain === 'road' || nt.terrain === 'plaza' || nt.terrain === 'sidewalk') {
          return true;
        }
        if (
          nt.slotType === 'vacant_lot' ||
          nt.slotType === 'city_dev_lot' ||
          nt.slotType === 'empty_rent_lot'
        ) {
          return true;
        }
        if (nt.occupiedBy && !isNatureLandscapeEntity(nt.occupiedBy)) {
          return true;
        }
      }
    }
    return false;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tile = grid[y][x];
      if (!tile.isBridge && (tile.terrain === 'sea' || tile.terrain === 'water')) {
        tile.district = null;
        continue;
      }
      if (tile.occupiedBy && isNatureLandscapeEntity(tile.occupiedBy)) {
        tile.district = null;
        continue;
      }
      if (
        !sc.isCustom &&
        tile.terrain === 'empty_land' &&
        !tile.occupiedBy &&
        !tile.slotType &&
        (x <= 1 || y <= 1 || x >= size - 2 || y >= size - 2) &&
        !hasNearbyUrbanFeature(x, y)
      ) {
        tile.district = null;
      }
    }
  }

  return {
    scenarioId: sc.id,
    width: size,
    height: size,
    tiles: grid,
    structures,
    cityDevTimerDays: 0,
    cityDevSeq: 0,
    defaultFrameIndex: FRAME_INDEX.DAY,
    isNight: false,
    isBusyNight: false,
    showGridLines: false,
    showDistrictOverlay: false,
    inBuildMode: false,
    validPlacementTiles: new Set(),
    hoveredTile: null,
    selectedStructure: null,
    placementPreview: null,
  };
}

/**
 * Spawn pre-existing active player facilities defined by a scenario (e.g. Scenario 9 turnaround)
 * without deducting starting funds.
 */
export function applyScenarioInitialPlayerBuildings(scene, scenarioDef) {
  const placed = [];
  if (!scene || !scenarioDef || !Array.isArray(scenarioDef.initialPlayerBuildings)) {
    return placed;
  }
  for (const pb of scenarioDef.initialPlayerBuildings) {
    const def = getBuildingDef(pb.id);
    if (!def) continue;
    const res = placeBuilding(scene, def, pb.gx, pb.gy, {
      facing: pb.facing,
      id: pb.instanceId,
      deterministicInterior: true,
      customName: pb.customName || null,
    });
    if (res.ok && res.building) {
      res.building.isConstructing = false;
      res.building.isConstructed = true;
      res.building.constructionDaysLeft = 0;
      res.building.constructionDaysRemaining = 0;
      res.building.frameIndex = null;
      res.building.upfrontPaid = 0;
      placed.push(res.building);
    }
  }
  return placed;
}

/**
 * Compute Set of unlocked building IDs for a scenario & current simulation state.
 */
export function computeUnlockedBuildingIds(scenarioDef, simState) {
  if (!scenarioDef || sessionDevUnlockActive) return new Set(PLAYER_SPRITE_KEYS);

  const unlocked = new Set(scenarioDef.initialUnlockedBuildings || []);
  const pop = simState?.popularity ?? 0;
  const trust = simState?.cityTrust ?? 0;

  for (const milestone of scenarioDef.progressiveUnlocks || []) {
    if (pop >= (milestone.popularity || 0) && trust >= (milestone.trust || 0)) {
      for (const id of milestone.unlock || []) {
        unlocked.add(id);
      }
    }
  }

  if (simState?.ikhlas100Unlocked) {
    unlocked.add('grand_masjid');
  }

  return unlocked;
}

/**
 * Synchronize simState.unlockedBuildingIds and return array of newly unlocked building IDs.
 */
export function syncProgressiveUnlocks(scenarioDef, simState) {
  if (!simState) return [];
  const prev =
    simState.unlockedBuildingIds instanceof Set
      ? simState.unlockedBuildingIds
      : new Set(Array.isArray(simState.unlockedBuildingIds) ? simState.unlockedBuildingIds : []);

  const next = computeUnlockedBuildingIds(scenarioDef, simState);
  const newlyUnlocked = [];
  for (const id of next) {
    if (!prev.has(id)) {
      newlyUnlocked.push(id);
    }
  }
  simState.unlockedBuildingIds = next;
  return newlyUnlocked;
}

/**
 * Return { popularity, trust } milestone required to unlock buildingId in scenarioDef, or null if starter.
 */
export function getUnlockRequirementForBuilding(scenarioDef, buildingId) {
  if (!scenarioDef) return null;
  if ((scenarioDef.initialUnlockedBuildings || []).includes(buildingId)) {
    return null;
  }
  for (const m of scenarioDef.progressiveUnlocks || []) {
    if ((m.unlock || []).includes(buildingId)) {
      return {
        popularity: m.popularity || 0,
        trust: m.trust || 0,
      };
    }
  }
  return null;
}

/**
 * Evaluate scenario victory / failure state & separate Milestone Goals from Maintained Standards.
 */
export function evaluateScenarioOutcome(
  scenarioDef,
  scene,
  simState,
  bankState,
  { endlessContinued = false, daysElapsed = 0 } = {}
) {
  const playerBuildings = (scene?.structures || []).filter((s) => s.isPlayer);
  const activeCounts = new Map();
  let totalActiveFacilities = 0;

  for (const b of playerBuildings) {
    if (b.isConstructing || b.isPaused) continue;
    totalActiveFacilities += 1;
    const key = b.defId || b.spriteKey;
    activeCounts.set(key, (activeCounts.get(key) || 0) + 1);
  }

  const milestones = [];
  const standards = [];
  const vt = scenarioDef?.victoryTargets;
  const bankDefaulted = Boolean(bankState?.frozen || bankState?.activeLoan?.status === 'defaulted');

  if (vt) {
    if (typeof vt.popularity === 'number') {
      const cur = Math.floor(simState?.popularity || 0);
      milestones.push({
        type: 'popularity',
        current: cur,
        target: vt.popularity,
        met: cur >= vt.popularity,
      });
    }
    if (typeof vt.ikhlasMilestone === 'number') {
      const cur = Math.round((simState?.ikhlas || 0) * 10) / 10;
      const met =
        vt.ikhlasMilestone >= 100
          ? cur >= 100 || Boolean(simState?.ikhlas100Unlocked)
          : cur >= vt.ikhlasMilestone;
      milestones.push({
        type: 'reachIkhlas',
        current: cur,
        target: vt.ikhlasMilestone,
        met,
      });
    }
    if (typeof vt.trust === 'number') {
      const cur = Math.round((simState?.cityTrust || 0) * 10) / 10;
      milestones.push({
        type: 'trust',
        current: cur,
        target: vt.trust,
        met: cur >= vt.trust,
      });
    }
    if (typeof vt.minDistrictTrust === 'number') {
      const present = new Set();
      if (scene?.tiles) {
        for (let y = 0; y < scene.height; y++) {
          for (let x = 0; x < scene.width; x++) {
            const d = scene.tiles[y]?.[x]?.district;
            if (d) present.add(d);
          }
        }
      }
      const list = present.size > 0 ? Array.from(present) : DISTRICT_TYPES;
      let lowest = 100;
      for (const d of list) {
        const val = simState?.districtTrust?.[d] ?? simState?.cityTrust ?? 0;
        if (val < lowest) lowest = val;
      }
      const cur = Math.round(lowest * 10) / 10;
      milestones.push({
        type: 'minDistrictTrust',
        current: cur,
        target: vt.minDistrictTrust,
        met: cur >= vt.minDistrictTrust,
      });
    }
    if (typeof vt.oldMuslims === 'number') {
      const cur = Math.floor(simState?.oldMuslims || 0);
      milestones.push({
        type: 'oldMuslims',
        current: cur,
        target: vt.oldMuslims,
        met: cur >= vt.oldMuslims,
      });
    }
    if (typeof vt.newMuslims === 'number') {
      const cur = Math.floor(simState?.newMuslims || 0);
      milestones.push({
        type: 'newMuslims',
        current: cur,
        target: vt.newMuslims,
        met: cur >= vt.newMuslims,
      });
    }
    for (const req of vt.requiredBuildings || []) {
      const cur = activeCounts.get(req.id) || 0;
      milestones.push({
        type: 'buildingCount',
        buildingId: req.id,
        current: cur,
        target: req.count,
        met: cur >= req.count,
      });
    }
    for (const req of vt.hostedEvents || []) {
      const cur = (simState?.completedEventsByType?.[req.id] || 0) + (activeCounts.get(req.id) || 0);
      milestones.push({
        type: 'hostedEvent',
        buildingId: req.id,
        current: cur,
        target: req.count,
        met: cur >= req.count,
      });
    }
    if (vt.waqfSelfSufficient) {
      const minFac = vt.minActiveFacilitiesForWaqf || 6;
      const waqf = Math.round(simState?.rates?.dailyWaqfIncome || 0);
      const upkeep = Math.round(simState?.rates?.dailyUpkeep || 0);
      const met = totalActiveFacilities >= minFac && upkeep > 0 && waqf >= upkeep;
      milestones.push({
        type: 'waqfSelfSufficient',
        minFacilities: minFac,
        activeFacilities: totalActiveFacilities,
        dailyWaqfIncome: waqf,
        dailyUpkeep: upkeep,
        met,
      });
    }
    if (vt.zeroActiveLoanGoal) {
      const remLoan =
        bankState?.activeLoan?.status === 'active'
          ? bankState.activeLoan.remainingPrincipal || 0
          : 0;
      milestones.push({
        type: 'zeroActiveLoan',
        current: remLoan,
        target: 0,
        met: remLoan <= 0,
      });
    }

    // Maintained Standards (ongoing conditions separated from Milestone Goals)
    const ms = vt.maintainedStandards || {};
    const stdIkhlas = ms.ikhlas ?? vt.ikhlas;
    if (typeof stdIkhlas === 'number') {
      const cur = Math.round((simState?.ikhlas || 0) * 10) / 10;
      standards.push({
        type: 'maintainIkhlas',
        current: cur,
        target: stdIkhlas,
        met: cur >= stdIkhlas,
      });
    }
    if (ms.zeroActiveLoan || vt.zeroActiveLoan) {
      const remLoan =
        bankState?.activeLoan?.status === 'active'
          ? bankState.activeLoan.remainingPrincipal || 0
          : 0;
      standards.push({
        type: 'zeroActiveLoan',
        current: remLoan,
        target: 0,
        met: remLoan <= 0,
      });
    }
    if (ms.noBankDefault || vt.noBankDefault) {
      standards.push({
        type: 'noBankDefault',
        met: !bankDefaulted,
      });
    }
    if (typeof ms.timeLimitDays === 'number' && ms.timeLimitDays > 0) {
      const curDays = Math.floor(daysElapsed || 0);
      standards.push({
        type: 'timeLimit',
        current: curDays,
        target: ms.timeLimitDays,
        met: daysElapsed <= ms.timeLimitDays,
      });
    }
  }

  const goals = [...milestones, ...standards];

  // Fail conditions take top priority
  if (bankDefaulted) {
    return {
      status: 'failed',
      reason: 'insolvency',
      milestones,
      standards,
      goals,
    };
  }

  if ((simState?.cityTrust ?? 100) <= 0) {
    return {
      status: 'failed',
      reason: 'trust_collapsed',
      milestones,
      standards,
      goals,
    };
  }

  if (!scenarioDef?.isEndless && !endlessContinued && goals.length > 0 && goals.every((g) => g.met)) {
    return {
      status: 'victory',
      reason: 'goals_met',
      milestones,
      standards,
      goals,
    };
  }

  const timeLimit = vt?.maintainedStandards?.timeLimitDays;
  if (
    !scenarioDef?.isEndless &&
    !endlessContinued &&
    typeof timeLimit === 'number' &&
    timeLimit > 0 &&
    daysElapsed > timeLimit
  ) {
    return {
      status: 'failed',
      reason: 'time_expired',
      milestones,
      standards,
      goals,
    };
  }

  return {
    status: 'ongoing',
    reason: null,
    milestones,
    standards,
    goals,
  };
}
