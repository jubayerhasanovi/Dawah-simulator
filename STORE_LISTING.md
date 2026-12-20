# Store Listing & Submission Metadata — Dawah (`v2.5.0`)

Ready-to-upload store listing reference for **Google Play Console** and **F-Droid** (`fastlane/metadata/android/`).

> *Strictly non-commercial (**Fi Sabilillah**), open-source, 100% offline, and maintained anonymously under **Dawah Contributors**.*

---

## 1. Core App Identity

| Field | Value |
| --- | --- |
| **App Title (English `en-US`)** | `Dawah` |
| **App Title (Bangla `bn-BD`)** | `দাওয়াহ` |
| **Application ID / Package Name** | `com.islamicdawah.tycoon` |
| **Version** | `2.5.0` (`versionCode: 250`) |
| **Category** | Games → Strategy / Simulation |
| **Orientation** | Landscape (`sensorLandscape`) |
| **Price / Monetization** | Free • Zero Ads • Zero In-App Purchases |
| **Offline Capability** | 100% Offline (zero network calls) |
| **Source Code License** | `GPL-3.0-only` / `GPL-3.0-or-later` ([`LICENSE`](./LICENSE)) |
| **Creative Assets License** | `CC-BY-SA-4.0` ([`LICENSE-ASSETS.md`](./LICENSE-ASSETS.md)) |
| **Privacy Policy** | [`PRIVACY.md`](./PRIVACY.md) |
| **Support / Issue Tracker** | [Dawah-simulator GitHub Issue Tracker](../../issues) |

---

## 2. Fastlane Metadata Layout (Google Play & F-Droid)

All machine-readable store texts are structured in [`fastlane/metadata/android/`](./fastlane/metadata/android/):

- **English (`en-US`):**
  - [`fastlane/metadata/android/en-US/title.txt`](./fastlane/metadata/android/en-US/title.txt) (<= 30 chars)
  - [`fastlane/metadata/android/en-US/short_description.txt`](./fastlane/metadata/android/en-US/short_description.txt) (<= 80 chars)
  - [`fastlane/metadata/android/en-US/full_description.txt`](./fastlane/metadata/android/en-US/full_description.txt) (<= 4000 chars)
  - [`fastlane/metadata/android/en-US/changelogs/250.txt`](./fastlane/metadata/android/en-US/changelogs/250.txt) & [`default.txt`](./fastlane/metadata/android/en-US/changelogs/default.txt) (<= 500 chars)
  - [`fastlane/metadata/android/en-US/images/icon.png`](./fastlane/metadata/android/en-US/images/icon.png) (`512×512` RGB)
- **Bangla (`bn-BD`):**
  - [`fastlane/metadata/android/bn-BD/title.txt`](./fastlane/metadata/android/bn-BD/title.txt) (<= 30 chars)
  - [`fastlane/metadata/android/bn-BD/short_description.txt`](./fastlane/metadata/android/bn-BD/short_description.txt) (<= 80 chars)
  - [`fastlane/metadata/android/bn-BD/full_description.txt`](./fastlane/metadata/android/bn-BD/full_description.txt) (<= 4000 chars)
  - [`fastlane/metadata/android/bn-BD/changelogs/250.txt`](./fastlane/metadata/android/bn-BD/changelogs/250.txt) & [`default.txt`](./fastlane/metadata/android/bn-BD/changelogs/default.txt) (<= 500 chars)
  - [`fastlane/metadata/android/bn-BD/images/icon.png`](./fastlane/metadata/android/bn-BD/images/icon.png) (`512×512` RGB)

---

## 3. Google Play Data Safety & Content Rating Declarations

- **Data Collection & Sharing:** **No** — Does the app collect or share any of the required user data types? **No.**
- **Ads Declaration:** **No** — This app does **not** contain ads.
- **In-App Purchases:** **No** — Completely free and non-commercial.
- **Account Creation:** **None** — Zero login or account system.
- **Target Content Rating (IARC):** **Everyone / PEGI 3 / USK 0** — Pure peaceful community service, architecture, endowment management, and disaster relief; zero violence, zero gambling, zero profanity, zero chat, zero music, and zero depictions of living beings (*tasweer*).

---

## 4. F-Droid Anti-Feature Check

- **Zero Proprietary Libraries:** Built purely with MIT-licensed **PixiJS v8** and **Capacitor** (`@capacitor/core`, `@capacitor/android`, `@capacitor/filesystem`, `@capacitor/share`) — `google-services.json` is absent and unused.
- **Zero Tracking / Zero Non-Free Network Services:** 100% self-contained assets in `www/`, zero external CDN links, zero telemetry.
