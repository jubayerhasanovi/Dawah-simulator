/**
 * PixiJS v8 WebGL Dual-Resolution 2:1 Isometric GPU Renderer
 * for Dawah v2.6.0.
 *
 * Features:
 *  - Strictly PixiJS v8 APIs with nearest-neighbor pixel-art filtering
 *  - Shared TextureSource slicing for all 71 dual-res sprites (59 4-frame + 12 2-frame)
 *  - Smooth keyframed Day <-> Night sprite crossfade (zero translucent ghosting, zero extra full-night draw work)
 *  - 8x8 chunked static terrain containers of batched PIXI.Sprites (zero blank-bake risk)
 *  - 4-corner isometric viewport frustum culling (safe fallback if canvas is 0x0 or NaN)
 *  - Cached topological depth sorting (re-sorts only when entity membership/positions change)
 *  - Pooled additive night amber glow sprites (alpha <= 0.13) & world-space weather pools
 *  - Graceful webglcontextlost / webglcontextrestored handling & leak-free HD/Retro switching
 *  - Zero music, zero tasweer, zero external CDN dependencies
 */

import {
  DEFAULT_RESOLUTION_MODE,
  DEFAULT_ZOOM,
  DISTRICT_COLORS,
  DISTRICT_OVERLAY_ALPHA,
  FACING_DIRECTIONS,
  FRAME_INDEX,
  getResolutionTileMetrics,
  GRAPHICS_QUALITY_MODES,
  isPrayerSpaceId,
  LANGUAGES,
  MAX_ZOOM,
  MIN_ZOOM,
  normalizeGraphicsQuality,
  PALETTE,
  RESIDENTIAL_SPRITE_KEYS,
  RESOLUTION_MODES,
} from './config.js';
import { getManifest, isAssetsLoaded, getSpriteImage } from './assets.js';
import { getLanguage, t } from './i18n.js';
import {
  generateProceduralTiles,
  getEmptyLandKey,
  getTileCanvas,
  getTileResolutionMode,
  resolveBridgeVariant,
  resolveRoadVariant,
  resolveSeaVariant,
  resolveWaterVariant,
  setTileResolutionMode,
} from './tiles.js';

export const CHUNK_SIZE = 8;

const FALLBACK_GROUND_FLUSH_SPRITES = new Set([
  'bd_pukur_ghat',
  'bd_botgach_chattar',
  'city_plaza_fountain',
  'city_park',
  'city_open_maath',
  'city_parking_lot',
  'city_flower_garden',
  'city_tree_grove',
  'vacant_lot',
  'city_chattar_clock',
  'nat_mountain_peak',
  'nat_hill_green',
  'nat_tea_garden',
  'nat_waterfall_cliff',
  'nat_paddy_field',
  'nat_rock_outcrop',
  'nat_beach_palm',
  'nat_lighthouse_pier',
  'nat_mangrove_cluster',
  'nat_river_ghat_boat',
  'nat_bamboo_grove',
]);

export function isGroundFlushSprite(spriteKey) {
  const meta = getManifest()?.sprites?.[spriteKey];
  if (meta && typeof meta.groundFlush === 'boolean') {
    return meta.groundFlush;
  }
  return FALLBACK_GROUND_FLUSH_SPRITES.has(spriteKey);
}

function clampPulseAlpha(val) {
  if (!Number.isFinite(val)) return 0.65;
  return Math.max(0.30, Math.min(0.92, val));
}

const TEA_GARDEN_TINT_VARIANTS = Object.freeze([0xffffff, 0xf3faf1, 0xeaf5e8]);

function multiplyHexTint(tintA, tintB) {
  if (tintA === 0xffffff) return tintB;
  if (tintB === 0xffffff) return tintA;
  const ar = (tintA >> 16) & 0xff;
  const ag = (tintA >> 8) & 0xff;
  const ab = tintA & 0xff;
  const br = (tintB >> 16) & 0xff;
  const bg = (tintB >> 8) & 0xff;
  const bb = tintB & 0xff;
  const rr = Math.round((ar * br) / 255);
  const rg = Math.round((ag * bg) / 255);
  const rb = Math.round((ab * bb) / 255);
  return (rr << 16) | (rg << 8) | rb;
}

function hexStringToNumber(hex, fallback = 0xffffff) {
  if (typeof hex === 'number') return hex;
  if (typeof hex !== 'string') return fallback;
  const cleaned = hex.trim().replace('#', '');
  if (cleaned.length === 6) {
    const n = parseInt(cleaned, 16);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function parseColorAlpha(str, fallbackColor = 0xffffff, fallbackAlpha = 1) {
  if (typeof str !== 'string') return { color: fallbackColor, alpha: fallbackAlpha };
  if (str.startsWith('#')) {
    return { color: hexStringToNumber(str, fallbackColor), alpha: fallbackAlpha };
  }
  const m = str.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (m) {
    const r = Math.max(0, Math.min(255, Number(m[1])));
    const g = Math.max(0, Math.min(255, Number(m[2])));
    const b = Math.max(0, Math.min(255, Number(m[3])));
    const a = m[4] === undefined ? fallbackAlpha : Math.max(0, Math.min(1, Number(m[4])));
    return { color: (r << 16) | (g << 8) | b, alpha: a };
  }
  return { color: fallbackColor, alpha: fallbackAlpha };
}

function hashStep(h, v) {
  let x = (h ^ (v | 0)) | 0;
  x = Math.imul(x, 0x01000193);
  return x | 0;
}

// Subtle luminance floor so Day sprites & roofs stay crisp and readable through sunset & deep dusk
export const DAY_SPRITE_LUMINANCE_FLOOR = 0.82;

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function wrapCycle01(v) {
  if (!Number.isFinite(v)) return 0;
  const m = v % 1;
  return m < 0 ? m + 1 : m;
}

function smoothstep01(t) {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function lerpNum(a, b, t) {
  return a + (b - a) * t;
}

function lerpRgb(c0, c1, t) {
  return [
    Math.round(lerpNum(c0[0], c1[0], t)),
    Math.round(lerpNum(c0[1], c1[1], t)),
    Math.round(lerpNum(c0[2], c1[2], t)),
  ];
}

function rgbToHexInt(rgb) {
  return ((rgb[0] & 0xff) << 16) | ((rgb[1] & 0xff) << 8) | (rgb[2] & 0xff);
}

function rgbToCss(rgb) {
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

/**
 * Enforce a minimum Rec.709 relative luminance floor on normalized [0..1] RGB tint
 * multipliers so roofs, domes, and structures remain clearly readable through sunset/dusk.
 */
export function applyLuminanceFloor(
  rNorm,
  gNorm,
  bNorm,
  minLuminance = DAY_SPRITE_LUMINANCE_FLOOR,
  minChannel = 0.78
) {
  let r = Math.max(minChannel, clamp01(rNorm));
  let g = Math.max(minChannel, clamp01(gNorm));
  let b = Math.max(minChannel, clamp01(bNorm));
  let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (lum < minLuminance) {
    const lift = clamp01((minLuminance - lum) / Math.max(1e-6, 1 - lum));
    r = lerpNum(r, 1, lift);
    g = lerpNum(g, 1, lift);
    b = lerpNum(b, 1, lift);
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const rgb = [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  return {
    r: rgb[0],
    g: rgb[1],
    b: rgb[2],
    hex: rgbToHexInt(rgb),
    luminance: lum,
  };
}

/**
 * Periodic full-day sky gradient keyframes across u in [0, 1]:
 *  - [0.00..0.24]: Day (serene emerald-teal daylight)
 *  - [0.26..0.41]: Warm amber / burnt-orange Sunset (Day sprites active)
 *  - [0.42..0.50): Deep Dusk twilight (Day sprites active with luminance floor)
 *  - [0.50..0.80]: Deep starlit Night (Night / lit-window frames & streetlamps active)
 *  - [0.82..0.95]: Pale Dawn (misty slate -> pearlescent rose-ivory horizon)
 *  - [0.95..1.00]: Smooth return to crisp Morning Day (matches u = 0.00)
 */
export const SKY_CYCLE_KEYFRAMES = Object.freeze([
  {
    u: 0.00,
    zenith: [31, 51, 48],
    upperMid: [40, 64, 59],
    lowerMid: [47, 74, 67],
    horizon: [27, 45, 42],
    sunRgb: [220, 234, 208],
    sunAlpha: 0.15,
    sunY: 0.14,
    atmoRgb: [244, 214, 156],
    atmoAlpha: 0.00,
    tintNorm: [1.00, 1.00, 1.00],
    rimRgb: [255, 255, 255],
  },
  {
    u: 0.24,
    zenith: [32, 53, 52],
    upperMid: [43, 68, 64],
    lowerMid: [55, 81, 72],
    horizon: [40, 56, 48],
    sunRgb: [242, 222, 174],
    sunAlpha: 0.17,
    sunY: 0.17,
    atmoRgb: [244, 197, 83],
    atmoAlpha: 0.015,
    tintNorm: [1.00, 0.99, 0.96],
    rimRgb: [250, 244, 230],
  },
  {
    u: 0.34,
    zenith: [36, 48, 68],
    upperMid: [92, 66, 70],
    lowerMid: [184, 102, 50],
    horizon: [226, 140, 56],
    sunRgb: [255, 158, 61],
    sunAlpha: 0.26,
    sunY: 0.30,
    atmoRgb: [224, 132, 52],
    atmoAlpha: 0.075,
    tintNorm: [1.00, 0.94, 0.86],
    rimRgb: [245, 192, 138],
  },
  {
    u: 0.41,
    zenith: [24, 34, 56],
    upperMid: [64, 47, 72],
    lowerMid: [140, 72, 52],
    horizon: [182, 92, 50],
    sunRgb: [240, 116, 48],
    sunAlpha: 0.20,
    sunY: 0.38,
    atmoRgb: [184, 92, 56],
    atmoAlpha: 0.09,
    tintNorm: [0.97, 0.90, 0.85],
    rimRgb: [216, 160, 132],
  },
  {
    u: 0.47,
    zenith: [14, 22, 41],
    upperMid: [28, 38, 64],
    lowerMid: [52, 43, 70],
    horizon: [76, 51, 66],
    sunRgb: [201, 100, 59],
    sunAlpha: 0.08,
    sunY: 0.44,
    atmoRgb: [29, 34, 59],
    atmoAlpha: 0.11,
    tintNorm: [0.87, 0.87, 0.92],
    rimRgb: [176, 168, 196],
  },
  {
    u: 0.51,
    zenith: [9, 16, 32],
    upperMid: [16, 28, 52],
    lowerMid: [20, 33, 59],
    horizon: [19, 27, 48],
    sunRgb: [138, 164, 200],
    sunAlpha: 0.01,
    sunY: 0.46,
    atmoRgb: [10, 18, 38],
    atmoAlpha: 0.155,
    tintNorm: [0.86, 0.87, 0.93],
    rimRgb: [215, 224, 245],
  },
  {
    u: 0.60,
    zenith: [8, 14, 28],
    upperMid: [14, 24, 46],
    lowerMid: [17, 29, 54],
    horizon: [9, 17, 34],
    sunRgb: [138, 164, 200],
    sunAlpha: 0.00,
    sunY: 0.44,
    atmoRgb: [10, 18, 38],
    atmoAlpha: 0.175,
    tintNorm: [0.86, 0.87, 0.93],
    rimRgb: [255, 255, 255],
  },
  {
    u: 0.78,
    zenith: [8, 14, 28],
    upperMid: [14, 24, 46],
    lowerMid: [18, 30, 55],
    horizon: [11, 20, 38],
    sunRgb: [150, 176, 210],
    sunAlpha: 0.00,
    sunY: 0.40,
    atmoRgb: [10, 18, 38],
    atmoAlpha: 0.17,
    tintNorm: [0.86, 0.87, 0.93],
    rimRgb: [248, 250, 255],
  },
  {
    u: 0.85,
    zenith: [15, 27, 43],
    upperMid: [27, 46, 66],
    lowerMid: [48, 70, 86],
    horizon: [78, 89, 96],
    sunRgb: [217, 197, 178],
    sunAlpha: 0.09,
    sunY: 0.33,
    atmoRgb: [28, 46, 66],
    atmoAlpha: 0.105,
    tintNorm: [0.93, 0.95, 0.98],
    rimRgb: [226, 232, 238],
  },
  {
    u: 0.92,
    zenith: [24, 44, 50],
    upperMid: [44, 70, 74],
    lowerMid: [82, 108, 102],
    horizon: [134, 136, 118],
    sunRgb: [244, 224, 196],
    sunAlpha: 0.18,
    sunY: 0.22,
    atmoRgb: [152, 172, 164],
    atmoAlpha: 0.045,
    tintNorm: [0.97, 0.98, 0.99],
    rimRgb: [236, 238, 228],
  },
  {
    u: 1.00,
    zenith: [31, 51, 48],
    upperMid: [40, 64, 59],
    lowerMid: [47, 74, 67],
    horizon: [27, 45, 42],
    sunRgb: [220, 234, 208],
    sunAlpha: 0.15,
    sunY: 0.14,
    atmoRgb: [244, 214, 156],
    atmoAlpha: 0.00,
    tintNorm: [1.00, 1.00, 1.00],
    rimRgb: [255, 255, 255],
  },
]);

/**
 * Continuous smoothstep Day <-> Night sprite crossfade factor across u in [0, 1):
 *  - [0.00..0.42): 0.0 (Day and early golden sunset)
 *  - [0.42..0.53): smoothstep 0.0 -> 1.0 across late dusk into Night (crosses u = 0.50 seamlessly)
 *  - [0.53..0.80): 1.0 (full Night)
 *  - [0.80..0.93): smoothstep 1.0 -> 0.0 across pre-dawn into Morning
 *  - [0.93..1.00): 0.0 (Morning)
 */
export function computeNightBlend(cycleProgress = 0) {
  const u = wrapCycle01(cycleProgress);
  if (u < 0.42 || u >= 0.93) return 0.0;
  if (u < 0.53) return smoothstep01((u - 0.42) / 0.11);
  if (u < 0.80) return 1.0;
  return 1.0 - smoothstep01((u - 0.80) / 0.13);
}

export function evaluateSkyCycle(cycleProgress = 0, { isBusyNight = false } = {}) {
  const u = wrapCycle01(cycleProgress);
  const nightBlend = computeNightBlend(u);
  const frames = SKY_CYCLE_KEYFRAMES;
  let k0 = frames[0];
  let k1 = frames[1];
  for (let i = 0; i < frames.length - 1; i++) {
    if (u >= frames[i].u && u <= frames[i + 1].u) {
      k0 = frames[i];
      k1 = frames[i + 1];
      break;
    }
  }
  const span = Math.max(1e-6, k1.u - k0.u);
  const t = smoothstep01((u - k0.u) / span);

  const zenithRgb = lerpRgb(k0.zenith, k1.zenith, t);
  const upperMidRgb = lerpRgb(k0.upperMid, k1.upperMid, t);
  const lowerMidRgb = lerpRgb(k0.lowerMid, k1.lowerMid, t);
  const horizonRgb = lerpRgb(k0.horizon, k1.horizon, t);
  const sunRgb = lerpRgb(k0.sunRgb, k1.sunRgb, t);
  const sunAlpha = lerpNum(k0.sunAlpha, k1.sunAlpha, t);
  const sunYRatio = lerpNum(k0.sunY, k1.sunY, t);

  let atmoRgb = lerpRgb(k0.atmoRgb, k1.atmoRgb, t);
  let atmoAlpha = lerpNum(k0.atmoAlpha, k1.atmoAlpha, t);
  if (isBusyNight && u >= 0.5 && u < 0.85) {
    atmoRgb = lerpRgb(atmoRgb, [14, 24, 48], 0.5);
    atmoAlpha *= 0.8;
  }

  const flooredTint = applyLuminanceFloor(
    lerpNum(k0.tintNorm[0], k1.tintNorm[0], t),
    lerpNum(k0.tintNorm[1], k1.tintNorm[1], t),
    lerpNum(k0.tintNorm[2], k1.tintNorm[2], t),
    DAY_SPRITE_LUMINANCE_FLOOR,
    0.78
  );
  const rimRgb = lerpRgb(k0.rimRgb, k1.rimRgb, t);

  let phaseLabel = 'day';
  if (u >= 0.26 && u < 0.42) phaseLabel = 'sunset';
  else if (u >= 0.42 && u < 0.50) phaseLabel = 'dusk';
  else if (u >= 0.50 && u < 0.82) phaseLabel = 'night';
  else if (u >= 0.82 && u < 0.96) phaseLabel = 'dawn';

  return {
    cycleProgress: u,
    nightBlend,
    phaseLabel,
    zenithRgb,
    upperMidRgb,
    lowerMidRgb,
    horizonRgb,
    zenithHex: rgbToHexInt(zenithRgb),
    upperMidHex: rgbToHexInt(upperMidRgb),
    lowerMidHex: rgbToHexInt(lowerMidRgb),
    horizonHex: rgbToHexInt(horizonRgb),
    sunTint: rgbToHexInt(sunRgb),
    sunAlpha,
    sunYRatio,
    atmoColor: rgbToHexInt(atmoRgb),
    atmoAlpha,
    daySpriteTint: flooredTint.hex,
    daySpriteLuminance: flooredTint.luminance,
    horizonRimTint: rgbToHexInt(rimRgb),
  };
}

const UNLIT_NIGHT_SPRITES = new Set([
  'vacant_lot',
  'construction_stage',
  'city_park',
  'city_tree_grove',
  'city_flower_garden',
  'city_open_maath',
  'city_parking_lot',
  'bd_pukur_ghat',
  'bd_botgach_chattar',
  'city_plaza_fountain',
  'city_waste_depot',
  'nat_mountain_peak',
  'nat_hill_green',
  'nat_tea_garden',
  'nat_waterfall_cliff',
  'nat_paddy_field',
  'nat_rock_outcrop',
  'nat_beach_palm',
  'nat_mangrove_cluster',
  'nat_bamboo_grove',
]);

const URBAN_PAD_DISTRICTS = new Set([
  'commercial_hub',
  'university_quarter',
  'high_skepticism',
]);

// Procedural PixiJS v2.6.0 lightweight foliage sway sprite set (zero sprite strip modifications)
export const FOLIAGE_SWAY_SPRITES = new Set([
  'city_tree_grove',
  'nat_bamboo_grove',
  'nat_beach_palm',
  'nat_mangrove_cluster',
  'nat_tea_garden',
]);

/**
 * Convert grid coordinates (gx, gy) to world-space top vertex of the diamond.
 */
export function gridToWorld(gx, gy, mode = getTileResolutionMode()) {
  const { halfW, halfH } = getResolutionTileMetrics(mode);
  return {
    x: (gx - gy) * halfW,
    y: (gx + gy) * halfH,
  };
}

/**
 * Convert world-space coordinates (wx, wy) to integer grid tile (gx, gy).
 */
export function worldToGrid(wx, wy, mode = getTileResolutionMode()) {
  const { halfW, halfH } = getResolutionTileMetrics(mode);
  const EPS = 1e-9;
  const gx = Math.floor((wx / halfW + wy / halfH) / 2 + EPS);
  const gy = Math.floor((wy / halfH - wx / halfW) / 2 + EPS);
  return { gx, gy };
}

export function clampZoom(zoom, minZoom = MIN_ZOOM, maxZoom = MAX_ZOOM) {
  const n = Number(zoom);
  if (!Number.isFinite(n)) return DEFAULT_ZOOM;
  return Math.max(minZoom, Math.min(maxZoom, n));
}

/**
 * Exact world-space bottom vertex of an N x N footprint starting at (gx, gy).
 */
export function getFootprintBottomWorld(gx, gy, size = 1, mode = getTileResolutionMode()) {
  const { halfW, halfH } = getResolutionTileMetrics(mode);
  return {
    x: (gx - gy) * halfW,
    y: (gx + gy + 2 * size) * halfH,
  };
}

/**
 * Topological + isometric depth sort for mixed 1x1, 2x2, and 3x3 structures.
 */
export function depthSortStructures(structures) {
  const n = structures.length;
  if (n <= 1) return structures.slice();

  const items = structures.map((s, idx) => {
    const size = s.size || 1;
    const gx = s.gx;
    const gy = s.gy;
    const maxGx = gx + size - 1;
    const maxGy = gy + size - 1;
    return {
      s,
      idx,
      gx,
      gy,
      maxGx,
      maxGy,
      depth: maxGx + maxGy,
    };
  });

  const adj = Array.from({ length: n }, () => []);
  const inDegree = new Int32Array(n);

  for (let i = 0; i < n; i++) {
    const a = items[i];
    for (let j = i + 1; j < n; j++) {
      const b = items[j];
      const aBehindX = a.maxGx < b.gx && !(b.maxGy < a.gy);
      const aBehindY = a.maxGy < b.gy && !(b.maxGx < a.gx);
      const bBehindX = b.maxGx < a.gx && !(a.maxGy < b.gy);
      const bBehindY = b.maxGy < a.gy && !(a.maxGx < b.gx);

      if ((aBehindX || aBehindY) && !(bBehindX || bBehindY)) {
        adj[i].push(j);
        inDegree[j] += 1;
      } else if ((bBehindX || bBehindY) && !(aBehindX || aBehindY)) {
        adj[j].push(i);
        inDegree[i] += 1;
      }
    }
  }

  const compareTie = (ia, ib) => {
    const a = items[ia];
    const b = items[ib];
    if (a.depth !== b.depth) return a.depth - b.depth;
    if (a.maxGx !== b.maxGx) return a.maxGx - b.maxGx;
    if (a.maxGy !== b.maxGy) return a.maxGy - b.maxGy;
    const aGhost = a.s.isGhost ? 1 : 0;
    const bGhost = b.s.isGhost ? 1 : 0;
    if (aGhost !== bGhost) return aGhost - bGhost;
    return a.idx - b.idx;
  };

  const ready = [];
  for (let i = 0; i < n; i++) {
    if (inDegree[i] === 0) ready.push(i);
  }
  ready.sort(compareTie);

  const ordered = [];
  const visited = new Uint8Array(n);

  while (ready.length > 0) {
    const u = ready.shift();
    visited[u] = 1;
    ordered.push(items[u].s);

    for (const v of adj[u]) {
      inDegree[v] -= 1;
      if (inDegree[v] === 0) {
        ready.push(v);
      }
    }
    if (ready.length > 1) {
      ready.sort(compareTie);
    }
  }

  if (ordered.length < n) {
    const remaining = [];
    for (let i = 0; i < n; i++) {
      if (!visited[i]) remaining.push(i);
    }
    remaining.sort(compareTie);
    for (const idx of remaining) {
      ordered.push(items[idx].s);
    }
  }

  return ordered;
}

function makeOffscreenCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { canvas: c, ctx };
}

function getFontStack() {
  return getLanguage() === LANGUAGES.BN
    ? '"Noto Sans Bengali", "Hind Siliguri", sans-serif'
    : '"Trebuchet MS", system-ui, sans-serif';
}

export class IsometricRenderer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.app = null;
    this.ready = false;
    this.readyPromise = null;
    this._contextLost = false;
    this._destroyed = false;
    this._pendingCenterOnVisible = false;
    this._pendingGridCenter = null;
    this._queuedScene = null;
    this._onWindowResize = null;

    this.resolutionMode =
      options.resolutionMode === RESOLUTION_MODES.RETRO
        ? RESOLUTION_MODES.RETRO
        : DEFAULT_RESOLUTION_MODE;
    this.tileMetrics = getResolutionTileMetrics(this.resolutionMode);

    const initialZoom = clampZoom(options.zoom ?? DEFAULT_ZOOM, MIN_ZOOM, MAX_ZOOM);
    this.camera = {
      x: 0,
      y: 0,
      zoom: initialZoom,
      targetZoom: initialZoom,
      zoomAnchorX: null,
      zoomAnchorY: null,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      viewWidth: 800,
      viewHeight: 600,
      dpr: 1,
      mapWidth: options.mapWidth ?? 16,
      mapHeight: options.mapHeight ?? 16,
    };

    this.popups = [];
    this.weatherEnabled = true;
    this.graphicsQuality = normalizeGraphicsQuality(options.graphicsQuality) || GRAPHICS_QUALITY_MODES.HIGH;
    this._animTimeSec = 0;
    this._trafficClockSec = 0;
    this._waterClockSec = 0;
    this._popAnims = new Map(); // entityId -> { elapsed, duration, mode: 'place' | 'complete' }
    this._initWeatherPools();
    this._initAmbientLifePools();

    // GPU Resource Caches
    this._spriteSources = new Map();
    this._spriteFrames = new Map(); // spriteKey -> Texture[]
    this._tileTextures = new Map(); // tileKey -> Texture
    this._fxTextures = new Map();   // fxKey -> Texture
    this._builtResMode = null;

    // Scene Graph Layers
    this.backdropLayer = null;
    this.worldContainer = null;
    this.horizonLayer = null;
    this.terrainChunkLayer = null;
    this.animatedTileLayer = null;
    this.districtLayer = null;
    this.gridGraphics = null;
    this.groundOverlayLayer = null;
    this.entityLayer = null;
    this.slabLayer = null;
    this.nightGlowLayer = null;
    this.overlayLayer = null;
    this.weatherLayer = null;
    this.atmosphereLayer = null;

    // Chunk & Scene Caches
    this._chunks = new Map(); // `${cx},${cy}` -> { sprite, rt, hash, minX, maxX, minY, maxY, cx, cy }
    this._dirtyChunks = new Set();
    this._forceAllChunksDirty = true;
    this._sceneRef = null;
    this._slabHash = null;
    this._horizonKey = null;
    this._gridKey = null;
    this._animatedTilesKey = null;
    this._animatedWaterEntries = []; // { sprite, gx, gy, kind, key0, key1 }
    this._districtEntries = [];      // { sprite, gx, gy, color, alpha }
    this._districtKey = null;
    this._roadFurniture = [];        // { id, gx, gy, size, propKind, axis }
    this._roadFurnitureKey = null;
    this._lastEntitiesSig = '';
    this._sortedEntities = [];
    this._entitySprites = new Map(); // id -> { sprite, propKind, meta }
    this._glowPool = [];
    this._groundOverlayPool = [];
    this._leaseTagPool = [];
    this._buildBadgePool = [];
    this._popupTextPool = [];
    this._rainSprites = [];
    this._splashSprites = [];
    this._mistSprites = [];
    this._glintSprites = [];
    this._gleamSprites = [];
    this._eidMoteSprites = [];
    this._walkingReachTag = null;
    this._hoverGfx = null;
    this._selectionGfx = null;
    this._dragCueGfx = null;
    this._tutorialArrowSprite = null;
    this._backdropSprite = null;
    this._backdropSunSprite = null;
    this._backdropCanvas = null;
    this._backdropCtx = null;
    this._lastBackdropQuant = -1;
    this._skyCycleProgress = null;
    this._skySceneRef = null;
    this._lastHorizonRimTint = 0xffffff;
    this._atmoNightRect = null;
    this._atmoWeatherRect = null;
    this._atmoEidRect = null;
    this._lastBackdropNight = null;
    this._lastWaterFrame = -1;
    this._lastStructCount = -1;
    this._resizeObserver = null;
    this._onContextLost = null;
    this._onContextRestored = null;

    setTileResolutionMode(this.resolutionMode);
    if (typeof document !== 'undefined') {
      generateProceduralTiles(this.resolutionMode);
    }
  }

  _measureHostViewport() {
    if (!this.canvas) return { width: 0, height: 0, visible: false };
    const host = this.canvas.parentElement;
    if (host) {
      const hr = typeof host.getBoundingClientRect === 'function' ? host.getBoundingClientRect() : null;
      const hw = Math.round(hr?.width || host.clientWidth || 0);
      const hh = Math.round(hr?.height || host.clientHeight || 0);
      return { width: hw, height: hh, visible: hw > 0 && hh > 0 };
    }
    const cr = typeof this.canvas.getBoundingClientRect === 'function' ? this.canvas.getBoundingClientRect() : null;
    const cw = Math.round(cr?.width || this.canvas.clientWidth || 0);
    const ch = Math.round(cr?.height || this.canvas.clientHeight || 0);
    return { width: cw, height: ch, visible: cw > 0 && ch > 0 };
  }

  async init() {
    if (this.ready || this._destroyed) return this;
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = (async () => {
      const PIXI = globalThis.PIXI;
      if (!PIXI || !this.canvas) {
        throw new Error('PixiJS v8 (www/vendor/pixi.min.js) is required before initializing IsometricRenderer');
      }

      PIXI.TextureStyle.defaultOptions.scaleMode = 'nearest';

      const measured = this._measureHostViewport();
      const initW = measured.visible
        ? measured.width
        : Math.max(320, Math.round(globalThis.window?.innerWidth || 800));
      const initH = measured.visible
        ? measured.height
        : Math.max(240, Math.round(globalThis.window?.innerHeight || 600));
      const dpr = this.resolveEffectiveDpr();

      const app = new PIXI.Application();
      await app.init({
        canvas: this.canvas,
        width: initW,
        height: initH,
        preference: 'webgl',
        antialias: false,
        roundPixels: true,
        resolution: dpr,
        autoDensity: true,
        powerPreference: 'high-performance',
        backgroundAlpha: 1,
        backgroundColor: 0x0f2222,
      });
      app.ticker.stop();
      this.app = app;
      this.camera.viewWidth = Math.max(1, Math.round(app.screen.width || initW));
      this.camera.viewHeight = Math.max(1, Math.round(app.screen.height || initH));
      this.camera.dpr = dpr;

      this._onContextLost = (e) => {
        e.preventDefault();
        this._contextLost = true;
      };
      this._onContextRestored = () => {
        this._contextLost = false;
        this._rebuildAllGpuResources();
      };
      this.canvas.addEventListener('webglcontextlost', this._onContextLost, false);
      this.canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);

      this._buildSceneGraph();
      this._rebuildAllGpuResources();
      this.resize();

      if (typeof ResizeObserver !== 'undefined') {
        const target = this.canvas.parentElement || this.canvas;
        this._resizeObserver = new ResizeObserver(() => this.resize());
        this._resizeObserver.observe(target);
      }
      if (typeof globalThis.window?.addEventListener === 'function') {
        this._onWindowResize = () => this.resize();
        globalThis.window.addEventListener('resize', this._onWindowResize);
      }

      this.ready = true;
      if (this._queuedScene) {
        const qs = this._queuedScene;
        this._queuedScene = null;
        this.prepareScene(qs, { center: this._pendingCenterOnVisible });
      } else if (this._pendingCenterOnVisible && this._measureHostViewport().visible) {
        this._flushPendingCameraCenter();
      }
      return this;
    })();

    return this.readyPromise;
  }

  destroy() {
    this._destroyed = true;
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this._onWindowResize && typeof globalThis.window?.removeEventListener === 'function') {
      globalThis.window.removeEventListener('resize', this._onWindowResize);
      this._onWindowResize = null;
    }
    if (this.canvas) {
      if (this._onContextLost) this.canvas.removeEventListener('webglcontextlost', this._onContextLost);
      if (this._onContextRestored) this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored);
    }
    this._destroyChunks();
    this._destroySpriteTextures();
    this._destroyTileTextures();
    this._destroyFxTextures();
    if (this.app) {
      this.app.destroy(false, { children: true, texture: false });
      this.app = null;
    }
    this.ready = false;
    this.readyPromise = null;
  }

  _buildSceneGraph() {
    const PIXI = globalThis.PIXI;
    const stage = this.app.stage;
    stage.removeChildren();

    this.backdropLayer = new PIXI.Container();
    this._backdropSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    this._backdropSunSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    this.backdropSprite = this._backdropSprite;
    this.backdropSunSprite = this._backdropSunSprite;
    this.backdropLayer.addChild(this._backdropSprite, this._backdropSunSprite);

    this.worldContainer = new PIXI.Container();

    this.horizonLayer = new PIXI.Container();
    this.terrainChunkLayer = new PIXI.Container();
    this.animatedTileLayer = new PIXI.Container();
    this.districtLayer = new PIXI.Container();
    this.gridGraphics = new PIXI.Graphics();
    this.groundOverlayLayer = new PIXI.Container();
    this._hoverGfx = new PIXI.Graphics();
    this._selectionGfx = new PIXI.Graphics();
    this._dragCueGfx = new PIXI.Graphics();
    this.entityLayer = new PIXI.Container();
    this.slabLayer = new PIXI.Graphics();
    this.nightGlowLayer = new PIXI.Container();
    this.overlayLayer = new PIXI.Container();
    this.weatherLayer = new PIXI.Container();

    this._tutorialArrowSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    this._tutorialArrowSprite.anchor.set(0.5, 1);
    this._tutorialArrowSprite.visible = false;

    this.worldContainer.addChild(
      this.horizonLayer,
      this.terrainChunkLayer,
      this.animatedTileLayer,
      this.districtLayer,
      this.gridGraphics,
      this.groundOverlayLayer,
      this._hoverGfx,
      this._selectionGfx,
      this._dragCueGfx,
      this.entityLayer,
      this.slabLayer,
      this.nightGlowLayer,
      this.overlayLayer,
      this.weatherLayer
    );
    this.overlayLayer.addChild(this._tutorialArrowSprite);

    this.atmosphereLayer = new PIXI.Container();
    this._atmoNightRect = new PIXI.Graphics();
    this._atmoWeatherRect = new PIXI.Graphics();
    this._atmoEidRect = new PIXI.Graphics();
    this.atmosphereLayer.addChild(this._atmoNightRect, this._atmoWeatherRect, this._atmoEidRect);

    stage.addChild(this.backdropLayer, this.worldContainer, this.atmosphereLayer);

    // Pre-allocate weather & celebration sprites inside worldContainer (zero per-frame allocation)
    this._rainSprites = this._rainDrops.map(() => {
      const sp = new PIXI.Sprite(PIXI.Texture.EMPTY);
      sp.visible = false;
      this.weatherLayer.addChild(sp);
      return sp;
    });
    this._splashSprites = this._splashes.map(() => {
      const sp = new PIXI.Sprite(PIXI.Texture.EMPTY);
      sp.anchor.set(0.5, 0.5);
      sp.visible = false;
      this.weatherLayer.addChild(sp);
      return sp;
    });
    this._mistSprites = this._mistBands.map(() => {
      const sp = new PIXI.Sprite(PIXI.Texture.EMPTY);
      sp.visible = false;
      this.weatherLayer.addChild(sp);
      return sp;
    });
    this._glintSprites = this._waterGlints.map(() => {
      const sp = new PIXI.Sprite(PIXI.Texture.EMPTY);
      sp.anchor.set(0.5, 0.5);
      sp.visible = false;
      this.groundOverlayLayer.addChild(sp);
      return sp;
    });
    this._gleamSprites = this._completionGleams.map(() => {
      const sp = new PIXI.Sprite(PIXI.Texture.EMPTY);
      sp.anchor.set(0.5, 0.5);
      sp.visible = false;
      this.overlayLayer.addChild(sp);
      return sp;
    });
    this._eidMoteSprites = this._eidMotes.map(() => {
      const sp = new PIXI.Sprite(PIXI.Texture.EMPTY);
      sp.anchor.set(0.5, 0.5);
      sp.visible = false;
      this.overlayLayer.addChild(sp);
      return sp;
    });
    {
      const c = new PIXI.Container();
      c.visible = false;
      const bg = new PIXI.Graphics();
      const txt = new PIXI.Text({
        text: '',
        style: {
          fontFamily: getFontStack(),
          fontSize: 10,
          fontWeight: 'bold',
          fill: 0xbaf5ce,
        },
      });
      txt.anchor.set(0.5, 0.5);
      c.addChild(bg, txt);
      this.overlayLayer.addChild(c);
      this._walkingReachTag = { c, bg, txt, label: '', scale: 0 };
    }
  }

  _rebuildAllGpuResources() {
    if (!this.app || this._destroyed) return;
    this._destroyChunks();
    this._buildProceduralTileTextures(this.resolutionMode);
    this._buildSpriteTextures(this.resolutionMode);
    this._buildFxTextures(this.resolutionMode);
    this._builtResMode = this.resolutionMode;

    // Bind FX textures to persistent sprites
    if (this._backdropSprite) {
      this._backdropSprite.texture =
        this._fxTextures.get('backdropDynamic') ||
        this._fxTextures.get('backdropDay') ||
        globalThis.PIXI.Texture.EMPTY;
      this._lastBackdropNight = null;
      this._lastBackdropQuant = -1;
    }
    if (this._backdropSunSprite) {
      this._backdropSunSprite.texture = this._fxTextures.get('sunGlow') || globalThis.PIXI.Texture.EMPTY;
      this._backdropSunSprite.anchor.set(0.5, 0.5);
    }
    if (this._tutorialArrowSprite) {
      this._tutorialArrowSprite.texture = this._fxTextures.get('tutorialArrow') || globalThis.PIXI.Texture.EMPTY;
    }
    for (const sp of this._rainSprites) {
      sp.texture = this._fxTextures.get('rainDash2') || globalThis.PIXI.Texture.EMPTY;
    }
    for (const sp of this._mistSprites) {
      sp.texture = this._fxTextures.get('mistBand') || globalThis.PIXI.Texture.EMPTY;
    }
    for (const sp of this._glintSprites) {
      sp.texture = this._fxTextures.get('waterGlint') || globalThis.PIXI.Texture.EMPTY;
    }
    for (const sp of this._gleamSprites) {
      sp.texture = this._fxTextures.get('goldGlint') || globalThis.PIXI.Texture.EMPTY;
    }
    for (const sp of this._eidMoteSprites) {
      sp.texture = this._fxTextures.get('goldGlint') || globalThis.PIXI.Texture.EMPTY;
    }

    // Force rebuild of scene-graph caches
    this.markAllChunksDirty();
    this._clearEntitySprites();
    this._clearAnimatedTiles();
    this._clearDistrictSprites();
    this._lastEntitiesSig = '';
    this._roadFurnitureKey = null;
    this._slabHash = null;
    this._horizonKey = null;
    this._gridKey = null;
  }

  _destroySpriteTextures() {
    for (const arr of this._spriteFrames.values()) {
      for (const tex of arr) {
        try { tex.destroy(false); } catch { /* ignore */ }
      }
    }
    this._spriteFrames.clear();
    for (const src of this._spriteSources.values()) {
      try { src.destroy(); } catch { /* ignore */ }
    }
    this._spriteSources.clear();
  }

  _destroyTileTextures() {
    for (const tex of this._tileTextures.values()) {
      try { tex.destroy(true); } catch { /* ignore */ }
    }
    this._tileTextures.clear();
  }

  _destroyFxTextures() {
    for (const tex of this._fxTextures.values()) {
      try { tex.destroy(true); } catch { /* ignore */ }
    }
    this._fxTextures.clear();
  }

  _buildSpriteTextures(mode) {
    const PIXI = globalThis.PIXI;
    this._destroySpriteTextures();
    const manifest = getManifest();
    if (!manifest?.sprites || !isAssetsLoaded(mode)) return;

    for (const [key, meta] of Object.entries(manifest.sprites)) {
      let img;
      try {
        img = getSpriteImage(key, mode);
      } catch {
        continue;
      }
      if (!img || !img.complete || !(img.naturalWidth > 0) || !(img.naturalHeight > 0)) {
        continue;
      }
      const source = new PIXI.ImageSource({ resource: img, scaleMode: 'nearest' });
      this._spriteSources.set(key, source);

      const dim = meta[mode];
      if (!dim || !(dim.frameWidth > 0) || !(dim.frameHeight > 0)) continue;
      const count = meta.frames === 2 ? 2 : 4;
      const srcW = source.width || img.naturalWidth;
      const srcH = source.height || img.naturalHeight;
      const frames = [];
      for (let fi = 0; fi < count; fi++) {
        const fx = Math.max(0, Math.min(srcW - 1, fi * dim.frameWidth));
        const fw = Math.max(1, Math.min(dim.frameWidth, srcW - fx));
        const fh = Math.max(1, Math.min(dim.frameHeight, srcH));
        const frameRect = new PIXI.Rectangle(fx, 0, fw, fh);
        frames.push(new PIXI.Texture({ source, frame: frameRect }));
      }
      this._spriteFrames.set(key, frames);
    }
  }

  _buildProceduralTileTextures(mode) {
    const PIXI = globalThis.PIXI;
    this._destroyTileTextures();
    const cache = generateProceduralTiles(mode);
    for (const [key, canvas] of cache.entries()) {
      if (!canvas || !(canvas.width > 0) || !(canvas.height > 0)) continue;
      const source = new PIXI.CanvasSource({ resource: canvas, scaleMode: 'nearest' });
      this._tileTextures.set(key, new PIXI.Texture({ source }));
    }
  }

  _makeCanvasTexture(canvas, scaleMode = 'nearest') {
    const PIXI = globalThis.PIXI;
    return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, scaleMode }) });
  }

  _buildFxTextures(mode) {
    this._destroyFxTextures();
    const s = getResolutionTileMetrics(mode).scale;

    // 1. 64x64 soft warm-amber radial glow sprite for night streetlamps & windows (additive blend)
    {
      const { canvas, ctx } = makeOffscreenCanvas(64, 64);
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
      grad.addColorStop(0, 'rgba(255, 214, 118, 1)');
      grad.addColorStop(0.45, 'rgba(255, 198, 92, 0.45)');
      grad.addColorStop(1, 'rgba(255, 180, 64, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      this._fxTextures.set('glowAmber64', this._makeCanvasTexture(canvas, 'linear'));
    }

    // 2. Backdrop vertical gradients (continuous dynamic sky canvas + Day/Night presets + tintable sun/dawn glow)
    for (const isNight of [false, true]) {
      const { canvas, ctx } = makeOffscreenCanvas(16, 128);
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      if (isNight) {
        g.addColorStop(0, '#080e1c');
        g.addColorStop(0.55, '#111d36');
        g.addColorStop(1, '#091122');
      } else {
        g.addColorStop(0, '#1f3330');
        g.addColorStop(0.52, '#2c453f');
        g.addColorStop(1, '#1a2b28');
      }
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 16, 128);
      this._fxTextures.set(isNight ? 'backdropNight' : 'backdropDay', this._makeCanvasTexture(canvas, 'linear'));
    }
    {
      const { canvas, ctx } = makeOffscreenCanvas(16, 128);
      this._backdropCanvas = canvas;
      this._backdropCtx = ctx;
      this._lastBackdropQuant = -1;
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, '#1f3330');
      g.addColorStop(0.36, '#28403b');
      g.addColorStop(0.72, '#2f4a43');
      g.addColorStop(1, '#1b2d2a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 16, 128);
      this._fxTextures.set('backdropDynamic', this._makeCanvasTexture(canvas, 'linear'));
    }
    {
      const { canvas, ctx } = makeOffscreenCanvas(128, 128);
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      g.addColorStop(0, 'rgba(255, 255, 255, 1)');
      g.addColorStop(0.45, 'rgba(255, 255, 255, 0.42)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      this._fxTextures.set('sunGlow', this._makeCanvasTexture(canvas, 'linear'));
    }

    // 3. White diamond texture for fast tintable district zone overlays
    {
      const { tileW, tileH } = getResolutionTileMetrics(mode);
      const { canvas, ctx } = makeOffscreenCanvas(tileW, tileH);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(tileW / 2, 0);
      ctx.lineTo(tileW, tileH / 2);
      ctx.lineTo(tileW / 2, tileH);
      ctx.lineTo(0, tileH / 2);
      ctx.closePath();
      ctx.fill();
      this._fxTextures.set('whiteDiamond', this._makeCanvasTexture(canvas, 'nearest'));
    }

    // 4. Streetlamp textures (NS & EW, Day & Night — strictly zero tasweer)
    for (const axis of ['ns', 'ew']) {
      for (const isNight of [false, true]) {
        const w = 16 * s;
        const h = 22 * s;
        const { canvas, ctx } = makeOffscreenCanvas(w, h);
        const bx = Math.round(w / 2);
        const by = h - 2 * s;
        const poleH = 14 * s;
        const armDir = axis === 'ns' ? 1 : -1;
        const lampX = bx + armDir * 2 * s;
        const lampY = by - poleH;

        ctx.fillStyle = 'rgba(10, 14, 18, 0.34)';
        ctx.fillRect(bx - 2 * s, by - s, 4 * s, 2 * s);
        ctx.fillStyle = '#262d36';
        ctx.fillRect(bx - s, by - 3 * s, 2 * s, 3 * s);
        ctx.fillStyle = '#384350';
        ctx.fillRect(bx - Math.floor(s * 0.5), lampY, Math.max(1, s), poleH - 2 * s);
        ctx.fillStyle = '#2b333d';
        ctx.fillRect(Math.min(bx, lampX), lampY, Math.abs(lampX - bx) + s, s);
        ctx.fillStyle = isNight ? '#fff4c4' : '#cbd4dc';
        ctx.fillRect(lampX - s, lampY + s, 2 * s, 2 * s);
        if (isNight) {
          ctx.fillStyle = '#ffd978';
          ctx.fillRect(lampX - s, lampY + 2 * s, 2 * s, s);
        }
        this._fxTextures.set(`lamp_${axis}_${isNight ? 'n' : 'd'}`, this._makeCanvasTexture(canvas, 'nearest'));
      }
    }

    // 5. Traffic light post textures (0: red, 1: amber, 2: green)
    const ledColors = ['#ff5e5b', '#f4c553', '#4df092'];
    for (let activeIdx = 0; activeIdx < 3; activeIdx++) {
      const w = 8 * s;
      const h = 24 * s;
      const { canvas, ctx } = makeOffscreenCanvas(w, h);
      const px = Math.round(w / 2);
      const py = h - 2 * s;
      const poleH = 12 * s;
      ctx.fillStyle = 'rgba(8, 12, 16, 0.36)';
      ctx.fillRect(px - s, py - s, 3 * s, 2 * s);
      ctx.fillStyle = '#2d353e';
      ctx.fillRect(px, py - poleH, Math.max(1, s), poleH);
      const bx = px - s;
      const by = py - poleH - 6 * s;
      ctx.fillStyle = '#151b22';
      ctx.fillRect(bx, by, 3 * s, 7 * s);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i === activeIdx ? ledColors[i] : '#2c343d';
        ctx.fillRect(bx + s, by + s + i * 2 * s, s, s);
      }
      this._fxTextures.set(`tl_${activeIdx}`, this._makeCanvasTexture(canvas, 'nearest'));
    }

    // 6. Geometric gold downward pixel arrow for Tutorial
    {
      const { canvas, ctx } = makeOffscreenCanvas(28, 28);
      const cx = 14;
      const cy = 20;
      ctx.fillStyle = '#091119';
      ctx.fillRect(cx - 5, cy - 19, 10, 14);
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy - 8);
      ctx.lineTo(cx + 12, cy - 8);
      ctx.lineTo(cx, cy + 7);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#f4c553';
      ctx.fillRect(cx - 3, cy - 17, 6, 12);
      ctx.beginPath();
      ctx.moveTo(cx - 9, cy - 6);
      ctx.lineTo(cx + 9, cy - 6);
      ctx.lineTo(cx, cy + 4);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(cx - 2, cy - 16, 2, 9);
      this._fxTextures.set('tutorialArrow', this._makeCanvasTexture(canvas, 'nearest'));
    }

    // 7. World-space pixel weather sprites (rain dashes, splash ripples, flecks, mist band)
    for (const steps of [2, 3]) {
      const dw = Math.max(1, s);
      const dh = Math.max(2, s * 2);
      const { canvas, ctx } = makeOffscreenCanvas(dw * steps + 2, dh * steps + 2);
      ctx.fillStyle = '#e6f5ff';
      for (let i = 0; i < steps; i++) {
        ctx.fillRect((steps - 1 - i) * dw, i * dh, dw, dh);
      }
      this._fxTextures.set(`rainDash${steps}`, this._makeCanvasTexture(canvas, 'nearest'));
    }
    for (let fi = 0; fi < 4; fi++) {
      const p = (fi + 0.5) / 4;
      const r = Math.round((1 + p * 2.6) * s);
      const ry = Math.max(1, Math.round(r * 0.5));
      const sz = (r + s + 2) * 2;
      const { canvas, ctx } = makeOffscreenCanvas(sz, sz);
      const cx = Math.floor(sz / 2);
      const cy = Math.floor(sz / 2);
      ctx.fillStyle = p < 0.45 ? '#bfe6f5' : '#8cc7de';
      ctx.fillRect(cx - r, cy, s, s);
      ctx.fillRect(cx + r, cy, s, s);
      ctx.fillRect(cx, cy - ry, s, s);
      ctx.fillRect(cx, cy + ry, s, s);
      this._fxTextures.set(`splashRing${fi}`, this._makeCanvasTexture(canvas, 'nearest'));
    }
    for (let fi = 0; fi < 3; fi++) {
      const p = (fi + 0.5) / 3;
      const lift = Math.round(p * 3 * s);
      const spread = Math.round(p * 2 * s);
      const sz = (spread + lift + s + 3) * 2;
      const { canvas, ctx } = makeOffscreenCanvas(sz, sz);
      const cx = Math.floor(sz / 2);
      const cy = Math.floor(sz / 2);
      ctx.fillStyle = '#c8e8f5';
      ctx.fillRect(cx - spread, cy - lift, s, s);
      ctx.fillRect(cx + spread, cy - lift, s, s);
      this._fxTextures.set(`splashFleck${fi}`, this._makeCanvasTexture(canvas, 'nearest'));
    }
    {
      const { canvas, ctx } = makeOffscreenCanvas(200, 18);
      ctx.fillStyle = '#daeaf4';
      ctx.fillRect(0, 4, 200, 14);
      ctx.fillRect(14, 0, 140, 4);
      this._fxTextures.set('mistBand', this._makeCanvasTexture(canvas, 'nearest'));
    }

    // 8. Lightweight procedural pixel particles: inland water glint and completion gold glint
    {
      const dim = Math.max(2, 2 * s);
      const { canvas, ctx } = makeOffscreenCanvas(dim, dim);
      ctx.fillStyle = '#d4f6ff';
      ctx.fillRect(0, 0, dim, dim);
      this._fxTextures.set('waterGlint', this._makeCanvasTexture(canvas, 'nearest'));
    }
    {
      const dim = Math.max(3, 3 * s);
      const { canvas, ctx } = makeOffscreenCanvas(dim, dim);
      ctx.fillStyle = '#ffe57f';
      ctx.fillRect(0, 0, dim, dim);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(Math.floor(dim / 3), Math.floor(dim / 3), Math.max(1, s), Math.max(1, s));
      this._fxTextures.set('goldGlint', this._makeCanvasTexture(canvas, 'nearest'));
    }
  }

  getEffectiveZoom() {
    return this.camera.zoom / this.tileMetrics.scale;
  }

  markTerrainDirty(gx, gy) {
    const cx = Math.floor(gx / CHUNK_SIZE);
    const cy = Math.floor(gy / CHUNK_SIZE);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        this._dirtyChunks.add(`${cx + dx},${cy + dy}`);
      }
    }
    this._slabHash = null;
    this._animatedTilesKey = null;
    this._roadFurnitureKey = null;
  }

  markAllChunksDirty() {
    this._forceAllChunksDirty = true;
    this._dirtyChunks.clear();
    this._slabHash = null;
    this._horizonKey = null;
    this._gridKey = null;
    this._animatedTilesKey = null;
    this._districtKey = null;
    this._roadFurnitureKey = null;
  }

  _destroyChunks() {
    for (const chunk of this._chunks.values()) {
      if (chunk.container) {
        chunk.container.parent?.removeChild(chunk.container);
        chunk.container.destroy({ children: true, texture: false });
      }
    }
    this._chunks.clear();
    this._dirtyChunks.clear();
    this._forceAllChunksDirty = true;
  }

  _clearEntitySprites() {
    for (const entry of this._entitySprites.values()) {
      const root = entry.node || entry.sprite;
      root.parent?.removeChild(root);
      root.destroy({ children: true, texture: false });
    }
    this._entitySprites.clear();
  }

  _clearAnimatedTiles() {
    for (const entry of this._animatedWaterEntries) {
      entry.sprite.parent?.removeChild(entry.sprite);
      entry.sprite.destroy(false);
    }
    this._animatedWaterEntries.length = 0;
    this._animatedTilesKey = null;
  }

  _clearDistrictSprites() {
    for (const entry of this._districtEntries) {
      entry.sprite.parent?.removeChild(entry.sprite);
      entry.sprite.destroy(false);
    }
    this._districtEntries.length = 0;
    this._districtKey = null;
  }

  setResolutionMode(mode) {
    const nextMode =
      mode === RESOLUTION_MODES.RETRO ? RESOLUTION_MODES.RETRO : RESOLUTION_MODES.HD;
    const prevScale = this.tileMetrics.scale;
    const nextMetrics = getResolutionTileMetrics(nextMode);

    if (nextMode !== this.resolutionMode) {
      const ratio = nextMetrics.scale / prevScale;
      this.camera.x *= ratio;
      this.camera.y *= ratio;
      for (const d of this._rainDrops) {
        if (d.initialized) { d.worldX *= ratio; d.worldY *= ratio; }
      }
      for (const sp of this._splashes) {
        if (sp.active) { sp.worldX *= ratio; sp.worldY *= ratio; }
      }
      for (const m of this._mistBands) {
        if (m.initialized) { m.worldX *= ratio; m.worldY *= ratio; }
      }
      for (const g of this._waterGlints) {
        if (g.active) { g.worldX *= ratio; g.worldY *= ratio; }
      }
      for (const gl of this._completionGleams) {
        if (gl.active) { gl.worldX *= ratio; gl.worldY *= ratio; }
      }
      for (const em of this._eidMotes) {
        if (em.active) { em.worldX *= ratio; em.worldY *= ratio; }
      }
      this.resolutionMode = nextMode;
      this.tileMetrics = nextMetrics;
    }

    setTileResolutionMode(nextMode);
    if (typeof document !== 'undefined') {
      generateProceduralTiles(nextMode);
    }
    if (this.app && !this._contextLost) {
      this._rebuildAllGpuResources();
    }
    this.clampCamera();
    this.resize();
    return this.resolutionMode;
  }

  _flushPendingCameraCenter() {
    if (!this._pendingCenterOnVisible) return;
    this._pendingCenterOnVisible = false;
    if (this._pendingGridCenter) {
      const { gx, gy } = this._pendingGridCenter;
      this._pendingGridCenter = null;
      const world = gridToWorld(gx, gy, this.resolutionMode);
      this.camera.x = world.x;
      this.camera.y = world.y + this.tileMetrics.halfH;
      this.clampCamera();
      return;
    }
    const centerWorld = gridToWorld(
      this.camera.mapWidth / 2,
      this.camera.mapHeight / 2,
      this.resolutionMode
    );
    this.camera.x = centerWorld.x;
    this.camera.y = centerWorld.y;
    this.clampCamera();
  }

  prepareScene(scene, { center = true } = {}) {
    if (!scene) return;
    if (!this.ready) {
      this._queuedScene = scene;
      if (center) {
        this._pendingCenterOnVisible = true;
        this._pendingGridCenter = null;
      }
      return;
    }
    this.resize();
    this.clearFloatingPopups();
    this.setMapSize(scene.width, scene.height);
    this.markAllChunksDirty();
    if (center) {
      this.centerCamera();
    }
    if (this._measureHostViewport().visible && isAssetsLoaded(this.resolutionMode)) {
      this.render(scene, performance.now(), 0);
    }
  }

  resolveEffectiveDpr() {
    const rawDpr = Math.max(1, Number(globalThis.window?.devicePixelRatio) || 1);
    if (this.graphicsQuality === GRAPHICS_QUALITY_MODES.LOW) {
      return 1.0;
    }
    if (this.graphicsQuality === GRAPHICS_QUALITY_MODES.BALANCED) {
      return Math.min(rawDpr, 1.35);
    }
    return Math.min(rawDpr, 2.0);
  }

  setGraphicsQuality(mode) {
    const norm = normalizeGraphicsQuality(mode) || GRAPHICS_QUALITY_MODES.HIGH;
    if (this.graphicsQuality === norm && this.camera.dpr === this.resolveEffectiveDpr()) {
      return this.graphicsQuality;
    }
    this.graphicsQuality = norm;
    this.resize();
    return this.graphicsQuality;
  }

  resize() {
    if (!this.canvas) return;
    const measured = this._measureHostViewport();
    const dpr = this.resolveEffectiveDpr();
    this.camera.dpr = dpr;

    // If #game-shell is currently hidden (display: none -> 0x0), do NOT collapse WebGL screen to 0x0
    if (!measured.visible) {
      return;
    }

    const w = Math.max(1, measured.width);
    const h = Math.max(1, measured.height);

    if (this.app?.renderer) {
      const curScreenW = this.app.screen?.width || 0;
      const curScreenH = this.app.screen?.height || 0;
      if (
        Math.abs(curScreenW - w) > 1 ||
        Math.abs(curScreenH - h) > 1 ||
        this.app.renderer.resolution !== dpr
      ) {
        this.app.renderer.resolution = dpr;
        this.app.renderer.resize(w, h);
      }
      this.camera.viewWidth = Math.max(1, Math.round(this.app.screen.width || w));
      this.camera.viewHeight = Math.max(1, Math.round(this.app.screen.height || h));
    } else {
      this.camera.viewWidth = w;
      this.camera.viewHeight = h;
    }

    if (this._pendingCenterOnVisible) {
      this._flushPendingCameraCenter();
    }
  }

  setMapSize(width, height) {
    const nw = Math.max(1, width);
    const nh = Math.max(1, height);
    if (nw !== this.camera.mapWidth || nh !== this.camera.mapHeight) {
      this.camera.mapWidth = nw;
      this.camera.mapHeight = nh;
      this._destroyChunks();
      this._slabHash = null;
      this._horizonKey = null;
      this._gridKey = null;
      this._animatedTilesKey = null;
      this._districtKey = null;
      this._roadFurnitureKey = null;
    }
    this.clampCamera();
  }

  centerOnGrid(gx, gy) {
    this._panTarget = null;
    const world = gridToWorld(gx, gy, this.resolutionMode);
    this.camera.x = world.x;
    this.camera.y = world.y + this.tileMetrics.halfH;
    this.clampCamera();
    if (!this.ready || !this._measureHostViewport().visible) {
      this._pendingCenterOnVisible = true;
      this._pendingGridCenter = { gx, gy };
    } else {
      this._pendingCenterOnVisible = false;
      this._pendingGridCenter = null;
    }
  }

  panToGrid(gx, gy) {
    if (!this.ready || !this._measureHostViewport().visible) {
      this.centerOnGrid(gx, gy);
      return;
    }
    const world = gridToWorld(gx, gy, this.resolutionMode);
    this._panTarget = {
      x: world.x,
      y: world.y + this.tileMetrics.halfH,
    };
  }

  updatePanSmoothing(dtSec) {
    if (!this._panTarget) return false;
    const dx = this._panTarget.x - this.camera.x;
    const dy = this._panTarget.y - this.camera.y;
    if (Math.hypot(dx, dy) <= 1.2) {
      this.camera.x = this._panTarget.x;
      this.camera.y = this._panTarget.y;
      this._panTarget = null;
      this.clampCamera();
      return false;
    }
    const t = Math.min(1, Math.max(0.08, 1 - Math.exp(-10.5 * Math.max(0.001, dtSec || 0.016))));
    this.camera.x += dx * t;
    this.camera.y += dy * t;
    this.clampCamera();
    return true;
  }

  getDiagnostics() {
    return {
      entitySprites: this._entitySprites ? this._entitySprites.size : 0,
      terrainChunks: this._chunks ? this._chunks.size : 0,
      waterSprites: this._animatedWaterEntries ? this._animatedWaterEntries.length : 0,
      resolutionMode: this.resolutionMode,
    };
  }

  centerCamera() {
    const centerWorld = gridToWorld(
      this.camera.mapWidth / 2,
      this.camera.mapHeight / 2,
      this.resolutionMode
    );
    this.camera.x = centerWorld.x;
    this.camera.y = centerWorld.y;
    this.clampCamera();
    if (!this.ready || !this._measureHostViewport().visible) {
      this._pendingCenterOnVisible = true;
      this._pendingGridCenter = null;
    } else {
      this._pendingCenterOnVisible = false;
      this._pendingGridCenter = null;
    }
  }

  centerOnMap() {
    this.centerCamera();
  }

  panByScreen(dx, dy) {
    this._panTarget = null;
    const effZoom = this.getEffectiveZoom();
    this.camera.x -= dx / effZoom;
    this.camera.y -= dy / effZoom;
    this.clampCamera();
  }

  clampCamera() {
    const w = this.camera.mapWidth;
    const h = this.camera.mapHeight;
    const { tileW, tileH, halfW, halfH } = this.tileMetrics;
    const minX = -h * halfW - tileW;
    const maxX = w * halfW + tileW;
    const minY = -tileH * 2;
    const maxY = (w + h) * halfH + tileH * 2;

    if (this.camera.x < minX) this.camera.x = minX;
    if (this.camera.x > maxX) this.camera.x = maxX;
    if (this.camera.y < minY) this.camera.y = minY;
    if (this.camera.y > maxY) this.camera.y = maxY;
  }

  screenToWorld(sx, sy) {
    if (sx && typeof sx === 'object') {
      sy = sx.y;
      sx = sx.x;
    }
    const effZoom = this.getEffectiveZoom();
    const screenW = this.app?.screen?.width || this.camera.viewWidth;
    const screenH = this.app?.screen?.height || this.camera.viewHeight;
    return {
      x: this.camera.x + (sx - screenW / 2) / effZoom,
      y: this.camera.y + (sy - screenH / 2) / effZoom,
    };
  }

  setZoom(nextZoom, anchorScreenX, anchorScreenY, { syncTarget = true } = {}) {
    const clamped = clampZoom(nextZoom, this.camera.minZoom, this.camera.maxZoom);
    const screenW = this.app?.screen?.width || this.camera.viewWidth;
    const screenH = this.app?.screen?.height || this.camera.viewHeight;
    const ax = Number.isFinite(anchorScreenX) ? anchorScreenX : screenW / 2;
    const ay = Number.isFinite(anchorScreenY) ? anchorScreenY : screenH / 2;

    const prevZoom = this.camera.zoom;
    const effBefore = this.getEffectiveZoom();
    const worldBeforeX = this.camera.x + (ax - screenW / 2) / effBefore;
    const worldBeforeY = this.camera.y + (ay - screenH / 2) / effBefore;

    this.camera.zoom = clamped;
    if (syncTarget) {
      this.camera.targetZoom = clamped;
      this.camera.zoomAnchorX = ax;
      this.camera.zoomAnchorY = ay;
    }

    const effAfter = this.getEffectiveZoom();
    this.camera.x = worldBeforeX - (ax - screenW / 2) / effAfter;
    this.camera.y = worldBeforeY - (ay - screenH / 2) / effAfter;
    this.clampCamera();
    return Math.abs(clamped - prevZoom) > 1e-7;
  }

  setTargetZoom(nextTargetZoom, anchorScreenX, anchorScreenY) {
    const screenW = this.app?.screen?.width || this.camera.viewWidth;
    const screenH = this.app?.screen?.height || this.camera.viewHeight;
    const clamped = clampZoom(nextTargetZoom, this.camera.minZoom, this.camera.maxZoom);
    const prevTarget = this.camera.targetZoom;
    this.camera.targetZoom = clamped;
    this.camera.zoomAnchorX = Number.isFinite(anchorScreenX) ? anchorScreenX : screenW / 2;
    this.camera.zoomAnchorY = Number.isFinite(anchorScreenY) ? anchorScreenY : screenH / 2;
    return Math.abs(clamped - prevTarget) > 1e-7 || Math.abs(clamped - this.camera.zoom) >= 0.0005;
  }

  zoomByFactor(factor, anchorScreenX, anchorScreenY) {
    if (!Number.isFinite(factor) || factor <= 0) return false;
    return this.setTargetZoom(this.camera.targetZoom * factor, anchorScreenX, anchorScreenY);
  }

  applyPinchFocalZoom(nextZoom, midScreenX, midScreenY, anchorWorld) {
    const clamped = clampZoom(nextZoom, this.camera.minZoom, this.camera.maxZoom);
    const screenW = this.app?.screen?.width || this.camera.viewWidth;
    const screenH = this.app?.screen?.height || this.camera.viewHeight;
    const mx = Number.isFinite(midScreenX) ? midScreenX : screenW / 2;
    const my = Number.isFinite(midScreenY) ? midScreenY : screenH / 2;

    this.camera.zoom = clamped;
    this.camera.targetZoom = clamped;
    this.camera.zoomAnchorX = mx;
    this.camera.zoomAnchorY = my;

    const effAfter = this.getEffectiveZoom();
    let clampedEdge = false;
    if (anchorWorld && Number.isFinite(anchorWorld.x) && Number.isFinite(anchorWorld.y)) {
      const desiredX = anchorWorld.x - (mx - screenW / 2) / effAfter;
      const desiredY = anchorWorld.y - (my - screenH / 2) / effAfter;
      this.camera.x = desiredX;
      this.camera.y = desiredY;
      this.clampCamera();
      clampedEdge =
        Math.abs(this.camera.x - desiredX) > 1e-4 ||
        Math.abs(this.camera.y - desiredY) > 1e-4;
    } else {
      this.clampCamera();
    }
    return { zoom: clamped, clampedEdge };
  }

  updateZoomSmoothing(dtSeconds = 1 / 60) {
    const cur = this.camera.zoom;
    const target = clampZoom(this.camera.targetZoom, this.camera.minZoom, this.camera.maxZoom);
    const diff = target - cur;
    if (Math.abs(diff) < 0.0005) {
      if (cur !== target) {
        this.setZoom(target, this.camera.zoomAnchorX, this.camera.zoomAnchorY, { syncTarget: true });
      }
      return false;
    }
    const dt = Math.min(0.1, Math.max(0.0005, Number(dtSeconds) || 1 / 60));
    const alpha = 1 - Math.exp(-20 * dt);
    const nextZoom = cur + diff * alpha;
    this.setZoom(nextZoom, this.camera.zoomAnchorX, this.camera.zoomAnchorY, { syncTarget: false });
    if (Math.abs(target - this.camera.zoom) < 0.0005) {
      this.setZoom(target, this.camera.zoomAnchorX, this.camera.zoomAnchorY, { syncTarget: true });
    }
    return true;
  }

  resetZoom() {
    return this.setZoom(DEFAULT_ZOOM);
  }

  gridToScreen(gx, gy) {
    const world = gridToWorld(gx, gy, this.resolutionMode);
    const effZoom = this.getEffectiveZoom();
    const screenW = this.app?.screen?.width || this.camera.viewWidth;
    const screenH = this.app?.screen?.height || this.camera.viewHeight;
    return {
      x: (world.x - this.camera.x) * effZoom + screenW / 2,
      y: (world.y - this.camera.y) * effZoom + screenH / 2,
    };
  }

  screenToGrid(sx, sy) {
    if (sx && typeof sx === 'object') {
      sy = sx.y;
      sx = sx.x;
    }
    const effZoom = this.getEffectiveZoom();
    const screenW = this.app?.screen?.width || this.camera.viewWidth;
    const screenH = this.app?.screen?.height || this.camera.viewHeight;
    const wx = this.camera.x + (sx - screenW / 2) / effZoom;
    const wy = this.camera.y + (sy - screenH / 2) / effZoom;
    return worldToGrid(wx, wy, this.resolutionMode);
  }

  computeVisibleGridBounds(mapW, mapH) {
    const screenW = this.app?.screen?.width || this.camera.viewWidth;
    const screenH = this.app?.screen?.height || this.camera.viewHeight;
    if (
      !this.canvas ||
      this.canvas.width === 0 ||
      this.canvas.height === 0 ||
      !(screenW > 0) ||
      !(screenH > 0)
    ) {
      return {
        minGx: 0,
        maxGx: Math.max(0, mapW - 1),
        minGy: 0,
        maxGy: Math.max(0, mapH - 1),
        allVisible: true,
      };
    }

    // Project ALL FOUR viewport screen corners into isometric grid coordinates
    const tl = this.screenToGrid(0, 0);
    const tr = this.screenToGrid(screenW, 0);
    const bl = this.screenToGrid(0, screenH);
    const br = this.screenToGrid(screenW, screenH);

    const rawMinGx = Math.min(tl.gx, tr.gx, bl.gx, br.gx) - 4;
    const rawMaxGx = Math.max(tl.gx, tr.gx, bl.gx, br.gx) + 6;
    const rawMinGy = Math.min(tl.gy, tr.gy, bl.gy, br.gy) - 4;
    const rawMaxGy = Math.max(tl.gy, tr.gy, bl.gy, br.gy) + 6;

    if (
      !Number.isFinite(rawMinGx) ||
      !Number.isFinite(rawMaxGx) ||
      !Number.isFinite(rawMinGy) ||
      !Number.isFinite(rawMaxGy)
    ) {
      return {
        minGx: 0,
        maxGx: Math.max(0, mapW - 1),
        minGy: 0,
        maxGy: Math.max(0, mapH - 1),
        allVisible: true,
      };
    }

    return {
      minGx: Math.max(0, rawMinGx),
      maxGx: Math.min(Math.max(0, mapW - 1), rawMaxGx),
      minGy: Math.max(0, rawMinGy),
      maxGy: Math.min(Math.max(0, mapH - 1), rawMaxGy),
      allVisible: false,
    };
  }

  addFloatingPopup({ gx, gy, size = 1, text, color = PALETTE.goldBright, durationMs = 1800 }) {
    this.popups.push({
      gx,
      gy,
      size,
      text,
      color,
      durationMs,
      createdAt: performance.now(),
    });
  }

  clearFloatingPopups() {
    this.popups.length = 0;
  }

  setWeatherEnabled(enabled) {
    this.weatherEnabled = Boolean(enabled);
  }

  _initAmbientLifePools() {
    this._waterGlints = Array.from({ length: 22 }, () => ({
      active: false,
      ageSec: 0,
      maxAgeSec: 0.85,
      worldX: 0,
      worldY: 0,
    }));
    this._glintCursor = 0;
    this._glintSpawnAccumSec = 0;

    this._completionGleams = Array.from({ length: 20 }, () => ({
      active: false,
      ageSec: 0,
      maxAgeSec: 0.72,
      worldX: 0,
      worldY: 0,
      vx: 0,
      vy: 0,
    }));
    this._gleamCursor = 0;

    // Pre-allocated object pool for 80%+ Mahalla-Wide Eid golden light motes (zero tasweer, disabled on Low)
    this._eidMotes = Array.from({ length: 36 }, (_, i) => ({
      active: false,
      ageSec: 0,
      maxAgeSec: 2.2,
      worldX: 0,
      worldY: 0,
      vx: 0,
      vy: 0,
      phase: i * 0.47,
    }));
    this._eidMoteCursor = 0;
    this._eidMoteSpawnAccumSec = 0;
  }

  /**
   * Trigger a ~280ms elastic placement pop-in (`0.76 -> 1.05 -> 1.0` relative to target scale)
   * anchored strictly at bottom-center `(0.5, 1.0)`.
   */
  triggerPlacementPop(buildingId) {
    if (!buildingId) return;
    this._popAnims.set(buildingId, {
      elapsed: 0,
      duration: 0.28,
      mode: 'place',
    });
  }

  /**
   * Trigger a subtle completion bounce + rising golden pixel glints when construction completes.
   */
  triggerCompletionGleam(building) {
    if (!building) return;
    this._popAnims.set(building.id, {
      elapsed: 0,
      duration: 0.26,
      mode: 'complete',
    });
    const sz = building.size || 1;
    const scale = this.tileMetrics.scale;
    const bottom = getFootprintBottomWorld(building.gx, building.gy, sz, this.resolutionMode);
    for (let k = 0; k < 5; k++) {
      const gl = this._completionGleams[this._gleamCursor];
      this._gleamCursor = (this._gleamCursor + 1) % this._completionGleams.length;
      const spread = (k - 2) * 5.5 * scale * Math.sqrt(sz);
      gl.active = true;
      gl.ageSec = 0;
      gl.maxAgeSec = 0.65 + (k % 3) * 0.1;
      gl.worldX = bottom.x + spread;
      gl.worldY = bottom.y - (14 + (k % 2) * 8) * scale * sz;
      gl.vx = (k - 2) * 3.2 * scale;
      gl.vy = -(22 + (k % 3) * 5) * scale;
    }
  }

  _evalPopMultiplier(entityId, animDt) {
    const rec = this._popAnims.get(entityId);
    if (!rec) return 1.0;
    if (animDt > 0) {
      rec.elapsed += animDt;
    }
    const tNorm = Math.max(0, Math.min(1, rec.elapsed / Math.max(0.05, rec.duration)));
    if (tNorm >= 1) {
      this._popAnims.delete(entityId);
      return 1.0;
    }
    if (rec.mode === 'complete') {
      if (tNorm < 0.5) {
        const u = tNorm / 0.5;
        return 0.92 + (1.06 - 0.92) * (1 - (1 - u) * (1 - u));
      }
      const u = (tNorm - 0.5) / 0.5;
      return 1.06 + (1.0 - 1.06) * (u * u * (3 - 2 * u));
    }
    // Placement pop: 0.76 -> 1.05 -> 1.0
    if (tNorm < 0.58) {
      const u = tNorm / 0.58;
      const easeOut = 1 - (1 - u) * (1 - u);
      return 0.76 + (1.05 - 0.76) * easeOut;
    }
    const u = (tNorm - 0.58) / 0.42;
    const smooth = u * u * (3 - 2 * u);
    return 1.05 + (1.0 - 1.05) * smooth;
  }

  _updateAmbientLifeParticles(scene, animDt, inlandWaterCandidates, minVisX, maxVisX, minVisY, maxVisY, nightBlend = 0) {
    const { tileW, tileH, halfH } = this.tileMetrics;

    // 1. Subtle pixel sparkles on inland `water` canals & `bd_pukur_ghat` ponds ONLY (disabled on Low graphics)
    const allowWaterGlints = this.graphicsQuality !== GRAPHICS_QUALITY_MODES.LOW;
    if (allowWaterGlints && animDt > 0 && inlandWaterCandidates.length > 0) {
      this._glintSpawnAccumSec += animDt * Math.min(7, 1.2 + inlandWaterCandidates.length * 0.14);
      while (this._glintSpawnAccumSec >= 0.28) {
        this._glintSpawnAccumSec -= 0.28;
        const wTile = inlandWaterCandidates[Math.floor(Math.random() * inlandWaterCandidates.length)];
        const g = this._waterGlints[this._glintCursor];
        this._glintCursor = (this._glintCursor + 1) % this._waterGlints.length;
        const jx = (Math.random() - 0.5) * 0.44;
        const jy = (Math.random() - 0.5) * 0.44;
        g.active = true;
        g.ageSec = 0;
        g.maxAgeSec = 0.72 + Math.random() * 0.35;
        g.worldX = wTile.x + jx * tileW * 0.65;
        g.worldY = wTile.y + halfH + jy * tileH * 0.55;
      }
    }
    const glintPeakAlpha = lerpNum(0.58, 0.34, clamp01(nightBlend));
    for (let i = 0; i < this._waterGlints.length; i++) {
      const g = this._waterGlints[i];
      const sp = this._glintSprites[i];
      if (!sp) continue;
      if (!allowWaterGlints || !g.active) {
        sp.visible = false;
        continue;
      }
      if (animDt > 0) {
        g.ageSec += animDt;
        if (g.ageSec >= g.maxAgeSec) {
          g.active = false;
          sp.visible = false;
          continue;
        }
      }
      const inView = g.worldX >= minVisX && g.worldX <= maxVisX && g.worldY >= minVisY && g.worldY <= maxVisY;
      sp.visible = inView;
      if (inView) {
        const u = Math.max(0, Math.min(1, g.ageSec / g.maxAgeSec));
        sp.position.set(Math.round(g.worldX), Math.round(g.worldY));
        sp.alpha = Math.sin(u * Math.PI) * glintPeakAlpha;
      }
    }

    // 2. Construction completion golden pixel glints
    for (let i = 0; i < this._completionGleams.length; i++) {
      const gl = this._completionGleams[i];
      const sp = this._gleamSprites[i];
      if (!sp) continue;
      if (!gl.active) {
        sp.visible = false;
        continue;
      }
      if (animDt > 0) {
        gl.ageSec += animDt;
        if (gl.ageSec >= gl.maxAgeSec) {
          gl.active = false;
          sp.visible = false;
          continue;
        }
        gl.worldX += gl.vx * animDt;
        gl.worldY += gl.vy * animDt;
      }
      const inView = gl.worldX >= minVisX && gl.worldX <= maxVisX && gl.worldY >= minVisY && gl.worldY <= maxVisY;
      sp.visible = inView;
      if (inView) {
        const u = Math.max(0, Math.min(1, gl.ageSec / gl.maxAgeSec));
        sp.position.set(Math.round(gl.worldX), Math.round(gl.worldY));
        sp.alpha = Math.max(0, 1 - u) * 0.92;
      }
    }

    // 3. Object-pooled golden light motes during Tier 2 (80%+ Mahalla-Wide) Eid (disabled on Low graphics)
    const eid = scene?.eidCelebration;
    const showMahallaEidMotes =
      Boolean(eid && eid.active && Number(eid.tier) >= 2) && this.graphicsQuality !== 'low';
    if (showMahallaEidMotes) {
      const scale = this.tileMetrics.scale;
      const spanW = Math.max(64, maxVisX - minVisX);
      const spanH = Math.max(64, maxVisY - minVisY);
      if (animDt > 0 && Number.isFinite(minVisX) && Number.isFinite(minVisY)) {
        this._eidMoteSpawnAccumSec += animDt * 9.5;
        while (this._eidMoteSpawnAccumSec >= 1) {
          this._eidMoteSpawnAccumSec -= 1;
          const em = this._eidMotes[this._eidMoteCursor];
          this._eidMoteCursor = (this._eidMoteCursor + 1) % this._eidMotes.length;
          em.active = true;
          em.ageSec = 0;
          em.maxAgeSec = 1.9 + Math.random() * 1.1;
          em.worldX = minVisX + spanW * (0.12 + Math.random() * 0.76);
          em.worldY = minVisY + spanH * (0.2 + Math.random() * 0.68);
          em.vx = (Math.random() - 0.5) * 7 * scale;
          em.vy = -(11 + Math.random() * 9) * scale;
        }
      }
      for (let i = 0; i < this._eidMotes.length; i++) {
        const em = this._eidMotes[i];
        const sp = this._eidMoteSprites[i];
        if (!sp) continue;
        if (!em.active) {
          sp.visible = false;
          continue;
        }
        if (animDt > 0) {
          em.ageSec += animDt;
          if (em.ageSec >= em.maxAgeSec) {
            em.active = false;
            sp.visible = false;
            continue;
          }
          em.worldX += (em.vx + Math.sin(this._animTimeSec * 2.1 + em.phase) * 3.2 * scale) * animDt;
          em.worldY += em.vy * animDt;
        }
        const inView =
          em.worldX >= minVisX && em.worldX <= maxVisX && em.worldY >= minVisY && em.worldY <= maxVisY;
        sp.visible = inView;
        if (inView) {
          const u = Math.max(0, Math.min(1, em.ageSec / em.maxAgeSec));
          sp.position.set(Math.round(em.worldX), Math.round(em.worldY));
          sp.tint = i % 2 === 0 ? 0xffe484 : 0xffca58;
          sp.alpha = Math.sin(u * Math.PI) * 0.78;
        }
      }
    } else {
      for (const sp of this._eidMoteSprites) {
        if (sp) sp.visible = false;
      }
    }
  }

  _initWeatherPools() {
    this._rainWorldSeeded = false;
    this._rainDrops = Array.from({ length: 120 }, (_, i) => ({
      normX: ((i * 73) % 1000) / 1000,
      normY: ((i * 197) % 1000) / 1000,
      worldX: 0,
      worldY: 0,
      steps: 2 + (i % 2),
      speed: 310 + (i % 5) * 38,
      initialized: false,
    }));

    this._splashes = Array.from({ length: 48 }, () => ({
      active: false,
      ageMs: 0,
      maxAgeMs: 220,
      worldX: 0,
      worldY: 0,
      kind: 'fleck',
    }));
    this._splashCursor = 0;

    this._mistSeeded = false;
    this._mistBands = Array.from({ length: 12 }, (_, i) => ({
      normX: ((i * 113) % 1000) / 1000,
      normY: 0.08 + ((i * 79) % 84) / 100,
      worldX: 0,
      worldY: 0,
      w: 140 + (i % 4) * 55,
      h: 12 + (i % 3) * 6,
      speed: 22 + (i % 4) * 7,
      alpha: 0.045 + (i % 3) * 0.015,
      initialized: false,
    }));
  }

  _seedRainWorldIfNeeded(scene) {
    if (this._rainWorldSeeded) return;
    const { halfW, halfH, tileW, tileH } = this.tileMetrics;
    const mapW = scene?.width || this.camera.mapWidth || 20;
    const mapH = scene?.height || this.camera.mapHeight || 20;
    const spanMinX = -mapH * halfW - tileW * 2;
    const spanMaxX = mapW * halfW + tileW * 2;
    const spanMinY = -tileH * 3;
    const spanMaxY = (mapW + mapH) * halfH + tileH * 3;
    const spanW = Math.max(tileW * 6, spanMaxX - spanMinX);
    const spanH = Math.max(tileH * 6, spanMaxY - spanMinY);

    for (const d of this._rainDrops) {
      d.worldX = spanMinX + d.normX * spanW;
      d.worldY = spanMinY + d.normY * spanH;
      d.initialized = true;
    }
    this._rainWorldSeeded = true;
  }

  _seedMistWorldIfNeeded(scene) {
    if (this._mistSeeded) return;
    const { halfW, halfH, tileW, tileH } = this.tileMetrics;
    const mapW = scene?.width || this.camera.mapWidth || 20;
    const mapH = scene?.height || this.camera.mapHeight || 20;
    const spanMinX = -mapH * halfW - tileW;
    const spanMaxX = mapW * halfW + tileW;
    const spanMinY = -tileH * 2;
    const spanMaxY = (mapW + mapH) * halfH + tileH * 2;
    const spanW = Math.max(tileW * 6, spanMaxX - spanMinX);
    const spanH = Math.max(tileH * 6, spanMaxY - spanMinY);

    for (const m of this._mistBands) {
      m.worldX = spanMinX + m.normX * spanW;
      m.worldY = spanMinY + m.normY * spanH;
      m.initialized = true;
    }
    this._mistSeeded = true;
  }

  _computeChunkHash(scene, x0, y0, x1, y1) {
    const mapW = scene.width;
    const mapH = scene.height;
    let h = 2166136261 | 0;
    const rx0 = Math.max(0, x0 - 1);
    const ry0 = Math.max(0, y0 - 1);
    const rx1 = Math.min(mapW - 1, x1 + 1);
    const ry1 = Math.min(mapH - 1, y1 + 1);
    for (let gy = ry0; gy <= ry1; gy++) {
      for (let gx = rx0; gx <= rx1; gx++) {
        const tObj = scene.tiles[gy][gx];
        let code = 0;
        if (tObj.terrain === 'road') code = tObj.isBridge ? (tObj.bridgeOver === 'sea' ? 6 : 5) : 1;
        else if (tObj.terrain === 'plaza') code = 2;
        else if (tObj.terrain === 'sidewalk') code = 3;
        else if (tObj.terrain === 'water') code = 4;
        else if (tObj.terrain === 'sea') code = 7;
        else if (tObj.slotType === 'empty_rent_lot' && !tObj.occupiedBy) code = 8;
        const pad = tObj.occupiedBy && !isGroundFlushSprite(tObj.occupiedBy.spriteKey)
          ? (URBAN_PAD_DISTRICTS.has(tObj.district) ? 2 : 1)
          : 0;
        h = hashStep(h, (code << 2) | pad);
      }
    }
    return h;
  }

  _buildTerrainChunk(scene, cx, cy) {
    const PIXI = globalThis.PIXI;
    const mapW = scene.width;
    const mapH = scene.height;
    const x0 = cx * CHUNK_SIZE;
    const y0 = cy * CHUNK_SIZE;
    const x1 = Math.min(mapW - 1, x0 + CHUNK_SIZE - 1);
    const y1 = Math.min(mapH - 1, y0 + CHUNK_SIZE - 1);
    const key = `${cx},${cy}`;
    const hash = this._tileTextures.size > 0 ? this._computeChunkHash(scene, x0, y0, x1, y1) : null;

    let chunk = this._chunks.get(key);
    if (chunk && hash !== null && chunk.hash === hash && !this._forceAllChunksDirty) {
      return chunk;
    }

    const { tileH, halfW } = this.tileMetrics;
    const topV = gridToWorld(x0, y0, this.resolutionMode);
    const leftV = gridToWorld(x0, y1, this.resolutionMode);
    const rightV = gridToWorld(x1, y0, this.resolutionMode);
    const botV = gridToWorld(x1, y1, this.resolutionMode);

    const minX = Math.floor(leftV.x - halfW);
    const maxX = Math.ceil(rightV.x + halfW);
    const minY = Math.floor(topV.y);
    const maxY = Math.ceil(botV.y + tileH);

    if (!chunk) {
      const container = new PIXI.Container();
      this.terrainChunkLayer.addChild(container);
      chunk = { container, hash: null, minX, maxX, minY, maxY, x0, y0, x1, y1, cx, cy };
      this._chunks.set(key, chunk);
    } else {
      for (const oldChild of chunk.container.removeChildren()) {
        oldChild.destroy(false);
      }
      chunk.minX = minX;
      chunk.maxX = maxX;
      chunk.minY = minY;
      chunk.maxY = maxY;
      chunk.x0 = x0;
      chunk.y0 = y0;
      chunk.x1 = x1;
      chunk.y1 = y1;
    }

    const getTileAt = (gx, gy) => (gx >= 0 && gy >= 0 && gx < mapW && gy < mapH ? scene.tiles[gy][gx] : null);
    const getTerrainAt = (gx, gy) => getTileAt(gx, gy)?.terrain ?? null;
    const isRoadAt = (gx, gy) => getTerrainAt(gx, gy) === 'road';
    const isWaterConnAt = (gx, gy) => {
      const o = getTileAt(gx, gy);
      return Boolean(o && (o.terrain === 'water' || o.terrain === 'sea' || o.isBridge));
    };
    const isSeaConnAt = (gx, gy) => {
      if (gx < 0 || gy < 0 || gx >= mapW || gy >= mapH) return true;
      const o = getTileAt(gx, gy);
      return Boolean(o && (o.terrain === 'sea' || o.terrain === 'water' || o.isBridge));
    };

    const addTex = (texKey, gx, gy) => {
      const tex = this._tileTextures.get(texKey);
      if (!tex) return;
      const sp = new PIXI.Sprite(tex);
      const w = gridToWorld(gx, gy, this.resolutionMode);
      sp.position.set(Math.round(w.x - halfW), Math.round(w.y));
      chunk.container.addChild(sp);
    };

    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        const tile = scene.tiles[gy][gx];
        let tileKey;
        if (tile.terrain === 'road' && tile.isBridge) {
          tileKey = resolveBridgeVariant(
            isRoadAt(gx, gy - 1),
            isRoadAt(gx, gy + 1),
            isRoadAt(gx + 1, gy),
            isRoadAt(gx - 1, gy),
            0,
            isWaterConnAt(gx, gy - 1) && !isRoadAt(gx, gy - 1),
            isWaterConnAt(gx, gy + 1) && !isRoadAt(gx, gy + 1),
            isWaterConnAt(gx + 1, gy) && !isRoadAt(gx + 1, gy),
            isWaterConnAt(gx - 1, gy) && !isRoadAt(gx - 1, gy),
            tile.bridgeOver === 'sea'
          );
        } else if (tile.terrain === 'road') {
          tileKey = resolveRoadVariant(
            isRoadAt(gx, gy - 1),
            isRoadAt(gx, gy + 1),
            isRoadAt(gx + 1, gy),
            isRoadAt(gx - 1, gy)
          );
        } else if (tile.terrain === 'sea') {
          tileKey = resolveSeaVariant(
            isSeaConnAt(gx, gy - 1),
            isSeaConnAt(gx, gy + 1),
            isSeaConnAt(gx + 1, gy),
            isSeaConnAt(gx - 1, gy),
            0
          );
        } else if (tile.terrain === 'water') {
          tileKey = resolveWaterVariant(
            isWaterConnAt(gx, gy - 1),
            isWaterConnAt(gx, gy + 1),
            isWaterConnAt(gx + 1, gy),
            isWaterConnAt(gx - 1, gy),
            0
          );
        } else if (tile.terrain === 'sidewalk') {
          tileKey = 'sidewalk';
        } else if (tile.terrain === 'plaza') {
          tileKey = 'plaza';
        } else if (tile.slotType === 'empty_rent_lot' && !tile.occupiedBy) {
          tileKey = 'empty_rent_lot';
        } else {
          tileKey = getEmptyLandKey(gx, gy);
        }

        addTex(tileKey, gx, gy);

        if (tile.terrain === 'plaza' || tile.terrain === 'sidewalk') {
          const needsCurb = (nx, ny) => {
            const nt = getTerrainAt(nx, ny);
            return nt === 'empty_land' || nt === 'road';
          };
          if (needsCurb(gx, gy - 1)) addTex('curb_n', gx, gy);
          if (needsCurb(gx, gy + 1)) addTex('curb_s', gx, gy);
          if (needsCurb(gx + 1, gy)) addTex('curb_e', gx, gy);
          if (needsCurb(gx - 1, gy)) addTex('curb_w', gx, gy);
        }

        if (tile.occupiedBy && !isGroundFlushSprite(tile.occupiedBy.spriteKey)) {
          const padKey = URBAN_PAD_DISTRICTS.has(tile.district)
            ? 'parcel_pad_urban'
            : 'parcel_pad_residential';
          addTex(padKey, gx, gy);
        }
      }
    }

    chunk.hash = chunk.container.children.length > 0 ? hash : null;
    return chunk;
  }

  _syncHorizon(mapW, mapH, isNight, rimTint = 0xffffff) {
    const key = `${mapW}x${mapH}_${isNight ? 'n' : 'd'}_${this.resolutionMode}`;
    if (key !== this._horizonKey) {
      this._horizonKey = key;

      const PIXI = globalThis.PIXI;
      for (const c of this.horizonLayer.removeChildren()) {
        c.destroy(false);
      }
      const rimTex = this._tileTextures.get(isNight ? 'horizon_rim_night' : 'horizon_rim_day');
      if (rimTex) {
        const { halfW } = this.tileMetrics;
        for (let gy = -2; gy < mapH + 2; gy++) {
          for (let gx = -2; gx < mapW + 2; gx++) {
            if (gx >= 0 && gx < mapW && gy >= 0 && gy < mapH) continue;
            const w = gridToWorld(gx, gy, this.resolutionMode);
            const dx = gx < 0 ? -gx : gx >= mapW ? gx - mapW + 1 : 0;
            const dy = gy < 0 ? -gy : gy >= mapH ? gy - mapH + 1 : 0;
            const ring = Math.max(dx, dy);
            const sp = new PIXI.Sprite(rimTex);
            sp.position.set(Math.round(w.x - halfW), Math.round(w.y));
            sp.alpha = ring === 1 ? 0.45 : 0.2;
            sp.tint = rimTint;
            this.horizonLayer.addChild(sp);
          }
        }
      }
      this._lastHorizonRimTint = rimTint;
      return;
    }

    if (rimTint !== this._lastHorizonRimTint) {
      this._lastHorizonRimTint = rimTint;
      for (const sp of this.horizonLayer.children) {
        sp.tint = rimTint;
      }
    }
  }

  _resolveSkyCycleProgress(scene, rawGameSpeed) {
    if (scene?.isEditorPreview) {
      this._skySceneRef = scene;
      this._skyCycleProgress = 0;
      return 0;
    }
    const incoming = Number.isFinite(scene?.dayCycleProgress)
      ? wrapCycle01(scene.dayCycleProgress)
      : (scene?.isNight ? 0.62 : 0);

    if (this._skySceneRef !== scene) {
      this._skySceneRef = scene;
      this._skyCycleProgress = incoming;
      return incoming;
    }
    // Freeze gradient progression cleanly when paused (gameSpeed === 0)
    if (rawGameSpeed === 0) {
      if (this._skyCycleProgress === null) {
        this._skyCycleProgress = incoming;
      }
      return this._skyCycleProgress;
    }
    this._skyCycleProgress = incoming;
    return incoming;
  }

  _paintBackdropGradient(sky) {
    const quant = Math.round(sky.cycleProgress * 1000);
    if (quant === this._lastBackdropQuant) return;
    this._lastBackdropQuant = quant;

    const ctx = this._backdropCtx;
    const canvas = this._backdropCanvas;
    const dynTex = this._fxTextures.get('backdropDynamic');
    if (!ctx || !canvas || !dynTex) return;

    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, rgbToCss(sky.zenithRgb));
    g.addColorStop(0.36, rgbToCss(sky.upperMidRgb));
    g.addColorStop(0.72, rgbToCss(sky.lowerMidRgb));
    g.addColorStop(1, rgbToCss(sky.horizonRgb));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (dynTex.source && typeof dynTex.source.update === 'function') {
      dynTex.source.update();
    }
  }

  _syncGridLines(scene) {
    const show = Boolean(scene.showGridLines);
    const key = show ? `${scene.width}x${scene.height}_${this.resolutionMode}` : 'off';
    if (key === this._gridKey) return;
    this._gridKey = key;
    const g = this.gridGraphics;
    g.clear();
    if (!show) return;

    const { tileH, halfW, halfH, scale } = this.tileMetrics;
    const mapW = scene.width;
    const mapH = scene.height;
    for (let gy = 0; gy < mapH; gy++) {
      for (let gx = 0; gx < mapW; gx++) {
        const top = gridToWorld(gx, gy, this.resolutionMode);
        g.moveTo(top.x, top.y)
          .lineTo(top.x + halfW, top.y + halfH)
          .lineTo(top.x, top.y + tileH)
          .lineTo(top.x - halfW, top.y + halfH)
          .closePath();
      }
    }
    g.stroke({ width: scale, color: 0xf8f2e2, alpha: 0.16 });
  }

  _syncEarthSlab(scene, isNight = false) {
    const mapW = scene.width;
    const mapH = scene.height;
    let h = hashStep(2166136261 | 0, (mapW << 12) | mapH);
    for (let gx = 0; gx < mapW; gx++) {
      const t = scene.tiles[mapH - 1][gx];
      h = hashStep(h, (t.terrain === 'sea' ? 4 : t.terrain === 'water' ? 3 : t.isBridge ? (t.bridgeOver === 'sea' ? 5 : 2) : (t.terrain === 'road' || t.terrain === 'plaza' || t.terrain === 'sidewalk') ? 1 : 0));
    }
    for (let gy = 0; gy < mapH; gy++) {
      const t = scene.tiles[gy][mapW - 1];
      h = hashStep(h, (t.terrain === 'sea' ? 4 : t.terrain === 'water' ? 3 : t.isBridge ? (t.bridgeOver === 'sea' ? 5 : 2) : (t.terrain === 'road' || t.terrain === 'plaza' || t.terrain === 'sidewalk') ? 1 : 0));
    }
    const key = `${h}_${isNight ? 'n' : 'd'}_${this.resolutionMode}`;
    if (key === this._slabHash) return;
    this._slabHash = key;

    const g = this.slabLayer;
    g.clear();
    const { tileH, halfW, halfH, scale } = this.tileMetrics;
    const slabDepth = 11 * scale;
    const lipH = Math.max(2, Math.round(slabDepth * 0.15));
    const soilH = Math.max(3, Math.round(slabDepth * 0.30));
    const bedrockH = Math.max(4, Math.round(slabDepth * 0.43));
    const baseH = Math.max(1, slabDepth - lipH - soilH - bedrockH);

    const drawQuad = (x1, y1, x2, y2, yOff1, yOff2, color, alpha = 1) => {
      g.poly([x1, y1 + yOff1, x2, y2 + yOff1, x2, y2 + yOff2, x1, y1 + yOff2]).fill({ color, alpha });
    };

    // Draw a skewed 2:1 isometric parallelogram strictly flush inside [t0..t1] x [yOff1..yOff2] of the sloped slab face
    const drawSubQuad = (x1, y1, x2, y2, t0, t1, yOff1, yOff2, color, alpha = 1) => {
      const sx1 = x1 + (x2 - x1) * t0;
      const sy1 = y1 + (y2 - y1) * t0;
      const sx2 = x1 + (x2 - x1) * t1;
      const sy2 = y1 + (y2 - y1) * t1;
      g.poly([
        sx1, sy1 + yOff1,
        sx2, sy2 + yOff1,
        sx2, sy2 + yOff2,
        sx1, sy1 + yOff2,
      ]).fill({ color, alpha });
    };

    const leftV = gridToWorld(0, mapH - 1, this.resolutionMode);
    const botV = gridToWorld(mapW - 1, mapH - 1, this.resolutionMode);
    const rightV = gridToWorld(mapW - 1, 0, this.resolutionMode);
    g.poly([
      leftV.x - halfW, leftV.y + halfH + slabDepth,
      botV.x, botV.y + tileH + slabDepth + 4 * scale,
      rightV.x + halfW, rightV.y + halfH + slabDepth,
      botV.x, botV.y + tileH + slabDepth - 2 * scale,
    ]).fill({ color: 0x040a0e, alpha: 0.42 });

    const isCanalLike = (tx, ty) => {
      if (tx < 0 || ty < 0 || tx >= mapW || ty >= mapH) return false;
      const t = scene.tiles[ty][tx];
      return Boolean(t && (t.terrain === 'water' || t.terrain === 'sea' || t.isBridge));
    };

    // Flush 2:1 skewed parallelogram canal cross-section inside the geological slab wall (zero protruding pixels)
    const drawCanalCrossSection = (x1, y1, x2, y2, isRightEdge, hasWaterStart, hasWaterEnd) => {
      const t0 = hasWaterStart ? 0.0 : 0.14;
      const t1 = hasWaterEnd ? 1.0 : 0.86;
      const canalMidY = lipH + Math.round(soilH * 0.65);
      const canalBedY = lipH + soilH + Math.round(bedrockH * 0.36);
      const siltBotY = Math.min(slabDepth - baseH, canalBedY + Math.max(2, Math.round(scale * 1.2)));

      // Dressing stone retaining walls on land-bordering sides
      const wallCol = isRightEdge ? 0x574c3f : 0x6b5d4d;
      if (!hasWaterStart) {
        drawSubQuad(x1, y1, x2, y2, 0.08, 0.14, 0, siltBotY, wallCol, 1);
      }
      if (!hasWaterEnd) {
        drawSubQuad(x1, y1, x2, y2, 0.86, 0.92, 0, siltBotY, wallCol, 1);
      }

      // Skewed 2:1 canal water strata flush with the top edge and slab face
      const surfCol = isNight
        ? (isRightEdge ? 0x2a4f61 : 0x346177)
        : (isRightEdge ? 0x4b8099 : 0x5e97b0);
      const upperWaterCol = isNight
        ? (isRightEdge ? 0x1e3c4d : 0x25495c)
        : (isRightEdge ? 0x2d5d75 : 0x3b738f);
      const deepWaterCol = isNight
        ? (isRightEdge ? 0x142a37 : 0x193444)
        : (isRightEdge ? 0x1f4457 : 0x28556b);
      const glintCol = isNight
        ? (isRightEdge ? 0x4a7385 : 0x5c899c)
        : (isRightEdge ? 0x7cb3c7 : 0x93c5d6);

      drawSubQuad(x1, y1, x2, y2, t0, t1, 0, lipH, surfCol, 0.94);
      drawSubQuad(x1, y1, x2, y2, t0, t1, lipH, canalMidY, upperWaterCol, 0.93);
      drawSubQuad(x1, y1, x2, y2, t0, t1, canalMidY, canalBedY, deepWaterCol, 0.95);
      drawSubQuad(x1, y1, x2, y2, t0, t1, canalBedY, siltBotY, isRightEdge ? 0x343937 : 0x434946, 1);
      if (t1 - t0 > 0.28) {
        drawSubQuad(x1, y1, x2, y2, t0 + 0.10, t1 - 0.10, lipH, lipH + Math.max(1, scale), glintCol, 0.36);
      }
    };

    const drawOceanCrossSection = (x1, y1, x2, y2, isRightEdge) => {
      const midY = lipH + soilH + Math.round(bedrockH * 0.45);
      const bedTopY = slabDepth - baseH * 2;
      if (isNight) {
        drawQuad(x1, y1, x2, y2, 0, lipH, isRightEdge ? 0x244352 : 0x2d5263, isRightEdge ? 0.90 : 0.92);
        drawQuad(x1, y1, x2, y2, lipH, midY, isRightEdge ? 0x19313f : 0x203d4d, isRightEdge ? 0.88 : 0.86);
        drawQuad(x1, y1, x2, y2, midY, bedTopY, isRightEdge ? 0x0e1e29 : 0x132734, isRightEdge ? 0.93 : 0.91);
        drawQuad(x1, y1, x2, y2, bedTopY, slabDepth, isRightEdge ? 0x0b1218 : 0x101920, 1);
        drawSubQuad(x1, y1, x2, y2, 0.34, 0.46, lipH + scale, lipH + 2 * scale, isRightEdge ? 0x385966 : 0x466c7a, 0.24);
        drawSubQuad(x1, y1, x2, y2, 0.56, 0.66, midY - 2 * scale, midY - scale, isRightEdge ? 0x385966 : 0x466c7a, 0.22);
      } else {
        drawQuad(x1, y1, x2, y2, 0, lipH, isRightEdge ? 0x456e78 : 0x517d87, isRightEdge ? 0.90 : 0.92);
        drawQuad(x1, y1, x2, y2, lipH, midY, isRightEdge ? 0x31525e : 0x3c626f, isRightEdge ? 0.88 : 0.85);
        drawQuad(x1, y1, x2, y2, midY, bedTopY, isRightEdge ? 0x1e3540 : 0x26424f, isRightEdge ? 0.92 : 0.90);
        drawQuad(x1, y1, x2, y2, bedTopY, slabDepth, isRightEdge ? 0x131f24 : 0x1b2a30, 1);
        drawSubQuad(x1, y1, x2, y2, 0.34, 0.46, lipH + scale, lipH + 2 * scale, isRightEdge ? 0x658d95 : 0x7aa2aa, 0.25);
        drawSubQuad(x1, y1, x2, y2, 0.56, 0.66, midY - 2 * scale, midY - scale, isRightEdge ? 0x658d95 : 0x7aa2aa, 0.22);
      }
    };

    for (let gx = 0; gx < mapW; gx++) {
      const tile = scene.tiles[mapH - 1][gx];
      const w = gridToWorld(gx, mapH - 1, this.resolutionMode);
      const x1 = Math.round(w.x - halfW);
      const y1 = Math.round(w.y + halfH);
      const x2 = Math.round(w.x);
      const y2 = Math.round(w.y + tileH);

      if (tile.terrain === 'sea' || tile.bridgeOver === 'sea') {
        drawOceanCrossSection(x1, y1, x2, y2, false);
        continue;
      }
      const isPaved = tile.terrain === 'road' || tile.terrain === 'plaza' || tile.terrain === 'sidewalk';
      const isWater = tile.terrain === 'water' || tile.isBridge;
      const lipColor = isWater ? 0x7b7161 : isPaved ? 0x9a8f7a : 0x4f6b3d;
      drawQuad(x1, y1, x2, y2, 0, lipH, lipColor);
      drawQuad(x1, y1, x2, y2, lipH, lipH + soilH, 0x6e4e35);
      drawQuad(x1, y1, x2, y2, lipH + soilH, lipH + soilH + bedrockH, 0x3d4650);
      drawQuad(x1, y1, x2, y2, lipH + soilH + bedrockH, lipH + soilH + bedrockH + baseH, 0x1d232b);
      drawSubQuad(x1, y1, x2, y2, 0.49, 0.52, lipH + soilH, lipH + soilH + bedrockH, 0x293038);
      if (isWater) {
        drawCanalCrossSection(
          x1,
          y1,
          x2,
          y2,
          false,
          isCanalLike(gx - 1, mapH - 1),
          isCanalLike(gx + 1, mapH - 1)
        );
      }
    }

    for (let gy = 0; gy < mapH; gy++) {
      const tile = scene.tiles[gy][mapW - 1];
      const w = gridToWorld(mapW - 1, gy, this.resolutionMode);
      const x1 = Math.round(w.x);
      const y1 = Math.round(w.y + tileH);
      const x2 = Math.round(w.x + halfW);
      const y2 = Math.round(w.y + halfH);

      if (tile.terrain === 'sea' || tile.bridgeOver === 'sea') {
        drawOceanCrossSection(x1, y1, x2, y2, true);
        continue;
      }
      const isPaved = tile.terrain === 'road' || tile.terrain === 'plaza' || tile.terrain === 'sidewalk';
      const isWater = tile.terrain === 'water' || tile.isBridge;
      const lipColor = isWater ? 0x696051 : isPaved ? 0x847967 : 0x3f5730;
      drawQuad(x1, y1, x2, y2, 0, lipH, lipColor);
      drawQuad(x1, y1, x2, y2, lipH, lipH + soilH, 0x543a26);
      drawQuad(x1, y1, x2, y2, lipH + soilH, lipH + soilH + bedrockH, 0x283039);
      drawQuad(x1, y1, x2, y2, lipH + soilH + bedrockH, lipH + soilH + bedrockH + baseH, 0x161b22);
      drawSubQuad(x1, y1, x2, y2, 0.49, 0.52, lipH + soilH, lipH + soilH + bedrockH, 0x1b2229);
      if (isWater) {
        drawCanalCrossSection(
          x1,
          y1,
          x2,
          y2,
          true,
          isCanalLike(mapW - 1, gy + 1),
          isCanalLike(mapW - 1, gy - 1)
        );
      }
    }
  }

  _computeTerrainHashForScene(scene) {
    const mapW = scene.width;
    const mapH = scene.height;
    let h = hashStep(2166136261 | 0, (mapW << 12) | mapH);
    for (let gy = 0; gy < mapH; gy++) {
      const row = scene.tiles[gy];
      for (let gx = 0; gx < mapW; gx++) {
        const t = row[gx];
        let c = 0;
        if (t.terrain === 'road') c = t.isBridge ? (t.bridgeOver === 'sea' ? 6 : 5) : 1;
        else if (t.terrain === 'water') c = 2;
        else if (t.terrain === 'sea') c = 3;
        h = hashStep(h, c);
      }
    }
    return h;
  }

  _syncAnimatedWaterAndRoadFurniture(scene, terrainHash) {
    const PIXI = globalThis.PIXI;
    const mapW = scene.width;
    const mapH = scene.height;
    const { halfW } = this.tileMetrics;
    const key = `${terrainHash}_${this.resolutionMode}`;

    if (key !== this._animatedTilesKey) {
      this._clearAnimatedTiles();
      this._animatedTilesKey = key;
      this._lastWaterFrame = -1;

      const getTileAt = (gx, gy) => (gx >= 0 && gy >= 0 && gx < mapW && gy < mapH ? scene.tiles[gy][gx] : null);
      const isRoadAt = (gx, gy) => getTileAt(gx, gy)?.terrain === 'road';
      const isWaterConnAt = (gx, gy) => {
        const o = getTileAt(gx, gy);
        return Boolean(o && (o.terrain === 'water' || o.terrain === 'sea' || o.isBridge));
      };
      const isSeaConnAt = (gx, gy) => {
        if (gx < 0 || gy < 0 || gx >= mapW || gy >= mapH) return true;
        const o = getTileAt(gx, gy);
        return Boolean(o && (o.terrain === 'sea' || o.terrain === 'water' || o.isBridge));
      };

      for (let gy = 0; gy < mapH; gy++) {
        for (let gx = 0; gx < mapW; gx++) {
          const tile = scene.tiles[gy][gx];
          let key0 = null;
          let key1 = null;
          let isSeaEntry = false;
          if (tile.terrain === 'sea') {
            const n = isSeaConnAt(gx, gy - 1);
            const s = isSeaConnAt(gx, gy + 1);
            const e = isSeaConnAt(gx + 1, gy);
            const w = isSeaConnAt(gx - 1, gy);
            key0 = resolveSeaVariant(n, s, e, w, 0);
            key1 = resolveSeaVariant(n, s, e, w, 1);
            isSeaEntry = true;
          } else if (tile.terrain === 'water') {
            const n = isWaterConnAt(gx, gy - 1);
            const s = isWaterConnAt(gx, gy + 1);
            const e = isWaterConnAt(gx + 1, gy);
            const w = isWaterConnAt(gx - 1, gy);
            key0 = resolveWaterVariant(n, s, e, w, 0);
            key1 = resolveWaterVariant(n, s, e, w, 1);
          } else if (tile.terrain === 'road' && tile.isBridge) {
            const rN = isRoadAt(gx, gy - 1);
            const rS = isRoadAt(gx, gy + 1);
            const rE = isRoadAt(gx + 1, gy);
            const rW = isRoadAt(gx - 1, gy);
            const wN = isWaterConnAt(gx, gy - 1) && !rN;
            const wS = isWaterConnAt(gx, gy + 1) && !rS;
            const wE = isWaterConnAt(gx + 1, gy) && !rE;
            const wW = isWaterConnAt(gx - 1, gy) && !rW;
            const isSea = tile.bridgeOver === 'sea';
            key0 = resolveBridgeVariant(rN, rS, rE, rW, 0, wN, wS, wE, wW, isSea);
            key1 = resolveBridgeVariant(rN, rS, rE, rW, 1, wN, wS, wE, wW, isSea);
            isSeaEntry = isSea;
          }
          if (!key0) continue;
          const tex0 = this._tileTextures.get(key0);
          if (!tex0) continue;
          const sp = new PIXI.Sprite(tex0);
          const pos = gridToWorld(gx, gy, this.resolutionMode);
          sp.position.set(Math.round(pos.x - halfW), Math.round(pos.y));
          this.animatedTileLayer.addChild(sp);
          this._animatedWaterEntries.push({
            sprite: sp,
            gx,
            gy,
            worldX: pos.x,
            worldY: pos.y,
            isSea: isSeaEntry,
            tex0,
            tex1: this._tileTextures.get(key1) || tex0,
          });
        }
      }
    }

    if (key !== this._roadFurnitureKey) {
      this._roadFurnitureKey = key;
      const furn = [];
      const getTileAt = (gx, gy) => (gx >= 0 && gy >= 0 && gx < mapW && gy < mapH ? scene.tiles[gy][gx] : null);
      const isRoadAt = (gx, gy) => getTileAt(gx, gy)?.terrain === 'road';
      const isFourWay = (rx, ry) =>
        isRoadAt(rx, ry) &&
        !getTileAt(rx, ry)?.isBridge &&
        isRoadAt(rx, ry - 1) &&
        isRoadAt(rx, ry + 1) &&
        isRoadAt(rx + 1, ry) &&
        isRoadAt(rx - 1, ry);

      for (let gy = 0; gy < mapH; gy++) {
        for (let gx = 0; gx < mapW; gx++) {
          const tObj = scene.tiles[gy][gx];
          if (tObj.terrain !== 'road' || tObj.isBridge) continue;
          const hN = isRoadAt(gx, gy - 1);
          const hS = isRoadAt(gx, gy + 1);
          const hE = isRoadAt(gx + 1, gy);
          const hW = isRoadAt(gx - 1, gy);
          if (hN && hS && hE && hW) {
            const tooClose =
              isFourWay(gx - 1, gy) ||
              isFourWay(gx - 2, gy) ||
              isFourWay(gx, gy - 1) ||
              isFourWay(gx, gy - 2);
            if (!tooClose) {
              furn.push({ id: `__tl_${gx}_${gy}`, gx, gy, size: 1, propKind: 'traffic_light' });
            }
          } else if ((gx + gy) % 4 === 0 && ((hN && hS && !hE && !hW) || (hE && hW && !hN && !hS))) {
            const nearJunc =
              isFourWay(gx, gy - 1) ||
              isFourWay(gx, gy + 1) ||
              isFourWay(gx + 1, gy) ||
              isFourWay(gx - 1, gy);
            if (!nearJunc) {
              furn.push({
                id: `__lamp_${gx}_${gy}`,
                gx,
                gy,
                size: 1,
                propKind: 'streetlamp',
                axis: hN ? 'ns' : 'ew',
              });
            }
          }
        }
      }
      this._roadFurniture = furn;
      this._lastEntitiesSig = '';
    }
  }

  _syncDistrictSprites(scene) {
    const show = Boolean(scene.showDistrictOverlay);
    if (!show) {
      this.districtLayer.visible = false;
      return;
    }
    this.districtLayer.visible = true;

    const mapW = scene.width;
    const mapH = scene.height;
    let h = hashStep(2166136261 | 0, (mapW << 12) | mapH);
    for (let gy = 0; gy < mapH; gy++) {
      for (let gx = 0; gx < mapW; gx++) {
        const t = scene.tiles[gy][gx];
        const code = (t.terrain === 'road' || t.terrain === 'water' || t.terrain === 'sea') ? 0 : (t.district ? t.district.charCodeAt(0) + (t.district.charCodeAt(1) || 0) : 0);
        h = hashStep(h, code);
      }
    }
    const key = `${h}_${this.resolutionMode}`;
    if (key === this._districtKey) return;
    this._districtKey = key;
    this._clearDistrictSprites();
    this._districtKey = key;

    const PIXI = globalThis.PIXI;
    const diamondTex = this._fxTextures.get('whiteDiamond');
    if (!diamondTex) return;
    const { halfW } = this.tileMetrics;

    for (let gy = 0; gy < mapH; gy++) {
      for (let gx = 0; gx < mapW; gx++) {
        const tile = scene.tiles[gy][gx];
        if (!tile.district || tile.terrain === 'road' || tile.terrain === 'water' || tile.terrain === 'sea') continue;
        const cStr = DISTRICT_COLORS[tile.district];
        if (!cStr) continue;
        const { color, alpha } = parseColorAlpha(cStr, 0xffffff, DISTRICT_OVERLAY_ALPHA);
        const sp = new PIXI.Sprite(diamondTex);
        const pos = gridToWorld(gx, gy, this.resolutionMode);
        sp.position.set(Math.round(pos.x - halfW), Math.round(pos.y));
        sp.tint = color;
        sp.alpha = alpha;
        this.districtLayer.addChild(sp);
        this._districtEntries.push({ sprite: sp, gx, gy, worldX: pos.x, worldY: pos.y });
      }
    }
  }

  _tileUVToWorld(gx, gy, u, v) {
    const top = gridToWorld(gx, gy, this.resolutionMode);
    const { halfW, halfH } = this.tileMetrics;
    return {
      x: Math.round(top.x + (u - v) * halfW),
      y: Math.round(top.y + (u + v) * halfH),
    };
  }

  _ensurePooledSprite(pool, idx, container, tex) {
    const PIXI = globalThis.PIXI;
    while (pool.length <= idx) {
      const sp = new PIXI.Sprite(tex || PIXI.Texture.EMPTY);
      container.addChild(sp);
      pool.push(sp);
    }
    const sp = pool[idx];
    if (tex && sp.texture !== tex) sp.texture = tex;
    sp.visible = true;
    return sp;
  }

  _ensureLeaseTag(idx) {
    const PIXI = globalThis.PIXI;
    while (this._leaseTagPool.length <= idx) {
      const c = new PIXI.Container();
      const bg = new PIXI.Graphics();
      const txt = new PIXI.Text({
        text: '',
        style: {
          fontFamily: getFontStack(),
          fontSize: 9 * this.tileMetrics.scale,
          fontWeight: 'bold',
          fill: 0x9cf4ff,
        },
      });
      txt.anchor.set(0.5, 0.5);
      c.addChild(bg, txt);
      this.overlayLayer.addChild(c);
      this._leaseTagPool.push({ c, bg, txt, label: '', scale: 0 });
    }
    return this._leaseTagPool[idx];
  }

  _ensureBuildBadge(idx) {
    const PIXI = globalThis.PIXI;
    while (this._buildBadgePool.length <= idx) {
      const c = new PIXI.Container();
      const bg = new PIXI.Graphics();
      const txt = new PIXI.Text({
        text: '',
        style: {
          fontFamily: getFontStack(),
          fontSize: 10,
          fontWeight: 'bold',
          fill: hexStringToNumber(PALETTE.goldBright, 0xf4c553),
        },
      });
      txt.anchor.set(0.5, 0.5);
      c.addChild(bg, txt);
      this.overlayLayer.addChild(c);
      this._buildBadgePool.push({ c, bg, txt, lastKey: '' });
    }
    return this._buildBadgePool[idx];
  }

  _ensurePopupText(idx) {
    const PIXI = globalThis.PIXI;
    while (this._popupTextPool.length <= idx) {
      const c = new PIXI.Container();
      const shadow = new PIXI.Text({
        text: '',
        style: {
          fontFamily: getFontStack(),
          fontSize: 13,
          fontWeight: 'bold',
          fill: hexStringToNumber(PALETTE.inkDark, 0x091119),
        },
      });
      shadow.anchor.set(0.5, 0.5);
      shadow.position.set(1, 1);
      const txt = new PIXI.Text({
        text: '',
        style: {
          fontFamily: getFontStack(),
          fontSize: 13,
          fontWeight: 'bold',
          fill: 0xf4c553,
        },
      });
      txt.anchor.set(0.5, 0.5);
      c.addChild(shadow, txt);
      this.overlayLayer.addChild(c);
      this._popupTextPool.push({ c, shadow, txt, lastText: '', lastColor: '' });
    }
    return this._popupTextPool[idx];
  }

  _drawGhostDragCue(preview) {
    const g = this._dragCueGfx;
    g.clear();
    if (!preview) return;
    const sz = preview.size || 1;
    const top = gridToWorld(preview.gx, preview.gy, this.resolutionMode);
    const { halfW, halfH, scale, tileH } = this.tileMetrics;
    const tx = Math.round(top.x);
    const ty = Math.round(top.y);
    const rx = Math.round(top.x + sz * halfW);
    const ry = Math.round(top.y + sz * halfH);
    const bx = Math.round(top.x);
    const by = Math.round(top.y + sz * tileH);
    const lx = Math.round(top.x - sz * halfW);
    const ly = Math.round(top.y + sz * halfH);
    const len = 5 * scale;

    g.moveTo(tx - len, ty + len * 0.5).lineTo(tx, ty).lineTo(tx + len, ty + len * 0.5);
    g.moveTo(bx - len, by - len * 0.5).lineTo(bx, by).lineTo(bx + len, by - len * 0.5);
    g.moveTo(lx + len, ly - len * 0.5).lineTo(lx, ly).lineTo(lx + len, ly + len * 0.5);
    g.moveTo(rx - len, ry - len * 0.5).lineTo(rx, ry).lineTo(rx - len, ry + len * 0.5);
    g.stroke({ width: Math.max(1, scale), color: 0xffd86b, alpha: 1 });
  }

  _syncEntityOrder(scene, preview) {
    const PIXI = globalThis.PIXI;
    const structures = scene.structures || [];
    let sig = `${structures.length}|${this._roadFurniture.length}`;
    for (let i = 0; i < structures.length; i++) {
      const s = structures[i];
      sig += `;${s.id}:${s.gx},${s.gy},${s.size || 1},${s.spriteKey},${s.facing || 'sw'}`;
    }
    if (preview && preview.spriteKey) {
      sig += `|P:${preview.gx},${preview.gy},${preview.size || 1},${preview.spriteKey},${preview.facing || 'sw'},${preview.isValid ? 1 : 0}`;
    }
    if (sig === this._lastEntitiesSig) return;
    this._lastEntitiesSig = sig;

    const renderList = [...structures, ...this._roadFurniture];
    if (preview && preview.spriteKey) {
      const pMeta = getManifest()?.sprites?.[preview.spriteKey];
      renderList.push({
        id: '__preview__',
        gx: preview.gx,
        gy: preview.gy,
        size: preview.size || 1,
        spriteKey: preview.spriteKey,
        facing: preview.facing || FACING_DIRECTIONS.SW,
        frameIndex: pMeta?.frames === 2 ? 0 : FRAME_INDEX.DAY,
        isGhost: true,
        ghostAlpha: preview.isValid ? 0.72 : 0.45,
      });
    }

    this._sortedEntities = depthSortStructures(renderList);

    const aliveIds = new Set();
    for (let i = 0; i < this._sortedEntities.length; i++) {
      const item = this._sortedEntities[i];
      aliveIds.add(item.id);
      let rec = this._entitySprites.get(item.id);
      if (!rec) {
        if (item.propKind === 'traffic_light') {
          const cont = new PIXI.Container();
          const s1 = new PIXI.Sprite(PIXI.Texture.EMPTY);
          const s2 = new PIXI.Sprite(PIXI.Texture.EMPTY);
          s1.anchor.set(0.5, 1);
          s2.anchor.set(0.5, 1);
          cont.addChild(s1, s2);
          rec = { node: cont, sprite: cont, s1, s2, propKind: 'traffic_light' };
        } else {
          const cont = new PIXI.Container();
          const sp = new PIXI.Sprite(PIXI.Texture.EMPTY);
          sp.anchor.set(0.5, 1);
          const nightOverlay = new PIXI.Sprite(PIXI.Texture.EMPTY);
          nightOverlay.anchor.set(0.5, 1);
          nightOverlay.visible = false;
          cont.addChild(sp, nightOverlay);
          rec = {
            node: cont,
            sprite: sp,
            nightOverlay,
            propKind: item.propKind || 'structure',
          };
        }
        this._entitySprites.set(item.id, rec);
        this.entityLayer.addChild(rec.node);
      }
      this.entityLayer.setChildIndex(rec.node, i);
    }

    for (const [id, rec] of this._entitySprites.entries()) {
      if (!aliveIds.has(id)) {
        const root = rec.node || rec.sprite;
        root.parent?.removeChild(root);
        root.destroy({ children: true, texture: false });
        this._entitySprites.delete(id);
      }
    }
  }

  _updateWeather(scene, weather, isNight, effZoom, stepDt, minVisX, maxVisX, minVisY, maxVisY) {
    const scale = this.tileMetrics.scale;
    const { viewWidth, viewHeight } = this.camera;
    const visHalfW = viewWidth / (2 * effZoom) + this.tileMetrics.tileW * 1.5;
    const visHalfH = viewHeight / (2 * effZoom) + this.tileMetrics.tileH * 2.5;
    const wrapMinX = this.camera.x - visHalfW;
    const wrapMaxX = this.camera.x + visHalfW;
    const wrapMinY = this.camera.y - visHalfH;
    const wrapMaxY = this.camera.y + visHalfH;
    const wrapSpanW = Math.max(64, wrapMaxX - wrapMinX);
    const wrapSpanH = Math.max(64, wrapMaxY - wrapMinY);

    // Raindrops (strictly world-space pre-allocated sprite pool inside worldContainer — freeze on pause!)
    const showRain = weather === 'monsoon';
    const activeRainLimit =
      this.graphicsQuality === GRAPHICS_QUALITY_MODES.LOW
        ? Math.min(28, this._rainDrops.length)
        : this.graphicsQuality === GRAPHICS_QUALITY_MODES.BALANCED
          ? Math.min(52, this._rainDrops.length)
          : this._rainDrops.length;
    if (showRain) {
      this._seedRainWorldIfNeeded(scene);
      const rainAlpha = isNight ? 0.22 : 0.36;
      for (let i = 0; i < this._rainDrops.length; i++) {
        const sp = this._rainSprites[i];
        if (i >= activeRainLimit) {
          sp.visible = false;
          continue;
        }
        const d = this._rainDrops[i];
        if (stepDt > 0) {
          const vel = d.speed * scale;
          d.worldY += vel * stepDt;
          d.worldX -= vel * 0.24 * stepDt;
          if (
            d.worldY > wrapMaxY ||
            d.worldY < wrapMinY - wrapSpanH * 0.25 ||
            d.worldX < wrapMinX ||
            d.worldX > wrapMaxX + wrapSpanW * 0.25
          ) {
            d.worldY = wrapMinY - Math.random() * (this.tileMetrics.tileH * 2);
            d.worldX = wrapMinX + Math.random() * (wrapSpanW * 1.18);
          }
        }
        const texKey = d.steps === 3 ? 'rainDash3' : 'rainDash2';
        const tex = this._fxTextures.get(texKey);
        if (tex && sp.texture !== tex) sp.texture = tex;
        const inView =
          d.worldX >= minVisX && d.worldX <= maxVisX && d.worldY >= minVisY && d.worldY <= maxVisY;
        sp.visible = inView;
        if (inView) {
          sp.position.set(Math.round(d.worldX), Math.round(d.worldY));
          sp.alpha = rainAlpha;
        }
      }
    } else {
      for (const sp of this._rainSprites) sp.visible = false;
    }

    // Monsoon splash ripples & roof flecks (world-space)
    if (showRain) {
      const mapW = scene.width;
      const mapH = scene.height;
      const spawnCount =
        stepDt > 0 ? (this.graphicsQuality === GRAPHICS_QUALITY_MODES.LOW ? 1 : 2) : 0;
      for (let i = 0; i < spawnCount; i++) {
        const gx = Math.floor(Math.random() * mapW);
        const gy = Math.floor(Math.random() * mapH);
        const w = gridToWorld(gx, gy, this.resolutionMode);
        if (w.x < minVisX || w.x > maxVisX || w.y < minVisY || w.y > maxVisY) continue;
        const tile = scene.tiles[gy][gx];
        const occ = tile.occupiedBy;
        const isRing =
          tile.terrain === 'water' ||
          tile.terrain === 'sea' ||
          tile.terrain === 'road' ||
          (occ && occ.spriteKey === 'bd_pukur_ghat');
        const sd = this._splashes[this._splashCursor];
        this._splashCursor = (this._splashCursor + 1) % this._splashes.length;
        sd.active = true;
        sd.ageMs = 0;
        sd.maxAgeMs = 220;
        sd.worldX = w.x + (Math.random() - 0.5) * this.tileMetrics.tileW * 0.55;
        sd.worldY =
          w.y +
          this.tileMetrics.halfH +
          (Math.random() - 0.5) * this.tileMetrics.halfH * 0.9 -
          (occ && !isRing ? 10 * scale : 0);
        sd.kind = isRing ? 'ring' : 'fleck';
      }

      const dtMs = stepDt * 1000;
      for (let i = 0; i < this._splashes.length; i++) {
        const sd = this._splashes[i];
        const sp = this._splashSprites[i];
        if (!sd.active) { sp.visible = false; continue; }
        if (dtMs > 0) {
          sd.ageMs += dtMs;
          if (sd.ageMs >= sd.maxAgeMs) {
            sd.active = false;
            sp.visible = false;
            continue;
          }
        }
        const inView =
          sd.worldX >= minVisX && sd.worldX <= maxVisX && sd.worldY >= minVisY && sd.worldY <= maxVisY;
        sp.visible = inView;
        if (!inView) continue;
        const p = Math.max(0, Math.min(1, sd.ageMs / sd.maxAgeMs));
        const texKey = sd.kind === 'ring'
          ? `splashRing${Math.min(3, Math.floor(p * 4))}`
          : `splashFleck${Math.min(2, Math.floor(p * 3))}`;
        const tex = this._fxTextures.get(texKey);
        if (tex && sp.texture !== tex) sp.texture = tex;
        sp.position.set(Math.round(sd.worldX), Math.round(sd.worldY));
        sp.alpha = Math.max(0, 1 - p) * 0.72;
      }
    } else {
      for (const sp of this._splashSprites) sp.visible = false;
    }

    // Cold Snap mist bands (world-space)
    const showMist = weather === 'cold_snap';
    if (showMist) {
      this._seedMistWorldIfNeeded(scene);
      for (let i = 0; i < this._mistBands.length; i++) {
        const m = this._mistBands[i];
        const sp = this._mistSprites[i];
        if (stepDt > 0) {
          m.worldX += m.speed * scale * stepDt;
          if (m.worldX > wrapMaxX + m.w) {
            m.worldX = wrapMinX - m.w;
            m.worldY = wrapMinY + m.normY * wrapSpanH;
          }
        }
        const inView =
          m.worldX + m.w >= minVisX && m.worldX <= maxVisX && m.worldY + m.h >= minVisY && m.worldY <= maxVisY;
        sp.visible = inView;
        if (inView) {
          sp.position.set(Math.round(m.worldX), Math.round(m.worldY));
          sp.width = m.w * scale;
          sp.height = m.h * scale;
          sp.alpha = m.alpha;
        }
      }
    } else {
      for (const sp of this._mistSprites) sp.visible = false;
    }

    // Screen-space atmospheric tint
    this._atmoWeatherRect.clear();
    if (weather === 'monsoon') {
      this._atmoWeatherRect.rect(0, 0, viewWidth, viewHeight).fill({ color: isNight ? 0x142030 : 0x243648, alpha: isNight ? 0.04 : 0.08 });
    } else if (weather === 'cold_snap') {
      this._atmoWeatherRect.rect(0, 0, viewWidth, viewHeight).fill({ color: isNight ? 0x78a5c8 : 0x8cb9d7, alpha: isNight ? 0.04 : 0.07 });
    } else if (weather === 'heatwave') {
      this._atmoWeatherRect.rect(0, 0, viewWidth, viewHeight).fill({ color: isNight ? 0xd2963c : 0xeba840, alpha: isNight ? 0.04 : 0.075 });
    }
  }

  render(scene, nowMs = performance.now(), dtSec = 1 / 60) {
    if (!this.app || !this.ready || this._contextLost || this._destroyed) {
      if (scene) this._queuedScene = scene;
      return;
    }

    const measured = this._measureHostViewport();
    if (
      measured.visible &&
      (Math.abs(measured.width - (this.app.screen?.width || 0)) > 1 ||
        Math.abs(measured.height - (this.app.screen?.height || 0)) > 1 ||
        this._pendingCenterOnVisible)
    ) {
      this.resize();
    }

    if (this._builtResMode !== this.resolutionMode && isAssetsLoaded(this.resolutionMode)) {
      this._rebuildAllGpuResources();
    }
    if (this._tileTextures.size === 0) {
      this._buildProceduralTileTextures(this.resolutionMode);
    }
    if (this._spriteFrames.size === 0 && isAssetsLoaded(this.resolutionMode)) {
      this._buildSpriteTextures(this.resolutionMode);
    }

    // Use CSS logical pixel dimensions from app.screen consistently (never double-multiplied by dpr)
    const screenW = Math.max(1, Math.round(this.app.screen?.width || this.camera.viewWidth || 800));
    const screenH = Math.max(1, Math.round(this.app.screen?.height || this.camera.viewHeight || 600));
    this.camera.viewWidth = screenW;
    this.camera.viewHeight = screenH;
    const dpr = this.camera.dpr || 1;

    const isNight = Boolean(scene?.isNight);
    const isBusyNight =
      isNight && (Boolean(scene?.isBusyNight) || scene?.defaultFrameIndex === FRAME_INDEX.BUSY);
    const weather = this.weatherEnabled ? (scene?.weatherVisual || null) : null;
    // STRICT 0x PAUSE RULE: advance animTime, particle ticks, and sky gradient ONLY when gameSpeed > 0
    const isPaused =
      Boolean(scene?.simPaused) ||
      scene?.simSpeed === 0 ||
      scene?.gameSpeed === 0;
    const rawGameSpeed = isPaused
      ? 0
      : Math.max(0, Number(scene?.gameSpeed ?? scene?.simSpeed ?? 1));
    const clampedDt = Math.min(0.05, Math.max(0, dtSec));
    const stepDt = clampedDt * rawGameSpeed;
    if (stepDt > 0) {
      this._animTimeSec += stepDt;
      this._trafficClockSec += stepDt;
      this._waterClockSec += stepDt;
    }

    const cycleProgress = this._resolveSkyCycleProgress(scene, rawGameSpeed);
    const sky = evaluateSkyCycle(cycleProgress, { isBusyNight });
    const nightBlend = sky.nightBlend;
    const isVisualNight = nightBlend >= 0.5;
    // Continuous keyframed daylight/twilight surface tint (floored >= 0.82 luminance; Night overlays use clean 0xffffff)
    const activeDaySurfaceTint = sky.daySpriteTint;

    // 1. Continuous screen-space atmospheric horizon backdrop (Day -> Sunset -> Dusk -> Night -> Dawn -> Day)
    if (this._backdropSprite) {
      const dynTex = this._fxTextures.get('backdropDynamic');
      if (dynTex) {
        this._paintBackdropGradient(sky);
        if (this._backdropSprite.texture !== dynTex) {
          this._backdropSprite.texture = dynTex;
        }
      } else if (this._lastBackdropNight !== isVisualNight) {
        this._lastBackdropNight = isVisualNight;
        const bTex = this._fxTextures.get(isVisualNight ? 'backdropNight' : 'backdropDay');
        if (bTex) this._backdropSprite.texture = bTex;
      }
      this._backdropSprite.position.set(0, 0);
      this._backdropSprite.width = screenW;
      this._backdropSprite.height = screenH;
    }
    if (this._backdropSunSprite) {
      const showSunGlow = sky.sunAlpha > 0.004;
      this._backdropSunSprite.visible = showSunGlow;
      if (showSunGlow) {
        const sz = Math.max(screenW, screenH) * 1.1;
        this._backdropSunSprite.position.set(screenW * 0.5, screenH * sky.sunYRatio);
        this._backdropSunSprite.width = sz;
        this._backdropSunSprite.height = sz;
        this._backdropSunSprite.tint = sky.sunTint;
        this._backdropSunSprite.alpha = sky.sunAlpha;
      }
    }

    if (!scene || !scene.tiles || !isAssetsLoaded(this.resolutionMode)) {
      this.app.renderer.render(this.app.stage);
      return;
    }

    // Detect scene object swap -> invalidate cached chunks/layers
    if (this._sceneRef !== scene) {
      this._sceneRef = scene;
      this.setMapSize(scene.width, scene.height);
      this.markAllChunksDirty();
      this._lastEntitiesSig = '';
      if (this._pendingCenterOnVisible && measured.visible) {
        this._flushPendingCameraCenter();
      }
    }

    const mapW = scene.width;
    const mapH = scene.height;
    const isZoomEasing = this.updateZoomSmoothing(dtSec);
    const isPanEasing = this.updatePanSmoothing(dtSec);
    const effZoom = this.getEffectiveZoom();
    const { tileW, tileH, halfW, halfH, scale } = this.tileMetrics;
    const waterFrame = Math.floor(this._waterClockSec / 0.7) % 2;

    // Smooth focal-point camera transform while easing zoom/pan; device-pixel snapped when settled
    const rawTx = screenW / 2 - this.camera.x * effZoom;
    const rawTy = screenH / 2 - this.camera.y * effZoom;
    const snapTx = isZoomEasing || isPanEasing ? rawTx : Math.round(rawTx * dpr) / dpr;
    const snapTy = isZoomEasing || isPanEasing ? rawTy : Math.round(rawTy * dpr) / dpr;
    this.worldContainer.position.set(snapTx, snapTy);
    this.worldContainer.scale.set(effZoom);

    // 4-Corner Isometric Frustum Culling across all 4 screen corners (+ safe full-map fallback)
    const gridBounds = this.computeVisibleGridBounds(mapW, mapH);

    // World-space bounds for atmospheric particles (with safe fallback)
    const halfVisW = screenW / (2 * effZoom) + tileW * 4;
    const halfVisH = screenH / (2 * effZoom) + tileH * 10;
    const minVisX = Number.isFinite(halfVisW) ? this.camera.x - halfVisW : -Infinity;
    const maxVisX = Number.isFinite(halfVisW) ? this.camera.x + halfVisW : Infinity;
    const minVisY = Number.isFinite(halfVisH) ? this.camera.y - halfVisH : -Infinity;
    const maxVisY = Number.isFinite(halfVisH) ? this.camera.y + halfVisH : Infinity;

    // 2. Horizon apron & 8x8 chunked static terrain sprite containers + 4-corner frustum culling
    this._syncHorizon(mapW, mapH, isVisualNight, sky.horizonRimTint);
    if (this.terrainChunkLayer.tint !== activeDaySurfaceTint) {
      this.terrainChunkLayer.tint = activeDaySurfaceTint;
    }
    if (this.animatedTileLayer.tint !== activeDaySurfaceTint) {
      this.animatedTileLayer.tint = activeDaySurfaceTint;
    }
    const chunksX = Math.ceil(mapW / CHUNK_SIZE);
    const chunksY = Math.ceil(mapH / CHUNK_SIZE);
    const structCount = scene.structures ? scene.structures.length : 0;
    const checkHashes = structCount !== this._lastStructCount;
    for (let cy = 0; cy < chunksY; cy++) {
      for (let cx = 0; cx < chunksX; cx++) {
        const cKey = `${cx},${cy}`;
        let chunk = this._chunks.get(cKey);
        if (!chunk || !chunk.hash || this._forceAllChunksDirty || this._dirtyChunks.has(cKey) || checkHashes) {
          chunk = this._buildTerrainChunk(scene, cx, cy);
        }
        chunk.container.visible =
          gridBounds.allVisible ||
          (chunk.x1 >= gridBounds.minGx &&
            chunk.x0 <= gridBounds.maxGx &&
            chunk.y1 >= gridBounds.minGy &&
            chunk.y0 <= gridBounds.maxGy);
      }
    }
    this._lastStructCount = structCount;
    this._forceAllChunksDirty = false;
    this._dirtyChunks.clear();

    // 3. Animated water/sea/bridge tiles & district overlays
    const terrainHash = this._computeTerrainHashForScene(scene);
    this._syncAnimatedWaterAndRoadFurniture(scene, terrainHash);
    this._lastWaterFrame = waterFrame;
    const inlandWaterCandidates = [];
    for (let i = 0; i < this._animatedWaterEntries.length; i++) {
      const e = this._animatedWaterEntries[i];
      const vis =
        gridBounds.allVisible ||
        (e.gx >= gridBounds.minGx &&
          e.gx <= gridBounds.maxGx &&
          e.gy >= gridBounds.minGy &&
          e.gy <= gridBounds.maxGy);
      e.sprite.visible = vis;
      if (vis) {
        // Sea tiles are 100% static (switching strictly on twilight midpoint); canal shimmer freezes when paused
        const wantTex = e.isSea
          ? (isVisualNight ? e.tex1 : e.tex0)
          : (waterFrame === 0 ? e.tex0 : e.tex1);
        if (e.sprite.texture !== wantTex) e.sprite.texture = wantTex;
        if (!e.isSea && scene.tiles?.[e.gy]?.[e.gx]?.terrain === 'water') {
          inlandWaterCandidates.push({ x: e.worldX, y: e.worldY });
        }
      }
    }

    this._syncDistrictSprites(scene);
    if (this.districtLayer.visible) {
      for (let i = 0; i < this._districtEntries.length; i++) {
        const d = this._districtEntries[i];
        d.sprite.visible =
          gridBounds.allVisible ||
          (d.gx >= gridBounds.minGx &&
            d.gx <= gridBounds.maxGx &&
            d.gy >= gridBounds.minGy &&
            d.gy <= gridBounds.maxGy);
      }
    }
    this._syncGridLines(scene);

    // 4. Ground overlays (Waqf slots, pulsing leasable storefronts, coverage, preview, hover, selection)
    const isEditor = Boolean(scene.isEditorPreview);
    const editorShowLeasable = Boolean(scene.editorShowLeasable);
    const showSlotHighlights = isEditor ? editorShowLeasable : Boolean(scene.inBuildMode || scene.showDistrictOverlay);
    const showLeasablePulse = isEditor ? editorShowLeasable : Boolean(scene.showDistrictOverlay || scene.selectedDefCanLease);
    const pulseAlpha = clampPulseAlpha(0.61 + 0.31 * Math.sin(nowMs / 360));
    const preview = scene.placementPreview;
    const sel = scene.selectedStructure;
    const isTileInFootprint = (tx, ty, item) => {
      if (!item) return false;
      const sz = item.size || 1;
      return tx >= item.gx && tx < item.gx + sz && ty >= item.gy && ty < item.gy + sz;
    };

    let ovIdx = 0;
    const pushOv = (gx, gy, texKey, alpha = 1) => {
      const tex = this._tileTextures.get(texKey);
      if (!tex) return;
      const sp = this._ensurePooledSprite(this._groundOverlayPool, ovIdx++, this.groundOverlayLayer, tex);
      const pos = gridToWorld(gx, gy, this.resolutionMode);
      sp.position.set(Math.round(pos.x - halfW), Math.round(pos.y));
      sp.alpha = alpha;
    };

    if (showSlotHighlights || showLeasablePulse) {
      for (let gy = 0; gy < mapH; gy++) {
        for (let gx = 0; gx < mapW; gx++) {
          if (isTileInFootprint(gx, gy, sel) || isTileInFootprint(gx, gy, preview)) continue;
          const tile = scene.tiles[gy][gx];
          const isUnoccupiedVacant =
            (tile.slotType === 'vacant_lot' &&
              (!tile.occupiedBy || tile.occupiedBy.spriteKey === 'vacant_lot')) ||
            (tile.slotType === 'empty_rent_lot' && !tile.occupiedBy);
          if (showSlotHighlights && isUnoccupiedVacant) {
            pushOv(gx, gy, 'overlay_waqf_slot', 1);
          } else if (showLeasablePulse && tile.leasable && !tile.leasedBy) {
            pushOv(gx, gy, 'overlay_leasable', pulseAlpha);
          } else if (
            !isEditor &&
            scene.inBuildMode &&
            scene.validPlacementTiles &&
            scene.validPlacementTiles.has(`${gx},${gy}`)
          ) {
            pushOv(gx, gy, 'overlay_coverage', 1);
          }
        }
      }
    }

    const drawRadiusAround = (originGx, originGy, sz, radius, texKey, alpha = 1) => {
      if (!radius || radius <= 0) return;
      const rx0 = Math.max(0, originGx - radius);
      const rx1 = Math.min(mapW - 1, originGx + sz - 1 + radius);
      const ry0 = Math.max(0, originGy - radius);
      const ry1 = Math.min(mapH - 1, originGy + sz - 1 + radius);
      for (let gy = ry0; gy <= ry1; gy++) {
        for (let gx = rx0; gx <= rx1; gx++) {
          const dx =
            gx < originGx ? originGx - gx : gx > originGx + sz - 1 ? gx - (originGx + sz - 1) : 0;
          const dy =
            gy < originGy ? originGy - gy : gy > originGy + sz - 1 ? gy - (originGy + sz - 1) : 0;
          const dist = Math.max(dx, dy);
          if (dist > 0 && dist <= radius) pushOv(gx, gy, texKey, alpha);
        }
      }
    };

    let walkingReachAnchor = null;
    if (preview) {
      const sz = preview.size || 1;
      const previewIsPrayer = isPrayerSpaceId(preview.defId || preview.spriteKey);
      drawRadiusAround(
        preview.gx,
        preview.gy,
        sz,
        preview.coverageRadius,
        previewIsPrayer ? 'overlay_walking_reach' : 'overlay_coverage',
        1
      );
      drawRadiusAround(preview.gx, preview.gy, sz, preview.noiseRadius, 'overlay_noise', 1);
      if (previewIsPrayer && (preview.coverageRadius || 0) > 0) {
        walkingReachAnchor = { gx: preview.gx, gy: preview.gy, size: sz };
      }
      const ovKey = preview.isValid ? 'overlay_valid' : 'overlay_invalid';
      for (let dy = 0; dy < sz; dy++) {
        for (let dx = 0; dx < sz; dx++) {
          const tx = preview.gx + dx;
          const ty = preview.gy + dy;
          if (tx >= 0 && ty >= 0 && tx < mapW && ty < mapH) pushOv(tx, ty, ovKey, 1);
        }
      }
    } else if (sel && sel.isPlayer && isPrayerSpaceId(sel.defId || sel.spriteKey)) {
      const sz = sel.size || 1;
      const fallbackRad =
        sel.spriteKey === 'grand_masjid' ? 7 : sel.spriteKey === 'neighborhood_masjid' ? 5 : 3;
      const reachRad = sel.coverageRadius || fallbackRad;
      drawRadiusAround(sel.gx, sel.gy, sz, reachRad, 'overlay_walking_reach', 0.92);
      walkingReachAnchor = { gx: sel.gx, gy: sel.gy, size: sz };
    }

    if (this._walkingReachTag) {
      if (walkingReachAnchor) {
        const tag = this._walkingReachTag;
        const reachLbl = t('masjid.walkingReachLabel');
        const anchorW = gridToWorld(
          walkingReachAnchor.gx,
          walkingReachAnchor.gy,
          this.resolutionMode
        );
        tag.c.visible = true;
        tag.c.position.set(
          Math.round(anchorW.x),
          Math.round(anchorW.y - (walkingReachAnchor.size * tileH * 0.55 + 16 * scale))
        );
        tag.c.scale.set(1 / Math.max(0.6, effZoom));
        if (tag.label !== reachLbl) {
          tag.label = reachLbl;
          tag.txt.style.fontFamily = getFontStack();
          tag.txt.text = reachLbl;
          const pw = Math.max(118, reachLbl.length * 6.8 + 18);
          const ph = 18;
          tag.bg.clear();
          tag.bg
            .rect(-pw / 2, -ph / 2, pw, ph)
            .fill({ color: 0x0a2118, alpha: 0.9 })
            .stroke({ width: 1, color: 0x63f2a0, alpha: 0.85 });
        }
      } else {
        this._walkingReachTag.c.visible = false;
      }
    }

    if (scene.tutorialHighlight) {
      const th = scene.tutorialHighlight;
      const tsz = th.size || 1;
      const tutAlpha = clampPulseAlpha(0.61 + 0.31 * Math.sin(nowMs / 240));
      for (let dy = 0; dy < tsz; dy++) {
        for (let dx = 0; dx < tsz; dx++) {
          const tx = th.gx + dx;
          const ty = th.gy + dy;
          if (tx >= 0 && ty >= 0 && tx < mapW && ty < mapH) pushOv(tx, ty, 'overlay_selected', tutAlpha);
        }
      }
    }

    for (let i = ovIdx; i < this._groundOverlayPool.length; i++) {
      this._groundOverlayPool[i].visible = false;
    }

    // Subtle always-on PC hover tile diamond (normal cursor inspection + build mode):
    // crisp 1.25px zoom-compensated hairline (~65% stroke alpha, ~8% soft fill alpha)
    if (this._hoverGfx) {
      this._hoverGfx.clear();
      if (
        scene.hoveredTile &&
        scene.hoveredTile.gx >= 0 &&
        scene.hoveredTile.gy >= 0 &&
        scene.hoveredTile.gx < mapW &&
        scene.hoveredTile.gy < mapH
      ) {
        const hTop = gridToWorld(scene.hoveredTile.gx, scene.hoveredTile.gy, this.resolutionMode);
        const hairlineW = 1.25 / Math.max(0.25, effZoom);
        this._hoverGfx
          .poly([
            hTop.x, hTop.y,
            hTop.x + halfW, hTop.y + halfH,
            hTop.x, hTop.y + tileH,
            hTop.x - halfW, hTop.y + halfH,
          ])
          .fill({ color: 0xf8f2e2, alpha: 0.08 })
          .stroke({ width: hairlineW, color: 0xf8f2e2, alpha: 0.65 });
      }
    }

    this._selectionGfx.clear();
    if (sel) {
      const sz = Math.max(1, sel.size || 1);
      const top = gridToWorld(sel.gx, sel.gy, this.resolutionMode);
      this._selectionGfx.poly([
        Math.round(top.x), Math.round(top.y),
        Math.round(top.x + sz * halfW), Math.round(top.y + sz * halfH),
        Math.round(top.x), Math.round(top.y + sz * tileH),
        Math.round(top.x - sz * halfW), Math.round(top.y + sz * halfH),
      ]).fill({ color: 0xf4c553, alpha: 0.16 }).stroke({ width: Math.max(1, scale * 1.5), color: 0xffd86b, alpha: 0.88 });
    }
    this._drawGhostDragCue(preview);

    // 5. Cached depth-sorted entity layer + frustum culling + smooth Day <-> Night crossfade + pooled additive night glows
    this._syncEntityOrder(scene, preview);
    const tMod = this._trafficClockSec % 8.0;
    const nsIdx = tMod < 3.2 ? 2 : tMod < 4.0 ? 1 : 0;
    const ewIdx = tMod < 4.0 ? 0 : tMod < 7.2 ? 2 : 1;
    const glowTex = this._fxTextures.get('glowAmber64');
    let glowIdx = 0;

    const pushGlow = (gx, gy, x, y, radiusPx, alpha) => {
      if (!glowTex || !(alpha > 0.0005)) return;
      const sp = this._ensurePooledSprite(this._glowPool, glowIdx++, this.nightGlowLayer, glowTex);
      sp.anchor.set(0.5, 0.5);
      sp.blendMode = 'add';
      sp.position.set(Math.round(x), Math.round(y));
      sp.width = radiusPx * 2;
      sp.height = radiusPx * 2;
      sp.alpha = Math.min(0.13, alpha);
    };

    const eidCelebration = scene.eidCelebration;
    const isEidActive = Boolean(eidCelebration && eidCelebration.active);
    const isMahallaEid = isEidActive && Number(eidCelebration.tier) >= 2;
    const eidLanternPulse = isEidActive
      ? 0.095 + 0.025 * Math.sin(this._animTimeSec * 2.6)
      : 0;

    const syncNightOverlay = (baseSprite, nightOverlay, nightTex, alphaOverride = null) => {
      if (nightOverlay.texture !== nightTex) {
        nightOverlay.texture = nightTex;
      }
      nightOverlay.anchor.set(baseSprite.anchor.x, baseSprite.anchor.y);
      nightOverlay.position.set(baseSprite.position.x, baseSprite.position.y);
      nightOverlay.scale.set(baseSprite.scale.x, baseSprite.scale.y);
      nightOverlay.skew.set(baseSprite.skew.x, baseSprite.skew.y);
      if (nightOverlay.tint !== 0xffffff) {
        nightOverlay.tint = 0xffffff;
      }
      nightOverlay.alpha = alphaOverride !== null ? alphaOverride : nightBlend;
      nightOverlay.visible = true;
    };

    const manifestSprites = getManifest()?.sprites || {};
    let leaseIdx = 0;
    let badgeIdx = 0;
    const leaseLabel = showLeasablePulse ? t('badge.lease') : '';

    for (let i = 0; i < this._sortedEntities.length; i++) {
      const item = this._sortedEntities[i];
      const rec = this._entitySprites.get(item.id);
      if (!rec) continue;
      const rootNode = rec.node || rec.sprite;

      const size = item.size || 1;
      const bottom = getFootprintBottomWorld(item.gx, item.gy, size, this.resolutionMode);
      const maxItemGx = item.gx + size - 1;
      const maxItemGy = item.gy + size - 1;
      const inView =
        gridBounds.allVisible ||
        (maxItemGx >= gridBounds.minGx &&
          item.gx <= gridBounds.maxGx &&
          maxItemGy >= gridBounds.minGy &&
          item.gy <= gridBounds.maxGy);
      rootNode.visible = inView;
      if (!inView) continue;

      if (item.propKind === 'streetlamp') {
        const dayLampTex = this._fxTextures.get(`lamp_${item.axis}_d`);
        const nightLampTex = this._fxTextures.get(`lamp_${item.axis}_n`);
        const base = item.axis === 'ns'
          ? this._tileUVToWorld(item.gx, item.gy, 0.14, 0.50)
          : this._tileUVToWorld(item.gx, item.gy, 0.50, 0.14);
        rec.sprite.anchor.set(0.5, 1);
        rec.sprite.position.set(base.x, base.y + 2 * scale);
        rec.sprite.scale.set(1, 1);
        if (rec.sprite.skew.x !== 0 || rec.sprite.skew.y !== 0) {
          rec.sprite.skew.set(0, 0);
        }
        rec.sprite.alpha = 1;
        if (nightBlend >= 0.995) {
          if (nightLampTex && rec.sprite.texture !== nightLampTex) rec.sprite.texture = nightLampTex;
          if (rec.sprite.tint !== 0xffffff) rec.sprite.tint = 0xffffff;
          if (rec.nightOverlay) rec.nightOverlay.visible = false;
        } else {
          if (dayLampTex && rec.sprite.texture !== dayLampTex) rec.sprite.texture = dayLampTex;
          if (rec.sprite.tint !== activeDaySurfaceTint) rec.sprite.tint = activeDaySurfaceTint;
          if (rec.nightOverlay) {
            if (nightBlend > 0.005 && nightLampTex) {
              syncNightOverlay(rec.sprite, rec.nightOverlay, nightLampTex);
            } else {
              rec.nightOverlay.visible = false;
            }
          }
        }
        if (nightBlend > 0.005) {
          const armDir = item.axis === 'ns' ? 1 : -1;
          pushGlow(item.gx, item.gy, base.x + armDir * 2 * scale, base.y - 12 * scale, 13 * scale, 0.12 * nightBlend);
        }
      } else if (item.propKind === 'traffic_light') {
        const p1 = this._tileUVToWorld(item.gx, item.gy, 0.11, 0.11);
        const p2 = this._tileUVToWorld(item.gx, item.gy, 0.89, 0.89);
        const t1 = this._fxTextures.get(`tl_${nsIdx}`);
        const t2 = this._fxTextures.get(`tl_${ewIdx}`);
        if (t1 && rec.s1.texture !== t1) rec.s1.texture = t1;
        if (t2 && rec.s2.texture !== t2) rec.s2.texture = t2;
        rec.s1.position.set(p1.x, p1.y + 2 * scale);
        rec.s2.position.set(p2.x, p2.y + 2 * scale);
      } else {
        const meta = manifestSprites[item.spriteKey];
        const frames = this._spriteFrames.get(item.spriteKey);
        if (!frames || frames.length === 0) {
          rootNode.visible = false;
          continue;
        }
        const isTwoFrame = meta?.frames === 2;
        const itemDaysLeft = item.constructionDaysLeft ?? item.constructionDaysRemaining ?? 0;
        const isUnderConstruction =
          !isTwoFrame &&
          (item.spriteKey === 'construction_stage' ||
            Boolean(item.isConstructing) ||
            itemDaysLeft > 0 ||
            item.isConstructed === false ||
            item.frameIndex === FRAME_INDEX.CONSTRUCTION);

        const isTeaGarden = item.spriteKey === 'nat_tea_garden';
        const isFlush = isGroundFlushSprite(item.spriteKey);
        const footprintScale = isTeaGarden ? 1.05 : isFlush ? 1.0 : 0.88;
        // Seat groundFlush nature/landmark sprites flat into the ground diamond;
        // for tea gardens, compensate the 1.05x bottom-anchored scale bleed downward so zero base-grass seam shows.
        const offsetY = isTeaGarden
          ? Math.round((footprintScale - 1) * (size * tileH * 0.5) + 1.5 * scale)
          : isFlush
            ? scale
            : Math.round(-(1 - footprintScale) * (size * tileH * 0.5));
        const teaHash = isTeaGarden ? item.gx * 73 + item.gy * 37 : 0;
        const signX =
          isTeaGarden && !item.isGhost
            ? ((((teaHash % 2) + 2) % 2) === 1 ? -1 : 1)
            : (item.facing === FACING_DIRECTIONS.SE ? -1 : 1);
        const teaTint =
          isTeaGarden && !item.isGhost
            ? TEA_GARDEN_TINT_VARIANTS[((teaHash % 3) + 3) % 3]
            : 0xffffff;
        const itemDaySurfaceTint =
          teaTint === 0xffffff
            ? activeDaySurfaceTint
            : multiplyHexTint(activeDaySurfaceTint, teaTint);
        const popMult = item.isGhost ? 1.0 : this._evalPopMultiplier(item.id, stepDt);
        const effScale = footprintScale * popMult;

        rec.sprite.anchor.set(0.5, 1);
        rec.sprite.position.set(Math.round(bottom.x), Math.round(bottom.y + offsetY));
        rec.sprite.scale.set(signX * effScale, effScale);
        if (!item.isGhost && FOLIAGE_SWAY_SPRITES.has(item.spriteKey)) {
          const tilePhase = item.gx * 1.73 + item.gy * 2.39;
          rec.sprite.skew.set(Math.sin(this._animTimeSec * 1.35 + tilePhase) * 0.022, 0);
        } else if (rec.sprite.skew.x !== 0 || rec.sprite.skew.y !== 0) {
          rec.sprite.skew.set(0, 0);
        }

        if (item.isGhost) {
          const ghostTex = isTwoFrame ? frames[0] : (frames[FRAME_INDEX.DAY] || frames[0]);
          if (rec.sprite.texture !== ghostTex) rec.sprite.texture = ghostTex;
          rec.sprite.alpha = clampPulseAlpha(item.ghostAlpha ?? 0.68);
          if (rec.sprite.tint !== 0xffffff) rec.sprite.tint = 0xffffff;
          if (rec.nightOverlay) rec.nightOverlay.visible = false;
        } else if (isUnderConstruction) {
          // Frame 0 Under Construction has no lit-window Night frame: keep base sprite opaque with overlay hidden
          const constrTex = frames[FRAME_INDEX.CONSTRUCTION] || frames[0];
          if (rec.sprite.texture !== constrTex) rec.sprite.texture = constrTex;
          rec.sprite.alpha = 1;
          if (rec.sprite.tint !== activeDaySurfaceTint) rec.sprite.tint = activeDaySurfaceTint;
          if (rec.nightOverlay) rec.nightOverlay.visible = false;
        } else {
          // Completed 4-frame building (Day/Busy <-> Night) or 2-frame nature/landmark strip (Frame 0 <-> Frame 1)
          const dayFi = isTwoFrame
            ? 0
            : (item.frameIndex === FRAME_INDEX.BUSY && frames[FRAME_INDEX.BUSY]
              ? FRAME_INDEX.BUSY
              : Math.min(frames.length - 1, FRAME_INDEX.DAY));
          const nightFi = isTwoFrame
            ? Math.min(frames.length - 1, 1)
            : Math.min(frames.length - 1, FRAME_INDEX.NIGHT);
          const dayTex = frames[dayFi];
          const nightTex = frames[nightFi];

          // Prevent translucent ghosting: base sprite stays at alpha = 1.0 while nightBlend < 0.995;
          // at full Night (nightBlend >= 0.995), primary sprite displays Night frame directly and hides nightOverlay.
          rec.sprite.alpha = 1;
          if (nightBlend >= 0.995) {
            if (rec.sprite.texture !== nightTex) rec.sprite.texture = nightTex;
            if (rec.sprite.tint !== teaTint) rec.sprite.tint = teaTint;
            if (rec.nightOverlay) rec.nightOverlay.visible = false;
          } else {
            if (rec.sprite.texture !== dayTex) rec.sprite.texture = dayTex;
            if (rec.sprite.tint !== itemDaySurfaceTint) rec.sprite.tint = itemDaySurfaceTint;
            if (rec.nightOverlay) {
              const isEidLitHome =
                isMahallaEid &&
                !isTwoFrame &&
                (RESIDENTIAL_SPRITE_KEYS.has(item.spriteKey) ||
                  item.spriteKey === 'city_community_center' ||
                  item.spriteKey === 'waqf_apartment');
              const effNightAlpha = isEidLitHome ? Math.max(nightBlend, 0.56) : nightBlend;
              if (effNightAlpha > 0.005 && nightTex) {
                syncNightOverlay(rec.sprite, rec.nightOverlay, nightTex, effNightAlpha);
                if (teaTint !== 0xffffff && rec.nightOverlay.tint !== teaTint) {
                  rec.nightOverlay.tint = teaTint;
                }
              } else {
                rec.nightOverlay.visible = false;
              }
            }
          }
        }

        const isActiveStructure = !item.isGhost && !isUnderConstruction && !item.isPaused;
        if (isActiveStructure && item.spriteKey === 'bd_pukur_ghat') {
          const centerW = gridToWorld(item.gx + 0.5, item.gy + 0.5, this.resolutionMode);
          inlandWaterCandidates.push({ x: centerW.x, y: centerW.y });
        }

        const isEidActiveMasjid =
          isEidActive &&
          isActiveStructure &&
          item.isPlayer &&
          isPrayerSpaceId(item.defId || item.spriteKey);
        const isEidLitNeighborhood =
          isMahallaEid &&
          isActiveStructure &&
          (RESIDENTIAL_SPRITE_KEYS.has(item.spriteKey) ||
            item.spriteKey === 'city_community_center');

        if (
          !item.isGhost &&
          !isUnderConstruction &&
          !UNLIT_NIGHT_SPRITES.has(item.spriteKey) &&
          (nightBlend > 0.005 || isEidActiveMasjid || isEidLitNeighborhood)
        ) {
          const drawH = (meta?.[this.resolutionMode]?.frameHeight || tileH) * footprintScale;
          const baseGlowAlpha = isEidActiveMasjid
            ? Math.max(0.11 * nightBlend, eidLanternPulse)
            : isEidLitNeighborhood
              ? Math.max(0.11 * nightBlend, 0.072)
              : 0.11 * nightBlend;
          const glowRadiusMult = isEidActiveMasjid ? 1.35 : 1.0;
          pushGlow(
            item.gx,
            item.gy,
            bottom.x,
            bottom.y + offsetY - drawH * 0.44,
            Math.round(16 * scale * Math.sqrt(size) * glowRadiusMult),
            baseGlowAlpha
          );
        }

        // Crisp LEASE tag
        if (showLeasablePulse && item.leasable && !item.leasedBy && !item.isGhost) {
          const tag = this._ensureLeaseTag(leaseIdx++);
          const top = gridToWorld(item.gx, item.gy, this.resolutionMode);
          tag.c.visible = true;
          tag.c.position.set(Math.round(top.x), Math.round(top.y - 34 * scale));
          if (tag.label !== leaseLabel || tag.scale !== scale) {
            tag.label = leaseLabel;
            tag.scale = scale;
            tag.txt.style.fontFamily = getFontStack();
            tag.txt.style.fontSize = 9 * scale;
            tag.txt.text = leaseLabel;
            const bw = Math.max(36 * scale, (leaseLabel.length * 7 + 10) * scale);
            const bh = 14 * scale;
            tag.bg.clear();
            tag.bg.rect(-bw / 2, -bh / 2, bw, bh).fill({ color: 0x0c1a24 }).stroke({ width: scale, color: 0x42e0f5 });
          }
        }

        // Player-only compact construction pill
        if (item.isPlayer && !item.isGhost) {
          const daysLeft = item.constructionDaysLeft ?? item.constructionDaysRemaining ?? 0;
          if (daysLeft > 0) {
            const totalDays = Math.max(1, item.constructionDaysTotal || daysLeft);
            const progress = Math.max(0.06, Math.min(1, 1 - daysLeft / totalDays));
            const daysDisplay = daysLeft >= 1 ? Math.ceil(daysLeft) : Math.round(daysLeft * 10) / 10;
            const label = t('badge.daysLeft', { days: daysDisplay });
            const bKey = `${label}_${Math.round(progress * 20)}_${this.resolutionMode}`;
            const badge = this._ensureBuildBadge(badgeIdx++);
            badge.c.visible = true;
            badge.c.position.set(Math.round(bottom.x), Math.round(bottom.y - size * tileH * 0.9 - 10 * scale));
            badge.c.scale.set(1 / Math.max(0.6, effZoom));
            if (badge.lastKey !== bKey) {
              badge.lastKey = bKey;
              badge.txt.style.fontFamily = getFontStack();
              badge.txt.text = label;
              badge.txt.position.set(0, -2);
              const barW = 42;
              const pillW = Math.max(barW + 10, label.length * 6.5 + 14);
              badge.bg.clear();
              badge.bg.rect(-pillW / 2, -10, pillW, 20).fill({ color: 0x091119, alpha: 0.9 }).stroke({ width: 1, color: 0xf4c553 });
              badge.bg.rect(-barW / 2, 4, barW, 4).fill({ color: 0x1d2d3b });
              badge.bg.rect(-barW / 2, 4, Math.max(2, Math.round(barW * progress)), 4).fill({ color: 0x63f2a0 });
            }
          }
        }
      }
    }

    for (let i = glowIdx; i < this._glowPool.length; i++) this._glowPool[i].visible = false;
    for (let i = leaseIdx; i < this._leaseTagPool.length; i++) this._leaseTagPool[i].c.visible = false;
    for (let i = badgeIdx; i < this._buildBadgePool.length; i++) this._buildBadgePool[i].c.visible = false;

    // 6. Geological earth slab & translucent ocean/canal border cutaway
    this._syncEarthSlab(scene, isVisualNight);

    // 6b. Procedural ambient life particles (inland water glints & completion gleams — freeze at 0x)
    this._updateAmbientLifeParticles(
      scene,
      stepDt,
      inlandWaterCandidates,
      minVisX,
      maxVisX,
      minVisY,
      maxVisY,
      nightBlend
    );

    // 7. Tutorial bouncing geometric gold pixel arrow (on world tile when no UI button is targeted)
    if (scene.tutorialHighlight && Number.isFinite(scene.tutorialHighlight.gx) && !scene.tutorialHighlight.hideWorldArrow) {
      const th = scene.tutorialHighlight;
      const sz = th.size || 1;
      const anchor = gridToWorld(th.gx + (sz - 1) * 0.5, th.gy + (sz - 1) * 0.5, this.resolutionMode);
      const bounce = Math.sin(this._animTimeSec * 4.2) * 5;
      this._tutorialArrowSprite.visible = true;
      this._tutorialArrowSprite.position.set(Math.round(anchor.x), Math.round(anchor.y - tileH * 0.55 + (-18 + bounce) / Math.max(0.5, effZoom)));
      this._tutorialArrowSprite.scale.set(1 / Math.max(0.5, effZoom));
    } else {
      this._tutorialArrowSprite.visible = false;
    }

    // 8. Floating pixel micro-popups
    let popIdx = 0;
    if (this.popups.length > 0) {
      const alive = [];
      for (const p of this.popups) {
        const elapsed = nowMs - p.createdAt;
        if (elapsed >= p.durationMs) continue;
        alive.push(p);
        const progress = elapsed / p.durationMs;
        const alpha = progress < 0.75 ? 1 : Math.max(0, (1 - progress) / 0.25);
        const anchorWorld = getFootprintBottomWorld(p.gx, p.gy, p.size || 1, this.resolutionMode);
        const pe = this._ensurePopupText(popIdx++);
        pe.c.visible = true;
        pe.c.alpha = alpha;
        pe.c.position.set(
          Math.round(anchorWorld.x),
          Math.round(anchorWorld.y - 52 * scale * (p.size || 1) - (progress * 28) / Math.max(0.5, effZoom))
        );
        pe.c.scale.set(1 / Math.max(0.5, effZoom));
        if (pe.lastText !== p.text || pe.lastColor !== p.color) {
          pe.lastText = p.text;
          pe.lastColor = p.color;
          pe.txt.style.fontFamily = getFontStack();
          pe.shadow.style.fontFamily = getFontStack();
          pe.txt.style.fill = hexStringToNumber(p.color, 0xf4c553);
          pe.txt.text = p.text;
          pe.shadow.text = p.text;
        }
      }
      this.popups = alive;
    }
    for (let i = popIdx; i < this._popupTextPool.length; i++) this._popupTextPool[i].c.visible = false;

    // 9. Continuous screen-space sunset/dusk/night/dawn atmospheric wash, Eid golden-amber tint & world-space pixel weather
    this._atmoNightRect.clear();
    if (sky.atmoAlpha > 0.003) {
      this._atmoNightRect.rect(0, 0, screenW, screenH).fill({ color: sky.atmoColor, alpha: sky.atmoAlpha });
    }
    if (this._atmoEidRect) {
      this._atmoEidRect.clear();
      if (isMahallaEid) {
        this._atmoEidRect
          .rect(0, 0, screenW, screenH)
          .fill({ color: 0xf4b942, alpha: isVisualNight ? 0.055 : 0.045 });
      }
    }
    this._updateWeather(scene, weather, isVisualNight, effZoom, stepDt, minVisX, maxVisX, minVisY, maxVisY);

    // 10. Single GPU Render Pass
    this.app.renderer.render(this.app.stage);
  }
}
