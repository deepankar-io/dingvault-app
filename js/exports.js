        // ==========================================
        // EXPORT / IMPORT BACKUPS (JSON & XML)
        // ==========================================
        // ==========================================
        // CUSTOM LIST EXPORT BUILDER PAGE LOGIC
        // ==========================================
        let _customExportMap = {};

        function openCustomExportPage() {
            const page = document.getElementById('custom-export-page');
            if (!page) return;
            page.classList.remove('hidden');
            renderCustomExportLibrary();
        }

        function closeCustomExportPage() {
            const page = document.getElementById('custom-export-page');
            if (page) page.classList.add('hidden');
        }

        function clearCustomExportList() {
            _customExportMap = {};
            renderCustomExportLibrary();
            showSnackbar('Cleared custom export list');
        }

        function importMyListIntoCustomExport() {
            let added = 0;
            Object.entries(state.userList || {}).forEach(([id, entry]) => {
                if (entry && entry.status && entry.status !== 'NONE' && entry.anime) {
                    _customExportMap[id] = {
                        anime: entry.anime,
                        status: entry.status,
                        progress: entry.progress || 0,
                        score: entry.score || 0
                    };
                    added++;
                }
            });
            renderCustomExportLibrary();
            showSnackbar(added > 0 ? `Added ${added} shows from My List` : 'My List is empty', added === 0);
        }

        function toggleCustomExportAnime(animeId) {
            if (_customExportMap[animeId]) {
                delete _customExportMap[animeId];
            } else {
                const anime = getCachedAnime(animeId);
                if (!anime) return;
                const existing = state.userList?.[animeId];
                _customExportMap[animeId] = {
                    anime,
                    status: existing?.status && existing.status !== 'NONE' ? existing.status : 'PLANNING',
                    progress: existing?.progress || 0,
                    score: existing?.score || 0
                };
            }
            renderCustomExportLibrary();
            const q = document.getElementById('custom-export-search-input')?.value?.trim();
            if (q) searchCustomExportAnime(true);
        }

        async function searchCustomExportAnime(silent = false) {
            const input = document.getElementById('custom-export-search-input');
            const box = document.getElementById('custom-export-search-results');
            const q = (input?.value || '').trim();
            if (!q || !box) return;
            if (!silent) {
                box.innerHTML = `<p class="text-xs text-droid-cyan text-center py-4">Searching "${escapeHtml(q)}"...</p>`;
            }
            try {
                const isAdultVar = localStorage.getItem('dingvault_nsfw_enabled') === 'true' ? undefined : false;
                const data = await aniListGraphQL(`
                    query ($search: String, $isAdult: Boolean) {
                        Page(page: 1, perPage: 12) {
                            media(type: ${getMediaDomain()}, search: $search, sort: [SEARCH_MATCH, POPULARITY_DESC], isAdult: $isAdult) {
                                ${MEDIA_FIELDS_FRAGMENT}
                            }
                        }
                    }
                `, { search: q, isAdult: isAdultVar });
                const items = data.Page?.media || [];
                if (items.length === 0) {
                    box.innerHTML = `<p class="text-xs text-droid-muted text-center py-4">No anime found.</p>`;
                    return;
                }
                box.innerHTML = items.map(anime => {
                    cacheAnime(anime);
                    const title = anime.title.english || anime.title.romaji;
                    const cover = anime.coverImage?.large || '';
                    const added = Boolean(_customExportMap[anime.id]);
                    return `
                        <div class="bg-droid-bg border border-droid-border rounded-2xl p-2 flex items-center gap-2.5">
                            <img src="${cover}" alt="${escapeHtml(title)}" class="w-10 h-14 object-cover rounded-xl shrink-0">
                            <div class="flex-1 min-w-0">
                                <h4 class="text-xs font-bold text-white truncate">${escapeHtml(title)}</h4>
                                <p class="text-[10px] text-droid-muted truncate">${anime.format || 'TV'} • ${(anime.genres || []).slice(0, 2).join(', ')}</p>
                            </div>
                            <button onclick="toggleCustomExportAnime(${anime.id})" class="h-8 px-3 rounded-xl ${added ? 'bg-droid-green/20 text-droid-green' : 'bg-droid-cyan text-droid-bg'} text-[11px] font-extrabold shrink-0 tap-scale">
                                ${added ? '✓ Added' : '+ Add'}
                            </button>
                        </div>`;
                }).join('');
            } catch (err) {
                box.innerHTML = `<p class="text-xs text-droid-rose text-center py-4">Search failed: ${escapeHtml(err.message)}</p>`;
            }
        }

        function renderCustomExportLibrary() {
            const listEl = document.getElementById('custom-export-library-list');
            const countEl = document.getElementById('custom-export-count');
            const items = Object.values(_customExportMap);
            if (countEl) countEl.textContent = `${items.length} anime selected`;
            if (!listEl) return;

            if (items.length === 0) {
                listEl.innerHTML = `<div class="bg-droid-surface border border-droid-border rounded-2xl p-6 text-center text-xs text-droid-muted">Search above or tap "+ Add All My List" to build your custom export file.</div>`;
                return;
            }
            listEl.innerHTML = items.map(({ anime, status }) => {
                const title = anime.title.english || anime.title.romaji;
                const cover = anime.coverImage?.large || '';
                return `
                    <div class="bg-droid-surface border border-droid-border rounded-2xl p-2.5 flex items-center gap-3">
                        <img src="${cover}" alt="${escapeHtml(title)}" class="w-10 h-14 object-cover rounded-xl shrink-0">
                        <div class="flex-1 min-w-0">
                            <h4 class="text-xs font-bold text-white truncate">${escapeHtml(title)}</h4>
                            <p class="text-[10px] text-droid-cyan font-semibold mt-0.5">${anime.format || 'TV'} • ${status}</p>
                        </div>
                        <button onclick="toggleCustomExportAnime(${anime.id})" class="w-8 h-8 rounded-xl bg-droid-rose/15 text-droid-rose font-bold text-xs flex items-center justify-center tap-scale shrink-0">✕</button>
                    </div>`;
            }).join('');
        }

        async function exportCustomCollection(fmt) {
            const items = Object.values(_customExportMap);
            if (items.length === 0) {
                showSnackbar('Add at least 1 anime to export', true);
                return;
            }
            const dateStr = new Date().toISOString().slice(0, 10);
            if (fmt === 'xml') {
                const statusMap = { WATCHING: 'Watching', COMPLETED: 'Completed', PLANNING: 'Plan to Watch', PAUSED: 'On-Hold', DROPPED: 'Dropped' };
                const xmlItems = items.map(e => `
    <anime>
        <series_animedb_id>${e.anime.id}</series_animedb_id>
        <series_title><![CDATA[${e.anime.title.english || e.anime.title.romaji}]]></series_title>
        <series_episodes>${e.anime.episodes || 0}</series_episodes>
        <my_watched_episodes>${e.progress || 0}</my_watched_episodes>
        <my_score>${Math.round(e.score || 0)}</my_score>
        <my_status>${statusMap[e.status] || 'Plan to Watch'}</my_status>
        <update_on_import>1</update_on_import>
    </anime>`).join('');
                const xml = `<?xml version="1.0" encoding="UTF-8"?>
<myanimelist>
<myinfo><user_export_type>1</user_export_type></myinfo>${xmlItems}
</myanimelist>`;
                await downloadFile(xml, `dingvault-custom-${dateStr}.xml`, 'application/xml');
            } else {
                const customMap = {};
                items.forEach(e => { customMap[e.anime.id] = e; });
                const payload = JSON.stringify({
                    app: 'DingVault',
                    type: 'customExport',
                    count: items.length,
                    exportedAt: new Date().toISOString(),
                    userList: customMap
                }, null, 2);
                await downloadFile(payload, `dingvault-custom-${dateStr}.json`, 'application/json');
            }
        }

        async function exportListJSON() {
            const myListOnly = {};
            Object.entries(state.userList || {}).forEach(([id, entry]) => {
                if (entry && entry.status && entry.status !== 'NONE') {
                    myListOnly[id] = entry;
                }
            });
            const count = Object.keys(myListOnly).length;
            if (count === 0) {
                showSnackbar('Your My List is empty', true);
                return;
            }
            const filename = `dingvault-mylist-${new Date().toISOString().slice(0, 10)}.json`;
            const payload = JSON.stringify({
                app: 'DingVault',
                type: 'myList',
                count,
                exportedAt: new Date().toISOString(),
                userList: myListOnly
            }, null, 2);
            await downloadFile(payload, filename, 'application/json');
        }

        async function exportTasteSeedsJSON() {
            const seeds = Array.isArray(state.tasteSeeds) ? state.tasteSeeds : [];
            if (seeds.length === 0) {
                showSnackbar('No Taste Seeds added yet', true);
                return;
            }
            const filename = `dingvault-taste-seeds-${new Date().toISOString().slice(0, 10)}.json`;
            const payload = JSON.stringify({
                app: 'DingVault',
                type: 'tasteSeeds',
                count: seeds.length,
                exportedAt: new Date().toISOString(),
                tasteSeeds: seeds
            }, null, 2);
            await downloadFile(payload, filename, 'application/json');
        }

        async function resolveMalIdsOnAniList(malIds, mediaType) {
            const resolved = {};
            const unique = Array.from(new Set(malIds.filter(n => n > 0)));
            for (let i = 0; i < unique.length; i += 50) {
                const batch = unique.slice(i, i + 50);
                try {
                    const q = "query ($ids: [Int], $type: MediaType) { Page(perPage: 50) { media(idMal_in: $ids, type: $type) { " + MEDIA_FIELDS_FRAGMENT + " } } }";
                    const data = await aniListGraphQL(q, { ids: batch, type: mediaType }, false);
                    (data?.Page?.media || []).forEach(m => { if (m?.idMal) resolved[Number(m.idMal)] = m; });
                } catch (e) {}
            }
            return resolved;
        }

        async function exportListXML() {
            const isManga = typeof getMediaDomain === 'function' && getMediaDomain() === 'MANGA';
            const allEntries = Object.values(state.userList).filter(e => e && e.status && e.status !== 'NONE');
            const entries = allEntries.filter(e => Number(e.anime?.idMal) > 0);
            const skipped = allEntries.length - entries.length;
            if (!entries.length) { showSnackbar('No titles with a MAL ID to export', true); return; }
            const statusMap = isManga
                ? { WATCHING: 'Reading', COMPLETED: 'Completed', PLANNING: 'Plan to Read', PAUSED: 'On-Hold', DROPPED: 'Dropped' }
                : { WATCHING: 'Watching', COMPLETED: 'Completed', PLANNING: 'Plan to Watch', PAUSED: 'On-Hold', DROPPED: 'Dropped' };
            const xmlItems = entries.map(e => {
                const malId = Number(e.anime.idMal);
                const title = e.anime.title.english || e.anime.title.romaji;
                if (isManga) {
                    return `\n    <manga>\n        <manga_mangadb_id>${malId}</manga_mangadb_id>\n        <manga_anilist_id>${e.anime.id}</manga_anilist_id>\n        <manga_title><![CDATA[${title}]]></manga_title>\n        <manga_chapters>${e.anime.chapters || 0}</manga_chapters>\n        <my_read_chapters>${e.progress || 0}</my_read_chapters>\n        <my_score>${Math.round(e.score || 0)}</my_score>\n        <my_status>${statusMap[e.status] || 'Plan to Read'}</my_status>\n        <update_on_import>1</update_on_import>\n    </manga>`;
                }
                return `\n    <anime>\n        <series_animedb_id>${malId}</series_animedb_id>\n        <series_anilist_id>${e.anime.id}</series_anilist_id>\n        <series_title><![CDATA[${title}]]></series_title>\n        <series_episodes>${e.anime.episodes || 0}</series_episodes>\n        <my_watched_episodes>${e.progress || 0}</my_watched_episodes>\n        <my_score>${Math.round(e.score || 0)}</my_score>\n        <my_status>${statusMap[e.status] || 'Plan to Watch'}</my_status>\n        <update_on_import>1</update_on_import>\n    </anime>`;
            }).join('');

            const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<myanimelist>\n    <myinfo><user_export_type>${isManga ? 2 : 1}</user_export_type></myinfo>${xmlItems}\n</myanimelist>`;
            await downloadFile(xml, `dingvault-${isManga ? 'manga' : 'anime'}-${new Date().toISOString().slice(0, 10)}.xml`, 'application/xml');
            if (skipped > 0) showSnackbar(`Exported ${entries.length} titles (${skipped} skipped — no MAL ID)`);
        }

        function importListBackup(event) {
            const file = event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = async (e) => {
                const raw = (e.target.result || '').trim();
                try {
                    if (raw.startsWith('<')) {
                        const doc = new DOMParser().parseFromString(raw, 'text/xml');
                        const nodes = Array.from(doc.querySelectorAll('anime, manga'));
                        if (nodes.length === 0) throw new Error('No anime or manga entries in XML');
                        const statusMap = {
                            'Watching': 'WATCHING', 'Reading': 'WATCHING', 'Current': 'WATCHING',
                            'Completed': 'COMPLETED',
                            'Plan to Watch': 'PLANNING', 'Plan to Read': 'PLANNING', 'Planning': 'PLANNING',
                            'On-Hold': 'PAUSED', 'Paused': 'PAUSED',
                            'Dropped': 'DROPPED'
                        };
                        const byMal = {};
                        Object.values(state.userList || {}).forEach(it => { if (it?.anime?.idMal) byMal[Number(it.anime.idMal)] = it.anime; });
                        const needAnimeMal = [], needMangaMal = [];
                        nodes.forEach(n => {
                            const isM = n.tagName.toLowerCase() === 'manga';
                            const alId = Number(n.querySelector(isM ? 'manga_anilist_id' : 'series_anilist_id')?.textContent || 0);
                            const malId = Number(n.querySelector(isM ? 'manga_mangadb_id' : 'series_animedb_id')?.textContent || 0);
                            if (!alId && malId && !byMal[malId]) (isM ? needMangaMal : needAnimeMal).push(malId);
                        });
                        if (needAnimeMal.length) Object.assign(byMal, await resolveMalIdsOnAniList(needAnimeMal, 'ANIME'));
                        if (needMangaMal.length) Object.assign(byMal, await resolveMalIdsOnAniList(needMangaMal, 'MANGA'));

                        let imported = 0, skipped = 0;
                        nodes.forEach(node => {
                            const isMangaNode = node.tagName.toLowerCase() === 'manga';
                            const alId = Number(node.querySelector(isMangaNode ? 'manga_anilist_id' : 'series_anilist_id')?.textContent || 0);
                            const malId = Number(node.querySelector(isMangaNode ? 'manga_mangadb_id' : 'series_animedb_id')?.textContent || 0);
                            const resolvedMedia = byMal[malId] || null;
                            const id = alId || resolvedMedia?.id || 0;
                            if (!id) { skipped++; return; }
                            const title = node.querySelector(isMangaNode ? 'manga_title' : 'series_title')?.textContent?.trim() || 'Unknown';
                            const rawStatus = node.querySelector('my_status')?.textContent?.trim() || 'Plan to Watch';
                            const mapped = statusMap[rawStatus] || 'PLANNING';
                            const progress = Number(node.querySelector(isMangaNode ? 'my_read_chapters' : 'my_watched_episodes')?.textContent || 0);
                            const score = Number(node.querySelector('my_score')?.textContent || 0);
                            const totalUnits = Number(node.querySelector(isMangaNode ? 'manga_chapters' : 'series_episodes')?.textContent || 0) || null;
                            const existing = state.userList[id] || {};
                            state.userList[id] = {
                                ...existing,
                                status: mapped,
                                progress,
                                score,
                                anime: existing.anime || resolvedMedia || {
                                    id, idMal: malId || null, title: { english: title, romaji: title },
                                    episodes: isMangaNode ? null : totalUnits, chapters: isMangaNode ? totalUnits : null,
                                    format: isMangaNode ? 'MANGA' : 'TV', genres: [], coverImage: { large: '', extraLarge: '' }
                                },
                                updatedAt: Date.now()
                            };
                            imported++;
                        });
                        saveLocalState();
                        refreshActiveTabUI();
                        showSnackbar(`Imported ${imported} titles from XML${skipped ? ` (${skipped} unresolved skipped)` : ''}`, false, 'RESTORED');
                    } else {
                        const parsed = JSON.parse(raw);
                        if (parsed.userList) state.userList = { ...state.userList, ...parsed.userList };
                        if (Array.isArray(parsed.tasteSeeds)) state.tasteSeeds = parsed.tasteSeeds;
                        saveLocalState();
                        refreshActiveTabUI();
                        showSnackbar('Restored JSON backup successfully', false, 'RESTORED');
                    }
                } catch (err) {
                    showSnackbar('Invalid backup file: ' + (err.message || 'Parse error'), true);
                } finally {
                    event.target.value = '';
                }
            };
            reader.readAsText(file);
        }

        async function sendAndroidExportNotification(filename, fullPath) {
            try {
                const ln = window.Capacitor?.Plugins?.LocalNotifications;
                if (!ln) return;
                const perm = await ln.checkPermissions();
                if (perm?.display !== 'granted') {
                    const req = await ln.requestPermissions();
                    if (req?.display !== 'granted') return;
                }
                await ln.schedule({
                    notifications: [{
                        id: Math.floor(Date.now() % 2147483647),
                        title: `Exported: ${filename}`,
                        body: `Location: ${fullPath}`,
                        smallIcon: 'ic_launcher',
                        autoCancel: true,
                        ongoing: false
                    }]
                });
            } catch (e) {
                console.warn('LocalNotification skipped:', e);
            }
        }

        async function downloadFile(content, filename, mimeType) {
            const fsPlugin = window.Capacitor?.Plugins?.Filesystem;
            const sharePlugin = window.Capacitor?.Plugins?.Share;

            if (fsPlugin) {
                try {
                    const saved = await fsPlugin.writeFile({
                        path: filename,
                        data: content,
                        directory: 'DOCUMENTS',
                        encoding: 'utf8',
                        recursive: true
                    });
                    const savedPath = `Internal Storage/Documents/${filename}`;
                    showSnackbar(`Saved to Documents/${filename}`, false, 'SAVED');
                    await sendAndroidExportNotification(filename, savedPath);
                    if (sharePlugin && saved?.uri) {
                        await sharePlugin.share({
                            title: filename,
                            text: `DingVault export: ${filename}`,
                            url: saved.uri,
                            dialogTitle: 'Save or Share Export File'
                        });
                    }
                    return;
                } catch (err) {
                    console.warn('Native export error:', err);
                    showSnackbar('Save failed: ' + (err.message || 'Storage error'), true);
                    return;
                }
            }

            // Desktop browser fallback
            const blob = new Blob([content], { type: mimeType });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showSnackbar(`Downloaded ${filename}`, false, 'SAVED');
        }

        // ==========================================
        // SHEET & CACHE UTILITIES
        // ==========================================
        function cacheAnime(anime) {
            window.__animeCache = window.__animeCache || {};
            window.__animeCache[anime.id] = anime;
        }

        function getCachedAnime(id) {
            if (state.userList[id]?.anime) return state.userList[id].anime;
            if (window.__animeCache?.[id]) return window.__animeCache[id];
            return state.tasteSeeds.find(s => s.id === id) || state.searchResults.find(s => s.id === id);
        }

        function openSheet(id) {
            const el = document.getElementById(id);
            el.classList.remove('hidden');
            requestAnimationFrame(() => {
                el.classList.remove('opacity-0');
                el.classList.add('sheet-open');
            });
        }

        function closeSheet(id) {
            const el = document.getElementById(id);
            el.classList.add('opacity-0');
            el.classList.remove('sheet-open');
            setTimeout(() => el.classList.add('hidden'), 260);
        }

        
        let snackbarTimer;
        function hideSnackbar() {
            const bar = document.getElementById('snackbar');
            if (!bar) return;
            clearTimeout(snackbarTimer);
            bar.classList.add('opacity-0', '-translate-y-4', 'pointer-events-none');
            bar.classList.remove('pointer-events-auto');
        }

        function showSnackbar(text, isError = false, badge = 'OK') {
            const bar = document.getElementById('snackbar');
            const dot = document.getElementById('snackbar-dot');
            const txt = document.getElementById('snackbar-text');
            const bdg = document.getElementById('snackbar-badge');

            txt.textContent = text;
            bdg.textContent = isError ? 'ERR' : badge;
            dot.className = isError ? 'w-2.5 h-2.5 rounded-full bg-droid-rose shrink-0' : 'w-2.5 h-2.5 rounded-full bg-droid-cyan shrink-0';
            bdg.className = isError
                ? 'px-2.5 py-1 rounded-lg bg-droid-rose/20 hover:bg-droid-rose/30 text-[10px] uppercase tracking-wider font-extrabold text-droid-rose shrink-0 tap-scale cursor-pointer'
                : 'px-2.5 py-1 rounded-lg bg-droid-cyan/15 hover:bg-droid-cyan/25 text-[10px] uppercase tracking-wider font-extrabold text-droid-cyan shrink-0 tap-scale cursor-pointer';

            bar.classList.remove('opacity-0', '-translate-y-4', 'pointer-events-none');
            bar.classList.add('pointer-events-auto');
            clearTimeout(snackbarTimer);
            snackbarTimer = setTimeout(() => {
                hideSnackbar();
            }, 2800);
        }

        function escapeHtml(str) {
            if (!str) return '';
            return String(str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
        }
