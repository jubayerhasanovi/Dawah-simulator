/**
 * Safe Tactile Haptics Utility for Dawah v2.6.0 (Android Capacitor & Web Vibration API).
 *
 * Respects the persisted `hapticsEnabled` Settings toggle (default ON):
 *  - Placement confirmation: 15ms crisp pulse
 *  - Speed capsule switch: 10ms light tick
 *  - Milestone / Scenario victory: [18, 35, 22] celebratory tactile cadence
 *  - UI tap: 8ms subtle tap
 *
 * Calls Capacitor Haptics plugin if available in native shell, otherwise falls back
 * cleanly to `navigator.vibrate` inside `try/catch` (silent no-op on unsupported desktops).
 */

export const HAPTIC_PATTERNS = Object.freeze({
  tap: 8,
  speedSwitch: 10,
  place: 15,
  victory: Object.freeze([18, 35, 22]),
});

export class HapticsEngine {
  constructor({ enabled = true } = {}) {
    this.enabled = Boolean(enabled);
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    return this.enabled;
  }

  isEnabled() {
    return this.enabled;
  }

  trigger(patternOrMs) {
    if (!this.enabled) return false;
    try {
      const capHaptics =
        typeof globalThis !== 'undefined'
          ? globalThis.window?.Capacitor?.Plugins?.Haptics || globalThis.Capacitor?.Plugins?.Haptics
          : null;
      if (capHaptics) {
        if (Array.isArray(patternOrMs)) {
          if (typeof capHaptics.notification === 'function') {
            capHaptics.notification({ type: 'SUCCESS' })?.catch?.(() => {});
            return true;
          }
          if (typeof capHaptics.vibrate === 'function') {
            capHaptics.vibrate({ duration: patternOrMs[0] || 18 })?.catch?.(() => {});
            return true;
          }
        } else if (typeof capHaptics.vibrate === 'function') {
          const duration = Math.max(1, Number(patternOrMs) || 10);
          capHaptics.vibrate({ duration })?.catch?.(() => {});
          return true;
        }
      }

      const nav = typeof navigator !== 'undefined' ? navigator : globalThis?.navigator;
      if (nav && typeof nav.vibrate === 'function') {
        const arg = Array.isArray(patternOrMs) ? [...patternOrMs] : Math.max(1, Number(patternOrMs) || 10);
        return Boolean(nav.vibrate(arg));
      }
    } catch {
      // Silent no-op when vibration is blocked or unsupported
    }
    return false;
  }

  tap() {
    return this.trigger(HAPTIC_PATTERNS.tap);
  }

  speedSwitch() {
    return this.trigger(HAPTIC_PATTERNS.speedSwitch);
  }

  place() {
    return this.trigger(HAPTIC_PATTERNS.place);
  }

  victory() {
    return this.trigger(HAPTIC_PATTERNS.victory);
  }
}

export const haptics = new HapticsEngine({ enabled: true });
