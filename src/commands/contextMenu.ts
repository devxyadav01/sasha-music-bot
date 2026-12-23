import { ApplicationCommandType, ContextMenuCommandBuilder, type MessageContextMenuCommandInteraction } from 'discord.js';
import { resolveQuery } from '../audio/Resolver';
import type { SashaClient } from '../client/SashaClient';
import { trackAddedEmbed, warnEmbed } from '../ui/Embeds';
import { extractUrlFromText } from '../utils/format';
import { makeRequester } from '../utils/guards';

export const playMessageContextCommand = new ContextMenuCommandBuilder()
    .setName('Play with Sasha')
    .setType(ApplicationCommandType.Message);

export async function handleMessageContextCommand(
    client: SashaClient,
    interaction: MessageContextMenuCommandInteraction
): Promise<void> {
    if (!interaction.guild) return;
    const content = interaction.targetMessage.content?.trim() ?? '';
    const query = extractUrlFromText(content) ?? content;
    if (!query) {
        await interaction.reply({ embeds: [warnEmbed('This message has no link or song text to play.')], ephemeral: true });
        return;
    }

    const member = interaction.member as import('discord.js').GuildMember;
    const vc = member.voice.channel;
    if (!vc) {
        await interaction.reply({ embeds: [warnEmbed('Join a voice channel first.')], ephemeral: true });
        return;
    }
    const node = client.players.getBestNode();
    if (!node) {
        await interaction.reply({ embeds: [warnEmbed('No audio nodes are connected right now.')], ephemeral: true });
        return;
    }

    await interaction.deferReply({ ephemeral: true });
    const result = await resolveQuery(node, query, makeRequester(interaction.user));
    if (result.tracks.length === 0) {
        await interaction.editReply({ embeds: [warnEmbed('No playable track found in that message.')] });
        return;
    }

    const player = await client.players.createOrGet(interaction.guild.id, vc.id, interaction.channelId);
    const track = result.tracks[0];
    const err = player.validateTrack(track);
    if (err) {
        await interaction.editReply({ embeds: [warnEmbed(err)] });
        return;
    }
    const { position, startNow } = player.enqueue(track);
    if (startNow) await player.playImmediate(track);
    await interaction.editReply({ embeds: [trackAddedEmbed(track, startNow ? 0 : position)] });
}
