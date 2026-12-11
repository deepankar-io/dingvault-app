# DingVault for AniList — Re-Mapped Priority Roadmap

## Non-Negotiable Stone Rules (AniList API Terms)
1. **Naming & Branding:** Always title as `DingVault for AniList` (unofficial client; never imply official endorsement).
2. **No Competing Services:** Two-way AniList OAuth sync is primary. Guest Mode is a single strictly local preview scratchpad (no multiple local profiles, explicit merge only).
3. **No Data Hoarding:** Cache only the user's active library and small on-demand search/discovery pages locally. Never scrape or mirror the AniList catalog.
4. **Rate Limits:** Keep debounce timers, sequential ~700–900ms queue pacing, `X-RateLimit-Remaining` awareness, and `429` retry-after backoff active.
5. **Security:** Implicit Grant OAuth only (`client_id` only, never `client_secret`), and redact OAuth tokens in all diagnostic logs.

---

## Completed Foundation (Verified 100%)
- [x] Boot watchdog & crash overlay (`js/diag.js`, `DVDiag.bootDone()`).
- [x] Official OAuth callback `TypeError` fix (`loginWithAniListToken(directToken)`).
- [x] Delete `let mutation` fix, `_flushing` queue lock, status enum map, `scoreRaw`, chunk paging, Manga `+1 CH` & stepper, `idMal` fragment, and bounded offline cache.

---

## Stage 1: Option A — Simplify Login & Account UI (Low-Risk UI Only)
- [ ] **1.1 (`index.html`, `www/index.html`):** Remove the big red warning box (`Open anilist.co to Sign Out`) and replace it with a single subtle link below **Login with AniList**: `"Wrong account? Sign out on anilist.co first."`
- [ ] **1.2 (`index.html`, `www/index.html`):** Remove the `"Not you? Switch AniList account"` combo button from the logged-in profile card, leaving a clean plain **Log out** button.

## Stage 2: High-Priority Data-Safety Fixes (One Small Batch Each)
- [ ] **2.1 Login Isolation (`js/auth.js`):** Add `_loginInFlight` guard (prevent duplicate Android deep-link triggers), reload active domain list + scoped `syncQueue` for `user_<id>` *before* calling `saveLocalState()`, and `await flushSyncQueue()` before pulling the list.
- [ ] **2.2 Logout Queue Clear (`js/auth.js`):** Empty `state.syncQueue = []` inside `logoutAniListAccount()` before `saveLocalState()` so discarded edits don't rewrite back to disk, and return `true`/`false` from `logoutAniListAccount()`.
- [ ] **2.3 401 Session Expiry (`js/api.js`, `js/auth.js`):** Update `aniListGraphQL()` so a `401` sets `token = null` and `expired = true` while keeping `viewer` intact and displaying `"Re-login needed"` in Account UI (without dumping the account's list or queue into Guest Mode).
- [ ] **2.4 Safe Guest Merge (`js/domains.js`):** Update `mergeGuestScratchpadToAniList()` to merge Anime and Manga into their own separate domain lists, skip titles already present on AniList, and pace pushes ~700ms apart.
- [ ] **2.5 Safe XML Import & Export (`js/exports.js`):** Resolve MAL IDs via AniList `idMal_in` batch queries on XML import (skipping unresolved IDs instead of treating MAL IDs as AniList IDs), and skip titles missing `idMal` on MAL XML export with a skipped-count notice.

## Stage 3: Medium & Low Priority Refinements
- [ ] **3.1 Idempotent Favourites (`js/auth.js`, `js/api.js`, `js/mylist.js`):** Query `Media(id){ isFavourite }` before toggling and queue `{ mediaId, desired }` instead of blind toggle retries.
- [ ] **3.2 Cross-Domain Airing Alerts (`js/search.js`, `js/auth.js`):** Read the Anime list explicitly when scheduling alerts (even while in Manga mode), cancel old alerts via `ln.getPending()`, and reschedule on login, logout, and sync.
- [ ] **3.3 Queue, Search & UI Polish (`js/core.js`, `js/search.js`, `js/mylist.js`, `index.html`):** Discard legacy global `dingvault_sync_queue` fallback, log Search catch errors (`console.warn`), unlock local exports (or clarify), show chapter count on Manga detail sheets, guard `p?.id` in `getProfileRegistry()`, and rename remaining `"Backup & Custom Export"` labels to `"Export & Restore"`.

## Stage 4: Option B — Saved AniList Accounts (One-Tap Account Switching)
- [ ] **4.1 Per-Account Token & Cache Persistence (`js/auth.js`, `js/domains.js`, `index.html`):** Retain each added AniList account's token and isolated lists/queues in `dingvault_profiles`, enabling one-tap offline switching between saved accounts without re-opening the browser, with explicit account removal (`✕`) to delete an account's token and cached data.
