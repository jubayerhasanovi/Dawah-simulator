/**
 * Local persistence & progression storage for Islamic Community & Dawah Tycoon.
 * Handles:
 *  - Active city auto-save (at every Morning/Night transition) and manual save/load
 *  - Completed campaign scenario tracking & Endless Sandbox unlock flag
 *  - Language ('en'/'bn'), Control Mode ('auto'/'touch'/'mouse'), Difficulty ('guided'/'classic'),
 *    and display toggles (grid lines, district overlay)
 */

import {
  CONTROL_MODES,
  DEFAULT_CONTROL_MODE,
  DEFAULT_DIFFICULTY,
  DEFAULT_LANGUAGE,
  DEFAULT_RESOLUTION_MODE,
  detectDefaultGraphicsQuality,
  DIFFICULTY_MODES,
  FULL_DAY_DURATION_SEC,
  LANGUAGES,
  normalizeGraphicsQuality,
  RESOLUTION_MODES,
  STORAGE_KEY_PREFIX,
} from './config.js';
import {
  CAMPAIGN_SCENARIO_IDS,
  TUTORIAL_SCENARIO_ID,
  TUTORIAL_STEWARDSHIP_SCENARIO_ID,
  isEndlessUnlocked,
} from './scenarios.js';
import { isValidAchievementId } from './achievements.js';
import { createDefaultSampleCustomScenarios } from './scenario_io.js';

export const ACTIVE_SAVE_KEY = `${STORAGE_KEY_PREFIX}active_save`;
export const PROGRESSION_KEY = `${STORAGE_KEY_PREFIX}progression`;
export const SETTINGS_KEY = `${STORAGE_KEY_PREFIX}settings`;
export const LANG_STORAGE_KEY = `${STORAGE_KEY_PREFIX}language`;
export const CUSTOM_SCENARIOS_KEY = `${STORAGE_KEY_PREFIX}custom_scenarios`;

const SAVE_SCHEMA_VERSION = 1;

function getStorageBackend(backend) {
  if (backend && typeof backend.getItem === 'function') {
    return backend;
  }
  if (typeof localStorage !== 'undefined') {
    return localStorage;
  }
  return null;
}

function readJson(key, backend) {
  const store = getStorageBackend(backend);
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJson(key, value, backend) {
  const store = getStorageBackend(backend);
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeKey(key, backend) {
  const store = getStorageBackend(backend);
  if (!store) return false;
  try {
    store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Settings Persistence
// ---------------------------------------------------------------------------

export function getDefaultSettings() {
  return {
    version: SAVE_SCHEMA_VERSION,
    language: DEFAULT_LANGUAGE,
    controlMode: DEFAULT_CONTROL_MODE,
    difficulty: DEFAULT_DIFFICULTY,
    resolutionMode: DEFAULT_RESOLUTION_MODE,
    graphicsQuality: detectDefaultGraphicsQuality(),
    hapticsEnabled: true,
    showGridLines: false,
    showDistrictOverlay: false,
    sfxEnabled: true,
    sfxVolume: 70,
    rainAmbientEnabled: true,
    weatherVisualsEnabled: true,
  };
}

export function loadSettings(backend = null) {
  const defaults = getDefaultSettings();
  const parsed = readJson(SETTINGS_KEY, backend);
  const store = getStorageBackend(backend);
  let langFromKey = null;
  if (store) {
    try {
      langFromKey = store.getItem(LANG_STORAGE_KEY);
    } catch {
      langFromKey = null;
    }
  }

  const rawLang = parsed?.language || langFromKey;
  const language = rawLang === LANGUAGES.BN ? LANGUAGES.BN : DEFAULT_LANGUAGE;

  const rawCtrl = parsed?.controlMode;
  const controlMode =
    rawCtrl === CONTROL_MODES.TOUCH || rawCtrl === CONTROL_MODES.MOUSE
      ? rawCtrl
      : DEFAULT_CONTROL_MODE;

  const rawDiff = parsed?.difficulty;
  const difficulty =
    rawDiff === DIFFICULTY_MODES.HARD
      ? DIFFICULTY_MODES.HARD
      : rawDiff === DIFFICULTY_MODES.CLASSIC
        ? DIFFICULTY_MODES.CLASSIC
        : DEFAULT_DIFFICULTY;

  const rawRes = parsed?.resolutionMode;
  const resolutionMode =
    rawRes === RESOLUTION_MODES.RETRO
      ? RESOLUTION_MODES.RETRO
      : DEFAULT_RESOLUTION_MODE;

  const graphicsQuality =
    normalizeGraphicsQuality(parsed?.graphicsQuality) || defaults.graphicsQuality;

  const rawVol = Number(parsed?.sfxVolume);
  const sfxVolume = Number.isFinite(rawVol) ? Math.max(0, Math.min(100, Math.round(rawVol))) : 70;

  return {
    ...defaults,
    language,
    controlMode,
    difficulty,
    resolutionMode,
    graphicsQuality,
    hapticsEnabled: parsed?.hapticsEnabled !== undefined ? Boolean(parsed.hapticsEnabled) : true,
    showGridLines: Boolean(parsed?.showGridLines),
    showDistrictOverlay: Boolean(parsed?.showDistrictOverlay),
    sfxEnabled: parsed?.sfxEnabled !== undefined ? Boolean(parsed.sfxEnabled) : true,
    sfxVolume,
    rainAmbientEnabled: parsed?.rainAmbientEnabled !== undefined ? Boolean(parsed.rainAmbientEnabled) : true,
    weatherVisualsEnabled: parsed?.weatherVisualsEnabled !== undefined ? Boolean(parsed.weatherVisualsEnabled) : true,
  };
}

export function saveSettings(partial, backend = null) {
  const current = loadSettings(backend);
  const next = {
    ...current,
    ...(partial || {}),
    version: SAVE_SCHEMA_VERSION,
  };
  writeJson(SETTINGS_KEY, next, backend);
  const store = getStorageBackend(backend);
  if (store && (next.language === LANGUAGES.EN || next.language === LANGUAGES.BN)) {
    try {
      store.setItem(LANG_STORAGE_KEY, next.language);
    } catch {
      // Ignore storage error
    }
  }
  return next;
}

// ---------------------------------------------------------------------------
// Campaign Progression & Endless Unlock Persistence
// ---------------------------------------------------------------------------

export function getDefaultProgression() {
  return {
    version: SAVE_SCHEMA_VERSION,
    completedScenarios: [],
    goldSeals: [],
    achievements: [],
    endlessUnlocked: false,
    tutorialCompleted: false,
    tutorialStewardshipCompleted: false,
    firstLaunchSeen: false,
  };
}

export function loadProgression(backend = null) {
  const defaults = getDefaultProgression();
  const parsed = readJson(PROGRESSION_KEY, backend);
  if (!parsed || typeof parsed !== 'object') {
    return defaults;
  }

  const validIds = new Set(CAMPAIGN_SCENARIO_IDS);
  const completed = Array.from(
    new Set(
      (Array.isArray(parsed.completedScenarios) ? parsed.completedScenarios : []).filter((id) =>
        validIds.has(id)
      )
    )
  );
  const goldSeals = Array.from(
    new Set(
      (Array.isArray(parsed.goldSeals) ? parsed.goldSeals : []).filter((id) =>
        validIds.has(id)
      )
    )
  );
  const achievements = Array.from(
    new Set(
      (Array.isArray(parsed.achievements) ? parsed.achievements : []).filter((id) =>
        isValidAchievementId(id)
      )
    )
  );
  const next = {
    version: SAVE_SCHEMA_VERSION,
    completedScenarios: completed,
    goldSeals,
    achievements,
    endlessUnlocked: false,
    tutorialCompleted: Boolean(parsed.tutorialCompleted),
    tutorialStewardshipCompleted: Boolean(parsed.tutorialStewardshipCompleted),
    firstLaunchSeen: Boolean(parsed.firstLaunchSeen),
  };
  next.endlessUnlocked = isEndlessUnlocked(next);
  return next;
}

export function saveProgression(progression, backend = null) {
  const validIds = new Set(CAMPAIGN_SCENARIO_IDS);
  const completed = Array.from(
    new Set(
      (Array.isArray(progression?.completedScenarios) ? progression.completedScenarios : []).filter(
        (id) => validIds.has(id)
      )
    )
  );
  const goldSeals = Array.from(
    new Set(
      (Array.isArray(progression?.goldSeals) ? progression.goldSeals : []).filter(
        (id) => validIds.has(id)
      )
    )
  );
  const achievements = Array.from(
    new Set(
      (Array.isArray(progression?.achievements) ? progression.achievements : []).filter((id) =>
        isValidAchievementId(id)
      )
    )
  );
  const next = {
    version: SAVE_SCHEMA_VERSION,
    completedScenarios: completed,
    goldSeals,
    achievements,
    endlessUnlocked: false,
    tutorialCompleted: Boolean(progression?.tutorialCompleted),
    tutorialStewardshipCompleted: Boolean(progression?.tutorialStewardshipCompleted),
    firstLaunchSeen: Boolean(progression?.firstLaunchSeen),
  };
  next.endlessUnlocked = isEndlessUnlocked(next);
  writeJson(PROGRESSION_KEY, next, backend);
  return next;
}

export function unlockAchievements(ids, backend = null) {
  const list = Array.isArray(ids) ? ids : [ids];
  const prog = loadProgression(backend);
  let changed = false;
  for (const id of list) {
    if (isValidAchievementId(id) && !prog.achievements.includes(id)) {
      prog.achievements.push(id);
      changed = true;
    }
  }
  return changed ? saveProgression(prog, backend) : prog;
}

export function markScenarioCompleted(scenarioId, optionsOrBackend = null, maybeBackend = null) {
  const hasOpts =
    optionsOrBackend &&
    typeof optionsOrBackend === 'object' &&
    typeof optionsOrBackend.getItem !== 'function';
  const awardGoldSeal = hasOpts ? Boolean(optionsOrBackend.awardGoldSeal) : false;
  const backend = hasOpts ? maybeBackend : optionsOrBackend;

  const prog = loadProgression(backend);
  if (scenarioId === TUTORIAL_SCENARIO_ID) {
    prog.tutorialCompleted = true;
    prog.firstLaunchSeen = true;
  } else if (scenarioId === TUTORIAL_STEWARDSHIP_SCENARIO_ID) {
    prog.tutorialStewardshipCompleted = true;
    prog.firstLaunchSeen = true;
  } else if (CAMPAIGN_SCENARIO_IDS.includes(scenarioId)) {
    if (!prog.completedScenarios.includes(scenarioId)) {
      prog.completedScenarios.push(scenarioId);
    }
    if (awardGoldSeal && !prog.goldSeals.includes(scenarioId)) {
      prog.goldSeals.push(scenarioId);
    }
  }
  return saveProgression(prog, backend);
}

export function markTutorialCompleted(scenarioIdOrBackend = null, maybeBackend = null) {
  const isBackendArg =
    scenarioIdOrBackend &&
    typeof scenarioIdOrBackend === 'object' &&
    typeof scenarioIdOrBackend.getItem === 'function';
  const scenarioId =
    typeof scenarioIdOrBackend === 'string' ? scenarioIdOrBackend : TUTORIAL_SCENARIO_ID;
  const backend = isBackendArg ? scenarioIdOrBackend : maybeBackend;

  const prog = loadProgression(backend);
  if (scenarioId === TUTORIAL_STEWARDSHIP_SCENARIO_ID) {
    prog.tutorialStewardshipCompleted = true;
  } else {
    prog.tutorialCompleted = true;
  }
  prog.firstLaunchSeen = true;
  return saveProgression(prog, backend);
}

export function markFirstLaunchSeen(backend = null) {
  const prog = loadProgression(backend);
  prog.firstLaunchSeen = true;
  return saveProgression(prog, backend);
}

// ---------------------------------------------------------------------------
// Active Game State Serialization & Save/Load
// ---------------------------------------------------------------------------

export function serializeGameState({
  scenarioId,
  endlessContinued = false,
  clockState,
  simState,
  bankState,
  scene,
  camera = null,
}) {
  const unlockedIds =
    simState?.unlockedBuildingIds instanceof Set
      ? Array.from(simState.unlockedBuildingIds)
      : Array.isArray(simState?.unlockedBuildingIds)
        ? [...simState.unlockedBuildingIds]
        : null;

  const playerBuildings = (scene?.structures || [])
    .filter((s) => s.isPlayer)
    .map((b) => ({
      id: b.id,
      defId: b.defId || b.spriteKey,
      spriteKey: b.spriteKey,
      gx: b.gx,
      gy: b.gy,
      size: b.size || 1,
      facing: b.facing || 'sw',
      placementMode: b.placementMode,
      isConstructing: Boolean(b.isConstructing),
      isConstructed: Boolean(b.isConstructed),
      constructionDaysTotal: b.constructionDaysTotal ?? 1,
      constructionDaysLeft: b.constructionDaysLeft ?? b.constructionDaysRemaining ?? 0,
      constructionDaysRemaining: b.constructionDaysRemaining ?? b.constructionDaysLeft ?? 0,
      remainingBuildSeconds:
        typeof b.remainingBuildSeconds === 'number'
          ? b.remainingBuildSeconds
          : (b.constructionDaysLeft ?? b.constructionDaysRemaining ?? 0) * FULL_DAY_DURATION_SEC,
      isPaused: Boolean(b.isPaused),
      upgradesPurchased: Array.isArray(b.upgradesPurchased) ? [...b.upgradesPurchased] : [],
      activeUpgradeDrive: b.activeUpgradeDrive ? { ...b.activeUpgradeDrive } : null,
      interiorVariant: Number.isInteger(b.interiorVariant) ? b.interiorVariant : null,
      customName: b.customName || null,
      hadiyaTier: b.hadiyaTier || null,
      hadiyaArrears: b.hadiyaArrears ?? 0,
      unpaidHadiyaDays: b.unpaidHadiyaDays ?? 0,
      isTemporaryEvent: Boolean(b.isTemporaryEvent),
      eventDurationDays: b.eventDurationDays ?? null,
      eventDaysRemaining: b.eventDaysRemaining ?? null,
      speakerVolume: b.speakerVolume ?? null,
      upfrontPaid: b.upfrontPaid ?? 0,
      dailyCost: b.dailyCost ?? 0,
    }));

  return {
    version: SAVE_SCHEMA_VERSION,
    savedAt: Date.now(),
    scenarioId,
    endlessContinued: Boolean(endlessContinued),
    clock: clockState ? { ...clockState } : null,
    sim: simState
      ? {
          funds: simState.funds,
          waqfTreasury: simState.funds,
          amanahPool: simState.amanahPool ?? 0,
          popularity: simState.popularity,
          ikhlas: simState.ikhlas,
          ikhlas100Unlocked: Boolean(simState.ikhlas100Unlocked),
          cityTrust: simState.cityTrust,
          districtTrust: { ...(simState.districtTrust || {}) },
          oldMuslims: simState.oldMuslims,
          newMuslims: simState.newMuslims,
          _oldFrac: simState._oldFrac || 0,
          _newFrac: simState._newFrac || 0,
          targetOldMuslimBenchmark: simState.targetOldMuslimBenchmark,
          difficulty: simState.difficulty,
          difficultyLocked: Boolean(simState.difficultyLocked),
          devCheatTainted: Boolean(simState.devCheatTainted),
          buildFastActive: Boolean(simState.buildFastActive),
          donationFatigueDays: simState.donationFatigueDays ?? 0,
          lastCommunityDriveDay: simState.lastCommunityDriveDay ?? null,
          hadUnpaidHadiyaArrears: Boolean(simState.hadUnpaidHadiyaArrears),
          totalUnpaidHadiyaDaysEver: simState.totalUnpaidHadiyaDaysEver ?? 0,
          minIkhlasReached: simState.minIkhlasReached ?? simState.ikhlas,
          initialIkhlas: simState.initialIkhlas ?? simState.ikhlas,
          reachedIkhlas95: Boolean(simState.reachedIkhlas95),
          droppedBelow95After95: Boolean(simState.droppedBelow95After95),
          droppedBelowStartIkhlas: Boolean(simState.droppedBelowStartIkhlas),
          minWaqfReached: simState.minWaqfReached ?? simState.funds,
          buildingsPlacedCount: simState.buildingsPlacedCount ?? 0,
          clearedNatureTile: Boolean(simState.clearedNatureTile),
          completedStormWithoutTrustLoss: Boolean(simState.completedStormWithoutTrustLoss),
          activeStormStartTrust: simState.activeStormStartTrust ?? null,
          activeStormLostTrust: Boolean(simState.activeStormLostTrust),
          completedFullDriveUpgrade: Boolean(simState.completedFullDriveUpgrade),
          completedGrandMasjidUpgradeInRamadan: Boolean(simState.completedGrandMasjidUpgradeInRamadan),
          unlockedBuildingIds: unlockedIds,
          completedEventsByType: { ...(simState.completedEventsByType || {}) },
          scenarioRules: { ...(simState.scenarioRules || {}) },
          activeSeasonalEvent: simState.activeSeasonalEvent
            ? { ...simState.activeSeasonalEvent }
            : null,
          activeEidCelebration: simState.activeEidCelebration
            ? { ...simState.activeEidCelebration }
            : null,
          seasonalCooldownDays: simState.seasonalCooldownDays ?? 3.5,
          seasonalSeq: simState.seasonalSeq ?? 0,
          advisorQueue: Array.isArray(simState.advisorQueue)
            ? simState.advisorQueue.map((item) => ({ ...item }))
            : [],
          lastAdvisorDayByKey: { ...(simState.lastAdvisorDayByKey || {}) },
          triggeredCustomRules: { ...(simState.triggeredCustomRules || {}) },
          ruleCooldowns: { ...(simState.ruleCooldowns || {}) },
        }
      : null,
    bank: bankState ? JSON.parse(JSON.stringify(bankState)) : null,
    camera: camera
      ? {
          x: camera.x,
          y: camera.y,
          zoom: camera.zoom,
          resolutionMode: camera.resolutionMode || DEFAULT_RESOLUTION_MODE,
        }
      : null,
    playerBuildings,
    cityDevState: scene
      ? {
          cityDevTimerDays: scene.cityDevTimerDays || 0,
          cityDevSeq: scene.cityDevSeq || 0,
          emptyRentLots: (() => {
            const lots = [];
            if (Array.isArray(scene.tiles)) {
              for (let gy = 0; gy < scene.height; gy++) {
                for (let gx = 0; gx < scene.width; gx++) {
                  if (scene.tiles[gy]?.[gx]?.slotType === 'empty_rent_lot') {
                    lots.push([gx, gy]);
                  }
                }
              }
            }
            return lots;
          })(),
          cityEntries: (scene.structures || [])
            .filter((s) => !s.isPlayer && (s.fromCityDevLot || (s.constructionDaysTotal || 0) > 0))
            .map((s) => ({
              id: s.id,
              gx: s.gx,
              gy: s.gy,
              size: s.size || 1,
              spriteKey: s.spriteKey,
              facing: s.facing || 'sw',
              fromCityDevLot: Boolean(s.fromCityDevLot),
              isConstructing: Boolean(s.isConstructing),
              isConstructed: Boolean(s.isConstructed),
              constructionDaysTotal: s.constructionDaysTotal || 0,
              constructionDaysLeft: s.constructionDaysLeft ?? 0,
            })),
        }
      : null,
  };
}

export function saveActiveGame(payload, backend = null) {
  const snapshot =
    payload && payload.version === SAVE_SCHEMA_VERSION && Array.isArray(payload.playerBuildings)
      ? payload
      : serializeGameState(payload);
  const ok = writeJson(ACTIVE_SAVE_KEY, snapshot, backend);
  return { ok, savedAt: snapshot.savedAt };
}

export function loadActiveGame(backend = null) {
  const parsed = readJson(ACTIVE_SAVE_KEY, backend);
  if (!parsed || parsed.version !== SAVE_SCHEMA_VERSION || !parsed.scenarioId) {
    return null;
  }
  return parsed;
}

export function hasActiveSave(backend = null) {
  return loadActiveGame(backend) !== null;
}

export function clearActiveSave(backend = null) {
  return removeKey(ACTIVE_SAVE_KEY, backend);
}

export function resetAllSaveData(backend = null) {
  removeKey(ACTIVE_SAVE_KEY, backend);
  removeKey(PROGRESSION_KEY, backend);
  removeKey(SETTINGS_KEY, backend);
  removeKey(LANG_STORAGE_KEY, backend);
  removeKey(CUSTOM_SCENARIOS_KEY, backend);
}

// ---------------------------------------------------------------------------
// Custom Scenarios Library Persistence (auto-seeds 2 samples on first read)
// ---------------------------------------------------------------------------

export function loadCustomScenarios(backend = null) {
  const store = getStorageBackend(backend);
  if (!store) return createDefaultSampleCustomScenarios();
  let raw = null;
  try {
    raw = store.getItem(CUSTOM_SCENARIOS_KEY);
  } catch {
    return createDefaultSampleCustomScenarios();
  }
  if (raw === null || raw === undefined) {
    const samples = createDefaultSampleCustomScenarios();
    writeJson(CUSTOM_SCENARIOS_KEY, samples, backend);
    return samples;
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : createDefaultSampleCustomScenarios();
  } catch {
    return createDefaultSampleCustomScenarios();
  }
}

export function saveCustomScenarios(list, backend = null) {
  const clean = Array.isArray(list) ? list : [];
  writeJson(CUSTOM_SCENARIOS_KEY, clean, backend);
  return clean;
}

export function upsertCustomScenario(scenario, backend = null) {
  if (!scenario || !scenario.id) return loadCustomScenarios(backend);
  const list = loadCustomScenarios(backend);
  const idx = list.findIndex((s) => s.id === scenario.id);
  if (idx >= 0) {
    list[idx] = scenario;
  } else {
    list.unshift(scenario);
  }
  return saveCustomScenarios(list, backend);
}

export function deleteCustomScenario(id, backend = null) {
  const list = loadCustomScenarios(backend).filter((s) => s.id !== id);
  return saveCustomScenarios(list, backend);
}
