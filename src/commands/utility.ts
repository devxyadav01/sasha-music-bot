import {
    ActionRowBuilder,
    ChannelType,
    ComponentType,
    PermissionFlagsBits,
    SlashCommandBuilder,
    StringSelectMenuBuilder,
    type TextChannel,
} from 'discord.js';
import { config } from '../config';
import type { LocaleCode } from '../i18n';
import { GLYPHS, divider } from '../theme';
import type { SlashCommand } from '../types';
import { infoEmbed, successEmbed, warnEmbed } from '../ui/Embeds';
import { requireVoiceChannel } from '../utils/guards';

const HELP_SECTIONS: Record<string, { title: string; body: string }> = {
    playback: {
        title: 'PLAYBACK',
        body: [
            '`/play <query>` — Play from YouTube, Spotify, Apple Music, SoundCloud & streams',
            '`/playnext <query>` — Insert directly after the current track',
            '`/search <query>` — Pick from interactive search results',
            '`/pause` · `/resume` · `/skip` · `/previous` · `/stop`',
            '`/seek <time>` · `/replay` · `/volume <0-200>`',
            '`/loop <mode>` · `/autoplay` · `/nowplaying` · `/lyrics`',
        ].join('\n'),
    },
    queue: {
        title: 'QUEUE',
        body: [
            '`/queue [page]` — Browse the upcoming queue',
            '`/move <from> <to>` · `/swap <a> <b>` · `/remove <pos>`',
            '`/dedupe` · `/shuffle` · `/skipto <pos>` · `/clear`',
            '`/history` — Recent session tracks',
            '`/fairqueue` — Round-robin mode so nobody hogs the queue',
            '`/savequeue <name>` · `/loadqueue [name]`',
        ].join('\n'),
    },
    audio: {
        title: 'AUDIO DSP',
        body: [
            '`/filter <preset>` — Bass, Nightcore, Vaporwave, Slowed, 8D, Karaoke, Lo-Fi & more',
            '`/speed <0.5-2.0>` · `/pitch <0.5-2.0>`',
            '`/eq <bass> <mid> <treble>` — Custom 3-band EQ tilt',
            '`/normalize` — Consistent loudness balance across tracks',
            '`/clearfilters` — Restore pure output',
        ].join('\n'),
    },
    library: {
        title: 'LIBRARY & ANALYTICS',
        body: [
            '`/like` · `/liked [play]` — Cross-server liked songs',
            '`/playlist create|add|remove|list|play|delete|export|import`',
            '`/stats [server|me|wrapped|leaderboard]` — Listening analytics',
        ].join('\n'),
    },
    utility: {
        title: 'SETUP & UTILITY',
        body: [
            '`/join` · `/leave` · `/247` · `/reset` — Voice, 24/7 & emergency recovery',
            '`/setup request-channel` — Dedicated no-command song-request channel',
            '`/setup dj-role|limits|toggle|defaults|blacklist|view|reset`',
            '`/nodes` — Audio node health, load & latency',
            '`/ping` — Gateway latency check',
            'Right-click any message → **Apps → Play with Sasha**',
        ].join('\n'),
    },
};

export const utilityCommands: SlashCommand[] = [
    {
        category: 'Utility',
        data: new SlashCommandBuilder().setName('join').setDescription('Connect Sasha to your current voice channel'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const vc = await requireVoiceChannel(client, interaction, false);
            if (!vc) return;
            await client.players.createOrGet(interaction.guild.id, vc.id, interaction.channelId);
            await interaction.reply({ embeds: [successEmbed(`Connected to **${vc.name}**.`, 'CONNECTED')] });
        },
    },
    {
        category: 'Utility',
        data: new SlashCommandBuilder().setName('leave').setDescription('Disconnect Sasha from voice'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const player = client.players.get(interaction.guild.id);
            if (!player) {
                await interaction.reply({ embeds: [warnEmbed('I am not connected to a voice channel.')], ephemeral: true });
                return;
            }
            await player.destroy(true, { keepPanel: true });
            await interaction.reply({ embeds: [successEmbed('Disconnected from the voice channel.', 'DISCONNECTED')] });
        },
    },
    {
        category: 'Utility',
        data: new SlashCommandBuilder()
            .setName('reset')
            .setDescription('Emergency reset — clears stuck connections, errors, and stale VC status without deleting data'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const member = interaction.member as import('discord.js').GuildMember;
            const activePlayer = client.players.get(interaction.guild.id);
            const hasPerm =
                !activePlayer ||
                member.permissions.has(PermissionFlagsBits.ManageGuild) ||
                member.permissions.has(PermissionFlagsBits.Administrator) ||
                (client.db.getSettings(interaction.guild.id).djRoleId
                    ? member.roles.cache.has(client.db.getSettings(interaction.guild.id).djRoleId!)
                    : true);

            if (!hasPerm) {
                await interaction.reply({
                    embeds: [warnEmbed('Only a DJ or server manager can reset an active session.')],
                    ephemeral: true,
                });
                return;
            }

            await interaction.deferReply({ ephemeral: true });
            await client.players.forceReset(interaction.guild.id, member.voice.channelId);
            await interaction.editReply({
                embeds: [
                    successEmbed(
                        'Voice connection, player state, and channel status have been reset.\nYour playlists, Liked Songs, and server settings remain untouched.',
                        'RESET COMPLETE'
                    ),
                ],
            });
        },
    },
    {
        category: 'Utility',
        data: new SlashCommandBuilder().setName('247').setDescription('Toggle 24/7 mode to keep Sasha in your voice channel'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const member = interaction.member as import('discord.js').GuildMember;
            if (!member.permissions.has(PermissionFlagsBits.ManageGuild) && !member.permissions.has(PermissionFlagsBits.Administrator)) {
                await interaction.reply({ embeds: [warnEmbed('Manage Server permission is required for 24/7 mode.')], ephemeral: true });
                return;
            }
            const settings = client.db.getSettings(interaction.guild.id);
            const next = !settings.twentyFourSeven;
            const vcId = next ? member.voice.channelId ?? settings.voiceChannelId : null;
            if (next && !vcId) {
                await interaction.reply({ embeds: [warnEmbed('Join the voice channel you want Sasha to stay in first.')], ephemeral: true });
                return;
            }
            client.db.updateSettings(interaction.guild.id, {
                twentyFourSeven: next,
                voiceChannelId: vcId,
                textChannelId: interaction.channelId,
            });
            if (next && vcId) {
                const player = await client.players.createOrGet(interaction.guild.id, vcId, interaction.channelId);
                player.clearIdleTimer();
            }
            await interaction.reply({
                embeds: [successEmbed(`24/7 mode is now **${next ? 'enabled' : 'disabled'}**.`)],
            });
        },
    },
    {
        category: 'Utility',
        data: new SlashCommandBuilder()
            .setName('setup')
            .setDescription('Configure Sasha for this server')
            .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
            .addSubcommand((s) =>
                s
                    .setName('request-channel')
                    .setDescription('Create or bind a dedicated song-request channel')
                    .addChannelOption((o) =>
                        o.setName('channel').setDescription('Existing channel (leave empty to create #sasha-requests)').addChannelTypes(ChannelType.GuildText)
                    )
            )
            .addSubcommand((s) =>
                s
                    .setName('dj-role')
                    .setDescription('Set or clear the DJ role')
                    .addRoleOption((o) => o.setName('role').setDescription('DJ role (leave blank to allow everyone)'))
            )
            .addSubcommand((s) =>
                s
                    .setName('defaults')
                    .setDescription('Set server default locale, prefix, or volume')
                    .addStringOption((o) =>
                        o.setName('locale').setDescription('Language').addChoices(
                            { name: 'English', value: 'en' },
                            { name: 'Hindi / Hinglish', value: 'hi' },
                            { name: 'Spanish', value: 'es' }
                        )
                    )
                    .addStringOption((o) => o.setName('prefix').setDescription('Optional prefix (e.g. s!)'))
                    .addIntegerOption((o) => o.setName('volume').setDescription('Default volume').setMinValue(0).setMaxValue(200))
            )
            .addSubcommand((s) =>
                s
                    .setName('limits')
                    .setDescription('Configure queue guardrails and voting ratio')
                    .addIntegerOption((o) => o.setName('max_track_mins').setDescription('Max track length in minutes').setMinValue(1).setMaxValue(1440))
                    .addIntegerOption((o) => o.setName('max_queue').setDescription('Max queue size').setMinValue(10).setMaxValue(2000))
                    .addIntegerOption((o) => o.setName('idle_seconds').setDescription('Auto-leave idle timer in seconds').setMinValue(30).setMaxValue(3600))
                    .addNumberOption((o) => o.setName('vote_ratio').setDescription('Vote-skip ratio (0.2–1.0)').setMinValue(0.2).setMaxValue(1.0))
            )
            .addSubcommand((s) =>
                s
                    .setName('toggle')
                    .setDescription('Toggle a server feature')
                    .addStringOption((o) =>
                        o
                            .setName('feature')
                            .setDescription('Setting to toggle')
                            .setRequired(true)
                            .addChoices(
                                { name: 'Crossfade transitions', value: 'crossfade' },
                                { name: 'Block explicit tracks', value: 'blockExplicit' },
                                { name: 'Auto-clean old UI messages', value: 'cleanMessages' },
                                { name: 'Announce Now Playing cards', value: 'announceTracks' },
                                { name: 'SponsorBlock skipping', value: 'sponsorBlock' }
                            )
                    )
            )
            .addSubcommand((s) =>
                s
                    .setName('blacklist')
                    .setDescription('Add or remove a blocked keyword for track titles')
                    .addStringOption((o) => o.setName('term').setDescription('Keyword to toggle').setRequired(true))
            )
            .addSubcommand((s) => s.setName('view').setDescription('Display all current server settings'))
            .addSubcommand((s) => s.setName('reset').setDescription('Reset all server settings back to defaults')),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const sub = interaction.options.getSubcommand();
            const guildId = interaction.guild.id;

            if (sub === 'request-channel') {
                await interaction.deferReply({ ephemeral: true });
                let ch = interaction.options.getChannel('channel') as TextChannel | null;
                if (!ch) {
                    ch = await interaction.guild.channels.create({
                        name: 'sasha-requests',
                        type: ChannelType.GuildText,
                        topic: '✦ Drop a song title or link here to queue it with Sasha.',
                    });
                }
                await client.requestChannel.bindChannel(guildId, ch);
                await interaction.editReply({
                    embeds: [successEmbed(`Bound dedicated song-request channel to <#${ch.id}>.`)],
                });
                return;
            }

            if (sub === 'dj-role') {
                const role = interaction.options.getRole('role');
                client.db.updateSettings(guildId, { djRoleId: role?.id ?? null });
                await interaction.reply({
                    embeds: [
                        successEmbed(
                            role ? `DJ role set to <@&${role.id}>.` : 'DJ role cleared — everyone can control playback.'
                        ),
                    ],
                    ephemeral: true,
                });
                return;
            }

            if (sub === 'defaults') {
                const locale = interaction.options.getString('locale') as LocaleCode | null;
                const prefix = interaction.options.getString('prefix');
                const volume = interaction.options.getInteger('volume');
                const patch: Record<string, unknown> = {};
                if (locale) patch.locale = locale;
                if (prefix) patch.prefix = prefix.slice(0, 4);
                if (volume !== null) patch.volume = volume;
                client.db.updateSettings(guildId, patch);
                await interaction.reply({ embeds: [successEmbed('Updated server defaults.')], ephemeral: true });
                return;
            }

            if (sub === 'limits') {
                const patch: Record<string, unknown> = {};
                const mt = interaction.options.getInteger('max_track_mins');
                const mq = interaction.options.getInteger('max_queue');
                const idle = interaction.options.getInteger('idle_seconds');
                const vr = interaction.options.getNumber('vote_ratio');
                if (mt !== null) patch.maxTrackMinutes = mt;
                if (mq !== null) patch.maxQueueSize = mq;
                if (idle !== null) patch.idleTimeoutSeconds = idle;
                if (vr !== null) patch.voteSkipRatio = vr;
                client.db.updateSettings(guildId, patch);
                await interaction.reply({ embeds: [successEmbed('Updated server guardrails.')], ephemeral: true });
                return;
            }

            if (sub === 'toggle') {
                const feature = interaction.options.getString('feature', true) as
                    | 'crossfade'
                    | 'blockExplicit'
                    | 'cleanMessages'
                    | 'announceTracks'
                    | 'sponsorBlock';
                const current = client.db.getSettings(guildId);
                const next = !current[feature];
                client.db.updateSettings(guildId, { [feature]: next });
                const player = client.players.get(guildId);
                if (player && feature === 'crossfade') player.crossfade = next;
                await interaction.reply({
                    embeds: [successEmbed(`\`${feature}\` is now **${next ? 'enabled' : 'disabled'}**.`)],
                    ephemeral: true,
                });
                return;
            }

            if (sub === 'blacklist') {
                const term = interaction.options.getString('term', true).trim().toLowerCase();
                const settings = client.db.getSettings(guildId);
                const exists = settings.blacklistTerms.includes(term);
                const next = exists
                    ? settings.blacklistTerms.filter((t) => t !== term)
                    : [...settings.blacklistTerms, term];
                client.db.updateSettings(guildId, { blacklistTerms: next });
                await interaction.reply({
                    embeds: [
                        successEmbed(
                            exists
                                ? `Removed \`${term}\` from the keyword blacklist.`
                                : `Added \`${term}\` to the keyword blacklist.`
                        ),
                    ],
                    ephemeral: true,
                });
                return;
            }

            if (sub === 'reset') {
                client.db.resetSettings(guildId);
                await interaction.reply({ embeds: [successEmbed('Reset all server settings to defaults.')], ephemeral: true });
                return;
            }

            if (sub === 'view') {
                const s = client.db.getSettings(guildId);
                const embed = infoEmbed(divider(), 'SERVER CONFIGURATION').addFields(
                    { name: 'DJ Role', value: s.djRoleId ? `<@&${s.djRoleId}>` : '`everyone`', inline: true },
                    { name: 'Request Ch.', value: s.requestChannelId ? `<#${s.requestChannelId}>` : '`unset`', inline: true },
                    { name: '24/7 Mode', value: `\`${s.twentyFourSeven ? 'on' : 'off'}\``, inline: true },
                    { name: 'Volume', value: `\`${s.volume}%\``, inline: true },
                    { name: 'Locale', value: `\`${s.locale}\``, inline: true },
                    { name: 'Prefix', value: `\`${s.prefix}\``, inline: true },
                    { name: 'Autoplay', value: `\`${s.autoplay ? 'on' : 'off'}\``, inline: true },
                    { name: 'Fair Queue', value: `\`${s.fairQueue ? 'on' : 'off'}\``, inline: true },
                    { name: 'Crossfade', value: `\`${s.crossfade ? 'on' : 'off'}\``, inline: true },
                    { name: 'Warm Level', value: `\`${s.normalize ? 'on' : 'off'}\``, inline: true },
                    { name: 'SponsorBlock', value: `\`${s.sponsorBlock ? 'on' : 'off'}\``, inline: true },
                    { name: 'Clean UI', value: `\`${s.cleanMessages ? 'on' : 'off'}\``, inline: true },
                    { name: 'Max Track', value: `\`${s.maxTrackMinutes}m\``, inline: true },
                    { name: 'Max Queue', value: `\`${s.maxQueueSize}\``, inline: true },
                    { name: 'Vote Skip', value: `\`${Math.round(s.voteSkipRatio * 100)}%\``, inline: true },
                    {
                        name: 'Blacklist',
                        value: s.blacklistTerms.length ? s.blacklistTerms.map((x) => `\`${x}\``).join('  ') : '`none`',
                        inline: false,
                    }
                );
                await interaction.reply({ embeds: [embed], ephemeral: true });
            }
        },
    },
    {
        category: 'Utility',
        data: new SlashCommandBuilder().setName('nodes').setDescription('Inspect connected Lavalink audio nodes and load'),
        async execute(client, interaction) {
            const nodes = Array.from(client.shoukaku.nodes.values());
            if (nodes.length === 0) {
                await interaction.reply({ embeds: [warnEmbed('No Lavalink nodes are configured or connected.')], ephemeral: true });
                return;
            }
            const embed = infoEmbed(divider(), 'AUDIO NODES');
            for (const n of nodes) {
                const stats = n.stats;
                const players = stats?.playingPlayers ?? 0;
                const memMb = stats ? Math.round(stats.memory.used / 1024 / 1024) : 0;
                const cpu = stats ? (stats.cpu.systemLoad * 100).toFixed(1) : '0.0';
                const deficit = stats?.frameStats?.deficit ?? 0;
                const nulled = stats?.frameStats?.nulled ?? 0;
                const quality =
                    n.state !== 2
                        ? 'connecting'
                        : deficit > 100 || nulled > 50
                          ? 'congested'
                          : deficit > 15 || nulled > 10
                            ? 'good'
                            : 'pristine';
                embed.addFields(
                    { name: n.name, value: `\`${n.state === 2 ? 'Online' : 'Pending'}\``, inline: true },
                    { name: 'Load', value: `\`${players}p · ${cpu}% · ${memMb}MB\``, inline: true },
                    { name: 'Audio', value: `\`${quality}\``, inline: true }
                );
            }
            await interaction.reply({ embeds: [embed], ephemeral: true });
        },
    },
    {
        category: 'Utility',
        data: new SlashCommandBuilder().setName('ping').setDescription('Check Sasha latency and active dashboard status'),
        async execute(client, interaction) {
            const sent = await interaction.reply({
                embeds: [infoEmbed(`${GLYPHS.idle}  Measuring latency…`)],
                fetchReply: true,
                ephemeral: true,
            });
            const rtt = sent.createdTimestamp - interaction.createdTimestamp;
            const dash = config.dashboard.enabled ? 'online' : 'off';
            const embed = infoEmbed(divider(), 'STATUS').addFields(
                { name: 'Gateway', value: `\`${client.ws.ping} ms\``, inline: true },
                { name: 'Round-Trip', value: `\`${rtt} ms\``, inline: true },
                { name: 'Players', value: `\`${client.players.all().length}\``, inline: true },
                { name: 'Nodes', value: `\`${client.shoukaku.nodes.size}\``, inline: true },
                { name: 'Audio Path', value: '`studio pure`', inline: true },
                { name: 'Dashboard', value: `\`${dash}\``, inline: true }
            );
            await interaction.editReply({ embeds: [embed] });
        },
    },
    {
        category: 'Utility',
        data: new SlashCommandBuilder().setName('help').setDescription('Explore Sasha commands and features'),
        async execute(_client, interaction) {
            const menu = new StringSelectMenuBuilder()
                .setCustomId(`sasha:help:${interaction.id}`)
                .setPlaceholder('Select a category')
                .addOptions(
                    Object.entries(HELP_SECTIONS).map(([id, sec]) => ({
                        label: sec.title,
                        value: id,
                    }))
                );

            const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
            const overview =
                `**Sasha** — minimalist, studio-grade music inside Discord.\n` +
                `${divider()}\n` +
                `${HELP_SECTIONS.playback.body}`;

            const msg = await interaction.reply({
                embeds: [infoEmbed(overview, `GUIDE  ${GLYPHS.dot}  PLAYBACK`)],
                components: [row],
                ephemeral: true,
                fetchReply: true,
            });

            const collector = msg.createMessageComponentCollector({
                componentType: ComponentType.StringSelect,
                time: 60_000,
            });
            collector.on('collect', async (i) => {
                const sec = HELP_SECTIONS[i.values[0]];
                if (!sec) return;
                await i.update({
                    embeds: [infoEmbed(sec.body, `GUIDE  ${GLYPHS.dot}  ${sec.title}`)],
                    components: [row],
                });
            });
            collector.on('end', () => {
                interaction.editReply({ components: [] }).catch(() => undefined);
            });
        },
    },
];
