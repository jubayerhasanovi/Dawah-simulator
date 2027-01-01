/**
 * Main Game Orchestrator for Islamic Community & Dawah Tycoon.
 * Integrates:
 *  - ui.js (7-component bilingual zero-tasweer zero-audio UI)
 *  - scenarios.js & data/scenarios.json (4 campaign scenarios + Endless Sandbox)
 *  - bank.js (100% Halal Islami Bank Qard al-Hasan — 0% Riba / 0% markup / 0 late fees)
 *  - storage.js (Morning/Night auto-save, manual save, progression & settings persistence)
 *  - calendar.js, simulation.js, placement.js, renderer.js, input.js, tiles.js, assets.js, i18n.js
 */

import * as config from './config.js';
import * as assets from './assets.js';
import * as i18n from './i18n.js';
import * as tiles from './tiles.js';
import * as placement from './placement.js';
import * as calendar from './calendar.js';
import * as simulation from './simulation.js';
import * as bankMod from './bank.js';
import * as scenarios from './scenarios.js';
import * as storage from './storage.js';
import * as achievements from './achievements.js';
import { IsometricRenderer } from './renderer.js';
import { InputController } from './input.js';
import { GameUI } from './ui.js';
import { TutorialController } from './tutorial.js';
import { sfx } from './sfx.js';
import { haptics } from './haptics.js';
import { ScenarioEditor } from './editor.js';
import * as scenarioIO from './scenario_io.js';

let renderer = null;
let input = null;
let ui = null;
let tutorial = null;
let editor = null;
let scene = null;
let clock = null;
let sim = null;
let bank = null;

let currentScenario = null;
let endlessContinued = false;
let outcomeEnded = false;
let onMainMenu = true;
let testingFromEditor = false;
let editingScenarioSource = null;
let customScenariosList = [];
let progression = storage.getDefaultProgression();
let appSettings = storage.getDefaultSettings();

let selectedCatalogId = null;
let pendingPlacement = null;
let lastMetMilestoneCount = 0;

let rafId = 0;
let lastFrameMs = 0;
let lastCountdownUpdateMs = 0;
let fpsFrameCount = 0;
let fpsWindowStartMs = 0;
let currentFpsEstimate = 60;

function getUIContext() {
  const saved = storage.loadActiveGame();
  const savedDef = saved ? scenarios.getScenarioDef(saved.scenarioId) : null;
  const canContinueSaved =
    Boolean(saved && savedDef) &&
    (Boolean(savedDef.isCustom) || scenarios.isScenarioUnlocked(savedDef.id, progression));
  return {
    onMainMenu,
    currentScenario,
    endlessContinued,
    outcomeEnded,
    progression,
    difficulty: sim ? sim.getState().difficulty : appSettings.difficulty,
    controlMode: input ? input.getControlMode() : appSettings.controlMode,
    resolutionMode: renderer ? renderer.resolutionMode : appSettings.resolutionMode,
    graphicsQuality: renderer ? renderer.graphicsQuality : appSettings.graphicsQuality,
    hapticsEnabled: appSettings.hapticsEnabled !== false,
    sfxEnabled: appSettings.sfxEnabled !== false,
    sfxVolume: Number.isFinite(Number(appSettings.sfxVolume)) ? Number(appSettings.sfxVolume) : 70,
    rainAmbientEnabled: appSettings.rainAmbientEnabled !== false,
    weatherVisualsEnabled: appSettings.weatherVisualsEnabled !== false,
    renderer,
    scene,
    clockState: clock ? clock.getState() : null,
    simState: sim ? sim.getState() : null,
    bankState: bank ? bank.getState() : null,
    selectedCatalogId,
    pendingPlacement,
    savedSummary: canContinueSaved ? { scenarioDef: savedDef, clock: saved.clock } : null,
    customScenarios: customScenariosList,
    testingFromEditor,
  };
}

function refreshCustomScenariosRegistry() {
  customScenariosList = storage.loadCustomScenarios();
  scenarios.registerCustomScenarios(customScenariosList);
  return customScenariosList;
}

function openScenarioEditor(existingScenario = null) {
  if (!editor) return;
  if (tutorial) tutorial.stop(scene);
  onMainMenu = true;
  if (clock) clock.setSpeed(config.SPEED_PAUSED);
  syncAmbientRain();
  editingScenarioSource = existingScenario ? JSON.parse(JSON.stringify(existingScenario)) : null;
  ui.closeAllModals();
  ui.closeInspectSheet();
  ui.closeBuildingInfoModal?.();
  document.getElementById('main-menu-screen')?.classList.add('hidden');
  const gameShell = document.getElementById('game-shell');
  if (gameShell) {
    gameShell.classList.remove('hidden');
    gameShell.classList.add('is-editor-active');
  }
  editor.open(existingScenario);
}

function closeScenarioEditor() {
  if (editor) editor.close();
  document.getElementById('game-shell')?.classList.remove('is-editor-active');
  testingFromEditor = false;
  editingScenarioSource = null;
  onMainMenu = true;
  refreshCustomScenariosRegistry();
  ui.showMainMenu(getUIContext());
  ui.openCustomHubModal(getUIContext());
}

function setTileInfoText(text, opts = {}) {
  if (ui && typeof ui.setBannerMessage === 'function') {
    ui.setBannerMessage(text, opts);
    return;
  }
  const el = document.getElementById('tile-info-text') || document.getElementById('tile-info-bar');
  if (el) el.textContent = text || '';
}

function checkAndAwardAchievements({ isVictory = false } = {}) {
  if (!currentScenario || !sim || !clock || !scene) return [];
  const newlyUnlocked = achievements.evaluateAchievements({
    scenarioDef: currentScenario,
    scene,
    simState: sim.getState(),
    clockState: clock.getState(),
    progression,
    isVictory,
    endlessContinued,
    testingFromEditor,
  });
  if (newlyUnlocked.length > 0) {
    progression = storage.unlockAchievements(newlyUnlocked);
    sfx.play('complete');
    if (appSettings.hapticsEnabled !== false) {
      try {
        globalThis.navigator?.vibrate?.(35);
      } catch {
        // Ignore unsupported vibration API
      }
    }
    if (ui) {
      ui.enqueueAchievementToasts(newlyUnlocked, getUIContext());
    }
  }
  return newlyUnlocked;
}

function persistActiveGame() {
  if (onMainMenu || !currentScenario || !clock || !sim || !bank || !scene) {
    return { ok: false };
  }
  return storage.saveActiveGame({
    scenarioId: currentScenario.id,
    endlessContinued,
    clockState: clock.getState(),
    simState: sim.getState(),
    bankState: bank.serializeState(),
    scene,
    camera: renderer
      ? {
          x: renderer.camera.x,
          y: renderer.camera.y,
          zoom: renderer.camera.zoom,
          resolutionMode: renderer.resolutionMode,
        }
      : null,
  });
}

async function setResolutionMode(mode) {
  const norm = assets.normalizeResolutionMode(mode);
  await assets.setActiveResolutionMode(norm);
  appSettings = storage.saveSettings({ resolutionMode: norm });
  if (renderer) {
    renderer.setResolutionMode(norm);
  }
  if (ui) {
    ui.refreshAllVisible(getUIContext());
  }
  return norm;
}

function syncAmbientRain() {
  const weatherVisual = sim?.getState()?.activeSeasonalEvent?.weatherVisual || null;
  const isRain = weatherVisual === 'monsoon' && appSettings.weatherVisualsEnabled !== false;
  sfx.syncRainAmbient({
    active: isRain,
    paused: !clock || clock.getSpeed() === config.SPEED_PAUSED,
    onMainMenu,
  });
}

function applySettingsToRuntime() {
  if (scene) {
    scene.showGridLines = Boolean(appSettings.showGridLines);
    scene.showDistrictOverlay = Boolean(appSettings.showDistrictOverlay);
  }
  if (sim) {
    sim.setDifficulty(appSettings.difficulty);
  }
  if (input) {
    input.setControlMode(appSettings.controlMode);
  }
  if (ui) {
    ui.hapticsEnabled = appSettings.hapticsEnabled !== false;
  }
  haptics.setEnabled(appSettings.hapticsEnabled !== false);
  if (renderer) {
    renderer.setWeatherEnabled(appSettings.weatherVisualsEnabled !== false);
    renderer.setGraphicsQuality?.(appSettings.graphicsQuality);
  }
  sfx.configure({
    sfxEnabled: appSettings.sfxEnabled !== false,
    sfxVolume: appSettings.sfxVolume ?? 70,
    rainAmbientEnabled: appSettings.rainAmbientEnabled !== false,
  });
  syncAmbientRain();
}

function startScenarioSession(scenarioId, savedSnapshot = null, difficultyOverride = null, { fromEditor = false } = {}) {
  let sc = scenarios.getScenarioDef(scenarioId) || scenarios.getScenarioDef('s1');
  if (!fromEditor && !sc.isCustom && !scenarios.isScenarioUnlocked(sc.id, progression)) {
    sc = scenarios.getScenarioDef('s1');
    savedSnapshot = null;
  }
  currentScenario = sc;
  endlessContinued = Boolean(savedSnapshot?.endlessContinued);
  outcomeEnded = false;
  onMainMenu = false;
  testingFromEditor = Boolean(fromEditor);
  selectedCatalogId = null;
  pendingPlacement = null;
  if (editor && editor.isActive()) {
    editor.close();
  }
  document.getElementById('game-shell')?.classList.remove('is-editor-active');

  if (difficultyOverride) {
    appSettings = storage.saveSettings({ difficulty: difficultyOverride });
  }

  scene = scenarios.buildScenarioScene(sc.id);

  const isRealCampaign = scenarios.CAMPAIGN_SCENARIO_IDS.includes(sc.id) && !sc.isCustom;

  if (savedSnapshot && savedSnapshot.scenarioId === sc.id) {
    clock = new calendar.GameClock(savedSnapshot.clock || { speed: config.SPEED_NORMAL });
    sim = new simulation.SimulationEngine(savedSnapshot.sim || {});
    if (isRealCampaign && savedSnapshot.sim?.difficultyLocked === undefined) {
      sim.getState().difficultyLocked = true;
    }
    bank = new bankMod.IslamiBank(savedSnapshot.bank || {});
    bank.configureScenario(sc.bank);

    // Restore persisted Empty Rent Lots BEFORE restoring player buildings on top of them
    for (const pair of savedSnapshot.cityDevState?.emptyRentLots || []) {
      const [egx, egy] = Array.isArray(pair) ? pair : [pair?.gx, pair?.gy];
      const eTile = scene.tiles?.[egy]?.[egx];
      if (!eTile || eTile.terrain !== 'empty_land') continue;
      if (eTile.occupiedBy && !eTile.occupiedBy.isPlayer) {
        const bgItem = eTile.occupiedBy;
        const bSz = bgItem.size || 1;
        for (let dy = 0; dy < bSz; dy++) {
          for (let dx = 0; dx < bSz; dx++) {
            const sub = scene.tiles?.[bgItem.gy + dy]?.[bgItem.gx + dx];
            if (sub && sub.occupiedBy === bgItem) {
              sub.occupiedBy = null;
              sub.leasable = false;
              sub.leasedBy = null;
            }
          }
        }
        const idx = scene.structures.indexOf(bgItem);
        if (idx >= 0) scene.structures.splice(idx, 1);
      }
      eTile.slotType = 'empty_rent_lot';
      eTile.leasable = false;
      eTile.leasedBy = null;
    }

    for (const savedB of savedSnapshot.playerBuildings || []) {
      placement.restorePlacedBuilding(scene, savedB);
    }
    if (savedSnapshot.cityDevState) {
      const cds = savedSnapshot.cityDevState;
      scene.cityDevTimerDays = cds.cityDevTimerDays || 0;
      scene.cityDevSeq = cds.cityDevSeq || 0;
      for (const entry of cds.cityEntries || []) {
        const existing = scene.structures.find(
          (s) => !s.isPlayer && s.gx === entry.gx && s.gy === entry.gy && s.spriteKey === entry.spriteKey
        );
        if (existing) {
          existing.isConstructing = Boolean(entry.isConstructing);
          existing.isConstructed = Boolean(entry.isConstructed);
          existing.constructionDaysTotal = entry.constructionDaysTotal || 0;
          existing.constructionDaysLeft = entry.constructionDaysLeft ?? 0;
          existing.constructionDaysRemaining = entry.constructionDaysLeft ?? 0;
          existing.frameIndex = existing.isConstructing ? config.FRAME_INDEX.CONSTRUCTION : null;
        } else if (entry.fromCityDevLot && scene.tiles?.[entry.gy]?.[entry.gx]) {
          const tile = scene.tiles[entry.gy][entry.gx];
          if (!tile.occupiedBy && tile.slotType !== 'vacant_lot') {
            const devItem = {
              id: entry.id,
              gx: entry.gx,
              gy: entry.gy,
              size: entry.size || 1,
              spriteKey: entry.spriteKey,
              facing: entry.facing || config.FACING_DIRECTIONS.SW,
              leasable: false,
              leasedBy: null,
              isPlayer: false,
              fromCityDevLot: true,
              isConstructing: Boolean(entry.isConstructing),
              isConstructed: Boolean(entry.isConstructed),
              constructionDaysTotal: entry.constructionDaysTotal || 0,
              constructionDaysLeft: entry.constructionDaysLeft ?? 0,
              constructionDaysRemaining: entry.constructionDaysLeft ?? 0,
              frameIndex: entry.isConstructing ? config.FRAME_INDEX.CONSTRUCTION : null,
            };
            tile.occupiedBy = devItem;
            scene.structures.push(devItem);
          }
        }
      }
    }
    scenarios.syncProgressiveUnlocks(sc, sim.getState());
  } else {
    const st = sc.startingStats;
    const chosenDiff = simulation.normalizeDifficultyMode(difficultyOverride || appSettings.difficulty);
    const startingFunds =
      chosenDiff === config.DIFFICULTY_MODES.HARD && !sc.isTutorial
        ? Math.round((st.funds || 9000) * config.HARD_MODE_STARTING_FUNDS_MULT)
        : st.funds;
    clock = new calendar.GameClock({
      month: sc.startingMonth || 1,
      speed: config.SPEED_NORMAL,
    });
    sim = new simulation.SimulationEngine({
      funds: startingFunds,
      amanahPool: st.amanahPool || 0,
      popularity: 0,
      ikhlas: st.ikhlas,
      cityTrust: st.trust,
      oldMuslims: st.oldMuslims,
      newMuslims: st.newMuslims,
      targetOldMuslimBenchmark: st.targetOldMuslimBenchmark,
      difficulty: sc.isTutorial ? config.DIFFICULTY_MODES.GUIDED : chosenDiff,
      difficultyLocked: isRealCampaign,
      buildFastActive: Boolean(scenarios.isBuildFastActive()),
      devCheatTainted: Boolean(
        scenarios.isDevUnlockActive() ||
          scenarios.isNoLimitActive() ||
          scenarios.isBuildFastActive()
      ),
      scenarioRules: sc.rules || {},
    });
    sim.getState().unlockedBuildingIds = scenarios.computeUnlockedBuildingIds(sc, sim.getState());
    scenarios.applyScenarioInitialPlayerBuildings(scene, sc);
    bank = new bankMod.IslamiBank({
      scenarioFacilityAmount: sc.bank?.facilityAmount ?? 3000,
      voluntaryOptions: sc.bank?.voluntaryOptions,
    });
  }

  applySettingsToRuntime();
  sim.getState().unlimitedFunds = scenarios.isEndlessNoLimit(sc);
  sim.getState().rates = simulation.computeDailyRates(scene, sim.getState(), clock.getState());
  calendar.syncSceneFrames(scene, clock.getState());

  // Unhide #game-shell FIRST so #viewport-stage has real non-zero clientWidth/clientHeight
  // before resizing WebGL and centering the camera on the scenario map.
  ui.hideMainMenu();
  ui.closeAllModals();
  ui.closeInspectSheet();
  ui.closeBuildingInfoModal?.();

  if (renderer) {
    const hasSavedCam = Boolean(savedSnapshot?.camera && typeof savedSnapshot.camera.x === 'number');
    renderer.prepareScene(scene, { center: !hasSavedCam });
    if (hasSavedCam) {
      const savedScale = config.getResolutionTileMetrics(
        savedSnapshot.camera.resolutionMode || config.RESOLUTION_MODES.RETRO
      ).scale;
      const activeScale = renderer.tileMetrics.scale;
      const scaleRatio = activeScale / savedScale;
      renderer.camera.x = savedSnapshot.camera.x * scaleRatio;
      renderer.camera.y = savedSnapshot.camera.y * scaleRatio;
      if (typeof savedSnapshot.camera.zoom === 'number') {
        renderer.setZoom(savedSnapshot.camera.zoom);
      } else if (typeof savedSnapshot.camera.zoomIndex === 'number') {
        const legacyZooms = [0.5, 0.75, 1.0, 1.5, 2.0];
        renderer.setZoom(legacyZooms[savedSnapshot.camera.zoomIndex] ?? config.DEFAULT_ZOOM);
      }
      renderer.clampCamera();
      if (renderer.ready) {
        renderer.render(scene, performance.now(), 0);
      }
    }
  }

  if (window.__ICDT__) {
    window.__ICDT__.scene = scene;
    window.__ICDT__.clock = clock;
    window.__ICDT__.sim = sim;
    window.__ICDT__.bank = bank;
  }

  clearBuildSelection();

  if (!sc.isEndless) {
    const initEval = scenarios.evaluateScenarioOutcome(
      sc,
      scene,
      sim.getState(),
      bank.getState(),
      { endlessContinued, daysElapsed: clock.getState().totalDaysElapsed || 0 }
    );
    lastMetMilestoneCount = (initEval.milestones || []).filter((g) => g.met).length;
  } else {
    lastMetMilestoneCount = 0;
  }

  const ctx = getUIContext();
  ui.refreshAllVisible(ctx);
  if (tutorial) {
    tutorial.start(sc, scene, {
      renderer,
      selectedCatalogId,
      activeCategory: ui.activeCategory,
      buildMenuOpen: ui.buildMenuOpen,
      buildTrayOpen: ui.dockOpen,
    });
  }
  setTileInfoText(scenarios.getScenarioBrief(sc, i18n.getLanguage(), i18n.t), { autoDismissMs: 8000 });
}

// ---------------------------------------------------------------------------
// Placement Helpers
// ---------------------------------------------------------------------------

function getValidationOptions() {
  const s = sim.getState();
  const hasUnlimitedFunds = Boolean(
    s.unlimitedFunds || scenarios.isEndlessNoLimit(currentScenario)
  );
  return {
    funds: hasUnlimitedFunds ? Number.MAX_SAFE_INTEGER : s.funds,
    popularity: s.popularity,
    unlockedIds: s.unlockedBuildingIds,
    ikhlas100Unlocked: s.ikhlas100Unlocked,
    districtTrustMap: s.districtTrust,
    cityTrust: s.cityTrust,
  };
}

function refreshValidHighlights() {
  if (!scene || !selectedCatalogId) {
    if (scene) {
      scene.inBuildMode = false;
      scene.selectedDefCanLease = false;
      scene.validPlacementTiles = new Set();
    }
    return;
  }
  const def = placement.getBuildingDef(selectedCatalogId);
  scene.inBuildMode = Boolean(def);
  scene.selectedDefCanLease = Boolean(def?.canLeaseStorefront);
  scene.validPlacementTiles = def
    ? placement.computeValidPlacementTiles(scene, def, getValidationOptions())
    : new Set();
}

function clearBuildSelection() {
  selectedCatalogId = null;
  pendingPlacement = null;
  if (scene) {
    scene.inBuildMode = false;
    scene.selectedDefCanLease = false;
    scene.validPlacementTiles = new Set();
    scene.placementPreview = null;
  }
  const ctx = getUIContext();
  ui.renderBuildDock(ctx);
  ui.renderPlacementBar(null, ctx);
}

function anchorPreviewAt(gx, gy) {
  if (!selectedCatalogId || !scene) return;
  const def = placement.getBuildingDef(selectedCatalogId);
  if (!def) return;

  const facing =
    pendingPlacement && pendingPlacement.def.id === def.id
      ? pendingPlacement.facing
      : placement.computeAutoFacing(scene, gx, gy, def.size);

  const validation = placement.validatePlacement(scene, def, gx, gy, getValidationOptions());
  const customName =
    pendingPlacement && pendingPlacement.def?.id === def.id
      ? pendingPlacement.customName || null
      : null;
  pendingPlacement = { def, gx, gy, facing, validation, customName };
  scene.placementPreview = {
    defId: def.id,
    gx,
    gy,
    size: def.size,
    spriteKey: def.spriteKey,
    facing,
    coverageRadius: def.coverageRadius,
    noiseRadius: placement.getEffectiveNoiseRadius(def, 'balanced'),
    isValid: validation.valid,
  };

  ui.closeInspectSheet();
  ui.closeBuildingInfoModal?.();
  // Immediately collapse entire build FAB menu back to 🔨 so ~90% of viewport stays open
  ui.closeBuildMenu();
  ui.renderPlacementBar(pendingPlacement, getUIContext());
  if (tutorial && tutorial.isActive()) {
    tutorial.refresh(scene, {
      selectedCatalogId,
      activeCategory: ui.activeCategory,
      buildMenuOpen: ui.buildMenuOpen,
      buildTrayOpen: ui.dockOpen,
    });
  }
}

function finalizePlacement({
  def,
  gx,
  gy,
  facing,
  durationDays = null,
  speakerVolume = 'balanced',
  customName = null,
}) {
  if (bank && bank.isFrozen()) {
    setTileInfoText(i18n.t('bank.frozenNote'));
    return;
  }

  // Capture whether placement clears a natural landscape tile before placeBuilding overwrites it
  let touchesNaturalTile = false;
  if (scene?.tiles) {
    const sz = def.size || 1;
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        const tile = scene.tiles[gy + dy]?.[gx + dx];
        if (tile && tile.occupiedBy && config.isNatureLandscapeEntity(tile.occupiedBy)) {
          touchesNaturalTile = true;
        }
      }
    }
  }

  const result = placement.placeBuilding(scene, def, gx, gy, {
    ...getValidationOptions(),
    facing,
    durationDays,
    speakerVolume,
    customName,
  });

  if (!result.ok) {
    sfx.play('invalid');
    setTileInfoText(
      i18n.t(result.validation.reasonKey || 'place.err.blocked', {
        need: i18n.formatMoney(result.validation.upfrontCost),
      })
    );
    return;
  }

  // Pure non-musical Foley SFX + crisp 15ms tactile placement pulse
  haptics.place();
  if (def.id === 'water_station') {
    sfx.play('water');
  } else if (
    result.building.placementMode === placement.PLACEMENT_MODES.LEASE_STOREFRONT ||
    def.category === 'waqf'
  ) {
    sfx.play('paper');
  } else {
    sfx.play('place');
  }

  const s = sim.getState();
  const hasUnlimitedFunds = Boolean(
    s.unlimitedFunds || scenarios.isEndlessNoLimit(currentScenario)
  );
  if (!hasUnlimitedFunds) {
    // Enforce central ring-fenced ledger: amanahPool is HARD-BLOCKED from new buildings & commercial Waqf
    const purpose =
      def.category === 'waqf'
        ? simulation.LEDGER_PURPOSES.COMMERCIAL_WAQF
        : simulation.LEDGER_PURPOSES.NEW_BUILDING;
    simulation.spendFromLedger(s, result.building.upfrontPaid, purpose, {
      preferAmanah: false,
      allowAmanah: false,
      allowWaqf: true,
    });
  }

  // Intentional Neglect check: building commercial Waqf while any mosque has unpaid Hadiya arrears drops Ikhlas
  const neglect = simulation.applyIntentionalNeglectIfCommercialWhileArrears(scene, s, def);

  s.buildingsPlacedCount = (s.buildingsPlacedCount || 0) + 1;
  if (touchesNaturalTile) {
    s.clearedNatureTile = true;
  }
  s.minWaqfReached = Math.min(s.minWaqfReached ?? s.funds, s.funds);

  if (s.buildFastActive) {
    result.building.isConstructing = false;
    result.building.isConstructed = true;
    result.building.constructionDaysLeft = 0;
    result.building.constructionDaysRemaining = 0;
    result.building.remainingBuildSeconds = 0;
    result.building.frameIndex = null;
  }

  s.rates = simulation.computeDailyRates(scene, s, clock.getState());
  sim.pruneResolvedAlerts?.(scene, clock.getState());
  scene.selectedStructure = result.building;
  calendar.syncSceneFrames(scene, clock.getState());

  if (renderer) {
    renderer.triggerPlacementPop(result.building.id);
    if (!hasUnlimitedFunds) {
      renderer.addFloatingPopup({
        gx: result.building.gx,
        gy: result.building.gy,
        size: result.building.size,
        text: i18n.formatMoney(-result.building.upfrontPaid),
        color: '#ffd86b',
      });
    }
  }

  if (neglect.triggered && neglect.mosque) {
    const mDef = placement.getBuildingDef(neglect.mosque.defId || neglect.mosque.spriteKey);
    const mName = neglect.mosque.customName || (mDef ? i18n.t(`buildings.${mDef.id}.name`) : 'Masjid');
    setTileInfoText(
      i18n.t('hadiya.neglectToast', {
        name: mName,
        drop: i18n.formatNumber(neglect.ikhlasDrop),
      }),
      { autoDismissMs: 8500, targetBuilding: neglect.mosque }
    );
  } else if (result.building.isTemporaryEvent) {
    setTileInfoText(
      i18n.t('sandbox.eventBuiltToast', {
        name: i18n.t(`buildings.${def.id}.name`),
        days: result.building.eventDurationDays,
      })
    );
  } else {
    setTileInfoText('');
  }

  clearBuildSelection();
  ui.closeBuildMenu();
  const ctx = getUIContext();
  ui.updateHud(ctx);
  if (tutorial) {
    tutorial.onBuildingPlaced(result.building, scene);
  }
}

// ---------------------------------------------------------------------------
// Half-Day Simulation Tick & Loop
// ---------------------------------------------------------------------------

function handleHalfDayTransition(transition) {
  const cState = clock.getState();
  const s = sim.getState();
  const prevAdvisorTop = s.advisorQueue[0] || null;

  const summary = sim.processHalfDayTick(scene, cState, transition);

  const newlyUnlocked = scenarios.syncProgressiveUnlocks(currentScenario, s);
  if (newlyUnlocked.length > 0) {
    setTileInfoText(
      i18n.t('scenario.unlockedToast', {
        name: newlyUnlocked.map((id) => i18n.t(`buildings.${id}.name`)).join(', '),
      })
    );
  }

  // Show non-intrusive Guided toast when a new Community Pulse entry arrives
  const newestAdvice = s.advisorQueue[0] || null;
  if (newestAdvice && newestAdvice !== prevAdvisorTop) {
    ui.showPulseToast(newestAdvice, getUIContext());
  }

  const playerBuildings = scene.structures.filter((st) => st.isPlayer);
  if (summary.justUnlockedIkhlas100 && playerBuildings[0] && renderer) {
    const b = playerBuildings[0];
    renderer.addFloatingPopup({
      gx: b.gx,
      gy: b.gy,
      size: b.size,
      text: i18n.t('popup.ikhlas100'),
      color: config.PALETTE.goldBright,
    });
  } else if (summary.deltaPop >= 1 && playerBuildings[0] && renderer) {
    const b = playerBuildings[0];
    renderer.addFloatingPopup({
      gx: b.gx,
      gy: b.gy,
      size: b.size,
      text: i18n.t('popup.pop', { val: Math.round(summary.deltaPop) }),
      color: '#63f2a0',
    });
  }

  if (summary.completedConstructions && summary.completedConstructions.length > 0) {
    const anyWater = summary.completedConstructions.some((c) => c.defId === 'water_station');
    sfx.play(anyWater ? 'water' : 'complete');
  }
  if (renderer) {
    for (const c of summary.completedConstructions) {
      renderer.triggerCompletionGleam(c);
      const isMasjid = config.isPrayerSpaceId(c.defId || c.spriteKey);
      const mName = isMasjid
        ? c.customName || i18n.t(`buildings.${c.defId || c.spriteKey}.name`)
        : null;
      renderer.addFloatingPopup({
        gx: c.gx,
        gy: c.gy,
        size: c.size,
        text: mName ? `[${mName}] ${i18n.t('popup.constructionDone')}` : i18n.t('popup.constructionDone'),
        color: '#7cd8ff',
      });
    }
    if (summary.deltaFunds >= 10 && playerBuildings[0]) {
      const wb = playerBuildings.find((pb) => pb.category === 'waqf') || playerBuildings[0];
      renderer.addFloatingPopup({
        gx: wb.gx,
        gy: wb.gy,
        size: wb.size,
        text: i18n.formatMoney(Math.round(summary.deltaFunds), { showSign: true }),
        color: '#f4c553',
      });
    }
    if ((summary.deltaAmanah || 0) >= 8) {
      const mb = playerBuildings.find((pb) => config.isPrayerSpaceId(pb.defId || pb.spriteKey));
      if (mb) {
        renderer.addFloatingPopup({
          gx: mb.gx,
          gy: mb.gy,
          size: mb.size,
          text: `${i18n.formatMoney(Math.round(summary.deltaAmanah), { showSign: true })} ${i18n.t('hud.micro.amanah')}`,
          color: '#7cd8ff',
        });
      }
    }
  }

  // Mosque-named notifications (Eid Celebrations, Upgrade Drives, Monthly Hadiya Arrears/Settlement, Jumu'ah Congregation)
  if (summary.eidReport) {
    sfx.play('complete');
    const er = summary.eidReport;
    const eidName = i18n.t(
      er.type === 'eid_al_adha' ? 'eid.nameAdha' : 'eid.nameFitr'
    );
    const activeMosques = playerBuildings.filter(
      (pb) => !pb.isConstructing && !pb.isPaused && config.isPrayerSpaceId(pb.defId || pb.spriteKey)
    );
    const leadMosque =
      activeMosques.find((m) => (m.defId || m.spriteKey) === 'grand_masjid') ||
      activeMosques.find((m) => (m.defId || m.spriteKey) === 'neighborhood_masjid') ||
      activeMosques[0] ||
      null;
    if (renderer && leadMosque) {
      renderer.triggerCompletionGleam(leadMosque);
    }
    setTileInfoText(
      i18n.t(er.tier >= 2 ? 'eid.tier2Banner' : 'eid.tier1Banner', {
        eidName,
        sadaqah: i18n.formatMoney(er.sadaqahBoost || 0),
        trust: i18n.formatNumber(er.trustBump || 0, { decimals: 1 }),
        pct: i18n.formatNumber(er.muslimPercent || 0),
      }),
      { autoDismissMs: 9500, targetBuilding: leadMosque }
    );
  } else if (Array.isArray(summary.completedUpgradeDrives) && summary.completedUpgradeDrives.length > 0) {
    sfx.play('complete');
    const first = summary.completedUpgradeDrives[0];
    const b = first.building;
    const def = placement.getBuildingDef(b.defId || b.spriteKey);
    const upg = (def?.upgrades || []).find((u) => u.id === first.upgradeId);
    const bName = b.customName || (def ? i18n.t(`buildings.${def.id}.name`) : 'Masjid');
    const uName = upg && def ? i18n.t(`buildings.${def.id}.${upg.i18nSlot}.name`) : first.upgradeId;
    if (renderer) renderer.triggerCompletionGleam(b);
    setTileInfoText(
      i18n.t('upgrade.driveDoneToast', { name: bName, upgrade: uName }),
      { autoDismissMs: 8000, targetBuilding: b }
    );
  } else if (summary.monthlyHadiyaReport?.arrearsMosques?.length > 0) {
    const firstArr = summary.monthlyHadiyaReport.arrearsMosques[0];
    const b = firstArr.building;
    const def = placement.getBuildingDef(b.defId || b.spriteKey);
    const bName = b.customName || (def ? i18n.t(`buildings.${def.id}.name`) : 'Masjid');
    setTileInfoText(
      i18n.t('hadiya.pendingToast', {
        name: bName,
        amount: i18n.formatMoney(firstArr.arrearsTotal),
      }),
      { autoDismissMs: 8500, targetBuilding: b }
    );
  } else if (Array.isArray(summary.settledArrearsMosques) && summary.settledArrearsMosques.length > 0) {
    const b = summary.settledArrearsMosques[0];
    const def = placement.getBuildingDef(b.defId || b.spriteKey);
    const bName = b.customName || (def ? i18n.t(`buildings.${def.id}.name`) : 'Masjid');
    setTileInfoText(
      i18n.t('hadiya.settledToast', { name: bName }),
      { autoDismissMs: 7000, targetBuilding: b }
    );
  } else if (transition.type === 'night_to_morning' && calendar.isJumuah(cState)) {
    const activeMosques = playerBuildings.filter(
      (pb) => !pb.isConstructing && !pb.isPaused && config.isPrayerSpaceId(pb.defId || pb.spriteKey)
    );
    if (activeMosques.length > 0) {
      const leadMosque =
        activeMosques.find((m) => (m.defId || m.spriteKey) === 'grand_masjid') ||
        activeMosques.find((m) => (m.defId || m.spriteKey) === 'neighborhood_masjid') ||
        activeMosques[0];
      const def = placement.getBuildingDef(leadMosque.defId || leadMosque.spriteKey);
      const bName = leadMosque.customName || (def ? i18n.t(`buildings.${def.id}.name`) : 'Masjid');
      setTileInfoText(
        i18n.t('hadiya.jumuahNoticeToast', { name: bName }),
        { autoDismissMs: 6500, targetBuilding: leadMosque }
      );
    }
  }
  for (const ev of summary.expiredEvents) {
    setTileInfoText(
      i18n.t('sandbox.eventExpiredToast', {
        name: i18n.t(`buildings.${ev.defId}.name`),
      })
    );
    if (scene.selectedStructure && scene.selectedStructure.id === ev.id) {
      scene.selectedStructure = null;
      ui.closeInspectSheet();
      ui.closeBuildingInfoModal?.();
    }
  }

  if (transition.type === 'night_to_morning') {
    const bankTick = bank.processMorningTick(s);
    if (bankTick.event === 'repaid_in_full' || bankTick.event === 'repaid_at_maturity') {
      setTileInfoText(i18n.t('bank.repaidToast'));
    }
  }

  const shortfall = bank.checkFundsShortfall(s);
  if (shortfall.action === 'open_emergency_modal') {
    clock.setSpeed(config.SPEED_PAUSED);
    checkAndAwardAchievements({ isVictory: false });
  refreshValidHighlights();
    const ctx = getUIContext();
    ui.refreshAllVisible(ctx);
    persistActiveGame();
    ui.openBankModal(ctx, { emergency: true });
    return { haltTick: true };
  }

  const outcome = scenarios.evaluateScenarioOutcome(
    currentScenario,
    scene,
    s,
    bank.getState(),
    { endlessContinued, daysElapsed: cState.totalDaysElapsed || 0 }
  );
  const nowMetCount = (outcome.milestones || []).filter((g) => g.met).length;
  if (!currentScenario?.isEndless && !endlessContinued && nowMetCount > lastMetMilestoneCount) {
    lastMetMilestoneCount = nowMetCount;
    if (outcome.status !== 'victory') {
      haptics.victory();
    }
  } else {
    lastMetMilestoneCount = nowMetCount;
  }
  if (outcome.status === 'victory' || outcome.status === 'failed') {
    outcomeEnded = true;
    clock.setSpeed(config.SPEED_PAUSED);
    if (outcome.status === 'victory') {
      haptics.victory();
      const isRealCampaign =
        !currentScenario.isCustom &&
        scenarios.CAMPAIGN_SCENARIO_IDS.includes(currentScenario.id);
      const earnedGoldSeal = Boolean(
        isRealCampaign &&
          s.difficulty === config.DIFFICULTY_MODES.HARD &&
          s.difficultyLocked &&
          !s.devCheatTainted &&
          !testingFromEditor
      );
      outcome.earnedGoldSeal = earnedGoldSeal;
      if (!currentScenario.isCustom && !s.devCheatTainted && !testingFromEditor) {
        progression = storage.markScenarioCompleted(currentScenario.id, {
          awardGoldSeal: earnedGoldSeal,
        });
      } else if (!currentScenario.isCustom && !testingFromEditor) {
        // Dev-tainted runs still NEVER earn Gold Seals (nor achievements)
        progression = storage.markScenarioCompleted(currentScenario.id, {
          awardGoldSeal: false,
        });
      }
      checkAndAwardAchievements({ isVictory: true });
    }
    checkAndAwardAchievements({ isVictory: false });
  refreshValidHighlights();
    const ctx = getUIContext();
    ui.refreshAllVisible(ctx);
    if (!testingFromEditor) persistActiveGame();
    ui.showOutcomeModal(outcome, ctx);
    return { haltTick: true };
  }

  // Safe Declarative Custom Logic Rules (WHEN -> THEN, zero eval)
  if (Array.isArray(currentScenario?.customRules) && currentScenario.customRules.length > 0) {
    const ruleRes = simulation.evaluateCustomLogicRules(currentScenario, scene, sim, cState);
    if (ruleRes.fired.length > 0) {
      const lang = i18n.getLanguage();
      for (const rec of ruleRes.fired) {
        if (rec.weatherChanged) syncAmbientRain();
        if (rec.fundsDelta !== 0) sfx.play('paper');
        else if (rec.unlockedId || rec.spawnedCity) sfx.play('complete');
        if (rec.notice) {
          const msg = lang === 'bn' ? (rec.notice.bn || rec.notice.en) : (rec.notice.en || rec.notice.bn);
          if (msg) setTileInfoText(msg, { autoDismissMs: 9000 });
        }
      }
      s.rates = simulation.computeDailyRates(scene, s, cState);
    }
  }

  checkAndAwardAchievements({ isVictory: false });
  refreshValidHighlights();
  ui.refreshAllVisible(getUIContext());
  if (tutorial) {
    tutorial.onHalfDayTick(scene);
  }
  syncAmbientRain();
  persistActiveGame();
  return { haltTick: false };
}

function startRenderLoop() {
  lastFrameMs = performance.now();
  lastCountdownUpdateMs = lastFrameMs;

  const tick = (nowMs) => {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    if (editor && editor.isActive() && renderer) {
      const edScene = editor.getScene();
      if (edScene) {
        input.update(dt);
        renderer.render(edScene, nowMs, dt);
      }
    } else if (!onMainMenu && clock && scene && renderer) {
      // Continuous elapsed in-game seconds construction timer (scaled by 1x/2x/4x, paused on 0x ||)
      const activeSpeed = clock.getSpeed();
      const continuousTimerEvents = placement.advanceBuildingTimersSeconds(
        scene,
        dt * activeSpeed
      );
      if (
        continuousTimerEvents.completedConstructions.length > 0 ||
        continuousTimerEvents.expiredEvents.length > 0 ||
        continuousTimerEvents.completedCityConstructions.length > 0
      ) {
        const sNow = sim?.getState();
        if (continuousTimerEvents.completedConstructions.length > 0) {
          const anyWater = continuousTimerEvents.completedConstructions.some(
            (c) => c.defId === 'water_station'
          );
          sfx.play(anyWater ? 'water' : 'complete');
          for (const c of continuousTimerEvents.completedConstructions) {
            renderer.triggerCompletionGleam(c);
            const isMasjid = config.isPrayerSpaceId(c.defId || c.spriteKey);
            const mName = isMasjid
              ? c.customName || i18n.t(`buildings.${c.defId || c.spriteKey}.name`)
              : null;
            renderer.addFloatingPopup({
              gx: c.gx,
              gy: c.gy,
              size: c.size,
              text: mName
                ? `[${mName}] ${i18n.t('popup.constructionDone')}`
                : i18n.t('popup.constructionDone'),
              color: '#7cd8ff',
            });
          }
        }
        for (const ev of continuousTimerEvents.expiredEvents) {
          if (sNow) {
            const defId = ev.defId || ev.spriteKey;
            sNow.completedEventsByType[defId] = (sNow.completedEventsByType[defId] || 0) + 1;
          }
          setTileInfoText(
            i18n.t('sandbox.eventExpiredToast', {
              name: i18n.t(`buildings.${ev.defId}.name`),
            })
          );
          if (scene.selectedStructure && scene.selectedStructure.id === ev.id) {
            scene.selectedStructure = null;
            ui.closeInspectSheet();
            ui.closeBuildingInfoModal?.();
          }
        }
        if (sNow) {
          sNow.rates = simulation.computeDailyRates(scene, sNow, clock.getState());
          sim.pruneResolvedAlerts?.(scene, clock.getState());
        }
        calendar.syncSceneFrames(scene, clock.getState());
        checkAndAwardAchievements({ isVictory: false });
        refreshValidHighlights();
        ui.refreshAllVisible(getUIContext());
        if (tutorial && tutorial.isActive()) {
          tutorial.onHalfDayTick(scene);
        }
      }

      const { halfDayTransitions } = clock.tick(dt);
      for (const tr of halfDayTransitions) {
        const res = handleHalfDayTransition(tr);
        if (res?.haltTick) break;
      }

      calendar.syncSceneFrames(scene, clock.getState());
      scene.weatherVisual = sim?.getState()?.activeSeasonalEvent?.weatherVisual || null;
      scene.eidCelebration = sim?.getState()?.activeEidCelebration || null;
      scene.simSpeed = clock.getSpeed();
      scene.simPaused = clock.getSpeed() === config.SPEED_PAUSED;
      input.update(dt);
      renderer.render(scene, nowMs, dt);
      if (pendingPlacement && ui) {
        ui.positionPlacementBar(pendingPlacement, renderer);
      }
      if (tutorial && tutorial.isActive()) {
        tutorial.updateFrame(nowMs);
      }

      fpsFrameCount += 1;
      if (!fpsWindowStartMs) fpsWindowStartMs = nowMs;
      if (nowMs - fpsWindowStartMs >= 400) {
        currentFpsEstimate = Math.round((fpsFrameCount * 1000) / Math.max(1, nowMs - fpsWindowStartMs));
        fpsFrameCount = 0;
        fpsWindowStartMs = nowMs;
      }

      if (nowMs - lastCountdownUpdateMs >= 250) {
        lastCountdownUpdateMs = nowMs;
        ui.updateClockTick(clock.getState());
        ui.updateFpsDiagnostic?.(currentFpsEstimate, renderer.getDiagnostics?.());
      }
    }

    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);
}

// ---------------------------------------------------------------------------
// Boot & UI Callbacks
// ---------------------------------------------------------------------------

async function boot() {
  appSettings = storage.loadSettings();
  progression = storage.loadProgression();
  i18n.setLanguage(appSettings.language, { persist: true });
  haptics.setEnabled(appSettings.hapticsEnabled !== false);
  sfx.configure({
    sfxEnabled: appSettings.sfxEnabled !== false,
    sfxVolume: appSettings.sfxVolume ?? 70,
    rainAmbientEnabled: appSettings.rainAmbientEnabled !== false,
  });
  sfx.attachUnlockListeners();
  sfx.attachUiClickDelegation();

  const barFill = document.getElementById('loading-bar-fill');
  const pctLabel = document.getElementById('loading-percent');
  const overlay = document.getElementById('loading-overlay');

  try {
    await Promise.all([
      assets.loadAllAssets(({ percent }) => {
        if (barFill) barFill.style.width = `${percent}%`;
        if (pctLabel) pctLabel.textContent = i18n.formatPercent(percent);
      }, appSettings.resolutionMode),
      placement.loadBuildingsCatalog('./data/buildings.json'),
      scenarios.loadScenariosData('./data/scenarios.json'),
    ]);
    refreshCustomScenariosRegistry();

    const manifestReport = assets.verifyManifestIntegrity(appSettings.resolutionMode);
    const canvas = document.getElementById('game-canvas');

    renderer = new IsometricRenderer(canvas, {
      mapWidth: 20,
      mapHeight: 20,
      resolutionMode: appSettings.resolutionMode,
      graphicsQuality: appSettings.graphicsQuality,
    });
    await renderer.init();

    tutorial = new TutorialController({
      renderer,
      onComplete: (finishedTutorialId) => {
        progression = storage.markTutorialCompleted(
          finishedTutorialId || currentScenario?.id || scenarios.TUTORIAL_SCENARIO_ID
        );
      },
      onSkip: () => {
        progression = storage.markFirstLaunchSeen();
      },
      onAutoCloseBuildMenu: () => {
        if (ui) ui.closeBuildMenu();
      },
    });

    editor = new ScenarioEditor({
      renderer,
      onSave: (validatedScenario) => {
        storage.upsertCustomScenario(validatedScenario);
        refreshCustomScenariosRegistry();
        editingScenarioSource = JSON.parse(JSON.stringify(validatedScenario));
      },
      onTestPlay: (validatedScenario) => {
        storage.upsertCustomScenario(validatedScenario);
        refreshCustomScenariosRegistry();
        editingScenarioSource = JSON.parse(JSON.stringify(validatedScenario));
        startScenarioSession(validatedScenario.id, null, appSettings.difficulty, { fromEditor: true });
      },
      onExport: (validatedScenario) => {
        storage.upsertCustomScenario(validatedScenario);
        refreshCustomScenariosRegistry();
        ui.openExportModal(validatedScenario);
      },
      onExit: () => {
        closeScenarioEditor();
      },
    });

    input = new InputController({
      canvas,
      renderer,
      controlMode: appSettings.controlMode,
      onCameraPan: () => {
        if (tutorial) tutorial.onCameraPan();
      },
      onZoomChange: () => {
        if (tutorial) tutorial.onCameraZoom();
      },
      isPointOnGhost: (sx, sy) => {
        if (editor && editor.isActive()) {
          if (editor.toolMode !== 'paint' && editor.toolMode !== 'zones') return false;
          const g = renderer.screenToGrid(sx, sy);
          editor.handlePointerAction(g.gx, g.gy, { isStart: true });
          return true;
        }
        const p = scene?.placementPreview;
        if (!p || !selectedCatalogId) return false;
        const g = renderer.screenToGrid(sx, sy);
        const sz = p.size || 1;
        return (
          g.gx >= p.gx - 1.5 &&
          g.gx <= p.gx + sz - 1 + 1.5 &&
          g.gy >= p.gy - 1.5 &&
          g.gy <= p.gy + sz - 1 + 1.5
        );
      },
      onGhostDragMove: ({ gx, gy }) => {
        if (editor && editor.isActive()) {
          editor.handlePointerAction(gx, gy, { isStart: false });
          return;
        }
        if (!selectedCatalogId || !scene) return;
        const def = placement.getBuildingDef(selectedCatalogId);
        if (!def) return;
        const maxGx = Math.max(0, scene.width - (def.size || 1));
        const maxGy = Math.max(0, scene.height - (def.size || 1));
        const cx = Math.max(0, Math.min(maxGx, gx));
        const cy = Math.max(0, Math.min(maxGy, gy));
        if (!pendingPlacement || pendingPlacement.gx !== cx || pendingPlacement.gy !== cy) {
          anchorPreviewAt(cx, cy);
          sfx.play('tileSlide');
        }
      },
      onGhostDragEnd: () => {
        if (editor && editor.isActive()) {
          editor.finishActiveStroke();
        }
      },
      onGhostTouchCancel: ({ withinGraceWindow }) => {
        if (editor && editor.isActive()) {
          editor.cancelActiveStroke({ rollbackIfSingleStart: withinGraceWindow });
        }
      },
      onHoverChange: (grid) => {
        if (editor && editor.isActive()) {
          const edScene = editor.getScene();
          if (edScene) {
            edScene.hoveredTile =
              grid && grid.gx >= 0 && grid.gy >= 0 && grid.gx < edScene.width && grid.gy < edScene.height
                ? grid
                : null;
          }
          return;
        }
        if (!scene || !grid || grid.gx < 0 || grid.gy < 0 || grid.gx >= scene.width || grid.gy >= scene.height) {
          if (scene) scene.hoveredTile = null;
        } else {
          scene.hoveredTile = grid;
        }
      },
      onTileTap: ({ gx, gy, travelPx = 0 }) => {
        if (editor && editor.isActive()) return;
        if (onMainMenu || !scene) return;
        if (travelPx >= 8) return;
        if (gx < 0 || gy < 0 || gx >= scene.width || gy >= scene.height) {
          scene.selectedStructure = null;
          ui.closeInspectSheet();
          ui.closeBuildingInfoModal?.();
          setTileInfoText('');
          return;
        }
        if (selectedCatalogId || pendingPlacement || scene.inBuildMode) {
          anchorPreviewAt(gx, gy);
          return;
        }
        const tile = scene.tiles[gy][gx];
        const occ = tile.occupiedBy || null;
        if (tutorial && tutorial.shouldBlockInspectTap()) {
          // During an active build tutorial step, don't pop open the Building Info Modal over the build dock,
          // but still show clean tile feedback so the map never feels locked.
          ui.renderCityTileBanner(tile);
          return;
        }
        scene.selectedStructure = occ;
        if (occ && occ.isPlayer) {
          setTileInfoText('');
          ui.closeInspectSheet();
          ui.openBuildingInfoModal({ building: occ, source: 'map' }, getUIContext());
          tutorial?.onBuildingInspected?.(occ);
        } else {
          ui.closeInspectSheet();
          ui.closeBuildingInfoModal?.();
          ui.renderCityTileBanner(tile);
        }
      },
    });

    ui = new GameUI({
      onContinueGame: () => {
        const saved = storage.loadActiveGame();
        const savedDef = saved ? scenarios.getScenarioDef(saved.scenarioId) : null;
        if (
          saved &&
          savedDef &&
          (savedDef.isCustom || scenarios.isScenarioUnlocked(saved.scenarioId, progression))
        ) {
          startScenarioSession(saved.scenarioId, saved);
        }
      },
      onStartScenario: (scenarioId, diffMode) => {
        const targetDef = scenarios.getScenarioDef(scenarioId);
        if (!targetDef || (!targetDef.isCustom && !scenarios.isScenarioUnlocked(scenarioId, progression))) {
          sfx.play('invalid');
          return;
        }
        startScenarioSession(scenarioId, null, diffMode);
        persistActiveGame();
      },
      onRestartScenario: () => {
        if (!currentScenario) return;
        const lockedDiff = sim ? sim.getState().difficulty : appSettings.difficulty;
        startScenarioSession(currentScenario.id, null, lockedDiff);
        persistActiveGame();
      },
      onQuitToMainMenu: () => {
        persistActiveGame();
        if (tutorial) tutorial.stop(scene);
        onMainMenu = true;
        if (clock) clock.setSpeed(config.SPEED_PAUSED);
        syncAmbientRain();
        ui.showMainMenu(getUIContext());
      },
      onStartTutorial: (tutorialId = scenarios.TUTORIAL_SCENARIO_ID) => {
        const chosenTutId =
          tutorialId === scenarios.TUTORIAL_STEWARDSHIP_SCENARIO_ID
            ? scenarios.TUTORIAL_STEWARDSHIP_SCENARIO_ID
            : scenarios.TUTORIAL_SCENARIO_ID;
        progression = storage.markFirstLaunchSeen();
        startScenarioSession(chosenTutId, null, config.DIFFICULTY_MODES.GUIDED);
        persistActiveGame();
      },
      onDismissWelcome: (choice) => {
        progression = storage.markFirstLaunchSeen();
        if (choice === 'tutorial') {
          startScenarioSession(scenarios.TUTORIAL_SCENARIO_ID, null, config.DIFFICULTY_MODES.GUIDED);
          persistActiveGame();
        } else if (choice === 's1') {
          startScenarioSession('s1', null, appSettings.difficulty);
          persistActiveGame();
        }
      },
      onResetCamera: () => {
        if (renderer) {
          renderer.resetZoom();
          renderer.centerOnMap();
        }
      },
      onCategoryChange: (cat) => {
        if (tutorial) tutorial.onCategoryChanged(cat);
      },
      onBuildMenuChange: (menuState) => {
        if (tutorial) tutorial.onBuildMenuChanged(menuState);
      },
      onSpeedChange: (spd) => {
        if (onMainMenu || outcomeEnded || !clock || ui.bankModalEmergency) return;
        clock.setSpeed(spd);
        haptics.speedSwitch();
        if (scene) {
          scene.simSpeed = clock.getSpeed();
          scene.simPaused = clock.getSpeed() === config.SPEED_PAUSED;
        }
        syncAmbientRain();
        ui.updateHud(getUIContext());
        if (tutorial && tutorial.isActive()) {
          tutorial.refresh(scene);
        }
      },
      onDevUnlockChange: (enabled) => {
        if (sim && currentScenario) {
          const s = sim.getState();
          if (enabled) s.devCheatTainted = true;
          s.unlimitedFunds = scenarios.isEndlessNoLimit(currentScenario);
          s.unlockedBuildingIds = scenarios.computeUnlockedBuildingIds(
            currentScenario,
            s
          );
        }
        refreshValidHighlights();
        ui.refreshAllVisible(getUIContext());
      },
      onDevCheatAction: (action) => {
        if (!action) return { ok: false };
        if (action.type === 'resettest') {
          scenarios.setDevUnlockActive(false);
          scenarios.setNoLimitActive(false);
          scenarios.setBuildFastActive(false);
          if (sim && currentScenario) {
            const s = sim.getState();
            s.buildFastActive = false;
            s.unlimitedFunds = false;
            s.unlockedBuildingIds = scenarios.computeUnlockedBuildingIds(currentScenario, s);
            if (scene && clock) {
              s.rates = simulation.computeDailyRates(scene, s, clock.getState());
            }
          }
          refreshValidHighlights();
          ui.refreshAllVisible(getUIContext());
          return { ok: true };
        }

        if (onMainMenu || !currentScenario || !sim || !clock || !scene) {
          if (action.type === 'buildfast') {
            const next = scenarios.setBuildFastActive(!scenarios.isBuildFastActive());
            return { ok: true, buildFastActive: next, activeRun: false };
          }
          if (action.type === 'enable_nolimit_buildfast') {
            scenarios.setBuildFastActive(true);
            return { ok: true, buildFastActive: true, activeRun: false };
          }
          return { ok: false, reason: 'no_active_run' };
        }

        const s = sim.getState();
        s.devCheatTainted = true;
        let eidReport = null;

        const completeActivePlayerBuilds = () => {
          for (const b of scene.structures || []) {
            if (!b.isPlayer) continue;
            if (b.isConstructing || (b.constructionDaysLeft ?? 0) > 0) {
              b.isConstructing = false;
              b.isConstructed = true;
              b.constructionDaysLeft = 0;
              b.constructionDaysRemaining = 0;
              b.remainingBuildSeconds = 0;
              b.frameIndex = null;
            }
            if (b.activeUpgradeDrive) {
              if (!Array.isArray(b.upgradesPurchased)) b.upgradesPurchased = [];
              if (!b.upgradesPurchased.includes(b.activeUpgradeDrive.upgradeId)) {
                b.upgradesPurchased.push(b.activeUpgradeDrive.upgradeId);
              }
              b.activeUpgradeDrive = null;
            }
          }
        };

        switch (action.type) {
          case 'enable_nolimit_buildfast': {
            scenarios.setBuildFastActive(true);
            s.buildFastActive = true;
            s.unlimitedFunds = scenarios.isEndlessNoLimit(currentScenario);
            completeActivePlayerBuilds();
            break;
          }
          case 'waqf': {
            const amt = Number(action.amount);
            s.funds = Math.max(0, Math.round(((s.funds || 0) + amt) * 100) / 100);
            simulation.settlePendingHadiyaArrears(scene, s);
            break;
          }
          case 'amanah': {
            const amt = Number(action.amount);
            s.amanahPool = Math.max(0, Math.round(((s.amanahPool || 0) + amt) * 100) / 100);
            simulation.settlePendingHadiyaArrears(scene, s);
            break;
          }
          case 'jumuah': {
            clock.state.day = config.JUMUAH_DAY;
            clock.state.phase = config.DAY_PHASES.MORNING;
            clock.state.phaseElapsedSec = 0;
            break;
          }
          case 'ramadan': {
            const enteringRamadan = clock.state.month !== config.RAMADAN_MONTH;
            clock.state.month = enteringRamadan ? config.RAMADAN_MONTH : 10;
            clock.state.day = 1;
            clock.state.phase = config.DAY_PHASES.MORNING;
            clock.state.phaseElapsedSec = 0;
            if (enteringRamadan) {
              s.activeSeasonalEvent = null;
            }
            break;
          }
          case 'eid': {
            eidReport = sim.triggerEidCelebration(scene, clock.getState(), {
              overrideMuslimPercent: action.overrideMuslimPercent,
            });
            scene.eidCelebration = s.activeEidCelebration || null;
            if (eidReport) {
              sfx.play('complete');
              const eidName = i18n.t(
                eidReport.type === 'eid_al_adha' ? 'eid.nameAdha' : 'eid.nameFitr'
              );
              const activeMosques = (scene.structures || []).filter(
                (pb) =>
                  pb.isPlayer &&
                  !pb.isConstructing &&
                  !pb.isPaused &&
                  config.isPrayerSpaceId(pb.defId || pb.spriteKey)
              );
              const leadMosque =
                activeMosques.find((m) => (m.defId || m.spriteKey) === 'grand_masjid') ||
                activeMosques.find((m) => (m.defId || m.spriteKey) === 'neighborhood_masjid') ||
                activeMosques[0] ||
                null;
              if (renderer && leadMosque) {
                renderer.triggerCompletionGleam(leadMosque);
              }
              setTileInfoText(
                i18n.t(eidReport.tier >= 2 ? 'eid.tier2Banner' : 'eid.tier1Banner', {
                  eidName,
                  sadaqah: i18n.formatMoney(eidReport.sadaqahBoost || 0),
                  trust: i18n.formatNumber(eidReport.trustBump || 0, { decimals: 1 }),
                  pct: i18n.formatNumber(eidReport.muslimPercent || 0),
                }),
                { autoDismissMs: 9500, targetBuilding: leadMosque }
              );
            }
            break;
          }
          case 'storm': {
            sim.triggerSeasonalEvent(simulation.SEASONAL_EVENT_TYPES.MONSOON_WINTER, 3.0, 'monsoon');
            s.activeStormStartTrust = s.cityTrust;
            s.activeStormLostTrust = false;
            break;
          }
          case 'clear_weather': {
            s.activeSeasonalEvent = null;
            s.activeStormStartTrust = null;
            s.activeStormLostTrust = false;
            break;
          }
          case 'buildfast': {
            const nextFast = !Boolean(s.buildFastActive || scenarios.isBuildFastActive());
            scenarios.setBuildFastActive(nextFast);
            s.buildFastActive = nextFast;
            if (nextFast) {
              completeActivePlayerBuilds();
            }
            break;
          }
          default:
            break;
        }

        s.rates = simulation.computeDailyRates(scene, s, clock.getState());
        sim.pruneResolvedAlerts?.(scene, clock.getState());
        calendar.syncSceneFrames(scene, clock.getState());
        syncAmbientRain();
        refreshValidHighlights();
        persistActiveGame();
        ui.refreshAllVisible(getUIContext());
        return { ok: true, simState: s, clockState: clock.getState(), eidReport };
      },
      onLanguageChange: (forcedLang = null) => {
        const nextLang = forcedLang ? i18n.setLanguage(forcedLang) : i18n.toggleLanguage();
        appSettings = storage.saveSettings({ language: nextLang });
        ui.refreshAllVisible(getUIContext());
      },
      onDifficultyChange: (diff) => {
        const norm = simulation.normalizeDifficultyMode(diff);
        // Only allow mid-run difficulty switching on Main Menu or in Endless Khidmah
        const isLockedRun =
          !onMainMenu &&
          currentScenario &&
          !currentScenario.isEndless &&
          Boolean(sim?.getState()?.difficultyLocked);
        if (isLockedRun) {
          appSettings = storage.saveSettings({ difficulty: norm });
          ui.refreshAllVisible(getUIContext());
          return;
        }
        appSettings = storage.saveSettings({ difficulty: norm });
        if (sim) sim.setDifficulty(norm, { force: Boolean(currentScenario?.isEndless) });
        if (sim && scene && clock) {
          sim.getState().rates = simulation.computeDailyRates(scene, sim.getState(), clock.getState());
        }
        ui.refreshAllVisible(getUIContext());
      },
      onControlModeChange: (mode) => {
        appSettings = storage.saveSettings({ controlMode: mode });
        if (input) input.setControlMode(mode);
        ui.refreshAllVisible(getUIContext());
      },
      onResolutionModeChange: (mode) => {
        setResolutionMode(mode).catch((err) => console.error('Resolution switch failed:', err));
      },
      onGraphicsQualityChange: (qual) => {
        const norm =
          config.normalizeGraphicsQuality(qual) || config.GRAPHICS_QUALITY_MODES.HIGH;
        appSettings = storage.saveSettings({ graphicsQuality: norm });
        if (renderer) renderer.setGraphicsQuality(norm);
        ui.refreshAllVisible(getUIContext());
      },
      onToggleGrid: () => {
        if (!scene) return;
        scene.showGridLines = !scene.showGridLines;
        appSettings = storage.saveSettings({ showGridLines: scene.showGridLines });
        ui.refreshAllVisible(getUIContext());
      },
      onToggleDistricts: () => {
        if (!scene) return;
        scene.showDistrictOverlay = !scene.showDistrictOverlay;
        appSettings = storage.saveSettings({ showDistrictOverlay: scene.showDistrictOverlay });
        ui.refreshAllVisible(getUIContext());
      },
      onToggleHaptics: () => {
        const next = !(appSettings.hapticsEnabled !== false);
        appSettings = storage.saveSettings({ hapticsEnabled: next });
        ui.hapticsEnabled = next;
        haptics.setEnabled(next);
        if (next) haptics.tap();
        ui.refreshAllVisible(getUIContext());
      },
      onToggleSfx: () => {
        const next = !(appSettings.sfxEnabled !== false);
        appSettings = storage.saveSettings({ sfxEnabled: next });
        sfx.setSfxEnabled(next);
        ui.refreshAllVisible(getUIContext());
        if (next) sfx.play('click');
      },
      onSfxVolumeChange: (val) => {
        const clamped = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
        appSettings = storage.saveSettings({ sfxVolume: clamped });
        sfx.setSfxVolume(clamped);
      },
      onToggleRainAmbient: () => {
        const next = !(appSettings.rainAmbientEnabled !== false);
        appSettings = storage.saveSettings({ rainAmbientEnabled: next });
        sfx.setRainEnabled(next);
        syncAmbientRain();
        ui.refreshAllVisible(getUIContext());
      },
      onToggleWeatherVisuals: () => {
        const next = !(appSettings.weatherVisualsEnabled !== false);
        appSettings = storage.saveSettings({ weatherVisualsEnabled: next });
        if (renderer) renderer.setWeatherEnabled(next);
        syncAmbientRain();
        ui.refreshAllVisible(getUIContext());
      },
      onSaveNow: () => persistActiveGame(),
      onResetAllSaves: () => {
        storage.resetAllSaveData();
        progression = storage.loadProgression();
        appSettings = storage.loadSettings();
        i18n.setLanguage(appSettings.language);
        onMainMenu = true;
        if (clock) clock.setSpeed(config.SPEED_PAUSED);
        ui.showMainMenu(getUIContext());
      },
      onSelectCatalog: (id) => {
        if (selectedCatalogId === id) {
          clearBuildSelection();
          return;
        }
        const def = placement.getBuildingDef(id);
        const s = sim.getState();
        const isUnlocked =
          scenarios.isDevUnlockActive() ||
          (def?.id === 'grand_masjid' && s.ikhlas100Unlocked) ||
          (s.unlockedBuildingIds instanceof Set
            ? s.unlockedBuildingIds.has(id)
            : s.popularity >= (def?.unlockPopularity || 0));
        if (!def || !isUnlocked) {
          sfx.play('invalid');
          return;
        }
        selectedCatalogId = id;
        pendingPlacement = null;
        scene.placementPreview = null;
        ui.closeInspectSheet();
        ui.closeBuildingInfoModal?.();
        checkAndAwardAchievements({ isVictory: false });
  refreshValidHighlights();

        // Snap directly to guided tutorial lot if Scenario 0 tutorial recommends one; otherwise nearest viewport center
        const tutHintSpot = tutorial?.getRecommendedPlacementForCatalog?.(id);
        const viewCenter = tutHintSpot
          ? { gx: tutHintSpot.gx, gy: tutHintSpot.gy }
          : renderer
            ? renderer.screenToGrid(renderer.camera.viewWidth / 2, renderer.camera.viewHeight / 2)
            : { gx: Math.floor(scene.width / 2), gy: Math.floor(scene.height / 2) };
        const bestSpot = placement.findNearestValidPlacement(
          scene,
          def,
          viewCenter.gx,
          viewCenter.gy,
          getValidationOptions()
        );
        ui.renderBuildDock(getUIContext());
        anchorPreviewAt(bestSpot.gx, bestSpot.gy);
        setTileInfoText(i18n.t('sandbox.tapToPlaceHint'));
        if (tutorial) tutorial.onCatalogSelected(id);
      },
      onRotatePending: () => {
        if (!pendingPlacement) return;
        pendingPlacement.facing =
          pendingPlacement.facing === config.FACING_DIRECTIONS.SW
            ? config.FACING_DIRECTIONS.SE
            : config.FACING_DIRECTIONS.SW;
        if (scene?.placementPreview) {
          scene.placementPreview = {
            ...scene.placementPreview,
            facing: pendingPlacement.facing,
          };
        }
        sfx.play('tileSlide');
      },
      onCancelPending: () => {
        clearBuildSelection();
        setTileInfoText('');
        if (tutorial && tutorial.isActive()) {
          tutorial.onCatalogSelected(null);
        }
      },
      onConfirmPending: () => {
        if (!pendingPlacement || !pendingPlacement.validation.valid) return;
        if (pendingPlacement.def.isTemporaryEvent) {
          ui.openEventConfigModal(pendingPlacement);
        } else {
          finalizePlacement(pendingPlacement);
        }
      },
      onConfirmEventModal: (cfg) => finalizePlacement(cfg),
      onCancelEventModal: () => {},
      onCloseInspect: () => {
        if (scene) scene.selectedStructure = null;
        tutorial?.onBuildingInfoModalClosed?.();
      },
      onBuildingInfoTabChange: () => {
        tutorial?.refresh?.(scene);
      },
      onInteriorToggled: (expanded) => {
        tutorial?.onInteriorToggled?.(expanded);
      },
      onRotateBuilding: () => {
        const b = scene?.selectedStructure;
        if (!b || !b.isPlayer) return;
        placement.rotateBuilding(b);
        ui.renderInspectSheet(b, getUIContext());
      },
      onTogglePauseBuilding: () => {
        const b = scene?.selectedStructure;
        if (!b || !b.isPlayer) return;
        placement.togglePauseBuilding(b);
        const s = sim.getState();
        s.rates = simulation.computeDailyRates(scene, s, clock.getState());
        sim.pruneResolvedAlerts?.(scene, clock.getState());
        const ctx = getUIContext();
        ui.updateHud(ctx);
        ui.syncGuidedPulse(ctx);
        ui.renderInspectSheet(b, ctx);
      },
      onSetSpeakerVolume: (b, vol) => {
        if (!b || !b.isPlayer) return;
        placement.setSpeakerVolume(b, vol);
        const s = sim.getState();
        s.rates = simulation.computeDailyRates(scene, s, clock.getState());
        sim.pruneResolvedAlerts?.(scene, clock.getState());
        const ctx = getUIContext();
        ui.updateHud(ctx);
        ui.syncGuidedPulse(ctx);
        ui.renderInspectSheet(b, ctx);
      },
      onPurchaseUpgrade: (b, upgradeId, opts = {}) => {
        const s = sim.getState();
        const cState = clock.getState();
        const res = placement.purchaseUpgrade(b, upgradeId, s, {
          bankFrozen: bank.isFrozen(),
          mode: opts.mode || config.UPGRADE_FUNDING_MODES.WAQF_100,
          useAmanah: Boolean(opts.useAmanah),
          scene,
          clockState: cState,
        });
        if (!res.ok) {
          sfx.play('invalid');
          return;
        }
        sfx.play(res.completed ? 'complete' : 'paper');
        s.rates = simulation.computeDailyRates(scene, s, cState);
        if (renderer && !s.unlimitedFunds && (res.upfrontPaid || 0) > 0) {
          renderer.addFloatingPopup({
            gx: b.gx,
            gy: b.gy,
            size: b.size,
            text: i18n.formatMoney(-res.upfrontPaid),
            color: '#ffd86b',
          });
        }
        if (res.completed && config.isPrayerSpaceId(b.defId || b.spriteKey)) {
          const def = placement.getBuildingDef(b.defId || b.spriteKey);
          const bName = b.customName || (def ? i18n.t(`buildings.${def.id}.name`) : 'Masjid');
          const uName = res.upgrade && def ? i18n.t(`buildings.${def.id}.${res.upgrade.i18nSlot}.name`) : upgradeId;
          setTileInfoText(
            i18n.t('upgrade.installedToast', { name: bName, upgrade: uName }),
            { autoDismissMs: 6500, targetBuilding: b }
          );
        } else if (!res.completed && res.triggeredFatigue) {
          setTileInfoText(i18n.t('upgrade.fatigueToast'), {
            autoDismissMs: 7500,
            targetBuilding: b,
          });
        }
        persistActiveGame();
        checkAndAwardAchievements({ isVictory: false });
        const ctx = getUIContext();
        ui.updateHud(ctx);
        ui.renderInspectSheet(b, ctx);
        tutorial?.onUpgradeInitiated?.(b);
      },
      onTopOffUpgradeDrive: (b) => {
        if (!b || !b.isPlayer) return;
        const s = sim.getState();
        const cState = clock.getState();
        const res = placement.topOffUpgradeDrive(b, s, {
          bankFrozen: bank.isFrozen(),
          clockState: cState,
        });
        if (!res.ok) {
          sfx.play('invalid');
          return;
        }
        sfx.play('complete');
        s.rates = simulation.computeDailyRates(scene, s, cState);
        if (renderer) {
          renderer.triggerCompletionGleam(b);
          if (!s.unlimitedFunds && res.paid > 0) {
            renderer.addFloatingPopup({
              gx: b.gx,
              gy: b.gy,
              size: b.size,
              text: i18n.formatMoney(-res.paid),
              color: '#ffd86b',
            });
          }
        }
        const def = placement.getBuildingDef(b.defId || b.spriteKey);
        const bName = b.customName || (def ? i18n.t(`buildings.${def.id}.name`) : 'Masjid');
        const uName = res.upgrade && def ? i18n.t(`buildings.${def.id}.${res.upgrade.i18nSlot}.name`) : '';
        setTileInfoText(
          i18n.t('upgrade.installedToast', { name: bName, upgrade: uName }),
          { autoDismissMs: 6500, targetBuilding: b }
        );
        persistActiveGame();
        checkAndAwardAchievements({ isVictory: false });
        ui.refreshAllVisible(getUIContext());
      },
      onRenameMasjid: (b, newName) => {
        if (!b || !b.isPlayer) return;
        placement.setMasjidCustomName(b, newName);
        persistActiveGame();
        ui.refreshAllVisible(getUIContext());
        tutorial?.onMasjidRenamed?.(b.customName || newName);
      },
      onSetMasjidHadiyaTier: (b, tier) => {
        if (!b || !b.isPlayer) return;
        placement.setMasjidHadiyaTier(b, tier);
        const s = sim.getState();
        s.rates = simulation.computeDailyRates(scene, s, clock.getState());
        persistActiveGame();
        ui.refreshAllVisible(getUIContext());
        tutorial?.onHadiyaTierChanged?.(b, tier);
      },
      onDemolishBuilding: (b) => {
        if (!b || !b.isPlayer) return;
        if (!placement.canDemolishOrVacateBuilding(b)) {
          sfx.play('invalid');
          setTileInfoText(i18n.t('inspect.permanentWaqfNotice'), {
            autoDismissMs: 6500,
            targetBuilding: b,
          });
          return;
        }
        const isLeasedMusalla = config.isLeasedPrayerSpaceId(b.defId || b.spriteKey);
        sfx.play(isLeasedMusalla ? 'paper' : 'demolish');
        const salvage = placement.computeDemolishSalvage(b);
        if (config.isNatureLandscapeEntity(b)) {
          sim.getState().clearedNatureTile = true;
        }
        if (isLeasedMusalla) {
          placement.endLeaseToEmptyRentLot(scene, b.id);
          renderer?.markTerrainDirty(b.gx, b.gy);
          setTileInfoText(i18n.t('inspect.vacatedToEmptyRentLotToast'), {
            autoDismissMs: 7500,
          });
        } else {
          placement.removeBuilding(scene, b.id);
        }
        const s = sim.getState();
        if (salvage > 0) {
          s.funds = Math.round((s.funds + salvage) * 100) / 100;
          simulation.settlePendingHadiyaArrears(scene, s);
          if (renderer) {
            renderer.addFloatingPopup({
              gx: b.gx,
              gy: b.gy,
              size: b.size,
              text: i18n.formatMoney(salvage, { showSign: true }),
              color: '#63f2a0',
            });
          }
        }
        s.rates = simulation.computeDailyRates(scene, s, clock.getState());
        sim.pruneResolvedAlerts?.(scene, clock.getState());
        ui.closeInspectSheet();
        ui.closeBuildingInfoModal?.();
        checkAndAwardAchievements({ isVictory: false });
        refreshValidHighlights();
        persistActiveGame();
        ui.refreshAllVisible(getUIContext());
      },
      onTakeLoan: (amount, isEmergency) => {
        const s = sim.getState();
        const res = bank.takeLoan(s, amount, {
          isEmergency,
          dayStamp: clock.getState().totalDaysElapsed,
        });
        if (!res.ok) {
          sfx.play('invalid');
          return;
        }
        simulation.settlePendingHadiyaArrears(scene, s);
        s.rates = simulation.computeDailyRates(scene, s, clock.getState());
        sim.pruneResolvedAlerts?.(scene, clock.getState());
        sfx.play('paper');
        if (isEmergency) {
          ui.closeBankModal();
        }
        setTileInfoText(
          i18n.t('bank.loanTakenToast', { amount: i18n.formatMoney(amount) })
        );
        persistActiveGame();
        ui.refreshAllVisible(getUIContext());
      },
      onPayInstallment: () => {
        const s = sim.getState();
        const res = bank.payInstallment(s);
        if (!res.ok) {
          sfx.play('invalid');
          return;
        }
        sfx.play('paper');
        if (res.repaidInFull) setTileInfoText(i18n.t('bank.repaidToast'));
        persistActiveGame();
        ui.refreshAllVisible(getUIContext());
      },
      onRepayFull: () => {
        const s = sim.getState();
        const res = bank.repayFull(s);
        if (!res.ok) {
          sfx.play('invalid');
          return;
        }
        sfx.play('paper');
        setTileInfoText(i18n.t('bank.repaidToast'));
        persistActiveGame();
        ui.refreshAllVisible(getUIContext());
      },
      onDeclineEmergency: () => {
        bank.declineEmergencyRescue();
        ui.closeBankModal();
        outcomeEnded = true;
        clock.setSpeed(config.SPEED_PAUSED);
        const ctx = getUIContext();
        ui.refreshAllVisible(ctx);
        ui.showOutcomeModal({ status: 'failed', reason: 'insolvency', goals: [] }, ctx);
      },
      onKeepPlayingEndless: () => {
        endlessContinued = true;
        outcomeEnded = false;
        clock.setSpeed(config.SPEED_NORMAL);
        persistActiveGame();
        ui.refreshAllVisible(getUIContext());
      },
      onStartNextScenario: (nextId) => {
        if (!scenarios.isScenarioUnlocked(nextId, progression)) {
          sfx.play('invalid');
          return;
        }
        startScenarioSession(nextId, null);
        persistActiveGame();
      },
      onOpenEditor: (existingScenario) => {
        openScenarioEditor(existingScenario || null);
      },
      onReturnToEditor: () => {
        const src = editingScenarioSource || (currentScenario?.isCustom ? currentScenario : null);
        openScenarioEditor(src);
      },
      onPlayCustomScenario: (scenarioId) => {
        refreshCustomScenariosRegistry();
        startScenarioSession(scenarioId, null, appSettings.difficulty);
        persistActiveGame();
      },
      onImportScenario: (importedScenario) => {
        storage.upsertCustomScenario(importedScenario);
        refreshCustomScenariosRegistry();
        startScenarioSession(importedScenario.id, null, appSettings.difficulty);
        persistActiveGame();
      },
      onDuplicateCustomScenario: (sc) => {
        if (!sc) return;
        const copy = JSON.parse(JSON.stringify(sc));
        copy.id = `custom_${Date.now()}`;
        if (copy.title && typeof copy.title === 'object') {
          copy.title.en = `${copy.title.en || 'Custom'} (Copy)`;
          copy.title.bn = `${copy.title.bn || copy.title.en || 'কাস্টম'} (কপি)`;
        }
        storage.upsertCustomScenario(copy);
        refreshCustomScenariosRegistry();
        ui.renderCustomHubModal(getUIContext());
      },
      onDeleteCustomScenario: (scenarioId) => {
        storage.deleteCustomScenario(scenarioId);
        scenarios.removeRegisteredCustomScenario(scenarioId);
        refreshCustomScenariosRegistry();
        ui.renderCustomHubModal(getUIContext());
      },
    });

    const syncOrientationBlocker = () => {
      const blocker = document.getElementById('portrait-blocker');
      const isPortrait = window.innerHeight > window.innerWidth;
      if (blocker) {
        blocker.classList.toggle('hidden', !isPortrait);
      }
      if (!isPortrait && renderer) {
        renderer.resize();
      }
    };
    window.addEventListener('resize', syncOrientationBlocker);
    window.addEventListener('orientationchange', () => setTimeout(syncOrientationBlocker, 80));
    syncOrientationBlocker();

    // Best-effort landscape orientation lock on first user interaction
    const requestLandscapeLock = () => {
      try {
        window.screen?.orientation?.lock?.('landscape')?.catch?.(() => {});
      } catch {
        // Ignore unsupported orientation lock
      }
    };
    window.addEventListener('pointerdown', requestLandscapeLock, { once: true });
    window.addEventListener('touchstart', requestLandscapeLock, { once: true });

    i18n.onLanguageChange(() => {
      ui.refreshAllVisible(getUIContext());
      if (tutorial && tutorial.isActive()) tutorial.refresh(scene);
      if (editor && editor.isActive()) editor.renderUi();
    });

    // Show Main Menu on boot
    ui.showMainMenu(getUIContext());
    if (
      !storage.hasActiveSave() &&
      !progression.firstLaunchSeen &&
      !progression.tutorialCompleted &&
      (progression.completedScenarios || []).length === 0
    ) {
      ui.openWelcomeTutorialModal();
    }
    startRenderLoop();

    window.__ICDT__ = {
      config,
      assets,
      i18n,
      tiles,
      placement,
      calendar,
      simulation,
      bank,
      scenarios,
      storage,
      achievements,
      ui,
      tutorial,
      editor,
      scenarioIO,
      sfx,
      haptics,
      clock,
      sim,
      renderer,
      input,
      scene,
      startScenarioSession,
      setResolutionMode,
      verify: () => ({
        manifest: assets.verifyManifestIntegrity(appSettings.resolutionMode),
        i18n: i18n.verifyI18nIntegrity(),
        buildings: placement.getAllBuildingDefs().length,
        scenarios: scenarios.getAllScenarios().length,
        resolutionMode: appSettings.resolutionMode,
      }),
    };

    if (overlay) {
      setTimeout(() => overlay.classList.add('is-hidden'), 150);
    }

    registerOfflineServiceWorker();
  } catch (err) {
    console.error('Boot failure:', err);
  }
}

function registerOfflineServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const proto = window.location?.protocol;
  if (proto !== 'http:' && proto !== 'https:') return;
  navigator.serviceWorker.register('./sw.js').catch((err) => {
    console.warn('Service worker registration skipped:', err);
  });
}

boot();
