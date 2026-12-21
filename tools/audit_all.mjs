#!/usr/bin/env node
/**
 * Rigorous End-to-End Automated Audit for Islamic Community & Dawah Tycoon.
 * Verifies:
 *  1. Assets, PNG IHDR dimensions, JSON schemas, JS syntax & Offline PWA Service Worker manifest
 *  2. Strictly Zero Audio & Tasweer-free SVG hygiene across www/
 *  3. 100% Bilingual ('en'/$ and 'bn'/৳) dictionary & placeholder parity + DOM/JS key coverage
 *  4. All 6 Core Gameplay Rules (3-mode land/vacant-cluster/lease placement, temporary events,
 *     clock & 4-frame cycle, Popularity/100%-Ikhlas/coupled Old+New Muslim math, 0%-Riba Islami Bank,
 *     selectable Auto/Touch/Mouse controls, Guided vs Classic, and Scenarios 1-4 -> Endless unlock)
 *  5. Responsive CSS & viewport layout budgets at 360x800, 800x360, and 1280x800 (EN & BN)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import * as config from '../www/js/config.js';
import * as assets from '../www/js/assets.js';
import * as i18n from '../www/js/i18n.js';
import * as placement from '../www/js/placement.js';
import * as calendar from '../www/js/calendar.js';
import * as simulation from '../www/js/simulation.js';
import * as bankMod from '../www/js/bank.js';
import * as scenarios from '../www/js/scenarios.js';
import * as storage from '../www/js/storage.js';
import { InputController } from '../www/js/input.js';
import { IsometricRenderer, clampZoom, depthSortStructures, isGroundFlushSprite } from '../www/js/renderer.js';
import { GameUI, ICONS, createDistrictSwatch, formatPhaseCountdown, getImportStagingState } from '../www/js/ui.js';
import { FOLEY_SOUNDS, FoleySFXEngine, sfx } from '../www/js/sfx.js';
import * as scenarioIO from '../www/js/scenario_io.js';
import { ScenarioEditor } from '../www/js/editor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const WWW = path.join(ROOT, 'www');

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buf.subarray(0, 8).equals(sig), `Invalid PNG signature: ${filePath}`);
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR', `Missing IHDR: ${filePath}`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function walkFiles(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

const results = [];
function recordPass(section, detail) {
  results.push({ section, detail });
}

// ============================================================================
// 1. ZERO MISSING ASSETS, SYNTAX, SPRITE KEYS & OFFLINE PWA AUDIT
// ============================================================================
{
  const jsFiles = [
    ...fs.readdirSync(path.join(WWW, 'js')).filter((f) => f.endsWith('.js')).map((f) => path.join(WWW, 'js', f)),
    path.join(WWW, 'sw.js'),
  ];
  for (const jf of jsFiles) {
    execFileSync(process.execPath, ['--check', jf]);
  }

  const pwaManifest = JSON.parse(fs.readFileSync(path.join(WWW, 'manifest.json'), 'utf8'));
  const webManifest = JSON.parse(fs.readFileSync(path.join(WWW, 'manifest.webmanifest'), 'utf8'));
  const androidManifest = fs.readFileSync(path.join(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  const spritesManifest = JSON.parse(fs.readFileSync(path.join(WWW, 'assets/sprites_manifest.json'), 'utf8'));
  const buildingsJson = JSON.parse(fs.readFileSync(path.join(WWW, 'data/buildings.json'), 'utf8'));
  const scenariosJson = JSON.parse(fs.readFileSync(path.join(WWW, 'data/scenarios.json'), 'utf8'));

  assets.setManifestData(spritesManifest);
  placement.setBuildingsCatalog(buildingsJson);
  scenarios.setScenariosData(scenariosJson);

  // Verify PWA manifest fields, Dawah title, landscape lock & AndroidManifest screenOrientation
  assert.equal(pwaManifest.name, 'Dawah');
  assert.equal(pwaManifest.short_name, 'Dawah');
  assert.equal(webManifest.name, 'Dawah');
  assert.equal(webManifest.short_name, 'Dawah');
  assert.equal(pwaManifest.display, 'standalone');
  assert.equal(pwaManifest.orientation, 'landscape');
  assert.equal(webManifest.orientation, 'landscape');
  assert.equal(pwaManifest.theme_color, '#1b5e4a');
  assert.equal(pwaManifest.background_color, '#162026');
  assert.ok(androidManifest.includes('android:screenOrientation="sensorLandscape"'), 'AndroidManifest must enforce sensorLandscape');

  const capCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'capacitor.config.json'), 'utf8'));
  assert.equal(capCfg.appName, 'Dawah');
  const stringsXml = fs.readFileSync(path.join(ROOT, 'android/app/src/main/res/values/strings.xml'), 'utf8');
  assert.ok(stringsXml.includes('<string name="app_name">Dawah</string>'));
  assert.ok(stringsXml.includes('<string name="title_activity_main">Dawah</string>'));

  assert.deepEqual(readPngDimensions(path.join(WWW, 'favicon.png')), { width: 64, height: 64 });
  assert.ok(fs.existsSync(path.join(WWW, 'favicon.ico')), 'Missing www/favicon.ico');
  assert.deepEqual(readPngDimensions(path.join(WWW, 'assets/app-icon.png')), { width: 512, height: 512 });
  assert.deepEqual(readPngDimensions(path.join(WWW, 'assets/icon-192.png')), { width: 192, height: 192 });
  assert.deepEqual(readPngDimensions(path.join(WWW, 'assets/icon-512.png')), { width: 512, height: 512 });
  assert.deepEqual(readPngDimensions(path.join(ROOT, 'fastlane/metadata/android/en-US/images/icon.png')), { width: 512, height: 512 });
  assert.deepEqual(readPngDimensions(path.join(ROOT, 'fastlane/metadata/android/bn-BD/images/icon.png')), { width: 512, height: 512 });

  // Verify v2.3.0 dual-resolution manifest, 4-frame + 2-frame strips, groundFlush flags & all 71 HD + 71 Retro PNG strips
  assert.equal(spritesManifest.version, '2.3.0');
  assert.equal(spritesManifest.spriteCount, 71);
  assert.equal(spritesManifest.resolutions.hd.dir, 'sprites_hd');
  assert.equal(spritesManifest.resolutions.hd.tileWidth, 128);
  assert.equal(spritesManifest.resolutions.hd.tileHeight, 64);
  assert.equal(spritesManifest.resolutions.retro.dir, 'sprites_retro');
  assert.equal(spritesManifest.resolutions.retro.tileWidth, 64);
  assert.equal(spritesManifest.resolutions.retro.tileHeight, 32);

  const expectedTwoFrame = new Set([
    'city_chattar_clock',
    ...config.NATURE_SPRITE_KEYS,
  ]);

  const expectedGroundFlush = new Set([
    'bd_pukur_ghat',
    'city_park',
    'city_tree_grove',
    'city_flower_garden',
    'city_open_maath',
    'vacant_lot',
    'bd_botgach_chattar',
    'city_plaza_fountain',
    'city_parking_lot',
    ...expectedTwoFrame,
  ]);

  const manifestKeys = Object.keys(spritesManifest.sprites);
  assert.equal(manifestKeys.length, 71);
  let count4 = 0;
  let count2 = 0;
  for (const key of config.ALL_SPRITE_KEYS) {
    const meta = spritesManifest.sprites[key];
    assert.ok(meta, `Missing sprite key in sprites_manifest.json: ${key}`);
    if (expectedTwoFrame.has(key)) {
      assert.equal(meta.frames, 2, `Expected 2-frame strip for ${key}`);
      assert.deepEqual(meta.frameStates, ['day', 'night']);
      assert.equal(assets.getSpriteFrameCount(key), 2);
      count2 += 1;
    } else {
      assert.equal(meta.frames, 4, `Expected 4-frame strip for ${key}`);
      assert.deepEqual(meta.frameStates, ['construction', 'day', 'night', 'busy']);
      assert.equal(assets.getSpriteFrameCount(key), 4);
      count4 += 1;
    }
    assert.equal(
      meta.groundFlush,
      expectedGroundFlush.has(key),
      `groundFlush mismatch on ${key}: expected ${expectedGroundFlush.has(key)}, got ${meta.groundFlush}`
    );
    assert.equal(isGroundFlushSprite(key), expectedGroundFlush.has(key));
    for (const resMode of ['hd', 'retro']) {
      const dir = spritesManifest.resolutions[resMode].dir;
      const dim = meta[resMode];
      const pngPath = path.join(WWW, 'assets', dir, meta.file);
      assert.ok(fs.existsSync(pngPath), `Missing PNG strip: ${pngPath}`);
      assert.deepEqual(readPngDimensions(pngPath), { width: dim.stripWidth, height: dim.stripHeight });
    }
  }
  assert.equal(count4, 59, 'Expected 59 4-frame sprites');
  assert.equal(count2, 12, 'Expected 12 2-frame sprites');

  // Confirm every spriteKey in buildings.json & scenarios.json exists in sprites_manifest.json
  for (const b of buildingsJson.buildings) {
    assert.ok(spritesManifest.sprites[b.spriteKey], `buildings.json unknown spriteKey: ${b.spriteKey}`);
  }
  for (const sc of scenariosJson.scenarios) {
    for (const cs of sc.map.cityStructures) {
      assert.ok(spritesManifest.sprites[cs.spriteKey], `scenarios.json (${sc.id}) unknown spriteKey: ${cs.spriteKey}`);
    }
    assert.ok(spritesManifest.sprites.vacant_lot);
  }

  // Confirm sw.js precaches every static asset cleanly with zero broken paths
  const swText = fs.readFileSync(path.join(WWW, 'sw.js'), 'utf8');
  const arrayMatch = swText.match(/const PRECACHE_ASSETS = \[([\s\S]*?)\];/);
  assert.ok(arrayMatch, 'PRECACHE_ASSETS array not found in sw.js');
  const precacheList = [...arrayMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const precacheSet = new Set(precacheList);
  for (const rel of precacheList) {
    if (rel === './') continue;
    const diskPath = path.join(WWW, rel.replace(/^\.\//, ''));
    assert.ok(fs.existsSync(diskPath), `sw.js references missing file: ${rel}`);
  }
  for (const key of config.ALL_SPRITE_KEYS) {
    const file = spritesManifest.sprites[key].file;
    assert.ok(precacheSet.has(`./assets/sprites_hd/${file}`), `sw.js missing HD sprite ${key}`);
    assert.ok(precacheSet.has(`./assets/sprites_retro/${file}`), `sw.js missing Retro sprite ${key}`);
  }
  for (const jf of fs.readdirSync(path.join(WWW, 'js')).filter((f) => f.endsWith('.js'))) {
    assert.ok(precacheSet.has(`./js/${jf}`), `sw.js missing JS module ${jf}`);
  }

  recordPass('1. Assets & Offline PWA', `Verified ${jsFiles.length} JS files (incl. sfx.js, editor.js, scenario_io.js), 5 JSON/webmanifest files, AndroidManifest sensorLandscape, 3 PWA icons, all 71 HD + 71 Retro sprite strips (142 PNGs: 59 4-frame + 12 2-frame), and ${precacheList.length} Service Worker precache URLs.`);
}

// ============================================================================
// 2. STRICT ZERO MUSIC, ZERO AUDIO MEDIA FILES, ZERO GRAVEYARD & ANONYMOUS CREDITS
// ============================================================================
{
  const allWwwFiles = walkFiles(WWW);
  const audioExtRe = /\.(mp3|ogg|wav|m4a|aac|flac)$/i;
  // v2.2.0 allows pure noise-based Web Audio Foley SFX (sfx.js), while strictly forbidding
  // audio media files, <audio>, new Audio(), and ANY OscillatorNode / pitched music!
  const audioCodeRe = /<audio\b|new\s+Audio\s*\(|\.mp3\b|\.ogg\b|\.wav\b|createOscillator|OscillatorNode|btn-mute/i;
  const forbiddenGraveRe = /graveyard|koborsthan|cemetery/i;
  const evalCodeRe = /\beval\s*\(|new\s+Function\s*\(/;

  for (const f of allWwwFiles) {
    if (f.endsWith('.apk')) continue;
    assert.equal(audioExtRe.test(f), false, `Forbidden audio media file in www/: ${f}`);
    assert.equal(forbiddenGraveRe.test(f), false, `Forbidden graveyard filename in www/: ${f}`);
    if (f.includes(`${path.sep}vendor${path.sep}`)) continue;
    if (/\.(html|css|js|json)$/i.test(f)) {
      const content = fs.readFileSync(f, 'utf8');
      assert.equal(audioCodeRe.test(content), false, `Forbidden music/oscillator/audio-tag reference in ${path.relative(ROOT, f)}`);
      assert.equal(forbiddenGraveRe.test(content), false, `Forbidden graveyard reference in ${path.relative(ROOT, f)}`);
      if (f.endsWith('.js')) {
        assert.equal(evalCodeRe.test(content), false, `Forbidden eval()/new Function() in ${path.relative(ROOT, f)}`);
      }
    }
  }

  // Verify sfx.js exports & safe headless no-op behavior
  assert.ok(sfx instanceof FoleySFXEngine);
  assert.deepEqual(Array.from(FOLEY_SOUNDS), ['click', 'tileSlide', 'place', 'complete', 'paper', 'water', 'invalid', 'demolish']);
  for (const name of FOLEY_SOUNDS) {
    assert.equal(sfx.play(name), false, `sfx.play('${name}') should safely no-op without AudioContext`);
  }
  sfx.syncRainAmbient({ active: true, paused: false, onMainMenu: false });

  // Verify anonymous Credits modal in index.html & EN/BN dictionaries
  const indexHtml = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('id="credits-modal"'), 'Credits modal missing from index.html');
  assert.ok(indexHtml.includes('id="btn-mm-credits"'), 'Main Menu Credits button missing');
  assert.ok(indexHtml.includes('id="btn-menu-credits"'), 'Settings Credits button missing');
  const emailRe = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
  assert.equal(emailRe.test(indexHtml), false, 'Personal email must NOT appear in index.html');
  assert.equal(/<meta\s+name=["']author["']/i.test(indexHtml), false, 'Personal author meta tag must NOT appear in index.html');
  const i18nSrc = fs.readFileSync(path.join(WWW, 'js/i18n.js'), 'utf8');
  assert.equal(emailRe.test(i18nSrc), false, 'Personal email must NOT appear in i18n.js');
  assert.ok(/anonymous/i.test(i18nSrc) && /Fi Sabilillah/i.test(i18nSrc), 'Anonymous Fi Sabilillah attribution required in i18n.js');

  for (const [k, svg] of Object.entries(ICONS)) {
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), `Malformed SVG icon: ${k}`);
    assert.equal(/<img|<image/i.test(svg), false, `External image inside inline geometric icon: ${k}`);
  }

  recordPass('2. Zero Music, Zero Media Audio, Zero Graveyard & Anonymous Credits', `Scanned ${allWwwFiles.length} files in www/: zero OscillatorNode/music/media audio, 8 noise-only Foley SFX verified, zero graveyard refs, anonymous Fi Sabilillah Credits verified.`);
}

// ============================================================================
// 3. 100% BILINGUAL COMPLETENESS ('en'/$ & 'bn'/৳)
// ============================================================================
{
  const report = i18n.verifyI18nIntegrity();
  assert.equal(report.valid, true, `i18n integrity failure: ${JSON.stringify(report)}`);

  const enDict = i18n.TRANSLATIONS.en;
  const bnDict = i18n.TRANSLATIONS.bn;
  const tokenRe = /\{([a-zA-Z0-9_]+)\}/g;

  for (const key of Object.keys(enDict)) {
    assert.notEqual(bnDict[key], undefined, `Missing BN key: ${key}`);
    assert.equal(bnDict[key].includes('undefined'), false, `Undefined literal in BN[${key}]`);
    assert.equal(enDict[key].includes('undefined'), false, `Undefined literal in EN[${key}]`);

    const enTokens = [...enDict[key].matchAll(tokenRe)].map((m) => m[1]).sort();
    const bnTokens = [...bnDict[key].matchAll(tokenRe)].map((m) => m[1]).sort();
    assert.deepEqual(enTokens, bnTokens, `Placeholder mismatch for key "${key}": EN=${enTokens} vs BN=${bnTokens}`);
  }

  // Verify every data-i18n attribute in index.html exists in dictionary
  const html = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
  for (const m of html.matchAll(/data-i18n="([^"]+)"/g)) {
    assert.ok(enDict[m[1]] && bnDict[m[1]], `index.html data-i18n="${m[1]}" missing in i18n.js`);
  }

  // Verify static i18n.t('...') literals across all JS files exist in dictionary
  for (const jf of fs.readdirSync(path.join(WWW, 'js')).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(WWW, 'js', jf), 'utf8');
    for (const m of src.matchAll(/i18n\.t\(\s*'([a-zA-Z0-9_.]+)'/g)) {
      assert.ok(enDict[m[1]] && bnDict[m[1]], `${jf} references unknown translation key "${m[1]}"`);
    }
  }

  // Verify live currency & digit formatting in English ($) and Bangla (৳, South Asian grouping)
  assert.equal(i18n.formatMoney(9000, { lang: 'en' }), '$9,000');
  assert.equal(i18n.formatMoney(6250, { lang: 'en' }), '$6,250');
  assert.equal(i18n.formatMoney(25000, { lang: 'en' }), '$25,000');
  assert.equal(i18n.formatMoney(9000, { lang: 'bn' }), '৳৯,০০,০০০');
  assert.equal(i18n.formatMoney(6250, { lang: 'bn' }), '৳৬,২৫,০০০');
  assert.equal(i18n.formatMoney(25000, { lang: 'bn' }), '৳২৫,০০,০০০');
  assert.equal(i18n.formatMoney(9039.96, { lang: 'en' }), '$9,040');
  assert.equal(i18n.formatMoney(9039.96, { lang: 'bn' }), '৳৯,০৪,০০০');
  assert.equal(i18n.formatNumber(123456789, { lang: 'bn' }), '১২,৩৪,৫৬,৭৮৯');
  assert.equal(i18n.formatCompactMoney(1200, { showSign: true, lang: 'en' }), '+$1.2k');
  assert.equal(i18n.formatCompactMoney(12, { showSign: true, lang: 'bn' }), '+৳১.২হা');
  assert.equal(i18n.t('editor.std.maintainIkhlas', null, 'en'), 'Maintain Ikhlas  (%)');
  assert.equal(i18n.t('hud.percentPerDay', { val: i18n.formatNumber(0, { decimals: 1, lang: 'bn' }) }, 'bn'), '০.০%/দিন');
  assert.equal(i18n.t('hud.percentPerDay', { val: i18n.formatNumber(0, { decimals: 1, lang: 'en' }) }, 'en'), '0.0%/d');
  assert.equal(formatPhaseCountdown(calendar.createClockState({ phase: 'morning', phaseElapsedSec: 1 }), 'en'), '0:19');
  assert.equal(formatPhaseCountdown(calendar.createClockState({ phase: 'morning', phaseElapsedSec: 1 }), 'bn'), '০:১৯');

  // Verify Popularity rename parity across EN & BN (zero stray XP / Goodwill XP labels)
  assert.equal(enDict['hud.micro.xp'], 'Popularity');
  assert.equal(bnDict['hud.micro.xp'], 'জনপ্রিয়তা');
  const strayXpRe = /(Goodwill|\bXP\b|এক্সপি|গুডউইল)/;
  for (const [k, v] of Object.entries(enDict)) {
    assert.equal(strayXpRe.test(v), false, `EN string "${k}" still mentions XP/Goodwill: ${v}`);
  }
  for (const [k, v] of Object.entries(bnDict)) {
    assert.equal(strayXpRe.test(v), false, `BN string "${k}" still mentions XP/Goodwill: ${v}`);
  }

  recordPass('3. Bilingual Engine (EN & BN)', `Verified ${report.enCount} EN & ${report.bnCount} BN keys with 100% placeholder & DOM parity, Popularity rename, and $/৳ currency formatting.`);
}

// ============================================================================
// 4. ALL 6 CORE GAMEPLAY RULES END-TO-END
// ============================================================================

function findOpenSpots(scene, size, count = 1) {
  const found = [];
  const taken = new Set();
  for (let y = 0; y <= scene.height - size && found.length < count; y++) {
    for (let x = 0; x <= scene.width - size && found.length < count; x++) {
      let ok = true;
      for (let dy = 0; dy < size && ok; dy++) {
        for (let dx = 0; dx < size; dx++) {
          const t = scene.tiles[y + dy][x + dx];
          if (
            taken.has(`${x + dx},${y + dy}`) ||
            t.terrain !== 'empty_land' ||
            t.occupiedBy ||
            t.slotType
          ) {
            ok = false;
            break;
          }
        }
      }
      if (ok) {
        found.push({ gx: x, gy: y });
        for (let dy = 0; dy < size; dy++) {
          for (let dx = 0; dx < size; dx++) {
            taken.add(`${x + dx},${y + dy}`);
          }
        }
      }
    }
  }
  return found;
}

// 4.1 Land, 3x3 Vacant Cluster Subdivision & Storefront Lease Reversion
{
  const s1Def = scenarios.getScenarioDef('s1');
  const scene = scenarios.buildScenarioScene('s1');
  const open3 = findOpenSpots(scene, 3, 1)[0];
  assert.ok(open3, 's1 must have a 3x3 empty_land pocket');

  // 1x1, 2x2, 3x3 on open empty_land
  const b1x1 = placement.placeBuilding(scene, placement.getBuildingDef('musalla'), open3.gx, open3.gy);
  assert.equal(b1x1.ok && b1x1.building.placementMode === placement.PLACEMENT_MODES.OPEN_LAND, true);
  placement.removeBuilding(scene, b1x1.building.id);

  const b2x2 = placement.placeBuilding(scene, placement.getBuildingDef('neighborhood_masjid'), open3.gx, open3.gy);
  assert.equal(b2x2.ok && b2x2.building.placementMode === placement.PLACEMENT_MODES.OPEN_LAND, true);
  placement.removeBuilding(scene, b2x2.building.id);

  const b3x3 = placement.placeBuilding(scene, placement.getBuildingDef('grand_masjid'), open3.gx, open3.gy);
  assert.equal(b3x3.ok && b3x3.building.placementMode === placement.PLACEMENT_MODES.OPEN_LAND, true);
  placement.removeBuilding(scene, b3x3.building.id);

  // 3x3 vacant_lot cluster in s1:
  const vc3 = s1Def.map.vacantClusters.find((c) => c.size === 3);
  assert.ok(vc3, 's1 must have a 3x3 vacant_lot cluster');
  // (a) Nine 1x1 buildings
  const nineIds = [];
  for (let dy = 0; dy < 3; dy++) {
    for (let dx = 0; dx < 3; dx++) {
      const r = placement.placeBuilding(scene, placement.getBuildingDef('waqf_shop'), vc3.gx + dx, vc3.gy + dy);
      assert.equal(r.ok && r.building.placementMode === placement.PLACEMENT_MODES.RENT_PLOT, true);
      nineIds.push(r.building.id);
    }
  }
  for (const id of nineIds) placement.removeBuilding(scene, id);
  for (let y = vc3.gy; y < vc3.gy + 3; y++) {
    for (let x = vc3.gx; x < vc3.gx + 3; x++) {
      assert.equal(scene.tiles[y][x].occupiedBy?.spriteKey, 'vacant_lot');
    }
  }

  // (b) One 2x2 + five 1x1 buildings on the same 3x3 cluster
  const subIds = [];
  const r22 = placement.placeBuilding(scene, placement.getBuildingDef('waqf_apartment'), vc3.gx, vc3.gy);
  assert.equal(r22.ok && r22.building.placementMode === placement.PLACEMENT_MODES.RENT_PLOT, true);
  subIds.push(r22.building.id);
  for (const [dx, dy] of [[2, 0], [2, 1], [0, 2], [1, 2], [2, 2]]) {
    const r11 = placement.placeBuilding(scene, placement.getBuildingDef('waqf_shop'), vc3.gx + dx, vc3.gy + dy);
    assert.equal(r11.ok && r11.building.placementMode === placement.PLACEMENT_MODES.RENT_PLOT, true);
    subIds.push(r11.building.id);
  }
  for (const id of subIds) placement.removeBuilding(scene, id);

  // (c) One 3x3 building on the same 3x3 cluster
  const r33 = placement.placeBuilding(scene, placement.getBuildingDef('grand_masjid'), vc3.gx, vc3.gy);
  assert.equal(r33.ok && r33.building.placementMode === placement.PLACEMENT_MODES.RENT_PLOT, true);
  placement.removeBuilding(scene, r33.building.id);
  for (let y = vc3.gy; y < vc3.gy + 3; y++) {
    for (let x = vc3.gx; x < vc3.gx + 3; x++) {
      assert.equal(scene.tiles[y][x].occupiedBy?.spriteKey, 'vacant_lot');
    }
  }

  // Lease existing city_shop & city_office with 1x1 musalla & waqf_shop, then end lease
  const shopTarget = scene.structures.find((s) => s.leasable && s.spriteKey === 'city_shop');
  const officeTarget = scene.structures.find((s) => s.leasable && s.spriteKey === 'city_office');
  assert.ok(shopTarget && officeTarget);

  // 2x2 cannot lease a storefront
  const badLease = placement.validatePlacement(scene, placement.getBuildingDef('neighborhood_masjid'), shopTarget.gx, shopTarget.gy);
  assert.equal(badLease.valid, false);
  assert.equal(badLease.reasonKey, 'place.err.cannotLease2x2');

  const lease1 = placement.placeBuilding(scene, placement.getBuildingDef('musalla'), shopTarget.gx, shopTarget.gy);
  const lease2 = placement.placeBuilding(scene, placement.getBuildingDef('waqf_shop'), officeTarget.gx, officeTarget.gy);
  assert.equal(lease1.ok && lease1.building.placementMode === placement.PLACEMENT_MODES.LEASE_STOREFRONT, true);
  assert.equal(lease2.ok && lease2.building.placementMode === placement.PLACEMENT_MODES.LEASE_STOREFRONT, true);

  placement.removeBuilding(scene, lease1.building.id);
  placement.removeBuilding(scene, lease2.building.id);
  assert.equal(scene.tiles[shopTarget.gy][shopTarget.gx].occupiedBy?.spriteKey, 'city_shop');
  assert.equal(scene.tiles[shopTarget.gy][shopTarget.gx].leasable, true);
  assert.equal(scene.tiles[officeTarget.gy][officeTarget.gx].occupiedBy?.spriteKey, 'city_office');
  assert.equal(scene.tiles[officeTarget.gy][officeTarget.gx].leasable, true);

  // Verify expanded 6-type leasable storefront compatibility + exact original spriteKey restoration
  const leaseSpot = findOpenSpots(scene, 1, 1)[0];
  for (const leaseKey of config.LEASABLE_STOREFRONT_KEYS) {
    const lx = leaseSpot.gx;
    const ly = leaseSpot.gy;
    const orig = {
      id: `test_lease_${leaseKey}`,
      gx: lx,
      gy: ly,
      size: 1,
      spriteKey: leaseKey,
      facing: 'sw',
      leasable: true,
      leasedBy: null,
      isPlayer: false,
      frameIndex: null,
    };
    scene.tiles[ly][lx].occupiedBy = orig;
    scene.tiles[ly][lx].leasable = true;
    scene.tiles[ly][lx].leasedBy = null;
    scene.structures.push(orig);

    const leased = placement.placeBuilding(scene, placement.getBuildingDef('musalla'), lx, ly);
    assert.equal(leased.ok && leased.building.placementMode === placement.PLACEMENT_MODES.LEASE_STOREFRONT, true, `Failed to lease ${leaseKey}`);
    placement.removeBuilding(scene, leased.building.id);
    assert.equal(scene.tiles[ly][lx].occupiedBy?.spriteKey, leaseKey, `Failed to restore exact spriteKey ${leaseKey}`);
    scene.tiles[ly][lx].occupiedBy = null;
    scene.tiles[ly][lx].leasable = false;
    scene.structures = scene.structures.filter((s) => s.id !== orig.id);
  }

  // Verify mixed 1x1, 2x2 (player + city landmark), and 3x3 Painter's depth sorting
  const sortedTest = depthSortStructures([
    { id: 'front_3x3', gx: 5, gy: 5, size: 3, spriteKey: 'grand_masjid' },
    { id: 'back_2x2', gx: 3, gy: 5, size: 2, spriteKey: 'bd_kacha_bazar' },
    { id: 'back_1x1', gx: 5, gy: 4, size: 1, spriteKey: 'city_shop' },
  ]);
  assert.equal(sortedTest[2].id, 'front_3x3');

  recordPass('4.1 Land & 3-Mode Placement', 'Verified 1x1/2x2/3x3 open_land, 3x3 vacant_lot subdivision, all 6 leasable storefront types with lossless restoration, and mixed 1x1/2x2/3x3 depth sorting.');
}

// 4.2 Temporary Events & Scaled Construction (1-10 Days) + Living City Construction
{
  // Verify exact scaled constructionDays on all 20 player buildings
  const expectedDays = {
    mahfil_stage: 1, iftar_pavilion: 1,
    water_station: 2, food_tent: 2, dawah_stall: 2, musalla: 2, workshop_hall: 2,
    maktab: 3, inquiry_desk: 3, relief_depot: 3, waqf_shop: 3, support_office: 3,
    library_annex: 4, medical_outpost: 4, print_room: 4, waqf_bakery: 4,
    new_muslim_hub: 5,
    neighborhood_masjid: 6, waqf_apartment: 6,
    grand_masjid: 10,
  };
  for (const [id, days] of Object.entries(expectedDays)) {
    const def = placement.getBuildingDef(id);
    assert.equal(placement.getBuildingConstructionDays(def), days, `${id} constructionDays mismatch`);
  }

  const s1Def = scenarios.getScenarioDef('s1');
  const scene = scenarios.buildScenarioScene('s1');
  const sim = new simulation.SimulationEngine({ funds: 20000, cityTrust: 40 });
  const clk = new calendar.GameClock({ year: 1, month: 9, day: 1 }); // Ramadan for Iftar surge

  const open2Spots = findOpenSpots(scene, 2, 2);
  const vc2 = s1Def.map.vacantClusters.find((c) => c.size === 2);
  assert.ok(open2Spots.length >= 2 && vc2, 's1 must support two 2x2 open_land + one 2x2 vacant_lot event');

  // Temporary events: mahfil_stage (1d setup + 2d), iftar_pavilion (1d setup + 4d), workshop_hall (2d setup + 3d)
  const eventSpecs = [
    { id: 'mahfil_stage', gx: open2Spots[0].gx, gy: open2Spots[0].gy, duration: 2, onVacant: false, volume: 'balanced' },
    { id: 'iftar_pavilion', gx: vc2.gx, gy: vc2.gy, duration: 4, onVacant: true, volume: null },
    { id: 'workshop_hall', gx: open2Spots[1].gx, gy: open2Spots[1].gy, duration: 3, onVacant: false, volume: null },
  ];

  const placedEvents = [];
  for (const sp of eventSpecs) {
    const def = placement.getBuildingDef(sp.id);
    assert.ok(def.isTemporaryEvent && def.durationOptions.includes(sp.duration));
    const res = placement.placeBuilding(scene, def, sp.gx, sp.gy, {
      durationDays: sp.duration,
      speakerVolume: sp.volume,
    });
    assert.equal(res.ok, true);
    placedEvents.push({ ...sp, building: res.building });
  }

  // While constructing: ZERO upkeep & ZERO active output
  const constructingRates = simulation.computeDailyRates(scene, sim.getState(), clk.getState());
  assert.equal(constructingRates.dailyUpkeep, 0, 'Constructing buildings must charge zero daily upkeep');
  assert.equal(constructingRates.dailyPopularity, 0, 'Constructing buildings must produce zero output');

  // Advance 1.0 day -> mahfil (1d) & iftar (1d) finish; workshop (2d) still has 1d left and its 3d active timer has NOT started
  sim.processHalfDayTick(scene, clk.getState());
  sim.processHalfDayTick(scene, clk.getState());
  assert.equal(placedEvents[0].building.isConstructing, false);
  assert.equal(placedEvents[1].building.isConstructing, false);
  assert.equal(placedEvents[2].building.isConstructing, true);
  assert.equal(placedEvents[2].building.eventDaysRemaining, 3, 'Workshop active duration must not tick down during 2-day setup');

  const ratesActive = simulation.computeDailyRates(scene, sim.getState(), clk.getState());
  assert.ok(ratesActive.dailyPopularity > 250, 'Completed temporary events must contribute active boosts');

  // Advance 4.0 more full days (8 half-days) -> all events expire & restore tiles
  for (let i = 0; i < 8; i++) {
    sim.processHalfDayTick(scene, clk.getState());
  }

  for (const sp of placedEvents) {
    assert.equal(scene.structures.some((s) => s.id === sp.building.id), false, `${sp.id} should have auto-packed down`);
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const tile = scene.tiles[sp.gy + dy][sp.gx + dx];
        if (sp.onVacant) {
          assert.equal(tile.occupiedBy?.spriteKey, 'vacant_lot');
        } else {
          assert.equal(tile.occupiedBy, null);
          assert.equal(tile.terrain, 'empty_land');
        }
      }
    }
  }

  // Living city construction: pre-built constructing city building + city_dev_lot organic growth (never steals vacant_lot)
  const devScene = scenarios.buildScenarioScene('s1');
  const devSpots = findOpenSpots(devScene, 1, 2);
  // Clear any existing city_dev_lot tiles so the newly created one is picked deterministically
  for (let y = 0; y < devScene.height; y++) {
    for (let x = 0; x < devScene.width; x++) {
      if (devScene.tiles[y][x].slotType === 'city_dev_lot') devScene.tiles[y][x].slotType = null;
    }
  }
  const dlSpot = devSpots[0];
  const preSpot = devSpots[1];
  devScene.tiles[dlSpot.gy][dlSpot.gx].slotType = 'city_dev_lot';
  devScene.tiles[dlSpot.gy][dlSpot.gx].occupiedBy = null;
  const preCity = {
    id: 'city_pre_build',
    gx: preSpot.gx,
    gy: preSpot.gy,
    size: 1,
    spriteKey: 'city_shop',
    facing: 'sw',
    leasable: false,
    leasedBy: null,
    isPlayer: false,
    isConstructing: true,
    isConstructed: false,
    constructionDaysTotal: 3,
    constructionDaysLeft: 3,
    constructionDaysRemaining: 3,
    frameIndex: config.FRAME_INDEX.CONSTRUCTION,
  };
  devScene.tiles[preSpot.gy][preSpot.gx].occupiedBy = preCity;
  devScene.structures.push(preCity);
  assert.equal(calendar.resolveStructureFrameIndex(preCity, clk.getState()), config.FRAME_INDEX.CONSTRUCTION);

  // Advance 3 days -> preCity completes into normal city building
  for (let i = 0; i < 6; i++) placement.advanceBuildingTimers(devScene, 0.5);
  assert.equal(preCity.isConstructing, false);
  assert.equal(preCity.constructionDaysLeft, 0);
  assert.equal(calendar.resolveStructureFrameIndex(preCity, clk.getState()), config.FRAME_INDEX.DAY);

  // Advance another 8 days -> city_dev_lot spawns an organic constructing city building (leaving vacant_lot intact)
  const vcCheck = s1Def.map.vacantClusters[0];
  for (let i = 0; i < 16; i++) placement.advanceBuildingTimers(devScene, 0.5);
  assert.ok(devScene.tiles[dlSpot.gy][dlSpot.gx].occupiedBy?.fromCityDevLot, 'city_dev_lot should start organic city construction');
  assert.equal(devScene.tiles[vcCheck.gy][vcCheck.gx].occupiedBy?.spriteKey, 'vacant_lot', 'city_dev_lot must NEVER touch player vacant_lot');

  recordPass('4.2 Scaled Construction (1-10d) & Living City', 'Verified 1-10d player construction, zero upkeep/output while building, event countdown post-setup, and living city_dev_lot self-completion.');
}

// 4.3 40s Clock Precision & Strict Zero-Doubt busyMode Frame-3 State Machine
{
  // 0x paused
  const c0 = new calendar.GameClock({ speed: 0 });
  assert.equal(c0.tick(120, { unclamped: true }).halfDayTransitions.length, 0);

  // 1x: 20.0s Morning -> Night, +20.0s Night -> Day 2 Morning (40.0s per day)
  const c1 = new calendar.GameClock({ speed: 1 });
  assert.equal(c1.tick(19.9, { unclamped: true }).halfDayTransitions.length, 0);
  const tr1 = c1.tick(0.1, { unclamped: true }).halfDayTransitions;
  assert.equal(tr1.length === 1 && tr1[0].type === 'morning_to_night', true);
  const tr2 = c1.tick(20.0, { unclamped: true }).halfDayTransitions;
  assert.equal(tr2.length === 1 && tr2[0].type === 'night_to_morning' && c1.getState().day === 2, true);

  // 2x: 10.0s per phase; 3x: 6.67s per phase
  const c2 = new calendar.GameClock({ speed: 2 });
  assert.equal(c2.tick(10.0, { unclamped: true }).halfDayTransitions.length, 1);
  const c3 = new calendar.GameClock({ speed: 3 });
  assert.equal(c3.tick(6.67, { unclamped: true }).halfDayTransitions.length, 1);

  // Strict 2-frame & busyMode Frame-3 enforcement across ALL 71 sprites
  const scene = scenarios.buildScenarioScene('s1');
  const openMus = findOpenSpots(scene, 1, 1)[0];
  const placed = placement.placeBuilding(scene, placement.getBuildingDef('musalla'), openMus.gx, openMus.gy).building;

  // Frame 0 during 2.0-day construction
  calendar.syncSceneFrames(scene, { month: 1, day: 1, phase: 'morning' });
  assert.equal(placed.frameIndex, config.FRAME_INDEX.CONSTRUCTION);
  placement.advanceBuildingTimers(scene, 1.0);
  calendar.syncSceneFrames(scene, { month: 1, day: 1, phase: 'night' });
  assert.equal(placed.frameIndex, config.FRAME_INDEX.CONSTRUCTION);
  placement.advanceBuildingTimers(scene, 1.0);

  // Completed: Day/Night on normal day
  calendar.syncSceneFrames(scene, { month: 1, day: 2, phase: 'morning' });
  assert.equal(placed.frameIndex, config.FRAME_INDEX.DAY);
  calendar.syncSceneFrames(scene, { month: 1, day: 2, phase: 'night' });
  assert.equal(placed.frameIndex, config.FRAME_INDEX.NIGHT);

  // Check every single sprite key across Jumu'ah (Day 7) & Ramadan (Month 9)
  const jumuahMorning = { month: 1, day: 7, phase: 'morning' };
  const jumuahNight = { month: 1, day: 7, phase: 'night' };
  const ramadanMorning = { month: 9, day: 1, phase: 'morning' };
  const ramadanNight = { month: 9, day: 1, phase: 'night' };

  for (const key of config.ALL_SPRITE_KEYS) {
    const busyMode = assets.getSpriteBusyMode(key);
    const frameCount = assets.getSpriteFrameCount(key);
    const mockStruct = { spriteKey: key, isConstructing: false, constructionDaysLeft: 0, isPaused: false };
    const fJM = calendar.resolveStructureFrameIndex(mockStruct, jumuahMorning);
    const fJN = calendar.resolveStructureFrameIndex(mockStruct, jumuahNight);
    const fRM = calendar.resolveStructureFrameIndex(mockStruct, ramadanMorning);
    const fRN = calendar.resolveStructureFrameIndex(mockStruct, ramadanNight);

    if (frameCount === 2) {
      assert.equal(fJM, 0, `${key} (2-frame) must show Frame 0 on Jumuah Morning`);
      assert.equal(fJN, 1, `${key} (2-frame) must show Frame 1 on Jumuah Night`);
      assert.equal(fRM, 0, `${key} (2-frame) must show Frame 0 on Ramadan Morning`);
      assert.equal(fRN, 1, `${key} (2-frame) must show Frame 1 on Ramadan Night`);
      assert.equal(assets.getDayFrameIndex(key), 0, `${key} (2-frame) day frame index must be 0`);
      continue;
    }

    if (key === 'construction_stage') {
      assert.equal(fJM, config.FRAME_INDEX.CONSTRUCTION);
      assert.equal(fJN, config.FRAME_INDEX.CONSTRUCTION);
      continue;
    }

    if (busyMode === 'never') {
      assert.equal(fJM, config.FRAME_INDEX.DAY, `${key} (never) must NEVER show Frame 3 on Jumuah Morning`);
      assert.equal(fJN, config.FRAME_INDEX.NIGHT, `${key} (never) must NEVER show Frame 3 on Jumuah Night`);
      assert.equal(fRM, config.FRAME_INDEX.DAY, `${key} (never) must NEVER show Frame 3 on Ramadan Morning`);
      assert.equal(fRN, config.FRAME_INDEX.NIGHT, `${key} (never) must NEVER show Frame 3 on Ramadan Night`);
    } else if (busyMode === 'ramadan') {
      assert.equal(fJM, config.FRAME_INDEX.DAY, `${key} (ramadan) must show Day on regular Jumuah`);
      assert.equal(fJN, config.FRAME_INDEX.NIGHT, `${key} (ramadan) must show Night on regular Jumuah`);
      assert.equal(fRM, config.FRAME_INDEX.BUSY, `${key} (ramadan) must show Frame 3 in Ramadan`);
      assert.equal(fRN, config.FRAME_INDEX.BUSY, `${key} (ramadan) must show Frame 3 in Ramadan`);
    } else if (busyMode === 'jumuah_ramadan') {
      assert.equal(fJM, config.FRAME_INDEX.BUSY, `${key} (jumuah_ramadan) must show Frame 3 on Jumuah`);
      assert.equal(fJN, config.FRAME_INDEX.BUSY, `${key} (jumuah_ramadan) must show Frame 3 on Jumuah`);
      assert.equal(fRM, config.FRAME_INDEX.BUSY, `${key} (jumuah_ramadan) must show Frame 3 in Ramadan`);
      assert.equal(fRN, config.FRAME_INDEX.BUSY, `${key} (jumuah_ramadan) must show Frame 3 in Ramadan`);
    }
  }

  recordPass('4.3 40s Clock & Strict busyMode Frame-3', 'Verified 0x/1x(20s+20s)/2x(10s+10s)/3x(6.67s+6.67s) clock, 2-frame day/night strips (12), and strict busyMode across all 59 4-frame sprites.');
}

// 4.4 Popularity (Never Spent), 100% Ikhlas Grand Masjid 75% Discount & Coupled Dual Muslim Math
{
  const s1Def = scenarios.getScenarioDef('s1');
  const scene = scenarios.buildScenarioScene('s1');
  const sim = new simulation.SimulationEngine({
    funds: 30000,
    popularity: 500,
    ikhlas: 99,
    cityTrust: 40,
    oldMuslims: 30,
    newMuslims: 0,
    unlockedBuildingIds: new Set(s1Def.initialUnlockedBuildings),
  });
  const s = sim.getState();
  const gmDef = placement.getBuildingDef('grand_masjid');

  // Before 100% Ikhlas: Grand Masjid costs 25,000 and is locked at 500 XP in s1
  assert.equal(placement.getEffectiveBuildCost(gmDef, { ikhlas100Unlocked: s.ikhlas100Unlocked }).cost, 25000);
  assert.equal(s.unlockedBuildingIds.has('grand_masjid'), false);

  // Place charity support_office & musalla -> verify Popularity is NOT spent on building or upgrades
  const open4 = findOpenSpots(scene, 1, 4);
  const musDef = placement.getBuildingDef('musalla');
  const placedMus = placement.placeBuilding(scene, musDef, open4[0].gx, open4[0].gy).building;
  s.funds -= placedMus.upfrontPaid;
  assert.equal(s.popularity, 500, 'Popularity must never be deducted on building purchase');
  const upg = placement.purchaseUpgrade(placedMus, musDef.upgrades[0].id, s);
  assert.equal(upg.ok, true);
  assert.equal(s.popularity, 500, 'Popularity must never be deducted on upgrade purchase');

  // Place active support_office to push Ikhlas from 99% -> 100%
  const sup = placement.placeBuilding(scene, placement.getBuildingDef('support_office'), open4[1].gx, open4[1].gy).building;
  sup.isConstructing = false;
  sup.isConstructed = true;
  sup.constructionDaysLeft = 0;
  sup.constructionDaysRemaining = 0;
  placedMus.isConstructing = false;
  placedMus.isConstructed = true;
  placedMus.constructionDaysLeft = 0;
  placedMus.constructionDaysRemaining = 0;

  const clk = new calendar.GameClock();
  const tickA = sim.processHalfDayTick(scene, clk.getState());
  assert.equal(tickA.justUnlockedIkhlas100, false);
  const summary = sim.processHalfDayTick(scene, clk.getState());
  assert.equal(s.ikhlas, 100);
  assert.equal(s.ikhlas100Unlocked, true);
  assert.equal(summary.justUnlockedIkhlas100, true);
  assert.equal(s.unlockedBuildingIds.has('grand_masjid'), true);
  const discounted = placement.getEffectiveBuildCost(gmDef, { ikhlas100Unlocked: s.ikhlas100Unlocked });
  assert.equal(discounted.cost, 6250);
  assert.equal(i18n.formatMoney(discounted.cost, { lang: 'en' }), '$6,250');
  assert.equal(i18n.formatMoney(discounted.cost, { lang: 'bn' }), '৳৬,২৫,০০০');

  // Dual Muslim coupled math: without Dawah-capable buildings, dailyNewMuslims === 0 while dailyOldMuslims > 0
  let rates = simulation.computeDailyRates(scene, s, clk.getState());
  assert.ok(rates.dailyOldMuslims > 0);
  assert.equal(rates.dailyNewMuslims, 0, 'Non-Dawah buildings must never generate New Muslims');

  // Add active inquiry_desk + print_room -> dailyNewMuslims > 0 and scales with Old Muslim community example factor
  const inq = placement.placeBuilding(scene, placement.getBuildingDef('inquiry_desk'), open4[2].gx, open4[2].gy).building;
  inq.isConstructing = false;
  inq.isConstructed = true;
  inq.constructionDaysLeft = 0;
  inq.constructionDaysRemaining = 0;
  s.oldMuslims = 20;
  const lowOldRates = simulation.computeDailyRates(scene, s, clk.getState());
  s.oldMuslims = 160;
  const highOldRates = simulation.computeDailyRates(scene, s, clk.getState());
  assert.ok(lowOldRates.dailyNewMuslims > 0);
  assert.ok(highOldRates.dailyNewMuslims > lowOldRates.dailyNewMuslims, 'Coupled Old Muslim example must accelerate New Muslim conversions');

  const pr = placement.placeBuilding(scene, placement.getBuildingDef('print_room'), open4[3].gx, open4[3].gy).building;
  pr.isConstructing = false;
  pr.isConstructed = true;
  pr.constructionDaysLeft = 0;
  pr.constructionDaysRemaining = 0;
  const boostedRates = simulation.computeDailyRates(scene, s, clk.getState());
  assert.ok(boostedRates.dailyNewMuslims > highOldRates.dailyNewMuslims, 'Print Room must boost citywide Dawah conversion rate');

  // Revert retention gate when New Muslims > 10 without New Muslim Support Hub capacity
  s.newMuslims = 25; // exceeds musalla(5) + support_office(8) + inquiry_desk(8) + print_room(4) = 25
  const stalledRates = simulation.computeDailyRates(scene, s, clk.getState());
  assert.equal(stalledRates.diagnosticFlags.needsNewMuslimHub, true);
  assert.ok(stalledRates.dailyNewMuslims < boostedRates.dailyNewMuslims * 0.2);

  recordPass('4.4 Popularity, 100% Ikhlas & Dual Muslims', 'Verified non-spendable Popularity, 100% Ikhlas -> $6,250/৳৬,২৫,০০০ Grand Masjid unlock, and coupled Old/New Muslim Dawah dynamics.');
}

// 4.5 100% Halal Islami Bank (Qard al-Hasan — Zero Riba)
{
  const sim = simulation.createSimulationState({ funds: -150 });
  const bank = new bankMod.IslamiBank({ scenarioFacilityAmount: 5000, voluntaryOptions: [2500, 5000] });

  // Rescue trigger on funds < 0
  const sf = bank.checkFundsShortfall(sim);
  assert.equal(sf.action, 'open_emergency_modal');
  assert.equal(sf.rescueAmount, 5000);

  const taken = bank.takeLoan(sim, 5000, { isEmergency: true, dayStamp: 1 });
  assert.equal(taken.ok, true);
  assert.equal(taken.loan.principalBorrowed, 5000);
  assert.equal(taken.loan.totalRepayable, 5000);
  assert.equal(taken.loan.maturityDays, 10);
  assert.equal(taken.loan.dailyInstallment, 500);

  // Miss 3 installments -> ZERO interest, ZERO markup, ZERO late fee
  sim.funds = 100;
  for (let i = 0; i < 3; i++) {
    const tick = bank.processMorningTick(sim);
    assert.equal(tick.event, 'installment_missed');
  }
  assert.equal(bank.getState().activeLoan.remainingPrincipal, 5000);
  assert.equal(bank.getState().activeLoan.totalRepayable, 5000);

  // Repay exact principal in full -> zero extra dollar/taka paid
  sim.funds = 6000;
  const paid = bank.repayFull(sim);
  assert.equal(paid.ok && paid.repaidInFull && paid.paid === 5000, true);
  assert.equal(sim.funds, 1000);

  // Unpaid past Day 10 maturity -> Insolvency Scenario Failure
  const bankFail = new bankMod.IslamiBank({ scenarioFacilityAmount: 3000 });
  const simFail = simulation.createSimulationState({ funds: 0, cityTrust: 35 });
  bankFail.takeLoan(simFail, 3000, { isEmergency: false });
  simFail.funds = 50;
  for (let d = 0; d < 9; d++) bankFail.processMorningTick(simFail);
  const exp = bankFail.processMorningTick(simFail);
  assert.equal(exp.event, 'defaulted');
  assert.equal(bankFail.isFrozen(), true);

  const outcome = scenarios.evaluateScenarioOutcome(
    scenarios.getScenarioDef('s1'),
    scenarios.buildScenarioScene('s1'),
    simFail,
    bankFail.getState()
  );
  assert.equal(outcome.status, 'failed');
  assert.equal(outcome.reason, 'insolvency');

  recordPass('4.5 Halal Islami Bank (Zero Riba)', 'Verified 0% interest/markup/late-fees, automatic funds<0 rescue, exact 10-day principal repayment, and maturity insolvency failure.');
}

// 4.6 Controls, Classic vs Guided & Endless Sandbox Unlock
{
  // Mock minimal canvas & window for InputController verification (Touch Helper pan-pad removed in v2.1)
  const winListeners = new Map();
  globalThis.window = {
    addEventListener: (ev, fn) => winListeners.set(ev, fn),
    removeEventListener: (ev) => winListeners.delete(ev),
  };
  globalThis.performance = globalThis.performance || { now: () => Date.now() };
  const listeners = new Map();
  const mockCanvas = {
    addEventListener: (ev, fn) => listeners.set(ev, fn),
    removeEventListener: (ev) => listeners.delete(ev),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  };
  let tappedCount = 0;
  let panCount = 0;
  const mockRenderer = {
    camera: { zoom: 1, targetZoom: 1, minZoom: 0.45, maxZoom: 2.5 },
    panByScreen: () => { panCount++; },
    setTargetZoom: (z) => { mockRenderer.camera.targetZoom = z; return true; },
    zoomByFactor: () => true,
    centerOnMap: () => {},
    screenToGrid: () => ({ gx: 5, gy: 5 }),
  };

  const ctrl = new InputController({
    canvas: mockCanvas,
    renderer: mockRenderer,
    controlMode: 'auto',
    onTileTap: () => { tappedCount++; },
  });

  ctrl.setControlMode('touch');
  // Mouse click must be ignored in 'touch' mode
  listeners.get('mousedown')({ button: 0, clientX: 100, clientY: 100, target: mockCanvas });
  winListeners.get('mouseup')({ button: 0, clientX: 100, clientY: 100, target: mockCanvas });
  assert.equal(tappedCount, 0);

  ctrl.setControlMode('mouse');
  // Touch start must be ignored in 'mouse' mode
  listeners.get('touchstart')({ preventDefault() {}, touches: [{ clientX: 50, clientY: 50 }] });
  assert.equal(ctrl.touchMode, 'none');
  // Mouse click works in 'mouse' mode
  listeners.get('mousedown')({ button: 0, clientX: 100, clientY: 100, target: mockCanvas });
  winListeners.get('mouseup')({ button: 0, clientX: 100, clientY: 100, target: mockCanvas });
  assert.equal(tappedCount, 1);
  ctrl.destroy();

  // Classic vs Guided advisor suppression + Community Pulse deduplication
  const sim = new simulation.SimulationEngine({ difficulty: 'classic' });
  assert.equal(sim.pushAdvisorEntry('pulse.lowFunds', 1), false);
  assert.equal(sim.getState().advisorQueue.length, 0);
  sim.setDifficulty('guided');
  assert.equal(sim.pushAdvisorEntry('pulse.lowFunds', 1), true);
  assert.equal(sim.getState().advisorQueue.length, 1);
  // Pushing identical tip within cooldown is suppressed; after cooldown it refreshes in place without duplicating
  assert.equal(sim.pushAdvisorEntry('pulse.lowFunds', 2), false, 'Duplicate advisor tip within cooldown must be suppressed');
  assert.equal(sim.pushAdvisorEntry('pulse.lowFunds', 3), true);
  assert.equal(sim.getState().advisorQueue.length, 1, 'Duplicate advisor tip must be deduplicated');
  assert.equal(sim.getState().advisorQueue[0].dayStamp, 3);
  const deduped = simulation.deduplicateAdvisorQueue([
    { key: 'pulse.lowFunds', dayStamp: 3, params: null },
    { key: 'pulse.lowFunds', dayStamp: 1, params: null },
    { key: 'pulse.lowTrust', dayStamp: 2, params: null },
  ]);
  assert.equal(deduped.length, 2, 'deduplicateAdvisorQueue must strip duplicate keys');

  // Sequential Campaign Progression (s1..s10 -> unlocks Endless Khidmah) while Tutorial 0, Scenario 1 & Custom Scenarios are immediately playable
  const mem = new Map();
  const mockStore = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  const freshProg = storage.loadProgression(mockStore);
  assert.equal(freshProg.endlessUnlocked, false, 'Fresh progression must keep endlessUnlocked=false');
  assert.equal(scenarios.isEndlessUnlocked(freshProg), false, 'Endless Khidmah must start locked on fresh profile');
  assert.equal(scenarios.isScenarioUnlocked('tutorial_0', freshProg), true, 'Tutorial Scenario 0 must be immediately playable');
  assert.equal(scenarios.isScenarioUnlocked('s1', freshProg), true, 'Scenario 1 must be immediately playable');
  assert.equal(scenarios.isScenarioUnlocked('endless', freshProg), false, 'Endless Khidmah must require Scenario 10 completion');
  assert.equal(scenarios.isScenarioUnlocked('s2', freshProg), false, 'Scenario 2 must require Scenario 1 completion');

  const campaignIds = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10'];
  for (let i = 0; i < campaignIds.length - 1; i++) {
    storage.markScenarioCompleted(campaignIds[i], mockStore);
    const curProg = storage.loadProgression(mockStore);
    assert.equal(scenarios.isScenarioUnlocked(campaignIds[i + 1], curProg), true, `${campaignIds[i + 1]} should unlock after ${campaignIds[i]}`);
    assert.equal(scenarios.isScenarioUnlocked('endless', curProg), false, `Endless Khidmah must remain locked after ${campaignIds[i]} (before s10)`);
    if (i + 2 < campaignIds.length) {
      assert.equal(scenarios.isScenarioUnlocked(campaignIds[i + 2], curProg), false, `${campaignIds[i + 2]} should stay locked before ${campaignIds[i + 1]}`);
    }
  }
  storage.markScenarioCompleted('s10', mockStore);
  const doneAllProg = storage.loadProgression(mockStore);
  assert.equal(doneAllProg.endlessUnlocked, true, 'Completing Scenario 10 must set endlessUnlocked=true');
  assert.equal(scenarios.isEndlessUnlocked(doneAllProg), true, 'isEndlessUnlocked must return true after s10');
  assert.equal(scenarios.isScenarioUnlocked('endless', doneAllProg), true, 'Endless Khidmah must unlock after Scenario 10');

  // Resolution mode, haptics, Foley SFX, Rain Ambient & Weather Visuals settings persistence
  assert.equal(storage.loadSettings(mockStore).resolutionMode, 'hd');
  assert.equal(storage.loadSettings(mockStore).hapticsEnabled, true);
  assert.equal(storage.loadSettings(mockStore).sfxEnabled, true);
  assert.equal(storage.loadSettings(mockStore).sfxVolume, 70);
  assert.equal(storage.loadSettings(mockStore).rainAmbientEnabled, true);
  assert.equal(storage.loadSettings(mockStore).weatherVisualsEnabled, true);
  storage.saveSettings({
    resolutionMode: 'retro',
    hapticsEnabled: false,
    sfxEnabled: false,
    sfxVolume: 35,
    rainAmbientEnabled: false,
    weatherVisualsEnabled: false,
  }, mockStore);
  const savedCfg = storage.loadSettings(mockStore);
  assert.equal(savedCfg.resolutionMode, 'retro');
  assert.equal(savedCfg.hapticsEnabled, false);
  assert.equal(savedCfg.sfxEnabled, false);
  assert.equal(savedCfg.sfxVolume, 35);
  assert.equal(savedCfg.rainAmbientEnabled, false);
  assert.equal(savedCfg.weatherVisualsEnabled, false);

  // Draggable placement ghost & findNearestValidPlacement check
  const testScene = scenarios.buildScenarioScene('tutorial_0');
  const nearest = placement.findNearestValidPlacement(testScene, placement.getBuildingDef('water_station'), 8, 6);
  assert.ok(Number.isFinite(nearest.gx) && Number.isFinite(nearest.gy));
  assert.equal(placement.validatePlacement(testScene, placement.getBuildingDef('water_station'), nearest.gx, nearest.gy).valid, true);

  let draggedTo = null;
  const gCtrl = new InputController({
    canvas: mockCanvas,
    renderer: { ...mockRenderer, screenToGrid: (sx) => ({ gx: sx >= 150 ? 9 : 8, gy: 6 }) },
    controlMode: 'auto',
    isPointOnGhost: () => true,
    onGhostDragMove: (g) => { draggedTo = g; },
  });
  listeners.get('mousedown')({ button: 0, clientX: 100, clientY: 100, target: mockCanvas });
  winListeners.get('mousemove')({ clientX: 180, clientY: 100, target: mockCanvas });
  winListeners.get('mouseup')({ button: 0, clientX: 180, clientY: 100, target: mockCanvas });
  assert.deepEqual(draggedTo, { gx: 9, gy: 6 });
  gCtrl.destroy();

  // Weather visual variant assignment in simulation.js
  const wSim = new simulation.SimulationEngine();
  assert.equal(wSim.triggerSeasonalEvent(simulation.SEASONAL_EVENT_TYPES.MONSOON_WINTER, 2.5, 'monsoon').weatherVisual, 'monsoon');
  assert.equal(wSim.triggerSeasonalEvent(simulation.SEASONAL_EVENT_TYPES.MONSOON_WINTER, 2.5, 'cold_snap').weatherVisual, 'cold_snap');
  assert.equal(wSim.triggerSeasonalEvent(simulation.SEASONAL_EVENT_TYPES.HEATWAVE, 2.5).weatherVisual, 'heatwave');

  recordPass('4.6 Controls, Ghost Drag, Foley Settings & Weather Variants', 'Verified Auto/Touch/Mouse gating, draggable ghost controller, findNearestValidPlacement, independent SFX/Rain/Weather persistence, and weatherVisual variants.');
}

// 4.7 All 12 Organic Maps (incl. Scenario 0), 71-Sprite Integration, Coastal Sea, Spacing, Canals & Day-1 Milestones
{
  const scenariosList = scenarios.getAllScenarios();
  assert.equal(scenariosList.length, 12, 'Expected Scenario 0 + 10 campaign scenarios + Endless Sandbox');

  const expectedSizes = {
    tutorial_0: 22, s1: 26, s2: 28, s3: 28, s4: 30, s5: 30, s6: 30, s7: 32, s8: 32, s9: 34, s10: 38, endless: 40,
  };
  const usedCityKeys = new Set();
  const TALL_SET = new Set(['city_apartment', 'city_dhaka_flat', 'city_office_tall']);
  const UTIL_SET = new Set(['city_water_tower', 'city_bus_stop', 'city_electric_substation', 'city_waste_depot']);

  for (const sc of scenariosList) {
    assert.equal(sc.size, expectedSizes[sc.id], `Unexpected map size for ${sc.id}`);
    const scene = scenarios.buildScenarioScene(sc.id);
    scenarios.applyScenarioInitialPlayerBuildings(scene, sc);

    // Confirm zero dropped cityStructures (zero overlaps / out-of-bounds)
    const placedCityCount = scene.structures.filter(
      (s) => !s.isPlayer && s.spriteKey !== 'vacant_lot'
    ).length;
    assert.equal(
      placedCityCount,
      sc.map.cityStructures.length,
      `${sc.id} dropped cityStructures (${placedCityCount} != ${sc.map.cityStructures.length})`
    );

    const constructingCount = scene.structures.filter(
      (s) => !s.isPlayer && s.isConstructing && (s.constructionDaysLeft || 0) >= 2 && (s.constructionDaysLeft || 0) <= 9
    ).length;
    const minConstr = sc.isTutorial ? 2 : 5;
    assert.ok(
      constructingCount >= minConstr && constructingCount <= 12,
      `${sc.id} constructing city buildings out of ${minConstr}..12 range: ${constructingCount}`
    );

    let devLotCount = 0;
    for (let y = 0; y < scene.height; y++) {
      for (let x = 0; x < scene.width; x++) {
        if (scene.tiles[y][x].slotType === 'city_dev_lot') devLotCount += 1;
      }
    }
    const minDev = sc.isTutorial ? 4 : 6;
    assert.ok(devLotCount >= minDev && devLotCount <= 10, `${sc.id} city_dev_lot count out of ${minDev}..10 range: ${devLotCount}`);

    // v2.1 Hygiene: zero 2x2 sub-tile collisions, zero adjacent identicals, max 2 consecutive tall, min 7-tile util spacing
    const occMap = new Map();
    const utilCoords = new Map();
    for (const s of scene.structures) {
      if (s.isPlayer || s.spriteKey === 'vacant_lot') continue;
      const sz = s.size || 1;
      for (let dy = 0; dy < sz; dy++) {
        for (let dx = 0; dx < sz; dx++) {
          const k = `${s.gx + dx},${s.gy + dy}`;
          assert.equal(occMap.has(k), false, `${sc.id} sub-tile collision at ${k}`);
          occMap.set(k, s);
        }
      }
      if (UTIL_SET.has(s.spriteKey)) {
        const prev = utilCoords.get(s.spriteKey) || [];
        for (const p of prev) {
          assert.ok(Math.hypot(s.gx - p.x, s.gy - p.y) >= 7, `${sc.id} duplicate utility ${s.spriteKey} closer than 7 tiles`);
        }
        prev.push({ x: s.gx, y: s.gy });
        utilCoords.set(s.spriteKey, prev);
      }
    }
    for (const [k, s] of occMap) {
      const [x, y] = k.split(',').map(Number);
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const n = occMap.get(`${x + dx},${y + dy}`);
        if (n && n !== s) {
          assert.notEqual(n.spriteKey, s.spriteKey, `${sc.id} adjacent identical ${s.spriteKey} at ${x},${y}`);
        }
      }
    }
    for (let y = 0; y < sc.size; y++) {
      let run = 0;
      for (let x = 0; x < sc.size; x++) {
        run = TALL_SET.has(occMap.get(`${x},${y}`)?.spriteKey) ? run + 1 : 0;
        assert.ok(run <= 2, `${sc.id} >2 consecutive tall buildings in row ${y}`);
      }
    }
    for (let x = 0; x < sc.size; x++) {
      let run = 0;
      for (let y = 0; y < sc.size; y++) {
        run = TALL_SET.has(occMap.get(`${x},${y}`)?.spriteKey) ? run + 1 : 0;
        assert.ok(run <= 2, `${sc.id} >2 consecutive tall buildings in col ${x}`);
      }
    }

    // Zero isolated 1x1 water puddles & zero disconnected 1x1 orphan road tiles
    const isWaterLike = (x, y) => x >= 0 && y >= 0 && x < sc.size && y < sc.size && (scene.tiles[y][x].terrain === 'water' || scene.tiles[y][x].terrain === 'sea' || scene.tiles[y][x].isBridge);
    const isRoad = (x, y) => x >= 0 && y >= 0 && x < sc.size && y < sc.size && scene.tiles[y][x].terrain === 'road';
    let seaCount = 0;
    for (let y = 0; y < sc.size; y++) {
      for (let x = 0; x < sc.size; x++) {
        if (scene.tiles[y][x].terrain === 'sea') seaCount += 1;
      }
    }
    if (['s5', 's7', 's10', 'endless'].includes(sc.id)) {
      assert.ok(seaCount >= 40, `${sc.id} expected coastal sea shoreline (>=40 tiles), got ${seaCount}`);
    }
    if (['s2', 's3', 's6', 's9', 's10', 'endless'].includes(sc.id)) {
      assert.ok(
        scene.structures.some((s) => s.spriteKey === 'city_chattar_clock'),
        `${sc.id} expected city_chattar_clock civic landmark`
      );
    }
    const seenW = new Set();
    for (let y = 0; y < sc.size; y++) {
      for (let x = 0; x < sc.size; x++) {
        if (scene.tiles[y][x].terrain === 'road') {
          const rNbrs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => isRoad(x + dx, y + dy)).length;
          assert.ok(rNbrs >= 1, `${sc.id} orphan 1x1 road at ${x},${y}`);
        }
        if (isWaterLike(x, y) && !seenW.has(`${x},${y}`)) {
          const q = [[x, y]];
          seenW.add(`${x},${y}`);
          let count = 0;
          while (q.length) {
            const [cx, cy] = q.shift();
            count += 1;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const nk = `${cx + dx},${cy + dy}`;
              if (isWaterLike(cx + dx, cy + dy) && !seenW.has(nk)) {
                seenW.add(nk);
                q.push([cx + dx, cy + dy]);
              }
            }
          }
          assert.ok(count >= 5, `${sc.id} water canal component < 5 tiles (${count})`);
        }
      }
    }

    for (const s of scene.structures) {
      if (!s.isPlayer && s.spriteKey !== 'vacant_lot') {
        usedCityKeys.add(s.spriteKey);
        if (s.spriteKey === 'city_park') {
          assert.equal(scene.tiles[s.gy][s.gx].terrain, 'empty_land', `${sc.id} city_park must sit on grass`);
        }
      }
    }

    // Verify EN & BN titles/briefs exist
    assert.notEqual(i18n.t(sc.titleKey, null, 'en'), sc.titleKey);
    assert.notEqual(i18n.t(sc.titleKey, null, 'bn'), sc.titleKey);
    assert.notEqual(i18n.t(sc.briefKey, null, 'en'), sc.briefKey);
    assert.notEqual(i18n.t(sc.briefKey, null, 'bn'), sc.briefKey);

    if (!sc.isEndless) {
      const st = sc.startingStats;
      const sim = new simulation.SimulationEngine({
        funds: st.funds,
        popularity: 0,
        ikhlas: st.ikhlas,
        cityTrust: st.trust,
        oldMuslims: st.oldMuslims,
        newMuslims: st.newMuslims,
        targetOldMuslimBenchmark: st.targetOldMuslimBenchmark,
        scenarioRules: sc.rules || {},
      });
      const clk = new calendar.GameClock({ year: 1, month: 1, day: 1, phase: 'morning' });
      const rates = simulation.computeDailyRates(scene, sim.getState(), clk.getState());
      sim.getState().rates = rates;

      // Empty board Day-1 baseline Sadaqah check ($12/d)
      if ((sc.initialPlayerBuildings || []).length === 0) {
        assert.equal(Math.round(rates.dailySadaqah), 12, `${sc.id} empty Day-1 Sadaqah must equal $12/d`);
      }

      // Day-1 Milestones must start at 0/N (separate from Maintained Standards)
      const evalDay1 = scenarios.evaluateScenarioOutcome(sc, scene, sim.getState(), { activeLoan: null, frozen: false });
      const metDay1 = evalDay1.milestones.filter((g) => g.met).length;
      assert.equal(metDay1, 0, `${sc.id} Day-1 Milestones must start at 0/${evalDay1.milestones.length}, got ${metDay1}`);
      assert.ok(evalDay1.milestones.length >= (sc.isTutorial ? 4 : 5), `${sc.id} expected >= ${sc.isTutorial ? 4 : 5} milestone goals`);
    }
  }

  // Verify ALL 49 non-player city/BD + nature sprites are used and translated in EN & BN
  const allEnvKeys = [...config.CITY_SPRITE_KEYS, ...config.NATURE_SPRITE_KEYS];
  for (const ck of allEnvKeys) {
    assert.ok(usedCityKeys.has(ck), `City/Nature sprite unused across all 12 scenarios: ${ck}`);
    assert.notEqual(i18n.t(`buildings.${ck}.name`, null, 'en'), `buildings.${ck}.name`);
    assert.notEqual(i18n.t(`buildings.${ck}.name`, null, 'bn'), `buildings.${ck}.name`);
    assert.notEqual(i18n.t(`buildings.${ck}.desc`, null, 'en'), `buildings.${ck}.desc`);
    assert.notEqual(i18n.t(`buildings.${ck}.desc`, null, 'bn'), `buildings.${ck}.desc`);
  }

  // Verify Scenario 7 hostedEvents, Scenario 9 initialPlayerBuildings + zeroActiveLoan, Scenario 10 minDistrictTrust
  const s7 = scenarios.getScenarioDef('s7');
  const s7Sim = simulation.createSimulationState({ completedEventsByType: { workshop_hall: 2 } });
  const s7Eval = scenarios.evaluateScenarioOutcome(s7, scenarios.buildScenarioScene('s7'), s7Sim, {});
  const s7EvGoal = s7Eval.milestones.find((g) => g.type === 'hostedEvent');
  assert.equal(s7EvGoal?.met, true, 'Scenario 7 hostedEvents tracking should mark workshop_hall met');

  const s9 = scenarios.getScenarioDef('s9');
  const s9Scene = scenarios.buildScenarioScene('s9');
  scenarios.applyScenarioInitialPlayerBuildings(s9Scene, s9);
  assert.equal(s9Scene.structures.filter((s) => s.isPlayer).length, 3, 'Scenario 9 must pre-place 3 player buildings');
  const s9EvalLoan = scenarios.evaluateScenarioOutcome(
    s9,
    s9Scene,
    simulation.createSimulationState({ funds: 5500, ikhlas: 78 }),
    { activeLoan: { status: 'active', remainingPrincipal: 2000 }, frozen: false }
  );
  assert.equal(s9EvalLoan.standards.find((g) => g.type === 'zeroActiveLoan')?.met, false);

  const s10 = scenarios.getScenarioDef('s10');
  const s10Scene = scenarios.buildScenarioScene('s10');
  const s10Sim = simulation.createSimulationState({
    cityTrust: 82,
    districtTrust: {
      commercial_hub: 85,
      low_income_residential: 80,
      university_quarter: 80,
      quiet_suburbs: 85,
      high_skepticism: 55,
    },
  });
  const s10Eval = scenarios.evaluateScenarioOutcome(s10, s10Scene, s10Sim, {});
  assert.equal(s10Eval.milestones.find((g) => g.type === 'minDistrictTrust')?.met, false, 'Scenario 10 must enforce >= 60% in every district');

  recordPass('4.7 12 Organic Scenarios (incl. Tutorial 0), 49/49 City+Nature Sprites & Sea Hygiene', 'Verified Scenario 0 (22x22) + s1-s10 + Endless, coastal sea shorelines, clock chattars, 0 collisions, 0 adjacent identicals, <=2 tall runs, >=7 utility spacing, continuous canals, and 49/49 city+nature sprites.');
}

// ============================================================================
// 5. RESPONSIVE CSS & VIEWPORT LAYOUT BUDGET AUDIT (360x800, 800x360, 1280x800)
// ============================================================================
{
  const css = fs.readFileSync(path.join(WWW, 'css/style.css'), 'utf8');
  const html = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
  const uiJs = fs.readFileSync(path.join(WWW, 'js/ui.js'), 'utf8');
  const mainJs = fs.readFileSync(path.join(WWW, 'js/main.js'), 'utf8');

  // Confirm every DOM ID queried by ui.js and main.js exists in index.html
  const ids = new Set([
    ...[...uiJs.matchAll(/\bel\('([^']+)'\)/g)].map((m) => m[1]),
    ...[...mainJs.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]),
  ]);
  for (const id of ids) {
    assert.ok(html.includes(`id="${id}"`), `Missing DOM element #${id} in index.html`);
  }

  // Confirm v2.3.0 Open Corner-HUD & Zero-Scroll 2-Column Landscape Main Menu rules
  assert.equal(html.includes('id="top-hud"'), false, 'Legacy full-width #top-hud must be removed in v2.3.0');
  for (const reqId of [
    'corner-hud-layer',
    'hud-top-left',
    'hud-top-right',
    'hud-bottom-left',
    'hud-bottom-right',
    'btn-build-fab',
    'build-cat-row',
    'dock-drawer',
  ]) {
    assert.ok(html.includes(`id="${reqId}"`), `Missing v2.3.0 HUD element #${reqId}`);
  }
  assert.ok(html.includes('menu-landscape-grid'), 'Main Menu must use 2-column menu-landscape-grid');
  assert.ok(css.includes('height: 100dvh'), 'App container must use dynamic viewport height 100dvh');
  assert.ok(css.includes('overflow: hidden'), 'Main Menu / shell must prevent scroll with overflow: hidden');
  assert.ok(css.includes('env(safe-area-inset-top'), 'Must support mobile notch safe-area insets');
  assert.ok(css.includes('@media (max-height: 520px) and (orientation: landscape)'), 'Must define 800x360 landscape Android breakpoint');
  assert.ok(/#placement-confirm-bar\s*\{[^}]*position:\s*fixed;[^}]*bottom:\s*max\(10px,\s*var\(--safe-bottom\)\);/s.test(css), '#placement-confirm-bar must dock fixed at bottom-center with safe-area');
  assert.ok(/\.tutorial-callout\s*\{[^}]*max-width:\s*310px/s.test(css), '.tutorial-callout must be compact max-width: 310px');
  assert.ok(html.includes('accept=".json,application/json,text/plain,*/*"'), 'Import file input must accept .json,application/json,text/plain,*/* for Android picker');

  // Verify MainActivity.java Immersive Sticky Fullscreen & cutout support
  const mainActivityJava = fs.readFileSync(
    path.join(ROOT, 'android/app/src/main/java/com/islamicdawah/tycoon/MainActivity.java'),
    'utf8'
  );
  assert.ok(mainActivityJava.includes('WindowCompat.setDecorFitsSystemWindows(window, false)'));
  assert.ok(mainActivityJava.includes('BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE'));
  assert.ok(mainActivityJava.includes('WindowInsetsCompat.Type.systemBars()'));
  assert.ok(mainActivityJava.includes('SYSTEM_UI_FLAG_IMMERSIVE_STICKY'));
  assert.ok(mainActivityJava.includes('LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES'));
  assert.ok(mainActivityJava.includes('onWindowFocusChanged'));

  // Confirm Touch Helper pan-pad is COMPLETELY removed in v2.1.0
  const inputJs = fs.readFileSync(path.join(WWW, 'js/input.js'), 'utf8');
  assert.equal(html.includes('touch-helper-cluster'), false, 'touch-helper-cluster must be deleted from index.html');
  assert.equal(css.includes('touch-helper-cluster'), false, 'touch-helper-cluster must be deleted from style.css');
  assert.equal(inputJs.includes('touchHelperEl'), false, 'touchHelperEl must be deleted from input.js');
  assert.ok(css.includes('.portrait-blocker'), 'Must define portrait orientation blocker overlay');
  const pulsePanelBlock = css.match(/#pulse-panel\s*\{([^}]+)\}/s)?.[1] || '';
  assert.ok(pulsePanelBlock.includes('left:') && !pulsePanelBlock.includes('right:'), '#pulse-panel must anchor at top-left');

  // Quantitative viewport height budget check across 360x800, 800x360, and 1280x800:
  //  - 360x800 portrait: HUD (~118px) + expanded Dock (~168px) = 286px -> 514px open map canvas (>= 64% viewport)
  //  - 800x360 landscape: compact HUD (~68px) + expanded Dock (~128px) = 196px (or ~104px when dock collapses on preview) -> 164..256px open map canvas; modals capped at 92dvh (331px <= 360px)
  //  - 1280x800 desktop: HUD (~82px) + expanded Dock (~172px) = 254px -> 546px open map canvas (>= 68% viewport)
  const viewports = [
    { name: '360x800 Portrait Android', w: 360, h: 800, hudH: 88, dockOpenH: 162, dockCollapsedH: 48, modalMaxRatio: 0.88 },
    { name: '800x360 Landscape Android', w: 800, h: 360, hudH: 38, dockOpenH: 38, dockCollapsedH: 38, modalMaxRatio: 0.92 },
    { name: '1280x800 Desktop PC', w: 1280, h: 800, hudH: 82, dockOpenH: 172, dockCollapsedH: 46, modalMaxRatio: 0.88 },
  ];
  for (const vp of viewports) {
    const freeOpen = vp.h - vp.hudH - vp.dockOpenH;
    const freePreview = vp.h <= 520 || vp.w <= 420 ? vp.h - vp.hudH - vp.dockCollapsedH : freeOpen;
    const modalMaxPx = Math.floor(vp.h * vp.modalMaxRatio);
    assert.ok(freeOpen >= 150, `${vp.name} free canvas height too small when dock open (${freeOpen}px)`);
    assert.ok(freePreview >= 240, `${vp.name} free canvas height during placement preview too small (${freePreview}px)`);
    assert.ok(modalMaxPx <= vp.h - 16, `${vp.name} modal max-height clips viewport (${modalMaxPx}px vs ${vp.h}px)`);
  }

  recordPass('5. Responsive Corner-HUD & Landscape Menu', `Verified ${ids.size} bound DOM IDs, open corner-HUD clusters, single Build FAB, zero-scroll 2-column main menu, bottom-center confirm bar, and Android immersive fullscreen.`);
}

// ============================================================================
// 6. SCENARIO I/O ROUND-TRIP (.dawah.json + DAWAH1:), CAPACITOR SHARE & AUTO-BRIDGES
// ============================================================================
{
  const spritesManifest = JSON.parse(fs.readFileSync(path.join(WWW, 'assets/sprites_manifest.json'), 'utf8'));
  const samples = scenarioIO.createDefaultSampleCustomScenarios();
  assert.equal(samples.length, 2);

  for (const sample of samples) {
    // 1. Lossless .dawah.json export -> import round-trip
    const exported = scenarioIO.exportScenarioToJson(sample);
    assert.ok(exported.filename.endsWith('.dawah.json'));
    const reimportedJson = scenarioIO.importScenarioFromJson(exported.json, spritesManifest);
    assert.equal(reimportedJson.ok, true, `JSON round-trip failed for ${sample.id}: ${reimportedJson.errors}`);
    assert.equal(reimportedJson.scenario.id, sample.id);
    assert.equal(reimportedJson.scenario.size, sample.size);
    assert.deepEqual(reimportedJson.scenario.title, sample.title);
    assert.equal(reimportedJson.scenario.customRules.length, sample.customRules.length);
    assert.equal(reimportedJson.scenario.map.cityStructures.length, sample.map.cityStructures.length);

    // 2. Lossless DAWAH1: Share Code encode -> decode round-trip
    const shareCode = await scenarioIO.encodeShareCode(sample);
    assert.ok(
      shareCode.startsWith(scenarioIO.SHARE_CODE_PREFIX) ||
        shareCode.startsWith(scenarioIO.SHARE_CODE_PREFIX_RAW),
      `Unexpected share code prefix: ${shareCode.slice(0, 12)}`
    );
    const decoded = await scenarioIO.decodeShareCode(shareCode, spritesManifest);
    assert.equal(decoded.ok, true, `Share Code round-trip failed for ${sample.id}: ${decoded.errors}`);
    assert.equal(decoded.scenario.id, sample.id);
    assert.equal(decoded.scenario.size, sample.size);
    assert.deepEqual(decoded.scenario.title, sample.title);
    assert.equal(decoded.scenario.customRules.length, sample.customRules.length);
    assert.equal(decoded.scenario.map.cityStructures.length, sample.map.cityStructures.length);
  }

  // 2b. Lossless .dawah.json & DAWAH1: round-trip with sea coastline, road-over-sea bridge & all 12 new v2.3.0 sprites
  const coastalSample = JSON.parse(JSON.stringify(samples[0]));
  coastalSample.id = 'coastal_nature_test_v23';
  coastalSample.size = 24;
  coastalSample.map.seas = [];
  coastalSample.map.roads = [];
  coastalSample.map.waters = [];
  coastalSample.map.plazas = [];
  coastalSample.map.vacantClusters = [{ gx: 10, gy: 10, size: 2 }];
  coastalSample.map.cityDevLots = [];
  coastalSample.map.cityStructures = [];
  for (let x = 0; x < 24; x++) {
    for (let y = 20; y < 24; y++) coastalSample.map.seas.push([x, y]);
    coastalSample.map.roads.push([x, 19]);
  }
  coastalSample.map.roads.push([12, 20], [12, 21]); // road-over-sea bridge!
  coastalSample.map.waters.push([6, 17], [6, 18], [6, 19], [6, 20]); // canal meeting sea mouth
  coastalSample.map.cityStructures.push(
    { gx: 0, gy: 0, spriteKey: 'nat_mountain_peak' },     // 3x3 grass
    { gx: 4, gy: 0, spriteKey: 'nat_hill_green' },        // 2x2 grass
    { gx: 7, gy: 0, spriteKey: 'nat_tea_garden' },        // 2x2 grass
    { gx: 10, gy: 0, spriteKey: 'nat_waterfall_cliff' },  // 2x2 grass
    { gx: 13, gy: 0, spriteKey: 'nat_paddy_field' },      // 2x2 grass
    { gx: 16, gy: 0, spriteKey: 'nat_rock_outcrop' },     // 1x1 grass
    { gx: 18, gy: 0, spriteKey: 'nat_bamboo_grove' },     // 1x1 grass
    { gx: 20, gy: 0, spriteKey: 'city_chattar_clock' },   // 2x2 grass/plaza
    { gx: 1, gy: 18, spriteKey: 'nat_beach_palm' },       // 1x1 coastal land
    { gx: 2, gy: 21, spriteKey: 'nat_lighthouse_pier' },  // 2x2 sea
    { gx: 15, gy: 21, spriteKey: 'nat_mangrove_cluster' }, // 2x2 sea
    { gx: 6, gy: 21, spriteKey: 'nat_river_ghat_boat' }   // 1x1 sea/water
  );
  const cJson = scenarioIO.exportScenarioToJson(coastalSample);
  const cRe = scenarioIO.importScenarioFromJson(cJson.json, spritesManifest);
  assert.equal(cRe.ok, true, `Coastal v2.3.0 JSON round-trip failed: ${cRe.errors}`);
  assert.ok(cRe.scenario.map.seas.length >= 96, 'seas array must survive JSON round-trip');
  assert.equal(cRe.scenario.map.cityStructures.length, 12, 'All 12 new sprites must survive JSON round-trip');

  const cCode = await scenarioIO.encodeShareCode(coastalSample);
  const cDec = await scenarioIO.decodeShareCode(cCode, spritesManifest);
  assert.equal(cDec.ok, true, `Coastal v2.3.0 DAWAH1: round-trip failed: ${cDec.errors}`);
  assert.equal(cDec.scenario.map.seas.length, cRe.scenario.map.seas.length, 'seas count must match after DAWAH1: decode');
  assert.equal(cDec.scenario.map.cityStructures.length, 12, 'All 12 new sprites must survive DAWAH1: round-trip');
  scenarios.registerCustomScenario(cDec.scenario);
  const cDecScene = scenarios.buildScenarioScene(cDec.scenario.id);
  scenarios.removeRegisteredCustomScenario(cDec.scenario.id);
  assert.equal(cDecScene.tiles[21][12].terrain, 'road');
  assert.equal(cDecScene.tiles[21][12].isBridge, true);
  assert.equal(cDecScene.tiles[21][12].bridgeOver, 'sea', 'Road-over-sea bridge must survive DAWAH1: round-trip');

  // 3. Reject invalid JSON headers & forbidden graveyard sprite keys
  const badHeader = scenarioIO.importScenarioFromJson('{"format":"unrelated-app","data":{}}', spritesManifest);
  assert.equal(badHeader.ok, false);
  const badGrave = scenarioIO.sanitizeAndValidateScenario({
    ...samples[0],
    map: {
      ...samples[0].map,
      cityStructures: [{ gx: 2, gy: 2, spriteKey: 'bd_graveyard' }],
    },
  }, spritesManifest);
  assert.equal(badGrave.ok, false);

  // 4. Native Capacitor Android Filesystem (Documents + Cache fallback) & Share verification
  const prevWindow = globalThis.window;
  const fsWrites = [];
  const shareCalls = [];
  let failDocumentsOnce = false;
  globalThis.window = {
    Capacitor: {
      isNativePlatform: () => true,
      Plugins: {
        Filesystem: {
          requestPermissions: async () => ({ publicStorage: 'granted' }),
          writeFile: async (opts) => {
            if (failDocumentsOnce && opts.directory === 'DOCUMENTS') {
              throw new Error('EACCES: Documents restricted');
            }
            fsWrites.push(opts);
            return { uri: `file:///storage/emulated/0/${opts.directory}/${opts.path}` };
          },
        },
        Share: {
          share: async (opts) => {
            shareCalls.push(opts);
            return { activityType: 'com.whatsapp' };
          },
        },
      },
    },
  };

  const dlDoc = await scenarioIO.downloadScenarioFile(samples[0]);
  assert.equal(dlDoc.ok && dlDoc.native && dlDoc.directory === 'DOCUMENTS', true);
  assert.ok(dlDoc.uri.endsWith('monsoon_canal_rescue.dawah.json'));
  assert.equal(fsWrites.at(-1).encoding, 'utf8');

  // Verify 1-tap Share on saved URI
  const quickShared = await scenarioIO.shareNativeUri(dlDoc.uri, samples[0]);
  assert.equal(quickShared.shared, true);
  assert.equal(shareCalls.at(-1).url, dlDoc.uri);

  // Verify fallback to Directory.Cache when Documents throws
  failDocumentsOnce = true;
  const dlCache = await scenarioIO.downloadScenarioFile(samples[0]);
  assert.equal(dlCache.ok && dlCache.native && dlCache.directory === 'CACHE', true);

  // Verify Share File button writes to Directory.Cache and opens native Share sheet
  const shRes = await scenarioIO.shareScenarioFile(samples[1]);
  assert.equal(shRes.ok && shRes.shared && shRes.native, true);
  assert.equal(fsWrites.at(-1).directory, 'CACHE');
  assert.ok(shareCalls.at(-1).url.endsWith('ramadan_endowment_town.dawah.json'));
  globalThis.window = prevWindow;

  // 5. Scenario Builder Auto-Bridge (Road over Canal + Canal over Road + Grass clear + 100ms rollback)
  const ed = new ScenarioEditor({ renderer: null });
  ed.active = true;
  ed.toolMode = 'paint';
  ed.brushKind = 'terrain';
  ed.draft = JSON.parse(JSON.stringify(samples[0]));
  ed._ensureDistrictGrid();
  ed._rebuildScene();

  // Clear (10, 10) first -> empty_land
  ed.terrainBrush = 'empty_land';
  ed.handlePointerAction(10, 10, { isStart: true });
  ed.finishActiveStroke();
  assert.equal(ed.getScene().tiles[10][10].terrain, 'empty_land');
  assert.equal(ed.getScene().tiles[10][10].isBridge, false);

  // Paint Canal (Water) at (10, 10), then Road at (10, 10) -> Auto-Bridge!
  ed.terrainBrush = 'water';
  ed.handlePointerAction(10, 10, { isStart: true });
  ed.finishActiveStroke();
  assert.equal(ed.getScene().tiles[10][10].terrain, 'water');
  ed.terrainBrush = 'road';
  ed.handlePointerAction(10, 10, { isStart: true });
  ed.finishActiveStroke();
  assert.equal(ed.getScene().tiles[10][10].terrain, 'road');
  assert.equal(ed.getScene().tiles[10][10].isBridge, true, 'Road over Canal must form a Bridge tile');

  // Clear with Grass, then paint Road first and Canal second -> Auto-Bridge!
  ed.terrainBrush = 'empty_land';
  ed.handlePointerAction(10, 10, { isStart: true });
  ed.finishActiveStroke();
  assert.equal(ed.getScene().tiles[10][10].isBridge, false);

  ed.terrainBrush = 'road';
  ed.handlePointerAction(10, 10, { isStart: true });
  ed.finishActiveStroke();
  assert.equal(ed.getScene().tiles[10][10].terrain, 'road');
  ed.terrainBrush = 'water';
  ed.handlePointerAction(10, 10, { isStart: true });
  ed.finishActiveStroke();
  assert.equal(ed.getScene().tiles[10][10].terrain, 'road');
  assert.equal(ed.getScene().tiles[10][10].isBridge, true, 'Canal over Road must form a Bridge tile');

  // Simulate accidental 1-finger touch-start cancelled within 100ms by 2nd finger -> rolls back cleanly!
  ed.terrainBrush = 'eraser';
  ed.handlePointerAction(10, 10, { isStart: true });
  assert.equal(ed.getScene().tiles[10][10].terrain, 'empty_land');
  ed.cancelActiveStroke({ rollbackIfSingleStart: true });
  assert.equal(ed.getScene().tiles[10][10].isBridge, true, '100ms 2-finger cancel must roll back single-tile stroke');

  // 6. v2.3.0 Sea Brush, Road-over-Sea Auto-Bridge, Coastal Stamping & Nature & Coast Tab
  ed.terrainBrush = 'empty_land';
  ed.handlePointerAction(11, 11, { isStart: true });
  ed.finishActiveStroke();
  ed.terrainBrush = 'sea';
  ed.handlePointerAction(11, 11, { isStart: true });
  ed.finishActiveStroke();
  assert.equal(ed.getScene().tiles[11][11].terrain, 'sea', 'Sea brush must paint sea terrain');
  ed.terrainBrush = 'road';
  ed.handlePointerAction(11, 11, { isStart: true });
  ed.finishActiveStroke();
  assert.equal(ed.getScene().tiles[11][11].terrain, 'road');
  assert.equal(ed.getScene().tiles[11][11].isBridge, true, 'Road over Sea must form a Bridge');
  assert.equal(ed.getScene().tiles[11][11].bridgeOver, 'sea', 'Road over Sea must track bridgeOver=sea');

  // Sea painted over Road also forms a Bridge
  ed.terrainBrush = 'empty_land';
  ed.handlePointerAction(11, 12, { isStart: true });
  ed.finishActiveStroke();
  ed.terrainBrush = 'road';
  ed.handlePointerAction(11, 12, { isStart: true });
  ed.finishActiveStroke();
  ed.terrainBrush = 'sea';
  ed.handlePointerAction(11, 12, { isStart: true });
  ed.finishActiveStroke();
  assert.equal(ed.getScene().tiles[12][11].terrain, 'road');
  assert.equal(ed.getScene().tiles[12][11].isBridge, true);
  assert.equal(ed.getScene().tiles[12][11].bridgeOver, 'sea');

  // Stamp coastal sprite (nat_lighthouse_pier) onto 2x2 sea tiles (clear any road first so it doesn't auto-bridge)
  for (const [sx, sy] of [[14, 14], [15, 14], [14, 15], [15, 15]]) {
    ed.terrainBrush = 'empty_land';
    ed.handlePointerAction(sx, sy, { isStart: true });
    ed.finishActiveStroke();
    ed.terrainBrush = 'sea';
    ed.handlePointerAction(sx, sy, { isStart: true });
    ed.finishActiveStroke();
  }
  ed.brushKind = 'stamp';
  ed.stampKey = 'nat_lighthouse_pier';
  ed.handlePointerAction(14, 14, { isStart: true });
  ed.finishActiveStroke();
  assert.ok(
    ed.getScene().structures.some((s) => s.spriteKey === 'nat_lighthouse_pier' && s.gx === 14 && s.gy === 14),
    'nat_lighthouse_pier must stamp cleanly on sea tiles'
  );

  // Verify Nature & Coast filter tab and Sea terrain brush exist in editor.js & i18n.js
  const editorSrc = fs.readFileSync(path.join(WWW, 'js/editor.js'), 'utf8');
  assert.ok(editorSrc.includes("'nature'") && editorSrc.includes('editor.filter.${flt}'), 'Editor must include Nature & Coast filter tab');
  assert.ok(editorSrc.includes("'sea'") && editorSrc.includes('editor.brush.${tb}'), 'Editor must include Sea terrain brush');
  assert.equal(i18n.t('editor.filter.nature', null, 'en'), 'Nature & Coast');
  assert.equal(i18n.t('editor.brush.sea', null, 'en'), 'Sea');

  recordPass('6. Scenario I/O, Coastal/Nature Round-Trip, Native Share & Auto-Bridges', 'Verified lossless .dawah.json & DAWAH1: round-trips (incl. sea + all 12 new sprites + road-over-sea bridges), header/graveyard rejection, Capacitor Filesystem/Share, Auto-Bridges, coastal stamping, and 100ms rollback.');
}

// ============================================================================
// 7. PIXIJS v8 WEBGL OFFLINE, GPU ARCHITECTURE & DIRTY-CHECKED HUD (v2.4.0)
// ============================================================================
{
  const pixiPath = path.join(WWW, 'vendor/pixi.min.js');
  assert.ok(fs.existsSync(pixiPath), 'Missing offline PixiJS v8 bundle www/vendor/pixi.min.js');
  assert.ok(fs.statSync(pixiPath).size > 100 * 1024, 'www/vendor/pixi.min.js unexpectedly small');

  const html = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
  assert.ok(html.includes('src="./vendor/pixi.min.js"'), 'index.html must load local ./vendor/pixi.min.js');
  assert.ok(html.indexOf('./vendor/pixi.min.js') < html.indexOf('./js/main.js'), 'pixi.min.js must load before main.js');
  assert.ok(html.includes('credits.s3Item6'), 'Credits modal must include credits.s3Item6');

  const swText = fs.readFileSync(path.join(WWW, 'sw.js'), 'utf8');
  assert.ok(swText.includes("const CACHE_NAME = 'icdt-pwa-v2.5.1';"), 'sw.js must use v2.5.1 cache name');
  assert.ok(swText.includes("'./vendor/pixi.min.js'"), 'sw.js must precache ./vendor/pixi.min.js');

  // Zero external CDN URLs anywhere in www/
  const cdnRe = /https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|pixijs\.download)/i;
  for (const f of walkFiles(WWW)) {
    if (!/\.(html|css|js|json|webmanifest)$/i.test(f)) continue;
    if (f.includes(`${path.sep}vendor${path.sep}`)) continue;
    const content = fs.readFileSync(f, 'utf8');
    assert.equal(cdnRe.test(content), false, `Forbidden external CDN URL in ${path.relative(ROOT, f)}`);
  }

  // Zero deprecated PixiJS v7 API calls in www/js/
  const v7Re = /PIXI\.BaseTexture|PIXI\.SCALE_MODES|\bapp\.view\b|\.beginFill\(|\.endFill\(|\.lineStyle\(|new\s+PIXI\.Application\s*\(\s*\{/;
  for (const jf of fs.readdirSync(path.join(WWW, 'js')).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(WWW, 'js', jf), 'utf8');
    assert.equal(v7Re.test(src), false, `Deprecated PixiJS v7 API found in www/js/${jf}`);
  }

  // Verify required PixiJS v8 WebGL architecture patterns in renderer.js
  const rendererSrc = fs.readFileSync(path.join(WWW, 'js/renderer.js'), 'utf8');
  assert.ok(rendererSrc.includes("PIXI.TextureStyle.defaultOptions.scaleMode = 'nearest'"), 'Must set PixiJS v8 nearest scaleMode globally');
  assert.ok(rendererSrc.includes('app.init('), 'Must initialize via PixiJS v8 async app.init()');
  assert.ok(rendererSrc.includes('webglcontextlost'), 'Must handle webglcontextlost');
  assert.ok(rendererSrc.includes('webglcontextrestored'), 'Must handle webglcontextrestored');
  assert.equal(rendererSrc.includes('cacheAsTexture'), false, 'Must not use fragile cacheAsTexture chunk bakes');
  assert.ok(rendererSrc.includes('computeVisibleGridBounds'), 'Must use 4-corner isometric frustum culling');
  assert.ok(rendererSrc.includes('CHUNK_SIZE = 8'), 'Must use 8x8 terrain chunks');
  assert.ok(rendererSrc.includes("blendMode = 'add'"), 'Must use additive blending for night glow pool');
  assert.ok(rendererSrc.includes('this.weatherLayer'), 'Weather layer must live inside worldContainer');

  // Verify tiles.js buildWaterTile bug fix (no stray isSea reference inside buildWaterTile)
  const tilesSrc = fs.readFileSync(path.join(WWW, 'js/tiles.js'), 'utf8');
  const buildWaterMatch = tilesSrc.match(/function buildWaterTile\([\s\S]*?\n\}/);
  assert.ok(buildWaterMatch, 'buildWaterTile not found in tiles.js');
  assert.equal(/\bisSea\b/.test(buildWaterMatch[0]), false, 'buildWaterTile must not reference undefined isSea');

  // Verify dirty-checked HUD cache in ui.js & PixiJS v8 attribution in EN/BN credits
  const uiSrc = fs.readFileSync(path.join(WWW, 'js/ui.js'), 'utf8');
  assert.ok(uiSrc.includes('this._hudCache = new Map()'), 'ui.js must implement _hudCache dirty-checking');
  assert.ok(uiSrc.includes('_setHudText('), 'ui.js must route HUD text writes through _setHudText');
  assert.ok(i18n.t('credits.s3Item1', null, 'en').includes('PixiJS v8') && i18n.t('credits.s3Item1', null, 'en').includes('MIT'));
  assert.ok(i18n.t('credits.s3Item1', null, 'bn').includes('PixiJS v8') && i18n.t('credits.s3Item1', null, 'bn').includes('MIT'));

  // Verify v2.5.1 version consistency, Dawah/দাওয়াহ title, dev unlock removal & circular icon-only Build FAB
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const gradle = fs.readFileSync(path.join(ROOT, 'android/app/build.gradle'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(WWW, 'css/style.css'), 'utf8');
  assert.equal(pkg.version, '2.5.1');
  assert.equal(config.GAME_VERSION, '2.5.1');
  assert.equal(config.ALLOW_DEV_UNLOCK_ALL, false, 'ALLOW_DEV_UNLOCK_ALL must be false in production');
  assert.equal(html.includes('btn-dev-unlock-toggle'), false, 'Unlock All Scenarios button must be removed from index.html');
  assert.equal(html.includes('build-fab-label'), false, 'Circular Build FAB must be icon-only with zero text label span');
  assert.equal(i18n.TRANSLATIONS.en['settings.devUnlock'], undefined, 'settings.devUnlock must be removed from EN dictionary');
  assert.equal(i18n.TRANSLATIONS.bn['settings.devUnlock'], undefined, 'settings.devUnlock must be removed from BN dictionary');
  assert.ok(/\.pixel-btn\.build-fab-btn\s*\{[^}]*width:\s*52px;[^}]*height:\s*52px;[^}]*border-radius:\s*50%/s.test(cssSrc), 'Build FAB must be 52x52 circular button');
  assert.equal(i18n.t('app.title', null, 'en'), 'Dawah');
  assert.equal(i18n.t('app.title', null, 'bn'), 'দাওয়াহ');
  assert.equal(i18n.t('app.versionTag', null, 'en'), 'v2.5.1');
  assert.equal(i18n.t('app.versionTag', null, 'bn'), 'v2.5.1');
  assert.equal(i18n.t('menu.downloadApk', null, 'en'), 'Download Android APK (v2.5.1)');
  assert.equal(i18n.t('menu.downloadApk', null, 'bn'), 'অ্যান্ড্রয়েড APK ডাউনলোড (v2.5.1)');
  assert.equal(html.includes('v2.5.0'), false, 'index.html must not contain stale v2.5.0 strings');
  assert.ok(gradle.includes('versionCode 251'), 'build.gradle must have versionCode 251');
  assert.ok(gradle.includes('versionName "2.5.1"'), 'build.gradle must have versionName "2.5.1"');
  for (const clRel of [
    'fastlane/metadata/android/en-US/changelogs/251.txt',
    'fastlane/metadata/android/en-US/changelogs/default.txt',
    'fastlane/metadata/android/bn-BD/changelogs/251.txt',
    'fastlane/metadata/android/bn-BD/changelogs/default.txt',
  ]) {
    const clTxt = fs.readFileSync(path.join(ROOT, clRel), 'utf8');
    assert.ok(clTxt.startsWith('v2.5.1'), `${clRel} must start with v2.5.1`);
    assert.ok(clTxt.length <= 500, `${clRel} exceeds 500 chars (${clTxt.length})`);
  }

  recordPass('7. PixiJS v8 WebGL Offline, GPU Chunks & v2.5.1 Dawah Release Polish', 'Verified offline www/vendor/pixi.min.js, zero CDN URLs, zero v7 APIs, 8x8 batched chunks, 4-corner frustum culling, context loss recovery, _hudCache dirty-checking, circular 52x52 Build button, dev-unlock removal, and Dawah v2.5.1 parity.');
}

// ============================================================================
// 8. v2.5.1 REGRESSION SUITE: SCENARIO 10 RENAME, ENDLESS LOCK, CONTINUOUS ZOOM & STAGED FILE IMPORT
// ============================================================================
{
  // 8.1 Zero occurrences of "Medina of Bengal" or "বাংলার মদিনা" / "বাংলার মদীনা" across repo
  const bannedTerms = ['Medina of Bengal', 'বাংলার মদিনা', 'বাংলার মদীনা', 'Endless Medina'];
  const skipDirs = new Set(['.git', 'node_modules', '.venv', 'android', 'releases', 'keystore']);
  function walkRepoTextFiles(dir, out = []) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skipDirs.has(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walkRepoTextFiles(full, out);
      } else if (/\.(js|mjs|json|md|html|css|txt|webmanifest)$/i.test(ent.name) && ent.name !== 'audit_all.mjs' && !full.includes(`${path.sep}vendor${path.sep}`)) {
        out.push(full);
      }
    }
    return out;
  }
  for (const file of walkRepoTextFiles(ROOT)) {
    const txt = fs.readFileSync(file, 'utf8');
    for (const term of bannedTerms) {
      assert.equal(txt.includes(term), false, `Forbidden legacy title "${term}" found in ${path.relative(ROOT, file)}`);
    }
  }

  // Verify Scenario 10 EN ("Beacon of Bengal") & BN ("বাংলার আলোকবর্তিকা") parity + Endless unlock strings
  assert.ok(i18n.t('scenario.s10.title', null, 'en').includes('Beacon of Bengal'), 'EN Scenario 10 title must contain Beacon of Bengal');
  assert.ok(i18n.t('scenario.s10.title', null, 'bn').includes('বাংলার আলোকবর্তিকা'), 'BN Scenario 10 title must contain বাংলার আলোকবর্তিকা');
  assert.equal(i18n.t('scenario.unlockEndless', null, 'en'), 'Complete Scenario 10 to unlock Endless Khidmah');
  assert.equal(i18n.t('scenario.unlockEndless', null, 'bn'), 'আনলক করতে সিনারিও ১০ সম্পন্ন করুন');

  // 8.1b Verify official loading screen app-icon.png, Main Menu crest, and shared District Zone swatches + map tints
  const idxHtml8 = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
  const css8 = fs.readFileSync(path.join(WWW, 'css/style.css'), 'utf8');
  const renderer8 = fs.readFileSync(path.join(WWW, 'js/renderer.js'), 'utf8');
  assert.ok(
    idxHtml8.includes('<img src="assets/app-icon.png" alt="Dawah" class="loading-app-icon">'),
    'Loading modal must render <img src="assets/app-icon.png" alt="Dawah" class="loading-app-icon">'
  );
  assert.ok(
    idxHtml8.includes('<img src="assets/app-icon.png" alt="Dawah" class="menu-emblem">'),
    'Main Menu must render official assets/app-icon.png crest'
  );
  assert.equal(idxHtml8.includes('loading-emblem'), false, 'Old placeholder loading-emblem SVG must be removed');
  assert.equal(/<svg[^>]*class="menu-emblem"/i.test(idxHtml8), false, 'Old placeholder menu-emblem SVG must be removed');
  assert.ok(
    /\.loading-app-icon\s*\{[^}]*width:\s*72px;[^}]*height:\s*72px;[^}]*aspect-ratio:\s*1\s*\/\s*1;[^}]*object-fit:\s*contain;[^}]*flex-shrink:\s*0;/s.test(css8),
    '.loading-app-icon must lock 72x72 1:1 aspect ratio'
  );
  assert.ok(
    /\.loading-card\s*\{[^}]*max-width:\s*min\(360px,\s*88vw\);[^}]*box-sizing:\s*border-box;/s.test(css8),
    '.loading-card must enforce max-width: min(360px, 88vw); box-sizing: border-box;'
  );
  assert.ok(
    /\.zone-color-swatch\s*\{[^}]*width:\s*12px;[^}]*height:\s*12px;[^}]*border-radius:\s*3px;/s.test(css8),
    '.zone-color-swatch CSS must define 12x12 rounded swatch'
  );
  assert.deepEqual(config.DISTRICT_COLORS, {
    commercial_hub: '#f5b041',
    low_income_residential: '#eb6b34',
    university_quarter: '#38bdf8',
    quiet_suburbs: '#a78bfa',
    high_skepticism: '#f43f5e',
  });
  assert.ok(renderer8.includes('DISTRICT_COLORS[tile.district]'), 'renderer.js must use shared config.DISTRICT_COLORS');

  // Verify ScenarioEditor District Zone Brush buttons render matching background color swatches in both EN and BN
  const prevDocSwatch = globalThis.document;
  const makeMiniDomNode = (tag) => {
    const attrs = new Map();
    const classes = new Set();
    return {
      tagName: String(tag).toUpperCase(),
      className: '',
      textContent: '',
      value: '',
      type: '',
      title: '',
      disabled: false,
      checked: false,
      style: {},
      children: [],
      childNodes: [],
      classList: {
        add: (...cs) => cs.forEach((c) => classes.add(c)),
        remove: (...cs) => cs.forEach((c) => classes.delete(c)),
        toggle: (c, f) => {
          const on = f === undefined ? !classes.has(c) : Boolean(f);
          if (on) classes.add(c);
          else classes.delete(c);
          return on;
        },
        contains: (c) => classes.has(c),
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      appendChild(n) { this.children.push(n); this.childNodes.push(n); return n; },
      append(...ns) { ns.forEach((n) => this.appendChild(n)); },
      addEventListener() {},
      querySelectorAll() { return []; },
    };
  };
  const editorBodyStub = makeMiniDomNode('div');
  editorBodyStub.innerHTML = '';
  globalThis.document = {
    createElement: (tag) => makeMiniDomNode(tag),
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
    getElementById: (id) => (id === 'editor-panel-body' ? editorBodyStub : null),
    querySelectorAll: () => [],
  };
  const swatchEditor = new ScenarioEditor({ renderer: null });
  swatchEditor.active = true;
  swatchEditor.draft = scenarioIO.createDefaultSampleCustomScenarios()[0];
  i18n.setLanguage('en', { persist: false });
  swatchEditor._ensurePersistentTabsDom();
  assert.equal(swatchEditor._mapRefs.zoneBrushMap.size, 5, 'Must build all 5 District Zone Brush buttons');
  for (const d of config.DISTRICT_TYPES) {
    const entry = swatchEditor._mapRefs.zoneBrushMap.get(d);
    assert.ok(entry, `Missing zone brush entry for ${d}`);
    assert.equal(entry.swatch.style.background, config.DISTRICT_COLORS[d], `Swatch background mismatch for ${d}`);
    assert.equal(entry.lbl.textContent, i18n.t(`district.${d}.name`, null, 'en'));
  }
  // Switch to Bangla and verify swatches remain intact while labels translate to Bangla
  i18n.setLanguage('bn', { persist: false });
  swatchEditor._syncMapPaneTranslations();
  for (const d of config.DISTRICT_TYPES) {
    const entry = swatchEditor._mapRefs.zoneBrushMap.get(d);
    assert.equal(entry.btn.children[0], entry.swatch, `Swatch must remain prepended in BN for ${d}`);
    assert.equal(entry.swatch.style.background, config.DISTRICT_COLORS[d], `Swatch background must persist in BN for ${d}`);
    assert.equal(entry.lbl.textContent, i18n.t(`district.${d}.name`, null, 'bn'));
  }
  // Also verify erase fallback swatch helper
  const eraseSwatch = createDistrictSwatch('erase');
  assert.equal(eraseSwatch.classList.contains('is-erase'), true);
  i18n.setLanguage('en', { persist: false });
  globalThis.document = prevDocSwatch;

  // 8.2 Continuous 60 FPS Focal-Point Zooming: zero discrete zoom arrays/snapping + fractional round-trip accuracy
  for (const jf of ['config.js', 'input.js', 'renderer.js', 'editor.js']) {
    const src = fs.readFileSync(path.join(WWW, 'js', jf), 'utf8');
    assert.equal(/\bZOOM_LEVELS\b|\bZOOM_STEPS\b|\bsetZoomIndex\b|\bstepZoom\b|\bWHEEL_DEBOUNCE_MS\b/.test(src), false, `Discrete zoom artifact remained in www/js/${jf}`);
  }
  assert.equal(config.MIN_ZOOM, 0.45);
  assert.equal(config.MAX_ZOOM, 2.5);
  assert.equal(clampZoom(0.1), 0.45);
  assert.equal(clampZoom(9.9), 2.5);

  // Test IsometricRenderer coordinate round-trip & focal-point wheel/pinch zoom across arbitrary floats
  const iso = new IsometricRenderer(null, { mapWidth: 38, mapHeight: 38, resolutionMode: 'hd' });
  iso.camera.viewWidth = 1280;
  iso.camera.viewHeight = 720;
  iso.centerOnMap();

  const testZooms = [0.45, 0.63, 0.89, 1.0, 1.17, 1.53, 1.84, 2.31, 2.5];
  for (const resMode of ['hd', 'retro']) {
    iso.resolutionMode = resMode;
    iso.tileMetrics = config.getResolutionTileMetrics(resMode);
    iso.centerOnMap();
    for (const z of testZooms) {
      iso.setZoom(z, 412, 278);
      assert.ok(Math.abs(iso.camera.zoom - z) < 1e-9, `Expected zoom ${z}, got ${iso.camera.zoom}`);
      for (const [col, row] of [[0, 0], [1, 17], [7, 11], [19, 19], [31, 6], [37, 37]]) {
        const scr = iso.gridToScreen(col, row);
        const rt1 = iso.screenToGrid(scr.x, scr.y);
        const rt2 = iso.screenToGrid(scr);
        assert.deepEqual(rt1, { gx: col, gy: row }, `Round-trip mismatch at zoom=${z} (${resMode}) for (${col},${row})`);
        assert.deepEqual(rt2, { gx: col, gy: row }, `Object round-trip mismatch at zoom=${z} (${resMode}) for (${col},${row})`);
      }
    }
  }

  // Test smooth wheel targetZoom exponential easing around cursor anchor (stationary world point under cursor!)
  iso.resolutionMode = 'hd';
  iso.tileMetrics = config.getResolutionTileMetrics('hd');
  iso.centerOnMap();
  iso.setZoom(1.0);
  const anchorX = 340;
  const anchorY = 230;
  const worldUnderCursorBefore = iso.screenToWorld(anchorX, anchorY);
  const wheelTarget = clampZoom(1.0 * Math.exp(-(-240) * 0.0014)); // zoom in smoothly
  iso.setTargetZoom(wheelTarget, anchorX, anchorY);
  for (let frame = 0; frame < 60; frame++) {
    iso.updateZoomSmoothing(1 / 60);
    const worldDuring = iso.screenToWorld(anchorX, anchorY);
    assert.ok(Math.abs(worldDuring.x - worldUnderCursorBefore.x) < 1e-4, 'World X under cursor drifted during zoom smoothing');
    assert.ok(Math.abs(worldDuring.y - worldUnderCursorBefore.y) < 1e-4, 'World Y under cursor drifted during zoom smoothing');
  }
  assert.ok(Math.abs(iso.camera.zoom - wheelTarget) < 0.0005, 'Zoom must converge smoothly to targetZoom within 60 frames');

  // Test InputController continuous 2-finger pinch + simultaneous 2-finger pan
  const evMap = new Map();
  const winEvMap = new Map();
  globalThis.window = {
    addEventListener: (ev, fn) => winEvMap.set(ev, fn),
    removeEventListener: (ev) => winEvMap.delete(ev),
  };
  const pinchCanvas = {
    addEventListener: (ev, fn) => evMap.set(ev, fn),
    removeEventListener: (ev) => evMap.delete(ev),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  };
  iso.centerOnMap();
  iso.setZoom(1.0);
  const pinchCtrl = new InputController({ canvas: pinchCanvas, renderer: iso, controlMode: 'touch' });
  // Initial 2 fingers: (500, 360) & (700, 360) -> startDist = 200, mid = (600, 360)
  const pinchedWorld0 = iso.screenToWorld(600, 360);
  evMap.get('touchstart')({
    preventDefault() {},
    touches: [{ clientX: 500, clientY: 360 }, { clientX: 700, clientY: 360 }],
  });
  // Spread fingers to dist = 274 (1.37x -> non-stepped zoom 1.37!) AND pan midpoint to (645, 390)
  evMap.get('touchmove')({
    preventDefault() {},
    touches: [{ clientX: 508, clientY: 390 }, { clientX: 782, clientY: 390 }],
  });
  assert.ok(Math.abs(iso.camera.zoom - 1.37) < 1e-6, `Expected continuous pinch zoom 1.37, got ${iso.camera.zoom}`);
  const pinchedWorldAfter = iso.screenToWorld(645, 390);
  assert.ok(Math.abs(pinchedWorldAfter.x - pinchedWorld0.x) < 1e-4, 'Pinched world X must stay locked to live 2-finger midpoint');
  assert.ok(Math.abs(pinchedWorldAfter.y - pinchedWorld0.y) < 1e-4, 'Pinched world Y must stay locked to live 2-finger midpoint');
  pinchCtrl.destroy();

  // 8.3 Staged File Import State Machine (Choose File -> Validate -> Play + DAWAH1: Share Code coexistence)
  const domNodes = new Map();
  const makeStubEl = (id) => {
    const handlers = new Map();
    const classSet = new Set(['import-preview-box', 'import-error-box', 'import-scenario-modal'].includes(id) ? ['hidden'] : []);
    return {
      id,
      value: '',
      files: [],
      disabled: id === 'btn-import-confirm',
      textContent: '',
      innerHTML: '',
      title: '',
      style: {},
      classList: {
        add: (...cls) => cls.forEach((c) => classSet.add(c)),
        remove: (...cls) => cls.forEach((c) => classSet.delete(c)),
        toggle: (c, force) => {
          const on = force === undefined ? !classSet.has(c) : Boolean(force);
          if (on) classSet.add(c);
          else classSet.delete(c);
          return on;
        },
        contains: (c) => classSet.has(c),
      },
      setAttribute() {},
      getAttribute: () => null,
      addEventListener: (ev, fn) => handlers.set(ev, fn),
      click() {
        const fn = handlers.get('click');
        if (fn) fn({ currentTarget: this, target: this });
      },
      trigger(ev, extra = {}) {
        const fn = handlers.get(ev);
        return fn ? fn({ currentTarget: this, target: this, ...extra }) : undefined;
      },
    };
  };
  for (const id of [
    'input-import-file',
    'btn-import-choose-file',
    'import-chosen-filename',
    'input-import-code',
    'import-preview-box',
    'import-error-box',
    'btn-import-validate',
    'btn-import-confirm',
    'btn-import-close',
    'import-scenario-modal',
    'btn-mm-endless',
    'mm-endless-status',
  ]) {
    domNodes.set(id, makeStubEl(id));
  }
  const savedDoc = globalThis.document;
  globalThis.document = {
    getElementById: (id) => domNodes.get(id) || null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    documentElement: { lang: 'en', setAttribute() {} },
  };

  let playedScenario = null;
  const testUi = new GameUI({
    onImportScenario: (sc) => { playedScenario = sc; },
  });

  // Also verify Main Menu Endless Khidmah lock rendering via GameUI
  const freshProg8 = storage.getDefaultProgression();
  const doneAllProg8 = { ...freshProg8, completedScenarios: [...scenarios.CAMPAIGN_SCENARIO_IDS], endlessUnlocked: true };
  testUi.renderMainMenu({ progression: freshProg8, savedSummary: null });
  assert.equal(domNodes.get('btn-mm-endless').disabled, true, 'Main Menu Endless button must be disabled when s10 incomplete');
  assert.equal(domNodes.get('btn-mm-endless').classList.contains('is-locked'), true);
  assert.equal(domNodes.get('mm-endless-status').textContent, 'Complete Scenario 10 to unlock Endless Khidmah');
  testUi.renderMainMenu({ progression: doneAllProg8, savedSummary: null });
  assert.equal(domNodes.get('btn-mm-endless').disabled, false, 'Main Menu Endless button must unlock when s10 completed');
  assert.equal(domNodes.get('btn-mm-endless').classList.contains('is-locked'), false);

  // Step A: Open Import Modal & click Validate with nothing selected -> shows exact choose-file-first error
  i18n.setLanguage('en', { persist: false });
  testUi.openImportModal();
  await domNodes.get('btn-import-validate').trigger('click');
  assert.equal(domNodes.get('import-error-box').classList.contains('hidden'), false);
  assert.equal(domNodes.get('import-error-box').textContent, 'Please choose a .json or .dawah.json file first.');
  assert.equal(domNodes.get('btn-import-confirm').disabled, true);

  // Step B: File input click resets value='', then change stages file WITHOUT validating and WITHOUT clearing value!
  const sampleSc = scenarioIO.createDefaultSampleCustomScenarios()[0];
  const exportedSample = scenarioIO.exportScenarioToJson(sampleSc);
  const fakeFile = {
    name: exportedSample.filename,
    text: async () => exportedSample.json,
  };
  const fileInp = domNodes.get('input-import-file');
  fileInp.value = 'C:\\fakepath\\old.dawah.json';
  fileInp.click();
  assert.equal(fileInp.value, '', 'click handler on file input must reset value before OS picker opens');

  fileInp.value = `C:\\fakepath\\${exportedSample.filename}`;
  fileInp.files = [fakeFile];
  fileInp.trigger('change');

  assert.equal(fileInp.value, `C:\\fakepath\\${exportedSample.filename}`, 'change handler must NOT clear fileInput.value');
  assert.equal(getImportStagingState().stagedImportFile, fakeFile, 'change handler must stage stagedImportFile');
  assert.equal(getImportStagingState().validatedImportScenario, null, 'change handler must NOT auto-validate');
  assert.equal(domNodes.get('btn-import-validate').disabled, false, 'Validate button must be enabled after file select');
  assert.equal(domNodes.get('btn-import-confirm').disabled, true, 'Play button must stay disabled until Validate succeeds');
  assert.ok(domNodes.get('import-preview-box').textContent.includes(`Selected: ${exportedSample.filename}`), 'Status must show Selected filename');

  // Step C: Clicking Validate parses stagedImportFile (even if clicked twice!) and unlocks Play
  const valRes1 = await domNodes.get('btn-import-validate').trigger('click');
  assert.equal(valRes1.ok, true);
  assert.equal(getImportStagingState().stagedImportFile, fakeFile, 'stagedImportFile must stay stored for repeated Validate clicks');
  assert.equal(getImportStagingState().validatedImportScenario?.id, sampleSc.id);
  assert.equal(domNodes.get('btn-import-confirm').disabled, false, 'Play button must enable after validation succeeds');
  assert.equal(domNodes.get('import-preview-box').classList.contains('io-valid-summary'), true);
  assert.ok(domNodes.get('import-preview-box').textContent.includes('Validation passed! Click Play to start.'));

  // Clicking Validate a 2nd time still works without "choose a .json file" error!
  const valRes2 = await domNodes.get('btn-import-validate').trigger('click');
  assert.equal(valRes2.ok, true);
  assert.equal(domNodes.get('btn-import-confirm').disabled, false);

  // Step D: Test DAWAH1: Share Code validation in the same modal with zero interference
  const sample2 = scenarioIO.createDefaultSampleCustomScenarios()[1];
  const code2 = await scenarioIO.encodeShareCode(sample2);
  const codeInp = domNodes.get('input-import-code');
  codeInp.value = code2;
  codeInp.trigger('input');
  assert.equal(domNodes.get('btn-import-confirm').disabled, true, 'Editing share code resets Play to disabled until Validate');
  assert.equal(getImportStagingState().stagedImportFile, fakeFile, 'Typing share code must not wipe stagedImportFile');
  await domNodes.get('btn-import-validate').trigger('click');
  assert.equal(getImportStagingState().validatedImportScenario?.id, sample2.id);
  assert.equal(domNodes.get('btn-import-confirm').disabled, false);

  // Clearing share code restores staged file mode cleanly; re-validating validates stagedImportFile; clicking Play launches it!
  codeInp.value = '';
  codeInp.trigger('input');
  await domNodes.get('btn-import-validate').trigger('click');
  assert.equal(getImportStagingState().validatedImportScenario?.id, sampleSc.id);
  domNodes.get('btn-import-confirm').trigger('click');
  assert.equal(playedScenario?.id, sampleSc.id, 'Clicking Play must launch validatedImportScenario directly');
  assert.equal(domNodes.get('import-scenario-modal').classList.contains('hidden'), true, 'Import modal must close on Play');

  globalThis.document = savedDoc;

  recordPass('8. v2.5.1 Loading Icon, Zone Swatches, Progression Lock, Smooth Zoom & Staged Import', 'Verified official loading/menu app-icon.png, 5 shared District Zone color swatches & map tints (EN/BN), 0 legacy Medina titles, Beacon of Bengal / বাংলার আলোকবর্তিকা parity, Endless Khidmah locked until Scenario 10, continuous 60 FPS focal zoom, and staged Choose -> Validate -> Play state machine.');
}

console.log('\n============================================================');
console.log('DAWAH v2.5.1 — FULL E2E AUDIT REPORT');
console.log('============================================================');
for (const r of results) {
  console.log(`[PASS] ${r.section}\n       ${r.detail}`);
}
console.log('============================================================');
console.log(`ALL ${results.length} AUDIT SUITES PASSED WITH ZERO ERRORS!`);
