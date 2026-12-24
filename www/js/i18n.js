/**
 * Bilingual localization ('en' / 'bn') and currency formatting engine
 * for Islamic Community & Dawah Tycoon.
 *
 * - 'en': English text + Western numerals + USD ('$', 1:1)
 * - 'bn': Natural Bangla text + Bangla numerals ('০১২৩৪৫৬৭৮৯') + BDT ('৳', 1:100)
 *         with South Asian comma grouping (e.g. 8000 -> ৳৮,০০,০০০).
 */

import {
  CURRENCY_CONFIG,
  DEFAULT_LANGUAGE,
  LANGUAGES,
  STORAGE_KEY_PREFIX,
} from './config.js';

const LANG_STORAGE_KEY = `${STORAGE_KEY_PREFIX}language`;
const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

let currentLanguage = DEFAULT_LANGUAGE;
const listeners = new Set();

export function toBanglaDigits(value) {
  return String(value).replace(/\d/g, (d) => BANGLA_DIGITS[Number(d)]);
}

function groupWestern(intStr) {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function groupSouthAsian(intStr) {
  if (intStr.length <= 3) return intStr;
  const lastThree = intStr.slice(-3);
  const rest = intStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${lastThree}`;
}

export function formatNumber(num, options = {}) {
  const { decimals = 0, showSign = false, lang = currentLanguage } = options;
  const n = Number(num);
  if (!Number.isFinite(n)) return lang === LANGUAGES.BN ? '০' : '0';

  const negative = n < 0;
  const absVal = Math.abs(n);
  const fixed = decimals > 0 ? absVal.toFixed(decimals) : String(Math.round(absVal));
  const [intPart, decPart] = fixed.split('.');

  const grouped = lang === LANGUAGES.BN ? groupSouthAsian(intPart) : groupWestern(intPart);
  let out = decPart !== undefined ? `${grouped}.${decPart}` : grouped;

  if (negative) {
    out = `-${out}`;
  } else if (showSign && absVal > 0) {
    out = `+${out}`;
  }

  return lang === LANGUAGES.BN ? toBanglaDigits(out) : out;
}

export function formatMoney(amount, options = {}) {
  const { decimals = 0, showSign = false, lang = currentLanguage } = options;
  const cfg = CURRENCY_CONFIG[lang] || CURRENCY_CONFIG[DEFAULT_LANGUAGE];
  const n = Number(amount);
  if (!Number.isFinite(n)) return `${cfg.symbol}${lang === LANGUAGES.BN ? '০' : '0'}`;

  // Round base USD amount to nearest integer BEFORE multiplying by 100 for Bangla Taka
  const baseVal = decimals > 0 ? n : Math.round(n);
  const scaled = baseVal * cfg.rate;
  const negative = scaled < 0;
  const absScaled = Math.abs(scaled);
  const numStr = formatNumber(absScaled, { decimals, showSign: false, lang });

  const signPrefix = negative ? '-' : showSign && absScaled > 0 ? '+' : '';
  return `${signPrefix}${cfg.symbol}${numStr}`;
}

export const formatCurrency = formatMoney;

/**
 * Compact numeric formatter for Top HUD daily rates (>= 1,000 -> 1.2k in EN, ১.২হা / ১.২লা in BN).
 */
export function formatCompactNumber(num, options = {}) {
  const { decimals = 0, showSign = false, lang = currentLanguage } = options;
  const n = Number(num);
  if (!Number.isFinite(n)) return lang === LANGUAGES.BN ? '০' : '0';

  const absVal = Math.abs(n);
  if (absVal < 1000) {
    return formatNumber(n, { decimals, showSign, lang });
  }

  const signPrefix = n < 0 ? '-' : showSign && absVal > 0 ? '+' : '';
  if (lang === LANGUAGES.BN) {
    if (absVal >= 100000) {
      const lakh = (absVal / 100000).toFixed(1).replace(/\.0$/, '');
      return `${signPrefix}${toBanglaDigits(lakh)}লা`;
    }
    const hazar = (absVal / 1000).toFixed(1).replace(/\.0$/, '');
    return `${signPrefix}${toBanglaDigits(hazar)}হা`;
  }

  if (absVal >= 1000000) {
    const mil = (absVal / 1000000).toFixed(1).replace(/\.0$/, '');
    return `${signPrefix}${mil}M`;
  }
  const kVal = (absVal / 1000).toFixed(1).replace(/\.0$/, '');
  return `${signPrefix}${kVal}k`;
}

/**
 * Compact currency formatter for Top HUD daily net rates:
 * e.g. +$12 -> +$12, +$1,200 -> +$1.2k in EN; +12 base (= +৳1,200) -> +৳১.২হা in BN.
 */
export function formatCompactMoney(amount, options = {}) {
  const { decimals = 0, showSign = false, lang = currentLanguage } = options;
  const cfg = CURRENCY_CONFIG[lang] || CURRENCY_CONFIG[DEFAULT_LANGUAGE];
  const n = Number(amount);
  if (!Number.isFinite(n)) return `${cfg.symbol}${lang === LANGUAGES.BN ? '০' : '0'}`;

  const baseVal = decimals > 0 ? n : Math.round(n);
  const scaled = baseVal * cfg.rate;
  const absScaled = Math.abs(scaled);

  if (absScaled < 1000) {
    return formatMoney(amount, { decimals, showSign, lang });
  }

  const signPrefix = scaled < 0 ? '-' : showSign && absScaled > 0 ? '+' : '';
  if (lang === LANGUAGES.BN) {
    if (absScaled >= 100000) {
      const lakh = (absScaled / 100000).toFixed(1).replace(/\.0$/, '');
      return `${signPrefix}${cfg.symbol}${toBanglaDigits(lakh)}লা`;
    }
    const hazar = (absScaled / 1000).toFixed(1).replace(/\.0$/, '');
    return `${signPrefix}${cfg.symbol}${toBanglaDigits(hazar)}হা`;
  }

  if (absScaled >= 1000000) {
    const mil = (absScaled / 1000000).toFixed(1).replace(/\.0$/, '');
    return `${signPrefix}${cfg.symbol}${mil}M`;
  }
  const kVal = (absScaled / 1000).toFixed(1).replace(/\.0$/, '');
  return `${signPrefix}${cfg.symbol}${kVal}k`;
}

export function formatPercent(value, options = {}) {
  const { decimals = 0, lang = currentLanguage } = options;
  const n = Number(value);
  const clamped = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
  return `${formatNumber(clamped, { decimals, lang })}%`;
}

// ---------------------------------------------------------------------------
// Complete English & Bangla Dictionaries (100% key parity)
// ---------------------------------------------------------------------------

const EN = {
  // App & Meta
  'app.title': 'Dawah',
  'app.shortTitle': 'Dawah',
  'app.subtitle': '16-Bit Halal Community & Waqf Strategy',
  'app.versionTag': 'v2.6.0',
  'app.bootBanner': 'Step 1 Foundation — Sprite Atlas & Bilingual Engine Check',
  'app.langToggleLabel': 'EN/$ | বাংলা/৳',
  'app.langShort': 'EN | বাং',
  'app.langCurrent': 'English ($)',

  // Boot / Verification Harness
  'boot.spritesVerified': 'Sprites: {loaded}/{total} Ready',
  'boot.i18nVerified': 'i18n: EN & BN Verified',
  'boot.currencyDemo': 'Sample Funds: {a} • {b} • {c}',
  'boot.frameLabel': 'Preview Frame:',
  'boot.frame.0': '0: Construction',
  'boot.frame.1': '1: Day',
  'boot.frame.2': '2: Night',
  'boot.frame.3': '3: Busy (Jumu\'ah/Ramadan)',
  'boot.footprint.1x1': '1×1',
  'boot.footprint.2x2': '2×2',
  'boot.footprint.3x3': '3×3',
  'boot.group.player': 'Player Structures (20)',
  'boot.group.city': 'City & Lot Strips (6)',

  // Main Menu
  'menu.continue': 'Continue Saved City',
  'menu.campaign': 'Campaign Scenarios',
  'menu.customHub': 'Custom Scenarios & Builder',
  'menu.endless': 'Endless Khidmah',
  'menu.endlessLocked': 'Complete Scenario 13 to unlock Endless Khidmah',
  'menu.guide': 'How to Play / Tutorial',
  'menu.quickRules': 'Quick Rules Reference',
  'menu.credits': 'Credits & Transparency',
  'menu.settings': 'Settings',
  'menu.back': 'Back',
  'menu.close': 'Close',
  'menu.confirm': 'Confirm',
  'menu.cancel': 'Cancel',

  // Pause & Save Dialogs
  'pause.title': 'Simulation Paused',
  'pause.resume': 'Resume',
  'pause.saveNow': 'Save Progress Now',
  'pause.savedToast': 'Progress saved locally.',
  'pause.restart': 'Restart Scenario',
  'pause.restartConfirm': 'Restart this scenario from Day 1? Unsaved changes will be lost.',
  'pause.resetAll': 'Reset All Save Data',
  'pause.resetConfirm': 'Erase all saved progress and scenario unlocks? This cannot be undone.',
  'pause.resetDone': 'All save data has been cleared.',
  'pause.quitMenu': 'Quit to Main Menu',

  // Settings, Difficulty & Control Modes
  'settings.title': 'Game Settings',
  'settings.language': 'Language & Currency',
  'settings.languageEn': 'English ($ USD)',
  'settings.languageBn': 'বাংলা (৳ BDT)',
  'settings.difficulty': 'Difficulty Mode',
  'settings.difficulty.guided': 'Guided Mode',
  'settings.difficulty.guidedDesc': 'Shows Community Pulse advisor tips and pre-placement warnings.',
  'settings.difficulty.classic': 'Classic Mode',
  'settings.difficulty.classicDesc': 'Pure observation — zero advisor hints and zero placement warnings.',
  'settings.resolution': 'Graphics Resolution',
  'settings.resolution.hd': 'Crisp HD Pixel (2×)',
  'settings.resolution.retro': 'Classic Retro (1×)',
  'settings.controls': 'Control Mode',
  'settings.controls.auto': 'Auto (Touch + Mouse)',
  'settings.controls.autoDesc': 'Simultaneous touch gestures and mouse drag/wheel.',
  'settings.controls.touch': 'Touch Controls Only',
  'settings.controls.touchDesc': '1-finger kinetic pan, 2-finger pinch zoom, and tap selection.',
  'settings.controls.mouse': 'Mouse Controls Only',
  'settings.controls.mouseDesc': 'Mouse drag pan, wheel zoom at cursor, and hover tile highlight.',
  'settings.gridLines': 'Show Tile Grid Lines',
  'settings.districtOverlay': 'Show District & Lease Overlay',
  'settings.resetCamera': 'Reset Camera',
  'settings.haptics': 'Haptics',
  'settings.hapticsOn': 'Haptics: On',
  'settings.hapticsOff': 'Haptics: Off',
  'settings.audioWeatherTitle': 'Sound (Non-Musical Foley) & Weather',
  'settings.sfxOn': 'Tactile UI & Building SFX: On',
  'settings.sfxOff': 'Tactile UI & Building SFX: Off',
  'settings.sfxVolume': 'SFX Volume',
  'settings.rainOn': 'Ambient Rain Sound: On',
  'settings.rainOff': 'Ambient Rain Sound: Off',
  'settings.weatherOn': 'Weather Visuals: On',
  'settings.weatherOff': 'Weather Visuals: Off',
  'settings.on': 'On',
  'settings.off': 'Off',

  // Touch Helper Controls
  'controls.zoomIn': 'Zoom +',
  'controls.zoomOut': 'Zoom -',
  'controls.centerCam': 'Center',

  // HUD Metrics
  'hud.popularity': 'Popularity',
  'hud.popularityShort': 'Popularity',
  'hud.funds': 'Funds',
  'hud.unlimited': 'Unlimited',
  'hud.micro.xp': 'Popularity',
  'hud.micro.funds': 'Funds',
  'hud.micro.local': 'Local',
  'hud.micro.new': 'New',
  'hud.micro.trust': 'Trust',
  'hud.micro.ikhlas': 'Ikhlas',
  'hud.oldMuslims': 'Old Muslims',
  'hud.oldMuslimsSub': 'Practicing Local Muslims',
  'hud.newMuslims': 'New Muslims',
  'hud.newMuslimsSub': 'Reverts',
  'hud.trust': 'Community Trust',
  'hud.ikhlas': 'Sincerity (Ikhlas)',
  'hud.dailyNet': 'Daily Net',
  'hud.dailyWaqf': 'Waqf Income',
  'hud.dailyUpkeep': 'Daily Upkeep',
  'hud.dailySadaqah': 'Sadaqah',
  'hud.netPerDay': '{net}/d',
  'hud.speedPaused': 'Paused (0×)',
  'hud.speed1x': 'Normal (1×)',
  'hud.speed2x': 'Fast (2×)',
  'hud.speed4x': 'Quad (4×)',
  'hud.speedShort1x': '1×',
  'hud.speedShort2x': '2×',
  'hud.speedShort4x': '4×',
  'hud.ikhlasUnlockBanner': '100% Ikhlas Achieved! Grand Jame Masjid unlocked at 75% off ({cost}).',
  'hud.bankBtn': 'Islami Bank',
  'hud.leaseBtn': 'Lease',
  'hud.advisorBtn': 'Pulse',
  'hud.pauseBtn': 'Menu',
  'hud.buildBtn': 'Build',
  'hud.closeBuildBtn': 'Close',

  // Calendar & Time
  'time.morning': 'Morning',
  'time.night': 'Night',
  'time.year': 'Year {year}',
  'time.dayOfMonth': 'Day {day}',
  'time.jumuahBadge': 'Jumu\'ah Mubarak',
  'time.ramadanBadge': 'Ramadan Mubarak',
  'month.muharram': 'Muharram',
  'month.safar': 'Safar',
  'month.rabi_al_awwal': 'Rabi\' al-Awwal',
  'month.rabi_al_thani': 'Rabi\' al-Thani',
  'month.jumada_al_awwal': 'Jumada al-Awwal',
  'month.jumada_al_thani': 'Jumada al-Thani',
  'month.rajab': 'Rajab',
  'month.shaban': 'Sha\'ban',
  'month.ramadan': 'Ramadan',
  'month.shawwal': 'Shawwal',
  'month.dhul_qadah': 'Dhul Qi\'dah',
  'month.dhul_hijjah': 'Dhul Hijjah',
  'weekday.saturday': 'Saturday',
  'weekday.sunday': 'Sunday',
  'weekday.monday': 'Monday',
  'weekday.tuesday': 'Tuesday',
  'weekday.wednesday': 'Wednesday',
  'weekday.thursday': 'Thursday',
  'weekday.jumuah': 'Jumu\'ah (Friday)',

  // Building Categories
  'category.masjids': 'Masjids',
  'category.charity': 'Charity',
  'category.dawah': 'Dawah',
  'category.waqf': 'Waqf',
  'category.events': 'Events',

  // Terrain Labels
  'terrain.empty_land': 'Open Buildable Land',
  'terrain.road': 'City Road',
  'terrain.sidewalk': 'Paved Sidewalk',
  'terrain.plaza': 'Stone Plaza',
  'terrain.canal': 'Water Canal',
  'terrain.water': 'Water Canal',
  'terrain.sea': 'Coastal Sea',
  'terrain.city_dev_lot': 'Urban Development Plot',

  // 20 Player Buildings + Upgrades
  'buildings.musalla.name': 'Corner Musalla',
  'buildings.musalla.desc': 'Modest 1×1 prayer room for daily salah and local community gathering.',
  'buildings.musalla.upgrade1.name': 'Clean Wudu Area',
  'buildings.musalla.upgrade1.desc': 'Adds ablution facilities, boosting prayer capacity and Trust.',
  'buildings.musalla.upgrade2.name': 'Evening Halaqah Circle',
  'buildings.musalla.upgrade2.desc': 'Weekly study circle increasing Old Muslim revival and Popularity.',

  'buildings.neighborhood_masjid.name': 'Neighborhood Masjid',
  'buildings.neighborhood_masjid.desc': '2×2 community mosque anchoring Jumu\'ah prayers and family programs.',
  'buildings.neighborhood_masjid.upgrade1.name': 'Sound & Acoustic Care',
  'buildings.neighborhood_masjid.upgrade1.desc': 'Directs sound gently inward, eliminating neighborhood noise friction.',
  'buildings.neighborhood_masjid.upgrade2.name': 'Family & Sisters Wing',
  'buildings.neighborhood_masjid.upgrade2.desc': 'Expands total capacity by 40% and increases daily Sadaqah.',

  'buildings.grand_masjid.name': 'Grand Jame Masjid',
  'buildings.grand_masjid.desc': '3×3 flagship sanctuary. 75% off once Sincerity (Ikhlas) reaches 100%.',
  'buildings.grand_masjid.upgrade1.name': 'Open Courtyard & Library',
  'buildings.grand_masjid.upgrade1.desc': 'Welcomes visitors respectfully, raising Trust and Popularity.',
  'buildings.grand_masjid.upgrade2.name': 'Solar & Rainwater Waqf',
  'buildings.grand_masjid.upgrade2.desc': 'Cuts daily facility upkeep by 35% through clean energy.',

  'buildings.maktab.name': 'Maktab Classroom',
  'buildings.maktab.desc': '1×1 Qur\'an and foundational Islamic literacy classroom for children and youth.',
  'buildings.maktab.upgrade1.name': 'Structured Tajweed Kits',
  'buildings.maktab.upgrade1.desc': 'Improves learning quality and strengthens Old Muslim retention.',
  'buildings.maktab.upgrade2.name': 'Weekend Youth Mentoring',
  'buildings.maktab.upgrade2.desc': 'Boosts district Trust and community Popularity.',

  'buildings.library_annex.name': 'Islamic Library Annex',
  'buildings.library_annex.desc': '1×1 quiet reading room with authentic books; boosts nearby Dawah effectiveness.',
  'buildings.library_annex.upgrade1.name': 'Bilingual Reference Shelf',
  'buildings.library_annex.upgrade1.desc': 'Attracts University readers and raises New Muslim inquiry synergy.',
  'buildings.library_annex.upgrade2.name': 'Quiet Study Alcoves',
  'buildings.library_annex.upgrade2.desc': 'Doubles Exam Week Popularity bonus and adds Trust.',

  'buildings.food_tent.name': 'Charity Food Tent',
  'buildings.food_tent.desc': '1×1 daily hot meal kitchen serving neighbors regardless of district Trust.',
  'buildings.food_tent.upgrade1.name': 'Nutritious Bulk Kitchen',
  'buildings.food_tent.upgrade1.desc': 'Reduces daily supply cost by 25% while serving more meals.',
  'buildings.food_tent.upgrade2.name': 'Dignified Takeaway Packs',
  'buildings.food_tent.upgrade2.desc': 'Increases Trust gain and Popularity in residential areas.',

  'buildings.medical_outpost.name': 'Free Medical Outpost',
  'buildings.medical_outpost.desc': '1×1 basic checkup and medicine clinic easing hardship and building Trust.',
  'buildings.medical_outpost.upgrade1.name': 'Essential Medicine Stock',
  'buildings.medical_outpost.upgrade1.desc': 'Strengthens Heatwave and Monsoon resilience bonuses.',
  'buildings.medical_outpost.upgrade2.name': 'Preventive Health Leaflets',
  'buildings.medical_outpost.upgrade2.desc': 'Boosts district Trust recovery and Ikhlas.',

  'buildings.water_station.name': 'Clean Water Station',
  'buildings.water_station.desc': '1×1 purified drinking water point; essential during Summer Heatwaves.',
  'buildings.water_station.upgrade1.name': 'Dual Filtration Core',
  'buildings.water_station.upgrade1.desc': 'Increases daily Popularity and lowers maintenance.',
  'buildings.water_station.upgrade2.name': 'Chilled Public Tap',
  'buildings.water_station.upgrade2.desc': 'Extra Trust surge during hot weather.',

  'buildings.relief_depot.name': 'Emergency Relief Depot',
  'buildings.relief_depot.desc': '1×1 shelter supplies, blankets, and dry rations for floods and cold snaps.',
  'buildings.relief_depot.upgrade1.name': 'Rapid Dispatch Carts',
  'buildings.relief_depot.upgrade1.desc': 'Extends coverage radius by 1 tile across neighboring blocks.',
  'buildings.relief_depot.upgrade2.name': 'Seasonal Aid Kits',
  'buildings.relief_depot.upgrade2.desc': 'Boosts Monsoon & Winter Trust gains by 40%.',

  'buildings.support_office.name': 'Community Support Office',
  'buildings.support_office.desc': '1×1 confidential Zakah & counseling desk; strongly builds Ikhlas and Trust.',
  'buildings.support_office.upgrade1.name': 'Micro-Grant Coordination',
  'buildings.support_office.upgrade1.desc': 'Helps struggling families toward stability, raising Ikhlas.',
  'buildings.support_office.upgrade2.name': 'Legal & Housing Guidance',
  'buildings.support_office.upgrade2.desc': 'Increases Trust in skeptical and low-income districts.',

  'buildings.dawah_stall.name': 'Street Dawah Stall',
  'buildings.dawah_stall.desc': '1×1 welcoming book table. Needs >= 25% district Trust to avoid resistance.',
  'buildings.dawah_stall.upgrade1.name': 'Warm Hospitality Tea',
  'buildings.dawah_stall.upgrade1.desc': 'Softens conversations, increasing New Muslim conversion rate.',
  'buildings.dawah_stall.upgrade2.name': 'Clear Topic Booklets',
  'buildings.dawah_stall.upgrade2.desc': 'Reduces Trust friction and increases Popularity.',

  'buildings.inquiry_desk.name': 'Islamic Inquiry Desk',
  'buildings.inquiry_desk.desc': '1×1 calm indoor Q&A office suited for campuses and commercial streets.',
  'buildings.inquiry_desk.upgrade1.name': 'Appointment Study Sessions',
  'buildings.inquiry_desk.upgrade1.desc': 'Improves New Muslim conversion quality and Trust.',
  'buildings.inquiry_desk.upgrade2.name': 'Multilingual Pamphlets',
  'buildings.inquiry_desk.upgrade2.desc': 'Boosts effectiveness near University and Commercial hubs.',

  'buildings.new_muslim_hub.name': 'New Muslim Support Hub',
  'buildings.new_muslim_hub.desc': '2×2 mentorship and basics sanctuary. Essential once New Muslims exceed 10.',
  'buildings.new_muslim_hub.upgrade1.name': 'Brotherhood & Sisterhood Circles',
  'buildings.new_muslim_hub.upgrade1.desc': 'Prevents isolation, inspiring Old Muslim Sadaqah and Trust.',
  'buildings.new_muslim_hub.upgrade2.name': 'Foundations Bridge Course',
  'buildings.new_muslim_hub.upgrade2.desc': 'Increases New Muslim capacity and Popularity.',

  'buildings.print_room.name': 'Dawah Print & Media Room',
  'buildings.print_room.desc': '1×1 publication press. Cuts citywide Dawah upkeep 25% and boosts output 35%.',
  'buildings.print_room.upgrade1.name': 'Offset Efficient Press',
  'buildings.print_room.upgrade1.desc': 'Further lowers citywide Dawah upkeep by 10%.',
  'buildings.print_room.upgrade2.name': 'Verified Translation Desk',
  'buildings.print_room.upgrade2.desc': 'Adds +15% Dawah effectiveness and raises Ikhlas.',

  'buildings.mahfil_stage.name': 'Timed Mahfil Stage',
  'buildings.mahfil_stage.desc': '2×2 temporary community gathering (2/4/7 days). Mind speaker volume near homes.',
  'buildings.mahfil_stage.upgrade1.name': 'Directional Acoustic Rig',
  'buildings.mahfil_stage.upgrade1.desc': 'Reduces noise penalty in Quiet Suburbs by half.',
  'buildings.mahfil_stage.upgrade2.name': 'Hospitality Shade Canopy',
  'buildings.mahfil_stage.upgrade2.desc': 'Boosts Popularity and Old Muslim attendance.',

  'buildings.iftar_pavilion.name': 'Timed Iftar Pavilion',
  'buildings.iftar_pavilion.desc': '2×2 community dinner marquee (2/4/7 days). 2.0× bonus during Ramadan.',
  'buildings.iftar_pavilion.upgrade1.name': 'Zero-Waste Serving Line',
  'buildings.iftar_pavilion.upgrade1.desc': 'Cuts daily catering cost by 25% and raises Ikhlas.',
  'buildings.iftar_pavilion.upgrade2.name': 'Neighbor Invitation Cards',
  'buildings.iftar_pavilion.upgrade2.desc': 'Increases non-Muslim neighbor Trust and Popularity.',

  'buildings.workshop_hall.name': 'Timed Workshop Hall',
  'buildings.workshop_hall.desc': '2×2 practical ethics, parenting, and life-skills seminar tent (3/5/7 days).',
  'buildings.workshop_hall.upgrade1.name': 'Interactive Workbook Pack',
  'buildings.workshop_hall.upgrade1.desc': 'Increases Old Muslim growth and Popularity.',
  'buildings.workshop_hall.upgrade2.name': 'Community Q&A Panel',
  'buildings.workshop_hall.upgrade2.desc': 'Builds durable Trust across nearby districts.',

  'buildings.waqf_shop.name': 'Waqf Halal Shop',
  'buildings.waqf_shop.desc': '1×1 endowment storefront on Waqf plots/leases generating steady daily income.',
  'buildings.waqf_shop.upgrade1.name': 'Honest Weights & Pricing',
  'buildings.waqf_shop.upgrade1.desc': 'Raises daily Waqf income 25% and adds Ikhlas.',
  'buildings.waqf_shop.upgrade2.name': 'Neighborhood Essentials Stock',
  'buildings.waqf_shop.upgrade2.desc': 'Stabilizes revenue in Commercial and Residential zones.',

  'buildings.waqf_apartment.name': 'Waqf Rental Residence',
  'buildings.waqf_apartment.desc': '2×2 ethical family housing endowment yielding substantial daily Waqf revenue.',
  'buildings.waqf_apartment.upgrade1.name': 'Fair Rent Charter',
  'buildings.waqf_apartment.upgrade1.desc': 'Generates steady Trust and Ikhlas alongside rent.',
  'buildings.waqf_apartment.upgrade2.name': 'Rooftop Solar Maintenance',
  'buildings.waqf_apartment.upgrade2.desc': 'Reduces upkeep and increases net daily Waqf yield.',

  'buildings.waqf_bakery.name': 'Waqf Community Bakery',
  'buildings.waqf_bakery.desc': '1×1 Waqf bakery earning income and cutting nearby food/iftar upkeep by 40%.',
  'buildings.waqf_bakery.upgrade1.name': 'Dawn Stone Oven',
  'buildings.waqf_bakery.upgrade1.desc': 'Increases daily Waqf profit and Popularity.',
  'buildings.waqf_bakery.upgrade2.name': 'Charity Loaf Allocation',
  'buildings.waqf_bakery.upgrade2.desc': 'Adds daily Trust and strengthens food tent synergy.',

  // Guided Mode "Role & Strategy" Tips for All 20 Player Buildings
  'buildings.musalla.strategy': 'Low-cost daily prayer anchor that can lease marked 1×1 storefronts in tight Commercial Hubs and Old Town lanes. Raises Local Muslim capacity without noise friction.',
  'buildings.neighborhood_masjid.strategy': 'Mid-tier 2×2 community anchor with a 1.5× Jumu\'ah surge. Place near residential blocks; add the Acoustics upgrade if built adjacent to Quiet Suburbs.',
  'buildings.grand_masjid.strategy': 'Flagship 3×3 sanctuary with 2× Jumu\'ah impact. Build Sincerity (Ikhlas) to 100% through quiet charity first to unlock a permanent 75% construction discount!',
  'buildings.maktab.strategy': 'Zero-noise 1×1 classroom ideal for Quiet Suburbs and family blocks. Steadily nurtures Local Muslims, Trust, and Ikhlas on modest upkeep (leasable indoors).',
  'buildings.library_annex.strategy': 'Calm 1×1 reading room that shines in the University Quarter (1.5× curiosity, 2× during Exam Week) and pairs with the Print Room to boost gentle Dawah.',
  'buildings.food_tent.strategy': 'Reliable Khidmah trust-builder that works even in skeptical (< 25% Trust) districts and surges during Monsoon/Winter. Place within 4 tiles of a Waqf Bakery for -40% upkeep.',
  'buildings.medical_outpost.strategy': 'High-trust 1×1 clinic (can lease storefronts) that excels in Low-Income, Highland, and High-Skepticism zones—especially during Summer Heatwaves (2.5× impact).',
  'buildings.water_station.strategy': 'Fast, affordable 1×1 Khidmah starter with minimal upkeep. Builds early Trust before Dawah and surges 2.5× during Summer Heatwaves.',
  'buildings.relief_depot.strategy': 'Wide-radius (5-tile) humanitarian hub built for Monsoon floods, tidal deltas, and Cold Snaps (2.5× surge). Rapidly softens skeptical neighborhoods.',
  'buildings.support_office.strategy': 'Strongest steady Ikhlas builder (+5.5) via confidential Zakah and family counseling. Lease an indoor office to climb smoothly toward 100% Ikhlas.',
  'buildings.dawah_stall.strategy': 'Entry 1×1 outreach table for Commercial Hubs and busy roads. Always raise local District Trust to at least 25% via water/food charity first so neighbors welcome dialogue.',
  'buildings.inquiry_desk.strategy': 'Indoor-leasable Q&A office with zero minimum-trust friction. Ideal for University Quarters and Commercial Hubs; amplified +35% by a Print Room.',
  'buildings.new_muslim_hub.strategy': 'Essential 2×2 mentorship sanctuary once New Muslims exceed 10—without enough support capacity, new revert growth slows dramatically.',
  'buildings.print_room.strategy': 'Force-multiplier 1×1 media press: one active Print Room cuts upkeep by 25% and boosts outreach by 35% across all Dawah Stalls, Inquiry Desks, and Libraries citywide.',
  'buildings.mahfil_stage.strategy': 'High-Popularity temporary gathering (2/4/7 days). Keep away from Quiet Suburbs or select Low speaker volume so evening sound never harms Trust or Ikhlas.',
  'buildings.iftar_pavilion.strategy': 'Warm temporary community dining marquee that doubles output (2.0×) in Ramadan (Month 9) and saves 40% upkeep when placed near a Waqf Bakery.',
  'buildings.workshop_hall.strategy': 'Zero-noise 2×2 skills and ethics seminar tent safe for Quiet Suburbs, Industrial tenements, and Campus edges—great for quick Trust and Local Muslim boosts.',
  'buildings.waqf_shop.strategy': 'Core financial engine! Place on fenced Waqf plots or leasable Commercial Hub storefronts early so steady halal surplus pays for your charity and masjid upkeep.',
  'buildings.waqf_apartment.strategy': 'High-yield 2×2 Waqf endowment on 2×2/3×3 Waqf plots. One upgraded Waqf Residence funds multiple clinics, maktabs, and relief depots sustainably.',
  'buildings.waqf_bakery.strategy': 'Dual-purpose Waqf asset: earns daily halal surplus AND cuts daily supply costs by 40% for every Food Tent and Iftar Pavilion within 4 tiles.',

  // Building Info Modal (`ⓘ` + Tap-to-Inspect)
  'binfo.infoBtnLabel': 'Building Info',
  'binfo.strategyTitle': 'Role & Strategy',
  'binfo.effectsHeading': 'Community Effects & Special Mechanics',
  'binfo.costLabel': 'Build Cost',
  'binfo.durationLabel': 'Build Time',
  'binfo.durationVal': '{days} Days',
  'binfo.dailyWaqfLabel': 'Daily Waqf Surplus',
  'binfo.dailyMaintLabel': 'Daily Maintenance',
  'binfo.footprintLabel': 'Footprint',
  'binfo.leaseOkBadge': 'Storefront Leasable (+{rent}/d)',
  'binfo.waqfPlotOnlyBadge': 'Waqf Plot / Lease Only',
  'binfo.effPop': 'Popularity: +{val}/d',
  'binfo.effTrust': 'Trust: +{val}%/d',
  'binfo.effIkhlas': 'Ikhlas: +{val}',
  'binfo.effOld': 'Local Muslims Cap: {val}',
  'binfo.effNew': 'New Muslims Cap: {val}',
  'binfo.effDawah': 'Active Dawah Outreach',
  'binfo.effMinTrust': 'Needs District Trust >= {val}%',
  'binfo.effRadius': 'Service Radius: {tiles} tiles',
  'binfo.effNoise': 'Sound Radius: {tiles} tiles',
  'binfo.effJumuah': 'Jumu\'ah Boost ({mult}×)',
  'binfo.effRamadan': 'Ramadan Boost ({mult}×)',
  'binfo.effCampus': 'University Quarter Bonus (1.5×)',
  'binfo.effPrintSyn': 'Citywide Dawah: -25% Cost, +35% Output',
  'binfo.effBakerySyn': 'Nearby Food & Iftar: -40% Upkeep',
  'binfo.effTempEvent': 'Timed Event ({opts} days)',
  'binfo.effIkhlas75': '100% Ikhlas → 75% Off ({cost})',
  'binfo.statusConstructing': 'Under Construction ({days} days remaining)',
  'binfo.statusActive': 'Active & Serving Community',
  'binfo.statusPaused': 'Paused (50% upkeep, 0 output)',
  'binfo.statusEvent': 'Active Event ({days} days remaining)',
  'binfo.zoneBonusCampus': 'Zone Bonus: +50% Campus Curiosity',
  'binfo.zoneBonusWeather': 'Active Weather Bonus (2.5×)',
  'binfo.zoneBonusSuburbQuiet': 'Quiet Suburbs: Zero Noise Friction',
  'binfo.zoneWarnSuburbNoise': 'Quiet Suburbs: Mind Speaker Volume',
  'binfo.selectToBuild': 'Select to Build',
  'binfo.readyToBuild': 'Ready to place ({cost})',

  // 6 City / Lot Strips
  'buildings.vacant_lot.name': 'Waqf / Rental Plot',
  'buildings.vacant_lot.desc': 'Designated plot available for Waqf endowments or regular community structures.',
  'buildings.construction_stage.name': 'Site Under Construction',
  'buildings.construction_stage.desc': 'Active 1-day build site preparing foundations.',
  'buildings.city_apartment.name': 'City Apartment Block',
  'buildings.city_apartment.desc': 'Existing residential apartments housing local families and neighbors.',
  'buildings.city_office.name': 'City Office Building',
  'buildings.city_office.desc': 'Existing commercial office; marked units can be leased for indoor services.',
  'buildings.city_shop.name': 'City Storefront',
  'buildings.city_shop.desc': 'Existing street shop; marked units can be leased and restored anytime.',
  'buildings.city_park.name': 'Public Neighborhood Park',
  'buildings.city_park.desc': 'Existing green courtyard offering peaceful open space.',

  // 33 New City & Bangladeshi Landmarks (v2.0.0)
  'buildings.bd_biryani_hotel.name': 'Biryani Hotel',
  'buildings.bd_biryani_hotel.desc': 'Busy neighborhood eatery serving warm local meals.',
  'buildings.bd_botgach_chattar.name': 'Botgach Chattar',
  'buildings.bd_botgach_chattar.desc': 'Shaded banyan plaza where neighbors gather.',
  'buildings.bd_kacha_bazar.name': 'Kacha Bazar',
  'buildings.bd_kacha_bazar.desc': 'Lively 2×2 fresh produce and spice market.',
  'buildings.bd_mudir_dokan.name': 'Mudir Dokan',
  'buildings.bd_mudir_dokan.desc': 'Neighborhood grocery corner; marked units can be leased.',
  'buildings.bd_pharmacy_corner.name': 'Pharmacy Corner',
  'buildings.bd_pharmacy_corner.desc': 'Local medicine dispensary; marked units can be leased.',
  'buildings.bd_pukur_ghat.name': 'Pukur Ghat',
  'buildings.bd_pukur_ghat.desc': '2×2 tranquil community pond with stone steps.',
  'buildings.bd_rickshaw_stand.name': 'Rickshaw Stand',
  'buildings.bd_rickshaw_stand.desc': 'Neighborhood commuter hub with shaded cycle canopies.',
  'buildings.bd_tailor_laundry.name': 'Tailor & Laundry',
  'buildings.bd_tailor_laundry.desc': 'Street garment & pressing shop; marked units can be leased.',
  'buildings.bd_tin_shed_house.name': 'Tin-Shed Residence',
  'buildings.bd_tin_shed_house.desc': 'Modest corrugated-roof family home.',
  'buildings.bd_tong_stall.name': 'Tong Tea Stall',
  'buildings.bd_tong_stall.desc': 'Small roadside tea kiosk welcoming commuters.',
  'buildings.city_bookstore_shop.name': 'City Bookstore',
  'buildings.city_bookstore_shop.desc': 'Neighborhood bookshop; marked units can be leased.',
  'buildings.city_bus_stop.name': 'City Bus Stop',
  'buildings.city_bus_stop.desc': 'Covered transit shelter along busy city streets.',
  'buildings.city_community_center.name': 'Community Center',
  'buildings.city_community_center.desc': '2×2 civic hall hosting local neighborhood gatherings.',
  'buildings.city_dhaka_flat.name': 'Urban Walk-Up Flat',
  'buildings.city_dhaka_flat.desc': 'Multi-story brick apartment block for urban families.',
  'buildings.city_duplex_villa.name': 'Suburban Duplex Villa',
  'buildings.city_duplex_villa.desc': '2×2 quiet family residence with gated courtyard.',
  'buildings.city_electric_substation.name': 'Electric Substation',
  'buildings.city_electric_substation.desc': 'Municipal power transformer yard serving nearby blocks.',
  'buildings.city_flower_garden.name': 'Flower Garden',
  'buildings.city_flower_garden.desc': 'Tidy public garden with seasonal blooms.',
  'buildings.city_house_suburban.name': 'Suburban House',
  'buildings.city_house_suburban.desc': 'Quiet residential home along tree-lined lanes.',
  'buildings.city_office_tall.name': 'High-Rise Office',
  'buildings.city_office_tall.desc': 'Multi-story commercial tower in the business district.',
  'buildings.city_old_town_bari.name': 'Old Town Bari',
  'buildings.city_old_town_bari.desc': 'Historic courtyard home with arched brickwork.',
  'buildings.city_open_maath.name': 'Open Maath Field',
  'buildings.city_open_maath.desc': '2×2 open grassy field for community recreation.',
  'buildings.city_parking_lot.name': 'City Parking Lot',
  'buildings.city_parking_lot.desc': 'Paved municipal lot easing street congestion.',
  'buildings.city_plaza_fountain.name': 'Plaza Fountain',
  'buildings.city_plaza_fountain.desc': 'Stone courtyard centerpiece with tiered water basin.',
  'buildings.city_police_thana.name': 'Neighborhood Thana',
  'buildings.city_police_thana.desc': 'Local civic safety and municipal outpost.',
  'buildings.city_shopping_arcade.name': 'Shopping Arcade',
  'buildings.city_shopping_arcade.desc': '2×2 bustling commercial market complex.',
  'buildings.city_student_mess.name': 'Student Hostel Mess',
  'buildings.city_student_mess.desc': 'Shared student residence near the university quarter.',
  'buildings.city_tenement_row.name': 'Tenement Row',
  'buildings.city_tenement_row.desc': 'Dense row housing for working families.',
  'buildings.city_town_hall.name': 'City Town Hall',
  'buildings.city_town_hall.desc': '2×2 municipal administration landmark.',
  'buildings.city_tree_grove.name': 'Shaded Tree Grove',
  'buildings.city_tree_grove.desc': 'Natural green tree cluster cooling the street.',
  'buildings.city_university_hall.name': 'University Hall',
  'buildings.city_university_hall.desc': '2×2 academic campus building.',
  'buildings.city_warehouse_godown.name': 'Warehouse Godown',
  'buildings.city_warehouse_godown.desc': '2×2 commercial storage and supply depot.',
  'buildings.city_waste_depot.name': 'Sanitation Depot',
  'buildings.city_waste_depot.desc': 'Municipal waste collection and street cleaning station.',
  'buildings.city_water_tower.name': 'Municipal Water Tower',
  'buildings.city_water_tower.desc': 'Elevated water reservoir supplying the district.',
  'buildings.city_chattar_clock.name': 'Clock Tower Chattar',
  'buildings.city_chattar_clock.desc': '2×2 iconic civic roundabout clock tower anchoring the town square.',
  'buildings.nat_mountain_peak.name': 'Mountain Peak',
  'buildings.nat_mountain_peak.desc': '3×3 misty highland peak framing the outer horizon.',
  'buildings.nat_hill_green.name': 'Green Hill',
  'buildings.nat_hill_green.desc': '2×2 lush rolling hill adding serene Bengal landscape depth.',
  'buildings.nat_tea_garden.name': 'Tea Garden',
  'buildings.nat_tea_garden.desc': '2×2 terraced highland tea plantation rows.',
  'buildings.nat_waterfall_cliff.name': 'Waterfall Cliff',
  'buildings.nat_waterfall_cliff.desc': '2×2 rocky escarpment cascading into a misty pool.',
  'buildings.nat_paddy_field.name': 'Paddy Field',
  'buildings.nat_paddy_field.desc': '2×2 golden-green irrigated rice field plot.',
  'buildings.nat_rock_outcrop.name': 'Rock Outcrop',
  'buildings.nat_rock_outcrop.desc': 'Natural mossy highland boulder cluster.',
  'buildings.nat_beach_palm.name': 'Coastal Palm',
  'buildings.nat_beach_palm.desc': 'Swaying coastal coconut palms lining sandy shores.',
  'buildings.nat_lighthouse_pier.name': 'Lighthouse Pier',
  'buildings.nat_lighthouse_pier.desc': '2×2 harbor beacon and wooden jetty guiding evening waters.',
  'buildings.nat_mangrove_cluster.name': 'Mangrove Cluster',
  'buildings.nat_mangrove_cluster.desc': '2×2 tidal mangrove thicket sheltering the estuary.',
  'buildings.nat_river_ghat_boat.name': 'River Ghat Boat',
  'buildings.nat_river_ghat_boat.desc': 'Quiet moored wooden country boat by the riverside steps.',
  'buildings.nat_bamboo_grove.name': 'Bamboo Grove',
  'buildings.nat_bamboo_grove.desc': 'Tall shady village bamboo cluster swaying in the breeze.',

  // Temporary Event Modal
  'eventModal.title': 'Schedule Temporary Gathering',
  'eventModal.setupNote': 'Includes setup time, then active for selected days before auto pack-down.',
  'eventModal.setupNoteDays': 'Includes {days}-day setup, then active for selected days before auto pack-down.',
  'eventModal.duration': 'Active Duration',
  'eventModal.daysOption': '{days} Days',
  'eventModal.speakerVolume': 'Speaker Volume',
  'eventModal.vol.low': 'Low (Quiet Neighborhood Safe)',
  'eventModal.vol.balanced': 'Balanced (Standard Reach)',
  'eventModal.vol.loud': 'Loud (Wide Reach — Careful Near Suburbs)',
  'eventModal.totalCost': 'Total Event Cost: {cost}',
  'eventModal.startBuild': 'Confirm & Erect Tent',

  // Placement & Inspection UI
  'place.mode.openLand': 'Open Land',
  'place.mode.rentPlot': 'Waqf / Rent Plot',
  'place.mode.leaseStorefront': 'Lease City Storefront',
  'place.rotate': 'Rotate',
  'place.confirm': 'Build',
  'place.confirmWithCost': 'Confirm ({cost})',
  'place.cancel': 'Cancel',
  'place.costBreakdown': 'Build: {build} | Daily Upkeep: {upkeep}/day',
  'place.leaseBreakdown': 'Lease Deposit: {build} | Daily Rent+Upkeep: {upkeep}/day',
  'place.coverageRadius': 'Service Radius: {tiles} tiles',
  'place.noiseRadius': 'Sound Radius: {tiles} tiles',
  'place.err.blocked': 'Cannot build on roads, canals, or occupied tiles.',
  'place.err.needsWaqfPlot': 'Waqf assets require designated Waqf/Rental plots (or leasable 1×1 shops).',
  'place.err.cannotLease2x2': 'Only 1×1 indoor-compatible buildings can lease city storefronts.',
  'place.err.insufficientFunds': 'Insufficient funds ({need} required).',
  'place.err.locked': 'Unlock at {xp} Popularity.',

  'inspect.title': 'Facility Details',
  'inspect.status.constructing': 'Under Construction: {days} days left',
  'inspect.status.active': 'Active',
  'inspect.status.paused': 'Paused (50% upkeep, 0 output)',
  'inspect.status.eventCountdown': 'Event Active ({days}d left)',
  'inspect.facing': 'Facing: {dir}',
  'inspect.facing.sw': 'South-West',
  'inspect.facing.se': 'South-East',
  'inspect.pause': 'Pause Operations',
  'inspect.resume': 'Resume Operations',
  'inspect.endLease': 'End Lease (Restore Storefront)',
  'inspect.demolish': 'Demolish Structure',
  'inspect.demolishConfirm': 'Remove {name}? Partial materials will not be refunded.',
  'inspect.upgradePurchased': 'Purchased',
  'inspect.upgradeBuy': 'Upgrade ({cost})',
  'inspect.upgradesTitle': 'Facility Upgrades',

  // 5 District Types
  'district.commercial_hub.name': 'Commercial Hub',
  'district.commercial_hub.desc': 'Busy storefronts and commuters; ideal for Waqf Shops, Inquiry Desks, and Musallas.',
  'district.low_income_residential.name': 'Low-Income Residential',
  'district.low_income_residential.desc': 'Working families needing food, clean water, medical aid, and dignified support.',
  'district.university_quarter.name': 'University Quarter',
  'district.university_quarter.desc': 'Curious students and researchers; high synergy with Library Annex & Inquiry Desk.',
  'district.quiet_suburbs.name': 'Quiet Suburbs',
  'district.quiet_suburbs.desc': 'Peaceful homes sensitive to loud outdoor speakers; thrives on calm service.',
  'district.high_skepticism.name': 'High-Skepticism District',
  'district.high_skepticism.desc': 'Guarded neighborhood; requires consistent charity before formal Dawah succeeds.',

  // 4 Seasonal / City Events
  'season.ramadan.title': 'Blessed Month of Ramadan',
  'season.ramadan.desc': 'Sadaqah rises 1.75×; Iftar Pavilions and Masjids earn 2.0× Popularity & Old Muslim growth.',
  'season.monsoon_winter.title': 'Monsoon Rain & Cold Snap',
  'season.monsoon.title': 'Monsoon Rain',
  'season.cold_snap.title': 'Winter Cold Snap',
  'season.monsoon_winter.desc': 'Relief Depots and Food Tents gain 2.5× Popularity and Trust for 2–3 days.',
  'season.heatwave.title': 'Summer Heatwave',
  'season.heatwave.desc': 'Water Stations and Medical Outposts gain 2.5× Popularity and Trust for 2–3 days.',
  'season.exam_week.title': 'University Exam Week',
  'season.exam_week.desc': 'Library Annexes and Inquiry Desks near campuses gain 2.2× curiosity and Popularity.',

  // Halal Islami Bank (Qard al-Hasan)
  'bank.title': 'Islami Bank — Qard al-Hasan',
  'bank.halalBadge': '100% Halal • 0% Riba • 0% Markup • 0 Late Fees',
  'bank.desc': 'Benevolent interest-free loan to sustain community operations during cashflow shortfalls.',
  'bank.emergencyTitle': 'Treasury Shortfall — Emergency Qard al-Hasan',
  'bank.emergencyDesc': 'Funds fell below zero. Accept an interest-free Qard al-Hasan facility to continue.',
  'bank.principal': 'Principal Amount',
  'bank.totalRepayable': 'Total Repayable (0% Interest)',
  'bank.remainingBalance': 'Remaining Principal',
  'bank.maturityDays': 'Term: {days} In-Game Days Remaining',
  'bank.dailyInstallment': 'Daily Installment: {amount}/day',
  'bank.acceptLoan': 'Accept Qard al-Hasan ({amount})',
  'bank.payInstallment': 'Pay 1 Installment ({amount})',
  'bank.payFull': 'Repay Full Balance ({amount})',
  'bank.noActiveLoan': 'No active Qard al-Hasan balance. Alhamdulillah!',
  'bank.declineInsolvency': 'Decline (End Scenario)',
  'bank.hudBadge': 'Qard: {days}d ({rem})',
  'bank.voluntaryPrompt': 'Select an interest-free Qard al-Hasan facility (repay exact principal over 10 days):',
  'bank.missedZeroFeeNote': 'Missed installments ({count}): 0% late fee added. Repay remaining principal before Day 10.',
  'bank.frozenNote': 'Bank facilities frozen due to default.',
  'bank.loanTakenToast': 'Qard al-Hasan of {amount} credited (0% Riba, 10-day term).',
  'bank.repaidToast': 'Qard al-Hasan repaid in full! Alhamdulillah.',
  'bank.insolvencyAdviceTitle': 'Waqf Financial Sustainability Summary',
  'bank.insolvencyAdviceBody': 'Daily upkeep was {upkeep}/d while Waqf income covered {waqf}/d (shortfall: {gap}/d). Establishing ~{shops} Waqf Shop(s) on Rental Plots or Leasable Storefronts covers upkeep without risking default.',

  // Scenarios & Endless Mode
  'scenario.selectTitle': 'Select Campaign Scenario',
  'scenario.goals': 'Victory Objectives',
  'scenario.start': 'Begin Scenario',
  'scenario.s1.title': 'Scenario 1: The Quiet Mofussil',
  'scenario.s1.brief': 'Serve a peaceful mofussil town centered around its pukur ghat, kacha bazar, and tong corners.',
  'scenario.s2.title': 'Scenario 2: Emerald Terraces',
  'scenario.s2.brief': 'Bring clean water, rural clinics, maktab literacy, and highland Waqf self-reliance to misty tea-garden terraces and waterfall foothills.',
  'scenario.s3.title': 'Scenario 3: Concrete & Commuters',
  'scenario.s3.brief': 'Serve dense downtown high-rises and commuter hubs by leasing storefronts where open land is scarce.',
  'scenario.s4.title': 'Scenario 4: Lanes of Old Town',
  'scenario.s4.brief': 'Navigate tight heritage lanes, kacha bazars, and biryani corners with bakery and meal synergies.',
  'scenario.s5.title': 'Scenario 5: Campus of Questions',
  'scenario.s5.brief': 'Engage curious university students through libraries, inquiry desks, and calm dialogue.',
  'scenario.s6.title': 'Scenario 6: After the Monsoon',
  'scenario.s6.brief': 'Stand beside canal-side tin-shed neighborhoods with clean water, medical aid, and flood relief.',
  'scenario.s7.title': 'Scenario 7: Golden Shoreline',
  'scenario.s7.brief': 'Welcome coastal travelers along palm-lined seafront boulevards and lighthouse piers with ethical Waqf shops while preserving high Ikhlas.',
  'scenario.s8.title': 'Scenario 8: Softening Hearts',
  'scenario.s8.brief': 'Rebuild confidence from 8% Trust through patient humanitarian service before formal Dawah.',
  'scenario.s9.title': 'Scenario 9: The Industrial Shift',
  'scenario.s9.brief': 'Support working families in warehouse and tenement blocks with skills workshops and Waqf housing.',
  'scenario.s10.title': 'Scenario 10: Suburban Quietude',
  'scenario.s10.brief': 'Serve noise-sensitive villa suburbs with zero Riya, quiet maktabs, and 92% Sincerity.',
  'scenario.s11.title': 'Scenario 11: Tidal Mangroves',
  'scenario.s11.brief': 'Unite isolated estuary islands framed by tidal mangroves, river ghats, and paddy pockets with resilient relief khidmah and balanced district Trust.',
  'scenario.s12.title': 'Scenario 12: Stewards of Waqf',
  'scenario.s12.brief': 'Stabilize a strained community network with slim reserves and achieve 100% Waqf self-sufficiency.',
  'scenario.s13.title': 'Scenario 13: Beacon of Bengal — The Complete Amanah',
  'scenario.s13.brief': 'Nurture a thriving deltaic center of learning, Waqf, and khidmah across all five districts, reach 100% Ikhlas, and build the Grand Jame Masjid.',
  'scenario.tutorial_0.title': 'Scenario 0: First Steps of Khidmah',
  'scenario.tutorial_0.brief': 'A cozy 22×22 mofussil town walkthrough: learn camera, water charity, storefront leasing, Waqf income, ethics, and gentle dawah.',
  'scenario.endless.title': 'Endless Khidmah',
  'scenario.endless.brief': 'Open-ended 40×40 living Bangladeshi metropolis uniting all five districts and seasonal cycles.',
  'scenario.completedBadge': 'Completed',
  'scenario.activeBadge': 'Active',
  'scenario.lockedBadge': 'Locked',
  'scenario.unlockPrev': 'Complete Scenario {prev} to unlock',
  'scenario.unlockEndless': 'Complete Scenario 13 to unlock Endless Khidmah',
  'scenario.endlessRuleNote': 'Endless Khidmah unlocks after completing Scenario 13.',
  'scenario.goalsBtn': 'Goals',
  'scenario.goalsModalTitle': 'Scenario Objectives & Progress',
  'scenario.milestonesHeading': 'Victory Milestones',
  'scenario.standardsHeading': 'Maintained Standards',
  'scenario.endlessNoTargets': 'Endless Sandbox Mode: Serve freely, expand Waqf endowments, and sustain Community Trust.',
  'scenario.unlockedToast': 'New facility unlocked: {name}!',

  'goal.popularity': 'Popularity >= {val}',
  'goal.ikhlas': 'Sincerity (Ikhlas) >= {val}%',
  'goal.maintainIkhlas': 'Maintain Sincerity (Ikhlas) >= {val}%',
  'goal.reachIkhlas': 'Reach Sincerity (Ikhlas) {val}%',
  'goal.trust': 'Community Trust >= {val}%',
  'goal.minDistrictTrust': 'All Districts Trust >= {val}%',
  'goal.oldMuslims': 'Old Muslims >= {val}',
  'goal.newMuslims': 'New Muslims >= {val}',
  'goal.buildingCount': 'Active {name}: {cur}/{target}',
  'goal.hostedEvent': 'Host {name}: {cur}/{target}',
  'goal.zeroActiveLoan': 'Zero Unpaid Loan Balance',
  'goal.noBankDefault': 'No Islami Bank Default',
  'goal.waqfSelfSufficient': '100% Waqf Self-Sufficiency (>= {facilities} active facilities)',

  'outcome.victoryTitle': 'Scenario Completed — Alhamdulillah!',
  'outcome.victoryDesc': 'Your sincere service, steady trust, and sustainable stewardship fulfilled all goals.',
  'outcome.tutorialVictoryTitle': 'Tutorial Complete — MashaAllah!',
  'outcome.tutorialVictoryDesc': 'You mastered service, storefront leasing, Waqf sustainability, sincerity (Ikhlas), and gentle dawah. Ready for your first town!',
  'outcome.continueToS1': 'Continue to Scenario 1: The Quiet Mofussil',
  'outcome.keepPlaying': 'Keep Playing (Endless)',
  'outcome.nextScenario': 'Next Scenario',
  'outcome.failTrustTitle': 'Community Trust Collapsed (0%)',
  'outcome.failTrustDesc': 'Disruptions or unaddressed grievances broke community confidence.',
  'outcome.failInsolvencyTitle': 'Financial Insolvency',
  'outcome.failInsolvencyDesc': 'Unpaid Qard al-Hasan matured without sufficient treasury reserves.',
  'outcome.failTimeTitle': 'Time Limit Reached',
  'outcome.failTimeDesc': 'The scenario deadline elapsed before all milestone goals were completed.',

  'settings.advancedTitle': 'Data & Progression',
  'pause.autoSaved': 'Auto-saved at Morning/Night.',

  // Guided-Mode Community Pulse Advisor Messages
  'pulse.title': 'Community Pulse (Guided Advisor)',
  'pulse.classicHidden': 'Classic Mode active: Advisor hints disabled.',
  'pulse.lowTrustDawah': 'District Trust is below 25%. Serve with food, water, or relief before placing a Dawah Stall.',
  'pulse.noiseSuburbs': 'Loud speakers overlap Quiet Suburbs! Lower Mahfil volume or relocate to protect Trust and Ikhlas.',
  'pulse.riyaWarning': 'Careful of Riya: fulfill basic water, food, and musalla needs before building large showcase structures.',
  'pulse.overcrowdedMasjid': 'Prayer spaces are near capacity! Add a Musalla or Masjid so Old Muslim growth does not stall.',
  'pulse.needsNewMuslimHub': 'New Muslims exceed 10! Build a New Muslim Support Hub to nurture reverts without stalling.',
  'pulse.waqfTip': 'Establish Waqf Shops, Bakeries, or Apartments on Rental Plots so daily endowment income covers upkeep.',
  'pulse.ikhlas100': '100% Ikhlas reached! Grand Jame Masjid is permanently discounted by 75% for this scenario.',
  'pulse.ramadanSoon': 'Ramadan (Month 9) begins soon! Prepare an Iftar Pavilion and ensure Masjids are unpaused.',
  'pulse.weatherRelief': 'Severe weather active! Relief Depots, Water Stations, and Medical Outposts yield 2.5× Trust & Popularity.',
  'pulse.lowFunds': 'Treasury is running low. Pause non-essential facilities or visit Islami Bank for 0%-interest Qard al-Hasan.',
  'pulse.printRoomSynergy': 'Tip: A Print & Media Room cuts citywide Dawah upkeep by 25% and boosts Dawah output by 35%.',
  'pulse.bakerySynergy': 'Tip: A Waqf Bakery reduces supply upkeep by 40% for nearby Food Tents and Iftar Pavilions.',

  // Principles / How-to-Play Guide
  'guide.title': 'Core Principles & How to Play',
  'guide.p1Title': '1. Sincerity (Ikhlas) Over Showmanship',
  'guide.p1Body': 'Serve essential neighborhood needs first. Hitting 100% Ikhlas unlocks the Grand Jame Masjid at 75% off.',
  'guide.p2Title': '2. Service Before Speeches',
  'guide.p2Body': 'Skeptical districts (< 25% Trust) resist street Dawah until compassion via Food, Water, Medical, or Relief builds Trust.',
  'guide.p3Title': '3. Three Flexible Placement Modes',
  'guide.p3Body': 'Build on Open Land, claim 1×1/2×2/3×3 Waqf/Rental Plots, or lease marked existing City Storefronts and Offices.',
  'guide.p4Title': '4. 100% Halal Waqf & Qard al-Hasan',
  'guide.p4Body': 'Fund ongoing operations with Waqf income. Emergency Islami Bank loans charge strictly 0% interest and 0 late fees.',

  // Step 2 Badges, Sandbox & Touch Helper Labels
  'badge.lease': 'LEASE',
  'badge.forRent': 'RENT',
  'badge.daysLeft': '🔨 {days}d',
  'popup.constructionDone': 'Construction Complete!',
  'place.buildTime': 'Build Time: {days}d',
  'sandbox.rotateBtn': 'Rotate (↻)',
  'sandbox.gridBtn': 'Grid',
  'sandbox.overlayBtn': 'Districts',
  'sandbox.popupsBtn': 'Popups',
  'sandbox.ghostOff': 'Ghost: Off',
  'sandbox.ghostSize': 'Ghost: {size}',
  'controls.nudgeToggle': 'Pan Pad',
  'popup.pop': '+{val} Pop',
  'popup.trust': '+{val}% Trust',
  'popup.ikhlas100': '100% Ikhlas!',

  // Step 3 Build Dock & Placement Confirmation
  'sandbox.ikhlas100Toggle': '100% Ikhlas',
  'sandbox.advanceDay': '+1 Day',
  'sandbox.removeSelected': 'Remove / End Lease',
  'sandbox.ikhlasDiscountBadge': '75% OFF',
  'sandbox.eventExpiredToast': '{name} packed down; tiles restored.',
  'sandbox.eventBuiltToast': '{name} scheduled ({days}d after 1d setup).',
  'sandbox.waqfIncomeShort': '+{income}/d Waqf',
  'sandbox.tapToPlaceHint': 'Tap any highlighted tile to preview placement.',

  // Step 6 Polished UI
  'menu.continueSub': '{scenario} • {month} Day {day}',
  'menu.endlessProgress': '{done}/13 Scenarios Completed',
  'menu.endlessReady': 'Unlocked — Ready to Play',
  'menu.chooseDifficulty': 'Choose Difficulty Mode',
  'menu.districtsLabel': 'Districts',
  'menu.downloadApk': 'Download Android APK (v2.6.0)',

  'hud.goalsShort': 'Goals {done}/{total}',
  'hud.goalsEndless': 'Endless',
  'hud.ikhlas100Pill': '75% OFF',
  'hud.ratePerDay': '{val}/d',
  'hud.percentPerDay': '{val}%/d',
  'hud.storefrontOk': 'Storefront OK',
  'hud.storefrontShort': 'Storefront OK',
  'hud.buildDaysShort': '⏱ {days}d',
  'hud.ikhlasGrandHint': '100% Ikhlas → 75% OFF',
  'hud.upkeepShort': '-{cost}/d',
  'hud.phaseCountdown': '{time}',

  'place.warn.lowTrustDetail': 'Warning: District Trust is {trust}% (<{min}%) — may face resistance.',
  'place.warn.noiseSuburbs': 'Warning: Loud speakers overlap Quiet Suburbs.',
  'eventModal.revertNote': 'When the event concludes, all occupied tiles automatically revert to empty land or vacant plots.',

  'inspect.districtTrust': '{district} • {trust} Trust',
  'inspect.financials': 'Daily Financials',
  'inspect.upkeepLine': 'Daily Upkeep: {cost}/d',
  'inspect.leaseLine': 'Lease Rent + Upkeep: {cost}/d',
  'inspect.waqfLine': 'Waqf Income: +{income}/d',
  'inspect.synergyBakery': 'Waqf Bakery Synergy (-40% food upkeep)',
  'inspect.synergyPrint': 'Print Room Synergy (-25% upkeep, +35% Dawah)',
  'inspect.statsTitle': 'Community Contribution',
  'inspect.statOldCap': 'Prayer / Old Muslim Cap: {val}',
  'inspect.statNewCap': 'New Muslim Support Cap: {val}',
  'inspect.statPop': 'Popularity: +{val}/d',
  'inspect.statTrust': 'Trust Impact: +{val}%/d',
  'inspect.speakerVolume': 'Speaker Volume',
  'inspect.volShort.low': 'Low',
  'inspect.volShort.balanced': 'Balanced',
  'inspect.volShort.loud': 'Loud',
  'inspect.demolishWithSalvage': 'Demolish (+{salvage} salvage)',
  'inspect.confirmAction': 'Tap Again to Confirm',
  'inspect.leasablePrefix': 'Leasable {name}',
  'inspect.leasableHint': 'Leasable City Storefront — choose a 1×1 indoor structure from the dock.',
  'inspect.vacantLotHint': 'Waqf / Rental Plot — build Waqf assets or community facilities here.',
  'inspect.cityDevLotHint': 'Urban Development Plot — city builders will develop this site over time.',

  'settings.overlaysTitle': 'Map Overlays',
  'settings.saveCampaignTitle': 'Save & Campaign',
  'pulse.empty': 'All districts are calm and steady. Keep expanding Waqf and sincere service.',
  'bank.borrowBtn': 'Borrow Qard al-Hasan ({amount})',
  'guide.modesTitle': '5. Calendar & 4-Frame Cycle',
  'guide.modesBody': 'Buildings construct over 1–10 days, alternate Day/Night, and Masjids/Food/Iftar/Bakery show Busy mode during Jumu\'ah or Ramadan.',

  // v2.1 Orientation Guard & Interactive Tutorial (Scenario 0)
  'orientation.title': 'Please Rotate Your Device to Landscape',
  'orientation.desc': 'This city-builder is designed for wide landscape view.',
  'tutorial.welcomeTitle': 'Welcome — First Steps of Khidmah',
  'tutorial.welcomeDesc': 'New to Dawah? Play our quick 6-step interactive walkthrough on a cozy mofussil town map to learn service, leasing, Waqf, and ethics.',
  'tutorial.welcomeMenu': 'Main Menu',
  'tutorial.skipToS1': 'Skip to Scenario 1',
  'tutorial.startBtn': 'Start Tutorial (Scenario 0)',
  'tutorial.stepCounter': 'Step {step}/{total}',
  'tutorial.skipBtn': 'Skip',
  'tutorial.nextBtn': 'Next →',
  'tutorial.finishBtn': 'Complete',
  'tutorial.s1.title': 'Explore the Town (Camera)',
  'tutorial.s1.body': 'Drag to pan and pinch or scroll to zoom around this mofussil town. Tap Next anytime to continue.',
  'tutorial.s1.pending': 'Try panning & zooming the map.',
  'tutorial.s1.pannedNeedZoom': 'Pan complete! Now pinch or scroll to zoom.',
  'tutorial.s1.zoomedNeedPan': 'Zoom complete! Now drag to pan.',
  'tutorial.s1.done': 'Great! Camera mastered — tap Next.',
  'tutorial.s2.title': 'Service First: Clean Water',
  'tutorial.s2.bodyBuild': 'Tap Build (🔨), open Charity, select Clean Water Station, and place it on the highlighted open land beside the road.',
  'tutorial.s2.bodySpeed': 'Now tap 2× speed to watch its 2-day construction finish and raise Community Trust.',
  'tutorial.s2.bodyDone': 'Clean Water Station is active and raising Community Trust!',
  'tutorial.s2.pendingBuild': 'Place Clean Water Station on the highlighted tile.',
  'tutorial.s2.pendingComplete': 'Waiting for construction to finish (try 2× speed).',
  'tutorial.s2.done': 'Completed! Moving to storefront leasing.',
  'tutorial.s3.title': 'Storefront Leasing (Musalla)',
  'tutorial.s3.body': 'Tap Build (🔨), open Masjids, select Corner Musalla (Storefront OK), and lease the pulsing roadside shop marked LEASE to serve local worshippers.',
  'tutorial.s3.pending': 'Lease a marked storefront or place on open land.',
  'tutorial.s3.done': 'Musalla established!',
  'tutorial.s4.title': 'Waqf Sustainability',
  'tutorial.s4.body': 'Tap Build (🔨), open Waqf, select Waqf Corner Shop, and rent the highlighted fenced Vacant Lot. Steady halal rent offsets daily upkeep.',
  'tutorial.s4.pending': 'Build a Waqf Corner Shop on a fenced vacant lot.',
  'tutorial.s4.done': 'Waqf income is now growing!',
  'tutorial.s5.title': 'Ethics: Trust, Ikhlas & Qard al-Hasan',
  'tutorial.s5.body': 'Quiet welfare before loud events protects Ikhlas from Riya. Reaching 100% Ikhlas unlocks the Grand Jame Masjid at 75% off. Need emergency funds? Islami Bank offers 0%-interest Qard al-Hasan.',
  'tutorial.s5.status': 'Review the highlighted chips, then tap Next.',
  'tutorial.s6.title': 'Gentle Dawah & Completion',
  'tutorial.s6.bodyBuild': 'Tap Build (🔨), open Dawah, select Dawah Book Stall, and place it near the commercial lane now that Trust has grown.',
  'tutorial.s6.bodySpeed': 'Tap 2× speed to finish construction and watch Popularity & interest rise!',
  'tutorial.s6.bodyDone': 'Alhamdulillah! All starter facilities are active.',
  'tutorial.s6.pendingBuild': 'Place a Dawah Book Stall on the highlighted tile.',
  'tutorial.s6.pendingComplete': 'Finishing construction — try 2× speed.',
  'tutorial.s6.done': 'Ready for Scenario 1!',

  // v2.2 Credits & Transparency (Fi Sabilillah — Strictly Anonymous)
  'credits.title': 'Credits & Transparency',
  'credits.s1Title': '1. Purpose & Intention (Fi Sabilillah)',
  'credits.s1Body': 'This game is created strictly for the sake of Allah SWT (Fi Sabilillah) as a clean, ethical community service (khidmah), waqf, and dawah simulation — with zero monetary gain, zero advertisements, zero paid items, zero riba mechanics, zero music, and zero tasweer (depictions of living beings).',
  'credits.s2Title': '2. AI & Procedural Code Generation Disclosure',
  'credits.s2Body': 'Application code, procedural isometric terrain, canal/bridge geometry, dynamic pixel weather and splash ripples, real-time Web Audio API non-musical Foley SFX, and raw building artwork (converted into dual-resolution pixel-art strips via an automated Python Pillow / NumPy / SciPy pipeline) are AI- and code-generated using tools including Google Gemini and Antigravity CLI.',
  'credits.s3Title': '3. Open-Source & Technical Tools Attribution',
  'credits.s3Item1': 'PixiJS v8 — MIT License WebGL 2D GPU renderer with nearest-neighbor pixel batching and chunked terrain baking.',
  'credits.s3Item2': 'Capacitor (@capacitor/core, @capacitor/android, @capacitor/cli) — MIT License runtime & packaging bridge for Android APK builds.',
  'credits.s3Item3': 'Python 3 with Pillow, NumPy & SciPy — Open-source build-time image processing for dual-resolution sprite strips.',
  'credits.s3Item4': 'Progressive Web App Service Worker & Web App Manifest — Offline caching and landscape-first mobile support.',
  'credits.s3Item5': 'System Latin & Bengali font stacks (Noto Sans Bengali / Hind Siliguri fallback) — Clear bilingual typography.',
  'credits.s3Item6': 'HTML5 Canvas 2D & Web Audio API — Open web standards for procedural tile generation and real-time noise-based non-musical Foley SFX.',

  // v2.2 Custom Scenario Hub, 4-Tab Editor & Share I/O
  'hub.title': 'Custom Scenarios & Builder',
  'hub.createNew': '+ Create New Scenario',
  'hub.importBtn': 'Import (.json / Share Code)',
  'hub.savedListTitle': 'My Saved & Imported Scenarios',
  'hub.empty': 'No saved custom scenarios yet. Create one or import a Share Code!',
  'hub.play': 'Play',
  'hub.edit': 'Edit',
  'hub.share': 'Share',
  'hub.duplicate': 'Duplicate',
  'hub.delete': 'Delete',
  'hub.confirmDelete': 'Tap Again to Delete',
  'hub.statsLine': '{size}×{size} • {goals} Goals • {rules} Rules',

  'editor.exit': 'Exit',
  'editor.modePaint': 'Paint',
  'editor.modePan': 'Pan',
  'editor.zonesToggle': 'Zones',
  'editor.undo': '↶ Undo',
  'editor.save': 'Save',
  'editor.export': 'Export',
  'editor.testPlay': '▶ Test Play',
  'editor.returnToEditor': '✎ Return to Scenario Editor',
  'editor.tab.map': 'Map',
  'editor.tab.setup': 'Setup',
  'editor.tab.goals': 'Goals',
  'editor.tab.logic': 'Logic',
  'editor.tpl.blank_meadow': 'Blank Meadow',
  'editor.tpl.crossroads_mofussil': 'Crossroads Mofussil',
  'editor.tpl.canal_ghat_town': 'Canal & Ghat Town',
  'editor.tpl.dense_urban_grid': 'Dense Urban Grid',
  'editor.applyTemplate': 'Generate',
  'editor.templateApplied': 'Base map generated.',
  'editor.terrainBrushes': 'Terrain & Lot Brushes',
  'editor.zoneBrushes': 'District Zone Brushes',
  'editor.brush.empty_land': 'Grass',
  'editor.brush.road': 'Road',
  'editor.brush.water': 'Canal',
  'editor.brush.sea': 'Sea',
  'editor.brush.plaza': 'Plaza',
  'editor.brush.vacant_lot': 'Waqf Lot',
  'editor.brush.city_dev_lot': 'Dev Lot',
  'editor.brush.eraser': 'Eraser',
  'editor.stampPalette': '71-Sprite Stamp Palette',
  'editor.filter.bd': 'BD',
  'editor.filter.city': 'City',
  'editor.filter.civic': 'Civic',
  'editor.filter.nature': 'Nature & Coast',
  'editor.filter.player': 'Player',
  'editor.stampLeasable': 'Leasable',
  'editor.stampBuildDays': 'Build Days:',
  'editor.undoneToast': 'Undid last change.',
  'editor.savedToast': 'Scenario saved locally!',
  'editor.errOverlap': 'Cannot place stamp on road, water, or occupied tile.',
  'editor.titleEn': 'Title (English)',
  'editor.titleBn': 'Title (Bangla)',
  'editor.briefEn': 'Mission Brief (English)',
  'editor.briefBn': 'Mission Brief (Bangla)',
  'editor.startingMonth': 'Starting Hijri Month',
  'editor.unlockMode': 'Building Unlock Mode',
  'editor.unlock.standard': 'Standard Popularity',
  'editor.unlock.starter6': 'Starter 6 Only',
  'editor.unlock.custom': 'Custom Checklist',
  'editor.goal.popularity': 'Popularity >=',
  'editor.goal.trust': 'Community Trust >= %',
  'editor.goal.minDistrictTrust': 'All Districts Trust >= %',
  'editor.goal.oldMuslims': 'Old Muslims >=',
  'editor.goal.newMuslims': 'New Muslims >=',
  'editor.goal.waqfSelfSufficient': 'Waqf Self-Sufficiency',
  'editor.goal.requiredBuildings': 'Required Active Buildings',
  'editor.addBuildingGoal': 'Add Building Goal',
  'editor.std.maintainIkhlas': 'Maintain Ikhlas  (%)',
  'editor.std.timeLimit': 'Time Limit (Days)',
  'editor.timeLimitBadge': '⏱ {days}d left',
  'editor.goalTimeLimit': 'Win within {target} days (Day {cur}/{target})',
  'editor.logicIntro': 'Safe declarative WHEN → THEN rules (up to 12 rules, zero code execution).',
  'editor.ruleLabel': 'Rule',
  'editor.addRule': 'Add Logic Rule',
  'editor.noticeEnPlaceholder': 'Custom popup notice (EN)',
  'editor.noticeBnPlaceholder': 'Custom popup notice (BN)',
  'editor.repeat.once': 'Once',
  'editor.repeat.yearly': 'Yearly',
  'editor.trig.day_eq': 'WHEN On Day ==',
  'editor.trig.trust_gte': 'WHEN Trust >= %',
  'editor.trig.trust_lte': 'WHEN Trust <= %',
  'editor.trig.ikhlas_gte': 'WHEN Ikhlas >= %',
  'editor.trig.ikhlas_lte': 'WHEN Ikhlas <= %',
  'editor.trig.funds_lte': 'WHEN Funds <= $',
  'editor.trig.funds_gte': 'WHEN Funds >= $',
  'editor.trig.old_muslims_gte': 'WHEN Old Muslims >=',
  'editor.trig.new_muslims_gte': 'WHEN New Muslims >=',
  'editor.trig.building_completed': 'WHEN Building Completed',
  'editor.trig.ramadan_start': 'WHEN Month Enters Ramadan',
  'editor.act.show_notice': 'THEN Show Custom Notice',
  'editor.act.set_weather': 'THEN Set Weather Event',
  'editor.act.shift_funds': 'THEN Shift Funds (+/-)',
  'editor.act.shift_trust': 'THEN Shift Trust (+/- %)',
  'editor.act.shift_ikhlas': 'THEN Shift Ikhlas (+/- %)',
  'editor.act.unlock_building': 'THEN Unlock Building',
  'editor.act.spawn_city_construction': 'THEN Spawn City Construction',
  'editor.weather.monsoon': 'Monsoon Rain',
  'editor.weather.cold_snap': 'Cold Snap',
  'editor.weather.heatwave': 'Heatwave',
  'editor.weather.clear': 'Clear Skies',

  'io.importTitle': 'Import Scenario',
  'io.importFileLabel': 'Option 1: Choose .dawah.json / .json File',
  'io.importCodeLabel': 'Option 2: Paste Share Code (DAWAH1:...)',
  'io.validateBtn': 'Validate',
  'io.confirmImport': 'Play',
  'io.playBtn': 'Play',
  'io.stagedFileStatus': 'Selected: {filename} — Click Validate to check.',
  'io.chooseFileFirstErr': 'Please choose a .json or .dawah.json file first.',
  'io.previewSummary': '{title} ({size}×{size} • {goals} Goals) — Validation passed! Click Play to start.',
  'io.importedToast': 'Scenario imported cleanly!',
  'io.exportTitle': 'Export & Share Scenario',
  'io.downloadFile': 'Download .dawah.json',
  'io.shareFile': 'Share File',
  'io.copyCode': 'Copy Share Code',
  'io.copiedToast': 'Share Code Copied!',
  'io.fileSavedToast': 'Scenario file exported!',
  'io.chooseFileBtn': 'Choose .dawah.json File',
  'io.nativeSavedToast': 'Saved {filename} ({dir})!',
  'io.nativeShareBtn': 'Share Saved File',
  'io.shareDialogTitle': 'Share Dawah Scenario',
  'io.importEmptyErr': 'Please choose a .json or .dawah.json file first.',
};

const BN = {
  // App & Meta
  'app.title': 'দাওয়াহ',
  'app.shortTitle': 'দাওয়াহ',
  'app.subtitle': '১৬-বিট হালাল কমিউনিটি ও ওয়াকফ কৌশলগত গেম',
  'app.versionTag': 'v2.6.0',
  'app.bootBanner': 'ধাপ ১ ভিত্তি — স্প্রাইট অ্যাটলাস ও দ্বিভাষিক ইঞ্জিন যাচাই',
  'app.langToggleLabel': 'EN/$ | বাংলা/৳',
  'app.langShort': 'বাং | EN',
  'app.langCurrent': 'বাংলা (৳)',

  // Boot / Verification Harness
  'boot.spritesVerified': 'স্প্রাইট: {loaded}/{total} প্রস্তুত',
  'boot.i18nVerified': 'ভাষা: EN ও BN যাচাইকৃত',
  'boot.currencyDemo': 'নমুনা তহবিল: {a} • {b} • {c}',
  'boot.frameLabel': 'প্রিভিউ ফ্রেম:',
  'boot.frame.0': '০: নির্মাণাধীন',
  'boot.frame.1': '১: দিন',
  'boot.frame.2': '২: রাত',
  'boot.frame.3': '৩: ব্যস্ত (জুমুআ/রমযান)',
  'boot.footprint.1x1': '১×১',
  'boot.footprint.2x2': '২×২',
  'boot.footprint.3x3': '৩×৩',
  'boot.group.player': 'খেলোয়াড়ের স্থাপনা (২০)',
  'boot.group.city': 'নগর ও প্লট স্ট্রিপ (৬)',

  // Main Menu
  'menu.continue': 'আগের শহর চালিয়ে যান',
  'menu.campaign': 'ক্যাম্পেইন সিনারিও',
  'menu.customHub': 'কাস্টম সিনারিও ও নির্মাতা',
  'menu.endless': 'অন্তহীন খিদমত',
  'menu.endlessLocked': 'আনলক করতে সিনারিও ১৩ সম্পন্ন করুন',
  'menu.guide': 'কীভাবে খেলবেন / টিউটোরিয়াল',
  'menu.quickRules': 'দ্রুত নিয়মাবলী',
  'menu.credits': 'কৃতজ্ঞতা ও স্বচ্ছতা',
  'menu.settings': 'সেটিংস',
  'menu.back': 'পিছনে',
  'menu.close': 'বন্ধ করুন',
  'menu.confirm': 'নিশ্চিত করুন',
  'menu.cancel': 'বাতিল',

  // Pause & Save Dialogs
  'pause.title': 'সিমুলেশন বিরতি',
  'pause.resume': 'চালিয়ে যান',
  'pause.saveNow': 'এখনই সংরক্ষণ করুন',
  'pause.savedToast': 'অগ্রগতি লোকাল স্টোরেজে সংরক্ষিত হয়েছে।',
  'pause.restart': 'সিনারিও পুনরায় শুরু',
  'pause.restartConfirm': '১ম দিন থেকে সিনারিওটি আবার শুরু করবেন? অসংরক্ষিত তথ্য মুছে যাবে।',
  'pause.resetAll': 'সব সংরক্ষিত তথ্য মুছুন',
  'pause.resetConfirm': 'সব সেভ ও সিনারিও আনলক মুছে ফেলবেন? এটি আর ফিরিয়ে আনা যাবে না।',
  'pause.resetDone': 'সব সংরক্ষিত তথ্য মুছে ফেলা হয়েছে।',
  'pause.quitMenu': 'মূল মেনুতে ফিরুন',

  // Settings, Difficulty & Control Modes
  'settings.title': 'গেম সেটিংস',
  'settings.language': 'ভাষা ও মুদ্রা',
  'settings.languageEn': 'English ($ USD)',
  'settings.languageBn': 'বাংলা (৳ টাকা)',
  'settings.difficulty': 'কঠিনতার ধরন',
  'settings.difficulty.guided': 'গাইডেড মোড',
  'settings.difficulty.guidedDesc': 'কমিউনিটি পালস পরামর্শ ও স্থাপনার আগে সতর্কবার্তা দেখাবে।',
  'settings.difficulty.classic': 'ক্লাসিক মোড',
  'settings.difficulty.classicDesc': 'সম্পূর্ণ নিজস্ব পর্যবেক্ষণ — কোনো পরামর্শ বা সতর্কবার্তা নেই।',
  'settings.resolution': 'গ্রাফিক্স রেজোলিউশন',
  'settings.resolution.hd': 'ক্রিস্প HD পিক্সেল (২×)',
  'settings.resolution.retro': 'ক্লাসিক রেট্রো (১×)',
  'settings.controls': 'নিয়ন্ত্রণ ব্যবস্থা',
  'settings.controls.auto': 'অটো (টাচ + মাউস)',
  'settings.controls.autoDesc': 'টাচ জেসচার ও মাউস ড্র্যাগ/হুইল একসাথে সক্রিয়।',
  'settings.controls.touch': 'শুধুমাত্র টাচ নিয়ন্ত্রণ',
  'settings.controls.touchDesc': '১-আঙুলে প্যান, ২-আঙুলে পিঞ্চ জুম এবং ট্যাপ করে নির্বাচন।',
  'settings.controls.mouse': 'শুধুমাত্র মাউস নিয়ন্ত্রণ',
  'settings.controls.mouseDesc': 'মাউস ড্র্যাগ প্যান, কার্সারে হুইল জুম ও টাইল হাইলাইট।',
  'settings.gridLines': 'টাইল গ্রিড লাইন দেখান',
  'settings.districtOverlay': 'এলাকা ও লিজ ওভারলে দেখান',
  'settings.resetCamera': 'ক্যামেরা রিসেট',
  'settings.haptics': 'হ্যাপটিক্স',
  'settings.hapticsOn': 'হ্যাপটিক্স: চালু',
  'settings.hapticsOff': 'হ্যাপটিক্স: বন্ধ',
  'settings.audioWeatherTitle': 'শব্দ (সঙ্গীতমুক্ত ফোলি) ও আবহাওয়া',
  'settings.sfxOn': 'UI ও নির্মাণ শব্দ: চালু',
  'settings.sfxOff': 'UI ও নির্মাণ শব্দ: বন্ধ',
  'settings.sfxVolume': 'শব্দের মাত্রা',
  'settings.rainOn': 'বৃষ্টির শব্দ: চালু',
  'settings.rainOff': 'বৃষ্টির শব্দ: বন্ধ',
  'settings.weatherOn': 'আবহাওয়া দৃশ্য: চালু',
  'settings.weatherOff': 'আবহাওয়া দৃশ্য: বন্ধ',
  'settings.on': 'চালু',
  'settings.off': 'বন্ধ',

  // Touch Helper Controls
  'controls.zoomIn': 'জুম +',
  'controls.zoomOut': 'জুম -',
  'controls.centerCam': 'কেন্দ্র',

  // HUD Metrics
  'hud.popularity': 'জনপ্রিয়তা',
  'hud.popularityShort': 'জনপ্রিয়তা',
  'hud.funds': 'তহবিল',
  'hud.unlimited': 'অসীম',
  'hud.micro.xp': 'জনপ্রিয়তা',
  'hud.micro.funds': 'তহবিল',
  'hud.micro.local': 'স্থানীয়',
  'hud.micro.new': 'নওমুসলিম',
  'hud.micro.trust': 'আস্থা',
  'hud.micro.ikhlas': 'ইখলাস',
  'hud.oldMuslims': 'স্থানীয় মুসলিম',
  'hud.oldMuslimsSub': 'আমলদার স্থানীয় মুসলিম',
  'hud.newMuslims': 'নওমুসলিম',
  'hud.newMuslimsSub': 'নতুন মুসলিম',
  'hud.trust': 'সমাজের আস্থা',
  'hud.ikhlas': 'ইখলাস (আন্তরিকতা)',
  'hud.dailyNet': 'দৈনিক নিট',
  'hud.dailyWaqf': 'ওয়াকফ আয়',
  'hud.dailyUpkeep': 'দৈনিক খরচ',
  'hud.dailySadaqah': 'সাদাকাহ',
  'hud.netPerDay': '{net}/দিন',
  'hud.speedPaused': 'বিরতি (০×)',
  'hud.speed1x': 'স্বাভাবিক (১×)',
  'hud.speed2x': 'দ্রুত (২×)',
  'hud.speed4x': 'চারগুণ (৪×)',
  'hud.speedShort1x': '১×',
  'hud.speedShort2x': '২×',
  'hud.speedShort4x': '৪×',
  'hud.ikhlasUnlockBanner': '১০০% ইখলাস অর্জিত! গ্র্যান্ড জামে মসজিদ ৭৫% ছাড়ে ({cost}) আনলক হয়েছে।',
  'hud.bankBtn': 'ইসলামী ব্যাংক',
  'hud.leaseBtn': 'লিজ',
  'hud.advisorBtn': 'পালস',
  'hud.pauseBtn': 'মেনু',
  'hud.buildBtn': 'নির্মাণ',
  'hud.closeBuildBtn': 'বন্ধ',

  // Calendar & Time
  'time.morning': 'সকাল',
  'time.night': 'রাত',
  'time.year': 'বর্ষ {year}',
  'time.dayOfMonth': 'দিন {day}',
  'time.jumuahBadge': 'জুমুআ মোবারক',
  'time.ramadanBadge': 'রমযান মোবারক',
  'month.muharram': 'মহররম',
  'month.safar': 'সফর',
  'month.rabi_al_awwal': 'রবিউল আউয়াল',
  'month.rabi_al_thani': 'রবিউস সানি',
  'month.jumada_al_awwal': 'জুমাদাল উলা',
  'month.jumada_al_thani': 'জুমাদাস সানি',
  'month.rajab': 'রজব',
  'month.shaban': 'শাবান',
  'month.ramadan': 'রমযান',
  'month.shawwal': 'শাওয়াল',
  'month.dhul_qadah': 'জিলকদ',
  'month.dhul_hijjah': 'জিলহজ্জ',
  'weekday.saturday': 'শনিবার',
  'weekday.sunday': 'রবিবার',
  'weekday.monday': 'সোমবার',
  'weekday.tuesday': 'মঙ্গলবার',
  'weekday.wednesday': 'বুধবার',
  'weekday.thursday': 'বৃহস্পতিবার',
  'weekday.jumuah': 'জুমুআ (শুক্রবার)',

  // Building Categories
  'category.masjids': 'মসজিদ',
  'category.charity': 'খিদমত',
  'category.dawah': 'দাওয়াহ',
  'category.waqf': 'ওয়াকফ',
  'category.events': 'ইভেন্ট',

  // Terrain Labels
  'terrain.empty_land': 'উন্মুক্ত নির্মাণযোগ্য জমি',
  'terrain.road': 'শহরের সড়ক',
  'terrain.sidewalk': 'পাকা ফুটপাত',
  'terrain.plaza': 'পাথরের চত্বর',
  'terrain.canal': 'জলখাল',
  'terrain.water': 'জলখাল',
  'terrain.sea': 'উপকূলীয় সাগর',
  'terrain.city_dev_lot': 'নগর উন্নয়ন প্লট',

  // 20 Player Buildings + Upgrades
  'buildings.musalla.name': 'মহল্লা মুসাল্লা',
  'buildings.musalla.desc': 'দৈনিক সালাত ও স্থানীয় মুসল্লিদের জন্য ছোট ১×১ নামাজঘর।',
  'buildings.musalla.upgrade1.name': 'পরিচ্ছন্ন অজুখানা',
  'buildings.musalla.upgrade1.desc': 'অজুর সুব্যবস্থা যোগ করে মুসল্লি ধারণক্ষমতা ও আস্থা বাড়ায়।',
  'buildings.musalla.upgrade2.name': 'সন্ধ্যার তালিম হালকা',
  'buildings.musalla.upgrade2.desc': 'সাপ্তাহিক আলোচনায় স্থানীয় মুসলিমদের আমল ও জনপ্রিয়তা বাড়ে।',

  'buildings.neighborhood_masjid.name': 'পাড়া মসজিদ',
  'buildings.neighborhood_masjid.desc': 'জুমুআ ও পারিবারিক দীনি শিক্ষার কেন্দ্র হিসেবে ২×২ কমিউনিটি মসজিদ।',
  'buildings.neighborhood_masjid.upgrade1.name': 'নম্র অ্যাকুস্টিক ব্যবস্থা',
  'buildings.neighborhood_masjid.upgrade1.desc': 'শব্দ ভেতরের দিকে রেখে প্রতিবেশীদের বিরক্তি শূন্যে নামায়।',
  'buildings.neighborhood_masjid.upgrade2.name': 'পরিবার ও বোনদের কর্নার',
  'buildings.neighborhood_masjid.upgrade2.desc': 'ধারণক্ষমতা ৪০% বাড়ায় এবং দৈনিক সাদাকাহ বৃদ্ধি করে।',

  'buildings.grand_masjid.name': 'গ্র্যান্ড জামে মসজিদ',
  'buildings.grand_masjid.desc': '৩×৩ কেন্দ্রীয় স্থাপনা। ইখলাস ১০০% হলে ৭৫% ছাড়ে নির্মাণযোগ্য।',
  'buildings.grand_masjid.upgrade1.name': 'উন্মুক্ত প্রাঙ্গণ ও পাঠাগার',
  'buildings.grand_masjid.upgrade1.desc': 'আগন্তুকদের সম্মানের সাথে স্বাগত জানিয়ে আস্থা ও জনপ্রিয়তা বাড়ায়।',
  'buildings.grand_masjid.upgrade2.name': 'সৌরবিদ্যুৎ ও বৃষ্টির পানি ওয়াকফ',
  'buildings.grand_masjid.upgrade2.desc': 'পরিবেশবান্ধব ব্যবস্থায় দৈনিক পরিচালনা খরচ ৩৫% কমায়।',

  'buildings.maktab.name': 'মক্তব ও হিফজ শ্রেণিকক্ষ',
  'buildings.maktab.desc': 'শিশু ও কিশোরদের কুরআন ও মৌলিক ইসলামী শিক্ষার ১×১ শ্রেণিকক্ষ।',
  'buildings.maktab.upgrade1.name': 'সহজ তাজবিদ পাঠ্যসামগ্রী',
  'buildings.maktab.upgrade1.desc': 'শেখার মান উন্নত করে ও স্থানীয় মুসলিম ভিত্তি মজবুত করে।',
  'buildings.maktab.upgrade2.name': 'সাপ্তাহিক যুব পরামর্শ',
  'buildings.maktab.upgrade2.desc': 'এলাকার আস্থা ও সামগ্রিক জনপ্রিয়তা বাড়ায়।',

  'buildings.library_annex.name': 'ইসলামী পাঠাগার',
  'buildings.library_annex.desc': 'নিরিবিলি ১×১ পাঠকক্ষ; আশপাশের দাওয়াহ কার্যক্রমের সুফল বাড়ায়।',
  'buildings.library_annex.upgrade1.name': 'দ্বিভাষিক রেফারেন্স শেলফ',
  'buildings.library_annex.upgrade1.desc': 'বিশ্ববিদ্যালয় পাঠকদের টানে এবং নওমুসলিম অনুসন্ধান বাড়ায়।',
  'buildings.library_annex.upgrade2.name': 'নিরিবিলি অধ্যয়ন কোণ',
  'buildings.library_annex.upgrade2.desc': 'পরীক্ষার সপ্তাহে জনপ্রিয়তা দ্বিগুণ করে ও আস্থা বাড়ায়।',

  'buildings.food_tent.name': 'খাদ্য সহায়তা তাঁবু',
  'buildings.food_tent.desc': 'যেকোনো আস্থার স্তরে প্রতিবেশীদের জন্য ১×১ গরম খাবারের দস্তরখান।',
  'buildings.food_tent.upgrade1.name': 'পুষ্টিকর সাশ্রয়ী রান্নাঘর',
  'buildings.food_tent.upgrade1.desc': 'দৈনিক সরবরাহ খরচ ২৫% কমিয়ে বেশি মানুষের সেবা দেয়।',
  'buildings.food_tent.upgrade2.name': 'সম্মানজনক খাবার প্যাকেট',
  'buildings.food_tent.upgrade2.desc': 'আবাসিক এলাকায় আস্থা ও জনপ্রিয়তা আরও দ্রুত বাড়ায়।',

  'buildings.medical_outpost.name': 'বিনামূল্যে চিকিৎসা কেন্দ্র',
  'buildings.medical_outpost.desc': 'প্রাথমিক স্বাস্থ্যপরীক্ষা ও ওষুধের ১×১ সেবা; কষ্ট লাঘব ও আস্থা সৃষ্টি করে।',
  'buildings.medical_outpost.upgrade1.name': 'জরুরি ওষুধের মজুদ',
  'buildings.medical_outpost.upgrade1.desc': 'তাপপ্রবাহ ও বর্ষায় সেবার সুফল আরও শক্তিশালী করে।',
  'buildings.medical_outpost.upgrade2.name': 'স্বাস্থ্য সচেতনতা লিফলেট',
  'buildings.medical_outpost.upgrade2.desc': 'এলাকার আস্থা পুনরুদ্ধার ও ইখলাস বৃদ্ধি করে।',

  'buildings.water_station.name': 'বিশুদ্ধ পানির কেন্দ্র',
  'buildings.water_station.desc': '১×১ বিশুদ্ধ পানীয় জলের বুথ; গ্রীষ্মের তাপপ্রবাহে অত্যন্ত কার্যকর।',
  'buildings.water_station.upgrade1.name': 'দ্বৈত ফিল্টারিং কোর',
  'buildings.water_station.upgrade1.desc': 'দৈনিক জনপ্রিয়তা বাড়ায় এবং রক্ষণাবেক্ষণ খরচ কমায়।',
  'buildings.water_station.upgrade2.name': 'শীতল পানির ট্যাপ',
  'buildings.water_station.upgrade2.desc': 'তীব্র গরমে প্রতিবেশীদের আস্থা দ্রুত বাড়ায়।',

  'buildings.relief_depot.name': 'জরুরি ত্রাণ ডিপো',
  'buildings.relief_depot.desc': 'বৃষ্টি, বন্যা ও শীতের জন্য কম্বল ও শুকনো খাবারের ১×১ ত্রাণকেন্দ্র।',
  'buildings.relief_depot.upgrade1.name': 'দ্রুত বিতরণ ভ্যানগাড়ি',
  'buildings.relief_depot.upgrade1.desc': 'পাশের ব্লকগুলোতে সেবার পরিধি আরও ১ টাইল বাড়ায়।',
  'buildings.relief_depot.upgrade2.name': 'মৌসুমি সহায়তা কিট',
  'buildings.relief_depot.upgrade2.desc': 'বর্ষা ও শীতকালীন দুর্যোগে আস্থা অর্জন ৪০% বাড়ায়।',

  'buildings.support_office.name': 'কমিউনিটি সহায়তা দপ্তর',
  'buildings.support_office.desc': 'গোপনীয় যাকাত ও পরামর্শের ১×১ দপ্তর; ইখলাস ও আস্থা দ্রুত বাড়ায়।',
  'buildings.support_office.upgrade1.name': 'ক্ষুদ্র স্বাবলম্বন অনুদান',
  'buildings.support_office.upgrade1.desc': 'অসহায় পরিবারকে ঘুরে দাঁড়াতে সাহায্য করে ইখলাস বাড়ায়।',
  'buildings.support_office.upgrade2.name': 'আইনি ও আবাসন পরামর্শ',
  'buildings.support_office.upgrade2.desc': 'সন্দিহান ও নিম্নআয়ের এলাকায় দৃঢ় আস্থা তৈরি করে।',

  'buildings.dawah_stall.name': 'রাস্তার দাওয়াহ স্টল',
  'buildings.dawah_stall.desc': 'উন্মুক্ত ১×১ বইয়ের টেবিল। বাধা এড়াতে এলাকার আস্থা >= ২৫% প্রয়োজন।',
  'buildings.dawah_stall.upgrade1.name': 'আন্তরিক চা আপ্যায়ন',
  'buildings.dawah_stall.upgrade1.desc': 'সুন্দর কথোপকথনে নওমুসলিম হওয়ার হার বাড়ায়।',
  'buildings.dawah_stall.upgrade2.name': 'সুস্পষ্ট বিষয়ভিত্তিক পুস্তিকা',
  'buildings.dawah_stall.upgrade2.desc': 'ভুল বোঝাবুঝি কমায় ও জনপ্রিয়তা বাড়ায়।',

  'buildings.inquiry_desk.name': 'ইসলামী জিজ্ঞাসা ডেস্ক',
  'buildings.inquiry_desk.desc': 'ক্যাম্পাস ও বাণিজ্যিক এলাকার উপযোগী শান্ত ১×১ প্রশ্নোত্তর দপ্তর।',
  'buildings.inquiry_desk.upgrade1.name': 'নির্ধারিত স্টাডি সেশন',
  'buildings.inquiry_desk.upgrade1.desc': 'নওমুসলিম রূপান্তরের মান ও এলাকার আস্থা বাড়ায়।',
  'buildings.inquiry_desk.upgrade2.name': 'বহুভাষিক পুস্তিকা সংগ্রহ',
  'buildings.inquiry_desk.upgrade2.desc': 'বিশ্ববিদ্যালয় ও বাণিজ্যিক এলাকায় কার্যকারিতা বাড়ায়।',

  'buildings.new_muslim_hub.name': 'নওমুসলিম সহায়তা কেন্দ্র',
  'buildings.new_muslim_hub.desc': '২×২ ভ্রাতৃত্ব ও দীনি প্রশিক্ষণ কেন্দ্র। নওমুসলিম ১০ ছাড়ালে অপরিহার্য।',
  'buildings.new_muslim_hub.upgrade1.name': 'ভ্রাতৃত্ব ও বোনদের আসর',
  'buildings.new_muslim_hub.upgrade1.desc': 'একাকীত্ব দূর করে, সাদাকাহ ও পারস্পরিক আস্থা বাড়ায়।',
  'buildings.new_muslim_hub.upgrade2.name': 'মৌলিক দীনি সেতুবন্ধন কোর্স',
  'buildings.new_muslim_hub.upgrade2.desc': 'নওমুসলিম ধারণক্ষমতা ও জনপ্রিয়তা বাড়ায়।',

  'buildings.print_room.name': 'দাওয়াহ প্রকাশনা ও মিডিয়া কক্ষ',
  'buildings.print_room.desc': '১×১ ছাপাখানা। পুরো শহরের দাওয়াহ খরচ ২৫% কমায় ও সুফল ৩৫% বাড়ায়।',
  'buildings.print_room.upgrade1.name': 'সাশ্রয়ী অফসেট প্রেস',
  'buildings.print_room.upgrade1.desc': 'পুরো শহরের দাওয়াহ পরিচালনা খরচ আরও ১০% কমায়।',
  'buildings.print_room.upgrade2.name': 'বিশুদ্ধ অনুবাদ সম্পাদনা',
  'buildings.print_room.upgrade2.desc': 'দাওয়াহ কার্যকারিতা আরও +১৫% এবং ইখলাস বাড়ায়।',

  'buildings.mahfil_stage.name': 'অস্থায়ী মাহফিল মঞ্চ',
  'buildings.mahfil_stage.desc': '২×২ সাময়িক ওয়াজ ও আলোচনা মঞ্চ (২/৪/৭ দিন)। বাড়িঘরের পাশে শব্দের মাত্রা খেয়াল রাখুন।',
  'buildings.mahfil_stage.upgrade1.name': 'দিকনিয়ন্ত্রিত সাউন্ড রিগ',
  'buildings.mahfil_stage.upgrade1.desc': 'শান্ত আবাসিক এলাকায় শব্দজনিত আস্থার ক্ষতি অর্ধেক কমায়।',
  'buildings.mahfil_stage.upgrade2.name': 'ছায়াযুক্ত আপ্যায়ন শামিয়ানা',
  'buildings.mahfil_stage.upgrade2.desc': 'জনপ্রিয়তা ও স্থানীয় মুসলিমদের উপস্থিতি বাড়ায়।',

  'buildings.iftar_pavilion.name': 'অস্থায়ী ইফতার প্যান্ডেল',
  'buildings.iftar_pavilion.desc': '২×২ সাময়িক সম্মিলিত ইফতার আয়োজন (২/৪/৭ দিন)। রমযানে ২.০× বোনাস।',
  'buildings.iftar_pavilion.upgrade1.name': 'অপচয়মুক্ত পরিবেশন সারি',
  'buildings.iftar_pavilion.upgrade1.desc': 'দৈনিক আপ্যায়ন খরচ ২৫% কমায় এবং ইখলাস বাড়ায়।',
  'buildings.iftar_pavilion.upgrade2.name': 'প্রতিবেশী দাওয়াত কার্ড',
  'buildings.iftar_pavilion.upgrade2.desc': 'অমুসলিম প্রতিবেশীদের আস্থা ও জনপ্রিয়তা বাড়ায়।',

  'buildings.workshop_hall.name': 'অস্থায়ী কর্মশালা হল',
  'buildings.workshop_hall.desc': '২×২ নৈতিকতা, অভিভাবকত্ব ও দক্ষতা প্রশিক্ষণ তাঁবু (৩/৫/৭ দিন)।',
  'buildings.workshop_hall.upgrade1.name': 'অনুশীলন ওয়ার্কবুক প্যাক',
  'buildings.workshop_hall.upgrade1.desc': 'স্থানীয় মুসলিম বৃদ্ধি ও জনপ্রিয়তা ত্বরান্বিত করে।',
  'buildings.workshop_hall.upgrade2.name': 'কমিউনিটি প্রশ্নোত্তর প্যানেল',
  'buildings.workshop_hall.upgrade2.desc': 'আশপাশের এলাকায় দীর্ঘস্থায়ী আস্থা তৈরি করে।',

  'buildings.waqf_shop.name': 'ওয়াকফ হালাল দোকান',
  'buildings.waqf_shop.desc': 'ওয়াকফ প্লট বা লিজ দোকানে ১×১ স্থায়ী আয়ের হালাল বিপণি।',
  'buildings.waqf_shop.upgrade1.name': 'সঠিক ওজন ও ন্যায্যমূল্য',
  'buildings.waqf_shop.upgrade1.desc': 'দৈনিক ওয়াকফ আয় ২৫% বাড়ায় ও ইখলাস বৃদ্ধি করে।',
  'buildings.waqf_shop.upgrade2.name': 'নিত্যপ্রয়োজনীয় পণ্যের মজুদ',
  'buildings.waqf_shop.upgrade2.desc': 'বাণিজ্যিক ও আবাসিক এলাকায় স্থিতিশীল আয় নিশ্চিত করে।',

  'buildings.waqf_apartment.name': 'ওয়াকফ আবাসিক ভবন',
  'buildings.waqf_apartment.desc': '২×২ নৈতিক ভাড়াভিত্তিক আবাসন ওয়াকফ, যা উল্লেখযোগ্য দৈনিক আয় দেয়।',
  'buildings.waqf_apartment.upgrade1.name': 'ন্যায্য ভাড়া সনদ',
  'buildings.waqf_apartment.upgrade1.desc': 'ভাড়ার পাশাপাশি নিয়মিত আস্থা ও ইখলাস অর্জিত হয়।',
  'buildings.waqf_apartment.upgrade2.name': 'ছাদে সৌর রক্ষণাবেক্ষণ',
  'buildings.waqf_apartment.upgrade2.desc': 'পরিচালনা ব্যয় কমিয়ে নিট ওয়াকফ আয় বাড়ায়।',

  'buildings.waqf_bakery.name': 'ওয়াকফ কমিউনিটি বেকারি',
  'buildings.waqf_bakery.desc': '১×১ ওয়াকফ বেকারি; আয় দেয় এবং কাছের খাদ্য তাঁবু ও ইফতারের খরচ ৪০% কমায়।',
  'buildings.waqf_bakery.upgrade1.name': 'ভোরের পাথুরে চুল্লি',
  'buildings.waqf_bakery.upgrade1.desc': 'দৈনিক ওয়াকফ মুনাফা ও জনপ্রিয়তা বাড়ায়।',
  'buildings.waqf_bakery.upgrade2.name': 'দানশীল রুটি বরাদ্দ',
  'buildings.waqf_bakery.upgrade2.desc': 'দৈনিক আস্থা বাড়ায় এবং খাদ্য তাঁবুর সুফল জোরদার করে।',

  // Guided Mode "Role & Strategy" Tips for All 20 Player Buildings (Bangla)
  'buildings.musalla.strategy': 'সাশ্রয়ী দৈনিক নামাজঘর, যা ঘিঞ্জি বাণিজ্যিক কেন্দ্র বা পুরান শহরের চিহ্নিত ১×১ দোকানে লিজ নেওয়া যায়। কোনো শব্দদূষণ ছাড়াই স্থানীয় মুসলিম ধারণক্ষমতা বাড়ায়।',
  'buildings.neighborhood_masjid.strategy': 'মাঝারি ২×২ কেন্দ্রীয় পাড়া মসজিদ (জুমুআয় ১.৫× সুফল)। আবাসিক এলাকার কাছে স্থাপন করুন; শান্ত আবাসিক পাড়ার পাশে হলে অ্যাকুস্টিক আপগ্রেড যোগ করুন।',
  'buildings.grand_masjid.strategy': '৩×৩ প্রধান জামে মসজিদ (জুমুআয় ২× সুফল)। আগে নীরব খিদমতের মাধ্যমে ইখলাস ১০০%-এ উন্নীত করলে নির্মাণ খরচে স্থায়ী ৭৫% ছাড় পাবেন!',
  'buildings.maktab.strategy': 'শব্দমুক্ত ১×১ কুরআন শিক্ষাকেন্দ্র, যা শান্ত আবাসিক পাড়া ও পারিবারিক মহল্লার জন্য আদর্শ। অল্প খরচে নিয়মিত স্থানীয় মুসলিম, আস্থা ও ইখলাস বাড়ায়।',
  'buildings.library_annex.strategy': 'নিরিবিলি ১×১ পাঠাগার; বিশ্ববিদ্যালয় এলাকায় বিশেষ কার্যকর (১.৫× আগ্রহ, পরীক্ষার সপ্তাহে ২×) এবং প্রকাশনা কক্ষের সাথে মিলে দাওয়াহ জোরদার করে।',
  'buildings.food_tent.strategy': 'নির্ভরযোগ্য খিদমত কেন্দ্র, যা কম আস্থার (< ২৫%) এলাকাতেও আস্থা গড়ে এবং বর্ষা/শীতে বাড়তি সুফল দেয়। ওয়াকফ বেকারির ৪ টাইলের মধ্যে রাখলে খরচ ৪০% কমে।',
  'buildings.medical_outpost.strategy': 'উচ্চ আস্থা তৈরির ১×১ চিকিৎসা কেন্দ্র (দোকানে লিজযোগ্য); নিম্ন-আয়ের, পাহাড়ি ও সংশয়পূর্ণ এলাকায় এবং গ্রীষ্মের তাপপ্রবাহে (২.৫×) দারুণ কার্যকর।',
  'buildings.water_station.strategy': 'কম খরচে দ্রুত নির্মিত ১×১ প্রাথমিক খিদমত বুথ। দাওয়াহর আগে আস্থা গড়ে তোলে এবং তাপপ্রবাহে ২.৫× সুফল দেয়।',
  'buildings.relief_depot.strategy': 'বিস্তৃত ৫-টাইল পরিধির মানবিক ত্রাণকেন্দ্র; বর্ষা, মোহনা ও শৈত্যপ্রবাহে ২.৫× আস্থা ও জনপ্রিয়তা এনে সংশয়পূর্ণ এলাকার মন জয় করে।',
  'buildings.support_office.strategy': 'গোপনীয় যাকাত ও পারিবারিক পরামর্শের মাধ্যমে সবচেয়ে বেশি ইখলাস (+৫.৫) বৃদ্ধিকারী দপ্তর। ১০০% ইখলাস অর্জনে লিজ অফিসে এটি স্থাপন করুন।',
  'buildings.dawah_stall.strategy': 'বাণিজ্যিক সড়কের ১×১ দাওয়াহ বইয়ের টেবিল। প্রতিরোধ এড়াতে আগে পানি বা খাদ্য সেবার মাধ্যমে ওই এলাকার আস্থা অন্তত ২৫%-এ উন্নীত করে নিন।',
  'buildings.inquiry_desk.strategy': 'ইনডোর লিজযোগ্য শান্ত প্রশ্নোত্তর দপ্তর, যেখানে কম আস্থাতেও বাধা নেই। বিশ্ববিদ্যালয় ও বাণিজ্যিক এলাকায় আদর্শ; প্রকাশনা কক্ষে সুফল +৩৫% বাড়ে।',
  'buildings.new_muslim_hub.strategy': 'নওমুসলিম ১০ জন ছাড়ালেই এই ২×২ সহায়তা কেন্দ্র অপরিহার্য—পর্যাপ্ত ধারণক্ষমতা না থাকলে নতুন নওমুসলিম বৃদ্ধির হার কমে যায়।',
  'buildings.print_room.strategy': 'কৌশলগত ১×১ ছাপাখানা: একটি সক্রিয় প্রকাশনা কক্ষ পুরো শহরের সব দাওয়াহ স্টল, জিজ্ঞাসা ডেস্ক ও পাঠাগারের খরচ ২৫% কমায় এবং সুফল ৩৫% বাড়ায়।',
  'buildings.mahfil_stage.strategy': 'দ্রুত জনপ্রিয়তা বৃদ্ধির অস্থায়ী মাহফিল (২/৪/৭ দিন)। শান্ত আবাসিক পাড়ার কাছে স্থাপন এড়িয়ে চলুন অথবা মাইকের শব্দ মৃদু রাখুন।',
  'buildings.iftar_pavilion.strategy': 'সাময়িক ইফতার আয়োজন, যা রমযান মাসে (৯ম মাস) দ্বিগুণ (২.০×) সুফল দেয় এবং ওয়াকফ বেকারির কাছে থাকলে ৪০% খরচ সাশ্রয় করে।',
  'buildings.workshop_hall.strategy': 'শব্দমুক্ত ২×২ দক্ষতা ও নৈতিকতা কর্মশালা তাঁবু; শান্ত আবাসিক পাড়া, শ্রমজীবী এলাকা ও ক্যাম্পাসের পাশে আস্থা ও স্থানীয় মুসলিম বাড়াতে নিরাপদ।',
  'buildings.waqf_shop.strategy': 'তহবিলের মূল চালিকাশক্তি! শুরুতেই ওয়াকফ প্লট বা বাণিজ্যিক লিজ দোকানে স্থাপন করুন, যাতে হালাল নিট আয়ে সেবা ও মসজিদের দৈনিক খরচ চলে।',
  'buildings.waqf_apartment.strategy': '২×২/৩×৩ ওয়াকফ প্লটে উচ্চ আয়ের আবাসন ওয়াকফ। একটি উন্নত ওয়াকফ ভবনের আয়ে একাধিক ক্লিনিক, মক্তব ও ত্রাণকেন্দ্র স্বনির্ভরভাবে চালানো যায়।',
  'buildings.waqf_bakery.strategy': 'দ্বৈত সুবিধার ওয়াকফ সম্পদ: দৈনিক হালাল আয় দেয় এবং ৪ টাইলের মধ্যকার সব খাদ্য তাঁবু ও ইফতার প্যান্ডেলের খরচ ৪০% কমায়।',

  // Building Info Modal (`ⓘ` + Tap-to-Inspect — Bangla)
  'binfo.infoBtnLabel': 'স্থাপনার তথ্য',
  'binfo.strategyTitle': 'ভূমিকা ও কৌশল',
  'binfo.effectsHeading': 'সমাজে প্রভাব ও বিশেষ বৈশিষ্ট্য',
  'binfo.costLabel': 'নির্মাণ ব্যয়',
  'binfo.durationLabel': 'নির্মাণ সময়',
  'binfo.durationVal': '{days} দিন',
  'binfo.dailyWaqfLabel': 'দৈনিক নিট ওয়াকফ আয়',
  'binfo.dailyMaintLabel': 'দৈনিক রক্ষণাবেক্ষণ ব্যয়',
  'binfo.footprintLabel': 'আকার',
  'binfo.leaseOkBadge': 'দোকান লিজযোগ্য (+{rent}/দিন)',
  'binfo.waqfPlotOnlyBadge': 'শুধু ওয়াকফ প্লট / লিজ দোকান',
  'binfo.effPop': 'জনপ্রিয়তা: +{val}/দিন',
  'binfo.effTrust': 'আস্থা: +{val}%/দিন',
  'binfo.effIkhlas': 'ইখলাস: +{val}',
  'binfo.effOld': 'স্থানীয় মুসলিম ধারণক্ষমতা: {val}',
  'binfo.effNew': 'নওমুসলিম সহায়তা ধারণক্ষমতা: {val}',
  'binfo.effDawah': 'সক্রিয় দাওয়াহ কার্যক্রম',
  'binfo.effMinTrust': 'এলাকার আস্থা >= {val}% প্রয়োজন',
  'binfo.effRadius': 'সেবা পরিধি: {tiles} টাইল',
  'binfo.effNoise': 'শব্দ পরিধি: {tiles} টাইল',
  'binfo.effJumuah': 'জুমুআ বোনাস ({mult}×)',
  'binfo.effRamadan': 'রমযান বোনাস ({mult}×)',
  'binfo.effCampus': 'বিশ্ববিদ্যালয় এলাকায় ১.৫× সুফল',
  'binfo.effPrintSyn': 'সারা শহরে দাওয়াহ: -২৫% খরচ, +৩৫% সুফল',
  'binfo.effBakerySyn': 'কাছের খাদ্য ও ইফতার: -৪০% খরচ',
  'binfo.effTempEvent': 'অস্থায়ী আয়োজন ({opts} দিন)',
  'binfo.effIkhlas75': '১০০% ইখলাস → ৭৫% ছাড় ({cost})',
  'binfo.statusConstructing': 'নির্মাণাধীন ({days} দিন বাকি)',
  'binfo.statusActive': 'সক্রিয় ও সমাজসেবায় নিয়োজিত',
  'binfo.statusPaused': 'স্থগিত (৫০% খরচ, ০ সুফল)',
  'binfo.statusEvent': 'চলমান আয়োজন ({days} দিন বাকি)',
  'binfo.zoneBonusCampus': 'এলাকা বোনাস: +৫০% ক্যাম্পাস আগ্রহ',
  'binfo.zoneBonusWeather': 'আবহাওয়া সেবা বোনাস (২.৫×)',
  'binfo.zoneBonusSuburbQuiet': 'শান্ত আবাসিক পাড়া: শব্দদূষণ মুক্ত',
  'binfo.zoneWarnSuburbNoise': 'শান্ত আবাসিক পাড়া: শব্দের মাত্রা খেয়াল রাখুন',
  'binfo.selectToBuild': 'নির্মাণ করুন',
  'binfo.readyToBuild': 'স্থাপনের জন্য প্রস্তুত ({cost})',

  // 6 City / Lot Strips
  'buildings.vacant_lot.name': 'ওয়াকফ / ভাড়াযোগ্য প্লট',
  'buildings.vacant_lot.desc': 'ওয়াকফ সম্পদ বা সাধারণ স্থাপনার জন্য নির্ধারিত খালি প্লট।',
  'buildings.construction_stage.name': 'নির্মাণাধীন স্থান',
  'buildings.construction_stage.desc': '১ দিনের সক্রিয় নির্মাণকাজ চলছে।',
  'buildings.city_apartment.name': 'শহরের আবাসিক ভবন',
  'buildings.city_apartment.desc': 'স্থানীয় পরিবার ও প্রতিবেশীদের বসবাসরত বিদ্যমান ফ্ল্যাট ভবন।',
  'buildings.city_office.name': 'শহরের অফিস ভবন',
  'buildings.city_office.desc': 'বাণিজ্যিক ভবন; চিহ্নিত ইউনিট ইনডোর সেবার জন্য লিজ নেওয়া যায়।',
  'buildings.city_shop.name': 'শহরের দোকানঘর',
  'buildings.city_shop.desc': 'রাস্তার পাশের বিদ্যমান দোকান; চিহ্নিত ইউনিট লিজ নিয়ে যেকোনো সময় ফেরত দেওয়া যায়।',
  'buildings.city_park.name': 'পাবলিক মহল্লা পার্ক',
  'buildings.city_park.desc': 'শান্ত সবুজ খোলা উদ্যান।',

  // 33 New City & Bangladeshi Landmarks (v2.0.0)
  'buildings.bd_biryani_hotel.name': 'বিরিয়ানি হোটেল',
  'buildings.bd_biryani_hotel.desc': 'মহল্লার ব্যস্ত খাবার দোকান ও ভোজনালয়।',
  'buildings.bd_botgach_chattar.name': 'বটগাছ চত্বর',
  'buildings.bd_botgach_chattar.desc': 'ছায়াময় বটগাছের নিচে প্রতিবেশীদের মিলনচত্বর।',
  'buildings.bd_kacha_bazar.name': 'কাঁচা বাজার',
  'buildings.bd_kacha_bazar.desc': 'তাজা শাকসবজি ও মসলার প্রাণবন্ত ২×২ বাজার।',
  'buildings.bd_mudir_dokan.name': 'মুদির দোকান',
  'buildings.bd_mudir_dokan.desc': 'পাড়ার নিত্যপণ্যের দোকান; চিহ্নিত ইউনিট লিজ নেওয়া যায়।',
  'buildings.bd_pharmacy_corner.name': 'ফার্মেসি কর্নার',
  'buildings.bd_pharmacy_corner.desc': 'স্থানীয় ওষুধের দোকান; চিহ্নিত ইউনিট লিজ নেওয়া যায়।',
  'buildings.bd_pukur_ghat.name': 'পুকুর ঘাট',
  'buildings.bd_pukur_ghat.desc': 'বাঁধানো ঘাটসহ ২×২ শান্ত মহল্লা পুকুর।',
  'buildings.bd_rickshaw_stand.name': 'রিকশা স্ট্যান্ড',
  'buildings.bd_rickshaw_stand.desc': 'যাত্রীদের জন্য ছায়াযুক্ত স্থানীয় রিকশা মোড়।',
  'buildings.bd_tailor_laundry.name': 'দর্জি ও লন্ড্রি',
  'buildings.bd_tailor_laundry.desc': 'কাপড় সেলাই ও ইস্ত্রির দোকান; চিহ্নিত ইউনিট লিজযোগ্য।',
  'buildings.bd_tin_shed_house.name': 'টিনশেড বাড়ি',
  'buildings.bd_tin_shed_house.desc': 'টিনের ছাউনি দেওয়া সাদামাটা পারিবারিক ঘর।',
  'buildings.bd_tong_stall.name': 'টং চায়ের দোকান',
  'buildings.bd_tong_stall.desc': 'রাস্তার পাশের ছোট্ট চা-বিস্কুটের টং।',
  'buildings.city_bookstore_shop.name': 'শহরের বইয়ের দোকান',
  'buildings.city_bookstore_shop.desc': 'পাড়ার বইয়ের বিপণি; চিহ্নিত ইউনিট লিজ নেওয়া যায়।',
  'buildings.city_bus_stop.name': 'সিটি বাস স্টপ',
  'buildings.city_bus_stop.desc': 'ব্যস্ত সড়কের পাশে ছাউনিযুক্ত বাস অপেক্ষাগার।',
  'buildings.city_community_center.name': 'কমিউনিটি সেন্টার',
  'buildings.city_community_center.desc': 'স্থানীয় সামাজিক অনুষ্ঠানের জন্য ২×২ কমিউনিটি ভবন।',
  'buildings.city_dhaka_flat.name': 'নগর ফ্ল্যাট ভবন',
  'buildings.city_dhaka_flat.desc': 'নগর পরিবারের বসবাসের বহুতল ইটের আবাসিক ফ্ল্যাট।',
  'buildings.city_duplex_villa.name': 'ডুপ্লেক্স ভিলা',
  'buildings.city_duplex_villa.desc': 'আঙিনাযুক্ত ২×২ শান্ত পারিবারিক আবাসন।',
  'buildings.city_electric_substation.name': 'বিদ্যুৎ উপকেন্দ্র',
  'buildings.city_electric_substation.desc': 'আশপাশের এলাকায় বিদ্যুৎ সরবরাহকারী ট্রান্সফরমার কেন্দ্র।',
  'buildings.city_flower_garden.name': 'ফুলের বাগান',
  'buildings.city_flower_garden.desc': 'মৌসুমি ফুলে সাজানো পরিপাটি উদ্যান।',
  'buildings.city_house_suburban.name': 'উপশহরীয় বাড়ি',
  'buildings.city_house_suburban.desc': 'গাছপালা ঘেরা রাস্তার পাশের শান্ত বাড়ি।',
  'buildings.city_office_tall.name': 'উচ্চ অফিস টাওয়ার',
  'buildings.city_office_tall.desc': 'বাণিজ্যিক এলাকার বহুতল কর্মব্যস্ত অফিস ভবন।',
  'buildings.city_old_town_bari.name': 'পুরান শহরের বাড়ি',
  'buildings.city_old_town_bari.desc': 'খিলানযুক্ত প্রাচীন স্থাপত্যের উঠানবাড়ি।',
  'buildings.city_open_maath.name': 'খোলা মাঠ',
  'buildings.city_open_maath.desc': 'শহরের মানুষের খেলাধুলা ও হাঁটার ২×২ সবুজ মাঠ।',
  'buildings.city_parking_lot.name': 'গাড়ি পার্কিং চত্বর',
  'buildings.city_parking_lot.desc': 'সড়কের যানজট কমাতে পাকা পার্কিং ব্যবস্থা।',
  'buildings.city_plaza_fountain.name': 'ফোয়ারা চত্বর',
  'buildings.city_plaza_fountain.desc': 'পাথরের ফোয়ারাসহ সুন্দর নাগরিক চত্বর।',
  'buildings.city_police_thana.name': 'মহল্লা থানা',
  'buildings.city_police_thana.desc': 'এলাকার আইনশৃঙ্খলা ও নাগরিক নিরাপত্তা কেন্দ্র।',
  'buildings.city_shopping_arcade.name': 'শপিং আর্কেড',
  'buildings.city_shopping_arcade.desc': '২×২ কর্মব্যস্ত বিপণিবিতান ও শপিং কমপ্লেক্স।',
  'buildings.city_student_mess.name': 'ছাত্রাবাস মেস',
  'buildings.city_student_mess.desc': 'বিশ্ববিদ্যালয় এলাকার শিক্ষার্থীদের সম্মিলিত আবাসন।',
  'buildings.city_tenement_row.name': 'সারিবদ্ধ আবাসন',
  'buildings.city_tenement_row.desc': 'শ্রমজীবী পরিবারের সারিবদ্ধ বাসস্থান।',
  'buildings.city_town_hall.name': 'নগর ভবন',
  'buildings.city_town_hall.desc': '২×২ পৌর প্রশাসন ও নাগরিক সেবার প্রধান ভবন।',
  'buildings.city_tree_grove.name': 'ছায়াঘেরা বৃক্ষকুঞ্জ',
  'buildings.city_tree_grove.desc': 'রাস্তার ধারে শীতল ছায়া দেওয়া গাছের সারি।',
  'buildings.city_university_hall.name': 'বিশ্ববিদ্যালয় হল',
  'buildings.city_university_hall.desc': '২×২ একাডেমিক ভবন ও উচ্চশিক্ষা কেন্দ্র।',
  'buildings.city_warehouse_godown.name': 'পণ্য গুদাম',
  'buildings.city_warehouse_godown.desc': '২×২ বাণিজ্যিক মালামাল সংরক্ষণ ও সরবরাহ গুদাম।',
  'buildings.city_waste_depot.name': 'পরিচ্ছন্নতা ডিপো',
  'buildings.city_waste_depot.desc': 'পৌর বর্জ্য ব্যবস্থাপনা ও সড়ক পরিচ্ছন্নতা কেন্দ্র।',
  'buildings.city_water_tower.name': 'পানির ট্যাংক টাওয়ার',
  'buildings.city_water_tower.desc': 'পুরো এলাকায় পানি সরবরাহকারী উঁচু জলাধার।',
  'buildings.city_chattar_clock.name': 'ঘড়ি চত্বর',
  'buildings.city_chattar_clock.desc': '২×২ ঐতিহ্যবাহী ঘড়ি টাওয়ার চত্বর — শহরের প্রধান মিলনস্থল।',
  'buildings.nat_mountain_peak.name': 'পাহাড়ের চূড়া',
  'buildings.nat_mountain_peak.desc': '৩×৩ কুয়াশাঘেরা সবুজ পাহাড়ের চূড়া।',
  'buildings.nat_hill_green.name': 'সবুজ টিলা',
  'buildings.nat_hill_green.desc': '২×২ শান্ত সবুজ টিলা ও প্রাকৃতিক দৃশ্যপট।',
  'buildings.nat_tea_garden.name': 'চা বাগান',
  'buildings.nat_tea_garden.desc': '২×২ সারি সারি পাহাড়ি ধাপের সবুজ চা বাগান।',
  'buildings.nat_waterfall_cliff.name': 'ঝর্ণার পাহাড়',
  'buildings.nat_waterfall_cliff.desc': '২×২ পাথুরে পাহাড় থেকে ঝরে পড়া স্বচ্ছ ঝর্ণাধারা।',
  'buildings.nat_paddy_field.name': 'ধানক্ষেত',
  'buildings.nat_paddy_field.desc': '২×২ সবুজ-সোনালি সেচযুক্ত ধানক্ষেত।',
  'buildings.nat_rock_outcrop.name': 'পাথুরে টিলা',
  'buildings.nat_rock_outcrop.desc': 'শ্যাওলাঘেরা প্রাকৃতিক পাথরের স্তূপ।',
  'buildings.nat_beach_palm.name': 'উপকূলীয় নারকেল গাছ',
  'buildings.nat_beach_palm.desc': 'বালুকাবেলায় দুলতে থাকা উপকূলীয় নারকেল গাছ।',
  'buildings.nat_lighthouse_pier.name': 'বাতিঘর জেটি',
  'buildings.nat_lighthouse_pier.desc': '২×২ রাতের সাগরে পথ দেখানো বাতিঘর ও কাঠের জেটি।',
  'buildings.nat_mangrove_cluster.name': 'বাদাবন ম্যানগ্রোভ',
  'buildings.nat_mangrove_cluster.desc': '২×২ মোহনা রক্ষা করা ঘন ম্যানগ্রোভ বন।',
  'buildings.nat_river_ghat_boat.name': 'খেয়াঘাট নৌকা',
  'buildings.nat_river_ghat_boat.desc': 'ঘাটের পাশে নোঙর করা শান্ত কাঠের ডিঙি নৌকা।',
  'buildings.nat_bamboo_grove.name': 'বাঁশঝাড়',
  'buildings.nat_bamboo_grove.desc': 'গ্রামবাংলার ছায়াঘেরা লম্বা বাঁশঝাড়।',

  // Temporary Event Modal
  'eventModal.title': 'অস্থায়ী আয়োজনের সময়সূচি',
  'eventModal.setupNote': 'প্রস্তুতির পর নির্বাচিত দিন পর্যন্ত চলবে এবং স্বয়ংক্রিয়ভাবে গুটিয়ে জমি আগের অবস্থায় ফিরবে।',
  'eventModal.setupNoteDays': '{days} দিন প্রস্তুতির পর নির্বাচিত দিন পর্যন্ত চলবে এবং স্বয়ংক্রিয়ভাবে গুটিয়ে জমি আগের অবস্থায় ফিরবে।',
  'eventModal.duration': 'সক্রিয় সময়কাল',
  'eventModal.daysOption': '{days} দিন',
  'eventModal.speakerVolume': 'মাইকের শব্দের মাত্রা',
  'eventModal.vol.low': 'মৃদু (শান্ত আবাসিক এলাকা নিরাপদ)',
  'eventModal.vol.balanced': 'সুষম (স্বাভাবিক পরিসর)',
  'eventModal.vol.loud': 'উচ্চ (বিস্তৃত পরিসর — আবাসিকের পাশে সতর্ক থাকুন)',
  'eventModal.totalCost': 'মোট আয়োজন ব্যয়: {cost}',
  'eventModal.startBuild': 'নিশ্চিত করুন ও মঞ্চ গড়ুন',

  // Placement & Inspection UI
  'place.mode.openLand': 'উন্মুক্ত জমি',
  'place.mode.rentPlot': 'ওয়াকফ / ভাড়া প্লট',
  'place.mode.leaseStorefront': 'শহরের দোকান লিজ',
  'place.rotate': 'ঘোরান',
  'place.confirm': 'নির্মাণ করুন',
  'place.confirmWithCost': 'নিশ্চিত ({cost})',
  'place.cancel': 'বাতিল',
  'place.costBreakdown': 'নির্মাণ: {build} | দৈনিক ব্যয়: {upkeep}/দিন',
  'place.leaseBreakdown': 'লিজ জামানত: {build} | দৈনিক ভাড়া+ব্যয়: {upkeep}/দিন',
  'place.coverageRadius': 'সেবা পরিধি: {tiles} টাইল',
  'place.noiseRadius': 'শব্দ পরিধি: {tiles} টাইল',
  'place.err.blocked': 'রাস্তা, খাল বা ব্যবহৃত টাইলে নির্মাণ করা যাবে না।',
  'place.err.needsWaqfPlot': 'ওয়াকফ সম্পদের জন্য নির্ধারিত ওয়াকফ/ভাড়া প্লট (অথবা ১×১ লিজ দোকান) প্রয়োজন।',
  'place.err.cannotLease2x2': 'শুধুমাত্র ১×১ ইনডোর-উপযোগী স্থাপনা শহরের দোকানে লিজ নেওয়া যায়।',
  'place.err.insufficientFunds': 'পর্যাপ্ত তহবিল নেই ({need} প্রয়োজন)।',
  'place.err.locked': '{xp} জনপ্রিয়তায় আনলক হবে।',

  'inspect.title': 'স্থাপনার বিবরণ',
  'inspect.status.constructing': 'নির্মাণাধীন: {days} দিন বাকি',
  'inspect.status.active': 'সক্রিয়',
  'inspect.status.paused': 'স্থগিত (৫০% খরচ, ০ উৎপাদন)',
  'inspect.status.eventCountdown': 'আয়োজন চলমান ({days} দিন বাকি)',
  'inspect.facing': 'মুখ: {dir}',
  'inspect.facing.sw': 'দক্ষিণ-পশ্চিম',
  'inspect.facing.se': 'দক্ষিণ-পূর্ব',
  'inspect.pause': 'কার্যক্রম স্থগিত করুন',
  'inspect.resume': 'পুনরায় চালু করুন',
  'inspect.endLease': 'লিজ শেষ করুন (দোকান ফেরত)',
  'inspect.demolish': 'স্থাপনা অপসারণ করুন',
  'inspect.demolishConfirm': '{name} সরিয়ে ফেলবেন? নির্মাণ খরচ ফেরত পাওয়া যাবে না।',
  'inspect.upgradePurchased': 'সম্পন্ন',
  'inspect.upgradeBuy': 'আপগ্রেড ({cost})',
  'inspect.upgradesTitle': 'স্থাপনার উন্নয়ন',

  // 5 District Types
  'district.commercial_hub.name': 'বাণিজ্যিক কেন্দ্র',
  'district.commercial_hub.desc': 'ব্যস্ত বিপণি ও কর্মজীবী মানুষ; ওয়াকফ দোকান, জিজ্ঞাসা ডেস্ক ও মুসাল্লার জন্য আদর্শ।',
  'district.low_income_residential.name': 'নিম্ন-আয়ের আবাসিক এলাকা',
  'district.low_income_residential.desc': 'শ্রমজীবী পরিবার; খাদ্য, বিশুদ্ধ পানি, চিকিৎসা ও মর্যাদাপূর্ণ সহায়তার প্রয়োজন বেশি।',
  'district.university_quarter.name': 'বিশ্ববিদ্যালয় এলাকা',
  'district.university_quarter.desc': 'অনুসন্ধিৎসু শিক্ষার্থী ও গবেষক; পাঠাগার ও জিজ্ঞাসা ডেস্কের সাথে চমৎকার সমন্বয়।',
  'district.quiet_suburbs.name': 'শান্ত আবাসিক পাড়া',
  'district.quiet_suburbs.desc': 'নিরিবিলি বাড়িঘর, উচ্চ শব্দের প্রতি সংবেদনশীল; শান্ত সেবায় আস্থা বাড়ে।',
  'district.high_skepticism.name': 'উচ্চ-সংশয়পূর্ণ এলাকা',
  'district.high_skepticism.desc': 'সতর্ক প্রতিবেশী; আনুষ্ঠানিক দাওয়াহর আগে ধারাবাহিক মানবিক সেবা প্রয়োজন।',

  // 4 Seasonal / City Events
  'season.ramadan.title': 'মহিমান্বিত রমযান মাস',
  'season.ramadan.desc': 'সাদাকাহ ১.৭৫× বৃদ্ধি পায়; ইফতার প্যান্ডেল ও মসজিদে ২.০× জনপ্রিয়তা ও স্থানীয় মুসলিম বৃদ্ধি।',
  'season.monsoon_winter.title': 'বর্ষা বর্ষণ ও শৈত্যপ্রবাহ',
  'season.monsoon.title': 'বর্ষা বর্ষণ',
  'season.cold_snap.title': 'শীতের শৈত্যপ্রবাহ',
  'season.monsoon_winter.desc': 'ত্রাণ ডিপো ও খাদ্য তাঁবু ২–৩ দিন ২.৫× জনপ্রিয়তা ও আস্থা অর্জন করে।',
  'season.heatwave.title': 'গ্রীষ্মকালীন তাপপ্রবাহ',
  'season.heatwave.desc': 'পানির কেন্দ্র ও চিকিৎসা কেন্দ্র ২–৩ দিন ২.৫× জনপ্রিয়তা ও আস্থা অর্জন করে।',
  'season.exam_week.title': 'বিশ্ববিদ্যালয় পরীক্ষা সপ্তাহ',
  'season.exam_week.desc': 'ক্যাম্পাস সংলগ্ন পাঠাগার ও জিজ্ঞাসা ডেস্কে ২.২× আগ্রহ ও জনপ্রিয়তা বৃদ্ধি পায়।',

  // Halal Islami Bank (Qard al-Hasan)
  'bank.title': 'ইসলামী ব্যাংক — কর্জে হাসানা',
  'bank.halalBadge': '১০০% হালাল • ০% সুদ • ০% মুনাফা • ০ জরিমানা',
  'bank.desc': 'নগদ অর্থের সংকটে কমিউনিটি সেবা সচল রাখতে সুদমুক্ত কল্যাণঋণ।',
  'bank.emergencyTitle': 'তহবিল ঘাটতি — জরুরি কর্জে হাসানা',
  'bank.emergencyDesc': 'তহবিল শূন্যের নিচে নেমেছে। কার্যক্রম চালু রাখতে সুদমুক্ত কর্জে হাসানা গ্রহণ করুন।',
  'bank.principal': 'আসল ঋণের পরিমাণ',
  'bank.totalRepayable': 'মোট পরিশোধযোগ্য (০% সুদ)',
  'bank.remainingBalance': 'অবশিষ্ট আসল',
  'bank.maturityDays': 'মেয়াদ: {days} ইন-গেম দিন বাকি',
  'bank.dailyInstallment': 'দৈনিক কিস্তি: {amount}/দিন',
  'bank.acceptLoan': 'কর্জে হাসানা নিন ({amount})',
  'bank.payInstallment': '১টি কিস্তি পরিশোধ ({amount})',
  'bank.payFull': 'সম্পূর্ণ ঋণ পরিশোধ ({amount})',
  'bank.noActiveLoan': 'কোনো বকেয়া কর্জে হাসানা নেই। আলহামদুলিল্লাহ!',
  'bank.declineInsolvency': 'প্রত্যাখ্যান (সিনারিও সমাপ্ত)',
  'bank.hudBadge': 'কর্জ: {days}দিন ({rem})',
  'bank.voluntaryPrompt': 'সুদমুক্ত কর্জে হাসানা বেছে নিন (১০ দিনে কেবল আসল পরিশোধযোগ্য):',
  'bank.missedZeroFeeNote': 'বকেয়া কিস্তি ({count}): ০% জরিমানা যোগ হয়েছে। ১০ম দিনের আগে আসল পরিশোধ করুন।',
  'bank.frozenNote': 'খেলাপি হওয়ায় ব্যাংক সুবিধা স্থগিত রয়েছে।',
  'bank.loanTakenToast': '{amount} কর্জে হাসানা তহবিলে যোগ হয়েছে (০% সুদ, ১০ দিন মেয়াদ)।',
  'bank.repaidToast': 'কর্জে হাসানা সম্পূর্ণ পরিশোধিত হয়েছে! আলহামদুলিল্লাহ।',
  'bank.insolvencyAdviceTitle': 'ওয়াকফ আর্থিক স্বনির্ভরতার সারসংক্ষেপ',
  'bank.insolvencyAdviceBody': 'দৈনিক খরচ ছিল {upkeep}/দিন এবং ওয়াকফ আয় ছিল {waqf}/দিন (ঘাটতি: {gap}/দিন)। ভাড়া প্লট বা লিজ দোকানে প্রায় {shops}টি ওয়াকফ দোকান গড়ে তুললে খেলাপি ছাড়াই খরচ চালানো সম্ভব।',

  // Scenarios & Endless Mode
  'scenario.selectTitle': 'ক্যাম্পেইন সিনারিও নির্বাচন করুন',
  'scenario.goals': 'বিজয়ের লক্ষ্যমাত্রা',
  'scenario.start': 'সিনারিও শুরু করুন',
  'scenario.s1.title': 'সিনারিও ১: শান্ত মফস্বল',
  'scenario.s1.brief': 'পুকুর ঘাট, কাঁচা বাজার ও টং দোকানঘেরা শান্ত মফস্বল শহরে খিদমতের ভিত্তি গড়ে তুলুন।',
  'scenario.s2.title': 'সিনারিও ২: পান্না উপত্যকা',
  'scenario.s2.brief': 'কুয়াশাঘেরা চা-বাগান, সবুজ টিলা ও ঝর্ণাধারার পাহাড়ি জনপদে বিশুদ্ধ পানি, ক্লিনিক, মক্তব ও ওয়াকফ স্বনির্ভরতা গড়ে তুলুন।',
  'scenario.s3.title': 'সিনারিও ৩: কংক্রিট ও কর্মব্যস্ত নগরী',
  'scenario.s3.brief': 'খোলা জমি কম থাকা ব্যস্ত বাণিজ্যিক শহরে দোকান লিজ নিয়ে নামাজঘর ও পাঠাগার গড়ে তুলুন।',
  'scenario.s4.title': 'সিনারিও ৪: পুরান শহরের অলিগলি',
  'scenario.s4.brief': 'ঘিঞ্জি ঐতিহ্যবাহী অলিগলি ও বাজার এলাকায় ওয়াকফ বেকারি ও খাদ্যসেবা দিয়ে আস্থা গড়ুন।',
  'scenario.s5.title': 'সিনারিও ৫: বিশ্ববিদ্যালয় চত্বর',
  'scenario.s5.brief': 'উচ্চশব্দ এড়িয়ে পাঠাগার, জিজ্ঞাসা ডেস্ক ও শান্ত সংলাপের মাধ্যমে শিক্ষার্থীদের প্রশ্নের উত্তর দিন।',
  'scenario.s6.title': 'সিনারিও ৬: বন্যার্ত জনপদের পাশে',
  'scenario.s6.brief': 'খালপাড়ের টিনশেড ও নিম্নআয়ের এলাকায় বিশুদ্ধ পানি, চিকিৎসা ও দুর্যোগ ত্রাণ পৌঁছে দিন।',
  'scenario.s7.title': 'সিনারিও ৭: সোনালী উপকূল',
  'scenario.s7.brief': 'নারকেল বীথি ও বাতিঘর জেটিঘেরা উপকূলীয় সড়কে মুসাফিরদের স্বাগত জানান, নৈতিক ওয়াকফ বাণিজ্য গড়ুন এবং উচ্চ ইখলাস অটুট রাখুন।',
  'scenario.s8.title': 'সিনারিও ৮: হৃদয় জয়ের ধৈর্য',
  'scenario.s8.brief': 'মাত্র ৮% আস্থা থেকে ধৈর্যশীল মানবিক সেবার মাধ্যমে হৃদয় জয় করে দাওয়াহ শুরু করুন।',
  'scenario.s9.title': 'সিনারিও ৯: শ্রমজীবী ও গোডাউন পাড়া',
  'scenario.s9.brief': 'গোডাউন ও শ্রমজীবী এলাকায় দক্ষতা কর্মশালা, পরিবার সহায়তা এবং ওয়াকফ আবাসন গড়ে তুলুন।',
  'scenario.s10.title': 'সিনারিও ১০: নীরব আবাসিক উপশহর',
  'scenario.s10.brief': 'শব্দ-সংবেদনশীল উপশহরে রিয়ামুক্ত থেকে মক্তব, মসজিদ ও ৯২% ইখলাস অর্জন করুন।',
  'scenario.s11.title': 'সিনারিও ১১: বাদাবন মোহনা',
  'scenario.s11.brief': 'ম্যানগ্রোভ বন, খেয়াঘাট ও ধানক্ষেতঘেরা মোহনার বিচ্ছিন্ন দ্বীপগুলোকে দুর্যোগসহিষ্ণু ত্রাণ খিদমত ও সুষম আস্থায় যুক্ত করুন।',
  'scenario.s12.title': 'সিনারিও ১২: আমানত ও ওয়াকফ পুনরুদ্ধার',
  'scenario.s12.brief': 'সীমিত তহবিল ও চলমান খরচ সামলে ওয়াকফ আয়ের মাধ্যমে সম্পূর্ণ আর্থিক স্বনির্ভরতা অর্জন করুন।',
  'scenario.s13.title': 'সিনারিও ১৩: বাংলার আলোকবর্তিকা — পূর্ণাঙ্গ আমানত',
  'scenario.s13.brief': 'পাঁচটি জেলাজুড়ে ইলম, ওয়াকফ ও খিদমতের সমৃদ্ধ বদ্বীপ কেন্দ্র গড়ে তুলুন, ১০০% ইখলাস অর্জন করুন এবং গ্র্যান্ড জামে মসজিদ প্রতিষ্ঠা করুন।',
  'scenario.tutorial_0.title': 'সিনারিও ০: খিদমতের প্রথম পাঠ',
  'scenario.tutorial_0.brief': 'ছোট্ট ২২×২২ মফস্বল শহরে ইন্টারেক্টিভ পাঠ: ক্যামেরা, বিশুদ্ধ পানি সেবা, দোকান ভাড়া, ওয়াকফ আয়, নীতি ও কোমল দাওয়াহ শিখুন।',
  'scenario.endless.title': 'অন্তহীন খিদমত',
  'scenario.endless.brief': 'সব ২০টি স্থাপনা ও মৌসুমি চক্রসহ ৪০×৪০ জীবন্ত বদ্বীপ মহানগরীর উন্মুক্ত স্যান্ডবক্স।',
  'scenario.completedBadge': 'সম্পন্ন',
  'scenario.activeBadge': 'চলমান',
  'scenario.lockedBadge': 'তালাবদ্ধ',
  'scenario.unlockPrev': 'আনলক করতে সিনারিও {prev} সম্পন্ন করুন',
  'scenario.unlockEndless': 'আনলক করতে সিনারিও ১৩ সম্পন্ন করুন',
  'scenario.endlessRuleNote': 'অন্তহীন খিদমত আনলক করতে সিনারিও ১৩ সম্পন্ন করুন।',
  'scenario.goalsBtn': 'লক্ষ্য',
  'scenario.goalsModalTitle': 'সিনারিওর লক্ষ্যমাত্রা ও অগ্রগতি',
  'scenario.milestonesHeading': 'বিজয়ের মাইলফলক',
  'scenario.standardsHeading': 'বজায় রাখার মানদণ্ড',
  'scenario.endlessNoTargets': 'অন্তহীন স্যান্ডবক্স মোড: স্বাধীনভাবে খিদমত চালান, ওয়াকফ বাড়ান এবং সমাজের আস্থা ধরে রাখুন।',
  'scenario.unlockedToast': 'নতুন স্থাপনা আনলক হয়েছে: {name}!',

  'goal.popularity': 'জনপ্রিয়তা >= {val}',
  'goal.ikhlas': 'ইখলাস >= {val}%',
  'goal.maintainIkhlas': 'ইখলাস বজায় রাখুন >= {val}%',
  'goal.reachIkhlas': 'ইখলাস অর্জন করুন {val}%',
  'goal.trust': 'সমাজের আস্থা >= {val}%',
  'goal.minDistrictTrust': 'সব এলাকার আস্থা >= {val}%',
  'goal.oldMuslims': 'স্থানীয় মুসলিম >= {val}',
  'goal.newMuslims': 'নওমুসলিম >= {val}',
  'goal.buildingCount': 'সক্রিয় {name}: {cur}/{target}',
  'goal.hostedEvent': 'আয়োজন {name}: {cur}/{target}',
  'goal.zeroActiveLoan': 'বকেয়া ঋণশূন্য অবস্থা',
  'goal.noBankDefault': 'ইসলামী ব্যাংক খেলাপি মুক্ত',
  'goal.waqfSelfSufficient': '১০০% ওয়াকফ স্বনির্ভরতা (>= {facilities}টি সক্রিয় স্থাপনা)',

  'outcome.victoryTitle': 'সিনারিও সম্পন্ন — আলহামদুলিল্লাহ!',
  'outcome.victoryDesc': 'আপনার নিষ্ঠাবান সেবা, দৃঢ় আস্থা ও টেকসই ব্যবস্থাপনা সব লক্ষ্য অর্জন করেছে।',
  'outcome.tutorialVictoryTitle': 'টিউটোরিয়াল সম্পন্ন — মাশাআল্লাহ!',
  'outcome.tutorialVictoryDesc': 'আপনি সেবা, দোকান ভাড়া, ওয়াকফ টেকসই আয়, ইখলাস ও কোমল দাওয়াহর মূল ধাপ শিখেছেন। এবার প্রথম শহর গড়ুন!',
  'outcome.continueToS1': 'সিনারিও ১-এ যান: শান্ত মফস্বল',
  'outcome.keepPlaying': 'চালিয়ে যান (অন্তহীন)',
  'outcome.nextScenario': 'পরবর্তী সিনারিও',
  'outcome.failTrustTitle': 'সমাজের আস্থা ভেঙে পড়েছে (০%)',
  'outcome.failTrustDesc': 'বিশৃঙ্খলা বা অবহেলিত অভিযোগের কারণে প্রতিবেশীদের আস্থা শূন্যে নেমেছে।',
  'outcome.failInsolvencyTitle': 'আর্থিক দেউলিয়াত্ব',
  'outcome.failInsolvencyDesc': 'পর্যাপ্ত তহবিল ছাড়াই কর্জে হাসানার মেয়াদ শেষ হয়েছে।',
  'outcome.failTimeTitle': 'সময়সীমা শেষ হয়েছে',
  'outcome.failTimeDesc': 'নির্ধারিত দিনের মধ্যে সব লক্ষ্যমাত্রা পূরণ হয়নি।',

  'settings.advancedTitle': 'ডেটা ও অগ্রগতি',
  'pause.autoSaved': 'সকাল/রাতে স্বয়ংক্রিয়ভাবে সংরক্ষিত হয়।',

  // Guided-Mode Community Pulse Advisor Messages
  'pulse.title': 'কমিউনিটি পালস (গাইডেড পরামর্শক)',
  'pulse.classicHidden': 'ক্লাসিক মোড চালু আছে: পরামর্শক বার্তা বন্ধ।',
  'pulse.lowTrustDawah': 'এলাকার আস্থা ২৫%-এর নিচে। দাওয়াহ স্টলের আগে খাদ্য, পানি বা ত্রাণ সেবা দিয়ে আস্থা গড়ুন।',
  'pulse.noiseSuburbs': 'উচ্চ শব্দ শান্ত আবাসিকে পৌঁছাচ্ছে! আস্থা ও ইখলাস বাঁচাতে মাহফিলের শব্দ কমান বা স্থান বদলান।',
  'pulse.riyaWarning': 'রিয়া থেকে সতর্ক থাকুন: বড় প্রদর্শনীমূলক ভবনের আগে পানি, খাবার ও মুসাল্লার চাহিদা পূরণ করুন।',
  'pulse.overcrowdedMasjid': 'নামাজের জায়গা পূর্ণপ্রায়! স্থানীয় মুসলিম বৃদ্ধি অব্যাহত রাখতে মুসাল্লা বা মসজিদ বাড়ান।',
  'pulse.needsNewMuslimHub': 'নওমুসলিম ১০ ছাড়িয়েছে! অগ্রগতি থামাতে না চাইলে একটি নওমুসলিম সহায়তা কেন্দ্র গড়ুন।',
  'pulse.waqfTip': 'ভাড়াযোগ্য প্লটে ওয়াকফ দোকান, বেকারি বা আবাসন গড়ুন যাতে দৈনিক ওয়াকফ আয়ে খরচ চলে।',
  'pulse.ikhlas100': '১০০% ইখলাস অর্জিত! এই সিনারিওতে গ্র্যান্ড জামে মসজিদে স্থায়ী ৭৫% ছাড় চালু হয়েছে।',
  'pulse.ramadanSoon': 'রমযান (৯ম মাস) আসছে! ইফতার প্যান্ডেল প্রস্তুত রাখুন এবং মসজিদগুলো চালু রাখুন।',
  'pulse.weatherRelief': 'বৈরী আবহাওয়া চলছে! ত্রাণ ডিপো, পানির কেন্দ্র ও চিকিৎসা কেন্দ্রে ২.৫× আস্থা ও জনপ্রিয়তা মিলবে।',
  'pulse.lowFunds': 'তহবিল কমে আসছে। অপ্রয়োজনীয় স্থাপনা সাময়িক স্থগিত করুন অথবা ০% সুদে কর্জে হাসানা নিন।',
  'pulse.printRoomSynergy': 'পরামর্শ: প্রকাশনা ও মিডিয়া কক্ষ শহরের দাওয়াহ খরচ ২৫% কমায় এবং সুফল ৩৫% বাড়ায়।',
  'pulse.bakerySynergy': 'পরামর্শ: ওয়াকফ বেকারি কাছের খাদ্য তাঁবু ও ইফতার প্যান্ডেলের সরবরাহ খরচ ৪০% কমায়।',

  // Principles / How-to-Play Guide
  'guide.title': 'মূলনীতি ও খেলার নিয়ম',
  'guide.p1Title': '১. লোকদেখানোর (রিয়া) চেয়ে ইখলাস বড়',
  'guide.p1Body': 'আগে এলাকার মৌলিক প্রয়োজন মেটান। ১০০% ইখলাস অর্জন করলে গ্র্যান্ড জামে মসজিদ ৭৫% ছাড়ে নির্মিত হয়।',
  'guide.p2Title': '২. বক্তৃতার আগে খিদমত ও সেবা',
  'guide.p2Body': 'সন্দিহান এলাকায় (< ২৫% আস্থা) খাদ্য, পানি, চিকিৎসা ও ত্রাণ সেবার মাধ্যমে আস্থা তৈরির পর দাওয়াহ ফলপ্রসূ হয়।',
  'guide.p3Title': '৩. জমি ও স্থাপনার ৩টি নমনীয় মাধ্যম',
  'guide.p3Body': 'উন্মুক্ত জমি, ১×১/২×২/৩×৩ ওয়াকফ প্লট, অথবা শহরের চিহ্নিত দোকান ও অফিস লিজ নিয়ে সেবা চালানো যায়।',
  'guide.p4Title': '৪. ১০০% হালাল ওয়াকফ ও কর্জে হাসানা',
  'guide.p4Body': 'ওয়াকফ আয় দিয়ে খরচ চালান। জরুরি ইসলামী ব্যাংক ঋণে কোনো সুদ বা বিলম্ব ফি নেই (০% রিবা)।',

  // Step 2 Badges, Sandbox & Touch Helper Labels
  'badge.lease': 'ভাড়া',
  'badge.forRent': 'ভাড়া',
  'badge.daysLeft': '🔨 {days}দিন',
  'popup.constructionDone': 'নির্মাণ সম্পন্ন!',
  'place.buildTime': 'নির্মাণ সময়: {days} দিন',
  'sandbox.rotateBtn': 'ঘোরান (↻)',
  'sandbox.gridBtn': 'গ্রিড',
  'sandbox.overlayBtn': 'এলাকা',
  'sandbox.popupsBtn': 'পপআপ',
  'sandbox.ghostOff': 'প্রিভিউ: বন্ধ',
  'sandbox.ghostSize': 'প্রিভিউ: {size}',
  'controls.nudgeToggle': 'প্যান প্যাড',
  'popup.pop': '+{val} জনপ্রিয়তা',
  'popup.trust': '+{val}% আস্থা',
  'popup.ikhlas100': '১০০% ইখলাস!',

  // Step 3 Build Dock & Placement Confirmation
  'sandbox.ikhlas100Toggle': '১০০% ইখলাস',
  'sandbox.advanceDay': '+১ দিন',
  'sandbox.removeSelected': 'অপসারণ / লিজ শেষ',
  'sandbox.ikhlasDiscountBadge': '৭৫% ছাড়',
  'sandbox.eventExpiredToast': '{name} গুটিয়ে নেওয়া হয়েছে; জমি পূর্বাবস্থায় ফিরেছে।',
  'sandbox.eventBuiltToast': '{name} নির্ধারিত ({days} দিন সক্রিয়)।',
  'sandbox.waqfIncomeShort': '+{income}/দিন ওয়াকফ',
  'sandbox.tapToPlaceHint': 'প্রিভিউ দেখতে হাইলাইট করা যেকোনো টাইলে ট্যাপ করুন।',

  // Step 6 Polished UI
  'menu.continueSub': '{scenario} • {month} দিন {day}',
  'menu.endlessProgress': '{done}/১৩টি সিনারিও সম্পন্ন',
  'menu.endlessReady': 'আনলক হয়েছে — খেলার জন্য প্রস্তুত',
  'menu.chooseDifficulty': 'কঠিনতার ধরন নির্বাচন করুন',
  'menu.districtsLabel': 'এলাকাসমূহ',
  'menu.downloadApk': 'অ্যান্ড্রয়েড APK ডাউনলোড (v2.6.0)',

  'hud.goalsShort': 'লক্ষ্য {done}/{total}',
  'hud.goalsEndless': 'অন্তহীন',
  'hud.ikhlas100Pill': '৭৫% ছাড়',
  'hud.ratePerDay': '{val}/দিন',
  'hud.percentPerDay': '{val}%/দিন',
  'hud.storefrontOk': 'দোকান লিজযোগ্য',
  'hud.storefrontShort': 'লিজযোগ্য',
  'hud.buildDaysShort': '⏱ {days}দি',
  'hud.ikhlasGrandHint': '১০০% ইখলাস → ৭৫% ছাড়',
  'hud.upkeepShort': '-{cost}/দিন',
  'hud.phaseCountdown': '{time}',

  'place.warn.lowTrustDetail': 'সতর্কতা: এলাকার আস্থা {trust}% (<{min}%) — প্রতিরোধের মুখে পড়তে পারে।',
  'place.warn.noiseSuburbs': 'সতর্কতা: উচ্চ শব্দ শান্ত আবাসিক এলাকায় পৌঁছাচ্ছে।',
  'eventModal.revertNote': 'আয়োজন শেষে ব্যবহৃত সব টাইল স্বয়ংক্রিয়ভাবে আগের উন্মুক্ত জমি বা খালি প্লটে ফিরে যাবে।',

  'inspect.districtTrust': '{district} • {trust} আস্থা',
  'inspect.financials': 'দৈনিক হিসাব',
  'inspect.upkeepLine': 'দৈনিক খরচ: {cost}/দিন',
  'inspect.leaseLine': 'দৈনিক ভাড়া ও খরচ: {cost}/দিন',
  'inspect.waqfLine': 'ওয়াকফ আয়: +{income}/দিন',
  'inspect.synergyBakery': 'ওয়াকফ বেকারি সমন্বয় (-৪০% খাদ্য খরচ)',
  'inspect.synergyPrint': 'প্রকাশনা কক্ষ সমন্বয় (-২৫% খরচ, +৩৫% দাওয়াহ)',
  'inspect.statsTitle': 'কমিউনিটি অবদান',
  'inspect.statOldCap': 'নামাজ / স্থানীয় মুসলিম ধারণক্ষমতা: {val}',
  'inspect.statNewCap': 'নওমুসলিম সহায়তা ধারণক্ষমতা: {val}',
  'inspect.statPop': 'জনপ্রিয়তা: +{val}/দিন',
  'inspect.statTrust': 'আস্থার প্রভাব: +{val}%/দিন',
  'inspect.speakerVolume': 'মাইকের শব্দের মাত্রা',
  'inspect.volShort.low': 'মৃদু',
  'inspect.volShort.balanced': 'সুষম',
  'inspect.volShort.loud': 'উচ্চ',
  'inspect.demolishWithSalvage': 'অপসারণ (+{salvage} ফেরত)',
  'inspect.confirmAction': 'নিশ্চিত করতে আবার ট্যাপ করুন',
  'inspect.leasablePrefix': 'লিজযোগ্য {name}',
  'inspect.leasableHint': 'লিজযোগ্য শহরের দোকান — ডক থেকে যেকোনো ১×১ ইনডোর স্থাপনা বেছে নিন।',
  'inspect.vacantLotHint': 'ওয়াকফ / ভাড়া প্লট — এখানে ওয়াকফ সম্পদ বা স্থাপনা গড়ে তুলুন।',
  'inspect.cityDevLotHint': 'নগর উন্নয়ন প্লট — সময়ের সাথে এখানে শহরের নতুন স্থাপনা গড়ে উঠবে।',

  'settings.overlaysTitle': 'ম্যাপ ওভারলে',
  'settings.saveCampaignTitle': 'সংরক্ষণ ও ক্যাম্পেইন',
  'pulse.empty': 'সব এলাকা শান্ত ও স্থিতিশীল। ওয়াকফ ও নিষ্ঠাবান সেবা অব্যাহত রাখুন।',
  'bank.borrowBtn': 'কর্জে হাসানা নিন ({amount})',
  'guide.modesTitle': '৫. ক্যালেন্ডার ও ৪-ফ্রেম চক্র',
  'guide.modesBody': 'স্থাপনাগুলো ১–১০ দিনে নির্মিত হয়, দিন/রাত বদলায় এবং মসজিদ, খাদ্য, ইফতার ও বেকারি জুমুআ বা রমযানে ব্যস্ত রূপ ধারণ করে।',

  // v2.1 Orientation Guard & Interactive Tutorial (Scenario 0)
  'orientation.title': 'অনুগ্রহ করে ফোনটি আড়াআড়ি (Landscape) ধরুন',
  'orientation.desc': 'শহর নির্মাণ ও পরিচালনার জন্য ল্যান্ডস্কেপ মোড প্রযোজ্য।',
  'tutorial.welcomeTitle': 'স্বাগতম — খিদমতের প্রথম পাঠ',
  'tutorial.welcomeDesc': 'দাওয়াহ গেমে নতুন? একটি মফস্বল শহরে ৬ ধাপের সহজ ইন্টারেক্টিভ পাঠ দিয়ে সেবা, ভাড়া, ওয়াকফ ও নীতি শিখুন।',
  'tutorial.welcomeMenu': 'মূল মেনু',
  'tutorial.skipToS1': 'সিনারিও ১-এ যান',
  'tutorial.startBtn': 'টিউটোরিয়াল শুরু (সিনারিও ০)',
  'tutorial.stepCounter': 'ধাপ {step}/{total}',
  'tutorial.skipBtn': 'বাদ দিন',
  'tutorial.nextBtn': 'পরবর্তী →',
  'tutorial.finishBtn': 'সম্পন্ন করুন',
  'tutorial.s1.title': 'শহর ঘুরে দেখুন (ক্যামেরা)',
  'tutorial.s1.body': 'ড্র্যাগ করে শহর ঘোরান এবং পিঞ্চ বা স্ক্রল করে জুম করুন। এগোতে যেকোনো সময় পরবর্তী চাপুন।',
  'tutorial.s1.pending': 'ম্যাপটি ড্র্যাগ ও জুম করে দেখুন।',
  'tutorial.s1.pannedNeedZoom': 'প্যান হয়েছে! এবার পিঞ্চ বা স্ক্রল করে জুম করুন।',
  'tutorial.s1.zoomedNeedPan': 'জুম হয়েছে! এবার ড্র্যাগ করে প্যান করুন।',
  'tutorial.s1.done': 'চমৎকার! ক্যামেরা নিয়ন্ত্রণ সম্পন্ন — পরবর্তী চাপুন।',
  'tutorial.s2.title': 'আগে সেবা: বিশুদ্ধ পানি',
  'tutorial.s2.bodyBuild': 'নির্মাণ (🔨) চাপুন, খিদমত (Charity) খুলুন, বিশুদ্ধ পানি স্টেশন বেছে নিন এবং রাস্তার পাশের চিহ্নিত ফাঁকা জমিতে বসান।',
  'tutorial.s2.bodySpeed': 'এবার ২× গতি চাপুন এবং ২ দিনের নির্মাণ শেষ হয়ে আস্থা বাড়তে দেখুন।',
  'tutorial.s2.bodyDone': 'বিশুদ্ধ পানি স্টেশন চালু হয়েছে এবং আস্থা বাড়াচ্ছে!',
  'tutorial.s2.pendingBuild': 'চিহ্নিত টাইলে বিশুদ্ধ পানি স্টেশন স্থাপন করুন।',
  'tutorial.s2.pendingComplete': 'নির্মাণ শেষ হওয়ার অপেক্ষা (২× গতি চেষ্টা করুন)।',
  'tutorial.s2.done': 'সম্পন্ন! এবার দোকান ভাড়ার ধাপ।',
  'tutorial.s3.title': 'দোকান ভাড়া (মুসাল্লা)',
  'tutorial.s3.body': 'নির্মাণ (🔨) চাপুন, মসজিদ খুলুন, কর্নার মুসাল্লা (লিজযোগ্য) বেছে নিন এবং ভাড়া (LEASE) চিহ্নিত রাস্তার পাশের দোকানটি ভাড়া নিন।',
  'tutorial.s3.pending': 'চিহ্নিত দোকানটি ভাড়া নিন বা ফাঁকা জমিতে বসান।',
  'tutorial.s3.done': 'মুসাল্লা প্রতিষ্ঠিত হয়েছে!',
  'tutorial.s4.title': 'ওয়াকফ টেকসই আয়',
  'tutorial.s4.body': 'নির্মাণ (🔨) চাপুন, ওয়াকফ খুলুন, ওয়াকফ কর্নার দোকান বেছে নিন এবং ঘেরা খালি ওয়াকফ প্লট ভাড়া নিন। স্থায়ী হালাল আয় দৈনিক খরচ সামলাবে।',
  'tutorial.s4.pending': 'ঘেরা খালি প্লটে ওয়াকফ কর্নার দোকান স্থাপন করুন।',
  'tutorial.s4.done': 'ওয়াকফ আয় এখন বাড়ছে!',
  'tutorial.s5.title': 'নীতি: আস্থা, ইখলাস ও কর্জে হাসানা',
  'tutorial.s5.body': 'বড় আয়োজনের আগে নীরব সেবা ইখলাসকে রিয়া থেকে রক্ষা করে। ১০০% ইখলাসে গ্র্যান্ড জামে মসজিদে ৭৫% ছাড় পাবেন। জরুরি তহবিলের জন্য ইসলামী ব্যাংক ০% সুদে কর্জে হাসানা দেয়।',
  'tutorial.s5.status': 'চিহ্নিত ঘরগুলো দেখে নিয়ে পরবর্তী চাপুন।',
  'tutorial.s6.title': 'কোমল দাওয়াহ ও সমাপ্তি',
  'tutorial.s6.bodyBuild': 'নির্মাণ (🔨) চাপুন, দাওয়াহ খুলুন, দাওয়াহ বই স্টল বেছে নিন এবং আস্থা বাড়ার পর বাণিজ্যিক গলির পাশে চিহ্নিত জমিতে বসান।',
  'tutorial.s6.bodySpeed': '২× গতি চেপে নির্মাণ শেষ করুন এবং জনপ্রিয়তা ও আগ্রহ বাড়তে দেখুন!',
  'tutorial.s6.bodyDone': 'আলহামদুলিল্লাহ! সব প্রাথমিক স্থাপনা চালু হয়েছে।',
  'tutorial.s6.pendingBuild': 'চিহ্নিত টাইলে দাওয়াহ বই স্টল স্থাপন করুন।',
  'tutorial.s6.pendingComplete': 'নির্মাণ শেষ হচ্ছে — ২× গতি চেষ্টা করুন।',
  'tutorial.s6.done': 'সিনারিও ১-এর জন্য প্রস্তুত!',

  // v2.2 Credits & Transparency (Fi Sabilillah — Strictly Anonymous)
  'credits.title': 'কৃতজ্ঞতা ও স্বচ্ছতা',
  'credits.s1Title': '১. উদ্দেশ্য ও নিয়ত (ফী সাবীলিল্লাহ)',
  'credits.s1Body': 'এই গেমটি সম্পূর্ণরূপে মহান আল্লাহ তাআলার সন্তুষ্টির উদ্দেশ্যে (ফী সাবীলিল্লাহ) একটি পরিচ্ছন্ন ও নৈতিক খিদমত, ওয়াকফ ও দাওয়াহ সিমুলেশন হিসেবে তৈরি — এখানে কোনো আর্থিক লাভ, বিজ্ঞাপন, পেইড আইটেম, সুদ (রিবা), সঙ্গীত কিংবা প্রাণীর ছবি (তাসওয়ীর) নেই।',
  'credits.s2Title': '২. এআই ও কোড-নির্ভর তৈরির স্বচ্ছ ঘোষণা',
  'credits.s2Body': 'এই গেমের অ্যাপ্লিকেশন কোড, প্রসিডিউরাল আইসোমেট্রিক ভূমি, খাল/সেতু, পিক্সেল আবহাওয়া ও পানির ফোঁটা, ওয়েব অডিও এপিআই-নির্ভর সঙ্গীতমুক্ত ফোলি শব্দ এবং ভবনের মূল চিত্রকর্ম (পাইথন Pillow / NumPy / SciPy অটোমেটেড পাইপলাইনে ডুয়াল-রেজোলিউশন পিক্সেল-আর্ট স্ট্রিপে রূপান্তরিত) Google Gemini ও Antigravity CLI-সহ এআই এবং কোড জেনারেশন টুল দিয়ে তৈরি।',
  'credits.s3Title': '৩. ওপেন-সোর্স ও কারিগরি টুলসের স্বীকৃতি',
  'credits.s3Item1': 'PixiJS v8 — MIT লাইসেন্সড WebGL 2D GPU রেন্ডারার (নিয়ারেস্ট-নেইবার পিক্সেল ব্যাচিং ও চাঙ্কড টেরেইন বেকিং)।',
  'credits.s3Item2': 'Capacitor (@capacitor/core, @capacitor/android, @capacitor/cli) — অ্যান্ড্রয়েড APK প্যাকেজিংয়ের জন্য MIT লাইসেন্সড ফ্রেমওয়ার্ক।',
  'credits.s3Item3': 'Python 3 সহ Pillow, NumPy ও SciPy — ডুয়াল-রেজোলিউশন স্প্রাইট স্ট্রিপ তৈরির ওপেন-সোর্স ইমেজ প্রসেসিং টুল।',
  'credits.s3Item4': 'প্রগ্রেসিভ ওয়েব অ্যাপ সার্ভিস ওয়ার্কার ও ম্যানিফেস্ট — অফলাইন ক্যাশিং ও ল্যান্ডস্কেপ-প্রধান মোবাইল সমর্থন।',
  'credits.s3Item5': 'সিস্টেম ল্যাটিন ও বাংলা ফন্ট স্ট্যাক (Noto Sans Bengali / Hind Siliguri ফলব্যাক) — পরিচ্ছন্ন দ্বিভাষিক লিপি।',
  'credits.s3Item6': 'HTML5 Canvas 2D ও Web Audio API — প্রসিডিউরাল টাইল তৈরি ও রিয়েল-টাইম নয়েজ-ভিত্তিক সঙ্গীতমুক্ত ফোলি শব্দের ওপেন ওয়েব স্ট্যান্ডার্ড।',

  // v2.2 Custom Scenario Hub, 4-Tab Editor & Share I/O
  'hub.title': 'কাস্টম সিনারিও ও নির্মাতা',
  'hub.createNew': '+ নতুন সিনারিও তৈরি',
  'hub.importBtn': 'ইমপোর্ট (.json / শেয়ার কোড)',
  'hub.savedListTitle': 'আমার সংরক্ষিত ও ইমপোর্ট করা সিনারিও',
  'hub.empty': 'কোনো কাস্টম সিনারিও নেই। নতুন তৈরি করুন বা শেয়ার কোড ইমপোর্ট করুন!',
  'hub.play': 'খেলুন',
  'hub.edit': 'সম্পাদনা',
  'hub.share': 'শেয়ার',
  'hub.duplicate': 'কপি',
  'hub.delete': 'মুছুন',
  'hub.confirmDelete': 'নিশ্চিত করতে আবার চাপুন',
  'hub.statsLine': '{size}×{size} • {goals}টি লক্ষ্য • {rules}টি নিয়ম',

  'editor.exit': 'বের হন',
  'editor.modePaint': 'আঁকুন',
  'editor.modePan': 'ঘোরান',
  'editor.zonesToggle': 'এলাকা',
  'editor.undo': '↶ পূর্বাবস্থা',
  'editor.save': 'সংরক্ষণ',
  'editor.export': 'এক্সপোর্ট',
  'editor.testPlay': '▶ টেস্ট প্লে',
  'editor.returnToEditor': '✎ সিনারিও এডিটরে ফিরুন',
  'editor.tab.map': 'ম্যাপ',
  'editor.tab.setup': 'সেটআপ',
  'editor.tab.goals': 'লক্ষ্য',
  'editor.tab.logic': 'লজিক',
  'editor.tpl.blank_meadow': 'ফাঁকা মাঠ',
  'editor.tpl.crossroads_mofussil': 'চৌরাস্তা মফস্বল',
  'editor.tpl.canal_ghat_town': 'খাল ও ঘাট শহর',
  'editor.tpl.dense_urban_grid': 'ঘন নগর গ্রিড',
  'editor.applyTemplate': 'তৈরি',
  'editor.templateApplied': 'প্রাথমিক ম্যাপ তৈরি হয়েছে।',
  'editor.terrainBrushes': 'ভূমি ও প্লট ব্রাশ',
  'editor.zoneBrushes': 'এলাকা নির্ধারণ ব্রাশ',
  'editor.brush.empty_land': 'ঘাস',
  'editor.brush.road': 'রাস্তা',
  'editor.brush.water': 'খাল',
  'editor.brush.sea': 'সাগর',
  'editor.brush.plaza': 'চত্বর',
  'editor.brush.vacant_lot': 'ওয়াকফ প্লট',
  'editor.brush.city_dev_lot': 'উন্নয়ন প্লট',
  'editor.brush.eraser': 'মুছুন',
  'editor.stampPalette': '৭১-স্প্রাইট স্ট্যাম্প প্যালেট',
  'editor.filter.bd': 'বাংলা',
  'editor.filter.city': 'শহর',
  'editor.filter.civic': 'নাগরিক',
  'editor.filter.nature': 'প্রকৃতি ও উপকূল',
  'editor.filter.player': 'স্থাপনা',
  'editor.stampLeasable': 'লিজযোগ্য',
  'editor.stampBuildDays': 'নির্মাণ দিন:',
  'editor.undoneToast': 'শেষ পরিবর্তন বাতিল হয়েছে।',
  'editor.savedToast': 'সিনারিও সংরক্ষিত হয়েছে!',
  'editor.errOverlap': 'রাস্তা, খাল বা দখলকৃত টাইলে বসানো যাবে না।',
  'editor.titleEn': 'শিরোনাম (ইংরেজি)',
  'editor.titleBn': 'শিরোনাম (বাংলা)',
  'editor.briefEn': 'মিশন বিবরণ (ইংরেজি)',
  'editor.briefBn': 'মিশন বিবরণ (বাংলা)',
  'editor.startingMonth': 'শুরুর হিজরি মাস',
  'editor.unlockMode': 'স্থাপনা আনলক পদ্ধতি',
  'editor.unlock.standard': 'সাধারণ জনপ্রিয়তা',
  'editor.unlock.starter6': 'শুধু প্রাথমিক ৬টি',
  'editor.unlock.custom': 'কাস্টম তালিকা',
  'editor.goal.popularity': 'জনপ্রিয়তা >=',
  'editor.goal.trust': 'সমাজের আস্থা >= %',
  'editor.goal.minDistrictTrust': 'সব এলাকার আস্থা >= %',
  'editor.goal.oldMuslims': 'স্থানীয় মুসলিম >=',
  'editor.goal.newMuslims': 'নওমুসলিম >=',
  'editor.goal.waqfSelfSufficient': 'ওয়াকফ স্বনির্ভরতা',
  'editor.goal.requiredBuildings': 'প্রয়োজনীয় সক্রিয় স্থাপনা',
  'editor.addBuildingGoal': 'স্থাপনা লক্ষ্য যোগ করুন',
  'editor.std.maintainIkhlas': 'ইখলাস বজায়  (%)',
  'editor.std.timeLimit': 'সময়সীমা (দিন)',
  'editor.timeLimitBadge': '⏱ {days}দি বাকি',
  'editor.goalTimeLimit': '{target} দিনের মধ্যে জয় (দিন {cur}/{target})',
  'editor.logicIntro': 'নিরাপদ WHEN → THEN নিয়মাবলী (সর্বোচ্চ ১২টি, কোনো কোড এক্সিকিউশন নেই)।',
  'editor.ruleLabel': 'নিয়ম',
  'editor.addRule': 'নতুন নিয়ম যোগ করুন',
  'editor.noticeEnPlaceholder': 'কাস্টম বার্তা (EN)',
  'editor.noticeBnPlaceholder': 'কাস্টম বার্তা (BN)',
  'editor.repeat.once': 'একবার',
  'editor.repeat.yearly': 'বার্ষিক',
  'editor.trig.day_eq': 'যখন দিন ==',
  'editor.trig.trust_gte': 'যখন আস্থা >= %',
  'editor.trig.trust_lte': 'যখন আস্থা <= %',
  'editor.trig.ikhlas_gte': 'যখন ইখলাস >= %',
  'editor.trig.ikhlas_lte': 'যখন ইখলাস <= %',
  'editor.trig.funds_lte': 'যখন তহবিল <= $',
  'editor.trig.funds_gte': 'যখন তহবিল >= $',
  'editor.trig.old_muslims_gte': 'যখন স্থানীয় মুসলিম >=',
  'editor.trig.new_muslims_gte': 'যখন নওমুসলিম >=',
  'editor.trig.building_completed': 'যখন স্থাপনা সম্পন্ন',
  'editor.trig.ramadan_start': 'যখন রমযান মাস শুরু',
  'editor.act.show_notice': 'তখন কাস্টম বার্তা দেখান',
  'editor.act.set_weather': 'তখন আবহাওয়া পরিবর্তন',
  'editor.act.shift_funds': 'তখন তহবিল পরিবর্তন (+/-)',
  'editor.act.shift_trust': 'তখন আস্থা পরিবর্তন (+/- %)',
  'editor.act.shift_ikhlas': 'তখন ইখলাস পরিবর্তন (+/- %)',
  'editor.act.unlock_building': 'তখন স্থাপনা আনলক',
  'editor.act.spawn_city_construction': 'তখন শহরে নির্মাণ শুরু',
  'editor.weather.monsoon': 'বর্ষা বর্ষণ',
  'editor.weather.cold_snap': 'শৈত্যপ্রবাহ',
  'editor.weather.heatwave': 'তাপপ্রবাহ',
  'editor.weather.clear': 'পরিষ্কার আকাশ',

  'io.importTitle': 'সিনারিও ইমপোর্ট করুন',
  'io.importFileLabel': 'পদ্ধতি ১: .dawah.json / .json ফাইল বেছে নিন',
  'io.importCodeLabel': 'পদ্ধতি ২: শেয়ার কোড পেস্ট করুন (DAWAH1:...)',
  'io.validateBtn': 'যাচাই করুন',
  'io.confirmImport': 'খেলুন',
  'io.playBtn': 'খেলুন',
  'io.stagedFileStatus': 'নির্বাচিত: {filename} — যাচাই করতে Validate চাপুন।',
  'io.chooseFileFirstErr': 'অনুগ্রহ করে প্রথমে একটি .json বা .dawah.json ফাইল নির্বাচন করুন।',
  'io.previewSummary': '{title} ({size}×{size} • {goals}টি লক্ষ্য) — যাচাই সফল! শুরু করতে খেলুন চাপুন।',
  'io.importedToast': 'সিনারিও সফলভাবে ইমপোর্ট হয়েছে!',
  'io.exportTitle': 'সিনারিও এক্সপোর্ট ও শেয়ার',
  'io.downloadFile': '.dawah.json ডাউনলোড',
  'io.shareFile': 'ফাইল শেয়ার',
  'io.copyCode': 'শেয়ার কোড কপি',
  'io.copiedToast': 'শেয়ার কোড কপি হয়েছে!',
  'io.fileSavedToast': 'সিনারিও ফাইল সংরক্ষিত হয়েছে!',
  'io.chooseFileBtn': '.dawah.json ফাইল বেছে নিন',
  'io.nativeSavedToast': '{filename} সংরক্ষিত হয়েছে ({dir})!',
  'io.nativeShareBtn': 'ফাইলটি শেয়ার করুন',
  'io.shareDialogTitle': 'দাওয়াহ সিনারিও শেয়ার করুন',
  'io.importEmptyErr': 'অনুগ্রহ করে প্রথমে একটি .json বা .dawah.json ফাইল নির্বাচন করুন।',
};

export const TRANSLATIONS = Object.freeze({
  [LANGUAGES.EN]: Object.freeze(EN),
  [LANGUAGES.BN]: Object.freeze(BN),
});

// ---------------------------------------------------------------------------
// Translation Lookup, Interpolation & Reactive Language Switching
// ---------------------------------------------------------------------------

export function t(key, params = null, lang = currentLanguage) {
  const dict = TRANSLATIONS[lang] || TRANSLATIONS[DEFAULT_LANGUAGE];
  let str = dict[key];
  if (str === undefined) {
    str = TRANSLATIONS[DEFAULT_LANGUAGE][key];
  }
  if (str === undefined) {
    return key;
  }
  if (params && typeof params === 'object') {
    for (const [pKey, pVal] of Object.entries(params)) {
      const formattedVal =
        typeof pVal === 'number' && lang === LANGUAGES.BN
          ? toBanglaDigits(pVal)
          : String(pVal);
      str = str.replaceAll(`{${pKey}}`, formattedVal);
    }
  }
  return str;
}

export function getLanguage() {
  return currentLanguage;
}

export function setLanguage(lang, { persist = true } = {}) {
  const normalized = lang === LANGUAGES.BN ? LANGUAGES.BN : LANGUAGES.EN;
  const changed = normalized !== currentLanguage;
  currentLanguage = normalized;

  if (persist && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage quota / private mode failures
    }
  }

  if (typeof document !== 'undefined') {
    applyDomTranslations(document);
  }

  if (changed) {
    for (const fn of listeners) {
      try {
        fn(normalized);
      } catch (err) {
        console.error('i18n listener error:', err);
      }
    }
  }

  return currentLanguage;
}

export function toggleLanguage() {
  return setLanguage(currentLanguage === LANGUAGES.EN ? LANGUAGES.BN : LANGUAGES.EN);
}

export function onLanguageChange(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function applyDomTranslations(root = typeof document !== 'undefined' ? document : null) {
  if (!root) return;
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = currentLanguage;
    document.documentElement.setAttribute('data-lang', currentLanguage);
    document.body?.classList?.toggle('lang-bn', currentLanguage === LANGUAGES.BN);
  }

  const elements = root.querySelectorAll('[data-i18n]');
  for (const el of elements) {
    const key = el.getAttribute('data-i18n');
    if (key) {
      el.textContent = t(key);
    }
  }
}

export function initI18n() {
  let initial = DEFAULT_LANGUAGE;
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === LANGUAGES.EN || saved === LANGUAGES.BN) {
        initial = saved;
      }
    } catch {
      // Ignore storage errors
    }
  }
  setLanguage(initial, { persist: false });
  return currentLanguage;
}

export function verifyI18nIntegrity() {
  const enKeys = Object.keys(EN);
  const bnKeys = Object.keys(BN);
  const enSet = new Set(enKeys);
  const bnSet = new Set(bnKeys);

  const missingInBn = enKeys.filter((k) => !bnSet.has(k));
  const missingInEn = bnKeys.filter((k) => !enSet.has(k));
  const emptyInEn = enKeys.filter((k) => typeof EN[k] !== 'string' || EN[k].trim() === '');
  const emptyInBn = bnKeys.filter((k) => typeof BN[k] !== 'string' || BN[k].trim() === '');

  const valid =
    missingInBn.length === 0 &&
    missingInEn.length === 0 &&
    emptyInEn.length === 0 &&
    emptyInBn.length === 0;

  return {
    valid,
    enCount: enKeys.length,
    bnCount: bnKeys.length,
    missingInBn,
    missingInEn,
    emptyInEn,
    emptyInBn,
  };
}
