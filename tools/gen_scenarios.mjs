#!/usr/bin/env node
/**
 * Deterministic Organic Bangladeshi-Themed City Map Generator for v2.0.0.
 * Generates www/data/scenarios.json with 10 Campaign Scenarios (s1-s10, 26x26 to 38x38)
 * plus Scenario 11 (endless, 40x40), integrating all 37 non-player city/BD sprites,
 * 5-12 pre-built constructing sites, 6-10 city_dev_lot plots, 3-mode vacant clusters,
 * and 6-type leasable storefronts with zero overlaps.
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

const GREENERY_FALLBACKS = ['city_flower_garden', 'city_tree_grove'];

const DISTRICT_POOLS = {
  commercial_hub: {
    twoByTwo: ['city_shopping_arcade'],
    oneByOne: [
      'city_office_tall', 'city_office', 'city_shop', 'bd_pharmacy_corner',
      'bd_biryani_hotel', 'city_bus_stop', 'city_parking_lot', 'bd_rickshaw_stand',
      'city_plaza_fountain', 'bd_mudir_dokan',
    ],
    leasable: ['city_shop', 'city_office', 'bd_pharmacy_corner', 'bd_mudir_dokan'],
    plazaLandmarks: ['city_plaza_fountain', 'bd_botgach_chattar'],
  },
  low_income_residential: {
    twoByTwo: ['bd_kacha_bazar'],
    oneByOne: [
      'bd_tin_shed_house', 'city_tenement_row', 'bd_tong_stall', 'bd_mudir_dokan',
      'bd_rickshaw_stand', 'city_water_tower', 'city_waste_depot', 'bd_tailor_laundry',
    ],
    leasable: ['bd_mudir_dokan', 'bd_tailor_laundry', 'city_shop'],
    plazaLandmarks: ['bd_botgach_chattar'],
  },
  university_quarter: {
    twoByTwo: ['city_university_hall', 'city_open_maath'],
    oneByOne: [
      'city_student_mess', 'city_bookstore_shop', 'bd_tong_stall', 'city_bus_stop',
      'city_flower_garden', 'city_office', 'bd_biryani_hotel',
    ],
    leasable: ['city_bookstore_shop', 'city_office', 'city_shop'],
    plazaLandmarks: ['city_plaza_fountain', 'bd_botgach_chattar'],
  },
  quiet_suburbs: {
    twoByTwo: ['city_duplex_villa', 'bd_pukur_ghat', 'city_community_center'],
    oneByOne: [
      'city_house_suburban', 'city_dhaka_flat', 'city_apartment', 'city_park',
      'city_tree_grove', 'city_flower_garden',
    ],
    leasable: ['bd_pharmacy_corner', 'city_bookstore_shop'],
    plazaLandmarks: ['bd_botgach_chattar'],
  },
  high_skepticism: {
    twoByTwo: ['city_town_hall', 'city_warehouse_godown'],
    oneByOne: [
      'city_old_town_bari', 'city_police_thana', 'city_electric_substation',
      'bd_tailor_laundry', 'city_dhaka_flat', 'bd_biryani_hotel', 'city_bus_stop',
    ],
    leasable: ['bd_tailor_laundry', 'city_office', 'bd_pharmacy_corner', 'city_shop'],
    plazaLandmarks: ['city_plaza_fountain', 'bd_botgach_chattar'],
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

class MapBuilder {
  constructor(id, size, defaultDistrict, districtZones) {
    this.id = id;
    this.size = size;
    this.defaultDistrict = defaultDistrict;
    this.districtZones = districtZones;
    this.rng = makeRng(`icdt_v2_${id}`);
    this.grid = Array.from({ length: size }, (_, y) =>
      Array.from({ length: size }, (__, x) => ({
        x,
        y,
        terrain: 'empty_land',
        district: this.resolveDistrict(x, y),
        reserved: false,
        occupied: false,
        vacant: false,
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

  addCanalPath(points) {
    for (const [x, y] of points) {
      if (!this.inBounds(x, y)) continue;
      const cell = this.grid[y][x];
      if (!cell.isWaterBase) {
        cell.isWaterBase = true;
        if (cell.terrain !== 'road') {
          cell.terrain = 'water';
        }
        this.canals.push([x, y]);
      }
    }
  }

  /**
   * Audit canals & roads after skeleton generation:
   * - Remove isolated 1x1 water puddles pinched between bends/bridges (or any water+bridge component < 5 tiles).
   * - Remove disconnected 1x1 orphan road tiles (0 cardinal road neighbors).
   * - Rebuild clean this.canals and this.roads lists from the grid.
   */
  sanitizeCanalsAndRoads() {
    // 1. Remove any isolated 1x1 raw water cell that has 0 cardinal water/bridge neighbors
    //    AND remove any connected water+bridge component smaller than 5 tiles.
    const isWaterLike = (x, y) => this.inBounds(x, y) && this.grid[y][x].isWaterBase;
    const isRawWater = (x, y) => this.inBounds(x, y) && this.grid[y][x].terrain === 'water';

    // Remove isolated raw 1x1 puddles first (unless part of a continuous canal via bridges? Check both!)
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

    // Any raw water tile with 0 cardinal raw-water neighbors (e.g. single blue tile trapped between two roads)
    // is promoted to a smooth road bridge? Better: remove single isolated trapped puddle to empty_land!
    const toClearPuddle = [];
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (!isRawWater(x, y)) continue;
        const rawNbrs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) =>
          isRawWater(x + dx, y + dy)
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

    // 2. Remove disconnected 1x1 orphan road tiles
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

    // 3. Rebuild clean canonical arrays (canal tiles crossed by roads remain in canals[] so bridge flag is set)
    this.canals = [];
    this.roads = [];
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const c = this.grid[y][x];
        if (c.isWaterBase) this.canals.push([x, y]);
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
    // Small 3x3 paved stone chattar around a central landmark (or 2x2 plaza pocket)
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
        if (c.terrain === 'road' || c.terrain === 'water' || c.occupied || c.vacant) return false;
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
        if (c.terrain !== 'empty_land' || c.occupied || c.vacant || c.reserved || c.devLot) {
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

  placeVacantClusterNearest(sz, prefX, prefY) {
    let best = null;
    let bestScore = Infinity;
    for (let y = 1; y < this.size - sz; y++) {
      for (let x = 1; x < this.size - sz; x++) {
        let ok = true;
        for (let dy = 0; dy < sz && ok; dy++) {
          for (let dx = 0; dx < sz; dx++) {
            const c = this.grid[y + dy][x + dx];
            if (c.terrain !== 'empty_land' || c.occupied || c.vacant || c.reserved || c.devLot) {
              ok = false;
              break;
            }
          }
        }
        if (!ok) continue;
        const dist = Math.abs(x - prefX) + Math.abs(y - prefY);
        const roadBonus = this.touchesRoad(x, y, sz) ? -5 : 0;
        const score = dist + roadBonus;
        if (score < bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }
    }
    if (best) {
      return this.tryPlaceVacantCluster(best.x, best.y, sz);
    }
    return false;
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

  addSeaBand(edge, depth = 3) {
    // Carve a clean coastal sea shoreline along an outer border ('south' = y>=s-depth, 'east' = x>=s-depth)
    const s = this.size;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const hit =
          (edge === 'south' && y >= s - depth) ||
          (edge === 'east' && x >= s - depth);
        if (!hit) continue;
        const c = this.grid[y][x];
        if (c.occupied || c.vacant || c.reserved || c.devLot) continue;
        if (c.terrain === 'road') continue;
        if (c.terrain !== 'sea') {
          c.terrain = 'sea';
          c.isWaterBase = false;
          this.seas.push([x, y]);
        }
      }
    }
    // Remove any canal entries swallowed by sea
    this.canals = this.canals.filter(([cx, cy]) => this.grid[cy][cx].terrain !== 'sea');
  }

  addClockChattar(cx, cy) {
    // 2x2 clock tower roundabout inside a 4x4 paved civic plaza (only on unreserved tiles)
    const s = this.size;
    const findSpot = (px, py) => {
      if (this.canPlaceFootprint(px, py, 2, { allowOnPlaza: true })) return { x: px, y: py };
      for (let r = 1; r <= 6; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const tx = px + dx;
            const ty = py + dy;
            if (tx >= 1 && ty >= 1 && tx + 2 < s && ty + 2 < s) {
              if (this.canPlaceFootprint(tx, ty, 2, { allowOnPlaza: true })) return { x: tx, y: ty };
            }
          }
        }
      }
      return null;
    };
    const spot = findSpot(cx, cy);
    if (!spot) return false;
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -1; dx <= 2; dx++) {
        this.addSidewalkTile(spot.x + dx, spot.y + dy, 'plaza');
      }
    }
    return this.tryPlaceCity('city_chattar_clock', spot.x, spot.y, { allowOnPlaza: true });
  }

  placeNatureBorder(spriteKey, opts = {}) {
    const sz = getSpriteFootprint(spriteKey);
    const meta = MANIFEST.sprites[spriteKey];
    const allowed = Array.isArray(meta?.allowedSurfaces) ? meta.allowedSurfaces : ['empty_land'];
    const preferEdge = opts.edge || 'outer'; // 'outer' | 'north' | 'west' | 'south' | 'east' | 'coast' | 'water'
    const s = this.size;
    const candidates = [];

    for (let y = 0; y <= s - sz; y++) {
      for (let x = 0; x <= s - sz; x++) {
        if (preferEdge === 'north' && y > 4) continue;
        if (preferEdge === 'west' && x > 4) continue;
        if (preferEdge === 'south' && y + sz < s - 4) continue;
        if (preferEdge === 'east' && x + sz < s - 4) continue;
        if (preferEdge === 'outer' && x > 3 && y > 3 && x + sz < s - 3 && y + sz < s - 3) continue;

        let ok = true;
        let touchesSea = false;
        let touchesWater = false;
        let seaCount = 0;
        for (let dy = 0; dy < sz && ok; dy++) {
          for (let dx = 0; dx < sz; dx++) {
            const c = this.grid[y + dy][x + dx];
            if (c.occupied || c.vacant || c.reserved || c.devLot || c.terrain === 'road') {
              ok = false;
              break;
            }
            if (!allowed.includes(c.terrain)) {
              ok = false;
              break;
            }
            if (c.terrain === 'sea') seaCount += 1;
            for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              if (this.inBounds(x + dx + ox, y + dy + oy)) {
                const nt = this.grid[y + dy + oy][x + dx + ox].terrain;
                if (nt === 'sea') touchesSea = true;
                if (nt === 'water') touchesWater = true;
              }
            }
          }
        }
        if (!ok) continue;
        if (preferEdge === 'coast' && !(seaCount > 0 || touchesSea)) continue;
        if (preferEdge === 'water' && !(touchesWater || touchesSea || this.grid[y][x].terrain === 'water' || this.grid[y][x].terrain === 'sea')) continue;
        if (this.violatesSpacing(spriteKey, x, y, sz)) continue;
        const score =
          (preferEdge === 'coast' ? seaCount * 3 + (touchesSea ? 4 : 0) : 0) +
          (opts.preferSea ? seaCount * 5 : 0) +
          (preferEdge === 'water' ? (touchesWater ? 5 : 0) : 0) +
          this.rng();
        candidates.push({ x, y, score });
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
        if (c.occupied || c.vacant || c.reserved || c.devLot) return false;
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

  autoFacing(gx, gy, sz) {
    const isRoad = (x, y) => this.inBounds(x, y) && this.grid[y][x].terrain === 'road';
    let sw = 0;
    let se = 0;
    for (let i = 0; i < sz; i++) {
      if (isRoad(gx + i, gy + sz)) sw += 2;
      if (isRoad(gx + i, gy - 1)) sw += 1;
      if (isRoad(gx + sz, gy + i)) se += 2;
      if (isRoad(gx - 1, gy + i)) se += 1;
    }
    if (se > sw) return 'se';
    if (sw > se) return 'sw';
    return this.rng() > 0.5 ? 'se' : 'sw';
  }

  violatesSpacing(spriteKey, gx, gy, sz) {
    // 1. Never place two identical spriteKey buildings orthogonally adjacent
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

    // 2. Limit consecutive tall buildings (city_apartment, city_dhaka_flat, city_office_tall) to at most 2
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

    // 3. Enforce minimum 7-tile Euclidean distance between duplicate utilities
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
    const requireGrass = spriteKey === 'city_park' || spriteKey === 'city_open_maath' || spriteKey === 'bd_pukur_ghat' || Boolean(opts.requireGrass);
    if (!this.canPlaceFootprint(gx, gy, sz, { ...opts, requireGrass })) return false;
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
        if (!this.canPlaceFootprint(x, y, sz, { requireGrass: spriteKey === 'city_park' || spriteKey === 'city_open_maath' || spriteKey === 'bd_pukur_ghat', ...opts })) continue;
        const nearRoad = this.touchesRoad(x, y, sz) ? 1 : 0;
        candidates.push({ x, y, nearRoad });
      }
    }
    if (candidates.length === 0) return false;
    // Prefer road-adjacent spots that satisfy spacing rules
    candidates.sort((a, b) => b.nearRoad - a.nearRoad);
    const topSlice = candidates.slice(0, Math.max(1, Math.min(28, Math.ceil(candidates.length * 0.55))));
    // Try deterministic shuffled passes respecting spacing first
    for (let attempt = 0; attempt < topSlice.length; attempt++) {
      const pick = topSlice[Math.floor(this.rng() * topSlice.length)];
      if (this.tryPlaceCity(spriteKey, pick.x, pick.y, opts)) return true;
    }
    for (const pick of candidates) {
      if (this.tryPlaceCity(spriteKey, pick.x, pick.y, opts)) return true;
    }
    return false;
  }

  populateDistricts({
    required2x2 = [],
    required1x1 = [],
    leasableCount = 8,
    constructingSpecs = [],
    devLotCount = 8,
    targetFillRatio = 0.34,
  }) {
    // 1. Place explicit 2x2 landmarks
    for (const spec of required2x2) {
      const { key, district = null, constructionDaysLeft = 0 } =
        typeof spec === 'string' ? { key: spec } : spec;
      this.placeLandmarkInDistrict(key, district, { constructionDaysLeft });
    }

    // 2. Place explicit 1x1 required city sprites
    for (const spec of required1x1) {
      const { key, district = null, leasable = false, constructionDaysLeft = 0 } =
        typeof spec === 'string' ? { key: spec } : spec;
      this.placeLandmarkInDistrict(key, district, { leasable, constructionDaysLeft });
    }

    // 3. Place pre-built constructing sites (ensuring 5-12 total)
    for (const cSpec of constructingSpecs) {
      this.placeLandmarkInDistrict(cSpec.key, cSpec.district || null, {
        constructionDaysLeft: cSpec.days,
      });
    }

    // 4. Place clearly accessible roadside leasable storefronts across all 6 leasable keys
    let leasablePlaced = this.cityStructures.filter((s) => s.leasable).length;
    const roadSlots = [];
    for (let y = 1; y < this.size - 1; y++) {
      for (let x = 1; x < this.size - 1; x++) {
        if (this.touchesRoad(x, y, 1) && this.canPlaceFootprint(x, y, 1)) {
          roadSlots.push({ x, y, district: this.grid[y][x].district });
        }
      }
    }
    // Shuffle roadSlots deterministically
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

    // 5. Place city_dev_lot plots near roads in varied districts
    let devPlaced = 0;
    for (const slot of roadSlots) {
      if (devPlaced >= devLotCount) break;
      const c = this.grid[slot.y][slot.x];
      if (c.terrain === 'empty_land' && !c.occupied && !c.vacant && !c.reserved && !c.devLot) {
        c.devLot = true;
        this.cityDevLots.push([slot.x, slot.y]);
        devPlaced += 1;
      }
    }

    // 6. Populate street-facing organic district blocks while preserving open buildable land
    const totalEmpty = this.size * this.size;
    const maxStructures = Math.floor(totalEmpty * targetFillRatio);

    for (const slot of roadSlots) {
      if (this.cityStructures.length >= maxStructures) break;
      if (!this.canPlaceFootprint(slot.x, slot.y, 1)) continue;
      const pool = DISTRICT_POOLS[slot.district]?.oneByOne || DISTRICT_POOLS.commercial_hub.oneByOne;
      const startIdx = Math.floor(this.rng() * pool.length);
      let placed = false;
      for (let i = 0; i < pool.length; i++) {
        let key = pool[(startIdx + i) % pool.length];
        if (key === 'city_park' && this.grid[slot.y][slot.x].terrain !== 'empty_land') {
          key = 'city_tree_grove';
        }
        if (this.tryPlaceCity(key, slot.x, slot.y)) {
          placed = true;
          break;
        }
      }
      if (!placed && this.grid[slot.y][slot.x].terrain === 'empty_land') {
        const gKey = GREENERY_FALLBACKS[Math.floor(this.rng() * GREENERY_FALLBACKS.length)];
        this.tryPlaceCity(gKey, slot.x, slot.y, { requireGrass: true });
      }
    }

    // 7. Break up border & canal edges with tree groves and flower gardens
    const borderCandidates = [];
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const isEdge = x <= 1 || y <= 1 || x >= this.size - 2 || y >= this.size - 2;
        const nearWater =
          (this.inBounds(x + 1, y) && this.grid[y][x + 1].terrain === 'water') ||
          (this.inBounds(x - 1, y) && this.grid[y][x - 1].terrain === 'water') ||
          (this.inBounds(x, y + 1) && this.grid[y + 1][x].terrain === 'water') ||
          (this.inBounds(x, y - 1) && this.grid[y - 1][x].terrain === 'water');
        if ((isEdge || nearWater) && this.canPlaceFootprint(x, y, 1, { requireGrass: true })) {
          borderCandidates.push({ x, y });
        }
      }
    }
    for (let i = borderCandidates.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [borderCandidates[i], borderCandidates[j]] = [borderCandidates[j], borderCandidates[i]];
    }
    const greeneryLimit = Math.min(borderCandidates.length, Math.floor(this.size * 0.9));
    for (let i = 0; i < greeneryLimit; i++) {
      const { x, y } = borderCandidates[i];
      const primary = i % 3 === 0 ? 'city_flower_garden' : 'city_tree_grove';
      if (!this.tryPlaceCity(primary, x, y, { requireGrass: true })) {
        const alt = primary === 'city_flower_garden' ? 'city_tree_grove' : 'city_flower_garden';
        this.tryPlaceCity(alt, x, y, { requireGrass: true });
      }
    }
  }

  buildMapPayload() {
    return {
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
  }
}

/**
 * Lay out organic Bangladeshi road/goli network + stepped canal + chattar + open pockets.
 */
function layoutOrganicSkeleton(b, config = {}) {
  const s = b.size;
  const aveX1 = Math.floor(s * 0.28);
  const aveX2 = Math.floor(s * 0.70);
  const aveY1 = Math.floor(s * 0.27);
  const aveY2 = Math.floor(s * 0.72);
  const goliX1 = Math.floor(s * 0.48);
  const goliY1 = Math.floor(s * 0.49);

  // Clean continuous canals (no tight bends pinching 1x1 puddles between roads!)
  if (config.canal === 'horizontal') {
    const cy = Math.min(s - 3, Math.max(aveY2 + 2, config.canalPos ?? Math.floor(s * 0.80)));
    const bendX = Math.floor((aveX1 + goliX1) / 2);
    b.addSteppedCanal(true, cy, 0, s - 1, bendX, 0);
  } else if (config.canal === 'vertical') {
    const cx = Math.min(s - 3, Math.max(aveX2 + 2, config.canalPos ?? Math.floor(s * 0.78)));
    b.addSteppedCanal(false, cx, 0, s - 1, Math.floor(s * 0.5), 0);
  } else if (config.canal === 'dual') {
    const cy = Math.min(s - 3, Math.max(aveY2 + 2, Math.floor(s * 0.80)));
    const cx = Math.min(s - 3, Math.max(aveX2 + 2, Math.floor(s * 0.78)));
    b.addSteppedCanal(true, cy, 0, s - 1, 5, 0);
    b.addSteppedCanal(false, cx, 0, cy, 5, 0);
  }

  // Main avenues (offset, non-uniform grid) + clean bridges over canals
  b.addRoadSegment(aveX1, 1, aveX1, s - 2);
  b.addRoadSegment(aveX2, 2, aveX2, s - 3);
  b.addRoadSegment(1, aveY1, s - 2, aveY1);
  b.addRoadSegment(2, aveY2, s - 3, aveY2);

  // Offset neighborhood golis (side lanes, T-junctions & dead-end caps)
  b.addRoadSegment(goliX1, 2, goliX1, aveY2);
  b.addRoadSegment(aveX1, goliY1, s - 4, goliY1);
  b.addRoadSegment(3, Math.floor(s * 0.14), aveX2, Math.floor(s * 0.14));
  b.addRoadSegment(Math.floor(s * 0.14), aveY1, Math.floor(s * 0.14), s - 4);
  b.addRoadSegment(aveX2, Math.floor(s * 0.85), s - 3, Math.floor(s * 0.85));

  // Ensure zero orphan roads & zero 1x1 water puddles
  b.sanitizeCanalsAndRoads();

  // Small paved chattar plazas (1-2 per city, never giant blank gray rectangles)
  b.addChattarPlaza(aveX1 + 2, aveY1 + 2, config.chattar1 || 'bd_botgach_chattar');
  if (s >= 30) {
    b.addChattarPlaza(aveX2 - 2, goliY1 - 2, config.chattar2 || 'city_plaza_fountain');
  }

  // Sidewalk ribbons near main intersection
  for (let d = 1; d <= 3; d++) {
    b.addSidewalkTile(aveX1 - 1, aveY1 + d, 'sidewalk');
    b.addSidewalkTile(aveX2 + 1, aveY1 - d, 'sidewalk');
  }

  // Guaranteed open empty_land buildable pockets (3x3, 2x2, 1x1)
  b.reserveOpenPocket(aveX1 + 2, aveY2 - 4, 3);
  b.reserveOpenPocket(goliX1 + 2, aveY1 + 2, 2);
  b.reserveOpenPocket(3, aveY1 + 2, 2);
  if (s >= 32) {
    b.reserveOpenPocket(aveX2 + 2, aveY1 + 2, 3);
  }

  // Guaranteed Waqf / Rent vacant_lot clusters (at least one 3x3, two 2x2, and three 1x1)
  b.placeVacantClusterNearest(3, Math.max(2, aveX1 - 3), Math.max(2, aveY1 - 3));
  b.placeVacantClusterNearest(2, aveX2 - 3, aveY2 + 1);
  b.placeVacantClusterNearest(2, goliX1 - 2, goliY1 + 1);
  b.placeVacantClusterNearest(1, aveX1 + 1, aveY1 - 1);
  b.placeVacantClusterNearest(1, aveX2 + 1, goliY1 + 1);
  b.placeVacantClusterNearest(1, goliX1 + 1, aveY2 - 1);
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

    // Clean continuous horizontal canal at y=18 (segments 7, 6, 7 across bridges at x=7 & x=14)
    b.addSteppedCanal(true, 18, 0, s - 1, 10, 0);

    // Cozy mofussil cross-avenue skeleton
    b.addRoadSegment(7, 1, 7, s - 2);
    b.addRoadSegment(14, 1, 14, s - 2);
    b.addRoadSegment(1, 7, s - 2, 7);
    b.addRoadSegment(1, 14, s - 2, 14);
    b.sanitizeCanalsAndRoads();

    // Small paved chattar with banyan tree gathering spot (11..13, 11..13)
    b.addChattarPlaza(12, 12, 'bd_botgach_chattar');

    // Reserve key interactive tutorial target tiles BEFORE city fill
    const waterTile = { gx: 8, gy: 6 };
    const dawahTile = { gx: 5, gy: 6 };
    b.reserveOpenPocket(waterTile.gx, waterTile.gy, 1);
    b.reserveOpenPocket(dawahTile.gx, dawahTile.gy, 1);
    b.reserveOpenPocket(8, 5, 1);
    b.reserveOpenPocket(4, 6, 1);

    // Fenced vacant Waqf lot cluster (2x2 at 8,8 right off main crossroads + two 1x1 roadside plots)
    if (!b.tryPlaceVacantCluster(8, 8, 2)) throw new Error('tutorial_0 2x2 vacant cluster failed');
    const waqfTile = { gx: 8, gy: 8 };
    if (!b.tryPlaceVacantCluster(12, 8, 1)) throw new Error('tutorial_0 1x1 vacant cluster 1 failed');
    if (!b.tryPlaceVacantCluster(6, 12, 1)) throw new Error('tutorial_0 1x1 vacant cluster 2 failed');

    // Featured Bangladeshi landmark & leasable storefronts
    if (!b.tryPlaceCity('bd_pukur_ghat', 16, 10, { requireGrass: true })) throw new Error('tutorial_0 pukur failed');
    if (!b.tryPlaceCity('bd_mudir_dokan', 6, 6, { leasable: true, facing: 'sw' })) throw new Error('tutorial_0 lease1 failed');
    const leaseTile = { gx: 6, gy: 6 };
    if (!b.tryPlaceCity('bd_mudir_dokan', 8, 12, { leasable: true, facing: 'se' })) throw new Error('tutorial_0 lease2 failed');
    if (!b.tryPlaceCity('city_shop', 6, 8, { leasable: true, facing: 'se' })) throw new Error('tutorial_0 city_shop failed');
    b.tryPlaceCity('bd_tong_stall', 5, 8);
    b.tryPlaceCity('bd_rickshaw_stand', 13, 6);
    b.tryPlaceCity('city_park', 16, 4, { requireGrass: true });

    // Clean up any accidental road-less isolated sea pixels? No, sea bands are contiguous.
    // Light cozy mofussil populate (keeps plenty of breathing room & clear sightlines)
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
    // Highland & rural border framing (zero overlap with tutorial hint tiles)
    b.placeNatureBorder('nat_paddy_field', { edge: 'north' });
    b.placeNatureBorder('nat_bamboo_grove', { edge: 'west' });
    b.placeNatureBorder('nat_rock_outcrop', { edge: 'north' });
    b.placeNatureBorder('nat_bamboo_grove', { edge: 'east' });

    scenarios.push({
      id: 'tutorial_0',
      order: 0,
      isEndless: false,
      isTutorial: true,
      size: s,
      titleKey: 'scenario.tutorial_0.title',
      briefKey: 'scenario.tutorial_0.brief',
      tutorialHints: {
        waterTile,
        leaseTile,
        waqfTile,
        dawahTile,
      },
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
  // Scenario 1: The Quiet Mofussil (26x26)
  // -------------------------------------------------------------------------
  {
    const s = 26;
    const b = new MapBuilder('s1', s, 'quiet_suburbs', [
      { x1: 0, y1: 0, x2: 12, y2: 12, district: 'commercial_hub' },
      { x1: 13, y1: 0, x2: 25, y2: 12, district: 'university_quarter' },
      { x1: 0, y1: 13, x2: 12, y2: 25, district: 'low_income_residential' },
      { x1: 13, y1: 13, x2: 25, y2: 25, district: 'quiet_suburbs' },
    ]);
    layoutOrganicSkeleton(b, { canal: 'horizontal', canalPos: 19, chattar1: 'bd_botgach_chattar' });
    enrichNatureForScenario(b, 's1');
    b.populateDistricts({
      required2x2: [
        { key: 'bd_pukur_ghat', district: 'quiet_suburbs' },
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
        { key: 'city_open_maath', district: 'university_quarter' },
      ],
      required1x1: [
        { key: 'bd_tong_stall', district: 'low_income_residential' },
        { key: 'bd_mudir_dokan', district: 'low_income_residential', leasable: true },
        { key: 'city_shop', district: 'commercial_hub', leasable: true },
        { key: 'city_office', district: 'commercial_hub', leasable: true },
        { key: 'city_park', district: 'quiet_suburbs' },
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
    });

    scenarios.push({
      id: 's1',
      order: 1,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s1.title',
      briefKey: 'scenario.s1.brief',
      startingStats: {
        funds: 9000, trust: 28, ikhlas: 75, oldMuslims: 45, newMuslims: 2, targetOldMuslimBenchmark: 140,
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
        oldMuslims: 140,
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
  // Scenario 2: Concrete & Commuters (28x28)
  // -------------------------------------------------------------------------
  {
    const s = 28;
    const b = new MapBuilder('s2', s, 'commercial_hub', [
      { x1: 0, y1: 0, x2: 17, y2: 17, district: 'commercial_hub' },
      { x1: 18, y1: 0, x2: 27, y2: 13, district: 'university_quarter' },
      { x1: 0, y1: 18, x2: 14, y2: 27, district: 'low_income_residential' },
      { x1: 15, y1: 14, x2: 27, y2: 27, district: 'quiet_suburbs' },
    ]);
    layoutOrganicSkeleton(b, { canal: 'none', chattar1: 'city_plaza_fountain' });
    b.addClockChattar(Math.floor(s * 0.54), Math.floor(s * 0.34));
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
      targetFillRatio: 0.40,
    });

    scenarios.push({
      id: 's2',
      order: 2,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s2.title',
      briefKey: 'scenario.s2.brief',
      startingStats: {
        funds: 14000, trust: 30, ikhlas: 70, oldMuslims: 85, newMuslims: 5, targetOldMuslimBenchmark: 220,
      },
      bank: { facilityAmount: 4500, voluntaryOptions: [2000, 4500] },
      initialUnlockedBuildings: [
        'musalla', 'maktab', 'library_annex', 'food_tent', 'water_station',
        'medical_outpost', 'dawah_stall', 'inquiry_desk', 'waqf_shop', 'waqf_bakery', 'support_office',
      ],
      progressiveUnlocks: [
        { popularity: 1500, trust: 0, unlock: ['neighborhood_masjid', 'relief_depot', 'print_room', 'mahfil_stage'] },
        { popularity: 3500, trust: 0, unlock: ['new_muslim_hub', 'iftar_pavilion', 'workshop_hall', 'waqf_apartment'] },
        { popularity: 6000, trust: 0, unlock: ['grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 10000,
        trust: 50,
        oldMuslims: 300,
        newMuslims: 32,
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
  // Scenario 3: Lanes of Old Town (28x28)
  // -------------------------------------------------------------------------
  {
    const s = 28;
    const b = new MapBuilder('s3', s, 'high_skepticism', [
      { x1: 0, y1: 0, x2: 14, y2: 14, district: 'high_skepticism' },
      { x1: 15, y1: 0, x2: 27, y2: 14, district: 'commercial_hub' },
      { x1: 0, y1: 15, x2: 15, y2: 27, district: 'low_income_residential' },
      { x1: 16, y1: 15, x2: 27, y2: 27, district: 'quiet_suburbs' },
    ]);
    layoutOrganicSkeleton(b, { canal: 'vertical', canalPos: 20, chattar1: 'bd_botgach_chattar' });
    b.addClockChattar(Math.floor(s * 0.54), Math.floor(s * 0.35));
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
      targetFillRatio: 0.38,
    });

    scenarios.push({
      id: 's3',
      order: 3,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s3.title',
      briefKey: 'scenario.s3.brief',
      startingStats: {
        funds: 13500, trust: 32, ikhlas: 74, oldMuslims: 120, newMuslims: 4, targetOldMuslimBenchmark: 260,
      },
      bank: { facilityAmount: 4500, voluntaryOptions: [2000, 4500] },
      initialUnlockedBuildings: [
        'musalla', 'neighborhood_masjid', 'maktab', 'library_annex', 'food_tent',
        'water_station', 'medical_outpost', 'relief_depot', 'dawah_stall',
        'inquiry_desk', 'waqf_shop', 'waqf_bakery', 'support_office',
      ],
      progressiveUnlocks: [
        { popularity: 2500, trust: 0, unlock: ['print_room', 'mahfil_stage', 'iftar_pavilion', 'workshop_hall'] },
        { popularity: 5500, trust: 0, unlock: ['new_muslim_hub', 'waqf_apartment', 'grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 12500,
        trust: 55,
        oldMuslims: 360,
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
  // Scenario 4: Campus of Questions (30x30)
  // -------------------------------------------------------------------------
  {
    const s = 30;
    const b = new MapBuilder('s4', s, 'university_quarter', [
      { x1: 0, y1: 0, x2: 17, y2: 17, district: 'university_quarter' },
      { x1: 18, y1: 0, x2: 29, y2: 14, district: 'commercial_hub' },
      { x1: 0, y1: 18, x2: 14, y2: 29, district: 'quiet_suburbs' },
      { x1: 15, y1: 15, x2: 29, y2: 29, district: 'high_skepticism' },
    ]);
    layoutOrganicSkeleton(b, { canal: 'horizontal', canalPos: 21, chattar1: 'city_plaza_fountain', chattar2: 'bd_botgach_chattar' });
    enrichNatureForScenario(b, 's4');
    b.populateDistricts({
      required2x2: [
        { key: 'city_university_hall', district: 'university_quarter' },
        { key: 'city_open_maath', district: 'university_quarter' },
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
        { key: 'city_flower_garden', district: 'university_quarter', days: 3 },
      ],
      devLotCount: 8,
    });

    scenarios.push({
      id: 's4',
      order: 4,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s4.title',
      briefKey: 'scenario.s4.brief',
      rules: { examWeekBias: true, noisePenaltyMultiplier: 1.4 },
      startingStats: {
        funds: 15000, trust: 24, ikhlas: 75, oldMuslims: 70, newMuslims: 6, targetOldMuslimBenchmark: 240,
      },
      bank: { facilityAmount: 5000, voluntaryOptions: [2500, 5000] },
      initialUnlockedBuildings: [
        'musalla', 'neighborhood_masjid', 'maktab', 'library_annex', 'food_tent',
        'water_station', 'medical_outpost', 'relief_depot', 'support_office',
        'dawah_stall', 'inquiry_desk', 'new_muslim_hub', 'print_room', 'waqf_shop', 'waqf_bakery',
      ],
      progressiveUnlocks: [
        { popularity: 3500, trust: 0, unlock: ['workshop_hall', 'iftar_pavilion', 'mahfil_stage', 'waqf_apartment'] },
        { popularity: 8000, trust: 0, unlock: ['grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 16000,
        trust: 58,
        oldMuslims: 290,
        newMuslims: 55,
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
  // Scenario 5: After the Monsoon (30x30)
  // -------------------------------------------------------------------------
  {
    const s = 30;
    const b = new MapBuilder('s5', s, 'low_income_residential', [
      { x1: 0, y1: 0, x2: 18, y2: 18, district: 'low_income_residential' },
      { x1: 19, y1: 0, x2: 29, y2: 15, district: 'commercial_hub' },
      { x1: 0, y1: 19, x2: 15, y2: 29, district: 'high_skepticism' },
      { x1: 16, y1: 16, x2: 29, y2: 29, district: 'quiet_suburbs' },
    ]);
    layoutOrganicSkeleton(b, { canal: 'dual', chattar1: 'bd_botgach_chattar', chattar2: 'city_plaza_fountain' });
    b.addSeaBand('south', 3);
    enrichNatureForScenario(b, 's5');
    b.populateDistricts({
      required2x2: [
        { key: 'bd_pukur_ghat', district: 'quiet_suburbs' },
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
    });

    scenarios.push({
      id: 's5',
      order: 5,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s5.title',
      briefKey: 'scenario.s5.brief',
      rules: { frequentMonsoon: true },
      startingStats: {
        funds: 14500, trust: 22, ikhlas: 80, oldMuslims: 95, newMuslims: 3, targetOldMuslimBenchmark: 260,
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
        trust: 62,
        oldMuslims: 350,
        newMuslims: 35,
        requiredBuildings: [
          { id: 'relief_depot', count: 2 },
          { id: 'medical_outpost', count: 2 },
          { id: 'water_station', count: 3 },
          { id: 'neighborhood_masjid', count: 1 },
        ],
        maintainedStandards: { ikhlas: 82, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 6: Softening Hearts (30x30)
  // -------------------------------------------------------------------------
  {
    const s = 30;
    const b = new MapBuilder('s6', s, 'high_skepticism', [
      { x1: 0, y1: 0, x2: 18, y2: 18, district: 'high_skepticism' },
      { x1: 19, y1: 0, x2: 29, y2: 14, district: 'commercial_hub' },
      { x1: 0, y1: 19, x2: 15, y2: 29, district: 'low_income_residential' },
      { x1: 16, y1: 15, x2: 29, y2: 29, district: 'university_quarter' },
    ]);
    layoutOrganicSkeleton(b, { canal: 'vertical', canalPos: 22, chattar1: 'city_plaza_fountain', chattar2: 'bd_botgach_chattar' });
    b.addClockChattar(Math.floor(s * 0.53), Math.floor(s * 0.56));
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
    });

    scenarios.push({
      id: 's6',
      order: 6,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s6.title',
      briefKey: 'scenario.s6.brief',
      startingStats: {
        funds: 16000, trust: 8, ikhlas: 80, oldMuslims: 20, newMuslims: 0, targetOldMuslimBenchmark: 220,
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
        popularity: 20000,
        trust: 58,
        oldMuslims: 280,
        newMuslims: 60,
        requiredBuildings: [
          { id: 'new_muslim_hub', count: 1 },
          { id: 'grand_masjid', count: 1 },
        ],
        maintainedStandards: { ikhlas: 80, noBankDefault: true },
      },
      map: b.buildMapPayload(),
    });
  }

  // -------------------------------------------------------------------------
  // Scenario 7: The Industrial Shift (32x32)
  // -------------------------------------------------------------------------
  {
    const s = 32;
    const b = new MapBuilder('s7', s, 'low_income_residential', [
      { x1: 0, y1: 0, x2: 16, y2: 16, district: 'high_skepticism' },
      { x1: 17, y1: 0, x2: 31, y2: 16, district: 'commercial_hub' },
      { x1: 0, y1: 17, x2: 18, y2: 31, district: 'low_income_residential' },
      { x1: 19, y1: 17, x2: 31, y2: 31, district: 'quiet_suburbs' },
    ]);
    layoutOrganicSkeleton(b, { canal: 'horizontal', canalPos: 23, chattar1: 'bd_botgach_chattar', chattar2: 'city_plaza_fountain' });
    b.addSeaBand('east', 3);
    enrichNatureForScenario(b, 's7');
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
    });

    scenarios.push({
      id: 's7',
      order: 7,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s7.title',
      briefKey: 'scenario.s7.brief',
      startingStats: {
        funds: 17500, trust: 26, ikhlas: 75, oldMuslims: 105, newMuslims: 5, targetOldMuslimBenchmark: 320,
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
        { popularity: 9000, trust: 0, unlock: ['grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 24000,
        trust: 62,
        oldMuslims: 450,
        newMuslims: 55,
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
  // Scenario 8: Suburban Quietude (32x32)
  // -------------------------------------------------------------------------
  {
    const s = 32;
    const b = new MapBuilder('s8', s, 'quiet_suburbs', [
      { x1: 0, y1: 0, x2: 19, y2: 19, district: 'quiet_suburbs' },
      { x1: 20, y1: 0, x2: 31, y2: 15, district: 'university_quarter' },
      { x1: 0, y1: 20, x2: 15, y2: 31, district: 'commercial_hub' },
      { x1: 16, y1: 16, x2: 31, y2: 31, district: 'quiet_suburbs' },
    ]);
    layoutOrganicSkeleton(b, { canal: 'vertical', canalPos: 23, chattar1: 'bd_botgach_chattar', chattar2: 'city_plaza_fountain' });
    enrichNatureForScenario(b, 's8');
    b.populateDistricts({
      required2x2: [
        { key: 'city_duplex_villa', district: 'quiet_suburbs' },
        { key: 'bd_pukur_ghat', district: 'quiet_suburbs' },
        { key: 'city_community_center', district: 'quiet_suburbs' },
      ],
      required1x1: [
        { key: 'city_house_suburban', district: 'quiet_suburbs' },
        { key: 'city_house_suburban', district: 'quiet_suburbs' },
        { key: 'city_park', district: 'quiet_suburbs' },
        { key: 'city_park', district: 'quiet_suburbs' },
        { key: 'city_dhaka_flat', district: 'quiet_suburbs' },
        { key: 'city_flower_garden', district: 'quiet_suburbs' },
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
    });

    scenarios.push({
      id: 's8',
      order: 8,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s8.title',
      briefKey: 'scenario.s8.brief',
      rules: { noisePenaltyMultiplier: 1.6, riyaPenaltyMultiplier: 1.5 },
      startingStats: {
        funds: 19000, trust: 20, ikhlas: 76, oldMuslims: 90, newMuslims: 4, targetOldMuslimBenchmark: 340,
      },
      bank: { facilityAmount: 7000, voluntaryOptions: [3500, 7000] },
      initialUnlockedBuildings: [...ALL_20_PLAYER],
      progressiveUnlocks: [],
      victoryTargets: {
        popularity: 28000,
        ikhlasMilestone: 92,
        trust: 68,
        oldMuslims: 480,
        newMuslims: 75,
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
  // Scenario 9: Stewards of Waqf (34x34) — Pre-existing strained network
  // -------------------------------------------------------------------------
  {
    const s = 34;
    const b = new MapBuilder('s9', s, 'commercial_hub', [
      { x1: 0, y1: 0, x2: 16, y2: 16, district: 'commercial_hub' },
      { x1: 17, y1: 0, x2: 33, y2: 16, district: 'low_income_residential' },
      { x1: 0, y1: 17, x2: 16, y2: 33, district: 'university_quarter' },
      { x1: 17, y1: 17, x2: 33, y2: 33, district: 'quiet_suburbs' },
    ]);
    layoutOrganicSkeleton(b, { canal: 'dual', chattar1: 'city_plaza_fountain', chattar2: 'bd_botgach_chattar' });
    b.addClockChattar(Math.floor(s * 0.52), Math.floor(s * 0.34));

    // Pre-placed active player facilities draining upkeep on Day 1
    b.placeInitialPlayerNearest('neighborhood_masjid', 2, 11, 20);
    b.placeInitialPlayerNearest('food_tent', 1, 13, 20);
    b.placeInitialPlayerNearest('medical_outpost', 1, 14, 21);

    b.populateDistricts({
      required2x2: [
        { key: 'city_shopping_arcade', district: 'commercial_hub' },
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
        { key: 'bd_pukur_ghat', district: 'quiet_suburbs' },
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
    });

    scenarios.push({
      id: 's9',
      order: 9,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s9.title',
      briefKey: 'scenario.s9.brief',
      startingStats: {
        funds: 5500, trust: 34, ikhlas: 78, oldMuslims: 150, newMuslims: 10, targetOldMuslimBenchmark: 420,
      },
      bank: { facilityAmount: 8000, voluntaryOptions: [4000, 8000] },
      initialUnlockedBuildings: [...ALL_20_PLAYER],
      progressiveUnlocks: [],
      initialPlayerBuildings: b.initialPlayerBuildings,
      victoryTargets: {
        popularity: 36000,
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
  // Scenario 10 (GRAND FINALE): Beacon of Bengal (বাংলার আলোকবর্তিকা) — The Complete Amanah (38x38)
  // -------------------------------------------------------------------------
  {
    const s = 38;
    const b = new MapBuilder('s10', s, 'quiet_suburbs', [
      { x1: 0, y1: 0, x2: 18, y2: 14, district: 'commercial_hub' },
      { x1: 19, y1: 0, x2: 37, y2: 14, district: 'university_quarter' },
      { x1: 0, y1: 15, x2: 14, y2: 26, district: 'high_skepticism' },
      { x1: 15, y1: 15, x2: 37, y2: 26, district: 'low_income_residential' },
      { x1: 0, y1: 27, x2: 37, y2: 37, district: 'quiet_suburbs' },
    ]);
    layoutOrganicSkeleton(b, { canal: 'dual', chattar1: 'city_plaza_fountain', chattar2: 'bd_botgach_chattar' });
    b.addSeaBand('south', 3);
    b.addClockChattar(Math.floor(s * 0.52), Math.floor(s * 0.34));
    enrichNatureForScenario(b, 's10');
    b.populateDistricts({
      required2x2: [
        { key: 'city_shopping_arcade', district: 'commercial_hub' },
        { key: 'city_university_hall', district: 'university_quarter' },
        { key: 'city_open_maath', district: 'university_quarter' },
        { key: 'city_town_hall', district: 'high_skepticism' },
        { key: 'city_warehouse_godown', district: 'high_skepticism' },
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
        { key: 'bd_pukur_ghat', district: 'quiet_suburbs' },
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
        { key: 'city_park', district: 'quiet_suburbs' },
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
      targetFillRatio: 0.34,
    });

    scenarios.push({
      id: 's10',
      order: 10,
      isEndless: false,
      size: s,
      titleKey: 'scenario.s10.title',
      briefKey: 'scenario.s10.brief',
      startingStats: {
        funds: 25000, trust: 22, ikhlas: 75, oldMuslims: 130, newMuslims: 8, targetOldMuslimBenchmark: 650,
      },
      bank: { facilityAmount: 8000, voluntaryOptions: [4000, 8000] },
      initialUnlockedBuildings: ALL_20_PLAYER.filter((id) => id !== 'grand_masjid'),
      progressiveUnlocks: [
        { popularity: 3500, trust: 0, unlock: ['grand_masjid'] },
      ],
      victoryTargets: {
        popularity: 75000,
        ikhlasMilestone: 100,
        trust: 80,
        minDistrictTrust: 60,
        oldMuslims: 1200,
        newMuslims: 200,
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
  // Scenario 11: Endless Khidmah (40x40)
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
    layoutOrganicSkeleton(b, { canal: 'dual', chattar1: 'city_plaza_fountain', chattar2: 'bd_botgach_chattar' });
    b.addSeaBand('south', 3);
    b.addClockChattar(Math.floor(s * 0.52), Math.floor(s * 0.34));
    enrichNatureForScenario(b, 'endless');
    b.populateDistricts({
      required2x2: [
        { key: 'city_shopping_arcade', district: 'commercial_hub' },
        { key: 'city_university_hall', district: 'university_quarter' },
        { key: 'city_open_maath', district: 'university_quarter' },
        { key: 'city_town_hall', district: 'high_skepticism' },
        { key: 'city_warehouse_godown', district: 'high_skepticism' },
        { key: 'bd_kacha_bazar', district: 'low_income_residential' },
        { key: 'bd_pukur_ghat', district: 'quiet_suburbs' },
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
        { key: 'city_park', district: 'quiet_suburbs' },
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
      targetFillRatio: 0.34,
    });

    scenarios.push({
      id: 'endless',
      order: 11,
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

function enrichNatureForScenario(b, id) {
  // Highland / mofussil / campus maps
  if (id === 's1') {
    b.placeNatureBorder('nat_mountain_peak', { edge: 'north' });
    b.placeNatureBorder('nat_waterfall_cliff', { edge: 'north' });
    b.placeNatureBorder('nat_hill_green', { edge: 'west' });
    b.placeNatureBorder('nat_tea_garden', { edge: 'east' });
    b.placeNatureBorder('nat_paddy_field', { edge: 'south' });
    b.placeNatureBorder('nat_bamboo_grove', { edge: 'outer' });
    b.placeNatureBorder('nat_rock_outcrop', { edge: 'north' });
  } else if (id === 's4') {
    b.placeNatureBorder('nat_hill_green', { edge: 'north' });
    b.placeNatureBorder('nat_tea_garden', { edge: 'west' });
    b.placeNatureBorder('nat_waterfall_cliff', { edge: 'east' });
    b.placeNatureBorder('nat_paddy_field', { edge: 'south' });
    b.placeNatureBorder('nat_bamboo_grove', { edge: 'outer' });
    b.placeNatureBorder('nat_rock_outcrop', { edge: 'outer' });
  } else if (id === 's8') {
    b.placeNatureBorder('nat_mountain_peak', { edge: 'north' });
    b.placeNatureBorder('nat_tea_garden', { edge: 'north' });
    b.placeNatureBorder('nat_hill_green', { edge: 'west' });
    b.placeNatureBorder('nat_waterfall_cliff', { edge: 'west' });
    b.placeNatureBorder('nat_paddy_field', { edge: 'south' });
    b.placeNatureBorder('nat_bamboo_grove', { edge: 'east' });
    b.placeNatureBorder('nat_rock_outcrop', { edge: 'outer' });
  }

  // Coastal / canal / flood / industrial maps (sea shoreline + coastal sprites)
  if (id === 's5' || id === 's7' || id === 's10' || id === 'endless') {
    b.placeNatureBorder('nat_lighthouse_pier', { edge: 'coast', preferSea: true });
    b.placeNatureBorder('nat_mangrove_cluster', { edge: 'coast', preferSea: true });
    b.placeNatureBorder('nat_beach_palm', { edge: 'coast' });
    b.placeNatureBorder('nat_beach_palm', { edge: 'coast' });
    b.placeNatureBorder('nat_river_ghat_boat', { edge: 'water', preferSea: false });
    b.placeNatureBorder('nat_river_ghat_boat', { edge: 'coast', preferSea: true });
  }

  // Grand finale & Endless get inland highland peaks too!
  if (id === 's10' || id === 'endless') {
    b.placeNatureBorder('nat_mountain_peak', { edge: 'north' });
    b.placeNatureBorder('nat_waterfall_cliff', { edge: 'north' });
    b.placeNatureBorder('nat_tea_garden', { edge: 'west' });
    b.placeNatureBorder('nat_hill_green', { edge: 'west' });
    b.placeNatureBorder('nat_paddy_field', { edge: 'north' });
    b.placeNatureBorder('nat_bamboo_grove', { edge: 'outer' });
    b.placeNatureBorder('nat_rock_outcrop', { edge: 'north' });
  }
}

const scenarios = buildAllScenarios();
const out = { version: '2.3.0', scenarios };
const outPath = path.join(ROOT, 'www/data/scenarios.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 2));

// Report coverage across all city + nature sprites (49 total non-player/non-lot)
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
  console.log(
    `  ${sc.id} (${sc.size}x${sc.size}): sea=${(sc.map.seas || []).length}, city+nat=${sc.map.cityStructures.length}, constructing=${constr}, leasable=${lease}, devLots=${sc.map.cityDevLots.length}, vacant=${sc.map.vacantClusters.length}`
  );
}
console.log(`City+Nature sprites used: ${usedCityKeys.size}/${allManifestNonPlayerKeys.length}. Missing: ${JSON.stringify(missingCity)}`);
if (missingCity.length > 0) process.exit(1);
