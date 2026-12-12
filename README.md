# DingVault for AniList (`v1.0.0`)

> **Test Build Notice:** This is an active community test run of **DingVault** (`v1.0.0`). Please export a `.json` backup before uninstalling or updating builds.
#Do not use your primary anilist account during build test this apply until further notice. 
>
> **Disclaimer:** DingVault is an unofficial, open-source third-party client powered by the public [AniList GraphQL API v2](https://gitbook.io). DingVault is not affiliated with, sponsored by, or endorsed by AniList, and does not host, stream, or distribute any media content.

An Android **Anime, Manga, Manhwa & Manhua** list tracker and discovery companion designed for fast local list management and optional AniList account sync via official OAuth.

---

## Android Installation Guide (Play Protect Screen)

Because this APK is distributed directly via GitHub Releases rather than the Google Play Store, Android will show a **Google Play Protect** prompt during installation:

1. **Download the APK:** Go to [**Releases**](../../releases) and download `DingVault-v1.0.0.apk`.
2. **Open the `.apk` file:** Tap the downloaded file in your browser or Files app. If Android asks, tap **Settings** and enable **Allow from this source** (*Install unknown apps*).
3. **Google Play Protect ("App scan recommended"):**
   * When you see the **Google Play Protect — App scan recommended** pop-up (*"Play Protect hasn't seen this app before"*), tap **Scan app** (or **More details → Install anyway** if prompted).
   * Once the quick scan finishes, tap **Install** and open **DingVault**.

---

## How Accounts & Profiles Work

DingVault supports both offline local profiles and official AniList accounts without ever mixing your data:

* **Guest Mode (Default — No Login Required):**
  * Works 100% offline right out of the box. All lists, scores, notes, and Taste Seeds are saved locally on your phone (`Guest Mode` pill in the top bar).
* **Custom Local Profiles:**
  * You can create separate offline local lists in Settings if you want multiple local profiles without an AniList account.
* **Official AniList Account Sync (`dingvault://auth`):**
  * Tap **Log in with AniList** in Settings to sign in via AniList's official OAuth page and tap **Authorize**.
  * Your AniList **Anime**, **Manga**, and **Favourites** load automatically into an isolated account profile—your **Guest Mode** list is never overwritten.
  * Edits made while offline are saved in a local **Sync Queue** and automatically push to AniList when your internet reconnects.
  * Tapping **Log Out** clears your active session tokens and switches you cleanly back to **Guest Mode** with your Guest list intact.

---

## How to Report a Bug or Issue (5-Tap Diagnostics Tool)

DingVault includes a built-in **Diagnostics** tool that automatically captures errors, failed network requests, and app health (with all login tokens automatically hidden/redacted):

1. **Open DingVault Diagnostics:**
   * Tap the **`DingVault` title text** in the **top-left header** **5 times within 3 seconds**, **OR**
   * Open **Settings → Diagnostics**, **OR**
   * Tap the red **`⚠` badge** at the bottom-left if an error occurs.
2. **Copy the Report:**
   * Tap the blue **Copy report** button at the top of the Diagnostics screen.
3. **Send It Over:**
   * Open a [**GitHub Issue**](../../issues) (or send the copied report directly) along with a quick note on what you tapped right before the issue happened.

---

## Complete Feature List

* **Dual-Domain List Tracking:** Separate **Anime** and **Manga / Manhwa / Manhua** lists stored locally on your device with `+1 EP` / `+1 CH` progress controls, decimal scoring (`0.0–10.0`), notes, and Favourites.
* **Guest Mode & Strict Account Isolation:** Local Guest lists and authenticated AniList accounts are stored separately (`dingvault://auth` OAuth redirect) so accounts never overwrite each other.
* **User-Initiated Two-Way Sync & Offline Queue:** Syncs list edits and Favourites with your AniList account, queuing edits locally while offline until you reconnect, with `CLOUD` / `LOCAL` conflict preferences.
* **Catalog Search & Taste Discovery (`For You`):** Live search across the AniList catalog with 45+ genre, format, season, and status filters, plus on-device taste matching.
* **Airing Reminders, Analytics & Backups:** Local episode reminders for shows on your Watching list, offline watch/read charts, and personal `.json` and MAL/AniList `.xml` import/export via Android's native Share/Save sheet.

---

## License & Attribution

* Metadata and account sync powered by **AniList**.
* Open-source software licensed under the [MIT License](LICENSE).
