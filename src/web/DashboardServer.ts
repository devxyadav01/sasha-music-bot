import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { WebSocket, WebSocketServer } from 'ws';
import { FILTER_LIST, getFilterPreset } from '../audio/Filters';
import { resolveQuery } from '../audio/Resolver';
import type { SashaClient } from '../client/SashaClient';
import { config } from '../config';
import type { GuildSettings, LoopMode, PlayerSnapshot } from '../types';
import { logger } from '../utils/Logger';

export class DashboardServer {
    private readonly app = express();
    private server: http.Server | null = null;
    private wss: WebSocketServer | null = null;
    private readonly sockets = new Set<WebSocket>();

    constructor(private readonly client: SashaClient) {
        this.configureRoutes();
    }

    private getPublicDir(): string {
        const compiledPath = path.join(__dirname, 'public');
        if (fs.existsSync(compiledPath)) return compiledPath;
        return path.resolve(process.cwd(), 'src', 'web', 'public');
    }

    private authMiddleware = (req: Request, res: Response, next: NextFunction): void => {
        if (!config.dashboard.token) {
            next();
            return;
        }
        const header = req.headers.authorization;
        const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : String(req.query.token ?? '');
        if (token !== config.dashboard.token) {
            res.status(401).json({ error: 'Invalid or missing dashboard token.' });
            return;
        }
        next();
    };

    private configureRoutes(): void {
        this.app.use(express.json());
        const publicDir = this.getPublicDir();
        this.app.use(express.static(publicDir));

        this.app.get('/api/health', (_req, res) => {
            res.json({
                ok: true,
                bot: this.client.user?.tag ?? 'Sasha',
                guilds: this.client.guilds.cache.size,
                activePlayers: this.client.players.all().length,
                nodes: Array.from(this.client.shoukaku.nodes.values()).map((n) => ({
                    name: n.name,
                    state: n.state,
                    players: n.stats?.playingPlayers ?? 0,
                    memoryUsedMb: n.stats ? Math.round(n.stats.memory.used / 1024 / 1024) : 0,
                    cpuLoad: n.stats ? Number((n.stats.cpu.lavalinkLoad * 100).toFixed(1)) : 0,
                })),
            });
        });

        this.app.get('/api/filters', (_req, res) => {
            res.json(FILTER_LIST.map(({ id, label, description }) => ({ id, label, description })));
        });

        this.app.get('/api/guilds', this.authMiddleware, (_req, res) => {
            const guilds = this.client.guilds.cache.map((g) => {
                const player = this.client.players.get(g.id);
                return {
                    id: g.id,
                    name: g.name,
                    icon: g.iconURL({ size: 128 }),
                    memberCount: g.memberCount,
                    playing: Boolean(player?.current),
                    connected: Boolean(player?.connected),
                    currentTitle: player?.current?.title ?? null,
                    listenerCount: player?.getListenerCount() ?? 0,
                };
            });
            res.json(guilds);
        });

        this.app.get('/api/guilds/:guildId/state', this.authMiddleware, (req, res) => {
            const guildId = String(req.params.guildId);
            const guild = this.client.guilds.cache.get(guildId);
            if (!guild) {
                res.status(404).json({ error: 'Server not found.' });
                return;
            }
            const player = this.client.players.get(guildId);
            const settings = this.client.db.getSettings(guildId);
            const stats = this.client.db.getStats({ guildId });
            res.json({
                guild: { id: guild.id, name: guild.name, icon: guild.iconURL({ size: 128 }) },
                player: player?.getSnapshot() ?? null,
                settings,
                stats,
            });
        });

        this.app.get('/api/guilds/:guildId/lyrics', this.authMiddleware, async (req, res) => {
            const guildId = String(req.params.guildId);
            const player = this.client.players.get(guildId);
            if (!player?.current) {
                res.status(404).json({ error: 'Nothing is currently playing.' });
                return;
            }
            const result = await this.client.lyrics.fetch(player.current.title, player.current.author);
            if (!result) {
                res.json({ found: false });
                return;
            }
            res.json({ found: true, ...result });
        });

        this.app.post('/api/guilds/:guildId/play', this.authMiddleware, async (req, res) => {
            const guildId = String(req.params.guildId);
            const query = String(req.body?.query ?? '').trim();
            if (!query) {
                res.status(400).json({ error: 'Query is required.' });
                return;
            }
            const player = this.client.players.get(guildId);
            if (!player) {
                res.status(400).json({ error: 'Sasha is not connected to a voice channel in this server yet.' });
                return;
            }
            const node = this.client.players.getBestNode();
            if (!node) {
                res.status(503).json({ error: 'No audio nodes are connected.' });
                return;
            }

            const result = await resolveQuery(node, query, {
                id: 'dashboard',
                tag: 'Web Dashboard',
                avatarUrl: null,
            });
            if (result.tracks.length === 0) {
                res.status(404).json({ error: result.error ?? 'No matching tracks found.' });
                return;
            }

            if (result.type === 'playlist') {
                let added = 0;
                for (const tr of result.tracks) {
                    if (player.validateTrack(tr)) continue;
                    const { startNow } = player.enqueue(tr);
                    if (startNow) await player.playImmediate(tr);
                    added++;
                }
                res.json({ ok: true, added, playlistName: result.playlistName, player: player.getSnapshot() });
                return;
            }

            const track = result.tracks[0];
            const err = player.validateTrack(track);
            if (err) {
                res.status(400).json({ error: err });
                return;
            }
            const { startNow } = player.enqueue(track, Boolean(req.body?.playNext));
            if (startNow) await player.playImmediate(track);
            res.json({ ok: true, track, player: player.getSnapshot() });
        });

        this.app.post('/api/guilds/:guildId/control', this.authMiddleware, async (req, res) => {
            const guildId = String(req.params.guildId);
            const player = this.client.players.get(guildId);
            if (!player) {
                res.status(404).json({ error: 'No active player in this server.' });
                return;
            }
            const action = String(req.body?.action ?? '');
            try {
                switch (action) {
                    case 'toggle':
                        await player.togglePause();
                        break;
                    case 'skip':
                        await player.skip();
                        break;
                    case 'previous':
                        await player.previous();
                        break;
                    case 'stop':
                        await player.stopAndClear();
                        break;
                    case 'shuffle':
                        player.shuffle();
                        break;
                    case 'dedupe':
                        player.removeDuplicates();
                        break;
                    case 'clear':
                        player.queue = [];
                        player.emitDashboardUpdate(true);
                        break;
                    case 'loop': {
                        const mode = req.body?.value as LoopMode | undefined;
                        if (mode && ['off', 'track', 'queue'].includes(mode)) player.loop = mode;
                        else player.cycleLoop();
                        player.emitDashboardUpdate(true);
                        break;
                    }
                    case 'autoplay':
                        player.autoplay = !player.autoplay;
                        this.client.db.updateSettings(guildId, { autoplay: player.autoplay });
                        player.emitDashboardUpdate(true);
                        break;
                    case 'fairQueue':
                        player.fairQueue = !player.fairQueue;
                        this.client.db.updateSettings(guildId, { fairQueue: player.fairQueue });
                        if (player.fairQueue) player.interleaveFairQueue();
                        player.emitDashboardUpdate(true);
                        break;
                    case 'volume':
                        await player.setVolume(Number(req.body?.value ?? 80));
                        break;
                    case 'seek':
                        await player.seek(Number(req.body?.value ?? 0));
                        break;
                    case 'filter': {
                        const preset = getFilterPreset(String(req.body?.value ?? 'clear'));
                        if (preset) await player.setFilter(preset.id);
                        break;
                    }
                    case 'speedPitch':
                        await player.setSpeedPitch(
                            Number(req.body?.speed ?? player.speed),
                            Number(req.body?.pitch ?? player.pitch)
                        );
                        break;
                    case 'move':
                        player.move(Number(req.body?.from ?? 0), Number(req.body?.to ?? 0));
                        break;
                    case 'remove':
                        player.remove(Number(req.body?.index ?? -1));
                        break;
                    default:
                        res.status(400).json({ error: `Unknown action "${action}".` });
                        return;
                }
                res.json({ ok: true, player: player.getSnapshot() });
            } catch (err) {
                res.status(500).json({ error: err instanceof Error ? err.message : 'Control failed.' });
            }
        });

        this.app.patch('/api/guilds/:guildId/settings', this.authMiddleware, (req, res) => {
            const guildId = String(req.params.guildId);
            const allowed: (keyof GuildSettings)[] = [
                'volume',
                'autoplay',
                'fairQueue',
                'normalize',
                'crossfade',
                'blockExplicit',
                'cleanMessages',
                'announceTracks',
                'sponsorBlock',
                'maxTrackMinutes',
                'maxQueueSize',
                'idleTimeoutSeconds',
                'voteSkipRatio',
                'prefix',
            ];
            const patch: Partial<GuildSettings> = {};
            const body = (req.body ?? {}) as Record<string, unknown>;
            for (const key of allowed) {
                if (key in body) {
                    (patch as Record<string, unknown>)[key] = body[key];
                }
            }
            const next = this.client.db.updateSettings(guildId, patch);
            const player = this.client.players.get(guildId);
            if (player) {
                if (typeof patch.autoplay === 'boolean') player.autoplay = patch.autoplay;
                if (typeof patch.fairQueue === 'boolean') player.fairQueue = patch.fairQueue;
                if (typeof patch.normalize === 'boolean') player.normalize = patch.normalize;
                if (typeof patch.crossfade === 'boolean') player.crossfade = patch.crossfade;
                if (typeof patch.volume === 'number') void player.setVolume(patch.volume);
                void player.applyAudioState();
                player.emitDashboardUpdate(true);
            }
            res.json({ ok: true, settings: next });
        });

        this.app.get('*', (_req, res) => {
            res.sendFile(path.join(publicDir, 'index.html'));
        });
    }

    async start(): Promise<void> {
        this.server = http.createServer(this.app);
        this.wss = new WebSocketServer({ server: this.server, path: '/ws' });

        this.wss.on('connection', (ws, req) => {
            if (config.dashboard.token) {
                const url = new URL(req.url ?? '/', 'http://localhost');
                if (url.searchParams.get('token') !== config.dashboard.token) {
                    ws.close(4001, 'Unauthorized');
                    return;
                }
            }
            this.sockets.add(ws);
            ws.send(
                JSON.stringify({
                    type: 'init',
                    players: this.client.players.all().map((p) => p.getSnapshot()),
                })
            );
            ws.on('close', () => this.sockets.delete(ws));
            ws.on('error', () => this.sockets.delete(ws));
        });

        await new Promise<void>((resolve) => {
            this.server!.listen(config.dashboard.port, config.dashboard.host, () => {
                logger.ok(
                    'dashboard',
                    `Web dashboard running at http://${config.dashboard.host}:${config.dashboard.port}`
                );
                resolve();
            });
        });
    }

    broadcastPlayer(snapshot: PlayerSnapshot): void {
        this.broadcast({ type: 'player', player: snapshot });
    }

    broadcastRemoved(guildId: string): void {
        this.broadcast({ type: 'removed', guildId });
    }

    private broadcast(payload: unknown): void {
        if (this.sockets.size === 0) return;
        const raw = JSON.stringify(payload);
        for (const ws of this.sockets) {
            if (ws.readyState === WebSocket.OPEN) {
                ws.send(raw);
            }
        }
    }

    close(): void {
        for (const ws of this.sockets) ws.close();
        this.sockets.clear();
        this.wss?.close();
        this.server?.close();
    }
}
