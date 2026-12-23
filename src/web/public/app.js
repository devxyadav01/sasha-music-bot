(() => {
    const state = {
        guilds: [],
        activeGuildId: null,
        player: null,
        settings: null,
        filters: [],
        lyrics: null,
        lyricsForId: null,
        lastLyricIdx: -1,
        dragIdx: null,
        token: new URLSearchParams(location.search).get('token') || '',
    };

    const $ = (id) => document.getElementById(id);

    function esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmt(ms) {
        if (!ms || ms <= 0 || !Number.isFinite(ms)) return '0:00';
        const s = Math.floor(ms / 1000);
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const sec = String(s % 60).padStart(2, '0');
        return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
    }

    function toast(msg) {
        const el = $('toast');
        el.textContent = msg;
        el.classList.remove('hidden');
        clearTimeout(toast._t);
        toast._t = setTimeout(() => el.classList.add('hidden'), 2800);
    }

    async function api(path, options = {}) {
        const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
        if (state.token) headers.Authorization = `Bearer ${state.token}`;
        const res = await fetch(path, { ...options, headers });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
        return data;
    }

    function connectWs() {
        const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        const qs = state.token ? `?token=${encodeURIComponent(state.token)}` : '';
        const ws = new WebSocket(`${proto}//${location.host}/ws${qs}`);
        ws.onmessage = (evt) => {
            const msg = JSON.parse(evt.data);
            if (msg.type === 'init' && Array.isArray(msg.players)) {
                const match = msg.players.find((p) => p.guildId === state.activeGuildId);
                if (match) {
                    state.player = match;
                    renderPlayer();
                }
            }
            if (msg.type === 'player' && msg.player.guildId === state.activeGuildId) {
                state.player = msg.player;
                renderPlayer();
            }
            if (msg.type === 'removed' && msg.guildId === state.activeGuildId) {
                state.player = null;
                renderPlayer();
            }
        };
        ws.onclose = () => setTimeout(connectWs, 3000);
    }

    async function loadHealth() {
        try {
            const h = await api('/api/health');
            const online = h.nodes.some((n) => n.state === 2);
            const pill = $('node-status');
            pill.classList.toggle('online', online);
            pill.innerHTML = `<span class="dot"></span><span>${online ? `${h.nodes.length} node online · ${h.activePlayers} active` : 'Audio node offline'}</span>`;
        } catch {
            $('node-status').innerHTML = `<span class="dot"></span><span>Disconnected</span>`;
        }
    }

    async function loadFilters() {
        state.filters = await api('/api/filters');
        renderFilters();
    }

    async function loadGuilds() {
        state.guilds = await api('/api/guilds');
        const list = $('guild-list');
        if (!state.guilds.length) {
            list.innerHTML = `<div class="empty-muted">No servers yet. Invite Sasha to a server.</div>`;
            return;
        }
        if (!state.activeGuildId) {
            const playing = state.guilds.find((g) => g.playing) || state.guilds[0];
            state.activeGuildId = playing.id;
        }
        list.innerHTML = state.guilds
            .map(
                (g) => `
            <button class="guild-item ${g.id === state.activeGuildId ? 'active' : ''}" data-guild="${g.id}">
                ${g.icon ? `<img class="guild-avatar" src="${esc(g.icon)}" alt="" />` : `<div class="guild-avatar">${esc(g.name.charAt(0))}</div>`}
                <div class="guild-meta">
                    <div class="guild-name">${esc(g.name)}</div>
                    <div class="guild-sub">${g.playing ? `▸ ${esc(g.currentTitle)}` : `${g.memberCount} members`}</div>
                </div>
            </button>`
            )
            .join('');

        list.querySelectorAll('.guild-item').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.activeGuildId = btn.dataset.guild;
                loadGuilds();
                loadGuildState();
            });
        });

        await loadGuildState();
    }

    async function loadGuildState() {
        if (!state.activeGuildId) return;
        const data = await api(`/api/guilds/${state.activeGuildId}/state`);
        state.player = data.player;
        state.settings = data.settings;
        renderPlayer();
        renderInsights(data.stats);
        renderSettings();
    }

    async function loadLyricsForCurrent() {
        const cur = state.player?.current;
        if (!cur) {
            state.lyrics = null;
            state.lyricsForId = null;
            $('lyrics-body').innerHTML = `<div class="empty-muted">Lyrics appear here automatically when a track plays.</div>`;
            return;
        }
        if (state.lyricsForId === cur.identifier) return;
        state.lyricsForId = cur.identifier;
        $('lyrics-body').innerHTML = `<div class="empty-muted">◌ Fetching lyrics…</div>`;
        try {
            const res = await api(`/api/guilds/${state.activeGuildId}/lyrics`);
            if (!res.found) {
                state.lyrics = null;
                $('lyrics-body').innerHTML = `<div class="empty-muted">No lyrics found for this track.</div>`;
                return;
            }
            state.lyrics = res;
            state.lastLyricIdx = -1;
            if (res.synced && res.lines.length) {
                $('lyrics-body').innerHTML = res.lines
                    .map((l, i) => `<div class="lyric-line" data-idx="${i}" data-ms="${l.timeMs}">${esc(l.text || '· · ·')}</div>`)
                    .join('');
                $('lyrics-body').querySelectorAll('.lyric-line').forEach((el) => {
                    el.addEventListener('click', () => control('seek', Number(el.dataset.ms)));
                });
            } else {
                $('lyrics-body').innerHTML = `<div class="lyric-line" style="white-space:pre-line">${esc(res.plain)}</div>`;
            }
        } catch {
            $('lyrics-body').innerHTML = `<div class="empty-muted">Could not load lyrics.</div>`;
        }
    }

    function updateLyricsHighlight() {
        if (!state.lyrics?.synced || !state.player?.current) return;
        const pos = state.player.position || 0;
        let activeIdx = 0;
        for (let i = 0; i < state.lyrics.lines.length; i++) {
            if (state.lyrics.lines[i].timeMs <= pos) activeIdx = i;
            else break;
        }
        const nodes = $('lyrics-body').querySelectorAll('.lyric-line');
        const changed = activeIdx !== state.lastLyricIdx;
        state.lastLyricIdx = activeIdx;
        nodes.forEach((n, i) => {
            const isActive = i === activeIdx;
            n.classList.toggle('active', isActive);
            if (isActive && changed) {
                n.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });
    }

    function renderPlayer() {
        const p = state.player;
        const cur = p?.current;
        const art = $('track-art');
        const ph = $('art-placeholder');

        if (cur?.artworkUrl) {
            art.src = cur.artworkUrl;
            art.classList.remove('hidden');
            ph.classList.add('hidden');
            $('ambient-bg').style.backgroundImage = `radial-gradient(circle at 20% 20%, rgba(201,167,235,0.2), transparent 45%), url('${cur.artworkUrl}')`;
            $('ambient-bg').style.backgroundSize = 'cover';
            $('ambient-bg').style.opacity = '0.26';
        } else {
            art.classList.add('hidden');
            ph.classList.remove('hidden');
            $('ambient-bg').style.opacity = '1';
        }

        $('player-state').textContent = !cur
            ? '◌ IDLE'
            : p.paused
              ? `‖ PAUSED · ${p.voiceChannelName}`
              : `▸ PLAYING · ${p.voiceChannelName}`;
        $('track-title').textContent = cur ? cur.title : 'Nothing playing';
        $('track-artist').textContent = cur ? `${cur.author}  ·  requested by ${cur.requester.tag}` : 'Join a voice channel in Discord or queue a song above';

        const chips = [];
        if (cur) chips.push(cur.sourceName);
        if (p?.loop && p.loop !== 'off') chips.push(`loop ${p.loop}`);
        if (p?.activeFilter && p.activeFilter !== 'clear') chips.push(p.activeFilter);
        if (p?.autoplay) chips.push('autoplay');
        if (p?.fairQueue) chips.push('fair queue');
        if (p?.nodeName) chips.push(p.nodeName);
        $('track-chips').innerHTML = chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('');

        $('btn-toggle').textContent = !cur || p.paused ? '▸' : '‖';
        $('btn-loop').classList.toggle('active', p?.loop && p.loop !== 'off');
        $('btn-autoplay').classList.toggle('active', Boolean(p?.autoplay));
        $('btn-fair').classList.toggle('active', Boolean(p?.fairQueue));

        if (p) {
            $('volume-slider').value = p.volume;
            $('volume-label').textContent = `${p.volume}%`;
            $('speed-slider').value = p.speed;
            $('speed-val').textContent = `${Number(p.speed).toFixed(2)}×`;
            $('pitch-slider').value = p.pitch;
            $('pitch-val').textContent = `${Number(p.pitch).toFixed(2)}×`;
        }

        renderTimeline();
        renderQueue();
        renderFilters();
        loadLyricsForCurrent();
    }

    function renderTimeline() {
        const cur = state.player?.current;
        if (!cur) {
            $('time-current').textContent = '0:00';
            $('time-total').textContent = '0:00';
            $('progress-fill').style.width = '0%';
            return;
        }
        const pos = state.player.position || 0;
        const pct = cur.isStream || !cur.length ? 100 : Math.min(100, (pos / cur.length) * 100);
        $('time-current').textContent = fmt(pos);
        $('time-total').textContent = cur.isStream ? 'live' : fmt(cur.length);
        $('progress-fill').style.width = `${pct}%`;
    }

    function renderQueue() {
        const queue = state.player?.queue || [];
        $('queue-count').textContent = String(queue.length);
        const list = $('queue-list');
        if (!queue.length) {
            list.innerHTML = `<div class="empty-muted">Queue is empty. Drag items to reorder once added.</div>`;
            return;
        }
        list.innerHTML = queue
            .map(
                (tr, i) => `
            <div class="queue-item" draggable="true" data-idx="${i}">
                <span class="queue-idx mono">${String(i + 1).padStart(2, '0')}</span>
                <div class="queue-info">
                    <div class="queue-title">${esc(tr.title)}</div>
                    <div class="queue-author">${esc(tr.author)} · ${esc(tr.requester.tag)}</div>
                </div>
                <span class="mono muted">${tr.isStream ? 'live' : fmt(tr.length)}</span>
                <button class="queue-remove" data-rm="${i}" title="Remove">×</button>
            </div>`
            )
            .join('');

        list.querySelectorAll('.queue-remove').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                control('remove', null, { index: Number(btn.dataset.rm) });
            });
        });

        list.querySelectorAll('.queue-item').forEach((el) => {
            el.addEventListener('dragstart', () => {
                state.dragIdx = Number(el.dataset.idx);
                el.classList.add('dragging');
            });
            el.addEventListener('dragend', () => el.classList.remove('dragging'));
            el.addEventListener('dragover', (e) => e.preventDefault());
            el.addEventListener('drop', (e) => {
                e.preventDefault();
                const to = Number(el.dataset.idx);
                if (state.dragIdx !== null && state.dragIdx !== to) {
                    control('move', null, { from: state.dragIdx, to });
                }
                state.dragIdx = null;
            });
        });
    }

    function renderFilters() {
        const active = state.player?.activeFilter || 'clear';
        $('active-filter-badge').textContent = active;
        $('filter-grid').innerHTML = state.filters
            .map(
                (f) => `
            <button class="filter-card ${f.id === active ? 'active' : ''}" data-filter="${f.id}">
                <div class="filter-name">${f.label}</div>
                <div class="filter-desc">${f.description}</div>
            </button>`
            )
            .join('');

        $('filter-grid').querySelectorAll('.filter-card').forEach((btn) => {
            btn.addEventListener('click', () => control('filter', btn.dataset.filter));
        });
    }

    function renderInsights(stats) {
        if (!stats) return;
        $('stat-plays').textContent = String(stats.totalPlays || 0);
        $('stat-hours').textContent = `${((stats.totalMs || 0) / 3600000).toFixed(1)}h`;
        $('stat-unique').textContent = String(stats.uniqueTracks || 0);

        $('top-tracks').innerHTML =
            (stats.topTracks || [])
                .map((t, i) => `<div class="rank-item"><span>0${i + 1} · ${esc(t.label)}</span><span class="mono muted">${t.count}×</span></div>`)
                .join('') || `<div class="empty-muted">No tracks recorded yet.</div>`;

        $('top-listeners').innerHTML =
            (stats.topListeners || [])
                .map((l, i) => `<div class="rank-item"><span>0${i + 1} · ${esc(l.label)}</span><span class="mono muted">${l.count} plays</span></div>`)
                .join('') || `<div class="empty-muted">No listeners recorded yet.</div>`;
    }

    function renderSettings() {
        if (!state.settings) return;
        const defs = [
            ['autoplay', 'Autoplay Radio'],
            ['fairQueue', 'Fair Round-Robin Queue'],
            ['normalize', 'Loudness Normalization'],
            ['crossfade', 'Crossfade Transitions'],
            ['sponsorBlock', 'SponsorBlock Skip'],
            ['blockExplicit', 'Block Explicit Tracks'],
            ['cleanMessages', 'Auto-Clean UI Messages'],
            ['announceTracks', 'Announce Now Playing'],
        ];
        $('settings-grid').innerHTML = defs
            .map(
                ([key, label]) => `
            <div class="toggle-row">
                <span>${label}</span>
                <button class="switch ${state.settings[key] ? 'on' : ''}" data-key="${key}"></button>
            </div>`
            )
            .join('');

        $('settings-grid').querySelectorAll('.switch').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const key = btn.dataset.key;
                const next = !state.settings[key];
                try {
                    const res = await api(`/api/guilds/${state.activeGuildId}/settings`, {
                        method: 'PATCH',
                        body: JSON.stringify({ [key]: next }),
                    });
                    state.settings = res.settings;
                    renderSettings();
                    toast(`Updated ${key}`);
                } catch (err) {
                    toast(err.message);
                }
            });
        });
    }

    async function control(action, value = null, extra = {}) {
        if (!state.activeGuildId) return;
        try {
            const res = await api(`/api/guilds/${state.activeGuildId}/control`, {
                method: 'POST',
                body: JSON.stringify({ action, value, ...extra }),
            });
            state.player = res.player;
            renderPlayer();
        } catch (err) {
            toast(err.message);
        }
    }

    // Bind UI events
    document.querySelectorAll('.tab').forEach((tab) => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
            document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
            tab.classList.add('active');
            $(`tab-${tab.dataset.tab}`).classList.add('active');
        });
    });

    $('search-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const q = $('search-input').value.trim();
        if (!q || !state.activeGuildId) return;
        try {
            const res = await api(`/api/guilds/${state.activeGuildId}/play`, {
                method: 'POST',
                body: JSON.stringify({ query: q }),
            });
            $('search-input').value = '';
            state.player = res.player;
            renderPlayer();
            toast(res.playlistName ? `Queued playlist: ${res.playlistName}` : `Queued: ${res.track.title}`);
        } catch (err) {
            toast(err.message);
        }
    });

    $('btn-toggle').addEventListener('click', () => control('toggle'));
    $('btn-next').addEventListener('click', () => control('skip'));
    $('btn-prev').addEventListener('click', () => control('previous'));
    $('btn-stop').addEventListener('click', () => control('stop'));
    $('btn-shuffle').addEventListener('click', () => control('shuffle'));
    $('btn-loop').addEventListener('click', () => control('loop'));
    $('btn-autoplay').addEventListener('click', () => control('autoplay'));
    $('btn-fair').addEventListener('click', () => control('fairQueue'));
    $('btn-dedupe').addEventListener('click', () => control('dedupe'));
    $('btn-clear').addEventListener('click', () => control('clear'));

    $('volume-slider').addEventListener('input', (e) => {
        $('volume-label').textContent = `${e.target.value}%`;
    });
    $('volume-slider').addEventListener('change', (e) => control('volume', Number(e.target.value)));

    $('progress-bar').addEventListener('click', (e) => {
        const cur = state.player?.current;
        if (!cur || cur.isStream) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        control('seek', Math.floor(ratio * cur.length));
    });

    $('speed-slider').addEventListener('input', (e) => {
        $('speed-val').textContent = `${Number(e.target.value).toFixed(2)}×`;
    });
    $('speed-slider').addEventListener('change', (e) =>
        control('speedPitch', null, { speed: Number(e.target.value), pitch: Number($('pitch-slider').value) })
    );

    $('pitch-slider').addEventListener('input', (e) => {
        $('pitch-val').textContent = `${Number(e.target.value).toFixed(2)}×`;
    });
    $('pitch-slider').addEventListener('change', (e) =>
        control('speedPitch', null, { speed: Number($('speed-slider').value), pitch: Number(e.target.value) })
    );

    // Smooth local progress interpolation
    setInterval(() => {
        if (state.player?.current && !state.player.paused) {
            state.player.position = Math.min(
                state.player.current.isStream ? Infinity : state.player.current.length,
                (state.player.position || 0) + 500
            );
            renderTimeline();
            updateLyricsHighlight();
        }
    }, 500);

    setInterval(loadHealth, 15000);

    (async () => {
        await loadHealth();
        await loadFilters();
        await loadGuilds();
        connectWs();
    })();
})();
