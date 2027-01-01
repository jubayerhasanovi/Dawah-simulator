/**
 * Interactive Bilingual Tutorial Controller for Dawah v2.7.0:
 *  - Tutorial 1: Core Basics (`tutorial_0` / Scenario 0 — 6 Steps)
 *      1. Camera Pan & Zoom
 *      2. Service First: Clean Water & Road Access
 *      3. Leased Corner Musalla (+ Empty Rent Lot & Neighborhood Walking Reach)
 *      4. Waqf Commercial Sustainability
 *      5. Popularity / Trust / Ikhlas & Inspecting Mosque Interior + Custom Name
 *      6. Gentle Dawah & Game Speed Controls (1× / 2× / 4×)
 *  - Tutorial 2: Stewardship & Growth (`tutorial_0_5` / Scenario 0.5 — 4 Steps)
 *      1. Dual Economy: Waqf Treasury vs. Locked Amanah Pool
 *      2. Masjid Staff & Monthly Hadiya (+ Leased Rent & 6-Day Grace Period)
 *      3. Building Upgrades (100% Waqf, 50/50 Split, Community Sadaqah Drive + Donation Fatigue)
 *      4. Planning Around Jumu'ah, Ramadan & Two-Level Eid
 *
 * PC & Mobile Tooltip Positioning Engine:
 *  - Validates `getBoundingClientRect()` targets strictly (rejecting hidden, 0×0, `(0,0)` collapsed,
 *    or offscreen rects) and falls back gracefully to a centered / bottom-center floating card
 *    instead of pinning to the top ceiling.
 *  - Auto-flips the prompt card *below* targets in the upper half of the viewport and *above*
 *    targets in the lower half, strictly clamped within `16px` of all screen edges.
 *  - Strictly ZERO Tasweer.
 */

import * as i18n from './i18n.js';
import { gridToWorld } from './renderer.js';

const EDGE_MARGIN = 16;

function rectsOverlapWithMargin(a, b, margin = 8) {
  return !(
    a.right + margin <= b.left ||
    a.left - margin >= b.right ||
    a.bottom + margin <= b.top ||
    a.top - margin >= b.bottom
  );
}

function clampEdge(val, minVal, maxVal) {
  const hi = Math.max(minVal, maxVal);
  return Math.max(minVal, Math.min(hi, val));
}

export class TutorialController {
  constructor({ renderer = null, onComplete = null, onSkip = null, onAutoCloseBuildMenu = null } = {}) {
    this.renderer = renderer;
    this.onComplete = onComplete;
    this.onSkip = onSkip;
    this.onAutoCloseBuildMenu = onAutoCloseBuildMenu;

    this.active = false;
    this.scenarioId = 'tutorial_0';
    this.totalSteps = 6;
    this.collapsed = false;
    this.step = 1;
    this.hints = null;

    // Tutorial 1 (`tutorial_0`) progress flags
    this.panned = false;
    this.zoomed = false;
    this.waterPlaced = false;
    this.waterDone = false;
    this.musallaPlaced = false;
    this.waqfPlaced = false;
    this.mosqueInspected = false;
    this.interiorViewed = false;
    this.mosqueRenamed = false;
    this.dawahPlaced = false;
    this.dawahDone = false;

    // Tutorial 2 (`tutorial_0_5`) progress flags
    this.hadiyaReviewed = false;
    this.upgradeStarted = false;
    this.maktabPlaced = false;
    this.maktabDone = false;

    this._lastScene = null;
    this._lastSelectedId = null;
    this._lastActiveCat = 'masjids';
    this._buildMenuOpen = false;
    this._buildTrayOpen = false;
    this._pendingValidForId = null;
    this._spotlitEls = [];
    this._primaryTargetEl = null;
    this._framedStepKey = '';
    this._camGoal = null;
    this._bound = false;

    // Drag & smart positioning state (strictly positioned ONCE per step/UI change & debounced resize — NEVER in RAF!)
    this._userPinnedPos = null;
    this._lastPositionedStep = 0;
    this._lastPositionLayoutKey = '';
    this._resizeDebounceTimer = null;
    this._dragging = false;
    this._dragPointerId = null;
    this._dragOffsetX = 0;
    this._dragOffsetY = 0;

    this._onNextClick = () => this.nextStep();
    this._onSkipClick = () => this.skip();
    this._onCollapseClick = () => this.toggleCollapse();
    this._onWindowResize = () => {
      if (!this.active) return;
      if (this._resizeDebounceTimer) clearTimeout(this._resizeDebounceTimer);
      this._resizeDebounceTimer = setTimeout(() => {
        this._resizeDebounceTimer = null;
        if (this.active) {
          this.positionCalloutOnce({ force: true });
        }
      }, 130);
    };
  }

  setRenderer(renderer) {
    this.renderer = renderer;
  }

  _bindDom() {
    if (this._bound || typeof document === 'undefined') return;
    document.getElementById('btn-tutorial-next')?.addEventListener('click', this._onNextClick);
    document.getElementById('btn-tutorial-skip')?.addEventListener('click', this._onSkipClick);
    document.getElementById('btn-tutorial-collapse')?.addEventListener('click', this._onCollapseClick);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', this._onWindowResize);
    }

    const header = document.getElementById('tutorial-drag-header');
    const callout = document.getElementById('tutorial-callout');
    if (header && callout) {
      const startDrag = (clientX, clientY, pointerId = null) => {
        const stage = document.getElementById('viewport-stage') || callout.parentElement;
        if (!stage) return;
        const cRect = callout.getBoundingClientRect();
        this._dragging = true;
        this._dragPointerId = pointerId;
        this._dragOffsetX = clientX - cRect.left;
        this._dragOffsetY = clientY - cRect.top;
        callout.classList.add('is-dragging');
      };

      const moveDrag = (clientX, clientY) => {
        if (!this._dragging) return;
        const stage = document.getElementById('viewport-stage') || callout.parentElement;
        if (!stage) return;
        const sRect = stage.getBoundingClientRect();
        const cW = callout.offsetWidth || 295;
        const cH = callout.offsetHeight || 126;
        const isFixed = callout.classList.contains('is-over-modal');
        const originX = isFixed ? 0 : sRect.left;
        const originY = isFixed ? 0 : sRect.top;
        const boundW = isFixed ? (window.innerWidth || sRect.width) : sRect.width;
        const boundH = isFixed ? (window.innerHeight || sRect.height) : sRect.height;
        const nextLeft = clampEdge(
          Math.round(clientX - originX - this._dragOffsetX),
          EDGE_MARGIN,
          boundW - cW - EDGE_MARGIN
        );
        const nextTop = clampEdge(
          Math.round(clientY - originY - this._dragOffsetY),
          EDGE_MARGIN,
          boundH - cH - EDGE_MARGIN
        );
        this._applyCalloutCoords(callout, nextLeft, nextTop);
        this._userPinnedPos = { left: nextLeft, top: nextTop };
      };

      const endDrag = () => {
        if (!this._dragging) return;
        this._dragging = false;
        this._dragPointerId = null;
        callout.classList.remove('is-dragging');
      };

      if (typeof window !== 'undefined' && 'PointerEvent' in window) {
        header.addEventListener('pointerdown', (e) => {
          if (e.target?.closest?.('button')) return;
          e.preventDefault();
          startDrag(e.clientX, e.clientY, e.pointerId);
          try {
            header.setPointerCapture?.(e.pointerId);
          } catch {
            // Ignore capture failure
          }
        });
        header.addEventListener('pointermove', (e) => {
          if (!this._dragging || (this._dragPointerId !== null && e.pointerId !== this._dragPointerId)) return;
          e.preventDefault();
          moveDrag(e.clientX, e.clientY);
        });
        header.addEventListener('pointerup', endDrag);
        header.addEventListener('pointercancel', endDrag);
      } else if (typeof window !== 'undefined') {
        header.addEventListener(
          'touchstart',
          (e) => {
            if (e.target?.closest?.('button') || !e.touches[0]) return;
            e.preventDefault();
            startDrag(e.touches[0].clientX, e.touches[0].clientY);
          },
          { passive: false }
        );
        window.addEventListener(
          'touchmove',
          (e) => {
            if (!this._dragging || !e.touches[0]) return;
            e.preventDefault();
            moveDrag(e.touches[0].clientX, e.touches[0].clientY);
          },
          { passive: false }
        );
        window.addEventListener('touchend', endDrag);
      }
    }

    this._bound = true;
  }

  _applyCalloutCoords(callout, left, top) {
    callout.style.left = `${left}px`;
    callout.style.top = `${top}px`;
    callout.style.right = 'auto';
    callout.style.bottom = 'auto';
  }

  toggleCollapse() {
    this.collapsed = !this.collapsed;
    if (typeof document !== 'undefined') {
      const callout = document.getElementById('tutorial-callout');
      const btn = document.getElementById('btn-tutorial-collapse');
      if (callout) {
        callout.classList.toggle('is-collapsed', this.collapsed);
      }
      if (btn) {
        btn.setAttribute('aria-expanded', this.collapsed ? 'false' : 'true');
      }
      if (callout && !callout.classList.contains('hidden')) {
        this.positionCalloutOnce({ force: true, keepUserPinIfClear: true });
      }
    }
  }

  start(scenarioDef, scene, uiCtx = {}) {
    this._bindDom();
    if (uiCtx.renderer) this.renderer = uiCtx.renderer;
    this.active = Boolean(scenarioDef?.isTutorial);
    this.scenarioId = scenarioDef?.id || 'tutorial_0';
    this.totalSteps = this.scenarioId === 'tutorial_0_5' ? 4 : 6;
    this.collapsed = false;
    this.step = 1;
    this._userPinnedPos = null;
    this._lastPositionedStep = 0;
    this._lastPositionLayoutKey = '';
    this._framedStepKey = '';
    this._camGoal = null;
    this.hints = scenarioDef?.tutorialHints || null;

    this.panned = false;
    this.zoomed = false;
    this.waterPlaced = false;
    this.waterDone = false;
    this.musallaPlaced = false;
    this.waqfPlaced = false;
    this.mosqueInspected = false;
    this.interiorViewed = false;
    this.mosqueRenamed = false;
    this.dawahPlaced = false;
    this.dawahDone = false;

    this.hadiyaReviewed = false;
    this.upgradeStarted = false;
    this.maktabPlaced = false;
    this.maktabDone = false;

    this._lastScene = scene || null;
    this._lastSelectedId = uiCtx.selectedCatalogId || null;
    this._lastActiveCat = uiCtx.activeCategory || 'masjids';
    this._buildMenuOpen = Boolean(uiCtx.buildMenuOpen);
    this._buildTrayOpen = Boolean(uiCtx.buildTrayOpen);
    this._pendingValidForId = null;

    if (typeof document !== 'undefined') {
      const callout = document.getElementById('tutorial-callout');
      const btn = document.getElementById('btn-tutorial-collapse');
      callout?.classList.remove('is-collapsed', 'is-over-modal');
      document.getElementById('tutorial-ui-arrow')?.classList.remove('is-over-modal');
      btn?.setAttribute('aria-expanded', 'true');
    }

    if (!this.active) {
      this.stop(scene);
      return;
    }

    this.syncProgressFromScene(scene);
    this.refresh(scene, uiCtx);
  }

  stop(scene = this._lastScene) {
    this.active = false;
    this._dragging = false;
    this._camGoal = null;
    if (this._resizeDebounceTimer) {
      clearTimeout(this._resizeDebounceTimer);
      this._resizeDebounceTimer = null;
    }
    this._clearSpotlights();
    this._hideUiArrow();
    if (scene) {
      scene.tutorialHighlight = null;
    }
    if (typeof document !== 'undefined') {
      const callout = document.getElementById('tutorial-callout');
      callout?.classList.remove('is-over-modal');
      callout?.classList.add('hidden');
      document.getElementById('tutorial-ui-arrow')?.classList.remove('is-over-modal');
    }
  }

  isActive() {
    return this.active;
  }

  getStep() {
    return this.step;
  }

  /**
   * Block map Tap-to-Inspect modal ONLY while actively executing a guided placement step.
   * Keep Tap-to-Inspect ENABLED on mosque-inspection steps (`tutorial_0` Step 5, `tutorial_0_5` Steps 2 & 3)!
   */
  shouldBlockInspectTap() {
    if (!this.active) return false;
    if (this.scenarioId === 'tutorial_0_5') {
      if (this.step === 4 && !this.maktabPlaced) return true;
      return false;
    }
    if (this.step === 2 && !this.waterPlaced) return true;
    if (this.step === 3 && !this.musallaPlaced) return true;
    if (this.step === 4 && !this.waqfPlaced) return true;
    if (this.step === 6 && !this.dawahPlaced) return true;
    return false;
  }

  getRecommendedPlacementForCatalog(buildingId) {
    if (!this.active || !this.hints) return null;
    if (this.scenarioId === 'tutorial_0_5') {
      if (this.step === 4 && buildingId === 'maktab' && this.hints.maktabTile) {
        return this.hints.maktabTile;
      }
      return null;
    }
    if (this.step === 2 && buildingId === 'water_station' && this.hints.waterTile) return this.hints.waterTile;
    if (this.step === 3 && buildingId === 'musalla' && this.hints.leaseTile) return this.hints.leaseTile;
    if (this.step === 4 && buildingId === 'waqf_shop' && this.hints.waqfTile) return this.hints.waqfTile;
    if (this.step === 6 && buildingId === 'dawah_stall' && this.hints.dawahTile) return this.hints.dawahTile;
    return null;
  }

  _isCurrentStepNonBuild() {
    if (this.scenarioId === 'tutorial_0_5') {
      if (this.step === 1 || this.step === 2 || this.step === 3) return true;
      if (this.step === 4 && this.maktabPlaced) return true;
      return false;
    }
    if (this.step === 1 || this.step === 5) return true;
    if (this.step === 2 && this.waterPlaced) return true;
    if (this.step === 6 && this.dawahPlaced) return true;
    return false;
  }

  _autoCloseMenuIfNeeded() {
    if (this._buildMenuOpen && typeof this.onAutoCloseBuildMenu === 'function') {
      this._buildMenuOpen = false;
      this._buildTrayOpen = false;
      this.onAutoCloseBuildMenu();
    }
  }

  skip() {
    const sc = this._lastScene;
    const finishedId = this.scenarioId;
    this.stop(sc);
    if (typeof this.onSkip === 'function') {
      this.onSkip(finishedId);
    }
  }

  nextStep() {
    if (!this.active) return;
    if (this.step >= this.totalSteps) {
      const sc = this._lastScene;
      const finishedId = this.scenarioId;
      this.stop(sc);
      if (typeof this.onComplete === 'function') {
        this.onComplete(finishedId);
      }
      return;
    }
    this.step += 1;
    this._userPinnedPos = null;
    if (this._isCurrentStepNonBuild()) {
      this._autoCloseMenuIfNeeded();
    }
    this.refresh(this._lastScene, {
      selectedCatalogId: this._lastSelectedId,
      activeCategory: this._lastActiveCat,
    });
  }

  onCameraPan() {
    this._camGoal = null;
    if (!this.active || this.scenarioId !== 'tutorial_0' || this.step !== 1 || this.panned) return;
    this.panned = true;
    this.refresh(this._lastScene);
  }

  onCameraZoom() {
    this._camGoal = null;
    if (!this.active || this.scenarioId !== 'tutorial_0' || this.step !== 1 || this.zoomed) return;
    this.zoomed = true;
    this.refresh(this._lastScene);
  }

  onCategoryChanged(cat) {
    this._lastActiveCat = cat;
    this._buildMenuOpen = true;
    this._buildTrayOpen = true;
    if (this.active) this.refresh(this._lastScene);
  }

  onBuildMenuChanged({ menuOpen, trayOpen, activeCategory } = {}) {
    if (menuOpen !== undefined) this._buildMenuOpen = Boolean(menuOpen);
    if (trayOpen !== undefined) this._buildTrayOpen = Boolean(trayOpen);
    if (activeCategory !== undefined) this._lastActiveCat = activeCategory;
    if (this.active) this.refresh(this._lastScene);
  }

  onCatalogSelected(id) {
    this._lastSelectedId = id;
    if (this.active) this.refresh(this._lastScene);
  }

  onBuildingInspected(building) {
    if (!this.active || !building) return;
    const defId = building.defId || building.spriteKey;
    if (defId === 'musalla' || defId === 'neighborhood_masjid' || defId === 'grand_masjid') {
      this.mosqueInspected = true;
      if (this.scenarioId === 'tutorial_0_5' && this.step === 2) {
        this.hadiyaReviewed = true;
      }
      this.refresh(this._lastScene);
    }
  }

  onInteriorToggled(expanded = false) {
    if (!this.active) return;
    if (expanded) {
      this.interiorViewed = true;
      this.refresh(this._lastScene);
    }
  }

  onMasjidRenamed(newName = '') {
    if (!this.active) return;
    if (String(newName || '').trim().length > 0) {
      this.mosqueRenamed = true;
      this.refresh(this._lastScene);
    }
  }

  onHadiyaTierChanged() {
    if (!this.active) return;
    this.hadiyaReviewed = true;
    if (this.scenarioId === 'tutorial_0_5' && this.step === 2) {
      this.step = 3;
      this._userPinnedPos = null;
    }
    this.refresh(this._lastScene);
  }

  onUpgradeInitiated() {
    if (!this.active) return;
    this.upgradeStarted = true;
    if (this.scenarioId === 'tutorial_0_5' && this.step === 3) {
      this.step = 4;
      this._userPinnedPos = null;
    }
    this.refresh(this._lastScene);
  }

  onBuildingInfoModalClosed() {
    if (this.active) this.refresh(this._lastScene);
  }

  onBuildingPlaced(building, scene) {
    if (!this.active || !building) return;
    this._lastScene = scene || this._lastScene;
    this._lastSelectedId = null;
    this._pendingValidForId = null;
    this._autoCloseMenuIfNeeded();
    this.syncProgressFromScene(this._lastScene);

    if (this.scenarioId === 'tutorial_0') {
      if (building.defId === 'musalla' && this.step === 3) {
        this.step = 4;
        this._userPinnedPos = null;
      } else if (building.defId === 'waqf_shop' && this.step === 4) {
        this.step = 5;
        this._userPinnedPos = null;
      }
    }
    this.refresh(this._lastScene);
  }

  onHalfDayTick(scene) {
    if (!this.active) return;
    this._lastScene = scene || this._lastScene;
    const prevWaterDone = this.waterDone;
    const prevDawahDone = this.dawahDone;
    const prevMaktabDone = this.maktabDone;
    this.syncProgressFromScene(this._lastScene);

    if (this.scenarioId === 'tutorial_0') {
      if (!prevWaterDone && this.waterDone && this.step === 2) {
        this.step = 3;
        this._userPinnedPos = null;
      }
      if (!prevDawahDone && this.dawahDone && this.step === 6) {
        const sc = this._lastScene;
        const finishedId = this.scenarioId;
        this.stop(sc);
        if (typeof this.onComplete === 'function') {
          this.onComplete(finishedId);
        }
        return;
      }
    } else if (this.scenarioId === 'tutorial_0_5') {
      if (!prevMaktabDone && this.maktabDone && this.step === 4) {
        const sc = this._lastScene;
        const finishedId = this.scenarioId;
        this.stop(sc);
        if (typeof this.onComplete === 'function') {
          this.onComplete(finishedId);
        }
        return;
      }
    }
    if (
      prevWaterDone !== this.waterDone ||
      prevDawahDone !== this.dawahDone ||
      prevMaktabDone !== this.maktabDone
    ) {
      this.refresh(this._lastScene);
    }
  }

  syncProgressFromScene(scene) {
    if (!scene?.structures) return;
    const player = scene.structures.filter((s) => s.isPlayer);
    const has = (id) => player.find((b) => b.defId === id);

    const w = has('water_station');
    this.waterPlaced = Boolean(w);
    this.waterDone = Boolean(w && !w.isConstructing && (w.constructionDaysLeft ?? 0) <= 0);

    const mus = has('musalla');
    this.musallaPlaced = Boolean(mus);
    if (mus && mus.customName) this.mosqueRenamed = true;

    this.waqfPlaced = Boolean(has('waqf_shop'));

    const d = has('dawah_stall');
    this.dawahPlaced = Boolean(d);
    this.dawahDone = Boolean(d && !d.isConstructing && (d.constructionDaysLeft ?? 0) <= 0);

    const nm = has('neighborhood_masjid');
    if (nm && ((nm.upgradesPurchased && nm.upgradesPurchased.length > 0) || nm.activeUpgradeDrive)) {
      this.upgradeStarted = true;
    }

    const mk = has('maktab');
    this.maktabPlaced = Boolean(mk);
    this.maktabDone = Boolean(mk && !mk.isConstructing && (mk.constructionDaysLeft ?? 0) <= 0);
  }

  _clearSpotlights() {
    for (const node of this._spotlitEls) {
      node?.classList?.remove('tutorial-spotlight', 'tutorial-highlight-pulse');
    }
    this._spotlitEls = [];
    this._primaryTargetEl = null;
  }

  _addSpotlight(selector, { primary = false } = {}) {
    if (typeof document === 'undefined') return;
    const callout = typeof document !== 'undefined' ? document.getElementById('tutorial-callout') : null;
    const nodes = document.querySelectorAll(selector);
    for (const node of nodes) {
      node.classList.add('tutorial-spotlight', 'tutorial-highlight-pulse');
      this._spotlitEls.push(node);
      const isInsideCallout = Boolean(callout && (node === callout || callout.contains?.(node)));
      if (primary && !isInsideCallout && !this._primaryTargetEl) {
        this._primaryTargetEl = node;
      }
      if (node.classList.contains('building-card') && typeof node.scrollIntoView === 'function') {
        try {
          node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        } catch {
          // Ignore scrollIntoView errors in headless environments
        }
      }
    }
    if (!this._primaryTargetEl && this._spotlitEls.length > 0) {
      const firstExternal = this._spotlitEls.find(
        (n) => !(callout && (n === callout || callout.contains?.(n)))
      );
      if (firstExternal) {
        this._primaryTargetEl = firstExternal;
      }
    }
  }

  _hideUiArrow() {
    if (typeof document === 'undefined') return;
    document.getElementById('tutorial-ui-arrow')?.classList.add('hidden');
  }

  _scheduleSmoothCameraFrame(stepKey, tile) {
    if (!tile || !this.renderer || this._framedStepKey === stepKey) return;
    this._framedStepKey = stepKey;
    const sz = tile.size || 1;
    const world = gridToWorld(tile.gx + sz * 0.5, tile.gy + sz * 0.5, this.renderer.resolutionMode);
    this._camGoal = {
      x: world.x,
      y: world.y + (this.renderer.tileMetrics?.halfH || 16),
    };
  }

  _isBuildingInfoModalVisible() {
    if (typeof document === 'undefined') return false;
    const modal = document.getElementById('building-info-modal');
    return Boolean(modal && !modal.classList.contains('hidden'));
  }

  /**
   * Validate a DOM element's `getBoundingClientRect()` strictly:
   * returns stage/viewport-local rect ONLY if visible, non-zero, not collapsed at `(0, 0)`,
   * and onscreen inside `bounds`.
   */
  _measureValidElementRect(el, originX, originY, boundW, boundH) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    if (el.closest?.('.hidden')) return null;
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      try {
        const cs = window.getComputedStyle(el);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0')) {
          return null;
        }
      } catch {
        // Ignore computed-style errors in minimal DOM stubs
      }
    }
    const r = el.getBoundingClientRect();
    if (!r || !(r.width > 0) || !(r.height > 0)) return null;
    if (r.left === 0 && r.top === 0 && r.width <= 1 && r.height <= 1) return null;

    const left = r.left - originX;
    const top = r.top - originY;
    const right = r.right - originX;
    const bottom = r.bottom - originY;

    // Reject offscreen rects
    if (right <= 4 || bottom <= 4 || left >= boundW - 4 || top >= boundH - 4) {
      return null;
    }
    return {
      left,
      top,
      right,
      bottom,
      cx: (left + right) / 2,
      cy: (top + bottom) / 2,
      isWorldTile: false,
    };
  }

  /**
   * Called every render frame while tutorial is active:
   *  1. Smoothly eases camera toward the active step's guided lot when queued.
   *  2. Dynamically aims the non-interactive `#tutorial-ui-arrow` (`pointer-events: none`) via GPU `translate3d`.
   *  3. NEVER repositions `#tutorial-callout` inside `requestAnimationFrame` (zero shaking / zero click-loss).
   */
  updateFrame(nowMs = 0, forceReposition = false) {
    if (!this.active || typeof document === 'undefined') return;

    if (this._camGoal && this.renderer?.camera) {
      const dx = this._camGoal.x - this.renderer.camera.x;
      const dy = this._camGoal.y - this.renderer.camera.y;
      if (Math.hypot(dx, dy) < 1.2) {
        this.renderer.camera.x = this._camGoal.x;
        this.renderer.camera.y = this._camGoal.y;
        this.renderer.clampCamera?.();
        this._camGoal = null;
      } else {
        this.renderer.camera.x += dx * 0.14;
        this.renderer.camera.y += dy * 0.14;
        this.renderer.clampCamera?.();
      }
    }

    if (forceReposition) {
      this.positionCalloutOnce({ force: true, keepUserPinIfClear: true });
    }

    const stage = document.getElementById('viewport-stage');
    const arrow = document.getElementById('tutorial-ui-arrow');
    const callout = document.getElementById('tutorial-callout');
    if (!stage || typeof stage.getBoundingClientRect !== 'function') return;

    const sRect = stage.getBoundingClientRect();
    if (sRect.width < 40 || sRect.height < 40) return;

    const overModal = this._isBuildingInfoModalVisible();
    arrow?.classList.toggle('is-over-modal', overModal);

    const originX = overModal ? 0 : sRect.left;
    const originY = overModal ? 0 : sRect.top;
    const boundW = overModal ? (globalThis.window?.innerWidth || sRect.width) : sRect.width;
    const boundH = overModal ? (globalThis.window?.innerHeight || sRect.height) : sRect.height;

    const externalTargetEl =
      this._primaryTargetEl &&
      !(callout && (this._primaryTargetEl === callout || callout.contains?.(this._primaryTargetEl)))
        ? this._primaryTargetEl
        : null;

    let targetRect = this._measureValidElementRect(
      externalTargetEl,
      originX,
      originY,
      boundW,
      boundH
    );

    const th = this._lastScene?.tutorialHighlight;
    if (
      !targetRect &&
      !overModal &&
      th &&
      this.renderer &&
      typeof this.renderer.gridToScreen === 'function'
    ) {
      const sz = th.size || 1;
      const pt = this.renderer.gridToScreen(th.gx + sz * 0.5, th.gy + sz * 0.5);
      if (
        pt &&
        Number.isFinite(pt.x) &&
        Number.isFinite(pt.y) &&
        !(pt.x === 0 && pt.y === 0) &&
        pt.x >= 8 &&
        pt.x <= boundW - 8 &&
        pt.y >= 8 &&
        pt.y <= boundH - 8
      ) {
        targetRect = {
          left: pt.x - 22,
          top: pt.y - 22,
          right: pt.x + 22,
          bottom: pt.y + 18,
          cx: pt.x,
          cy: pt.y,
          isWorldTile: true,
        };
      }
    }

    if (th) {
      th.hideWorldArrow = Boolean(arrow && targetRect);
    }

    if (arrow) {
      if (!targetRect) {
        arrow.classList.add('hidden');
      } else {
        arrow.classList.remove('hidden');
        const bounce = Math.sin((nowMs || 0) / 180) * 5;
        const arrowSz = 28;
        const halfA = arrowSz / 2;
        const gap = 8 + bounce;

        let side = targetRect.cy < boundH * 0.5 ? 'below' : 'above';
        if (side === 'below' && targetRect.bottom + arrowSz + 14 > boundH) {
          side = 'above';
        } else if (side === 'above' && targetRect.top - arrowSz - 14 < 0) {
          side = 'below';
        }

        let ax = targetRect.cx - halfA;
        let ay = side === 'below' ? targetRect.bottom + gap : targetRect.top - arrowSz - gap;
        let rotDeg = side === 'below' ? 180 : 0;

        if (targetRect.left > boundW - 52 && targetRect.top > boundH - 52) {
          ax = targetRect.left - arrowSz - gap;
          ay = targetRect.cy - halfA;
          rotDeg = -90;
        }

        const clampedX = clampEdge(Math.round(ax), 6, boundW - arrowSz - 6);
        const clampedY = clampEdge(Math.round(ay), 6, boundH - arrowSz - 6);
        arrow.style.transform = `translate3d(${clampedX}px, ${clampedY}px, 0) rotate(${rotDeg}deg)`;
      }
    }
  }

  /**
   * Position `#tutorial-callout` deterministically ONCE per step/UI change (or debounced resize).
   *  - Never runs inside `requestAnimationFrame`.
   *  - Never measures elements inside `#tutorial-callout` itself.
   *  - Auto-flips below upper-half UI targets and above lower-half UI targets ONLY when clean room exists;
   *    otherwise locks cleanly to a stable fixed bottom-center position (lifting above open bottom trays).
   */
  positionCalloutOnce({ force = false, keepUserPinIfClear = true } = {}) {
    if (!this.active || typeof document === 'undefined' || this._dragging) return;
    const callout = document.getElementById('tutorial-callout');
    if (!callout || callout.classList.contains('hidden')) return;

    const stage = document.getElementById('viewport-stage') || callout.parentElement;
    if (!stage || typeof stage.getBoundingClientRect !== 'function') return;

    const sRect = stage.getBoundingClientRect();
    if (sRect.width < 40 || sRect.height < 40) return;

    const overModal = this._isBuildingInfoModalVisible();
    callout.classList.toggle('is-over-modal', overModal);

    const originX = overModal ? 0 : sRect.left;
    const originY = overModal ? 0 : sRect.top;
    const boundW = overModal ? (globalThis.window?.innerWidth || sRect.width) : sRect.width;
    const boundH = overModal ? (globalThis.window?.innerHeight || sRect.height) : sRect.height;

    const externalTargetEl =
      this._primaryTargetEl &&
      !(this._primaryTargetEl === callout || callout.contains?.(this._primaryTargetEl))
        ? this._primaryTargetEl
        : null;
    const targetKey = externalTargetEl
      ? externalTargetEl.id || externalTargetEl.getAttribute?.('data-building-id') || externalTargetEl.getAttribute?.('data-cat') || externalTargetEl.className || 'el'
      : 'none';
    const confirmVisible = !document.getElementById('placement-confirm-bar')?.classList.contains('hidden');
    const drawerVisible = !document.getElementById('dock-drawer')?.classList.contains('hidden');
    const layoutKey = `${this.scenarioId}:${this.step}:${this.collapsed ? 'C' : 'O'}:${overModal ? 'M' : 'S'}:${confirmVisible ? 'P' : '-'}:${drawerVisible ? 'D' : '-'}:${targetKey}:${boundW}x${boundH}`;

    if (!force && layoutKey === this._lastPositionLayoutKey) {
      return;
    }
    this._lastPositionLayoutKey = layoutKey;

    const primaryTargetRect = this._measureValidElementRect(
      externalTargetEl,
      originX,
      originY,
      boundW,
      boundH
    );

    this._positionCalloutAwayFromTargets(callout, {
      keepUserPinIfClear,
      primaryTargetRect,
      overModal,
    });
  }

  _positionCalloutAwayFromTargets(
    callout,
    { keepUserPinIfClear = true, primaryTargetRect = null, overModal = false } = {}
  ) {
    if (typeof document === 'undefined' || !callout || this._dragging) return;
    const stage = document.getElementById('viewport-stage') || callout.parentElement;
    if (!stage || typeof stage.getBoundingClientRect !== 'function') return;

    const sRect = stage.getBoundingClientRect();
    if (sRect.width < 40 || sRect.height < 40) return;

    const originX = overModal ? 0 : sRect.left;
    const originY = overModal ? 0 : sRect.top;
    const boundW = overModal ? (globalThis.window?.innerWidth || sRect.width) : sRect.width;
    const boundH = overModal ? (globalThis.window?.innerHeight || sRect.height) : sRect.height;

    const cW = Math.min(callout.offsetWidth || 305, Math.max(200, boundW - EDGE_MARGIN * 2));
    const cH = Math.min(
      callout.offsetHeight || (this.collapsed ? 40 : 142),
      Math.max(40, boundH - EDGE_MARGIN * 2)
    );
    const maxLeft = Math.max(EDGE_MARGIN, boundW - cW - EDGE_MARGIN);
    const maxTop = Math.max(EDGE_MARGIN, boundH - cH - EDGE_MARGIN);

    const obstacles = [];
    const pushObstacleEl = (el, weight = 1) => {
      const r = this._measureValidElementRect(el, originX, originY, boundW, boundH);
      if (r) obstacles.push({ ...r, weight });
    };

    for (const spotEl of this._spotlitEls) {
      if (spotEl === callout || callout.contains?.(spotEl)) continue;
      pushObstacleEl(spotEl, 2.8);
    }

    if (!overModal) {
      for (const cid of [
        'hud-top-left',
        'hud-top-right',
        'hud-bottom-left',
        'hud-bottom-right',
        'dock-drawer',
        'placement-confirm-bar',
      ]) {
        const node = document.getElementById(cid);
        if (node && !node.classList.contains('hidden')) {
          pushObstacleEl(node, cid === 'placement-confirm-bar' ? 2.2 : 1.35);
        }
      }
    }

    if (primaryTargetRect) {
      obstacles.push({
        left: primaryTargetRect.left - 12,
        top: primaryTargetRect.top - 12,
        right: primaryTargetRect.right + 12,
        bottom: primaryTargetRect.bottom + 12,
        cx: primaryTargetRect.cx,
        cy: primaryTargetRect.cy,
        weight: 3.2,
      });
    }

    if (keepUserPinIfClear && this._userPinnedPos && this._lastPositionedStep === this.step) {
      const clampedL = clampEdge(this._userPinnedPos.left, EDGE_MARGIN, maxLeft);
      const clampedT = clampEdge(this._userPinnedPos.top, EDGE_MARGIN, maxTop);
      const userBox = { left: clampedL, top: clampedT, right: clampedL + cW, bottom: clampedT + cH };
      const hitsSpotlight = obstacles.some(
        (ob) => ob.weight >= 2.0 && rectsOverlapWithMargin(userBox, ob, 6)
      );
      if (!hitsSpotlight) {
        this._applyCalloutCoords(callout, clampedL, clampedT);
        return;
      }
    }

    const centerX = clampEdge(Math.round((boundW - cW) / 2), EDGE_MARGIN, maxLeft);
    const bottomFloatY = clampEdge(Math.round(boundH - cH - 22), EDGE_MARGIN, maxTop);
    const topSafeFloatY = clampEdge(Math.round(Math.max(EDGE_MARGIN, 46)), EDGE_MARGIN, maxTop);

    // Stable bottom-center anchor (lifting cleanly above bottom confirm bar / build drawer if open)
    const resolveStableAnchor = () => {
      let stableTop = bottomFloatY;
      for (const bottomId of ['placement-confirm-bar', 'dock-drawer']) {
        const bNode = !overModal ? document.getElementById(bottomId) : null;
        if (bNode && !bNode.classList.contains('hidden')) {
          const br = this._measureValidElementRect(bNode, originX, originY, boundW, boundH);
          if (br) {
            const lifted = br.top - cH - 12;
            if (lifted >= EDGE_MARGIN) {
              stableTop = Math.min(stableTop, Math.round(lifted));
            } else {
              stableTop = topSafeFloatY;
            }
          }
        }
      }
      const stableBox = {
        left: centerX,
        top: clampEdge(stableTop, EDGE_MARGIN, maxTop),
        right: centerX + cW,
        bottom: clampEdge(stableTop, EDGE_MARGIN, maxTop) + cH,
      };
      const overlapsHeavy = obstacles.some(
        (ob) => ob.weight >= 2.0 && rectsOverlapWithMargin(stableBox, ob, 8)
      );
      if (!overlapsHeavy) {
        return { left: stableBox.left, top: stableBox.top };
      }
      return { left: centerX, top: topSafeFloatY };
    };

    // Fallback when target rect is null, (0, 0), zero-sized, hidden, or offscreen:
    // lock to stable fixed bottom-center position (NEVER pinning to top ceiling unless bottom tray covers bottom-center).
    if (!primaryTargetRect) {
      const anchor = resolveStableAnchor();
      this._lastPositionedStep = this.step;
      this._applyCalloutCoords(callout, Math.round(anchor.left), Math.round(anchor.top));
      return;
    }

    // Valid UI target exists:
    // Upper-half target -> place BELOW target ONLY if clean room exists below;
    // Lower-half target -> place ABOVE target ONLY if clean room exists above;
    // If clean room does not exist without overlapping obstacles/edges, lock to stable bottom-center!
    const targetInUpperHalf = primaryTargetRect.cy < boundH * 0.5;
    const arrowClearance = 36;
    const desiredTop = targetInUpperHalf
      ? Math.round(primaryTargetRect.bottom + arrowClearance)
      : Math.round(primaryTargetRect.top - cH - arrowClearance);
    const hasCleanVerticalRoom = targetInUpperHalf
      ? desiredTop + cH <= boundH - EDGE_MARGIN
      : desiredTop >= EDGE_MARGIN;

    if (!hasCleanVerticalRoom) {
      const anchor = resolveStableAnchor();
      this._lastPositionedStep = this.step;
      this._applyCalloutCoords(callout, Math.round(anchor.left), Math.round(anchor.top));
      return;
    }

    const clampedTop = clampEdge(desiredTop, EDGE_MARGIN, maxTop);
    const targetAlignedLeft = clampEdge(
      Math.round(primaryTargetRect.cx - cW * 0.5),
      EDGE_MARGIN,
      maxLeft
    );

    const horizCandidates = [
      targetAlignedLeft,
      centerX,
      EDGE_MARGIN,
      maxLeft,
    ];

    let bestCandidate = null;
    let bestScore = -Infinity;

    for (const candLeft of horizCandidates) {
      const left = clampEdge(candLeft, EDGE_MARGIN, maxLeft);
      const box = {
        left,
        top: clampedTop,
        right: left + cW,
        bottom: clampedTop + cH,
      };
      const collides = obstacles.some((ob) => rectsOverlapWithMargin(box, ob, 8));
      if (collides) continue;
      const bcx = (box.left + box.right) / 2;
      const bcy = (box.top + box.bottom) / 2;
      const score = 1000 - Math.hypot(bcx - primaryTargetRect.cx, bcy - primaryTargetRect.cy) * 0.45;
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = { left, top: clampedTop };
      }
    }

    const finalPos = bestCandidate || resolveStableAnchor();
    this._lastPositionedStep = this.step;
    this._applyCalloutCoords(callout, Math.round(finalPos.left), Math.round(finalPos.top));
  }

  refresh(scene = this._lastScene, uiCtx = {}) {
    if (!this.active || typeof document === 'undefined') return;
    if (scene) this._lastScene = scene;
    if (uiCtx.renderer) this.renderer = uiCtx.renderer;
    if (uiCtx.selectedCatalogId !== undefined) this._lastSelectedId = uiCtx.selectedCatalogId;
    if (uiCtx.activeCategory !== undefined) this._lastActiveCat = uiCtx.activeCategory;
    if (uiCtx.buildMenuOpen !== undefined) this._buildMenuOpen = Boolean(uiCtx.buildMenuOpen);
    if (uiCtx.buildTrayOpen !== undefined) this._buildTrayOpen = Boolean(uiCtx.buildTrayOpen);

    if (this._isCurrentStepNonBuild() && this._buildMenuOpen) {
      this._autoCloseMenuIfNeeded();
    }

    const preview = this._lastScene?.placementPreview;
    this._pendingValidForId =
      preview && preview.isValid && this._lastSelectedId ? this._lastSelectedId : null;

    const callout = document.getElementById('tutorial-callout');
    if (!callout) return;
    callout.classList.remove('hidden');
    callout.classList.toggle('is-collapsed', this.collapsed);

    this._clearSpotlights();
    if (this._lastScene) {
      this._lastScene.tutorialHighlight = null;
    }

    const stepPill = document.getElementById('tutorial-step-pill');
    const titleEl = document.getElementById('tutorial-title');
    const bodyEl = document.getElementById('tutorial-body');
    const statusEl = document.getElementById('tutorial-status');
    const nextBtn = document.getElementById('btn-tutorial-next');

    if (stepPill) {
      stepPill.textContent = i18n.t('tutorial.stepCounter', {
        step: this.step,
        total: this.totalSteps,
      });
    }

    if (nextBtn) {
      nextBtn.textContent = i18n.t(
        this.step === this.totalSteps ? 'tutorial.finishBtn' : 'tutorial.nextBtn'
      );
    }

    let statusText = '';
    const h = this.hints || {};
    const modalOpen = this._isBuildingInfoModalVisible();

    const spotlightBuildTarget = (cat, buildingId) => {
      if (this._pendingValidForId === buildingId) {
        const confirmBtn = document.getElementById('btn-confirm-place');
        if (confirmBtn && !confirmBtn.disabled && !confirmBtn.closest?.('.hidden')) {
          this._addSpotlight('#btn-confirm-place', { primary: true });
          return;
        }
      }
      if (this._lastSelectedId === buildingId) {
        return;
      }
      if (!this._buildMenuOpen) {
        this._addSpotlight('#btn-build-fab', { primary: true });
      } else if (!this._buildTrayOpen || this._lastActiveCat !== cat) {
        this._addSpotlight(`.dock-tab[data-cat="${cat}"]`, { primary: true });
      } else {
        this._addSpotlight(`.building-card[data-building-id="${buildingId}"]`, { primary: true });
      }
    };

    if (this.scenarioId === 'tutorial_0_5') {
      statusText = this._renderStewardshipTutorial(titleEl, bodyEl, h, modalOpen, spotlightBuildTarget);
    } else {
      statusText = this._renderCoreBasicsTutorial(titleEl, bodyEl, h, modalOpen, spotlightBuildTarget);
    }

    if (statusEl) {
      statusEl.textContent = statusText;
    }

    this.positionCalloutOnce({ force: true, keepUserPinIfClear: true });
    this.updateFrame(typeof performance !== 'undefined' ? performance.now() : 0, false);
  }

  _renderCoreBasicsTutorial(titleEl, bodyEl, h, modalOpen, spotlightBuildTarget) {
    let statusText = '';
    switch (this.step) {
      case 1: {
        titleEl.textContent = i18n.t('tutorial.s1.title');
        bodyEl.textContent = i18n.t('tutorial.s1.body');
        if (this.panned && this.zoomed) {
          statusText = i18n.t('tutorial.s1.done');
          this._addSpotlight('#btn-tutorial-next', { primary: true });
        } else if (this.panned) {
          statusText = i18n.t('tutorial.s1.pannedNeedZoom');
        } else if (this.zoomed) {
          statusText = i18n.t('tutorial.s1.zoomedNeedPan');
        } else {
          statusText = i18n.t('tutorial.s1.pending');
        }
        break;
      }
      case 2: {
        titleEl.textContent = i18n.t('tutorial.s2.title');
        if (!this.waterPlaced) {
          bodyEl.textContent = i18n.t('tutorial.s2.bodyBuild');
          if (h.waterTile) {
            this._scheduleSmoothCameraFrame('s2_water', h.waterTile);
            if (this._lastScene) {
              this._lastScene.tutorialHighlight = { ...h.waterTile, size: 1 };
            }
          }
          spotlightBuildTarget('charity', 'water_station');
          statusText = i18n.t('tutorial.s2.pendingBuild');
        } else if (!this.waterDone) {
          bodyEl.textContent = i18n.t('tutorial.s2.bodySpeed');
          if ((this._lastScene?.simSpeed || 1) < 2) {
            this._addSpotlight('.speed-btn[data-speed="2"]', { primary: true });
          }
          statusText = i18n.t('tutorial.s2.pendingComplete');
        } else {
          bodyEl.textContent = i18n.t('tutorial.s2.bodyDone');
          statusText = i18n.t('tutorial.s2.done');
        }
        break;
      }
      case 3: {
        titleEl.textContent = i18n.t('tutorial.s3.title');
        bodyEl.textContent = i18n.t('tutorial.s3.body');
        if (!this.musallaPlaced) {
          if (h.leaseTile) {
            this._scheduleSmoothCameraFrame('s3_lease', h.leaseTile);
            if (this._lastScene) {
              this._lastScene.tutorialHighlight = { ...h.leaseTile, size: 1 };
            }
          }
          spotlightBuildTarget('masjids', 'musalla');
          statusText = i18n.t('tutorial.s3.pending');
        } else {
          statusText = i18n.t('tutorial.s3.done');
        }
        break;
      }
      case 4: {
        titleEl.textContent = i18n.t('tutorial.s4.title');
        bodyEl.textContent = i18n.t('tutorial.s4.body');
        if (!this.waqfPlaced) {
          if (h.waqfTile) {
            this._scheduleSmoothCameraFrame('s4_waqf', h.waqfTile);
            if (this._lastScene) {
              this._lastScene.tutorialHighlight = { ...h.waqfTile, size: 1 };
            }
          }
          spotlightBuildTarget('waqf', 'waqf_shop');
          statusText = i18n.t('tutorial.s4.pending');
        } else {
          statusText = i18n.t('tutorial.s4.done');
        }
        break;
      }
      case 5: {
        titleEl.textContent = i18n.t('tutorial.s5.title');
        bodyEl.textContent = i18n.t('tutorial.s5.body');
        const placedMusalla = (this._lastScene?.structures || []).find(
          (s) => s.isPlayer && s.defId === 'musalla'
        );
        if (modalOpen) {
          if (!this.interiorViewed) {
            this._addSpotlight('#btn-binfo-toggle-interior', { primary: true });
            this._addSpotlight('#btn-binfo-suggest-name');
            statusText = i18n.t('tutorial.s5.inspectOpenHint');
          } else {
            this._addSpotlight('#btn-binfo-suggest-name');
            this._addSpotlight('#btn-tutorial-next', { primary: true });
            statusText = i18n.t('tutorial.s5.done');
          }
        } else if (placedMusalla && !this.interiorViewed) {
          this._scheduleSmoothCameraFrame('s5_musalla_inspect', placedMusalla);
          if (this._lastScene) {
            this._lastScene.tutorialHighlight = {
              gx: placedMusalla.gx,
              gy: placedMusalla.gy,
              size: placedMusalla.size || 1,
            };
          }
          this._addSpotlight('#chip-pop');
          this._addSpotlight('#chip-trust');
          this._addSpotlight('#chip-ikhlas');
          statusText = i18n.t('tutorial.s5.status');
        } else {
          this._addSpotlight('#chip-pop');
          this._addSpotlight('#chip-trust');
          this._addSpotlight('#chip-ikhlas');
          this._addSpotlight('#btn-tutorial-next', { primary: true });
          statusText = i18n.t('tutorial.s5.done');
        }
        break;
      }
      case 6: {
        titleEl.textContent = i18n.t('tutorial.s6.title');
        if (!this.dawahPlaced) {
          bodyEl.textContent = i18n.t('tutorial.s6.bodyBuild');
          if (h.dawahTile) {
            this._scheduleSmoothCameraFrame('s6_dawah', h.dawahTile);
            if (this._lastScene) {
              this._lastScene.tutorialHighlight = { ...h.dawahTile, size: 1 };
            }
          }
          spotlightBuildTarget('dawah', 'dawah_stall');
          statusText = i18n.t('tutorial.s6.pendingBuild');
        } else if (!this.dawahDone) {
          bodyEl.textContent = i18n.t('tutorial.s6.bodySpeed');
          if ((this._lastScene?.simSpeed || 1) < 2) {
            this._addSpotlight('.speed-btn[data-speed="2"]', { primary: true });
          }
          statusText = i18n.t('tutorial.s6.pendingComplete');
        } else {
          bodyEl.textContent = i18n.t('tutorial.s6.bodyDone');
          statusText = i18n.t('tutorial.s6.done');
        }
        break;
      }
      default:
        break;
    }
    return statusText;
  }

  _renderStewardshipTutorial(titleEl, bodyEl, h, modalOpen, spotlightBuildTarget) {
    let statusText = '';
    const placedMasjid = (this._lastScene?.structures || []).find(
      (s) => s.isPlayer && s.defId === 'neighborhood_masjid'
    );
    switch (this.step) {
      case 1: {
        titleEl.textContent = i18n.t('tutorial2.s1.title');
        bodyEl.textContent = i18n.t('tutorial2.s1.body');
        this._addSpotlight('#chip-funds');
        this._addSpotlight('#chip-amanah', { primary: true });
        this._addSpotlight('#btn-tutorial-next');
        statusText = i18n.t('tutorial2.s1.status');
        break;
      }
      case 2: {
        titleEl.textContent = i18n.t('tutorial2.s2.title');
        bodyEl.textContent = i18n.t('tutorial2.s2.body');
        if (modalOpen) {
          this._addSpotlight('.binfo-hadiya-tier-row .pixel-btn', { primary: true });
          this._addSpotlight('#btn-tutorial-next');
          statusText = i18n.t('tutorial2.s2.modalHint');
        } else if (placedMasjid) {
          this._scheduleSmoothCameraFrame('t2_s2_masjid', {
            gx: placedMasjid.gx,
            gy: placedMasjid.gy,
            size: placedMasjid.size || 2,
          });
          if (this._lastScene) {
            this._lastScene.tutorialHighlight = {
              gx: placedMasjid.gx,
              gy: placedMasjid.gy,
              size: placedMasjid.size || 2,
            };
          }
          statusText = i18n.t('tutorial2.s2.pendingTap');
        }
        break;
      }
      case 3: {
        titleEl.textContent = i18n.t('tutorial2.s3.title');
        bodyEl.textContent = i18n.t('tutorial2.s3.body');
        if (modalOpen) {
          const upPane = document.getElementById('binfo-upgrades-pane');
          const showingUpgrades = Boolean(upPane && !upPane.classList.contains('hidden'));
          if (!showingUpgrades) {
            this._addSpotlight('#btn-binfo-tab-upgrades', { primary: true });
            statusText = i18n.t('tutorial2.s3.openTabHint');
          } else {
            this._addSpotlight('#binfo-upgrades-list .upgrade-funding-actions .pixel-btn', {
              primary: true,
            });
            statusText = i18n.t('tutorial2.s3.pickFundingHint');
          }
        } else if (placedMasjid) {
          this._scheduleSmoothCameraFrame('t2_s3_masjid', {
            gx: placedMasjid.gx,
            gy: placedMasjid.gy,
            size: placedMasjid.size || 2,
          });
          if (this._lastScene) {
            this._lastScene.tutorialHighlight = {
              gx: placedMasjid.gx,
              gy: placedMasjid.gy,
              size: placedMasjid.size || 2,
            };
          }
          statusText = i18n.t('tutorial2.s3.tapMasjidHint');
        }
        break;
      }
      case 4: {
        titleEl.textContent = i18n.t('tutorial2.s4.title');
        if (modalOpen) {
          bodyEl.textContent = i18n.t('tutorial2.s4.closeModalHint');
          this._addSpotlight('#btn-binfo-close', { primary: true });
          statusText = i18n.t('tutorial2.s4.closeModalHint');
        } else if (!this.maktabPlaced) {
          bodyEl.textContent = i18n.t('tutorial2.s4.bodyBuild');
          if (h.maktabTile) {
            this._scheduleSmoothCameraFrame('t2_s4_maktab', h.maktabTile);
            if (this._lastScene) {
              this._lastScene.tutorialHighlight = { ...h.maktabTile, size: 1 };
            }
          }
          spotlightBuildTarget('charity', 'maktab');
          statusText = i18n.t('tutorial2.s4.pendingBuild');
        } else if (!this.maktabDone) {
          bodyEl.textContent = i18n.t('tutorial2.s4.bodySpeed');
          if ((this._lastScene?.simSpeed || 1) < 2) {
            this._addSpotlight('.speed-btn[data-speed="2"]', { primary: true });
          }
          statusText = i18n.t('tutorial2.s4.pendingComplete');
        } else {
          bodyEl.textContent = i18n.t('tutorial2.s4.bodyDone');
          statusText = i18n.t('tutorial2.s4.done');
        }
        break;
      }
      default:
        break;
    }
    return statusText;
  }
}
