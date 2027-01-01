/**
 * Procedural 16-bit isometric ground, road, curb, park apron, water, and overlay tile generator.
 * Generates pixel-crisp offscreen canvases at both HD (128x64) and Retro (64x32) resolutions
 * with strict 16-bit pixel-art palette, zero anti-aliased blur, zero tasweer, and zero audio.
 */

import {
  DEFAULT_RESOLUTION_MODE,
  getResolutionTileMetrics,
  RESOLUTION_MODES,
} from './config.js';

const tileCaches = {
  [RESOLUTION_MODES.HD]: new Map(),
  [RESOLUTION_MODES.RETRO]: new Map(),
};
const generatedFlags = {
  [RESOLUTION_MODES.HD]: false,
  [RESOLUTION_MODES.RETRO]: false,
};

let activeTileMode = DEFAULT_RESOLUTION_MODE;

export const ROAD_VARIANTS = Object.freeze([
  'road_ns',
  'road_ew',
  'road_ne',
  'road_nw',
  'road_se',
  'road_sw',
  'road_t_n',
  'road_t_s',
  'road_t_e',
  'road_t_w',
  'road_cross',
  'road_end_n',
  'road_end_s',
  'road_end_e',
  'road_end_w',
]);

const ROAD_CONNECTIONS = Object.freeze({
  road_ns: { n: true, s: true, e: false, w: false },
  road_ew: { n: false, s: false, e: true, w: true },
  road_ne: { n: true, s: false, e: true, w: false },
  road_nw: { n: true, s: false, e: false, w: true },
  road_se: { n: false, s: true, e: true, w: false },
  road_sw: { n: false, s: true, e: false, w: true },
  road_t_n: { n: true, s: false, e: true, w: true },
  road_t_s: { n: false, s: true, e: true, w: true },
  road_t_e: { n: true, s: true, e: true, w: false },
  road_t_w: { n: true, s: true, e: false, w: true },
  road_cross: { n: true, s: true, e: true, w: true },
  road_end_n: { n: true, s: false, e: false, w: false, endCap: 's' },
  road_end_s: { n: false, s: true, e: false, w: false, endCap: 'n' },
  road_end_e: { n: false, s: false, e: true, w: false, endCap: 'w' },
  road_end_w: { n: false, s: false, e: false, w: true, endCap: 'e' },
});

function normalizeMode(mode) {
  return mode === RESOLUTION_MODES.RETRO ? RESOLUTION_MODES.RETRO : RESOLUTION_MODES.HD;
}

export function getTileResolutionMode() {
  return activeTileMode;
}

export function setTileResolutionMode(mode) {
  activeTileMode = normalizeMode(mode);
  if (typeof document === 'undefined') return null;
  return generateProceduralTiles(activeTileMode);
}

/**
 * Dynamically resolve road tile variant from cardinal neighbor connectivity.
 * Cardinal grid convention:
 *  - N: (gx, gy - 1) [top-right edge]
 *  - S: (gx, gy + 1) [bottom-left edge]
 *  - E: (gx + 1, gy) [bottom-right edge]
 *  - W: (gx - 1, gy) [top-left edge]
 */
export function resolveRoadVariant(hasN, hasS, hasE, hasW) {
  const n = Boolean(hasN);
  const s = Boolean(hasS);
  const e = Boolean(hasE);
  const w = Boolean(hasW);
  const count = (n ? 1 : 0) + (s ? 1 : 0) + (e ? 1 : 0) + (w ? 1 : 0);

  if (count === 4 || count === 0) return 'road_cross';
  if (count === 3) {
    if (!s) return 'road_t_n';
    if (!n) return 'road_t_s';
    if (!w) return 'road_t_e';
    return 'road_t_w';
  }
  if (count === 2) {
    if (n && s) return 'road_ns';
    if (e && w) return 'road_ew';
    if (n && e) return 'road_ne';
    if (n && w) return 'road_nw';
    if (s && e) return 'road_se';
    return 'road_sw';
  }
  // 1-way dead-end / map-border end-cap variants
  if (n) return 'road_end_n';
  if (s) return 'road_end_s';
  if (e) return 'road_end_e';
  return 'road_end_w';
}

/**
 * Resolve auto-connecting water canal tile key from 4 cardinal neighbors.
 * Bitmask: N=1 (gy-1), S=2 (gy+1), E=4 (gx+1), W=8 (gx-1).
 */
export function resolveWaterVariant(hasN, hasS, hasE, hasW, frame = 0) {
  const f = frame & 1;
  const mask = (hasN ? 1 : 0) | (hasS ? 2 : 0) | (hasE ? 4 : 0) | (hasW ? 8 : 0);
  return `water_${f}_${mask}`;
}

/**
 * Resolve auto-connecting coastal sea tile key from 4 cardinal water/sea neighbors.
 * Bitmask: N=1 (gy-1), S=2 (gy+1), E=4 (gx+1), W=8 (gx-1).
 * A bit of 0 indicates a land edge where damp coastal sand & soft static seafoam render.
 * Note: Sea tiles are 100% static (zero procedural animation); frame 0 = Day palette, frame 1 = Night palette.
 */
export function resolveSeaVariant(hasWaterN, hasWaterS, hasWaterE, hasWaterW, frame = 0) {
  const f = frame & 1;
  const mask = (hasWaterN ? 1 : 0) | (hasWaterS ? 2 : 0) | (hasWaterE ? 4 : 0) | (hasWaterW ? 8 : 0);
  return `sea_${f}_${mask}`;
}

/**
 * Resolve road-over-canal/sea bridge tile key from 4 cardinal road & water neighbors.
 * Ensures single-tile bridges orient perpendicular across the canal (bank-to-bank)
 * even before approach roads are painted, and prevents road arms from poking into raw water.
 */
export function resolveBridgeVariant(
  hasRoadN,
  hasRoadS,
  hasRoadE,
  hasRoadW,
  frame = 0,
  hasWaterN = false,
  hasWaterS = false,
  hasWaterE = false,
  hasWaterW = false,
  isSea = false
) {
  const f = frame & 1;
  const prefix = isSea ? 'sea_bridge' : 'bridge';
  const roadNS = Boolean(hasRoadN || hasRoadS);
  const roadEW = Boolean(hasRoadE || hasRoadW);
  const waterNS = Boolean(hasWaterN || hasWaterS);
  const waterEW = Boolean(hasWaterE || hasWaterW);

  if (roadNS && roadEW) {
    // Only use 4-way cross bridge if neither axis is raw open water on both sides
    if (waterEW && !waterNS && (!hasRoadE || !hasRoadW)) return `${prefix}_ns_${f}`;
    if (waterNS && !waterEW && (!hasRoadN || !hasRoadS)) return `${prefix}_ew_${f}`;
    return `${prefix}_cross_${f}`;
  }
  if (roadEW && !roadNS) return `${prefix}_ew_${f}`;
  if (roadNS && !roadEW) return `${prefix}_ns_${f}`;

  // No road approaches yet (e.g. freshly painted bridge on a canal/sea): span bank-to-bank
  if (waterNS && !waterEW) return `${prefix}_ew_${f}`;
  return `${prefix}_ns_${f}`;
}

export function getEmptyLandKey(gx, gy) {
  const h = Math.abs((gx * 73856093) ^ (gy * 19349663)) % 3;
  return `empty_land_${h}`;
}

// Seamless isometric diamond bounds (zero gap, zero overlap) for both 64x32 and 128x64
function getDiamondSpan(y, tileW, tileH) {
  const halfH = tileH >> 1;
  const halfW = tileW >> 1;
  if (y < 0 || y > tileH - 2) return null;
  if (y < halfH) {
    return { left: halfW - 2 - 2 * y, right: halfW + 1 + 2 * y };
  }
  const k = y - halfH;
  return { left: 2 + 2 * k, right: tileW - 3 - 2 * k };
}

function isBorderPixel(x, y, span, tileW, tileH, scale) {
  const thickness = scale >= 2 ? 2 : 1;
  const halfH = tileH >> 1;
  return (
    x < span.left + thickness * 2 ||
    x > span.right - thickness * 2 ||
    y < thickness ||
    y > tileH - 2 - thickness ||
    (y === halfH - 1 && (x < 4 || x > tileW - 5))
  );
}

function toIsoUV(px, py, tileW, tileH) {
  const halfW = tileW / 2;
  const halfH = tileH / 2;
  const dx = px + 0.5 - halfW;
  const dy = py + 0.5;
  const u = (dx / halfW + dy / halfH) / 2;
  const v = (dy / halfH - dx / halfW) / 2;
  return { u, v };
}

function hash2D(x, y, seed = 0) {
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function createPixelCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function paintDiamond(tileW, tileH, pixelFn) {
  const { canvas, ctx } = createPixelCanvas(tileW, tileH);
  for (let y = 0; y < tileH; y++) {
    const span = getDiamondSpan(y, tileW, tileH);
    if (!span) continue;
    for (let x = span.left; x <= span.right; x++) {
      const color = pixelFn(x, y, span);
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return canvas;
}

function buildEmptyLandTile(variant, metrics) {
  const { tileW, tileH, scale } = metrics;
  const halfH = tileH >> 1;
  const bevel = scale >= 2 ? 2 : 1;
  const meadowPalette = ['#72874d', '#7f9257', '#6c9259', '#6b7a53'];

  const canvas = paintDiamond(tileW, tileH, (x, y, span) => {
    const sx = Math.floor(x / scale);
    const sy = Math.floor(y / scale);
    const r = hash2D(sx, sy, 11 + variant * 31);
    const rFine = hash2D(x, y, 59 + variant * 17);
    const { u, v } = toIsoUV(x, y, tileW, tileH);
    const checker = (sx + sy) & 1;

    // Soft sunlit top-left bevel & shaded bottom-right lip
    if (y < halfH && x < span.left + bevel * 2) return '#8ca163';
    if (y >= halfH && x > span.right - bevel * 2) return '#5c6e40';

    // Subtle organic soil & clover pixel variations
    if (variant === 0 && r > 0.92) return '#998f74';
    if (variant === 1 && r > 0.90) return '#567f4c';
    if (variant === 2 && u > 0.32 && u < 0.68 && v > 0.32 && v < 0.68 && r > 0.84) {
      return rFine > 0.5 ? '#9f9175' : '#8c8067';
    }
    if (scale >= 2 && rFine > 0.96) return '#899f62';

    const baseIdx = (Math.floor(r * 4) + checker + variant) % meadowPalette.length;
    return meadowPalette[baseIdx];
  });

  // Crisp 2-3px pixel grass tufts (zero tasweer, strictly flora pixels)
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const tuftSeeds = [
    [0.28, 0.42],
    [0.64, 0.28],
    [0.52, 0.71],
    [0.74, 0.62],
  ];
  for (let i = 0; i < tuftSeeds.length; i++) {
    if ((i + variant) % 2 !== 0) continue;
    const [tu, tv] = tuftSeeds[i];
    const wx = Math.round((tu - tv) * (tileW / 2) + tileW / 2);
    const wy = Math.round((tu + tv) * (tileH / 2));
    ctx.fillStyle = '#4e7343';
    ctx.fillRect(wx, wy, scale, scale);
    ctx.fillStyle = '#92b068';
    ctx.fillRect(wx - scale, wy - scale, scale, scale);
    ctx.fillRect(wx + scale, wy - scale, scale, scale);
  }

  return canvas;
}

function buildSidewalkTile(isPlaza, metrics) {
  const { tileW, tileH, scale } = metrics;
  const halfH = tileH >> 1;
  const bevel = scale >= 2 ? 2 : 1;

  return paintDiamond(tileW, tileH, (x, y, span) => {
    const sx = Math.floor(x / scale);
    const sy = Math.floor(y / scale);
    const { u, v } = toIsoUV(x, y, tileW, tileH);
    const gridU = Math.floor(u * 4);
    const gridV = Math.floor(v * 4);
    const edgeU = (u * 4) % 1;
    const edgeV = (v * 4) % 1;

    // Warm stone bevel edges
    if (y < halfH && x < span.left + bevel * 2) return '#ddd1b6';
    if (y >= halfH && x > span.right - bevel * 2) return '#94866f';

    // Crisp mortar joints
    if (edgeU < 0.085 || edgeV < 0.085) {
      return '#8a8173';
    }

    if (isPlaza && (gridU === 1 || gridU === 2) && (gridV === 1 || gridV === 2)) {
      return (gridU + gridV) % 2 === 0 ? '#d6c8aa' : '#cbb99a';
    }

    const r = hash2D(sx, sy, isPlaza ? 202 : 101);
    if (r > 0.80) return '#cbb99a';
    if (r < 0.18) return '#b3a58c';
    return '#c2b69d';
  });
}

function buildCurbOverlayTile(edge, metrics) {
  const { tileW, tileH, scale } = metrics;
  const band = scale >= 2 ? 2 : 1;

  return paintDiamond(tileW, tileH, (x, y, span) => {
    const { u, v } = toIsoUV(x, y, tileW, tileH);
    const isLight = (Math.floor(x / scale) + Math.floor(y / scale)) % 2 === 0;
    if (edge === 'n' && v < 0.11) {
      if (v < 0.045) return '#6f6657';
      return isLight ? '#d8ccb2' : '#bfb297';
    }
    if (edge === 's' && v > 0.89) {
      if (v > 0.955) return '#61594b';
      return isLight ? '#b3a58c' : '#968872';
    }
    if (edge === 'w' && u < 0.11) {
      if (u < 0.045) return '#6f6657';
      return isLight ? '#d8ccb2' : '#bfb297';
    }
    if (edge === 'e' && u > 0.89) {
      if (u > 0.955) return '#61594b';
      return isLight ? '#b3a58c' : '#968872';
    }
    if (band < 0 && x === span.left) return null;
    return null;
  });
}

function buildParkGrassApron(metrics) {
  const { tileW, tileH, scale } = metrics;
  return paintDiamond(tileW, tileH, (x, y) => {
    const sx = Math.floor(x / scale);
    const sy = Math.floor(y / scale);
    const { u, v } = toIsoUV(x, y, tileW, tileH);
    const r = hash2D(sx, sy, 333);

    // Stone border trim around the outer 8% so grass blends cleanly onto plazas/roads
    if (u < 0.07 || u > 0.93 || v < 0.07 || v > 0.93) {
      return (sx + sy) % 2 === 0 ? '#9d927b' : '#857b66';
    }
    if (u < 0.12 || u > 0.88 || v < 0.12 || v > 0.88) {
      return '#5f7d47';
    }
    if (r > 0.85) return '#859c5b';
    if (r < 0.18) return '#63894f';
    return (sx + sy) % 2 === 0 ? '#748d52' : '#6c844c';
  });
}

function isInRoadZone(u, v, conn, minT, maxT) {
  const inCenter = u >= minT && u <= maxT && v >= minT && v <= maxT;
  const inN = conn.n && u >= minT && u <= maxT && v <= maxT;
  const inS = conn.s && u >= minT && u <= maxT && v >= minT;
  const inW = conn.w && v >= minT && v <= maxT && u <= maxT;
  const inE = conn.e && v >= minT && v <= maxT && u >= minT;
  return inCenter || inN || inS || inW || inE;
}

function isInEndCapApron(u, v, conn) {
  if (!conn.endCap) return false;
  // Rounded cul-de-sac / border cap within [0.16..0.84]
  const du = u - 0.5;
  const dv = v - 0.5;
  return du * du + dv * dv <= 0.115;
}

function buildRoadTile(variant, metrics) {
  const { tileW, tileH, scale } = metrics;
  const conn = ROAD_CONNECTIONS[variant];
  const armCount =
    (conn.n ? 1 : 0) + (conn.s ? 1 : 0) + (conn.e ? 1 : 0) + (conn.w ? 1 : 0);
  const isJunction = armCount >= 3;
  const isEndCap = Boolean(conn.endCap);

  return paintDiamond(tileW, tileH, (x, y) => {
    const sx = Math.floor(x / scale);
    const sy = Math.floor(y / scale);
    const { u, v } = toIsoUV(x, y, tileW, tileH);

    const inRoad = isInRoadZone(u, v, conn, 0.22, 0.78) || (isEndCap && isInEndCapApron(u, v, conn));
    const inCurb =
      !inRoad &&
      (isInRoadZone(u, v, conn, 0.15, 0.85) ||
        (isEndCap && (u - 0.5) * (u - 0.5) + (v - 0.5) * (v - 0.5) <= 0.16));

    if (inRoad) {
      // Muted warm-gray zebra crosswalks at 3-way & 4-way intersections
      if (isJunction) {
        if (conn.n && v > 0.06 && v < 0.16 && u > 0.28 && u < 0.72 && Math.floor(u * 14) % 2 === 0) {
          return '#a8aeb3';
        }
        if (conn.s && v > 0.84 && v < 0.94 && u > 0.28 && u < 0.72 && Math.floor(u * 14) % 2 === 0) {
          return '#a8aeb3';
        }
        if (conn.w && u > 0.06 && u < 0.16 && v > 0.28 && v < 0.72 && Math.floor(v * 14) % 2 === 0) {
          return '#a8aeb3';
        }
        if (conn.e && u > 0.84 && u < 0.94 && v > 0.28 && v < 0.72 && Math.floor(v * 14) % 2 === 0) {
          return '#a8aeb3';
        }
      }

      // Soft warm-gray lane centerlines (replaces harsh pure-white dots)
      const onCenterU = Math.abs(u - 0.5) < 0.036;
      const onCenterV = Math.abs(v - 0.5) < 0.036;
      const dashU = Math.floor(u * 8) % 2 === 0;
      const dashV = Math.floor(v * 8) % 2 === 0;

      if (
        (conn.n && onCenterU && v >= 0.08 && v <= (isEndCap ? 0.42 : 0.48) && dashV) ||
        (conn.s && onCenterU && v >= (isEndCap ? 0.58 : 0.52) && v <= 0.92 && dashV) ||
        (conn.w && onCenterV && u >= 0.08 && u <= (isEndCap ? 0.42 : 0.48) && dashU) ||
        (conn.e && onCenterV && u >= (isEndCap ? 0.58 : 0.52) && u <= 0.92 && dashU)
      ) {
        return '#989ea5';
      }

      // Tiny storm-drain grates tucked near road curbs on straight/end segments
      if (
        !isJunction &&
        ((u > 0.23 && u < 0.29 && v > 0.36 && v < 0.46) ||
          (v > 0.71 && v < 0.77 && u > 0.54 && u < 0.64))
      ) {
        if ((conn.n && conn.s && u < 0.3) || (conn.e && conn.w && v > 0.7)) {
          return (sx + sy) % 2 === 0 ? '#2b3138' : '#646c75';
        }
      }

      const r = hash2D(sx, sy, 404);
      if (r > 0.86) return '#565f69';
      if (r < 0.14) return '#424a52';
      return '#4b535c';
    }

    if (inCurb) {
      return (sx + sy) % 2 === 0 ? '#a89f8b' : '#857d6b';
    }

    // Sidewalk apron around the road
    const r = hash2D(sx, sy, 505);
    if ((Math.floor(u * 6) + Math.floor(v * 6)) % 2 === 0 && r > 0.65) {
      return '#c8b89b';
    }
    return '#bdb095';
  });
}

function paintWaterPixel(x, y, sx, sy, frame) {
  // 2-frame shimmering canal ripples (strictly water, zero living creatures)
  const wave = ((sx + sy * 2 + frame * 3) % 9 === 0) && hash2D(sx, sy, 700 + frame) > 0.55;
  const highlight = ((sx - sy + frame * 2) % 13 === 0) && hash2D(sx, sy, 800 + frame) > 0.72;
  if (highlight) return '#93c5d6';
  if (wave) return '#6da8c0';
  return (sx + sy) % 2 === 0 ? '#3b738f' : '#336781';
}

function buildWaterTile(frame, mask, metrics) {
  const { tileW, tileH, scale } = metrics;
  const hasN = Boolean(mask & 1);
  const hasS = Boolean(mask & 2);
  const hasE = Boolean(mask & 4);
  const hasW = Boolean(mask & 8);

  return paintDiamond(tileW, tileH, (x, y) => {
    const sx = Math.floor(x / scale);
    const sy = Math.floor(y / scale);
    const { u, v } = toIsoUV(x, y, tileW, tileH);
    const checker = (sx + sy) % 2 === 0;
    const brickJoint = (sx + sy * 2) % 4 === 0;

    // Upper land-bordering embankments: outer stone coping + recessed vertical bank
    if (!hasN && v < 0.14) {
      if (v < 0.07) return brickJoint ? '#786f5e' : checker ? '#a89c84' : '#8f8675';
      return checker ? '#5e4b3a' : '#4a3c2e';
    }
    if (!hasW && u < 0.14) {
      if (u < 0.07) return brickJoint ? '#786f5e' : checker ? '#a89c84' : '#8f8675';
      return checker ? '#5e4b3a' : '#4a3c2e';
    }
    // Lower land-bordering embankments: crisp stone/brick coping lip
    if (!hasS && v > 0.89) {
      return brickJoint ? '#6f6554' : checker ? '#94866f' : '#786f5e';
    }
    if (!hasE && u > 0.89) {
      return brickJoint ? '#6f6554' : checker ? '#94866f' : '#786f5e';
    }

    // Shared corner coping polish where two non-water sides meet inside water
    if (!hasN && !hasW && u < 0.18 && v < 0.18) {
      return '#6d5c48';
    }

    return paintWaterPixel(x, y, sx, sy, frame);
  });
}

function paintSeaPixel(x, y, sx, sy, isNight = false) {
  // Static muted coastal slate-teal palette sampled from nat_lighthouse_pier & nat_mangrove_cluster
  // (frame 0 = Day coastal slate-teal, frame 1 = Night coastal slate-teal; zero time-based animation)
  const swell = ((sx * 2 + sy) % 11 === 0) && hash2D(sx, sy, 910) > 0.48;
  const crest = ((sx - sy * 2) % 17 === 0) && hash2D(sx, sy, 950) > 0.72;
  const r = hash2D(sx, sy, 990);
  const checker = (sx + sy) % 2 === 0;

  if (isNight) {
    if (crest) return '#355c6e';
    if (swell) return '#2c5063';
    if (r > 0.80) return '#294c5e';
    if (r < 0.18) return '#203c4e';
    return checker ? '#244557' : '#224052';
  }

  if (crest) return '#5c8892';
  if (swell) return '#4f7d87';
  if (r > 0.78) return '#4a7582';
  if (r < 0.20) return '#3f6472';
  return checker ? '#46707c' : '#426875';
}

function buildSeaTile(frame, mask, metrics) {
  const { tileW, tileH, scale } = metrics;
  const isNight = (frame & 1) === 1;
  const hasN = Boolean(mask & 1);
  const hasS = Boolean(mask & 2);
  const hasE = Boolean(mask & 4);
  const hasW = Boolean(mask & 8);

  return paintDiamond(tileW, tileH, (x, y) => {
    const sx = Math.floor(x / scale);
    const sy = Math.floor(y / scale);
    const { u, v } = toIsoUV(x, y, tileW, tileH);
    const checker = (sx + sy) % 2 === 0;
    const foamGrain = Math.sin((sx + sy * 0.7) * 0.62) > -0.1;

    // Distance to nearest land-bordering edge (0..0.5)
    let landDist = 1;
    if (!hasN) landDist = Math.min(landDist, v);
    if (!hasS) landDist = Math.min(landDist, 1 - v);
    if (!hasW) landDist = Math.min(landDist, u);
    if (!hasE) landDist = Math.min(landDist, 1 - u);

    if (landDist < 0.055) {
      // Muted wet-sand coastal rim
      if (isNight) return checker ? '#5c5648' : '#4e493d';
      return checker ? '#aea07f' : '#9a8c6c';
    }
    if (landDist < 0.125) {
      // Static soft muted seafoam / wet-sand blend (never flashes or animates)
      if (landDist < 0.095 && foamGrain) {
        if (isNight) return checker ? '#5d7b84' : '#4e6c76';
        return checker ? '#9cb8ba' : '#85a4a9';
      }
      if (foamGrain && hash2D(sx, sy, 1020) > 0.42) {
        return isNight ? '#4b6973' : '#7e9fa5';
      }
      return isNight ? '#2f5565' : '#53808a';
    }
    if (landDist < 0.21) {
      // Shallow muted coastal shelf blending seamlessly into coastal slate-teal
      if (hash2D(sx, sy, 1040) > 0.80) {
        return isNight ? '#3c6373' : '#65919a';
      }
      if (isNight) return checker ? '#2a4e5f' : '#264758';
      return checker ? '#4d7984' : '#48737e';
    }

    return paintSeaPixel(x, y, sx, sy, isNight);
  });
}

function buildBridgeTile(axis, frame, metrics, isSea = false) {
  const { tileW, tileH, scale } = metrics;
  const useNS = axis === 'ns' || axis === 'cross';
  const useEW = axis === 'ew' || axis === 'cross';

  return paintDiamond(tileW, tileH, (x, y) => {
    const sx = Math.floor(x / scale);
    const sy = Math.floor(y / scale);
    const { u, v } = toIsoUV(x, y, tileW, tileH);
    const checker = (sx + sy) % 2 === 0;

    // Continuous concrete/stone carriageway spanning bank-to-bank (0.00..1.00 along bridge axis)
    const inNSCarriage = useNS && u >= 0.21 && u <= 0.79;
    const inEWCarriage = useEW && v >= 0.21 && v <= 0.79;
    const inCarriage = inNSCarriage || inEWCarriage;

    // Inner raised concrete wheel-guard curb strips
    const inNSCurb =
      useNS && !inEWCarriage && ((u >= 0.175 && u < 0.21) || (u > 0.79 && u <= 0.825));
    const inEWCurb =
      useEW && !inNSCarriage && ((v >= 0.175 && v < 0.21) || (v > 0.79 && v <= 0.825));

    // Neat dressed-stone side parapets with end & mid-span bollard piers
    const inNSParapet =
      useNS && !inEWCarriage && !inEWCurb && ((u >= 0.105 && u < 0.175) || (u > 0.825 && u <= 0.895));
    const inEWParapet =
      useEW && !inNSCarriage && !inNSCurb && ((v >= 0.105 && v < 0.175) || (v > 0.825 && v <= 0.895));

    if (inCarriage) {
      // Bank abutment stone threshold sills at shore entries so deck locks onto both banks
      const nsBankSill = useNS && !inEWCarriage && (v < 0.065 || v > 0.935);
      const ewBankSill = useEW && !inNSCarriage && (u < 0.065 || u > 0.935);
      if (nsBankSill || ewBankSill) {
        return checker ? '#9e937e' : '#857b68';
      }

      // Clean inset 2-segment center lane dashes strictly inside the bridge deck (never over raw water)
      if (axis !== 'cross') {
        const nsDash =
          useNS &&
          Math.abs(u - 0.5) < 0.032 &&
          ((v >= 0.18 && v <= 0.41) || (v >= 0.59 && v <= 0.82));
        const ewDash =
          useEW &&
          Math.abs(v - 0.5) < 0.032 &&
          ((u >= 0.18 && u <= 0.41) || (u >= 0.59 && u <= 0.82));
        if (nsDash || ewDash) {
          return '#b4bac0';
        }
      }

      // Subtle transverse concrete deck slab expansion joints
      const jointNS =
        useNS && !inEWCarriage && ((v >= 0.32 && v < 0.345) || (v >= 0.655 && v < 0.68));
      const jointEW =
        useEW && !inNSCarriage && ((u >= 0.32 && u < 0.345) || (u >= 0.655 && u < 0.68));
      if (jointNS || jointEW) return '#424952';

      const r = hash2D(sx, sy, 612);
      if (r > 0.84) return '#626a74';
      if (r < 0.16) return '#4c535c';
      return '#565e68';
    }

    if (inNSCurb || inEWCurb) {
      return checker ? '#b8ad96' : '#9c917c';
    }

    if (inNSParapet || inEWParapet) {
      const along = inNSParapet ? v : u;
      const across = inNSParapet ? u : v;
      const isPillar =
        along < 0.13 || along > 0.87 || (along >= 0.45 && along <= 0.55);
      const isOuterEdge = across < 0.13 || across > 0.87;
      if (isOuterEdge) {
        return checker ? '#7f7462' : '#695f4f';
      }
      if (isPillar) {
        return checker ? '#efe4ca' : '#d8ccb0';
      }
      return checker ? '#d6c9ae' : '#bfb297';
    }

    // Cast stone-arch girder shadow on the canal/sea water directly beneath the bridge parapets
    const nearNS = useNS && ((u >= 0.055 && u < 0.105) || (u > 0.895 && u <= 0.945));
    const nearEW = useEW && ((v >= 0.055 && v < 0.105) || (v > 0.895 && v <= 0.945));
    if (nearNS || nearEW) {
      if (isSea) {
        return (frame & 1) === 1
          ? (checker ? '#182f3c' : '#142733')
          : (checker ? '#2f4e59' : '#29454f');
      }
      return checker ? '#214559' : '#1b3a4b';
    }

    return isSea ? paintSeaPixel(x, y, sx, sy, (frame & 1) === 1) : paintWaterPixel(x, y, sx, sy, frame);
  });
}

function buildHorizonRimTile(isNight, metrics) {
  const { tileW, tileH, scale } = metrics;
  return paintDiamond(tileW, tileH, (x, y) => {
    const sx = Math.floor(x / scale);
    const sy = Math.floor(y / scale);
    const checker = (sx + sy) & 1;
    const r = hash2D(sx, sy, isNight ? 912 : 911);
    if (isNight) {
      if (r > 0.88) return '#1a2739';
      return checker ? '#141f2d' : '#101926';
    }
    if (r > 0.88) return '#566b4c';
    return checker ? '#4c5e43' : '#43533b';
  });
}

function buildParcelPadTile(kind, metrics) {
  const { tileW, tileH, scale } = metrics;
  const isUrban = kind === 'urban';
  return paintDiamond(tileW, tileH, (x, y) => {
    const sx = Math.floor(x / scale);
    const sy = Math.floor(y / scale);
    const { u, v } = toIsoUV(x, y, tileW, tileH);
    if (u < 0.04 || u > 0.96 || v < 0.04 || v > 0.96) return null;

    const onBorder = u < 0.09 || u > 0.91 || v < 0.09 || v > 0.91;
    const isCorner = (u < 0.14 || u > 0.86) && (v < 0.14 || v > 0.86);

    if (isUrban) {
      if (onBorder) return isCorner ? '#a89d88' : '#8f8574';
      return (sx + sy) % 2 === 0 ? 'rgba(176, 165, 144, 0.35)' : 'rgba(166, 155, 134, 0.28)';
    }
    if (onBorder) return '#6c7f4d';
    return (sx + sy) % 2 === 0 ? 'rgba(148, 134, 102, 0.28)' : 'rgba(134, 126, 94, 0.20)';
  });
}

function buildEmptyRentLotTile(metrics) {
  const { tileW, tileH, scale } = metrics;
  const canvas = paintDiamond(tileW, tileH, (x, y) => {
    const sx = Math.floor(x / scale);
    const sy = Math.floor(y / scale);
    const { u, v } = toIsoUV(x, y, tileW, tileH);
    const checker = (sx + sy) % 2 === 0;
    const r = hash2D(sx, sy, 747);

    // Outer trimmed grass apron blending cleanly with roads & neighbors
    if (u < 0.08 || u > 0.92 || v < 0.08 || v > 0.92) {
      return checker ? '#6f854d' : '#657a45';
    }
    // Dressed stone/brick lot boundary curb with corner stones
    const onCurb = u < 0.145 || u > 0.855 || v < 0.145 || v > 0.855;
    if (onCurb) {
      const isCorner = (u < 0.20 || u > 0.80) && (v < 0.20 || v > 0.80);
      if (isCorner) return checker ? '#d8c9ab' : '#bca989';
      return checker ? '#b8a88d' : '#96876f';
    }
    // Prepared compacted sandstone/earth pad inside the curb
    if ((Math.floor(u * 6) + Math.floor(v * 6)) % 2 === 0 && r > 0.72) {
      return '#c4b393';
    }
    if (r < 0.16) return '#a79678';
    return checker ? '#b7a688' : '#afa082';
  });

  // Subtle wooden/stone lot marker post on the front-left corner (strictly geometric, zero tasweer)
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const mx = Math.round((0.26 - 0.68) * (tileW / 2) + tileW / 2);
  const my = Math.round((0.26 + 0.68) * (tileH / 2));
  // Stone plinth shadow + base
  ctx.fillStyle = 'rgba(20, 24, 22, 0.35)';
  ctx.fillRect(mx - scale, my, 4 * scale, scale);
  ctx.fillStyle = '#8e8372';
  ctx.fillRect(mx - scale, my - scale, 3 * scale, 2 * scale);
  // Wooden stake + small cream/emerald notice plaque
  ctx.fillStyle = '#6b492b';
  ctx.fillRect(mx, my - 6 * scale, scale, 5 * scale);
  ctx.fillStyle = '#ebdcb9';
  ctx.fillRect(mx - 2 * scale, my - 6 * scale, 4 * scale, 3 * scale);
  ctx.fillStyle = '#1d6b4f';
  ctx.fillRect(mx - scale, my - 5 * scale, 2 * scale, scale);

  return canvas;
}

function buildOverlayTile(fillColor, borderColor, dashed, metrics) {
  const { tileW, tileH, scale } = metrics;
  return paintDiamond(tileW, tileH, (x, y, span) => {
    const border = isBorderPixel(x, y, span, tileW, tileH, scale);
    if (border) {
      const sx = Math.floor(x / scale);
      const sy = Math.floor(y / scale);
      if (dashed && ((sx + sy) % 4 >= 2)) return null;
      return borderColor;
    }
    return fillColor;
  });
}

function buildLeasableOverlay(metrics) {
  const { tileW, tileH, scale } = metrics;
  const cx = tileW >> 1;
  const cy = (tileH >> 1) - 1;
  const dotR = 2 * scale;

  return paintDiamond(tileW, tileH, (x, y, span) => {
    if (isBorderPixel(x, y, span, tileW, tileH, scale)) return '#42e0f5';
    if (Math.abs(x - cx) <= dotR && Math.abs(y - cy) <= dotR) return '#9cf4ff';
    return 'rgba(66, 224, 245, 0.16)';
  });
}

export function generateProceduralTiles(mode = activeTileMode) {
  const norm = normalizeMode(mode);
  if (generatedFlags[norm]) return tileCaches[norm];

  const metrics = getResolutionTileMetrics(norm);
  const cache = tileCaches[norm];

  cache.set('empty_land_0', buildEmptyLandTile(0, metrics));
  cache.set('empty_land_1', buildEmptyLandTile(1, metrics));
  cache.set('empty_land_2', buildEmptyLandTile(2, metrics));
  cache.set('sidewalk', buildSidewalkTile(false, metrics));
  cache.set('plaza', buildSidewalkTile(true, metrics));
  cache.set('park_grass_apron', buildParkGrassApron(metrics));
  cache.set('parcel_pad_urban', buildParcelPadTile('urban', metrics));
  cache.set('parcel_pad_residential', buildParcelPadTile('residential', metrics));
  cache.set('empty_rent_lot', buildEmptyRentLotTile(metrics));
  cache.set('horizon_rim_day', buildHorizonRimTile(false, metrics));
  cache.set('horizon_rim_night', buildHorizonRimTile(true, metrics));

  cache.set('curb_n', buildCurbOverlayTile('n', metrics));
  cache.set('curb_s', buildCurbOverlayTile('s', metrics));
  cache.set('curb_e', buildCurbOverlayTile('e', metrics));
  cache.set('curb_w', buildCurbOverlayTile('w', metrics));

  for (const variant of ROAD_VARIANTS) {
    cache.set(variant, buildRoadTile(variant, metrics));
  }

  for (let frame = 0; frame <= 1; frame++) {
    for (let mask = 0; mask < 16; mask++) {
      cache.set(`water_${frame}_${mask}`, buildWaterTile(frame, mask, metrics));
      cache.set(`sea_${frame}_${mask}`, buildSeaTile(frame, mask, metrics));
    }
    cache.set(`water_${frame}`, cache.get(`water_${frame}_0`));
    cache.set(`sea_${frame}`, cache.get(`sea_${frame}_15`));
    cache.set(`bridge_ns_${frame}`, buildBridgeTile('ns', frame, metrics, false));
    cache.set(`bridge_ew_${frame}`, buildBridgeTile('ew', frame, metrics, false));
    cache.set(`bridge_cross_${frame}`, buildBridgeTile('cross', frame, metrics, false));
    cache.set(`sea_bridge_ns_${frame}`, buildBridgeTile('ns', frame, metrics, true));
    cache.set(`sea_bridge_ew_${frame}`, buildBridgeTile('ew', frame, metrics, true));
    cache.set(`sea_bridge_cross_${frame}`, buildBridgeTile('cross', frame, metrics, true));
  }

  cache.set('overlay_valid', buildOverlayTile('rgba(56, 214, 122, 0.30)', '#4df092', false, metrics));
  cache.set('overlay_invalid', buildOverlayTile('rgba(224, 72, 72, 0.34)', '#ff6b6b', false, metrics));
  cache.set('overlay_waqf_slot', buildOverlayTile('rgba(244, 197, 83, 0.22)', '#f4c553', true, metrics));
  cache.set('overlay_leasable', buildLeasableOverlay(metrics));
  cache.set('overlay_hover', buildOverlayTile('rgba(248, 242, 226, 0.14)', '#f8f2e2', false, metrics));
  cache.set('overlay_selected', buildOverlayTile('rgba(244, 197, 83, 0.18)', '#ffd86b', false, metrics));
  cache.set('overlay_coverage', buildOverlayTile('rgba(56, 214, 122, 0.16)', 'rgba(77, 240, 146, 0.72)', false, metrics));
  cache.set('overlay_walking_reach', buildOverlayTile('rgba(64, 218, 168, 0.11)', 'rgba(116, 242, 198, 0.58)', true, metrics));
  cache.set('overlay_noise', buildOverlayTile('rgba(235, 134, 52, 0.18)', 'rgba(255, 159, 67, 0.85)', false, metrics));

  generatedFlags[norm] = true;
  return cache;
}

export function getTileCanvas(key, mode = activeTileMode) {
  const norm = normalizeMode(mode);
  if (!generatedFlags[norm]) {
    generateProceduralTiles(norm);
  }
  return tileCaches[norm].get(key) || null;
}

export function listGeneratedTileKeys(mode = activeTileMode) {
  const norm = normalizeMode(mode);
  if (!generatedFlags[norm]) {
    generateProceduralTiles(norm);
  }
  return Array.from(tileCaches[norm].keys());
}
