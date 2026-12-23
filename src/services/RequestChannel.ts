import type { Message, TextChannel } from 'discord.js';
import type { SashaClient } from '../client/SashaClient';
import { buildControllerComponents } from '../ui/Controls';
import {
    nowPlayingEmbed,
    playlistAddedEmbed,
    requestChannelBannerEmbed,
    trackAddedEmbed,
    warnEmbed,
} from '../ui/Embeds';
import { resolveQuery } from '../audio/Resolver';
import { logger } from '../utils/Logger';

export class RequestChannelService {
    constructor(private readonly client: SashaClient) {}

    async bindChannel(guildId: string, channel: TextChannel): Promise<Message> {
        const banner = requestChannelBannerEmbed();
        const player = this.client.players.get(guildId);
        const np = nowPlayingEmbed(player ?? null);
        const components = buildControllerComponents(player ?? null);

        const message = await channel.send({ embeds: [banner, np], components });
        this.client.db.updateSettings(guildId, {
            requestChannelId: channel.id,
            requestMessageId: message.id,
            textChannelId: channel.id,
        });
        return message;
    }

    async updateChannel(guildId: string): Promise<void> {
        const settings = this.client.db.getSettings(guildId);
        if (!settings.requestChannelId || !settings.requestMessageId) return;

        const guild = this.client.guilds.cache.get(guildId);
        const channel = guild?.channels.cache.get(settings.requestChannelId) as TextChannel | undefined;
        if (!channel || !channel.isTextBased()) return;

        const player = this.client.players.get(guildId);
        const liked =
            player?.current
                ? this.client.db.isLiked(player.current.requester.id, player.current.identifier)
                : false;

        try {
            const msg = await channel.messages.fetch(settings.requestMessageId);
            await msg.edit({
                embeds: [requestChannelBannerEmbed(), nowPlayingEmbed(player ?? null, liked)],
                components: buildControllerComponents(player ?? null, liked),
            });
        } catch (err) {
            logger.warn('request-ch', `[${guildId}] Failed to refresh request channel message: ${String(err)}`);
        }
    }

    async handleMessage(message: Message): Promise<boolean> {
        if (!message.guild || message.author.bot) return false;
        const settings = this.client.db.getSettings(message.guild.id);
        if (!settings.requestChannelId || message.channel.id !== settings.requestChannelId) return false;

        const query = message.content.trim();
        await message.delete().catch(() => undefined);
        if (!query) return true;

        const channel = message.channel as TextChannel;
        const replyTemp = async (embed: ReturnType<typeof warnEmbed>) => {
            const m = await channel.send({ embeds: [embed] }).catch(() => null);
            if (m) setTimeout(() => m.delete().catch(() => undefined), 5000);
        };

        const member = message.member;
        const voiceChannel = member?.voice.channel;
        if (!voiceChannel) {
            await replyTemp(warnEmbed('Join a voice channel first to request tracks.'));
            return true;
        }

        const existing = this.client.players.get(message.guild.id);
        if (existing && existing.voiceChannelId !== voiceChannel.id) {
            await replyTemp(warnEmbed('Join my current voice channel to request tracks.'));
            return true;
        }

        const node = this.client.players.getBestNode();
        if (!node) {
            await replyTemp(warnEmbed('No audio nodes are connected right now.'));
            return true;
        }

        const requester = {
            id: message.author.id,
            tag: message.author.username,
            avatarUrl: message.author.displayAvatarURL({ size: 64 }),
        };

        const result = await resolveQuery(node, query, requester);
        if (result.type === 'empty' || result.tracks.length === 0) {
            await replyTemp(warnEmbed(`No matches found for **${query.slice(0, 50)}**.`));
            return true;
        }
        if (result.type === 'error') {
            await replyTemp(warnEmbed(result.error ?? 'Could not load that track.'));
            return true;
        }

        const player = await this.client.players.createOrGet(
            message.guild.id,
            voiceChannel.id,
            message.channel.id
        );

        if (result.type === 'playlist') {
            let added = 0;
            for (const tr of result.tracks) {
                if (player.validateTrack(tr)) continue;
                const { startNow } = player.enqueue(tr);
                if (startNow) await player.playImmediate(tr);
                added++;
            }
            const note = await channel
                .send({ embeds: [playlistAddedEmbed(result.playlistName ?? 'Playlist', added, requester.tag, result.tracks[0])] })
                .catch(() => null);
            if (note) setTimeout(() => note.delete().catch(() => undefined), 6000);
        } else {
            const track = result.tracks[0];
            const err = player.validateTrack(track);
            if (err) {
                await replyTemp(warnEmbed(err));
                return true;
            }
            const { position, startNow } = player.enqueue(track);
            if (startNow) {
                await player.playImmediate(track);
            } else {
                const note = await channel.send({ embeds: [trackAddedEmbed(track, position)] }).catch(() => null);
                if (note) setTimeout(() => note.delete().catch(() => undefined), 5000);
            }
        }

        await this.updateChannel(message.guild.id);
        return true;
    }
}
