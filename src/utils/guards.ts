import {
    GuildMember,
    PermissionFlagsBits,
    type ChatInputCommandInteraction,
    type MessageComponentInteraction,
    type VoiceBasedChannel,
} from 'discord.js';
import type { SashaClient } from '../client/SashaClient';
import { t } from '../i18n';
import type { SashaRequester } from '../types';
import { warnEmbed } from '../ui/Embeds';

export function makeRequester(user: { id: string; username: string; displayAvatarURL(opts?: { size?: number }): string }): SashaRequester {
    return {
        id: user.id,
        tag: user.username,
        avatarUrl: user.displayAvatarURL({ size: 64 }),
    };
}

export function isDjOrAdmin(client: SashaClient, member: GuildMember): boolean {
    if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
    if (member.permissions.has(PermissionFlagsBits.ManageGuild)) return true;
    const settings = client.db.getSettings(member.guild.id);
    if (!settings.djRoleId) return true; // If no DJ role configured, everyone can control
    if (member.roles.cache.has(settings.djRoleId)) return true;
    const botVc = member.guild.members.me?.voice.channel;
    if (botVc && botVc.members.filter((m) => !m.user.bot).size <= 1) return true; // Alone with Sasha
    return false;
}

export async function requireVoiceChannel(
    client: SashaClient,
    interaction: ChatInputCommandInteraction | MessageComponentInteraction,
    mustMatchBot = true
): Promise<VoiceBasedChannel | null> {
    if (!interaction.guild) return null;
    const settings = client.db.getSettings(interaction.guild.id);
    const member = interaction.member as GuildMember | null;
    const vc = member?.voice.channel ?? null;

    if (!vc) {
        const payload = { embeds: [warnEmbed(t(settings.locale, 'notInVoice'))], ephemeral: true };
        if (interaction.deferred || interaction.replied) await interaction.followUp(payload);
        else await interaction.reply(payload);
        return null;
    }

    const player = client.players.get(interaction.guild.id);
    if (mustMatchBot && player && player.voiceChannelId !== vc.id) {
        const payload = { embeds: [warnEmbed(t(settings.locale, 'differentVoice'))], ephemeral: true };
        if (interaction.deferred || interaction.replied) await interaction.followUp(payload);
        else await interaction.reply(payload);
        return null;
    }

    return vc;
}

export async function requireDj(
    client: SashaClient,
    interaction: ChatInputCommandInteraction | MessageComponentInteraction
): Promise<boolean> {
    if (!interaction.guild) return false;
    const settings = client.db.getSettings(interaction.guild.id);
    const member = interaction.member as GuildMember | null;
    if (member && isDjOrAdmin(client, member)) return true;

    const payload = { embeds: [warnEmbed(t(settings.locale, 'djOnly'))], ephemeral: true };
    if (interaction.deferred || interaction.replied) await interaction.followUp(payload);
    else await interaction.reply(payload);
    return false;
}
