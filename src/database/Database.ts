import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database as SqlJsDatabase } from 'sql.js';
import { config } from '../config';
import type { GuildSettings, LoopMode, SashaTrack } from '../types';
import { resolveLocale } from '../i18n';
import { logger } from '../utils/Logger';

export interface StoredTrack {
    identifier: string;
    encoded: string;
    title: string;
    author: string;
    length: number;
    isStream: boolean;
    uri: string | null;
    artworkUrl: string | null;
    sourceName: string;
    isrc: string | null;
}

export interface PlaylistSummary {
    id: number;
    name: string;
    trackCount: number;
    totalLength: number;
    createdAt: number;
}

export interface SavedQueueSummary {
    name: string;
    trackCount: number;
    loop: LoopMode;
    savedAt: number;
}

export interface TopEntry {
    label: string;
    sublabel?: string;
    count: number;
    totalMs: number;
}

export interface StatsSummary {
    totalPlays: number;
    totalMs: number;
    uniqueTracks: number;
    topTracks: TopEntry[];
    topArtists: TopEntry[];
    topListeners: TopEntry[];
}

export class SashaDatabase {
    private db!: SqlJsDatabase;
    private saveTimer: NodeJS.Timeout | null = null;
    private readonly dbPath: string;

    constructor(dbPath = config.databasePath) {
        this.dbPath = dbPath;
    }

    async init(): Promise<void> {
        const dir = path.dirname(this.dbPath);
        fs.mkdirSync(dir, { recursive: true });

        const SQL = await initSqlJs();
        if (fs.existsSync(this.dbPath)) {
            const buffer = fs.readFileSync(this.dbPath);
            this.db = new SQL.Database(buffer);
        } else {
            this.db = new SQL.Database();
        }

        this.migrate();
        this.persistNow();
        logger.ok('database', `SQLite ready at ${this.dbPath}`);
    }

    private migrate(): void {
        this.db.run(`
            CREATE TABLE IF NOT EXISTS guild_settings (
                guild_id TEXT PRIMARY KEY,
                volume INTEGER NOT NULL DEFAULT 100,
                dj_role_id TEXT,
                twenty_four_seven INTEGER NOT NULL DEFAULT 0,
                voice_channel_id TEXT,
                text_channel_id TEXT,
                request_channel_id TEXT,
                request_message_id TEXT,
                autoplay INTEGER NOT NULL DEFAULT 0,
                fair_queue INTEGER NOT NULL DEFAULT 0,
                normalize INTEGER NOT NULL DEFAULT 0,
                crossfade INTEGER NOT NULL DEFAULT 0,
                vote_skip_ratio REAL NOT NULL DEFAULT 0.5,
                max_track_minutes INTEGER NOT NULL DEFAULT 180,
                max_queue_size INTEGER NOT NULL DEFAULT 500,
                idle_timeout_seconds INTEGER NOT NULL DEFAULT 180,
                default_filter TEXT NOT NULL DEFAULT 'clear',
                block_explicit INTEGER NOT NULL DEFAULT 0,
                locale TEXT NOT NULL DEFAULT 'en',
                prefix TEXT NOT NULL DEFAULT 's!',
                clean_messages INTEGER NOT NULL DEFAULT 1,
                announce_tracks INTEGER NOT NULL DEFAULT 1,
                sponsor_block INTEGER NOT NULL DEFAULT 1,
                blacklist_terms TEXT NOT NULL DEFAULT '[]'
            );

            CREATE TABLE IF NOT EXISTS liked_tracks (
                user_id TEXT NOT NULL,
                identifier TEXT NOT NULL,
                track_json TEXT NOT NULL,
                liked_at INTEGER NOT NULL,
                PRIMARY KEY (user_id, identifier)
            );

            CREATE TABLE IF NOT EXISTS playlists (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                UNIQUE (user_id, name)
            );

            CREATE TABLE IF NOT EXISTS playlist_tracks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                playlist_id INTEGER NOT NULL,
                track_json TEXT NOT NULL,
                added_at INTEGER NOT NULL,
                FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS play_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                guild_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                user_tag TEXT NOT NULL,
                identifier TEXT NOT NULL,
                title TEXT NOT NULL,
                author TEXT NOT NULL,
                source_name TEXT NOT NULL,
                duration_ms INTEGER NOT NULL,
                played_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_history_guild ON play_history(guild_id, played_at DESC);
            CREATE INDEX IF NOT EXISTS idx_history_user ON play_history(user_id, played_at DESC);

            CREATE TABLE IF NOT EXISTS saved_queues (
                guild_id TEXT NOT NULL,
                name TEXT NOT NULL,
                data_json TEXT NOT NULL,
                saved_at INTEGER NOT NULL,
                PRIMARY KEY (guild_id, name)
            );
        `);

        // One-time audio fidelity migration: switch legacy default (80% + EQ normalize)
        // to bit-exact Studio Pure passthrough (100% unity gain, no default DSP).
        const versionRow = this.queryOne<{ user_version: number }>('PRAGMA user_version');
        const userVersion = Number(versionRow?.user_version ?? 0);
        if (userVersion < 2) {
            this.db.run(
                'UPDATE guild_settings SET normalize = 0, volume = 100 WHERE normalize = 1 AND volume = 80'
            );
            this.db.run('PRAGMA user_version = 2');
        }
    }

    private scheduleSave(): void {
        if (this.saveTimer) return;
        this.saveTimer = setTimeout(() => {
            this.saveTimer = null;
            this.persistNow();
        }, 750);
    }

    persistNow(): void {
        try {
            const data = this.db.export();
            const tmpPath = `${this.dbPath}.tmp`;
            fs.writeFileSync(tmpPath, Buffer.from(data));
            fs.renameSync(tmpPath, this.dbPath);
        } catch (err) {
            logger.error('database', 'Failed to persist SQLite database', err);
        }
    }

    close(): void {
        if (this.saveTimer) {
            clearTimeout(this.saveTimer);
            this.saveTimer = null;
        }
        this.persistNow();
        this.db.close();
    }

    private queryAll<T extends Record<string, unknown>>(sql: string, params: (string | number | null)[] = []): T[] {
        const stmt = this.db.prepare(sql);
        stmt.bind(params);
        const rows: T[] = [];
        while (stmt.step()) {
            rows.push(stmt.getAsObject() as T);
        }
        stmt.free();
        return rows;
    }

    private queryOne<T extends Record<string, unknown>>(sql: string, params: (string | number | null)[] = []): T | null {
        const rows = this.queryAll<T>(sql, params);
        return rows[0] ?? null;
    }

    private execute(sql: string, params: (string | number | null)[] = []): void {
        this.db.run(sql, params);
        this.scheduleSave();
    }

    // ─── Guild Settings ────────────────────────────────────────

    getSettings(guildId: string): GuildSettings {
        const row = this.queryOne<Record<string, unknown>>(
            'SELECT * FROM guild_settings WHERE guild_id = ?',
            [guildId]
        );
        if (!row) {
            const defaults: GuildSettings = {
                guildId,
                volume: 100,
                djRoleId: null,
                twentyFourSeven: false,
                voiceChannelId: null,
                textChannelId: null,
                requestChannelId: null,
                requestMessageId: null,
                autoplay: false,
                fairQueue: false,
                normalize: false,
                crossfade: false,
                voteSkipRatio: 0.5,
                maxTrackMinutes: 180,
                maxQueueSize: 500,
                idleTimeoutSeconds: 180,
                defaultFilter: 'clear',
                blockExplicit: false,
                locale: config.defaultLocale,
                prefix: config.defaultPrefix,
                cleanMessages: true,
                announceTracks: true,
                sponsorBlock: true,
                blacklistTerms: [],
            };
            this.saveSettings(defaults);
            return defaults;
        }

        let blacklist: string[] = [];
        try {
            const parsed = JSON.parse(String(row.blacklist_terms ?? '[]'));
            if (Array.isArray(parsed)) blacklist = parsed.map(String);
        } catch {
            blacklist = [];
        }

        return {
            guildId,
            volume: Number(row.volume ?? 100),
            djRoleId: row.dj_role_id ? String(row.dj_role_id) : null,
            twentyFourSeven: Boolean(row.twenty_four_seven),
            voiceChannelId: row.voice_channel_id ? String(row.voice_channel_id) : null,
            textChannelId: row.text_channel_id ? String(row.text_channel_id) : null,
            requestChannelId: row.request_channel_id ? String(row.request_channel_id) : null,
            requestMessageId: row.request_message_id ? String(row.request_message_id) : null,
            autoplay: Boolean(row.autoplay),
            fairQueue: Boolean(row.fair_queue),
            normalize: Boolean(row.normalize),
            crossfade: Boolean(row.crossfade),
            voteSkipRatio: Number(row.vote_skip_ratio ?? 0.5),
            maxTrackMinutes: Number(row.max_track_minutes ?? 180),
            maxQueueSize: Number(row.max_queue_size ?? 500),
            idleTimeoutSeconds: Number(row.idle_timeout_seconds ?? 180),
            defaultFilter: String(row.default_filter ?? 'clear'),
            blockExplicit: Boolean(row.block_explicit),
            locale: resolveLocale(String(row.locale ?? config.defaultLocale)),
            prefix: String(row.prefix ?? config.defaultPrefix),
            cleanMessages: Boolean(row.clean_messages),
            announceTracks: Boolean(row.announce_tracks),
            sponsorBlock: Boolean(row.sponsor_block),
            blacklistTerms: blacklist,
        };
    }

    saveSettings(settings: GuildSettings): void {
        this.execute(
            `INSERT INTO guild_settings (
                guild_id, volume, dj_role_id, twenty_four_seven, voice_channel_id, text_channel_id,
                request_channel_id, request_message_id, autoplay, fair_queue, normalize, crossfade,
                vote_skip_ratio, max_track_minutes, max_queue_size, idle_timeout_seconds,
                default_filter, block_explicit, locale, prefix, clean_messages, announce_tracks,
                sponsor_block, blacklist_terms
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(guild_id) DO UPDATE SET
                volume = excluded.volume,
                dj_role_id = excluded.dj_role_id,
                twenty_four_seven = excluded.twenty_four_seven,
                voice_channel_id = excluded.voice_channel_id,
                text_channel_id = excluded.text_channel_id,
                request_channel_id = excluded.request_channel_id,
                request_message_id = excluded.request_message_id,
                autoplay = excluded.autoplay,
                fair_queue = excluded.fair_queue,
                normalize = excluded.normalize,
                crossfade = excluded.crossfade,
                vote_skip_ratio = excluded.vote_skip_ratio,
                max_track_minutes = excluded.max_track_minutes,
                max_queue_size = excluded.max_queue_size,
                idle_timeout_seconds = excluded.idle_timeout_seconds,
                default_filter = excluded.default_filter,
                block_explicit = excluded.block_explicit,
                locale = excluded.locale,
                prefix = excluded.prefix,
                clean_messages = excluded.clean_messages,
                announce_tracks = excluded.announce_tracks,
                sponsor_block = excluded.sponsor_block,
                blacklist_terms = excluded.blacklist_terms`,
            [
                settings.guildId,
                settings.volume,
                settings.djRoleId,
                settings.twentyFourSeven ? 1 : 0,
                settings.voiceChannelId,
                settings.textChannelId,
                settings.requestChannelId,
                settings.requestMessageId,
                settings.autoplay ? 1 : 0,
                settings.fairQueue ? 1 : 0,
                settings.normalize ? 1 : 0,
                settings.crossfade ? 1 : 0,
                settings.voteSkipRatio,
                settings.maxTrackMinutes,
                settings.maxQueueSize,
                settings.idleTimeoutSeconds,
                settings.defaultFilter,
                settings.blockExplicit ? 1 : 0,
                settings.locale,
                settings.prefix,
                settings.cleanMessages ? 1 : 0,
                settings.announceTracks ? 1 : 0,
                settings.sponsorBlock ? 1 : 0,
                JSON.stringify(settings.blacklistTerms),
            ]
        );
    }

    updateSettings(guildId: string, patch: Partial<GuildSettings>): GuildSettings {
        const next = { ...this.getSettings(guildId), ...patch, guildId };
        this.saveSettings(next);
        return next;
    }

    resetSettings(guildId: string): GuildSettings {
        this.execute('DELETE FROM guild_settings WHERE guild_id = ?', [guildId]);
        return this.getSettings(guildId);
    }

    getTwentyFourSevenGuilds(): GuildSettings[] {
        const rows = this.queryAll<{ guild_id: string }>(
            'SELECT guild_id FROM guild_settings WHERE twenty_four_seven = 1 AND voice_channel_id IS NOT NULL'
        );
        return rows.map((r) => this.getSettings(r.guild_id));
    }

    // ─── Liked Tracks ──────────────────────────────────────────

    private toStored(track: SashaTrack): StoredTrack {
        return {
            identifier: track.identifier,
            encoded: track.encoded,
            title: track.title,
            author: track.author,
            length: track.length,
            isStream: track.isStream,
            uri: track.uri,
            artworkUrl: track.artworkUrl,
            sourceName: track.sourceName,
            isrc: track.isrc,
        };
    }

    isLiked(userId: string, identifier: string): boolean {
        return Boolean(
            this.queryOne('SELECT 1 FROM liked_tracks WHERE user_id = ? AND identifier = ?', [
                userId,
                identifier,
            ])
        );
    }

    toggleLike(userId: string, track: SashaTrack): boolean {
        if (this.isLiked(userId, track.identifier)) {
            this.execute('DELETE FROM liked_tracks WHERE user_id = ? AND identifier = ?', [
                userId,
                track.identifier,
            ]);
            return false;
        }
        this.execute(
            'INSERT OR REPLACE INTO liked_tracks (user_id, identifier, track_json, liked_at) VALUES (?, ?, ?, ?)',
            [userId, track.identifier, JSON.stringify(this.toStored(track)), Date.now()]
        );
        return true;
    }

    getLikedTracks(userId: string): StoredTrack[] {
        const rows = this.queryAll<{ track_json: string }>(
            'SELECT track_json FROM liked_tracks WHERE user_id = ? ORDER BY liked_at DESC',
            [userId]
        );
        return rows.map((r) => JSON.parse(r.track_json) as StoredTrack);
    }

    // ─── Custom Playlists ──────────────────────────────────────

    createPlaylist(userId: string, name: string): { ok: boolean; error?: string } {
        const clean = name.trim();
        if (!clean || clean.length > 48) {
            return { ok: false, error: 'Playlist name must be between 1 and 48 characters.' };
        }
        const existing = this.queryOne(
            'SELECT id FROM playlists WHERE user_id = ? AND LOWER(name) = LOWER(?)',
            [userId, clean]
        );
        if (existing) {
            return { ok: false, error: `You already have a playlist named "${clean}".` };
        }
        const count = this.queryOne<{ c: number }>('SELECT COUNT(*) as c FROM playlists WHERE user_id = ?', [
            userId,
        ]);
        if ((count?.c ?? 0) >= 25) {
            return { ok: false, error: 'You reached the limit of 25 custom playlists.' };
        }
        this.execute('INSERT INTO playlists (user_id, name, created_at) VALUES (?, ?, ?)', [
            userId,
            clean,
            Date.now(),
        ]);
        return { ok: true };
    }

    deletePlaylist(userId: string, name: string): boolean {
        const pl = this.queryOne<{ id: number }>(
            'SELECT id FROM playlists WHERE user_id = ? AND LOWER(name) = LOWER(?)',
            [userId, name.trim()]
        );
        if (!pl) return false;
        this.execute('DELETE FROM playlist_tracks WHERE playlist_id = ?', [pl.id]);
        this.execute('DELETE FROM playlists WHERE id = ?', [pl.id]);
        return true;
    }

    listPlaylists(userId: string): PlaylistSummary[] {
        const rows = this.queryAll<{ id: number; name: string; created_at: number }>(
            'SELECT id, name, created_at FROM playlists WHERE user_id = ? ORDER BY created_at DESC',
            [userId]
        );
        return rows.map((row) => {
            const tracks = this.queryAll<{ track_json: string }>(
                'SELECT track_json FROM playlist_tracks WHERE playlist_id = ?',
                [row.id]
            );
            const totalLength = tracks.reduce((sum, t) => {
                try {
                    const parsed = JSON.parse(t.track_json) as StoredTrack;
                    return sum + (parsed.isStream ? 0 : parsed.length);
                } catch {
                    return sum;
                }
            }, 0);
            return {
                id: row.id,
                name: row.name,
                trackCount: tracks.length,
                totalLength,
                createdAt: row.created_at,
            };
        });
    }

    getPlaylistTracks(userId: string, name: string): StoredTrack[] | null {
        const pl = this.queryOne<{ id: number }>(
            'SELECT id FROM playlists WHERE user_id = ? AND LOWER(name) = LOWER(?)',
            [userId, name.trim()]
        );
        if (!pl) return null;
        const rows = this.queryAll<{ track_json: string }>(
            'SELECT track_json FROM playlist_tracks WHERE playlist_id = ? ORDER BY id ASC',
            [pl.id]
        );
        return rows.map((r) => JSON.parse(r.track_json) as StoredTrack);
    }

    addTrackToPlaylist(userId: string, name: string, track: SashaTrack | StoredTrack): { ok: boolean; error?: string } {
        const pl = this.queryOne<{ id: number }>(
            'SELECT id FROM playlists WHERE user_id = ? AND LOWER(name) = LOWER(?)',
            [userId, name.trim()]
        );
        if (!pl) return { ok: false, error: `Playlist "${name}" not found.` };
        const count = this.queryOne<{ c: number }>(
            'SELECT COUNT(*) as c FROM playlist_tracks WHERE playlist_id = ?',
            [pl.id]
        );
        if ((count?.c ?? 0) >= 200) {
            return { ok: false, error: 'A playlist can hold up to 200 tracks.' };
        }
        const stored: StoredTrack = {
            identifier: track.identifier,
            encoded: track.encoded,
            title: track.title,
            author: track.author,
            length: track.length,
            isStream: track.isStream,
            uri: track.uri,
            artworkUrl: track.artworkUrl,
            sourceName: track.sourceName,
            isrc: track.isrc,
        };
        this.execute(
            'INSERT INTO playlist_tracks (playlist_id, track_json, added_at) VALUES (?, ?, ?)',
            [pl.id, JSON.stringify(stored), Date.now()]
        );
        return { ok: true };
    }

    removeTrackFromPlaylist(userId: string, name: string, position: number): { ok: boolean; title?: string; error?: string } {
        const pl = this.queryOne<{ id: number }>(
            'SELECT id FROM playlists WHERE user_id = ? AND LOWER(name) = LOWER(?)',
            [userId, name.trim()]
        );
        if (!pl) return { ok: false, error: `Playlist "${name}" not found.` };
        const rows = this.queryAll<{ id: number; track_json: string }>(
            'SELECT id, track_json FROM playlist_tracks WHERE playlist_id = ? ORDER BY id ASC',
            [pl.id]
        );
        const target = rows[position - 1];
        if (!target) return { ok: false, error: `No track at position #${position}.` };
        const parsed = JSON.parse(target.track_json) as StoredTrack;
        this.execute('DELETE FROM playlist_tracks WHERE id = ?', [target.id]);
        return { ok: true, title: parsed.title };
    }

    // ─── Saved Queues ──────────────────────────────────────────

    saveQueue(guildId: string, name: string, current: SashaTrack | null, queue: SashaTrack[], loop: LoopMode): void {
        const payload = {
            loop,
            tracks: [...(current ? [this.toStored(current)] : []), ...queue.map((t) => this.toStored(t))],
        };
        this.execute(
            'INSERT OR REPLACE INTO saved_queues (guild_id, name, data_json, saved_at) VALUES (?, ?, ?, ?)',
            [guildId, name.trim().toLowerCase(), JSON.stringify(payload), Date.now()]
        );
    }

    loadQueue(guildId: string, name: string): { loop: LoopMode; tracks: StoredTrack[] } | null {
        const row = this.queryOne<{ data_json: string }>(
            'SELECT data_json FROM saved_queues WHERE guild_id = ? AND name = ?',
            [guildId, name.trim().toLowerCase()]
        );
        if (!row) return null;
        return JSON.parse(row.data_json) as { loop: LoopMode; tracks: StoredTrack[] };
    }

    listSavedQueues(guildId: string): SavedQueueSummary[] {
        const rows = this.queryAll<{ name: string; data_json: string; saved_at: number }>(
            'SELECT name, data_json, saved_at FROM saved_queues WHERE guild_id = ? ORDER BY saved_at DESC',
            [guildId]
        );
        return rows.map((r) => {
            const parsed = JSON.parse(r.data_json) as { loop: LoopMode; tracks: StoredTrack[] };
            return {
                name: r.name,
                trackCount: parsed.tracks.length,
                loop: parsed.loop,
                savedAt: r.saved_at,
            };
        });
    }

    // ─── Analytics & History ───────────────────────────────────

    recordPlay(guildId: string, track: SashaTrack): void {
        this.execute(
            `INSERT INTO play_history
                (guild_id, user_id, user_tag, identifier, title, author, source_name, duration_ms, played_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                guildId,
                track.requester.id,
                track.requester.tag,
                track.identifier,
                track.title,
                track.author,
                track.sourceName,
                track.isStream ? 0 : track.length,
                Date.now(),
            ]
        );
    }

    getStats(scope: { guildId?: string; userId?: string; sinceMs?: number }): StatsSummary {
        const clauses: string[] = [];
        const params: (string | number)[] = [];
        if (scope.guildId) {
            clauses.push('guild_id = ?');
            params.push(scope.guildId);
        }
        if (scope.userId) {
            clauses.push('user_id = ?');
            params.push(scope.userId);
        }
        if (scope.sinceMs) {
            clauses.push('played_at >= ?');
            params.push(scope.sinceMs);
        }
        const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

        const totals = this.queryOne<{ total_plays: number; total_ms: number; unique_tracks: number }>(
            `SELECT COUNT(*) AS total_plays, COALESCE(SUM(duration_ms), 0) AS total_ms, COUNT(DISTINCT identifier) AS unique_tracks
             FROM play_history ${where}`,
            params
        );

        const topTracks = this.queryAll<{ title: string; author: string; c: number; ms: number }>(
            `SELECT title, author, COUNT(*) AS c, COALESCE(SUM(duration_ms), 0) AS ms
             FROM play_history ${where}
             GROUP BY identifier
             ORDER BY c DESC
             LIMIT 5`,
            params
        ).map((r) => ({ label: r.title, sublabel: r.author, count: r.c, totalMs: r.ms }));

        const topArtists = this.queryAll<{ author: string; c: number; ms: number }>(
            `SELECT author, COUNT(*) AS c, COALESCE(SUM(duration_ms), 0) AS ms
             FROM play_history ${where}
             GROUP BY LOWER(author)
             ORDER BY c DESC
             LIMIT 5`,
            params
        ).map((r) => ({ label: r.author, count: r.c, totalMs: r.ms }));

        const topListeners = this.queryAll<{ user_tag: string; c: number; ms: number }>(
            `SELECT user_tag, COUNT(*) AS c, COALESCE(SUM(duration_ms), 0) AS ms
             FROM play_history ${where}
             GROUP BY user_id
             ORDER BY c DESC
             LIMIT 5`,
            params
        ).map((r) => ({ label: r.user_tag, count: r.c, totalMs: r.ms }));

        return {
            totalPlays: Number(totals?.total_plays ?? 0),
            totalMs: Number(totals?.total_ms ?? 0),
            uniqueTracks: Number(totals?.unique_tracks ?? 0),
            topTracks,
            topArtists,
            topListeners,
        };
    }
}
