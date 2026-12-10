        // ==========================================
        // ANILIST ACCOUNT LOGIN & TWO-WAY SYNC
        // ==========================================
        async function loginWithAniListToken() {
            const tokenInput = document.getElementById('anilist-token-input');
            const token = tokenInput.value.trim();
            const btn = document.getElementById('login-submit-btn');

            if (!token) {
                showSnackbar('Please paste your AniList Access Token', true);
                return;
            }

            btn.disabled = true;
            btn.textContent = 'Verifying Account...';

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
                saveLocalState();
                updateAccountUI();
                // Flush any pending local mutations after login
                flushSyncQueue();
                showSnackbar(`Welcome, ${data.Viewer.name}! Syncing list...`, false, 'SYNCED');

                // Pull user's full AniList anime list immediately
                await syncAuthenticatedUserList();

                // Re-run Taste Analyzer on their newly synced list
                runTasteRecommendationEngine(true);
            } catch (err) {
                state.auth = null;
                saveLocalState();
                updateAccountUI();
                showSnackbar(`Login failed: ${err.message}`, true);
            } finally {
                btn.disabled = false;
                btn.textContent = 'Login & Sync My AniList';
            }
        }

        async function syncAuthenticatedUserList() {
            if (!state.auth?.viewer?.id) return;
            const btn = document.getElementById('resync-auth-btn');
            if (btn) {
                btn.disabled = true;
                btn.querySelector('span').textContent = 'Syncing...';
            }

            // Preserve pre-login local entries (merge after sync)
            const preLoginLocalEntries = { ...state.userList };

            try {
                const data = await aniListGraphQL(`
                    query ($userId: Int) {
                        MediaListCollection(userId: $userId, type: ${getMediaDomain()}) {
                            lists {
                                entries {
                                    id
                                    status
                                    score(format: POINT_10_DECIMAL)
                                    progress
                                    notes
                                    media {
                                        ${MEDIA_FIELDS_FRAGMENT}
                                    }
                                }
                            }
                        }
                        User(id: $userId) {
                            favourites {
                                ${getMediaDomain() === 'MANGA' ? 'manga' : 'anime'}(perPage: 50) {
                                    nodes {
                                        ${MEDIA_FIELDS_FRAGMENT}
                                    }
                                }
                            }
                        }
                    }
                `, { userId: state.auth.viewer.id }, true);

                const favNodes = data.User?.favourites?.manga?.nodes || data.User?.favourites?.anime?.nodes || [];
                const favIds = new Set(favNodes.map(a => a.id));
                const newList = {};

                // Add favorites first so even non-list favorites are known
                favNodes.forEach(media => {
                    newList[media.id] = {
                        entryId: null,
                        anime: media,
                        status: 'NONE',
                        progress: 0,
                        score: 0,
                        notes: '',
                        favorite: true,
                        updatedAt: Date.now()
                    };
                });

                let count = 0;
                const anilistMediaIds = new Set();
                (data.MediaListCollection?.lists || []).forEach(list => {
                    (list.entries || []).forEach(entry => {
                        if (!entry.media) return;
                        const mappedStatus = entry.status === 'REPEATING' ? 'WATCHING' : entry.status;
                        newList[entry.media.id] = {
                            entryId: entry.id,
                            anime: entry.media,
                            status: mappedStatus,
                            progress: entry.progress || 0,
                            score: entry.score || 0,
                            notes: entry.notes || '',
                            favorite: favIds.has(entry.media.id),
                            updatedAt: Date.now()
                        };
                        anilistMediaIds.add(entry.media.id);
                        count++;
                    });
                });

                const conflictRule = localStorage.getItem('dingvault_conflict_rule') || 'CLOUD';
                if (conflictRule === 'LOCAL') {
                    Object.entries(preLoginLocalEntries).forEach(([id, localEntry]) => {
                        if (localEntry && localEntry.status && localEntry.status !== 'NONE') {
                            newList[id] = { ...(newList[id] || {}), ...localEntry };
                        }
                    });
                }
                state.userList = newList;
                saveLocalState();
                refreshActiveTabUI();
                showSnackbar(`Synced ${count} titles from AniList`, false, 'ANILIST');
            } catch (err) {
                showSnackbar(`Sync error: ${err.message}`, true);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.querySelector('span').textContent = 'Pull AniList Now';
                }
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
            const prevUid = state.auth?.viewer?.id;
            if (prevUid) {
                localStorage.removeItem(`dingvault_p_user_${prevUid}_animelist`);
                localStorage.removeItem(`dingvault_p_user_${prevUid}_animeseeds`);
                localStorage.removeItem(`dingvault_p_user_${prevUid}_mangalist`);
                localStorage.removeItem(`dingvault_p_user_${prevUid}_mangaseeds`);
                localStorage.removeItem(`dingvault_p_user_${prevUid}_syncqueue`);
                saveProfileRegistry(getProfileRegistry().filter(p => p.id !== `user_${prevUid}`));
            }
            state.auth = null;
            localStorage.removeItem(STORAGE_AUTH_KEY);
            localStorage.setItem('dingvault_active_profile', 'guest');
            const tokenInput = document.getElementById('anilist-token-input');
            if (tokenInput) tokenInput.value = '';
            loadDomainListsFromStorage(getMediaDomain());
            updateAccountUI();
            updateMyListBadges();
            if (typeof renderTasteSeedsStrip === 'function') renderTasteSeedsStrip();
            if (typeof renderProfileManagerUI === 'function') renderProfileManagerUI();
            if (typeof refreshActiveTabUI === 'function') refreshActiveTabUI();
            showSnackbar('Logged out - switched safely to Guest Mode');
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

            const mutation = {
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

        async function pushFavoriteToAniList(mediaId) {
            if (!state.auth?.token) return false;
            const mutation = {
                query: `
                    mutation ($animeId: Int) {
                        ToggleFavourite(animeId: $animeId) {
                            anime { nodes { id } }
                        }
                    }
                `,
                variables: { animeId: Number(mediaId) }
            };

            try {
                await aniListGraphQL(mutation.query, mutation.variables, true);
                return true;
            } catch (err) {
                console.warn('Favorite sync error:', err);
                // Queue for retry when online
                queueMutation(mutation);
                showSnackbar(`Favorite saved locally (queued for sync)`, false, 'OFFLINE');
                updateAccountUI(); // Update sync status badge
                return false;
            }
        }

        // Public username read-only import
        async function importPublicUsername() {
            const username = document.getElementById('public-username-input').value.trim();
            const btn = document.getElementById('public-import-btn');
            if (!username) {
                showSnackbar('Enter a public AniList username', true);
                return;
            }

            btn.disabled = true;
            btn.textContent = '...';
            try {
                const data = await aniListGraphQL(`
                    query ($userName: String) {
                        MediaListCollection(userName: $userName, type: ${getMediaDomain()}) {
                            lists {
                                entries {
                                    status
                                    score(format: POINT_10_DECIMAL)
                                    progress
                                    notes
                                    media {
                                        ${MEDIA_FIELDS_FRAGMENT}
                                    }
                                }
                            }
                        }
                    }
                `, { userName: username });

                let imported = 0;
                (data.MediaListCollection?.lists || []).forEach(list => {
                    (list.entries || []).forEach(entry => {
                        if (!entry.media) return;
                        const mappedStatus = entry.status === 'REPEATING' ? 'WATCHING' : entry.status;
                        state.userList[entry.media.id] = {
                            entryId: null,
                            anime: entry.media,
                            status: mappedStatus,
                            progress: entry.progress || 0,
                            score: entry.score || 0,
                            notes: entry.notes || '',
                            favorite: state.userList[entry.media.id]?.favorite || false,
                            updatedAt: Date.now()
                        };
                        imported++;
                    });
                });

                saveLocalState();
                showSnackbar(`Imported ${imported} titles from ${username}`);
                runTasteRecommendationEngine(true);
            } catch (err) {
                showSnackbar(`Import failed: ${err.message}`, true);
            } finally {
                btn.disabled = false;
                btn.textContent = 'Import';
            }
        }

