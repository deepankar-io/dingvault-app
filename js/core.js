        /**
         * ANIDROID - Taste Analyzer, Personalized Recommendation Engine & Two-Way AniList Client
         */

        const ANILIST_API = 'https://graphql.anilist.co';
        const ANILIST_CLIENT_ID = '59292';
        const STORAGE_LIST_KEY = 'dingvault_v2_userlist';
        const STORAGE_SEEDS_KEY = 'dingvault_v2_tasteseeds';
        const STORAGE_AUTH_KEY = 'dingvault_v2_auth';
        const STORAGE_SYNC_QUEUE_KEY = 'dingvault_sync_queue';
        const LEGACY_LIST_KEY = 'anidroid_v2_userlist';
        const LEGACY_SEEDS_KEY = 'anidroid_v2_tasteseeds';
        const LEGACY_AUTH_KEY = 'anidroid_v2_auth';

        const state = {
            activeTab: 'foryou',
            // Auth state: { token: string, viewer: { id, name, avatar, statistics } }
            auth: null,
            // Map of mediaId -> { entryId, anime, status, progress, score, notes, favorite, updatedAt }
            userList: {},
            // Array of anime objects manually added as Taste Seeds
            tasteSeeds: [],
            // Computed Taste Profile
            tasteDNA: {
                topGenres: [],
                topTags: [],
                topStudios: [],
                seedCount: 0
            },
            // Recommendations state
            recMood: 'ALL',
            recommendations: [],
            isAnalyzing: false,
            // Search state
            searchQuery: '',
            searchSort: 'TRENDING_DESC',
            searchStatusFilter: '',
            searchGenreFilter: '',
            searchFormatFilter: '',
            searchFormatFilters: [],
            searchStatusFilters: [],
            searchGenreFilters: [],
            searchPage: 1,
            searchHasMore: true,
            searchResults: [],
            isSearching: false,
            // My List active pill
            myListStatus: 'ALL',
            // Active Detail Sheet anime
            sheetAnime: null,
            // Offline sync queue
            syncQueue: [],
            // Online/offline status - default to true, verify on first request
            isOnline: true
        };

        // Fallback curated anime with rich tags so Taste Finder works even offline
        const CURATED_FALLBACK = [
            {
                id: 154587,
                title: { romaji: "Sousou no Frieren", english: "Frieren: Beyond Journey's End", native: "葬送のフリーレン" },
                coverImage: { extraLarge: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-gHSraOSa0nBG.jpg", large: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx154587-gHSraOSa0nBG.jpg" },
                bannerImage: "https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587-ivXNJ23SM1xB.jpg",
                format: "TV", episodes: 28, status: "FINISHED", averageScore: 91, popularity: 380000,
                genres: ["Adventure", "Drama", "Fantasy"],
                tags: [{ name: "Magic", rank: 95 }, { name: "Elf", rank: 94 }, { name: "Travel", rank: 90 }, { name: "Iyashikei", rank: 85 }],
                studios: { nodes: [{ name: "MADHOUSE" }] },
                trailer: { id: "Iwr1aLEDpe4", site: "youtube" },
                description: "The adventure is over but life goes on for an elf mage just beginning to learn what living is all about."
            },
            {
                id: 16498,
                title: { romaji: "Shingeki no Kyojin", english: "Attack on Titan", native: "進撃の巨人" },
                coverImage: { extraLarge: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-73IhOXpJZiMF.jpg", large: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx16498-73IhOXpJZiMF.jpg" },
                bannerImage: "https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg",
                format: "TV", episodes: 25, status: "FINISHED", averageScore: 85, popularity: 750000,
                genres: ["Action", "Drama", "Fantasy", "Mystery"],
                tags: [{ name: "Dark Fantasy", rank: 96 }, { name: "Survival", rank: 93 }, { name: "Military", rank: 90 }, { name: "Revenge", rank: 88 }],
                studios: { nodes: [{ name: "WIT STUDIO" }] },
                trailer: { id: "MGRm4IzK1SQ", site: "youtube" },
                description: "Several hundred years ago, humans were nearly exterminated by Titans."
            },
            {
                id: 101348,
                title: { romaji: "Vinland Saga", english: "Vinland Saga", native: "ヴィンランド・サガ" },
                coverImage: { extraLarge: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101348-2fhU22234.jpg", large: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx101348-2fhU22234.jpg" },
                bannerImage: "https://s4.anilist.co/file/anilistcdn/media/anime/banner/101348-112233.jpg",
                format: "TV", episodes: 24, status: "FINISHED", averageScore: 87, popularity: 420000,
                genres: ["Action", "Adventure", "Drama"],
                tags: [{ name: "Historical", rank: 96 }, { name: "Revenge", rank: 94 }, { name: "Anti-Hero", rank: 89 }, { name: "Seinen", rank: 92 }],
                studios: { nodes: [{ name: "WIT STUDIO" }] },
                trailer: { id: "f8JrZ7Q_p-8", site: "youtube" },
                description: "Young Thorfinn grew up listening to the stories of old sailors that had traveled the ocean and reached the place of legend, Vinland."
            },
            {
                id: 9253,
                title: { romaji: "Steins;Gate", english: "Steins;Gate", native: "シュタインズ・ゲート" },
                coverImage: { extraLarge: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx9253-7pdcSQODvxVm.jpg", large: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx9253-7pdcSQODvxVm.jpg" },
                bannerImage: "",
                format: "TV", episodes: 24, status: "FINISHED", averageScore: 89, popularity: 540000,
                genres: ["Drama", "Psychological", "Sci-Fi", "Thriller"],
                tags: [{ name: "Time Manipulation", rank: 98 }, { name: "Conspiracy", rank: 90 }, { name: "Tragedy", rank: 87 }],
                studios: { nodes: [{ name: "White Fox" }] },
                trailer: { id: "uMYhjVwp0Fk", site: "youtube" },
                description: "Self-proclaimed mad scientist Rintarou Okabe rents out a room in a rickety old building in Akihabara."
            }
        ];

        // Reusable GraphQL Media Fragment with Tags & Recommendations
        const MEDIA_FIELDS_FRAGMENT = `
            id
            title { romaji english native }
            coverImage { extraLarge large }
            bannerImage
            format
            episodes
            chapters
            countryOfOrigin
            status
            averageScore
            popularity
            genres
            tags { name rank isMediaSpoiler }
            studios(isMain: true) { nodes { name } }
            nextAiringEpisode { episode airingAt }
            trailer { id site }
            description(asHtml: false)
        `;

        // ==========================================
        // INITIALIZATION
        // ==========================================
        window.addEventListener('DOMContentLoaded', () => {
            loadLocalState();
            if (typeof initTabNotes === 'function') initTabNotes();
            localStorage.setItem('dingvault_media_domain', 'ANIME');
            loadDomainListsFromStorage('ANIME');
            syncMediaDomainUI();
            checkUrlHashForOAuthToken();
            if (window.Capacitor?.Plugins?.App) {
                window.Capacitor.Plugins.App.addListener('appUrlOpen', ({ url }) => {
                    if (url && url.includes('access_token=')) {
                        try { window.Capacitor?.Plugins?.Browser?.close(); } catch (e) {}
                        const hashPart = url.split('#')[1];
                        if (hashPart) {
                            window.location.hash = '#' + hashPart;
                            checkUrlHashForOAuthToken();
                        }
                    }
                });
            }
            updateAccountUI();
            if (typeof renderProfileManagerUI === 'function') renderProfileManagerUI();
            updateMyListBadges();
                if (typeof scheduleCachedAiringNotifications === 'function') scheduleCachedAiringNotifications(false);
            renderTasteSeedsStrip();
            bindSearchInputs();

            // Flush any pending sync queue on app open
            flushSyncQueue();

            // Run Taste Analyzer & Recommendations on boot
            state.recommendations = [];
            runTasteRecommendationEngine(true);
        });

        function loadLocalState() {
            try {
                // Migrate legacy anidroid keys to dingvault keys
                const legacyList = localStorage.getItem(LEGACY_LIST_KEY);
                const legacySeeds = localStorage.getItem(LEGACY_SEEDS_KEY);
                const legacyAuth = localStorage.getItem(LEGACY_AUTH_KEY);

                if (legacyList) {
                    state.userList = JSON.parse(legacyList);
                    localStorage.setItem(STORAGE_LIST_KEY, legacyList);
                    localStorage.removeItem(LEGACY_LIST_KEY);
                }

                if (legacySeeds) {
                    state.tasteSeeds = JSON.parse(legacySeeds);
                    localStorage.setItem(STORAGE_SEEDS_KEY, legacySeeds);
                    localStorage.removeItem(LEGACY_SEEDS_KEY);
                }

                if (legacyAuth) {
                    state.auth = JSON.parse(legacyAuth);
                    localStorage.setItem(STORAGE_AUTH_KEY, legacyAuth);
                    localStorage.removeItem(LEGACY_AUTH_KEY);
                }

                // Now read the new keys
                const rawList = localStorage.getItem(STORAGE_LIST_KEY);
                if (rawList) state.userList = JSON.parse(rawList);

                const rawSeeds = localStorage.getItem(STORAGE_SEEDS_KEY);
                if (rawSeeds) state.tasteSeeds = JSON.parse(rawSeeds);

                const rawAuth = localStorage.getItem(STORAGE_AUTH_KEY);
                if (rawAuth) state.auth = JSON.parse(rawAuth);

                // Load offline sync queue
                const rawQueue = localStorage.getItem(STORAGE_SYNC_QUEUE_KEY);
                if (rawQueue) state.syncQueue = JSON.parse(rawQueue);
            } catch (e) {
                console.warn('Failed reading localStorage', e);
            }
        }

        function saveLocalState() {
            try {
                if (typeof persistActiveDomainLists === 'function') persistActiveDomainLists();
                else {
                    localStorage.setItem(STORAGE_LIST_KEY, JSON.stringify(state.userList));
                    localStorage.setItem(STORAGE_SEEDS_KEY, JSON.stringify(state.tasteSeeds));
                }
                if (state.auth) localStorage.setItem(STORAGE_AUTH_KEY, JSON.stringify(state.auth));
                else localStorage.removeItem(STORAGE_AUTH_KEY);
                localStorage.setItem(STORAGE_SYNC_QUEUE_KEY, JSON.stringify(state.syncQueue));
                updateMyListBadges();
            } catch (e) {
                showSnackbar('Local storage error', true);
            }
        }

