/**
 * Procedural Non-Musical Foley SFX & Ambient Rain Engine (Web Audio API)
 * for Islamic Community & Dawah Tycoon v2.2.0.
 *
 * STRICT ZERO-MUSIC INVARIANT:
 *  - ZERO oscillators, ZERO pitched notes, ZERO chords, ZERO scales,
 *    ZERO melodies, ZERO bells/chimes, ZERO instruments, and ZERO fanfares.
 *  - 100% of audio is synthesized in real time from filtered noise AudioBuffers
 *    (white, pink, brown), GainNode envelopes, and BiquadFilterNode shaping.
 *  - Safe no-op in Node.js / headless environments without Web Audio API.
 */

export const FOLEY_SOUNDS = Object.freeze([
  'click',
  'tileSlide',
  'place',
  'complete',
  'paper',
  'water',
  'invalid',
  'demolish',
]);

const RAIN_TARGET_GAIN = 0.16;
const RAIN_FADE_SEC = 0.6;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function getAudioContextCtor() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function createCrossfadedNoiseBuffer(ctx, durationSec, mode) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1024, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  if (mode === 'white') {
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  if (mode === 'pink') {
    // Paul Kellet pink noise filter
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
  } else {
    // Brownian noise (warm low-frequency rumble / rain bed)
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = lastOut * 3.5;
    }
  }

  // Smooth loop-edge crossfade (~64ms) to avoid clicks when looping
  const fadeSamples = Math.min(Math.floor(length * 0.08), Math.floor(sampleRate * 0.064));
  for (let i = 0; i < fadeSamples; i++) {
    const t = i / fadeSamples;
    const endIdx = length - fadeSamples + i;
    const blended = data[endIdx] * (1 - t) + data[i] * t;
    data[i] = blended;
    data[endIdx] = blended;
  }

  // Normalize gently
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const a = Math.abs(data[i]);
    if (a > peak) peak = a;
  }
  if (peak > 0.001) {
    const inv = 0.85 / peak;
    for (let i = 0; i < length; i++) data[i] *= inv;
  }
  return buffer;
}

export class FoleySFXEngine {
  constructor() {
    this.ctx = null;
    this.whiteBuf = null;
    this.pinkBuf = null;
    this.brownBuf = null;

    this.sfxEnabled = true;
    this.sfxVolume = 0.7;
    this.rainEnabled = true;

    this._rainNodes = null;
    this._rainStopTimer = null;
    this._rainDesiredActive = false;
    this._rainState = { active: false, paused: false, onMainMenu: true };

    this._unlockBound = false;
    this._delegationBound = false;
    this._visBound = false;
  }

  configure({ sfxEnabled, sfxVolume, rainAmbientEnabled } = {}) {
    if (sfxEnabled !== undefined) {
      this.sfxEnabled = Boolean(sfxEnabled);
    }
    if (sfxVolume !== undefined && Number.isFinite(Number(sfxVolume))) {
      const v = Number(sfxVolume);
      this.sfxVolume = clamp(v > 1 ? v / 100 : v, 0, 1);
    }
    if (rainAmbientEnabled !== undefined) {
      this.rainEnabled = Boolean(rainAmbientEnabled);
    }
    this._applyRainState();
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = Boolean(enabled);
  }

  setSfxVolume(vol) {
    const v = Number(vol);
    if (!Number.isFinite(v)) return;
    this.sfxVolume = clamp(v > 1 ? v / 100 : v, 0, 1);
    this._applyRainState();
  }

  setRainEnabled(enabled) {
    this.rainEnabled = Boolean(enabled);
    this._applyRainState();
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      this.whiteBuf = createCrossfadedNoiseBuffer(this.ctx, 1.0, 'white');
      this.pinkBuf = createCrossfadedNoiseBuffer(this.ctx, 3.0, 'pink');
      this.brownBuf = createCrossfadedNoiseBuffer(this.ctx, 3.0, 'brown');
      return this.ctx;
    } catch {
      this.ctx = null;
      return null;
    }
  }

  unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }
    this._applyRainState();
    return true;
  }

  attachUnlockListeners() {
    if (this._unlockBound || typeof window === 'undefined') return;
    const onFirstGesture = () => {
      this.unlock();
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('touchstart', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });

    if (!this._visBound && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this._applyRainState();
      });
      this._visBound = true;
    }
    this._unlockBound = true;
  }

  attachUiClickDelegation() {
    if (this._delegationBound || typeof document === 'undefined') return;
    document.addEventListener(
      'pointerdown',
      (e) => {
        this.unlock();
        const hit = e.target?.closest?.('button, .dock-tab, .speed-btn, .building-card');
        if (!hit) return;
        if (hit.getAttribute('data-sfx') === 'none') return;
        if (hit.classList?.contains('is-locked')) {
          this.play('invalid');
          return;
        }
        if (hit.disabled) {
          this.play('invalid');
          return;
        }
        this.play('click');
      },
      { passive: true }
    );
    this._delegationBound = true;
  }

  /**
   * Spawn a short filtered noise burst (strictly non-pitched, zero oscillators).
   */
  _burst(buf, {
    startOffset = 0,
    duration = 0.03,
    filterType = 'bandpass',
    freq = 1200,
    freqEnd = null,
    q = 1.6,
    gain = 0.3,
    attack = 0.002,
    sampleOffset = 0,
  } = {}) {
    const ctx = this.ctx;
    if (!ctx || !buf) return;
    const now = ctx.currentTime + startOffset;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null && freqEnd > 20) {
      filter.frequency.exponentialRampToValueAtTime(freqEnd, now + Math.max(0.01, duration));
    }
    filter.Q.setValueAtTime(q, now);

    const g = ctx.createGain();
    const peak = Math.max(0.0005, gain * this.sfxVolume);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + Math.min(attack, duration * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);

    const maxStart = Math.max(0, buf.duration - duration - 0.02);
    const offset = sampleOffset > 0 ? sampleOffset % maxStart : Math.random() * maxStart;
    src.start(now, offset, duration + 0.02);
    src.stop(now + duration + 0.025);
  }

  play(name) {
    if (!this.sfxEnabled || this.sfxVolume <= 0) return false;
    const ctx = this._ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }

    try {
      switch (name) {
        case 'click':
          // Crisp 18ms mechanical/wooden button click
          this._burst(this.whiteBuf, {
            duration: 0.018,
            filterType: 'bandpass',
            freq: 2200,
            q: 2.2,
            gain: 0.34,
            attack: 0.001,
          });
          this._burst(this.pinkBuf, {
            duration: 0.009,
            filterType: 'lowpass',
            freq: 700,
            q: 1.0,
            gain: 0.24,
            attack: 0.001,
          });
          return true;

        case 'tileSlide':
          // Ultra-soft 10ms dry tick while sliding placement ghost
          this._burst(this.whiteBuf, {
            duration: 0.01,
            filterType: 'bandpass',
            freq: 2600,
            q: 2.4,
            gain: 0.22,
            attack: 0.001,
          });
          return true;

        case 'place':
          // Warm earthy thud + brief wooden mallet tap
          this._burst(this.brownBuf, {
            duration: 0.095,
            filterType: 'lowpass',
            freq: 185,
            freqEnd: 95,
            q: 1.1,
            gain: 0.72,
            attack: 0.004,
          });
          this._burst(this.whiteBuf, {
            startOffset: 0.018,
            duration: 0.032,
            filterType: 'bandpass',
            freq: 950,
            q: 2.8,
            gain: 0.42,
            attack: 0.002,
          });
          return true;

        case 'complete':
          // Clean double wood/stone set knock (90ms apart, non-pitched)
          this._burst(this.pinkBuf, {
            startOffset: 0,
            duration: 0.038,
            filterType: 'bandpass',
            freq: 680,
            q: 3.0,
            gain: 0.48,
            attack: 0.002,
          });
          this._burst(this.whiteBuf, {
            startOffset: 0.09,
            duration: 0.042,
            filterType: 'bandpass',
            freq: 1350,
            q: 3.0,
            gain: 0.44,
            attack: 0.002,
          });
          return true;

        case 'paper':
          // Crisp paper-sheet rustle + soft ink-stamp thud
          this._burst(this.whiteBuf, {
            startOffset: 0,
            duration: 0.11,
            filterType: 'bandpass',
            freq: 3800,
            freqEnd: 2600,
            q: 1.3,
            gain: 0.28,
            attack: 0.018,
          });
          this._burst(this.brownBuf, {
            startOffset: 0.065,
            duration: 0.055,
            filterType: 'lowpass',
            freq: 220,
            freqEnd: 110,
            q: 1.2,
            gain: 0.56,
            attack: 0.003,
          });
          return true;

        case 'water':
          // Brief 120ms filtered water-drop trickle (3 staggered noise droplets + bed)
          this._burst(this.whiteBuf, {
            startOffset: 0,
            duration: 0.028,
            filterType: 'bandpass',
            freq: 1400,
            freqEnd: 1900,
            q: 4.5,
            gain: 0.28,
            attack: 0.002,
          });
          this._burst(this.whiteBuf, {
            startOffset: 0.038,
            duration: 0.03,
            filterType: 'bandpass',
            freq: 2100,
            freqEnd: 2600,
            q: 4.5,
            gain: 0.24,
            attack: 0.002,
          });
          this._burst(this.whiteBuf, {
            startOffset: 0.078,
            duration: 0.026,
            filterType: 'bandpass',
            freq: 1750,
            freqEnd: 2200,
            q: 4.5,
            gain: 0.26,
            attack: 0.002,
          });
          this._burst(this.pinkBuf, {
            startOffset: 0,
            duration: 0.12,
            filterType: 'bandpass',
            freq: 900,
            q: 1.1,
            gain: 0.18,
            attack: 0.01,
          });
          return true;

        case 'invalid':
          // Short muted dull wood knock
          this._burst(this.brownBuf, {
            duration: 0.048,
            filterType: 'lowpass',
            freq: 320,
            freqEnd: 160,
            q: 1.4,
            gain: 0.55,
            attack: 0.002,
          });
          return true;

        case 'demolish':
          // Brief 160ms gravel/brush sweep noise
          this._burst(this.pinkBuf, {
            duration: 0.16,
            filterType: 'bandpass',
            freq: 1600,
            freqEnd: 520,
            q: 1.2,
            gain: 0.42,
            attack: 0.006,
          });
          this._burst(this.brownBuf, {
            duration: 0.14,
            filterType: 'lowpass',
            freq: 240,
            freqEnd: 110,
            q: 0.9,
            gain: 0.45,
            attack: 0.008,
          });
          return true;

        default:
          return false;
      }
    } catch {
      return false;
    }
  }

  syncRainAmbient({ active = false, paused = false, onMainMenu = false } = {}) {
    this._rainState = {
      active: Boolean(active),
      paused: Boolean(paused),
      onMainMenu: Boolean(onMainMenu),
    };
    this._applyRainState();
  }

  _applyRainState() {
    const docHidden = typeof document !== 'undefined' && Boolean(document.hidden);
    const shouldPlay =
      this.rainEnabled &&
      this._rainState.active &&
      !this._rainState.paused &&
      !this._rainState.onMainMenu &&
      !docHidden;

    this._rainDesiredActive = shouldPlay;
    if (!this.ctx) return;

    if (shouldPlay) {
      if (this._rainStopTimer) {
        clearTimeout(this._rainStopTimer);
        this._rainStopTimer = null;
      }
      if (!this._rainNodes) {
        this._startRainNodes();
      }
      const target = RAIN_TARGET_GAIN * Math.max(0.2, this.sfxVolume);
      const now = this.ctx.currentTime;
      try {
        this._rainNodes.gain.gain.cancelScheduledValues(now);
        this._rainNodes.gain.gain.setValueAtTime(
          Math.max(0.0001, this._rainNodes.gain.gain.value),
          now
        );
        this._rainNodes.gain.gain.linearRampToValueAtTime(target, now + RAIN_FADE_SEC);
      } catch {
        // Ignore scheduling edge cases
      }
    } else if (this._rainNodes) {
      const now = this.ctx.currentTime;
      try {
        this._rainNodes.gain.gain.cancelScheduledValues(now);
        this._rainNodes.gain.gain.setValueAtTime(
          Math.max(0.0001, this._rainNodes.gain.gain.value),
          now
        );
        this._rainNodes.gain.gain.linearRampToValueAtTime(0.0001, now + RAIN_FADE_SEC);
      } catch {
        // Ignore
      }
      if (!this._rainStopTimer) {
        this._rainStopTimer = setTimeout(() => {
          this._rainStopTimer = null;
          if (!this._rainDesiredActive) {
            this._stopRainNodes();
          }
        }, Math.round(RAIN_FADE_SEC * 1000) + 60);
      }
    }
  }

  _startRainNodes() {
    const ctx = this.ctx;
    if (!ctx || !this.brownBuf || !this.pinkBuf) return;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.connect(ctx.destination);

    // Low patter bed (~650 Hz)
    const srcLow = ctx.createBufferSource();
    srcLow.buffer = this.brownBuf;
    srcLow.loop = true;
    const fLow = ctx.createBiquadFilter();
    fLow.type = 'bandpass';
    fLow.frequency.setValueAtTime(650, ctx.currentTime);
    fLow.Q.setValueAtTime(0.9, ctx.currentTime);
    const gLow = ctx.createGain();
    gLow.gain.setValueAtTime(0.7, ctx.currentTime);
    srcLow.connect(fLow);
    fLow.connect(gLow);
    gLow.connect(gain);

    // High gentle drizzle (~2400 Hz)
    const srcHigh = ctx.createBufferSource();
    srcHigh.buffer = this.pinkBuf;
    srcHigh.loop = true;
    const fHigh = ctx.createBiquadFilter();
    fHigh.type = 'bandpass';
    fHigh.frequency.setValueAtTime(2400, ctx.currentTime);
    fHigh.Q.setValueAtTime(1.1, ctx.currentTime);
    const gHigh = ctx.createGain();
    gHigh.gain.setValueAtTime(0.45, ctx.currentTime);
    srcHigh.connect(fHigh);
    fHigh.connect(gHigh);
    gHigh.connect(gain);

    srcLow.start();
    srcHigh.start();

    this._rainNodes = { srcLow, srcHigh, gain };
  }

  _stopRainNodes() {
    if (!this._rainNodes) return;
    try {
      this._rainNodes.srcLow.stop();
      this._rainNodes.srcHigh.stop();
      this._rainNodes.gain.disconnect();
    } catch {
      // Already stopped
    }
    this._rainNodes = null;
  }
}

export const sfx = new FoleySFXEngine();
