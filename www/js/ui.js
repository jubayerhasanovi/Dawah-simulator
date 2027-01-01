/**
 * Complete Mobile-First & Desktop-Friendly User Interface Controller
 * for Islamic Community & Dawah Tycoon.
 *
 * Non-negotiable design invariants:
 *  - Strictly ZERO Tasweer (only geometric/architectural SVG icons: dome, crescent, coin, book, calendar, pillar, gear, star).
 *  - Strictly ZERO Audio / Sound / Mute UI.
 *  - 100% Bilingual ('en' / '$' and 'bn' / '৳') live switching across all screens and modals.
 *  - Guided vs. Classic difficulty enforcement (Pulse log, toast & pre-placement warnings suppressed in Classic).
 */

import * as config from './config.js';
import * as assets from './assets.js';
import * as i18n from './i18n.js';
import * as calendar from './calendar.js';
import * as placement from './placement.js';
import * as simulation from './simulation.js';
import * as bankMod from './bank.js';
import * as scenarios from './scenarios.js';
import * as scenarioIO from './scenario_io.js';
import * as achievements from './achievements.js';
import { haptics } from './haptics.js';

// Strictly tasweer-free geometric/architectural 16-bit SVG icons (16x16 viewBox)
export const ICONS = Object.freeze({
  dome: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 2 L12 6 L12 14 L4 14 L4 6 Z" fill="currentColor"/><rect x="6" y="9" width="4" height="5" fill="#091119"/></svg>',
  coin: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2"/><rect x="7" y="4" width="2" height="8" fill="currentColor"/></svg>',
  crescent: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10.5 2C6.8 2 4 4.9 4 8.5C4 12.1 6.8 14.5 10.5 14.5C7.9 13.7 6.5 11.4 6.5 8.5C6.5 5.6 7.9 2.9 10.5 2Z" fill="#7cd8ff"/></svg>',
  rubElHizb: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="3.5" y="3.5" width="9" height="9" fill="none" stroke="#7cd8ff" stroke-width="1.4"/><rect x="3.5" y="3.5" width="9" height="9" transform="rotate(45 8 8)" fill="none" stroke="#7cd8ff" stroke-width="1.4"/><path d="M8 11 L8 5 M8 7 L10.5 5.5 M8 8 L5.5 6.5" stroke="#a8f0c6" stroke-width="1.4" fill="none"/></svg>',
  spark: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><polygon points="8,1 10,6 15,8 10,10 8,15 6,10 1,8 6,6" fill="currentColor"/></svg>',
  star8: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="3" y="3" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="3" y="3" width="10" height="10" transform="rotate(45 8 8)" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  book: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 3 L8 4 L8 13 L2 12 Z M14 3 L8 4 L8 13 L14 12 Z" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  calendar: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2" y="3" width="12" height="11" fill="none" stroke="currentColor" stroke-width="1.6"/><line x1="2" y1="7" x2="14" y2="7" stroke="currentColor" stroke-width="1.6"/><line x1="5" y1="1" x2="5" y2="4" stroke="currentColor" stroke-width="1.6"/><line x1="11" y1="1" x2="11" y2="4" stroke="currentColor" stroke-width="1.6"/></svg>',
  sun: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="3.5" fill="currentColor"/><line x1="8" y1="1" x2="8" y2="3" stroke="currentColor" stroke-width="1.6"/><line x1="8" y1="13" x2="8" y2="15" stroke="currentColor" stroke-width="1.6"/><line x1="1" y1="8" x2="3" y2="8" stroke="currentColor" stroke-width="1.6"/><line x1="13" y1="8" x2="15" y2="8" stroke="currentColor" stroke-width="1.6"/></svg>',
  bank: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><polygon points="8,1 15,5 1,5" fill="currentColor"/><rect x="3" y="6" width="2" height="6" fill="currentColor"/><rect x="7" y="6" width="2" height="6" fill="currentColor"/><rect x="11" y="6" width="2" height="6" fill="currentColor"/><rect x="1" y="13" width="14" height="2" fill="currentColor"/></svg>',
  gear: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="7" y="1" width="2" height="3" fill="currentColor"/><rect x="7" y="12" width="2" height="3" fill="currentColor"/><rect x="1" y="7" width="3" height="2" fill="currentColor"/><rect x="12" y="7" width="3" height="2" fill="currentColor"/></svg>',
  shield: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1 L14 3 L14 8 C14 11.5 11 14 8 15 C5 14 2 11.5 2 8 L2 3 Z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  flag: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><line x1="3" y1="2" x2="3" y2="15" stroke="currentColor" stroke-width="1.8"/><polygon points="4,2 14,5 4,9" fill="currentColor"/></svg>',
  pulse: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><polyline points="1,9 4,9 6,3 9,13 11,7 15,7" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  hammer: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><polygon points="3.6,18.2 12.6,9.2 14.8,11.4 5.8,20.4" fill="currentColor"/><polygon points="10.4,4.2 13.4,4.2 19.8,10.6 19.8,13.6 17.2,16.2 14.6,13.6 15.6,12.6 11.4,8.4 10.4,9.4 7.8,6.8" fill="currentColor"/></svg>',
  lock: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5.5 7 V5 A2.5 2.5 0 0 1 10.5 5 V7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  cycleArrow: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M12.5 6 A5 5 0 1 0 13 9.5" fill="none" stroke="currentColor" stroke-width="1.7"/><polygon points="13.5,2.8 13.8,6.8 9.8,6.2" fill="currentColor"/></svg>',
  sealStar: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="3" y="3" width="10" height="10" fill="currentColor" opacity="0.24" stroke="currentColor" stroke-width="1.4"/><rect x="3" y="3" width="10" height="10" transform="rotate(45 8 8)" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>',
  closeX: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6.4 4.3 L12 9.9 L17.6 4.3 L19.7 6.4 L14.1 12 L19.7 17.6 L17.6 19.7 L12 14.1 L6.4 19.7 L4.3 17.6 L9.9 12 L4.3 6.4 Z" fill="currentColor"/></svg>',
});

/**
 * Format remaining seconds in current Morning or Night phase as m:ss (e.g. 0:59 or ০:৫৯).
 */
export function formatPhaseCountdown(clockState, lang = i18n.getLanguage()) {
  const dur = calendar.getPhaseDurationSec(clockState?.phase);
  const rem = Math.max(0, Math.ceil(dur - (clockState?.phaseElapsedSec || 0)));
  const mins = Math.floor(rem / 60);
  const secs = String(rem % 60).padStart(2, '0');
  const raw = `${mins}:${secs}`;
  return lang === config.LANGUAGES.BN ? i18n.toBanglaDigits(raw) : raw;
}

/**
 * Render live Daytime frame ('day': Frame 1 for 4-frame strips, Frame 0 for 2-frame strips)
 * from the 71-sprite dual-res catalog onto a crisp pixel thumbnail canvas.
 */
export function drawBuildingThumbnail(canvas, spriteKey) {
  if (!canvas || !assets.isAssetsLoaded()) return;
  let rect;
  try {
    rect = assets.getSpriteFrameRect(
      spriteKey,
      'day',
      assets.getActiveResolutionMode()
    );
  } catch {
    return;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const pad = 2;
  const maxW = canvas.width - pad * 2;
  const maxH = canvas.height - pad * 2;
  const scale = Math.min(maxW / rect.width, maxH / rect.height);
  const drawW = Math.max(1, Math.round(rect.width * scale));
  const drawH = Math.max(1, Math.round(rect.height * scale));
  const dx = Math.round((canvas.width - drawW) / 2);
  const dy = Math.round(canvas.height - pad - drawH);

  ctx.drawImage(
    rect.image,
    rect.sx,
    rect.sy,
    rect.sw,
    rect.sh,
    dx,
    dy,
    drawW,
    drawH
  );
}

/**
 * Create a crisp inline District Zone color swatch indicator synced to config.DISTRICT_COLORS.
 */
export function createDistrictSwatch(districtKey) {
  const swatch = document.createElement('span');
  swatch.className = 'zone-color-swatch';
  swatch.setAttribute('aria-hidden', 'true');
  const hex = config.DISTRICT_COLORS[districtKey];
  if (hex) {
    swatch.style.background = hex;
    swatch.setAttribute('data-zone-hex', hex);
  } else {
    swatch.classList.add('is-erase');
  }
  return swatch;
}

function el(id) {
  return document.getElementById(id);
}

// Persistent module-level staging state for 3-step .json / .dawah.json import workflow
let stagedImportFile = null;
let validatedImportScenario = null;

export function getImportStagingState() {
  return {
    stagedImportFile,
    validatedImportScenario,
  };
}

function readStagedFileText(file) {
  if (file && typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      reject(new Error('FileReader unavailable'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read selected file.'));
    reader.readAsText(file);
  });
}

/**
 * Detect whether the app is running inside Capacitor native Android/iOS WebView
 * so web-only APK download links stay hidden inside the installed native app.
 */
export function isCapacitorNativeApp() {
  if (typeof window === 'undefined') return false;
  const cap = window.Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
    return true;
  }
  if (cap && typeof cap.getPlatform === 'function') {
    const platform = cap.getPlatform();
    if (platform === 'android' || platform === 'ios') return true;
  }
  const ua = window.navigator?.userAgent || '';
  if (/;\s*wv\)/i.test(ua) && /Android/i.test(ua)) {
    return true;
  }
  return false;
}

export class GameUI {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.activeCategory = 'masjids';
    this.buildMenuOpen = false;
    this.dockOpen = false;
    this.pulseDrawerOpen = false;
    this.pulseToastTimer = null;
    this._activePulseToastKey = null;

    this.pendingEventConfig = null;
    this.bankModalEmergency = false;
    this.pickerDifficulty = config.DEFAULT_DIFFICULTY;
    this.hapticsEnabled = true;
    this._bannerTimer = null;

    // 2-step destructive confirmation guards
    this.demolishConfirmId = null;
    this.restartArmed = false;
    this.resetAllArmed = false;
    this.hubDeleteArmedId = null;
    this.buildingInfoTarget = null;
    this.binfoActiveTab = 'overview';
    this.binfoInteriorExpanded = false;
    this.binfoUseAmanah = true;
    this.guideHubTab = 'tutorials'; // 'tutorials' | 'docs'
    this.guideDocChapter = 1; // 1..6
    this._achToastQueue = [];
    this._achToastTimer = null;
    this.showFpsDiagnostic = false;
    this._versionTapTimes = [];
    this._hudStatsTapTimes = [];

    // Custom Scenario Import / Export staging state
    this.stagedImportFile = null;
    this.validatedImportScenario = null;
    this.pendingImportedScenario = null;
    this.importSourceMode = null; // 'file' | 'code' | null
    this.exportingScenario = null;
    this.exportShareCode = '';

    this._lastContext = null;
    // Dirty-check cache so HUD DOM writes occur only when rendered values change
    this._hudCache = new Map();
    this._wireStaticHandlers();
    this._syncNativeApkLinks();
  }

  _syncNativeApkLinks() {
    const isNative = isCapacitorNativeApp();
    el('link-download-apk')?.classList.toggle('hidden', isNative);
    el('guide-apk-wrap')?.classList.toggle('hidden', isNative);
    el('guide-download-apk')?.classList.toggle('hidden', isNative);
  }

  _wireStaticHandlers() {
    // Quick Language Pill on Main Menu & Top HUD
    el('btn-menu-lang')?.addEventListener('click', () => this.cb.onLanguageChange?.());
    el('btn-lang-toggle')?.addEventListener('click', () => this.cb.onLanguageChange?.());

    // Main Menu navigation
    el('btn-mm-continue')?.addEventListener('click', () => this.cb.onContinueGame?.());
    el('btn-mm-campaign')?.addEventListener('click', () => {
      this.openScenariosModal(this._lastContext);
    });
    el('btn-mm-endless')?.addEventListener('click', () => {
      if (!this._lastContext || !scenarios.isEndlessUnlocked(this._lastContext.progression)) {
        return;
      }
      this.cb.onStartScenario?.('endless', this.pickerDifficulty);
    });
    el('btn-mm-guide')?.addEventListener('click', () => {
      this.openGuideHubModal(this._lastContext);
    });
    el('btn-mm-settings')?.addEventListener('click', () => {
      this.openSettingsModal(this._lastContext, { fromMainMenu: true });
    });
    el('btn-mm-credits')?.addEventListener('click', () => {
      el('credits-modal')?.classList.remove('hidden');
    });
    el('btn-mm-achievements')?.addEventListener('click', () => {
      this.openAchievementsModal(this._lastContext);
    });
    el('btn-menu-achievements')?.addEventListener('click', () => {
      el('settings-modal')?.classList.add('hidden');
      this.openAchievementsModal(this._lastContext);
    });
    el('btn-achievements-close')?.addEventListener('click', () => {
      el('achievements-modal')?.classList.add('hidden');
    });
    el('achievements-modal')?.addEventListener('click', (e) => {
      if (e.target === el('achievements-modal')) {
        el('achievements-modal')?.classList.add('hidden');
      }
    });
    el('btn-menu-credits')?.addEventListener('click', () => {
      el('settings-modal')?.classList.add('hidden');
      el('credits-modal')?.classList.remove('hidden');
    });
    el('btn-credits-close')?.addEventListener('click', () => {
      el('credits-modal')?.classList.add('hidden');
    });

    // Custom Scenarios Hub & Builder
    el('btn-mm-custom-hub')?.addEventListener('click', () => {
      this.openCustomHubModal(this._lastContext);
    });
    el('btn-hub-close')?.addEventListener('click', () => {
      el('custom-hub-modal')?.classList.add('hidden');
    });
    el('btn-hub-create')?.addEventListener('click', () => {
      el('custom-hub-modal')?.classList.add('hidden');
      this.cb.onOpenEditor?.(null);
    });
    el('btn-hub-import')?.addEventListener('click', () => {
      el('custom-hub-modal')?.classList.add('hidden');
      this.openImportModal();
    });

    // Import Scenario Modal (.dawah.json File & DAWAH1: Share Code — strict staged Choose -> Validate -> Play)
    el('btn-import-close')?.addEventListener('click', () => {
      el('import-scenario-modal')?.classList.add('hidden');
    });
    el('btn-import-choose-file')?.addEventListener('click', () => {
      el('input-import-file')?.click();
    });
    el('input-import-file')?.addEventListener('click', (e) => {
      // Reset value ONLY on click (before OS picker opens) so re-selecting the same file fires change
      if (e?.currentTarget) {
        e.currentTarget.value = '';
      }
    });
    el('input-import-file')?.addEventListener('change', (e) => {
      // Stage ONLY — strictly NO auto-validation and NO clearing fileInput.value here!
      const fileInput = e?.currentTarget || el('input-import-file');
      const file = (fileInput?.files && fileInput.files[0]) || e?.target?.files?.[0] || null;
      if (!file) return;
      this.stageImportFile(file);
    });
    el('input-import-code')?.addEventListener('input', () => {
      const codeRaw = (el('input-import-code')?.value || '').trim();
      validatedImportScenario = null;
      this.validatedImportScenario = null;
      this.pendingImportedScenario = null;
      const playBtn = el('btn-import-confirm');
      if (playBtn) playBtn.disabled = true;
      el('import-error-box')?.classList.add('hidden');

      if (codeRaw.length > 0) {
        this.importSourceMode = 'code';
        const prevEl = el('import-preview-box');
        if (prevEl) {
          prevEl.classList.remove('io-valid-summary');
          prevEl.classList.add('hidden');
        }
      } else if (stagedImportFile || this.stagedImportFile) {
        this.importSourceMode = 'file';
        this._renderStagedFileStatus(stagedImportFile || this.stagedImportFile);
      } else {
        this.importSourceMode = null;
        el('import-preview-box')?.classList.add('hidden');
      }
    });
    el('btn-import-validate')?.addEventListener('click', () => {
      return this.validateStagedImport();
    });
    el('btn-import-confirm')?.addEventListener('click', () => {
      this.playValidatedImport();
    });

    // Export / Share Scenario Modal
    el('btn-export-close')?.addEventListener('click', () => {
      el('export-scenario-modal')?.classList.add('hidden');
    });
    el('btn-export-download')?.addEventListener('click', async () => {
      if (!this.exportingScenario) return;
      const res = await scenarioIO.downloadScenarioFile(this.exportingScenario);
      const toast = el('export-toast');
      if (!toast) return;
      toast.innerHTML = '';
      if (res?.ok === false) {
        toast.textContent = res.error || 'Export failed.';
        toast.classList.remove('hidden');
        return;
      }
      if (res?.native && res?.uri) {
        const msgSpan = document.createElement('span');
        msgSpan.textContent = i18n.t('io.nativeSavedToast', {
          filename: res.filename,
          dir: res.directoryLabel || 'Documents',
        });
        const quickShareBtn = document.createElement('button');
        quickShareBtn.type = 'button';
        quickShareBtn.className = 'pixel-btn pixel-btn-gold';
        quickShareBtn.style.marginLeft = '8px';
        quickShareBtn.textContent = i18n.t('io.nativeShareBtn');
        quickShareBtn.addEventListener('click', () => {
          scenarioIO.shareNativeUri(res.uri, this.exportingScenario);
        });
        toast.append(msgSpan, quickShareBtn);
      } else {
        toast.textContent = i18n.t('io.fileSavedToast');
      }
      toast.classList.remove('hidden');
    });
    el('btn-export-share')?.addEventListener('click', async () => {
      if (!this.exportingScenario) return;
      const res = await scenarioIO.shareScenarioFile(this.exportingScenario);
      const toast = el('export-toast');
      if (toast) {
        if (res?.shared) {
          toast.textContent = i18n.t('io.fileSavedToast');
          toast.classList.remove('hidden');
        } else if (res?.fallback) {
          toast.textContent = i18n.t('io.fileSavedToast');
          toast.classList.remove('hidden');
        } else if (res?.error) {
          toast.textContent = res.error;
          toast.classList.remove('hidden');
        }
      }
    });
    el('btn-export-copy')?.addEventListener('click', async () => {
      const out = el('output-share-code');
      const code = this.exportShareCode || out?.value || '';
      if (!code) return;
      let copied = false;
      try {
        if (navigator?.clipboard?.writeText) {
          await navigator.clipboard.writeText(code);
          copied = true;
        }
      } catch {
        copied = false;
      }
      if (!copied && out) {
        out.focus();
        out.select();
        try {
          copied = document.execCommand?.('copy') || false;
        } catch {
          copied = false;
        }
      }
      const toast = el('export-toast');
      if (toast) {
        toast.textContent = i18n.t('io.copiedToast');
        toast.classList.remove('hidden');
      }
    });

    // First-launch Tutorial welcome prompt
    el('btn-welcome-start-tut')?.addEventListener('click', () => {
      el('tutorial-welcome-modal')?.classList.add('hidden');
      this.cb.onDismissWelcome?.('tutorial');
    });
    el('btn-welcome-skip-s1')?.addEventListener('click', () => {
      el('tutorial-welcome-modal')?.classList.add('hidden');
      this.cb.onDismissWelcome?.('s1');
    });
    el('btn-welcome-menu')?.addEventListener('click', () => {
      el('tutorial-welcome-modal')?.classList.add('hidden');
      this.cb.onDismissWelcome?.('menu');
    });

    // Top HUD controls
    for (const btn of document.querySelectorAll('.speed-btn')) {
      btn.addEventListener('click', () => {
        this.cb.onSpeedChange?.(Number(btn.getAttribute('data-speed')));
      });
    }
    el('btn-open-goals')?.addEventListener('click', () => this.openGoalsModal(this._lastContext));
    el('btn-open-bank')?.addEventListener('click', () => this.openBankModal(this._lastContext, { emergency: false }));
    el('btn-open-menu')?.addEventListener('click', () => this.openSettingsModal(this._lastContext, { fromMainMenu: false }));

    // Guided Pulse toggle & close
    el('btn-toggle-pulse')?.addEventListener('click', () => {
      this.pulseDrawerOpen = !this.pulseDrawerOpen;
      this.renderPulseDrawer(this._lastContext);
    });
    el('btn-close-pulse')?.addEventListener('click', () => {
      this.pulseDrawerOpen = false;
      this.renderPulseDrawer(this._lastContext);
    });

    // Bottom-Right Single Build FAB -> Expanding 5-Category Pills -> Building Card Tray
    el('btn-build-fab')?.addEventListener('click', () => {
      if (this.buildMenuOpen) {
        this.closeBuildMenu();
      } else {
        this.buildMenuOpen = true;
        this.dockOpen = false;
        this._syncBuildMenuDom();
        this.cb.onBuildMenuChange?.({
          menuOpen: this.buildMenuOpen,
          trayOpen: this.dockOpen,
          activeCategory: this.activeCategory,
        });
      }
    });
    for (const tab of document.querySelectorAll('.dock-tab')) {
      tab.addEventListener('click', () => {
        const cat = tab.getAttribute('data-cat');
        if (this.activeCategory === cat && this.dockOpen) {
          this.setDockOpen(false);
        } else {
          this.buildMenuOpen = true;
          this.activeCategory = cat;
          this.setDockOpen(true);
          if (this._lastContext) this.renderBuildDock(this._lastContext);
          this.cb.onCategoryChange?.(cat);
        }
        this.cb.onBuildMenuChange?.({
          menuOpen: this.buildMenuOpen,
          trayOpen: this.dockOpen,
          activeCategory: this.activeCategory,
        });
      });
    }

    // Placement Ghost Bar actions + Masjid placement name input
    el('btn-confirm-rotate')?.addEventListener('click', () => this.cb.onRotatePending?.());
    el('btn-confirm-cancel')?.addEventListener('click', () => this.cb.onCancelPending?.());
    el('btn-confirm-place')?.addEventListener('click', () => this.cb.onConfirmPending?.());
    el('confirm-masjid-name-input')?.addEventListener('input', (e) => {
      const val = String(e.target?.value || '').slice(0, config.MASJID_NAME_MAX_LEN);
      if (this._lastContext?.pendingPlacement) {
        this._lastContext.pendingPlacement.customName = val.trim() || null;
      }
    });
    el('btn-confirm-suggest-name')?.addEventListener('click', () => {
      const inp = el('confirm-masjid-name-input');
      const suggested = placement.suggestUnusedMasjidName(
        this._lastContext?.scene,
        i18n.getLanguage(),
        inp?.value || ''
      );
      if (inp) inp.value = suggested;
      if (this._lastContext?.pendingPlacement) {
        this._lastContext.pendingPlacement.customName = suggested;
      }
    });

    // Event Setup Modal
    el('btn-event-cancel')?.addEventListener('click', () => {
      this.closeEventConfigModal();
      this.cb.onCancelEventModal?.();
    });
    el('btn-event-confirm')?.addEventListener('click', () => {
      if (!this.pendingEventConfig) return;
      const cfg = { ...this.pendingEventConfig };
      this.closeEventConfigModal();
      this.cb.onConfirmEventModal?.(cfg);
    });

    // Building Inspection & Upgrade Sheet
    el('btn-inspect-close')?.addEventListener('click', () => {
      this.closeInspectSheet();
      this.cb.onCloseInspect?.();
    });
    el('btn-inspect-rotate')?.addEventListener('click', () => this.cb.onRotateBuilding?.());
    el('btn-inspect-pause')?.addEventListener('click', () => this.cb.onTogglePauseBuilding?.());
    el('btn-inspect-demolish')?.addEventListener('click', () => {
      const b = this._lastContext?.scene?.selectedStructure;
      if (!b || !b.isPlayer || !placement.canDemolishOrVacateBuilding(b)) return;
      if (this.demolishConfirmId !== b.id) {
        this.demolishConfirmId = b.id;
        this.renderInspectSheet(b, this._lastContext);
        return;
      }
      this.demolishConfirmId = null;
      this.cb.onDemolishBuilding?.(b);
    });

    // Modal close buttons
    el('btn-scenarios-close')?.addEventListener('click', () => el('scenarios-modal')?.classList.add('hidden'));
    el('btn-goals-close')?.addEventListener('click', () => el('goals-modal')?.classList.add('hidden'));
    el('btn-guide-close')?.addEventListener('click', () => el('guide-modal')?.classList.add('hidden'));
    el('guide-modal')?.addEventListener('click', (e) => {
      if (e.target === el('guide-modal')) el('guide-modal')?.classList.add('hidden');
    });
    el('btn-guide-lang')?.addEventListener('click', () => {
      this.cb.onLanguageChange?.();
      this.renderGuideHubModal(this._lastContext);
    });
    el('btn-guide-tab-tutorials')?.addEventListener('click', () => {
      this.guideHubTab = 'tutorials';
      this.renderGuideHubModal(this._lastContext);
    });
    el('btn-guide-tab-docs')?.addEventListener('click', () => {
      this.guideHubTab = 'docs';
      this.renderGuideHubModal(this._lastContext);
    });
    el('btn-launch-tut-0')?.addEventListener('click', () => {
      el('guide-modal')?.classList.add('hidden');
      this.cb.onStartTutorial?.(scenarios.TUTORIAL_SCENARIO_ID);
    });
    el('btn-launch-tut-05')?.addEventListener('click', () => {
      el('guide-modal')?.classList.add('hidden');
      this.cb.onStartTutorial?.(scenarios.TUTORIAL_STEWARDSHIP_SCENARIO_ID);
    });
    for (const chBtn of document.querySelectorAll('.guide-doc-tab')) {
      chBtn.addEventListener('click', () => {
        const ch = Number(chBtn.getAttribute('data-doc-ch')) || 1;
        this.guideDocChapter = Math.max(1, Math.min(6, ch));
        this.renderGuideHubModal(this._lastContext);
      });
    }
    el('btn-settings-close')?.addEventListener('click', () => el('settings-modal')?.classList.add('hidden'));

    // Settings Modal Controls
    for (const b of document.querySelectorAll('.settings-lang-btn')) {
      b.addEventListener('click', () => this.cb.onLanguageChange?.(b.getAttribute('data-set-lang')));
    }
    for (const b of document.querySelectorAll('.settings-diff-btn')) {
      b.addEventListener('click', () => this.cb.onDifficultyChange?.(b.getAttribute('data-set-diff')));
    }
    for (const b of document.querySelectorAll('.settings-ctrl-btn')) {
      b.addEventListener('click', () => this.cb.onControlModeChange?.(b.getAttribute('data-set-ctrl')));
    }
    for (const b of document.querySelectorAll('.settings-res-btn')) {
      b.addEventListener('click', () => this.cb.onResolutionModeChange?.(b.getAttribute('data-set-res')));
    }
    for (const b of document.querySelectorAll('.settings-gfx-btn')) {
      b.addEventListener('click', () => this.cb.onGraphicsQualityChange?.(b.getAttribute('data-set-gfx')));
    }
    el('btn-settings-grid')?.addEventListener('click', () => this.cb.onToggleGrid?.());
    el('btn-settings-districts')?.addEventListener('click', () => this.cb.onToggleDistricts?.());
    el('btn-menu-reset-camera')?.addEventListener('click', () => {
      el('settings-modal')?.classList.add('hidden');
      this.cb.onResetCamera?.();
    });
    el('btn-menu-return-editor')?.addEventListener('click', () => {
      el('settings-modal')?.classList.add('hidden');
      this.cb.onReturnToEditor?.();
    });
    el('btn-menu-quick-rules')?.addEventListener('click', () => {
      el('settings-modal')?.classList.add('hidden');
      this.openGuideHubModal(this._lastContext);
    });
    el('btn-toggle-lease-overlay')?.addEventListener('click', () => this.cb.onToggleDistricts?.());
    el('btn-settings-haptics')?.addEventListener('click', () => this.cb.onToggleHaptics?.());
    el('btn-settings-sfx')?.addEventListener('click', () => this.cb.onToggleSfx?.());
    el('btn-settings-rain')?.addEventListener('click', () => this.cb.onToggleRainAmbient?.());
    el('btn-settings-weather')?.addEventListener('click', () => this.cb.onToggleWeatherVisuals?.());
    el('input-settings-sfx-vol')?.addEventListener('input', (e) => {
      const val = Number(e.target?.value);
      const lbl = el('label-settings-sfx-vol');
      if (lbl && Number.isFinite(val)) {
        lbl.textContent = i18n.formatPercent(val);
      }
      this.cb.onSfxVolumeChange?.(val);
    });
    el('btn-tile-info-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setBannerMessage('');
    });
    el('tile-info-bar')?.addEventListener('click', () => {
      const target = this._bannerTargetBuilding;
      if (!target) return;
      const r = this._lastContext?.renderer;
      if (r && typeof r.panToGrid === 'function') {
        const half = ((target.size || 1) - 1) / 2;
        r.panToGrid(target.gx + half, target.gy + half);
      } else if (r && typeof r.centerOnGrid === 'function') {
        r.centerOnGrid(target.gx, target.gy);
      }
      if (this._lastContext?.scene) {
        this._lastContext.scene.selectedStructure = target;
      }
    });

    // Optional subtle tactile tap haptics on interactive buttons & cards (safe no-op if unsupported)
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('pointerdown', (e) => {
        if (!this.hapticsEnabled) return;
        const hit = e.target?.closest?.('button, .building-card');
        if (hit && !hit.disabled) {
          haptics.tap();
        }
      });

      // Secret 7-tap triggers -> Dev Console:
      //  1) 7 taps within 3.5s on in-game top-left Popularity / Stats HUD panel (#hud-top-left)
      //  2) 7 taps within 4.0s on version badge (.menu-version-tag)
      document.addEventListener('click', (e) => {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const statsPanel = e.target?.closest?.('#hud-top-left');
        if (statsPanel && !statsPanel.closest?.('.hidden')) {
          this._hudStatsTapTimes = this._hudStatsTapTimes.filter((ts) => now - ts <= 3500);
          this._hudStatsTapTimes.push(now);
          if (this._hudStatsTapTimes.length >= 7) {
            this._hudStatsTapTimes = [];
            this.openDevConsole();
          }
          return;
        }
        const badge = e.target?.closest?.('.menu-version-tag');
        if (!badge) return;
        this._versionTapTimes = this._versionTapTimes.filter((ts) => now - ts <= 4000);
        this._versionTapTimes.push(now);
        if (this._versionTapTimes.length >= 7) {
          this._versionTapTimes = [];
          this.openDevConsole();
        }
      });
    }

    // Building Info Modal (`ⓘ` on Build Cards + Tap-to-Inspect on Map)
    const closeBinfo = () => {
      const wasMap = this.buildingInfoTarget?.source === 'map';
      this.closeBuildingInfoModal();
      if (wasMap) this.cb.onCloseInspect?.();
    };
    el('btn-binfo-close')?.addEventListener('click', closeBinfo);
    el('btn-binfo-cancel')?.addEventListener('click', closeBinfo);
    el('building-info-modal')?.addEventListener('click', (e) => {
      if (e.target === el('building-info-modal')) closeBinfo();
    });
    el('btn-binfo-select-build')?.addEventListener('click', () => {
      const def = this.buildingInfoTarget?.def;
      if (!def) return;
      this.closeBuildingInfoModal();
      this.cb.onSelectCatalog?.(def.id);
    });
    el('btn-binfo-rotate')?.addEventListener('click', () => {
      this.cb.onRotateBuilding?.();
      if (this.buildingInfoTarget?.building) {
        this.openBuildingInfoModal(this.buildingInfoTarget, this._lastContext);
      }
    });
    el('btn-binfo-pause')?.addEventListener('click', () => {
      this.cb.onTogglePauseBuilding?.();
      if (this.buildingInfoTarget?.building) {
        this.openBuildingInfoModal(this.buildingInfoTarget, this._lastContext);
      }
    });
    el('btn-binfo-demolish')?.addEventListener('click', () => {
      const b = this.buildingInfoTarget?.building || this._lastContext?.scene?.selectedStructure;
      if (!b || !b.isPlayer || !placement.canDemolishOrVacateBuilding(b)) return;
      if (this.demolishConfirmId !== b.id) {
        this.demolishConfirmId = b.id;
        this.openBuildingInfoModal({ building: b, source: 'map' }, this._lastContext);
        return;
      }
      this.demolishConfirmId = null;
      this.closeBuildingInfoModal();
      this.cb.onDemolishBuilding?.(b);
    });
    el('btn-binfo-tab-overview')?.addEventListener('click', () => {
      this.binfoActiveTab = 'overview';
      this._syncBuildingInfoTabs();
    });
    el('btn-binfo-tab-upgrades')?.addEventListener('click', () => {
      this.binfoActiveTab = 'upgrades';
      this._syncBuildingInfoTabs();
      this.cb.onBuildingInfoTabChange?.('upgrades', this.buildingInfoTarget?.building || null);
    });
    const toggleInteriorExpand = () => {
      this.binfoInteriorExpanded = !this.binfoInteriorExpanded;
      this._syncInteriorBannerDom();
      this.cb.onInteriorToggled?.(
        Boolean(this.binfoInteriorExpanded),
        this.buildingInfoTarget?.building || null
      );
    };
    el('btn-binfo-toggle-interior')?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleInteriorExpand();
    });
    el('binfo-interior-banner')?.addEventListener('click', () => {
      toggleInteriorExpand();
    });
    el('binfo-masjid-name-input')?.addEventListener('change', (e) => {
      const b = this.buildingInfoTarget?.building;
      if (!b) return;
      this.cb.onRenameMasjid?.(b, e.target?.value || '');
    });
    el('btn-binfo-suggest-name')?.addEventListener('click', () => {
      const b = this.buildingInfoTarget?.building;
      if (!b) return;
      const inp = el('binfo-masjid-name-input');
      const suggested = placement.suggestUnusedMasjidName(
        this._lastContext?.scene,
        i18n.getLanguage(),
        inp?.value || b.customName || ''
      );
      if (inp) inp.value = suggested;
      this.cb.onRenameMasjid?.(b, suggested);
    });
    el('btn-binfo-use-amanah')?.addEventListener('click', () => {
      this.binfoUseAmanah = !this.binfoUseAmanah;
      if (this.buildingInfoTarget) {
        this.openBuildingInfoModal(this.buildingInfoTarget, this._lastContext);
      }
    });

    // Secret Developer Testing Console
    el('btn-dev-console-close')?.addEventListener('click', () => this.closeDevConsole());
    el('dev-console-modal')?.addEventListener('click', (e) => {
      if (e.target === el('dev-console-modal')) this.closeDevConsole();
    });
    el('dev-console-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = el('dev-console-input');
      const cmd = inp?.value || '';
      if (inp) inp.value = '';
      this.executeDevCommand(cmd);
    });
    el('btn-menu-save-now')?.addEventListener('click', () => {
      this.cb.onSaveNow?.();
      const toast = el('menu-save-toast');
      if (toast) {
        toast.textContent = i18n.t('pause.savedToast');
        toast.classList.remove('hidden');
      }
    });
    el('btn-menu-open-scenarios')?.addEventListener('click', () => {
      el('settings-modal')?.classList.add('hidden');
      this.openScenariosModal(this._lastContext);
    });
    el('btn-menu-restart')?.addEventListener('click', () => {
      if (!this.restartArmed) {
        this.restartArmed = true;
        this._syncSettingsModalControls(this._lastContext);
        return;
      }
      this.restartArmed = false;
      el('settings-modal')?.classList.add('hidden');
      this.cb.onRestartScenario?.();
    });
    el('btn-reset-all-saves')?.addEventListener('click', () => {
      if (!this.resetAllArmed) {
        this.resetAllArmed = true;
        this._syncSettingsModalControls(this._lastContext);
        return;
      }
      this.resetAllArmed = false;
      el('settings-modal')?.classList.add('hidden');
      this.cb.onResetAllSaves?.();
    });
    el('btn-menu-quit')?.addEventListener('click', () => {
      el('settings-modal')?.classList.add('hidden');
      this.cb.onQuitToMainMenu?.();
    });
  }

  // -------------------------------------------------------------------------
  // 1. Main Menu & Scenario Picker
  // -------------------------------------------------------------------------

  showMainMenu(ctx) {
    this._lastContext = ctx;
    this.closeAllModals();
    el('main-menu-screen')?.classList.remove('hidden');
    el('game-shell')?.classList.add('hidden');
    this.renderMainMenu(ctx);
  }

  hideMainMenu() {
    el('main-menu-screen')?.classList.add('hidden');
    el('game-shell')?.classList.remove('hidden');
  }

  renderMainMenu(ctx) {
    if (!ctx) return;
    this._lastContext = ctx;
    const { savedSummary, progression } = ctx;

    const contBtn = el('btn-mm-continue');
    const contSub = el('mm-continue-sub');
    if (contBtn && contSub) {
      if (savedSummary && savedSummary.scenarioDef) {
        contBtn.classList.remove('hidden');
        const monthStr = i18n.t(`month.${calendar.getMonthKey(savedSummary.clock)}`);
        contSub.textContent = i18n.t('menu.continueSub', {
          scenario: scenarios.getScenarioTitle(savedSummary.scenarioDef, i18n.getLanguage(), i18n.t),
          month: monthStr,
          day: savedSummary.clock?.day || 1,
        });
      } else {
        contBtn.classList.add('hidden');
      }
    }

    const endlessUnlocked = scenarios.isEndlessUnlocked(progression);
    const endlessBtn = el('btn-mm-endless');
    const endlessBadge = el('mm-endless-status');
    if (endlessBtn && endlessBadge) {
      const readyText = i18n.t('menu.endlessReady');
      const lockText = i18n.t('scenario.unlockEndless');
      endlessBtn.disabled = !endlessUnlocked;
      endlessBtn.classList.toggle('is-locked', !endlessUnlocked);
      endlessBtn.title = endlessUnlocked ? readyText : lockText;
      endlessBadge.textContent = endlessUnlocked ? readyText : lockText;
    }

    const achSub = el('mm-achievements-sub');
    if (achSub) {
      const doneAch = Array.isArray(progression?.achievements) ? progression.achievements.length : 0;
      const totalAch = achievements.ACHIEVEMENT_DEFS.length;
      achSub.textContent = i18n.t('ach.progressShort', {
        done: i18n.formatNumber(doneAch),
        total: i18n.formatNumber(totalAch),
      });
    }
  }

  openAchievementsModal(ctx) {
    if (ctx) this._lastContext = ctx;
    const modal = el('achievements-modal');
    if (!modal) return;
    this.renderAchievementsModal(this._lastContext);
    modal.classList.remove('hidden');
  }

  renderAchievementsModal(ctx) {
    if (ctx) this._lastContext = ctx;
    const listEl = el('achievements-list');
    const progPill = el('achievements-progress-pill');
    if (!listEl) return;

    const unlockedSet = new Set(
      Array.isArray(this._lastContext?.progression?.achievements)
        ? this._lastContext.progression.achievements
        : []
    );
    const total = achievements.ACHIEVEMENT_DEFS.length;
    if (progPill) {
      progPill.textContent = i18n.t('ach.progressShort', {
        done: i18n.formatNumber(unlockedSet.size),
        total: i18n.formatNumber(total),
      });
    }

    const gatingEl = el('achievements-gating-note');
    if (gatingEl) {
      const isCheatActive = Boolean(
        this._lastContext?.simState?.devCheatTainted ||
          scenarios.isDevUnlockActive() ||
          scenarios.isNoLimitActive() ||
          scenarios.isBuildFastActive()
      );
      gatingEl.textContent = isCheatActive
        ? `${i18n.t('ach.gatingNote')} ${i18n.t('ach.devTaintedNote')}`
        : i18n.t('ach.gatingNote');
    }

    listEl.innerHTML = '';
    for (const def of achievements.ACHIEVEMENT_DEFS) {
      const unlocked = unlockedSet.has(def.id);
      const card = document.createElement('div');
      card.className = `achievement-card ${unlocked ? 'is-unlocked' : 'is-locked'}`;

      const badge = document.createElement('div');
      badge.className = 'achievement-icon-wrap';
      badge.innerHTML =
        achievements.ACHIEVEMENT_BADGE_SVGS[def.icon] || achievements.ACHIEVEMENT_BADGE_SVGS.star8;

      const body = document.createElement('div');
      body.className = 'achievement-body';

      const topRow = document.createElement('div');
      topRow.className = 'achievement-top-row';
      const title = document.createElement('strong');
      title.className = 'achievement-title';
      title.textContent = `${i18n.formatNumber(def.order)}. ${i18n.t(`ach.${def.id}.title`)}`;

      const statusPill = document.createElement('span');
      statusPill.className = `pill ${unlocked ? 'pill-gold-seal' : ''}`.trim();
      statusPill.textContent = i18n.t(unlocked ? 'ach.statusUnlocked' : 'ach.statusLocked');
      topRow.append(title, statusPill);

      const desc = document.createElement('p');
      desc.className = 'achievement-desc';
      desc.textContent = i18n.t(`ach.${def.id}.desc`);

      body.append(topRow, desc);
      card.append(badge, body);
      listEl.appendChild(card);
    }
  }

  enqueueAchievementToasts(ids, ctx = null) {
    if (ctx) this._lastContext = ctx;
    const list = Array.isArray(ids) ? ids : [ids];
    for (const id of list) {
      if (id && !this._achToastQueue.includes(id)) {
        this._achToastQueue.push(id);
      }
    }
    if (!this._achToastTimer) {
      this._showNextAchievementToast();
    }
  }

  _showNextAchievementToast() {
    const toast = el('achievement-toast');
    const iconEl = el('achievement-toast-icon');
    const titleEl = el('achievement-toast-title');
    if (!toast || !titleEl || this._achToastQueue.length === 0) {
      this._achToastTimer = null;
      toast?.classList.add('hidden');
      return;
    }
    const nextId = this._achToastQueue.shift();
    const def = achievements.ACHIEVEMENT_DEFS.find((a) => a.id === nextId);
    if (iconEl) {
      iconEl.innerHTML =
        achievements.ACHIEVEMENT_BADGE_SVGS[def?.icon || 'star8'] ||
        achievements.ACHIEVEMENT_BADGE_SVGS.star8;
    }
    titleEl.textContent = i18n.t(`ach.${nextId}.title`);
    toast.classList.remove('hidden');

    this._achToastTimer = setTimeout(() => {
      toast.classList.add('hidden');
      if (this._achToastQueue.length > 0) {
        this._achToastTimer = setTimeout(() => this._showNextAchievementToast(), 260);
      } else {
        this._achToastTimer = null;
      }
    }, 4400);
  }

  openScenariosModal(ctx) {
    if (ctx) this._lastContext = ctx;
    const modal = el('scenarios-modal');
    if (!modal || !this._lastContext) return;
    this.pickerDifficulty = this._lastContext.difficulty || config.DEFAULT_DIFFICULTY;
    this.renderScenariosModal();
    modal.classList.remove('hidden');
  }

  renderScenariosModal() {
    const listEl = el('scenarios-list');
    const diffWrap = el('scenarios-difficulty-picker');
    if (!listEl || !this._lastContext) return;

    const { progression, currentScenario } = this._lastContext;

    if (diffWrap) {
      diffWrap.innerHTML = '';
      for (const mode of [
        config.DIFFICULTY_MODES.GUIDED,
        config.DIFFICULTY_MODES.CLASSIC,
        config.DIFFICULTY_MODES.HARD,
      ]) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `pixel-btn ${this.pickerDifficulty === mode ? 'is-active' : ''}`;
        btn.textContent = i18n.t(`settings.difficulty.${mode}`);
        btn.title = i18n.t(`settings.difficulty.${mode}Desc`);
        btn.addEventListener('click', () => {
          this.pickerDifficulty = mode;
          this.renderScenariosModal();
        });
        diffWrap.appendChild(btn);
      }
      const desc = el('scenarios-difficulty-desc');
      if (desc) {
        desc.textContent = `${i18n.t(`settings.difficulty.${this.pickerDifficulty}Desc`)} • ${i18n.t('scenario.difficultyLocksNote')}`;
      }
    }

    listEl.innerHTML = '';
    for (const sc of scenarios.getAllScenarios()) {
      const unlocked = scenarios.isScenarioUnlocked(sc.id, progression);
      const isEndless = sc.id === 'endless' || Boolean(sc.isEndless);
      const prevNum = scenarios.getScenarioUnlockPrevNumber(sc.id);
      const lockRequirementText = !unlocked
        ? isEndless
          ? i18n.t('scenario.unlockEndless')
          : prevNum > 0
            ? i18n.t('scenario.unlockPrev', { prev: i18n.formatNumber(prevNum) })
            : i18n.t('scenario.lockedBadge')
        : '';

      const completed = sc.isTutorial
        ? sc.id === scenarios.TUTORIAL_STEWARDSHIP_SCENARIO_ID
          ? Boolean(progression?.tutorialStewardshipCompleted)
          : Boolean(progression?.tutorialCompleted)
        : (progression?.completedScenarios || []).includes(sc.id);
      const hasGoldSeal = !sc.isTutorial && (progression?.goldSeals || []).includes(sc.id);
      const isActive = currentScenario && currentScenario.id === sc.id;

      const card = document.createElement('div');
      card.className = `scenario-card ${isActive ? 'is-active' : ''} ${!unlocked ? 'is-locked' : ''}`;
      if (!unlocked && lockRequirementText) {
        card.title = lockRequirementText;
      }

      const top = document.createElement('div');
      top.className = 'scenario-card-top';

      const title = document.createElement('span');
      title.className = 'scenario-card-title';
      title.textContent = `${i18n.t(sc.titleKey)} (${sc.size}×${sc.size})`;
      top.appendChild(title);

      const badgeWrap = document.createElement('div');
      badgeWrap.className = 'option-row';
      if (isActive && !el('game-shell')?.classList.contains('hidden')) {
        const b = document.createElement('span');
        b.className = 'pill pill-gold';
        b.textContent = i18n.t('scenario.activeBadge');
        badgeWrap.appendChild(b);
      }
      if (hasGoldSeal) {
        const gs = document.createElement('span');
        gs.className = 'pill pill-gold-seal';
        gs.innerHTML = `${ICONS.sealStar} <span>${i18n.t('scenario.goldSealBadge')}</span>`;
        gs.title = i18n.t('scenario.goldSealTooltip');
        badgeWrap.appendChild(gs);
      }
      if (completed) {
        const b = document.createElement('span');
        b.className = 'pill pill-ok';
        b.textContent = `✓ ${i18n.t('scenario.completedBadge')}`;
        badgeWrap.appendChild(b);
      }
      if (!unlocked) {
        const b = document.createElement('span');
        b.className = 'pill pill-err';
        b.textContent = i18n.t('scenario.lockedBadge');
        if (lockRequirementText) b.title = lockRequirementText;
        badgeWrap.appendChild(b);
      }
      top.appendChild(badgeWrap);

      const brief = document.createElement('p');
      brief.className = 'modal-note';
      brief.textContent = i18n.t(sc.briefKey);

      // District overview tags
      const distSet = new Set([sc.map.defaultDistrict]);
      for (const z of sc.map.districtZones || []) distSet.add(z.district);
      const distLine = document.createElement('div');
      distLine.className = 'confirm-meta';
      distLine.textContent = `${i18n.t('menu.districtsLabel')}: ${Array.from(distSet)
        .map((d) => i18n.t(`district.${d}.name`))
        .join(' • ')}`;

      const st = sc.startingStats;
      const previewFunds =
        this.pickerDifficulty === config.DIFFICULTY_MODES.HARD && !sc.isTutorial
          ? Math.round((st.funds || 9000) * config.HARD_MODE_STARTING_FUNDS_MULT)
          : st.funds;
      const fundsDisplay = scenarios.isEndlessNoLimit(sc)
        ? i18n.t('hud.unlimited')
        : i18n.formatMoney(previewFunds);
      const meta = document.createElement('div');
      meta.className = 'confirm-meta';
      meta.textContent = `${i18n.t('hud.funds')}: ${fundsDisplay} • ${i18n.t('hud.trust')}: ${i18n.formatPercent(st.trust)} • ${i18n.t('hud.ikhlas')}: ${i18n.formatPercent(st.ikhlas)} • ${i18n.t('hud.oldMuslims')}: ${i18n.formatNumber(st.oldMuslims)}`;

      const btnRow = document.createElement('div');
      btnRow.className = 'modal-actions';
      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = `pixel-btn ${unlocked ? 'pixel-btn-gold' : ''}`;
      startBtn.disabled = !unlocked;
      startBtn.textContent = unlocked ? i18n.t('scenario.start') : lockRequirementText;
      if (!unlocked && lockRequirementText) {
        startBtn.title = lockRequirementText;
      }
      startBtn.addEventListener('click', () => {
        if (!unlocked) return;
        el('scenarios-modal')?.classList.add('hidden');
        this.cb.onStartScenario?.(sc.id, this.pickerDifficulty);
      });
      btnRow.appendChild(startBtn);

      if (!unlocked && lockRequirementText) {
        const lockSub = document.createElement('div');
        lockSub.className = 'confirm-meta scenario-lock-req';
        lockSub.textContent = lockRequirementText;
        card.append(top, brief, lockSub, distLine, meta, btnRow);
      } else {
        card.append(top, brief, distLine, meta, btnRow);
      }
      listEl.appendChild(card);
    }
  }

  // -------------------------------------------------------------------------
  // 2. Compact Top HUD Bar & Goals Modal
  // -------------------------------------------------------------------------

  _setHudText(id, val) {
    const str = String(val ?? '');
    const ck = `txt:${id}`;
    if (this._hudCache.get(ck) === str) return;
    const node = el(id);
    if (!node) return;
    node.textContent = str;
    this._hudCache.set(ck, str);
  }

  _setHudTitle(id, val) {
    const str = String(val ?? '');
    const ck = `title:${id}`;
    if (this._hudCache.get(ck) === str) return;
    const node = el(id);
    if (!node) return;
    node.title = str;
    this._hudCache.set(ck, str);
  }

  _setHudClass(id, clsName) {
    const str = String(clsName ?? '');
    const ck = `cls:${id}`;
    if (this._hudCache.get(ck) === str) return;
    const node = el(id);
    if (!node) return;
    node.className = str;
    this._hudCache.set(ck, str);
  }

  _toggleHudClass(id, cls, force) {
    const b = Boolean(force);
    const ck = `tog:${id}:${cls}`;
    if (this._hudCache.get(ck) === b) return;
    const node = el(id);
    if (!node) return;
    node.classList.toggle(cls, b);
    this._hudCache.set(ck, b);
  }

  _setHudHtml(id, html) {
    const str = String(html ?? '');
    const ck = `html:${id}`;
    if (this._hudCache.get(ck) === str) return;
    const node = el(id);
    if (!node) return;
    node.innerHTML = str;
    this._hudCache.set(ck, str);
  }

  _setHudWidth(id, widthStr) {
    const str = String(widthStr ?? '');
    const ck = `w:${id}`;
    if (this._hudCache.get(ck) === str) return;
    const node = el(id);
    if (!node) return;
    node.style.width = str;
    this._hudCache.set(ck, str);
  }

  updateClockTick(clockState) {
    if (!clockState) return;
    this._setHudText('hud-phase-countdown', formatPhaseCountdown(clockState));
    this._setHudWidth('phase-bar-fill', `${Math.round(calendar.getPhaseProgress(clockState) * 100)}%`);
  }

  updateHud(ctx) {
    if (!ctx) return;
    this._lastContext = ctx;
    const { simState, clockState, bankState, currentScenario, scene, endlessContinued } = ctx;
    if (!simState || !clockState) return;

    const rates = simState.rates || {};

    // Goals pill summary
    if (currentScenario && el('btn-open-goals')) {
      if (currentScenario.isEndless || endlessContinued) {
        this._setHudText('btn-open-goals', i18n.t('hud.goalsEndless'));
      } else {
        const evalRes = scenarios.evaluateScenarioOutcome(
          currentScenario,
          scene,
          simState,
          bankState,
          { endlessContinued, daysElapsed: clockState.totalDaysElapsed || 0 }
        );
        const targetList = evalRes.milestones || evalRes.goals;
        const met = targetList.filter((g) => g.met).length;
        this._setHudText(
          'btn-open-goals',
          i18n.t('hud.goalsShort', { done: met, total: targetList.length })
        );
      }
    }

    // Optional Custom Scenario Time Limit countdown badge
    const timeLimitDays = currentScenario?.victoryTargets?.maintainedStandards?.timeLimitDays;
    if (el('hud-timelimit-badge')) {
      if (!currentScenario?.isEndless && !endlessContinued && typeof timeLimitDays === 'number' && timeLimitDays > 0) {
        const curDay = Math.floor(clockState.totalDaysElapsed || 0) + 1;
        const rem = Math.max(0, timeLimitDays - Math.floor(clockState.totalDaysElapsed || 0));
        this._setHudText(
          'hud-timelimit-badge',
          i18n.t('editor.goalTimeLimit', {
            cur: i18n.formatNumber(curDay),
            target: i18n.formatNumber(timeLimitDays),
          })
        );
        this._setHudClass('hud-timelimit-badge', `pill ${rem <= 3 ? 'pill-err' : 'pill-gold'}`);
      } else {
        this._setHudClass('hud-timelimit-badge', 'pill hidden');
      }
    }

    // Calendar & Phase Cluster (compact in bottom-left capsule; weekday in tooltip)
    if (el('calendar-line')) {
      const monthStr = i18n.t(`month.${calendar.getMonthKey(clockState)}`);
      const dayStr = i18n.t('time.dayOfMonth', { day: clockState.day });
      const wkStr = i18n.t(`weekday.${calendar.getWeekdayKey(clockState)}`);
      this._setHudText('calendar-line', `${monthStr} ${dayStr}`);
      this._setHudTitle('calendar-line', `${monthStr} ${dayStr} • ${wkStr}`);
    }

    if (el('hud-phase-icon')) {
      const isNight = calendar.isNightPhase(clockState);
      this._setHudHtml('hud-phase-icon', isNight ? ICONS.crescent : ICONS.sun);
      this._setHudTitle('hud-phase-icon', i18n.t(`time.${clockState.phase}`));
    }
    this.updateClockTick(clockState);

    // Speed buttons (dirty-checked against cached speed)
    if (this._hudCache.get('speed:active') !== clockState.speed) {
      this._hudCache.set('speed:active', clockState.speed);
      for (const btn of document.querySelectorAll('.speed-btn')) {
        btn.classList.toggle('is-active', Number(btn.getAttribute('data-speed')) === clockState.speed);
      }
    }

    // 6 Core Metrics + compact daily rates (dirty-checked)
    this._setHudText('hud-pop', i18n.formatNumber(simState.popularity));
    const dp = Math.round(rates.dailyPopularity || 0);
    this._setHudText('hud-pop-rate', i18n.t('hud.ratePerDay', { val: i18n.formatCompactNumber(dp, { showSign: true }) }));
    this._toggleHudClass('hud-pop-rate', 'is-neg', dp < 0);

    const isUnlimitedFunds = Boolean(
      simState.unlimitedFunds || scenarios.isEndlessNoLimit(currentScenario)
    );
    const paydayDays = calendar.getDaysUntilMonthRollover(clockState);
    const monthlyHadiya = Math.round(
      (rates.monthlyHadiyaTotal || 0) + (rates.monthlyRentTotal || 0)
    );
    const pendingArrears = Math.round(rates.pendingHadiyaArrearsTotal || 0);

    if (isUnlimitedFunds) {
      this._setHudText('hud-funds', i18n.t('hud.unlimited'));
      this._setHudText('hud-funds-net', '');
      this._toggleHudClass('hud-funds-net', 'is-neg', false);
      this._toggleHudClass('hud-funds-net', 'hidden', true);
    } else {
      this._setHudText('hud-funds', i18n.formatMoney(simState.funds));
      const net = Math.round(rates.dailyNetWaqf ?? rates.dailyNetFunds ?? 0);
      this._setHudText('hud-funds-net', i18n.t('hud.netPerDay', { net: i18n.formatCompactMoney(net, { showSign: true }) }));
      this._toggleHudClass('hud-funds-net', 'is-neg', net < 0);
      this._toggleHudClass('hud-funds-net', 'hidden', false);
    }
    this._setHudTitle(
      'chip-funds',
      i18n.t('hud.waqfTooltip', {
        waqfIncome: i18n.formatMoney(Math.round(rates.dailyWaqfIncome || 0)),
        commUpkeep: i18n.formatMoney(Math.round(rates.dailyCommercialUpkeep || 0)),
      })
    );

    // Ring-fenced Masjid Amanah Pool HUD row + lock tooltip + Monthly Hadiya payday status
    if (el('hud-amanah')) {
      this._setHudText('hud-amanah', i18n.formatMoney(simState.amanahPool || 0));
      const sRate = Math.round(rates.dailySadaqah || 0);
      this._setHudText(
        'hud-amanah-net',
        i18n.t('hud.netPerDay', { net: i18n.formatCompactMoney(sRate, { showSign: true }) })
      );
      this._toggleHudClass('hud-amanah-net', 'is-neg', false);
      this._toggleHudClass('chip-amanah', 'has-arrears', pendingArrears > 0);
      const amanahTip =
        pendingArrears > 0
          ? i18n.t('hud.amanahTooltipArrears', {
              sadaqah: i18n.formatMoney(sRate),
              hadiya: i18n.formatMoney(monthlyHadiya),
              days: i18n.formatNumber(paydayDays),
              arrears: i18n.formatMoney(pendingArrears),
            })
          : i18n.t('hud.amanahTooltip', {
              sadaqah: i18n.formatMoney(sRate),
              hadiya: i18n.formatMoney(monthlyHadiya),
              days: i18n.formatNumber(paydayDays),
            });
      this._setHudTitle('chip-amanah', amanahTip);
    }

    // [DEV TEST] anti-cheat HUD badge
    if (el('hud-dev-taint-badge')) {
      this._toggleHudClass('hud-dev-taint-badge', 'hidden', !simState.devCheatTainted);
    }

    this._setHudText('hud-old', i18n.formatNumber(simState.oldMuslims));
    const dOld = Math.round((rates.dailyOldMuslims || 0) * 10) / 10;
    this._setHudText('hud-old-rate', i18n.t('hud.ratePerDay', { val: i18n.formatCompactNumber(dOld, { decimals: 1, showSign: true }) }));
    this._toggleHudClass('hud-old-rate', 'is-neg', dOld < 0);

    this._setHudText('hud-new', i18n.formatNumber(simState.newMuslims));
    const dNew = Math.round((rates.dailyNewMuslims || 0) * 10) / 10;
    this._setHudText('hud-new-rate', i18n.t('hud.ratePerDay', { val: i18n.formatCompactNumber(dNew, { decimals: 1, showSign: true }) }));
    this._toggleHudClass('hud-new-rate', 'is-neg', dNew < 0);

    this._setHudText('hud-trust', i18n.formatPercent(simState.cityTrust));
    const dt = Math.round((rates.dailyTrustDelta || 0) * 10) / 10;
    this._setHudText('hud-trust-rate', i18n.t('hud.percentPerDay', { val: i18n.formatNumber(dt, { decimals: 1, showSign: true }) }));
    this._toggleHudClass('hud-trust-rate', 'is-neg', dt < 0);

    this._toggleHudClass('btn-toggle-lease-overlay', 'is-active', Boolean(scene?.showDistrictOverlay));

    this._setHudText('hud-ikhlas', i18n.formatPercent(simState.ikhlas));
    const hasIkhlas100 = Boolean(simState.ikhlas100Unlocked);
    this._toggleHudClass('chip-ikhlas', 'is-ikhlas-100', hasIkhlas100);
    this._toggleHudClass('hud-ikhlas-100-pill', 'hidden', !hasIkhlas100);
    const di = Math.round((rates.dailyIkhlasDelta || 0) * 10) / 10;
    this._setHudText('hud-ikhlas-rate', i18n.t('hud.percentPerDay', { val: i18n.formatNumber(di, { decimals: 1, showSign: true }) }));
    this._toggleHudClass('hud-ikhlas-rate', 'is-neg', di < 0);
    this._toggleHudClass('hud-ikhlas-rate', 'hidden', hasIkhlas100);

    // Eid / Jumu'ah / Ramadan / Seasonal Event Pill
    if (el('pill-event')) {
      const activeEid = simState.activeEidCelebration;
      const eidTypeNow = activeEid?.active ? activeEid.type : calendar.getEidType(clockState);
      if (eidTypeNow) {
        const isTier2 = Number(activeEid?.tier || 1) >= 2;
        const badgeKey = isTier2
          ? 'time.mahallaEidBadge'
          : eidTypeNow === 'eid_al_adha'
            ? 'time.eidAdhaBadge'
            : 'time.eidFitrBadge';
        this._setHudText('pill-event', i18n.t(badgeKey));
        this._setHudClass('pill-event', 'pill pill-gold');
      } else if (calendar.isRamadan(clockState)) {
        this._setHudText('pill-event', i18n.t('time.ramadanBadge'));
        this._setHudClass('pill-event', 'pill pill-gold');
      } else if (calendar.isJumuah(clockState)) {
        this._setHudText('pill-event', i18n.t('time.jumuahBadge'));
        this._setHudClass('pill-event', 'pill pill-gold');
      } else if (simState.activeSeasonalEvent) {
        const wv = simState.activeSeasonalEvent.weatherVisual;
        const evKey =
          wv === 'monsoon'
            ? 'season.monsoon.title'
            : wv === 'cold_snap'
              ? 'season.cold_snap.title'
              : `season.${simState.activeSeasonalEvent.type}.title`;
        this._setHudText('pill-event', i18n.t(evKey));
        this._setHudClass('pill-event', 'pill pill-ok');
      } else {
        this._setHudClass('pill-event', 'pill hidden');
      }
    }

    // Islami Bank button active Qard al-Hasan status
    const activeLoan = bankState?.activeLoan;
    if (el('bank-countdown-badge') && el('btn-open-bank')) {
      if (activeLoan && activeLoan.status === bankMod.BANK_STATUS.ACTIVE) {
        this._setHudText(
          'bank-countdown-badge',
          i18n.t('bank.hudBadge', {
            days: activeLoan.daysRemaining,
            rem: i18n.formatMoney(activeLoan.remainingPrincipal),
          })
        );
        this._setHudClass('bank-countdown-badge', `pill ${activeLoan.daysRemaining <= 2 ? 'pill-err' : 'pill-gold'}`);
      } else {
        this._setHudClass('bank-countdown-badge', 'pill hidden');
      }
    }

    this.syncGuidedPulse(ctx);
  }

  openGoalsModal(ctx) {
    if (ctx) this._lastContext = ctx;
    const modal = el('goals-modal');
    const briefEl = el('goals-scenario-brief');
    const listEl = el('goals-list');
    const stdSection = el('goals-standards-section');
    const stdListEl = el('goals-standards-list');
    if (!modal || !listEl || !this._lastContext?.currentScenario) return;

    const { currentScenario, scene, simState, bankState, clockState, endlessContinued } = this._lastContext;
    const scTitle = scenarios.getScenarioTitle(currentScenario, i18n.getLanguage(), i18n.t);
    const scBrief = scenarios.getScenarioBrief(currentScenario, i18n.getLanguage(), i18n.t);
    briefEl.textContent = `${scTitle} — ${scBrief}`;
    listEl.innerHTML = '';
    if (stdListEl) stdListEl.innerHTML = '';

    const renderGoalLi = (g) => {
      const li = document.createElement('li');
      li.className = `goal-item ${g.met ? 'is-met' : 'is-pending'}`;
      const label = document.createElement('div');
      label.className = 'goal-item-label';
      label.textContent = `${g.met ? '✓ ' : '○ '}${this._formatGoalText(g)}`;
      li.appendChild(label);

      const pct = this._computeGoalProgressPct(g);
      if (pct !== null) {
        const track = document.createElement('div');
        track.className = 'goal-bar-track';
        const fill = document.createElement('div');
        fill.className = `goal-bar-fill ${g.met ? 'is-met' : ''}`;
        fill.style.width = `${pct}%`;
        track.appendChild(fill);
        li.appendChild(track);
      }
      return li;
    };

    if (currentScenario.isEndless || endlessContinued) {
      stdSection?.classList.add('hidden');
      const li = document.createElement('li');
      li.className = 'goal-item is-met';
      li.textContent = i18n.t('scenario.endlessNoTargets');
      listEl.appendChild(li);
    } else {
      const evalRes = scenarios.evaluateScenarioOutcome(
        currentScenario,
        scene,
        simState,
        bankState,
        { endlessContinued, daysElapsed: clockState?.totalDaysElapsed || 0 }
      );
      const milestones = evalRes.milestones || evalRes.goals;
      const standards = evalRes.standards || [];

      for (const g of milestones) {
        listEl.appendChild(renderGoalLi(g));
      }

      if (stdSection && stdListEl) {
        if (standards.length > 0) {
          stdSection.classList.remove('hidden');
          for (const g of standards) {
            stdListEl.appendChild(renderGoalLi(g));
          }
        } else {
          stdSection.classList.add('hidden');
        }
      }
    }

    modal.classList.remove('hidden');
  }

  _computeGoalProgressPct(g) {
    if (g.type === 'noBankDefault' || g.type === 'zeroActiveLoan') return g.met ? 100 : 0;
    if (g.type === 'waqfSelfSufficient') {
      if (!g.dailyUpkeep) return g.met ? 100 : 0;
      return Math.max(0, Math.min(100, Math.round((g.dailyWaqfIncome / g.dailyUpkeep) * 100)));
    }
    if (typeof g.current === 'number' && typeof g.target === 'number' && g.target > 0) {
      return Math.max(0, Math.min(100, Math.round((g.current / g.target) * 100)));
    }
    return null;
  }

  _formatGoalText(g) {
    switch (g.type) {
      case 'popularity':
        return `${i18n.t('goal.popularity', { val: i18n.formatNumber(g.target) })} (${i18n.formatNumber(g.current)}/${i18n.formatNumber(g.target)})`;
      case 'ikhlas':
        return `${i18n.t('goal.ikhlas', { val: g.target })} (${i18n.formatPercent(g.current)})`;
      case 'maintainIkhlas':
        return `${i18n.t('goal.maintainIkhlas', { val: g.target })} (${i18n.formatPercent(g.current)})`;
      case 'reachIkhlas':
        return `${i18n.t('goal.reachIkhlas', { val: g.target })} (${i18n.formatPercent(g.current)})`;
      case 'trust':
        return `${i18n.t('goal.trust', { val: g.target })} (${i18n.formatPercent(g.current)})`;
      case 'minDistrictTrust':
        return `${i18n.t('goal.minDistrictTrust', { val: g.target })} (${i18n.formatPercent(g.current)})`;
      case 'oldMuslims':
        return `${i18n.t('goal.oldMuslims', { val: i18n.formatNumber(g.target) })} (${i18n.formatNumber(g.current)}/${i18n.formatNumber(g.target)})`;
      case 'newMuslims':
        return `${i18n.t('goal.newMuslims', { val: i18n.formatNumber(g.target) })} (${i18n.formatNumber(g.current)}/${i18n.formatNumber(g.target)})`;
      case 'buildingCount':
        return i18n.t('goal.buildingCount', {
          name: i18n.t(`buildings.${g.buildingId}.name`),
          cur: g.current,
          target: g.target,
        });
      case 'hostedEvent':
        return i18n.t('goal.hostedEvent', {
          name: i18n.t(`buildings.${g.buildingId}.name`),
          cur: g.current,
          target: g.target,
        });
      case 'waqfSelfSufficient':
        return `${i18n.t('goal.waqfSelfSufficient', { facilities: g.minFacilities })} (${i18n.formatMoney(g.dailyWaqfIncome)} / ${i18n.formatMoney(g.dailyUpkeep)}, ${i18n.formatNumber(g.activeFacilities)}/${i18n.formatNumber(g.minFacilities)})`;
      case 'zeroActiveLoan':
        return g.met
          ? i18n.t('goal.zeroActiveLoan')
          : `${i18n.t('goal.zeroActiveLoan')} (${i18n.formatMoney(g.current)})`;
      case 'noBankDefault':
        return i18n.t('goal.noBankDefault');
      case 'timeLimit':
        return i18n.t('editor.goalTimeLimit', {
          cur: i18n.formatNumber(g.current || 0),
          target: i18n.formatNumber(g.target || 0),
        });
      default:
        return '';
    }
  }

  // -------------------------------------------------------------------------
  // 3. Bottom 5-Category Slide-Up Dock & Building Cards
  // -------------------------------------------------------------------------

  _syncBuildMenuDom() {
    const dock = el('build-dock');
    const catRow = el('build-cat-row');
    const drawer = el('dock-drawer');
    const fab = el('btn-build-fab');
    const fabIcon = el('build-fab-icon');

    if (dock) {
      dock.classList.toggle('is-closed', !this.buildMenuOpen);
      dock.classList.toggle('is-open', this.buildMenuOpen);
      dock.classList.toggle('is-collapsed', !this.dockOpen);
    }
    if (catRow) catRow.classList.toggle('hidden', !this.buildMenuOpen);
    if (drawer) {
      const showTray = this.buildMenuOpen && this.dockOpen;
      drawer.classList.toggle('hidden', !showTray);
      drawer.setAttribute('aria-hidden', showTray ? 'false' : 'true');
    }
    const accessibleLabel = i18n.t(this.buildMenuOpen ? 'hud.closeBuildBtn' : 'hud.buildBtn');
    if (fab) {
      fab.setAttribute('aria-expanded', this.buildMenuOpen ? 'true' : 'false');
      fab.setAttribute('aria-label', accessibleLabel);
      fab.setAttribute('title', accessibleLabel);
      fab.classList.toggle('is-open', this.buildMenuOpen);
    }
    if (fabIcon) {
      fabIcon.innerHTML = this.buildMenuOpen ? ICONS.closeX : ICONS.hammer;
    }
  }

  closeBuildMenu() {
    this.buildMenuOpen = false;
    this.dockOpen = false;
    this._syncBuildMenuDom();
    this.cb.onBuildMenuChange?.({
      menuOpen: false,
      trayOpen: false,
      activeCategory: this.activeCategory,
    });
  }

  setDockOpen(open) {
    this.dockOpen = Boolean(open);
    if (this.dockOpen) this.buildMenuOpen = true;
    this._syncBuildMenuDom();
  }

  renderBuildDock(ctx) {
    if (ctx) this._lastContext = ctx;
    const wrap = el('dock-cards');
    if (!wrap || !this._lastContext?.simState) return;

    for (const tab of document.querySelectorAll('.dock-tab')) {
      tab.classList.toggle('is-active', tab.getAttribute('data-cat') === this.activeCategory);
    }

    const { simState, currentScenario, selectedCatalogId } = this._lastContext;
    wrap.innerHTML = '';

    const defs = placement.getBuildingsByCategory(this.activeCategory);
    for (const def of defs) {
      const { cost, fullCost, isIkhlasDiscounted } = placement.getEffectiveBuildCost(def, {
        ikhlas100Unlocked: simState.ikhlas100Unlocked,
      });

      const isUnlocked =
        scenarios.isDevUnlockActive() ||
        (def.id === 'grand_masjid' && simState.ikhlas100Unlocked) ||
        (simState.unlockedBuildingIds instanceof Set
          ? simState.unlockedBuildingIds.has(def.id)
          : simState.popularity >= (def.unlockPopularity || 0));

      const req = scenarios.getUnlockRequirementForBuilding(currentScenario, def.id);
      const reqXp = req ? req.popularity : def.unlockPopularity || 0;

      const card = document.createElement('div');
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('data-building-id', def.id);
      card.className = `building-card ${selectedCatalogId === def.id ? 'is-selected' : ''} ${!isUnlocked ? 'is-locked' : ''}`;

      const bName = i18n.t(`buildings.${def.id}.name`);
      const bDesc = i18n.t(`buildings.${def.id}.desc`);
      const fpText = i18n.t(`boot.footprint.${def.size}x${def.size}`);
      const flowSummary =
        def.dailyWaqfIncome > 0
          ? i18n.t('sandbox.waqfIncomeShort', { income: i18n.formatMoney(def.dailyWaqfIncome) })
          : (def.monthlyRent || 0) > 0
            ? `${i18n.t('hud.upkeepShort', { cost: i18n.formatMoney(def.dailyUpkeep) })} • ${i18n.t('masjid.rentShort', { rent: i18n.formatMoney(def.monthlyRent) })}`
            : i18n.t('hud.upkeepShort', { cost: i18n.formatMoney(def.dailyUpkeep) });
      card.title = `${bName} (${fpText}) — ${bDesc} • ${i18n.formatMoney(cost)} (${flowSummary})`;

      // Circular 24x24 `ⓘ` Building Info button on top-right corner
      const infoBtn = document.createElement('button');
      infoBtn.type = 'button';
      infoBtn.className = 'card-info-btn';
      infoBtn.textContent = 'ⓘ';
      const infoLabel = `${i18n.t('binfo.infoBtnLabel')}: ${bName}`;
      infoBtn.setAttribute('aria-label', infoLabel);
      infoBtn.title = `${bName} — ${bDesc}`;
      infoBtn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
      });
      infoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openBuildingInfoModal({ def, building: null, source: 'catalog' }, this._lastContext);
      });

      // Live pixel thumbnail canvas
      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'card-thumb-row';

      const canvas = document.createElement('canvas');
      canvas.width = 42;
      canvas.height = 42;
      canvas.className = 'card-thumb pixel-art';
      drawBuildingThumbnail(canvas, def.spriteKey);

      const badgesCol = document.createElement('div');
      badgesCol.className = 'card-badges-col';

      const fpRow = document.createElement('div');
      fpRow.className = 'card-fp-row';

      const fp = document.createElement('span');
      fp.className = 'card-fp';
      fp.textContent = fpText;

      const daysBadge = document.createElement('span');
      daysBadge.className = 'card-days';
      daysBadge.textContent = i18n.t('hud.buildDaysShort', {
        days: placement.getBuildingConstructionDays(def),
      });

      fpRow.append(fp, daysBadge);
      badgesCol.appendChild(fpRow);

      if (isIkhlasDiscounted) {
        const discBadge = document.createElement('span');
        discBadge.className = 'card-discount';
        discBadge.textContent = i18n.t('sandbox.ikhlasDiscountBadge');
        badgesCol.appendChild(discBadge);
      } else if (!isUnlocked && def.id === 'grand_masjid') {
        const hintBadge = document.createElement('span');
        hintBadge.className = 'card-discount';
        hintBadge.textContent = i18n.t('hud.ikhlasGrandHint');
        badgesCol.appendChild(hintBadge);
      }

      thumbWrap.append(canvas, badgesCol);

      const name = document.createElement('div');
      name.className = 'card-name';
      name.textContent = bName;

      const desc = document.createElement('div');
      desc.className = 'card-desc';
      desc.textContent = bDesc;

      const costRow = document.createElement('div');
      costRow.className = 'card-cost-row';
      if (!isUnlocked) {
        const lockEl = document.createElement('span');
        lockEl.className = 'card-locked-req';
        lockEl.textContent = i18n.t('place.err.locked', { xp: i18n.formatNumber(reqXp) });
        costRow.appendChild(lockEl);
      } else {
        if (isIkhlasDiscounted && fullCost) {
          const strike = document.createElement('span');
          strike.className = 'price-strike';
          strike.textContent = i18n.formatMoney(fullCost);
          costRow.appendChild(strike);
        }
        const costEl = document.createElement('span');
        costEl.className = 'card-cost';
        costEl.textContent = i18n.formatMoney(cost);
        costRow.appendChild(costEl);

        const flowEl = document.createElement('span');
        flowEl.className = `card-flow ${def.dailyWaqfIncome > 0 ? 'is-waqf' : ''}`;
        flowEl.textContent = flowSummary;
        costRow.appendChild(flowEl);
      }

      card.append(infoBtn, thumbWrap, name, desc, costRow);
      card.addEventListener('click', () => {
        this.cb.onSelectCatalog?.(def.id);
      });
      card.addEventListener('keydown', (e) => {
        if (e.target === infoBtn) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.cb.onSelectCatalog?.(def.id);
        }
      });

      wrap.appendChild(card);
    }
  }

  // -------------------------------------------------------------------------
  // 4. Placement Ghost Bar & Temporary Event Setup Modal
  // -------------------------------------------------------------------------

  positionPlacementBar() {
    // v2.2.1: Placement Confirm Bar is permanently docked at bottom center of viewport via CSS
    const bar = el('placement-confirm-bar');
    if (!bar) return;
    bar.style.left = '';
    bar.style.top = '';
  }

  renderPlacementBar(pending, ctx) {
    if (ctx) this._lastContext = ctx;
    const bar = el('placement-confirm-bar');
    if (!bar) return;

    if (!pending) {
      bar.classList.add('hidden');
      bar.style.left = '';
      bar.style.top = '';
      return;
    }

    bar.classList.remove('hidden');
    const { def, validation } = pending;
    const simState = this._lastContext?.simState;
    const bankFrozen = Boolean(this._lastContext?.bankState?.frozen);
    const currentScenario = this._lastContext?.currentScenario;

    el('confirm-building-name').textContent = i18n.t(`buildings.${def.id}.name`);

    const modeBadge = el('confirm-mode-badge');
    const discountBadge = el('confirm-discount-badge');
    const costLine = el('confirm-cost-line');
    const radiusLine = el('confirm-radius-line');
    const warnLine = el('confirm-warning-line');
    const confirmBtn = el('btn-confirm-place');

    if (bankFrozen) {
      modeBadge.textContent = i18n.t('bank.frozenNote');
      modeBadge.className = 'pill pill-err';
    } else if (validation.placementMode === placement.PLACEMENT_MODES.LEASE_STOREFRONT) {
      modeBadge.textContent = i18n.t('place.mode.leaseStorefront');
      modeBadge.className = 'pill pill-ok';
    } else if (validation.placementMode === placement.PLACEMENT_MODES.EMPTY_RENT_LOT) {
      modeBadge.textContent = i18n.t('place.mode.emptyRentLot');
      modeBadge.className = 'pill pill-ok';
    } else if (validation.placementMode === placement.PLACEMENT_MODES.RENT_PLOT) {
      modeBadge.textContent = i18n.t('place.mode.rentPlot');
      modeBadge.className = 'pill pill-ok';
    } else if (validation.placementMode === placement.PLACEMENT_MODES.OPEN_LAND) {
      modeBadge.textContent = i18n.t('place.mode.openLand');
      modeBadge.className = 'pill pill-ok';
    } else {
      const req = scenarios.getUnlockRequirementForBuilding(currentScenario, def.id);
      modeBadge.textContent = i18n.t(validation.reasonKey || 'place.err.blocked', {
        need: i18n.formatMoney(validation.upfrontCost),
        xp: i18n.formatNumber(req ? req.popularity : def.unlockPopularity),
      });
      modeBadge.className = 'pill pill-err';
    }

    discountBadge.classList.toggle('hidden', !validation.isIkhlasDiscounted);

    const breakdownKey =
      validation.placementMode === placement.PLACEMENT_MODES.LEASE_STOREFRONT
        ? 'place.leaseBreakdown'
        : 'place.costBreakdown';
    let costText = i18n.t(breakdownKey, {
      build: i18n.formatMoney(validation.upfrontCost),
      upkeep: i18n.formatMoney(validation.dailyCost),
    });
    costText += ` | ${i18n.t('place.buildTime', { days: placement.getBuildingConstructionDays(def) })}`;
    if ((def.monthlyRent || 0) > 0) {
      costText += ` | ${i18n.t('masjid.monthlyRentShort', { rent: i18n.formatMoney(def.monthlyRent) })}`;
    } else if (config.isPermanentWaqfMasjidId(def.id)) {
      costText += ` | ${i18n.t('masjid.permanentWaqfShort')}`;
    }
    if (def.dailyWaqfIncome > 0) {
      costText += ` | ${i18n.t('sandbox.waqfIncomeShort', { income: i18n.formatMoney(def.dailyWaqfIncome) })}`;
    }
    costLine.textContent = costText;

    const radParts = [];
    if (def.coverageRadius) {
      radParts.push(
        i18n.t(
          config.isPrayerSpaceId(def.id) ? 'masjid.walkingReachRadius' : 'place.coverageRadius',
          { tiles: def.coverageRadius }
        )
      );
    }
    if (def.noiseRadius) radParts.push(i18n.t('place.noiseRadius', { tiles: def.noiseRadius }));
    if (validation.valid && validation.hasRoadAccess === false) {
      radParts.push(i18n.t('binfo.offRoadBadge'));
    }
    radiusLine.textContent = radParts.join(' • ');

    // Optional Masjid Name + Suggest Name (↻) on prayer space placement
    const nameRow = el('confirm-masjid-name-row');
    const nameInp = el('confirm-masjid-name-input');
    const suggestBtn = el('btn-confirm-suggest-name');
    if (nameRow && nameInp && suggestBtn) {
      if (config.isPrayerSpaceId(def.id)) {
        nameRow.classList.remove('hidden');
        nameInp.placeholder = i18n.t('masjid.namePlaceholder', {
          type: i18n.t(`buildings.${def.id}.name`),
        });
        if (document.activeElement !== nameInp) {
          nameInp.value = pending.customName || '';
        }
        suggestBtn.innerHTML = `${ICONS.cycleArrow} <span>${i18n.t('masjid.suggestNameBtn')}</span>`;
        suggestBtn.title = i18n.t('masjid.suggestNameBtn');
      } else {
        nameRow.classList.add('hidden');
        nameInp.value = '';
      }
    }

    // Guided vs Classic enforcement: strictly hide warnings in Classic mode
    const isGuided = simState?.difficulty === config.DIFFICULTY_MODES.GUIDED;
    if (isGuided && validation.warnings && validation.warnings.length > 0) {
      warnLine.textContent = validation.warnings
        .map((w) => (typeof w === 'string' ? i18n.t(w) : i18n.t(w.key, w.params)))
        .join(' ');
      warnLine.classList.remove('hidden');
    } else {
      warnLine.classList.add('hidden');
    }

    if (confirmBtn) confirmBtn.disabled = !validation.valid || bankFrozen;
    const confirmLbl = el('confirm-place-label');
    if (confirmLbl) {
      confirmLbl.textContent = i18n.t('place.confirmWithCost', {
        cost: i18n.formatMoney(validation.upfrontCost),
      });
    }
    this.positionPlacementBar();
  }

  openEventConfigModal(pending) {
    const modal = el('event-config-modal');
    if (!modal || !pending) return;

    const { def, gx, gy, facing } = pending;
    this.pendingEventConfig = {
      def,
      gx,
      gy,
      facing,
      durationDays: def.durationOptions[0],
      speakerVolume: def.speakerVolumeOptions?.[1] || def.speakerVolumeOptions?.[0] || 'balanced',
    };

    el('event-modal-name').textContent = i18n.t(`buildings.${def.id}.name`);
    this.renderEventModalOptions();
    modal.classList.remove('hidden');
  }

  closeEventConfigModal() {
    this.pendingEventConfig = null;
    el('event-config-modal')?.classList.add('hidden');
  }

  renderEventModalOptions() {
    if (!this.pendingEventConfig) return;
    const { def, durationDays, speakerVolume } = this.pendingEventConfig;

    const setupNoteEl = el('event-modal-setup-note');
    if (setupNoteEl) {
      setupNoteEl.textContent = i18n.t('eventModal.setupNoteDays', {
        days: placement.getBuildingConstructionDays(def),
      });
    }

    const durWrap = el('event-duration-options');
    durWrap.innerHTML = '';
    for (const d of def.durationOptions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pixel-btn ${d === durationDays ? 'is-active' : ''}`;
      btn.textContent = i18n.t('eventModal.daysOption', { days: d });
      btn.addEventListener('click', () => {
        this.pendingEventConfig.durationDays = d;
        this.renderEventModalOptions();
      });
      durWrap.appendChild(btn);
    }

    const volSection = el('event-volume-section');
    const volWrap = el('event-volume-options');
    if (def.speakerVolumeOptions && def.speakerVolumeOptions.length > 0) {
      volSection.classList.remove('hidden');
      volWrap.innerHTML = '';
      for (const v of def.speakerVolumeOptions) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `pixel-btn ${v === speakerVolume ? 'is-active' : ''}`;
        btn.textContent = i18n.t(`eventModal.vol.${v}`);
        btn.addEventListener('click', () => {
          this.pendingEventConfig.speakerVolume = v;
          if (this._lastContext?.scene?.placementPreview) {
            this._lastContext.scene.placementPreview.noiseRadius =
              placement.getEffectiveNoiseRadius(def, v);
          }
          this.renderEventModalOptions();
        });
        volWrap.appendChild(btn);
      }
    } else {
      volSection.classList.add('hidden');
    }

    const cost = placement.computeEventUpfrontCost(def, durationDays);
    const isUnlimitedFunds = Boolean(
      this._lastContext?.simState?.unlimitedFunds ||
        scenarios.isEndlessNoLimit(this._lastContext?.currentScenario)
    );
    const funds = isUnlimitedFunds ? Infinity : (this._lastContext?.simState?.funds ?? Infinity);
    const canAfford = funds >= cost && !this._lastContext?.bankState?.frozen;
    const totalEl = el('event-total-cost');
    if (totalEl) {
      const baseText = i18n.t('eventModal.totalCost', { cost: i18n.formatMoney(cost) });
      totalEl.textContent = canAfford
        ? baseText
        : `${baseText} — ${i18n.t('place.err.insufficientFunds', { need: i18n.formatMoney(cost) })}`;
    }
    const confirmBtn = el('btn-event-confirm');
    if (confirmBtn) {
      confirmBtn.disabled = !canAfford;
    }
  }

  // -------------------------------------------------------------------------
  // 5. Building Inspection & Upgrade Sheet
  // -------------------------------------------------------------------------

  closeInspectSheet() {
    this.demolishConfirmId = null;
    el('inspect-sheet')?.classList.add('hidden');
  }

  closeBuildingInfoModal() {
    this.demolishConfirmId = null;
    this.buildingInfoTarget = null;
    this.binfoInteriorExpanded = false;
    const modal = el('building-info-modal');
    modal?.querySelector?.('.binfo-modal-card')?.classList.remove('has-interior-backdrop');
    el('binfo-interior-banner')?.classList.remove('is-expanded');
    el('binfo-interior-banner')?.classList.add('hidden');
    modal?.classList.add('hidden');
  }

  _syncBuildingInfoTabs() {
    const isMap = this.buildingInfoTarget?.source === 'map' && Boolean(this.buildingInfoTarget?.building);
    const tabsBar = el('binfo-tabs-bar');
    const ovBtn = el('btn-binfo-tab-overview');
    const upBtn = el('btn-binfo-tab-upgrades');
    const ovPane = el('binfo-overview-pane');
    const liveActions = el('binfo-live-actions-wrap');
    const upPane = el('binfo-upgrades-pane');

    if (!isMap) {
      tabsBar?.classList.add('hidden');
      ovPane?.classList.remove('hidden');
      return;
    }
    tabsBar?.classList.remove('hidden');
    const showUpgrades = this.binfoActiveTab === 'upgrades';
    ovBtn?.classList.toggle('is-active', !showUpgrades);
    upBtn?.classList.toggle('is-active', showUpgrades);
    ovPane?.classList.toggle('hidden', showUpgrades);
    liveActions?.classList.toggle('hidden', showUpgrades);
    upPane?.classList.toggle('hidden', !showUpgrades);
  }

  _syncInteriorBannerDom() {
    const banner = el('binfo-interior-banner');
    const toggleBtn = el('btn-binfo-toggle-interior');
    if (!banner) return;
    banner.classList.toggle('is-expanded', Boolean(this.binfoInteriorExpanded));
    if (toggleBtn) {
      toggleBtn.textContent = i18n.t(
        this.binfoInteriorExpanded ? 'masjid.collapseInteriorBtn' : 'masjid.viewInteriorBtn'
      );
    }
  }

  openBuildingInfoModal({ def = null, building = null, source = 'catalog', tab = null } = {}, ctx = null) {
    if (ctx) this._lastContext = ctx;
    const modal = el('building-info-modal');
    if (!modal) return;

    const resolvedDef =
      def || (building ? placement.getBuildingDef(building.defId || building.spriteKey) : null);
    if (!resolvedDef) return;

    const prevTargetId = this.buildingInfoTarget?.building?.id || this.buildingInfoTarget?.def?.id || null;
    const nextTargetId = (building && building.isPlayer ? building.id : null) || resolvedDef.id;
    if (prevTargetId !== nextTargetId) {
      this.binfoInteriorExpanded = false;
      this.binfoActiveTab = tab || 'overview';
    } else if (tab) {
      this.binfoActiveTab = tab;
    }

    this.buildingInfoTarget = {
      def: resolvedDef,
      building: building && building.isPlayer ? building : null,
      source: building && building.isPlayer ? 'map' : source,
    };

    const activeCtx = this._lastContext || {};
    const { scene, simState, bankState, currentScenario, clockState } = activeCtx;
    const isMapInspect = this.buildingInfoTarget.source === 'map' && Boolean(this.buildingInfoTarget.building);
    const b = this.buildingInfoTarget.building;
    const isPrayer = config.isPrayerSpaceId(resolvedDef.id);
    const lang = i18n.getLanguage();

    // 1. Lazy-Loaded 16:9 Masjid Interior Backdrop — ONLY when inspecting a placed mosque on the map (NOT Build Menu)
    // Strictly HTML <img>, ZERO PixiJS VRAM, ZERO backdrop-filter blur over WebGL.
    const modalCard = modal.querySelector?.('.binfo-modal-card') || null;
    const interiorBanner = el('binfo-interior-banner');
    const interiorImg = el('binfo-interior-img');
    const interiorTheme = el('binfo-interior-theme');
    const interiorUpgWrap = el('binfo-interior-upgrades');
    if (interiorBanner && interiorImg) {
      if (isMapInspect && isPrayer && b) {
        const variantIdx = config.resolveInteriorVariantIndex(b);
        if (!Number.isInteger(b.interiorVariant) || b.interiorVariant < 0 || b.interiorVariant >= 3) {
          b.interiorVariant = variantIdx;
        }
        const spec = config.getMasjidInteriorSpec(b.defId || b.spriteKey || resolvedDef.id, variantIdx);
        if (spec) {
          modalCard?.classList.add('has-interior-backdrop');
          interiorBanner.classList.remove('hidden');
          const targetSrc = `./${spec.runtimePath}`;
          if (interiorImg.getAttribute('src') !== targetSrc) {
            interiorImg.setAttribute('src', targetSrc);
          }
          const themeText = lang === 'bn' ? spec.themeBn : spec.themeEn;
          interiorImg.setAttribute('alt', `${i18n.t(`buildings.${resolvedDef.id}.name`)} — ${themeText}`);
          if (interiorTheme) interiorTheme.textContent = themeText;
          if (interiorUpgWrap) {
            interiorUpgWrap.innerHTML = '';
            const boughtSet = new Set(b.upgradesPurchased || []);
            for (const upg of resolvedDef.upgrades || []) {
              if (!boughtSet.has(upg.id)) continue;
              const pill = document.createElement('span');
              pill.className = 'pill pill-gold binfo-interior-upg-pill';
              pill.textContent = `✓ ${i18n.t(`buildings.${resolvedDef.id}.${upg.i18nSlot}.name`)}`;
              interiorUpgWrap.appendChild(pill);
            }
          }
          this._syncInteriorBannerDom();
        } else {
          modalCard?.classList.remove('has-interior-backdrop');
          interiorBanner.classList.remove('is-expanded');
          interiorBanner.classList.add('hidden');
        }
      } else {
        modalCard?.classList.remove('has-interior-backdrop');
        interiorBanner.classList.remove('is-expanded');
        interiorBanner.classList.add('hidden');
      }
    }

    drawBuildingThumbnail(el('binfo-thumb'), resolvedDef.spriteKey);
    const baseTypeName = i18n.t(`buildings.${resolvedDef.id}.name`);
    const displayTitle =
      isMapInspect && isPrayer && b.customName
        ? `${b.customName} (${baseTypeName})`
        : baseTypeName;
    const nameEl = el('binfo-name');
    if (nameEl) nameEl.textContent = displayTitle;
    const catPill = el('binfo-cat-pill');
    if (catPill) catPill.textContent = i18n.t(`category.${resolvedDef.category}`);
    const fpPill = el('binfo-fp-pill');
    if (fpPill) fpPill.textContent = i18n.t(`boot.footprint.${resolvedDef.size}x${resolvedDef.size}`);

    // Hadiya Pending / Prolonged Arrears Header Badge
    const hadiyaPill = el('binfo-hadiya-pill');
    if (hadiyaPill) {
      if (isMapInspect && isPrayer && (b.hadiyaArrears || 0) > 0.009) {
        const uDays = Math.max(1, Math.ceil(b.unpaidHadiyaDays || 1));
        const inGrace = uDays <= config.HADIYA_GRACE_DAYS;
        hadiyaPill.textContent = i18n.t(
          inGrace ? 'hadiya.badgePendingGrace' : 'hadiya.badgeOverdue',
          {
            amount: i18n.formatMoney(b.hadiyaArrears),
            day: i18n.formatNumber(uDays),
          }
        );
        hadiyaPill.className = `pill ${inGrace ? 'pill-gold' : 'pill-err'}`;
      } else {
        hadiyaPill.className = 'pill hidden';
      }
    }

    const descEl = el('binfo-desc');
    if (descEl) descEl.textContent = i18n.t(`buildings.${resolvedDef.id}.desc`);

    // Compute effective stats (live synergies & upgrades if placed on map; base catalog stats otherwise)
    let eff = null;
    let printRed = 0;
    let printBonus = 0;
    const activeBakeries = [];
    if (isMapInspect && scene) {
      for (const pb of (scene.structures || []).filter((s) => s.isPlayer)) {
        if (pb.isConstructing || pb.isPaused) continue;
        const bDef = placement.getBuildingDef(pb.defId || pb.spriteKey);
        if (!bDef) continue;
        if (bDef.id === 'print_room') {
          printRed = Math.max(printRed, bDef.synergy?.citywideDawahUpkeepReduction ?? 0.25);
          printBonus = Math.max(printBonus, bDef.synergy?.citywideDawahEffectivenessBonus ?? 0.35);
        } else if (bDef.id === 'waqf_bakery') {
          activeBakeries.push({ building: pb, radius: bDef.synergy?.radius ?? 4, reduction: 0.4 });
        }
      }
      eff = simulation.computeEffectiveBuildingMetrics(b, resolvedDef, scene, {
        printRoomUpkeepReduction: printRed,
        printRoomDawahBonus: printBonus,
        activeBakeries,
      });
    }

    // Live placed status + District Zone bonus row
    const liveRow = el('binfo-live-row');
    const statusPill = el('binfo-status-pill');
    const distLine = el('binfo-district-line');
    const activeZoneBonuses = [];
    if (isMapInspect && liveRow && statusPill && distLine) {
      liveRow.classList.remove('hidden');
      const daysLeft = b.constructionDaysLeft ?? b.constructionDaysRemaining ?? 0;
      if (b.isConstructing || daysLeft > 0) {
        const daysDisplay = daysLeft >= 1 ? Math.ceil(daysLeft) : Math.round(daysLeft * 10) / 10;
        statusPill.textContent = i18n.t('binfo.statusConstructing', {
          days: i18n.formatNumber(daysDisplay, { decimals: daysDisplay % 1 ? 1 : 0 }),
        });
        statusPill.className = 'pill pill-gold';
      } else if (b.isPaused) {
        statusPill.textContent = i18n.t('binfo.statusPaused');
        statusPill.className = 'pill pill-err';
      } else if (b.isTemporaryEvent) {
        const remDays = Math.max(0, b.eventDaysRemaining || 0).toFixed(1);
        statusPill.textContent = i18n.t('binfo.statusEvent', { days: remDays });
        statusPill.className = 'pill pill-gold';
      } else {
        statusPill.textContent = i18n.t('binfo.statusActive');
        statusPill.className = 'pill pill-ok';
      }

      const tile = scene?.tiles?.[b.gy]?.[b.gx];
      const isNatureItem =
        config.isNatureLandscapeEntity(resolvedDef) ||
        config.isNatureLandscapeEntity(b);
      const distKey = !isNatureItem && tile?.district ? tile.district : null;
      distLine.textContent = '';
      if (distKey) {
        distLine.classList.remove('hidden');
        const dTrust = simState?.districtTrust?.[distKey] ?? simState?.cityTrust ?? 0;
        const distTxt = i18n.t('inspect.districtTrust', {
          district: i18n.t(`district.${distKey}.name`),
          trust: i18n.formatPercent(dTrust),
        });
        if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
          distLine.append(createDistrictSwatch(distKey), document.createTextNode(distTxt));
        } else {
          distLine.textContent = distTxt;
        }

        if (distKey === 'university_quarter' && resolvedDef.synergy?.universityCuriosityBonus) {
          activeZoneBonuses.push(i18n.t('binfo.zoneBonusCampus'));
        }
        if (distKey === 'quiet_suburbs') {
          const nRad = placement.getEffectiveNoiseRadius(resolvedDef, b.speakerVolume || 'balanced');
          activeZoneBonuses.push(i18n.t(nRad <= 0 ? 'binfo.zoneBonusSuburbQuiet' : 'binfo.zoneWarnSuburbNoise'));
        }
      } else {
        distLine.classList.add('hidden');
      }
      const activeWeather = simState?.activeSeasonalEvent?.type;
      if (
        (activeWeather === 'heatwave' && (resolvedDef.id === 'water_station' || resolvedDef.id === 'medical_outpost')) ||
        (activeWeather === 'monsoon_winter' && (resolvedDef.id === 'relief_depot' || resolvedDef.id === 'food_tent'))
      ) {
        activeZoneBonuses.push(i18n.t('binfo.zoneBonusWeather'));
      }
      if ((resolvedDef.id === 'food_tent' || resolvedDef.id === 'iftar_pavilion') && eff && eff.upkeep < (b.dailyCost || resolvedDef.dailyUpkeep)) {
        activeZoneBonuses.push(i18n.t('inspect.synergyBakery'));
      }
      if ((resolvedDef.id === 'dawah_stall' || resolvedDef.id === 'inquiry_desk' || resolvedDef.id === 'library_annex') && printRed > 0) {
        activeZoneBonuses.push(i18n.t('inspect.synergyPrint'));
      }
    } else if (liveRow) {
      liveRow.classList.add('hidden');
    }

    // Placed Prayer Space Custom Name, Daily Sadaqah & Monthly Staff Hadiya Controls
    const masjidSec = el('binfo-masjid-section');
    if (masjidSec) {
      if (isMapInspect && isPrayer) {
        masjidSec.classList.remove('hidden');
        const mInp = el('binfo-masjid-name-input');
        if (mInp) {
          mInp.placeholder = i18n.t('masjid.namePlaceholder', { type: baseTypeName });
          if (document.activeElement !== mInp) {
            mInp.value = b.customName || '';
          }
        }
        const sugBtn = el('btn-binfo-suggest-name');
        if (sugBtn) {
          sugBtn.innerHTML = `${ICONS.cycleArrow} <span>${i18n.t('masjid.suggestNameBtn')}</span>`;
        }

        const ledgerBox = el('binfo-masjid-ledger');
        if (ledgerBox) {
          ledgerBox.innerHTML = '';
          const estSadaqah = eff
            ? simulation.computePrayerSpaceDailySadaqah(b, resolvedDef, eff, scene, simState, clockState)
            : 0;
          const monthlyHadiya = simulation.computeMasjidMonthlyHadiya(b, resolvedDef, simState);
          const monthlyRent = simulation.computeMasjidMonthlyRent(b, resolvedDef, simState);
          const paydayDays = calendar.getDaysUntilMonthRollover(clockState);
          const staffRoleKey = `hadiya.role.${resolvedDef.id}`;

          const topSummary = document.createElement('div');
          topSummary.className = 'binfo-hadiya-summary';
          const rentSegment =
            monthlyRent > 0
              ? ` • ${i18n.t('masjid.monthlyRentLine', { amount: i18n.formatMoney(monthlyRent) })}`
              : ` • ${i18n.t('masjid.permanentWaqfShort')}`;
          topSummary.textContent = `${i18n.t('hadiya.dailySadaqahLine', {
            amount: i18n.formatMoney(Math.round(estSadaqah)),
          })} • ${i18n.t('hadiya.monthlyLine', {
            amount: i18n.formatMoney(monthlyHadiya),
            days: i18n.formatNumber(paydayDays),
          })}${rentSegment}`;

          const roleLine = document.createElement('div');
          roleLine.className = 'binfo-hadiya-role';
          roleLine.textContent = i18n.t(staffRoleKey);

          const reachLine = document.createElement('div');
          reachLine.className = 'binfo-hadiya-note';
          reachLine.textContent = i18n.t('masjid.walkingReachNote', {
            tiles: i18n.formatNumber(resolvedDef.coverageRadius || 3),
          });

          const tierRow = document.createElement('div');
          tierRow.className = 'option-row binfo-hadiya-tier-row';
          for (const tier of [config.HADIYA_TIERS.MODEST, config.HADIYA_TIERS.GENEROUS]) {
            const tBtn = document.createElement('button');
            tBtn.type = 'button';
            const activeTier = (b.hadiyaTier || config.HADIYA_TIERS.MODEST) === tier;
            tBtn.className = `pixel-btn ${activeTier ? 'is-active' : ''}`;
            const tierProbe = { ...b, hadiyaTier: tier, isConstructing: false, isPaused: false, constructionDaysLeft: 0 };
            const tierAmt = simulation.computeMasjidMonthlyHadiya(tierProbe, resolvedDef, simState);
            tBtn.textContent = i18n.t(
              tier === config.HADIYA_TIERS.GENEROUS ? 'hadiya.tierGenerousBtn' : 'hadiya.tierModestBtn',
              { amount: i18n.formatMoney(tierAmt) }
            );
            tBtn.addEventListener('click', () => {
              this.cb.onSetMasjidHadiyaTier?.(b, tier);
            });
            tierRow.appendChild(tBtn);
          }

          const tierNote = document.createElement('div');
          tierNote.className = 'binfo-hadiya-note';
          tierNote.textContent = i18n.t(
            (b.hadiyaTier || config.HADIYA_TIERS.MODEST) === config.HADIYA_TIERS.GENEROUS
              ? 'hadiya.generousNote'
              : 'hadiya.modestNote'
          );

          ledgerBox.append(topSummary, roleLine, tierRow, tierNote, reachLine);
        }
      } else {
        masjidSec.classList.add('hidden');
      }
    }

    // Core 3-tile grid: Cost, Build Duration, Daily Waqf Surplus / Maintenance
    const coreGrid = el('binfo-core-grid');
    if (coreGrid) {
      coreGrid.innerHTML = '';
      const { cost, fullCost, isIkhlasDiscounted } = placement.getEffectiveBuildCost(resolvedDef, {
        ikhlas100Unlocked: Boolean(simState?.ikhlas100Unlocked),
      });
      const buildDays = placement.getBuildingConstructionDays(resolvedDef);
      const effWaqf = eff ? Math.round(eff.waqfIncome) : (resolvedDef.dailyWaqfIncome || 0);
      const effUpkeep = eff ? Math.round(eff.upkeep) : (resolvedDef.dailyUpkeep || 0);
      const netWaqf = effWaqf - effUpkeep;

      const makeStatTile = (lbl, valText, cls = '') => {
        const box = document.createElement('div');
        box.className = 'binfo-stat-tile';
        const l = document.createElement('span');
        l.className = 'binfo-stat-lbl';
        l.textContent = lbl;
        const v = document.createElement('span');
        v.className = `binfo-stat-val ${cls}`.trim();
        v.textContent = valText;
        box.append(l, v);
        return box;
      };

      const displayCost = isMapInspect && b.upfrontPaid > 0
        ? i18n.formatMoney(b.upfrontPaid)
        : isIkhlasDiscounted && fullCost
          ? `${i18n.formatMoney(cost)} (${i18n.t('sandbox.ikhlasDiscountBadge')})`
          : i18n.formatMoney(cost);
      coreGrid.appendChild(makeStatTile(i18n.t('binfo.costLabel'), displayCost));
      coreGrid.appendChild(
        makeStatTile(
          i18n.t('binfo.durationLabel'),
          i18n.t('binfo.durationVal', { days: i18n.formatNumber(buildDays) })
        )
      );
      if (effWaqf > 0) {
        coreGrid.appendChild(
          makeStatTile(
            i18n.t('binfo.dailyWaqfLabel'),
            `${i18n.formatMoney(netWaqf, { showSign: true })}/${i18n.getLanguage() === 'bn' ? 'দিন' : 'd'}`,
            'is-waqf'
          )
        );
      } else {
        coreGrid.appendChild(
          makeStatTile(
            i18n.t('binfo.dailyMaintLabel'),
            `-${i18n.formatMoney(effUpkeep)}/${i18n.getLanguage() === 'bn' ? 'দিন' : 'd'}`,
            'is-upkeep'
          )
        );
      }
    }

    // Structured Effect Badges
    const effectsGrid = el('binfo-effects-grid');
    if (effectsGrid) {
      effectsGrid.innerHTML = '';
      const addBadge = (text, special = false) => {
        const badge = document.createElement('span');
        badge.className = `binfo-effect-badge ${special ? 'is-special' : ''}`.trim();
        badge.textContent = text;
        effectsGrid.appendChild(badge);
      };

      const popVal = Math.round(eff ? eff.popularityPerDay : (resolvedDef.popularityPerDay || 0));
      const trustVal = eff ? eff.trustDeltaPerDay : (resolvedDef.trustDeltaPerDay || 0);
      const ikhlasVal = eff ? (eff.ikhlasImpact ?? resolvedDef.ikhlasImpact ?? 0) : (resolvedDef.ikhlasImpact || 0);
      const oldCap = eff ? eff.oldMuslimCapacity : (resolvedDef.oldMuslimCapacity || 0);
      const newCap = eff ? eff.newMuslimSupportCapacity : (resolvedDef.newMuslimSupportCapacity || 0);

      if (popVal > 0) addBadge(i18n.t('binfo.effPop', { val: i18n.formatNumber(popVal) }));
      if (trustVal > 0) addBadge(i18n.t('binfo.effTrust', { val: i18n.formatNumber(trustVal, { decimals: 1 }) }));
      if (ikhlasVal > 0) addBadge(i18n.t('binfo.effIkhlas', { val: i18n.formatNumber(ikhlasVal, { decimals: 1 }) }));
      if (oldCap > 0) addBadge(i18n.t('binfo.effOld', { val: i18n.formatNumber(oldCap) }));
      if (newCap > 0) addBadge(i18n.t('binfo.effNew', { val: i18n.formatNumber(newCap) }));
      if (resolvedDef.dawahCapable) addBadge(i18n.t('binfo.effDawah'), true);
      if (resolvedDef.minEffectiveTrust > 0) {
        addBadge(i18n.t('binfo.effMinTrust', { val: i18n.formatNumber(resolvedDef.minEffectiveTrust) }), true);
      }
      if (resolvedDef.coverageRadius > 0) {
        addBadge(
          i18n.t(
            isPrayer ? 'masjid.walkingReachRadius' : 'binfo.effRadius',
            { tiles: i18n.formatNumber(resolvedDef.coverageRadius) }
          )
        );
      }
      if (config.isLeasedPrayerSpaceId(resolvedDef.id)) {
        addBadge(
          i18n.t('masjid.leasedSpaceBadge', {
            rent: i18n.formatMoney(resolvedDef.monthlyRent || 90),
          }),
          true
        );
      } else if (config.isPermanentWaqfMasjidId(resolvedDef.id)) {
        addBadge(i18n.t('masjid.permanentWaqfBadge'), true);
      }
      if (isMapInspect && eff && eff.hasRoadAccess === false) {
        addBadge(i18n.t('binfo.offRoadBadge'), true);
      }
      const effNoise = isMapInspect
        ? placement.getEffectiveNoiseRadius(resolvedDef, b.speakerVolume || 'balanced')
        : (resolvedDef.noiseRadius || 0);
      if (effNoise > 0) {
        addBadge(i18n.t('binfo.effNoise', { tiles: i18n.formatNumber(effNoise) }), true);
      }
      if (!resolvedDef.allowedTileTypes?.includes('empty_land') && !resolvedDef.canLeaseStorefront) {
        addBadge(i18n.t('binfo.waqfPlotOnlyBadge'), true);
      }
      if (resolvedDef.synergy?.jumuahBonus) {
        addBadge(i18n.t('binfo.effJumuah', { mult: i18n.formatNumber(resolvedDef.synergy.jumuahBonus, { decimals: 1 }) }), true);
      }
      if (resolvedDef.synergy?.ramadanMultiplier) {
        addBadge(i18n.t('binfo.effRamadan', { mult: i18n.formatNumber(resolvedDef.synergy.ramadanMultiplier, { decimals: 1 }) }), true);
      }
      if (resolvedDef.synergy?.universityCuriosityBonus) {
        addBadge(i18n.t('binfo.effCampus'), true);
      }
      if (resolvedDef.id === 'print_room') addBadge(i18n.t('binfo.effPrintSyn'), true);
      if (resolvedDef.id === 'waqf_bakery') addBadge(i18n.t('binfo.effBakerySyn'), true);
      if (resolvedDef.id === 'grand_masjid') {
        addBadge(i18n.t('binfo.effIkhlas75', { cost: i18n.formatMoney(resolvedDef.ikhlasDiscountCost || 6250) }), true);
      }
      if (resolvedDef.isTemporaryEvent && Array.isArray(resolvedDef.durationOptions)) {
        addBadge(
          i18n.t('binfo.effTempEvent', {
            opts: resolvedDef.durationOptions.map((d) => i18n.formatNumber(d)).join('/'),
          }),
          true
        );
      }
      for (const zb of activeZoneBonuses) {
        addBadge(zb, true);
      }
    }

    // Guided Mode "Role & Strategy" (`ভূমিকা ও কৌশল`) Helper Box
    const stratBox = el('binfo-strategy-box');
    const stratBody = el('binfo-strategy-body');
    const isGuidedOrTutorial =
      Boolean(currentScenario?.isTutorial) ||
      (simState?.difficulty || activeCtx.difficulty || config.DEFAULT_DIFFICULTY) ===
        config.DIFFICULTY_MODES.GUIDED;
    if (stratBox && stratBody) {
      if (isGuidedOrTutorial) {
        stratBody.textContent = i18n.t(`buildings.${resolvedDef.id}.strategy`);
        stratBox.classList.remove('hidden');
      } else {
        stratBox.classList.add('hidden');
      }
    }

    // Map Placed Controls vs Catalog "Select to Build" Footer
    const placedControls = el('binfo-placed-controls');
    const catalogFooter = el('binfo-catalog-footer');
    if (isMapInspect && placedControls) {
      placedControls.classList.remove('hidden');
      catalogFooter?.classList.add('hidden');

      const volSection = el('binfo-volume-section');
      const volRow = el('binfo-volume-options');
      if (resolvedDef.id === 'mahfil_stage' && volSection && volRow) {
        volSection.classList.remove('hidden');
        volRow.innerHTML = '';
        for (const v of resolvedDef.speakerVolumeOptions || ['low', 'balanced', 'loud']) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `pixel-btn ${(b.speakerVolume || 'balanced') === v ? 'is-active' : ''}`;
          btn.textContent = i18n.t(`inspect.volShort.${v}`);
          btn.addEventListener('click', () => {
            this.cb.onSetSpeakerVolume?.(b, v);
            this.openBuildingInfoModal({ building: b, source: 'map' }, this._lastContext);
          });
          volRow.appendChild(btn);
        }
      } else {
        volSection?.classList.add('hidden');
      }

      const rotBtn = el('btn-binfo-rotate');
      if (rotBtn) {
        rotBtn.textContent = `↻ ${i18n.t('inspect.facing', {
          dir: i18n.t(`inspect.facing.${b.facing || 'sw'}`),
        })}`;
      }
      const pauseBtn = el('btn-binfo-pause');
      if (pauseBtn) {
        pauseBtn.textContent = i18n.t(b.isPaused ? 'inspect.resume' : 'inspect.pause');
      }
      const demBtn = el('btn-binfo-demolish');
      if (demBtn) {
        const isPermWaqf = !placement.canDemolishOrVacateBuilding(b);
        const isLeasedMusalla = config.isLeasedPrayerSpaceId(b.defId || b.spriteKey);
        const isLease = b.placementMode === placement.PLACEMENT_MODES.LEASE_STOREFRONT;
        const salvage = placement.computeDemolishSalvage(b);
        demBtn.disabled = isPermWaqf;
        if (isPermWaqf) {
          demBtn.textContent = i18n.t('inspect.permanentWaqfLocked');
        } else if (this.demolishConfirmId === b.id) {
          demBtn.textContent = i18n.t('inspect.confirmAction');
        } else if (isLeasedMusalla) {
          demBtn.textContent = i18n.t('inspect.endLeaseVacate');
        } else if (isLease) {
          demBtn.textContent = i18n.t('inspect.endLease');
        } else if (salvage > 0) {
          demBtn.textContent = i18n.t('inspect.demolishWithSalvage', { salvage: i18n.formatMoney(salvage) });
        } else {
          demBtn.textContent = i18n.t('inspect.demolish');
        }
      }

      const upgWrap = el('binfo-upgrades-list');
      const useAmanahBtn = el('btn-binfo-use-amanah');
      const fatigueEl = el('binfo-fatigue-note');
      const activeDriveEl = el('binfo-active-drive');
      const splitEligible = placement.isKhidmahUpgradeSplitEligible(resolvedDef);
      const isUnlimitedFunds = Boolean(
        simState?.unlimitedFunds || scenarios.isEndlessNoLimit(currentScenario)
      );
      const availWaqf = isUnlimitedFunds ? Infinity : Math.max(0, simState?.funds || 0);
      const availAmanah = splitEligible ? Math.max(0, simState?.amanahPool || 0) : 0;

      // Update Upgrades Tab button label with count
      const tabUpgBtn = el('btn-binfo-tab-upgrades');
      if (tabUpgBtn) {
        const boughtCnt = (b.upgradesPurchased || []).length;
        const totalCnt = (resolvedDef.upgrades || []).length;
        tabUpgBtn.textContent = `${i18n.t('binfo.tabUpgrades')} (${i18n.formatNumber(boughtCnt)}/${i18n.formatNumber(totalCnt)})`;
      }

      if (useAmanahBtn) {
        if (splitEligible && availAmanah > 0 && !isUnlimitedFunds) {
          useAmanahBtn.classList.remove('hidden');
          useAmanahBtn.classList.toggle('is-active', Boolean(this.binfoUseAmanah));
          useAmanahBtn.textContent = i18n.t(
            this.binfoUseAmanah ? 'upgrade.useAmanahOn' : 'upgrade.useAmanahOff',
            { amount: i18n.formatMoney(Math.floor(availAmanah)) }
          );
        } else {
          useAmanahBtn.classList.add('hidden');
        }
      }

      if (fatigueEl) {
        const fDays = Number(simState?.donationFatigueDays) || 0;
        if (splitEligible && fDays > 0) {
          fatigueEl.textContent = i18n.t('upgrade.fatigueNote', {
            days: i18n.formatNumber(Math.ceil(fDays)),
          });
          fatigueEl.classList.remove('hidden');
        } else {
          fatigueEl.classList.add('hidden');
        }
      }

      if (activeDriveEl) {
        const drive = b.activeUpgradeDrive;
        if (drive) {
          activeDriveEl.classList.remove('hidden');
          activeDriveEl.innerHTML = '';
          const dUpg = (resolvedDef.upgrades || []).find((u) => u.id === drive.upgradeId);
          const dName = dUpg
            ? i18n.t(`buildings.${resolvedDef.id}.${dUpg.i18nSlot}.name`)
            : drive.upgradeId;
          const pct = Math.max(
            0,
            Math.min(100, Math.round(((drive.collectedAmount || 0) / Math.max(1, drive.targetAmount)) * 100))
          );
          const rem = Math.max(0, Math.ceil((drive.targetAmount || 0) - (drive.collectedAmount || 0)));

          const head = document.createElement('div');
          head.className = 'binfo-drive-head';
          head.textContent = `${i18n.t('upgrade.driveBoxTitle')} — ${dName}`;

          const progLine = document.createElement('div');
          progLine.className = 'binfo-drive-meta';
          progLine.textContent = i18n.t('upgrade.driveProgressLine', {
            cur: i18n.formatMoney(Math.floor(drive.collectedAmount || 0)),
            target: i18n.formatMoney(drive.targetAmount),
            pct: i18n.formatPercent(pct),
          });

          const track = document.createElement('div');
          track.className = 'goal-bar-track';
          const fill = document.createElement('div');
          fill.className = 'goal-bar-fill is-met';
          fill.style.width = `${pct}%`;
          track.appendChild(fill);

          const topBtn = document.createElement('button');
          topBtn.type = 'button';
          topBtn.id = 'btn-binfo-drive-topoff';
          topBtn.className = 'pixel-btn pixel-btn-gold';
          topBtn.disabled = Boolean(bankState?.frozen) || availAmanah + availWaqf < rem;
          topBtn.textContent = i18n.t('upgrade.topOffBtn', { cost: i18n.formatMoney(rem) });
          topBtn.addEventListener('click', () => {
            this.cb.onTopOffUpgradeDrive?.(b);
            this.openBuildingInfoModal({ building: b, source: 'map', tab: 'upgrades' }, this._lastContext);
          });

          activeDriveEl.append(head, progLine, track, topBtn);
        } else {
          activeDriveEl.classList.add('hidden');
          activeDriveEl.innerHTML = '';
        }
      }

      if (upgWrap) {
        upgWrap.innerHTML = '';
        const purchased = new Set(b.upgradesPurchased || []);
        const frozen = Boolean(bankState?.frozen);
        const effImmediateFunds =
          availWaqf + (splitEligible && this.binfoUseAmanah ? availAmanah : 0);
        const hasActiveDrive = Boolean(b.activeUpgradeDrive);

        for (const upg of resolvedDef.upgrades || []) {
          const isBought = purchased.has(upg.id);
          const isInDrive = b.activeUpgradeDrive?.upgradeId === upg.id;
          const card = document.createElement('div');
          card.className = `upgrade-row ${isBought ? 'is-bought' : ''}`;

          const info = document.createElement('div');
          info.className = 'upgrade-info';
          const uName = document.createElement('div');
          uName.className = 'upgrade-name';
          uName.textContent = i18n.t(`buildings.${resolvedDef.id}.${upg.i18nSlot}.name`);
          const uDesc = document.createElement('div');
          uDesc.className = 'upgrade-desc';
          uDesc.textContent = i18n.t(`buildings.${resolvedDef.id}.${upg.i18nSlot}.desc`);
          info.append(uName, uDesc);

          const actions = document.createElement('div');
          actions.className = 'upgrade-funding-actions';

          if (isBought) {
            const doneBtn = document.createElement('button');
            doneBtn.type = 'button';
            doneBtn.className = 'pixel-btn is-active';
            doneBtn.disabled = true;
            doneBtn.textContent = `${i18n.t('inspect.upgradePurchased')} ✓`;
            actions.appendChild(doneBtn);
          } else if (isInDrive) {
            const progPill = document.createElement('span');
            progPill.className = 'pill pill-gold';
            progPill.textContent = i18n.t('upgrade.inProgressBadge');
            actions.appendChild(progPill);
          } else if (splitEligible) {
            const halfCost = Math.floor(upg.cost * 0.5);
            const btn100 = document.createElement('button');
            btn100.type = 'button';
            btn100.className = 'pixel-btn pixel-btn-gold';
            btn100.disabled = frozen || effImmediateFunds < upg.cost;
            btn100.textContent = i18n.t(
              this.binfoUseAmanah && availAmanah > 0 ? 'upgrade.fund100AmanahWaqf' : 'upgrade.fund100Waqf',
              { cost: i18n.formatMoney(upg.cost) }
            );
            btn100.addEventListener('click', () => {
              this.cb.onPurchaseUpgrade?.(b, upg.id, {
                mode: config.UPGRADE_FUNDING_MODES.WAQF_100,
                useAmanah: this.binfoUseAmanah,
              });
              this.openBuildingInfoModal({ building: b, source: 'map', tab: 'upgrades' }, this._lastContext);
            });

            const btn50 = document.createElement('button');
            btn50.type = 'button';
            btn50.className = 'pixel-btn pixel-btn-emerald';
            btn50.disabled = frozen || hasActiveDrive || effImmediateFunds < halfCost;
            btn50.textContent = i18n.t('upgrade.fund50Split', {
              upfront: i18n.formatMoney(halfCost),
            });
            btn50.addEventListener('click', () => {
              this.cb.onPurchaseUpgrade?.(b, upg.id, {
                mode: config.UPGRADE_FUNDING_MODES.SPLIT_50_50,
                useAmanah: this.binfoUseAmanah,
              });
              this.openBuildingInfoModal({ building: b, source: 'map', tab: 'upgrades' }, this._lastContext);
            });

            const btnDrive = document.createElement('button');
            btnDrive.type = 'button';
            btnDrive.className = 'pixel-btn';
            btnDrive.disabled = frozen || hasActiveDrive;
            btnDrive.textContent = i18n.t('upgrade.fund100Drive');
            btnDrive.addEventListener('click', () => {
              this.cb.onPurchaseUpgrade?.(b, upg.id, {
                mode: config.UPGRADE_FUNDING_MODES.DRIVE_100,
                useAmanah: false,
              });
              this.openBuildingInfoModal({ building: b, source: 'map', tab: 'upgrades' }, this._lastContext);
            });

            actions.append(btn100, btn50, btnDrive);
          } else {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pixel-btn pixel-btn-gold';
            btn.disabled = frozen || availWaqf < upg.cost;
            btn.textContent = i18n.t('inspect.upgradeBuy', { cost: i18n.formatMoney(upg.cost) });
            btn.addEventListener('click', () => {
              this.cb.onPurchaseUpgrade?.(b, upg.id, {
                mode: config.UPGRADE_FUNDING_MODES.WAQF_100,
                useAmanah: false,
              });
              this.openBuildingInfoModal({ building: b, source: 'map', tab: 'upgrades' }, this._lastContext);
            });
            actions.appendChild(btn);
          }

          card.append(info, actions);
          upgWrap.appendChild(card);
        }
      }
      this._syncBuildingInfoTabs();
    } else {
      this._syncBuildingInfoTabs();
      placedControls?.classList.add('hidden');
      if (catalogFooter) {
        catalogFooter.classList.remove('hidden');
        const { cost } = placement.getEffectiveBuildCost(resolvedDef, {
          ikhlas100Unlocked: Boolean(simState?.ikhlas100Unlocked),
        });
        const isUnlocked =
          scenarios.isDevUnlockActive() ||
          (resolvedDef.id === 'grand_masjid' && Boolean(simState?.ikhlas100Unlocked)) ||
          (simState?.unlockedBuildingIds instanceof Set
            ? simState.unlockedBuildingIds.has(resolvedDef.id)
            : (simState?.popularity || 0) >= (resolvedDef.unlockPopularity || 0));
        const req = scenarios.getUnlockRequirementForBuilding(currentScenario, resolvedDef.id);
        const reqPop = req ? req.popularity : resolvedDef.unlockPopularity || 0;
        const isUnlimitedFunds = Boolean(
          simState?.unlimitedFunds || scenarios.isEndlessNoLimit(currentScenario)
        );
        const funds = isUnlimitedFunds ? Infinity : (simState?.funds ?? 0);
        const frozen = Boolean(bankState?.frozen);

        const reqEl = el('binfo-build-req');
        const selBtn = el('btn-binfo-select-build');
        if (reqEl && selBtn) {
          selBtn.textContent = i18n.t('binfo.selectToBuild');
          if (!isUnlocked) {
            reqEl.textContent = i18n.t('place.err.locked', { xp: i18n.formatNumber(reqPop) });
            reqEl.className = 'binfo-build-req is-warn';
            selBtn.disabled = true;
          } else if (frozen) {
            reqEl.textContent = i18n.t('bank.frozenNote');
            reqEl.className = 'binfo-build-req is-warn';
            selBtn.disabled = true;
          } else if (funds < cost) {
            reqEl.textContent = i18n.t('place.err.insufficientFunds', { need: i18n.formatMoney(cost) });
            reqEl.className = 'binfo-build-req is-warn';
            selBtn.disabled = true;
          } else {
            reqEl.textContent = i18n.t('binfo.readyToBuild', { cost: i18n.formatMoney(cost) });
            reqEl.className = 'binfo-build-req';
            selBtn.disabled = false;
          }
        }
      }
    }

    modal.classList.remove('hidden');
  }

  // -------------------------------------------------------------------------
  // Secret Developer Testing Console (7-tap version badge within 4s)
  // -------------------------------------------------------------------------

  updateFpsDiagnostic(fps = 60, diag = null) {
    const pill = el('hud-fps-pill');
    if (!pill) return;
    this._toggleHudClass('hud-fps-pill', 'hidden', !this.showFpsDiagnostic);
    if (!this.showFpsDiagnostic) return;
    const sprites = diag ? diag.entitySprites + diag.waterSprites : 0;
    const chunks = diag ? diag.terrainChunks : 0;
    const res = String(diag?.resolutionMode || 'hd').toUpperCase();
    this._setHudText('hud-fps-pill', `${fps} FPS • ${sprites} Spr • ${chunks} Chk [${res}]`);
  }

  openDevConsole() {
    const modal = el('dev-console-modal');
    const out = el('dev-console-output');
    if (!modal) return;
    if (out && !out.textContent) {
      out.textContent =
        `Dawah v${config.GAME_VERSION} Secret Developer Console\n` +
        `Type /help to view Safe Diagnostics vs. Flagged Testing Cheats.`;
    }
    modal.classList.remove('hidden');
    el('dev-console-input')?.focus?.();
  }

  closeDevConsole() {
    el('dev-console-modal')?.classList.add('hidden');
  }

  _appendDevOutput(line) {
    const out = el('dev-console-output');
    if (!out) return;
    out.textContent = out.textContent ? `${out.textContent}\n${line}` : line;
    out.scrollTop = out.scrollHeight;
  }

  _markActiveRunDevTainted() {
    if (this._lastContext?.simState) {
      this._lastContext.simState.devCheatTainted = true;
    }
  }

  executeDevCommand(rawCmd) {
    const trimmed = String(rawCmd || '').trim();
    if (!trimmed) return { ok: false, action: 'empty' };
    this._appendDevOutput(`> ${trimmed}`);

    const parts = trimmed.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg = parts[1] || '';
    const ctx = this._lastContext || {};
    const { simState, clockState, scene, renderer } = ctx;
    const hasActiveScenario = Boolean(
      !ctx.onMainMenu && simState && clockState && scene && (ctx.currentScenario !== null || !('currentScenario' in ctx))
    );
    const requireActiveScenario = () => {
      if (hasActiveScenario) return true;
      const msg = 'Load a scenario first to run this command';
      this._appendDevOutput(msg);
      return false;
    };

    // =========================================================================
    // 1. SAFE DIAGNOSTIC COMMANDS (Never taint run or disable achievements)
    // =========================================================================

    if (cmd === '/fps') {
      this.showFpsDiagnostic = !this.showFpsDiagnostic;
      this.updateFpsDiagnostic(60, renderer?.getDiagnostics?.());
      const msg = `[DIAG] Live FPS / Sprite pill: ${this.showFpsDiagnostic ? 'ON' : 'OFF'} (Run remains CLEAN).`;
      this._appendDevOutput(msg);
      return { ok: true, action: 'fps', enabled: this.showFpsDiagnostic, tainted: false, message: msg };
    }

    if (cmd === '/ledger') {
      if (!requireActiveScenario()) {
        return { ok: false, action: 'no_session', tainted: false, message: 'Load a scenario first to run this command' };
      }
      const rates = simState.rates || {};
      const paydayDays = calendar.getDaysUntilMonthRollover(clockState);
      const mosques = (scene?.structures || []).filter(
        (s) => s.isPlayer && config.isPrayerSpaceId(s.defId || s.spriteKey)
      );
      const mosqueLines = mosques.map((m) => {
        const mDef = placement.getBuildingDef(m.defId || m.spriteKey);
        const label = m.customName || mDef?.id || m.spriteKey;
        const mHadiya = simulation.computeMasjidMonthlyHadiya(m, mDef, simState);
        const status = m.isConstructing ? 'constructing' : m.isPaused ? 'paused' : 'active';
        const arr =
          (m.hadiyaArrears || 0) > 0
            ? ` | Arrears: ${i18n.formatMoney(m.hadiyaArrears)} (Day ${Math.ceil(m.unpaidHadiyaDays || 1)})`
            : '';
        return `  • ${label} [${status}, ${m.hadiyaTier || 'modest'}]: ${i18n.formatMoney(mHadiya)}/mo${arr}`;
      });
      const msg =
        `[DIAG — SPLIT LEDGER]\n` +
        `  Waqf Treasury : ${i18n.formatMoney(simState.funds)} (Waqf In: +${i18n.formatMoney(Math.round(rates.dailyWaqfIncome || 0))}/d | Comm Upkeep: -${i18n.formatMoney(Math.round(rates.dailyCommercialUpkeep || 0))}/d)\n` +
        `  Amanah Pool   : ${i18n.formatMoney(simState.amanahPool || 0)} [RING-FENCED] (Est. Daily Sadaqah: +${i18n.formatMoney(Math.round(rates.dailySadaqah || 0))}/d | Khidmah Upkeep: -${i18n.formatMoney(Math.round(rates.dailyKhidmahUpkeep || 0))}/d)\n` +
        `  Monthly Hadiya: ${i18n.formatMoney(Math.round(rates.monthlyHadiyaTotal || 0))}/mo | Next Payday: in ${paydayDays}d | Pending Arrears: ${i18n.formatMoney(Math.round(rates.pendingHadiyaArrearsTotal || 0))}` +
        (mosqueLines.length > 0 ? `\n${mosqueLines.join('\n')}` : '\n  • (No placed prayer spaces)');
      this._appendDevOutput(msg);
      return { ok: true, action: 'ledger', tainted: false, message: msg };
    }

    if (cmd === '/hijri') {
      if (!requireActiveScenario()) {
        return { ok: false, action: 'no_session', tainted: false, message: 'Load a scenario first to run this command' };
      }
      const curDay = Math.floor(clockState.totalDaysElapsed || 0) + 1;
      const monthName = i18n.t(`month.${calendar.getMonthKey(clockState)}`, null, 'en');
      const weekdayName = i18n.t(`weekday.${calendar.getWeekdayKey(clockState)}`, null, 'en');
      const toJumuah = calendar.getDaysUntilJumuah(clockState);
      const toRamadan = calendar.getDaysUntilRamadan(clockState);
      const toPayday = calendar.getDaysUntilMonthRollover(clockState);
      const msg =
        `[DIAG — HIJRI CALENDAR]\n` +
        `  Elapsed Day   : Day ${curDay} (${clockState.phase.toUpperCase()})\n` +
        `  Hijri Date    : Year ${clockState.year}, ${monthName} Day ${clockState.day}/${config.DAYS_PER_MONTH}\n` +
        `  Weekday       : ${weekdayName} (${toJumuah === 0 ? "TODAY IS JUMU'AH!" : `${toJumuah}d until Jumu'ah`})\n` +
        `  Ramadan       : ${toRamadan === 0 ? 'ACTIVE NOW (2.0x Barakah Surge)' : `in ${toRamadan}d`}\n` +
        `  Hadiya Payday : in ${toPayday}d (next Hijri month rollover)`;
      this._appendDevOutput(msg);
      return { ok: true, action: 'hijri', tainted: false, message: msg };
    }

    if (cmd === '/forecast') {
      if (!requireActiveScenario()) {
        return { ok: false, action: 'no_session', tainted: false, message: 'Load a scenario first to run this command' };
      }
      const ev = simState.activeSeasonalEvent;
      const sRules = simState.scenarioRules || {};
      const rotation = sRules.frequentMonsoon
        ? ['monsoon_winter', 'monsoon_winter', 'heatwave']
        : sRules.examWeekBias
          ? ['exam_week', 'monsoon_winter', 'exam_week', 'heatwave']
          : ['monsoon_winter', 'heatwave', 'exam_week'];
      const nextUp = rotation[(simState.seasonalSeq || 0) % rotation.length];
      const curStr = ev
        ? `${ev.weatherVisual || ev.type} (${Number(ev.daysRemaining || 0).toFixed(1)}d remaining)`
        : calendar.isRamadan(clockState)
          ? 'Clear Ramadan Skies (seasonal weather paused during Ramadan)'
          : `Clear Skies (next event in ${Number(simState.seasonalCooldownDays || 0).toFixed(1)}d)`;
      const msg =
        `[DIAG — WEATHER FORECAST]\n` +
        `  Current State : ${curStr}\n` +
        `  Upcoming Next : ${nextUp}`;
      this._appendDevOutput(msg);
      return { ok: true, action: 'forecast', tainted: false, message: msg };
    }

    if (cmd === '/pulse') {
      if (!requireActiveScenario()) {
        return { ok: false, action: 'no_session', tainted: false, message: 'Load a scenario first to run this command' };
      }
      const rates = simState.rates || {};
      const flags = Object.entries(rates.diagnosticFlags || {})
        .filter(([, v]) => Boolean(v))
        .map(([k]) => k);
      const drives = (scene?.structures || [])
        .filter((s) => s.isPlayer && s.activeUpgradeDrive)
        .map((s) => `${s.customName || s.defId}: ${Math.round(s.activeUpgradeDrive.collectedAmount)}/${s.activeUpgradeDrive.targetAmount}`);
      const msg =
        `[DIAG — COMMUNITY PULSE & ADAB]\n` +
        `  Difficulty       : ${simState.difficulty.toUpperCase()} (${simState.difficultyLocked ? 'LOCKED' : 'FREE'})\n` +
        `  Multipliers      : Ikhlas ${Number(rates.ikhlasMultiplier || 1).toFixed(2)}x | Example ${Number(rates.communityExampleFactor || 1).toFixed(2)}x | Revert ${Number(rates.newMuslimInspirationBonus || 1).toFixed(2)}x\n` +
        `  Donation Fatigue : ${(simState.donationFatigueDays || 0) > 0 ? `${Number(simState.donationFatigueDays).toFixed(1)}d (-40% drive pledges)` : '0d (None)'}\n` +
        `  Active Drives    : ${drives.length > 0 ? drives.join(', ') : 'None'}\n` +
        `  Pulse Flags      : ${flags.length > 0 ? flags.join(', ') : 'All clear'}`;
      this._appendDevOutput(msg);
      return { ok: true, action: 'pulse', tainted: false, message: msg };
    }

    if (cmd === '/status') {
      const prog = ctx.progression;
      const resMode = ctx.resolutionMode || assets.getActiveResolutionMode() || 'hd';
      const doneCount = Array.isArray(prog?.completedScenarios) ? prog.completedScenarios.length : 0;
      const sealCount = Array.isArray(prog?.goldSeals) ? prog.goldSeals.length : 0;
      const achCount = Array.isArray(prog?.achievements) ? prog.achievements.length : 0;
      const tainted = Boolean(simState?.devCheatTainted || scenarios.isDevUnlockActive() || scenarios.isBuildFastActive());
      const msg =
        `Version: v${config.GAME_VERSION} | Resolution: ${String(resMode).toUpperCase()} | Run Taint: ${tainted ? '[DEV TEST]' : 'CLEAN'}\n` +
        `DevUnlock: ${scenarios.isDevUnlockActive() ? 'ACTIVE' : 'OFF'} | BuildFast: ${scenarios.isBuildFastActive() ? 'ON' : 'OFF'} | Campaign: ${doneCount}/13 | Gold Seals: ${sealCount}/13 | Milestones: ${achCount}/18`;
      this._appendDevOutput(msg);
      return { ok: true, action: 'status', tainted: false, message: msg };
    }

    if (cmd === '/cls') {
      const out = el('dev-console-output');
      if (out) out.textContent = '';
      return { ok: true, action: 'cls', tainted: false, message: '' };
    }

    if (cmd === '/help') {
      const msg =
        `[!] ANTI-CHEAT WARNING [!]\n` +
        `Running ANY Testing Cheat command marks the active run [DEV TEST] and disables Khidmah Milestones (Achievements) and Hard Mode Gold Seals until you run /resettest and start a fresh clean scenario.\n\n` +
        `--- 1. SAFE DIAGNOSTIC COMMANDS (Clean — Does NOT taint run) ---\n` +
        `  /fps             — Toggle live FPS / sprite count diagnostic pill\n` +
        `  /ledger          — Print waqfTreasury, amanahPool, daily Sadaqah & Monthly Hadiya breakdown\n` +
        `  /hijri           — Show current day, weekday/Jumu'ah countdown, Hijri date & Ramadan countdown\n` +
        `  /forecast        — Show current & upcoming weather state\n` +
        `  /pulse           — Inspect Community Pulse modifiers & Donation Fatigue timers\n` +
        `  /status          — Print version, progression, Gold Seals & taint status\n` +
        `  /cls             — Clear console output\n\n` +
        `--- 2. TESTING CHEAT COMMANDS (Sets devCheatTainted = true [DEV TEST]) ---\n` +
        `  /waqf <amount>   — Add test Waqf Treasury funds\n` +
        `  /amanah <amount> — Add test ring-fenced Amanah Masjid funds\n` +
        `  /jumuah          — Advance to Friday Jumu'ah tick\n` +
        `  /ramadan         — Toggle / jump into Ramadan month\n` +
        `  /eid [80]        — Trigger Eid celebration (/eid 80 tests 80%+ Mahalla-Wide Eid)\n` +
        `  /storm           — Force severe monsoon storm weather\n` +
        `  /clear           — Force clear skies weather\n` +
        `  /buildfast       — Toggle instant construction & instant upgrade drives\n` +
        `  /unlock          — Temporarily unlock all scenarios & building tiers\n` +
        `  /no-limit <pass> — Unlock all, unlimited Endless funds & auto-enable /buildfast\n` +
        `  /resettest       — Clear temporary /unlock, /no-limit & /buildfast toggles`;
      this._appendDevOutput(msg);
      return { ok: true, action: 'help', tainted: false, message: msg };
    }

    // =========================================================================
    // 2. RESET TEMPORARY DEV TOGGLES (/resettest & /lock)
    // =========================================================================

    if (cmd === '/resettest' || cmd === '/lock') {
      scenarios.setDevUnlockActive(false);
      scenarios.setNoLimitActive(false);
      scenarios.setBuildFastActive(false);
      this.cb.onDevCheatAction?.({ type: 'resettest' });
      this.cb.onDevUnlockChange?.(false);
      this.refreshAllVisible(this._lastContext);
      const stillTainted = Boolean(this._lastContext?.simState?.devCheatTainted);
      const msg = stillTainted
        ? '[OK] Temporary /unlock & /buildfast toggles cleared. Note: Current open city remains [DEV TEST]; start or restart a fresh scenario for a clean achievement-eligible run.'
        : '[OK] Temporary /unlock & /buildfast toggles cleared. Ready for a clean run.';
      this._appendDevOutput(msg);
      return { ok: true, action: cmd === '/lock' ? 'locked' : 'resettest', message: msg };
    }

    // =========================================================================
    // 3. FLAGGED TESTING CHEAT COMMANDS (Immediately taint active run [DEV TEST])
    // =========================================================================

    if (cmd === '/unlock') {
      if (arg && arg !== 'dawah26') {
        const err = '[ERR] Invalid passcode. Usage: /unlock';
        this._appendDevOutput(err);
        return { ok: false, action: 'bad_pass', message: err };
      }
      this._markActiveRunDevTainted();
      scenarios.setDevUnlockActive(true);
      this.cb.onDevUnlockChange?.(true);
      this.refreshAllVisible(this._lastContext);
      const msg = '[DEV TEST] Temporary unlock ENABLED: All 13 campaign scenarios, Endless Khidmah & 20 building tiers unlocked (Achievements & Gold Seals disabled).';
      this._appendDevOutput(msg);
      return { ok: true, action: 'unlocked', tainted: true, message: msg };
    }

    if (cmd === '/no-limit') {
      if (arg !== 'dawah26') {
        const err = '[ERR] Invalid passcode. Usage: /no-limit <pass>';
        this._appendDevOutput(err);
        return { ok: false, action: 'bad_pass', message: err };
      }
      if (hasActiveScenario) {
        this._markActiveRunDevTainted();
      }
      scenarios.setNoLimitActive(true);
      scenarios.setBuildFastActive(true);
      this.cb.onDevCheatAction?.({ type: 'enable_nolimit_buildfast' });
      this.cb.onDevUnlockChange?.(true);
      this.refreshAllVisible(this._lastContext);
      const msg = '[DEV TEST] No-Limit + BuildFast ENABLED: All scenarios unlocked, Endless Khidmah set to Unlimited (অসীম) funds, and instant construction/upgrades active.';
      this._appendDevOutput(msg);
      return { ok: true, action: 'no_limit', tainted: true, message: msg };
    }

    if (cmd === '/waqf') {
      if (!requireActiveScenario()) {
        return { ok: false, action: 'no_session', tainted: false, message: 'Load a scenario first to run this command' };
      }
      const amount = Number(arg);
      if (!arg || !Number.isFinite(amount) || amount === 0) {
        const err = '[ERR] Usage: /waqf <amount> (e.g. /waqf 5000)';
        this._appendDevOutput(err);
        return { ok: false, action: 'bad_arg', message: err };
      }
      this._markActiveRunDevTainted();
      if (this.cb.onDevCheatAction) {
        const r = this.cb.onDevCheatAction({ type: 'waqf', amount });
        if (!r?.ok) {
          const err = 'Load a scenario first to run this command';
          this._appendDevOutput(err);
          return { ok: false, action: 'no_session', message: err };
        }
      } else if (simState) {
        simState.funds = Math.max(0, Math.round(((simState.funds || 0) + amount) * 100) / 100);
      }
      this.refreshAllVisible(this._lastContext);
      const msg = `[DEV TEST] Added ${i18n.formatMoney(amount, { showSign: true })} to Waqf Treasury. Run marked [DEV TEST].`;
      this._appendDevOutput(msg);
      return { ok: true, action: 'waqf', tainted: true, amount, message: msg };
    }

    if (cmd === '/amanah') {
      if (!requireActiveScenario()) {
        return { ok: false, action: 'no_session', tainted: false, message: 'Load a scenario first to run this command' };
      }
      const amount = Number(arg);
      if (!arg || !Number.isFinite(amount) || amount === 0) {
        const err = '[ERR] Usage: /amanah <amount> (e.g. /amanah 1500)';
        this._appendDevOutput(err);
        return { ok: false, action: 'bad_arg', message: err };
      }
      this._markActiveRunDevTainted();
      if (this.cb.onDevCheatAction) {
        const r = this.cb.onDevCheatAction({ type: 'amanah', amount });
        if (!r?.ok) {
          const err = 'Load a scenario first to run this command';
          this._appendDevOutput(err);
          return { ok: false, action: 'no_session', message: err };
        }
      } else if (simState) {
        simState.amanahPool = Math.max(0, Math.round(((simState.amanahPool || 0) + amount) * 100) / 100);
      }
      this.refreshAllVisible(this._lastContext);
      const msg = `[DEV TEST] Added ${i18n.formatMoney(amount, { showSign: true })} to ring-fenced Amanah Pool. Run marked [DEV TEST].`;
      this._appendDevOutput(msg);
      return { ok: true, action: 'amanah', tainted: true, amount, message: msg };
    }

    if (cmd === '/jumuah') {
      if (!requireActiveScenario()) {
        return { ok: false, action: 'no_session', tainted: false, message: 'Load a scenario first to run this command' };
      }
      this._markActiveRunDevTainted();
      if (this.cb.onDevCheatAction) {
        const r = this.cb.onDevCheatAction({ type: 'jumuah' });
        if (!r?.ok) {
          const err = 'Load a scenario first to run this command';
          this._appendDevOutput(err);
          return { ok: false, action: 'no_session', message: err };
        }
      } else if (clockState) {
        clockState.day = config.JUMUAH_DAY;
      }
      this.refreshAllVisible(this._lastContext);
      const msg = `[DEV TEST] Advanced calendar to Jumu'ah (Day ${config.JUMUAH_DAY} Morning). Run marked [DEV TEST].`;
      this._appendDevOutput(msg);
      return { ok: true, action: 'jumuah', tainted: true, message: msg };
    }

    if (cmd === '/ramadan') {
      if (!requireActiveScenario()) {
        return { ok: false, action: 'no_session', tainted: false, message: 'Load a scenario first to run this command' };
      }
      this._markActiveRunDevTainted();
      if (this.cb.onDevCheatAction) {
        const r = this.cb.onDevCheatAction({ type: 'ramadan' });
        if (!r?.ok) {
          const err = 'Load a scenario first to run this command';
          this._appendDevOutput(err);
          return { ok: false, action: 'no_session', message: err };
        }
      } else if (clockState) {
        clockState.month = clockState.month === config.RAMADAN_MONTH ? 10 : config.RAMADAN_MONTH;
        clockState.day = 1;
      }
      this.refreshAllVisible(this._lastContext);
      const isRamNow = this._lastContext?.clockState?.month === config.RAMADAN_MONTH;
      const msg = `[DEV TEST] Calendar ${isRamNow ? 'jumped into Ramadan (Month 9 Day 1)' : 'exited Ramadan (Month 10 Day 1)'}. Run marked [DEV TEST].`;
      this._appendDevOutput(msg);
      return { ok: true, action: 'ramadan', tainted: true, message: msg };
    }

    if (cmd === '/eid') {
      if (!requireActiveScenario()) {
        return { ok: false, action: 'no_session', tainted: false, message: 'Load a scenario first to run this command' };
      }
      const parsedPct = arg ? Number(arg) : null;
      if (arg && (!Number.isFinite(parsedPct) || parsedPct < 0 || parsedPct > 100)) {
        const err = '[ERR] Usage: /eid or /eid 80';
        this._appendDevOutput(err);
        return { ok: false, action: 'bad_arg', message: err };
      }
      this._markActiveRunDevTainted();
      let eidReport = null;
      if (this.cb.onDevCheatAction) {
        const r = this.cb.onDevCheatAction({ type: 'eid', overrideMuslimPercent: parsedPct });
        if (!r?.ok) {
          const err = 'Load a scenario first to run this command';
          this._appendDevOutput(err);
          return { ok: false, action: 'no_session', message: err };
        }
        eidReport = r.eidReport || null;
      } else if (simState) {
        eidReport = simulation.triggerEidCelebration(scene, simState, clockState, {
          overrideMuslimPercent: parsedPct,
        });
      }
      this.refreshAllVisible(this._lastContext);
      const tier = eidReport?.tier || (parsedPct >= 80 ? 2 : 1);
      const msg =
        tier >= 2
          ? `[DEV TEST] Triggered Tier 2 Mahalla-Wide Eid (${eidReport?.muslimPercent ?? 80}% Muslim). Run marked [DEV TEST].`
          : `[DEV TEST] Triggered Tier 1 Standard Eid (${eidReport?.muslimPercent ?? 0}% Muslim). Run marked [DEV TEST].`;
      this._appendDevOutput(msg);
      return { ok: true, action: 'eid', tainted: true, tier, eidReport, message: msg };
    }

    if (cmd === '/storm') {
      if (!requireActiveScenario()) {
        return { ok: false, action: 'no_session', tainted: false, message: 'Load a scenario first to run this command' };
      }
      this._markActiveRunDevTainted();
      if (this.cb.onDevCheatAction) {
        const r = this.cb.onDevCheatAction({ type: 'storm' });
        if (!r?.ok) {
          const err = 'Load a scenario first to run this command';
          this._appendDevOutput(err);
          return { ok: false, action: 'no_session', message: err };
        }
      } else if (simState) {
        simState.activeSeasonalEvent = {
          type: simulation.SEASONAL_EVENT_TYPES.MONSOON_WINTER,
          daysRemaining: 3.0,
          weatherVisual: 'monsoon',
        };
      }
      this.refreshAllVisible(this._lastContext);
      const msg = '[DEV TEST] Forced severe Monsoon Storm (3.0d). Run marked [DEV TEST].';
      this._appendDevOutput(msg);
      return { ok: true, action: 'storm', tainted: true, message: msg };
    }

    if (cmd === '/clear') {
      if (!requireActiveScenario()) {
        return { ok: false, action: 'no_session', tainted: false, message: 'Load a scenario first to run this command' };
      }
      this._markActiveRunDevTainted();
      if (this.cb.onDevCheatAction) {
        const r = this.cb.onDevCheatAction({ type: 'clear_weather' });
        if (!r?.ok) {
          const err = 'Load a scenario first to run this command';
          this._appendDevOutput(err);
          return { ok: false, action: 'no_session', message: err };
        }
      } else if (simState) {
        simState.activeSeasonalEvent = null;
      }
      this.refreshAllVisible(this._lastContext);
      const msg = '[DEV TEST] Forced clear skies (active weather cleared). Run marked [DEV TEST].';
      this._appendDevOutput(msg);
      return { ok: true, action: 'clear', tainted: true, message: msg };
    }

    if (cmd === '/buildfast') {
      this._markActiveRunDevTainted();
      let fastNow = false;
      if (this.cb.onDevCheatAction) {
        const r = this.cb.onDevCheatAction({ type: 'buildfast' });
        if (r?.ok) {
          fastNow = Boolean(this._lastContext?.simState?.buildFastActive || scenarios.isBuildFastActive());
        } else {
          fastNow = scenarios.setBuildFastActive(!scenarios.isBuildFastActive());
        }
      } else {
        fastNow = scenarios.setBuildFastActive(!scenarios.isBuildFastActive());
        if (simState) simState.buildFastActive = fastNow;
      }
      this.refreshAllVisible(this._lastContext);
      const msg = `[DEV TEST] Instant construction & instant upgrade drives: ${fastNow ? 'ON' : 'OFF'}. Run marked [DEV TEST].`;
      this._appendDevOutput(msg);
      return { ok: true, action: 'buildfast', tainted: true, enabled: fastNow, message: msg };
    }

    const unknown = `[ERR] Unknown command "${cmd}". Type /help for Safe Diagnostics & Testing Cheats.`;
    this._appendDevOutput(unknown);
    return { ok: false, action: 'unknown', message: unknown };
  }

  setBannerMessage(text, { autoDismissMs = 0, targetBuilding = null } = {}) {
    const bar = el('tile-info-bar');
    const txt = el('tile-info-text');
    this._bannerTargetBuilding = text ? targetBuilding || null : null;
    if (this._bannerTimer) {
      clearTimeout(this._bannerTimer);
      this._bannerTimer = null;
    }
    if (!bar || !txt) return;
    bar.classList.toggle('is-clickable', Boolean(this._bannerTargetBuilding));
    if (!text) {
      txt.textContent = '';
      bar.classList.add('hidden');
      return;
    }
    txt.textContent = text;
    bar.classList.remove('hidden');
    if (autoDismissMs > 0) {
      this._bannerTimer = setTimeout(() => {
        this._bannerTimer = null;
        this._bannerTargetBuilding = null;
        bar.classList.remove('is-clickable');
        bar.classList.add('hidden');
      }, autoDismissMs);
    }
  }

  renderCityTileBanner(tile) {
    if (!tile) return;

    const hasDistrict = Boolean(
      tile.district && config.DISTRICT_TYPES.includes(tile.district)
    );
    const distName = hasDistrict ? i18n.t(`district.${tile.district}.name`) : '';
    const occ = tile.occupiedBy;
    let msg = '';
    if (occ && !occ.isPlayer) {
      const baseName = i18n.t(`buildings.${occ.spriteKey}.name`);
      const descKey = `buildings.${occ.spriteKey}.desc`;
      const rawDesc = i18n.t(descKey);
      const shortDesc = rawDesc && rawDesc !== descKey ? ` — ${rawDesc}` : '';
      const name = occ.leasable
        ? i18n.t('inspect.leasablePrefix', { name: baseName })
        : baseName;
      const cityDaysLeft = occ.constructionDaysLeft ?? occ.constructionDaysRemaining ?? 0;
      const extra =
        occ.isConstructing || cityDaysLeft > 0
          ? ` • ${i18n.t('inspect.status.constructing', { days: Math.ceil(cityDaysLeft) })}`
          : occ.leasable
            ? ` • ${i18n.t('inspect.leasableHint')}`
            : occ.spriteKey === 'vacant_lot'
              ? ` • ${i18n.t('inspect.vacantLotHint')}`
              : shortDesc;
      const showDistrictTag = hasDistrict && !config.isNatureLandscapeEntity(occ);
      msg = showDistrictTag ? `${name} (${distName})${extra}` : `${name}${extra}`;
    } else if (tile.slotType === 'empty_rent_lot') {
      msg = hasDistrict
        ? `${i18n.t('inspect.emptyRentLotBanner')} (${distName})`
        : i18n.t('inspect.emptyRentLotBanner');
    } else if (tile.slotType === 'city_dev_lot') {
      msg = hasDistrict
        ? `${i18n.t('terrain.city_dev_lot')} — ${distName} • ${i18n.t('inspect.cityDevLotHint')}`
        : `${i18n.t('terrain.city_dev_lot')} • ${i18n.t('inspect.cityDevLotHint')}`;
    } else {
      const showTerrainDistrict = hasDistrict && !config.isRawNaturalTerrainTile(tile);
      msg = showTerrainDistrict
        ? `${i18n.t(`terrain.${tile.terrain}`)} — ${distName}`
        : i18n.t(`terrain.${tile.terrain}`);
    }
    this.setBannerMessage(msg);
  }

  renderInspectSheet(building, ctx) {
    if (ctx) this._lastContext = ctx;
    const sheet = el('inspect-sheet');
    if (!sheet || !building || !building.isPlayer || !this._lastContext) {
      this.closeInspectSheet();
      return;
    }

    const { scene, simState, bankState } = this._lastContext;
    const def = placement.getBuildingDef(building.defId || building.spriteKey);
    if (!def) {
      this.closeInspectSheet();
      return;
    }

    sheet.classList.remove('hidden');

    // Thumbnail & Title
    drawBuildingThumbnail(el('inspect-thumb'), building.spriteKey);
    el('inspect-name').textContent =
      config.isPrayerSpaceId(def.id) && building.customName
        ? `${building.customName} (${i18n.t(`buildings.${def.id}.name`)})`
        : i18n.t(`buildings.${def.id}.name`);

    const tile = scene?.tiles?.[building.gy]?.[building.gx];
    const isNatureItem =
      config.isNatureLandscapeEntity(def) ||
      config.isNatureLandscapeEntity(building);
    const distKey = !isNatureItem && tile?.district ? tile.district : null;
    const distEl = el('inspect-district');
    if (distEl) {
      distEl.textContent = '';
      if (distKey) {
        distEl.classList.remove('hidden');
        const dTrust = simState?.districtTrust?.[distKey] ?? simState?.cityTrust ?? 0;
        const txt = i18n.t('inspect.districtTrust', {
          district: i18n.t(`district.${distKey}.name`),
          trust: i18n.formatPercent(dTrust),
        });
        if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
          distEl.append(createDistrictSwatch(distKey), document.createTextNode(txt));
        } else {
          distEl.textContent = txt;
        }
      } else {
        distEl.classList.add('hidden');
      }
    }

    // Status pill
    const statusPill = el('inspect-status-pill');
    const daysLeft = building.constructionDaysLeft ?? building.constructionDaysRemaining ?? 0;
    if (building.isConstructing || daysLeft > 0) {
      const daysDisplay = daysLeft >= 1 ? Math.ceil(daysLeft) : Math.round(daysLeft * 10) / 10;
      statusPill.textContent = i18n.t('inspect.status.constructing', {
        days: daysDisplay,
      });
      statusPill.className = 'pill pill-gold';
    } else if (building.isPaused) {
      statusPill.textContent = i18n.t('inspect.status.paused');
      statusPill.className = 'pill pill-err';
    } else if (building.isTemporaryEvent) {
      statusPill.textContent = i18n.t('inspect.status.eventCountdown', {
        days: Math.max(0, building.eventDaysRemaining || 0).toFixed(1),
      });
      statusPill.className = 'pill pill-gold';
    } else {
      statusPill.textContent = i18n.t('inspect.status.active');
      statusPill.className = 'pill pill-ok';
    }

    // Effective metrics + synergies
    const playerBuildings = (scene?.structures || []).filter((s) => s.isPlayer);
    let printRed = 0;
    let printBonus = 0;
    const activeBakeries = [];
    for (const b of playerBuildings) {
      if (b.isConstructing || b.isPaused) continue;
      const bDef = placement.getBuildingDef(b.defId || b.spriteKey);
      if (!bDef) continue;
      if (bDef.id === 'print_room') {
        printRed = Math.max(printRed, bDef.synergy?.citywideDawahUpkeepReduction ?? 0.25);
        printBonus = Math.max(printBonus, bDef.synergy?.citywideDawahEffectivenessBonus ?? 0.35);
      } else if (bDef.id === 'waqf_bakery') {
        activeBakeries.push({ building: b, radius: bDef.synergy?.radius ?? 4, reduction: 0.4 });
      }
    }

    const eff = simulation.computeEffectiveBuildingMetrics(building, def, scene, {
      printRoomUpkeepReduction: printRed,
      printRoomDawahBonus: printBonus,
      activeBakeries,
    });

    // Financials & synergies
    const finEl = el('inspect-financials');
    finEl.innerHTML = '';
    const isLease = building.placementMode === placement.PLACEMENT_MODES.LEASE_STOREFRONT;
    const upkeepRow = document.createElement('div');
    upkeepRow.textContent = i18n.t(isLease ? 'inspect.leaseLine' : 'inspect.upkeepLine', {
      cost: i18n.formatMoney(Math.round(eff.upkeep)),
    });
    finEl.appendChild(upkeepRow);

    if (eff.waqfIncome > 0 || def.dailyWaqfIncome > 0) {
      const waqfRow = document.createElement('div');
      waqfRow.className = 'is-waqf-text';
      waqfRow.textContent = i18n.t('inspect.waqfLine', {
        income: i18n.formatMoney(Math.round(eff.waqfIncome)),
      });
      finEl.appendChild(waqfRow);
    }

    if ((def.id === 'food_tent' || def.id === 'iftar_pavilion') && eff.upkeep < (building.dailyCost || def.dailyUpkeep)) {
      const syn = document.createElement('div');
      syn.className = 'pill pill-ok';
      syn.textContent = i18n.t('inspect.synergyBakery');
      finEl.appendChild(syn);
    }
    if ((def.id === 'dawah_stall' || def.id === 'inquiry_desk' || def.id === 'library_annex') && printRed > 0) {
      const syn = document.createElement('div');
      syn.className = 'pill pill-ok';
      syn.textContent = i18n.t('inspect.synergyPrint');
      finEl.appendChild(syn);
    }

    // Community capacity & impact stats
    const statsEl = el('inspect-stats');
    statsEl.innerHTML = '';
    const statRows = [];
    if (eff.oldMuslimCapacity > 0 || def.oldMuslimCapacity > 0) {
      statRows.push(i18n.t('inspect.statOldCap', { val: i18n.formatNumber(eff.oldMuslimCapacity) }));
    }
    if (eff.newMuslimSupportCapacity > 0 || def.newMuslimSupportCapacity > 0) {
      statRows.push(i18n.t('inspect.statNewCap', { val: i18n.formatNumber(eff.newMuslimSupportCapacity) }));
    }
    statRows.push(i18n.t('inspect.statPop', { val: i18n.formatNumber(Math.round(eff.popularityPerDay)) }));
    statRows.push(i18n.t('inspect.statTrust', { val: i18n.formatNumber(eff.trustDeltaPerDay, { decimals: 1 }) }));
    for (const line of statRows) {
      const d = document.createElement('div');
      d.textContent = line;
      statsEl.appendChild(d);
    }

    // Mahfil Speaker Volume selector
    const volSection = el('inspect-volume-section');
    const volRow = el('inspect-volume-options');
    if (def.id === 'mahfil_stage') {
      volSection.classList.remove('hidden');
      volRow.innerHTML = '';
      for (const v of def.speakerVolumeOptions || ['low', 'balanced', 'loud']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `pixel-btn ${(building.speakerVolume || 'balanced') === v ? 'is-active' : ''}`;
        btn.textContent = i18n.t(`inspect.volShort.${v}`);
        btn.addEventListener('click', () => this.cb.onSetSpeakerVolume?.(building, v));
        volRow.appendChild(btn);
      }
    } else {
      volSection.classList.add('hidden');
    }

    // Action buttons
    el('btn-inspect-rotate').textContent = `↻ ${i18n.t('inspect.facing', {
      dir: i18n.t(`inspect.facing.${building.facing || 'sw'}`),
    })}`;
    el('btn-inspect-pause').textContent = i18n.t(building.isPaused ? 'inspect.resume' : 'inspect.pause');

    const demBtn = el('btn-inspect-demolish');
    const isPermWaqf = !placement.canDemolishOrVacateBuilding(building);
    const isLeasedMusalla = config.isLeasedPrayerSpaceId(building.defId || building.spriteKey);
    const salvage = placement.computeDemolishSalvage(building);
    if (demBtn) {
      demBtn.disabled = isPermWaqf;
      if (isPermWaqf) {
        demBtn.textContent = i18n.t('inspect.permanentWaqfLocked');
      } else if (this.demolishConfirmId === building.id) {
        demBtn.textContent = i18n.t('inspect.confirmAction');
      } else if (isLeasedMusalla) {
        demBtn.textContent = i18n.t('inspect.endLeaseVacate');
      } else if (isLease) {
        demBtn.textContent = i18n.t('inspect.endLease');
      } else if (salvage > 0) {
        demBtn.textContent = i18n.t('inspect.demolishWithSalvage', { salvage: i18n.formatMoney(salvage) });
      } else {
        demBtn.textContent = i18n.t('inspect.demolish');
      }
    }

    // 2 Purchasable Functional Upgrades (no sprite change)
    const upgWrap = el('inspect-upgrades');
    upgWrap.innerHTML = '';
    const purchased = new Set(building.upgradesPurchased || []);
    const frozen = Boolean(bankState?.frozen);
    const isUnlimitedFunds = Boolean(
      simState?.unlimitedFunds || scenarios.isEndlessNoLimit(this._lastContext?.currentScenario)
    );
    const effFunds = isUnlimitedFunds ? Infinity : (simState?.funds || 0);

    for (const upg of def.upgrades || []) {
      const isBought = purchased.has(upg.id);
      const card = document.createElement('div');
      card.className = `upgrade-row ${isBought ? 'is-bought' : ''}`;

      const info = document.createElement('div');
      info.className = 'upgrade-info';
      const uName = document.createElement('div');
      uName.className = 'upgrade-name';
      uName.textContent = i18n.t(`buildings.${def.id}.${upg.i18nSlot}.name`);
      const uDesc = document.createElement('div');
      uDesc.className = 'upgrade-desc';
      uDesc.textContent = i18n.t(`buildings.${def.id}.${upg.i18nSlot}.desc`);
      info.append(uName, uDesc);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pixel-btn ${isBought ? 'is-active' : 'pixel-btn-gold'}`;
      btn.disabled = isBought || frozen || effFunds < upg.cost;
      btn.textContent = isBought
        ? `${i18n.t('inspect.upgradePurchased')} ✓`
        : i18n.t('inspect.upgradeBuy', { cost: i18n.formatMoney(upg.cost) });
      btn.addEventListener('click', () => this.cb.onPurchaseUpgrade?.(building, upg.id));

      card.append(info, btn);
      upgWrap.appendChild(card);
    }
  }

  // -------------------------------------------------------------------------
  // 6. Islami Bank Modal, Settings / Pause Modal & Outcome Modal
  // -------------------------------------------------------------------------

  openBankModal(ctx, { emergency = false } = {}) {
    if (ctx) this._lastContext = ctx;
    this.bankModalEmergency = Boolean(emergency);
    const modal = el('bank-modal');
    if (!modal || !this._lastContext) return;
    this.renderBankModal();
    modal.classList.remove('hidden');
  }

  closeBankModal() {
    this.bankModalEmergency = false;
    el('bank-modal')?.classList.add('hidden');
  }

  renderBankModal() {
    if (!this._lastContext) return;
    const { simState, bankState } = this._lastContext;
    const titleEl = el('bank-modal-title');
    const descEl = el('bank-modal-desc');
    const bodyEl = el('bank-modal-body');
    const actionsEl = el('bank-modal-actions');
    if (!bodyEl || !actionsEl || !bankState || !simState) return;

    const loan = bankState.activeLoan;
    titleEl.textContent = i18n.t(this.bankModalEmergency ? 'bank.emergencyTitle' : 'bank.title');
    descEl.textContent = i18n.t(this.bankModalEmergency ? 'bank.emergencyDesc' : 'bank.desc');
    bodyEl.innerHTML = '';
    actionsEl.innerHTML = '';

    if (bankState.frozen) {
      const warn = document.createElement('div');
      warn.className = 'currency-demo';
      warn.textContent = i18n.t('bank.frozenNote');
      bodyEl.appendChild(warn);

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'pixel-btn';
      closeBtn.textContent = i18n.t('menu.close');
      closeBtn.addEventListener('click', () => this.closeBankModal());
      actionsEl.appendChild(closeBtn);
      return;
    }

    if (loan && loan.status === bankMod.BANK_STATUS.ACTIVE) {
      const grid = document.createElement('div');
      grid.className = 'bank-stat-grid';
      const stats = [
        [i18n.t('bank.principal'), i18n.formatMoney(loan.principalBorrowed)],
        [i18n.t('bank.totalRepayable'), i18n.formatMoney(loan.totalRepayable)],
        [i18n.t('bank.remainingBalance'), i18n.formatMoney(loan.remainingPrincipal)],
        [
          i18n.t('bank.maturityDays', { days: loan.daysRemaining }),
          i18n.t('bank.dailyInstallment', { amount: i18n.formatMoney(loan.dailyInstallment) }),
        ],
      ];
      for (const [label, val] of stats) {
        const box = document.createElement('div');
        box.className = 'bank-stat-box';
        const l = document.createElement('span');
        l.className = 'bank-stat-label';
        l.textContent = label;
        const v = document.createElement('span');
        v.className = 'bank-stat-value';
        v.textContent = val;
        box.append(l, v);
        grid.appendChild(box);
      }
      bodyEl.appendChild(grid);

      if (loan.missedInstallments > 0) {
        const note = document.createElement('div');
        note.className = 'currency-demo';
        note.textContent = i18n.t('bank.missedZeroFeeNote', { count: loan.missedInstallments });
        bodyEl.appendChild(note);
      }

      const nextInstallment = Math.min(loan.dailyInstallment, loan.remainingPrincipal);
      const payInstBtn = document.createElement('button');
      payInstBtn.type = 'button';
      payInstBtn.className = 'pixel-btn';
      payInstBtn.textContent = i18n.t('bank.payInstallment', { amount: i18n.formatMoney(nextInstallment) });
      payInstBtn.disabled = simState.funds < nextInstallment;
      payInstBtn.addEventListener('click', () => this.cb.onPayInstallment?.());

      const payFullBtn = document.createElement('button');
      payFullBtn.type = 'button';
      payFullBtn.className = 'pixel-btn pixel-btn-gold';
      payFullBtn.textContent = i18n.t('bank.payFull', { amount: i18n.formatMoney(loan.remainingPrincipal) });
      payFullBtn.disabled = simState.funds < loan.remainingPrincipal;
      payFullBtn.addEventListener('click', () => this.cb.onRepayFull?.());

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'pixel-btn';
      closeBtn.textContent = i18n.t('menu.close');
      closeBtn.addEventListener('click', () => this.closeBankModal());

      actionsEl.append(payInstBtn, payFullBtn, closeBtn);
      return;
    }

    if (this.bankModalEmergency) {
      const rescueAmt = bankState.scenarioFacilityAmount || 3000;
      const grid = document.createElement('div');
      grid.className = 'bank-stat-grid';
      grid.innerHTML = `
        <div class="bank-stat-box">
          <span class="bank-stat-label">${i18n.t('bank.principal')}</span>
          <span class="bank-stat-value">${i18n.formatMoney(rescueAmt)}</span>
        </div>
        <div class="bank-stat-box">
          <span class="bank-stat-label">${i18n.t('bank.totalRepayable')}</span>
          <span class="bank-stat-value">${i18n.formatMoney(rescueAmt)}</span>
        </div>
      `;
      bodyEl.appendChild(grid);

      const acceptBtn = document.createElement('button');
      acceptBtn.type = 'button';
      acceptBtn.className = 'pixel-btn pixel-btn-gold';
      acceptBtn.textContent = i18n.t('bank.borrowBtn', { amount: i18n.formatMoney(rescueAmt) });
      acceptBtn.addEventListener('click', () => this.cb.onTakeLoan?.(rescueAmt, true));

      const declineBtn = document.createElement('button');
      declineBtn.type = 'button';
      declineBtn.className = 'pixel-btn pixel-btn-danger';
      declineBtn.textContent = i18n.t('bank.declineInsolvency');
      declineBtn.addEventListener('click', () => this.cb.onDeclineEmergency?.());

      actionsEl.append(declineBtn, acceptBtn);
      return;
    }

    // Voluntary access
    const banner = document.createElement('div');
    banner.className = 'currency-demo';
    banner.textContent = `${i18n.t('bank.noActiveLoan')} ${i18n.t('bank.voluntaryPrompt')}`;
    bodyEl.appendChild(banner);

    const optsWrap = document.createElement('div');
    optsWrap.className = 'option-row';
    for (const amt of bankState.voluntaryOptions || [1500, 3000]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pixel-btn pixel-btn-gold';
      btn.textContent = i18n.t('bank.borrowBtn', { amount: i18n.formatMoney(amt) });
      btn.addEventListener('click', () => this.cb.onTakeLoan?.(amt, false));
      optsWrap.appendChild(btn);
    }
    bodyEl.appendChild(optsWrap);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = i18n.t('menu.close');
    closeBtn.addEventListener('click', () => this.closeBankModal());
    actionsEl.appendChild(closeBtn);
  }

  openSettingsModal(ctx, { fromMainMenu = false } = {}) {
    if (ctx) this._lastContext = ctx;
    this._settingsFromMainMenu = Boolean(fromMainMenu);
    this.restartArmed = false;
    this.resetAllArmed = false;
    el('menu-save-toast')?.classList.add('hidden');
    el('settings-campaign-section')?.classList.toggle('hidden', fromMainMenu);
    el('settings-overlays-section')?.classList.toggle('hidden', fromMainMenu);
    this._syncSettingsModalControls(this._lastContext);
    el('settings-modal')?.classList.remove('hidden');
  }

  _syncSettingsModalControls(ctx) {
    if (!ctx) return;
    const lang = i18n.getLanguage();
    const diff = ctx.simState?.difficulty || ctx.difficulty || config.DEFAULT_DIFFICULTY;
    const ctrl = ctx.controlMode || config.DEFAULT_CONTROL_MODE;
    const resMode = ctx.resolutionMode || assets.getActiveResolutionMode() || config.DEFAULT_RESOLUTION_MODE;
    const gfxQual =
      config.normalizeGraphicsQuality(ctx.graphicsQuality || ctx.renderer?.graphicsQuality) ||
      config.GRAPHICS_QUALITY_MODES.HIGH;

    for (const b of document.querySelectorAll('.settings-lang-btn')) {
      b.classList.toggle('is-active', b.getAttribute('data-set-lang') === lang);
    }
    const isDifficultyLockedInGame = Boolean(
      !this._settingsFromMainMenu &&
        ctx.currentScenario &&
        !ctx.currentScenario.isEndless &&
        (ctx.simState?.difficultyLocked ||
          scenarios.CAMPAIGN_SCENARIO_IDS.includes(ctx.currentScenario.id) ||
          ctx.currentScenario.isTutorial)
    );
    for (const b of document.querySelectorAll('.settings-diff-btn')) {
      b.classList.toggle('is-active', b.getAttribute('data-set-diff') === diff);
      b.disabled = isDifficultyLockedInGame;
      b.classList.toggle('is-locked', isDifficultyLockedInGame);
    }
    const lockNote = el('settings-diff-lock-note');
    if (lockNote) {
      lockNote.textContent = i18n.t('settings.difficultyLockedNote');
      lockNote.classList.toggle('hidden', !isDifficultyLockedInGame);
    }
    for (const b of document.querySelectorAll('.settings-ctrl-btn')) {
      b.classList.toggle('is-active', b.getAttribute('data-set-ctrl') === ctrl);
    }
    for (const b of document.querySelectorAll('.settings-res-btn')) {
      b.classList.toggle('is-active', b.getAttribute('data-set-res') === resMode);
    }
    for (const b of document.querySelectorAll('.settings-gfx-btn')) {
      b.classList.toggle('is-active', b.getAttribute('data-set-gfx') === gfxQual);
    }

    el('btn-settings-grid')?.classList.toggle('is-active', Boolean(ctx.scene?.showGridLines));
    el('btn-settings-districts')?.classList.toggle('is-active', Boolean(ctx.scene?.showDistrictOverlay));

    const hapticsOn = ctx.hapticsEnabled !== false;
    this.hapticsEnabled = hapticsOn;
    const hapticsBtn = el('btn-settings-haptics');
    if (hapticsBtn) {
      hapticsBtn.classList.toggle('is-active', hapticsOn);
      hapticsBtn.textContent = i18n.t(hapticsOn ? 'settings.hapticsOn' : 'settings.hapticsOff');
    }

    const sfxOn = ctx.sfxEnabled !== false;
    const sfxBtn = el('btn-settings-sfx');
    if (sfxBtn) {
      sfxBtn.classList.toggle('is-active', sfxOn);
      sfxBtn.textContent = i18n.t(sfxOn ? 'settings.sfxOn' : 'settings.sfxOff');
    }

    const rainOn = ctx.rainAmbientEnabled !== false;
    const rainBtn = el('btn-settings-rain');
    if (rainBtn) {
      rainBtn.classList.toggle('is-active', rainOn);
      rainBtn.textContent = i18n.t(rainOn ? 'settings.rainOn' : 'settings.rainOff');
    }

    const weatherOn = ctx.weatherVisualsEnabled !== false;
    const weatherBtn = el('btn-settings-weather');
    if (weatherBtn) {
      weatherBtn.classList.toggle('is-active', weatherOn);
      weatherBtn.textContent = i18n.t(weatherOn ? 'settings.weatherOn' : 'settings.weatherOff');
    }

    const sfxVol = Number.isFinite(Number(ctx.sfxVolume)) ? Number(ctx.sfxVolume) : 70;
    const volSlider = el('input-settings-sfx-vol');
    if (volSlider) volSlider.value = String(sfxVol);
    const volLabel = el('label-settings-sfx-vol');
    if (volLabel) volLabel.textContent = i18n.formatPercent(sfxVol);

    const rstBtn = el('btn-menu-restart');
    if (rstBtn) {
      rstBtn.textContent = i18n.t(this.restartArmed ? 'inspect.confirmAction' : 'pause.restart');
    }
    const retEdBtn = el('btn-menu-return-editor');
    if (retEdBtn) {
      retEdBtn.classList.toggle('hidden', !ctx.testingFromEditor);
    }
    const wipeBtn = el('btn-reset-all-saves');
    if (wipeBtn) {
      wipeBtn.textContent = i18n.t(this.resetAllArmed ? 'inspect.confirmAction' : 'pause.resetAll');
    }
  }

  showOutcomeModal(outcome, ctx) {
    if (ctx) this._lastContext = ctx;
    const modal = el('outcome-modal');
    const titleEl = el('outcome-modal-title');
    const descEl = el('outcome-modal-desc');
    const adviceEl = el('outcome-advice-box');
    const actionsEl = el('outcome-modal-actions');
    if (!modal || !titleEl || !descEl || !actionsEl || !this._lastContext) return;

    const { currentScenario, progression, simState, scene } = this._lastContext;
    adviceEl.classList.add('hidden');
    actionsEl.innerHTML = '';

    if (outcome.status === 'victory') {
      const isTut = Boolean(currentScenario?.isTutorial);
      titleEl.textContent = i18n.t(isTut ? 'outcome.tutorialVictoryTitle' : 'outcome.victoryTitle');
      descEl.textContent = i18n.t(isTut ? 'outcome.tutorialVictoryDesc' : 'outcome.victoryDesc');
      if (outcome.earnedGoldSeal) {
        adviceEl.innerHTML = `${ICONS.sealStar} <strong>${i18n.t('scenario.goldSealEarnedBanner')}</strong>`;
        adviceEl.classList.remove('hidden');
      }

      if (isTut) {
        if (currentScenario?.id === scenarios.TUTORIAL_SCENARIO_ID) {
          const tut2Btn = document.createElement('button');
          tut2Btn.type = 'button';
          tut2Btn.className = 'pixel-btn pixel-btn-emerald';
          tut2Btn.textContent = i18n.t('outcome.continueToTut2');
          tut2Btn.addEventListener('click', () => {
            modal.classList.add('hidden');
            this.cb.onStartTutorial?.(scenarios.TUTORIAL_STEWARDSHIP_SCENARIO_ID);
          });
          actionsEl.appendChild(tut2Btn);
        }

        const s1Btn = document.createElement('button');
        s1Btn.type = 'button';
        s1Btn.className = 'pixel-btn pixel-btn-gold';
        s1Btn.textContent = i18n.t('outcome.continueToS1');
        s1Btn.addEventListener('click', () => {
          modal.classList.add('hidden');
          this.cb.onStartNextScenario?.('s1');
        });
        actionsEl.appendChild(s1Btn);

        const listBtn = document.createElement('button');
        listBtn.type = 'button';
        listBtn.className = 'pixel-btn';
        listBtn.textContent = i18n.t('menu.campaign');
        listBtn.addEventListener('click', () => {
          modal.classList.add('hidden');
          this.openScenariosModal(this._lastContext);
        });
        actionsEl.appendChild(listBtn);
      } else {
        const keepBtn = document.createElement('button');
        keepBtn.type = 'button';
        keepBtn.className = 'pixel-btn';
        keepBtn.textContent = i18n.t('outcome.keepPlaying');
        keepBtn.addEventListener('click', () => {
          modal.classList.add('hidden');
          this.cb.onKeepPlayingEndless?.();
        });
        actionsEl.appendChild(keepBtn);

        const nextId = scenarios.getNextScenarioId(currentScenario.id);
        if (nextId && scenarios.isScenarioUnlocked(nextId, progression)) {
          const nextBtn = document.createElement('button');
          nextBtn.type = 'button';
          nextBtn.className = 'pixel-btn pixel-btn-gold';
          nextBtn.textContent = i18n.t('outcome.nextScenario');
          nextBtn.addEventListener('click', () => {
            modal.classList.add('hidden');
            this.cb.onStartNextScenario?.(nextId);
          });
          actionsEl.appendChild(nextBtn);
        }

        const listBtn = document.createElement('button');
        listBtn.type = 'button';
        listBtn.className = 'pixel-btn';
        listBtn.textContent = i18n.t('menu.campaign');
        listBtn.addEventListener('click', () => {
          modal.classList.add('hidden');
          this.openScenariosModal(this._lastContext);
        });
        actionsEl.appendChild(listBtn);
      }
    } else {
      const isTrustFail = outcome.reason === 'trust_collapsed';
      const isTimeFail = outcome.reason === 'time_expired';
      titleEl.textContent = i18n.t(
        isTimeFail
          ? 'outcome.failTimeTitle'
          : isTrustFail
            ? 'outcome.failTrustTitle'
            : 'outcome.failInsolvencyTitle'
      );
      descEl.textContent = i18n.t(
        isTimeFail
          ? 'outcome.failTimeDesc'
          : isTrustFail
            ? 'outcome.failTrustDesc'
            : 'outcome.failInsolvencyDesc'
      );

      if (!isTrustFail && !isTimeFail) {
        const adv = bankMod.buildInsolvencyAdvice(simState, scene);
        adviceEl.innerHTML = `<strong>${i18n.t('bank.insolvencyAdviceTitle')}:</strong> ${i18n.t('bank.insolvencyAdviceBody', {
          upkeep: i18n.formatMoney(adv.dailyUpkeep),
          waqf: i18n.formatMoney(adv.dailyWaqfIncome),
          gap: i18n.formatMoney(adv.gap),
          shops: i18n.formatNumber(adv.recommendedWaqfShops),
        })}`;
        adviceEl.classList.remove('hidden');
      }

      const restartBtn = document.createElement('button');
      restartBtn.type = 'button';
      restartBtn.className = 'pixel-btn pixel-btn-gold';
      restartBtn.textContent = i18n.t('pause.restart');
      restartBtn.addEventListener('click', () => {
        modal.classList.add('hidden');
        this.cb.onRestartScenario?.();
      });

      const listBtn = document.createElement('button');
      listBtn.type = 'button';
      listBtn.className = 'pixel-btn';
      listBtn.textContent = i18n.t('menu.campaign');
      listBtn.addEventListener('click', () => {
        modal.classList.add('hidden');
        this.openScenariosModal(this._lastContext);
      });

      if (this._lastContext.testingFromEditor) {
        const edBtn = document.createElement('button');
        edBtn.type = 'button';
        edBtn.className = 'pixel-btn';
        edBtn.textContent = i18n.t('editor.returnToEditor');
        edBtn.addEventListener('click', () => {
          modal.classList.add('hidden');
          this.cb.onReturnToEditor?.();
        });
        actionsEl.append(edBtn, restartBtn);
      } else {
        actionsEl.append(listBtn, restartBtn);
      }
    }

    modal.classList.remove('hidden');
  }

  openWelcomeTutorialModal() {
    el('tutorial-welcome-modal')?.classList.remove('hidden');
  }

  closeAllModals() {
    for (const id of [
      'scenarios-modal',
      'goals-modal',
      'event-config-modal',
      'bank-modal',
      'settings-modal',
      'guide-modal',
      'credits-modal',
      'outcome-modal',
      'tutorial-welcome-modal',
      'custom-hub-modal',
      'import-scenario-modal',
      'export-scenario-modal',
      'building-info-modal',
      'achievements-modal',
      'dev-console-modal',
    ]) {
      el(id)?.classList.add('hidden');
    }
  }

  // -------------------------------------------------------------------------
  // 8. Custom Scenarios Hub, Import & Export Modals (strictly textContent)
  // -------------------------------------------------------------------------

  openCustomHubModal(ctx) {
    if (ctx) this._lastContext = ctx;
    this.hubDeleteArmedId = null;
    this.renderCustomHubModal(this._lastContext);
    el('custom-hub-modal')?.classList.remove('hidden');
  }

  renderCustomHubModal(ctx) {
    if (ctx) this._lastContext = ctx;
    const listEl = el('custom-hub-list');
    if (!listEl) return;
    listEl.innerHTML = '';

    const items = Array.isArray(this._lastContext?.customScenarios)
      ? this._lastContext.customScenarios
      : scenarios.getAllCustomScenarios();

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'currency-demo';
      empty.textContent = i18n.t('hub.empty');
      listEl.appendChild(empty);
      return;
    }

    const lang = i18n.getLanguage();
    for (const sc of items) {
      const card = document.createElement('div');
      card.className = 'scenario-card';

      const top = document.createElement('div');
      top.className = 'scenario-card-top';
      const title = document.createElement('span');
      title.className = 'scenario-card-title';
      title.textContent = scenarios.getScenarioTitle(sc, lang, i18n.t);
      top.appendChild(title);

      const goalCount = this._countScenarioGoals(sc);
      const ruleCount = Array.isArray(sc.customRules) ? sc.customRules.length : 0;
      const statsPill = document.createElement('span');
      statsPill.className = 'pill pill-gold';
      statsPill.textContent = i18n.t('hub.statsLine', {
        size: sc.size,
        goals: goalCount,
        rules: ruleCount,
      });
      top.appendChild(statsPill);

      const brief = document.createElement('p');
      brief.className = 'modal-note';
      brief.textContent = scenarios.getScenarioBrief(sc, lang, i18n.t);

      const btnRow = document.createElement('div');
      btnRow.className = 'option-row';

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'pixel-btn pixel-btn-gold';
      playBtn.textContent = i18n.t('hub.play');
      playBtn.addEventListener('click', () => {
        el('custom-hub-modal')?.classList.add('hidden');
        this.cb.onPlayCustomScenario?.(sc.id);
      });

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'pixel-btn';
      editBtn.textContent = i18n.t('hub.edit');
      editBtn.addEventListener('click', () => {
        el('custom-hub-modal')?.classList.add('hidden');
        this.cb.onOpenEditor?.(sc);
      });

      const shareBtn = document.createElement('button');
      shareBtn.type = 'button';
      shareBtn.className = 'pixel-btn';
      shareBtn.textContent = i18n.t('hub.share');
      shareBtn.addEventListener('click', () => {
        el('custom-hub-modal')?.classList.add('hidden');
        this.openExportModal(sc);
      });

      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.className = 'pixel-btn';
      dupBtn.textContent = i18n.t('hub.duplicate');
      dupBtn.addEventListener('click', () => {
        this.cb.onDuplicateCustomScenario?.(sc);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'pixel-btn pixel-btn-danger';
      const armed = this.hubDeleteArmedId === sc.id;
      delBtn.textContent = i18n.t(armed ? 'hub.confirmDelete' : 'hub.delete');
      delBtn.addEventListener('click', () => {
        if (this.hubDeleteArmedId !== sc.id) {
          this.hubDeleteArmedId = sc.id;
          this.renderCustomHubModal(this._lastContext);
          return;
        }
        this.hubDeleteArmedId = null;
        this.cb.onDeleteCustomScenario?.(sc.id);
      });

      btnRow.append(playBtn, editBtn, shareBtn, dupBtn, delBtn);
      card.append(top, brief, btnRow);
      listEl.appendChild(card);
    }
  }

  _countScenarioGoals(sc) {
    const vt = sc?.victoryTargets || {};
    let n = 0;
    if (typeof vt.popularity === 'number') n += 1;
    if (typeof vt.trust === 'number') n += 1;
    if (typeof vt.minDistrictTrust === 'number') n += 1;
    if (typeof vt.oldMuslims === 'number') n += 1;
    if (typeof vt.newMuslims === 'number') n += 1;
    if (vt.waqfSelfSufficient) n += 1;
    if (vt.zeroActiveLoanGoal) n += 1;
    if (Array.isArray(vt.requiredBuildings)) n += vt.requiredBuildings.length;
    return n;
  }

  openImportModal() {
    stagedImportFile = null;
    validatedImportScenario = null;
    this.stagedImportFile = null;
    this.validatedImportScenario = null;
    this.pendingImportedScenario = null;
    this.importSourceMode = null;

    const fileInp = el('input-import-file');
    if (fileInp) fileInp.value = '';
    const nameLbl = el('import-chosen-filename');
    if (nameLbl) nameLbl.textContent = '';
    const codeInp = el('input-import-code');
    if (codeInp) codeInp.value = '';
    const prevEl = el('import-preview-box');
    if (prevEl) {
      prevEl.textContent = '';
      prevEl.classList.remove('io-valid-summary');
      prevEl.classList.add('hidden');
    }
    el('import-error-box')?.classList.add('hidden');
    const validateBtn = el('btn-import-validate');
    if (validateBtn) validateBtn.disabled = false;
    const confirmBtn = el('btn-import-confirm');
    if (confirmBtn) confirmBtn.disabled = true;
    el('import-scenario-modal')?.classList.remove('hidden');
  }

  _renderStagedFileStatus(file) {
    if (!file) return;
    const filename = file.name || 'scenario.dawah.json';
    const nameLbl = el('import-chosen-filename');
    if (nameLbl) nameLbl.textContent = filename;
    const prevEl = el('import-preview-box');
    if (prevEl) {
      prevEl.classList.remove('io-valid-summary');
      prevEl.textContent = i18n.t('io.stagedFileStatus', { filename });
      prevEl.classList.remove('hidden');
    }
  }

  stageImportFile(file) {
    if (!file) return null;
    stagedImportFile = file;
    validatedImportScenario = null;
    this.stagedImportFile = file;
    this.validatedImportScenario = null;
    this.pendingImportedScenario = null;
    this.importSourceMode = 'file';

    el('import-error-box')?.classList.add('hidden');
    this._renderStagedFileStatus(file);

    const validateBtn = el('btn-import-validate');
    if (validateBtn) validateBtn.disabled = false;
    const playBtn = el('btn-import-confirm');
    if (playBtn) playBtn.disabled = true;
    return file;
  }

  async validateStagedImport() {
    const codeEl = el('input-import-code');
    const codeRaw = (codeEl?.value || '').trim();
    const fileInp = el('input-import-file');
    const file =
      stagedImportFile ||
      this.stagedImportFile ||
      (fileInp?.files && fileInp.files[0]) ||
      null;

    // Share code validation path when user explicitly entered a Share Code (or no file is staged)
    if (codeRaw && (this.importSourceMode === 'code' || !file)) {
      if (codeRaw.startsWith('{')) {
        return this._validateImportPayload('json', codeRaw);
      }
      return this._validateImportPayload('code', codeRaw);
    }

    if (!file) {
      this._showImportError(i18n.t('io.chooseFileFirstErr'));
      return { ok: false, scenario: null };
    }

    // Keep stagedImportFile persisted across repeated Validate clicks
    stagedImportFile = file;
    this.stagedImportFile = file;

    try {
      const text = await readStagedFileText(file);
      return await this._validateImportPayload('json', text);
    } catch (err) {
      this._showImportError(String(err?.message || err));
      return { ok: false, scenario: null };
    }
  }

  playValidatedImport() {
    const scenarioToPlay = this.validatedImportScenario || validatedImportScenario;
    if (!scenarioToPlay) return false;
    validatedImportScenario = null;
    stagedImportFile = null;
    this.validatedImportScenario = null;
    this.pendingImportedScenario = null;
    this.stagedImportFile = null;
    this.importSourceMode = null;
    el('import-scenario-modal')?.classList.add('hidden');
    this.cb.onImportScenario?.(scenarioToPlay);
    return true;
  }

  _showImportError(msg) {
    validatedImportScenario = null;
    this.validatedImportScenario = null;
    this.pendingImportedScenario = null;
    const prevEl = el('import-preview-box');
    if (prevEl) {
      prevEl.classList.remove('io-valid-summary');
      prevEl.classList.add('hidden');
    }
    const errEl = el('import-error-box');
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    }
    const confirmBtn = el('btn-import-confirm');
    if (confirmBtn) confirmBtn.disabled = true;
  }

  _renderValidImportSummary(scenario) {
    const prevEl = el('import-preview-box');
    if (!prevEl || !scenario) return;
    prevEl.classList.add('io-valid-summary');
    prevEl.textContent = i18n.t('io.previewSummary', {
      title: scenarios.getScenarioTitle(scenario, i18n.getLanguage(), i18n.t),
      size: scenario.size,
      goals: this._countScenarioGoals(scenario),
      rules: (scenario.customRules || []).length,
    });
    prevEl.classList.remove('hidden');
  }

  async _validateImportPayload(kind, rawText) {
    const manifest = assets.getManifest?.() || null;
    let res;
    if (kind === 'json') {
      res = scenarioIO.importScenarioFromJson(rawText, manifest);
    } else {
      res = await scenarioIO.decodeShareCode(rawText, manifest);
    }
    if (!res || !res.ok || !res.scenario) {
      const msg = (res?.errors || ['Invalid scenario data']).join(' • ');
      this._showImportError(msg);
      return { ok: false, scenario: null, errors: res?.errors || ['Invalid scenario data'] };
    }

    validatedImportScenario = res.scenario;
    this.validatedImportScenario = res.scenario;
    this.pendingImportedScenario = res.scenario;
    el('import-error-box')?.classList.add('hidden');
    this._renderValidImportSummary(res.scenario);
    const confirmBtn = el('btn-import-confirm');
    if (confirmBtn) confirmBtn.disabled = false;
    return { ok: true, scenario: res.scenario };
  }

  async openExportModal(scenario) {
    if (!scenario) return;
    this.exportingScenario = scenario;
    this.exportShareCode = '';

    const summaryEl = el('export-scenario-summary');
    if (summaryEl) {
      summaryEl.textContent = `${scenarios.getScenarioTitle(scenario, i18n.getLanguage(), i18n.t)} • ${i18n.t('hub.statsLine', {
        size: scenario.size,
        goals: this._countScenarioGoals(scenario),
        rules: (scenario.customRules || []).length,
      })}`;
    }
    el('export-toast')?.classList.add('hidden');
    const out = el('output-share-code');
    if (out) out.value = '...';
    el('export-scenario-modal')?.classList.remove('hidden');

    try {
      const code = await scenarioIO.encodeShareCode(scenario);
      this.exportShareCode = code;
      if (out) out.value = code;
    } catch (err) {
      if (out) out.value = String(err?.message || err);
    }
  }

  // -------------------------------------------------------------------------
  // 7. Guided vs. Classic Difficulty Enforcement (Pulse Drawer & Toast)
  // -------------------------------------------------------------------------

  syncGuidedPulse(ctx) {
    if (!ctx) return;
    if (ctx.simState) {
      simulation.pruneResolvedAdvisorAlerts(ctx.scene, ctx.simState, ctx.clockState);
    }
    const isGuided = ctx.simState?.difficulty === config.DIFFICULTY_MODES.GUIDED;
    el('btn-toggle-pulse')?.classList.toggle('hidden', !isGuided);
    if (!isGuided) {
      this.pulseDrawerOpen = false;
      this._activePulseToastKey = null;
      el('pulse-panel')?.classList.add('hidden');
      el('pulse-toast')?.classList.add('hidden');
    } else {
      if (this._activePulseToastKey) {
        const stillActive = (ctx.simState?.advisorQueue || []).some(
          (item) => item && item.key === this._activePulseToastKey
        );
        if (!stillActive) {
          this._activePulseToastKey = null;
          if (this.pulseToastTimer) {
            clearTimeout(this.pulseToastTimer);
            this.pulseToastTimer = null;
          }
          el('pulse-toast')?.classList.add('hidden');
        }
      }
      this.renderPulseDrawer(ctx);
    }
  }

  renderPulseDrawer(ctx) {
    const panel = el('pulse-panel');
    const list = el('pulse-list');
    if (!panel || !list) return;
    const isGuided = ctx?.simState?.difficulty === config.DIFFICULTY_MODES.GUIDED;
    if (!isGuided || !this.pulseDrawerOpen) {
      panel.classList.add('hidden');
      return;
    }

    panel.classList.remove('hidden');
    list.innerHTML = '';
    const queue = ctx.simState.advisorQueue || [];
    const seenIds = new Set();
    const seenTexts = new Set();
    const uniqueItems = [];
    for (const item of queue) {
      if (!item || !item.key) continue;
      const tipId = simulation.getAdvisorEntryId(item);
      const renderedText = i18n.t(item.key, item.params);
      const normText = String(renderedText || '').trim().toLowerCase();
      if (!normText || seenIds.has(tipId) || seenTexts.has(normText)) continue;
      seenIds.add(tipId);
      seenTexts.add(normText);
      uniqueItems.push(renderedText);
    }
    if (uniqueItems.length === 0) {
      const li = document.createElement('li');
      li.textContent = i18n.t('pulse.empty');
      list.appendChild(li);
      return;
    }
    for (const text of uniqueItems) {
      const li = document.createElement('li');
      li.textContent = text;
      list.appendChild(li);
    }
  }

  showPulseToast(entry, ctx) {
    const isGuided = (ctx || this._lastContext)?.simState?.difficulty === config.DIFFICULTY_MODES.GUIDED;
    const toast = el('pulse-toast');
    if (!toast || !isGuided || !entry) return;

    this._activePulseToastKey = entry.key || null;
    toast.textContent = i18n.t(entry.key, entry.params);
    toast.classList.remove('hidden');
    if (this.pulseToastTimer) clearTimeout(this.pulseToastTimer);
    this.pulseToastTimer = setTimeout(() => {
      this._activePulseToastKey = null;
      toast.classList.add('hidden');
    }, 5200);
  }

  openGuideHubModal(ctx, { tab = null, chapter = null } = {}) {
    if (ctx) this._lastContext = ctx;
    if (tab === 'tutorials' || tab === 'docs') {
      this.guideHubTab = tab;
    }
    if (Number.isInteger(chapter) && chapter >= 1 && chapter <= 6) {
      this.guideDocChapter = chapter;
    }
    const modal = el('guide-modal');
    if (!modal) return;
    this.renderGuideHubModal(this._lastContext);
    modal.classList.remove('hidden');
  }

  renderGuideHubModal(ctx = this._lastContext) {
    if (ctx) this._lastContext = ctx;
    const isDocs = this.guideHubTab === 'docs';
    el('btn-guide-tab-tutorials')?.classList.toggle('is-active', !isDocs);
    el('btn-guide-tab-tutorials')?.classList.toggle('pixel-btn-gold', !isDocs);
    el('btn-guide-tab-docs')?.classList.toggle('is-active', isDocs);
    el('btn-guide-tab-docs')?.classList.toggle('pixel-btn-gold', isDocs);
    el('guide-pane-tutorials')?.classList.toggle('hidden', isDocs);
    el('guide-pane-docs')?.classList.toggle('hidden', !isDocs);

    const prog = this._lastContext?.progression;
    const t1Done = Boolean(prog?.tutorialCompleted);
    const t2Done = Boolean(prog?.tutorialStewardshipCompleted);
    const s1El = el('guide-tut1-status');
    if (s1El) {
      s1El.textContent = `✓ ${i18n.t('scenario.completedBadge')}`;
      s1El.classList.toggle('hidden', !t1Done);
    }
    const s2El = el('guide-tut2-status');
    if (s2El) {
      s2El.textContent = `✓ ${i18n.t('scenario.completedBadge')}`;
      s2El.classList.toggle('hidden', !t2Done);
    }

    for (const chBtn of document.querySelectorAll('.guide-doc-tab')) {
      const chNum = Number(chBtn.getAttribute('data-doc-ch')) || 1;
      chBtn.classList.toggle('is-active', chNum === this.guideDocChapter);
    }

    const reader = el('guide-doc-reader');
    if (reader) {
      reader.innerHTML = '';
      const ch = Math.max(1, Math.min(6, this.guideDocChapter || 1));
      const heading = document.createElement('h3');
      heading.className = 'guide-doc-heading';
      heading.textContent = i18n.t(`guide.ch${ch}.title`);

      const lead = document.createElement('p');
      lead.className = 'guide-doc-lead';
      lead.textContent = i18n.t(`guide.ch${ch}.lead`);

      const grid = document.createElement('div');
      grid.className = 'guide-grid';
      for (const idx of [1, 2, 3]) {
        const card = document.createElement('div');
        card.className = 'guide-item';
        const st = document.createElement('strong');
        st.textContent = i18n.t(`guide.ch${ch}.c${idx}Title`);
        const p = document.createElement('p');
        p.textContent = i18n.t(`guide.ch${ch}.c${idx}Body`);
        card.append(st, p);
        grid.appendChild(card);
      }

      const tip = document.createElement('div');
      tip.className = 'guide-tip-box';
      tip.textContent = i18n.t(`guide.ch${ch}.tip`);

      reader.append(heading, lead, grid, tip);
    }
  }

  refreshAllVisible(ctx) {
    if (ctx) this._lastContext = ctx;
    if (!this._lastContext) return;
    this.renderMainMenu(this._lastContext);
    this.updateHud(this._lastContext);
    this._syncBuildMenuDom();
    this.renderBuildDock(this._lastContext);
    this.renderPlacementBar(this._lastContext.pendingPlacement, this._lastContext);
    if (!el('inspect-sheet')?.classList.contains('hidden')) {
      this.renderInspectSheet(this._lastContext.scene?.selectedStructure, this._lastContext);
    }
    if (!el('building-info-modal')?.classList.contains('hidden') && this.buildingInfoTarget) {
      this.openBuildingInfoModal(this.buildingInfoTarget, this._lastContext);
    }
    if (!el('bank-modal')?.classList.contains('hidden')) {
      this.renderBankModal();
    }
    if (!el('goals-modal')?.classList.contains('hidden')) {
      this.openGoalsModal(this._lastContext);
    }
    if (!el('scenarios-modal')?.classList.contains('hidden')) {
      this.renderScenariosModal();
    }
    if (!el('custom-hub-modal')?.classList.contains('hidden')) {
      this.renderCustomHubModal(this._lastContext);
    }
    if (!el('import-scenario-modal')?.classList.contains('hidden')) {
      if (this.validatedImportScenario) {
        this._renderValidImportSummary(this.validatedImportScenario);
      } else if (this.stagedImportFile && el('import-error-box')?.classList.contains('hidden')) {
        this._renderStagedFileStatus(this.stagedImportFile);
      }
    }
    if (!el('settings-modal')?.classList.contains('hidden')) {
      this._syncSettingsModalControls(this._lastContext);
    }
    if (!el('achievements-modal')?.classList.contains('hidden')) {
      this.renderAchievementsModal(this._lastContext);
    }
    if (!el('guide-modal')?.classList.contains('hidden')) {
      this.renderGuideHubModal(this._lastContext);
    }
    if (this.pendingEventConfig) {
      this.renderEventModalOptions();
    }
  }
}
