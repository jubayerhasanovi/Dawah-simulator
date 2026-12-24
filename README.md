# Dawah (`দাওয়াহ`) — `v2.6.0`

A 16-bit isometric **halal Islamic community, masjid, charity (*khidmah*), *waqf*, and *dawah* strategy simulation** built with a GPU-accelerated **PixiJS v8 WebGL** renderer and packaged for Android via **Capacitor** — completely offline, open source, and free.

> *Created strictly **Fi Sabilillah** (for the sake of Allah SWT) — non-commercial, zero advertisements, zero in-app purchases, and strictly anonymous.*

---

## Core Ethical Pillars

- **Zero *Tasweer*** — No humans, animals, birds, fish, insects, faces, eyes, silhouettes, or statues anywhere in sprites, SVG icons, or procedural canvas rendering. No graveyards/cemeteries anywhere.
- **Zero Music** — No music files, no `OscillatorNode`, and no pitched audio. Only optional real-time procedural Web Audio **non-musical physical Foley SFX** and an independent **Ambient Rain** toggle.
- **Zero *Riba* & Zero Ads** — Non-commercial *Fi Sabilillah* ethos. Emergency and voluntary financing uses strictly **0%-interest *Qard al-Hasan*** (exact principal repayment, zero markup, zero late fees).
- **Complete Anonymity** — Maintained under **"Dawah Contributors"** with no personal names, emails, or trackers.

---

## Features (`v2.6.0`)

- **PixiJS v8 WebGL GPU Engine (100% Offline):** Bundled locally in `www/vendor/pixi.min.js` with zero external CDN calls, nearest-neighbor pixel filtering, validated decoded `ImageSource` / `CanvasSource` uploads, `8×8` batched static terrain chunk containers, 4-corner isometric viewport frustum culling, cached topological depth sorting, smooth keyframed Day-to-Night sprite crossfade (zero ghosting), pooled additive night amber streetlamp/window glows, subtle procedural foliage sway, inland water glints, elastic placement bounce, and world-space pixel weather — all strictly frozen at `0×` pause.
- **71 Dual-Resolution Pixel-Art Sprites:** Instant live toggle between **HD (`2×`, `128×64` base)** and **Retro (`1×`, `64×32` base)** (`59` × 4-frame `[construction, day, night, busy]` + `12` × 2-frame `[day, night]` nature & landmark strips, seated flush into terrain diamonds).
- **Coastal `sea` Terrain & Living Roads:** Static muted coastal slate-teal water palette matched to coastal sprites (Day & Night) with soft shoreline wet-sand/seafoam blending, flush 2:1 isometric ocean & canal border cross-sections, road-over-canal/sea auto-bridges, curb-offset streetlamps, and 4-way intersection traffic lights that strictly freeze on pause.
- **Full Bilingual Parity (`EN` / `$` & `বাংলা` / `৳`):** Complete English (`Dawah`) and Bangla (`দাওয়াহ`) localization with South Asian *lakh*/*crore* grouping and Bangla digits.
- **Campaign, Tutorial & Sandbox:** Interactive 6-step **Scenario 0 Tutorial** with pulsing target highlights and dynamic arrow tracking, sequential **Scenarios 1–13** balanced campaign progression (including regional highland, shoreline, and mangrove delta biomes) culminating in **Scenario 13: Beacon of Bengal (`বাংলার আলোকবর্তিকা`)**, and unlockable **Endless Khidmah** (`40×40` sandbox unlocked upon completing Scenario 13) with `[⏸ | 1× | 2× | 4×]` speed control, scaled 1–10 day construction, **Popularity** (`জনপ্রিয়তা`), **Trust** (`আস্থা`), **100% Ikhlas** discount unlock, and **Dual Muslim** coupled simulation math.
- **4-Tab Custom Scenario Builder:** Paint terrains (including **Sea** with auto-bridges) and high-contrast **District Zone Brushes** with inline color swatches matched to map tints, stamp all **71 sprites** (with **Nature & Coast** filter tab), configure starting stats, victory goals, and declarative zero-`eval` `WHEN → THEN` logic rules, and share via lossless `.dawah.json` files or `DAWAH1:` Share Codes.
- **Tactile Rounded Corner-HUD, Building Info Modal & Haptics:** Four column-aligned floating corner clusters sized comfortably even on compact landscape phones, `ⓘ` Build card & tap-to-inspect **Building Info Modal** with Guided **Role & Strategy** callouts, optional tactile **Haptics**, a circular icon-only `52×52` bottom-right **Build** (`🔨`) button, dirty-checked HUD DOM updates, and a zero-scroll 2-column landscape Main Menu.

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
