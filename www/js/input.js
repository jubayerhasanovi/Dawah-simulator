/**
 * Selectable Touch & Mouse input controller for Islamic Community & Dawah Tycoon.
 * Supports live switching between 'auto', 'touch', and 'mouse' control modes:
 *  - 'mouse': Mouse drag pan, wheel stepped zoom at cursor, hover highlight, left-click tap.
 *  - 'touch': 1-finger kinetic pan, 2-finger stepped pinch zoom, tap selection.
 *  - 'auto':  Simultaneous touch & mouse support with synthetic-mouse suppression.
 *  - Keyboard: WASD / Arrow keys to pan, +/- to zoom, C/Home to center camera.
 */

import { CONTROL_MODES, DEFAULT_CONTROL_MODE } from './config.js';

const DRAG_THRESHOLD_PX = 6;
const TOUCH_TAP_THRESHOLD_PX = 10;
const TOUCH_TAP_MAX_MS = 350;
const SYNTHETIC_MOUSE_GUARD_MS = 450;
const WHEEL_DEBOUNCE_MS = 85;
const INERTIA_FRICTION = 0.88;

export class InputController {
  constructor({
    canvas,
    renderer,
    controlMode = DEFAULT_CONTROL_MODE,
    onTileTap = null,
    onHoverChange = null,
    onZoomChange = null,
    onCameraPan = null,
    isPointOnGhost = null,
    onGhostDragMove = null,
    onGhostDragEnd = null,
    onGhostTouchCancel = null,
  }) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.onTileTap = onTileTap;
    this.onHoverChange = onHoverChange;
    this.onZoomChange = onZoomChange;
    this.onCameraPan = onCameraPan;
    this.isPointOnGhost = isPointOnGhost;
    this.onGhostDragMove = onGhostDragMove;
    this.onGhostDragEnd = onGhostDragEnd;
    this.onGhostTouchCancel = onGhostTouchCancel;

    this.controlMode = controlMode;
    this.lastTouchEndMs = 0;
    this.lastWheelZoomMs = 0;
    this._panAccum = 0;
    this.ghostDragging = false;
    this.lastGhostGrid = null;

    // Velocity for kinetic pan inertia (screen px/frame at ~60Hz)
    this.velocityX = 0;
    this.velocityY = 0;

    // Mouse state
    this.mouseDown = false;
    this.mouseButton = 0;
    this.mouseDragging = false;
    this.mouseStartX = 0;
    this.mouseStartY = 0;
    this.mouseLastX = 0;
    this.mouseLastY = 0;

    // Touch state
    this.touchMode = 'none'; // 'none' | 'pan' | 'pinch'
    this.touchStartX = 0;
    this.touchStartY = 0;
    this.touchLastX = 0;
    this.touchLastY = 0;
    this.touchStartMs = 0;
    this.touchMoved = false;
    this.pinchBaselineDist = 0;
    this.pinchLastMidX = 0;
    this.pinchLastMidY = 0;

    // Bound handlers
    this._onMouseDown = this._handleMouseDown.bind(this);
    this._onMouseMove = this._handleMouseMove.bind(this);
    this._onMouseUp = this._handleMouseUp.bind(this);
    this._onMouseLeave = this._handleMouseLeave.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onContextMenu = (e) => e.preventDefault();

    this._onTouchStart = this._handleTouchStart.bind(this);
    this._onTouchMove = this._handleTouchMove.bind(this);
    this._onTouchEnd = this._handleTouchEnd.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);

    this._bindEvents();
    this.setControlMode(controlMode);
  }

  _mouseEnabled() {
    return (
      this.controlMode === CONTROL_MODES.AUTO ||
      this.controlMode === CONTROL_MODES.MOUSE
    );
  }

  _touchEnabled() {
    return (
      this.controlMode === CONTROL_MODES.AUTO ||
      this.controlMode === CONTROL_MODES.TOUCH
    );
  }

  setControlMode(mode) {
    const valid =
      mode === CONTROL_MODES.TOUCH || mode === CONTROL_MODES.MOUSE
        ? mode
        : CONTROL_MODES.AUTO;
    this.controlMode = valid;

    // Reset active gesture state on switch
    this.mouseDown = false;
    this.mouseDragging = false;
    this.ghostDragging = false;
    this.lastGhostGrid = null;
    this.touchMode = 'none';
    this.velocityX = 0;
    this.velocityY = 0;

    if (valid === CONTROL_MODES.TOUCH && this.onHoverChange) {
      this.onHoverChange(null);
    }
  }

  getControlMode() {
    return this.controlMode;
  }

  _toCanvasCoords(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  _bindEvents() {
    this.canvas.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mouseup', this._onMouseUp);
    this.canvas.addEventListener('mouseleave', this._onMouseLeave);
    this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this._onContextMenu);

    this.canvas.addEventListener('touchstart', this._onTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this._onTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this._onTouchEnd, { passive: false });
    this.canvas.addEventListener('touchcancel', this._onTouchEnd, { passive: false });
    window.addEventListener('keydown', this._onKeyDown);
  }

  _notifyPan(dx, dy) {
    if (!this.onCameraPan) return;
    this._panAccum += Math.hypot(dx, dy);
    if (this._panAccum >= 18) {
      this._panAccum = 0;
      this.onCameraPan();
    }
  }

  _handleKeyDown(e) {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    // Ignore when any modal dialog is open
    if (typeof document !== 'undefined' && document.querySelector?.('.modal-backdrop:not(.hidden)')) {
      return;
    }
    const step = 64;
    switch (e.key) {
      case 'ArrowUp':
      case 'w':
      case 'W':
        e.preventDefault();
        this.renderer.panByScreen(0, step);
        this._notifyPan(0, step);
        break;
      case 'ArrowDown':
      case 's':
      case 'S':
        e.preventDefault();
        this.renderer.panByScreen(0, -step);
        this._notifyPan(0, -step);
        break;
      case 'ArrowLeft':
      case 'a':
      case 'A':
        e.preventDefault();
        this.renderer.panByScreen(step, 0);
        this._notifyPan(step, 0);
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        e.preventDefault();
        this.renderer.panByScreen(-step, 0);
        this._notifyPan(-step, 0);
        break;
      case '+':
      case '=':
        if (this.renderer.stepZoom(1) && this.onZoomChange) {
          this.onZoomChange(this.renderer.camera.zoom);
        }
        break;
      case '-':
      case '_':
        if (this.renderer.stepZoom(-1) && this.onZoomChange) {
          this.onZoomChange(this.renderer.camera.zoom);
        }
        break;
      case 'c':
      case 'C':
      case 'Home':
        this.velocityX = 0;
        this.velocityY = 0;
        this.renderer.centerOnMap();
        break;
      default:
        break;
    }
  }

  _isSyntheticMouse() {
    return (
      this.controlMode === CONTROL_MODES.AUTO &&
      performance.now() - this.lastTouchEndMs < SYNTHETIC_MOUSE_GUARD_MS
    );
  }

  _handleMouseDown(e) {
    if (!this._mouseEnabled() || this._isSyntheticMouse()) return;
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;

    const pt = this._toCanvasCoords(e.clientX, e.clientY);
    this.mouseDown = true;
    this.mouseButton = e.button;
    this.mouseDragging = false;
    this.mouseStartX = pt.x;
    this.mouseStartY = pt.y;
    this.mouseLastX = pt.x;
    this.mouseLastY = pt.y;
    this.velocityX = 0;
    this.velocityY = 0;

    if (e.button === 0 && this.isPointOnGhost && this.isPointOnGhost(pt.x, pt.y)) {
      this.ghostDragging = true;
      this.lastGhostGrid = this.renderer.screenToGrid(pt.x, pt.y);
    } else {
      this.ghostDragging = false;
    }
  }

  _handleMouseMove(e) {
    if (!this._mouseEnabled() || this._isSyntheticMouse()) return;
    const pt = this._toCanvasCoords(e.clientX, e.clientY);

    if (this.mouseDown && this.ghostDragging) {
      const grid = this.renderer.screenToGrid(pt.x, pt.y);
      if (
        !this.lastGhostGrid ||
        grid.gx !== this.lastGhostGrid.gx ||
        grid.gy !== this.lastGhostGrid.gy
      ) {
        this.lastGhostGrid = grid;
        this.mouseDragging = true;
        if (this.onGhostDragMove) this.onGhostDragMove(grid);
      }
      this.mouseLastX = pt.x;
      this.mouseLastY = pt.y;
      return;
    }

    if (this.mouseDown) {
      const dx = pt.x - this.mouseLastX;
      const dy = pt.y - this.mouseLastY;
      const totalDist = Math.hypot(pt.x - this.mouseStartX, pt.y - this.mouseStartY);

      if (totalDist > DRAG_THRESHOLD_PX) {
        this.mouseDragging = true;
      }

      if (this.mouseDragging) {
        this.renderer.panByScreen(dx, dy);
        this.velocityX = dx;
        this.velocityY = dy;
        this._notifyPan(dx, dy);
      }
      this.mouseLastX = pt.x;
      this.mouseLastY = pt.y;
      return;
    }

    if (e.target === this.canvas && this.onHoverChange) {
      const grid = this.renderer.screenToGrid(pt.x, pt.y);
      this.onHoverChange(grid);
    }
  }

  _handleMouseUp(e) {
    if (!this._mouseEnabled() || !this.mouseDown) return;
    const pt = this._toCanvasCoords(e.clientX, e.clientY);
    const wasDragging = this.mouseDragging;
    const wasGhostDrag = this.ghostDragging;
    const endGrid = this.lastGhostGrid;
    const btn = this.mouseButton;

    this.mouseDown = false;
    this.mouseDragging = false;
    this.ghostDragging = false;
    this.lastGhostGrid = null;

    if (wasGhostDrag) {
      if (this.onGhostDragEnd) this.onGhostDragEnd(endGrid);
      return;
    }

    if (!wasDragging && btn === 0 && e.target === this.canvas && this.onTileTap) {
      const grid = this.renderer.screenToGrid(pt.x, pt.y);
      this.onTileTap({
        gx: grid.gx,
        gy: grid.gy,
        screenX: pt.x,
        screenY: pt.y,
        source: 'mouse',
      });
    }
  }

  _handleMouseLeave() {
    if (!this._mouseEnabled()) return;
    if (this.onHoverChange) {
      this.onHoverChange(null);
    }
  }

  _handleWheel(e) {
    if (!this._mouseEnabled()) return;
    e.preventDefault();

    const now = performance.now();
    if (now - this.lastWheelZoomMs < WHEEL_DEBOUNCE_MS) return;
    if (Math.abs(e.deltaY) < 1) return;

    this.lastWheelZoomMs = now;
    const pt = this._toCanvasCoords(e.clientX, e.clientY);
    const delta = e.deltaY < 0 ? 1 : -1;
    if (this.renderer.stepZoom(delta, pt.x, pt.y) && this.onZoomChange) {
      this.onZoomChange(this.renderer.camera.zoom);
    }
  }

  _handleTouchStart(e) {
    if (!this._touchEnabled()) return;
    e.preventDefault();
    this.velocityX = 0;
    this.velocityY = 0;

    if (e.touches.length === 1) {
      const pt = this._toCanvasCoords(e.touches[0].clientX, e.touches[0].clientY);
      this.touchStartX = pt.x;
      this.touchStartY = pt.y;
      this.touchLastX = pt.x;
      this.touchLastY = pt.y;
      this.touchStartMs = performance.now();
      this.touchMoved = false;
      if (this.isPointOnGhost && this.isPointOnGhost(pt.x, pt.y)) {
        this.touchMode = 'ghost';
        this.lastGhostGrid = this.renderer.screenToGrid(pt.x, pt.y);
      } else {
        this.touchMode = 'pan';
      }
    } else if (e.touches.length >= 2) {
      if (this.touchMode === 'ghost') {
        const elapsedMs = performance.now() - this.touchStartMs;
        this.lastGhostGrid = null;
        if (this.onGhostTouchCancel) {
          this.onGhostTouchCancel({ withinGraceWindow: elapsedMs <= 100, elapsedMs });
        }
      }
      const p1 = this._toCanvasCoords(e.touches[0].clientX, e.touches[0].clientY);
      const p2 = this._toCanvasCoords(e.touches[1].clientX, e.touches[1].clientY);
      this.touchMode = 'pinch';
      this.touchMoved = true;
      this.pinchBaselineDist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      this.pinchLastMidX = (p1.x + p2.x) / 2;
      this.pinchLastMidY = (p1.y + p2.y) / 2;
    }
  }

  _handleTouchMove(e) {
    if (!this._touchEnabled()) return;
    e.preventDefault();

    if (this.touchMode === 'ghost' && e.touches.length === 1) {
      const pt = this._toCanvasCoords(e.touches[0].clientX, e.touches[0].clientY);
      if (Math.hypot(pt.x - this.touchStartX, pt.y - this.touchStartY) > TOUCH_TAP_THRESHOLD_PX) {
        this.touchMoved = true;
      }
      const grid = this.renderer.screenToGrid(pt.x, pt.y);
      if (
        !this.lastGhostGrid ||
        grid.gx !== this.lastGhostGrid.gx ||
        grid.gy !== this.lastGhostGrid.gy
      ) {
        this.lastGhostGrid = grid;
        this.touchMoved = true;
        if (this.onGhostDragMove) this.onGhostDragMove(grid);
      }
      this.touchLastX = pt.x;
      this.touchLastY = pt.y;
    } else if (this.touchMode === 'pan' && e.touches.length === 1) {
      const pt = this._toCanvasCoords(e.touches[0].clientX, e.touches[0].clientY);
      const dx = pt.x - this.touchLastX;
      const dy = pt.y - this.touchLastY;

      if (Math.hypot(pt.x - this.touchStartX, pt.y - this.touchStartY) > TOUCH_TAP_THRESHOLD_PX) {
        this.touchMoved = true;
      }

      this.renderer.panByScreen(dx, dy);
      this.velocityX = dx;
      this.velocityY = dy;
      this._notifyPan(dx, dy);
      this.touchLastX = pt.x;
      this.touchLastY = pt.y;
    } else if (e.touches.length >= 2) {
      const p1 = this._toCanvasCoords(e.touches[0].clientX, e.touches[0].clientY);
      const p2 = this._toCanvasCoords(e.touches[1].clientX, e.touches[1].clientY);
      const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;

      if (this.touchMode !== 'pinch') {
        if (this.touchMode === 'ghost') {
          const elapsedMs = performance.now() - this.touchStartMs;
          this.lastGhostGrid = null;
          if (this.onGhostTouchCancel) {
            this.onGhostTouchCancel({ withinGraceWindow: elapsedMs <= 100, elapsedMs });
          }
        }
        this.touchMode = 'pinch';
        this.pinchBaselineDist = dist;
        this.pinchLastMidX = midX;
        this.pinchLastMidY = midY;
      }

      this.touchMoved = true;

      // Smooth 2-finger midpoint camera pan
      const dMidX = midX - this.pinchLastMidX;
      const dMidY = midY - this.pinchLastMidY;
      if (Math.abs(dMidX) > 0.2 || Math.abs(dMidY) > 0.2) {
        this.renderer.panByScreen(dMidX, dMidY);
        this.velocityX = dMidX;
        this.velocityY = dMidY;
        this._notifyPan(dMidX, dMidY);
      }
      this.pinchLastMidX = midX;
      this.pinchLastMidY = midY;

      const ratio = dist / Math.max(10, this.pinchBaselineDist);
      if (ratio >= 1.2) {
        if (this.renderer.stepZoom(1, midX, midY) && this.onZoomChange) {
          this.onZoomChange(this.renderer.camera.zoom);
        }
        this.pinchBaselineDist = dist;
      } else if (ratio <= 0.83) {
        if (this.renderer.stepZoom(-1, midX, midY) && this.onZoomChange) {
          this.onZoomChange(this.renderer.camera.zoom);
        }
        this.pinchBaselineDist = dist;
      }
    }
  }

  _handleTouchEnd(e) {
    if (!this._touchEnabled()) return;
    e.preventDefault();
    this.lastTouchEndMs = performance.now();

    if (this.touchMode === 'ghost' && e.touches.length === 0) {
      const endGrid = this.lastGhostGrid;
      this.touchMode = 'none';
      this.lastGhostGrid = null;
      this.velocityX = 0;
      this.velocityY = 0;
      if (this.onGhostDragEnd) this.onGhostDragEnd(endGrid);
      return;
    }

    if (
      this.touchMode === 'pan' &&
      !this.touchMoved &&
      e.touches.length === 0 &&
      performance.now() - this.touchStartMs <= TOUCH_TAP_MAX_MS
    ) {
      const changed = e.changedTouches && e.changedTouches[0];
      const pt = changed
        ? this._toCanvasCoords(changed.clientX, changed.clientY)
        : { x: this.touchLastX, y: this.touchLastY };
      const grid = this.renderer.screenToGrid(pt.x, pt.y);
      if (this.onTileTap) {
        this.onTileTap({
          gx: grid.gx,
          gy: grid.gy,
          screenX: pt.x,
          screenY: pt.y,
          source: 'touch',
        });
      }
    }

    if (e.touches.length === 0) {
      this.touchMode = 'none';
    } else if (e.touches.length === 1) {
      // Dropped from 2 fingers to 1: reset pan anchor cleanly to avoid jump
      const pt = this._toCanvasCoords(e.touches[0].clientX, e.touches[0].clientY);
      this.touchMode = 'pan';
      this.touchLastX = pt.x;
      this.touchLastY = pt.y;
      this.touchMoved = true;
      this.velocityX = 0;
      this.velocityY = 0;
    }
  }

  update(dtSeconds = 1 / 60) {
    if (this.mouseDragging || this.touchMode !== 'none') return;
    if (Math.abs(this.velocityX) < 0.08 && Math.abs(this.velocityY) < 0.08) {
      this.velocityX = 0;
      this.velocityY = 0;
      return;
    }

    const stepScale = Math.min(2.5, Math.max(0.25, dtSeconds * 60));
    this.renderer.panByScreen(this.velocityX * stepScale, this.velocityY * stepScale);
    const decay = Math.pow(INERTIA_FRICTION, stepScale);
    this.velocityX *= decay;
    this.velocityY *= decay;
  }

  destroy() {
    this.canvas.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mouseup', this._onMouseUp);
    this.canvas.removeEventListener('mouseleave', this._onMouseLeave);
    this.canvas.removeEventListener('wheel', this._onWheel);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);

    this.canvas.removeEventListener('touchstart', this._onTouchStart);
    this.canvas.removeEventListener('touchmove', this._onTouchMove);
    this.canvas.removeEventListener('touchend', this._onTouchEnd);
    this.canvas.removeEventListener('touchcancel', this._onTouchEnd);
    window.removeEventListener('keydown', this._onKeyDown);
  }
}
