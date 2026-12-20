# Privacy Policy — Dawah (`দাওয়াহ`)

**Effective Date:** December 20, 2026  
**Application Name:** Dawah (`দাওয়াহ`)  
**Package Identifier:** `com.islamicdawah.tycoon`  
**Maintainer:** Dawah Contributors (*Fi Sabilillah* — Non-Commercial Open-Source Project)

---

## 1. Overview

**Dawah** is a free, open-source, non-commercial city-building strategy simulation created *Fi Sabilillah* (for community benefit). The application is designed from the ground up to operate **100% offline** and respect user privacy completely.

**Summary:** We collect **zero** personal data, **zero** sensitive data, **zero** device identifiers, and **zero** usage analytics.

---

## 2. Information Collection and Use

**Dawah does NOT collect, transmit, store on external servers, or share any personal or non-personal user information.**

Specifically, the application:
- Requires **no** account registration, sign-in, email address, phone number, or profile.
- Contains **no** analytics, telemetry, crash-reporting, or tracking SDKs.
- Contains **no** advertising networks, ad identifiers, in-app purchases, or monetization SDKs.
- Makes **no** background network requests or calls to external servers or CDNs.

---

## 3. Local Device Storage Only

All gameplay data — including saved cities, campaign progression, language and graphics preferences, and custom scenarios created in the Scenario Builder — is stored **exclusively on your own device** using local browser/WebView storage (`localStorage` and offline PWA cache).

- This local data never leaves your device automatically.
- You can erase all saved game data and custom scenarios at any time from inside the app via **Settings → Data & Progression → Reset All Save Data**, or by clearing the application's storage/uninstalling the app on your device.

---

## 4. User-Initiated Scenario Import & Export (`.dawah.json` / Share Codes)

Dawah includes an offline Custom Scenario Builder that lets players optionally export or import custom city maps:
- **Exporting / Sharing:** Only when you explicitly tap **Download `.dawah.json`**, **Share File**, or **Copy Share Code**, the app generates a scenario text file (`.dawah.json`) in your device's local Documents/Cache folder or copies a `DAWAH1:` scenario code to your clipboard/system share sheet so you can save or share it using apps of your choice.
- **Importing:** Only when you explicitly choose a `.dawah.json` file from your device picker or paste a `DAWAH1:` share code, the app reads that scenario file locally on your device. The app never scans or accesses any other files on your device.

---

## 5. Permissions Explanation (Android)

- **Storage Access (Legacy Android versions ≤ Android 12 / API 32):** Used solely when you explicitly export or import a `.dawah.json` custom scenario file.
- **Internet Permission (Capacitor WebView runtime default):** Used only by the local embedded Capacitor WebView to serve bundled offline game assets inside the app package. Dawah transmits zero data over the internet and functions completely in Airplane Mode.

---

## 6. Children's Privacy

Because Dawah collects zero personal information, displays zero advertisements, contains zero external links to social media or stores during gameplay, and includes zero chat or multiplayer tracking features, it is safe for players of all ages and complies with global children's privacy protections (including COPPA and GDPR-K).

---

## 7. Open-Source Transparency & Contact

Dawah's complete source code is publicly auditable under the **GNU General Public License v3.0 (`GPL-3.0`)**.

For privacy questions, bug reports, or community feedback, please open an issue on the project's public repository issue tracker:
- **Issue Tracker:** [Dawah-simulator GitHub Issue Tracker](../../issues)
