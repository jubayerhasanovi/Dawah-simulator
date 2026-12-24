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

function getUIContext() {
  const saved = storage.loadActiveGame();
  const savedDef = saved ? scenarios.getScenarioDef(saved.scenarioId) : null;
  const canContinueSaved =
    Boolean(saved && savedDef) &&
    (Boolean(savedDef.isCustom) || scenarios.isScenarioUnlocked(savedDef.id, progression));
  return {
    currentScenario,
    endlessContinued,
    outcomeEnded,
    progression,
    difficulty: sim ? sim.getState().difficulty : appSettings.difficulty,
    controlMode: input ? input.getControlMode() : appSettings.controlMode,
    resolutionMode: renderer ? renderer.resolutionMode : appSettings.resolutionMode,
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

  if (savedSnapshot && savedSnapshot.scenarioId === sc.id) {
    clock = new calendar.GameClock(savedSnapshot.clock || { speed: config.SPEED_NORMAL });
    sim = new simulation.SimulationEngine(savedSnapshot.sim || {});
    bank = new bankMod.IslamiBank(savedSnapshot.bank || {});
    bank.configureScenario(sc.bank);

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
    clock = new calendar.GameClock({
      month: sc.startingMonth || 1,
      speed: config.SPEED_NORMAL,
    });
    sim = new simulation.SimulationEngine({
      funds: st.funds,
      popularity: 0,
      ikhlas: st.ikhlas,
      cityTrust: st.trust,
      oldMuslims: st.oldMuslims,
      newMuslims: st.newMuslims,
      targetOldMuslimBenchmark: st.targetOldMuslimBenchmark,
      difficulty: appSettings.difficulty,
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
  pendingPlacement = { def, gx, gy, facing, validation };
  scene.placementPreview = {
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

function finalizePlacement({ def, gx, gy, facing, durationDays = null, speakerVolume = 'balanced' }) {
  if (bank && bank.isFrozen()) {
    setTileInfoText(i18n.t('bank.frozenNote'));
    return;
  }

  const result = placement.placeBuilding(scene, def, gx, gy, {
    ...getValidationOptions(),
    facing,
    durationDays,
    speakerVolume,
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
    s.funds = Math.round((s.funds - result.building.upfrontPaid) * 100) / 100;
  }
  s.rates = simulation.computeDailyRates(scene, s, clock.getState());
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

  if (result.building.isTemporaryEvent) {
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
      renderer.addFloatingPopup({
        gx: c.gx,
        gy: c.gy,
        size: c.size,
        text: i18n.t('popup.constructionDone'),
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
      if (!currentScenario.isCustom) {
        progression = storage.markScenarioCompleted(currentScenario.id);
      }
    }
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
      const { halfDayTransitions } = clock.tick(dt);
      for (const tr of halfDayTransitions) {
        const res = handleHalfDayTransition(tr);
        if (res?.haltTick) break;
      }

      calendar.syncSceneFrames(scene, clock.getState());
      scene.weatherVisual = sim?.getState()?.activeSeasonalEvent?.weatherVisual || null;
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

      if (nowMs - lastCountdownUpdateMs >= 250) {
        lastCountdownUpdateMs = nowMs;
        ui.updateClockTick(clock.getState());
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
    });
    await renderer.init();

    tutorial = new TutorialController({
      renderer,
      onComplete: () => {
        progression = storage.markTutorialCompleted();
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
        if (tutorial && tutorial.shouldBlockInspectTap()) {
          return;
        }
        const tile = scene.tiles[gy][gx];
        const occ = tile.occupiedBy || null;
        scene.selectedStructure = occ;
        if (occ && occ.isPlayer) {
          setTileInfoText('');
          ui.closeInspectSheet();
          ui.openBuildingInfoModal({ building: occ, source: 'map' }, getUIContext());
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
        startScenarioSession(currentScenario.id, null);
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
      onStartTutorial: () => {
        progression = storage.markFirstLaunchSeen();
        startScenarioSession(scenarios.TUTORIAL_SCENARIO_ID, null, config.DIFFICULTY_MODES.GUIDED);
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
      onDevUnlockChange: () => {
        if (sim && currentScenario) {
          const s = sim.getState();
          s.unlimitedFunds = scenarios.isEndlessNoLimit(currentScenario);
          s.unlockedBuildingIds = scenarios.computeUnlockedBuildingIds(
            currentScenario,
            s
          );
        }
        refreshValidHighlights();
        ui.refreshAllVisible(getUIContext());
      },
      onLanguageChange: (forcedLang = null) => {
        const nextLang = forcedLang ? i18n.setLanguage(forcedLang) : i18n.toggleLanguage();
        appSettings = storage.saveSettings({ language: nextLang });
        ui.refreshAllVisible(getUIContext());
      },
      onDifficultyChange: (diff) => {
        appSettings = storage.saveSettings({ difficulty: diff });
        if (sim) sim.setDifficulty(diff);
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
        if (scene.placementPreview) {
          scene.placementPreview.facing = pendingPlacement.facing;
        }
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
        const ctx = getUIContext();
        ui.updateHud(ctx);
        ui.renderInspectSheet(b, ctx);
      },
      onSetSpeakerVolume: (b, vol) => {
        if (!b || !b.isPlayer) return;
        placement.setSpeakerVolume(b, vol);
        const s = sim.getState();
        s.rates = simulation.computeDailyRates(scene, s, clock.getState());
        const ctx = getUIContext();
        ui.updateHud(ctx);
        ui.renderInspectSheet(b, ctx);
      },
      onPurchaseUpgrade: (b, upgradeId) => {
        const s = sim.getState();
        const res = placement.purchaseUpgrade(b, upgradeId, s, {
          bankFrozen: bank.isFrozen(),
        });
        if (!res.ok) {
          sfx.play('invalid');
          return;
        }
        sfx.play('complete');
        s.rates = simulation.computeDailyRates(scene, s, clock.getState());
        if (renderer && !s.unlimitedFunds) {
          renderer.addFloatingPopup({
            gx: b.gx,
            gy: b.gy,
            size: b.size,
            text: i18n.formatMoney(-res.cost),
            color: '#ffd86b',
          });
        }
        const ctx = getUIContext();
        ui.updateHud(ctx);
        ui.renderInspectSheet(b, ctx);
      },
      onDemolishBuilding: (b) => {
        if (!b || !b.isPlayer) return;
        sfx.play('demolish');
        const salvage = placement.computeDemolishSalvage(b);
        placement.removeBuilding(scene, b.id);
        const s = sim.getState();
        if (salvage > 0) {
          s.funds = Math.round((s.funds + salvage) * 100) / 100;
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
        ui.closeInspectSheet();
        ui.closeBuildingInfoModal?.();
        refreshValidHighlights();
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
