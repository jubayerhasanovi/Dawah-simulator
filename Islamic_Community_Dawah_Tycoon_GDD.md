# Islamic Community & Dawah Tycoon — Master Game Design Document (GDD v2.1 — Final)

## 1. Vision, Philosophy & Core Purpose

### 1.1 High-Level Concept
**Islamic Community & Dawah Tycoon** is a **mobile-first (Android primary, PC secondary)** 2D isometric, 16-bit retro pixel-art strategy and community simulation game set inside **pre-built cities** that combine open buildable land, designated rental/Waqf plots, and leasable existing city storefronts.

The player's mission is to establish *musallas* and masjids, run welfare and charity services, organize timed *mahfils* and community gatherings, nurture both **Old Muslims (Practicing Local Muslims)** and **New Muslims (Reverts)**, and invest in self-sustaining **Waqf** endowments—ultimately meeting each scenario's **Popularity (Goodwill XP)**, **Sincerity (*Ikhlas*)**, **Community Trust**, and **Muslim Community** targets.

### 1.2 Spiritual & Ethical Foundation (*Niyyah* & *Taqwa* in Design)
* **Sincerity (*Ikhlas*) Over Showmanship (*Riya*):** Building expensive showcase projects before addressing basic neighborhood needs—or running loud gatherings next to quiet homes—hurts Community Trust and lowers *Ikhlas*. Sincere, consistent service softens hearts far faster than spectacle.
* **Service Before Speeches:** Struggling or skeptical districts respond first to tangible compassion (food distribution, clean water, medical aid, winter/rain relief) before formal *dawah* stalls or lectures.
* **Financial Sustainability (*Waqf* & Halal Finance):** Long-term community work relies on income-generating *Waqf* assets (shops, apartments, bakeries). If funds run out, the game uses strictly **100% Halal *Qard al-Hasan* (interest-free benevolent loans)** from the Islami Bank—zero *riba*, zero markup, and zero late-payment penalty fees.
* **Non-Negotiable Boundaries:**
  * **Zero *Tasweer*:** Strictly zero humans, faces, eyes, silhouettes, animals, birds, insects, or living beings anywhere—not on the map, not in procedural tiles, not in UI icons, and not in Android/PWA launcher icons.
  * **Zero Audio (Current Build):** Completely silent for now—zero background music, melodies, or sound effects (and no audio/mute clutter in the UI).
  * **Zero *Riba*, Ads, Gambling, or Loot Boxes:** Clean, ethical, offline-capable build.
  * **Strict 26-Sprite Catalog:** Use only the 26 pre-processed sprite strips in `Pixelated_Sprites_Strips.zip` (20 player structures + 6 city/lot/construction strips). Do not invent extra building types outside these 26 keys.

---

## 2. Bilingual Support & Currency System (`English / $` & `বাংলা / ৳`)

The entire interface, calendar, building catalog, scenarios, menus, and advisor logs switch live between two complete languages without reloading:
1. **English (`en` — Default):** All UI text and numerals in English; currency displayed in **US Dollars (`$`)** at `1` base unit = `$1` (e.g., `$9,000`).
2. **Bangla (`bn` — বাংলা):** All UI text in natural Bangla with Bangla numerals (`০১২৩৪৫৬৭৮৯`); currency displayed in **Bangladeshi Taka (`৳`)** at `1` base unit = `৳100` using South Asian comma grouping (e.g., internal `9000` displays as `৳৯,০০,০০০`, `6250` as `৳৬,২৫,০০০`, `25000` as `৳২৫,০০,০০০`).

---

## 3. Core Metrics, Popularity (XP) & 100% *Ikhlas* Unlock

| Metric / Resource | Role in Gameplay | Rules & Exact Mechanics |
| :--- | :--- | :--- |
| **1. Popularity (Goodwill XP)** | Unlocks higher-tier buildings and satisfies scenario victory goals. | **NEVER spent or deducted by purchases.** Acts purely as cumulative community goodwill XP earned from service, masjids, charity, and well-run events (clamped `>= 0`). |
| **2. Funds (`$` / `৳`)** | Spendable treasury for construction, daily upkeep/rent, event hosting, upgrades, and *Qard al-Hasan* principal repayment. | Earned from starting capital, community *Sadaqah* donations (scaled by Trust & *Ikhlas*), and net daily **Waqf** income. |
| **3. Sincerity / *Ikhlas* (`0%–100%`)** | Measures priority alignment; acts as a `0.5×` to `1.5×` multiplier on *Sadaqah* and Dawah heart-softening. | Rises by serving needy/skeptical districts first and reinvesting in Waqf; drops (*Riya*) from premature showcase builds or disruptive noise. **Hitting `100% Ikhlas` permanently unlocks the Grand Jame Masjid (`grand_masjid`) for that scenario at 75% off (`$6,250` / `৳৬,২৫,০০০`)**; otherwise it remains buildable once unlocked at full cost (`$25,000` / `৳২৫,০০,০০০`). |
| **4. Community Trust (`0%–100%`)** | Neighborhood confidence and openness (tracked citywide and per district). | District Trust must be `>= 25%` before `dawah_stall` or `mahfil_stage` succeeds without resistance. Charity & welfare buildings work at any Trust level. |
| **5. Old Muslims (স্থানীয় মুসলিম)** | Separate HUD counter tracking practicing local Muslims. | Grows with accessible Masjid/Musalla, Maktab, Iftar Pavilion, and Workshop capacity; stagnates if prayer spaces are overcrowded or paused. |
| **6. New Muslims (নওমুসলিম)** | Separate HUD counter tracking new reverts. | **Coupled Difficulty Curve:** Driven strictly by Dawah-capable structures from the 26 sprites (`dawah_stall`, `inquiry_desk`, `new_muslim_hub`, `library_annex` synergy, boosted citywide by `print_room`). Low `Old Muslims` slows `New Muslims` conversion (`0.25×`–`1.35×` community example factor); growing `New Muslims` inspires `Old Muslims` revival and *Sadaqah*, but requires `new_muslim_hub` and Masjid capacity once `New Muslims > 10` to avoid stalling. |

### Halal Islami Bank Financing (*Qard al-Hasan* / কর্জে হাসানা) & Failure Conditions
* **Strict Zero-*Riba* Loan Terms:** `totalRepayment === principalBorrowed` — **0% interest, 0% profit markup, and 0 late fees**.
* **Trigger & Access:**
  1. *Automatic Rescue:* If daily upkeep pushes `Funds < 0` and no active loan is outstanding, pause the simulation and open the **Islami Bank Emergency *Qard al-Hasan* Modal** offering an interest-free rescue facility (`$3,000–$8,000` / `৳৩,০০,০০০–৳৮,০০,০০০` depending on scenario).
  2. *Voluntary Desk:* Accessible anytime from the HUD when no active loan is open.
* **Repayment & Insolvency Failure:** Fixed **10 in-game day** maturity term (`maturityDays = 10`). Players can repay early (`Pay 1 Installment` or `Repay Full Balance`) or let automatic daily principal installments (`principal / 10`, zero extra fee) deduct when Funds allow. Missing a daily installment never adds penalty fees, but if unpaid principal remains when Day 10 expires (or `Funds < 0` again while already in an active loan default), the scenario ends in **Financial Insolvency (Scenario Failed)**. Collapsing Community Trust to `0%` also causes scenario failure.

---

## 4. Pre-Built City Districts & 3-Mode Land/Rent/Lease Placement

Each city contains up to 5 district types (**Commercial Hub**, **Low-Income Residential**, **University Quarter**, **Quiet Suburbs**, **High-Skepticism District**) and supports **three flexible placement modes**:

1. **Open Buildable Land (`empty_land` — TheoTown / Cities Style):**
   * Place regular masjid, charity, dawah, or temporary event structures freely on any contiguous `1×1`, `2×2`, or `3×3` block of `empty_land`.
2. **Designated "For Rent / Waqf" Plots (`vacant_lot`):**
   * Maps place `vacant_lot` tiles individually (`1×1`) and in `2×2` (4 side-by-side) and `3×3` (9 side-by-side) clusters.
   * Players have complete freedom on clusters: on a `3×3` cluster of nine `vacant_lot` tiles, place **one `3×3` building**, OR **one `2×2` + five `1×1` buildings**, OR **nine separate `1×1` buildings**.
   * **Waqf Economic Assets** (`waqf_shop`, `waqf_apartment`, `waqf_bakery`) require `vacant_lot` plots (or leasable storefronts for `1×1` Waqf shops/bakeries); all non-Waqf structures may also rent `vacant_lot` plots.
3. **Leasable Existing City Storefronts (`city_shop` / `city_office` with `leasable: true`):**
   * Any `1×1` indoor-compatible building (`musalla`, `maktab`, `library_annex`, `medical_outpost`, `support_office`, `dawah_stall`, `inquiry_desk`, `print_room`, `waqf_shop`, `waqf_bakery`) can lease and convert a marked existing city building. Ending the lease restores the exact original `city_shop` or `city_office` tile.

### Placement Preview, Rotation & Upgrades
* **Two-Step Touch-Safe Confirmation:** Tapping/clicking a valid location shows a translucent sprite ghost (auto-oriented toward the nearest adjacent road), green Coverage Radius ring, orange Noise Radius ring (if any), cost breakdown, and floating **Rotate (`↻`)**, **Confirm (`✓`)**, and **Cancel (`✕`)** buttons.
* **Rotation (`facing: 'sw' | 'se'`):** Horizontal mirror (`ctx.scale(-1, 1)`) toggleable during placement and inside the building inspection sheet; saved with the building state.
* **Upgrades:** Every player building includes **2 purchasable functional upgrades** inside its inspection sheet (stat/upkeep/synergy improvements, **no sprite change**).
* **Pause / End Lease:** Players can pause operations on any building (halving upkeep and halting output during cash crunches) or end lease / demolish with confirmation.

---

## 5. Complete 26-Sprite Asset Manifest & Procedural Terrain

All 26 building/city visuals come from `Pixelated_Sprites_Strips.zip` extracted into `www/assets/sprites/` alongside `sprites_manifest.json`. Every strip is a **4-frame horizontal transparent PNG** (`[0: construction, 1: day, 2: night, 3: busy]`), quantized to a cohesive 32-color 16-bit retro palette and anchored `"bottom-center"`:

| Footprint | Frame Size | Strip Size | Sprite Keys (`<key>_strip.png`) |
| :--- | :--- | :--- | :--- |
| **1×1** (19 strips) | `64×96` | `256×96` | `musalla`, `maktab`, `library_annex`, `food_tent`, `medical_outpost`, `water_station`, `relief_depot`, `support_office`, `dawah_stall`, `inquiry_desk`, `print_room`, `waqf_shop`, `waqf_bakery`, `vacant_lot`, `construction_stage`, `city_apartment`, `city_office`, `city_shop`, `city_park` |
| **2×2** (6 strips) | `128×176` | `512×176` | `neighborhood_masjid`, `new_muslim_hub`, `mahfil_stage`, `iftar_pavilion`, `workshop_hall`, `waqf_apartment` |
| **3×3** (1 strip) | `192×256` | `768×256` | `grand_masjid` |

* **Structure Roles & Key Synergies:**
  * **Prayer & Learning (5):** `musalla`, `neighborhood_masjid`, `grand_masjid` (flagship), `maktab`, `library_annex`.
  * **Charity & Welfare (5):** `food_tent`, `medical_outpost`, `water_station`, `relief_depot`, `support_office` (strong *Ikhlas* boost).
  * **Dawah & Outreach (4):** `dawah_stall` (needs `>=25%` district Trust), `inquiry_desk`, `new_muslim_hub`, `print_room` (citywide `-25%` Dawah upkeep & `+35%` Dawah effectiveness).
  * **Temporary Timed Events (3):** `mahfil_stage` (`2/4/7` days + speaker volume `low/balanced/loud`), `iftar_pavilion` (`2/4/7` days, Ramadan surge), `workshop_hall` (`3/5/7` days). Players choose duration in the pre-build modal; after 1-day setup + active duration, the event automatically packs down and restores all occupied tiles to their original `empty_land` or `vacant_lot` state.
  * **Waqf Economic Assets (3):** `waqf_shop`, `waqf_apartment`, `waqf_bakery` (`-40%` supply upkeep for nearby `food_tent` and `iftar_pavilion`).
  * **City & Lot Strips (6):** `vacant_lot`, `construction_stage` (generic fallback/site-clearing reference; each player building uses its own dedicated Frame 0 during construction), `city_apartment`, `city_office`, `city_shop`, `city_park`.
* **Procedural 16-Bit Terrain & Roads:** Base `64×32` isometric diamonds for `empty_land` (dithered grass/earth), paved sidewalks/plazas, auto-connecting asphalt roads (straight, corners, T-junctions, 4-way intersections with curbs/crosswalks), and 2-frame shimmering water canals are generated procedurally onto offscreen pixel canvases to match the 26-strip palette with zero external licensing overhead.

---

## 6. Calendar Clock, 4-Frame Cycle & Seasonal Events

* **Simulation Speeds:**
  * **`0×` (Paused):** Clock stopped; panning, zooming, inspection, and planning remain active.
  * **`1×` (Normal):** **Morning = exact `60.0` real seconds (1 minute)** + **Night = exact `60.0` real seconds (1 minute)** (`120s` per full in-game day).
  * **`2×` (Double):** `30.0s` Morning + `30.0s` Night (`60s` per day).
  * **`3×` (Triple):** `20.0s` Morning + `20.0s` Night (`40s` per day).
* **Simplified 12-Month Islamic Calendar:** 12 Months (`Muharram` to `Dhul Hijjah` / `মহররম` to `জিলহজ্জ`), `7` Days per month (`Day 1: Saturday` .. `Day 6: Thursday`, `Day 7: Jumu'ah / Friday`). `Month 9` is the full 7-day month of **Ramadan**.
* **Exact 4-Frame Switching Rule:**
  1. **Construction (`Frame 0`):** Every newly placed player structure displays Frame 0 for **exactly `1.0` full in-game day**.
  2. **Jumu'ah & Ramadan (`Frame 3 — Busy`):** Every **Jumu'ah (Day 7)** AND all 7 days of **Ramadan (Month 9)** display **Frame 3 (`busy`)** on **both** completed player buildings AND pre-built city buildings (`city_apartment`, `city_office`, `city_shop`, `city_park`). During the Night phase of Jumu'ah/Ramadan, a subtle evening ambient ground tint preserves day/night readability while keeping Frame 3 active.
  3. **Standard Morning / Night (`Frame 1` / `Frame 2`):** On all other days, completed player buildings, city buildings, and `vacant_lot` tiles show **Frame 1 (`day`)** in Morning and **Frame 2 (`night`)** at Night.
* **Dynamic Seasonal & City Events:**
  * **Ramadan (Month 9):** `1.75×` *Sadaqah* donations; `2.0×` Popularity & Old-Muslim growth on `iftar_pavilion` and Masjids.
  * **Monsoon Rain / Winter Cold Snap (2–3 days):** `2.5×` Popularity & Trust on `relief_depot` and `food_tent`.
  * **Summer Heatwave (2–3 days):** `2.5×` Popularity & Trust on `water_station` and `medical_outpost`.
  * **University Exam Week (3 days):** `2.2×` curiosity & Popularity on `library_annex` and `inquiry_desk` near University districts.

---

## 7. Campaign Scenarios, Difficulty Modes & Endless Sandbox

1. **Scenario 1 — *The Quiet Corner* / শান্ত জনপদ (`20×20` Tutorial):**
   * *Start:* Funds `$9,000` (`৳৯,০০,০০০`), Trust `28%`, Ikhlas `75%`, Old Muslims `45`, New Muslims `2`.
   * *Unlocks:* Starts with **6 core starter buildings** (`musalla`, `water_station`, `food_tent`, `dawah_stall`, `waqf_shop`, `maktab`); progressively unlocks more at Popularity milestones (`300`, `700`, `1200`, `1800`).
   * *Victory:* Popularity `>= 2,500`, Ikhlas `>= 75%`, Trust `>= 40%`, Old Muslims `>= 140`, New Muslims `>= 12`, `1 Neighborhood Masjid` + `1 Waqf Shop`, no loan default.
2. **Scenario 2 — *Concrete & Commuters* / কংক্রিট ও কর্মব্যস্ত নগরী (`22×22` Metropolis):**
   * *Start:* Funds `$14,000`, Trust `30%`, Ikhlas `70%`, Old Muslims `80`, New Muslims `5`; **11 buildings unlocked** initially. Heavy focus on leasable city storefronts.
   * *Victory:* Popularity `>= 12,000`, Ikhlas `>= 75%`, Trust `>= 50%`, Old Muslims `>= 320`, New Muslims `>= 35`, `4 Corner Musallas` + `1 Library Annex`.
3. **Scenario 3 — *Softening Hearts* / হৃদয় জয়ের গল্প (`24×24` Skeptical District):**
   * *Start:* Funds `$15,000`, Trust `8%`, Ikhlas `80%`, Old Muslims `20`, New Muslims `0`; **14 buildings unlocked** initially.
   * *Victory:* Popularity `>= 15,000`, Ikhlas `>= 80%`, Trust `>= 55%`, Old Muslims `>= 260`, New Muslims `>= 50`, `1 New Muslim Support Hub` + `1 Grand Jame Masjid`.
4. **Scenario 4 — *City of Endowments* / ওয়াকফ নগরী (`28×28` Multi-District Challenge):**
   * *Start:* Funds `$22,000`, Trust `25%`, Ikhlas `75%`, Old Muslims `110`, New Muslims `8`; **17 buildings unlocked** initially. Features all 5 districts + canal crossing + `3×3` and `2×2` Waqf clusters.
   * *Victory:* Popularity `>= 50,000`, Ikhlas `>= 85%`, Trust `>= 70%`, Old Muslims `>= 750`, New Muslims `>= 120`, and **100% Waqf Self-Sufficiency** (`dailyWaqfIncome >= totalDailyUpkeep` across `>= 6` active facilities).
5. **Endless Sandbox Mode (*Endless Medina of Service* / অন্তহীন খিদমত — `28×28`):**
   * Unlocks automatically once all 4 Campaign Scenarios are completed (with a `"Developer Test: Unlock All Scenarios & Endless"` toggle in Settings for testing). Winning any scenario also offers **"Keep Playing (Endless)"**.

### Difficulty Modes & Menus / Controls
* **Difficulty Modes:**
  * **`Guided Mode`:** Shows the expandable Community Pulse advisor log and tactical placement warnings (e.g., low district Trust `< 25%` or loud speakers overlapping Quiet Suburbs).
  * **`Classic Mode`:** Zero advisor hints, zero Community Pulse tips, and zero pre-placement warnings.
* **Selectable Control Modes (Live Toggle in Settings):**
  * **`Auto` (Default):** Simultaneous touch + mouse support.
  * **`Touch Controls Only`:** 1-finger pan, 2-finger stepped pinch zoom, tap selection, plus a thumb-friendly floating Touch Helper cluster (`Zoom +`, `Zoom -`, `Center Camera`).
  * **`Mouse Controls Only`:** Drag pan, wheel zoom at cursor, hover tile highlight, left-click selection.
* **Standard Menu & Settings UI:** Main Menu (`EN/$ | বাংলা/৳` pill, Continue, Campaign Scenarios, Endless Sandbox, Principles/How-to-Play Guide, Settings), Pause/Settings Modal (Language, Control Mode, Difficulty, Grid Lines toggle, District/Rent/Lease Overlay toggle, Manual Save, Restart Scenario, Dev Unlock toggle, Reset All Save Data, Quit to Main Menu), and Islami Bank (*Qard al-Hasan*) Modal.

---

## 8. Technical Architecture & Deployment (Cloud Shell + Capacitor APK)

* **Stack:** Pure Vanilla HTML5 Canvas, CSS3, and modular ES6 JavaScript inside `www/` with strict nearest-neighbor rendering (`ctx.imageSmoothingEnabled = false`, CSS `image-rendering: pixelated`), painter's-algorithm depth sorting for mixed `1×1`/`2×2`/`3×3` tiles, and `localStorage` auto-saving every Morning/Night transition.
* **Offline PWA:** Includes `www/manifest.json`, `www/sw.js`, and tasweer-free pixel-art emerald dome icons (`192×192`, `512×512`).
* **Cloud Shell HTTP + Android APK Pipeline:**
  * Served online over Cloud Shell HTTP (`port 8080`) for instant HTML5 Web Preview play.
  * Packaged via **Capacitor (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`)** with all heavy SDK/JDK/Gradle caches routed to `/tmp/` (`ANDROID_HOME=/tmp/android-sdk`, `GRADLE_USER_HOME=/tmp/gradle-home`, `npm_config_cache=/tmp/npm-cache`) to protect Cloud Shell's 5 GB `$HOME` quota, outputting a downloadable `www/downloads/islamic-dawah-tycoon.apk` plus a `.github/workflows/build-android-apk.yml` CI workflow.
