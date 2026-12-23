import type { Node } from 'shoukaku';
import type { SashaClient } from '../client/SashaClient';
import { logger } from '../utils/Logger';
import { GuildPlayer } from './GuildPlayer';

export class PlayerManager {
    private readonly map = new Map<string, GuildPlayer>();

    constructor(private readonly client: SashaClient) {}

    get(guildId: string): GuildPlayer | undefined {
        return this.map.get(guildId);
    }

    all(): GuildPlayer[] {
        return Array.from(this.map.values());
    }

    remove(guildId: string): void {
        this.map.delete(guildId);
    }

    getBestNode(): Node | undefined {
        const connected = Array.from(this.client.shoukaku.nodes.values()).filter((n) => n.state === 2);
        if (connected.length === 0) return this.client.shoukaku.getIdealNode();

        // Pick the node with lowest audio quality penalty (CPU + frame deficit/nulled + load)
        return connected.sort((a, b) => this.scoreNode(a) - this.scoreNode(b))[0];
    }

    private scoreNode(node: Node): number {
        const s = node.stats;
        if (!s) return 50;
        const cpuPenalty = Math.pow(1.05, 100 * s.cpu.systemLoad) * 10 - 10;
        const playerPenalty = s.playingPlayers * 1.5;
        const deficitPenalty = s.frameStats ? Math.pow(1.03, 500 * (s.frameStats.deficit / 3000)) * 600 - 600 : 0;
        const nulledPenalty = s.frameStats ? Math.pow(1.03, 500 * (s.frameStats.nulled / 3000)) * 300 - 300 : 0;
        return cpuPenalty + playerPenalty + deficitPenalty + nulledPenalty;
    }

    async createOrGet(guildId: string, voiceChannelId: string, textChannelId: string): Promise<GuildPlayer> {
        const existing = this.map.get(guildId);
        if (existing) {
            existing.textChannelId = textChannelId;
            if (existing.voiceChannelId !== voiceChannelId) {
                existing.voiceChannelId = voiceChannelId;
            }
            return existing;
        }

        const guild = this.client.guilds.cache.get(guildId);
        if (!guild) throw new Error('Server not found in client cache.');

        const node = this.getBestNode();
        if (!node) {
            throw new Error('No audio nodes are connected right now. Start Lavalink and try again.');
        }

        const shoukakuPlayer = await this.client.shoukaku.joinVoiceChannel({
            guildId,
            channelId: voiceChannelId,
            shardId: guild.shardId,
            deaf: true,
        });

        const settings = this.client.db.getSettings(guildId);
        const gp = new GuildPlayer(this.client, guildId, voiceChannelId, textChannelId, shoukakuPlayer, settings);
        this.map.set(guildId, gp);
        await gp.applyAudioState();
        logger.info('player', `[${guildId}] Joined voice channel ${voiceChannelId} via ${node.name}`);
        return gp;
    }

    async restoreTwentyFourSeven(): Promise<void> {
        const guilds = this.client.db.getTwentyFourSevenGuilds();
        for (const s of guilds) {
            if (!s.voiceChannelId) continue;
            const guild = this.client.guilds.cache.get(s.guildId);
            if (!guild) continue;
            const ch = guild.channels.cache.get(s.voiceChannelId);
            if (!ch || !ch.isVoiceBased()) continue;
            try {
                await this.createOrGet(s.guildId, s.voiceChannelId, s.textChannelId ?? s.requestChannelId ?? '');
                logger.ok('24/7', `Restored connection in ${guild.name}`);
            } catch (err) {
                logger.warn('24/7', `Could not restore ${guild.name}: ${String(err)}`);
            }
        }
    }

    async destroyAll(): Promise<void> {
        for (const gp of this.all()) {
            await gp.destroy(true).catch(() => undefined);
        }
    }
}
