/**
 * Interactive 6-Step In-Game Tutorial Controller for Scenario 0
 * ("First Steps of Khidmah" / "খিদমতের প্রথম পাঠ") — Overhauled for v2.6.0.
 *
 * Features:
 *  - Auto-closes Build tray & category pills back down to circular `🔨` upon confirming
 *    placement of a tutorial building or advancing to a non-build step.
 *  - Applies `.tutorial-highlight-pulse` (blinking yellow-gold border & glow with
 *    `border-radius: inherit`) directly to the active target UI button (`🔨`, category pill,
 *    building card, `✓` confirm button, or `2×` speed pill), cleaned up immediately on step change.
 *  - Per-frame & resize dynamic directional arrow tracking (`#tutorial-ui-arrow` via
 *    `getBoundingClientRect()` / `gridToScreen()`) without off-screen clipping, paired with
 *    smart opposite-side positioning of `#tutorial-callout`.
 *  - Smooth automatic camera framing onto each step's unobstructed roadside lot.
 *  - Strictly ZERO Tasweer.
 */

import * as i18n from './i18n.js';
import { gridToWorld } from './renderer.js';

const TOTAL_STEPS = 6;

function rectsOverlapWithMargin(a, b, margin = 8) {
  return !(
    a.right + margin <= b.left ||
    a.left - margin >= b.right ||
    a.bottom + margin <= b.top ||
    a.top - margin >= b.bottom
  );
}

export class TutorialController {
  constructor({ renderer = null, onComplete = null, onSkip = null, onAutoCloseBuildMenu = null } = {}) {
    this.renderer = renderer;
    this.onComplete = onComplete;
    this.onSkip = onSkip;
    this.onAutoCloseBuildMenu = onAutoCloseBuildMenu;

    this.active = false;
    this.collapsed = false;
    this.step = 1; // 1..6
    this.hints = null;
    this.panned = false;
    this.zoomed = false;
    this.waterPlaced = false;
    this.waterDone = false;
    this.musallaPlaced = false;
    this.waqfPlaced = false;
    this.dawahPlaced = false;
    this.dawahDone = false;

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

    // Drag & smart positioning state
    this._userPinnedPos = null; // { left, top } within #viewport-stage
    this._lastPositionedStep = 0;
    this._lastTargetSideKey = '';
    this._dragging = false;
    this._dragPointerId = null;
    this._dragOffsetX = 0;
    this._dragOffsetY = 0;

    this._onNextClick = () => this.nextStep();
    this._onSkipClick = () => this.skip();
    this._onCollapseClick = () => this.toggleCollapse();
    this._onWindowResize = () => {
      if (this.active) this.updateFrame(typeof performance !== 'undefined' ? performance.now() : 0, true);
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
        const cW = callout.offsetWidth || 290;
        const cH = callout.offsetHeight || 120;
        const nextLeft = Math.max(6, Math.min(sRect.width - cW - 6, Math.round(clientX - sRect.left - this._dragOffsetX)));
        const nextTop = Math.max(6, Math.min(sRect.height - cH - 6, Math.round(clientY - sRect.top - this._dragOffsetY)));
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
        this._positionCalloutAwayFromTargets(callout, { keepUserPinIfClear: true });
      }
    }
  }

  start(scenarioDef, scene, uiCtx = {}) {
    this._bindDom();
    if (uiCtx.renderer) this.renderer = uiCtx.renderer;
    this.active = Boolean(scenarioDef?.isTutorial);
    this.collapsed = false;
    this.step = 1;
    this._userPinnedPos = null;
    this._lastPositionedStep = 0;
    this._lastTargetSideKey = '';
    this._framedStepKey = '';
    this._camGoal = null;
    this.hints = scenarioDef?.tutorialHints || null;
    this.panned = false;
    this.zoomed = false;
    this.waterPlaced = false;
    this.waterDone = false;
    this.musallaPlaced = false;
    this.waqfPlaced = false;
    this.dawahPlaced = false;
    this.dawahDone = false;
    this._lastScene = scene || null;
    this._lastSelectedId = uiCtx.selectedCatalogId || null;
    this._lastActiveCat = uiCtx.activeCategory || 'masjids';
    this._buildMenuOpen = Boolean(uiCtx.buildMenuOpen);
    this._buildTrayOpen = Boolean(uiCtx.buildTrayOpen);
    this._pendingValidForId = null;

    if (typeof document !== 'undefined') {
      const callout = document.getElementById('tutorial-callout');
      const btn = document.getElementById('btn-tutorial-collapse');
      callout?.classList.remove('is-collapsed');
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
    this._clearSpotlights();
    this._hideUiArrow();
    if (scene) {
      scene.tutorialHighlight = null;
    }
    if (typeof document !== 'undefined') {
      document.getElementById('tutorial-callout')?.classList.add('hidden');
    }
  }

  isActive() {
    return this.active;
  }

  getStep() {
    return this.step;
  }

  /**
   * Block map Tap-to-Inspect modal while the player is actively executing a guided tutorial placement step.
   */
  shouldBlockInspectTap() {
    if (!this.active) return false;
    if (this.step === 2 && !this.waterPlaced) return true;
    if (this.step === 3 && !this.musallaPlaced) return true;
    if (this.step === 4 && !this.waqfPlaced) return true;
    if (this.step === 6 && !this.dawahPlaced) return true;
    return false;
  }

  /**
   * Return the clean roadside tutorial lot coordinate for `buildingId` on the active step (if any).
   */
  getRecommendedPlacementForCatalog(buildingId) {
    if (!this.active || !this.hints) return null;
    if (this.step === 2 && buildingId === 'water_station' && this.hints.waterTile) return this.hints.waterTile;
    if (this.step === 3 && buildingId === 'musalla' && this.hints.leaseTile) return this.hints.leaseTile;
    if (this.step === 4 && buildingId === 'waqf_shop' && this.hints.waqfTile) return this.hints.waqfTile;
    if (this.step === 6 && buildingId === 'dawah_stall' && this.hints.dawahTile) return this.hints.dawahTile;
    return null;
  }

  _isCurrentStepNonBuild() {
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
    this.stop(sc);
    if (typeof this.onSkip === 'function') {
      this.onSkip();
    }
  }

  nextStep() {
    if (!this.active) return;
    if (this.step >= TOTAL_STEPS) {
      const sc = this._lastScene;
      this.stop(sc);
      if (typeof this.onComplete === 'function') {
        this.onComplete();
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
    if (!this.active || this.step !== 1 || this.panned) return;
    this.panned = true;
    this.refresh(this._lastScene);
  }

  onCameraZoom() {
    this._camGoal = null;
    if (!this.active || this.step !== 1 || this.zoomed) return;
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

  onBuildingPlaced(building, scene) {
    if (!this.active || !building) return;
    this._lastScene = scene || this._lastScene;
    this._lastSelectedId = null;
    this._pendingValidForId = null;
    // Always auto-close construction menu back to circular `🔨` upon confirming placement!
    this._autoCloseMenuIfNeeded();
    this.syncProgressFromScene(this._lastScene);

    if (building.defId === 'musalla' && this.step === 3) {
      this.step = 4;
      this._userPinnedPos = null;
    } else if (building.defId === 'waqf_shop' && this.step === 4) {
      this.step = 5;
      this._userPinnedPos = null;
    }
    this.refresh(this._lastScene);
  }

  onHalfDayTick(scene) {
    if (!this.active) return;
    this._lastScene = scene || this._lastScene;
    const prevWaterDone = this.waterDone;
    const prevDawahDone = this.dawahDone;
    this.syncProgressFromScene(this._lastScene);

    if (!prevWaterDone && this.waterDone && this.step === 2) {
      this.step = 3;
      this._userPinnedPos = null;
    }
    if (!prevDawahDone && this.dawahDone && this.step === 6) {
      const sc = this._lastScene;
      this.stop(sc);
      if (typeof this.onComplete === 'function') {
        this.onComplete();
      }
      return;
    }
    this.refresh(this._lastScene);
  }

  syncProgressFromScene(scene) {
    if (!scene?.structures) return;
    const player = scene.structures.filter((s) => s.isPlayer);
    const has = (id) => player.find((b) => b.defId === id);

    const w = has('water_station');
    this.waterPlaced = Boolean(w);
    this.waterDone = Boolean(w && !w.isConstructing && (w.constructionDaysLeft ?? 0) <= 0);

    this.musallaPlaced = Boolean(has('musalla'));
    this.waqfPlaced = Boolean(has('waqf_shop'));

    const d = has('dawah_stall');
    this.dawahPlaced = Boolean(d);
    this.dawahDone = Boolean(d && !d.isConstructing && (d.constructionDaysLeft ?? 0) <= 0);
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
    const nodes = document.querySelectorAll(selector);
    for (const node of nodes) {
      node.classList.add('tutorial-spotlight', 'tutorial-highlight-pulse');
      this._spotlitEls.push(node);
      if (primary && !this._primaryTargetEl) {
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
      this._primaryTargetEl = this._spotlitEls[0];
    }
  }

  _hideUiArrow() {
    if (typeof document === 'undefined') return;
    document.getElementById('tutorial-ui-arrow')?.classList.add('hidden');
  }

  _scheduleSmoothCameraFrame(stepKey, tile) {
    if (!tile || !this.renderer || this._framedStepKey === stepKey) return;
    this._framedStepKey = stepKey;
    const world = gridToWorld(tile.gx + 0.5, tile.gy + 0.5, this.renderer.resolutionMode);
    this._camGoal = {
      x: world.x,
      y: world.y + (this.renderer.tileMetrics?.halfH || 16),
    };
  }

  /**
   * Called every render frame while tutorial is active:
   *  1. Smoothly eases camera toward the active step's guided lot when queued.
   *  2. Dynamically aims `#tutorial-ui-arrow` at the primary target button or world tile
   *     via `getBoundingClientRect()` / `gridToScreen()` without clipping off-screen.
   *  3. Keeps `#tutorial-callout` positioned on the opposite side of the screen.
   */
  updateFrame(nowMs = 0, forceReposition = false) {
    if (!this.active || typeof document === 'undefined') return;

    // 1. Smooth camera framing onto guided village lot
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

    const stage = document.getElementById('viewport-stage');
    const arrow = document.getElementById('tutorial-ui-arrow');
    const callout = document.getElementById('tutorial-callout');
    if (!stage || typeof stage.getBoundingClientRect !== 'function') return;

    const sRect = stage.getBoundingClientRect();
    if (sRect.width < 40 || sRect.height < 40) return;

    // Determine primary target rect in stage-local coordinates
    let targetRect = null;
    const primaryEl = this._primaryTargetEl;
    const hasVisiblePrimaryEl =
      primaryEl &&
      typeof primaryEl.getBoundingClientRect === 'function' &&
      !primaryEl.closest?.('.hidden');

    if (hasVisiblePrimaryEl) {
      const r = primaryEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        targetRect = {
          left: r.left - sRect.left,
          top: r.top - sRect.top,
          right: r.right - sRect.left,
          bottom: r.bottom - sRect.top,
          cx: (r.left + r.right) / 2 - sRect.left,
          cy: (r.top + r.bottom) / 2 - sRect.top,
          isWorldTile: false,
        };
      }
    }

    const th = this._lastScene?.tutorialHighlight;
    if (!targetRect && th && this.renderer && typeof this.renderer.gridToScreen === 'function') {
      const sz = th.size || 1;
      const pt = this.renderer.gridToScreen(th.gx + sz * 0.5, th.gy + sz * 0.5);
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

    if (th) {
      // Suppress duplicate world-space arrow whenever screen-space arrow is tracking a UI button or the tile itself
      th.hideWorldArrow = Boolean(arrow);
    }

    // 2. Position & orient `#tutorial-ui-arrow` accurately toward target edge without off-screen clipping
    if (arrow) {
      if (!targetRect) {
        arrow.classList.add('hidden');
      } else {
        arrow.classList.remove('hidden');
        const bounce = Math.sin((nowMs || 0) / 180) * 5;
        const arrowSz = 28;
        const halfA = arrowSz / 2;
        const gap = 8 + bounce;

        // Default SVG points DOWN (0 deg). Choose side with ample room inside stage:
        let side = 'above'; // arrow sits above target, pointing DOWN (0 deg)
        if (targetRect.top < 46) {
          side = 'below'; // arrow sits below target, pointing UP (180 deg)
        } else if (targetRect.left > sRect.width - 44 && targetRect.top > sRect.height - 44) {
          side = 'left'; // arrow sits left of target, pointing RIGHT (-90 deg)
        }

        let ax = targetRect.cx - halfA;
        let ay = targetRect.top - arrowSz - gap;
        let rotDeg = 0;

        if (side === 'below') {
          ax = targetRect.cx - halfA;
          ay = targetRect.bottom + gap;
          rotDeg = 180;
        } else if (side === 'left') {
          ax = targetRect.left - arrowSz - gap;
          ay = targetRect.cy - halfA;
          rotDeg = -90;
        }

        // Clamp inside viewport stage so arrow never clips off-screen
        const clampedX = Math.max(4, Math.min(sRect.width - arrowSz - 4, Math.round(ax)));
        const clampedY = Math.max(4, Math.min(sRect.height - arrowSz - 4, Math.round(ay)));
        arrow.style.transform = `translate3d(${clampedX}px, ${clampedY}px, 0) rotate(${rotDeg}deg)`;
      }
    }

    // 3. Reposition callout onto opposite side whenever target quadrant changes or forced
    if (callout && !callout.classList.contains('hidden') && !this._dragging) {
      const sideKey = targetRect
        ? `${this.step}:${targetRect.cx < sRect.width * 0.5 ? 'L' : 'R'}${targetRect.cy < sRect.height * 0.5 ? 'T' : 'B'}`
        : `${this.step}:none`;
      if (forceReposition || sideKey !== this._lastTargetSideKey) {
        this._lastTargetSideKey = sideKey;
        this._positionCalloutAwayFromTargets(callout, { keepUserPinIfClear: true, primaryTargetRect: targetRect });
      }
    }
  }

  _positionCalloutAwayFromTargets(callout, { keepUserPinIfClear = true, primaryTargetRect = null } = {}) {
    if (typeof document === 'undefined' || !callout || this._dragging) return;
    const stage = document.getElementById('viewport-stage') || callout.parentElement;
    if (!stage || typeof stage.getBoundingClientRect !== 'function') return;

    const sRect = stage.getBoundingClientRect();
    if (sRect.width < 40 || sRect.height < 40) return;

    const cW = Math.min(callout.offsetWidth || 295, sRect.width - 16);
    const cH = Math.min(callout.offsetHeight || (this.collapsed ? 38 : 138), sRect.height - 16);

    const obstacles = [];
    const pushViewportRect = (r, weight = 1) => {
      if (!r || (r.width === 0 && r.height === 0)) return;
      obstacles.push({
        left: r.left - sRect.left,
        top: r.top - sRect.top,
        right: r.right - sRect.left,
        bottom: r.bottom - sRect.top,
        cx: (r.left + r.right) / 2 - sRect.left,
        cy: (r.top + r.bottom) / 2 - sRect.top,
        weight,
      });
    };

    for (const spotEl of this._spotlitEls) {
      if (spotEl && typeof spotEl.getBoundingClientRect === 'function') {
        pushViewportRect(spotEl.getBoundingClientRect(), 2.6);
      }
    }

    for (const cid of ['hud-top-left', 'hud-top-right', 'hud-bottom-left', 'hud-bottom-right', 'dock-drawer', 'placement-confirm-bar']) {
      const node = document.getElementById(cid);
      if (node && !node.classList.contains('hidden')) {
        pushViewportRect(node.getBoundingClientRect(), cid === 'placement-confirm-bar' ? 2.0 : 1.35);
      }
    }

    const th = this._lastScene?.tutorialHighlight;
    if (th && this.renderer && typeof this.renderer.gridToScreen === 'function') {
      const sz = th.size || 1;
      const pt = this.renderer.gridToScreen(th.gx + sz * 0.5, th.gy + sz * 0.5);
      obstacles.push({
        left: pt.x - 52,
        top: pt.y - 62,
        right: pt.x + 52,
        bottom: pt.y + 40,
        cx: pt.x,
        cy: pt.y,
        weight: 2.4,
      });
    }

    const padX = 8;
    const topSafe = 44;
    const botSafe = 8;

    if (keepUserPinIfClear && this._userPinnedPos && this._lastPositionedStep === this.step) {
      const clampedL = Math.max(padX, Math.min(sRect.width - cW - padX, this._userPinnedPos.left));
      const clampedT = Math.max(6, Math.min(sRect.height - cH - 6, this._userPinnedPos.top));
      const userBox = { left: clampedL, top: clampedT, right: clampedL + cW, bottom: clampedT + cH };
      const hitsSpotlight = obstacles.some((ob) => ob.weight >= 1.8 && rectsOverlapWithMargin(userBox, ob, 6));
      if (!hitsSpotlight) {
        this._applyCalloutCoords(callout, clampedL, clampedT);
        return;
      }
    }

    const tlRect = document.getElementById('hud-top-left')?.getBoundingClientRect();
    const blRect = document.getElementById('hud-bottom-left')?.getBoundingClientRect();
    const trRect = document.getElementById('hud-top-right')?.getBoundingClientRect();
    const brRect = document.getElementById('hud-bottom-right')?.getBoundingClientRect();

    const midLeftTop = tlRect ? Math.max(8, tlRect.bottom - sRect.top + 8) : topSafe;
    const aboveBlTop = blRect ? Math.max(8, blRect.top - sRect.top - cH - 8) : Math.max(topSafe, sRect.height - cH - botSafe);
    const midRightTop = trRect ? Math.max(8, trRect.bottom - sRect.top + 8) : topSafe;
    const aboveBrTop = brRect ? Math.max(8, brRect.top - sRect.top - cH - 8) : Math.max(topSafe, sRect.height - cH - botSafe);
    const centerX = Math.max(padX, Math.round((sRect.width - cW) / 2));

    const candidates = [
      { name: 'top-center', left: centerX, top: 8 },
      { name: 'above-bottom-left', left: padX, top: aboveBlTop },
      { name: 'mid-left', left: padX, top: midLeftTop },
      { name: 'bottom-center', left: centerX, top: Math.max(8, sRect.height - cH - botSafe) },
      { name: 'above-bottom-right', left: Math.max(padX, sRect.width - cW - padX), top: aboveBrTop },
      { name: 'mid-right', left: Math.max(padX, sRect.width - cW - padX), top: midRightTop },
    ];

    let best = candidates[0];
    let bestScore = -Infinity;

    for (const cand of candidates) {
      const box = {
        left: cand.left,
        top: cand.top,
        right: cand.left + cW,
        bottom: cand.top + cH,
      };
      const bcx = (box.left + box.right) / 2;
      const bcy = (box.top + box.bottom) / 2;

      let score = 0;
      for (const ob of obstacles) {
        if (rectsOverlapWithMargin(box, ob, 10)) {
          score -= 12000 * ob.weight;
        }
        const dist = Math.hypot(bcx - ob.cx, bcy - ob.cy);
        score += dist * ob.weight;
      }

      // Opposite-side preference relative to active primary target
      if (primaryTargetRect) {
        const oppX = primaryTargetRect.cx < sRect.width * 0.5 ? bcx > sRect.width * 0.45 : bcx < sRect.width * 0.55;
        const oppY = primaryTargetRect.cy < sRect.height * 0.5 ? bcy > sRect.height * 0.42 : bcy < sRect.height * 0.58;
        if (oppX) score += 160;
        if (oppY) score += 160;
      } else {
        if (cand.name === 'top-center') score += 45;
        if (cand.name === 'above-bottom-left') score += 30;
      }

      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    this._lastPositionedStep = this.step;
    this._applyCalloutCoords(callout, Math.round(best.left), Math.round(best.top));
  }

  refresh(scene = this._lastScene, uiCtx = {}) {
    if (!this.active || typeof document === 'undefined') return;
    if (scene) this._lastScene = scene;
    if (uiCtx.renderer) this.renderer = uiCtx.renderer;
    if (uiCtx.selectedCatalogId !== undefined) this._lastSelectedId = uiCtx.selectedCatalogId;
    if (uiCtx.activeCategory !== undefined) this._lastActiveCat = uiCtx.activeCategory;
    if (uiCtx.buildMenuOpen !== undefined) this._buildMenuOpen = Boolean(uiCtx.buildMenuOpen);
    if (uiCtx.buildTrayOpen !== undefined) this._buildTrayOpen = Boolean(uiCtx.buildTrayOpen);

    // Auto-close construction menu whenever entering/sitting on a non-build step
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
        total: TOTAL_STEPS,
      });
    }

    if (nextBtn) {
      nextBtn.textContent = i18n.t(
        this.step === TOTAL_STEPS ? 'tutorial.finishBtn' : 'tutorial.nextBtn'
      );
    }

    let statusText = '';
    const h = this.hints || {};

    const spotlightBuildTarget = (cat, buildingId) => {
      if (this._pendingValidForId === buildingId) {
        const confirmBtn = document.getElementById('btn-confirm-place');
        if (confirmBtn && !confirmBtn.disabled && !confirmBtn.closest?.('.hidden')) {
          this._addSpotlight('#btn-confirm-place', { primary: true });
          return;
        }
      }
      if (this._lastSelectedId === buildingId) {
        // Ghost selected on map (waiting to move onto valid lot) -> point arrow at target map lot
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
        this._addSpotlight('#chip-trust');
        this._addSpotlight('#chip-ikhlas');
        this._addSpotlight('#btn-open-bank');
        this._addSpotlight('#btn-tutorial-next', { primary: true });
        statusText = i18n.t('tutorial.s5.status');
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

    if (statusEl) {
      statusEl.textContent = statusText;
    }

    this.updateFrame(typeof performance !== 'undefined' ? performance.now() : 0, true);
  }
}
