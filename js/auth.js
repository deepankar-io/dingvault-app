        // ==========================================
        // ANILIST ACCOUNT LOGIN & TWO-WAY SYNC
        // ==========================================
        let _loginInFlight = false;
        async function loginWithAniListToken(directToken) {
            if (_loginInFlight) return;
            const tokenInput = document.getElementById('anilist-token-input');
            const token = (directToken || tokenInput?.value || '').trim();
            const btn = document.getElementById('login-submit-btn');

            if (!token) {
                showSnackbar('Missing AniList Access Token', true);
                return;
            }

            _loginInFlight = true;
            if (btn) { btn.disabled = true; btn.textContent = 'Verifying Account...'; }
            const prevProfile = localStorage.getItem('dingvault_active_profile') || 'guest';

            try {
                // Temporarily set token to test Viewer query
                state.auth = { token, viewer: null };
                const data = await aniListGraphQL(`
                    query {
                        Viewer {
                            id
                            name
                            avatar { large }
                            statistics {
                                anime {
                                    count
                                    episodesWatched
                                    meanScore
                                }
                            }
                        }
                    }
                `, {}, true);

                state.auth.viewer = data.Viewer;
                const reg = getProfileRegistry();
                const pid = `user_${data.Viewer.id}`;
                if (!reg.some(p => p.id === pid)) { reg.push({ id: pid, name: data.Viewer.name, type: 'anilist' }); saveProfileRegistry(reg); }
                localStorage.setItem('dingvault_active_profile', pid);
                localStorage.setItem(`dingvault_p_${pid}_auth`, JSON.stringify(state.auth));
                loadDomainListsFromStorage(getMediaDomain());
                try {
                    const qRaw = localStorage.getItem(getScopedQueueKey());
                    state.syncQueue = qRaw ? JSON.parse(qRaw) : [];
                } catch (e) { state.syncQueue = []; }
                saveLocalState();
                updateAccountUI();
                if (typeof renderProfileManagerUI === 'function') renderProfileManagerUI();
                await flushSyncQueue();
                showSnackbar(`Welcome, ${data.Viewer.name}! Syncing list...`, false, 'SYNCED');

                // Pull user's full AniList anime list immediately
                await syncAuthenticatedUserList();

                // Re-run Taste Analyzer on their newly synced list
                runTasteRecommendationEngine(true);
            } catch (err) {
                state.auth = null;
                localStorage.setItem('dingvault_active_profile', prevProfile);
                loadDomainListsFromStorage(getMediaDomain());
                saveLocalState();
                updateAccountUI();
                if (typeof renderProfileManagerUI === 'function') renderProfileManagerUI();
                if (typeof refreshActiveTabUI === 'function') refreshActiveTabUI();
                showSnackbar(`Login failed: ${err.message}`, true);
            } finally {
                _loginInFlight = false;
                if (btn) { btn.disabled = false; btn.textContent = 'Login & Sync My AniList'; }
            }
        }

        async function fetchFullDomainFromAniList(userId, domain) {
            const favField = domain === 'MANGA' ? 'manga' : 'anime';
            const favNodes = [];
            let favPage = 1, hasMoreFavs = true;
            while (hasMoreFavs && favPage <= 10) {
                const qFav = "query ($userId: Int, $page: Int) { User(id: $userId) { favourites { " + favField + "(page: $page, perPage: 50) { pageInfo { hasNextPage } nodes { " + MEDIA_FIELDS_FRAGMENT + " } } } } }";
                const fData = await aniListGraphQL(qFav, { userId, page: favPage }, true);
                const conn = fData?.User?.favourites?.[favField];
                (conn?.nodes || []).forEach(n => favNodes.push(n));
                hasMoreFavs = Boolean(conn?.pageInfo?.hasNextPage);
                favPage++;
            }
            const favIds = new Set(favNodes.map(a => a.id));
            const domainMap = {};
            favNodes.forEach(media => {
                domainMap[media.id] = { entryId: null, anime: media, status: 'NONE', progress: 0, score: 0, notes: '', favorite: true, updatedAt: Date.now() };
            });
            let count = 0, chunk = 1, hasNextChunk = true;
            while (hasNextChunk && chunk <= 10) {
                const qCol = "query ($userId: Int, $chunk: Int) { MediaListCollection(userId: $userId, type: " + domain + ", chunk: $chunk, perChunk: 500) { hasNextChunk lists { entries { id status score(format: POINT_10_DECIMAL) progress notes media { " + MEDIA_FIELDS_FRAGMENT + " } } } } }";
                const cData = await aniListGraphQL(qCol, { userId, chunk }, true);
                const col = cData?.MediaListCollection;
                (col?.lists || []).forEach(list => {
                    (list.entries || []).forEach(entry => {
                        if (!entry.media) return;
                        const mappedStatus = entry.status === 'REPEATING' ? 'WATCHING' : entry.status;
                        domainMap[entry.media.id] = { entryId: entry.id, anime: entry.media, status: mappedStatus, progress: entry.progress || 0, score: entry.score || 0, notes: entry.notes || '', favorite: favIds.has(entry.media.id), updatedAt: Date.now() };
                        count++;
                    });
                });
                hasNextChunk = Boolean(col?.hasNextChunk);
                chunk++;
            }
            return { map: domainMap, count };
        }

        async function syncAuthenticatedUserList() {
            const userId = state.auth?.viewer?.id;
            if (!userId) return;
            const btn = document.getElementById('resync-auth-btn');
            if (btn) { btn.disabled = true; btn.querySelector('span').textContent = 'Syncing...'; }
            const activeDom = getMediaDomain();
            const otherDom = activeDom === 'MANGA' ? 'ANIME' : 'MANGA';
            const conflictRule = localStorage.getItem('dingvault_conflict_rule') || 'CLOUD';
            const prevActive = { ...state.userList };
            try {
                const activeRes = await fetchFullDomainFromAniList(userId, activeDom);
                const otherRes = await fetchFullDomainFromAniList(userId, otherDom);
                const applyConflict = (cloudMap, localMap) => {
                    if (conflictRule !== 'LOCAL') return cloudMap;
                    const merged = { ...cloudMap };
                    Object.entries(localMap || {}).forEach(([id, le]) => {
                        if (le && le.status && le.status !== 'NONE') merged[id] = { ...(merged[id] || {}), ...le };
                    });
                    return merged;
                };
                state.userList = applyConflict(activeRes.map, prevActive);
                const otherKey = otherDom === 'MANGA' ? `dingvault_p_user_${userId}_mangalist` : `dingvault_p_user_${userId}_animelist`;
                const prevOther = JSON.parse(localStorage.getItem(otherKey) || '{}');
                localStorage.setItem(otherKey, JSON.stringify(applyConflict(otherRes.map, prevOther)));
                saveLocalState();
                if (typeof scheduleCachedAiringNotifications === 'function') scheduleCachedAiringNotifications(false);
                refreshActiveTabUI();
                showSnackbar(`Synced ${activeRes.count + otherRes.count} titles (Anime & Manga)`, false, 'ANILIST');
            } catch (err) {
                showSnackbar(`Sync error: ${err.message}`, true);
            } finally {
                if (btn) { btn.disabled = false; btn.querySelector('span').textContent = 'Pull AniList Now'; }
            }
        }

        // ==========================================
        // GLOBAL APP REFRESH
        // ==========================================
        let refreshSpinTimeout = null;
        async function refreshWholeApp() {
            const btn = document.getElementById('global-refresh-btn');
            const icon = document.getElementById('global-refresh-icon');
            if (btn) btn.disabled = true;
            if (icon) {
                icon.style.transform = 'rotate(360deg)';
                icon.style.transition = 'transform 1s linear';
            }

            // Re-check real online/offline connectivity
            let wasOnline = state.isOnline;
            try {
                await aniListGraphQL(state.auth?.token ? 'query { Viewer { id } }' : 'query { Media(id: 1) { id } }', {}, Boolean(state.auth?.token));
                state.isOnline = true;
            } catch (e) {
                state.isOnline = false;
            }

            // Update header sync badge, dot, and offline banner
            updateAccountUI();
            if (state.isOnline) hideOfflineBanner(); else showOfflineBanner();

            // Flush any pending offline sync queue
            if (state.auth?.token && state.syncQueue.length > 0) {
                await flushSyncQueue();
            }

            // Re-pull user's AniList profile & list if logged in
            if (state.auth?.token) {
                await syncAuthenticatedUserList();
            }

            if (typeof refreshCachedAiringEpisodes === 'function') await refreshCachedAiringEpisodes();
            if (state.isOnline) {
                state.recommendations = [];
                state.isAnalyzing = false;
                state.isSearching = false;
                if (state.activeTab === 'foryou') {
                    const btn = document.getElementById('refresh-recs-btn');
                    if (btn) btn.click();
                } else if (state.activeTab === 'search') {
                    await fetchSearchAnime(true);
                } else {
                    refreshActiveTabUI();
                }
            } else {
                refreshActiveTabUI();
            }
            setTimeout(reloadBrokenImages, 250);
            setTimeout(reloadBrokenImages, 1200);

            await refreshAiringData();
            // Refresh the currently visible tab
            refreshActiveTabUI();

            // Show snackbar
            showSnackbar('App refreshed');

            // Stop spin animation
            setTimeout(() => {
                if (icon) {
                    icon.style.transition = 'transform 0.5s ease-out';
                    icon.style.transform = 'rotate(0deg)';
                }
                if (btn) btn.disabled = false;
            }, 600);
        }

        function logoutAniListAccount() {
            if (state.syncQueue && state.syncQueue.length > 0) {
                if (!confirm(`⚠️ You have ${state.syncQueue.length} unsynced offline edit(s) waiting to sync to AniList.\n\nLogging out now will discard those pending edits. Log out anyway?`)) return false;
            }
            const prevUid = state.auth?.viewer?.id;
            if (prevUid) {
                ['auth', 'animelist', 'animeseeds', 'mangalist', 'mangaseeds', 'syncqueue'].forEach(k => {
                    localStorage.removeItem(`dingvault_p_user_${prevUid}_${k}`);
                });
                saveProfileRegistry(getProfileRegistry().filter(p => p.id !== `user_${prevUid}`));
            }
            state.auth = null;
            state.syncQueue = [];
            localStorage.removeItem(STORAGE_AUTH_KEY);
            localStorage.setItem('dingvault_active_profile', 'guest');
            loadDomainListsFromStorage(getMediaDomain());
            saveLocalState();
            updateAccountUI();
            updateMyListBadges();
            if (typeof renderTasteSeedsStrip === 'function') renderTasteSeedsStrip();
            if (typeof renderProfileManagerUI === 'function') renderProfileManagerUI();
            if (typeof refreshActiveTabUI === 'function') refreshActiveTabUI();
            if (typeof scheduleCachedAiringNotifications === 'function') scheduleCachedAiringNotifications(false);
            showSnackbar('Logged out — switched cleanly to Guest Mode');
            return true;
        }

        function updateAccountUI() {
            const isLoggedIn = Boolean(state.auth?.token && state.auth?.viewer);
            const loggedInCard = document.getElementById('logged-in-card');
            const loginCard = document.getElementById('login-card');
            const headerDot = document.getElementById('header-sync-dot');
            const headerLabel = document.getElementById('header-account-label');
            const headerSyncBadge = document.getElementById('header-sync-badge');
            const authSyncStatus = document.getElementById('auth-sync-status');

            if (isLoggedIn) {
                loggedInCard.classList.remove('hidden');
                loginCard.classList.add('hidden');

                // Show avatar, username, sync status
                const viewer = state.auth.viewer;
                document.getElementById('auth-username').textContent = viewer.name;
                if (viewer.avatar?.large) {
                    document.getElementById('auth-avatar').src = viewer.avatar.large;
                }
                const stats = viewer.statistics?.anime;
                if (stats) {
                    document.getElementById('auth-stats-line').textContent = `${stats.count} Anime • ${stats.episodesWatched} Episodes • ${stats.meanScore}% Mean`;
                }

                // Update header pill: show avatar + name, sync status
                headerDot.className = 'w-2 h-2 rounded-full bg-droid-green animate-pulse';
                headerLabel.textContent = viewer.name;

                // Sync status badge - use actual network status
                if (state.syncQueue.length > 0) {
                    headerSyncBadge.textContent = `SYNCING (${state.syncQueue.length} left)`;
                    headerSyncBadge.className = 'text-[10px] uppercase tracking-wider font-extrabold text-droid-cyan shrink-0';
                    if (authSyncStatus) {
                        authSyncStatus.textContent = `SYNCING (${state.syncQueue.length} left)`;
                        authSyncStatus.className = 'px-2 py-0.5 rounded-md bg-droid-cyan/15 text-droid-cyan text-[10px] font-extrabold';
                    }
                } else if (!state.isOnline) {
                    headerSyncBadge.textContent = 'OFFLINE';
                    headerSyncBadge.className = 'text-[10px] uppercase tracking-wider font-extrabold text-droid-muted shrink-0';
                    if (authSyncStatus) {
                        authSyncStatus.textContent = 'OFFLINE';
                        authSyncStatus.className = 'px-2 py-0.5 rounded-md bg-droid-muted/15 text-droid-muted text-[10px] font-extrabold';
                    }
                } else {
                    headerSyncBadge.textContent = 'SYNCED';
                    headerSyncBadge.className = 'text-[10px] uppercase tracking-wider font-extrabold text-droid-green shrink-0';
                    if (authSyncStatus) {
                        authSyncStatus.textContent = 'SYNCED';
                        authSyncStatus.className = 'px-2 py-0.5 rounded-md bg-droid-green/15 text-droid-green text-[10px] font-extrabold';
                    }
                }
            } else if (state.auth?.expired && state.auth?.viewer) {
                loggedInCard.classList.add('hidden');
                loginCard.classList.remove('hidden');
                headerDot.className = 'w-2 h-2 rounded-full bg-droid-rose animate-pulse';
                headerLabel.textContent = state.auth.viewer.name;
                if (headerSyncBadge) {
                    headerSyncBadge.textContent = 'RE-LOGIN NEEDED';
                    headerSyncBadge.className = 'text-[10px] uppercase tracking-wider font-extrabold text-droid-rose shrink-0';
                }
            } else {
                loggedInCard.classList.add('hidden');
                loginCard.classList.remove('hidden');
                headerDot.className = 'w-2 h-2 rounded-full bg-droid-amber';
                headerLabel.textContent = 'Guest Mode';
                if (headerSyncBadge) {
                    headerSyncBadge.textContent = state.isOnline ? 'ONLINE' : 'OFFLINE';
                    headerSyncBadge.className = 'text-[10px] uppercase tracking-wider font-extrabold ' + (state.isOnline ? 'text-droid-green' : 'text-droid-muted') + ' shrink-0';
                }
            }
        }

        // Push single entry mutation to official AniList account
        async function pushEntryToAniList(mediaId) {
            if (!state.auth?.token) return false;
            const entry = state.userList[mediaId];
            if (!entry) return false;

            const statusMap = {
                WATCHING: 'CURRENT',
                PLANNING: 'PLANNING',
                COMPLETED: 'COMPLETED',
                PAUSED: 'PAUSED',
                DROPPED: 'DROPPED'
            };

            let mutation = {
                query: `
                    mutation ($mediaId: Int, $status: MediaListStatus, $scoreRaw: Int, $progress: Int, $notes: String) {
                        SaveMediaListEntry(
                            mediaId: $mediaId,
                            status: $status,
                            scoreRaw: $scoreRaw,
                            progress: $progress,
                            notes: $notes
                        ) {
                            id
                            status
                            progress
                            score(format: POINT_10_DECIMAL)
                        }
                    }
                `,
                variables: {
                    mediaId: Number(mediaId),
                    status: statusMap[entry.status] || 'PLANNING',
                    scoreRaw: Math.round((Number(entry.score) || 0) * 10),
                    progress: Number(entry.progress) || 0,
                    notes: entry.notes || ''
                }
            };

            if (entry.status === 'NONE') {
                if (!entry.entryId) return true;
                mutation = {
                    query: `mutation ($id: Int) { DeleteMediaListEntry(id: $id) { deleted } }`,
                    variables: { id: Number(entry.entryId) }
                };
            }
            try {
                if (entry.status === 'NONE') {
                    await aniListGraphQL(mutation.query, mutation.variables, true);
                    entry.entryId = null;
                    saveLocalState();
                    return true;
                }

                const data = await aniListGraphQL(mutation.query, mutation.variables, true);

                if (data.SaveMediaListEntry?.id) {
                    entry.entryId = data.SaveMediaListEntry.id;
                    saveLocalState();
                }
                return true;
            } catch (err) {
                console.error('AniList push failed:', err);
                // Queue for retry when online
                queueMutation(mutation);
                showSnackbar(`Saved locally (queued for sync)`, false, 'OFFLINE');
                updateAccountUI(); // Update sync status badge
                return false;
            }
        }

        async function pushFavoriteToAniList(mediaId, desiredFav) {
            if (!state.auth?.token) return false;
            const id = Number(mediaId);
            const fmt = state.userList[id]?.anime?.format || state.sheetAnime?.format || '';
            const isManga = getMediaDomain() === 'MANGA' || ['MANGA', 'NOVEL', 'ONE_SHOT'].includes(fmt);
            const targetFav = typeof desiredFav === 'boolean' ? desiredFav : Boolean(state.userList[id]?.favorite);

            try {
                const checkData = await aniListGraphQL("query ($id: Int) { Media(id: $id) { isFavourite } }", { id }, true);
                const isCurrentlyFav = Boolean(checkData?.Media?.isFavourite);
                if (isCurrentlyFav === targetFav) return true;

                const mutation = isManga
                    ? { query: "mutation ($mangaId: Int) { ToggleFavourite(mangaId: $mangaId) { manga { nodes { id } } } }", variables: { mangaId: id } }
                    : { query: "mutation ($animeId: Int) { ToggleFavourite(animeId: $animeId) { anime { nodes { id } } } }", variables: { animeId: id } };
                await aniListGraphQL(mutation.query, mutation.variables, true);
                return true;
            } catch (err) {
                console.warn('Favorite sync error:', err);
                queueMutation({ kind: 'FAV', mediaId: id, desiredFav: targetFav });
                showSnackbar('Favorite saved locally (queued for sync)', false, 'OFFLINE');
                updateAccountUI();
                return false;
            }
        }
