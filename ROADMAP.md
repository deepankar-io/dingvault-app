# DingVault for AniList — Aligned Chronological Roadmap

## Non-Negotiable Stone Rules (AniList API Terms)
1. **Naming & Branding:** Title is `DingVault for AniList` (unofficial client, never imply official endorsement).
2. **No Competing Services:** Two-way AniList OAuth sync is primary. Guest Mode is a single strictly local preview/scratchpad (no multiple local accounts, no guest exports, optional explicit merge into AniList upon login).
3. **No Data Hoarding:** Cache only the user's active library and small on-demand search/discovery pages. Never scrape or mirror the AniList catalog.
4. **Rate Limits:** Keep debounce timers, sequential ~900ms queue pacing, `X-RateLimit-Remaining` awareness, and `429` retry-after backoff active.
5. **Security:** Implicit Grant OAuth only (`client_id` only, never `client_secret`), and redact tokens in all diagnostic logs.

---

## Part 1: Compliance, Guest Scratchpad Alignment & Cleanup
- [x] **1.1** Engrave 7 Stone Rules in `CLAUDE.md` & install `js/diag.js` watchdog (`DVDiag.bootDone()`).
- [ ] **1.2** Update `README.md` ("offline-friendly", unofficial disclaimer) and add unofficial notice in `Account` tab.
- [ ] **1.3** Remove stale `www/filters.js` and `www/cleanup_index.py`, and deduplicate `resetSearchFilters` and `appUrlOpen`.
- [ ] **1.4** Simplify Guest Mode to a single local preview scratchpad (remove custom `local_*` multi-profiles, lock exports behind AniList login, add explicit "Merge Guest Scratchpad into AniList" option on login).

## Part 2: Sync Engine Safety (Data-Loss & Queue Fixes)
- [ ] **2.1** (`js/auth.js`): Change `const mutation` to `let mutation` in `pushEntryToAniList()` to fix delete `TypeError`.
- [ ] **2.2** (`js/api.js`): Add `_flushing` concurrency lock to `flushSyncQueue()` to prevent duplicate mutations on `429` or reconnect.
- [ ] **2.3** (`js/api.js`, `js/core.js`, `js/auth.js`): Tag queued mutations with `userId`, flush only matching user items, and mark `401` as "Needs Re-Login" without leaking queue items.
- [ ] **2.4** (`js/auth.js`): Restore previous active profile in `loginWithAniListToken()` `catch` on failed login, and warn on logout if `syncQueue` is non-empty.

## Part 3: Account Switching, Sync Correctness & Search Filters
- [ ] **3.1** (`js/api.js`, `js/auth.js`, `index.html`): Add "Switch AniList Account" helper (sign-out hint for `anilist.co` tab) + "Logged in as X, not you?" confirmation.
- [ ] **3.2** (`js/auth.js`, `js/mylist.js`): Fix `ToggleFavourite` to send `mangaId` for Manga and reconcile desired state so retries never flip it back.
- [ ] **3.3** (`js/auth.js`): Paginate `MediaListCollection` past 500 entries and favourites past 50; sync both Anime and Manga domains on login and refresh.
- [ ] **3.4** (`js/search.js`, `js/mylist.js`): Map status chips (`Releasing`, `Finished`, `Upcoming` -> `RELEASING`, `FINISHED`, `NOT_YET_RELEASED`) and verify `+1 CH` / stepper completion on chapters.

## Part 4: Notifications, MAL XML, Smart Offline Cache & Release
- [ ] **4.1** (`js/search.js`): Cancel scheduled local notifications when Airing Alerts are turned OFF or a title is removed, and reschedule when airing times update.
- [ ] **4.2** (`js/core.js`, `js/exports.js`): Add `idMal` to `MEDIA_FIELDS_FRAGMENT`, write `idMal` + `<manga>` tags in XML export, and resolve `idMal` safely on XML import.
- [ ] **4.3** (`js/foryou.js`, `js/search.js`, `js/mylist.js`): Cache last `For You` / `Search` response (bounded) and cover thumbnails for `My List` titles.
- [ ] **4.4** (`android/`, `manifest.json`): Verify `dingvault://auth` deep-link intent filter, add `start_url` & `display: "standalone"` to `manifest.json`, and run full device regression before `v1.0`.
