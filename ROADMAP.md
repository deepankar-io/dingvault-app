# DingVault for AniList — Master Login & Ephemeral Auth Roadmap

## Non-Negotiable Stone Rules (AniList API Terms)
1. **Naming & Branding:** Always title as `DingVault for AniList` (unofficial client; never imply official endorsement).
2. **No Competing Services:** Two-way AniList OAuth sync is primary. Guest Mode is a single strictly local preview scratchpad.
3. **No Data Hoarding:** Cache only the user's active library and small on-demand search/discovery pages locally. Never scrape or mirror the catalog.
4. **Rate Limits:** Keep debounce timers, sequential ~700–900ms queue pacing, and `429` retry-after backoff active.
5. **Security:** Implicit Grant OAuth only (`client_id` only, never `client_secret` or password forms inside the app), and redact tokens in logs.

---

## Phase 2: Clean Logout, Login Isolation, Fallback & Native Ephemeral Auth (Exact Order)
- [ ] **Step 0 (Safety Net):** Create `git tag pre-login-fix` and inspect `.github/workflows/build.yml` for `npx cap add android`.
- [ ] **Step 1 (Clean Wipe Logout — `js/auth.js`, `js/domains.js`):** Warn if `state.syncQueue.length > 0` (`return false` on cancel, changing nothing). On confirm: delete token, user, and cached account keys (`dingvault_p_user_<uid>_*`), set `state.syncQueue = []`, switch to Guest Mode (leaving Guest data untouched), show login card, remove saved-account pills until Phase 3, and `return true`.
- [ ] **Step 2 (Login Loads Right Profile — `js/auth.js`):** Verify `_loginInFlight` guard + `loadDomainListsFromStorage()` + scoped `state.syncQueue` reload *before* `saveLocalState()` so Guest/prior titles never copy into the new account.
- [ ] **Step 3 (`401` Session Expiry Handling — `js/api.js`, `js/auth.js`):** Verify `401` sets `token = null, expired = true` while preserving `viewer` and showing `RE-LOGIN NEEDED` without mislabeling account data as Guest.
- [ ] **Step 4 (Simplified Login Card + Copy Login Link Fallback — `index.html`, `js/api.js`):** Add a **Copy login link** button beside **Login with AniList** so users on unsupported browsers can paste the OAuth URL into an Incognito/Private tab, keeping `"Wrong account? Sign out on anilist.co first."`.
- [ ] **Step 5 (Native Ephemeral Auth Tab — Android / Capacitor):** Check `.github/workflows/build.yml` (`npx cap add android`), check stable `androidx.browser:browser` version supporting `setEphemeralBrowsingEnabled(true)`, write native `EphemeralAuth` plugin (`isSupported()` + `open(url)`), and wire `startOAuthLogin()` with fallback to Step 4.
- [ ] **Step 6 (Full Regression):** Test Guest -> Account A -> Clean Logout -> Account B -> Clean Logout, offline edits, cold start from deep link, and confirm `0` crashes in `diag.js`.

*(Skipped for now: Optional Revoke-Access link — revisit last if needed.)*

---

## Phase 3: Saved Accounts Switcher (Later & Separate)
- [ ] **Step 7 (1-Tap Saved Accounts):** Re-introduce multi-account token/cache retention and 1-tap offline switching after Phase 2 is verified on device.
