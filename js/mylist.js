        // ==========================================
        // LIST MUTATIONS (SAVES LOCALLY + PUSHES TO ANILIST)
        // ==========================================
        async function quickSaveAnimeToList(animeId, targetStatus = 'PLANNING') {
            const anime = getCachedAnime(animeId);
            if (!anime) return;

            const existing = state.userList[animeId] || {};
            state.userList[animeId] = {
                entryId: existing.entryId || null,
                anime,
                status: targetStatus,
                progress: existing.progress || 0,
                score: existing.score || 0,
                notes: existing.notes || '',
                favorite: existing.favorite || false,
                updatedAt: Date.now()
            };

            saveLocalState();
            if (typeof scheduleCachedAiringNotifications === 'function') scheduleCachedAiringNotifications(false);
            refreshActiveTabUI();

            const title = anime.title.english || anime.title.romaji;
            if (state.auth?.token) {
                showSnackbar(`Saving "${title}" to AniList...`, false, 'SYNC');
                const ok = await pushEntryToAniList(animeId);
                if (ok) showSnackbar(`Saved "${title}" to your AniList! ✓`, false, 'ANILIST');
            } else {
                showSnackbar(`Added "${title}" to local list`);
            }
        }

        async function incrementMyListEpisode(animeId) {
            const entry = state.userList[animeId];
            if (!entry) return;

            const isM = getMediaDomain() === 'MANGA' || ['MANGA', 'NOVEL', 'ONE_SHOT'].includes(entry.anime.format);
            const maxEps = isM ? (entry.anime.chapters || entry.anime.episodes) : entry.anime.episodes;
            let nextEp = (Number(entry.progress) || 0) + 1;
            if (maxEps && nextEp >= maxEps) {
                nextEp = maxEps;
                entry.status = 'COMPLETED';
            }
            entry.progress = nextEp;
            entry.updatedAt = Date.now();

            saveLocalState();
            renderMyListCards();

            if (state.auth?.token) {
                const ok = await pushEntryToAniList(animeId);
                if (ok) showSnackbar(`Synced ${isM ? 'Ch' : 'Ep'} ${nextEp} to AniList ✓`, false, 'ANILIST');
            } else {
                showSnackbar(`${isM ? 'Chapter' : 'Episode'} ${nextEp}${maxEps ? '/' + maxEps : ''}`);
            }
        }

        // ==========================================
        // MY LIST TAB RENDERER
        // ==========================================
        function updateMyListBadges() {
            const entries = Object.values(state.userList);
            const active = entries.filter(e => e.status && e.status !== 'NONE');
            const badge = document.getElementById('nav-mylist-badge');
            if (badge) badge.classList.add('hidden');

            const counts = {
                ALL: active.length,
                WATCHING: 0, PLANNING: 0, COMPLETED: 0, PAUSED: 0, DROPPED: 0,
                FAVORITES: entries.filter(e => e.favorite).length
            };
            active.forEach(e => { if (counts[e.status] !== undefined) counts[e.status]++; });
            Object.keys(counts).forEach(k => {
                const el = document.getElementById(`cnt-${k}`);
                if (el) el.textContent = counts[k];
            });
        }

        // ==========================================
        // MY LIST ISOLATED FILTER & SORT HANDLERS
        // ==========================================
        const ML_SORT_OPTIONS = [
            { id: 'UPDATED', label: 'Recently Updated' },
            { id: 'SCORE', label: 'My Score' },
            { id: 'TITLE', label: 'Title (A–Z)' },
            { id: 'PROGRESS', label: 'Episodes Watched' }
        ];
        let _mlTempSort = 'UPDATED';
        let _mlTempFormats = [];
        let _mlTempGenres = [];

        function openMyListFilterSheet() {
            _mlTempSort = state.myListSortBy || 'UPDATED';
            _mlTempFormats = [...(state.myListFormatFilters || [])];
            _mlTempGenres = [...(state.myListGenreFilters || [])];
            renderMyListSortChips();
            renderMyListFormatChips();
            renderMyListGenreChips();
            openSheet('mylist-filter-sheet');
        }

        function closeMyListFilterSheet() {
            closeSheet('mylist-filter-sheet');
        }

        function setMyListSortTemp(sortId) {
            _mlTempSort = sortId;
            renderMyListSortChips();
        }

        function renderMyListSortChips() {
            const box = document.getElementById('ml-sort-chips');
            if (!box) return;
            box.innerHTML = ML_SORT_OPTIONS.map(opt => {
                const active = _mlTempSort === opt.id;
                return `<button type="button" onclick="setMyListSortTemp('${opt.id}')" class="h-8 px-3 rounded-full text-xs font-semibold transition-colors ${active ? 'bg-droid-cyan text-droid-bg font-extrabold' : 'bg-droid-bg border border-droid-border text-droid-muted'}">${opt.label}</button>`;
            }).join('');
        }

        function toggleMyListFormatTemp(fmt) {
            const idx = _mlTempFormats.indexOf(fmt);
            if (idx >= 0) _mlTempFormats.splice(idx, 1);
            else _mlTempFormats.push(fmt);
            renderMyListFormatChips();
        }

        function renderMyListFormatChips() {
            const box = document.getElementById('ml-format-chips');
            if (!box) return;
            box.innerHTML = getActiveFormats().map(f => {
                const active = _mlTempFormats.includes(f);
                return `<button type="button" onclick="toggleMyListFormatTemp('${f}')" class="h-8 px-3 rounded-full text-xs font-semibold transition-colors ${active ? 'bg-droid-cyan text-droid-bg font-extrabold' : 'bg-droid-bg border border-droid-border text-droid-muted'}">${f}</button>`;
            }).join('');
        }

        function toggleMyListGenreTemp(genre) {
            const idx = _mlTempGenres.indexOf(genre);
            if (idx >= 0) _mlTempGenres.splice(idx, 1);
            else _mlTempGenres.push(genre);
            renderMyListGenreChips();
        }

        function renderMyListGenreChips() {
            const box = document.getElementById('ml-genre-chips');
            if (!box) return;
            const list = (typeof getNSFWEnabled === 'function' && getNSFWEnabled()) ? [...ALL_GENRES, 'Hentai'] : ALL_GENRES;
            box.innerHTML = list.map(g => {
                const active = _mlTempGenres.includes(g);
                return `<button type="button" onclick="toggleMyListGenreTemp('${g.replace(/'/g, "\'")}')" class="h-8 px-3 rounded-full text-xs font-semibold transition-colors ${active ? 'bg-droid-cyan text-droid-bg font-extrabold' : 'bg-droid-bg border border-droid-border text-droid-muted'}">${g}</button>`;
            }).join('');
        }

        function applyMyListFilters() {
            state.myListSortBy = _mlTempSort;
            state.myListFormatFilters = [..._mlTempFormats];
            state.myListGenreFilters = [..._mlTempGenres];
            updateMyListFilterUI();
            closeMyListFilterSheet();
            renderMyListCards();
        }

        function resetMyListFilters() {
            state.myListSortBy = 'UPDATED';
            state.myListFormatFilters = [];
            state.myListGenreFilters = [];
            _mlTempSort = 'UPDATED';
            _mlTempFormats = [];
            _mlTempGenres = [];
            renderMyListSortChips();
            renderMyListFormatChips();
            renderMyListGenreChips();
            updateMyListFilterUI();
            renderMyListCards();
        }

        function removeMyListActiveFilter(type, val) {
            if (type === 'sort') state.myListSortBy = 'UPDATED';
            else if (type === 'format') state.myListFormatFilters = (state.myListFormatFilters || []).filter(f => f !== val);
            else if (type === 'genre') state.myListGenreFilters = (state.myListGenreFilters || []).filter(g => g !== val);
            updateMyListFilterUI();
            renderMyListCards();
        }

        function updateMyListFilterUI() {
            const dot = document.getElementById('mylist-filter-dot');
            const bar = document.getElementById('mylist-active-filters');
            const chips = document.getElementById('mylist-active-chips');
            if (!dot || !bar || !chips) return;

            const items = [];
            if (state.myListSortBy && state.myListSortBy !== 'UPDATED') {
                const found = ML_SORT_OPTIONS.find(o => o.id === state.myListSortBy);
                items.push({ type: 'sort', val: state.myListSortBy, label: `Sort: ${found ? found.label : state.myListSortBy}` });
            }
            (state.myListFormatFilters || []).forEach(f => items.push({ type: 'format', val: f, label: f }));
            (state.myListGenreFilters || []).forEach(g => items.push({ type: 'genre', val: g, label: g }));

            if (items.length > 0) {
                dot.classList.remove('hidden');
                bar.classList.remove('hidden');
                chips.innerHTML = items.map(it => `
                    <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-droid-cyan/15 border border-droid-cyan/30 text-droid-cyan text-[11px] font-bold shrink-0">
                        <span>${it.label}</span>
                        <button onclick="removeMyListActiveFilter('${it.type}', '${it.val.replace(/'/g, "\'")}')" class="ml-0.5 w-4 h-4 rounded-full flex items-center justify-center text-[10px] hover:bg-black/20">✕</button>
                    </span>`).join('');
            } else {
                dot.classList.add('hidden');
                bar.classList.add('hidden');
                chips.innerHTML = '';
            }
        }

        function setMyListTab(statusKey) {
            state.myListStatus = statusKey;
            document.querySelectorAll('.wl-pill').forEach(p => {
                p.className = 'wl-pill h-10 px-4 rounded-full text-xs font-semibold whitespace-nowrap bg-droid-surface border border-droid-border text-droid-muted tap-scale';
            });
            const active = document.getElementById(`wl-pill-${statusKey}`);
            if (active) active.className = 'wl-pill h-10 px-4 rounded-full text-xs font-extrabold whitespace-nowrap bg-droid-cyan text-droid-bg tap-scale';
            renderMyListCards();
        }

        function renderMyListCards() {
            const allEntries = Object.values(state.userList);
            const activeEntries = allEntries.filter(e => e.status && e.status !== 'NONE');

            let filtered;
            if (state.myListStatus === 'FAVORITES') {
                filtered = allEntries.filter(e => e.favorite);
            } else if (state.myListStatus === 'ALL') {
                filtered = activeEntries;
            } else {
                filtered = activeEntries.filter(e => e.status === state.myListStatus);
            }

            const mlFormats = Array.isArray(state.myListFormatFilters) ? state.myListFormatFilters : [];
            const mlGenres = Array.isArray(state.myListGenreFilters) ? state.myListGenreFilters : [];
            if (getMediaDomain() === 'MANGA' && state.mangaOriginFilter && state.mangaOriginFilter !== 'ALL') {
                filtered = filtered.filter(e => e.anime?.countryOfOrigin === state.mangaOriginFilter);
            }
            if (mlFormats.length > 0) {
                filtered = filtered.filter(e => mlFormats.includes(e.anime?.format));
            }
            if (mlGenres.length > 0) {
                filtered = filtered.filter(e => {
                    const animeGenres = new Set([...(e.anime?.genres || []), ...((e.anime?.tags || []).map(t => t.name))]);
                    return mlGenres.some(g => animeGenres.has(g));
                });
            }

            const mlSort = state.myListSortBy || 'UPDATED';
            if (mlSort === 'SCORE') {
                filtered.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
            } else if (mlSort === 'TITLE') {
                filtered.sort((a, b) => {
                    const ta = (a.anime?.title?.english || a.anime?.title?.romaji || '').toLowerCase();
                    const tb = (b.anime?.title?.english || b.anime?.title?.romaji || '').toLowerCase();
                    return ta.localeCompare(tb);
                });
            } else if (mlSort === 'PROGRESS') {
                filtered.sort((a, b) => (Number(b.progress) || 0) - (Number(a.progress) || 0));
            } else {
                filtered.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
            }

            const container = document.getElementById('mylist-cards');
            const empty = document.getElementById('mylist-empty');
            const emptyTitle = document.getElementById('mylist-empty-title');
            const emptySubtext = document.getElementById('mylist-empty-subtext');

            if (filtered.length === 0) {
                container.innerHTML = '';
                empty.classList.remove('hidden');

                // Customize empty state per tab
                const tabMessages = {
                    ALL: { title: 'Your library is empty', sub: 'Discover anime and add them to your list. They\'ll appear here automatically.' },
                    WATCHING: { title: 'Nothing currently watching', sub: 'Search for anime and mark them as Watching to track progress.' },
                    PLANNING: { title: 'Nothing planned yet', sub: 'Found something interesting? Add it to Plan to Watch.' },
                    COMPLETED: { title: 'Nothing completed yet', sub: 'Finish watching anime and mark them as Completed here.' },
                    PAUSED: { title: 'Nothing on hold', sub: 'Pause a series and it\'ll show up in this tab.' },
                    DROPPED: { title: 'Nothing dropped', sub: 'Stopped watching something? Mark it as Dropped.' },
                    FAVORITES: { title: 'No favorites yet', sub: 'Tap the heart on any anime to add it to your favorites.' }
                };
                const msg = tabMessages[state.myListStatus] || tabMessages.ALL;
                emptyTitle.textContent = msg.title;
                emptySubtext.textContent = msg.sub;
                return;
            }

            empty.classList.add('hidden');

            // Status pill colors
            const statusColors = {
                WATCHING: 'bg-droid-green text-droid-bg',
                COMPLETED: 'bg-droid-cyan text-droid-bg',
                PLANNING: 'bg-droid-violet text-droid-bg',
                PAUSED: 'bg-droid-amber text-droid-bg',
                DROPPED: 'bg-droid-rose text-droid-bg'
            };

            container.innerHTML = filtered.map(entry => {
                const anime = entry.anime;
                cacheAnime(anime);
                const title = anime.title.english || anime.title.romaji;
                const cover = anime.coverImage?.large || anime.coverImage?.extraLarge || '';
                const isManga = getMediaDomain() === 'MANGA';
                const maxEps = isManga ? (anime.chapters || 0) : (anime.episodes || 0);
                const unitLabel = isManga ? 'Ch' : 'Ep';
                const pct = maxEps > 0 ? Math.min(100, Math.round((entry.progress / maxEps) * 100)) : (entry.status === 'COMPLETED' ? 100 : 25);
                const statusPill = entry.status && entry.status !== 'NONE'
                    ? `<span class="text-[9px] font-extrabold px-2 py-0.5 rounded-full ${statusColors[entry.status] || 'bg-droid-muted text-white'}">${entry.status}</span>`
                    : '';

                return `
                    <div onclick="openDetailSheet(${anime.id})" class="bg-droid-surface border border-droid-border rounded-2xl p-3 flex gap-3.5 items-center tap-scale cursor-pointer">
                        <img src="${cover}" alt="${escapeHtml(title)}" class="w-16 h-24 object-cover rounded-xl bg-droid-surfaceLight shrink-0">
                        <div class="flex-1 min-w-0">
                            <div class="flex items-center justify-between gap-2">
                                <span class="text-[10px] font-bold uppercase text-droid-cyan">${anime.format || 'TV'}</span>
                                ${statusPill}
                                ${entry.score > 0 ? `<span class="text-[11px] font-extrabold text-droid-amber">★ ${entry.score}</span>` : ''}
                            </div>
                            <h3 class="text-sm font-bold text-white truncate mt-0.5">${escapeHtml(title)}</h3>
                            <p class="text-[11px] text-droid-muted mt-0.5">${unitLabel} <strong class="text-white">${entry.progress}</strong> / ${maxEps || '?'}</p>
                            ${formatAiringCountdown(anime) ? `<span class="inline-block mt-1 px-2 py-0.5 rounded-md bg-droid-violet/20 border border-droid-violet/35 text-droid-violet text-[10px] font-bold">⏰ ${formatAiringCountdown(anime)}</span>` : ((anime.status === 'RELEASING' || anime.status === 'NOT_YET_RELEASED') ? `<span class="inline-block mt-1 px-2 py-0.5 rounded-md bg-droid-amber/15 border border-droid-amber/30 text-droid-amber text-[10px] font-bold">🗓️ Date TBA</span>` : '')}
                            <div class="w-full h-1.5 bg-droid-bg rounded-full overflow-hidden mt-2">
                                <div class="h-full bg-gradient-to-r from-droid-cyan to-droid-violet rounded-full" style="width: ${pct}%"></div>
                            </div>
                        </div>

                        ${entry.status !== 'COMPLETED' && entry.status !== 'NONE' ? `
                            <button onclick="event.stopPropagation(); incrementMyListEpisode(${anime.id})" class="w-12 h-12 rounded-2xl bg-droid-cyan/15 border border-droid-cyan/35 text-droid-cyan font-extrabold text-xs flex flex-col items-center justify-center shrink-0 tap-scale">
                                <span>+1</span>
                                <span class="text-[9px] opacity-80">${isManga ? 'CH' : 'EP'}</span>
                            </button>
                        ` : `<div class="w-10 h-10 rounded-full bg-droid-green/15 text-droid-green flex items-center justify-center shrink-0 text-xs font-bold">✓</div>`}
                    </div>
                `;
            }).join('');
        }

        // ==========================================
        // DETAIL BOTTOM SHEET
        // ==========================================
        function openDetailSheet(animeId) {
            const anime = getCachedAnime(animeId);
            if (!anime) return;

            state.sheetAnime = anime;
            const entry = state.userList[animeId] || { status: 'NONE', progress: 0, score: 0, notes: '', favorite: false };

            const title = anime.title.english || anime.title.romaji;
            const cover = getCoverUrl(anime) || '';
            document.getElementById('sheet-banner').src = getBannerUrl(anime) || cover;
            document.getElementById('sheet-cover').src = cover;
            document.getElementById('sheet-title').textContent = title;
            document.getElementById('sheet-format').textContent = anime.format || 'TV';
            document.getElementById('sheet-status').textContent = (anime.status || 'UNKNOWN').replace(/_/g, ' ');
            document.getElementById('sheet-score').textContent = anime.averageScore ? `★ ${anime.averageScore}%` : '★ N/A';
            const isMDet = getMediaDomain() === 'MANGA' || ['MANGA', 'NOVEL', 'ONE_SHOT'].includes(anime.format);
            document.getElementById('sheet-eps-text').textContent = isMDet ? (anime.chapters ? `${anime.chapters} Chapters` : 'Ongoing') : (anime.episodes ? `${anime.episodes} Episodes` : 'Ongoing');

            const syncTag = document.getElementById('sheet-sync-tag');
            syncTag.textContent = state.auth?.token ? 'Syncs to AniList' : 'Local Only';
            syncTag.className = state.auth?.token
                ? 'px-2 py-0.5 rounded bg-droid-green/15 text-[10px] font-extrabold text-droid-green'
                : 'px-2 py-0.5 rounded bg-droid-surfaceLight text-[10px] font-bold text-droid-muted';

            const trailerBtn = document.getElementById('sheet-trailer-btn');
            if (anime.trailer?.site === 'youtube' && anime.trailer?.id) {
                trailerBtn.href = `https://www.youtube.com/watch?v=${anime.trailer.id}`;
                trailerBtn.classList.remove('opacity-40', 'pointer-events-none');
            } else {
                trailerBtn.href = '#';
                trailerBtn.classList.add('opacity-40', 'pointer-events-none');
            }

            document.getElementById('sheet-entry-status').value = entry.status || 'NONE';
            document.getElementById('sheet-entry-progress').value = entry.progress || 0;
            document.getElementById('sheet-ep-counter').textContent = `${entry.progress || 0} / ${anime.episodes || anime.chapters || '?'}`;
            document.getElementById('sheet-entry-score').value = entry.score || 0;
            document.getElementById('sheet-score-label').textContent = `${entry.score || 0} / 10`;
            document.getElementById('sheet-entry-notes').value = entry.notes || '';

            const delBtn = document.getElementById('sheet-delete-btn');
            if (entry.status && entry.status !== 'NONE') delBtn.classList.remove('hidden');
            else delBtn.classList.add('hidden');

            updateSheetSeedAndFavUI(anime.id, entry.favorite);

            document.getElementById('sheet-genres').innerHTML = (anime.genres || []).map(g =>
                `<span class="px-2.5 py-1 rounded-full bg-droid-bg border border-droid-border text-[11px] font-semibold text-droid-muted">${g}</span>`
            ).join('');

            document.getElementById('sheet-synopsis').textContent = (anime.description || 'No synopsis available.').replace(/<[^>]*>?/gm, '');

            openSheet('detail-sheet');
        }

        function closeDetailSheet() {
            closeSheet('detail-sheet');
            state.sheetAnime = null;
        }

        function updateSheetSeedAndFavUI(animeId, isFav) {
            const isSeed = state.tasteSeeds.some(s => s.id === animeId);
            document.getElementById('sheet-seed-label').textContent = isSeed ? 'Seeded ✓' : 'Use as Seed';
            document.getElementById('sheet-fav-icon').className = isFav ? 'text-droid-rose' : 'text-droid-muted';
            document.getElementById('sheet-fav-label').textContent = isFav ? 'Favorited' : 'Favorite';
        }

        function toggleSheetTasteSeed() {
            if (!state.sheetAnime) return;
            const id = state.sheetAnime.id;
            const exists = state.tasteSeeds.some(s => s.id === id);
            if (exists) {
                removeTasteSeed(id);
                showSnackbar('Removed from Taste Seeds');
            } else {
                addAnimeAsSeed(id);
            }
            updateSheetSeedAndFavUI(id, state.userList[id]?.favorite);
        }

        async function toggleSheetFavorite() {
            if (!state.sheetAnime) return;
            const anime = state.sheetAnime;
            const id = anime.id;

            if (!state.userList[id]) {
                state.userList[id] = {
                    entryId: null, anime, status: 'NONE', progress: 0, score: 0, notes: '', favorite: true, updatedAt: Date.now()
                };
            } else {
                state.userList[id].favorite = !state.userList[id].favorite;
                state.userList[id].updatedAt = Date.now();
            }

            const isFav = state.userList[id].favorite;
            saveLocalState();
            updateSheetSeedAndFavUI(id, isFav);
            refreshActiveTabUI();

            if (state.auth?.token) {
                await pushFavoriteToAniList(id, isFav);
                showSnackbar(isFav ? 'Favorited on AniList ❤️' : 'Unfavorited on AniList', false, 'ANILIST');
            } else {
                showSnackbar(isFav ? 'Added to Favorites ❤️' : 'Removed from Favorites');
            }
        }

        function stepSheetEpisode(delta) {
            if (!state.sheetAnime) return;
            const inp = document.getElementById('sheet-entry-progress');
            const maxEps = state.sheetAnime.episodes || state.sheetAnime.chapters;
            let val = Math.max(0, (Number(inp.value) || 0) + delta);
            if (maxEps && val > maxEps) val = maxEps;
            inp.value = val;

            const statusSel = document.getElementById('sheet-entry-status');
            if (delta > 0 && statusSel.value === 'NONE') statusSel.value = 'WATCHING';
            if (maxEps && val === maxEps) statusSel.value = 'COMPLETED';
            saveSheetEntry();
        }

        async function saveSheetEntry() {
            if (!state.sheetAnime) return;
            const anime = state.sheetAnime;
            const id = anime.id;

            let status = document.getElementById('sheet-entry-status').value;
            let progress = Math.max(0, Number(document.getElementById('sheet-entry-progress').value) || 0);
            const score = Number(document.getElementById('sheet-entry-score').value) || 0;
            const notes = document.getElementById('sheet-entry-notes').value.trim();

            if (status === 'NONE' && (progress > 0 || score > 0 || notes.length > 0)) {
                status = 'WATCHING';
                document.getElementById('sheet-entry-status').value = 'WATCHING';
            }
            const totalUnits = anime.episodes || anime.chapters;
            if (status === 'COMPLETED' && totalUnits && progress < totalUnits) {
                progress = totalUnits;
                document.getElementById('sheet-entry-progress').value = progress;
            }

            document.getElementById('sheet-ep-counter').textContent = `${progress} / ${anime.episodes || anime.chapters || '?'}`;

            const prev = state.userList[id] || {};
            state.userList[id] = {
                entryId: prev.entryId || null,
                anime,
                status,
                progress,
                score,
                notes,
                favorite: prev.favorite || false,
                updatedAt: Date.now()
            };

            const delBtn = document.getElementById('sheet-delete-btn');
            if (status !== 'NONE') delBtn.classList.remove('hidden');
            else delBtn.classList.add('hidden');

            saveLocalState();
            refreshActiveTabUI();

            if (state.auth?.token) {
                const synced = await pushEntryToAniList(id);
                if (synced) showSnackbar('Saved to AniList ✓', false, 'ANILIST');
            } else {
                showSnackbar('Saved locally');
            }
        }

        async function deleteSheetEntry() {
            if (!state.sheetAnime) return;
            const id = state.sheetAnime.id;
            if (state.userList[id]) {
                state.userList[id].status = 'NONE';
                state.userList[id].progress = 0;
                state.userList[id].score = 0;
                state.userList[id].notes = '';
            }
            document.getElementById('sheet-entry-status').value = 'NONE';
            document.getElementById('sheet-entry-progress').value = 0;
            document.getElementById('sheet-entry-score').value = 0;
            document.getElementById('sheet-score-label').textContent = '0 / 10';
            document.getElementById('sheet-entry-notes').value = '';
            document.getElementById('sheet-delete-btn').classList.add('hidden');

            saveLocalState();
            refreshActiveTabUI();

            if (state.auth?.token) {
                await pushEntryToAniList(id);
                showSnackbar('Deleted from AniList', false, 'ANILIST');
            } else {
                showSnackbar('Removed from list');
            }
        }

        // ==========================================
        // NAVIGATION & TAB REFRESHING
        // ==========================================
        function switchTab(tab) {
            state.activeTab = tab;

            ['foryou', 'search', 'mylist', 'account'].forEach(t => {
                document.getElementById(`tab-${t}`).classList.add('hidden');
                const btn = document.getElementById(`nav-btn-${t}`);
                btn.className = 'bottom-nav-btn h-14 rounded-2xl flex flex-col items-center justify-center gap-1 text-droid-muted tap-scale relative';
                btn.querySelector('.nav-pill').className = 'nav-pill px-4 py-1 rounded-full transition-colors relative';
                btn.querySelector('span:last-child').className = 'text-[11px] font-semibold';
            });

            document.getElementById(`tab-${tab}`).classList.remove('hidden');
            const activeBtn = document.getElementById(`nav-btn-${tab}`);
            activeBtn.className = 'bottom-nav-btn h-14 rounded-2xl flex flex-col items-center justify-center gap-1 text-droid-cyan tap-scale relative';
            activeBtn.querySelector('.nav-pill').className = 'nav-pill px-4 py-1 rounded-full bg-droid-cyan/15 transition-colors relative';
            activeBtn.querySelector('span:last-child').className = 'text-[11px] font-extrabold';

            const titles = {
                foryou: ['For You', 'Taste Finder & Recommendations'],
                search: ['Search', 'Find & Save to AniList'],
                mylist: ['My List', 'Synced Watchlist'],
                account: ['Account', 'AniList Login & Sync']
            };
            document.getElementById('header-title').textContent = titles[tab][0];
            document.getElementById('header-subtitle').textContent = titles[tab][1];

            // Flush sync queue when viewing Account tab
            if (tab === 'account') {
                flushSyncQueue();
            } else if (tab === 'foryou') {
                const curDom = getMediaDomain();
                if (state._fyLoadedDomain !== curDom || !state.recommendations || state.recommendations.length === 0) {
                    const btn = document.getElementById('refresh-recs-btn');
                    if (btn) btn.click();
                }
            } else if (tab === 'search') {
                const curDom = getMediaDomain();
                if (state._searchLoadedDomain !== curDom || !state.searchResults || state.searchResults.length === 0) {
                    state.isSearching = false;
                    fetchSearchAnime(true);
                }
            } else if (tab === 'mylist') {
                renderMyListCards();
            }

            if (tab === 'search' && state.searchResults.length === 0) {
                fetchSearchAnime(true);
            } else {
                refreshActiveTabUI();
            }

            document.getElementById('viewport-scroll').scrollTop = 0;
        }

        function refreshActiveTabUI() {
            if (state.activeTab === 'foryou') {
                renderTasteSeedsStrip();
                renderRecommendationsList();
            } else if (state.activeTab === 'search') {
                renderSearchGrid();
            } else if (state.activeTab === 'mylist') {
                renderMyListCards();
            }
        }

