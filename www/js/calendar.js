/**
 * Precision calendar clock & strict zero-doubt 4-frame sprite state machine
 * for Islamic Community & Dawah Tycoon v2.0.0.
 *
 * Clock Timing:
 *  - 0x (Paused): Clock frozen; pan/zoom/inspect remain active.
 *  - 1x (Normal): Morning = 20.0s, Night = 20.0s (40.0s per full day).
 *  - 2x (Double): Morning = 10.0s, Night = 10.0s (20.0s per full day).
 *  - 4x (Quad):   Morning = 5.0s, Night = 5.0s (10.0s per full day).
 *
 * Simplified 12-Month Islamic Calendar:
 *  - 12 Months (Muharram .. Dhul Hijjah), 7 Days per month (Saturday .. Jumu'ah).
 *  - Day 7 = Jumu'ah (Friday). Month 9 = Ramadan (all 7 days).
 */

import {
  BUSY_MODES,
  DAY_PHASES,
  DAYS_PER_MONTH,
  DHUL_HIJJAH_MONTH,
  EID_AL_ADHA_DAY,
  EID_AL_FITR_DAY,
  FRAME_INDEX,
  FULL_DAY_DURATION_SEC,
  JUMUAH_DAY,
  MONTH_KEYS,
  MONTHS_PER_YEAR,
  MORNING_DURATION_SEC,
  NIGHT_DURATION_SEC,
  RAMADAN_MONTH,
  SHAWWAL_MONTH,
  SPEED_MULTIPLIERS,
  SPEED_NORMAL,
  SPEED_PAUSED,
  WEEKDAY_KEYS,
} from './config.js';
import { getSpriteBusyMode, getSpriteFrameCount } from './assets.js';

const EPSILON = 1e-9;

export function createClockState(initial = {}) {
  const rawSpeed = initial.speed === 3 ? 4 : initial.speed;
  return {
    year: initial.year ?? 1,
    month: initial.month ?? 1,
    day: initial.day ?? 1,
    phase: initial.phase === DAY_PHASES.NIGHT ? DAY_PHASES.NIGHT : DAY_PHASES.MORNING,
    phaseElapsedSec: initial.phaseElapsedSec ?? 0,
    speed: SPEED_MULTIPLIERS.includes(rawSpeed) ? rawSpeed : SPEED_NORMAL,
    totalHalfDays: initial.totalHalfDays ?? 0,
    totalDaysElapsed: initial.totalDaysElapsed ?? 0,
  };
}

export function isJumuah(clock) {
  return clock?.day === JUMUAH_DAY;
}

export function isRamadan(clock) {
  return clock?.month === RAMADAN_MONTH;
}

export function getEidType(clock) {
  if (!clock) return null;
  if (clock.month === SHAWWAL_MONTH && clock.day === EID_AL_FITR_DAY) {
    return 'eid_al_fitr';
  }
  if (clock.month === DHUL_HIJJAH_MONTH && (clock.day === EID_AL_ADHA_DAY || clock.day === 10)) {
    return 'eid_al_adha';
  }
  return null;
}

export function isEid(clock) {
  return getEidType(clock) !== null;
}

export function getDaysUntilMonthRollover(clock) {
  const day = Math.max(1, Math.min(DAYS_PER_MONTH, Math.trunc(Number(clock?.day) || 1)));
  return DAYS_PER_MONTH + 1 - day;
}

export function getDaysUntilJumuah(clock) {
  const day = Math.max(1, Math.min(DAYS_PER_MONTH, Math.trunc(Number(clock?.day) || 1)));
  return (JUMUAH_DAY - day + DAYS_PER_MONTH) % DAYS_PER_MONTH;
}

export function getDaysUntilRamadan(clock) {
  if (isRamadan(clock)) return 0;
  const month = Math.max(1, Math.min(MONTHS_PER_YEAR, Math.trunc(Number(clock?.month) || 1)));
  const day = Math.max(1, Math.min(DAYS_PER_MONTH, Math.trunc(Number(clock?.day) || 1)));
  const monthsAway =
    month < RAMADAN_MONTH
      ? RAMADAN_MONTH - month
      : MONTHS_PER_YEAR - month + RAMADAN_MONTH;
  return monthsAway * DAYS_PER_MONTH - (day - 1);
}

export function isNightPhase(clock) {
  return clock?.phase === DAY_PHASES.NIGHT;
}

export function getMonthKey(clock) {
  const idx = Math.max(0, Math.min(MONTHS_PER_YEAR - 1, (clock?.month || 1) - 1));
  return MONTH_KEYS[idx];
}

export function getWeekdayKey(clock) {
  const idx = Math.max(0, Math.min(DAYS_PER_MONTH - 1, (clock?.day || 1) - 1));
  return WEEKDAY_KEYS[idx];
}

export function getPhaseDurationSec(phase) {
  return phase === DAY_PHASES.NIGHT ? NIGHT_DURATION_SEC : MORNING_DURATION_SEC;
}

export function getPhaseProgress(clock) {
  const dur = getPhaseDurationSec(clock?.phase);
  if (dur <= 0) return 0;
  return Math.max(0, Math.min(1, (clock?.phaseElapsedSec || 0) / dur));
}

/**
 * Continuous [0, 1) full-day cycle progress synced with the clock:
 *  - [0.0, 0.5): DAY_PHASES.MORNING (Day -> warm sunset -> deep dusk; Day sprites remain active)
 *  - [0.5, 1.0): DAY_PHASES.NIGHT   (Night -> pale dawn -> Day; Night/lit-window frames active)
 */
export function getDayCycleProgress(clock) {
  const p = getPhaseProgress(clock);
  if (isNightPhase(clock)) {
    return Math.max(0.5, Math.min(1, 0.5 + p * 0.5));
  }
  return Math.max(0, Math.min(0.499999, p * 0.5));
}

export class GameClock {
  constructor(initialState = {}) {
    this.state = createClockState(initialState);
  }

  getState() {
    return { ...this.state };
  }

  loadState(saved) {
    this.state = createClockState(saved || {});
    return this.getState();
  }

  getSpeed() {
    return this.state.speed;
  }

  setSpeed(speed) {
    if (!SPEED_MULTIPLIERS.includes(speed)) {
      throw new Error(`Invalid clock speed multiplier: ${speed}`);
    }
    this.state.speed = speed;
    return this.state.speed;
  }

  /**
   * Advance clock by real elapsed seconds.
   * Returns { halfDayTransitions, deltaDays }.
   */
  tick(dtRealSec, { unclamped = false } = {}) {
    if (this.state.speed === SPEED_PAUSED || dtRealSec <= 0) {
      return { halfDayTransitions: [], deltaDays: 0 };
    }

    const dt = unclamped ? dtRealSec : Math.min(0.25, dtRealSec);
    const simSec = dt * this.state.speed;
    const deltaDays = simSec / FULL_DAY_DURATION_SEC;

    this.state.phaseElapsedSec += simSec;
    this.state.totalDaysElapsed += deltaDays;

    const halfDayTransitions = [];

    while (true) {
      const phaseDuration = getPhaseDurationSec(this.state.phase);
      if (this.state.phaseElapsedSec + EPSILON < phaseDuration) {
        break;
      }

      this.state.phaseElapsedSec = Math.max(0, this.state.phaseElapsedSec - phaseDuration);
      this.state.totalHalfDays += 1;

      if (this.state.phase === DAY_PHASES.MORNING) {
        this.state.phase = DAY_PHASES.NIGHT;
        halfDayTransitions.push({
          type: 'morning_to_night',
          year: this.state.year,
          month: this.state.month,
          day: this.state.day,
          phase: this.state.phase,
          totalHalfDays: this.state.totalHalfDays,
        });
      } else {
        this.state.phase = DAY_PHASES.MORNING;
        this.state.day += 1;
        if (this.state.day > DAYS_PER_MONTH) {
          this.state.day = 1;
          this.state.month += 1;
          if (this.state.month > MONTHS_PER_YEAR) {
            this.state.month = 1;
            this.state.year += 1;
          }
        }
        halfDayTransitions.push({
          type: 'night_to_morning',
          year: this.state.year,
          month: this.state.month,
          day: this.state.day,
          phase: this.state.phase,
          totalHalfDays: this.state.totalHalfDays,
        });
      }
    }

    return { halfDayTransitions, deltaDays };
  }
}

/**
 * Strict Zero-Doubt Frame Selector supporting both:
 *  - 4-frame strips: [0: construction, 1: day, 2: night, 3: busy]
 *  - 2-frame strips: [0: day, 1: night] (nature & landmark pack — never returns 2 or 3)
 */
export function resolveStructureFrameIndex(structure, clock) {
  if (!structure) return FRAME_INDEX.DAY;

  const frames = getSpriteFrameCount(structure.spriteKey);
  if (frames === 2) {
    return isNightPhase(clock) ? 1 : 0;
  }

  if (structure.spriteKey === 'construction_stage') {
    return FRAME_INDEX.CONSTRUCTION;
  }

  const daysLeft = structure.constructionDaysLeft ?? structure.constructionDaysRemaining ?? 0;
  if (daysLeft > 0 || structure.isConstructing || structure.isConstructed === false) {
    return FRAME_INDEX.CONSTRUCTION;
  }

  const night = isNightPhase(clock);
  const dayOrNight = night ? FRAME_INDEX.NIGHT : FRAME_INDEX.DAY;

  if (structure.spriteKey === 'vacant_lot' || structure.isPaused) {
    return dayOrNight;
  }

  const busyMode = getSpriteBusyMode(structure.spriteKey);
  if (busyMode === BUSY_MODES.RAMADAN) {
    return (isRamadan(clock) || isEid(clock)) ? FRAME_INDEX.BUSY : dayOrNight;
  }
  if (busyMode === BUSY_MODES.JUMUAH_RAMADAN) {
    return (isJumuah(clock) || isRamadan(clock) || isEid(clock)) ? FRAME_INDEX.BUSY : dayOrNight;
  }

  // 'never' (strictly Day/Night only)
  return dayOrNight;
}

/**
 * Synchronize scene ambient night flags and all structure frame indices with clock state.
 */
export function syncSceneFrames(scene, clock) {
  if (!scene) return;
  const night = isNightPhase(clock);
  const busyCalendar = isJumuah(clock) || isRamadan(clock) || isEid(clock);

  scene.isNight = night;
  scene.isBusyNight = night && busyCalendar;
  scene.dayPhase = night ? DAY_PHASES.NIGHT : DAY_PHASES.MORNING;
  scene.phaseProgress = getPhaseProgress(clock);
  scene.dayCycleProgress = getDayCycleProgress(clock);
  scene.defaultFrameIndex = night ? FRAME_INDEX.NIGHT : FRAME_INDEX.DAY;

  if (!Array.isArray(scene.structures)) return;
  for (const s of scene.structures) {
    s.frameIndex = resolveStructureFrameIndex(s, clock);
  }
}
