        // ==========================================
        // TASTE ANALYZER & SMART RECOMMENDATION ENGINE
        // ==========================================
        function computeUserTasteDNA() {
            const genreWeights = {};
            const tagWeights = {};
            const studioWeights = {};
            const excludeIds = new Set();
            const seedSources = [];

            // 1. Gather signals from user's watchlist (especially high-rated, favorites, completed, watching)
            const isMangaDom = (typeof getMediaDomain === 'function') && getMediaDomain() === 'MANGA';
            Object.values(state.userList).forEach(entry => {
                if (!entry.anime) return;
                const isMangaItem = ['MANGA', 'NOVEL', 'ONE_SHOT'].includes(entry.anime.format);
                if (isMangaDom !== isMangaItem) return;
                if (entry.status && entry.status !== 'NONE') {
                    excludeIds.add(entry.anime.id);
                }

                if (entry.status === 'DROPPED') return; // Don't recommend based on dropped shows

                let weight = 1.0;
                if (entry.favorite) weight += 2.5;
                if (entry.score >= 9) weight += 2.5;
                else if (entry.score >= 8) weight += 1.8;
                else if (entry.score >= 7) weight += 1.0;
                else if (entry.score > 0 && entry.score <= 5) weight -= 0.7;

                if (entry.status === 'COMPLETED' || entry.status === 'WATCHING') weight += 0.5;

                if (weight > 0) {
                    seedSources.push({ anime: entry.anime, weight });
                    accumulateAnimeFeatures(entry.anime, weight, genreWeights, tagWeights, studioWeights);
                }
            });

            // 2. Gather strong signals from manually selected Taste Seeds
            state.tasteSeeds.forEach(seedAnime => {
                excludeIds.add(seedAnime.id);
                const weight = 3.5; // High explicit user intent
                seedSources.push({ anime: seedAnime, weight });
                accumulateAnimeFeatures(seedAnime, weight, genreWeights, tagWeights, studioWeights);
            });

            // Sort top genres, tags, and studios
            const sortedGenres = Object.entries(genreWeights)
                .filter(([, w]) => w > 0)
                .sort((a, b) => b[1] - a[1]);

            const sortedTags = Object.entries(tagWeights)
                .filter(([, w]) => w > 0)
                .sort((a, b) => b[1] - a[1]);

            const sortedStudios = Object.entries(studioWeights)
                .filter(([, w]) => w > 0)
                .sort((a, b) => b[1] - a[1]);

            // Sort top seed anime so we can query AniList's community recommendations for them
            seedSources.sort((a, b) => b.weight - a.weight);

            state.tasteDNA = {
                topGenres: sortedGenres.slice(0, 6),
                topTags: sortedTags.slice(0, 8),
                topStudios: sortedStudios.slice(0, 4),
                topSeedAnimes: seedSources.slice(0, 4).map(s => s.anime),
                excludeIds,
                genreWeights,
                tagWeights,
                studioWeights
            };

            renderTasteDNAUI();
            return state.tasteDNA;
        }

        function accumulateAnimeFeatures(anime, weight, genreWeights, tagWeights, studioWeights) {
            (anime.genres || []).forEach(g => {
                genreWeights[g] = (genreWeights[g] || 0) + weight;
            });

            (anime.tags || []).forEach(t => {
                if (t.isMediaSpoiler) return;
                const rankFactor = (t.rank || 60) / 100;
                tagWeights[t.name] = (tagWeights[t.name] || 0) + (weight * rankFactor);
            });

            (anime.studios?.nodes || []).forEach(st => {
                studioWeights[st.name] = (studioWeights[st.name] || 0) + (weight * 0.8);
            });
        }

        function renderTasteDNAUI() {
            const dna = state.tasteDNA;
            const genresEl = document.getElementById('dna-genres-container');
            const tagsBox = document.getElementById('dna-tags-container');
            const tagsList = document.getElementById('dna-tags-list');
            const summaryEl = document.getElementById('dna-source-summary');

            const trackedCount = Object.values(state.userList).filter(e => e.status && e.status !== 'NONE').length;
            const seedCount = state.tasteSeeds.length;

            if (dna.topGenres.length === 0) {
                summaryEl.textContent = 'No taste profile yet — add seeds or sync list';
                genresEl.innerHTML = `<span class="px-2.5 py-1 rounded-lg bg-droid-bg border border-droid-border text-[11px] text-droid-muted">Tap "+ Add Seed" below to pick 1–3 anime you love</span>`;
                tagsBox.classList.add('hidden');
                return;
            }

            summaryEl.textContent = `Built from ${trackedCount} list titles & ${seedCount} taste seeds`;

            const maxGenreScore = dna.topGenres[0][1];
            genresEl.innerHTML = dna.topGenres.slice(0, 5).map(([genre, score]) => {
                const pct = Math.min(99, Math.max(55, Math.round((score / maxGenreScore) * 98)));
                return `
                    <span class="px-2.5 py-1 rounded-xl bg-droid-cyan/15 border border-droid-cyan/30 text-droid-cyan text-[11px] font-bold flex items-center gap-1">
                        <span>${genre}</span>
                        <span class="text-[10px] opacity-80">${pct}%</span>
                    </span>
                `;
            }).join('');

            if (dna.topTags.length > 0) {
                tagsBox.classList.remove('hidden');
                tagsList.innerHTML = dna.topTags.slice(0, 6).map(([tag]) => `
                    <span class="px-2 py-0.5 rounded-lg bg-droid-bg border border-droid-border text-[10px] font-semibold text-droid-violet">
                        #${tag}
                    </span>
                `).join('');
            } else {
                tagsBox.classList.add('hidden');
            }
        }

        async function runTasteRecommendationEngine(showFeedback = false) {
            const reqId = (state._recReqId = (state._recReqId || 0) + 1);
            const reqDomain = getMediaDomain();
            state.isAnalyzing = true;

            const dna = computeUserTasteDNA();
            const skel = document.getElementById('recs-skeleton');
            const listEl = document.getElementById('recommendations-list');
            skel.classList.remove('hidden');
            listEl.classList.add('hidden');

            try {
                const candidateMap = new Map();
                const peerRecReasons = {}; // mediaId -> string seed title

                // Query 1: Fetch direct community recommendations from top seed anime
                if (dna.topSeedAnimes.length > 0) {
                    const topSeed = dna.topSeedAnimes[0];
                    try {
                        const seedRecData = await aniListGraphQL(`
                            query ($id: Int) {
                                Media(id: $id) {
                                    recommendations(perPage: 12, sort: RATING_DESC) {
                                        nodes {
                                            rating
                                            mediaRecommendation {
                                                ${MEDIA_FIELDS_FRAGMENT}
                                            }
                                        }
                                    }
                                }
                            }
                        `, { id: topSeed.id });

                        (seedRecData.Media?.recommendations?.nodes || []).forEach(node => {
                            const rec = node.mediaRecommendation;
                            if (rec && !dna.excludeIds.has(rec.id)) {
                                candidateMap.set(rec.id, rec);
                                peerRecReasons[rec.id] = topSeed.title.english || topSeed.title.romaji;
                            }
                        });
                    } catch (e) {
                        console.warn('Seed direct rec lookup skipped:', e);
                    }
                }

                // Query 2: Fetch genre & tag-matched candidates from AniList
                const queryGenres = dna.topGenres.slice(0, 3).map(g => g[0]);
                const queryTags = dna.topTags.slice(0, 3).map(t => t[0]);

                const variables = {
                    perPage: 28,
                    sort: state.recMood === 'HIDDEN_GEMS' ? ['SCORE_DESC'] : ['SCORE_DESC', 'POPULARITY_DESC']
                };

                if (queryGenres.length > 0) variables.genre_in = queryGenres;
                if (queryTags.length > 0 && state.recMood !== 'MOVIES') variables.tag_in = queryTags;
                if (state.recMood === 'MOVIES') variables.format = 'MOVIE';
                if (state.recMood === 'TOP_RATED') variables.averageScore_greater = 81;

                variables.mediaType = getMediaDomain();
                if (variables.mediaType === 'MANGA' && state.mangaOriginFilter && state.mangaOriginFilter !== 'ALL') {
                    variables.countryOfOrigin = state.mangaOriginFilter;
                }
                if (variables.mediaType === 'MANGA') {
                    if (variables.format === 'MOVIE') delete variables.format;
                    if (state.recMood === 'SHORT') variables.chapters_greater = 199;
                    if (state.recMood === 'MOVIES') variables.status = 'FINISHED';
                }
                const pageData = await aniListGraphQL(`
                    query ($mediaType: MediaType, $countryOfOrigin: CountryCode, $perPage: Int, $sort: [MediaSort], $genre_in: [String], $tag_in: [String], $format: MediaFormat, $status: MediaStatus, $chapters_greater: Int, $averageScore_greater: Int) {
                        Page(page: 1, perPage: $perPage) {
                            media(
                                type: $mediaType,
                                countryOfOrigin: $countryOfOrigin,
                                sort: $sort,
                                genre_in: $genre_in,
                                tag_in: $tag_in,
                                format: $format,
                                status: $status,
                                chapters_greater: $chapters_greater,
                                averageScore_greater: $averageScore_greater${localStorage.getItem('dingvault_nsfw_enabled') === 'true' ? '' : ',\n                                isAdult: false'}
                            ) {
                                ${MEDIA_FIELDS_FRAGMENT}
                            }
                        }
                    }
                `, variables);

                let q2Media = pageData.Page?.media || [];
                if (variables.mediaType === 'MANGA' && variables.countryOfOrigin && q2Media.length < 6) {
                    try {
                        const broadOrigin = await aniListGraphQL(`
                            query ($countryOfOrigin: CountryCode, $isAdult: Boolean) {
                                Page(page: 1, perPage: 24) {
                                    media(type: MANGA, countryOfOrigin: $countryOfOrigin, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: $isAdult) {
                                        ${MEDIA_FIELDS_FRAGMENT}
                                    }
                                }
                            }
                        `, {
                            countryOfOrigin: variables.countryOfOrigin,
                            isAdult: localStorage.getItem('dingvault_nsfw_enabled') === 'true' ? undefined : false
                        });
                        const seenIds = new Set(q2Media.map(x => x.id));
                        (broadOrigin.Page?.media || []).forEach(m => {
                            if (!seenIds.has(m.id)) { seenIds.add(m.id); q2Media.push(m); }
                        });
                    } catch (e) {}
                }
                q2Media.forEach(media => {
                    if (!dna.excludeIds.has(media.id) && !candidateMap.has(media.id)) {
                        candidateMap.set(media.id, media);
                    }
                });

                // Score & rank every candidate against the user's Taste DNA
                let scoredCandidates = Array.from(candidateMap.values()).map(media => {
                    return scoreCandidateMatch(media, dna, peerRecReasons[media.id]);
                });

                // Apply Mood Post-Filters
                if (state.recMood === 'HIDDEN_GEMS') {
                    scoredCandidates = scoredCandidates.filter(c => (c.anime.popularity || 0) < 160000 && (c.anime.averageScore || 0) >= 75);
                } else if (state.recMood === 'SHORT') {
                    const isMangaDom = (getMediaDomain() === 'MANGA');
                    scoredCandidates = isMangaDom
                        ? scoredCandidates.filter(c => c.anime.chapters && c.anime.chapters >= 200)
                        : scoredCandidates.filter(c => c.anime.episodes && c.anime.episodes <= 13);
                } else if (state.recMood === 'MOVIES' && getMediaDomain() === 'MANGA') {
                    scoredCandidates = scoredCandidates.filter(c => c.anime.status === 'FINISHED');
                } else if (state.recMood === 'TOP_RATED') {
                    scoredCandidates = scoredCandidates.filter(c => (c.anime.averageScore || 0) >= 82);
                }

                scoredCandidates.sort((a, b) => b.matchPercent - a.matchPercent);
                if (reqId !== state._recReqId) return; // stale: a newer request (domain/filter change) owns the UI
                state.recommendations = scoredCandidates.slice(0, 18);
                try { localStorage.setItem(`dingvault_last_recs_${reqDomain}`, JSON.stringify(state.recommendations)); } catch (e) {}

                if (showFeedback) {
                    showSnackbar(`Found ${state.recommendations.length} personalized matches!`, false, 'DNA');
                }
            } catch (err) {
                console.warn('Using fallback recommendations:', err);
                if (reqId === state._recReqId) {
                    let cachedRecs = null;
                    try { cachedRecs = JSON.parse(localStorage.getItem(`dingvault_last_recs_${reqDomain}`) || 'null'); } catch (e) {}
                    if (Array.isArray(cachedRecs) && cachedRecs.length > 0) {
                        state.recommendations = cachedRecs;
                    } else {
                        state.recommendations = reqDomain === 'MANGA' ? [] : CURATED_FALLBACK
                            .filter(m => !dna.excludeIds.has(m.id))
                            .map(m => scoreCandidateMatch(m, dna, null));
                    }
                }
            } finally {
                if (reqId === state._recReqId) {
                    state.isAnalyzing = false;
                    skel.classList.add('hidden');
                    listEl.classList.remove('hidden');
                    renderRecommendationsList();
                }
            }
        }

        function scoreCandidateMatch(anime, dna, peerSeedTitle) {
            let rawPoints = 0;
            const matchedGenres = [];
            const matchedTags = [];
            let matchedStudio = null;

            // Genre overlap
            (anime.genres || []).forEach(g => {
                if (dna.genreWeights?.[g]) {
                    rawPoints += dna.genreWeights[g] * 2.2;
                    matchedGenres.push(g);
                }
            });

            // Tag/trope overlap
            (anime.tags || []).forEach(t => {
                if (!t.isMediaSpoiler && dna.tagWeights?.[t.name]) {
                    rawPoints += dna.tagWeights[t.name] * 1.8;
                    if (matchedTags.length < 2) matchedTags.push(t.name);
                }
            });

            // Studio affinity
            (anime.studios?.nodes || []).forEach(st => {
                if (dna.studioWeights?.[st.name]) {
                    rawPoints += 4;
                    matchedStudio = st.name;
                }
            });

            // Peer seed bonus
            if (peerSeedTitle) rawPoints += 8;

            // Quality bonus
            const avgScore = anime.averageScore || 75;
            rawPoints += (avgScore - 70) * 0.25;

            // Normalize into realistic 74% - 99% Match Score
            const matchPercent = dna.topGenres.length === 0
                ? Math.min(96, Math.max(80, avgScore))
                : Math.min(99, Math.max(50, Math.round(50 + Math.min(49, rawPoints * 0.16))));

            // Build human-readable match explanation
            const reasons = [];
            if (peerSeedTitle) {
                reasons.push(`Recommended for fans of ${peerSeedTitle}`);
            }
            if (matchedGenres.length > 0) {
                reasons.push(`Matches ${matchedGenres.slice(0, 2).join(' & ')}`);
            }
            if (matchedTags.length > 0) {
                reasons.push(`Trope: ${matchedTags.join(', ')}`);
            }
            if (matchedStudio) {
                reasons.push(`Studio ${matchedStudio}`);
            }
            if (reasons.length === 0) {
                reasons.push(`Critically acclaimed (${avgScore}% on AniList)`);
            }

            return {
                anime,
                matchPercent,
                reasonText: reasons.join(' • ')
            };
        }

        function setRecMood(mood) {
            state.recMood = mood;
            document.querySelectorAll('.mood-pill').forEach(p => {
                p.className = 'mood-pill h-9 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap bg-droid-surface border border-droid-border text-droid-muted tap-scale';
            });
            const active = document.getElementById(`mood-${mood}`);
            if (active) {
                active.className = 'mood-pill h-9 px-3.5 rounded-full text-xs font-extrabold whitespace-nowrap bg-droid-cyan text-droid-bg tap-scale';
            }
            runTasteRecommendationEngine(false);
        }

        function renderRecommendationsList() {
            const container = document.getElementById('recommendations-list');
            const countLabel = document.getElementById('rec-count-label');
            const matchEnabled = Boolean(state.recMatchEnabled);
            const minMatch = matchEnabled ? Number(state.recMinMatch || 75) : 0;
            const hideInList = Boolean(state.recHideInList);
            const fyGenres = Array.isArray(state.recGenreFilters) ? state.recGenreFilters : [];

            const isMangaDom = getMediaDomain() === 'MANGA';
            const filteredRecs = (state.recommendations || []).filter(({ anime, matchPercent }) => {
                const isMangaItem = ['MANGA', 'NOVEL', 'ONE_SHOT'].includes(anime.format);
                if (isMangaDom !== isMangaItem) return false;
                if (getMediaDomain() === 'MANGA' && state.mangaOriginFilter && state.mangaOriginFilter !== 'ALL') {
                    if (anime.countryOfOrigin && anime.countryOfOrigin !== state.mangaOriginFilter) return false;
                }
                if ((matchPercent || 0) < minMatch) return false;
                if (hideInList) {
                    const entry = state.userList?.[anime.id];
                    if (entry && entry.status && entry.status !== 'NONE') return false;
                }
                if (fyGenres.length > 0) {
                    const animeGenres = new Set([...(anime.genres || []), ...((anime.tags || []).map(t => t.name))]);
                    if (!fyGenres.some(g => animeGenres.has(g))) return false;
                }
                return true;
            });

            countLabel.textContent = `${filteredRecs.length} matches`;

            if (filteredRecs.length === 0) {
                container.innerHTML = `
                    <div class="bg-droid-surface border border-droid-border rounded-3xl p-8 text-center">
                        <p class="text-sm font-bold text-white">No matches for your current For You filters</p>
                        <p class="text-xs text-droid-muted mt-1">Try lowering Min Match %, resetting Filters, or adding another Taste Seed.</p>
                    </div>
                `;
                return;
            }

            container.innerHTML = filteredRecs.map(({ anime, matchPercent, reasonText }) => {
                cacheAnime(anime);
                const title = anime.title.english || anime.title.romaji;
                const cover = getCoverUrl(anime) || 'https://placehold.co/240x360/141923/3db4f2?text=Anime';
                const inList = state.userList[anime.id] && state.userList[anime.id].status !== 'NONE';

                return `
                    <div onclick="openDetailSheet(${anime.id})" class="bg-droid-surface border border-droid-border rounded-3xl p-3 flex gap-3.5 tap-scale cursor-pointer">
                        <div class="relative w-24 aspect-[2/3] rounded-2xl overflow-hidden bg-droid-surfaceLight shrink-0">
                            <img src="${cover}" alt="${escapeHtml(title)}" loading="lazy" class="w-full h-full object-cover">
                            <span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/75 text-[10px] font-extrabold text-droid-green">
                                ★ ${anime.averageScore || 'N/A'}%
                            </span>
                        </div>

                        <div class="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                            <div>
                                <div class="flex items-center justify-between gap-2 mb-1">
                                    <span class="px-2 py-0.5 rounded-md bg-gradient-to-r from-droid-cyan/20 to-droid-violet/20 border border-droid-cyan/30 text-droid-cyan text-[10px] font-extrabold">
                                        ${matchPercent}% Match
                                    </span>
                                    <span class="text-[10px] font-semibold text-droid-muted">${anime.format || 'TV'} • ${anime.episodes ? anime.episodes + ' Ep' : '?'}</span>
                                </div>

                                <h4 class="font-display font-bold text-sm text-white line-clamp-2 leading-snug">${escapeHtml(title)}</h4>

                                <p class="text-[11px] text-droid-violet font-medium line-clamp-2 mt-1 leading-relaxed">
                                    ${escapeHtml(reasonText)}
                                </p>
                            </div>

                            <!-- Quick Save to AniList Action Row -->
                            <div class="flex items-center gap-2 pt-2">
                                ${inList ? `
                                    <span class="h-8 px-3 rounded-xl bg-droid-green/15 text-droid-green text-[11px] font-extrabold flex items-center gap-1">
                                        ✓ In My List
                                    </span>
                                ` : `
                                    <button onclick="event.stopPropagation(); quickSaveAnimeToList(${anime.id}, 'PLANNING')" class="h-8 px-3 rounded-xl bg-droid-cyan text-droid-bg text-[11px] font-extrabold flex items-center gap-1 tap-scale">
                                        <span>${getMediaDomain() === 'MANGA' ? '+ Plan to Read' : '+ Plan to Watch'}</span>
                                    </button>
                                `}
                                <button onclick="event.stopPropagation(); addAnimeAsSeed(${anime.id})" class="h-8 px-2.5 rounded-xl bg-droid-bg border border-droid-border text-droid-muted hover:text-white text-[11px] font-bold tap-scale" title="Similar to this">
                                    🧬 Similar
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');
        }

        // ==========================================
        // TASTE SEEDS MANAGEMENT
        // ==========================================
        function renderTasteSeedsStrip() {
            const strip = document.getElementById('taste-seeds-strip');
            if (state.tasteSeeds.length === 0) {
                strip.innerHTML = `
                    <button onclick="openSeedPickerSheet()" class="w-full h-14 rounded-2xl border border-dashed border-droid-border hover:border-droid-cyan text-xs text-droid-muted flex items-center justify-center gap-2 tap-scale">
                        <span>${getMediaDomain() === 'MANGA' ? '+ Tap to pick manga you love (e.g. Solo Leveling, Berserk)' : '+ Tap to pick anime you love (e.g. Frieren, Death Note)'}</span>
                    </button>
                `;
                return;
            }

            strip.innerHTML = state.tasteSeeds.map(anime => {
                cacheAnime(anime);
                const title = anime.title.english || anime.title.romaji;
                const cover = anime.coverImage?.large || anime.coverImage?.extraLarge || '';
                return `
                    <div class="relative w-16 shrink-0 group">
                        <img onclick="openDetailSheet(${anime.id})" src="${cover}" alt="${escapeHtml(title)}" class="w-16 h-22 aspect-[2/3] object-cover rounded-xl border border-droid-cyan/40 bg-droid-bg cursor-pointer">
                        <button onclick="removeTasteSeed(${anime.id})" class="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-droid-rose text-droid-bg font-extrabold text-[10px] flex items-center justify-center shadow-md tap-scale" aria-label="Remove Seed">
                            ✕
                        </button>
                        <p class="text-[10px] text-droid-muted truncate mt-1 text-center">${escapeHtml(title)}</p>
                    </div>
                `;
            }).join('');
        }

        function addAnimeAsSeed(animeId) {
            const anime = getCachedAnime(animeId);
            if (!anime) return;
            if (state.tasteSeeds.some(s => s.id === anime.id)) {
                showSnackbar('Already in your Taste Seeds');
                return;
            }
            if (state.tasteSeeds.length >= 8) {
                state.tasteSeeds.shift(); // Keep latest 8 seeds
            }
            state.tasteSeeds.push(anime);
            saveLocalState();
            renderTasteSeedsStrip();
            showSnackbar(`Added "${anime.title.english || anime.title.romaji}" to Taste Seeds 🧬`);
            runTasteRecommendationEngine(false);
        }

        function removeTasteSeed(animeId) {
            state.tasteSeeds = state.tasteSeeds.filter(s => s.id !== animeId);
            saveLocalState();
            renderTasteSeedsStrip();
            runTasteRecommendationEngine(false);
        }

        function openSeedPickerSheet() {
            openSheet('seed-picker-sheet');
            setTimeout(() => document.getElementById('seed-search-input').focus(), 250);
        }

        function closeSeedPickerSheet() {
            closeSheet('seed-picker-sheet');
        }

