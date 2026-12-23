import {
    ActionRowBuilder,
    ComponentType,
    SlashCommandBuilder,
    StringSelectMenuBuilder,
    type ChatInputCommandInteraction,
} from 'discord.js';
import { resolveQuery } from '../audio/Resolver';
import type { SashaClient } from '../client/SashaClient';
import { t } from '../i18n';
import { GLYPHS } from '../theme';
import type { LoopMode, SlashCommand } from '../types';
import { buildControllerComponents } from '../ui/Controls';
import {
    errorEmbed,
    infoEmbed,
    nowPlayingEmbed,
    playlistAddedEmbed,
    successEmbed,
    syncedLyricsEmbed,
    trackAddedEmbed,
    warnEmbed,
} from '../ui/Embeds';
import { formatDuration, parseTimeToMs, truncate } from '../utils/format';
import { isDjOrAdmin, makeRequester, requireDj, requireVoiceChannel } from '../utils/guards';

async function handlePlay(
    client: SashaClient,
    interaction: ChatInputCommandInteraction,
    playNext: boolean
): Promise<void> {
    if (!interaction.guild) return;
    const settings = client.db.getSettings(interaction.guild.id);
    const vc = await requireVoiceChannel(client, interaction, true);
    if (!vc) return;

    const node = client.players.getBestNode();
    if (!node) {
        await interaction.reply({ embeds: [warnEmbed(t(settings.locale, 'noNodes'))], ephemeral: true });
        return;
    }

    const query = interaction.options.getString('query', true);
    const source = interaction.options.getString('source') as 'ytmsearch' | 'ytsearch' | 'scsearch' | 'spsearch' | null;
    await interaction.deferReply();

    const requester = makeRequester(interaction.user);
    const result = await resolveQuery(node, query, requester, {
        preferredSource: source ?? 'ytmsearch',
    });

    if (result.type === 'empty' || result.tracks.length === 0) {
        await interaction.editReply({
            embeds: [warnEmbed(`No matches found for **${truncate(query, 60)}**.`)],
        });
        return;
    }
    if (result.type === 'error') {
        await interaction.editReply({
            embeds: [errorEmbed(result.error ?? 'Could not load that track.')],
        });
        return;
    }

    const player = await client.players.createOrGet(interaction.guild.id, vc.id, interaction.channelId);

    if (result.type === 'playlist') {
        let added = 0;
        let skipped = 0;
        const tracks = playNext ? [...result.tracks].reverse() : result.tracks;
        for (const tr of tracks) {
            if (player.validateTrack(tr)) {
                skipped++;
                continue;
            }
            const { startNow } = player.enqueue(tr, playNext);
            if (startNow) await player.playImmediate(tr);
            added++;
        }
        const suffix = skipped > 0 ? `  ${GLYPHS.dot}  ${skipped} filtered out` : '';
        const embed = playlistAddedEmbed(
            result.playlistName ?? 'Playlist',
            added,
            requester.tag,
            result.tracks[0]
        );
        if (suffix) embed.setFooter({ text: `Sasha  ${GLYPHS.dot}  ${requester.tag}${suffix}` });
        await interaction.editReply({ embeds: [embed] });
        return;
    }

    const track = result.tracks[0];
    const validationError = player.validateTrack(track);
    if (validationError) {
        await interaction.editReply({ embeds: [warnEmbed(validationError)] });
        return;
    }

    const { position, startNow } = player.enqueue(track, playNext);
    if (startNow) {
        await player.playImmediate(track);
        await interaction.editReply({ embeds: [trackAddedEmbed(track, 0, false)] });
    } else {
        await interaction.editReply({ embeds: [trackAddedEmbed(track, position, playNext)] });
    }
}

export const playbackCommands: SlashCommand[] = [
    {
        category: 'Playback',
        cooldownMs: 1200,
        data: new SlashCommandBuilder()
            .setName('play')
            .setDescription('Play a song, playlist, or stream from any supported source')
            .addStringOption((opt) =>
                opt.setName('query').setDescription('Song title, artist, or link').setRequired(true).setAutocomplete(true)
            )
            .addStringOption((opt) =>
                opt
                    .setName('source')
                    .setDescription('Preferred search source')
                    .addChoices(
                        { name: 'YouTube Music', value: 'ytmsearch' },
                        { name: 'YouTube', value: 'ytsearch' },
                        { name: 'SoundCloud', value: 'scsearch' },
                        { name: 'Spotify', value: 'spsearch' }
                    )
            ),
        async execute(client, interaction) {
            await handlePlay(client, interaction, false);
        },
        async autocomplete(client, interaction) {
            const focused = interaction.options.getFocused().trim();
            if (focused.length < 2 || focused.startsWith('http')) {
                await interaction.respond([]);
                return;
            }
            const node = client.players.getBestNode();
            if (!node) {
                await interaction.respond([]);
                return;
            }
            try {
                const res = await resolveQuery(node, focused, makeRequester(interaction.user));
                if (res.type === 'search' || res.type === 'track') {
                    const choices = res.tracks.slice(0, 8).map((tr) => ({
                        name: truncate(`${tr.title} — ${tr.author} (${tr.isStream ? 'live' : formatDuration(tr.length)})`, 100),
                        value: (tr.uri ?? `${tr.title} ${tr.author}`).slice(0, 100),
                    }));
                    await interaction.respond(choices);
                    return;
                }
            } catch {
                // Ignore autocomplete failures
            }
            await interaction.respond([]);
        },
    },
    {
        category: 'Playback',
        cooldownMs: 1200,
        data: new SlashCommandBuilder()
            .setName('playnext')
            .setDescription('Insert a track directly after the current one')
            .addStringOption((opt) =>
                opt.setName('query').setDescription('Song title, artist, or link').setRequired(true)
            ),
        async execute(client, interaction) {
            if (!(await requireDj(client, interaction))) return;
            await handlePlay(client, interaction, true);
        },
    },
    {
        category: 'Playback',
        cooldownMs: 2000,
        data: new SlashCommandBuilder()
            .setName('search')
            .setDescription('Search and choose a track interactively')
            .addStringOption((opt) =>
                opt.setName('query').setDescription('Search query').setRequired(true)
            ),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const vc = await requireVoiceChannel(client, interaction, true);
            if (!vc) return;
            const node = client.players.getBestNode();
            if (!node) {
                await interaction.reply({ embeds: [warnEmbed('No audio nodes are connected right now.')], ephemeral: true });
                return;
            }

            const query = interaction.options.getString('query', true);
            await interaction.deferReply({ ephemeral: true });
            const res = await resolveQuery(node, query, makeRequester(interaction.user));
            if (res.tracks.length === 0) {
                await interaction.editReply({ embeds: [warnEmbed(`No results found for **${truncate(query, 50)}**.`)] });
                return;
            }

            const picks = res.tracks.slice(0, 8);
            const menu = new StringSelectMenuBuilder()
                .setCustomId(`sasha:search:${interaction.id}`)
                .setPlaceholder(`${GLYPHS.search}  Select a track to queue`)
                .addOptions(
                    picks.map((tr, i) => ({
                        label: truncate(tr.title, 95),
                        description: truncate(`${tr.author} · ${tr.isStream ? 'live' : formatDuration(tr.length)}`, 95),
                        value: String(i),
                    }))
                );

            const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
            const listing = picks
                .map(
                    (tr, i) =>
                        `\`0${i + 1}\`  **${truncate(tr.title, 44)}**  ${GLYPHS.dot}  \`${tr.isStream ? 'live' : formatDuration(tr.length)}\`\n     *${truncate(tr.author, 36)}*`
                )
                .join('\n');

            const reply = await interaction.editReply({
                embeds: [infoEmbed(listing, `SEARCH  ${GLYPHS.dot}  ${truncate(query, 32)}`)],
                components: [row],
            });

            const collected = await reply
                .awaitMessageComponent({
                    componentType: ComponentType.StringSelect,
                    filter: (i) => i.user.id === interaction.user.id,
                    time: 30_000,
                })
                .catch(() => null);

            if (!collected) {
                await interaction.editReply({ components: [] }).catch(() => undefined);
                return;
            }

            const chosen = picks[Number.parseInt(collected.values[0], 10)];
            const player = await client.players.createOrGet(interaction.guild.id, vc.id, interaction.channelId);
            const validationError = player.validateTrack(chosen);
            if (validationError) {
                await collected.update({ embeds: [warnEmbed(validationError)], components: [] });
                return;
            }
            const { position, startNow } = player.enqueue(chosen);
            if (startNow) await player.playImmediate(chosen);
            await collected.update({
                embeds: [trackAddedEmbed(chosen, startNow ? 0 : position)],
                components: [],
            });
        },
    },
    {
        category: 'Playback',
        data: new SlashCommandBuilder().setName('pause').setDescription('Pause the current track'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            if (!(await requireDj(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player?.current) {
                await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
                return;
            }
            await player.togglePause(true);
            await interaction.reply({ embeds: [successEmbed(`${GLYPHS.pause}  Playback paused.`)] });
        },
    },
    {
        category: 'Playback',
        data: new SlashCommandBuilder().setName('resume').setDescription('Resume playback'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            if (!(await requireDj(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player?.current) {
                await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
                return;
            }
            await player.togglePause(false);
            await interaction.reply({ embeds: [successEmbed(`${GLYPHS.play}  Playback resumed.`)] });
        },
    },
    {
        category: 'Playback',
        data: new SlashCommandBuilder()
            .setName('skip')
            .setDescription('Skip the current track (uses vote-skip if DJ role is set)'),
        async execute(client, interaction) {
            if (!interaction.guild || !interaction.member) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player?.current) {
                await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
                return;
            }

            const member = interaction.member as import('discord.js').GuildMember;
            const isRequester = player.current.requester.id === interaction.user.id;
            if (isDjOrAdmin(client, member) || isRequester) {
                const skipped = await player.skip();
                await interaction.reply({
                    embeds: [successEmbed(`${GLYPHS.next}  Skipped **${truncate(skipped?.title ?? 'track', 48)}**.`)],
                });
                return;
            }

            const vote = player.registerSkipVote(interaction.user.id);
            if (vote.passed) {
                const skipped = await player.skip();
                await interaction.reply({
                    embeds: [
                        successEmbed(
                            `${GLYPHS.next}  Vote passed (${vote.votes}/${vote.required}) — skipped **${truncate(skipped?.title ?? 'track', 44)}**.`
                        ),
                    ],
                });
            } else {
                await interaction.reply({
                    embeds: [warnEmbed(`Skip vote recorded: **${vote.votes}/${vote.required}** listeners.`)],
                });
            }
        },
    },
    {
        category: 'Playback',
        data: new SlashCommandBuilder().setName('previous').setDescription('Play the previous track from history'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            if (!(await requireDj(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player) {
                await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
                return;
            }
            const prev = await player.previous();
            if (!prev) {
                await interaction.reply({ embeds: [warnEmbed('No previous track in history yet.')], ephemeral: true });
                return;
            }
            await interaction.reply({
                embeds: [successEmbed(`${GLYPHS.prev}  Playing **${truncate(prev.title, 48)}**.`)],
            });
        },
    },
    {
        category: 'Playback',
        data: new SlashCommandBuilder().setName('stop').setDescription('Stop playback and clear the queue'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player) {
                await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
                return;
            }

            const member = interaction.member as import('discord.js').GuildMember;
            if (!isDjOrAdmin(client, member)) {
                const vote = player.registerStopVote(interaction.user.id);
                if (!vote.passed) {
                    await interaction.reply({
                        embeds: [warnEmbed(`Stop vote recorded: **${vote.votes}/${vote.required}** listeners.`)],
                    });
                    return;
                }
            }

            await player.stopAndClear();
            await interaction.reply({ embeds: [successEmbed(`${GLYPHS.stop}  Playback stopped and queue cleared.`)] });
        },
    },
    {
        category: 'Playback',
        data: new SlashCommandBuilder()
            .setName('seek')
            .setDescription('Jump to a timestamp in the current track (e.g. 1:30 or 90s)')
            .addStringOption((opt) =>
                opt.setName('time').setDescription('Timestamp like 1:30, 02:15, or 90s').setRequired(true)
            ),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            if (!(await requireDj(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player?.current) {
                await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
                return;
            }
            if (player.current.isStream) {
                await interaction.reply({ embeds: [warnEmbed('Cannot seek inside a live stream.')], ephemeral: true });
                return;
            }
            const ms = parseTimeToMs(interaction.options.getString('time', true));
            if (ms === null) {
                await interaction.reply({ embeds: [warnEmbed('Invalid timestamp format. Try `1:30` or `90s`.')], ephemeral: true });
                return;
            }
            await player.seek(ms);
            await interaction.reply({
                embeds: [successEmbed(`Seeked to \`${formatDuration(Math.min(ms, player.current.length))}\`.`)],
            });
        },
    },
    {
        category: 'Playback',
        data: new SlashCommandBuilder().setName('replay').setDescription('Restart the current track from 0:00'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player?.current) {
                await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
                return;
            }
            await player.seek(0);
            await interaction.reply({ embeds: [successEmbed(`${GLYPHS.replay}  Restarted from \`0:00\`.`)] });
        },
    },
    {
        category: 'Playback',
        data: new SlashCommandBuilder()
            .setName('volume')
            .setDescription('View or adjust playback volume (0–200)')
            .addIntegerOption((opt) =>
                opt.setName('level').setDescription('Volume percentage').setMinValue(0).setMaxValue(200)
            ),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const player = client.players.get(interaction.guild.id);
            const level = interaction.options.getInteger('level');
            if (level === null) {
                const currentVol = player?.volume ?? client.db.getSettings(interaction.guild.id).volume;
                await interaction.reply({
                    embeds: [infoEmbed(`${GLYPHS.sound}  Current volume is **${currentVol}%**.`)],
                    ephemeral: true,
                });
                return;
            }
            if (!(await requireVoiceChannel(client, interaction))) return;
            if (!(await requireDj(client, interaction))) return;
            if (player) {
                await player.setVolume(level);
            } else {
                client.db.updateSettings(interaction.guild.id, { volume: level });
            }
            await interaction.reply({ embeds: [successEmbed(`${GLYPHS.sound}  Volume set to **${level}%**.`)] });
        },
    },
    {
        category: 'Playback',
        data: new SlashCommandBuilder()
            .setName('loop')
            .setDescription('Set loop mode for the current track or entire queue')
            .addStringOption((opt) =>
                opt
                    .setName('mode')
                    .setDescription('Loop mode')
                    .setRequired(true)
                    .addChoices(
                        { name: 'Off', value: 'off' },
                        { name: 'Current Track', value: 'track' },
                        { name: 'Entire Queue', value: 'queue' }
                    )
            ),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player) {
                await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
                return;
            }
            const mode = interaction.options.getString('mode', true) as LoopMode;
            player.loop = mode;
            player.emitDashboardUpdate(true);
            const label = mode === 'track' ? `${GLYPHS.loopTrack} track` : mode === 'queue' ? `${GLYPHS.loopQueue} queue` : 'off';
            await interaction.reply({ embeds: [successEmbed(`Loop mode set to **${label}**.`)] });
        },
    },
    {
        category: 'Playback',
        data: new SlashCommandBuilder()
            .setName('autoplay')
            .setDescription('Toggle continuous radio autoplay when the queue ends'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const settings = client.db.getSettings(interaction.guild.id);
            const next = !settings.autoplay;
            client.db.updateSettings(interaction.guild.id, { autoplay: next });
            const player = client.players.get(interaction.guild.id);
            if (player) {
                player.autoplay = next;
                player.emitDashboardUpdate(true);
            }
            await interaction.reply({
                embeds: [successEmbed(`${GLYPHS.autoplay}  Autoplay is now **${next ? 'enabled' : 'disabled'}**.`)],
            });
        },
    },
    {
        category: 'Playback',
        data: new SlashCommandBuilder().setName('nowplaying').setDescription('Show the interactive Now Playing controller'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const player = client.players.get(interaction.guild.id);
            if (!player?.current) {
                await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
                return;
            }
            const liked = client.db.isLiked(interaction.user.id, player.current.identifier);
            await interaction.reply({
                embeds: [nowPlayingEmbed(player, liked)],
                components: buildControllerComponents(player, liked),
            });
        },
    },
    {
        category: 'Playback',
        cooldownMs: 2000,
        data: new SlashCommandBuilder()
            .setName('lyrics')
            .setDescription('Fetch live synced lyrics for the current track or a query')
            .addStringOption((opt) => opt.setName('query').setDescription('Optional song title to look up')),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const query = interaction.options.getString('query');
            const player = client.players.get(interaction.guild.id);

            if (!query && !player?.current) {
                await interaction.reply({ embeds: [warnEmbed('Provide a song title or play a track first.')], ephemeral: true });
                return;
            }

            await interaction.deferReply();
            const title = query ?? player!.current!.title;
            const author = query ? undefined : player!.current!.author;
            const result = await client.lyrics.fetch(title, author);
            if (!result) {
                await interaction.editReply({
                    embeds: [warnEmbed(`No lyrics found for **${truncate(title, 50)}**.`)],
                });
                return;
            }

            const pos = !query && player?.current ? player.getPosition() : 0;
            await interaction.editReply({
                embeds: [syncedLyricsEmbed(result, pos)],
            });
        },
    },
];
