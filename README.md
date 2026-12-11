# DingVault for AniList (Public Beta / Pre-Release)

> **Disclaimer:** DingVault is an unofficial third-party client and is not affiliated with or endorsed by AniList.

An offline-friendly Android (your library works offline; discovery & search require internet) **Anime, Manga, Manhwa & Manhua** tracker and personalized Taste Finder powered by the AniList GraphQL API. Built as a fast, native-feeling client with bundled offline assets rather than a slow browser wrapper.

## Download & Install (Android Testers)
- **Direct APK Download:** Go to **[Releases](https://github.com/deepankar-io/dingvault-app/releases/tag/v0.9.0-pre)** and download the `.apk` directly (no `.zip` extraction required).
- **Install Note:** Allow *"Install from unknown sources"* when prompted by Android. Use **Guest Mode** immediately without logging in, or connect your **AniList account** for two-way sync.

## What Already Works (`v0.9-pre`)
- **Separate Anime & Manga / Manhwa / Manhua Spaces:** Top-bar `[ Anime | Manga ]` switcher with isolated libraries, Taste Seeds, reading labels (`+1 EP` / `+1 CH`), and origin pills (`All`, `JP Manga`, `KR Manhwa`, `CN Manhua`).
- **Isolated Profiles & Sync Conflict Rule:** Create multiple local profiles (`Guest Mode`, custom lists) or sign in with AniList without ever mixing or overwriting Guest data—plus choose whether **AniList Cloud** or **Local Device** wins on sync conflicts.
- **Taste DNA & Recommendations (`For You`):** Scores matches based on your library and custom Taste Seeds, with mood presets (`Best Match`, `Hidden Gems`, `82%+ Rated`, `Short` / `Long 200+ Chs`, `Movies` / `Completed`) and isolated filters.
- **Advanced Search & Discovery:** Multi-select format, status, and 45+ genre/theme filters across Anime and Manga catalogs.
- **100% Offline-Ready UI & Auto-Reconnect:** Bundled local Tailwind CSS & fonts, queued offline mutations (including offline deletes), and automatic cover art recovery on reconnect.
- **Airing Alerts & Local Analytics:** Native episode push notifications from cached schedules, plus offline Watch/Read Time, Status Breakdown, and 1–10 Score Distribution charts.
- **Native Backups & Custom Export Builder:** Export `.json`, MAL/AniList `.xml`, or hand-picked custom lists directly to your device.

## Known Limitations & What's Missing Before `v1.0`
- **No Sequels / Prequels / Cast Yet:** Tapping a title shows synopsis, trailer link, and tracking controls, but related media and character/voice actor lists are scheduled for a future update.
- **Title Language Switcher Pending:** Titles currently default to English (with Romaji fallback); a global English / Romaji / Native toggle is planned next.
- **Test Build Signing:** Pre-release APKs use a debug signature—if you install a newer build later, export a `.json` backup first before uninstalling an older version.

## Tech Stack
- **Frontend:** HTML5, Tailwind CSS (bundled offline), Modular ES6 JavaScript (`js/`)
- **Mobile Runtime:** Capacitor (Android)
- **API:** AniList GraphQL API v2

