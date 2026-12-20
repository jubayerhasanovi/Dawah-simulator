/**
 * Interactive 6-Step In-Game Tutorial Controller for Scenario 0
 * ("First Steps of Khidmah" / "খিদমতের প্রথম পাঠ").
 *
 * Features (v2.2.1):
 *  - Compact (max-width: 310px), freely draggable via touch/mouse on its header bar
 *  - Tiny `▾` collapse/expand toggle button
 *  - Smart opposite-corner auto-positioning away from any spotlighted UI button,
 *    open build drawer, bottom confirm bar, or target map tile so it never overlaps
 *    what the player needs to see or tap.
 *  - Strictly ZERO Tasweer.
 */

import * as i18n from './i18n.js';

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
  constructor({ renderer = null, onComplete = null, onSkip = null } = {}) {
    this.renderer = renderer;
    this.onComplete = onComplete;
    this.onSkip = onSkip;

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
    this._spotlitEls = [];
    this._bound = false;

    // Drag & smart positioning state
    this._userPinnedPos = null; // { left, top } within #viewport-stage
    this._lastPositionedStep = 0;
    this._dragging = false;
    this._dragPointerId = null;
    this._dragOffsetX = 0;
    this._dragOffsetY = 0;

    this._onNextClick = () => this.nextStep();
    this._onSkipClick = () => this.skip();
    this._onCollapseClick = () => this.toggleCollapse();
  }

  setRenderer(renderer) {
    this.renderer = renderer;
  }

  _bindDom() {
    if (this._bound || typeof document === 'undefined') return;
    document.getElementById('btn-tutorial-next')?.addEventListener('click', this._onNextClick);
    document.getElementById('btn-tutorial-skip')?.addEventListener('click', this._onSkipClick);
    document.getElementById('btn-tutorial-collapse')?.addEventListener('click', this._onCollapseClick);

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
    this._clearSpotlights();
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
    this.refresh(this._lastScene, {
      selectedCatalogId: this._lastSelectedId,
      activeCategory: this._lastActiveCat,
    });
  }

  onCameraPan() {
    if (!this.active || this.step !== 1 || this.panned) return;
    this.panned = true;
    this.refresh(this._lastScene);
  }

  onCameraZoom() {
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
    for (const el of this._spotlitEls) {
      el?.classList?.remove('tutorial-spotlight');
    }
    this._spotlitEls = [];
  }

  _addSpotlight(selector) {
    if (typeof document === 'undefined') return;
    const nodes = document.querySelectorAll(selector);
    for (const el of nodes) {
      el.classList.add('tutorial-spotlight');
      this._spotlitEls.push(el);
    }
  }

  _positionCalloutAwayFromTargets(callout, { keepUserPinIfClear = true } = {}) {
    if (typeof document === 'undefined' || !callout || this._dragging) return;
    const stage = document.getElementById('viewport-stage') || callout.parentElement;
    if (!stage || typeof stage.getBoundingClientRect !== 'function') return;

    const sRect = stage.getBoundingClientRect();
    if (sRect.width < 40 || sRect.height < 40) return;

    const cW = Math.min(callout.offsetWidth || 295, sRect.width - 16);
    const cH = Math.min(callout.offsetHeight || (this.collapsed ? 38 : 138), sRect.height - 16);

    // Collect obstacles in stage-local coordinates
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
        pushViewportRect(spotEl.getBoundingClientRect(), 2.0);
      }
    }

    // Avoid open bottom dock drawer, bottom placement confirm bar, or corner HUD clusters
    for (const cid of ['hud-top-left', 'hud-top-right', 'hud-bottom-left', 'hud-bottom-right', 'dock-drawer', 'placement-confirm-bar']) {
      const node = document.getElementById(cid);
      if (node && !node.classList.contains('hidden')) {
        pushViewportRect(node.getBoundingClientRect(), cid === 'placement-confirm-bar' ? 1.8 : 1.3);
      }
    }

    // Avoid highlighted target tile on the isometric map
    const th = this._lastScene?.tutorialHighlight;
    if (th && this.renderer && typeof this.renderer.gridToScreen === 'function') {
      const sz = th.size || 1;
      const pt = this.renderer.gridToScreen(th.gx + sz * 0.5, th.gy + sz * 0.5);
      obstacles.push({
        left: pt.x - 48,
        top: pt.y - 54,
        right: pt.x + 48,
        bottom: pt.y + 38,
        cx: pt.x,
        cy: pt.y,
        weight: 2.2,
      });
    }

    const padX = 8;
    const topSafe = 44; // clears floating speed/bank corner pills
    const botSafe = 8;

    if (keepUserPinIfClear && this._userPinnedPos && this._lastPositionedStep === this.step) {
      const clampedL = Math.max(padX, Math.min(sRect.width - cW - padX, this._userPinnedPos.left));
      const clampedT = Math.max(6, Math.min(sRect.height - cH - 6, this._userPinnedPos.top));
      const userBox = { left: clampedL, top: clampedT, right: clampedL + cW, bottom: clampedT + cH };
      const hitsSpotlight = obstacles.some((ob) => ob.weight >= 1.8 && rectsOverlapWithMargin(userBox, ob, 4));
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
          score -= 10000 * ob.weight;
        }
        const dist = Math.hypot(bcx - ob.cx, bcy - ob.cy);
        score += dist * ob.weight;
      }
      // Mild preference for open top-center / left-side zones so bottom-right Build FAB & inspect sheet stay clear
      if (cand.name === 'top-center') score += 40;
      if (cand.name === 'above-bottom-left') score += 25;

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
      if (!this._buildMenuOpen) {
        this._addSpotlight('#btn-build-fab');
      } else if (!this._buildTrayOpen || this._lastActiveCat !== cat) {
        this._addSpotlight(`.dock-tab[data-cat="${cat}"]`);
      } else if (this._lastSelectedId !== buildingId) {
        this._addSpotlight(`.building-card[data-building-id="${buildingId}"]`);
      }
    };

    switch (this.step) {
      case 1: {
        titleEl.textContent = i18n.t('tutorial.s1.title');
        bodyEl.textContent = i18n.t('tutorial.s1.body');
        if (this.panned && this.zoomed) {
          statusText = i18n.t('tutorial.s1.done');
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
          spotlightBuildTarget('charity', 'water_station');
          if (this._lastScene && h.waterTile) {
            this._lastScene.tutorialHighlight = { ...h.waterTile, size: 1 };
          }
          statusText = i18n.t('tutorial.s2.pendingBuild');
        } else if (!this.waterDone) {
          bodyEl.textContent = i18n.t('tutorial.s2.bodySpeed');
          this._addSpotlight('.speed-btn[data-speed="2"]');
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
          spotlightBuildTarget('masjids', 'musalla');
          if (this._lastScene && h.leaseTile) {
            this._lastScene.tutorialHighlight = { ...h.leaseTile, size: 1 };
          }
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
          spotlightBuildTarget('waqf', 'waqf_shop');
          if (this._lastScene && h.waqfTile) {
            this._lastScene.tutorialHighlight = { ...h.waqfTile, size: 1 };
          }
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
        statusText = i18n.t('tutorial.s5.status');
        break;
      }
      case 6: {
        titleEl.textContent = i18n.t('tutorial.s6.title');
        if (!this.dawahPlaced) {
          bodyEl.textContent = i18n.t('tutorial.s6.bodyBuild');
          spotlightBuildTarget('dawah', 'dawah_stall');
          if (this._lastScene && h.dawahTile) {
            this._lastScene.tutorialHighlight = { ...h.dawahTile, size: 1 };
          }
          statusText = i18n.t('tutorial.s6.pendingBuild');
        } else if (!this.dawahDone) {
          bodyEl.textContent = i18n.t('tutorial.s6.bodySpeed');
          this._addSpotlight('.speed-btn[data-speed="2"]');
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

    this._positionCalloutAwayFromTargets(callout, { keepUserPinIfClear: true });
  }
}
