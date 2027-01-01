#!/usr/bin/env node
/**
 * Deterministic 2D ASCII Grid Bengal-Inspired City & Biome Map Generator for Dawah v2.7.0.
 *
 * Generates www/data/scenarios.json with:
 *  - Scenario 0 (`tutorial_0`, 22x22 Core Basics interactive walkthrough)
 *  - Scenario 0.5 (`tutorial_0_5`, 22x22 Stewardship & Growth intermediate walkthrough)
 *  - 13 Balanced Campaign Scenarios (`s1`..`s13`, 26x26 to 38x38) defined via readable
 *    2D ASCII grids in their exact progression culminating in `s13` Beacon of Bengal
 *  - Scenario 14 (`endless`, 40x40 Endless Khidmah sandbox, unlocked after `s13`)
 *
 * Enforces strict v2.7.0 Biome & Prop Sanity + Natural Uncongested Block Infill:
 *  - Mountains (`M`) & contiguous Tea Gardens (`T`) appear ONLY in contiguous clusters
 *    on hill/Sylhet-themed maps (`s2`, plus the northern highland corner of `s13` & `endless`).
 *  - Waterfalls (`W`) MUST attach directly to a mountain (`M`) or green hill (`H`) edge AND
 *    empty directly into an adjacent `water` (`~`) river/stream tile.
 *  - Wooden pergola arches (`city_flower_garden` / `A`) MUST sit directly on an actual `road` (`#`)
 *    or `plaza` (`P`) entrance — never scattered into disconnected empty grass.
 *  - City road blocks include intentional 1x1 roadside Empty Rent Lots (`R`), street-facing
 *    1x1/2x2/3x3 Waqf plots (`1`/`2`/`3`), street-facing 2x2/3x3 open mosque plots (`o`),
 *    and light inner-block accents (banyan `y`, pukur `K`, palms `Z`, bamboo `Q`, courtyard `G`).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MANIFEST = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'www/assets/sprites_manifest.json'), 'utf8')
);

const ALL_20_PLAYER = [
  'musalla', 'neighborhood_masjid', 'grand_masjid', 'maktab', 'library_annex',
  'food_tent', 'medical_outpost', 'water_station', 'relief_depot', 'support_office',
  'dawah_stall', 'inquiry_desk', 'new_muslim_hub', 'print_room',
  'mahfil_stage', 'iftar_pavilion', 'workshop_hall',
  'waqf_shop', 'waqf_apartment', 'waqf_bakery',
];

const LEASABLE_POOL = [
  'city_shop',
  'city_office',
  'bd_mudir_dokan',
  'city_bookstore_shop',
  'bd_pharmacy_corner',
  'bd_tailor_laundry',
];

const TALL_BUILDINGS = new Set([
  'city_apartment',
  'city_dhaka_flat',
  'city_office_tall',
]);

const UTILITIES = new Set([
  'city_water_tower',
  'city_bus_stop',
  'city_electric_substation',
  'city_waste_depot',
]);

// Nature sprites that are allowed (and encouraged!) to form contiguous clusters
const CONTIGUOUS_NATURE_KEYS = new Set([
  'nat_mountain_peak',
  'nat_hill_green',
  'nat_tea_garden',
  'nat_paddy_field',
  'nat_bamboo_grove',
  'nat_mangrove_cluster',
  'nat_beach_palm',
]);

const HIGHLAND_SCENARIO_IDS = new Set(['s2', 's13', 'endless']);

// Note: `city_flower_garden` (wooden arch) is excluded from random district pools
// so it NEVER spawns away from explicit road/plaza entrances (`A` in 2D ASCII grids).
const DISTRICT_POOLS = {
  commercial_hub: {
    twoByTwo: ['city_shopping_arcade'],
    oneByOne: [
      'city_office_tall', 'city_office', 'city_shop', 'bd_pharmacy_corner',
      'bd_biryani_hotel', 'city_bus_stop', 'city_parking_lot', 'bd_rickshaw_stand',
      'bd_mudir_dokan',
    ],
    leasable: ['city_shop', 'city_office', 'bd_pharmacy_corner', 'bd_mudir_dokan'],
  },
  low_income_residential: {
    twoByTwo: ['bd_kacha_bazar'],
    oneByOne: [
      'bd_tin_shed_house', 'city_tenement_row', 'bd_tong_stall', 'bd_mudir_dokan',
      'bd_rickshaw_stand', 'city_water_tower', 'city_waste_depot', 'bd_tailor_laundry',
    ],
    leasable: ['bd_mudir_dokan', 'bd_tailor_laundry', 'city_shop'],
  },
  university_quarter: {
    twoByTwo: ['city_university_hall', 'city_open_maath'],
    oneByOne: [
      'city_student_mess', 'city_bookstore_shop', 'bd_tong_stall', 'city_bus_stop',
      'city_tree_grove', 'city_office', 'bd_biryani_hotel',
    ],
    leasable: ['city_bookstore_shop', 'city_office', 'city_shop'],
  },
  quiet_suburbs: {
    twoByTwo: ['city_duplex_villa', 'bd_pukur_ghat', 'city_community_center'],
    oneByOne: [
      'city_house_suburban', 'city_dhaka_flat', 'city_apartment', 'city_park',
      'city_tree_grove',
    ],
    leasable: ['bd_pharmacy_corner', 'city_bookstore_shop'],
  },
  high_skepticism: {
    twoByTwo: ['city_town_hall', 'city_warehouse_godown'],
    oneByOne: [
      'city_old_town_bari', 'city_police_thana', 'city_electric_substation',
      'bd_tailor_laundry', 'city_dhaka_flat', 'bd_biryani_hotel', 'city_bus_stop',
    ],
    leasable: ['bd_tailor_laundry', 'city_office', 'bd_pharmacy_corner', 'city_shop'],
  },
};

function makeRng(seedStr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getSpriteFootprint(key) {
  const meta = MANIFEST.sprites[key];
  if (!meta) throw new Error(`Unknown sprite key in generator: ${key}`);
  return meta.footprint === '2x2' ? 2 : meta.footprint === '3x3' ? 3 : 1;
}

// ============================================================================
// 2D ASCII GRID DEFINITIONS FOR ALL 13 CAMPAIGN SCENARIOS + ENDLESS SANDBOX
// ============================================================================
// Legend:
//   . : empty_land (grass)             # : road
//   = : road bridge over water canal   ~ : water (river / canal / highland stream)
//   S : coastal sea                    B : road bridge over coastal sea
//   P : paved chattar / plaza          w : sidewalk
//   R : 1x1 roadside Empty Rent Lot    1 : 1x1 street-facing Waqf / Vacant Plot
//   2 : 2x2 Waqf Plot anchor (`v` pad) 3 : 3x3 Waqf Plot anchor (`v` pad)
//   o : reserved street-facing open buildable plot (2x2 / 3x3 mahalla mosque pockets)
//   M : 3x3 Mountain Peak (`m` pad)    H : 2x2 Green Hill (`h` pad)
//   T : 2x2 Tea Garden (`t` pad)       W : 2x2 Waterfall Cliff (`f` pad -> touches M/H & ~)
//   A : 1x1 Wooden Pergola Arch (`city_flower_garden` -> strictly on road/plaza entrance)
//   C : 2x2 Clock Tower Chattar (`c` pad on `P` plaza)
//   Y : 1x1 Banyan Chattar (on `P`)    y : 1x1 inner-block Banyan tree (on grass)
//   F : 1x1 Plaza Fountain (on `P`)    K : 2x2 Pukur Ghat pond (`k` pad)
//   G : 2x2 Open Maath field (`g` pad) D : 2x2 Paddy Field (`d` pad)
//   L : 2x2 Lighthouse Pier (`l` pad)  N : 2x2 Mangrove Cluster (`n` pad)
//   U : 1x1 Public Park                E : 1x1 Shaded Tree Grove
//   Q : 1x1 Bamboo Grove               Z : 1x1 Coastal / Courtyard Palm
//   J : 1x1 River Ghat Boat (on ~/S)   X : 1x1 Highland Rock Outcrop

const ASCII_SCENARIO_GRIDS = {
  // Scenario 1: The Quiet Mofussil (26x26) — Flat Bengal delta town (zero mountains/tea/waterfalls)
  s1: [
    'Dd..Q..#.....#.....#..Dd..',
    'dd.....#..o..#..Gg.#..dd..',
    '....3vv#..oo.#..gg.#......',
    '..y.vvv#..oo.#.....#..y...',
    '....vvv#R....#....R#......',
    '......1#.....#A...1#......',
    '.###################......',
    '.......#w...R#..2v.#######',
    '..oo...#w....#..vv.#R.....',
    '..oo...#w.PPP#.....#..oo..',
    '.......#..PYP#.....#..oo..',
    '..E....#..PPP#A....#......',
    '......R#1....#.....#....Q.',
    '.#########################',
    '.......#ooo..#R....#......',
    '...U...#ooo..#..Kk.#...U..',
    '.......#ooo..#..kk.#......',
    '..2v...#.....#.....#..1...',
    '..vv..R#.....#....1#R.....',
    '.......#.....#.....#......',
    '~~~~~~~=~~~~~J~~~~~=~~~~~~',
    '.......#.....#.....#......',
    '.Dd....#..y..#..E..#..Dd..',
    '.dd...Q#.....#.....#..dd..',
    '.......#.....#.....#....Q.',
    '..........................',
  ],

  // Scenario 2: Emerald Terraces / পান্না উপত্যকা (28x28) — Sylhet Highland Tea Biome
  // Contiguous mountain+hill ridge -> dual waterfalls -> stream -> valley river, plus 2 rolling tea estates
  s2: [
    '.MmmMmmHh.....#......HhMmm..',
    '.mmmmmmhhX....#.....Xhhmmm..',
    '.mmmmmmWf.....#......Hhmmm..',
    '..HhTt.ff.....#..TtTthh.Hh..',
    '..hhtt..~..oo.#..tttt...hh..',
    '...TtTt.~..oo.#...TtTt......',
    'Q..tttt.~R...1#..Rtttt....Q.',
    '..######=###################',
    '........~#...R#..2v.#R......',
    '...oo...~#....#..vv.#..3vv..',
    '...oo...~#.PPP#.....#..vvv..',
    '........~#.PYP#A....#..vvv..',
    '....y...~#.PPP#.....#.......',
    '.......R~#...1#....R#....E..',
    '..######=###################',
    '........~#.ooo#R....#.......',
    '...Kk...~#.ooo#..y..#..oo...',
    '...kk...~#.ooo#.....#..oo...',
    '........~#....#..U..#.......',
    '..2v...1~#....#.....#1..R...',
    '..vv....~#....#.....#.......',
    '~~~~~~~~~=====J~~~~~=~~~~~~~',
    '.........#....#.....#.......',
    '..Q......#..E.#.....#..Kk...',
    '.....y...#....#..Q..#..kk...',
    '.........#....#.....#.......',
    '..Q..................Q......',
    '............................',
  ],

  // Scenario 3: Concrete & Commuters (28x28) — Dense Urban Commuter Grid (zero mountains/tea/waterfalls)
  s3: [
    '.......#......#......#......',
    '..3vv..#..oo..#..Gg..#..2v..',
    '..vvv..#..oo..#..gg..#..vv..',
    '..vvv..#......#......#......',
    '......R#1....R#A.....#R...1.',
    '.###########################',
    '.......#w....R#PPPP..#......',
    '..oo...#w.....#PCcP..#..oo..',
    '..oo...#w..U..#PccP..#..oo..',
    '.......#......#PPPP..#......',
    '...y...#..2v..#A....1#...E..',
    '......R#..vv..#.....R#......',
    '.###########################',
    '.......#ooo...#..PPP.#R.....',
    '..E....#ooo...#..PFP.#..oo..',
    '.......#ooo...#..PPP.#..oo..',
    '......1#......#w.....#......',
    '.######.......#w....R#######',
    '.......########w.....#......',
    '..2v..R#......#..y...#..U...',
    '..vv...#..oo..#......#......',
    '.......#..oo..#.....1#R.....',
    '.###########################',
    '.......#......#......#......',
    '...U...#..E...#..y...#...E..',
    '.......#......#......#......',
    '............................',
    '............................',
  ],

  // Scenario 4: Lanes of Old Town (28x28) — Historic Mahalla & Eastern River Ghat
  s4: [
    '......#.......#......#~.....',
    '..3vv.#..oo...#..2v..#~..Q..',
    '..vvv.#..oo...#..vv..#~.....',
    '..vvv.#.......#......#~.y...',
    '.....R#1.....R#A.....#~.....',
    '.#####################=#####',
    '......#w..PPPP#R.....#~.....',
    '..oo..#w..PCcP#..oo..#~.....',
    '..oo..#w..PccP#..oo..#J.....',
    '......#...PPPP#......#~..E..',
    '..y...#......A#1....R#~.....',
    '.....R#..E....#......#~.....',
    '.#####################=#####',
    '......#ooo....#R.....#~.....',
    '..Kk..#ooo....#..PPP.#~.....',
    '..kk..#ooo....#..PYP.#~..Q..',
    '......#..2v...#..PPP.#~.....',
    '.....1#..vv..R#A....1#~.....',
    '.#####################=#####',
    '......#.......#......#~.....',
    '..oo..#...U...#..2v..#J.....',
    '..oo..#.......#..vv..#~.....',
    '.....R#..y....#.....R#~.....',
    '......#.......#......#~..Q..',
    '..Q...#.......#..E...#~.....',
    '......#.......#......#~.....',
    '......................~.....',
    '......................~.....',
  ],

  // Scenario 5: Campus of Questions (30x30) — Academic University Quarter & River Canal
  s5: [
    '.......#.......#.......#......',
    '..3vv..#..Gg...#..oo...#..2v..',
    '..vvv..#..gg...#..oo...#..vv..',
    '..vvv..#.......#.......#......',
    '......R#A.....R#1......#R...1.',
    '.#############################',
    '.......#..PPP..#w.....R#......',
    '..oo...#..PFP..#w..U...#..oo..',
    '..oo...#..PPP..#w......#..oo..',
    '.......#A......#.......#......',
    '...E...#...2v..#...y...#...Q..',
    '......R#...vv.1#......R#......',
    '.#############################',
    '.......#ooo....#R......#......',
    '..Kk...#ooo....#..PPP..#..Gg..',
    '..kk...#ooo....#..PYP..#..gg..',
    '.......#.......#..PPP..#......',
    '......1#......R#A.....1#R.....',
    '.#############################',
    '.......#.......#.......#......',
    '..2v...#..oo...#...U...#..oo..',
    '..vv..R#..oo...#.......#..oo..',
    '.......#.......#.......#......',
    '~~~~~~~=~~~~~~~=~~~~~~~=~~~~~~',
    '.......#.......#.......#......',
    '..Q....#...y...#...E...#...Q..',
    '.......#.......#.......#......',
    '....E..#.......#.......#..y...',
    '.......#.......#.......#......',
    '..............................',
  ],

  // Scenario 6: After the Monsoon (30x30) — Delta Canals & Monsoon Coastline (90+ Sea Tiles)
  s6: [
    '..Dd...#.......#......#~......',
    '..dd...#..oo...#..3vv.#~..Dd..',
    '....Q..#..oo...#..vvv.#~..dd..',
    '.......#.......#..vvv.#~......',
    '......R#1.....R#.....1#~......',
    '.######################=######',
    '.......#..PPP..#R.....#~......',
    '..2v...#..PYP..#..oo..#J..oo..',
    '..vv...#..PPP..#..oo..#~..oo..',
    '.......#A......#......#~......',
    '...y...#...E...#..Kk..#~...Q..',
    '......R#......1#..kk.R#~......',
    '.######################=######',
    '.......#ooo....#R.....#~......',
    '..U....#ooo....#..PPP.#~..2v..',
    '.......#ooo....#..PFP.#~..vv..',
    '......1#.......#..PPP.#~......',
    '......R#..2v...#A....1#~......',
    '.......#..vv..R#......#~......',
    '.######################=######',
    '.......#.......#......#~......',
    '~~~~~~~=~~~~~~~J~~~~~~=~~~~~~~',
    '.......#.......#......#~......',
    '..Q....#..oo...#..y...#~..Z...',
    '.......#..oo..R#......#~......',
    '..Z....#########......#~...Z..',
    '...Nn..........Z......#~..Nn..',
    'SSSnnSSSSSSSSSSLlSSSSS~SSSnnSS',
    'SSSSSSSSSSSSSSSllSSSSSSSSSSSSS',
    'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSS',
  ],

  // Scenario 7: Golden Shoreline / সোনালী উপকূল (32x32) — Coastal Boulevard Biome (120+ Sea Tiles)
  s7: [
    '........#.......#.......#~......',
    '..3vv...#..oo...#..Gg...#~..2v..',
    '..vvv...#..oo...#..gg...#~..vv..',
    '..vvv...#.......#.......#~......',
    '.......R#1.....R#A.....1#~......',
    '.########################=######',
    '........#..PPP..#R......#~......',
    '..oo....#..PFP..#..2v...#J..oo..',
    '..oo....#..PPP..#..vv...#~..oo..',
    '........#A......#.......#~......',
    '...U....#...E...#...y...#~...Z..',
    '.......R#......1#......R#~......',
    '.########################=######',
    '........#ooo....#R......#~......',
    '..Kk....#ooo....#..PPP..#~..oo..',
    '..kk....#ooo....#..PYP..#~..oo..',
    '........#.......#..PPP..#~......',
    '.......1#......R#A.....1#~......',
    '.########################=######',
    '........#w..PPPP#R......#~......',
    '..2v....#w..PCcP#..oo...#~..U...',
    '..vv....#w..PccP#..oo...#J......',
    '........#...PPPP#.......#~......',
    '...Z...R#A.....1#..Z...R#~...Z..',
    '.########################=######',
    '..Z.....#...R...#..1....#~....Z.',
    '....Z...#.......#.....Z.#~..Z...',
    '.########################=######',
    'SSSSSLlSSSSSSSSSSSSSLlSSS~SSSSSS',
    'SSSSSllSSSSSSSSSSSSSllSSSSSSSSSS',
    'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS',
    'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS',
  ],

  // Scenario 8: Softening Hearts (30x30) — High-Skepticism Civic District (8% Starting Trust)
  s8: [
    '.......#.......#......#~......',
    '..3vv..#..oo...#..2v..#~..Q...',
    '..vvv..#..oo...#..vv..#~......',
    '..vvv..#.......#......#~..y...',
    '......R#1.....R#A....1#~......',
    '.######################=######',
    '.......#..PPP..#R.....#~......',
    '..oo...#..PFP..#..oo..#~..U...',
    '..oo...#..PPP..#..oo..#~......',
    '.......#A......#......#~......',
    '...E...#...U...#...y..#~...E..',
    '......R#......1#.....R#~......',
    '.######################=######',
    '.......#ooo....#PPPP..#~......',
    '..Kk...#ooo....#PCcP..#~..oo..',
    '..kk...#ooo....#PccP..#~..oo..',
    '.......#.......#PPPP..#~......',
    '......1#..2v..R#A....1#~......',
    '.......#..vv...#......#~......',
    '.######################=######',
    '.......#.......#......#~......',
    '..oo...#..PPP..#..2v..#~..E...',
    '..oo..R#..PYP..#..vv..#~......',
    '.......#..PPP..#.....R#~......',
    '.......#A......#......#~......',
    '...y...#.......#..U...#~...Q..',
    '.......#...E...#......#~......',
    '.......#.......#......#~......',
    '.......................~......',
    '.......................~......',
  ],

  // Scenario 9: The Industrial Shift (32x32) — Harbor Port & Working District (96 Sea Tiles East)
  s9: [
    '........#.......#........#...SSS',
    '..3vv...#..oo...#..2v....#..ZSSS',
    '..vvv...#..oo...#..vv....#...SSS',
    '..vvv...#.......#........#...SSS',
    '.......R#1.....R#.......1#R..SSS',
    '.#########################...SSS',
    '........#..PPP..#R.......#..ZSSS',
    '..oo....#..PYP..#..Gg....#...SLl',
    '..oo....#..PPP..#..gg....#...Sll',
    '........#A......#........#...SSS',
    '...E....#...y...#...U....#...SSS',
    '.......R#......1#.......R#..ZSSS',
    '.#########################...SSS',
    '........#ooo....#R.......#...SSS',
    '..2v....#ooo....#..PPP...#..ZSSS',
    '..vv....#ooo....#..PFP...#...SSS',
    '........#.......#..PPP...#...SSS',
    '.......1#......R#A......1#R..SSS',
    '.#########################...SSS',
    '........#.......#........#...SSS',
    '..oo....#..2v...#..oo....#..ZSSS',
    '..oo...R#..vv...#..oo....#...SSS',
    '........#.......#.......R#...SSS',
    '........#.......#........#...SSS',
    '~~~~~~~~=~~~~~~~=~~~J~~~~=~~~SSS',
    '........#.......#........#...SSS',
    '...U....#...y...#...E....#..ZSSS',
    '........#.......#........#...SSS',
    '..Q.....#.......#........#...SSS',
    '........#.......#....Z...#...SSS',
    '.............................SSS',
    '.............................SSS',
  ],

  // Scenario 10: Suburban Quietude (32x32) — Peaceful Tree-Lined Suburbs (zero mountains/tea/waterfalls)
  s10: [
    '........#.......#.......#~......',
    '..3vv...#..Kk...#..oo...#~..Q...',
    '..vvv...#..kk...#..oo...#~......',
    '..vvv...#.......#.......#~..Z...',
    '.......R#1.....R#A.....1#~......',
    '.########################=######',
    '........#..PPP..#R......#~......',
    '..oo....#..PYP..#..2v...#~..oo..',
    '..oo....#..PPP..#..vv...#~..oo..',
    '........#A......#.......#~......',
    '...U....#...E...#...y...#~...U..',
    '.......R#......1#......R#~......',
    '.########################=######',
    '........#ooo....#R......#~......',
    '..2v....#ooo....#..PPP..#~..Kk..',
    '..vv....#ooo....#..PFP..#~..kk..',
    '........#.......#..PPP..#~......',
    '.......1#......R#A.....1#~......',
    '.########################=######',
    '........#.......#.......#~......',
    '..oo....#..Gg...#..2v...#~..E...',
    '..oo...R#..gg...#..vv...#~......',
    '........#.......#......R#~......',
    '...y....#...U...#.......#~...Z..',
    '.########################=######',
    '........#.......#.......#~......',
    '...Q....#...E...#...y...#~...Q..',
    '........#.......#.......#~......',
    '.....Z..#.......#.......#~......',
    '........#.......#.......#~......',
    '.........................~......',
    '.........................~......',
  ],

  // Scenario 11: Tidal Mangroves / বাদাবন মোহনা (34x34) — Sundarbans Estuary Delta (130+ Sea Tiles)
  s11: [
    '..Dd....#...~...#........~..Dd....',
    '..dd...Q#...~...#..3vv...~..dd....',
    '........#...~...#..vvv...~.....Q..',
    '..oo....#..R~..1#..vvv...~..oo....',
    '..oo...R#...~...#.......R~..oo....',
    '.###########=############=#######.',
    '........#...~...#R.......~........',
    '..2v....#..J~...#..PPP...J..2v....',
    '..vv....#...~...#..PYP...~..vv....',
    '........#...~...#..PPP...~........',
    '...y....#...~...#A......1~...E....',
    '.......R#1..~..R#........~.......R',
    '.###########=############=#######.',
    '........#...~...#ooo.....~........',
    '..Kk....#...~...#ooo.....~..U.....',
    '..kk....#.Nn~...#ooo.....~........',
    '........#.nn~...#........~..oo....',
    '~~~~~~~J~~~~=~~~=~~~~~~~~=~~oo~~~~',
    '........#...~...#R.......~........',
    '..oo....#...~...#..PPP...~..2v....',
    '..oo...R#...~...#..PFP...J..vv....',
    '........#1..~...#..PPP...~........',
    '...Q....#...~..R#A......1~...y....',
    '.###########=############=#######.',
    '........#...~...#........~........',
    '..Dd....#...~...#...E....~..Dd....',
    '..dd....#...~...#........~..dd....',
    '...Z....#..Z~...#...Z....~....Z...',
    '..Nn........~....Nn......~...Nn...',
    '..nn....Nn..~....nn..Nn..~...nn...',
    'SSSSSSSSnnSS~SSSSSSSSnnSS~SSSSSSSS',
    'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS',
    'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS',
    'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS',
  ],

  // Scenario 12: Stewards of Waqf (34x34) — Turnaround to 100% Waqf Self-Sufficiency
  s12: [
    '........#........#........#~......',
    '..3vv...#...oo...#...2v...#~..Q...',
    '..vvv...#...oo...#...vv...#~......',
    '..vvv...#........#........#~..y...',
    '.......R#1......R#A......1#~......',
    '.##########################=#####.',
    '........#w..PPPP.#R.......#~......',
    '..oo....#w..PCcP.#...oo...#~..U...',
    '..oo....#w..PccP.#...oo...#~......',
    '........#...PPPP.#........#~......',
    '...E....#A.......#...y....#~...E..',
    '.......R#...2v..1#.......R#~......',
    '........#...vv...#........#~......',
    '.##########################=#####.',
    '........#ooo.....#R.......#~......',
    '..Kk....#ooo.....#..PPP...#~..2v..',
    '..kk....#ooo.....#..PFP...#~..vv..',
    '........#........#..PPP...#~......',
    '.......1#.......R#A......1#~......',
    '.##########################=#####.',
    '........#........#........#~......',
    '..oo....#..PPP...#...Gg...#~..oo..',
    '..oo...R#..PYP...#...gg...#~..oo..',
    '........#..PPP...#.......R#~......',
    '...U....#A......1#........#~......',
    '~~~~~~~~=~~~~~~~~=~~~~~~~~=~~~~~~~',
    '........#........#........#.......',
    '..2v....#...y....#...E....#...U...',
    '..vv...R#........#........#.......',
    '........#........#........#..Q....',
    '...Q....#...E....#...y....#.......',
    '........#........#........#.......',
    '..................................',
    '..................................',
  ],

  // Scenario 13 (GRAND FINALE): Beacon of Bengal / বাংলার আলোকবর্তিকা (38x38)
  // North-West Sylhet highland ridge + mountain waterfall into river + rolling tea estate,
  // North-East delta paddy, central mahalla avenues + Clock Chattar, South Bay of Bengal sea
  s13: [
    '.MmmMmmHh..#.........#........#..Dd...',
    '.mmmmmmhhX.#...oo....#...3vv..#..dd.Q.',
    '.mmmmmmWf..#...oo....#...vvv..#.......',
    '..HhTt.ff..#.........#...vvv..#..Dd...',
    '..hhtt..~..#R.......1#R......1#..dd...',
    '...TtTt.~..###########################',
    'Q..tttt.~..#w..PPPP..#R.......#.......',
    '..######=###w..PCcP..#...oo...#..2v...',
    '........~..#w..PccP..#...oo...#..vv...',
    '...oo...~..#...PPPP..#........#.......',
    '...oo...~..#A........#...Gg...#...y...',
    '.......R~1.#........R#...gg..1#R......',
    '..######=#############################',
    '........~..#ooo......#R.......#.......',
    '...Kk...~..#ooo......#..PPP...#..3vv..',
    '...kk...~..#ooo......#..PFP...#..vvv..',
    '........J..#.........#..PPP...#..vvv..',
    '...y...1~..#...2v...R#A......1#R......',
    '........~..#...vv....#........#.......',
    '..######=#############################',
    '........~..#.........#R.......#.......',
    '...oo...~..#..PPP....#...oo...#...Kk..',
    '...oo..R~..#..PYP....#...oo...#...kk..',
    '........~..#..PPP....#........#.......',
    '...U....~..#A.......1#...E...R#1..U...',
    '..######=#############################',
    '........~..#.........#........#.......',
    '...2v...J..#...oo....#...2v...#...oo..',
    '...vv..R~..#...oo....#...vv...#...oo..',
    '........~..#.........#.......R#.......',
    '...Q....~..#....y....#....Z...#....Q..',
    '..######=#############################',
    '...Z....~..#...R.....#...1....#....Z..',
    '.....Z..~..#.....Z...#......Z.#..Z....',
    '..Nn....~.......Nn............Nn......',
    'SSnnSSSS~SLlSSSSnnSSSSSSLlSSSSnnSSSSSS',
    'SSSSSSSSSSllSSSSSSSSSSSSllSSSSSSSSSSSS',
    'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS',
  ],

  // Scenario 14: Endless Khidmah (40x40 Sandbox — Unlocked after Scenario 13)
  endless: [
    '.MmmMmmHh...#.........#.........#..Dd...',
    '.mmmmmmhhX..#...oo....#...3vv...#..dd.Q.',
    '.mmmmmmWf...#...oo....#...vvv...#.......',
    '..HhTt.ff...#.........#...vvv...#..Dd...',
    '..hhtt..~...#R.......1#R.......1#..dd...',
    '...TtTt.~...############################',
    'Q..tttt.~...#w..PPPP..#R........#.......',
    '..######=####w..PCcP..#...oo....#..2v...',
    '........~...#w..PccP..#...oo....#..vv...',
    '...oo...~...#...PPPP..#.........#.......',
    '...oo...~...#A........#...Gg....#...y...',
    '.......R~1..#........R#...gg...1#R......',
    '..######=###############################',
    '........~...#ooo......#R........#.......',
    '...Kk...~...#ooo......#..PPP....#..3vv..',
    '...kk...~...#ooo......#..PFP....#..vvv..',
    '........J...#.........#..PPP....#..vvv..',
    '...y...1~...#...2v...R#A.......1#R......',
    '........~...#...vv....#.........#.......',
    '..######=###############################',
    '........~...#.........#R........#.......',
    '...oo...~...#..PPP....#...oo....#...Kk..',
    '...oo..R~...#..PYP....#...oo....#...kk..',
    '........~...#..PPP....#.........#.......',
    '...U....~...#A.......1#...E....R#1..U...',
    '..######=###############################',
    '........~...#.........#.........#.......',
    '...2v...J...#...oo....#...2v....#...oo..',
    '...vv..R~...#...oo....#...vv....#...oo..',
    '........~...#.........#........R#.......',
    '...Q....~...#....y....#....U....#....Q..',
    '..######=###############################',
    '........~...#.........#.........#.......',
    '...E....~...#...R.....#...1.....#....E..',
    '...Z....~...#.....Z...#......Z..#..Z....',
    '.....Z..~...#.........#.........#....Z..',
    '..Nn....~........Nn.............Nn......',
    'SSnnSSSS~SSLlSSSSnnSSSSSSSLlSSSSnnSSSSSS',
    'SSSSSSSSSSSllSSSSSSSSSSSSSllSSSSSSSSSSSS',
    'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS',
  ],
};

class MapBuilder {
  constructor(id, size, defaultDistrict, districtZones) {
    this.id = id;
    this.size = size;
    this.defaultDistrict = defaultDistrict;
    this.districtZones = districtZones;
    this.rng = makeRng(`icdt_v27_${id}`);
    this.grid = Array.from({ length: size }, (_, y) =>
      Array.from({ length: size }, (__, x) => ({
        x,
        y,
        terrain: 'empty_land',
        district: this.resolveDistrict(x, y),
        reserved: false,
        occupied: false,
        vacant: false,
        emptyRentLot: false,
        devLot: false,
        isWaterBase: false,
        spriteKey: null,
      }))
    );
    this.utilityCoords = new Map();
    this.seas = [];
    this.canals = [];
    this.roads = [];
    this.sidewalks = [];
    this.vacantClusters = [];
    this.emptyRentLots = [];
    this.cityDevLots = [];
    this.cityStructures = [];
    this.initialPlayerBuildings = [];
  }

  resolveDistrict(gx, gy) {
    for (const z of this.districtZones || []) {
      if (gx >= z.x1 && gx <= z.x2 && gy >= z.y1 && gy <= z.y2) return z.district;
    }
    return this.defaultDistrict;
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.size && y < this.size;
  }

  /**
   * Parse & stamp a human-readable 2D ASCII grid onto this MapBuilder,
   * validating exact dimensions and multi-tile footprints.
   */
  applyAsciiGrid(rows) {
    if (!Array.isArray(rows) || rows.length !== this.size) {
      throw new Error(`${this.id}: ASCII grid row count ${rows?.length} !== ${this.size}`);
    }
    for (let y = 0; y < this.size; y++) {
      if (typeof rows[y] !== 'string' || rows[y].length !== this.size) {
        throw new Error(
          `${this.id}: ASCII row ${y} length ${rows[y]?.length} !== ${this.size} ("${rows[y]}")`
        );
      }
    }

    // Pass 1: Terrain & Slots
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const ch = rows[y][x];
        const cell = this.grid[y][x];
        switch (ch) {
          case '#':
            cell.terrain = 'road';
            this.roads.push([x, y]);
            break;
          case '=':
            cell.isWaterBase = true;
            cell.terrain = 'road';
            this.canals.push([x, y]);
            this.roads.push([x, y]);
            break;
          case '~':
          case 'J':
            cell.isWaterBase = true;
            cell.terrain = 'water';
            this.canals.push([x, y]);
            break;
          case 'S':
          case 'L':
          case 'l':
            cell.terrain = 'sea';
            this.seas.push([x, y]);
            break;
          case 'B':
            cell.terrain = 'road';
            this.roads.push([x, y]);
            break;
          case 'P':
          case 'C':
          case 'c':
          case 'Y':
          case 'F':
            cell.terrain = 'plaza';
            this.sidewalks.push({ gx: x, gy: y, type: 'plaza' });
            break;
          case 'w':
            cell.terrain = 'sidewalk';
            this.sidewalks.push({ gx: x, gy: y, type: 'sidewalk' });
            break;
          case 'R':
            cell.terrain = 'empty_land';
            cell.emptyRentLot = true;
            this.emptyRentLots.push([x, y]);
            break;
          case 'o':
            cell.terrain = 'empty_land';
            cell.reserved = true;
            break;
          default:
            cell.terrain = 'empty_land';
            break;
        }
      }
    }

    this.sanitizeCanalsAndRoads();

    // Pass 2: Vacant / Waqf Clusters (1x1 `1`, 2x2 `2`, 3x3 `3`) & Multi-tile / Single-tile Props
    const assertPad = (gx, gy, sz, padChar, label) => {
      for (let dy = 0; dy < sz; dy++) {
        for (let dx = 0; dx < sz; dx++) {
          if (dx === 0 && dy === 0) continue;
          const tx = gx + dx;
          const ty = gy + dy;
          if (!this.inBounds(tx, ty) || rows[ty][tx] !== padChar) {
            throw new Error(
              `${this.id}: ${label} at (${gx},${gy}) missing '${padChar}' pad at (${tx},${ty}), found '${rows[ty]?.[tx]}'`
            );
          }
        }
      }
    };

    const stampProp = (spriteKey, gx, gy, opts = {}) => {
      const ok = this.tryPlaceCity(spriteKey, gx, gy, {
        ignoreSpacing: true,
        allowOnPlaza: true,
        ...opts,
      });
      if (!ok) {
        throw new Error(`${this.id}: Failed to stamp ASCII prop '${spriteKey}' at (${gx},${gy})`);
      }
    };

    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const ch = rows[y][x];
        switch (ch) {
          case '1':
            if (!this.tryPlaceVacantCluster(x, y, 1)) {
              throw new Error(`${this.id}: Failed 1x1 vacant cluster at (${x},${y})`);
            }
            break;
          case '2':
            assertPad(x, y, 2, 'v', '2x2 vacant cluster');
            if (!this.tryPlaceVacantCluster(x, y, 2)) {
              throw new Error(`${this.id}: Failed 2x2 vacant cluster at (${x},${y})`);
            }
            break;
          case '3':
            assertPad(x, y, 3, 'v', '3x3 vacant cluster');
            if (!this.tryPlaceVacantCluster(x, y, 3)) {
              throw new Error(`${this.id}: Failed 3x3 vacant cluster at (${x},${y})`);
            }
            break;
          case 'M':
            assertPad(x, y, 3, 'm', '3x3 nat_mountain_peak');
            stampProp('nat_mountain_peak', x, y, { facing: 'sw' });
            break;
          case 'H':
            assertPad(x, y, 2, 'h', '2x2 nat_hill_green');
            stampProp('nat_hill_green', x, y, { facing: 'sw' });
            break;
          case 'T':
            assertPad(x, y, 2, 't', '2x2 nat_tea_garden');
            stampProp('nat_tea_garden', x, y, { facing: 'sw' });
            break;
          case 'W':
            assertPad(x, y, 2, 'f', '2x2 nat_waterfall_cliff');
            stampProp('nat_waterfall_cliff', x, y, { facing: 'sw' });
            break;
          case 'D':
            assertPad(x, y, 2, 'd', '2x2 nat_paddy_field');
            stampProp('nat_paddy_field', x, y, { facing: 'sw' });
            break;
          case 'K':
            assertPad(x, y, 2, 'k', '2x2 bd_pukur_ghat');
            stampProp('bd_pukur_ghat', x, y);
            break;
          case 'G':
            assertPad(x, y, 2, 'g', '2x2 city_open_maath');
            stampProp('city_open_maath', x, y);
            break;
          case 'C':
            assertPad(x, y, 2, 'c', '2x2 city_chattar_clock');
            stampProp('city_chattar_clock', x, y, { allowOnPlaza: true });
            break;
          case 'L':
            assertPad(x, y, 2, 'l', '2x2 nat_lighthouse_pier');
            this.stampWaterOrCoastProp('nat_lighthouse_pier', x, y, 2);
            break;
          case 'N':
            assertPad(x, y, 2, 'n', '2x2 nat_mangrove_cluster');
            this.stampWaterOrCoastProp('nat_mangrove_cluster', x, y, 2);
            break;
          case 'J':
            this.stampWaterOrCoastProp('nat_river_ghat_boat', x, y, 1);
            break;
          case 'A':
            stampProp('city_flower_garden', x, y, { requireGrass: true });
            break;
          case 'Y':
            stampProp('bd_botgach_chattar', x, y, { allowOnPlaza: true });
            break;
          case 'y':
            stampProp('bd_botgach_chattar', x, y, { requireGrass: true });
            break;
          case 'F':
            stampProp('city_plaza_fountain', x, y, { allowOnPlaza: true });
            break;
          case 'U':
            stampProp('city_park', x, y, { requireGrass: true });
            break;
          case 'E':
            stampProp('city_tree_grove', x, y, { requireGrass: true });
            break;
          case 'Q':
            stampProp('nat_bamboo_grove', x, y, { requireGrass: true, facing: 'sw' });
            break;
          case 'Z':
            stampProp('nat_beach_palm', x, y, { facing: 'sw' });
            break;
          case 'X':
            stampProp('nat_rock_outcrop', x, y, { requireGrass: true, facing: 'sw' });
            break;
          default:
            break;
        }
      }
    }
  }

  stampWaterOrCoastProp(spriteKey, gx, gy, sz) {
    const allowed = MANIFEST.sprites[spriteKey]?.allowedSurfaces || ['empty_land', 'water', 'sea'];
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        const tx = gx + dx;
        const ty = gy + dy;
        if (!this.inBounds(tx, ty)) {
          throw new Error(`${this.id}: ${spriteKey} out of bounds at (${tx},${ty})`);
        }
        const c = this.grid[ty][tx];
        if (c.occupied || c.vacant || c.emptyRentLot || c.reserved || c.devLot || c.terrain === 'road') {
          throw new Error(`${this.id}: ${spriteKey} collision at (${tx},${ty})`);
        }
        if (!allowed.includes(c.terrain)) {
          throw new Error(`${this.id}: ${spriteKey} disallowed terrain '${c.terrain}' at (${tx},${ty})`);
        }
      }
    }
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        const c = this.grid[gy + dy][gx + dx];
        c.occupied = true;
        c.spriteKey = spriteKey;
      }
    }
    const entry = { gx, gy, spriteKey, facing: 'sw', leasable: false };
    if (sz > 1) entry.size = sz;
    this.cityStructures.push(entry);
  }

  addCanalPath(points) {
    for (const [x, y] of points) {
      if (!this.inBounds(x, y)) continue;
      const cell = this.grid[y][x];
      if (!cell.isWaterBase) {
        cell.isWaterBase = true;
        if (cell.terrain !== 'road' && cell.terrain !== 'sea') {
          cell.terrain = 'water';
        }
        this.canals.push([x, y]);
      }
    }
  }

  sanitizeCanalsAndRoads() {
    const isWaterLike = (x, y) =>
      this.inBounds(x, y) && (this.grid[y][x].isWaterBase || this.grid[y][x].terrain === 'sea');
    const isRawWater = (x, y) => this.inBounds(x, y) && this.grid[y][x].terrain === 'water';

    const visited = new Set();
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (!isWaterLike(x, y)) continue;
        const key = `${x},${y}`;
        if (visited.has(key)) continue;
        const comp = [];
        const q = [[x, y]];
        visited.add(key);
        while (q.length) {
          const [cx, cy] = q.shift();
          comp.push([cx, cy]);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = cx + dx;
            const ny = cy + dy;
            const nk = `${nx},${ny}`;
            if (isWaterLike(nx, ny) && !visited.has(nk)) {
              visited.add(nk);
              q.push([nx, ny]);
            }
          }
        }
        if (comp.length < 5) {
          for (const [cx, cy] of comp) {
            const cell = this.grid[cy][cx];
            cell.isWaterBase = false;
            if (cell.terrain === 'water') cell.terrain = 'empty_land';
          }
        }
      }
    }

    const toClearPuddle = [];
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (!isRawWater(x, y)) continue;
        const rawNbrs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(
          ([dx, dy]) =>
            isRawWater(x + dx, y + dy) ||
            (this.inBounds(x + dx, y + dy) && this.grid[y + dy][x + dx].terrain === 'sea')
        ).length;
        if (rawNbrs === 0) {
          toClearPuddle.push([x, y]);
        }
      }
    }
    for (const [px, py] of toClearPuddle) {
      this.grid[py][px].isWaterBase = false;
      this.grid[py][px].terrain = 'empty_land';
    }

    const isRoad = (x, y) => this.inBounds(x, y) && this.grid[y][x].terrain === 'road';
    const orphanRoads = [];
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (!isRoad(x, y)) continue;
        const rNbrs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) =>
          isRoad(x + dx, y + dy)
        ).length;
        if (rNbrs === 0) orphanRoads.push([x, y]);
      }
    }
    for (const [rx, ry] of orphanRoads) {
      this.grid[ry][rx].terrain = this.grid[ry][rx].isWaterBase ? 'water' : 'empty_land';
    }

    this.canals = [];
    this.roads = [];
    this.seas = [];
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const c = this.grid[y][x];
        if (c.terrain === 'sea') this.seas.push([x, y]);
        if (c.isWaterBase && c.terrain !== 'sea') this.canals.push([x, y]);
        if (c.terrain === 'road') this.roads.push([x, y]);
      }
    }
  }

  addSteppedCanal(horizontal, startCoord, crossAxisStart, crossAxisEnd, bendAt, bendOffset) {
    const pts = [];
    let cur = startCoord;
    for (let c = crossAxisStart; c <= crossAxisEnd; c++) {
      if (c === bendAt) {
        const step = bendOffset > 0 ? 1 : -1;
        for (let k = 0; k < Math.abs(bendOffset); k++) {
          cur += step;
          pts.push(horizontal ? [c, cur] : [cur, c]);
        }
      }
      pts.push(horizontal ? [c, cur] : [cur, c]);
    }
    this.addCanalPath(pts);
  }

  addRoadSegment(x1, y1, x2, y2) {
    const dx = Math.sign(x2 - x1);
    const dy = Math.sign(y2 - y1);
    let x = x1;
    let y = y1;
    while (true) {
      if (this.inBounds(x, y)) {
        const cell = this.grid[y][x];
        if (cell.terrain !== 'road') {
          cell.terrain = 'road';
          this.roads.push([x, y]);
        }
      }
      if (x === x2 && y === y2) break;
      if (x !== x2) x += dx;
      else if (y !== y2) y += dy;
    }
  }

  addSidewalkTile(x, y, type = 'sidewalk') {
    if (!this.inBounds(x, y)) return;
    const cell = this.grid[y][x];
    if (cell.terrain === 'empty_land') {
      cell.terrain = type;
      this.sidewalks.push({ gx: x, gy: y, type });
    }
  }

  addChattarPlaza(cx, cy, landmarkKey) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        this.addSidewalkTile(cx + dx, cy + dy, 'plaza');
      }
    }
    if (landmarkKey) {
      this.tryPlaceCity(landmarkKey, cx, cy, { allowOnPlaza: true });
    }
  }

  reserveOpenPocket(gx, gy, sz) {
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        const x = gx + dx;
        const y = gy + dy;
        if (!this.inBounds(x, y)) return false;
        const c = this.grid[y][x];
        if (
          c.terrain === 'road' ||
          c.terrain === 'water' ||
          c.terrain === 'sea' ||
          c.occupied ||
          c.vacant ||
          c.emptyRentLot
        ) {
          return false;
        }
      }
    }
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        this.grid[gy + dy][gx + dx].reserved = true;
      }
    }
    return true;
  }

  tryPlaceVacantCluster(gx, gy, sz) {
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        const x = gx + dx;
        const y = gy + dy;
        if (!this.inBounds(x, y)) return false;
        const c = this.grid[y][x];
        if (
          c.terrain !== 'empty_land' ||
          c.occupied ||
          c.vacant ||
          c.emptyRentLot ||
          c.reserved ||
          c.devLot
        ) {
          return false;
        }
      }
    }
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        const c = this.grid[gy + dy][gx + dx];
        c.vacant = true;
        c.occupied = true;
      }
    }
    this.vacantClusters.push({ gx, gy, size: sz });
    return true;
  }

  placeInitialPlayerNearest(id, sz, prefX, prefY) {
    let best = null;
    let bestScore = Infinity;
    for (let y = 2; y < this.size - sz - 1; y++) {
      for (let x = 2; x < this.size - sz - 1; x++) {
        if (!this.canPlaceFootprint(x, y, sz, { requireGrass: true })) continue;
        const dist = Math.abs(x - prefX) + Math.abs(y - prefY);
        const roadBonus = this.touchesRoad(x, y, sz) ? -4 : 0;
        const score = dist + roadBonus;
        if (score < bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }
    }
    if (best) {
      return this.placeInitialPlayerBuilding(id, best.x, best.y, sz);
    }
    return false;
  }

  placeNatureBorder(spriteKey, opts = {}) {
    const sz = getSpriteFootprint(spriteKey);
    const meta = MANIFEST.sprites[spriteKey];
    const allowed = Array.isArray(meta?.allowedSurfaces) ? meta.allowedSurfaces : ['empty_land'];
    const preferEdge = opts.edge || 'outer';
    const band = opts.band || 4;
    const s = this.size;
    const candidates = [];

    for (let y = 0; y <= s - sz; y++) {
      for (let x = 0; x <= s - sz; x++) {
        if (preferEdge === 'north' && y > band) continue;
        if (preferEdge === 'west' && x > band) continue;
        if (preferEdge === 'south' && y + sz < s - band) continue;
        if (preferEdge === 'east' && x + sz < s - band) continue;
        if (
          preferEdge === 'outer' &&
          x > band - 1 &&
          y > band - 1 &&
          x + sz < s - (band - 1) &&
          y + sz < s - (band - 1)
        ) {
          continue;
        }
        let ok = true;
        for (let dy = 0; dy < sz && ok; dy++) {
          for (let dx = 0; dx < sz; dx++) {
            const c = this.grid[y + dy][x + dx];
            if (
              c.occupied ||
              c.vacant ||
              c.emptyRentLot ||
              c.reserved ||
              c.devLot ||
              c.terrain === 'road' ||
              !allowed.includes(c.terrain)
            ) {
              ok = false;
              break;
            }
          }
        }
        if (!ok) continue;
        if (this.violatesSpacing(spriteKey, x, y, sz)) continue;
        candidates.push({ x, y, score: this.rng() });
      }
    }
    if (candidates.length === 0) return false;
    candidates.sort((a, b) => b.score - a.score);
    const pick = candidates[0];
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        const cell = this.grid[pick.y + dy][pick.x + dx];
        cell.occupied = true;
        cell.spriteKey = spriteKey;
      }
    }
    const entry = { gx: pick.x, gy: pick.y, spriteKey, facing: 'sw', leasable: false };
    if (sz > 1) entry.size = sz;
    this.cityStructures.push(entry);
    return true;
  }

  canPlaceFootprint(gx, gy, sz, { allowOnPlaza = false, allowOnSidewalk = true, requireGrass = false } = {}) {
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        const x = gx + dx;
        const y = gy + dy;
        if (!this.inBounds(x, y)) return false;
        const c = this.grid[y][x];
        if (c.occupied || c.vacant || c.emptyRentLot || c.reserved || c.devLot) return false;
        if (c.terrain === 'road' || c.terrain === 'water' || c.terrain === 'sea') return false;
        if (requireGrass && c.terrain !== 'empty_land') return false;
        if (!allowOnPlaza && c.terrain === 'plaza') return false;
        if (!allowOnSidewalk && c.terrain === 'sidewalk') return false;
      }
    }
    return true;
  }

  touchesRoad(gx, gy, sz) {
    const isRoad = (x, y) => this.inBounds(x, y) && this.grid[y][x].terrain === 'road';
    for (let i = 0; i < sz; i++) {
      if (isRoad(gx + i, gy - 1) || isRoad(gx + i, gy + sz) || isRoad(gx - 1, gy + i) || isRoad(gx + sz, gy + i)) {
        return true;
      }
    }
    return false;
  }

  touchesPlaza(gx, gy, sz) {
    const isPlaza = (x, y) => this.inBounds(x, y) && this.grid[y][x].terrain === 'plaza';
    for (let i = 0; i < sz; i++) {
      if (isPlaza(gx + i, gy - 1) || isPlaza(gx + i, gy + sz) || isPlaza(gx - 1, gy + i) || isPlaza(gx + sz, gy + i)) {
        return true;
      }
    }
    return false;
  }

  autoFacing(gx, gy, sz) {
    const isFrontage = (x, y) =>
      this.inBounds(x, y) &&
      (this.grid[y][x].terrain === 'road' || this.grid[y][x].terrain === 'plaza');
    let sw = 0;
    let se = 0;
    for (let i = 0; i < sz; i++) {
      if (isFrontage(gx + i, gy + sz)) sw += 2;
      if (isFrontage(gx + i, gy - 1)) sw += 1;
      if (isFrontage(gx + sz, gy + i)) se += 2;
      if (isFrontage(gx - 1, gy + i)) se += 1;
    }
    if (se > sw) return 'se';
    if (sw > se) return 'sw';
    return this.rng() > 0.5 ? 'se' : 'sw';
  }

  violatesSpacing(spriteKey, gx, gy, sz) {
    if (!CONTIGUOUS_NATURE_KEYS.has(spriteKey)) {
      for (let dy = 0; dy < sz; dy++) {
        for (let dx = 0; dx < sz; dx++) {
          const x = gx + dx;
          const y = gy + dy;
          for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + ox;
            const ny = y + oy;
            if (!this.inBounds(nx, ny)) continue;
            if (nx >= gx && nx < gx + sz && ny >= gy && ny < gy + sz) continue;
            if (this.grid[ny][nx].spriteKey === spriteKey) return true;
          }
        }
      }
    }

    if (TALL_BUILDINGS.has(spriteKey) && sz === 1) {
      const isTall = (x, y) => this.inBounds(x, y) && TALL_BUILDINGS.has(this.grid[y][x].spriteKey);
      let runX = 1;
      for (let x = gx - 1; isTall(x, gy); x--) runX++;
      for (let x = gx + 1; isTall(x, gy); x++) runX++;
      if (runX >= 3) return true;

      let runY = 1;
      for (let y = gy - 1; isTall(gx, y); y--) runY++;
      for (let y = gy + 1; isTall(gx, y); y++) runY++;
      if (runY >= 3) return true;
    }

    if (UTILITIES.has(spriteKey)) {
      const prev = this.utilityCoords.get(spriteKey) || [];
      for (const pt of prev) {
        if (Math.hypot(gx - pt.x, gy - pt.y) < 7) return true;
      }
    }

    return false;
  }

  tryPlaceCity(spriteKey, gx, gy, opts = {}) {
    const sz = getSpriteFootprint(spriteKey);
    const requireGrass =
      spriteKey === 'city_park' ||
      spriteKey === 'city_open_maath' ||
      spriteKey === 'bd_pukur_ghat' ||
      spriteKey === 'city_flower_garden' ||
      Boolean(opts.requireGrass);
    if (!this.canPlaceFootprint(gx, gy, sz, { ...opts, requireGrass })) return false;
    if (
      spriteKey === 'city_flower_garden' &&
      !this.touchesRoad(gx, gy, sz) &&
      !this.touchesPlaza(gx, gy, sz)
    ) {
      return false;
    }
    if (!opts.ignoreSpacing && this.violatesSpacing(spriteKey, gx, gy, sz)) return false;

    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        const cell = this.grid[gy + dy][gx + dx];
        cell.occupied = true;
        cell.spriteKey = spriteKey;
      }
    }
    if (UTILITIES.has(spriteKey)) {
      if (!this.utilityCoords.has(spriteKey)) this.utilityCoords.set(spriteKey, []);
      this.utilityCoords.get(spriteKey).push({ x: gx, y: gy });
    }

    const entry = {
      gx,
      gy,
      spriteKey,
      facing: opts.facing || this.autoFacing(gx, gy, sz),
      leasable: Boolean(opts.leasable && sz === 1 && !opts.constructionDaysLeft),
    };
    if (sz > 1) entry.size = sz;
    if (opts.constructionDaysLeft > 0) entry.constructionDaysLeft = opts.constructionDaysLeft;
    this.cityStructures.push(entry);
    return true;
  }

  placeInitialPlayerBuilding(id, gx, gy, sz) {
    if (!this.canPlaceFootprint(gx, gy, sz, { requireGrass: true })) return false;
    for (let dy = 0; dy < sz; dy++) {
      for (let dx = 0; dx < sz; dx++) {
        this.grid[gy + dy][gx + dx].occupied = true;
      }
    }
    this.initialPlayerBuildings.push({
      id,
      gx,
      gy,
      facing: this.autoFacing(gx, gy, sz),
    });
    return true;
  }

  placeLandmarkInDistrict(spriteKey, district, opts = {}) {
    const sz = getSpriteFootprint(spriteKey);
    const candidates = [];
    for (let y = 1; y < this.size - sz; y++) {
      for (let x = 1; x < this.size - sz; x++) {
        if (district && this.grid[y][x].district !== district) continue;
        if (
          !this.canPlaceFootprint(x, y, sz, {
            requireGrass:
              spriteKey === 'city_park' ||
              spriteKey === 'city_open_maath' ||
              spriteKey === 'bd_pukur_ghat' ||
              spriteKey === 'city_flower_garden',
            ...opts,
          })
        ) {
          continue;
        }
        if (
          spriteKey === 'city_flower_garden' &&
          !this.touchesRoad(x, y, sz) &&
          !this.touchesPlaza(x, y, sz)
        ) {
          continue;
        }
        const nearRoad = this.touchesRoad(x, y, sz) ? 1 : 0;
        candidates.push({ x, y, nearRoad });
      }
    }
    if (candidates.length === 0) return false;
    candidates.sort((a, b) => b.nearRoad - a.nearRoad);
    const topSlice = candidates.slice(0, Math.max(1, Math.min(28, Math.ceil(candidates.length * 0.55))));
    for (let attempt = 0; attempt < topSlice.length; attempt++) {
      const pick = topSlice[Math.floor(this.rng() * topSlice.length)];
      if (this.tryPlaceCity(spriteKey, pick.x, pick.y, opts)) return true;
    }
    for (const pick of candidates) {
      if (this.tryPlaceCity(spriteKey, pick.x, pick.y, opts)) return true;
    }
    return false;
  }

  /**
   * Populate district landmarks, leasable storefronts, active city construction,
   * city_dev_lots, and airy uncongested street-frontage buildings (ZERO border arch spam!).
   */
  populateDistricts({
    required2x2 = [],
    required1x1 = [],
    leasableCount = 8,
    constructingSpecs = [],
    devLotCount = 8,
    targetFillRatio = 0.24,
  }) {
    for (const spec of required2x2) {
      const { key, district = null, constructionDaysLeft = 0 } =
        typeof spec === 'string' ? { key: spec } : spec;
      this.placeLandmarkInDistrict(key, district, { constructionDaysLeft });
    }

    for (const spec of required1x1) {
      const { key, district = null, leasable = false, constructionDaysLeft = 0 } =
        typeof spec === 'string' ? { key: spec } : spec;
      this.placeLandmarkInDistrict(key, district, { leasable, constructionDaysLeft });
    }

    for (const cSpec of constructingSpecs) {
      this.placeLandmarkInDistrict(cSpec.key, cSpec.district || null, {
        constructionDaysLeft: cSpec.days,
      });
    }

    let leasablePlaced = this.cityStructures.filter((s) => s.leasable).length;
    const roadSlots = [];
    for (let y = 1; y < this.size - 1; y++) {
      for (let x = 1; x < this.size - 1; x++) {
        if (this.touchesRoad(x, y, 1) && this.canPlaceFootprint(x, y, 1)) {
          roadSlots.push({ x, y, district: this.grid[y][x].district });
        }
      }
    }
    for (let i = roadSlots.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [roadSlots[i], roadSlots[j]] = [roadSlots[j], roadSlots[i]];
    }

    let leaseIdx = 0;
    for (const slot of roadSlots) {
      if (leasablePlaced >= leasableCount) break;
      const pool = DISTRICT_POOLS[slot.district]?.leasable || LEASABLE_POOL;
      const key = leaseIdx < LEASABLE_POOL.length ? LEASABLE_POOL[leaseIdx] : pool[leaseIdx % pool.length];
      leaseIdx += 1;
      if (this.tryPlaceCity(key, slot.x, slot.y, { leasable: true })) {
        leasablePlaced += 1;
      }
    }

    let devPlaced = 0;
    for (const slot of roadSlots) {
      if (devPlaced >= devLotCount) break;
      const c = this.grid[slot.y][slot.x];
      if (
        c.terrain === 'empty_land' &&
        !c.occupied &&
        !c.vacant &&
        !c.emptyRentLot &&
        !c.reserved &&
        !c.devLot
      ) {
        c.devLot = true;
        this.cityDevLots.push([slot.x, slot.y]);
        devPlaced += 1;
      }
    }

    // Airy, uncongested street-frontage infill ONLY (leaving inner courtyards & buildable pockets open!)
    const totalArea = this.size * this.size;
    const maxStructures = Math.floor(totalArea * targetFillRatio);

    for (let idx = 0; idx < roadSlots.length; idx++) {
      if (this.cityStructures.length >= maxStructures) break;
      // Leave ~25% of remaining roadside tiles open so player 1x1/2x2 placements breathe naturally
      if (idx % 4 === 3) continue;
      const slot = roadSlots[idx];
      if (!this.canPlaceFootprint(slot.x, slot.y, 1)) continue;
      const pool = DISTRICT_POOLS[slot.district]?.oneByOne || DISTRICT_POOLS.commercial_hub.oneByOne;
      const startIdx = Math.floor(this.rng() * pool.length);
      for (let i = 0; i < pool.length; i++) {
        let key = pool[(startIdx + i) % pool.length];
        if (key === 'city_park' && this.grid[slot.y][slot.x].terrain !== 'empty_land') {
          key = 'city_tree_grove';
        }
        if (this.tryPlaceCity(key, slot.x, slot.y)) {
          break;
        }
      }
    }
  }

  tryPlaceEmptyRentLot(gx, gy) {
    if (!this.canPlaceFootprint(gx, gy, 1, { requireGrass: true })) return false;
    const cell = this.grid[gy][gx];
    cell.emptyRentLot = true;
    this.emptyRentLots.push([gx, gy]);
    return true;
  }

  /**
   * Strict Biome & Prop Sanity Validator across the finished scenario map.
   */
  validateBiomeAndPropSanity() {
    const isHighlandAllowed = HIGHLAND_SCENARIO_IDS.has(this.id);
    const hasOrthogonalNeighbor = (gx, gy, sz, pred) => {
      for (let i = 0; i < sz; i++) {
        const probes = [
          [gx + i, gy - 1],
          [gx + i, gy + sz],
          [gx - 1, gy + i],
          [gx + sz, gy + i],
        ];
        for (const [px, py] of probes) {
          if (this.inBounds(px, py) && pred(this.grid[py][px], px, py)) return true;
        }
      }
      return false;
    };

    for (const cs of this.cityStructures) {
      const sz = cs.size || getSpriteFootprint(cs.spriteKey);
      if (
        !isHighlandAllowed &&
        (cs.spriteKey === 'nat_mountain_peak' ||
          cs.spriteKey === 'nat_tea_garden' ||
          cs.spriteKey === 'nat_waterfall_cliff' ||
          cs.spriteKey === 'nat_hill_green' ||
          cs.spriteKey === 'nat_rock_outcrop')
      ) {
        throw new Error(
          `Biome Sanity Violation (${this.id}): Highland sprite '${cs.spriteKey}' forbidden on flat delta/urban map!`
        );
      }

      if (cs.spriteKey === 'nat_tea_garden') {
        const touchesAnotherTea = hasOrthogonalNeighbor(
          cs.gx,
          cs.gy,
          sz,
          (cell) => cell.spriteKey === 'nat_tea_garden'
        );
        if (!touchesAnotherTea) {
          throw new Error(
            `Biome Sanity Violation (${this.id}): Lone non-contiguous nat_tea_garden at (${cs.gx},${cs.gy})!`
          );
        }
      }

      if (cs.spriteKey === 'nat_mountain_peak') {
        const touchesHighland = hasOrthogonalNeighbor(
          cs.gx,
          cs.gy,
          sz,
          (cell) =>
            cell.spriteKey === 'nat_mountain_peak' ||
            cell.spriteKey === 'nat_hill_green' ||
            cell.spriteKey === 'nat_waterfall_cliff'
        );
        if (!touchesHighland) {
          throw new Error(
            `Biome Sanity Violation (${this.id}): Isolated nat_mountain_peak at (${cs.gx},${cs.gy})!`
          );
        }
      }

      if (cs.spriteKey === 'nat_waterfall_cliff') {
        const touchesPeakOrHill = hasOrthogonalNeighbor(
          cs.gx,
          cs.gy,
          sz,
          (cell) => cell.spriteKey === 'nat_mountain_peak' || cell.spriteKey === 'nat_hill_green'
        );
        const emptiesIntoWater = hasOrthogonalNeighbor(
          cs.gx,
          cs.gy,
          sz,
          (cell) => cell.terrain === 'water' || cell.isWaterBase
        );
        if (!touchesPeakOrHill || !emptiesIntoWater) {
          throw new Error(
            `Biome Sanity Violation (${this.id}): Waterfall at (${cs.gx},${cs.gy}) must touch mountain/hill (${touchesPeakOrHill}) AND empty into water (${emptiesIntoWater})!`
          );
        }
      }

      if (cs.spriteKey === 'city_flower_garden') {
        const onEntrance =
          this.touchesRoad(cs.gx, cs.gy, sz) || this.touchesPlaza(cs.gx, cs.gy, sz);
        if (!onEntrance) {
          throw new Error(
            `Prop Sanity Violation (${this.id}): Wooden arch (city_flower_garden) at (${cs.gx},${cs.gy}) disconnected from road/plaza!`
          );
        }
      }
    }
  }

  buildMapPayload() {
    this.validateBiomeAndPropSanity();
    const payload = {
      defaultDistrict: this.defaultDistrict,
      districtZones: this.districtZones,
      seas: this.seas,
      canals: this.canals,
      roads: this.roads,
      sidewalks: this.sidewalks,
      vacantClusters: this.vacantClusters,
      cityDevLots: this.cityDevLots,
      cityStructures: this.cityStructures,
    };
    if (this.emptyRentLots.length > 0) {
      payload.emptyRentLots = this.emptyRentLots;
    }
    return payload;
  }
}

function buildAllScenarios() {
  const scenarios = [];

  // -------------------------------------------------------------------------
  // Scenario 0: First Steps of Khidmah (22x22 Interactive Tutorial)
  // -------------------------------------------------------------------------
  {
    const s = 22;
    const b = new MapBuilder('tutorial_0', s, 'quiet_suburbs', [
      { x1: 0, y1: 0, x2: 10, y2: 10, district: 'commercial_hub' },
      { x1: 0, y1: 11, x2: 10, y2: 21, district: 'low_income_residential' },
      { x1: 11, y1: 0, x2: 21, y2: 21, district: 'quiet_suburbs' },
    ]);

    b.addSteppedCanal(true, 18, 0, s - 1, 10, 0);
    b.addRoadSegment(7, 1, 7, s - 2);
    b.addRoadSegment(14, 1, 14, s - 2);
    b.addRoadSegment(1, 7, s - 2, 7);
    b.addRoadSegment(1, 14, s - 2, 14);
    b.sanitizeCanalsAndRoads();

    b.addChattarPlaza(12, 12, 'bd_botgach_chattar');

    const waterTile = { gx: 8, gy: 6 };
    const dawahTile = { gx: 5, gy: 6 };
    b.reserveOpenPocket(waterTile.gx, waterTile.gy, 1);
    b.reserveOpenPocket(dawahTile.gx, dawahTile.gy, 1);
    b.reserveOpenPocket(8, 5, 1);
    b.reserveOpenPocket(4, 6, 1);

    if (!b.tryPlaceVacantCluster(8, 8, 2)) throw new Error('tutorial_0 2x2 vacant cluster failed');
    const waqfTile = { gx: 8, gy: 8 };
    if (!b.tryPlaceVacantCluster(12, 8, 1)) throw new Error('tutorial_0 1x1 vacant cluster 1 failed');
    if (!b.tryPlaceVacantCluster(6, 12, 1)) throw new Error('tutorial_0 1x1 vacant cluster 2 failed');
    b.tryPlaceEmptyRentLot(15, 8);

    if (!b.tryPlaceCity('bd_pukur_ghat', 16, 10, { requireGrass: true })) throw new Error('tutorial_0 pukur failed');
    if (!b.tryPlaceCity('bd_mudir_dokan', 6, 6, { leasable: true, facing: 'sw' })) throw new Error('tutorial_0 lease1 failed');
    const leaseTile = { gx: 6, gy: 6 };
    if (!b.tryPlaceCity('bd_mudir_dokan', 8, 12, { leasable: true, facing: 'se' })) throw new Error('tutorial_0 lease2 failed');
    if (!b.tryPlaceCity('city_shop', 6, 8, { leasable: true, facing: 'se' })) throw new Error('tutorial_0 city_shop failed');
    b.tryPlaceCity('bd_tong_stall', 5, 8);
    b.tryPlaceCity('bd_rickshaw_stand', 13, 6);
    b.tryPlaceCity('city_park', 16, 4, { requireGrass: true });

    b.populateDistricts({
      required1x1: [
        { key: 'bd_tin_shed_house', district: 'low_income_residential' },
        { key: 'city_house_suburban', district: 'quiet_suburbs' },
      ],
      leasableCount: 4,
      constructingSpecs: [
        { key: 'city_house_suburban', district: 'quiet_suburbs', days: 3 },
        { key: 'bd_tin_shed_house', district: 'low_income_residential', days: 2 },
        { key: 'city_office', district: 'commercial_hub', days: 4 },
      ],
      devLotCount: 4,
      targetFillRatio: 0.16,
    });
    b.placeNatureBorder('nat_paddy_field', { edge: 'north' });
    b.placeNatureBorder('nat_bamboo_grove', { edge: 'west' });
    b.placeNatureBorder('nat_bamboo_grove', { edge: 'east' });

    scenarios.push({
      id: 'tutorial_0',
      order: 0,
      isEndless: false,
      isTutorial: true,
      size: s,
      titleKey: 'scenario.tutorial_0.title',
      briefKey: 'scenario.tutorial_0.brief',
      tutorialHints: { waterTile, leaseTile, waqfTile, dawahTile },
      startingStats: {
        funds: 8500, trust: 22, ikhlas: 78, oldMuslims: 35, newMuslims: 1, targetOldMuslimBenchmark: 70,
      },
      bank: { facilityAmount: 3000, voluntaryOptions: [1500, 3000] },
      initialUnlockedBuildings: ['water_station', 'musalla', 'waqf_shop', 'dawah_stall', 'food_tent', 'maktab'],
      progressiveUnlocks: [],
      victoryTargets: {
        requiredBuildings: [
          { id: 'water_station', count: 1 },
          { id: 'musalla', count: 1 },
          { id: 'waqf_shop', count: 1 },
          { id: 'dawah_stall', count: 1 },
        ],
        maintainedStandards: { noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 0.5: Stewardship & Growth (22x22 Intermediate Tutorial)
  // -------------------------------------------------------------------------
  {
    const s = 22;
    const b = new MapBuilder('tutorial_0_5', s, 'quiet_suburbs', [
      { x1: 0, y1: 0, x2: 10, y2: 10, district: 'commercial_hub' },
      { x1: 0, y1: 11, x2: 10, y2: 21, district: 'low_income_residential' },
      { x1: 11, y1: 0, x2: 21, y2: 21, district: 'quiet_suburbs' },
    ]);

    b.addSteppedCanal(true, 18, 0, s - 1, 10, 0);
    b.addRoadSegment(7, 1, 7, s - 2);
    b.addRoadSegment(14, 1, 14, s - 2);
    b.addRoadSegment(1, 7, s - 2, 7);
    b.addRoadSegment(1, 14, s - 2, 14);
    b.sanitizeCanalsAndRoads();

    b.addChattarPlaza(12, 12, 'bd_botgach_chattar');

    const masjidTile = { gx: 8, gy: 8 };
    const maktabTile = { gx: 8, gy: 6 };
    const emptyLotTile = { gx: 12, gy: 8 };
    if (!b.placeInitialPlayerBuilding('neighborhood_masjid', masjidTile.gx, masjidTile.gy, 2)) {
      throw new Error('tutorial_0_5 neighborhood_masjid placement failed');
    }
    if (!b.tryPlaceVacantCluster(6, 8, 1)) throw new Error('tutorial_0_5 waqf vacant failed');
    b.initialPlayerBuildings.push({ id: 'waqf_shop', gx: 6, gy: 8, facing: 'se' });
    b.reserveOpenPocket(maktabTile.gx, maktabTile.gy, 1);
    b.reserveOpenPocket(9, 6, 1);
    if (!b.tryPlaceEmptyRentLot(emptyLotTile.gx, emptyLotTile.gy)) {
      throw new Error('tutorial_0_5 empty_rent_lot failed');
    }
    if (!b.tryPlaceVacantCluster(6, 12, 1)) throw new Error('tutorial_0_5 extra vacant failed');

    if (!b.tryPlaceCity('bd_pukur_ghat', 16, 10, { requireGrass: true })) throw new Error('tutorial_0_5 pukur failed');
    if (!b.tryPlaceCity('bd_mudir_dokan', 6, 6, { leasable: true, facing: 'sw' })) throw new Error('tutorial_0_5 lease1 failed');
    if (!b.tryPlaceCity('city_bookstore_shop', 8, 12, { leasable: true, facing: 'se' })) throw new Error('tutorial_0_5 lease2 failed');
    b.tryPlaceCity('bd_tong_stall', 5, 8);
    b.tryPlaceCity('bd_rickshaw_stand', 13, 6);
    b.tryPlaceCity('city_park', 16, 4, { requireGrass: true });

    b.populateDistricts({
      required1x1: [
        { key: 'bd_tin_shed_house', district: 'low_income_residential' },
        { key: 'city_house_suburban', district: 'quiet_suburbs' },
      ],
      leasableCount: 4,
      constructingSpecs: [
        { key: 'city_house_suburban', district: 'quiet_suburbs', days: 3 },
        { key: 'bd_tin_shed_house', district: 'low_income_residential', days: 2 },
        { key: 'city_office', district: 'commercial_hub', days: 4 },
      ],
      devLotCount: 4,
      targetFillRatio: 0.16,
    });
    b.placeNatureBorder('nat_paddy_field', { edge: 'north' });
    b.placeNatureBorder('nat_bamboo_grove', { edge: 'west' });
    b.placeNatureBorder('nat_bamboo_grove', { edge: 'east' });

    scenarios.push({
      id: 'tutorial_0_5',
      order: 0.5,
      isEndless: false,
      isTutorial: true,
      startingMonth: 8,
      size: s,
      titleKey: 'scenario.tutorial_0_5.title',
      briefKey: 'scenario.tutorial_0_5.brief',
      tutorialHints: { masjidTile, maktabTile, emptyLotTile },
      startingStats: {
        funds: 6500, amanahPool: 320, trust: 36, ikhlas: 84, oldMuslims: 65, newMuslims: 4, targetOldMuslimBenchmark: 110,
      },
      bank: { facilityAmount: 3000, voluntaryOptions: [1500, 3000] },
      initialPlayerBuildings: b.initialPlayerBuildings,
      initialUnlockedBuildings: ['musalla', 'neighborhood_masjid', 'maktab', 'library_annex', 'water_station', 'food_tent', 'waqf_shop', 'waqf_bakery', 'iftar_pavilion'],
      progressiveUnlocks: [],
      victoryTargets: {
        popularity: 250,
        trust: 40,
        oldMuslims: 75,
        requiredBuildings: [
          { id: 'maktab', count: 1 },
        ],
        maintainedStandards: { noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 1: The Quiet Mofussil (26x26) — Pop 2,500
  // -------------------------------------------------------------------------
  {
    const s = 26;
    const b = new MapBuilder('s1', s, 'quiet_suburbs', [
      { x1: 0, y1: 0, x2: 12, y2: 12, district: 'commercial_hub' },
      { x1: 13, y1: 0, x2: 25, y2: 12, district: 'university_quarter' },
      { x1: 0, y1: 13, x2: 12, y2: 25, district: 'low_income_residential' },
      { x1: 13, y1: 13, x2: 25, y2: 25, district: 'quiet_suburbs' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s1);
    b.populateDistricts({
      required2x2: [
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
      ],
      required1x1: [
        { key: 'bd_tong_stall', district: 'low_income_residential' },
        { key: 'bd_mudir_dokan', district: 'low_income_residential', leasable: true },
        { key: 'city_shop', district: 'commercial_hub', leasable: true },
        { key: 'city_office', district: 'commercial_hub', leasable: true },
        { key: 'city_house_suburban', district: 'quiet_suburbs' },
        { key: 'city_bookstore_shop', district: 'university_quarter', leasable: true },
      ],
      leasableCount: 7,
      constructingSpecs: [
        { key: 'city_dhaka_flat', district: 'quiet_suburbs', days: 3 },
        { key: 'bd_tin_shed_house', district: 'low_income_residential', days: 2 },
        { key: 'city_office', district: 'commercial_hub', days: 5 },
        { key: 'city_duplex_villa', district: 'quiet_suburbs', days: 7 },
        { key: 'bd_mudir_dokan', district: 'low_income_residential', days: 4 },
      ],
      devLotCount: 7,
      targetFillRatio: 0.22,
    });

    scenarios.push({
      id: 's1',
      order: 1,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s1.title',
      briefKey: 'scenario.s1.brief',
      startingStats: {
        funds: 9500, trust: 28, ikhlas: 75, oldMuslims: 45, newMuslims: 2, targetOldMuslimBenchmark: 135,
      },
      bank: { facilityAmount: 3000, voluntaryOptions: [1500, 3000] },
      initialUnlockedBuildings: ['musalla', 'water_station', 'food_tent', 'dawah_stall', 'waqf_shop', 'maktab'],
      progressiveUnlocks: [
        { popularity: 300, trust: 0, unlock: ['medical_outpost', 'inquiry_desk', 'library_annex', 'waqf_bakery'] },
        { popularity: 700, trust: 0, unlock: ['neighborhood_masjid', 'relief_depot', 'support_office', 'mahfil_stage'] },
        { popularity: 1200, trust: 0, unlock: ['new_muslim_hub', 'print_room', 'iftar_pavilion', 'workshop_hall', 'waqf_apartment'] },
        { popularity: 1800, trust: 0, unlock: ['grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 2500,
        trust: 40,
        oldMuslims: 135,
        newMuslims: 12,
        requiredBuildings: [
          { id: 'neighborhood_masjid', count: 1 },
          { id: 'waqf_shop', count: 1 },
        ],
        maintainedStandards: { ikhlas: 75, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 2: Emerald Terraces / পান্না উপত্যকা (28x28 Highland Tea Biome) — Pop 5,500
  // -------------------------------------------------------------------------
  {
    const s = 28;
    const b = new MapBuilder('s2', s, 'low_income_residential', [
      { x1: 0, y1: 0, x2: 13, y2: 13, district: 'quiet_suburbs' },
      { x1: 14, y1: 0, x2: 27, y2: 13, district: 'commercial_hub' },
      { x1: 0, y1: 14, x2: 15, y2: 27, district: 'low_income_residential' },
      { x1: 16, y1: 14, x2: 27, y2: 27, district: 'quiet_suburbs' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s2);
    b.populateDistricts({
      required2x2: [
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
      ],
      required1x1: [
        { key: 'bd_tin_shed_house', district: 'low_income_residential' },
        { key: 'bd_tong_stall', district: 'low_income_residential' },
        { key: 'bd_mudir_dokan', district: 'low_income_residential', leasable: true },
        { key: 'bd_pharmacy_corner', district: 'commercial_hub', leasable: true },
        { key: 'city_house_suburban', district: 'quiet_suburbs' },
        { key: 'city_water_tower', district: 'low_income_residential' },
      ],
      leasableCount: 8,
      constructingSpecs: [
        { key: 'bd_tin_shed_house', district: 'low_income_residential', days: 2 },
        { key: 'city_house_suburban', district: 'quiet_suburbs', days: 3 },
        { key: 'bd_mudir_dokan', district: 'low_income_residential', days: 4 },
        { key: 'city_community_center', district: 'quiet_suburbs', days: 6 },
        { key: 'city_shop', district: 'commercial_hub', days: 3 },
      ],
      devLotCount: 7,
      targetFillRatio: 0.22,
    });

    scenarios.push({
      id: 's2',
      order: 2,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s2.title',
      briefKey: 'scenario.s2.brief',
      startingStats: {
        funds: 11500, trust: 26, ikhlas: 76, oldMuslims: 55, newMuslims: 3, targetOldMuslimBenchmark: 185,
      },
      bank: { facilityAmount: 3800, voluntaryOptions: [1900, 3800] },
      initialUnlockedBuildings: [
        'musalla', 'maktab', 'water_station', 'food_tent', 'medical_outpost',
        'dawah_stall', 'waqf_shop', 'waqf_bakery',
      ],
      progressiveUnlocks: [
        { popularity: 800, trust: 0, unlock: ['neighborhood_masjid', 'inquiry_desk', 'library_annex', 'relief_depot', 'support_office'] },
        { popularity: 2200, trust: 0, unlock: ['new_muslim_hub', 'print_room', 'workshop_hall', 'iftar_pavilion', 'waqf_apartment'] },
        { popularity: 3800, trust: 0, unlock: ['mahfil_stage', 'grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 5500,
        trust: 46,
        oldMuslims: 195,
        newMuslims: 18,
        requiredBuildings: [
          { id: 'water_station', count: 2 },
          { id: 'medical_outpost', count: 1 },
          { id: 'maktab', count: 1 },
          { id: 'waqf_shop', count: 2 },
        ],
        maintainedStandards: { ikhlas: 76, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 3: Concrete & Commuters (28x28) — Pop 8,500
  // -------------------------------------------------------------------------
  {
    const s = 28;
    const b = new MapBuilder('s3', s, 'commercial_hub', [
      { x1: 0, y1: 0, x2: 17, y2: 17, district: 'commercial_hub' },
      { x1: 18, y1: 0, x2: 27, y2: 13, district: 'university_quarter' },
      { x1: 0, y1: 18, x2: 14, y2: 27, district: 'low_income_residential' },
      { x1: 15, y1: 14, x2: 27, y2: 27, district: 'quiet_suburbs' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s3);
    b.populateDistricts({
      required2x2: [
        { key: 'city_shopping_arcade', district: 'commercial_hub' },
        { key: 'city_community_center', district: 'quiet_suburbs' },
      ],
      required1x1: [
        { key: 'city_office_tall', district: 'commercial_hub' },
        { key: 'city_bus_stop', district: 'commercial_hub' },
        { key: 'city_parking_lot', district: 'commercial_hub' },
        { key: 'bd_rickshaw_stand', district: 'commercial_hub' },
        { key: 'bd_biryani_hotel', district: 'commercial_hub' },
        { key: 'bd_pharmacy_corner', district: 'commercial_hub', leasable: true },
      ],
      leasableCount: 14,
      constructingSpecs: [
        { key: 'city_office_tall', district: 'commercial_hub', days: 4 },
        { key: 'city_shopping_arcade', district: 'commercial_hub', days: 8 },
        { key: 'city_dhaka_flat', district: 'quiet_suburbs', days: 3 },
        { key: 'city_shop', district: 'commercial_hub', days: 2 },
        { key: 'city_bus_stop', district: 'commercial_hub', days: 5 },
        { key: 'city_apartment', district: 'quiet_suburbs', days: 6 },
      ],
      devLotCount: 8,
      targetFillRatio: 0.28,
    });

    scenarios.push({
      id: 's3',
      order: 3,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s3.title',
      briefKey: 'scenario.s3.brief',
      startingStats: {
        funds: 13500, trust: 30, ikhlas: 72, oldMuslims: 85, newMuslims: 5, targetOldMuslimBenchmark: 210,
      },
      bank: { facilityAmount: 4500, voluntaryOptions: [2000, 4500] },
      initialUnlockedBuildings: [
        'musalla', 'maktab', 'library_annex', 'food_tent', 'water_station',
        'medical_outpost', 'dawah_stall', 'inquiry_desk', 'waqf_shop', 'waqf_bakery', 'support_office',
      ],
      progressiveUnlocks: [
        { popularity: 1400, trust: 0, unlock: ['neighborhood_masjid', 'relief_depot', 'print_room', 'mahfil_stage'] },
        { popularity: 3200, trust: 0, unlock: ['new_muslim_hub', 'iftar_pavilion', 'workshop_hall', 'waqf_apartment'] },
        { popularity: 5500, trust: 0, unlock: ['grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 8500,
        trust: 50,
        oldMuslims: 255,
        newMuslims: 26,
        requiredBuildings: [
          { id: 'musalla', count: 4 },
          { id: 'library_annex', count: 1 },
          { id: 'waqf_shop', count: 2 },
        ],
        maintainedStandards: { ikhlas: 75, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 4: Lanes of Old Town (28x28) — Pop 11,500
  // -------------------------------------------------------------------------
  {
    const s = 28;
    const b = new MapBuilder('s4', s, 'high_skepticism', [
      { x1: 0, y1: 0, x2: 14, y2: 14, district: 'high_skepticism' },
      { x1: 15, y1: 0, x2: 27, y2: 14, district: 'commercial_hub' },
      { x1: 0, y1: 15, x2: 15, y2: 27, district: 'low_income_residential' },
      { x1: 16, y1: 15, x2: 27, y2: 27, district: 'quiet_suburbs' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s4);
    b.populateDistricts({
      required2x2: [
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
        { key: 'bd_kacha_bazar', district: 'commercial_hub' },
      ],
      required1x1: [
        { key: 'city_old_town_bari', district: 'high_skepticism' },
        { key: 'city_old_town_bari', district: 'high_skepticism' },
        { key: 'bd_biryani_hotel', district: 'high_skepticism' },
        { key: 'bd_tailor_laundry', district: 'high_skepticism', leasable: true },
        { key: 'bd_mudir_dokan', district: 'low_income_residential', leasable: true },
        { key: 'bd_tong_stall', district: 'low_income_residential' },
      ],
      leasableCount: 10,
      constructingSpecs: [
        { key: 'city_old_town_bari', district: 'high_skepticism', days: 4 },
        { key: 'bd_kacha_bazar', district: 'low_income_residential', days: 7 },
        { key: 'bd_tailor_laundry', district: 'high_skepticism', days: 3 },
        { key: 'city_tenement_row', district: 'low_income_residential', days: 5 },
        { key: 'bd_biryani_hotel', district: 'commercial_hub', days: 2 },
        { key: 'city_dhaka_flat', district: 'quiet_suburbs', days: 8 },
      ],
      devLotCount: 7,
      targetFillRatio: 0.27,
    });

    scenarios.push({
      id: 's4',
      order: 4,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s4.title',
      briefKey: 'scenario.s4.brief',
      startingStats: {
        funds: 14000, trust: 30, ikhlas: 74, oldMuslims: 110, newMuslims: 4, targetOldMuslimBenchmark: 250,
      },
      bank: { facilityAmount: 4500, voluntaryOptions: [2200, 4500] },
      initialUnlockedBuildings: [
        'musalla', 'neighborhood_masjid', 'maktab', 'library_annex', 'food_tent',
        'water_station', 'medical_outpost', 'relief_depot', 'dawah_stall',
        'inquiry_desk', 'waqf_shop', 'waqf_bakery', 'support_office',
      ],
      progressiveUnlocks: [
        { popularity: 2400, trust: 0, unlock: ['print_room', 'mahfil_stage', 'iftar_pavilion', 'workshop_hall'] },
        { popularity: 5200, trust: 0, unlock: ['new_muslim_hub', 'waqf_apartment', 'grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 11500,
        trust: 54,
        oldMuslims: 320,
        newMuslims: 28,
        requiredBuildings: [
          { id: 'waqf_bakery', count: 1 },
          { id: 'food_tent', count: 2 },
          { id: 'neighborhood_masjid', count: 1 },
        ],
        maintainedStandards: { ikhlas: 78, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 5: Campus of Questions (30x30) — Pop 15,000
  // -------------------------------------------------------------------------
  {
    const s = 30;
    const b = new MapBuilder('s5', s, 'university_quarter', [
      { x1: 0, y1: 0, x2: 17, y2: 17, district: 'university_quarter' },
      { x1: 18, y1: 0, x2: 29, y2: 14, district: 'commercial_hub' },
      { x1: 0, y1: 18, x2: 14, y2: 29, district: 'quiet_suburbs' },
      { x1: 15, y1: 15, x2: 29, y2: 29, district: 'high_skepticism' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s5);
    b.populateDistricts({
      required2x2: [
        { key: 'city_university_hall', district: 'university_quarter' },
        { key: 'city_university_hall', district: 'university_quarter' },
      ],
      required1x1: [
        { key: 'city_student_mess', district: 'university_quarter' },
        { key: 'city_student_mess', district: 'university_quarter' },
        { key: 'city_bookstore_shop', district: 'university_quarter', leasable: true },
        { key: 'city_bookstore_shop', district: 'university_quarter', leasable: true },
        { key: 'bd_tong_stall', district: 'university_quarter' },
        { key: 'city_bus_stop', district: 'university_quarter' },
      ],
      leasableCount: 10,
      constructingSpecs: [
        { key: 'city_university_hall', district: 'university_quarter', days: 8 },
        { key: 'city_student_mess', district: 'university_quarter', days: 3 },
        { key: 'city_bookstore_shop', district: 'university_quarter', days: 4 },
        { key: 'city_dhaka_flat', district: 'quiet_suburbs', days: 6 },
        { key: 'city_office', district: 'commercial_hub', days: 2 },
        { key: 'city_tree_grove', district: 'university_quarter', days: 3 },
      ],
      devLotCount: 8,
      targetFillRatio: 0.25,
    });

    scenarios.push({
      id: 's5',
      order: 5,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s5.title',
      briefKey: 'scenario.s5.brief',
      rules: { examWeekBias: true, noisePenaltyMultiplier: 1.35 },
      startingStats: {
        funds: 15000, trust: 25, ikhlas: 75, oldMuslims: 75, newMuslims: 6, targetOldMuslimBenchmark: 240,
      },
      bank: { facilityAmount: 5000, voluntaryOptions: [2500, 5000] },
      initialUnlockedBuildings: [
        'musalla', 'neighborhood_masjid', 'maktab', 'library_annex', 'food_tent',
        'water_station', 'medical_outpost', 'relief_depot', 'support_office',
        'dawah_stall', 'inquiry_desk', 'new_muslim_hub', 'print_room', 'waqf_shop', 'waqf_bakery',
      ],
      progressiveUnlocks: [
        { popularity: 3500, trust: 0, unlock: ['workshop_hall', 'iftar_pavilion', 'mahfil_stage', 'waqf_apartment'] },
        { popularity: 7500, trust: 0, unlock: ['grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 15000,
        trust: 57,
        oldMuslims: 285,
        newMuslims: 48,
        requiredBuildings: [
          { id: 'library_annex', count: 2 },
          { id: 'inquiry_desk', count: 2 },
          { id: 'print_room', count: 1 },
          { id: 'new_muslim_hub', count: 1 },
        ],
        maintainedStandards: { ikhlas: 78, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 6: After the Monsoon (30x30) — Pop 18,000
  // -------------------------------------------------------------------------
  {
    const s = 30;
    const b = new MapBuilder('s6', s, 'low_income_residential', [
      { x1: 0, y1: 0, x2: 18, y2: 18, district: 'low_income_residential' },
      { x1: 19, y1: 0, x2: 29, y2: 15, district: 'commercial_hub' },
      { x1: 0, y1: 19, x2: 15, y2: 29, district: 'high_skepticism' },
      { x1: 16, y1: 16, x2: 29, y2: 29, district: 'quiet_suburbs' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s6);
    b.populateDistricts({
      required2x2: [
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
      ],
      required1x1: [
        { key: 'bd_tin_shed_house', district: 'low_income_residential' },
        { key: 'bd_tin_shed_house', district: 'low_income_residential' },
        { key: 'city_tenement_row', district: 'low_income_residential' },
        { key: 'city_water_tower', district: 'low_income_residential' },
        { key: 'city_waste_depot', district: 'low_income_residential' },
        { key: 'bd_pharmacy_corner', district: 'commercial_hub', leasable: true },
      ],
      leasableCount: 8,
      constructingSpecs: [
        { key: 'bd_tin_shed_house', district: 'low_income_residential', days: 2 },
        { key: 'city_water_tower', district: 'low_income_residential', days: 5 },
        { key: 'city_tenement_row', district: 'low_income_residential', days: 4 },
        { key: 'city_community_center', district: 'quiet_suburbs', days: 8 },
        { key: 'bd_mudir_dokan', district: 'low_income_residential', days: 3 },
        { key: 'city_dhaka_flat', district: 'quiet_suburbs', days: 6 },
      ],
      devLotCount: 8,
      targetFillRatio: 0.24,
    });

    scenarios.push({
      id: 's6',
      order: 6,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s6.title',
      briefKey: 'scenario.s6.brief',
      rules: { frequentMonsoon: true },
      startingStats: {
        funds: 15500, trust: 22, ikhlas: 80, oldMuslims: 95, newMuslims: 4, targetOldMuslimBenchmark: 255,
      },
      bank: { facilityAmount: 5500, voluntaryOptions: [2500, 5500] },
      initialUnlockedBuildings: [
        'musalla', 'neighborhood_masjid', 'maktab', 'library_annex', 'food_tent',
        'water_station', 'medical_outpost', 'relief_depot', 'support_office',
        'dawah_stall', 'inquiry_desk', 'new_muslim_hub', 'print_room',
        'waqf_shop', 'waqf_bakery', 'iftar_pavilion',
      ],
      progressiveUnlocks: [
        { popularity: 4000, trust: 0, unlock: ['workshop_hall', 'mahfil_stage', 'waqf_apartment'] },
        { popularity: 9000, trust: 0, unlock: ['grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 18000,
        trust: 60,
        oldMuslims: 340,
        newMuslims: 35,
        requiredBuildings: [
          { id: 'relief_depot', count: 2 },
          { id: 'medical_outpost', count: 2 },
          { id: 'water_station', count: 3 },
          { id: 'neighborhood_masjid', count: 1 },
        ],
        maintainedStandards: { ikhlas: 80, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 7: Golden Shoreline / সোনালী উপকূল (32x32 Coastal Boulevard Biome) — Pop 21,500
  // -------------------------------------------------------------------------
  {
    const s = 32;
    const b = new MapBuilder('s7', s, 'commercial_hub', [
      { x1: 0, y1: 0, x2: 15, y2: 14, district: 'quiet_suburbs' },
      { x1: 16, y1: 0, x2: 31, y2: 14, district: 'university_quarter' },
      { x1: 0, y1: 15, x2: 21, y2: 31, district: 'commercial_hub' },
      { x1: 22, y1: 15, x2: 31, y2: 31, district: 'low_income_residential' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s7);
    b.populateDistricts({
      required2x2: [
        { key: 'city_shopping_arcade', district: 'commercial_hub' },
        { key: 'city_duplex_villa', district: 'quiet_suburbs' },
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
      ],
      required1x1: [
        { key: 'bd_biryani_hotel', district: 'commercial_hub' },
        { key: 'bd_tong_stall', district: 'commercial_hub' },
        { key: 'city_bus_stop', district: 'commercial_hub' },
        { key: 'bd_rickshaw_stand', district: 'commercial_hub' },
        { key: 'city_shop', district: 'commercial_hub', leasable: true },
        { key: 'city_bookstore_shop', district: 'university_quarter', leasable: true },
      ],
      leasableCount: 11,
      constructingSpecs: [
        { key: 'city_shopping_arcade', district: 'commercial_hub', days: 7 },
        { key: 'city_office_tall', district: 'commercial_hub', days: 5 },
        { key: 'city_duplex_villa', district: 'quiet_suburbs', days: 6 },
        { key: 'bd_biryani_hotel', district: 'commercial_hub', days: 3 },
        { key: 'city_shop', district: 'commercial_hub', days: 2 },
        { key: 'bd_tin_shed_house', district: 'low_income_residential', days: 4 },
      ],
      devLotCount: 8,
      targetFillRatio: 0.25,
    });

    scenarios.push({
      id: 's7',
      order: 7,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s7.title',
      briefKey: 'scenario.s7.brief',
      rules: { riyaPenaltyMultiplier: 1.35 },
      startingStats: {
        funds: 16500, trust: 27, ikhlas: 78, oldMuslims: 100, newMuslims: 6, targetOldMuslimBenchmark: 290,
      },
      bank: { facilityAmount: 5500, voluntaryOptions: [2800, 5500] },
      initialUnlockedBuildings: [
        'musalla', 'neighborhood_masjid', 'maktab', 'library_annex', 'food_tent',
        'water_station', 'medical_outpost', 'relief_depot', 'support_office',
        'dawah_stall', 'inquiry_desk', 'new_muslim_hub', 'print_room',
        'waqf_shop', 'waqf_bakery', 'waqf_apartment',
      ],
      progressiveUnlocks: [
        { popularity: 4500, trust: 0, unlock: ['iftar_pavilion', 'workshop_hall', 'mahfil_stage'] },
        { popularity: 10000, trust: 0, unlock: ['grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 21500,
        ikhlasMilestone: 86,
        trust: 62,
        oldMuslims: 390,
        newMuslims: 45,
        requiredBuildings: [
          { id: 'waqf_shop', count: 3 },
          { id: 'waqf_bakery', count: 1 },
          { id: 'inquiry_desk', count: 2 },
          { id: 'neighborhood_masjid', count: 1 },
        ],
        maintainedStandards: { ikhlas: 80, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 8: Softening Hearts (30x30) — Pop 24,000 (8% Starting Trust)
  // -------------------------------------------------------------------------
  {
    const s = 30;
    const b = new MapBuilder('s8', s, 'high_skepticism', [
      { x1: 0, y1: 0, x2: 18, y2: 18, district: 'high_skepticism' },
      { x1: 19, y1: 0, x2: 29, y2: 14, district: 'commercial_hub' },
      { x1: 0, y1: 19, x2: 15, y2: 29, district: 'low_income_residential' },
      { x1: 16, y1: 15, x2: 29, y2: 29, district: 'university_quarter' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s8);
    b.populateDistricts({
      required2x2: [
        { key: 'city_town_hall', district: 'high_skepticism' },
        { key: 'city_community_center', district: 'high_skepticism' },
      ],
      required1x1: [
        { key: 'city_police_thana', district: 'high_skepticism' },
        { key: 'city_old_town_bari', district: 'high_skepticism' },
        { key: 'bd_tailor_laundry', district: 'high_skepticism', leasable: true },
        { key: 'city_office', district: 'commercial_hub', leasable: true },
        { key: 'city_dhaka_flat', district: 'high_skepticism' },
      ],
      leasableCount: 9,
      constructingSpecs: [
        { key: 'city_dhaka_flat', district: 'high_skepticism', days: 4 },
        { key: 'city_town_hall', district: 'high_skepticism', days: 9 },
        { key: 'city_office_tall', district: 'commercial_hub', days: 6 },
        { key: 'bd_tin_shed_house', district: 'low_income_residential', days: 3 },
        { key: 'city_student_mess', district: 'university_quarter', days: 5 },
      ],
      devLotCount: 8,
      targetFillRatio: 0.25,
    });

    scenarios.push({
      id: 's8',
      order: 8,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s8.title',
      briefKey: 'scenario.s8.brief',
      startingStats: {
        funds: 17000, trust: 8, ikhlas: 80, oldMuslims: 25, newMuslims: 0, targetOldMuslimBenchmark: 230,
      },
      bank: { facilityAmount: 6000, voluntaryOptions: [3000, 6000] },
      initialUnlockedBuildings: [
        'musalla', 'neighborhood_masjid', 'maktab', 'library_annex', 'food_tent',
        'water_station', 'medical_outpost', 'relief_depot', 'support_office',
        'dawah_stall', 'inquiry_desk', 'new_muslim_hub', 'print_room',
        'waqf_shop', 'waqf_bakery', 'waqf_apartment', 'iftar_pavilion',
      ],
      progressiveUnlocks: [
        { popularity: 4500, trust: 25, unlock: ['workshop_hall', 'mahfil_stage'] },
        { popularity: 10000, trust: 35, unlock: ['grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 24000,
        trust: 58,
        oldMuslims: 300,
        newMuslims: 55,
        requiredBuildings: [
          { id: 'support_office', count: 1 },
          { id: 'new_muslim_hub', count: 1 },
          { id: 'grand_masjid', count: 1 },
        ],
        maintainedStandards: { ikhlas: 80, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 9: The Industrial Shift (32x32) — Pop 28,000
  // -------------------------------------------------------------------------
  {
    const s = 32;
    const b = new MapBuilder('s9', s, 'low_income_residential', [
      { x1: 0, y1: 0, x2: 16, y2: 16, district: 'high_skepticism' },
      { x1: 17, y1: 0, x2: 31, y2: 16, district: 'commercial_hub' },
      { x1: 0, y1: 17, x2: 18, y2: 31, district: 'low_income_residential' },
      { x1: 19, y1: 17, x2: 31, y2: 31, district: 'quiet_suburbs' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s9);
    b.populateDistricts({
      required2x2: [
        { key: 'city_warehouse_godown', district: 'high_skepticism' },
        { key: 'city_warehouse_godown', district: 'high_skepticism' },
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
      ],
      required1x1: [
        { key: 'city_electric_substation', district: 'high_skepticism' },
        { key: 'city_waste_depot', district: 'low_income_residential' },
        { key: 'city_water_tower', district: 'low_income_residential' },
        { key: 'city_tenement_row', district: 'low_income_residential' },
        { key: 'city_bus_stop', district: 'commercial_hub' },
        { key: 'bd_rickshaw_stand', district: 'low_income_residential' },
      ],
      leasableCount: 10,
      constructingSpecs: [
        { key: 'city_warehouse_godown', district: 'high_skepticism', days: 8 },
        { key: 'city_tenement_row', district: 'low_income_residential', days: 3 },
        { key: 'city_electric_substation', district: 'high_skepticism', days: 5 },
        { key: 'bd_tin_shed_house', district: 'low_income_residential', days: 2 },
        { key: 'city_office_tall', district: 'commercial_hub', days: 6 },
        { key: 'city_dhaka_flat', district: 'quiet_suburbs', days: 7 },
        { key: 'bd_mudir_dokan', district: 'low_income_residential', days: 4 },
      ],
      devLotCount: 9,
      targetFillRatio: 0.25,
    });

    scenarios.push({
      id: 's9',
      order: 9,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s9.title',
      briefKey: 'scenario.s9.brief',
      startingStats: {
        funds: 18000, trust: 25, ikhlas: 76, oldMuslims: 110, newMuslims: 5, targetOldMuslimBenchmark: 320,
      },
      bank: { facilityAmount: 6500, voluntaryOptions: [3000, 6500] },
      initialUnlockedBuildings: [
        'musalla', 'neighborhood_masjid', 'maktab', 'library_annex', 'food_tent',
        'water_station', 'medical_outpost', 'relief_depot', 'support_office',
        'dawah_stall', 'inquiry_desk', 'print_room', 'workshop_hall',
        'waqf_shop', 'waqf_bakery', 'waqf_apartment',
      ],
      progressiveUnlocks: [
        { popularity: 3500, trust: 0, unlock: ['new_muslim_hub', 'iftar_pavilion', 'mahfil_stage'] },
        { popularity: 9500, trust: 0, unlock: ['grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 28000,
        trust: 63,
        oldMuslims: 450,
        newMuslims: 58,
        requiredBuildings: [
          { id: 'support_office', count: 2 },
          { id: 'waqf_apartment', count: 1 },
        ],
        hostedEvents: [{ id: 'workshop_hall', count: 2 }],
        maintainedStandards: { ikhlas: 80, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 10: Suburban Quietude (32x32) — Pop 32,000 (92% Ikhlas)
  // -------------------------------------------------------------------------
  {
    const s = 32;
    const b = new MapBuilder('s10', s, 'quiet_suburbs', [
      { x1: 0, y1: 0, x2: 19, y2: 19, district: 'quiet_suburbs' },
      { x1: 20, y1: 0, x2: 31, y2: 15, district: 'university_quarter' },
      { x1: 0, y1: 20, x2: 15, y2: 31, district: 'commercial_hub' },
      { x1: 16, y1: 16, x2: 31, y2: 31, district: 'quiet_suburbs' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s10);
    b.populateDistricts({
      required2x2: [
        { key: 'city_duplex_villa', district: 'quiet_suburbs' },
        { key: 'city_community_center', district: 'quiet_suburbs' },
      ],
      required1x1: [
        { key: 'city_house_suburban', district: 'quiet_suburbs' },
        { key: 'city_house_suburban', district: 'quiet_suburbs' },
        { key: 'city_dhaka_flat', district: 'quiet_suburbs' },
      ],
      leasableCount: 8,
      constructingSpecs: [
        { key: 'city_duplex_villa', district: 'quiet_suburbs', days: 8 },
        { key: 'city_house_suburban', district: 'quiet_suburbs', days: 3 },
        { key: 'city_dhaka_flat', district: 'quiet_suburbs', days: 5 },
        { key: 'city_community_center', district: 'quiet_suburbs', days: 9 },
        { key: 'city_apartment', district: 'quiet_suburbs', days: 4 },
        { key: 'city_bookstore_shop', district: 'university_quarter', days: 2 },
      ],
      devLotCount: 8,
      targetFillRatio: 0.24,
    });

    scenarios.push({
      id: 's10',
      order: 10,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s10.title',
      briefKey: 'scenario.s10.brief',
      rules: { noisePenaltyMultiplier: 1.55, riyaPenaltyMultiplier: 1.45 },
      startingStats: {
        funds: 19500, trust: 22, ikhlas: 77, oldMuslims: 95, newMuslims: 5, targetOldMuslimBenchmark: 340,
      },
      bank: { facilityAmount: 7000, voluntaryOptions: [3500, 7000] },
      initialUnlockedBuildings: [...ALL_20_PLAYER],
      progressiveUnlocks: [],
      victoryTargets: {
        popularity: 32000,
        ikhlasMilestone: 92,
        trust: 68,
        oldMuslims: 490,
        newMuslims: 72,
        requiredBuildings: [
          { id: 'maktab', count: 2 },
          { id: 'neighborhood_masjid', count: 2 },
          { id: 'new_muslim_hub', count: 1 },
        ],
        maintainedStandards: { noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 11: Tidal Mangroves / বাদাবন মোহনা (34x34 Delta Estuary Biome) — Pop 38,000
  // -------------------------------------------------------------------------
  {
    const s = 34;
    const b = new MapBuilder('s11', s, 'low_income_residential', [
      { x1: 0, y1: 0, x2: 12, y2: 18, district: 'commercial_hub' },
      { x1: 13, y1: 0, x2: 25, y2: 18, district: 'low_income_residential' },
      { x1: 26, y1: 0, x2: 33, y2: 18, district: 'quiet_suburbs' },
      { x1: 0, y1: 19, x2: 16, y2: 33, district: 'high_skepticism' },
      { x1: 17, y1: 19, x2: 33, y2: 33, district: 'low_income_residential' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s11);
    b.populateDistricts({
      required2x2: [
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
        { key: 'city_warehouse_godown', district: 'high_skepticism' },
      ],
      required1x1: [
        { key: 'bd_tin_shed_house', district: 'low_income_residential' },
        { key: 'bd_tin_shed_house', district: 'low_income_residential' },
        { key: 'bd_tong_stall', district: 'low_income_residential' },
        { key: 'city_water_tower', district: 'low_income_residential' },
        { key: 'bd_mudir_dokan', district: 'low_income_residential', leasable: true },
        { key: 'bd_tailor_laundry', district: 'high_skepticism', leasable: true },
      ],
      leasableCount: 10,
      constructingSpecs: [
        { key: 'bd_tin_shed_house', district: 'low_income_residential', days: 2 },
        { key: 'city_tenement_row', district: 'low_income_residential', days: 4 },
        { key: 'city_water_tower', district: 'low_income_residential', days: 5 },
        { key: 'bd_kacha_bazar', district: 'commercial_hub', days: 7 },
        { key: 'city_house_suburban', district: 'quiet_suburbs', days: 3 },
        { key: 'city_old_town_bari', district: 'high_skepticism', days: 6 },
      ],
      devLotCount: 9,
      targetFillRatio: 0.23,
    });

    scenarios.push({
      id: 's11',
      order: 11,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s11.title',
      briefKey: 'scenario.s11.brief',
      rules: { frequentMonsoon: true },
      startingStats: {
        funds: 18500, trust: 21, ikhlas: 79, oldMuslims: 115, newMuslims: 6, targetOldMuslimBenchmark: 380,
      },
      bank: { facilityAmount: 7000, voluntaryOptions: [3500, 7000] },
      initialUnlockedBuildings: [...ALL_20_PLAYER],
      progressiveUnlocks: [],
      victoryTargets: {
        popularity: 38000,
        trust: 66,
        minDistrictTrust: 52,
        oldMuslims: 540,
        newMuslims: 80,
        requiredBuildings: [
          { id: 'relief_depot', count: 2 },
          { id: 'medical_outpost', count: 2 },
          { id: 'water_station', count: 2 },
          { id: 'waqf_apartment', count: 1 },
        ],
        maintainedStandards: { ikhlas: 82, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 12: Stewards of Waqf (34x34) — Turnaround to 100% Waqf Self-Sufficiency — Pop 45,000
  // -------------------------------------------------------------------------
  {
    const s = 34;
    const b = new MapBuilder('s12', s, 'commercial_hub', [
      { x1: 0, y1: 0, x2: 16, y2: 16, district: 'commercial_hub' },
      { x1: 17, y1: 0, x2: 33, y2: 16, district: 'low_income_residential' },
      { x1: 0, y1: 17, x2: 16, y2: 33, district: 'university_quarter' },
      { x1: 17, y1: 17, x2: 33, y2: 33, district: 'quiet_suburbs' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s12);

    // Pre-placed active player facilities draining upkeep on Day 1
    b.placeInitialPlayerNearest('neighborhood_masjid', 2, 11, 20);
    b.placeInitialPlayerNearest('food_tent', 1, 13, 20);
    b.placeInitialPlayerNearest('medical_outpost', 1, 14, 21);

    b.populateDistricts({
      required2x2: [
        { key: 'city_shopping_arcade', district: 'commercial_hub' },
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
      ],
      required1x1: [
        { key: 'city_office_tall', district: 'commercial_hub' },
        { key: 'bd_mudir_dokan', district: 'low_income_residential', leasable: true },
        { key: 'city_shop', district: 'commercial_hub', leasable: true },
        { key: 'bd_pharmacy_corner', district: 'commercial_hub', leasable: true },
        { key: 'bd_tailor_laundry', district: 'low_income_residential', leasable: true },
      ],
      leasableCount: 12,
      constructingSpecs: [
        { key: 'city_shopping_arcade', district: 'commercial_hub', days: 7 },
        { key: 'city_dhaka_flat', district: 'quiet_suburbs', days: 5 },
        { key: 'bd_tin_shed_house', district: 'low_income_residential', days: 3 },
        { key: 'city_office_tall', district: 'commercial_hub', days: 8 },
        { key: 'city_student_mess', district: 'university_quarter', days: 4 },
        { key: 'city_duplex_villa', district: 'quiet_suburbs', days: 6 },
        { key: 'city_bus_stop', district: 'commercial_hub', days: 2 },
      ],
      devLotCount: 9,
      targetFillRatio: 0.25,
    });

    scenarios.push({
      id: 's12',
      order: 12,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s12.title',
      briefKey: 'scenario.s12.brief',
      startingStats: {
        funds: 6500, trust: 34, ikhlas: 78, oldMuslims: 150, newMuslims: 10, targetOldMuslimBenchmark: 420,
      },
      bank: { facilityAmount: 8000, voluntaryOptions: [4000, 8000] },
      initialUnlockedBuildings: [...ALL_20_PLAYER],
      progressiveUnlocks: [],
      initialPlayerBuildings: b.initialPlayerBuildings,
      victoryTargets: {
        popularity: 45000,
        trust: 70,
        oldMuslims: 620,
        newMuslims: 95,
        waqfSelfSufficient: true,
        minActiveFacilitiesForWaqf: 8,
        maintainedStandards: { ikhlas: 82, zeroActiveLoan: true, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 13 (GRAND FINALE): Beacon of Bengal / বাংলার আলোকবর্তিকা (38x38) — Pop 65,000
  // -------------------------------------------------------------------------
  {
    const s = 38;
    const b = new MapBuilder('s13', s, 'quiet_suburbs', [
      { x1: 0, y1: 0, x2: 18, y2: 14, district: 'commercial_hub' },
      { x1: 19, y1: 0, x2: 37, y2: 14, district: 'university_quarter' },
      { x1: 0, y1: 15, x2: 14, y2: 26, district: 'high_skepticism' },
      { x1: 15, y1: 15, x2: 37, y2: 26, district: 'low_income_residential' },
      { x1: 0, y1: 27, x2: 37, y2: 37, district: 'quiet_suburbs' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.s13);
    b.populateDistricts({
      required2x2: [
        { key: 'city_shopping_arcade', district: 'commercial_hub' },
        { key: 'city_university_hall', district: 'university_quarter' },
        { key: 'city_town_hall', district: 'high_skepticism' },
        { key: 'city_warehouse_godown', district: 'high_skepticism' },
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
        { key: 'city_duplex_villa', district: 'quiet_suburbs' },
        { key: 'city_community_center', district: 'quiet_suburbs' },
      ],
      required1x1: [
        { key: 'city_office_tall', district: 'commercial_hub' },
        { key: 'city_old_town_bari', district: 'high_skepticism' },
        { key: 'city_police_thana', district: 'high_skepticism' },
        { key: 'city_electric_substation', district: 'high_skepticism' },
        { key: 'bd_tin_shed_house', district: 'low_income_residential' },
        { key: 'city_tenement_row', district: 'low_income_residential' },
        { key: 'city_water_tower', district: 'low_income_residential' },
        { key: 'city_waste_depot', district: 'low_income_residential' },
        { key: 'city_student_mess', district: 'university_quarter' },
        { key: 'bd_tong_stall', district: 'low_income_residential' },
        { key: 'bd_biryani_hotel', district: 'commercial_hub' },
        { key: 'bd_rickshaw_stand', district: 'commercial_hub' },
        { key: 'city_bus_stop', district: 'commercial_hub' },
        { key: 'city_parking_lot', district: 'commercial_hub' },
      ],
      leasableCount: 14,
      constructingSpecs: [
        { key: 'city_office_tall', district: 'commercial_hub', days: 4 },
        { key: 'city_shopping_arcade', district: 'commercial_hub', days: 9 },
        { key: 'city_university_hall', district: 'university_quarter', days: 7 },
        { key: 'city_duplex_villa', district: 'quiet_suburbs', days: 6 },
        { key: 'bd_kacha_bazar', district: 'low_income_residential', days: 8 },
        { key: 'city_dhaka_flat', district: 'quiet_suburbs', days: 3 },
        { key: 'bd_tin_shed_house', district: 'low_income_residential', days: 2 },
        { key: 'city_old_town_bari', district: 'high_skepticism', days: 5 },
        { key: 'city_student_mess', district: 'university_quarter', days: 4 },
        { key: 'city_house_suburban', district: 'quiet_suburbs', days: 3 },
      ],
      devLotCount: 10,
      targetFillRatio: 0.25,
    });

    scenarios.push({
      id: 's13',
      order: 13,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s13.title',
      briefKey: 'scenario.s13.brief',
      startingStats: {
        funds: 25000, trust: 24, ikhlas: 76, oldMuslims: 135, newMuslims: 8, targetOldMuslimBenchmark: 600,
      },
      bank: { facilityAmount: 8000, voluntaryOptions: [4000, 8000] },
      initialUnlockedBuildings: ALL_20_PLAYER.filter((id) => id !== 'grand_masjid'),
      progressiveUnlocks: [
        { popularity: 3500, trust: 0, unlock: ['grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 65000,
        ikhlasMilestone: 100,
        trust: 80,
        minDistrictTrust: 60,
        oldMuslims: 1050,
        newMuslims: 175,
        requiredBuildings: [
          { id: 'grand_masjid', count: 1 },
          { id: 'new_muslim_hub', count: 2 },
        ],
        waqfSelfSufficient: true,
        minActiveFacilitiesForWaqf: 12,
        maintainedStandards: { zeroActiveLoan: true, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 14: Endless Khidmah (40x40 Sandbox — Unlocked after Scenario 13)
  // -------------------------------------------------------------------------
  {
    const s = 40;
    const b = new MapBuilder('endless', s, 'quiet_suburbs', [
      { x1: 0, y1: 0, x2: 19, y2: 15, district: 'commercial_hub' },
      { x1: 20, y1: 0, x2: 39, y2: 15, district: 'university_quarter' },
      { x1: 0, y1: 16, x2: 15, y2: 27, district: 'high_skepticism' },
      { x1: 16, y1: 16, x2: 39, y2: 27, district: 'low_income_residential' },
      { x1: 0, y1: 28, x2: 39, y2: 39, district: 'quiet_suburbs' },
    ]);
    b.applyAsciiGrid(ASCII_SCENARIO_GRIDS.endless);
    b.populateDistricts({
      required2x2: [
        { key: 'city_shopping_arcade', district: 'commercial_hub' },
        { key: 'city_university_hall', district: 'university_quarter' },
        { key: 'city_town_hall', district: 'high_skepticism' },
        { key: 'city_warehouse_godown', district: 'high_skepticism' },
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
        { key: 'city_duplex_villa', district: 'quiet_suburbs' },
        { key: 'city_community_center', district: 'quiet_suburbs' },
      ],
      required1x1: [
        { key: 'city_office_tall', district: 'commercial_hub' },
        { key: 'city_old_town_bari', district: 'high_skepticism' },
        { key: 'city_police_thana', district: 'high_skepticism' },
        { key: 'city_electric_substation', district: 'high_skepticism' },
        { key: 'bd_tin_shed_house', district: 'low_income_residential' },
        { key: 'city_tenement_row', district: 'low_income_residential' },
        { key: 'city_water_tower', district: 'low_income_residential' },
        { key: 'city_waste_depot', district: 'low_income_residential' },
        { key: 'city_student_mess', district: 'university_quarter' },
        { key: 'bd_tong_stall', district: 'low_income_residential' },
        { key: 'bd_biryani_hotel', district: 'commercial_hub' },
        { key: 'bd_rickshaw_stand', district: 'commercial_hub' },
        { key: 'city_bus_stop', district: 'commercial_hub' },
        { key: 'city_parking_lot', district: 'commercial_hub' },
      ],
      leasableCount: 15,
      constructingSpecs: [
        { key: 'city_office_tall', district: 'commercial_hub', days: 3 },
        { key: 'city_shopping_arcade', district: 'commercial_hub', days: 8 },
        { key: 'city_university_hall', district: 'university_quarter', days: 6 },
        { key: 'city_duplex_villa', district: 'quiet_suburbs', days: 5 },
        { key: 'bd_kacha_bazar', district: 'low_income_residential', days: 9 },
        { key: 'city_dhaka_flat', district: 'quiet_suburbs', days: 4 },
        { key: 'bd_tin_shed_house', district: 'low_income_residential', days: 2 },
        { key: 'city_old_town_bari', district: 'high_skepticism', days: 7 },
      ],
      devLotCount: 10,
      targetFillRatio: 0.25,
    });

    scenarios.push({
      id: 'endless',
      order: 14,
      isEndless: true,
      size: s,
      titleKey: 'scenario.endless.title',
      briefKey: 'scenario.endless.brief',
      startingStats: {
        funds: 25000, trust: 28, ikhlas: 75, oldMuslims: 120, newMuslims: 8, targetOldMuslimBenchmark: 650,
      },
      bank: { facilityAmount: 8000, voluntaryOptions: [4000, 8000] },
      initialUnlockedBuildings: [...ALL_20_PLAYER],
      progressiveUnlocks: [],
      victoryTargets: null,
      map: b.buildMapPayload(),
    });
  }

  return scenarios;
}

const scenarios = buildAllScenarios();
const out = { version: '2.7.0', scenarios };
const outPath = path.join(ROOT, 'www/data/scenarios.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 2));

const usedCityKeys = new Set();
for (const sc of scenarios) {
  for (const cs of sc.map.cityStructures) {
    usedCityKeys.add(cs.spriteKey);
  }
}
const allManifestNonPlayerKeys = Object.entries(MANIFEST.sprites)
  .filter(([, v]) => v.role === 'city' || v.role === 'nature')
  .map(([k]) => k);
const missingCity = allManifestNonPlayerKeys.filter((k) => !usedCityKeys.has(k));

console.log(`Generated ${scenarios.length} scenarios -> ${outPath}`);
for (const sc of scenarios) {
  const constr = sc.map.cityStructures.filter((c) => (c.constructionDaysLeft || 0) > 0).length;
  const lease = sc.map.cityStructures.filter((c) => c.leasable).length;
  const rentLots = (sc.map.emptyRentLots || []).length;
  console.log(
    `  ${sc.id} (${sc.size}x${sc.size}): sea=${(sc.map.seas || []).length}, city+nat=${sc.map.cityStructures.length}, constructing=${constr}, leasable=${lease}, emptyRentLots=${rentLots}, devLots=${sc.map.cityDevLots.length}, vacant=${sc.map.vacantClusters.length}`
  );
}
console.log(
  `City+Nature sprites used: ${usedCityKeys.size}/${allManifestNonPlayerKeys.length}. Missing: ${JSON.stringify(missingCity)}`
);
if (missingCity.length > 0) process.exit(1);
