/**
 * Khidmah Milestones — 18-Item Halal Achievements Engine for Dawah v2.7.0.
 *
 * Strict Anti-Cheese Gating:
 *  - NEVER evaluates or unlocks in Scenario 0 (Interactive Tutorial).
 *  - NEVER unlocks in Custom Scenarios or Editor Test-Play runs.
 *  - NEVER unlocks in any session where `simState.devCheatTainted === true`
 *    or temporary dev unlock / no-limit flags are active.
 *  - Campaign achievements evaluate ONLY in real Campaign Scenarios (s1..s13),
 *    and Endless achievements ONLY in Endless Khidmah ('endless').
 *  - Strictly ZERO Tasweer: geometric 8-pointed star, dome, crescent, shield,
 *    and octagon arabesque SVG emblems only.
 */

import { isRamadan } from './calendar.js';
import { isPrayerSpaceId } from './config.js';
import {
  CAMPAIGN_SCENARIO_IDS,
  TUTORIAL_SCENARIO_ID,
  TUTORIAL_SCENARIO_IDS,
  isDevUnlockActive,
  isNoLimitActive,
} from './scenarios.js';

export const ACHIEVEMENT_BADGE_SVGS = Object.freeze({
  star8:
    '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><rect x="4" y="4" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="4" y="4" width="12" height="12" transform="rotate(45 10 10)" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="10" cy="10" r="2.2" fill="currentColor"/></svg>',
  dome:
    '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M10 2.5 L15.5 7.5 L15.5 17 L4.5 17 L4.5 7.5 Z" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="8" y="11.5" width="4" height="5.5" fill="currentColor"/></svg>',
  coin:
    '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.7"/><rect x="9" y="5.5" width="2" height="9" fill="currentColor"/></svg>',
  shield:
    '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M10 2 L16.5 4.4 L16.5 10 C16.5 14 13.4 16.8 10 18 C6.6 16.8 3.5 14 3.5 10 L3.5 4.4 Z" fill="none" stroke="currentColor" stroke-width="1.6"/><polygon points="10,6 11.4,8.8 14.4,10 11.4,11.2 10,14 8.6,11.2 5.6,10 8.6,8.8" fill="currentColor"/></svg>',
  crescent:
    '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M13 3C8.5 3 5 6.5 5 10.6C5 14.8 8.5 17.5 13 17.5C9.8 16.5 8.1 13.8 8.1 10.6C8.1 7.3 9.8 4.2 13 3Z" fill="currentColor"/></svg>',
  leaf:
    '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M4 15 C4 8 9 4 16 4 C16 11 12 15 5 15 Z" fill="none" stroke="currentColor" stroke-width="1.6"/><line x1="4.5" y1="15.5" x2="13.5" y2="6.5" stroke="currentColor" stroke-width="1.4"/></svg>',
  seal:
    '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><rect x="3.8" y="3.8" width="12.4" height="12.4" fill="currentColor" opacity="0.22" stroke="currentColor" stroke-width="1.5"/><rect x="3.8" y="3.8" width="12.4" height="12.4" transform="rotate(45 10 10)" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="10" cy="10" r="2.8" fill="currentColor"/></svg>',
});

export const ACHIEVEMENT_DEFS = Object.freeze([
  Object.freeze({ id: 'pure_intention', order: 1, icon: 'star8', scope: 'campaign' }),
  Object.freeze({ id: 'self_sustaining_waqf', order: 2, icon: 'coin', scope: 'campaign' }),
  Object.freeze({ id: 'heart_of_mahalla', order: 3, icon: 'dome', scope: 'campaign' }),
  Object.freeze({ id: 'zero_compromise', order: 4, icon: 'shield', scope: 'campaign' }),
  Object.freeze({ id: 'minimalist_planner', order: 5, icon: 'star8', scope: 'campaign' }),
  Object.freeze({ id: 'green_amanah', order: 6, icon: 'leaf', scope: 'campaign' }),
  Object.freeze({ id: 'bridging_the_divide', order: 7, icon: 'shield', scope: 'campaign' }),
  Object.freeze({ id: 'stormproof_service', order: 8, icon: 'shield', scope: 'campaign' }),
  Object.freeze({ id: 'barakah_of_ramadan', order: 9, icon: 'crescent', scope: 'campaign' }),
  Object.freeze({ id: 'swift_khidmah', order: 10, icon: 'star8', scope: 'campaign' }),
  Object.freeze({ id: 'community_built_barakah', order: 11, icon: 'dome', scope: 'campaign' }),
  Object.freeze({ id: 'faithful_steward', order: 12, icon: 'coin', scope: 'campaign' }),
  Object.freeze({ id: 'master_of_the_delta', order: 13, icon: 'dome', scope: 'progression' }),
  Object.freeze({ id: 'centurion_of_khidmah', order: 14, icon: 'crescent', scope: 'endless' }),
  Object.freeze({ id: 'steadfast_sabr', order: 15, icon: 'seal', scope: 'hard' }),
  Object.freeze({ id: 'calm_in_the_monsoon', order: 16, icon: 'seal', scope: 'hard' }),
  Object.freeze({ id: 'consistency_istiqamah', order: 17, icon: 'seal', scope: 'hard' }),
  Object.freeze({ id: 'crown_of_khidmah', order: 18, icon: 'seal', scope: 'hard' }),
]);

export const VALID_ACHIEVEMENT_IDS = Object.freeze(ACHIEVEMENT_DEFS.map((a) => a.id));
const VALID_ACHIEVEMENT_SET = new Set(VALID_ACHIEVEMENT_IDS);

export function isValidAchievementId(id) {
  return VALID_ACHIEVEMENT_SET.has(id);
}

function hasDistrictOnScene(scene, districtKey) {
  if (!scene?.tiles) return false;
  for (let y = 0; y < scene.height; y++) {
    for (let x = 0; x < scene.width; x++) {
      if (scene.tiles[y]?.[x]?.district === districtKey) return true;
    }
  }
  return false;
}

/**
 * Evaluate which achievements are newly unlocked right now.
 * Returns an array of newly unlocked achievement IDs (empty array if gated out or none newly met).
 */
export function evaluateAchievements({
  scenarioDef,
  scene,
  simState,
  clockState,
  progression,
  isVictory = false,
  endlessContinued = false,
  testingFromEditor = false,
} = {}) {
  if (!scenarioDef || !simState) return [];

  // STRICT ANTI-CHEESE GATING:
  // 1. Never evaluate or unlock in Scenario 0 or Scenario 0.5 (Interactive Tutorials)
  if (
    scenarioDef.id === TUTORIAL_SCENARIO_ID ||
    TUTORIAL_SCENARIO_IDS.includes(scenarioDef.id) ||
    scenarioDef.isTutorial
  ) {
    return [];
  }
  // 2. Never unlock in Custom Scenarios or Editor Test-Play
  if (scenarioDef.isCustom || testingFromEditor) {
    return [];
  }
  // 3. Never unlock in any devCheatTainted session or while dev unlock/no-limit is active
  if (simState.devCheatTainted || isDevUnlockActive() || isNoLimitActive()) {
    return [];
  }

  const alreadyUnlocked = new Set(
    Array.isArray(progression?.achievements) ? progression.achievements : []
  );
  const newlyUnlocked = [];
  const tryUnlock = (id) => {
    if (!VALID_ACHIEVEMENT_SET.has(id)) return;
    if (alreadyUnlocked.has(id)) return;
    alreadyUnlocked.add(id);
    newlyUnlocked.push(id);
  };

  const isRealCampaign = CAMPAIGN_SCENARIO_IDS.includes(scenarioDef.id);
  const isActiveCampaignRun = isRealCampaign && !endlessContinued;
  const isEndlessMode = scenarioDef.id === 'endless' && Boolean(scenarioDef.isEndless);

  const operationalPlayerBuildings = (scene?.structures || []).filter(
    (s) =>
      s.isPlayer &&
      !s.isConstructing &&
      !s.isPaused &&
      (s.constructionDaysLeft ?? s.constructionDaysRemaining ?? 0) <= 0
  );
  const activeIds = new Set(operationalPlayerBuildings.map((b) => b.defId || b.spriteKey));

  // --- Mid-run Campaign Achievements (s1..s13) ---
  if (isActiveCampaignRun) {
    const rates = simState.rates || {};
    const netWaqfSurplus =
      rates.dailyNetWaqf ?? (rates.dailyWaqfIncome || 0) - (rates.dailyUpkeep || 0);
    // 2. Self-Sustaining Waqf (+500/day net Waqf surplus with Ikhlas >= 80%)
    if (netWaqfSurplus >= 500 && (simState.ikhlas || 0) >= 80) {
      tryUnlock('self_sustaining_waqf');
    }

    // 3. Heart of the Mahalla (Active Grand Jame Masjid + Education + Health/Welfare simultaneously)
    const hasGrandMasjid = activeIds.has('grand_masjid');
    const hasEducation = activeIds.has('maktab') || activeIds.has('library_annex');
    const hasHealthWelfare =
      activeIds.has('medical_outpost') ||
      activeIds.has('food_tent') ||
      activeIds.has('water_station') ||
      activeIds.has('relief_depot') ||
      activeIds.has('support_office');
    if (hasGrandMasjid && hasEducation && hasHealthWelfare) {
      tryUnlock('heart_of_mahalla');
    }

    // 7. Bridging the Divide (Raise Trust to 90%+ in a high-skepticism district/scenario)
    const hasSkepticZone =
      scenarioDef.map?.defaultDistrict === 'high_skepticism' ||
      hasDistrictOnScene(scene, 'high_skepticism');
    const skepticTrust = simState.districtTrust?.high_skepticism ?? 0;
    if (
      hasSkepticZone &&
      (skepticTrust >= 90 ||
        (scenarioDef.map?.defaultDistrict === 'high_skepticism' && (simState.cityTrust || 0) >= 90))
    ) {
      tryUnlock('bridging_the_divide');
    }

    // 8. Stormproof Service (Endure severe storm/monsoon start to clear skies without losing Trust)
    if (simState.completedStormWithoutTrustLoss) {
      tryUnlock('stormproof_service');
    }

    // 9. Barakah of Ramadan (Complete a Grand Jame Masjid upgrade or win a campaign scenario during Ramadan)
    if (simState.completedGrandMasjidUpgradeInRamadan) {
      tryUnlock('barakah_of_ramadan');
    }

    // 11. Community-Built Barakah (Complete a masjid upgrade funded 100% via a Community Sadaqah Drive)
    if (simState.completedFullDriveUpgrade) {
      tryUnlock('community_built_barakah');
    }
  }

  // --- Victory Campaign Achievements (s1..s13) ---
  if (isActiveCampaignRun && isVictory) {
    // 1. Pure Intention (Ikhlas) — Win a campaign scenario at >=95% without dropping below 95% (or below starting sincerity)
    if (
      (simState.ikhlas || 0) >= 95 &&
      !simState.droppedBelow95After95 &&
      !simState.droppedBelowStartIkhlas
    ) {
      tryUnlock('pure_intention');
    }

    // 4. Zero Compromise — Win without waqfTreasury ever hitting 0
    if ((simState.minWaqfReached ?? simState.funds ?? 0) > 0 && (simState.funds ?? 0) > 0) {
      tryUnlock('zero_compromise');
    }

    // 5. Minimalist Planner — Win placing 7 or fewer new buildings
    if ((simState.buildingsPlacedCount ?? 0) <= 7) {
      tryUnlock('minimalist_planner');
    }

    // 6. Green Amanah — Win without clearing/demolishing any natural landscape tile
    if (!simState.clearedNatureTile) {
      tryUnlock('green_amanah');
    }

    // 9. Barakah of Ramadan — Win a campaign scenario during Ramadan
    if (isRamadan(clockState)) {
      tryUnlock('barakah_of_ramadan');
    }

    // 10. Swift Khidmah — Win any campaign scenario in under 20 in-game days
    if ((clockState?.totalDaysElapsed ?? 999) < 20) {
      tryUnlock('swift_khidmah');
    }

    // 12. Faithful Steward (Amin) — Win with active prayer spaces and zero days of unpaid Hadiya arrears
    const hasActivePrayerSpace = operationalPlayerBuildings.some((b) =>
      isPrayerSpaceId(b.defId || b.spriteKey)
    );
    if (
      hasActivePrayerSpace &&
      !simState.hadUnpaidHadiyaArrears &&
      (simState.totalUnpaidHadiyaDaysEver || 0) <= 0
    ) {
      tryUnlock('faithful_steward');
    }
  }

  // --- Endless Khidmah Achievement ---
  if (isEndlessMode) {
    // 14. Centurion of Khidmah — Reach Day 100 in Endless Khidmah with both Trust and Ikhlas >= 85%
    const currentDay = Math.floor(clockState?.totalDaysElapsed || 0) + 1;
    if (currentDay >= 100 && (simState.cityTrust || 0) >= 85 && (simState.ikhlas || 0) >= 85) {
      tryUnlock('centurion_of_khidmah');
    }
    if (simState.completedStormWithoutTrustLoss) {
      tryUnlock('stormproof_service');
    }
    if (simState.completedFullDriveUpgrade) {
      tryUnlock('community_built_barakah');
    }
    if (simState.completedGrandMasjidUpgradeInRamadan) {
      tryUnlock('barakah_of_ramadan');
    }
  }

  // --- Campaign Progression & Hard Mode Gold Seal Milestones ---
  const completedSet = new Set(progression?.completedScenarios || []);
  const goldSealSet = new Set(progression?.goldSeals || []);

  // 13. Master of the Delta — Complete all 13 campaign scenarios (through Beacon of Bengal)
  if (CAMPAIGN_SCENARIO_IDS.every((id) => completedSet.has(id))) {
    tryUnlock('master_of_the_delta');
  }

  // 15. Steadfast (Sabr) — First Gold Seal on locked Hard Mode
  if (goldSealSet.size >= 1) {
    tryUnlock('steadfast_sabr');
  }

  // 16. Calm in the Monsoon — Clear Tidal Mangroves (s11) on locked Hard Mode
  if (goldSealSet.has('s11')) {
    tryUnlock('calm_in_the_monsoon');
  }

  // 17. Consistency (Istiqamah) — Gold Seals on 5 different campaign scenarios
  if (goldSealSet.size >= 5) {
    tryUnlock('consistency_istiqamah');
  }

  // 18. Crown of Khidmah — Gold Seals on all 13 campaign scenarios (through Beacon of Bengal)
  if (CAMPAIGN_SCENARIO_IDS.every((id) => goldSealSet.has(id))) {
    tryUnlock('crown_of_khidmah');
  }

  return newlyUnlocked;
}
