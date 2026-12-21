/**
 * Landscape 4-Tab Custom Scenario Builder for Islamic Community & Dawah Tycoon v2.3.0.
 *
 * Upgrades in v2.3.0:
 *  - Zero-lag persistent 4-tab DOM (`Map`, `Setup`, `Goals`, `Logic`): all 71 sprite card thumbnails
 *    are pre-cached ONCE into offscreen canvas data URLs and all 71 stamp cards are built once;
 *    tab & filter switching uses pure `.hidden` toggling + delegated click handlers.
 *  - Coastal `Sea` terrain brush + auto-bridge (Road over Canal/Sea or Canal/Sea over Road).
 *  - `Nature & Coast` filter tab with all 12 new nature/landmark sprites + existing parks/trees/ponds.
 *  - Clean 3-mode toolbar (`Paint`, `Zones`, `✋ Pan`) + 2-finger pan/pinch-zoom with 100ms
 *    accidental single-tile touch-start rollback + desktop right/middle-mouse drag pan.
 *  - Automatic Water + Road Bridge creation (painting Road over Canal or Canal over Road creates
 *    a continuous Bridge tile; Grass or Eraser clears it cleanly).
 *  - Flush left-aligned Goals tab checkboxes & labels (`[Checkbox + Label]` grouped left, 68px input right).
 *
 * Strictly ZERO tasweer, ZERO audio media/oscillators, and all user text rendered via textContent.
 */

import * as config from './config.js';
import * as i18n from './i18n.js';
import * as assets from './assets.js';
import * as scenarios from './scenarios.js';
import * as scenarioIO from './scenario_io.js';
import { createDistrictSwatch, drawBuildingThumbnail } from './ui.js';
import { sfx } from './sfx.js';

const MAX_UNDO = 25;

const DIST_TO_CODE = {
  commercial_hub: 'c',
  low_income_residential: 'l',
  university_quarter: 'u',
  quiet_suburbs: 'q',
  high_skepticism: 'h',
};

const LEASABLE_SET = new Set(config.LEASABLE_STOREFRONT_KEYS);
const PLAYER_SET = new Set(config.PLAYER_SPRITE_KEYS);

const NATURE_EXISTING_KEYS = [
  'city_park',
  'city_tree_grove',
  'city_flower_garden',
  'city_open_maath',
  'bd_pukur_ghat',
  'bd_botgach_chattar',
];
const NEW_NATURE_LANDMARK_KEYS = [
  ...config.NATURE_SPRITE_KEYS,
  'city_chattar_clock',
];
const NATURE_TAB_SET = new Set([
  ...NEW_NATURE_LANDMARK_KEYS,
  ...NATURE_EXISTING_KEYS,
]);

const BD_STAMPS = config.CITY_SPRITE_KEYS.filter((k) => k.startsWith('bd_'));
const CIVIC_STAMPS = [
  'city_park',
  'city_open_maath',
  'city_plaza_fountain',
  'city_chattar_clock',
  'city_tree_grove',
  'city_flower_garden',
  'city_town_hall',
  'city_community_center',
  'city_university_hall',
  'city_police_thana',
  'city_water_tower',
  'city_electric_substation',
  'city_waste_depot',
  'city_bus_stop',
  'city_parking_lot',
  'vacant_lot',
  'construction_stage',
];
const CITY_STAMPS = config.CITY_SPRITE_KEYS.filter(
  (k) => !k.startsWith('bd_') && !CIVIC_STAMPS.includes(k)
);
const PLAYER_STAMPS = [...config.PLAYER_SPRITE_KEYS];

const STAMP_GROUPS_BY_KEY = new Map();
const addStampGroup = (k, grp) => {
  const arr = STAMP_GROUPS_BY_KEY.get(k) || [];
  if (!arr.includes(grp)) arr.push(grp);
  STAMP_GROUPS_BY_KEY.set(k, arr);
};
for (const k of BD_STAMPS) addStampGroup(k, 'bd');
for (const k of CITY_STAMPS) addStampGroup(k, 'city');
for (const k of CIVIC_STAMPS) addStampGroup(k, 'civic');
for (const k of NATURE_TAB_SET) addStampGroup(k, 'nature');
for (const k of PLAYER_STAMPS) addStampGroup(k, 'player');

const ORDERED_71_STAMPS = [
  ...BD_STAMPS,
  ...CITY_STAMPS,
  ...CIVIC_STAMPS,
  ...config.NATURE_SPRITE_KEYS,
  ...PLAYER_STAMPS,
];

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function makeBaseDraft(size = 26, template = 'crossroads_mofussil') {
  const s = Math.max(18, Math.min(36, Math.round(size)));
  const seas = [];
  const canals = [];
  const roads = [];
  const sidewalks = [];
  const vacantClusters = [];
  const cityDevLots = [];
  const cityStructures = [];

  if (template === 'crossroads_mofussil') {
    const m1 = Math.floor(s * 0.33);
    const m2 = Math.floor(s * 0.67);
    for (let i = 1; i < s - 1; i++) {
      roads.push([m1, i], [m2, i], [i, m1], [i, m2]);
    }
    vacantClusters.push({ gx: m1 + 2, gy: m1 + 2, size: 2 });
    cityStructures.push({ gx: m1 - 1, gy: m1 - 1, spriteKey: 'bd_mudir_dokan', facing: 'sw', leasable: true });
    cityStructures.push({ gx: m2 + 1, gy: m1 + 1, spriteKey: 'bd_tong_stall', facing: 'se', leasable: false });
    cityDevLots.push([m2 - 1, m2 - 1], [m1 + 1, m2 + 1]);
  } else if (template === 'canal_ghat_town') {
    const cy = Math.floor(s * 0.68);
    const r1 = Math.floor(s * 0.3);
    const r2 = Math.floor(s * 0.7);
    for (let x = 0; x < s; x++) canals.push([x, cy]);
    for (let y = 1; y < s - 1; y++) roads.push([r1, y], [r2, y]);
    for (let x = 1; x < s - 1; x++) roads.push([x, Math.floor(s * 0.35)]);
    vacantClusters.push({ gx: r1 + 2, gy: Math.floor(s * 0.35) + 2, size: 2 });
    cityStructures.push({ gx: r2 + 2, gy: Math.floor(s * 0.35) + 2, spriteKey: 'bd_pukur_ghat', facing: 'sw', leasable: false, size: 2 });
    cityStructures.push({ gx: r1 - 1, gy: Math.floor(s * 0.35) - 1, spriteKey: 'city_shop', facing: 'sw', leasable: true });
  } else if (template === 'dense_urban_grid') {
    const step = Math.max(5, Math.floor(s / 4));
    for (let p = step; p < s - 2; p += step) {
      for (let i = 1; i < s - 1; i++) {
        roads.push([p, i], [i, p]);
      }
    }
    sidewalks.push({ gx: step + 1, gy: step + 1, type: 'plaza' });
    vacantClusters.push({ gx: step + 2, gy: step + 2, size: 2 });
    cityStructures.push({ gx: step - 1, gy: step + 1, spriteKey: 'city_shop', facing: 'se', leasable: true });
    cityStructures.push({ gx: step + 1, gy: step - 1, spriteKey: 'city_office', facing: 'sw', leasable: true });
    cityDevLots.push([step + 1, step + 3], [step + 3, step + 1]);
  }

  const distRows = Array.from({ length: s }, (_, y) => {
    let row = '';
    for (let x = 0; x < s; x++) {
      if (x < s / 2 && y < s / 2) row += 'c';
      else if (x >= s / 2 && y < s / 2) row += 'q';
      else if (x < s / 2 && y >= s / 2) row += 'l';
      else row += 'u';
    }
    return row;
  });

  return {
    id: `custom_${Date.now()}`,
    order: 100,
    isCustom: true,
    isEndless: false,
    size: s,
    title: { en: 'My Custom Town', bn: 'আমার কাস্টম শহর' },
    brief: {
      en: 'Serve neighbors with sincere khidmah, build Waqf, and reach the goals.',
      bn: 'নিষ্ঠার সাথে সেবা দিন, ওয়াকফ গড়ুন এবং লক্ষ্য অর্জন করুন।',
    },
    startingMonth: 1,
    unlockMode: 'standard',
    startingStats: {
      funds: 10000,
      trust: 28,
      ikhlas: 75,
      oldMuslims: 45,
      newMuslims: 2,
      targetOldMuslimBenchmark: 160,
    },
    bank: { facilityAmount: 4000, voluntaryOptions: [2000, 4000] },
    initialUnlockedBuildings: [...scenarioIO.STARTER_6_BUILDINGS],
    progressiveUnlocks: [],
    initialPlayerBuildings: [],
    victoryTargets: {
      popularity: 2500,
      trust: 45,
      oldMuslims: 120,
      maintainedStandards: { ikhlas: 75, noBankDefault: true },
    },
    customRules: [],
    map: {
      defaultDistrict: 'quiet_suburbs',
      districtZones: [],
      districtGrid: distRows,
      seas,
      canals,
      roads,
      sidewalks,
      vacantClusters,
      cityDevLots,
      cityStructures,
    },
  };
}

export class ScenarioEditor {
  constructor({ renderer, onSave, onTestPlay, onExport, onExit }) {
    this.renderer = renderer;
    this.onSave = onSave;
    this.onTestPlay = onTestPlay;
    this.onExport = onExport;
    this.onExit = onExit;

    this.active = false;
    this.tab = 'map'; // 'map' | 'setup' | 'goals' | 'logic'
    this.toolMode = 'paint'; // 'paint' | 'zones' | 'pan'
    this.brushKind = 'terrain'; // 'terrain' | 'district' | 'stamp'
    this._lastPaintBrushKind = 'terrain'; // 'terrain' | 'stamp'
    this.terrainBrush = 'road'; // 'empty_land'|'road'|'water'|'sea'|'plaza'|'vacant_lot'|'city_dev_lot'|'eraser'
    this.districtBrush = 'commercial_hub';
    this.stampFilter = 'bd'; // 'bd' | 'city' | 'civic' | 'nature' | 'player'
    this.stampKey = 'bd_mudir_dokan';
    this.stampFacing = config.FACING_DIRECTIONS.SW;
    this.stampLeasable = false;
    this.stampBuildDays = 0;

    this.draft = null;
    this.scene = null;
    this.undoStack = [];
    this.showDistricts = false;

    // Active stroke state (for 2-finger cancel & 100ms single-tile rollback)
    this._paintingStroke = false;
    this._strokeSnapshotPushed = false;
    this._strokePaintedTiles = 0;
    this._lastPaintKey = null;

    // Pre-cached 59-sprite thumbnail data URLs & persistent 4-tab DOM refs
    this._thumbCache = new Map();
    this._domInitialized = false;
    this._wired = false;
    this._panes = {};
    this._mapRefs = {};
  }

  isActive() {
    return this.active;
  }

  getScene() {
    return this.scene;
  }

  getDraft() {
    return this.draft;
  }

  open(existingScenario = null) {
    this.active = true;
    this.tab = 'map';
    this.toolMode = 'paint';
    if (this.brushKind === 'district') {
      this.brushKind = this._lastPaintBrushKind || 'terrain';
    }
    this.showDistricts = false;
    this.undoStack = [];
    this.draft = existingScenario
      ? deepClone(existingScenario)
      : makeBaseDraft(26, 'crossroads_mofussil');

    this._ensureDistrictGrid();
    this._precacheSpriteThumbnails();
    this._bindStaticControls();
    this._ensurePersistentTabsDom();
    this._rebuildScene();

    const shell = document.getElementById('editor-shell');
    if (shell) shell.classList.remove('hidden');

    if (this.renderer && this.scene) {
      if (typeof this.renderer.prepareScene === 'function') {
        this.renderer.prepareScene(this.scene, { center: true });
      } else {
        this.renderer.resize();
        this.renderer.setMapSize(this.scene.width, this.scene.height);
        this.renderer.centerOnMap();
      }
    }

    this._refreshDynamicTabs();
    this._syncMapPaneState();
    this._syncActiveTabVisibility();
    this.renderTopbarState();
  }

  close() {
    this.active = false;
    this._paintingStroke = false;
    this._strokeSnapshotPushed = false;
    this._strokePaintedTiles = 0;
    this._lastPaintKey = null;
    const shell = document.getElementById('editor-shell');
    if (shell) shell.classList.add('hidden');
  }

  _precacheSpriteThumbnails() {
    if (this._thumbCache.size === config.ALL_SPRITE_KEYS.length || typeof document === 'undefined') {
      return;
    }
    if (!assets.isAssetsLoaded()) return;
    const offscreen = document.createElement('canvas');
    offscreen.width = 36;
    offscreen.height = 36;
    for (const sk of config.ALL_SPRITE_KEYS) {
      drawBuildingThumbnail(offscreen, sk);
      try {
        this._thumbCache.set(sk, offscreen.toDataURL('image/png'));
      } catch {
        this._thumbCache.set(sk, '');
      }
    }
  }

  _ensureDistrictGrid() {
    const s = this.draft.size;
    if (Array.isArray(this.draft.map.districtGrid) && this.draft.map.districtGrid.length === s) {
      return;
    }
    const rows = [];
    const zones = this.draft.map.districtZones || [];
    const fallback = DIST_TO_CODE[this.draft.map.defaultDistrict] || 'q';
    for (let y = 0; y < s; y++) {
      let row = '';
      for (let x = 0; x < s; x++) {
        let ch = fallback;
        for (const z of zones) {
          if (x >= z.x1 && x <= z.x2 && y >= z.y1 && y <= z.y2) {
            ch = DIST_TO_CODE[z.district] || fallback;
          }
        }
        row += ch;
      }
      rows.push(row);
    }
    this.draft.map.districtGrid = rows;
  }

  _pushUndo() {
    this.undoStack.push({
      size: this.draft.size,
      map: deepClone(this.draft.map),
      initialPlayerBuildings: deepClone(this.draft.initialPlayerBuildings || []),
    });
    if (this.undoStack.length > MAX_UNDO) {
      this.undoStack.shift();
    }
  }

  undo({ silent = false } = {}) {
    if (this.undoStack.length === 0) {
      if (!silent) sfx.play('invalid');
      return false;
    }
    const snap = this.undoStack.pop();
    this.draft.size = snap.size;
    this.draft.map = snap.map;
    this.draft.initialPlayerBuildings = snap.initialPlayerBuildings;
    this._rebuildScene();
    if (!silent) {
      sfx.play('click');
      this._setStatus(i18n.t('editor.undoneToast'));
    }
    return true;
  }

  finishActiveStroke() {
    this._paintingStroke = false;
    this._strokeSnapshotPushed = false;
    this._strokePaintedTiles = 0;
    this._lastPaintKey = null;
  }

  /**
   * Immediately cancel an active single-finger paint stroke when a 2nd finger lands;
   * rolls back an accidental single-tile touch-start if finger 2 landed within 100ms.
   */
  cancelActiveStroke({ rollbackIfSingleStart = false } = {}) {
    if (!this._paintingStroke) return;
    if (rollbackIfSingleStart && this._strokeSnapshotPushed && this._strokePaintedTiles <= 1) {
      this.undo({ silent: true });
    }
    this.finishActiveStroke();
  }

  _syncSceneOverlayFlags() {
    if (!this.scene) return;
    this.scene.isEditorPreview = true;
    this.scene.showDistrictOverlay = Boolean(this.showDistricts);
    this.scene.editorShowLeasable = Boolean(this.toolMode === 'paint' && this.stampLeasable);
  }

  _rebuildScene() {
    scenarios.registerCustomScenario(this.draft);
    this.scene = scenarios.buildScenarioScene(this.draft.id);
    for (const pb of this.draft.initialPlayerBuildings || []) {
      const sz = scenarioIO.getSpriteSize(pb.id, assets.getManifest());
      const item = {
        id: `ed_pb_${pb.id}_${pb.gx}_${pb.gy}`,
        gx: pb.gx,
        gy: pb.gy,
        size: sz,
        spriteKey: pb.id,
        facing: pb.facing || config.FACING_DIRECTIONS.SW,
        isPlayer: true,
        isConstructing: false,
        constructionDaysLeft: 0,
        frameIndex: config.FRAME_INDEX.DAY,
      };
      for (let dy = 0; dy < sz; dy++) {
        for (let dx = 0; dx < sz; dx++) {
          const tile = this.scene.tiles[pb.gy + dy]?.[pb.gx + dx];
          if (tile) tile.occupiedBy = item;
        }
      }
      this.scene.structures.push(item);
    }
    this._syncSceneOverlayFlags();
    this.scene.showGridLines = true;
    this.scene.defaultFrameIndex = config.FRAME_INDEX.DAY;
    this.scene.isNight = false;
    this.scene.simPaused = true;
    this.scene.weatherVisual = null;
    if (this.renderer) {
      this.renderer.setMapSize(this.scene.width, this.scene.height);
    }
  }

  _setStatus(msg, isError = false) {
    const el = document.getElementById('editor-status-bar');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('is-error', Boolean(isError));
  }

  handlePointerAction(gx, gy, { isStart = false } = {}) {
    if (!this.active || (this.toolMode !== 'paint' && this.toolMode !== 'zones') || !this.scene) {
      return false;
    }
    const s = this.draft.size;
    if (gx < 0 || gy < 0 || gx >= s || gy >= s) return false;

    const k = `${gx},${gy}`;
    if (!isStart && k === this._lastPaintKey) return true;
    this._lastPaintKey = k;

    if (isStart) {
      this._paintingStroke = true;
      this._strokeSnapshotPushed = false;
      this._strokePaintedTiles = 0;
    }
    if (!this._paintingStroke) return false;

    if (!this._strokeSnapshotPushed) {
      this._pushUndo();
      this._strokeSnapshotPushed = true;
    }

    if (this.toolMode === 'zones' || this.brushKind === 'district') {
      const code = DIST_TO_CODE[this.districtBrush] || 'q';
      const row = this.draft.map.districtGrid[gy];
      this.draft.map.districtGrid[gy] = row.slice(0, gx) + code + row.slice(gx + 1);
      this.scene.tiles[gy][gx].district = this.districtBrush;
      this._strokePaintedTiles += 1;
      sfx.play('tileSlide');
      return true;
    }

    if (this.brushKind === 'terrain') {
      this._applyTerrainBrush(gx, gy);
      this._strokePaintedTiles += 1;
      this._rebuildScene();
      sfx.play(this.terrainBrush === 'eraser' ? 'demolish' : 'tileSlide');
      return true;
    }

    if (this.brushKind === 'stamp' && isStart) {
      const ok = this._applyStamp(gx, gy);
      if (ok) {
        this._strokePaintedTiles += 1;
        this._rebuildScene();
        sfx.play('place');
      } else {
        this.undoStack.pop();
        this._strokeSnapshotPushed = false;
        sfx.play('invalid');
        this._setStatus(i18n.t('editor.errOverlap'), true);
      }
      return true;
    }
    return true;
  }

  _clearOccupantsAt(gx, gy) {
    const s = this.draft.size;
    this.draft.map.cityStructures = (this.draft.map.cityStructures || []).filter((cs) => {
      const sz = cs.size || scenarioIO.getSpriteSize(cs.spriteKey, assets.getManifest());
      return !(gx >= cs.gx && gx < cs.gx + sz && gy >= cs.gy && gy < cs.gy + sz);
    });
    this.draft.initialPlayerBuildings = (this.draft.initialPlayerBuildings || []).filter((pb) => {
      const sz = scenarioIO.getSpriteSize(pb.id, assets.getManifest());
      return !(gx >= pb.gx && gx < pb.gx + sz && gy >= pb.gy && gy < pb.gy + sz);
    });
    const nextVacant = [];
    for (const vc of this.draft.map.vacantClusters || []) {
      const sz = vc.size || 1;
      if (gx >= vc.gx && gx < vc.gx + sz && gy >= vc.gy && gy < vc.gy + sz) {
        for (let dy = 0; dy < sz; dy++) {
          for (let dx = 0; dx < sz; dx++) {
            const tx = vc.gx + dx;
            const ty = vc.gy + dy;
            if ((tx !== gx || ty !== gy) && tx < s && ty < s) {
              nextVacant.push({ gx: tx, gy: ty, size: 1 });
            }
          }
        }
      } else {
        nextVacant.push(vc);
      }
    }
    this.draft.map.vacantClusters = nextVacant;
    this.draft.map.cityDevLots = (this.draft.map.cityDevLots || []).filter(
      ([dx, dy]) => dx !== gx || dy !== gy
    );
  }

  _applyTerrainBrush(gx, gy) {
    const rmCoord = (arr) => arr.filter(([x, y]) => x !== gx || y !== gy);
    const hasCoord = (arr) => (arr || []).some(([x, y]) => x === gx && y === gy);
    const m = this.draft.map;

    if (this.terrainBrush === 'eraser' || this.terrainBrush === 'empty_land') {
      this._clearOccupantsAt(gx, gy);
      m.seas = rmCoord(m.seas || []);
      m.canals = rmCoord(m.canals || []);
      m.roads = rmCoord(m.roads || []);
      m.sidewalks = (m.sidewalks || []).filter((sw) => sw.gx !== gx || sw.gy !== gy);
      return;
    }

    // Road painted onto Canal/Water OR Sea (or vice versa) -> Auto-Bridge!
    if (this.terrainBrush === 'road') {
      this._clearOccupantsAt(gx, gy);
      m.sidewalks = (m.sidewalks || []).filter((sw) => sw.gx !== gx || sw.gy !== gy);
      if (!hasCoord(m.roads)) {
        m.roads = m.roads || [];
        m.roads.push([gx, gy]);
      }
      return;
    }

    if (this.terrainBrush === 'water') {
      this._clearOccupantsAt(gx, gy);
      m.seas = rmCoord(m.seas || []);
      m.sidewalks = (m.sidewalks || []).filter((sw) => sw.gx !== gx || sw.gy !== gy);
      if (!hasCoord(m.canals)) {
        m.canals = m.canals || [];
        m.canals.push([gx, gy]);
      }
      return;
    }

    if (this.terrainBrush === 'sea') {
      this._clearOccupantsAt(gx, gy);
      m.canals = rmCoord(m.canals || []);
      m.sidewalks = (m.sidewalks || []).filter((sw) => sw.gx !== gx || sw.gy !== gy);
      if (!hasCoord(m.seas)) {
        m.seas = m.seas || [];
        m.seas.push([gx, gy]);
      }
      return;
    }

    if (this.terrainBrush === 'plaza') {
      m.seas = rmCoord(m.seas || []);
      m.canals = rmCoord(m.canals || []);
      m.roads = rmCoord(m.roads || []);
      m.sidewalks = (m.sidewalks || []).filter((sw) => sw.gx !== gx || sw.gy !== gy);
      m.sidewalks.push({ gx, gy, type: 'plaza' });
      return;
    }

    if (this.terrainBrush === 'vacant_lot') {
      this._clearOccupantsAt(gx, gy);
      m.seas = rmCoord(m.seas || []);
      m.canals = rmCoord(m.canals || []);
      m.roads = rmCoord(m.roads || []);
      m.vacantClusters.push({ gx, gy, size: 1 });
      return;
    }

    if (this.terrainBrush === 'city_dev_lot') {
      this._clearOccupantsAt(gx, gy);
      m.seas = rmCoord(m.seas || []);
      m.canals = rmCoord(m.canals || []);
      m.roads = rmCoord(m.roads || []);
      m.cityDevLots.push([gx, gy]);
    }
  }

  _applyStamp(gx, gy) {
    const key = this.stampKey;
    if (!key) return false;
    const s = this.draft.size;
    const sz = scenarioIO.getSpriteSize(key, assets.getManifest());
    if (gx < 0 || gy < 0 || gx + sz > s || gy + sz > s) return false;

    const allowedSurfaces = assets.getSpriteAllowedSurfaces(key);
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        const tile = this.scene.tiles[gy + dy]?.[gx + dx];
        if (!tile) return false;
        if (tile.terrain === 'road') return false;
        if (allowedSurfaces) {
          if (!allowedSurfaces.includes(tile.terrain)) return false;
        } else if (tile.terrain === 'water' || tile.terrain === 'sea') {
          return false;
        }
        if (key === 'vacant_lot') {
          if (tile.occupiedBy) return false;
        } else if (tile.occupiedBy || tile.slotType === 'vacant_lot') {
          return false;
        }
      }
    }

    if (key === 'vacant_lot') {
      this.draft.map.vacantClusters.push({ gx, gy, size: 1 });
      return true;
    }

    if (PLAYER_SET.has(key)) {
      this.draft.initialPlayerBuildings = this.draft.initialPlayerBuildings || [];
      this.draft.initialPlayerBuildings.push({
        id: key,
        gx,
        gy,
        facing: this.stampFacing,
      });
      return true;
    }

    const entry = {
      gx,
      gy,
      spriteKey: key,
      facing: this.stampFacing,
      leasable: sz === 1 && this.stampBuildDays === 0 && this.stampLeasable && LEASABLE_SET.has(key),
    };
    if (sz > 1) entry.size = sz;
    if (this.stampBuildDays > 0) entry.constructionDaysLeft = this.stampBuildDays;
    this.draft.map.cityStructures.push(entry);
    return true;
  }

  validateDraft() {
    return scenarioIO.sanitizeAndValidateScenario(this.draft, assets.getManifest());
  }

  setEditorMode(mode) {
    if (mode === 'paint') {
      this.toolMode = 'paint';
      this.tab = 'map';
      this.brushKind = this._lastPaintBrushKind || 'terrain';
      this.showDistricts = false;
    } else if (mode === 'zones') {
      this.toolMode = 'zones';
      this.tab = 'map';
      this.brushKind = 'district';
      this.showDistricts = true;
    } else {
      this.toolMode = 'pan';
    }
    this._syncSceneOverlayFlags();
    this._syncActiveTabVisibility();
    this._syncMapPaneState();
    this.renderTopbarState();
  }

  _bindStaticControls() {
    if (this._wired || typeof document === 'undefined') return;
    this._wired = true;

    const byId = (id) => document.getElementById(id);

    // Instant zero-lag tab switching via .hidden toggle only!
    for (const btn of document.querySelectorAll('.editor-tab-btn')) {
      btn.addEventListener('click', () => {
        this.tab = btn.getAttribute('data-ed-tab') || 'map';
        this._syncActiveTabVisibility();
      });
    }

    byId('btn-editor-collapse')?.addEventListener('click', () => {
      document.getElementById('editor-dock')?.classList.toggle('is-collapsed');
    });

    byId('btn-editor-mode')?.addEventListener('click', () => {
      this.setEditorMode('paint');
    });

    byId('btn-editor-districts')?.addEventListener('click', () => {
      this.setEditorMode('zones');
    });

    byId('btn-editor-pan')?.addEventListener('click', () => {
      this.setEditorMode('pan');
    });

    byId('btn-editor-undo')?.addEventListener('click', () => this.undo());

    byId('btn-editor-save')?.addEventListener('click', () => {
      const res = this.validateDraft();
      if (!res.ok) {
        sfx.play('invalid');
        this._setStatus(res.errors[0], true);
        return;
      }
      this.draft = res.scenario;
      this.onSave?.(res.scenario);
      sfx.play('paper');
      this._setStatus(
        res.warnings.length > 0
          ? `${i18n.t('editor.savedToast')} (${res.warnings[0]})`
          : i18n.t('editor.savedToast'),
        false
      );
    });

    byId('btn-editor-export')?.addEventListener('click', () => {
      const res = this.validateDraft();
      if (!res.ok) {
        sfx.play('invalid');
        this._setStatus(res.errors[0], true);
        return;
      }
      this.draft = res.scenario;
      this.onExport?.(res.scenario);
    });

    byId('btn-editor-test')?.addEventListener('click', () => {
      const res = this.validateDraft();
      if (!res.ok) {
        sfx.play('invalid');
        this._setStatus(res.errors[0], true);
        return;
      }
      this.draft = res.scenario;
      this.onTestPlay?.(res.scenario);
    });

    byId('btn-editor-exit')?.addEventListener('click', () => {
      this.close();
      this.onExit?.();
    });
  }

  renderTopbarState() {
    if (typeof document === 'undefined') return;
    const paintBtn = document.getElementById('btn-editor-mode');
    const zonesBtn = document.getElementById('btn-editor-districts');
    const panBtn = document.getElementById('btn-editor-pan');

    if (paintBtn) {
      paintBtn.textContent = i18n.t('editor.modePaint');
      paintBtn.classList.toggle('is-active', this.toolMode === 'paint');
    }
    if (zonesBtn) {
      zonesBtn.textContent = i18n.t('editor.zonesToggle');
      zonesBtn.classList.toggle('is-active', this.toolMode === 'zones');
    }
    if (panBtn) {
      panBtn.classList.toggle('is-active', this.toolMode === 'pan');
    }
  }

  _syncActiveTabVisibility() {
    if (typeof document === 'undefined') return;
    for (const btn of document.querySelectorAll('.editor-tab-btn')) {
      btn.classList.toggle('is-active', btn.getAttribute('data-ed-tab') === this.tab);
    }
    for (const [tabName, pane] of Object.entries(this._panes)) {
      if (pane) pane.classList.toggle('hidden', tabName !== this.tab);
    }
  }

  /**
   * Called on language toggle or external refresh — updates localized labels without
   * rebuilding the 59 pre-cached sprite DOM cards!
   */
  renderUi() {
    if (!this.active || !this.draft) return;
    this._ensurePersistentTabsDom();
    this._syncMapPaneTranslations();
    this._syncMapPaneState();
    this._refreshDynamicTabs();
    this._syncActiveTabVisibility();
    this.renderTopbarState();
  }

  _mkEl(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  /**
   * Build the 4 persistent tab containers ONCE (`Map`, `Setup`, `Goals`, `Logic`)
   * and all 59 pre-cached sprite cards ONCE with delegated click listeners.
   */
  _ensurePersistentTabsDom() {
    if (this._domInitialized || typeof document === 'undefined') return;
    const body = document.getElementById('editor-panel-body');
    if (!body) return;
    body.innerHTML = '';

    const mapPane = this._mkEl('div', 'option-col');
    const setupPane = this._mkEl('div', 'option-col hidden');
    const goalsPane = this._mkEl('div', 'option-col hidden');
    const logicPane = this._mkEl('div', 'option-col hidden');

    this._panes = {
      map: mapPane,
      setup: setupPane,
      goals: goalsPane,
      logic: logicPane,
    };

    this._buildPersistentMapPane(mapPane);
    body.append(mapPane, setupPane, goalsPane, logicPane);
    this._domInitialized = true;
  }

  _buildPersistentMapPane(container) {
    // Section A: Paint Mode Tools (Map Generator + Terrain Brushes + 59-Sprite Stamp Palette)
    const paintWrap = this._mkEl('div', 'option-col');

    // 1. Map Size + 4 Base Generators
    const genRow = this._mkEl('div', 'ed-row');
    const sizeSel = document.createElement('select');
    sizeSel.className = 'ed-input';
    for (const sz of [18, 22, 26, 30, 36]) {
      const opt = this._mkEl('option', '', `${sz}×${sz}`);
      opt.value = String(sz);
      sizeSel.appendChild(opt);
    }
    genRow.appendChild(sizeSel);

    const tplSel = document.createElement('select');
    tplSel.className = 'ed-input';
    const tplKeys = ['blank_meadow', 'crossroads_mofussil', 'canal_ghat_town', 'dense_urban_grid'];
    for (const tpl of tplKeys) {
      const opt = this._mkEl('option', '', i18n.t(`editor.tpl.${tpl}`));
      opt.value = tpl;
      opt.setAttribute('data-tpl-i18n', `editor.tpl.${tpl}`);
      tplSel.appendChild(opt);
    }
    genRow.appendChild(tplSel);

    const applyBtn = this._mkEl('button', 'pixel-btn pixel-btn-gold', i18n.t('editor.applyTemplate'));
    applyBtn.type = 'button';
    applyBtn.addEventListener('click', () => {
      if (!this.draft) return;
      this._pushUndo();
      const fresh = makeBaseDraft(Number(sizeSel.value), tplSel.value);
      this.draft.size = fresh.size;
      this.draft.map = fresh.map;
      this.draft.initialPlayerBuildings = [];
      this._rebuildScene();
      if (this.renderer) this.renderer.centerOnMap();
      this._setStatus(i18n.t('editor.templateApplied'));
    });
    genRow.appendChild(applyBtn);
    paintWrap.appendChild(genRow);

    // 2. Terrain Brushes (delegated click)
    const terrainHdr = this._mkEl('div', 'ed-label', i18n.t('editor.terrainBrushes'));
    const tRow = this._mkEl('div', 'ed-chip-grid');
    const terrainList = ['empty_land', 'road', 'water', 'sea', 'plaza', 'vacant_lot', 'city_dev_lot', 'eraser'];
    for (const tb of terrainList) {
      const b = this._mkEl('button', 'pixel-btn ed-chip', i18n.t(`editor.brush.${tb}`));
      b.type = 'button';
      b.setAttribute('data-terrain-brush', tb);
      tRow.appendChild(b);
    }
    tRow.addEventListener('click', (e) => {
      const hit = e.target?.closest?.('[data-terrain-brush]');
      if (!hit) return;
      this.brushKind = 'terrain';
      this._lastPaintBrushKind = 'terrain';
      this.terrainBrush = hit.getAttribute('data-terrain-brush');
      this.toolMode = 'paint';
      this.showDistricts = false;
      this._syncSceneOverlayFlags();
      this._syncMapPaneState();
      this.renderTopbarState();
    });
    paintWrap.append(terrainHdr, tRow);

    // 3. 71-Sprite Stamp Palette (Filter chips + Options + 71 pre-cached cards built ONCE)
    const stampHdr = this._mkEl('div', 'ed-label', i18n.t('editor.stampPalette'));
    const fRow = this._mkEl('div', 'ed-row');
    for (const flt of ['bd', 'city', 'civic', 'nature', 'player']) {
      const b = this._mkEl('button', 'pixel-btn ed-chip', i18n.t(`editor.filter.${flt}`));
      b.type = 'button';
      b.setAttribute('data-stamp-filter', flt);
      fRow.appendChild(b);
    }
    fRow.addEventListener('click', (e) => {
      const hit = e.target?.closest?.('[data-stamp-filter]');
      if (!hit) return;
      this.stampFilter = hit.getAttribute('data-stamp-filter');
      this._syncMapPaneState();
    });

    const optRow = this._mkEl('div', 'ed-row');
    const rotBtn = this._mkEl('button', 'pixel-btn ed-chip', `↻ ${this.stampFacing.toUpperCase()}`);
    rotBtn.type = 'button';
    rotBtn.addEventListener('click', () => {
      this.stampFacing = this.stampFacing === 'sw' ? 'se' : 'sw';
      this._syncMapPaneState();
    });

    const leaseBtn = this._mkEl('button', 'pixel-btn ed-chip', i18n.t('editor.stampLeasable'));
    leaseBtn.type = 'button';
    leaseBtn.addEventListener('click', () => {
      this.stampLeasable = !this.stampLeasable;
      this._syncSceneOverlayFlags();
      this._syncMapPaneState();
    });

    const cDaysLabel = this._mkEl('span', 'ed-inline-lbl', i18n.t('editor.stampBuildDays'));
    const cDaysInput = document.createElement('input');
    cDaysInput.type = 'number';
    cDaysInput.min = '0';
    cDaysInput.max = '9';
    cDaysInput.value = String(this.stampBuildDays);
    cDaysInput.className = 'ed-input ed-num-sm';
    cDaysInput.addEventListener('change', () => {
      this.stampBuildDays = Math.max(0, Math.min(9, Math.round(Number(cDaysInput.value) || 0)));
      cDaysInput.value = String(this.stampBuildDays);
    });
    optRow.append(rotBtn, leaseBtn, cDaysLabel, cDaysInput);

    // Pre-build all 71 sprite buttons ONCE using cached data URLs!
    const pal = this._mkEl('div', 'ed-sprite-grid');
    const stampCardMap = new Map();
    for (const sk of ORDERED_71_STAMPS) {
      const grps = STAMP_GROUPS_BY_KEY.get(sk) || ['bd'];
      const btn = this._mkEl('button', 'ed-sprite-btn');
      btn.type = 'button';
      btn.setAttribute('data-stamp-key', sk);
      btn.setAttribute('data-stamp-groups', grps.join(' '));
      btn.title = i18n.t(`buildings.${sk}.name`);

      const dataUrl = this._thumbCache.get(sk);
      if (dataUrl) {
        const img = document.createElement('img');
        img.className = 'ed-sprite-thumb pixel-art';
        img.src = dataUrl;
        img.alt = '';
        img.decoding = 'async';
        btn.appendChild(img);
      } else {
        const cv = document.createElement('canvas');
        cv.width = 36;
        cv.height = 36;
        cv.className = 'pixel-art';
        drawBuildingThumbnail(cv, sk);
        btn.appendChild(cv);
      }

      const lbl = this._mkEl('span', 'ed-sprite-name', i18n.t(`buildings.${sk}.name`));
      btn.appendChild(lbl);
      pal.appendChild(btn);
      stampCardMap.set(sk, { btn, lbl });
    }

    pal.addEventListener('click', (e) => {
      const hit = e.target?.closest?.('[data-stamp-key]');
      if (!hit) return;
      this.stampKey = hit.getAttribute('data-stamp-key');
      this.brushKind = 'stamp';
      this._lastPaintBrushKind = 'stamp';
      this.toolMode = 'paint';
      this.showDistricts = false;
      this._syncSceneOverlayFlags();
      this._syncMapPaneState();
      this.renderTopbarState();
    });

    paintWrap.append(stampHdr, fRow, optRow, pal);

    // Section B: Zones Mode Tools (5 District Zone Brushes)
    const zonesWrap = this._mkEl('div', 'option-col hidden');
    const zoneHdr = this._mkEl('div', 'ed-label', i18n.t('editor.zoneBrushes'));
    const zRow = this._mkEl('div', 'ed-chip-grid');
    const zoneBrushMap = new Map();
    for (const d of config.DISTRICT_TYPES) {
      const b = this._mkEl('button', 'pixel-btn ed-chip ed-zone-brush-btn');
      b.type = 'button';
      b.setAttribute('data-zone-brush', d);
      const swatch = createDistrictSwatch(d);
      const lbl = this._mkEl('span', 'zone-brush-label', i18n.t(`district.${d}.name`));
      b.append(swatch, lbl);
      zRow.appendChild(b);
      zoneBrushMap.set(d, { btn: b, swatch, lbl });
    }
    zRow.addEventListener('click', (e) => {
      const hit = e.target?.closest?.('[data-zone-brush]');
      if (!hit) return;
      this.districtBrush = hit.getAttribute('data-zone-brush');
      this.brushKind = 'district';
      this.toolMode = 'zones';
      this.showDistricts = true;
      this._syncSceneOverlayFlags();
      this._syncMapPaneState();
      this.renderTopbarState();
    });
    zonesWrap.append(zoneHdr, zRow);

    container.append(paintWrap, zonesWrap);

    this._mapRefs = {
      paintWrap,
      zonesWrap,
      sizeSel,
      tplSel,
      applyBtn,
      terrainHdr,
      tRow,
      stampHdr,
      fRow,
      rotBtn,
      leaseBtn,
      cDaysLabel,
      cDaysInput,
      pal,
      stampCardMap,
      zoneHdr,
      zRow,
      zoneBrushMap,
    };
  }

  _syncMapPaneTranslations() {
    const r = this._mapRefs;
    if (!r || !r.paintWrap) return;

    for (const opt of r.tplSel.querySelectorAll('option[data-tpl-i18n]')) {
      opt.textContent = i18n.t(opt.getAttribute('data-tpl-i18n'));
    }
    r.applyBtn.textContent = i18n.t('editor.applyTemplate');
    r.terrainHdr.textContent = i18n.t('editor.terrainBrushes');
    for (const b of r.tRow.querySelectorAll('[data-terrain-brush]')) {
      b.textContent = i18n.t(`editor.brush.${b.getAttribute('data-terrain-brush')}`);
    }
    r.stampHdr.textContent = i18n.t('editor.stampPalette');
    for (const b of r.fRow.querySelectorAll('[data-stamp-filter]')) {
      b.textContent = i18n.t(`editor.filter.${b.getAttribute('data-stamp-filter')}`);
    }
    r.leaseBtn.textContent = i18n.t('editor.stampLeasable');
    r.cDaysLabel.textContent = i18n.t('editor.stampBuildDays');
    for (const [sk, entry] of r.stampCardMap.entries()) {
      const name = i18n.t(`buildings.${sk}.name`);
      entry.btn.title = name;
      entry.lbl.textContent = name;
    }
    r.zoneHdr.textContent = i18n.t('editor.zoneBrushes');
    for (const [d, entry] of r.zoneBrushMap.entries()) {
      entry.lbl.textContent = i18n.t(`district.${d}.name`);
    }
  }

  _syncMapPaneState() {
    const r = this._mapRefs;
    if (!r || !r.paintWrap) return;

    const inZones = this.toolMode === 'zones';
    r.paintWrap.classList.toggle('hidden', inZones);
    r.zonesWrap.classList.toggle('hidden', !inZones);

    if (this.draft) {
      r.sizeSel.value = String(this.draft.size);
    }

    for (const b of r.tRow.querySelectorAll('[data-terrain-brush]')) {
      const tb = b.getAttribute('data-terrain-brush');
      b.classList.toggle('is-active', this.brushKind === 'terrain' && this.terrainBrush === tb);
    }

    for (const b of r.fRow.querySelectorAll('[data-stamp-filter]')) {
      b.classList.toggle('is-active', b.getAttribute('data-stamp-filter') === this.stampFilter);
    }

    r.rotBtn.textContent = `↻ ${this.stampFacing.toUpperCase()}`;
    r.leaseBtn.classList.toggle('is-active', this.stampLeasable);
    r.cDaysInput.value = String(this.stampBuildDays);

    for (const [sk, entry] of r.stampCardMap.entries()) {
      const grps = (entry.btn.getAttribute('data-stamp-groups') || '').split(' ');
      entry.btn.classList.toggle('hidden', !grps.includes(this.stampFilter));
      entry.btn.classList.toggle('is-active', this.brushKind === 'stamp' && this.stampKey === sk);
    }

    for (const b of r.zRow.querySelectorAll('[data-zone-brush]')) {
      const d = b.getAttribute('data-zone-brush');
      b.classList.toggle('is-active', this.districtBrush === d);
    }
  }

  _refreshDynamicTabs() {
    if (!this.draft || !this._panes.setup) return;
    this._panes.setup.innerHTML = '';
    this._renderTabSetup(this._panes.setup);

    this._panes.goals.innerHTML = '';
    this._renderTabGoals(this._panes.goals);

    this._panes.logic.innerHTML = '';
    this._renderTabLogic(this._panes.logic);
  }

  _renderTabSetup(container) {
    const addText = (labelKey, getVal, setVal) => {
      container.appendChild(this._mkEl('div', 'ed-label', i18n.t(labelKey)));
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'ed-input';
      inp.value = getVal();
      inp.addEventListener('input', () => setVal(inp.value));
      container.appendChild(inp);
    };

    const titleObj =
      typeof this.draft.title === 'object' ? this.draft.title : { en: this.draft.title || '', bn: '' };
    const briefObj =
      typeof this.draft.brief === 'object' ? this.draft.brief : { en: this.draft.brief || '', bn: '' };
    this.draft.title = titleObj;
    this.draft.brief = briefObj;

    addText('editor.titleEn', () => titleObj.en || '', (v) => {
      titleObj.en = v;
    });
    addText('editor.titleBn', () => titleObj.bn || '', (v) => {
      titleObj.bn = v;
    });
    addText('editor.briefEn', () => briefObj.en || '', (v) => {
      briefObj.en = v;
    });
    addText('editor.briefBn', () => briefObj.bn || '', (v) => {
      briefObj.bn = v;
    });

    const grid = this._mkEl('div', 'ed-form-grid');
    const st = this.draft.startingStats;
    const addNum = (labelKey, min, max, key) => {
      const wrap = this._mkEl('label', 'ed-field');
      wrap.appendChild(this._mkEl('span', 'ed-inline-lbl', i18n.t(labelKey)));
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = String(min);
      inp.max = String(max);
      inp.className = 'ed-input';
      inp.value = String(st[key] ?? min);
      inp.addEventListener('change', () => {
        st[key] = Math.max(min, Math.min(max, Math.round(Number(inp.value) || min)));
      });
      wrap.appendChild(inp);
      grid.appendChild(wrap);
    };

    addNum('hud.funds', 1000, 100000, 'funds');
    addNum('hud.trust', 0, 95, 'trust');
    addNum('hud.ikhlas', 50, 100, 'ikhlas');
    addNum('hud.oldMuslims', 0, 1500, 'oldMuslims');
    addNum('hud.newMuslims', 0, 500, 'newMuslims');
    container.appendChild(grid);

    container.appendChild(this._mkEl('div', 'ed-label', i18n.t('editor.startingMonth')));
    const mSel = document.createElement('select');
    mSel.className = 'ed-input';
    config.MONTH_KEYS.forEach((mk, i) => {
      const opt = this._mkEl('option', '', `${i + 1}. ${i18n.t(`month.${mk}`)}`);
      opt.value = String(i + 1);
      if ((this.draft.startingMonth || 1) === i + 1) opt.selected = true;
      mSel.appendChild(opt);
    });
    mSel.addEventListener('change', () => {
      this.draft.startingMonth = Number(mSel.value) || 1;
    });
    container.appendChild(mSel);

    container.appendChild(this._mkEl('div', 'ed-label', i18n.t('editor.unlockMode')));
    const uRow = this._mkEl('div', 'ed-row');
    for (const um of ['standard', 'starter6', 'custom']) {
      const btn = this._mkEl(
        'button',
        `pixel-btn ed-chip ${(this.draft.unlockMode || 'standard') === um ? 'is-active' : ''}`,
        i18n.t(`editor.unlock.${um}`)
      );
      btn.type = 'button';
      btn.addEventListener('click', () => {
        this.draft.unlockMode = um;
        if (
          um === 'custom' &&
          (!this.draft.initialUnlockedBuildings || this.draft.initialUnlockedBuildings.length === 0)
        ) {
          this.draft.initialUnlockedBuildings = [...scenarioIO.STARTER_6_BUILDINGS];
        }
        this._panes.setup.innerHTML = '';
        this._renderTabSetup(this._panes.setup);
      });
      uRow.appendChild(btn);
    }
    container.appendChild(uRow);

    if (this.draft.unlockMode === 'custom') {
      const uGrid = this._mkEl('div', 'ed-chip-grid');
      const set = new Set(this.draft.initialUnlockedBuildings || []);
      for (const bId of config.PLAYER_SPRITE_KEYS) {
        const chk = this._mkEl('label', 'ed-check-pill');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = set.has(bId);
        cb.addEventListener('change', () => {
          if (cb.checked) set.add(bId);
          else set.delete(bId);
          this.draft.initialUnlockedBuildings = Array.from(set);
        });
        chk.append(cb, document.createTextNode(` ${i18n.t(`buildings.${bId}.name`)}`));
        uGrid.appendChild(chk);
      }
      container.appendChild(uGrid);
    }
  }

  _renderTabGoals(container) {
    const vt =
      this.draft.victoryTargets ||
      (this.draft.victoryTargets = { maintainedStandards: { noBankDefault: true } });
    const ms = vt.maintainedStandards || (vt.maintainedStandards = { noBankDefault: true });

    container.appendChild(this._mkEl('div', 'ed-label', i18n.t('scenario.milestonesHeading')));

    const addGoalNum = (labelKey, key, defVal, min, max, targetObj = vt) => {
      const row = this._mkEl('div', 'ed-goal-row');
      const leftGroup = this._mkEl('label', 'ed-goal-left');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = Number(targetObj[key]) > 0;
      const lbl = this._mkEl('span', 'ed-inline-lbl', i18n.t(labelKey));
      leftGroup.append(cb, lbl);

      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = String(min);
      inp.max = String(max);
      inp.className = 'ed-input ed-num-sm';
      inp.value = String(Number(targetObj[key]) > 0 ? targetObj[key] : defVal);
      inp.disabled = !cb.checked;

      cb.addEventListener('change', () => {
        if (cb.checked) targetObj[key] = Number(inp.value) || defVal;
        else delete targetObj[key];
        inp.disabled = !cb.checked;
      });
      inp.addEventListener('change', () => {
        if (cb.checked) {
          targetObj[key] = Math.max(min, Math.min(max, Math.round(Number(inp.value) || defVal)));
          inp.value = String(targetObj[key]);
        }
      });
      row.append(leftGroup, inp);
      container.appendChild(row);
    };

    const addGoalToggle = (labelKey, isChecked, onChange) => {
      const row = this._mkEl('div', 'ed-goal-row');
      const leftGroup = this._mkEl('label', 'ed-goal-left');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = Boolean(isChecked);
      const lbl = this._mkEl('span', 'ed-inline-lbl', i18n.t(labelKey));
      cb.addEventListener('change', () => onChange(cb.checked));
      leftGroup.append(cb, lbl);
      row.appendChild(leftGroup);
      container.appendChild(row);
    };

    addGoalNum('editor.goal.popularity', 'popularity', 2500, 100, 500000, vt);
    addGoalNum('editor.goal.trust', 'trust', 50, 10, 100, vt);
    addGoalNum('editor.goal.minDistrictTrust', 'minDistrictTrust', 40, 10, 100, vt);
    addGoalNum('editor.goal.oldMuslims', 'oldMuslims', 140, 10, 5000, vt);
    addGoalNum('editor.goal.newMuslims', 'newMuslims', 15, 1, 1000, vt);

    addGoalToggle('editor.goal.waqfSelfSufficient', Boolean(vt.waqfSelfSufficient), (checked) => {
      if (checked) {
        vt.waqfSelfSufficient = true;
        vt.minActiveFacilitiesForWaqf = vt.minActiveFacilitiesForWaqf || 4;
      } else {
        delete vt.waqfSelfSufficient;
      }
    });

    addGoalToggle('goal.zeroActiveLoan', Boolean(vt.zeroActiveLoanGoal), (checked) => {
      if (checked) vt.zeroActiveLoanGoal = true;
      else delete vt.zeroActiveLoanGoal;
    });

    // Required Buildings list (1..6)
    container.appendChild(this._mkEl('div', 'ed-label', i18n.t('editor.goal.requiredBuildings')));
    const reqList = vt.requiredBuildings || (vt.requiredBuildings = []);
    reqList.forEach((rb, idx) => {
      const row = this._mkEl('div', 'ed-row');
      const sel = document.createElement('select');
      sel.className = 'ed-input';
      for (const bId of config.PLAYER_SPRITE_KEYS) {
        const opt = this._mkEl('option', '', i18n.t(`buildings.${bId}.name`));
        opt.value = bId;
        if (rb.id === bId) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', () => {
        rb.id = sel.value;
      });
      const cnt = document.createElement('input');
      cnt.type = 'number';
      cnt.min = '1';
      cnt.max = '20';
      cnt.value = String(rb.count || 1);
      cnt.className = 'ed-input ed-num-sm';
      cnt.addEventListener('change', () => {
        rb.count = Math.max(1, Math.min(20, Math.round(Number(cnt.value) || 1)));
      });
      const rm = this._mkEl('button', 'pixel-btn pixel-btn-danger ed-chip', '✕');
      rm.type = 'button';
      rm.addEventListener('click', () => {
        reqList.splice(idx, 1);
        this._panes.goals.innerHTML = '';
        this._renderTabGoals(this._panes.goals);
      });
      row.append(sel, cnt, rm);
      container.appendChild(row);
    });
    if (reqList.length < scenarioIO.MAX_REQUIRED_BUILDINGS) {
      const addBtn = this._mkEl('button', 'pixel-btn ed-chip', `+ ${i18n.t('editor.addBuildingGoal')}`);
      addBtn.type = 'button';
      addBtn.addEventListener('click', () => {
        reqList.push({ id: 'musalla', count: 1 });
        this._panes.goals.innerHTML = '';
        this._renderTabGoals(this._panes.goals);
      });
      container.appendChild(addBtn);
    }

    // Maintained Standards & Time Limit (flush-left checkbox + label, 68px input on right)
    container.appendChild(this._mkEl('div', 'ed-label', i18n.t('scenario.standardsHeading')));
    addGoalNum('editor.std.maintainIkhlas', 'ikhlas', 75, 50, 100, ms);
    addGoalToggle('goal.noBankDefault', ms.noBankDefault !== false, (checked) => {
      ms.noBankDefault = checked;
    });
    addGoalNum('editor.std.timeLimit', 'timeLimitDays', 20, 3, 180, ms);
  }

  _renderTabLogic(container) {
    const rules = this.draft.customRules || (this.draft.customRules = []);
    container.appendChild(this._mkEl('div', 'ed-note', i18n.t('editor.logicIntro')));

    rules.forEach((rule, idx) => {
      const card = this._mkEl('div', 'ed-rule-card');
      const hdr = this._mkEl('div', 'ed-row');
      hdr.appendChild(
        this._mkEl('strong', 'ed-inline-lbl', `${i18n.t('editor.ruleLabel')} #${idx + 1}`)
      );
      const rmBtn = this._mkEl('button', 'pixel-btn pixel-btn-danger ed-chip', '✕');
      rmBtn.type = 'button';
      rmBtn.addEventListener('click', () => {
        rules.splice(idx, 1);
        this._panes.logic.innerHTML = '';
        this._renderTabLogic(this._panes.logic);
      });
      hdr.appendChild(rmBtn);
      card.appendChild(hdr);

      const trigSel = document.createElement('select');
      trigSel.className = 'ed-input';
      for (const tr of scenarioIO.RULE_TRIGGERS) {
        const opt = this._mkEl('option', '', i18n.t(`editor.trig.${tr}`));
        opt.value = tr;
        if (rule.triggerType === tr) opt.selected = true;
        trigSel.appendChild(opt);
      }
      trigSel.addEventListener('change', () => {
        rule.triggerType = trigSel.value;
        this._panes.logic.innerHTML = '';
        this._renderTabLogic(this._panes.logic);
      });
      card.appendChild(trigSel);

      const trigParamRow = this._mkEl('div', 'ed-row');
      if (rule.triggerType === 'building_completed') {
        const bSel = document.createElement('select');
        bSel.className = 'ed-input';
        for (const bId of config.PLAYER_SPRITE_KEYS) {
          const opt = this._mkEl('option', '', i18n.t(`buildings.${bId}.name`));
          opt.value = bId;
          if (rule.triggerBuildingId === bId) opt.selected = true;
          bSel.appendChild(opt);
        }
        bSel.addEventListener('change', () => {
          rule.triggerBuildingId = bSel.value;
        });
        const cnt = document.createElement('input');
        cnt.type = 'number';
        cnt.min = '1';
        cnt.max = '20';
        cnt.className = 'ed-input ed-num-sm';
        cnt.value = String(rule.triggerCount || 1);
        cnt.addEventListener('change', () => {
          rule.triggerCount = Number(cnt.value) || 1;
        });
        trigParamRow.append(bSel, cnt);
      } else if (rule.triggerType !== 'ramadan_start') {
        const valInp = document.createElement('input');
        valInp.type = 'number';
        valInp.className = 'ed-input ed-num-sm';
        valInp.value = String(rule.triggerValue ?? 1);
        valInp.addEventListener('change', () => {
          rule.triggerValue = Number(valInp.value) || 0;
        });
        trigParamRow.appendChild(valInp);
      }

      const repSel = document.createElement('select');
      repSel.className = 'ed-input';
      for (const rm of scenarioIO.RULE_REPEAT_MODES) {
        const opt = this._mkEl('option', '', i18n.t(`editor.repeat.${rm}`));
        opt.value = rm;
        if (rule.repeatMode === rm) opt.selected = true;
        repSel.appendChild(opt);
      }
      repSel.addEventListener('change', () => {
        rule.repeatMode = repSel.value;
      });
      trigParamRow.appendChild(repSel);
      card.appendChild(trigParamRow);

      const actSel = document.createElement('select');
      actSel.className = 'ed-input';
      for (const act of scenarioIO.RULE_ACTIONS) {
        const opt = this._mkEl('option', '', i18n.t(`editor.act.${act}`));
        opt.value = act;
        if (rule.actionType === act) opt.selected = true;
        actSel.appendChild(opt);
      }
      actSel.addEventListener('change', () => {
        rule.actionType = actSel.value;
        this._panes.logic.innerHTML = '';
        this._renderTabLogic(this._panes.logic);
      });
      card.appendChild(actSel);

      const actParamRow = this._mkEl('div', 'ed-row');
      if (rule.actionType === 'set_weather') {
        const wSel = document.createElement('select');
        wSel.className = 'ed-input';
        for (const w of scenarioIO.WEATHER_CHOICES) {
          const opt = this._mkEl('option', '', i18n.t(`editor.weather.${w}`));
          opt.value = w;
          if (rule.actionWeather === w) opt.selected = true;
          wSel.appendChild(opt);
        }
        wSel.addEventListener('change', () => {
          rule.actionWeather = wSel.value;
        });
        const dInp = document.createElement('input');
        dInp.type = 'number';
        dInp.min = '1';
        dInp.max = '12';
        dInp.className = 'ed-input ed-num-sm';
        dInp.value = String(rule.actionDurationDays || 3);
        dInp.addEventListener('change', () => {
          rule.actionDurationDays = Math.max(1, Math.min(12, Number(dInp.value) || 3));
        });
        actParamRow.append(wSel, dInp);
      } else if (
        rule.actionType === 'shift_funds' ||
        rule.actionType === 'shift_trust' ||
        rule.actionType === 'shift_ikhlas'
      ) {
        const aInp = document.createElement('input');
        aInp.type = 'number';
        aInp.className = 'ed-input ed-num-sm';
        aInp.value = String(rule.actionAmount || 0);
        aInp.addEventListener('change', () => {
          rule.actionAmount = Number(aInp.value) || 0;
        });
        actParamRow.appendChild(aInp);
      } else if (rule.actionType === 'unlock_building') {
        const bSel = document.createElement('select');
        bSel.className = 'ed-input';
        for (const bId of config.PLAYER_SPRITE_KEYS) {
          const opt = this._mkEl('option', '', i18n.t(`buildings.${bId}.name`));
          opt.value = bId;
          if (rule.actionBuildingId === bId) opt.selected = true;
          bSel.appendChild(opt);
        }
        bSel.addEventListener('change', () => {
          rule.actionBuildingId = bSel.value;
        });
        actParamRow.appendChild(bSel);
      }
      if (actParamRow.childNodes.length > 0) card.appendChild(actParamRow);

      if (!rule.actionNotice || typeof rule.actionNotice !== 'object') {
        rule.actionNotice = { en: '', bn: '' };
      }
      const nEn = document.createElement('input');
      nEn.type = 'text';
      nEn.className = 'ed-input';
      nEn.placeholder = i18n.t('editor.noticeEnPlaceholder');
      nEn.value = rule.actionNotice.en || '';
      nEn.addEventListener('input', () => {
        rule.actionNotice.en = nEn.value;
      });
      const nBn = document.createElement('input');
      nBn.type = 'text';
      nBn.className = 'ed-input';
      nBn.placeholder = i18n.t('editor.noticeBnPlaceholder');
      nBn.value = rule.actionNotice.bn || '';
      nBn.addEventListener('input', () => {
        rule.actionNotice.bn = nBn.value;
      });
      card.append(nEn, nBn);

      container.appendChild(card);
    });

    if (rules.length < scenarioIO.MAX_CUSTOM_RULES) {
      const addRuleBtn = this._mkEl(
        'button',
        'pixel-btn pixel-btn-gold',
        `+ ${i18n.t('editor.addRule')}`
      );
      addRuleBtn.type = 'button';
      addRuleBtn.addEventListener('click', () => {
        rules.push({
          id: `rule_${Date.now()}_${rules.length + 1}`,
          triggerType: 'day_eq',
          triggerValue: 3,
          triggerBuildingId: 'musalla',
          triggerCount: 1,
          repeatMode: 'once',
          actionType: 'show_notice',
          actionWeather: 'monsoon',
          actionDurationDays: 3,
          actionAmount: 500,
          actionBuildingId: 'musalla',
          actionNotice: { en: '', bn: '' },
        });
        this._panes.logic.innerHTML = '';
        this._renderTabLogic(this._panes.logic);
      });
      container.appendChild(addRuleBtn);
    }
  }
}
