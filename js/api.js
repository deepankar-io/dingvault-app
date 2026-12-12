        // ==========================================
        // OFFLINE SYNC QUEUE
        // ==========================================
        function queueMutation(mutation) {
            const uid = state.auth?.viewer?.id;
            if (!uid) return;
            state.syncQueue.push({
                ...mutation,
                userId: uid,
                timestamp: Date.now(),
                retries: 0
            });
            saveLocalState();
        }

        let _flushing = false;
        async function flushSyncQueue() {
            if (_flushing) return;
            if (!state.auth?.token || state.syncQueue.length === 0) return;
            if (!state.isOnline) return;
            _flushing = true;
            try {

            // Process queue sequentially with ~900ms pacing
            while (state.syncQueue.length > 0) {
                if (!state.isOnline) {
                    updateAccountUI();
                    return;
                }

                const mutation = state.syncQueue[0];
                if (mutation.userId && Number(mutation.userId) !== Number(state.auth?.viewer?.id)) {
                    state.syncQueue.shift();
                    saveLocalState();
                    continue;
                }
                try {
                    if (mutation.kind === 'FAV') {
                        const okFav = await pushFavoriteToAniList(mutation.mediaId, mutation.desiredFav);
                        if (!okFav) throw new Error('Favorite sync retry failed');
                        state.syncQueue.shift();
                        saveLocalState();
                        updateAccountUI();
                        if (state.syncQueue.length > 0) await new Promise(r => setTimeout(r, 900));
                        continue;
                    }
                    const data = await aniListGraphQL(mutation.query, mutation.variables, true);
                    // Save returned entryId back to local list on SaveMediaListEntry success
                    if (data?.SaveMediaListEntry?.id && mutation.variables?.mediaId) {
                        const mid = Number(mutation.variables.mediaId);
                        if (state.userList[mid]) {
                            state.userList[mid].entryId = data.SaveMediaListEntry.id;
                            state.userList[mid].updatedAt = Date.now();
                        }
                    }
                    // Remove from queue on success
                    state.syncQueue.shift();
                    saveLocalState();
                    updateAccountUI(); // Update SYNCING (N left) counter
                } catch (err) {
                    const msg = err.message || '';
                    const is429 = msg.includes('429') || msg.includes('rate limit') || msg.includes('Too Many Requests');
                    const is401 = msg.includes('401') || msg.includes('Unauthorized') || msg.includes('invalid token') || msg.includes('expired');

                    if (is429) {
                        // 429 rate limit - use retryAfter from error (set by aniListGraphQL)
                        const retryAfter = err.retryAfter || 10;
                        showSnackbar(`Rate limited — waiting ${retryAfter}s...`, false, 'RATE');
                        await new Promise(r => setTimeout(r, retryAfter * 1000));
                        continue; // Retry same mutation without incrementing retries
                    }

                    if (is401) {
                        if (state.auth) { state.auth.token = null; state.auth.expired = true; if (state.auth.viewer?.id) localStorage.setItem(`dingvault_p_user_${state.auth.viewer.id}_auth`, JSON.stringify(state.auth)); }
                        saveLocalState();
                        showSnackbar('Session expired — Needs Re-Login in Account tab', true, 'EXPIRED');
                        updateAccountUI();
                        return;
                    }

                    // Other errors - increment retries
                    const idx = 0; // Always first item since we shift on success
                    if (idx !== -1) {
                        state.syncQueue[idx].retries = (state.syncQueue[idx].retries || 0) + 1;
                        if (state.syncQueue[idx].retries >= 5) {
                            state.syncQueue.shift();
                            showSnackbar(`Sync failed permanently: ${err.message}`, true);
                        }
                    }
                    saveLocalState();
                    updateAccountUI();
                    break; // Stop on non-429 error
                }

                // ~900ms pacing between mutations
                if (state.syncQueue.length > 0) {
                    await new Promise(r => setTimeout(r, 900));
                }
            }
            } finally {
                _flushing = false;
            }
            updateAccountUI(); // Final update to SYNCED
        }

        // Online/offline handlers with auto-reconnect, live tab refresh, and broken image recovery
        let _checkingConn = false;
        let _hadOfflineInterruption = false;

        function reloadBrokenImages() {
            document.querySelectorAll('img').forEach(img => {
                const rawSrc = img.getAttribute('src') || '';
                if (!rawSrc || rawSrc.startsWith('data:') || rawSrc.startsWith('./')) return;
                if (!img.complete || img.naturalWidth === 0) {
                    const cleanUrl = rawSrc.split('?')[0];
                    const fresh = img.cloneNode(true);
                    fresh.src = cleanUrl;
                    if (img.parentNode) img.parentNode.replaceChild(fresh, img);
                }
            });
        }

        async function checkConnectivityAndRecover() {
            if (_checkingConn) return;
            _checkingConn = true;
            try {
                const pingQuery = state.auth?.token ? 'query { Viewer { id } }' : 'query { Media(id: 1) { id } }';
                await aniListGraphQL(pingQuery, {}, Boolean(state.auth?.token));
                const shouldRecover = !state.isOnline || _hadOfflineInterruption;
                state.isOnline = true;
                _hadOfflineInterruption = false;
                if (typeof hideOfflineBanner === 'function') hideOfflineBanner();
                if (typeof updateAccountUI === 'function') updateAccountUI();
                if (shouldRecover) {
                    if (typeof addErrorToLog === 'function') addErrorToLog('[NET] Connection restored -> refreshing views & covers');
                    reloadBrokenImages();
                    if (typeof refreshWholeApp === 'function') refreshWholeApp();
                }
            } catch (e) {
                state.isOnline = false;
                _hadOfflineInterruption = true;
                if (typeof showOfflineBanner === 'function') showOfflineBanner();
                if (typeof updateAccountUI === 'function') updateAccountUI();
            } finally {
                _checkingConn = false;
            }
        }
        window.addEventListener('online', () => checkConnectivityAndRecover());
        window.addEventListener('offline', () => {
            state.isOnline = false;
            _hadOfflineInterruption = true;
            if (typeof updateAccountUI === 'function') updateAccountUI();
            if (typeof showOfflineBanner === 'function') showOfflineBanner();
        });
        setInterval(() => {
            if (typeof state !== 'undefined' && !state.isOnline) checkConnectivityAndRecover();
        }, 5000);

        // Capacitor app state change listener for Android background/foreground
        if (window.Capacitor?.Plugins?.App) {
            window.Capacitor.Plugins.App.addListener('appStateChange', ({ isActive }) => {
                if (isActive) checkConnectivityAndRecover();
            });
        }

        function showOfflineBanner() {
            _hadOfflineInterruption = true;
            const banner = document.getElementById('offline-banner');
            if (banner && banner.classList.contains('hidden')) {
                banner.classList.remove('hidden');
            }
        }

        function hideOfflineBanner() {
            const banner = document.getElementById('offline-banner');
            if (banner && !banner.classList.contains('hidden')) {
                banner.classList.add('hidden');
            }
        }

        function dismissOfflineBanner() {
            hideOfflineBanner();
        }

        // Capture #access_token=... automatically if opened via redirect (browser OAuth or Capacitor deep link)
        function checkUrlHashForOAuthToken() {
            const hash = window.location.hash;
            if (hash && hash.includes('access_token=')) {
                const params = new URLSearchParams(hash.substring(1));
                const token = params.get('access_token');
                if (token) {
                    // Clean URL immediately
                    history.replaceState(null, '', window.location.pathname + window.location.search);
                    // Validate token directly via Viewer query and sync
                    loginWithAniListToken(token);
                }
            }
        }

        // Listen for hash changes (Capacitor appUrlOpen can trigger this)
        window.addEventListener('hashchange', checkUrlHashForOAuthToken);

        // Capacitor deep-link hook: dingvault://auth#access_token=...
        window.handleDingVaultAuthUrl = function(url) {
            try {
                const parsed = new URL(url);
                // Extract hash from the URL (e.g., "dingvault://auth#access_token=xyz")
                const hash = parsed.hash;
                if (hash && hash.includes('access_token=')) {
                    // Simulate a hashchange so our handler processes it
                    window.location.hash = hash;
                    // Close the Chrome Custom Tab if opened via Capacitor Browser plugin
                    window.Capacitor?.Plugins?.Browser?.close();
                }
            } catch (e) {
                console.warn('Invalid deep link URL:', url);
            }
        };

        // Capacitor App plugin listener for Android deep links
        if (window.Capacitor?.Plugins?.App) {
            window.Capacitor.Plugins.App.addListener('appUrlOpen', (data) => {
                if (data?.url && window.handleDingVaultAuthUrl) {
                    window.handleDingVaultAuthUrl(data.url);
                }
            });

            // Android back button/gesture handler
            window.Capacitor.Plugins.App.addListener('backButton', ({ canGoBack }) => {
                if (canGoBack) return; // Let system handle WebView navigation if applicable

                // 1. Close any open sheet/modal first
                const openSheet = document.querySelector('.sheet-backdrop:not(.hidden)');
                if (openSheet) {
                    const panel = openSheet.querySelector('.sheet-panel');
                    if (panel) {
                        const sheetId = panel.closest('.sheet-backdrop')?.id;
                        if (sheetId) {
                            closeSheet(sheetId);
                            return;
                        }
                    }
                }

                // 2. If not on 'For You' tab, switch to it
                if (state.activeTab !== 'foryou') {
                    switchTab('foryou');
                    return;
                }

                // 3. On 'For You' with no modals - press back twice to exit
                const now = Date.now();
                if (window.lastBackPress && now - window.lastBackPress < 2000) {
                    // Second press within 2 seconds - exit app
                    window.Capacitor.Plugins.App.exitApp();
                } else {
                    // First press - show toast
                    window.lastBackPress = now;
                    showSnackbar('Press back again to exit DingVault', false, 'EXIT');
                }
            });
        }

        function switchAniListBrowserAccount() {
            const siteUrl = 'https://anilist.co';
            if (window.Capacitor?.Plugins?.Browser) {
                window.Capacitor.Plugins.Browser.open({ url: siteUrl, presentationStyle: 'fullscreen' });
            } else {
                window.open(siteUrl, '_blank', 'noopener,noreferrer');
            }
            showSnackbar('Log out on anilist.co, close the tab, then tap Login with AniList', false, 'OAUTH');
        }

        function getAniListOAuthUrl() {
            return `https://anilist.co/api/v2/oauth/authorize?client_id=${encodeURIComponent(ANILIST_CLIENT_ID)}&response_type=token`;
        }

        async function copyOAuthLoginLink() {
            const url = getAniListOAuthUrl();
            try {
                if (navigator.clipboard?.writeText) {
                    await navigator.clipboard.writeText(url);
                } else {
                    const ta = document.createElement('textarea');
                    ta.value = url;
                    ta.style.position = 'fixed';
                    ta.style.opacity = '0';
                    document.body.appendChild(ta);
                    ta.select();
                    document.execCommand('copy');
                    document.body.removeChild(ta);
                }
                showSnackbar('Login link copied — paste in an Incognito / Private tab to sign in fresh', false, 'COPIED');
            } catch (e) {
                showSnackbar('Could not copy link automatically', true);
            }
        }

        async function startOAuthLogin() {
            const oauthUrl = getAniListOAuthUrl();

            // 1. Prefer native Ephemeral Auth Tab (isolated session, no shared Chrome cookies) when supported
            const eph = window.Capacitor?.Plugins?.EphemeralAuth;
            if (eph && typeof eph.isSupported === 'function' && typeof eph.open === 'function') {
                try {
                    const sup = await eph.isSupported();
                    if (sup?.supported) {
                        const res = await eph.open({ url: oauthUrl });
                        if (res?.url && window.handleDingVaultAuthUrl) {
                            window.handleDingVaultAuthUrl(res.url);
                        }
                        return;
                    }
                } catch (e) {
                    console.warn('EphemeralAuth fallback:', e);
                }
            }

            // 2. Standard Custom Tab / browser fallback
            if (window.Capacitor?.Plugins?.Browser) {
                window.Capacitor.Plugins.Browser.open({ url: oauthUrl, presentationStyle: 'fullscreen' });
            } else {
                window.open(oauthUrl, '_blank', 'noopener,noreferrer');
            }

            showSnackbar('Opened AniList login — approve access, then return here', false, 'OAUTH');
        }

        // ==========================================
        // ANILIST GRAPHQL HELPER (WITH OPTIONAL AUTH)
        // ==========================================

        function checkOnlineFromError(err) {
            const msg = err.message || err.toString();
            if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('TypeError: failed to fetch') || msg.includes('aborted')) {
                state.isOnline = false;
                updateAccountUI();
            } else {
                state.isOnline = true;
                updateAccountUI();
                flushSyncQueue();
            }
        }

        async function aniListGraphQL(query, variables = {}, requireAuth = false) {
            const headers = {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            };

            if (state.auth?.token) {
                headers['Authorization'] = `Bearer ${state.auth.token}`;
            } else if (requireAuth) {
                throw new Error('Not logged into AniList');
            }

            try {
                const res = await fetch(ANILIST_API, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ query, variables })
                });

                // Handle 401/429 before parsing JSON (which may fail on error responses)
                if (res.status === 401) {
                    const hadToken = Boolean(state.auth?.token);
                    if (state.auth) { state.auth.token = null; state.auth.expired = true; if (state.auth.viewer?.id) localStorage.setItem(`dingvault_p_user_${state.auth.viewer.id}_auth`, JSON.stringify(state.auth)); }
                    saveLocalState();
                    if (hadToken) showSnackbar('Session expired — Re-login needed in Account tab', true, 'EXPIRED');
                    updateAccountUI();
                    throw new Error('HTTP 401: Unauthorized (token expired)');
                }
                if (res.status === 429) {
                    let retryAfter = 10;
                    const ra = res.headers.get('Retry-After');
                    if (ra) retryAfter = Math.min(Math.max(parseInt(ra, 10), 1), 60);
                    const err = new Error('HTTP 429: Rate Limited');
                    err.retryAfter = retryAfter;
                    throw err;
                }

                const json = await res.json();
                if (!res.ok || json.errors) {
                    const msg = json.errors?.[0]?.message || `HTTP ${res.status}`;
                    throw new Error(msg);
                }
                // Successful request - we're definitely online
                if (!state.isOnline) {
                    state.isOnline = true;
                    updateAccountUI();
                }
                return json.data;
            } catch (err) {
                checkOnlineFromError(err);
                throw err;
            }
        }

