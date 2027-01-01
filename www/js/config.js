/**
 * Global configuration constants for Islamic Community & Dawah Tycoon v2.3.0.
 * Pure ES6 module — zero side effects, zero audio, strict 71-sprite dual-resolution catalog.
 */

export const GAME_VERSION = '2.7.0';
export const ALLOW_DEV_UNLOCK_ALL = false;
export const STORAGE_KEY_PREFIX = 'icdt_v1_';

// Dual-resolution configuration ('hd' 2x default, 'retro' 1x classic)
export const RESOLUTION_MODES = Object.freeze({
  HD: 'hd',
  RETRO: 'retro',
});
export const DEFAULT_RESOLUTION_MODE = RESOLUTION_MODES.HD;

// Budget Android & All-Phone Graphics Quality tiers (DPR cap + pooled particle budget)
export const GRAPHICS_QUALITY_MODES = Object.freeze({
  LOW: 'low',
  BALANCED: 'balanced',
  HIGH: 'high',
});

export function normalizeGraphicsQuality(mode) {
  if (mode === GRAPHICS_QUALITY_MODES.LOW) return GRAPHICS_QUALITY_MODES.LOW;
  if (mode === GRAPHICS_QUALITY_MODES.BALANCED) return GRAPHICS_QUALITY_MODES.BALANCED;
  if (mode === GRAPHICS_QUALITY_MODES.HIGH) return GRAPHICS_QUALITY_MODES.HIGH;
  return null;
}

export function detectDefaultGraphicsQuality(nav = globalThis.navigator) {
  try {
    if (!nav) return GRAPHICS_QUALITY_MODES.HIGH;
    const cores = Number(nav.hardwareConcurrency) || 0;
    const mem = Number(nav.deviceMemory) || 0;
    const ua = String(nav.userAgent || '');
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    if ((mem > 0 && mem <= 3) || (isMobile && cores > 0 && cores <= 4)) {
      return GRAPHICS_QUALITY_MODES.LOW;
    }
    if (isMobile || (cores > 0 && cores <= 4) || (mem > 0 && mem <= 4)) {
      return GRAPHICS_QUALITY_MODES.BALANCED;
    }
  } catch {
    // Fallback safely
  }
  return GRAPHICS_QUALITY_MODES.HIGH;
}

export const RESOLUTION_SPECS = Object.freeze({
  hd: Object.freeze({
    dir: 'sprites_hd',
    scale: 2,
    tileWidth: 128,
    tileHeight: 64,
  }),
  retro: Object.freeze({
    dir: 'sprites_retro',
    scale: 1,
    tileWidth: 64,
    tileHeight: 32,
  }),
});

export function getResolutionTileMetrics(mode = DEFAULT_RESOLUTION_MODE) {
  const normalized = mode === RESOLUTION_MODES.RETRO ? RESOLUTION_MODES.RETRO : RESOLUTION_MODES.HD;
  const spec = RESOLUTION_SPECS[normalized];
  return {
    mode: normalized,
    dir: spec.dir,
    scale: spec.scale,
    tileW: spec.tileWidth,
    tileH: spec.tileHeight,
    halfW: spec.tileWidth / 2,
    halfH: spec.tileHeight / 2,
  };
}

// Base 1x isometric diamond constants (kept for backward compatibility)
export const TILE_W = 64;
export const TILE_H = 32;
export const TILE_HALF_W = TILE_W / 2;
export const TILE_HALF_H = TILE_H / 2;

export const HD_TILE_W = 128;
export const HD_TILE_H = 64;

// Simulation clock timing (seconds at 1x speed: 20s Morning + 20s Night = 40s per day)
export const MORNING_DURATION_SEC = 20;
export const NIGHT_DURATION_SEC = 20;
export const FULL_DAY_DURATION_SEC = MORNING_DURATION_SEC + NIGHT_DURATION_SEC;

export const DAY_PHASES = Object.freeze({
  MORNING: 'morning',
  NIGHT: 'night',
});

export const SPEED_PAUSED = 0;
export const SPEED_NORMAL = 1;
export const SPEED_DOUBLE = 2;
export const SPEED_QUAD = 4;
export const SPEED_MULTIPLIERS = Object.freeze([
  SPEED_PAUSED,
  SPEED_NORMAL,
  SPEED_DOUBLE,
  SPEED_QUAD,
]);

// Simplified 12-Month Islamic Calendar (7 days per month; Day 7 = Jumu'ah, Month 9 = Ramadan)
export const MONTHS_PER_YEAR = 12;
export const DAYS_PER_MONTH = 7;
export const JUMUAH_DAY = 7;
export const RAMADAN_MONTH = 9;
export const SHAWWAL_MONTH = 10;
export const DHUL_HIJJAH_MONTH = 12;
export const EID_AL_FITR_DAY = 1; // 1st Shawwal
export const EID_AL_ADHA_DAY = 3; // 10th Dhul-Hijjah mapped onto 7-day Hijri month
export const MAHALLA_EID_MUSLIM_PCT_THRESHOLD = 80;

export const MONTH_KEYS = Object.freeze([
  'muharram',
  'safar',
  'rabi_al_awwal',
  'rabi_al_thani',
  'jumada_al_awwal',
  'jumada_al_thani',
  'rajab',
  'shaban',
  'ramadan',
  'shawwal',
  'dhul_qadah',
  'dhul_hijjah',
]);

export const WEEKDAY_KEYS = Object.freeze([
  'saturday',
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'jumuah',
]);

// 4-frame sprite strip convention (0: construction, 1: day, 2: night, 3: busy)
export const FRAME_INDEX = Object.freeze({
  CONSTRUCTION: 0,
  DAY: 1,
  NIGHT: 2,
  BUSY: 3,
});

export const FRAME_STATES = Object.freeze([
  'construction',
  'day',
  'night',
  'busy',
]);

// 2-frame nature & landmark strip convention (0: day, 1: night)
export const FRAME_STATES_2 = Object.freeze([
  'day',
  'night',
]);

export const BUSY_MODES = Object.freeze({
  NEVER: 'never',
  RAMADAN: 'ramadan',
  JUMUAH_RAMADAN: 'jumuah_ramadan',
});

export const DEFAULT_BUSY_MODE_BY_KEY = Object.freeze({
  musalla: BUSY_MODES.JUMUAH_RAMADAN,
  neighborhood_masjid: BUSY_MODES.JUMUAH_RAMADAN,
  grand_masjid: BUSY_MODES.JUMUAH_RAMADAN,
  food_tent: BUSY_MODES.JUMUAH_RAMADAN,
  iftar_pavilion: BUSY_MODES.RAMADAN,
  waqf_bakery: BUSY_MODES.RAMADAN,
});

export const CONSTRUCTION_DURATION_DAYS = 1.0;

// Scaled construction duration defaults (1-10 in-game days)
export const DEFAULT_CONSTRUCTION_DAYS_BY_ID = Object.freeze({
  mahfil_stage: 1,
  iftar_pavilion: 1,
  water_station: 2,
  food_tent: 2,
  dawah_stall: 2,
  musalla: 2,
  workshop_hall: 2,
  maktab: 3,
  inquiry_desk: 3,
  relief_depot: 3,
  waqf_shop: 3,
  support_office: 3,
  library_annex: 4,
  medical_outpost: 4,
  print_room: 4,
  waqf_bakery: 4,
  new_muslim_hub: 5,
  neighborhood_masjid: 6,
  waqf_apartment: 6,
  grand_masjid: 10,
});

// 71-sprite dual-resolution catalog paths & keys (59 4-frame + 12 2-frame)
export const SPRITE_MANIFEST_URL = './assets/sprites_manifest.json';
export const ASSETS_BASE_PATH = './assets/';
export const SPRITES_BASE_PATH = './assets/sprites_hd/';

export const PLAYER_SPRITE_KEYS = Object.freeze([
  'musalla',
  'neighborhood_masjid',
  'grand_masjid',
  'maktab',
  'library_annex',
  'food_tent',
  'medical_outpost',
  'water_station',
  'relief_depot',
  'support_office',
  'dawah_stall',
  'inquiry_desk',
  'new_muslim_hub',
  'print_room',
  'mahfil_stage',
  'iftar_pavilion',
  'workshop_hall',
  'waqf_shop',
  'waqf_apartment',
  'waqf_bakery',
]);

export const LOT_SPRITE_KEYS = Object.freeze([
  'vacant_lot',
  'construction_stage',
]);

export const CITY_SPRITE_KEYS = Object.freeze([
  'city_apartment',
  'city_office',
  'city_shop',
  'city_park',
  'bd_tong_stall',
  'bd_mudir_dokan',
  'bd_rickshaw_stand',
  'bd_tin_shed_house',
  'bd_kacha_bazar',
  'bd_tailor_laundry',
  'bd_pharmacy_corner',
  'bd_biryani_hotel',
  'bd_pukur_ghat',
  'bd_botgach_chattar',
  'city_house_suburban',
  'city_dhaka_flat',
  'city_old_town_bari',
  'city_tenement_row',
  'city_duplex_villa',
  'city_student_mess',
  'city_office_tall',
  'city_shopping_arcade',
  'city_university_hall',
  'city_bookstore_shop',
  'city_town_hall',
  'city_bus_stop',
  'city_parking_lot',
  'city_warehouse_godown',
  'city_plaza_fountain',
  'city_tree_grove',
  'city_flower_garden',
  'city_water_tower',
  'city_electric_substation',
  'city_waste_depot',
  'city_police_thana',
  'city_community_center',
  'city_open_maath',
  'city_chattar_clock',
]);

export const NATURE_SPRITE_KEYS = Object.freeze([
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

export const NATURE_LANDSCAPE_SPRITE_KEYS = Object.freeze([
  ...NATURE_SPRITE_KEYS,
  'city_park',
  'city_tree_grove',
  'city_flower_garden',
  'city_open_maath',
  'bd_pukur_ghat',
  'bd_botgach_chattar',
]);

const NATURE_LANDSCAPE_SET = new Set(NATURE_LANDSCAPE_SPRITE_KEYS);

export const RAW_NATURAL_TERRAINS = Object.freeze([
  'empty_land',
  'sea',
  'water',
  'canal',
]);

const RAW_NATURAL_TERRAIN_SET = new Set(RAW_NATURAL_TERRAINS);

export function isNatureLandscapeEntity(target) {
  if (!target) return false;
  if (typeof target === 'string') {
    return target.startsWith('nat_') || NATURE_LANDSCAPE_SET.has(target);
  }
  const cat = String(target.category || target.role || '').toLowerCase();
  if (cat === 'nature') return true;
  const key = String(target.spriteKey || target.defId || target.id || '');
  if (key.startsWith('nat_') || NATURE_LANDSCAPE_SET.has(key)) return true;
  if (typeof target.defId === 'string' && (target.defId.startsWith('nat_') || NATURE_LANDSCAPE_SET.has(target.defId))) {
    return true;
  }
  if (typeof target.id === 'string' && target.id.startsWith('nat_')) return true;
  return false;
}

export function isRawNaturalTerrainTile(tile) {
  if (!tile) return false;
  if (tile.isBridge) return false;
  if (
    tile.slotType === 'vacant_lot' ||
    tile.slotType === 'city_dev_lot' ||
    tile.slotType === 'empty_rent_lot'
  ) {
    return false;
  }
  if (tile.occupiedBy && !isNatureLandscapeEntity(tile.occupiedBy)) return false;
  return RAW_NATURAL_TERRAIN_SET.has(tile.terrain);
}

export const ALL_SPRITE_KEYS = Object.freeze([
  ...PLAYER_SPRITE_KEYS,
  ...LOT_SPRITE_KEYS,
  ...CITY_SPRITE_KEYS,
  ...NATURE_SPRITE_KEYS,
]);

export const LEASABLE_STOREFRONT_KEYS = Object.freeze([
  'city_shop',
  'city_office',
  'bd_mudir_dokan',
  'city_bookstore_shop',
  'bd_pharmacy_corner',
  'bd_tailor_laundry',
]);

export const CITY_2X2_SPRITE_KEYS = Object.freeze([
  'bd_kacha_bazar',
  'bd_pukur_ghat',
  'city_duplex_villa',
  'city_shopping_arcade',
  'city_university_hall',
  'city_town_hall',
  'city_warehouse_godown',
  'city_community_center',
  'city_open_maath',
  'city_chattar_clock',
  'nat_hill_green',
  'nat_tea_garden',
  'nat_waterfall_cliff',
  'nat_paddy_field',
  'nat_lighthouse_pier',
  'nat_mangrove_cluster',
]);

export const CITY_3X3_SPRITE_KEYS = Object.freeze([
  'nat_mountain_peak',
]);

export const SPRITE_ALLOWED_SURFACES = Object.freeze({
  city_chattar_clock: Object.freeze(['empty_land', 'plaza']),
  nat_bamboo_grove: Object.freeze(['empty_land']),
  nat_beach_palm: Object.freeze(['empty_land', 'sea']),
  nat_hill_green: Object.freeze(['empty_land']),
  nat_lighthouse_pier: Object.freeze(['sea', 'water', 'empty_land']),
  nat_mangrove_cluster: Object.freeze(['sea', 'water', 'empty_land']),
  nat_mountain_peak: Object.freeze(['empty_land']),
  nat_paddy_field: Object.freeze(['empty_land']),
  nat_river_ghat_boat: Object.freeze(['water', 'sea', 'empty_land']),
  nat_rock_outcrop: Object.freeze(['empty_land']),
  nat_tea_garden: Object.freeze(['empty_land']),
  nat_waterfall_cliff: Object.freeze(['empty_land']),
});

export const CITY_DEV_LOT_POOLS = Object.freeze({
  commercial_hub: Object.freeze([
    'city_shop',
    'city_office',
    'city_office_tall',
    'bd_mudir_dokan',
    'bd_pharmacy_corner',
    'bd_tailor_laundry',
    'bd_biryani_hotel',
    'bd_tong_stall',
  ]),
  low_income_residential: Object.freeze([
    'bd_tin_shed_house',
    'city_tenement_row',
    'bd_mudir_dokan',
    'bd_rickshaw_stand',
    'bd_tong_stall',
    'city_apartment',
  ]),
  university_quarter: Object.freeze([
    'city_bookstore_shop',
    'city_student_mess',
    'city_bus_stop',
    'city_plaza_fountain',
    'city_office',
  ]),
  quiet_suburbs: Object.freeze([
    'city_house_suburban',
    'city_dhaka_flat',
    'city_flower_garden',
    'city_tree_grove',
    'city_park',
  ]),
  high_skepticism: Object.freeze([
    'city_old_town_bari',
    'city_apartment',
    'bd_pharmacy_corner',
    'city_bus_stop',
    'city_police_thana',
  ]),
});

// Difficulty modes
export const DIFFICULTY_MODES = Object.freeze({
  GUIDED: 'guided',
  CLASSIC: 'classic',
  HARD: 'hard',
});
export const DEFAULT_DIFFICULTY = DIFFICULTY_MODES.GUIDED;

export const HARD_MODE_STARTING_FUNDS_MULT = 0.78;
export const HARD_MODE_UPKEEP_MULT = 1.2;

// Prayer spaces & lazy-loaded HTML <img> interior illustrations (NEVER loaded into PixiJS VRAM)
export const PRAYER_SPACE_IDS = Object.freeze([
  'musalla',
  'neighborhood_masjid',
  'grand_masjid',
]);

export const PRAYER_SPACE_ALIAS_TO_CANONICAL = Object.freeze({
  musalla: 'musalla',
  corner_musalla: 'musalla',
  cornerMusalla: 'musalla',
  small_musalla: 'musalla',
  neighborhood_masjid: 'neighborhood_masjid',
  neighborhoodMasjid: 'neighborhood_masjid',
  local_masjid: 'neighborhood_masjid',
  localMasjid: 'neighborhood_masjid',
  masjid: 'neighborhood_masjid',
  community_masjid: 'neighborhood_masjid',
  grand_masjid: 'grand_masjid',
  grand_jame_masjid: 'grand_masjid',
  grandJameMasjid: 'grand_masjid',
  grandMasjid: 'grand_masjid',
  jame_masjid: 'grand_masjid',
  jameMasjid: 'grand_masjid',
});

export function normalizePrayerSpaceId(defId) {
  const key = String(defId || '').trim();
  return PRAYER_SPACE_ALIAS_TO_CANONICAL[key] || null;
}

export function isPrayerSpaceId(defId) {
  return normalizePrayerSpaceId(defId) !== null;
}

export const PERMANENT_WAQF_MASJID_IDS = Object.freeze([
  'neighborhood_masjid',
  'grand_masjid',
]);

export function isPermanentWaqfMasjidId(defId) {
  const canonical = normalizePrayerSpaceId(defId);
  return canonical === 'neighborhood_masjid' || canonical === 'grand_masjid';
}

export function isLeasedPrayerSpaceId(defId) {
  return normalizePrayerSpaceId(defId) === 'musalla';
}

export const MONTHLY_RENT_BY_ID = Object.freeze({
  musalla: 90,
  neighborhood_masjid: 0,
  grand_masjid: 0,
});

export const OFF_ROAD_TRAFFIC_MULT = 0.75;
export const OFF_ROAD_STORM_MULT = 0.65;

export const RESIDENTIAL_SPRITE_KEYS = Object.freeze([
  'city_apartment',
  'bd_tin_shed_house',
  'city_house_suburban',
  'city_dhaka_flat',
  'city_old_town_bari',
  'city_tenement_row',
  'city_duplex_villa',
  'city_student_mess',
  'waqf_apartment',
]);

export function computeDeterministicInteriorVariant(gx = 0, gy = 0) {
  const x = Math.trunc(Number(gx) || 0);
  const y = Math.trunc(Number(gy) || 0);
  return (((x * 31 + y * 17) % 3) + 3) % 3;
}

export function resolveInteriorVariantIndex(building) {
  if (
    building &&
    Number.isInteger(building.interiorVariant) &&
    building.interiorVariant >= 0 &&
    building.interiorVariant < 3
  ) {
    return building.interiorVariant;
  }
  return computeDeterministicInteriorVariant(building?.gx, building?.gy);
}

export const MASJID_INTERIORS_BY_BUILDING_ID = Object.freeze({
  musalla: Object.freeze({
    manifestKey: 'corner_musalla',
    variants: Object.freeze([
      Object.freeze({
        index: 0,
        id: 'corner_musalla_emerald_wood',
        runtimePath: 'assets/interiors/corner_musalla_emerald_wood.webp',
        themeEn: 'Emerald & Warm Timber',
        themeBn: 'সবুজ ও কাঠের কারুকাজ',
        accentHex: '#2E7D5B',
      }),
      Object.freeze({
        index: 1,
        id: 'corner_musalla_modern_teal',
        runtimePath: 'assets/interiors/corner_musalla_modern_teal.webp',
        themeEn: 'Sunlit Cream & Teal',
        themeBn: 'আলোময় ক্রিম ও টিল',
        accentHex: '#2A7B88',
      }),
      Object.freeze({
        index: 2,
        id: 'corner_musalla_terracotta_crimson',
        runtimePath: 'assets/interiors/corner_musalla_terracotta_crimson.webp',
        themeEn: 'Heritage Brick & Crimson',
        themeBn: 'ঐতিহ্যবাহী ইট ও লাল গালিচা',
        accentHex: '#9E3B33',
      }),
    ]),
  }),
  neighborhood_masjid: Object.freeze({
    manifestKey: 'neighborhood_masjid',
    variants: Object.freeze([
      Object.freeze({
        index: 0,
        id: 'neighborhood_masjid_brick_emerald',
        runtimePath: 'assets/interiors/neighborhood_masjid_brick_emerald.webp',
        themeEn: 'Pillared Hall & Emerald',
        themeBn: 'স্তম্ভযুক্ত হল ও সবুজ গালিচা',
        accentHex: '#2C7A57',
      }),
      Object.freeze({
        index: 1,
        id: 'neighborhood_masjid_sage_teal',
        runtimePath: 'assets/interiors/neighborhood_masjid_sage_teal.webp',
        themeEn: 'Riverside Sage & Teal',
        themeBn: 'সবুজ প্রান্তর ও টিল গালিচা',
        accentHex: '#3B8C82',
      }),
      Object.freeze({
        index: 2,
        id: 'neighborhood_masjid_terracotta_crimson',
        runtimePath: 'assets/interiors/neighborhood_masjid_terracotta_crimson.webp',
        themeEn: 'Terracotta Brick & Crimson',
        themeBn: 'লাল ইট ও মেরুন গালিচা',
        accentHex: '#9C3A32',
      }),
    ]),
  }),
  grand_masjid: Object.freeze({
    manifestKey: 'grand_jame_masjid',
    variants: Object.freeze([
      Object.freeze({
        index: 0,
        id: 'grand_masjid_marble_emerald',
        runtimePath: 'assets/interiors/grand_masjid_marble_emerald.webp',
        themeEn: 'Grand Dome & Emerald',
        themeBn: 'মহাগম্বুজ ও সবুজ গালিচা',
        accentHex: '#277454',
      }),
      Object.freeze({
        index: 1,
        id: 'grand_masjid_marble_teal',
        runtimePath: 'assets/interiors/grand_masjid_marble_teal.webp',
        themeEn: 'Sunlit Marble & Turquoise',
        themeBn: 'মার্বেল ও ফিরোজা গালিচা',
        accentHex: '#2E838F',
      }),
      Object.freeze({
        index: 2,
        id: 'grand_masjid_terracotta_crimson',
        runtimePath: 'assets/interiors/grand_masjid_terracotta_crimson.webp',
        themeEn: 'Imperial Brick & Crimson',
        themeBn: 'ঐতিহ্যবাহী গম্বুজ ও লাল গালিচা',
        accentHex: '#8F322B',
      }),
    ]),
  }),
});

export function getMasjidInteriorSpec(defId, variantIndex = 0) {
  const canonicalId = normalizePrayerSpaceId(defId);
  const entry = canonicalId ? MASJID_INTERIORS_BY_BUILDING_ID[canonicalId] : null;
  if (!entry) return null;
  const idx = ((Math.trunc(Number(variantIndex) || 0) % 3) + 3) % 3;
  return entry.variants[idx] || entry.variants[0];
}

// Ring-fenced Amanah Ledger, Daily Sadaqah & Monthly Staff Hadiya constants
export const HADIYA_TIERS = Object.freeze({
  MODEST: 'modest',
  GENEROUS: 'generous',
});

export const MONTHLY_HADIYA_BASE_BY_ID = Object.freeze({
  musalla: 120,
  neighborhood_masjid: 350,
  grand_masjid: 750,
});

export const GENEROUS_HADIYA_COST_MULT = 1.4;
export const GENEROUS_HADIYA_TRUST_MULT = 1.25;
export const GENEROUS_HADIYA_DAWAH_AURA_BONUS = 0.15;
export const HADIYA_GRACE_DAYS = 6;

export const DAILY_SADAQAH_BASE_BY_ID = Object.freeze({
  musalla: 32,
  neighborhood_masjid: 92,
  grand_masjid: 195,
});

export const JUMUAH_SADAQAH_MULT_BY_ID = Object.freeze({
  musalla: 2.2,
  neighborhood_masjid: 2.6,
  grand_masjid: 3.2,
});

export const RAMADAN_SADAQAH_MULT = 2.0;

// Upgrade Funding Modes & Donation Fatigue (Masjid Adab)
export const UPGRADE_FUNDING_MODES = Object.freeze({
  WAQF_100: 'waqf_100',
  SPLIT_50_50: 'split_50_50',
  DRIVE_100: 'drive_100',
});

export const DONATION_FATIGUE_COOLDOWN_DAYS = 6;
export const DONATION_FATIGUE_DURATION_DAYS = 5;
export const DONATION_FATIGUE_RATE_MULT = 0.6;
export const MASJID_NAME_MAX_LEN = 36;

export const SUGGESTED_MASJID_NAMES = Object.freeze([
  Object.freeze({ en: 'Masjid Al-Noor', bn: 'মসজিদ আল-নূর' }),
  Object.freeze({ en: 'Baitul Aman', bn: 'বাইতুল আমান' }),
  Object.freeze({ en: 'Masjid-e-Taqwa', bn: 'মসজিদে তাকওয়া' }),
  Object.freeze({ en: 'Darus Salam', bn: 'দারুস সালাম' }),
  Object.freeze({ en: 'Baitul Falah', bn: 'বাইতুল ফালাহ' }),
  Object.freeze({ en: 'Masjid Al-Huda', bn: 'মসজিদ আল-হুদা' }),
  Object.freeze({ en: 'Baitur Rahman', bn: 'বাইতুর রহমান' }),
  Object.freeze({ en: 'Baitul Mamur', bn: 'বাইতুল মামুর' }),
  Object.freeze({ en: 'Masjid Al-Furqan', bn: 'মসজিদ আল-ফুরকান' }),
  Object.freeze({ en: 'Masjid Al-Ikhlas', bn: 'মসজিদ আল-ইখলাস' }),
  Object.freeze({ en: 'Baitus Shakur', bn: 'বাইতুশ শাকুর' }),
  Object.freeze({ en: 'Masjid-e-Quba', bn: 'মসজিদে কুবা' }),
  Object.freeze({ en: 'Baitul Karim', bn: 'বাইতুল কারীম' }),
  Object.freeze({ en: 'Masjid Al-Abrar', bn: 'মসজিদ আল-আবরার' }),
  Object.freeze({ en: 'Darul Huda', bn: 'দারুল হুদা' }),
  Object.freeze({ en: 'Baitus Salam', bn: 'বাইতুস সালাম' }),
  Object.freeze({ en: 'Masjid Al-Firdaus', bn: 'মসজিদ আল-ফিরদাউস' }),
  Object.freeze({ en: 'Baitul Haque', bn: 'বাইতুল হক' }),
]);

// Control modes
export const CONTROL_MODES = Object.freeze({
  AUTO: 'auto',
  TOUCH: 'touch',
  MOUSE: 'mouse',
});
export const DEFAULT_CONTROL_MODE = CONTROL_MODES.AUTO;

// Localization & currency configuration
export const LANGUAGES = Object.freeze({
  EN: 'en',
  BN: 'bn',
});
export const DEFAULT_LANGUAGE = LANGUAGES.EN;

export const CURRENCY_CONFIG = Object.freeze({
  en: Object.freeze({ symbol: '$', rate: 1, code: 'USD' }),
  bn: Object.freeze({ symbol: '৳', rate: 100, code: 'BDT' }),
});

// Core gameplay & camera constants (GDD v2.1)
export const IKHLAS_DISCOUNT_THRESHOLD = 100;
export const GRAND_MASJID_FULL_COST = 25000;
export const GRAND_MASJID_IKHLAS_COST = 6250;
export const DAWAH_MIN_TRUST = 25;
export const QARD_MATURITY_DAYS = 10;

export const MIN_ZOOM = 0.45;
export const MAX_ZOOM = 2.5;
export const DEFAULT_ZOOM = 1.0;

export const DISTRICT_OVERLAY_ALPHA = 0.34;

export const DISTRICT_COLORS = Object.freeze({
  commercial_hub: '#f5b041',
  low_income_residential: '#eb6b34',
  university_quarter: '#38bdf8',
  quiet_suburbs: '#a78bfa',
  high_skepticism: '#f43f5e',
});

export const FACING_DIRECTIONS = Object.freeze({
  SW: 'sw',
  SE: 'se',
});

export const BUILDING_CATEGORIES = Object.freeze([
  'masjids',
  'charity',
  'dawah',
  'waqf',
  'events',
]);

export const DISTRICT_TYPES = Object.freeze([
  'commercial_hub',
  'low_income_residential',
  'university_quarter',
  'quiet_suburbs',
  'high_skepticism',
]);

// Cohesive 16-bit retro palette
export const PALETTE = Object.freeze({
  emeraldDark: '#0b3b2c',
  emeraldMid: '#156247',
  emeraldBright: '#24946c',
  sandstoneLight: '#f2e4c9',
  sandstoneMid: '#d5be95',
  sandstoneDark: '#9e8259',
  goldBright: '#f4c553',
  goldDark: '#b88321',
  nightIndigo: '#10192b',
  nightSlate: '#1c2b45',
  inkDark: '#091119',
  ivoryText: '#f8f2e2',
  mutedText: '#b5c2b9',
  dangerRed: '#d9534f',
  warnAmber: '#e69d38',
});
