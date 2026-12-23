import { ChannelType, type GuildTextBasedChannel, type Message } from 'discord.js';
import type { Player } from 'shoukaku';
import type { SashaClient } from '../client/SashaClient';
import { config } from '../config';
import type { GuildSettings, LoopMode, PlayerSnapshot, SashaTrack } from '../types';
import { buildControllerComponents } from '../ui/Controls';
import { nowPlayingEmbed, warnEmbed } from '../ui/Embeds';
import { logger } from '../utils/Logger';
import { looksExplicit } from '../utils/format';
import { mergeFilters, needsFilterPipeline } from './Filters';
import { resolveAutoplayTrack, resolveFallbackTrack } from './Resolver';

const MAX_HISTORY = 50;

export class GuildPlayer {
    readonly guildId: string;
    voiceChannelId: string;
    textChannelId: string;
    player: Player;

    current: SashaTrack | null = null;
    queue: SashaTrack[] = [];
    history: SashaTrack[] = [];

    loop: LoopMode = 'off';
    volume: number;
    autoplay: boolean;
    fairQueue: boolean;
    normalize: boolean;
    crossfade: boolean;
    activeFilter: string;
    speed = 1.0;
    pitch = 1.0;
    customEq: number[] | null = null;

    paused = false;
    connected = true;
    private destroyed = false;
    private retryingTrackId: string | null = null;
    private manualSkip = false;
    private idleTimer: NodeJS.Timeout | null = null;
    private uiInterval: NodeJS.Timeout | null = null;
    private controllerMessage: Message | null = null;
    private skipVotes = new Set<string>();
    private stopVotes = new Set<string>();
    private positionCache = 0;
    private positionUpdatedAt = Date.now();
    private lastBroadcastAt = 0;
    private lastVcStatus = '';
    private vcStatusWarned = false;

    constructor(
        private readonly client: SashaClient,
        guildId: string,
        voiceChannelId: string,
        textChannelId: string,
        player: Player,
        settings: GuildSettings
    ) {
        this.guildId = guildId;
        this.voiceChannelId = voiceChannelId;
        this.textChannelId = textChannelId;
        this.player = player;

        this.volume = settings.volume;
        this.autoplay = settings.autoplay;
        this.fairQueue = settings.fairQueue;
        this.normalize = settings.normalize;
        this.crossfade = settings.crossfade;
        this.activeFilter = settings.defaultFilter || 'clear';

        this.attachPlayerListeners(player);
        this.startUiLoop();
    }

    private get settings(): GuildSettings {
        return this.client.db.getSettings(this.guildId);
    }

    get nodeName(): string | null {
        return this.player.node?.name ?? null;
    }

    private attachPlayerListeners(player: Player): void {
        player.on('start', async () => {
            if (this.destroyed) return;
            this.paused = false;
            this.manualSkip = false;
            this.skipVotes.clear();
            this.stopVotes.clear();
            this.positionCache = this.current?.startPositionMs ?? 0;
            this.positionUpdatedAt = Date.now();
            this.clearIdleTimer();

            if (this.current) {
                this.client.db.recordPlay(this.guildId, this.current);
                void this.syncVoiceChannelStatus();
                if (this.settings.announceTracks) {
                    await this.sendOrUpdateController(true);
                }
            }
            this.emitDashboardUpdate(true);
        });

        player.on('update', (data) => {
            if (typeof data.state?.position === 'number') {
                this.positionCache = data.state.position;
                this.positionUpdatedAt = Date.now();
            }
            this.emitDashboardUpdate(false);
        });

        player.on('end', async (data) => {
            if (this.destroyed) return;
            if (data.reason === 'replaced') return;

            const finished = this.current;
            if (data.reason === 'loadFailed' && finished) {
                await this.handleTrackFailure(finished, 'Source failed to load this track.');
                return;
            }

            if (finished) {
                this.pushHistory(finished);
            }

            if (!this.manualSkip && finished) {
                if (this.loop === 'track') {
                    await this.playImmediate(finished);
                    return;
                }
                if (this.loop === 'queue') {
                    this.queue.push({ ...finished, startPositionMs: undefined });
                }
            }

            this.manualSkip = false;
            await this.playNext();
        });

        player.on('exception', async (data) => {
            if (this.destroyed) return;
            const msg = data.exception?.message ?? 'Playback exception occurred.';
            logger.warn('player', `[${this.guildId}] Track exception: ${msg}`);
            if (this.current) {
                await this.handleTrackFailure(this.current, msg);
            }
        });

        player.on('stuck', async () => {
            if (this.destroyed) return;
            logger.warn('player', `[${this.guildId}] Track stuck — advancing`);
            if (this.current) {
                await this.handleTrackFailure(this.current, 'Audio stream stalled.');
            } else {
                await this.playNext();
            }
        });

        player.on('closed', async (data) => {
            if (this.destroyed) return;
            logger.warn('player', `[${this.guildId}] Voice socket closed (code ${data.code})`);
            if (data.code === 4014) {
                // Wait briefly — Discord emits 4014 on some drags/region switches as well as kicks.
                setTimeout(async () => {
                    if (this.destroyed) return;
                    const guild = this.client.guilds.cache.get(this.guildId);
                    const currentVcId = guild?.members.me?.voice.channelId ?? null;
                    if (currentVcId) {
                        // Bot was moved/dragged to another VC — preserve panel, queue, and track!
                        if (currentVcId !== this.voiceChannelId) {
                            await this.handleMovedVoiceChannel(currentVcId);
                        }
                        return;
                    }
                    // Genuinely disconnected — clean zombie connection but keep the panel intact.
                    await this.destroy(true, { keepPanel: true });
                }, 1500);
            }
        });
    }

    private async handleTrackFailure(failed: SashaTrack, reason: string): Promise<void> {
        if (this.retryingTrackId !== failed.identifier && this.player.node) {
            this.retryingTrackId = failed.identifier;
            const fallback = await resolveFallbackTrack(this.player.node, failed);
            if (fallback) {
                logger.info('fallback', `[${this.guildId}] Switched "${failed.title}" → ${fallback.sourceName}`);
                await this.playImmediate(fallback);
                return;
            }
        }
        this.retryingTrackId = null;
        await this.notifyChannel(
            warnEmbed(`Skipped **${failed.title}** — ${reason}`)
        );
        await this.playNext();
    }

    private pushHistory(track: SashaTrack): void {
        if (this.history[0]?.identifier === track.identifier) return;
        this.history.unshift({ ...track, startPositionMs: undefined });
        if (this.history.length > MAX_HISTORY) this.history.pop();
    }

    getPosition(): number {
        if (!this.current) return 0;
        if (this.paused) return this.positionCache;
        const elapsed = Date.now() - this.positionUpdatedAt;
        const est = this.positionCache + Math.max(0, elapsed);
        if (this.current.isStream) return est;
        return Math.min(this.current.length, est);
    }

    async applyAudioState(): Promise<void> {
        await this.player.setGlobalVolume(this.volume);
        if (needsFilterPipeline(this.activeFilter, this.speed, this.pitch, this.normalize, this.customEq)) {
            const filters = mergeFilters(
                this.activeFilter,
                this.speed,
                this.pitch,
                this.normalize,
                this.customEq
            );
            await this.player.setFilters(filters);
        } else {
            // Keep Lavaplayer on pure passthrough PCM/Opus path for maximum fidelity
            await this.player.clearFilters();
        }
        await this.tryConfigureSponsorBlock();
    }

    private async tryConfigureSponsorBlock(): Promise<void> {
        if (!this.settings.sponsorBlock || config.sponsorBlockCategories.length === 0) return;
        const sessionId = this.player.node?.sessionId;
        const nodeConfig = config.nodes.find((n) => n.name === this.player.node?.name);
        if (!sessionId || !nodeConfig) return;
        const proto = nodeConfig.secure ? 'https' : 'http';
        const url = `${proto}://${nodeConfig.url}/v4/sessions/${encodeURIComponent(sessionId)}/players/${encodeURIComponent(this.guildId)}/sponsorblock/categories`;
        try {
            await fetch(url, {
                method: 'PUT',
                headers: {
                    Authorization: nodeConfig.auth,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(config.sponsorBlockCategories),
                signal: AbortSignal.timeout(4000),
            });
        } catch {
            // Plugin not installed on this node — safe to ignore
        }
    }

    validateTrack(track: SashaTrack): string | null {
        const s = this.settings;
        if (this.queue.length >= s.maxQueueSize) {
            return `Queue is full (${s.maxQueueSize} track limit).`;
        }
        if (!track.isStream && s.maxTrackMinutes > 0 && track.length > s.maxTrackMinutes * 60_000) {
            return `Track exceeds this server's ${s.maxTrackMinutes}-minute limit.`;
        }
        if (s.blockExplicit && looksExplicit(track.title, track.author)) {
            return 'Explicit tracks are disabled on this server.';
        }
        const hay = `${track.title} ${track.author}`.toLowerCase();
        const blocked = s.blacklistTerms.find((term) => term && hay.includes(term.toLowerCase()));
        if (blocked) {
            return `Track matched blocked keyword "${blocked}".`;
        }
        return null;
    }

    enqueue(track: SashaTrack, playNext = false): { position: number; startNow: boolean } {
        if (!this.current) {
            return { position: 0, startNow: true };
        }
        if (playNext) {
            this.queue.unshift(track);
            this.emitDashboardUpdate(true);
            return { position: 1, startNow: false };
        }
        this.queue.push(track);
        if (this.fairQueue) {
            this.interleaveFairQueue();
        }
        const idx = this.queue.indexOf(track);
        this.emitDashboardUpdate(true);
        return { position: idx >= 0 ? idx + 1 : this.queue.length, startNow: false };
    }

    interleaveFairQueue(): void {
        if (this.queue.length <= 2) return;
        const buckets = new Map<string, SashaTrack[]>();
        for (const tr of this.queue) {
            const key = tr.requester.id;
            const list = buckets.get(key) ?? [];
            list.push(tr);
            buckets.set(key, list);
        }
        const result: SashaTrack[] = [];
        let added = true;
        while (added) {
            added = false;
            for (const list of buckets.values()) {
                const next = list.shift();
                if (next) {
                    result.push(next);
                    added = true;
                }
            }
        }
        this.queue = result;
    }

    async playImmediate(track: SashaTrack): Promise<void> {
        this.current = track;
        this.paused = false;
        this.positionCache = track.startPositionMs ?? 0;
        this.positionUpdatedAt = Date.now();
        this.clearIdleTimer();

        await this.ensureStageSpeaker();
        await this.applyAudioState();

        await this.player.playTrack({
            track: { encoded: track.encoded },
            volume: this.volume,
            position: track.startPositionMs && track.startPositionMs > 0 ? track.startPositionMs : undefined,
        });

        this.retryingTrackId = null;
        void this.syncVoiceChannelStatus();
        this.emitDashboardUpdate(true);
    }

    async playNext(): Promise<void> {
        const next = this.queue.shift();
        if (next) {
            if (this.crossfade && this.current) {
                await this.fadeVolume(this.volume, Math.max(10, Math.round(this.volume * 0.25)), 240);
                await this.playImmediate(next);
                await this.fadeVolume(Math.max(10, Math.round(this.volume * 0.25)), this.volume, 320);
            } else {
                await this.playImmediate(next);
            }
            return;
        }

        // Autoplay / Radio when queue empties
        if (this.autoplay && this.current && this.player.node) {
            const seen = new Set<string>([
                this.current.identifier,
                ...this.history.slice(0, 20).map((t) => t.identifier),
            ]);
            const botUser = this.client.user;
            const autoTrack = await resolveAutoplayTrack(this.player.node, this.current, seen, {
                id: botUser?.id ?? 'sasha',
                tag: 'Sasha Autoplay',
                avatarUrl: botUser?.displayAvatarURL() ?? null,
            });
            if (autoTrack) {
                await this.playImmediate(autoTrack);
                return;
            }
        }

        this.current = null;
        this.paused = false;
        this.positionCache = 0;
        await this.player.stopTrack().catch(() => undefined);
        void this.clearVoiceChannelStatus();
        await this.sendOrUpdateController(false);
        this.client.requestChannel.updateChannel(this.guildId).catch(() => undefined);
        this.emitDashboardUpdate(true);
        this.startIdleTimer();
    }

    async skip(): Promise<SashaTrack | null> {
        const skipped = this.current;
        this.manualSkip = true;
        if (skipped) this.pushHistory(skipped);
        await this.playNext();
        return skipped;
    }

    async previous(): Promise<SashaTrack | null> {
        const prev = this.history.shift();
        if (!prev) return null;
        if (this.current) {
            this.queue.unshift(this.current);
        }
        this.manualSkip = true;
        await this.playImmediate(prev);
        return prev;
    }

    async togglePause(force?: boolean): Promise<boolean> {
        const nextState = force !== undefined ? force : !this.paused;
        if (nextState) {
            this.positionCache = this.getPosition();
        }
        this.positionUpdatedAt = Date.now();
        this.paused = nextState;
        await this.player.setPaused(nextState);
        void this.syncVoiceChannelStatus();
        await this.sendOrUpdateController(false);
        this.client.requestChannel.updateChannel(this.guildId).catch(() => undefined);
        this.emitDashboardUpdate(true);
        return nextState;
    }

    async setVolume(volume: number): Promise<number> {
        const clamped = Math.max(0, Math.min(200, Math.round(volume)));
        this.volume = clamped;
        await this.player.setGlobalVolume(clamped);
        this.client.db.updateSettings(this.guildId, { volume: clamped });
        this.emitDashboardUpdate(true);
        return clamped;
    }

    async seek(positionMs: number): Promise<void> {
        if (!this.current || this.current.isStream) return;
        const clamped = Math.max(0, Math.min(this.current.length - 500, positionMs));
        await this.player.seekTo(clamped);
        this.positionCache = clamped;
        this.positionUpdatedAt = Date.now();
        this.emitDashboardUpdate(true);
    }

    cycleLoop(): LoopMode {
        this.loop = this.loop === 'off' ? 'track' : this.loop === 'track' ? 'queue' : 'off';
        this.emitDashboardUpdate(true);
        return this.loop;
    }

    shuffle(): number {
        for (let i = this.queue.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
        }
        this.emitDashboardUpdate(true);
        return this.queue.length;
    }

    move(fromIdx: number, toIdx: number): SashaTrack | null {
        if (fromIdx < 0 || fromIdx >= this.queue.length) return null;
        const target = Math.max(0, Math.min(this.queue.length - 1, toIdx));
        const [item] = this.queue.splice(fromIdx, 1);
        this.queue.splice(target, 0, item);
        this.emitDashboardUpdate(true);
        return item;
    }

    swap(a: number, b: number): boolean {
        if (a < 0 || b < 0 || a >= this.queue.length || b >= this.queue.length) return false;
        [this.queue[a], this.queue[b]] = [this.queue[b], this.queue[a]];
        this.emitDashboardUpdate(true);
        return true;
    }

    remove(index: number): SashaTrack | null {
        if (index < 0 || index >= this.queue.length) return null;
        const [removed] = this.queue.splice(index, 1);
        this.emitDashboardUpdate(true);
        return removed;
    }

    removeDuplicates(): number {
        const seen = new Set<string>(this.current ? [this.current.identifier] : []);
        const before = this.queue.length;
        this.queue = this.queue.filter((tr) => {
            if (seen.has(tr.identifier)) return false;
            seen.add(tr.identifier);
            return true;
        });
        const removed = before - this.queue.length;
        if (removed > 0) this.emitDashboardUpdate(true);
        return removed;
    }

    async setFilter(presetId: string): Promise<void> {
        this.activeFilter = presetId;
        this.customEq = null;
        if (presetId === 'clear') {
            this.speed = 1.0;
            this.pitch = 1.0;
            this.normalize = false;
        }
        await this.applyFilterOnly();
        this.emitDashboardUpdate(true);
    }

    private async applyFilterOnly(): Promise<void> {
        if (needsFilterPipeline(this.activeFilter, this.speed, this.pitch, this.normalize, this.customEq)) {
            await this.player.setFilters(
                mergeFilters(this.activeFilter, this.speed, this.pitch, this.normalize, this.customEq)
            );
        } else {
            await this.player.clearFilters();
        }
    }

    async setSpeedPitch(speed: number, pitch: number): Promise<void> {
        this.speed = Math.max(0.5, Math.min(2.0, speed));
        this.pitch = Math.max(0.5, Math.min(2.0, pitch));
        await this.applyFilterOnly();
        this.emitDashboardUpdate(true);
    }

    async setCustomEq(gains: number[]): Promise<void> {
        this.customEq = gains;
        await this.applyFilterOnly();
        this.emitDashboardUpdate(true);
    }

    registerSkipVote(userId: string): { votes: number; required: number; passed: boolean } {
        this.skipVotes.add(userId);
        const listeners = Math.max(1, this.getListenerCount());
        const required = Math.max(1, Math.ceil(listeners * this.settings.voteSkipRatio));
        return { votes: this.skipVotes.size, required, passed: this.skipVotes.size >= required };
    }

    registerStopVote(userId: string): { votes: number; required: number; passed: boolean } {
        this.stopVotes.add(userId);
        const listeners = Math.max(1, this.getListenerCount());
        const required = Math.max(1, Math.ceil(listeners * this.settings.voteSkipRatio));
        return { votes: this.stopVotes.size, required, passed: this.stopVotes.size >= required };
    }

    getListenerCount(): number {
        const guild = this.client.guilds.cache.get(this.guildId);
        const ch = guild?.channels.cache.get(this.voiceChannelId);
        if (!ch || !ch.isVoiceBased()) return 0;
        return ch.members.filter((m) => !m.user.bot).size;
    }

    async stopAndClear(): Promise<void> {
        this.queue = [];
        this.current = null;
        this.paused = false;
        this.manualSkip = true;
        this.positionCache = 0;
        await this.player.stopTrack().catch(() => undefined);
        void this.clearVoiceChannelStatus();
        await this.sendOrUpdateController(false);
        this.client.requestChannel.updateChannel(this.guildId).catch(() => undefined);
        this.emitDashboardUpdate(true);
        if (!this.settings.twentyFourSeven) {
            this.startIdleTimer();
        }
    }

    async ensureStageSpeaker(): Promise<void> {
        const guild = this.client.guilds.cache.get(this.guildId);
        const ch = guild?.channels.cache.get(this.voiceChannelId);
        if (ch?.type === ChannelType.GuildStageVoice) {
            const me = guild?.members.me;
            if (me?.voice.suppress) {
                await me.voice.setSuppressed(false).catch(() =>
                    me.voice.setRequestToSpeak(true).catch(() => undefined)
                );
            }
        }
    }

    private async fadeVolume(from: number, to: number, durationMs: number): Promise<void> {
        const steps = 4;
        const stepMs = Math.max(40, Math.floor(durationMs / steps));
        for (let i = 1; i <= steps; i++) {
            const level = Math.round(from + ((to - from) * i) / steps);
            await this.player.setGlobalVolume(level).catch(() => undefined);
            await new Promise((r) => setTimeout(r, stepMs));
        }
    }

    private startIdleTimer(): void {
        this.clearIdleTimer();
        if (this.settings.twentyFourSeven) return;
        const timeout = Math.max(15, this.settings.idleTimeoutSeconds) * 1000;
        this.idleTimer = setTimeout(async () => {
            if (this.destroyed || this.current) return;
            if (this.settings.twentyFourSeven) return;
            await this.notifyChannel(warnEmbed('Left the voice channel after staying idle.', 'SESSION ENDED'));
            await this.destroy(true, { keepPanel: true });
        }, timeout);
    }

    clearIdleTimer(): void {
        if (this.idleTimer) {
            clearTimeout(this.idleTimer);
            this.idleTimer = null;
        }
    }

    handleEmptyVoiceChannel(): void {
        if (this.settings.twentyFourSeven) return;
        this.clearIdleTimer();
        const timeout = Math.max(20, Math.min(90, this.settings.idleTimeoutSeconds)) * 1000;
        this.idleTimer = setTimeout(async () => {
            if (this.destroyed || this.settings.twentyFourSeven) return;
            if (this.getListenerCount() === 0) {
                await this.notifyChannel(warnEmbed('Everyone left the voice channel — disconnecting cleanly.', 'IDLE'));
                await this.destroy(true, { keepPanel: true });
            }
        }, timeout);
    }

    private startUiLoop(): void {
        this.uiInterval = setInterval(() => {
            if (this.destroyed || !this.current || this.paused) return;
            this.updateControllerMessage().catch(() => undefined);
        }, 12_000);
    }

    async sendOrUpdateController(recreate: boolean): Promise<void> {
        // Keep dedicated request channel in sync first
        if (this.settings.requestChannelId) {
            await this.client.requestChannel.updateChannel(this.guildId).catch(() => undefined);
            if (this.textChannelId === this.settings.requestChannelId) return;
        }

        const guild = this.client.guilds.cache.get(this.guildId);
        const channel = guild?.channels.cache.get(this.textChannelId) as GuildTextBasedChannel | undefined;
        if (!channel || !channel.isTextBased()) return;

        const liked =
            this.current ? this.client.db.isLiked(this.current.requester.id, this.current.identifier) : false;
        const embed = nowPlayingEmbed(this, liked);
        const components = buildControllerComponents(this, liked);

        if (!recreate && this.controllerMessage) {
            try {
                await this.controllerMessage.edit({ embeds: [embed], components });
                return;
            } catch {
                this.controllerMessage = null;
            }
        }

        if (this.settings.cleanMessages && this.controllerMessage) {
            await this.controllerMessage.delete().catch(() => undefined);
            this.controllerMessage = null;
        }

        try {
            this.controllerMessage = await channel.send({ embeds: [embed], components });
        } catch (err) {
            logger.warn('ui', `[${this.guildId}] Could not post controller message: ${String(err)}`);
        }
    }

    private async updateControllerMessage(): Promise<void> {
        if (!this.controllerMessage) return;
        const liked =
            this.current ? this.client.db.isLiked(this.current.requester.id, this.current.identifier) : false;
        await this.controllerMessage
            .edit({ embeds: [nowPlayingEmbed(this, liked)], components: buildControllerComponents(this, liked) })
            .catch(() => {
                this.controllerMessage = null;
            });
    }

    private async notifyChannel(embed: ReturnType<typeof warnEmbed>): Promise<void> {
        if (this.textChannelId === this.settings.requestChannelId) return;
        const guild = this.client.guilds.cache.get(this.guildId);
        const channel = guild?.channels.cache.get(this.textChannelId) as GuildTextBasedChannel | undefined;
        if (!channel || !channel.isTextBased()) return;
        await channel.send({ embeds: [embed] }).catch(() => undefined);
    }

    /**
     * Smoothly updates internal state when Sasha is dragged/moved to another voice channel
     * without wiping the queue, track progress, filters, or controller panel.
     */
    async handleMovedVoiceChannel(newChannelId: string): Promise<void> {
        if (newChannelId === this.voiceChannelId) return;
        await this.clearVoiceChannelStatus().catch(() => undefined);
        this.voiceChannelId = newChannelId;
        this.lastVcStatus = '';
        await this.ensureStageSpeaker();
        await this.syncVoiceChannelStatus().catch(() => undefined);
        await this.sendOrUpdateController(false).catch(() => undefined);
        this.emitDashboardUpdate(true);
        logger.info('player', `[${this.guildId}] Moved cleanly to voice channel ${newChannelId}`);
    }

    /**
     * Requests Discord to move Sasha to a new voice channel while preserving all playback state.
     */
    async moveVoiceChannel(newChannelId: string): Promise<void> {
        const guild = this.client.guilds.cache.get(this.guildId);
        if (!guild || newChannelId === this.voiceChannelId) return;
        await this.clearVoiceChannelStatus().catch(() => undefined);
        this.voiceChannelId = newChannelId;
        this.lastVcStatus = '';
        const me = guild.members.me;
        if (me?.voice.channelId) {
            await me.voice.setChannel(newChannelId).catch(() => undefined);
        }
        await this.ensureStageSpeaker();
        await this.syncVoiceChannelStatus().catch(() => undefined);
        await this.sendOrUpdateController(false).catch(() => undefined);
        this.emitDashboardUpdate(true);
    }

    /**
     * Updates the Discord voice channel status with the configured animated server emoji + song title.
     * Silently skips if disabled or missing "Set Voice Channel Status" permission.
     */
    async syncVoiceChannelStatus(): Promise<void> {
        if (!config.vcStatusEnabled) return;
        if (!this.current) {
            await this.clearVoiceChannelStatus();
            return;
        }
        const emojiId = config.vcStatusEmojiId;
        const guild = this.client.guilds.cache.get(this.guildId);
        let emoji =
            guild?.emojis.cache.get(emojiId) ?? this.client.emojis.cache.get(emojiId) ?? null;
        if (!emoji && guild) {
            emoji = await guild.emojis.fetch(emojiId).catch(() => null);
        }
        const prefix = emoji
            ? `<${emoji.animated ? 'a' : ''}:${emoji.name ?? 'music'}:${emoji.id}>`
            : `<a:music:${emojiId}>`;

        const cleanTitle = this.current.title.replace(/\s+/g, ' ').trim();
        const shortTitle = cleanTitle.length > 90 ? `${cleanTitle.slice(0, 89).trimEnd()}…` : cleanTitle;
        const status = this.paused ? `Paused — ${shortTitle}` : `${prefix} ${shortTitle}`;
        await this.setVoiceChannelStatusRaw(status);
    }

    async clearVoiceChannelStatus(): Promise<void> {
        if (!this.lastVcStatus) return;
        await this.setVoiceChannelStatusRaw('');
    }

    private async setVoiceChannelStatusRaw(status: string): Promise<void> {
        if (status === this.lastVcStatus) return;
        try {
            await this.client.rest.put(`/channels/${this.voiceChannelId}/voice-status`, {
                body: { status },
            });
            this.lastVcStatus = status;
            if (status) {
                logger.ok('vc-status', `[${this.guildId}] Updated VC status: ${status}`);
            }
        } catch (err) {
            if (!this.vcStatusWarned) {
                this.vcStatusWarned = true;
                logger.warn(
                    'vc-status',
                    `[${this.guildId}] Failed to update VC status (grant "Set Voice Channel Status" permission): ${String(err)}`
                );
            }
        }
    }

    getSnapshot(): PlayerSnapshot {
        const guild = this.client.guilds.cache.get(this.guildId);
        const voice = guild?.channels.cache.get(this.voiceChannelId);
        return {
            guildId: this.guildId,
            guildName: guild?.name ?? 'Unknown Server',
            guildIcon: guild?.iconURL({ size: 128 }) ?? null,
            voiceChannelId: this.voiceChannelId,
            voiceChannelName: voice?.name ?? 'Voice Channel',
            textChannelId: this.textChannelId,
            connected: this.connected,
            playing: Boolean(this.current),
            paused: this.paused,
            position: this.getPosition(),
            volume: this.volume,
            loop: this.loop,
            autoplay: this.autoplay,
            fairQueue: this.fairQueue,
            normalize: this.normalize,
            crossfade: this.crossfade,
            activeFilter: this.activeFilter,
            speed: this.speed,
            pitch: this.pitch,
            current: this.current,
            queue: this.queue.slice(0, 100),
            historyCount: this.history.length,
            listenerCount: this.getListenerCount(),
            nodeName: this.nodeName,
            updatedAt: Date.now(),
        };
    }

    emitDashboardUpdate(force: boolean): void {
        const now = Date.now();
        if (!force && now - this.lastBroadcastAt < 1800) return;
        this.lastBroadcastAt = now;
        this.client.dashboard?.broadcastPlayer(this.getSnapshot());
    }

    async destroy(leaveVoice = true, options?: { keepPanel?: boolean }): Promise<void> {
        if (this.destroyed) return;
        this.destroyed = true;
        this.connected = false;
        this.clearIdleTimer();
        if (this.uiInterval) {
            clearInterval(this.uiInterval);
            this.uiInterval = null;
        }
        if (options?.keepPanel) {
            // Preserve the controller message in chat and display clean idle state.
            this.current = null;
            this.paused = false;
            await this.updateControllerMessage().catch(() => undefined);
        } else if (this.controllerMessage && this.settings.cleanMessages) {
            await this.controllerMessage.delete().catch(() => undefined);
        }
        this.controllerMessage = null;
        this.client.players.remove(this.guildId);
        await this.clearVoiceChannelStatus();
        if (leaveVoice) {
            await this.client.shoukaku.leaveVoiceChannel(this.guildId).catch(() => undefined);
        }
        this.client.requestChannel.updateChannel(this.guildId).catch(() => undefined);
        this.client.dashboard?.broadcastRemoved(this.guildId);
    }
}
