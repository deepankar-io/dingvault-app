        // ==========================================
        // SEPARATE ANIME & MANGA/MANHWA/MANHUA SPACES
        // ==========================================
        function getMediaDomain() {
            return localStorage.getItem('dingvault_media_domain') || 'ANIME';
        }

        function getActiveProfileId() {
            const uid = state.auth?.viewer?.id;
            if (uid) return `user_${uid}`;
            return localStorage.getItem('dingvault_active_profile') || 'guest';
        }
        function getProfileRegistry() {
            try {
                const raw = JSON.parse(localStorage.getItem('dingvault_profiles') || '[]').filter(p => p?.id === 'guest' || p?.id?.startsWith('user_'));
                if (!raw.some(p => p.id === 'guest')) raw.unshift({ id: 'guest', name: 'Guest Mode', type: 'local' });
                return raw;
            } catch (e) { return [{ id: 'guest', name: 'Guest Mode', type: 'local' }]; }
        }
        function saveProfileRegistry(list) { localStorage.setItem('dingvault_profiles', JSON.stringify(list)); }
        function migrateLegacyGuestStorageOnce() {
            if (localStorage.getItem('dingvault_v3_profile_migrated')) return;
            [['dingvault_v2_userlist','dingvault_p_guest_animelist'],['dingvault_v2_tasteseeds','dingvault_p_guest_animeseeds'],['dingvault_mangalist_guest','dingvault_p_guest_mangalist'],['dingvault_mangaseeds_guest','dingvault_p_guest_mangaseeds']].forEach(([o,n]) => {
                const v = localStorage.getItem(o); if (v && !localStorage.getItem(n)) localStorage.setItem(n, v);
            });
            localStorage.setItem('dingvault_v3_profile_migrated', '1');
        }
        function getScopedStorageKeys() {
            migrateLegacyGuestStorageOnce();
            const pid = getActiveProfileId();
            return { list: `dingvault_p_${pid}_animelist`, seeds: `dingvault_p_${pid}_animeseeds` };
        }
        function getMangaStorageKeys() {
            migrateLegacyGuestStorageOnce();
            const pid = getActiveProfileId();
            return { list: `dingvault_p_${pid}_mangalist`, seeds: `dingvault_p_${pid}_mangaseeds` };
        }
        function switchProfile(targetId) {
            saveLocalState();
            localStorage.setItem('dingvault_active_profile', targetId);
            if (targetId.startsWith('user_')) {
                try {
                    const savedAuth = JSON.parse(localStorage.getItem(`dingvault_p_${targetId}_auth`) || 'null');
                    state.auth = savedAuth;
                } catch (e) { state.auth = null; }
            } else {
                state.auth = null;
            }
            loadDomainListsFromStorage(getMediaDomain());
            try {
                const qRaw = localStorage.getItem(getScopedQueueKey());
                state.syncQueue = qRaw ? JSON.parse(qRaw) : [];
            } catch (e) { state.syncQueue = []; }
            saveLocalState();
            syncMediaDomainUI();
            if (typeof renderTasteSeedsStrip === 'function') renderTasteSeedsStrip();
            if (typeof updateMyListBadges === 'function') updateMyListBadges();
            if (typeof updateAccountUI === 'function') updateAccountUI();
            if (typeof renderProfileManagerUI === 'function') renderProfileManagerUI();
            if (typeof scheduleCachedAiringNotifications === 'function') scheduleCachedAiringNotifications(false);
            refreshCurrentDomainViews();
            if (state.auth?.token && state.syncQueue.length > 0 && typeof flushSyncQueue === 'function') flushSyncQueue();
            const p = getProfileRegistry().find(x => x.id === targetId);
            showSnackbar(`Switched to ${p ? p.name : 'Profile'}`);
        }
        function setConflictRule(rule) {
            localStorage.setItem('dingvault_conflict_rule', rule === 'LOCAL' ? 'LOCAL' : 'CLOUD');
            renderProfileManagerUI();
            showSnackbar(rule === 'LOCAL' ? 'Conflict rule: Local Device wins' : 'Conflict rule: AniList Cloud wins');
        }
        async function mergeGuestScratchpadToAniList() {
            const uid = state.auth?.viewer?.id;
            if (!state.auth?.token || !uid) { showSnackbar('Log in with AniList first', true); return; }
            const gAnime = JSON.parse(localStorage.getItem('dingvault_p_guest_animelist') || '{}');
            const gManga = JSON.parse(localStorage.getItem('dingvault_p_guest_mangalist') || '{}');
            const activeDom = getMediaDomain();
            const uAnimeKey = `dingvault_p_user_${uid}_animelist`;
            const uMangaKey = `dingvault_p_user_${uid}_mangalist`;
            const uAnime = activeDom === 'ANIME' ? { ...state.userList } : JSON.parse(localStorage.getItem(uAnimeKey) || '{}');
            const uManga = activeDom === 'MANGA' ? { ...state.userList } : JSON.parse(localStorage.getItem(uMangaKey) || '{}');

            const newAnime = Object.values(gAnime).filter(e => e && e.status && e.status !== 'NONE' && (!uAnime[e.anime.id] || uAnime[e.anime.id].status === 'NONE'));
            const newManga = Object.values(gManga).filter(e => e && e.status && e.status !== 'NONE' && (!uManga[e.anime.id] || uManga[e.anime.id].status === 'NONE'));
            const totalNew = newAnime.length + newManga.length;
            const totalGuest = Object.values(gAnime).filter(e => e?.status && e.status !== 'NONE').length + Object.values(gManga).filter(e => e?.status && e.status !== 'NONE').length;

            if (!totalGuest) { showSnackbar('Guest scratchpad is empty'); return; }
            if (!totalNew) { showSnackbar('All Guest scratchpad titles are already on your AniList!'); return; }
            if (!confirm(`Add ${totalNew} new Guest title(s) (${newAnime.length} Anime, ${newManga.length} Manga) to your AniList? (${totalGuest - totalNew} already on AniList will be skipped)`)) return;

            for (const e of newAnime) {
                uAnime[e.anime.id] = { ...e, updatedAt: Date.now() };
                if (activeDom === 'ANIME') state.userList[e.anime.id] = uAnime[e.anime.id];
                if (typeof pushEntryToAniList === 'function') await pushEntryToAniList(e.anime.id);
                await new Promise(r => setTimeout(r, 700));
            }
            localStorage.setItem(uAnimeKey, JSON.stringify(uAnime));

            const prevListSnapshot = state.userList;
            for (const e of newManga) {
                uManga[e.anime.id] = { ...e, updatedAt: Date.now() };
                if (activeDom === 'MANGA') state.userList[e.anime.id] = uManga[e.anime.id];
                else state.userList = uManga;
                if (typeof pushEntryToAniList === 'function') await pushEntryToAniList(e.anime.id);
                await new Promise(r => setTimeout(r, 700));
            }
            if (activeDom !== 'MANGA') state.userList = prevListSnapshot;
            localStorage.setItem(uMangaKey, JSON.stringify(uManga));

            saveLocalState();
            if (typeof refreshActiveTabUI === 'function') refreshActiveTabUI();
            showSnackbar(`Added ${totalNew} new title(s) to AniList (${totalGuest - totalNew} skipped)`, false, 'SYNCED');
        }
        function renderProfileManagerUI() {
            const pid = getActiveProfileId();
            const reg = getProfileRegistry();
            const active = reg.find(p => p.id === pid) || reg[0];
            const mRow = document.getElementById('merge-guest-row');
            if (mRow) {
                const hasG = Object.keys(JSON.parse(localStorage.getItem('dingvault_p_guest_animelist') || '{}')).length + Object.keys(JSON.parse(localStorage.getItem('dingvault_p_guest_mangalist') || '{}')).length > 0;
                mRow.classList.toggle('hidden', !(state.auth?.token && hasG));
            }
            const badge = document.getElementById('active-profile-badge');
            if (badge && active) badge.textContent = active.name;
            const listEl = document.getElementById('profile-pills-list');
            if (listEl) {
                listEl.innerHTML = reg.filter(p => p.id === 'guest' || p.id === pid).map(p => {
                    const isAct = p.id === pid;
                    const isSavedUser = p.id.startsWith('user_');
                    const cls = isAct
                        ? 'px-3 py-1.5 rounded-xl text-[11px] font-extrabold bg-droid-cyan text-droid-bg tap-scale inline-flex items-center gap-1.5'
                        : 'px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-droid-bg border border-droid-border text-droid-muted tap-scale inline-flex items-center gap-1.5';
                    const delBtn = isSavedUser ? `<span onclick="event.stopPropagation(); removeSavedAniListAccount('${p.id}')" class="ml-0.5 px-1 rounded bg-black/20 hover:bg-droid-rose hover:text-white text-[10px]">✕</span>` : '';
                    return `<button type="button" onclick="switchProfile('${p.id}')" class="${cls}"><span>${p.name}</span>${delBtn}</button>`;
                }).join('');
            }
            const rule = localStorage.getItem('dingvault_conflict_rule') || 'CLOUD';
            const cBtn = document.getElementById('conflict-btn-CLOUD');
            const lBtn = document.getElementById('conflict-btn-LOCAL');
            if (cBtn && lBtn) {
                cBtn.className = rule === 'CLOUD' ? 'px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-droid-cyan text-droid-bg' : 'px-2.5 py-1 rounded-lg text-[10px] font-bold text-droid-muted';
                lBtn.className = rule === 'LOCAL' ? 'px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-droid-cyan text-droid-bg' : 'px-2.5 py-1 rounded-lg text-[10px] font-bold text-droid-muted';
            }
        }
        function removeSavedAniListAccount(targetId) {
            if (!targetId || !targetId.startsWith('user_')) return;
            const reg = getProfileRegistry();
            const target = reg.find(p => p.id === targetId);
            const pName = target ? target.name : targetId;
            if (!confirm(`⚠️ Remove saved AniList account "${pName}" from this device?\n\nThis permanently deletes its saved token, cached lists, and any unsynced offline edits.`)) return;
            ['auth','animelist','animeseeds','mangalist','mangaseeds','syncqueue'].forEach(k => localStorage.removeItem(`dingvault_p_${targetId}_${k}`));
            saveProfileRegistry(reg.filter(p => p.id !== targetId));
            if (getActiveProfileId() === targetId) switchProfile('guest');
            else renderProfileManagerUI();
            showSnackbar(`Removed saved account "${pName}"`);
        }

        function deleteLocalProfile(targetId) {
            if (!targetId || !targetId.startsWith('local_')) return;
            const reg = getProfileRegistry();
            const target = reg.find(p => p.id === targetId);
            const pName = target ? target.name : targetId;
            if (!confirm(`⚠️ WARNING: Delete local profile "${pName}"?\n\nThis will permanently erase all Anime & Manga lists and Taste Seeds inside "${pName}". Guest Mode and AniList accounts will NOT be affected.`)) return;
            ['animelist','animeseeds','mangalist','mangaseeds','syncqueue'].forEach(k => localStorage.removeItem(`dingvault_p_${targetId}_${k}`));
            saveProfileRegistry(reg.filter(p => p.id !== targetId));
            if (getActiveProfileId() === targetId) switchProfile('guest');
            else renderProfileManagerUI();
            showSnackbar(`Deleted local profile "${pName}"`);
        }

        function clearGuestProfileData() {
            if (!confirm('⚠️ WARNING: Clear all Guest Mode data?\n\nThis will permanently erase all local Anime & Manga lists and Taste Seeds stored in Guest Mode on this device. Your AniList account and other local profiles will NOT be affected.')) return;
            ['animelist','animeseeds','mangalist','mangaseeds','syncqueue'].forEach(k => localStorage.removeItem(`dingvault_p_guest_${k}`));
            if (getActiveProfileId() === 'guest') {
                state.userList = {};
                state.tasteSeeds = [];
                state.syncQueue = [];
                updateMyListBadges();
                if (typeof renderTasteSeedsStrip === 'function') renderTasteSeedsStrip();
                if (typeof refreshActiveTabUI === 'function') refreshActiveTabUI();
            }
            showSnackbar('Guest Mode data cleared');
        }
        function createLocalProfile(rawName) {
            const name = (rawName || '').trim();
            if (!name) { showSnackbar('Enter a profile name', true); return; }
            const reg = getProfileRegistry();
            const id = 'local_' + Date.now();
            reg.push({ id, name, type: 'local' });
            saveProfileRegistry(reg);
            switchProfile(id);
        }

        function persistActiveDomainLists() {
            try {
                const domain = getMediaDomain();
                if (domain === 'MANGA') {
                    const mk = getMangaStorageKeys();
                    localStorage.setItem(mk.list, JSON.stringify(state.userList || {}));
                    localStorage.setItem(mk.seeds, JSON.stringify(state.tasteSeeds || []));
                } else {
                    const ak = getScopedStorageKeys();
                    localStorage.setItem(ak.list, JSON.stringify(state.userList || {}));
                    localStorage.setItem(ak.seeds, JSON.stringify(state.tasteSeeds || []));
                }
            } catch (e) {}
        }

        function loadDomainListsFromStorage(domain) {
            try {
                if (domain === 'MANGA') {
                    const mk = getMangaStorageKeys();
                    state.userList = JSON.parse(localStorage.getItem(mk.list) || '{}');
                    state.tasteSeeds = JSON.parse(localStorage.getItem(mk.seeds) || '[]');
                } else {
                    const ak = getScopedStorageKeys();
                    const rawA = JSON.parse(localStorage.getItem(ak.list) || '{}');
                    Object.keys(rawA).forEach(k => { if (['MANGA', 'NOVEL', 'ONE_SHOT'].includes(rawA[k]?.anime?.format)) delete rawA[k]; });
                    state.userList = rawA;
                    state.tasteSeeds = (JSON.parse(localStorage.getItem(ak.seeds) || '[]')).filter(s => !['MANGA', 'NOVEL', 'ONE_SHOT'].includes(s?.format));
                }
            } catch (e) {
                state.userList = {};
                state.tasteSeeds = [];
            }
        }

        function syncMediaDomainUI() {
            const domain = getMediaDomain();
            const aBtn = document.getElementById('domain-btn-ANIME');
            const mBtn = document.getElementById('domain-btn-MANGA');
            if (aBtn && mBtn) {
                if (domain === 'MANGA') {
                    mBtn.className = 'px-3 py-1 rounded-full text-[11px] font-extrabold bg-droid-violet text-white transition-colors tap-scale';
                    aBtn.className = 'px-3 py-1 rounded-full text-[11px] font-bold text-droid-muted transition-colors tap-scale';
                } else {
                    aBtn.className = 'px-3 py-1 rounded-full text-[11px] font-extrabold bg-droid-cyan text-droid-bg transition-colors tap-scale';
                    mBtn.className = 'px-3 py-1 rounded-full text-[11px] font-bold text-droid-muted transition-colors tap-scale';
                }
            }
            const originRow = document.getElementById('manga-origin-row');
            if (originRow) {
                if (domain === 'MANGA') {
                    originRow.classList.remove('hidden');
                    const curOrigin = state.mangaOriginFilter || 'ALL';
                    document.querySelectorAll('.origin-pill').forEach(p => {
                        p.className = 'origin-pill px-3 py-1 rounded-full text-[11px] font-semibold bg-droid-surface border border-droid-border text-droid-muted tap-scale';
                    });
                    const activeOriginBtn = document.getElementById('origin-pill-' + curOrigin);
                    if (activeOriginBtn) activeOriginBtn.className = 'origin-pill px-3 py-1 rounded-full text-[11px] font-extrabold bg-droid-violet text-white tap-scale';
                } else {
                    originRow.classList.add('hidden');
                }
            }
            const searchInput = document.getElementById('search-input');
            const dnaTitle = document.getElementById('dna-card-title');
            if (dnaTitle) dnaTitle.textContent = domain === 'MANGA' ? 'Your Manga / Manhwa DNA' : 'Your Anime DNA';
            const seedsTitle = document.getElementById('seeds-card-title');
            if (seedsTitle) seedsTitle.textContent = domain === 'MANGA' ? 'Taste Seeds (Pick Manga You Love)' : 'Taste Seeds (Pick Anime You Love)';
            const isM = domain === 'MANGA';
            if (searchInput) {
                searchInput.placeholder = isM
                    ? 'Search manga, manhwa, or manhua...'
                    : 'Search anime name to save to AniList...';
            }
            const lblW = document.getElementById('lbl-WATCHING');
            if (lblW) lblW.textContent = isM ? 'Reading' : 'Watching';
            const lblP = document.getElementById('lbl-PLANNING');
            if (lblP) lblP.textContent = isM ? 'Plan to Read' : 'Plan to Watch';
            const optW = document.getElementById('opt-status-WATCHING');
            if (optW) optW.textContent = isM ? 'Reading' : 'Watching';
            const optP = document.getElementById('opt-status-PLANNING');
            if (optP) optP.textContent = isM ? 'Plan to Read' : 'Plan to Watch';
            const stLbl = document.getElementById('sheet-status-label');
            if (stLbl) stLbl.textContent = isM ? 'Read Status' : 'Watch Status';
            const fStatLbl = document.getElementById('filter-status-label');
            if (fStatLbl) fStatLbl.textContent = isM ? 'Publishing Status' : 'Airing Status';
            const moodShort = document.getElementById('mood-SHORT');
            if (moodShort) moodShort.textContent = isM ? '📚 Long (200+ Chs)' : '⚡ Short (≤13 Eps)';
            const moodMovies = document.getElementById('mood-MOVIES');
            if (moodMovies) moodMovies.textContent = isM ? '✅ Completed' : '🎬 Movies';
            const prLbl = document.getElementById('sheet-progress-label');
            if (prLbl) prLbl.textContent = isM ? 'Chapters Read' : 'Episodes Watched';
            const noteMyList = document.getElementById('note-mylist');
            if (noteMyList) {
                const sp = noteMyList.querySelector('span');
                if (sp) sp.innerHTML = isM
                    ? '<strong class="text-droid-cyan">Your Library:</strong> Track chapters, rate titles, and filter or sort your personal list.'
                    : '<strong class="text-droid-cyan">Your Library:</strong> Track episodes, rate titles, and filter or sort your personal list.';
            }
        }

        function refreshCurrentDomainViews() {
            state.recommendations = [];
            if (state.activeTab === 'foryou') {
                runTasteRecommendationEngine(false);
            } else if (state.activeTab === 'search') {
                state.isSearching = false;
                fetchSearchAnime(true);
            } else if (state.activeTab === 'mylist') {
                renderMyListCards();
            } else if (typeof refreshActiveTabUI === 'function') {
                refreshActiveTabUI();
            }
        }

        function setMangaOriginFilter(origin) {
            state.mangaOriginFilter = origin;
            document.querySelectorAll('.origin-pill').forEach(p => {
                p.className = 'origin-pill px-3 py-1 rounded-full text-[11px] font-semibold bg-droid-surface border border-droid-border text-droid-muted tap-scale';
            });
            const active = document.getElementById('origin-pill-' + origin);
            if (active) active.className = 'origin-pill px-3 py-1 rounded-full text-[11px] font-extrabold bg-droid-violet text-white tap-scale';
            refreshCurrentDomainViews();
        }

        function switchMediaDomain(newDomain) {
            const current = getMediaDomain();
            if (current === newDomain) return;
            persistActiveDomainLists();
            localStorage.setItem('dingvault_media_domain', newDomain);
            state.mangaOriginFilter = 'ALL';
            state.searchFormatFilters = [];
            state.myListFormatFilters = [];
            loadDomainListsFromStorage(newDomain);
            syncMediaDomainUI();
            if (typeof renderTasteSeedsStrip === 'function') renderTasteSeedsStrip();
            if (typeof updateMyListBadges === 'function') updateMyListBadges();
            refreshCurrentDomainViews();
            showSnackbar(newDomain === 'MANGA' ? 'Switched to Manga / Manhwa / Manhua' : 'Switched to Anime');
        }

        function isDataSaverEnabled() {
            return localStorage.getItem('dingvault_data_saver') === 'true';
        }
        function toggleDataSaver(enabled) {
            localStorage.setItem('dingvault_data_saver', enabled ? 'true' : 'false');
            showSnackbar(enabled ? 'Data Saver Mode ON (medium covers, no banners)' : 'Data Saver Mode OFF');
            if (typeof refreshActiveTabUI === 'function') refreshActiveTabUI();
        }
        function getCoverUrl(anime) {
            if (!anime?.coverImage) return '';
            return isDataSaverEnabled()
                ? (anime.coverImage.large || anime.coverImage.extraLarge || '')
                : (anime.coverImage.extraLarge || anime.coverImage.large || '');
        }
        function getBannerUrl(anime) {
            if (isDataSaverEnabled()) return '';
            return anime?.bannerImage || '';
        }

        function openAppSettingsSheet() {
            backToSettingsRoot();
            openSheet('app-settings-sheet');
            const t = document.getElementById('nsfw-toggle');
            if (t) t.checked = localStorage.getItem('dingvault_nsfw_enabled') === 'true';
            const ds = document.getElementById('data-saver-toggle');
            if (ds) ds.checked = isDataSaverEnabled();
            renderDiagnosticsPanel();
        }

        function closeAppSettingsSheet() {
            closeSheet('app-settings-sheet');
        }

        function toggleNSFW(enabled) {
            localStorage.setItem('dingvault_nsfw_enabled', enabled ? 'true' : 'false');
        }


        function applySearchFilters() {
            state.searchFormatFilter = state.searchFormatFilters.length === 1 ? state.searchFormatFilters[0] : '';
            state.searchStatusFilter = state.searchStatusFilters.length === 1 ? state.searchStatusFilters[0] : '';
            state.searchGenreFilter = state.searchGenreFilters?.length === 1 ? state.searchGenreFilters[0] : '';
            const hasFilters = (state.searchFormatFilters?.length || 0) + (state.searchStatusFilters?.length || 0) + (state.searchGenreFilters?.length || 0) > 0;
            if (hasFilters && state.searchSort === 'TRENDING_DESC') {
                state.searchSort = 'POPULARITY_DESC';
                document.querySelectorAll('.sort-pill').forEach(p => {
                    p.className = p.id === 'sort-POPULARITY_DESC'
                        ? 'sort-pill h-9 px-4 rounded-full text-xs font-extrabold whitespace-nowrap bg-droid-cyan text-droid-bg tap-scale'
                        : 'sort-pill h-9 px-4 rounded-full text-xs font-semibold whitespace-nowrap bg-droid-surface border border-droid-border text-droid-muted tap-scale';
                });
            }
            updateSearchFilterUI();
            closeFilterSheet();
            fetchSearchAnime(true);
        }


        // ==========================================
        // FOR YOU ISOLATED FILTER SHEET HANDLERS
        // ==========================================
        let _fyTempMatchEnabled = false;
        let _fyTempHideInList = false;
        let _fyTempGenres = [];

        function openForYouFilterSheet() {
            _fyTempMatchEnabled = Boolean(state.recMatchEnabled);
            _fyTempHideInList = Boolean(state.recHideInList);
            _fyTempGenres = [...(state.recGenreFilters || [])];
            const minM = Number(state.recMinMatch || 75);
            const slider = document.getElementById('fy-match-slider');
            const badge = document.getElementById('fy-match-badge');
            if (slider) slider.value = String(minM);
            if (badge) badge.textContent = minM + '%';
            syncForYouMatchToggleUI();
            syncForYouHideToggleUI();
            renderForYouGenreChips();
            openSheet('foryou-filter-sheet');
        }

        function toggleForYouMatchEnabledUI() {
            _fyTempMatchEnabled = !_fyTempMatchEnabled;
            syncForYouMatchToggleUI();
        }

        function syncForYouMatchToggleUI() {
            const btn = document.getElementById('fy-match-toggle-btn');
            const knob = document.getElementById('fy-match-toggle-knob');
            const wrap = document.getElementById('fy-match-slider-wrap');
            if (!btn || !knob) return;
            if (_fyTempMatchEnabled) {
                btn.className = 'shrink-0 w-12 h-7 rounded-full bg-droid-cyan p-1 transition-colors flex items-center';
                knob.className = 'w-5 h-5 rounded-full bg-droid-bg translate-x-5 transition-transform';
                if (wrap) wrap.className = 'space-y-1.5 opacity-100 transition-opacity';
            } else {
                btn.className = 'shrink-0 w-12 h-7 rounded-full bg-droid-surfaceLight border border-droid-border p-1 transition-colors flex items-center';
                knob.className = 'w-5 h-5 rounded-full bg-droid-muted transition-transform';
                if (wrap) wrap.className = 'space-y-1.5 opacity-45 pointer-events-none transition-opacity';
            }
        }

        function closeForYouFilterSheet() {
            closeSheet('foryou-filter-sheet');
        }

        function toggleForYouHideInListUI() {
            _fyTempHideInList = !_fyTempHideInList;
            syncForYouHideToggleUI();
        }

        function syncForYouHideToggleUI() {
            const btn = document.getElementById('fy-hide-inlist-btn');
            const knob = document.getElementById('fy-hide-inlist-knob');
            if (!btn || !knob) return;
            if (_fyTempHideInList) {
                btn.className = 'shrink-0 w-12 h-7 rounded-full bg-droid-cyan p-1 transition-colors flex items-center';
                knob.className = 'w-5 h-5 rounded-full bg-droid-bg translate-x-5 transition-transform';
            } else {
                btn.className = 'shrink-0 w-12 h-7 rounded-full bg-droid-surfaceLight border border-droid-border p-1 transition-colors flex items-center';
                knob.className = 'w-5 h-5 rounded-full bg-droid-muted transition-transform';
            }
        }

        function toggleForYouGenreTemp(genre) {
            const idx = _fyTempGenres.indexOf(genre);
            if (idx >= 0) _fyTempGenres.splice(idx, 1);
            else _fyTempGenres.push(genre);
            renderForYouGenreChips();
        }

        function renderForYouGenreChips() {
            const box = document.getElementById('fy-genre-chips');
            if (!box) return;
            const list = (typeof getNSFWEnabled === 'function' && getNSFWEnabled()) ? [...ALL_GENRES, 'Hentai'] : ALL_GENRES;
            box.innerHTML = list.map(g => {
                const active = _fyTempGenres.includes(g);
                return `<button type="button" onclick="toggleForYouGenreTemp('${g.replace(/'/g, "\'")}')" class="h-8 px-3 rounded-full text-xs font-semibold transition-colors ${active ? 'bg-droid-cyan text-droid-bg font-extrabold' : 'bg-droid-bg border border-droid-border text-droid-muted'}">${g}</button>`;
            }).join('');
        }

        function applyForYouFilters() {
            const slider = document.getElementById('fy-match-slider');
            state.recMatchEnabled = _fyTempMatchEnabled;
            state.recMinMatch = slider ? Number(slider.value) : 75;
            state.recHideInList = _fyTempHideInList;
            state.recGenreFilters = [..._fyTempGenres];
            updateForYouFilterUI();
            closeForYouFilterSheet();
            setRecMood(state.recMood || 'ALL');
        }

        function resetForYouFilters() {
            state.recMatchEnabled = false;
            state.recMinMatch = 75;
            state.recHideInList = false;
            state.recGenreFilters = [];
            _fyTempMatchEnabled = false;
            _fyTempHideInList = false;
            _fyTempGenres = [];
            const slider = document.getElementById('fy-match-slider');
            const badge = document.getElementById('fy-match-badge');
            if (slider) slider.value = '75';
            if (badge) badge.textContent = '75%';
            syncForYouMatchToggleUI();
            syncForYouHideToggleUI();
            renderForYouGenreChips();
            updateForYouFilterUI();
            setRecMood(state.recMood || 'ALL');
        }

        function removeForYouActiveFilter(type, val) {
            if (type === 'match') state.recMatchEnabled = false;
            else if (type === 'inlist') state.recHideInList = false;
            else if (type === 'genre') {
                state.recGenreFilters = (state.recGenreFilters || []).filter(g => g !== val);
            }
            updateForYouFilterUI();
            setRecMood(state.recMood || 'ALL');
        }

        function updateForYouFilterUI() {
            const dot = document.getElementById('foryou-filter-dot');
            const bar = document.getElementById('foryou-active-filters');
            const chips = document.getElementById('foryou-active-chips');
            if (!dot || !bar || !chips) return;

            const items = [];
            if (state.recMatchEnabled) items.push({ type: 'match', val: String(state.recMinMatch || 75), label: `Match >= ${state.recMinMatch || 75}%` });
            if (state.recHideInList) items.push({ type: 'inlist', val: '1', label: 'Not in My List' });
            (state.recGenreFilters || []).forEach(g => items.push({ type: 'genre', val: g, label: g }));

            if (items.length > 0) {
                dot.classList.remove('hidden');
                bar.classList.remove('hidden');
                chips.innerHTML = items.map(it => `
                    <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-droid-cyan/15 border border-droid-cyan/30 text-droid-cyan text-[11px] font-bold shrink-0">
                        <span>${it.label}</span>
                        <button onclick="removeForYouActiveFilter('${it.type}', '${it.val.replace(/'/g, "\'")}')" class="ml-0.5 w-4 h-4 rounded-full flex items-center justify-center text-[10px] hover:bg-black/20">✕</button>
                    </span>`).join('');
            } else {
                dot.classList.add('hidden');
                bar.classList.add('hidden');
                chips.innerHTML = '';
            }
        }

        function updateSearchFilterUI() {
            const dot = document.getElementById('search-filter-dot');
            const bar = document.getElementById('search-active-filters');
            const summary = document.getElementById('search-filter-summary');
            const chipsContainer = document.getElementById('search-active-chips');

            const parts = [];
            if (state.searchFormatFilters?.length) parts.push(...state.searchFormatFilters.map(f => ({ label: f, type: 'format' })));
            if (state.searchStatusFilters?.length) parts.push(...state.searchStatusFilters.map(s => ({ label: s, type: 'status' })));
            if (state.searchGenreFilters?.length) parts.push(...state.searchGenreFilters.map(g => ({ label: g, type: 'genre' })));
            // Backward compat
            if (state.searchFormatFilter && !state.searchFormatFilters?.includes(state.searchFormatFilter)) parts.push({ label: state.searchFormatFilter, type: 'format' });
            if (state.searchStatusFilter && !state.searchStatusFilters?.includes(state.searchStatusFilter)) parts.push({ label: state.searchStatusFilter, type: 'status' });
            if (state.searchGenreFilter && !state.searchGenreFilters?.includes(state.searchGenreFilter)) parts.push({ label: state.searchGenreFilter, type: 'genre' });

            if (parts.length > 0) {
                dot.classList.remove('hidden');
                bar.classList.remove('hidden');
                if (summary) summary.textContent = `Filters: ${parts.map(p => p.label).join(' • ')}`;
                if (chipsContainer) {
                    chipsContainer.innerHTML = parts.map(p => `
                        <span class="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-medium ${p.type === 'format' ? 'bg-droid-cyan/20 text-droid-cyan' : p.type === 'status' ? 'bg-droid-violet/20 text-droid-violet' : 'bg-droid-rose/20 text-droid-rose'}">
                            ${p.label}
                            <button onclick="removeActiveFilter('${p.type}', '${p.label}')" class="ml-1 w-4 h-4 rounded-full flex items-center justify-center text-[10px] hover:bg-black/20">✕</button>
                        </span>`).join('');
                }
            } else {
                dot.classList.add('hidden');
                bar.classList.add('hidden');
                if (summary) summary.textContent = '';
                if (chipsContainer) chipsContainer.innerHTML = '';
            }
        }

        function removeActiveFilter(type, label) {
            if (type === 'format') {
                const idx = state.searchFormatFilters.indexOf(label);
                if (idx >= 0) state.searchFormatFilters.splice(idx, 1);
            } else if (type === 'status') {
                const idx = state.searchStatusFilters.indexOf(label);
                if (idx >= 0) state.searchStatusFilters.splice(idx, 1);
            } else if (type === 'genre') {
                const idx = (state.searchGenreFilters || []).indexOf(label);
                if (idx >= 0) state.searchGenreFilters.splice(idx, 1);
            }
            // Also clear backward-compat single values
            if (state.searchFormatFilter === label) state.searchFormatFilter = '';
            if (state.searchStatusFilter === label) state.searchStatusFilter = '';
            if (state.searchGenreFilter === label) state.searchGenreFilter = '';
            updateSearchFilterUI();
            fetchSearchAnime(true);
        }

