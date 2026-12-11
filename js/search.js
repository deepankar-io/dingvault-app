        // ==========================================
        // SEARCH TAB & SAVE TO ANILIST
        // ==========================================
        function bindSearchInputs() {
            // Main Search Tab Input
            const searchInp = document.getElementById('search-input');
            const clearBtn = document.getElementById('search-clear-btn');
            let searchTimer;

            searchInp.addEventListener('input', (e) => {
                state.searchQuery = e.target.value;
                if (state.searchQuery.length > 0) clearBtn.classList.remove('hidden');
                else clearBtn.classList.add('hidden');

                clearTimeout(searchTimer);
                searchTimer = setTimeout(() => {
                    fetchSearchAnime(true);
                }, 380);
            });

            // Taste Seed Picker Modal Input
            const seedInp = document.getElementById('seed-search-input');
            let seedTimer;
            seedInp.addEventListener('input', (e) => {
                const q = e.target.value.trim();
                clearTimeout(seedTimer);
                if (!q) return;
                seedTimer = setTimeout(() => searchForTasteSeeds(q), 380);
            });
        }

        async function searchForTasteSeeds(queryStr) {
            const box = document.getElementById('seed-search-results');
            box.innerHTML = `<p class="text-xs text-droid-cyan text-center py-6">Searching "${escapeHtml(queryStr)}"...</p>`;

            try {
                const data = await aniListGraphQL(`
                    query ($search: String) {
                        Page(page: 1, perPage: 10) {
                            media(type: ${getMediaDomain()}, search: $search, sort: [SEARCH_MATCH, POPULARITY_DESC]${localStorage.getItem('dingvault_nsfw_enabled') === 'true' ? '' : ', isAdult: false'}) {
                                ${MEDIA_FIELDS_FRAGMENT}
                            }
                        }
                    }
                `, { search: queryStr });

                const items = data.Page?.media || [];
                if (items.length === 0) {
                    box.innerHTML = `<p class="text-xs text-droid-muted text-center py-6">No anime found.</p>`;
                    return;
                }

                box.innerHTML = items.map(anime => {
                    cacheAnime(anime);
                    const title = anime.title.english || anime.title.romaji;
                    const cover = anime.coverImage?.large || '';
                    const isSeed = state.tasteSeeds.some(s => s.id === anime.id);

                    return `
                        <div class="bg-droid-bg border border-droid-border rounded-2xl p-2.5 flex items-center gap-3">
                            <img src="${cover}" alt="${escapeHtml(title)}" class="w-12 h-16 object-cover rounded-xl shrink-0">
                            <div class="flex-1 min-w-0">
                                <h4 class="text-xs font-bold text-white truncate">${escapeHtml(title)}</h4>
                                <p class="text-[10px] text-droid-muted truncate mt-0.5">${(anime.genres || []).slice(0, 3).join(', ')}</p>
                            </div>
                            <button onclick="addAnimeAsSeed(${anime.id}); closeSeedPickerSheet();" class="h-9 px-3 rounded-xl ${isSeed ? 'bg-droid-green/20 text-droid-green' : 'bg-droid-cyan text-droid-bg'} text-xs font-extrabold shrink-0 tap-scale">
                                ${isSeed ? '✓ Added' : '+ Seed'}
                            </button>
                        </div>
                    `;
                }).join('');
            } catch (err) {
                box.innerHTML = `<p class="text-xs text-droid-rose text-center py-6">Search failed: ${escapeHtml(err.message)}</p>`;
            }
        }

        async function fetchSearchAnime(reset = true) {
            if (state.isSearching) return;
            state.isSearching = true;

            if (reset) {
                state.searchPage = 1;
                state.searchResults = [];
                document.getElementById('search-grid').classList.add('hidden');
                document.getElementById('search-skeleton').classList.remove('hidden');
            }

            const variables = {
                page: state.searchPage,
                perPage: 16,
                sort: state.searchQuery ? ['SEARCH_MATCH', 'POPULARITY_DESC'] : [state.searchSort]
            };

            const OFFICIAL_GENRES = new Set(['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Hentai', 'Horror', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Sports', 'Supernatural', 'Thriller']);
            const selectedGenresAll = (state.searchGenreFilters && state.searchGenreFilters.length) ? state.searchGenreFilters : (state.searchGenreFilter ? [state.searchGenreFilter] : []);
            const officialGenres = selectedGenresAll.filter(g => OFFICIAL_GENRES.has(g));
            const themeTags = selectedGenresAll.filter(g => !OFFICIAL_GENRES.has(g));
            const selectedFormats = (state.searchFormatFilters && state.searchFormatFilters.length) ? state.searchFormatFilters : (state.searchFormatFilter ? [state.searchFormatFilter] : []);
            const selectedStatuses = (state.searchStatusFilters && state.searchStatusFilters.length) ? state.searchStatusFilters : (state.searchStatusFilter ? [state.searchStatusFilter] : []);

            if (state.searchQuery.trim()) variables.search = state.searchQuery.trim();
            if (officialGenres.length) variables.genre_in = officialGenres;
            if (themeTags.length) variables.tag_in = themeTags;
            if (selectedFormats.length) variables.format_in = selectedFormats;
            const STATUS_ENUM_MAP = { Releasing: 'RELEASING', Finished: 'FINISHED', Upcoming: 'NOT_YET_RELEASED', RELEASING: 'RELEASING', FINISHED: 'FINISHED', NOT_YET_RELEASED: 'NOT_YET_RELEASED' };
            const mappedStatuses = selectedStatuses.map(st => STATUS_ENUM_MAP[st]).filter(Boolean);
            if (mappedStatuses.length) variables.status_in = mappedStatuses;
            if (localStorage.getItem('dingvault_nsfw_enabled') !== 'true') variables.isAdult = false;
            variables.mediaType = getMediaDomain();
            if (variables.mediaType === 'MANGA' && state.mangaOriginFilter && state.mangaOriginFilter !== 'ALL') {
                variables.countryOfOrigin = state.mangaOriginFilter;
            }

            try {
                const data = await aniListGraphQL(`
                    query ($page: Int, $perPage: Int, $mediaType: MediaType, $countryOfOrigin: CountryCode, $sort: [MediaSort], $search: String, $genre_in: [String], $tag_in: [String], $format_in: [MediaFormat], $status_in: [MediaStatus], $isAdult: Boolean) {
                        Page(page: $page, perPage: $perPage) {
                            pageInfo { hasNextPage }
                            media(
                                type: $mediaType,
                                countryOfOrigin: $countryOfOrigin,
                                sort: $sort,
                                search: $search,
                                genre_in: $genre_in,
                                tag_in: $tag_in,
                                format_in: $format_in,
                                status_in: $status_in,
                                isAdult: $isAdult
                            ) {
                                ${MEDIA_FIELDS_FRAGMENT}
                            }
                        }
                    }
                `, variables);

                const pageObj = data.Page;
                state.searchHasMore = pageObj.pageInfo.hasNextPage;
                let fetchedList = pageObj.media || [];
                if (state.searchStatusFilter === 'RELEASING') {
                    fetchedList = [...fetchedList].sort((a, b) => (b.nextAiringEpisode?.airingAt ? 1 : 0) - (a.nextAiringEpisode?.airingAt ? 1 : 0));
                }
                state.searchResults = reset ? fetchedList : [...state.searchResults, ...fetchedList];
                state._searchLoadedDomain = getMediaDomain();
                try { localStorage.setItem(`dingvault_last_search_${state._searchLoadedDomain}`, JSON.stringify(state.searchResults.slice(0, 16))); } catch (e) {}
            } catch (err) {
                console.warn('Search failed:', err);
                if (reset) {
                    const dom = getMediaDomain();
                    let cachedSearch = null;
                    try { cachedSearch = JSON.parse(localStorage.getItem(`dingvault_last_search_${dom}`) || 'null'); } catch (e) {}
                    state.searchResults = (Array.isArray(cachedSearch) && cachedSearch.length > 0) ? cachedSearch : (dom === 'MANGA' ? [] : CURATED_FALLBACK);
                    state.searchHasMore = false;
                }
            } finally {
                state.isSearching = false;
                document.getElementById('search-skeleton').classList.add('hidden');
                document.getElementById('search-grid').classList.remove('hidden');
                renderSearchGrid();
            }
        }

        function renderSearchGrid() {
            const grid = document.getElementById('search-grid');
            const loadMore = document.getElementById('search-load-more');

            if (state.searchResults.length === 0) {
                grid.innerHTML = `<div class="col-span-2 bg-droid-surface border border-droid-border rounded-3xl p-8 text-center text-xs text-droid-muted">No anime found matching your search.</div>`;
                loadMore.classList.add('hidden');
                return;
            }

            grid.innerHTML = state.searchResults.map(anime => {
                cacheAnime(anime);
                const title = anime.title.english || anime.title.romaji;
                const cover = getCoverUrl(anime) || '';
                const entry = state.userList[anime.id];
                const isTracked = entry && entry.status && entry.status !== 'NONE';

                const badgeColors = {
                    WATCHING: 'bg-droid-green text-droid-bg',
                    COMPLETED: 'bg-droid-cyan text-droid-bg',
                    PLANNING: 'bg-droid-violet text-droid-bg',
                    PAUSED: 'bg-droid-amber text-droid-bg',
                    DROPPED: 'bg-droid-rose text-droid-bg'
                };

                return `
                    <div onclick="openDetailSheet(${anime.id})" class="bg-droid-surface border border-droid-border rounded-2xl overflow-hidden flex flex-col tap-scale cursor-pointer">
                        <div class="relative aspect-[2/3] bg-droid-surfaceLight overflow-hidden">
                            <img src="${cover}" alt="${escapeHtml(title)}" loading="lazy" class="w-full h-full object-cover">
                            <div class="absolute inset-0 bg-gradient-to-t from-droid-surface via-transparent to-black/25"></div>

                            ${anime.averageScore ? `
                                <span class="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-black/75 text-[10px] font-extrabold text-droid-green">
                                    ★ ${anime.averageScore}%
                                </span>
                            ` : ''}

                            <div class="absolute bottom-2 left-2 right-2">
                                ${isTracked ? `
                                    <span class="block text-center px-2 py-1 rounded-lg text-[10px] font-extrabold ${badgeColors[entry.status]} truncate">
                                        ${entry.status} • ${entry.progress}/${anime.episodes || '?'}
                                    </span>
                                ` : `
                                    <button onclick="event.stopPropagation(); quickSaveAnimeToList(${anime.id}, 'PLANNING')" class="w-full h-8 rounded-xl bg-droid-bg/85 backdrop-blur-xs border border-droid-cyan/40 text-droid-cyan text-[11px] font-extrabold flex items-center justify-center tap-scale">
                                        + Save to List
                                    </button>
                                `}
                            </div>
                        </div>
                        <div class="p-2.5 flex-1 flex flex-col justify-between">
                            <h3 class="text-xs font-bold text-white line-clamp-2 leading-snug">${escapeHtml(title)}</h3>
                            <div class="flex items-center justify-between text-[10px] text-droid-muted mt-1.5">
                                <span>${anime.format || 'TV'} • ${anime.episodes ? anime.episodes + ' Ep' : '?'}</span>
                                <span class="truncate max-w-[65px]">${anime.genres?.[0] || ''}</span>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');

            if (state.searchHasMore) loadMore.classList.remove('hidden');
            else loadMore.classList.add('hidden');
        }

        function setSearchSort(sortKey) {
            document.querySelectorAll('.sort-pill').forEach(p => {
                p.className = 'sort-pill h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap bg-droid-surface border border-droid-border text-droid-muted tap-scale';
            });
            const active = document.getElementById(`sort-${sortKey}`);
            if (active) active.className = 'sort-pill h-9 px-4 rounded-full text-xs font-extrabold whitespace-nowrap bg-droid-cyan text-droid-bg tap-scale';

            if (sortKey === 'AIRING') {
                state.searchSort = 'TRENDING_DESC';
                state.searchStatusFilter = 'RELEASING';
            } else {
                state.searchSort = sortKey;
                state.searchStatusFilter = '';
            }
            fetchSearchAnime(true);
        }

        function loadMoreSearch() {
            if (!state.searchHasMore || state.isSearching) return;
            state.searchPage += 1;
            fetchSearchAnime(false);
        }

        function clearSearchInput() {
            document.getElementById('search-input').value = '';
            state.searchQuery = '';
            document.getElementById('search-clear-btn').classList.add('hidden');
            fetchSearchAnime(true);
        }

        function openFilterSheet() {
            renderFormatChips();
            renderStatusChips();
            renderGenreChips();
            openSheet('filter-sheet');
        }

        function closeFilterSheet() {
            closeSheet('filter-sheet');
        }

        // ==========================================
        // FILTER CHIP RENDERERS
        // ==========================================
        const ALL_FORMATS = ['TV', 'MOVIE', 'OVA', 'ONA', 'SPECIAL'];
        const MANGA_FORMATS = ['MANGA', 'NOVEL', 'ONE_SHOT'];
        function getActiveFormats() {
            return (typeof getMediaDomain === 'function' && getMediaDomain() === 'MANGA') ? MANGA_FORMATS : ALL_FORMATS;
        }
        const ALL_STATUSES = ['All', 'Releasing', 'Finished', 'Upcoming'];
        const ALL_GENRES = ['Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror', 'Isekai', 'Harem', 'Reverse Harem', 'Martial Arts', 'Military', 'Magic', 'Demons', 'Vampire', 'Zombies', 'Reincarnation', 'Time Travel', 'Post-Apocalyptic', 'School', 'Seinen', 'Shoujo', 'Shounen', 'Josei', 'Super Power', 'Historical', 'Mahou Shoujo', 'Mecha', 'Music', 'Mystery', 'Parody', 'Police', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Space', 'Sports', 'Supernatural', 'Thriller', 'Tragedy', 'Gender Bending', 'Monster Girls', 'Survival', 'Video Games'];

        function getNSFWEnabled() {
            return localStorage.getItem('dingvault_nsfw_enabled') === 'true';
        }

        function renderFormatChips() {
            const container = document.getElementById('filter-format-chips');
            if (!container) return;
            container.innerHTML = getActiveFormats().map(format => {
                const isSelected = state.searchFormatFilters.includes(format);
                return `<button onclick="toggleFormatFilter('${format}')" class="filter-chip h-9 px-3.5 rounded-full text-xs font-semibold transition-colors ${isSelected ? 'bg-droid-cyan text-droid-bg' : 'bg-droid-bg border border-droid-border text-droid-muted hover:border-droid-cyan/50'}">${format}</button>`;
            }).join('');
        }

        function renderStatusChips() {
            const container = document.getElementById('filter-status-chips');
            if (!container) return;
            container.innerHTML = ALL_STATUSES.map(status => {
                const isSelected = state.searchStatusFilters.includes(status);
                return `<button onclick="toggleStatusFilter('${status}')" class="filter-chip h-9 px-3.5 rounded-full text-xs font-semibold transition-colors ${isSelected ? 'bg-droid-violet text-droid-bg' : 'bg-droid-bg border border-droid-border text-droid-muted hover:border-droid-violet/50'}">${status}</button>`;
            }).join('');
        }

        function renderGenreChips() {
            const container = document.getElementById('filter-genre-chips');
            if (!container) return;
            const genres = [...ALL_GENRES];
            if (getNSFWEnabled()) genres.push('Hentai');
            container.innerHTML = genres.map(genre => {
                const isSelected = state.searchGenreFilters?.includes(genre);
                return `<button onclick="toggleGenreFilter('${genre}')" class="filter-chip h-9 px-3.5 rounded-full text-xs font-semibold transition-colors ${isSelected ? 'bg-droid-rose text-droid-bg' : 'bg-droid-bg border border-droid-border text-droid-muted hover:border-droid-rose/50'}">${genre}</button>`;
            }).join('');
        }

        function toggleFormatFilter(format) {
            const idx = state.searchFormatFilters.indexOf(format);
            if (idx >= 0) state.searchFormatFilters.splice(idx, 1);
            else state.searchFormatFilters.push(format);
            renderFormatChips();
        }

        function toggleStatusFilter(status) {
            if (status === 'All') {
                state.searchStatusFilters = [];
            } else {
                const idx = state.searchStatusFilters.indexOf(status);
                if (idx >= 0) state.searchStatusFilters.splice(idx, 1);
                else state.searchStatusFilters.push(status);
            }
            renderStatusChips();
        }

        function toggleGenreFilter(genre) {
            if (!state.searchGenreFilters) state.searchGenreFilters = [];
            const idx = state.searchGenreFilters.indexOf(genre);
            if (idx >= 0) state.searchGenreFilters.splice(idx, 1);
            else state.searchGenreFilters.push(genre);
            renderGenreChips();
        }

        function resetSearchFilters() {
            state.searchFormatFilters = [];
            state.searchStatusFilters = [];
            state.searchGenreFilters = [];
            state.searchGenreFilter = '';
            state.searchFormatFilter = '';
            state.searchStatusFilter = '';
            renderFormatChips();
            renderStatusChips();
            renderGenreChips();
            updateSearchFilterUI();
            fetchSearchAnime(true);
        }

        function calibrateViewportScale() {
            const root = document.documentElement;
            root.style.fontSize = '16px';
            const computed = parseFloat(getComputedStyle(root).fontSize) || 16;
            const w = Math.min(window.innerWidth || 390, 480);
            let target = 16;
            if (w < 380) {
                target = Math.max(13, (w / 380) * 15.5);
            }
            if (computed > 16.5) {
                // Counteract extreme Android accessibility font scaling while keeping text crisp
                target = Math.min(target, 15 * (16 / computed));
            }
            root.style.fontSize = Math.max(12.5, Math.min(16, target)).toFixed(2) + 'px';
        }
        calibrateViewportScale();
        window.addEventListener('resize', calibrateViewportScale);
        window.addEventListener('orientationchange', calibrateViewportScale);

        function dismissTabNote(tabKey) {
            try {
                const d = JSON.parse(localStorage.getItem('dingvault_dismissed_notes') || '{}');
                d[tabKey] = true;
                localStorage.setItem('dingvault_dismissed_notes', JSON.stringify(d));
            } catch (e) {}
            const el = document.getElementById('note-' + tabKey);
            if (el) el.classList.add('hidden');
        }
        function initTabNotes() {
            try {
                const d = JSON.parse(localStorage.getItem('dingvault_dismissed_notes') || '{}');
                Object.keys(d).forEach(k => {
                    if (d[k]) {
                        const el = document.getElementById('note-' + k);
                        if (el) el.classList.add('hidden');
                    }
                });
            } catch (e) {}
        }
        function isAiringAlertsEnabled() {
            return localStorage.getItem('dingvault_airing_alerts') === 'true';
        }

        function formatAiringCountdown(anime) {
            const ep = anime?.nextAiringEpisode;
            if (!ep || !ep.airingAt) return '';
            const diffSec = ep.airingAt - Math.floor(Date.now() / 1000);
            if (diffSec <= 0) return `Ep ${ep.episode} Aired`;
            const days = Math.floor(diffSec / 86400);
            const hrs = Math.floor((diffSec % 86400) / 3600);
            const mins = Math.floor((diffSec % 3600) / 60);
            const timeStr = days > 0 ? `${days}d ${hrs}h` : (hrs > 0 ? `${hrs}h ${mins}m` : `${Math.max(1, mins)}m`);
            return `Ep ${ep.episode} in ${timeStr}`;
        }

        async function toggleAiringAlerts(enabled) {
            localStorage.setItem('dingvault_airing_alerts', enabled ? 'true' : 'false');
            if (enabled) {
                await scheduleCachedAiringNotifications(true);
            } else {
                await cancelAllScheduledAiringNotifications();
                showSnackbar('Airing Episode Alerts OFF');
            }
        }

        function getAnimeListMapForAirings() {
            if (typeof getMediaDomain === 'function' && getMediaDomain() === 'ANIME') return state.userList || {};
            const uid = state.auth?.viewer?.id;
            const key = uid ? `dingvault_p_user_${uid}_animelist` : 'dingvault_p_guest_animelist';
            try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { return {}; }
        }

        function getUpcomingCachedAirings() {
            const nowSec = Math.floor(Date.now() / 1000);
            return Object.values(getAnimeListMapForAirings())
                .filter(e => e && (e.status === 'WATCHING' || e.status === 'PLANNING') && e.anime?.nextAiringEpisode?.airingAt > nowSec)
                .sort((a, b) => a.anime.nextAiringEpisode.airingAt - b.anime.nextAiringEpisode.airingAt);
        }

        function renderAiringSchedule() {
            const tog = document.getElementById('airing-alerts-toggle');
            if (tog) tog.checked = isAiringAlertsEnabled();
            const box = document.getElementById('airing-schedule-list');
            if (!box) return;

            const nowSec = Math.floor(Date.now() / 1000);
            const tracked = Object.values(state.userList || {})
                .filter(e => e && (e.status === 'WATCHING' || e.status === 'PLANNING') && e.anime)
                .sort((a, b) => {
                    const aAt = a.anime?.nextAiringEpisode?.airingAt > nowSec ? a.anime.nextAiringEpisode.airingAt : Number.MAX_SAFE_INTEGER;
                    const bAt = b.anime?.nextAiringEpisode?.airingAt > nowSec ? b.anime.nextAiringEpisode.airingAt : Number.MAX_SAFE_INTEGER;
                    return aAt - bAt;
                });

            if (tracked.length === 0) {
                box.innerHTML = '<div class="text-[11px] text-droid-muted">No shows in Watching or Plan to Watch yet.</div>';
                return;
            }

            box.innerHTML = tracked.map(e => {
                const anime = e.anime;
                const title = anime.title.english || anime.title.romaji;
                const countdown = formatAiringCountdown(anime);
                let badgeHtml = '';
                if (countdown) {
                    badgeHtml = `<span class="text-droid-cyan font-bold shrink-0">${countdown}</span>`;
                } else if (anime.status === 'NOT_YET_RELEASED' || anime.status === 'RELEASING') {
                    badgeHtml = `<span class="text-droid-amber font-semibold shrink-0">Release date TBA</span>`;
                } else if (anime.status === 'FINISHED') {
                    badgeHtml = `<span class="text-droid-muted shrink-0">Finished airing</span>`;
                } else {
                    badgeHtml = `<span class="text-droid-muted shrink-0">No schedule data</span>`;
                }
                return `<div class="flex items-center justify-between gap-2 bg-droid-surface border border-droid-border rounded-xl px-3 py-2"><span class="text-white font-semibold truncate">${escapeHtml(title)}</span>${badgeHtml}</div>`;
            }).join('');
        }

        async function refreshAiringData() {
            if (!state.isOnline) return;
            const ids = Object.values(state.userList || {})
                .filter(e => e && (e.status === 'WATCHING' || e.status === 'PLANNING') && e.anime?.id)
                .map(e => Number(e.anime.id));
            if (ids.length === 0) return;
            try {
                const data = await aniListGraphQL(`
                    query ($ids: [Int]) {
                        Page(page: 1, perPage: 50) {
                            media(id_in: $ids, type: ANIME) {
                                id
                                status
                                episodes
                                nextAiringEpisode { episode airingAt }
                            }
                        }
                    }
                `, { ids }, false);
                (data.Page?.media || []).forEach(m => {
                    if (state.userList[m.id]?.anime) {
                        state.userList[m.id].anime.nextAiringEpisode = m.nextAiringEpisode || null;
                        if (m.episodes) state.userList[m.id].anime.episodes = m.episodes;
                        if (m.status) state.userList[m.id].anime.status = m.status;
                    }
                });
                saveLocalState();
                renderAiringSchedule();
                if (state.activeTab === 'mylist') renderMyListCards();
            } catch (e) {
                console.warn('Airing refresh skipped:', e);
            }
        }

        async function cancelAllScheduledAiringNotifications() {
            const ln = window.Capacitor?.Plugins?.LocalNotifications;
            try {
                const idSet = new Set(JSON.parse(localStorage.getItem('dingvault_scheduled_notif_ids') || '[]').map(Number));
                if (ln && typeof ln.getPending === 'function') {
                    const pending = await ln.getPending();
                    (pending?.notifications || []).forEach(n => { if (n?.id != null) idSet.add(Number(n.id)); });
                }
                if (ln && idSet.size > 0) {
                    await ln.cancel({ notifications: Array.from(idSet).map(id => ({ id })) });
                }
            } catch (e) {}
            localStorage.removeItem('dingvault_scheduled_notif_ids');
        }

        async function scheduleCachedAiringNotifications(showToast = false) {
            if (showToast) await refreshAiringData();
            renderAiringSchedule();
            if (!isAiringAlertsEnabled()) return;
            const upcoming = getUpcomingCachedAirings();
            const ln = window.Capacitor?.Plugins?.LocalNotifications;
            if (!ln) {
                if (showToast) showSnackbar(`Cached ${upcoming.length} airing alerts (Android notifications active on device)`);
                return;
            }
            try {
                const perm = await ln.checkPermissions();
                if (perm?.display !== 'granted') {
                    const req = await ln.requestPermissions();
                    if (req?.display !== 'granted') return;
                }
                const notifications = upcoming.slice(0, 20).map(e => {
                    const title = e.anime.title.english || e.anime.title.romaji;
                    const epNum = e.anime.nextAiringEpisode.episode;
                    const fireAt = new Date(e.anime.nextAiringEpisode.airingAt * 1000);
                    return {
                        id: (Number(e.anime.id) * 100 + Number(epNum)) % 2147483647,
                        title: `New Episode Airing: ${title}`,
                        body: `Episode ${epNum} is now airing!`,
                        schedule: { at: fireAt, allowWhileIdle: true },
                        smallIcon: 'ic_launcher',
                        autoCancel: true,
                        ongoing: false
                    };
                });
                await cancelAllScheduledAiringNotifications();
                if (notifications.length > 0) {
                    await ln.schedule({ notifications });
                    localStorage.setItem('dingvault_scheduled_notif_ids', JSON.stringify(notifications.map(n => n.id)));
                }
                if (showToast) showSnackbar(`Scheduled ${notifications.length} native episode alerts`, false, 'ALERTS');
            } catch (err) {
                console.warn('Airing schedule error:', err);
            }
        }

        function renderLocalWatchStats() {
            renderAiringSchedule();
            const isManga = (typeof getMediaDomain === 'function') && getMediaDomain() === 'MANGA';
            const entries = Object.values(state.userList || {}).filter(e => e && e.status && e.status !== 'NONE');

            let totalEps = 0;
            let totalMinutes = 0;
            let scoredSum = 0;
            let scoredCount = 0;
            const statusCounts = { WATCHING: 0, COMPLETED: 0, PLANNING: 0, PAUSED: 0, DROPPED: 0 };
            const scoreBuckets = { 1:0, 2:0, 3:0, 4:0, 5:0, 6:0, 7:0, 8:0, 9:0, 10:0 };
            const genreCounts = {};

            entries.forEach(e => {
                const prog = Number(e.progress) || 0;
                totalEps += prog;
                const dur = Number(e.anime?.duration) || 24;
                totalMinutes += prog * dur;

                const st = e.status;
                if (statusCounts[st] !== undefined) statusCounts[st]++;

                const sc = Number(e.score) || 0;
                if (sc > 0) {
                    scoredSum += sc;
                    scoredCount++;
                    const bucket = Math.min(10, Math.max(1, Math.round(sc)));
                    scoreBuckets[bucket]++;
                }

                (e.anime?.genres || []).forEach(g => {
                    genreCounts[g] = (genreCounts[g] || 0) + 1;
                });
            });

            const headEl = document.getElementById('local-stats-heading');
            const badge = document.getElementById('local-stats-total-badge');
            const epsEl = document.getElementById('stat-episodes-val');
            const epsLbl = document.getElementById('stat-episodes-lbl');
            const timeEl = document.getElementById('stat-time-val');
            const timeLbl = document.getElementById('stat-time-lbl');
            const meanEl = document.getElementById('stat-mean-score-val');
            const compEl = document.getElementById('stat-completed-val');

            if (headEl) headEl.textContent = isManga ? 'Local Read Stats' : 'Local Watch Stats';
            if (badge) badge.textContent = `${entries.length} titles`;
            if (epsEl) epsEl.textContent = String(totalEps);
            if (epsLbl) epsLbl.textContent = isManga ? 'Chapters' : 'Episodes';

            if (timeEl && timeLbl) {
                if (isManga) {
                    const estPages = totalEps * 18;
                    timeEl.textContent = estPages >= 1000 ? `${(estPages / 1000).toFixed(1)}k` : String(estPages);
                    timeLbl.textContent = 'Est. Pages';
                } else {
                    const hrs = Math.round(totalMinutes / 60);
                    timeEl.textContent = hrs >= 48 ? `${(hrs / 24).toFixed(1)}d` : `${hrs}h`;
                    timeLbl.textContent = hrs >= 48 ? `${hrs} hrs` : 'Watch Time';
                }
            }

            if (meanEl) meanEl.textContent = scoredCount > 0 ? (scoredSum / scoredCount).toFixed(1) : '—';
            if (compEl) compEl.textContent = String(statusCounts.COMPLETED);

            // Render multi-segment Status Breakdown Bar
            const stBar = document.getElementById('local-stats-status-bar');
            const stLeg = document.getElementById('local-stats-status-legend');
            const compRate = document.getElementById('stat-completion-rate');
            const totalCount = entries.length;
            if (compRate) {
                const rate = totalCount > 0 ? Math.round((statusCounts.COMPLETED / totalCount) * 100) : 0;
                compRate.textContent = `${rate}% done`;
            }
            if (stBar && stLeg) {
                const segs = [
                    { key: 'WATCHING', label: isManga ? 'Reading' : 'Watching', color: 'bg-droid-green', dot: '#34d399' },
                    { key: 'COMPLETED', label: 'Completed', color: 'bg-droid-cyan', dot: '#3db4f2' },
                    { key: 'PLANNING', label: isManga ? 'Plan to Read' : 'Planning', color: 'bg-droid-violet', dot: '#8b5cf6' },
                    { key: 'PAUSED', label: 'Paused', color: 'bg-droid-amber', dot: '#fbbf24' },
                    { key: 'DROPPED', label: 'Dropped', color: 'bg-droid-rose', dot: '#fb7185' }
                ];
                if (totalCount === 0) {
                    stBar.innerHTML = '';
                    stLeg.innerHTML = '<span>No titles in library yet</span>';
                } else {
                    stBar.innerHTML = segs.filter(s => statusCounts[s.key] > 0).map(s => {
                        const w = Math.max(4, Math.round((statusCounts[s.key] / totalCount) * 100));
                        return `<div class="${s.color} h-full" style="width:${w}%"></div>`;
                    }).join('');
                    stLeg.innerHTML = segs.filter(s => statusCounts[s.key] > 0).map(s =>
                        `<span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full" style="background:${s.dot}"></span>${s.label} <strong class="text-white">${statusCounts[s.key]}</strong></span>`
                    ).join('');
                }
            }

            // Render 1-10 Score Distribution Histogram
            const scoreBox = document.getElementById('local-stats-scores');
            const ratedBadge = document.getElementById('stat-rated-count');
            if (ratedBadge) ratedBadge.textContent = `${scoredCount} rated`;
            if (scoreBox) {
                const maxBucket = Math.max(1, ...Object.values(scoreBuckets));
                scoreBox.innerHTML = [1,2,3,4,5,6,7,8,9,10].map(n => {
                    const cnt = scoreBuckets[n];
                    const hPct = cnt > 0 ? Math.max(16, Math.round((cnt / maxBucket) * 100)) : 6;
                    const barCls = cnt > 0 ? 'bg-gradient-to-t from-droid-cyan to-droid-violet' : 'bg-droid-border/60';
                    return `<div class="flex-1 flex flex-col items-center justify-end h-full gap-1"><div class="w-full flex-1 flex items-end"><div class="w-full rounded-t ${barCls}" style="height:${hPct}%" title="Score ${n}: ${cnt}"></div></div><span class="text-[9px] font-bold ${cnt > 0 ? 'text-white' : 'text-droid-muted'}">${n}</span></div>`;
                }).join('');
            }

            // Render Top Genres Distribution
            const genBox = document.getElementById('local-stats-genres');
            if (genBox) {
                const topGenres = Object.entries(genreCounts).sort((a, b) => b[1] - a[1]).slice(0, 6);
                if (topGenres.length === 0) {
                    genBox.innerHTML = '<div class="text-[11px] text-droid-muted">Add titles to My List to see genre breakdown.</div>';
                } else {
                    const maxVal = topGenres[0][1] || 1;
                    genBox.innerHTML = topGenres.map(([g, cnt]) => {
                        const pct = Math.max(12, Math.round((cnt / maxVal) * 100));
                        return `<div class="space-y-0.5"><div class="flex justify-between text-[11px]"><span class="text-white font-semibold">${g}</span><span class="text-droid-cyan font-bold">${cnt}</span></div><div class="w-full h-1.5 rounded-full bg-droid-surface overflow-hidden"><div class="h-full rounded-full bg-gradient-to-r from-droid-cyan to-droid-violet" style="width:${pct}%"></div></div></div>`;
                    }).join('');
                }
            }
        }

        function openSettingsSubLayer(layerKey, titleText) {
            if (layerKey === 'tracking' && typeof renderLocalWatchStats === 'function') renderLocalWatchStats();
            const root = document.getElementById('settings-layer-root');
            const backBtn = document.getElementById('settings-back-btn');
            const titleEl = document.getElementById('settings-sheet-title');
            if (root) root.classList.add('hidden');
            document.querySelectorAll('.settings-sublayer').forEach(el => el.classList.add('hidden'));
            const target = document.getElementById('settings-layer-' + layerKey);
            if (target) target.classList.remove('hidden');
            if (backBtn) backBtn.classList.remove('hidden');
            if (titleEl) titleEl.textContent = titleText || 'Settings';
        }

        function backToSettingsRoot() {
            const root = document.getElementById('settings-layer-root');
            const backBtn = document.getElementById('settings-back-btn');
            const titleEl = document.getElementById('settings-sheet-title');
            document.querySelectorAll('.settings-sublayer').forEach(el => el.classList.add('hidden'));
            if (root) root.classList.remove('hidden');
            if (backBtn) backBtn.classList.add('hidden');
            if (titleEl) titleEl.textContent = 'App Settings';
        }

