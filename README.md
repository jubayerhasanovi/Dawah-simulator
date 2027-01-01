# Dawah (`দাওয়াহ`) — `v2.7.0`

A 16-bit isometric **halal Islamic community, masjid, charity (*khidmah*), *waqf*, and *dawah* strategy simulation** built with a GPU-accelerated **PixiJS v8 WebGL** renderer and packaged for Android via **Capacitor** — completely offline, open source, and free.

> *Created strictly **Fi Sabilillah** (for the sake of Allah SWT) — non-commercial, zero advertisements, zero in-app purchases, and strictly anonymous.*

---

## Core Ethical Pillars

- **Zero *Tasweer*** — No humans, animals, birds, fish, insects, faces, eyes, silhouettes, or statues anywhere in sprites, SVG icons, or procedural canvas rendering. No graveyards/cemeteries anywhere.
- **Zero Music** — No music files, no `OscillatorNode`, and no pitched audio. Only optional real-time procedural Web Audio **non-musical physical Foley SFX** and an independent **Ambient Rain** toggle.
- **Zero *Riba* & Zero Ads** — Non-commercial *Fi Sabilillah* ethos. Emergency and voluntary financing uses strictly **0%-interest *Qard al-Hasan*** (exact principal repayment, zero markup, zero late fees).
- **Complete Anonymity** — Maintained under **"Dawah Contributors"** with no personal names, emails, or trackers.

---

## Features (`v2.7.0`)

- **Ring-Fenced Dual Economy (`Waqf Treasury` + `Amanah Pool`), Monthly Staff *Hadiya* & Leased *Musallas*:** Manage unrestricted **Waqf Treasury** alongside a strictly ring-fenced **Amanah Pool** fed by daily voluntary congregation *Sadaqah* (with Friday *Jumu'ah* and *Ramadan* surges). Support masjid staff with **Modest** or **Generous Monthly *Hadiya*** (with a 6-day grace period), lease low-upfront **Corner Musallas** that vacate cleanly into reusable **Empty Rent Lots**, or endow permanent **Neighborhood** and **Grand Jame Masjids**.
- **3-Way Building Upgrades, *Sadaqah* Drives & Lazy-Loaded Masjid Interiors:** Fund masjid and *khidmah* upgrades via **100% Waqf**, **50/50 Split**, or **Post-Salah Community *Sadaqah* Drives** (with *Donation Fatigue* etiquette). Inspect placed prayer spaces to view crisp, zero-VRAM lazy-loaded WebP **Masjid Interiors** (9 variants across 3 tiers) with live upgrade badges and custom masjid naming.
- **Neighborhood Walking Reach, Soft Road Access & Two-Level *Eid* Celebrations:** Visualize *fiqh*-accurate **Neighborhood Walking Reach** (`হাঁটার নাগাল`) and soft road-access efficiency, and celebrate both **Standard *Eid*** and **80%+ Mahalla-Wide *Eid*** (*Eid al-Fitr* & *Eid al-Adha*) with warm lantern glows, golden light motes, *Sadaqah* blessings, and instant *Donation Fatigue* relief.
- **In-Game "How to Play & Field Guide" Hub + 2 Interactive Tutorials:** Dedicated bilingual documentation reader covering all 6 core mechanics chapters plus **Tutorial 1: Core Basics** (`Scenario 0`) and **Tutorial 2: Stewardship & Growth** (`Scenario 0.5`).
- **2D ASCII Overhauled Campaign Maps, Seamless Tea Gardens, Hard Mode & 18 *Khidmah* Milestones:** All 13 campaign scenarios (`s1`–`s13`, culminating in **Scenario 13: Beacon of Bengal / `বাংলার আলোকবর্তিকা`**) and **Endless Khidmah** (`40×40`) built from verified 2D ASCII layouts with realistic biome adjacency, seamless blended tea terraces, roadside Empty Rent Lots, subtle zoom-compensated PC hover hairlines, locked **Hard Mode Gold Seals**, and **18 *Khidmah* Milestones**.
- **PixiJS v8 WebGL GPU Engine & Budget Android Smoothness (100% Offline):** Bundled locally in `www/vendor/pixi.min.js` with `Low / Balanced / High` **Graphics Quality** DPR caps (`1.0 / 1.35 / 2.0`), fixed object-pooled weather & *Eid* particles, continuous seconds-based construction timers, instant in-place rotation previews, live-clearing Community Pulse alerts, `71` dual-resolution (**HD `2×`** & **Retro `1×`**) pixel-art sprite strips, **4-Tab Custom Scenario Builder** (`.dawah.json` & `DAWAH1:` Share Codes), and full **English (`$`) & Bangla (`৳`)** parity.

---

## Documentation, Privacy & Licensing (Google Play & F-Droid Ready)

- **Privacy Policy:** [`PRIVACY.md`](./PRIVACY.md) — 100% offline, zero data collection, zero analytics, zero ads.
- **Store Metadata:** [`STORE_LISTING.md`](./STORE_LISTING.md) & [`fastlane/metadata/android/`](./fastlane/metadata/android/) (`en-US` & `bn-BD`).
- **Source Code License:** GNU General Public License v3.0 (**`GPL-3.0`**) — see [`LICENSE`](./LICENSE).
- **Sprites, Data & Bilingual Text:** Creative Commons Attribution-ShareAlike 4.0 International (**`CC BY-SA 4.0`**) — see [`LICENSE-ASSETS.md`](./LICENSE-ASSETS.md).
- **Third-Party Runtime Libraries:**
  - **PixiJS v8** (`www/vendor/pixi.min.js`) — MIT License
  - **Capacitor** (`@capacitor/*`) — MIT License

---

## Run Locally (Web / PWA on Port `4000`)

```bash
npm install
npm run audit:game
npm run serve
```

Then open `http://localhost:4000/` in a browser (landscape orientation recommended).

---

## Build Android APK / AAB (Capacitor)

Requires **Node.js 20+**, **JDK 21**, and the **Android SDK** (`ANDROID_HOME` set, or `android/local.properties` pointing to your SDK directory).

```bash
export npm_config_cache=/tmp/npm-cache
export GRADLE_USER_HOME=/tmp/gradle-home
npm install
npx cap sync android
cd android
chmod +x ./gradlew
./gradlew assembleDebug --no-daemon
```
