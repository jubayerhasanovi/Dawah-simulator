/**
 * Dual-resolution Sprite Manifest & PNG Strip Preloader for Islamic Community & Dawah Tycoon v2.3.0.
 * Supports v2.3.0 sprites_manifest.json (71 sprites: 59 4-frame + 12 2-frame) with lazy-loaded & cached
 * 'hd' (2x Crisp HD, 128x64 base) and 'retro' (1x Classic, 64x32 base) strips.
 */

import {
  ALL_SPRITE_KEYS,
  ASSETS_BASE_PATH,
  BUSY_MODES,
  DEFAULT_BUSY_MODE_BY_KEY,
  DEFAULT_RESOLUTION_MODE,
  FRAME_INDEX,
  FRAME_STATES,
  FRAME_STATES_2,
  RESOLUTION_MODES,
  RESOLUTION_SPECS,
  SPRITE_ALLOWED_SURFACES,
  SPRITE_MANIFEST_URL,
} from './config.js';

const VALID_BUSY_MODES = new Set(Object.values(BUSY_MODES));
const ALLOWED_SPRITE_KEY_SET = new Set(ALL_SPRITE_KEYS);

let manifestCache = null;
let manifestLoadPromise = null;
let activeResolutionMode = DEFAULT_RESOLUTION_MODE;

const imageCaches = {
  [RESOLUTION_MODES.HD]: new Map(),
  [RESOLUTION_MODES.RETRO]: new Map(),
};
const loadedResolutions = {
  [RESOLUTION_MODES.HD]: false,
  [RESOLUTION_MODES.RETRO]: false,
};
const loadPromises = {
  [RESOLUTION_MODES.HD]: null,
  [RESOLUTION_MODES.RETRO]: null,
};
const dimensionMismatchesByMode = {
  [RESOLUTION_MODES.HD]: [],
  [RESOLUTION_MODES.RETRO]: [],
};

export function normalizeResolutionMode(mode) {
  return mode === RESOLUTION_MODES.RETRO ? RESOLUTION_MODES.RETRO : RESOLUTION_MODES.HD;
}

async function loadImage(src) {
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.decoding = 'async';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Failed to load sprite image: ${src}`));
    el.src = src;
  });
  if (typeof img.decode === 'function') {
    try {
      await img.decode();
    } catch {
      // Image already loaded via onload; safe to proceed if dimensions are valid
    }
  }
  if (!img.complete || !(img.naturalWidth > 0) || !(img.naturalHeight > 0)) {
    throw new Error(`Decoded sprite image has invalid 0x0 dimensions: ${src}`);
  }
  return img;
}

function validateManifestStructure(manifest) {
  if (!manifest || typeof manifest !== 'object') {
    throw new Error('Invalid sprites_manifest.json: expected object');
  }
  if (!manifest.resolutions || !manifest.resolutions.hd || !manifest.resolutions.retro) {
    throw new Error('Invalid sprites_manifest.json: missing resolutions.hd or resolutions.retro');
  }
  if (!manifest.sprites || typeof manifest.sprites !== 'object') {
    throw new Error('Invalid sprites_manifest.json: missing sprites object');
  }

  for (const key of Object.keys(manifest.sprites)) {
    if (!ALLOWED_SPRITE_KEY_SET.has(key)) {
      throw new Error(`Unexpected sprite key outside 71-sprite catalog: ${key}`);
    }
  }

  for (const key of ALL_SPRITE_KEYS) {
    const meta = manifest.sprites[key];
    if (!meta) {
      throw new Error(`Missing required sprite key in manifest: ${key}`);
    }
    if (meta.frames !== 4 && meta.frames !== 2) {
      throw new Error(`Sprite "${key}" expected 4 or 2 frames, got ${meta.frames}`);
    }
    if (meta.anchor !== 'bottom-center') {
      throw new Error(`Sprite "${key}" expected anchor "bottom-center", got "${meta.anchor}"`);
    }
    const expectedStates = meta.frames === 2 ? FRAME_STATES_2 : FRAME_STATES;
    if (!Array.isArray(meta.frameStates) || meta.frameStates.length !== expectedStates.length) {
      throw new Error(`Sprite "${key}" has invalid frameStates`);
    }
    for (let i = 0; i < expectedStates.length; i++) {
      if (meta.frameStates[i] !== expectedStates[i]) {
        throw new Error(
          `Sprite "${key}" frameStates[${i}] expected "${expectedStates[i]}", got "${meta.frameStates[i]}"`
        );
      }
    }
    if (typeof meta.groundFlush !== 'boolean') {
      throw new Error(`Sprite "${key}" missing boolean groundFlush flag`);
    }
    if (meta.busyMode && !VALID_BUSY_MODES.has(meta.busyMode)) {
      throw new Error(`Sprite "${key}" has invalid busyMode "${meta.busyMode}"`);
    }
    for (const resKey of [RESOLUTION_MODES.HD, RESOLUTION_MODES.RETRO]) {
      const dim = meta[resKey];
      if (
        !dim ||
        !Number.isFinite(dim.frameWidth) ||
        !Number.isFinite(dim.frameHeight) ||
        !Number.isFinite(dim.stripWidth) ||
        !Number.isFinite(dim.stripHeight)
      ) {
        throw new Error(`Sprite "${key}" missing valid "${resKey}" dimensions`);
      }
    }
  }
}

export function setManifestData(manifest) {
  validateManifestStructure(manifest);
  manifestCache = manifest;
  return manifestCache;
}

export async function loadManifest() {
  if (manifestCache) return manifestCache;
  if (manifestLoadPromise) return manifestLoadPromise;

  manifestLoadPromise = (async () => {
    const response = await fetch(SPRITE_MANIFEST_URL, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`Failed to fetch manifest (${response.status}): ${SPRITE_MANIFEST_URL}`);
    }
    const manifest = await response.json();
    return setManifestData(manifest);
  })();

  try {
    return await manifestLoadPromise;
  } catch (err) {
    manifestLoadPromise = null;
    throw err;
  }
}

export function getResolutionSpec(mode = activeResolutionMode) {
  const norm = normalizeResolutionMode(mode);
  return manifestCache?.resolutions?.[norm] || RESOLUTION_SPECS[norm];
}

export function getActiveResolutionMode() {
  return activeResolutionMode;
}

export async function loadResolutionAssets(mode = DEFAULT_RESOLUTION_MODE, onProgress = null) {
  const norm = normalizeResolutionMode(mode);
  const total = ALL_SPRITE_KEYS.length;
  const emit = (loaded, currentKey) => {
    if (typeof onProgress === 'function') {
      const percent = total > 0 ? Math.round((loaded / total) * 100) : 100;
      onProgress({ loaded, total, percent, currentKey, mode: norm });
    }
  };

  if (loadedResolutions[norm]) {
    emit(total, null);
    return { mode: norm, manifest: manifestCache, images: imageCaches[norm] };
  }

  if (loadPromises[norm]) {
    return loadPromises[norm];
  }

  loadPromises[norm] = (async () => {
    emit(0, null);
    const manifest = await loadManifest();
    const resSpec = manifest.resolutions[norm] || RESOLUTION_SPECS[norm];
    const dir = resSpec.dir;
    const cache = imageCaches[norm];
    const mismatches = dimensionMismatchesByMode[norm];
    mismatches.length = 0;

    let loaded = 0;
    await Promise.all(
      ALL_SPRITE_KEYS.map(async (key) => {
        const meta = manifest.sprites[key];
        const dim = meta[norm];
        const src = `${ASSETS_BASE_PATH}${dir}/${meta.file}`;
        const img = await loadImage(src);

        if (img.naturalWidth !== dim.stripWidth || img.naturalHeight !== dim.stripHeight) {
          mismatches.push({
            key,
            mode: norm,
            expected: `${dim.stripWidth}x${dim.stripHeight}`,
            actual: `${img.naturalWidth}x${img.naturalHeight}`,
          });
        }

        cache.set(key, img);
        loaded += 1;
        emit(loaded, key);
      })
    );

    if (mismatches.length > 0) {
      const detail = mismatches
        .map((m) => `${m.key}[${m.mode}] (${m.actual} != ${m.expected})`)
        .join(', ');
      throw new Error(`Sprite strip dimension mismatch: ${detail}`);
    }

    loadedResolutions[norm] = true;
    emit(total, null);
    return { mode: norm, manifest: manifestCache, images: cache };
  })();

  try {
    return await loadPromises[norm];
  } catch (err) {
    loadPromises[norm] = null;
    throw err;
  }
}

/**
 * Preload sprites_manifest.json and all 71 PNG strips for the active resolution mode.
 * Safe to call multiple times; concurrent callers share the same promise.
 */
export async function loadAllAssets(onProgress, mode = activeResolutionMode) {
  const norm = normalizeResolutionMode(mode);
  activeResolutionMode = norm;
  return loadResolutionAssets(norm, onProgress);
}

/**
 * Lazy-load & switch active sprite resolution ('hd' | 'retro') without page reload.
 */
export async function setActiveResolutionMode(mode, onProgress = null) {
  const norm = normalizeResolutionMode(mode);
  const result = await loadResolutionAssets(norm, onProgress);
  activeResolutionMode = norm;
  return result;
}

export function isAssetsLoaded(mode = activeResolutionMode) {
  const norm = normalizeResolutionMode(mode);
  return Boolean(manifestCache && loadedResolutions[norm]);
}

export function getManifest() {
  return manifestCache;
}

export function getSpriteMeta(spriteKey) {
  const meta = manifestCache?.sprites?.[spriteKey];
  if (!meta) {
    throw new Error(`Unknown or unloaded sprite key: "${spriteKey}"`);
  }
  return meta;
}

export function isSpriteGroundFlush(spriteKey) {
  const meta = manifestCache?.sprites?.[spriteKey];
  return Boolean(meta?.groundFlush);
}

export function getSpriteFrameCount(spriteKey) {
  const meta = manifestCache?.sprites?.[spriteKey];
  return meta?.frames === 2 ? 2 : 4;
}

export function getDayFrameIndex(spriteKey) {
  return getSpriteFrameCount(spriteKey) === 2 ? 0 : FRAME_INDEX.DAY;
}

export function getSpriteAllowedSurfaces(spriteKey) {
  const meta = manifestCache?.sprites?.[spriteKey];
  if (Array.isArray(meta?.allowedSurfaces)) return meta.allowedSurfaces;
  return SPRITE_ALLOWED_SURFACES[spriteKey] || null;
}

export function getSpriteBusyMode(spriteKey) {
  const meta = manifestCache?.sprites?.[spriteKey];
  if (meta && VALID_BUSY_MODES.has(meta.busyMode)) {
    return meta.busyMode;
  }
  return DEFAULT_BUSY_MODE_BY_KEY[spriteKey] || BUSY_MODES.NEVER;
}

export function getSpriteImage(spriteKey, mode = activeResolutionMode) {
  const norm = normalizeResolutionMode(mode);
  const img = imageCaches[norm].get(spriteKey);
  if (!img) {
    throw new Error(`Sprite image not loaded for key "${spriteKey}" in mode "${norm}"`);
  }
  return img;
}

/**
 * Resolve exact source rectangle and metadata for Canvas drawImage slicing
 * using the active resolution's frameWidth and frameHeight.
 * Supports both 4-frame strips ([construction, day, night, busy]) and
 * 2-frame strips ([day, night]).
 */
export function getSpriteFrameRect(spriteKey, frameIndex = 'day', mode = activeResolutionMode) {
  const norm = normalizeResolutionMode(mode);
  const meta = getSpriteMeta(spriteKey);
  const dim = meta[norm];
  const image = getSpriteImage(spriteKey, norm);

  let idx = frameIndex;
  if (typeof frameIndex === 'string') {
    idx = meta.frameStates.indexOf(frameIndex);
    if (idx === -1 && meta.frames === 2) {
      if (frameIndex === 'construction' || frameIndex === 'day') idx = 0;
      else if (frameIndex === 'night' || frameIndex === 'busy') idx = 1;
    }
    if (idx === -1) {
      throw new Error(`Invalid frame state name "${frameIndex}" for "${spriteKey}"`);
    }
  }

  if (!Number.isInteger(idx) || idx < 0 || idx >= meta.frames) {
    throw new Error(`Frame index ${frameIndex} out of range (0..${meta.frames - 1}) for "${spriteKey}"`);
  }

  return {
    image,
    mode: norm,
    sx: idx * dim.frameWidth,
    sy: 0,
    sw: dim.frameWidth,
    sh: dim.frameHeight,
    width: dim.frameWidth,
    height: dim.frameHeight,
    footprint: meta.footprint,
    groundFlush: Boolean(meta.groundFlush),
    busyMode: getSpriteBusyMode(spriteKey),
    anchor: meta.anchor,
    frameIndex: idx,
    state: meta.frameStates[idx],
  };
}

export function parseFootprint(spriteKey) {
  const meta = getSpriteMeta(spriteKey);
  const parts = String(meta.footprint).split('x').map(Number);
  return {
    cols: parts[0] || 1,
    rows: parts[1] || 1,
  };
}

export function verifyManifestIntegrity(mode = activeResolutionMode) {
  const norm = normalizeResolutionMode(mode);
  const actualKeys = manifestCache?.sprites ? Object.keys(manifestCache.sprites) : [];
  const expectedSet = new Set(ALL_SPRITE_KEYS);
  const actualSet = new Set(actualKeys);

  const missingKeys = ALL_SPRITE_KEYS.filter((k) => !actualSet.has(k));
  const extraKeys = actualKeys.filter((k) => !expectedSet.has(k));
  const cache = imageCaches[norm];
  const missingImages = ALL_SPRITE_KEYS.filter((k) => !cache.has(k));
  const mismatches = dimensionMismatchesByMode[norm] || [];

  const valid =
    loadedResolutions[norm] &&
    actualKeys.length === ALL_SPRITE_KEYS.length &&
    missingKeys.length === 0 &&
    extraKeys.length === 0 &&
    missingImages.length === 0 &&
    mismatches.length === 0;

  return {
    valid,
    version: manifestCache?.version || null,
    mode: norm,
    expectedCount: ALL_SPRITE_KEYS.length,
    actualCount: actualKeys.length,
    loadedImagesCount: cache.size,
    missingKeys,
    extraKeys,
    missingImages,
    dimensionMismatches: [...mismatches],
  };
}
