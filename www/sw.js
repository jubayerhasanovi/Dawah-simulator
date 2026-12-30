/**
 * Offline Service Worker for Dawah (PWA).
 * Precaches all HTML, CSS, ES6 JS modules, JSON catalogs, icons, and all 71 dual-res sprite strips
 * for instant offline Android & PC play. Strictly zero audio assets.
 */

const CACHE_NAME = 'icdt-pwa-v2.7.0';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './manifest.webmanifest',
  './favicon.ico',
  './favicon.png',
  './assets/app-icon.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './css/style.css',
  './vendor/pixi.min.js',
  './js/achievements.js',
  './js/assets.js',
  './js/bank.js',
  './js/calendar.js',
  './js/config.js',
  './js/editor.js',
  './js/haptics.js',
  './js/i18n.js',
  './js/input.js',
  './js/main.js',
  './js/placement.js',
  './js/renderer.js',
  './js/scenario_io.js',
  './js/scenarios.js',
  './js/sfx.js',
  './js/simulation.js',
  './js/storage.js',
  './js/tiles.js',
  './js/tutorial.js',
  './js/ui.js',
  './data/buildings.json',
  './data/scenarios.json',
  './assets/sprites_manifest.json',
  './assets/interiors/manifest.json',
  './assets/interiors/corner_musalla_emerald_wood.webp',
  './assets/interiors/corner_musalla_modern_teal.webp',
  './assets/interiors/corner_musalla_terracotta_crimson.webp',
  './assets/interiors/neighborhood_masjid_brick_emerald.webp',
  './assets/interiors/neighborhood_masjid_sage_teal.webp',
  './assets/interiors/neighborhood_masjid_terracotta_crimson.webp',
  './assets/interiors/grand_masjid_marble_emerald.webp',
  './assets/interiors/grand_masjid_marble_teal.webp',
  './assets/interiors/grand_masjid_terracotta_crimson.webp',
  './assets/sprites_hd/bd_biryani_hotel_strip.png',
  './assets/sprites_hd/bd_botgach_chattar_strip.png',
  './assets/sprites_hd/bd_kacha_bazar_strip.png',
  './assets/sprites_hd/bd_mudir_dokan_strip.png',
  './assets/sprites_hd/bd_pharmacy_corner_strip.png',
  './assets/sprites_hd/bd_pukur_ghat_strip.png',
  './assets/sprites_hd/bd_rickshaw_stand_strip.png',
  './assets/sprites_hd/bd_tailor_laundry_strip.png',
  './assets/sprites_hd/bd_tin_shed_house_strip.png',
  './assets/sprites_hd/bd_tong_stall_strip.png',
  './assets/sprites_hd/city_apartment_strip.png',
  './assets/sprites_hd/city_bookstore_shop_strip.png',
  './assets/sprites_hd/city_bus_stop_strip.png',
  './assets/sprites_hd/city_chattar_clock_strip.png',
  './assets/sprites_hd/city_community_center_strip.png',
  './assets/sprites_hd/city_dhaka_flat_strip.png',
  './assets/sprites_hd/city_duplex_villa_strip.png',
  './assets/sprites_hd/city_electric_substation_strip.png',
  './assets/sprites_hd/city_flower_garden_strip.png',
  './assets/sprites_hd/city_house_suburban_strip.png',
  './assets/sprites_hd/city_office_strip.png',
  './assets/sprites_hd/city_office_tall_strip.png',
  './assets/sprites_hd/city_old_town_bari_strip.png',
  './assets/sprites_hd/city_open_maath_strip.png',
  './assets/sprites_hd/city_park_strip.png',
  './assets/sprites_hd/city_parking_lot_strip.png',
  './assets/sprites_hd/city_plaza_fountain_strip.png',
  './assets/sprites_hd/city_police_thana_strip.png',
  './assets/sprites_hd/city_shop_strip.png',
  './assets/sprites_hd/city_shopping_arcade_strip.png',
  './assets/sprites_hd/city_student_mess_strip.png',
  './assets/sprites_hd/city_tenement_row_strip.png',
  './assets/sprites_hd/city_town_hall_strip.png',
  './assets/sprites_hd/city_tree_grove_strip.png',
  './assets/sprites_hd/city_university_hall_strip.png',
  './assets/sprites_hd/city_warehouse_godown_strip.png',
  './assets/sprites_hd/city_waste_depot_strip.png',
  './assets/sprites_hd/city_water_tower_strip.png',
  './assets/sprites_hd/construction_stage_strip.png',
  './assets/sprites_hd/dawah_stall_strip.png',
  './assets/sprites_hd/food_tent_strip.png',
  './assets/sprites_hd/grand_masjid_strip.png',
  './assets/sprites_hd/iftar_pavilion_strip.png',
  './assets/sprites_hd/inquiry_desk_strip.png',
  './assets/sprites_hd/library_annex_strip.png',
  './assets/sprites_hd/mahfil_stage_strip.png',
  './assets/sprites_hd/maktab_strip.png',
  './assets/sprites_hd/medical_outpost_strip.png',
  './assets/sprites_hd/musalla_strip.png',
  './assets/sprites_hd/nat_bamboo_grove_strip.png',
  './assets/sprites_hd/nat_beach_palm_strip.png',
  './assets/sprites_hd/nat_hill_green_strip.png',
  './assets/sprites_hd/nat_lighthouse_pier_strip.png',
  './assets/sprites_hd/nat_mangrove_cluster_strip.png',
  './assets/sprites_hd/nat_mountain_peak_strip.png',
  './assets/sprites_hd/nat_paddy_field_strip.png',
  './assets/sprites_hd/nat_river_ghat_boat_strip.png',
  './assets/sprites_hd/nat_rock_outcrop_strip.png',
  './assets/sprites_hd/nat_tea_garden_strip.png',
  './assets/sprites_hd/nat_waterfall_cliff_strip.png',
  './assets/sprites_hd/neighborhood_masjid_strip.png',
  './assets/sprites_hd/new_muslim_hub_strip.png',
  './assets/sprites_hd/print_room_strip.png',
  './assets/sprites_hd/relief_depot_strip.png',
  './assets/sprites_hd/support_office_strip.png',
  './assets/sprites_hd/vacant_lot_strip.png',
  './assets/sprites_hd/waqf_apartment_strip.png',
  './assets/sprites_hd/waqf_bakery_strip.png',
  './assets/sprites_hd/waqf_shop_strip.png',
  './assets/sprites_hd/water_station_strip.png',
  './assets/sprites_hd/workshop_hall_strip.png',
  './assets/sprites_retro/bd_biryani_hotel_strip.png',
  './assets/sprites_retro/bd_botgach_chattar_strip.png',
  './assets/sprites_retro/bd_kacha_bazar_strip.png',
  './assets/sprites_retro/bd_mudir_dokan_strip.png',
  './assets/sprites_retro/bd_pharmacy_corner_strip.png',
  './assets/sprites_retro/bd_pukur_ghat_strip.png',
  './assets/sprites_retro/bd_rickshaw_stand_strip.png',
  './assets/sprites_retro/bd_tailor_laundry_strip.png',
  './assets/sprites_retro/bd_tin_shed_house_strip.png',
  './assets/sprites_retro/bd_tong_stall_strip.png',
  './assets/sprites_retro/city_apartment_strip.png',
  './assets/sprites_retro/city_bookstore_shop_strip.png',
  './assets/sprites_retro/city_bus_stop_strip.png',
  './assets/sprites_retro/city_chattar_clock_strip.png',
  './assets/sprites_retro/city_community_center_strip.png',
  './assets/sprites_retro/city_dhaka_flat_strip.png',
  './assets/sprites_retro/city_duplex_villa_strip.png',
  './assets/sprites_retro/city_electric_substation_strip.png',
  './assets/sprites_retro/city_flower_garden_strip.png',
  './assets/sprites_retro/city_house_suburban_strip.png',
  './assets/sprites_retro/city_office_strip.png',
  './assets/sprites_retro/city_office_tall_strip.png',
  './assets/sprites_retro/city_old_town_bari_strip.png',
  './assets/sprites_retro/city_open_maath_strip.png',
  './assets/sprites_retro/city_park_strip.png',
  './assets/sprites_retro/city_parking_lot_strip.png',
  './assets/sprites_retro/city_plaza_fountain_strip.png',
  './assets/sprites_retro/city_police_thana_strip.png',
  './assets/sprites_retro/city_shop_strip.png',
  './assets/sprites_retro/city_shopping_arcade_strip.png',
  './assets/sprites_retro/city_student_mess_strip.png',
  './assets/sprites_retro/city_tenement_row_strip.png',
  './assets/sprites_retro/city_town_hall_strip.png',
  './assets/sprites_retro/city_tree_grove_strip.png',
  './assets/sprites_retro/city_university_hall_strip.png',
  './assets/sprites_retro/city_warehouse_godown_strip.png',
  './assets/sprites_retro/city_waste_depot_strip.png',
  './assets/sprites_retro/city_water_tower_strip.png',
  './assets/sprites_retro/construction_stage_strip.png',
  './assets/sprites_retro/dawah_stall_strip.png',
  './assets/sprites_retro/food_tent_strip.png',
  './assets/sprites_retro/grand_masjid_strip.png',
  './assets/sprites_retro/iftar_pavilion_strip.png',
  './assets/sprites_retro/inquiry_desk_strip.png',
  './assets/sprites_retro/library_annex_strip.png',
  './assets/sprites_retro/mahfil_stage_strip.png',
  './assets/sprites_retro/maktab_strip.png',
  './assets/sprites_retro/medical_outpost_strip.png',
  './assets/sprites_retro/musalla_strip.png',
  './assets/sprites_retro/nat_bamboo_grove_strip.png',
  './assets/sprites_retro/nat_beach_palm_strip.png',
  './assets/sprites_retro/nat_hill_green_strip.png',
  './assets/sprites_retro/nat_lighthouse_pier_strip.png',
  './assets/sprites_retro/nat_mangrove_cluster_strip.png',
  './assets/sprites_retro/nat_mountain_peak_strip.png',
  './assets/sprites_retro/nat_paddy_field_strip.png',
  './assets/sprites_retro/nat_river_ghat_boat_strip.png',
  './assets/sprites_retro/nat_rock_outcrop_strip.png',
  './assets/sprites_retro/nat_tea_garden_strip.png',
  './assets/sprites_retro/nat_waterfall_cliff_strip.png',
  './assets/sprites_retro/neighborhood_masjid_strip.png',
  './assets/sprites_retro/new_muslim_hub_strip.png',
  './assets/sprites_retro/print_room_strip.png',
  './assets/sprites_retro/relief_depot_strip.png',
  './assets/sprites_retro/support_office_strip.png',
  './assets/sprites_retro/vacant_lot_strip.png',
  './assets/sprites_retro/waqf_apartment_strip.png',
  './assets/sprites_retro/waqf_bakery_strip.png',
  './assets/sprites_retro/waqf_shop_strip.png',
  './assets/sprites_retro/water_station_strip.png',
  './assets/sprites_retro/workshop_hall_strip.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((staleKey) => caches.delete(staleKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('.apk') || url.pathname.includes('/downloads/')) return;

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            networkResponse.type === 'basic'
          ) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(() => {
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return undefined;
        });
    })
  );
});
