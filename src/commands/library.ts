import { AttachmentBuilder, SlashCommandBuilder } from 'discord.js';
import { resolveQuery } from '../audio/Resolver';
import { GLYPHS, divider } from '../theme';
import type { SashaTrack, SlashCommand } from '../types';
import { infoEmbed, playlistAddedEmbed, successEmbed, warnEmbed } from '../ui/Embeds';
import { formatDuration, formatHours, truncate } from '../utils/format';
import { makeRequester, requireVoiceChannel } from '../utils/guards';

export const libraryCommands: SlashCommand[] = [
    {
        category: 'Library',
        data: new SlashCommandBuilder().setName('like').setDescription('Save or remove the current track from your Liked Songs'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const player = client.players.get(interaction.guild.id);
            if (!player?.current) {
                await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
                return;
            }
            const saved = client.db.toggleLike(interaction.user.id, player.current);
            await interaction.reply({
                embeds: [
                    successEmbed(
                        saved
                            ? `${GLYPHS.heart}  Saved **${truncate(player.current.title, 48)}** to your Liked Songs.`
                            : `${GLYPHS.heartOutline}  Removed **${truncate(player.current.title, 48)}** from your Liked Songs.`
                    ),
                ],
                ephemeral: true,
            });
        },
    },
    {
        category: 'Library',
        data: new SlashCommandBuilder()
            .setName('liked')
            .setDescription('View or play your cross-server Liked Songs')
            .addBooleanOption((opt) => opt.setName('play').setDescription('Queue all your liked songs right away')),
        async execute(client, interaction) {
            const tracks = client.db.getLikedTracks(interaction.user.id);
            if (tracks.length === 0) {
                await interaction.reply({
                    embeds: [warnEmbed('Your Liked Songs library is empty. Tap Save on the player or run `/like`.')],
                    ephemeral: true,
                });
                return;
            }

            if (interaction.options.getBoolean('play') && interaction.guild) {
                const vc = await requireVoiceChannel(client, interaction, true);
                if (!vc) return;
                const player = await client.players.createOrGet(interaction.guild.id, vc.id, interaction.channelId);
                const requester = makeRequester(interaction.user);
                let added = 0;
                for (const item of tracks) {
                    const tr: SashaTrack = { ...item, requester };
                    if (player.validateTrack(tr)) continue;
                    const { startNow } = player.enqueue(tr);
                    if (startNow) await player.playImmediate(tr);
                    added++;
                }
                await interaction.reply({ embeds: [playlistAddedEmbed('Liked Songs', added, requester.tag)] });
                return;
            }

            const lines = tracks
                .slice(0, 15)
                .map(
                    (tr, i) =>
                        `\`${String(i + 1).padStart(2, '0')}\`  ${truncate(tr.title, 38)}  ${GLYPHS.dot}  \`${(tr.isStream ? 'live' : formatDuration(tr.length)).padStart(5, ' ')}\``
                )
                .join('\n');
            await interaction.reply({
                embeds: [infoEmbed(`${lines}${tracks.length > 15 ? `\n\n*+${tracks.length - 15} more*` : ''}`, `LIKED SONGS  ${GLYPHS.dot}  ${tracks.length}`)],
                ephemeral: true,
            });
        },
    },
    {
        category: 'Library',
        data: new SlashCommandBuilder()
            .setName('playlist')
            .setDescription('Create and manage your personal playlists')
            .addSubcommand((s) =>
                s.setName('create').setDescription('Create a new personal playlist').addStringOption((o) => o.setName('name').setDescription('Playlist name').setRequired(true))
            )
            .addSubcommand((s) =>
                s
                    .setName('add')
                    .setDescription('Add the current track or search query to a playlist')
                    .addStringOption((o) => o.setName('name').setDescription('Playlist name').setRequired(true))
                    .addStringOption((o) => o.setName('query').setDescription('Optional song or link (defaults to now playing)'))
            )
            .addSubcommand((s) =>
                s
                    .setName('remove')
                    .setDescription('Remove a track by position from a playlist')
                    .addStringOption((o) => o.setName('name').setDescription('Playlist name').setRequired(true))
                    .addIntegerOption((o) => o.setName('position').setDescription('Track number').setRequired(true).setMinValue(1))
            )
            .addSubcommand((s) => s.setName('list').setDescription('List all of your saved playlists'))
            .addSubcommand((s) =>
                s.setName('play').setDescription('Queue a saved playlist').addStringOption((o) => o.setName('name').setDescription('Playlist name').setRequired(true))
            )
            .addSubcommand((s) =>
                s.setName('delete').setDescription('Delete a saved playlist').addStringOption((o) => o.setName('name').setDescription('Playlist name').setRequired(true))
            )
            .addSubcommand((s) =>
                s.setName('export').setDescription('Export a playlist as JSON').addStringOption((o) => o.setName('name').setDescription('Playlist name').setRequired(true))
            )
            .addSubcommand((s) =>
                s
                    .setName('import')
                    .setDescription('Import a playlist from a URL (Spotify, YouTube, SoundCloud)')
                    .addStringOption((o) => o.setName('name').setDescription('New playlist name').setRequired(true))
                    .addStringOption((o) => o.setName('url').setDescription('Playlist link').setRequired(true))
            ),
        async execute(client, interaction) {
            const sub = interaction.options.getSubcommand();
            const userId = interaction.user.id;

            if (sub === 'create') {
                const name = interaction.options.getString('name', true);
                const res = client.db.createPlaylist(userId, name);
                await interaction.reply({
                    embeds: [res.ok ? successEmbed(`Created playlist **${name}**.`) : warnEmbed(res.error!)],
                    ephemeral: true,
                });
                return;
            }

            if (sub === 'list') {
                const list = client.db.listPlaylists(userId);
                if (list.length === 0) {
                    await interaction.reply({
                        embeds: [warnEmbed('You have no saved playlists yet. Try `/playlist create`.')],
                        ephemeral: true,
                    });
                    return;
                }
                const lines = list
                    .map(
                        (p) =>
                            `${GLYPHS.bullet}  **${p.name}**  ${GLYPHS.dot}  ${p.trackCount} track${p.trackCount === 1 ? '' : 's'}  ${GLYPHS.dot}  \`${formatDuration(p.totalLength)}\``
                    )
                    .join('\n');
                await interaction.reply({ embeds: [infoEmbed(lines, 'YOUR PLAYLISTS')], ephemeral: true });
                return;
            }

            if (sub === 'delete') {
                const name = interaction.options.getString('name', true);
                const ok = client.db.deletePlaylist(userId, name);
                await interaction.reply({
                    embeds: [ok ? successEmbed(`Deleted playlist **${name}**.`) : warnEmbed(`Playlist **${name}** not found.`)],
                    ephemeral: true,
                });
                return;
            }

            if (sub === 'add') {
                const name = interaction.options.getString('name', true);
                const query = interaction.options.getString('query');
                if (!query) {
                    const current = interaction.guild ? client.players.get(interaction.guild.id)?.current : null;
                    if (!current) {
                        await interaction.reply({ embeds: [warnEmbed('Play a track or pass a `query`.')], ephemeral: true });
                        return;
                    }
                    const res = client.db.addTrackToPlaylist(userId, name, current);
                    await interaction.reply({
                        embeds: [res.ok ? successEmbed(`Added **${truncate(current.title, 44)}** to **${name}**.`) : warnEmbed(res.error!)],
                        ephemeral: true,
                    });
                    return;
                }

                const node = client.players.getBestNode();
                if (!node) {
                    await interaction.reply({ embeds: [warnEmbed('No audio nodes are connected.')], ephemeral: true });
                    return;
                }
                await interaction.deferReply({ ephemeral: true });
                const resolved = await resolveQuery(node, query, makeRequester(interaction.user));
                if (resolved.tracks.length === 0) {
                    await interaction.editReply({ embeds: [warnEmbed(`No matches found for **${truncate(query, 44)}**.`)] });
                    return;
                }
                const tr = resolved.tracks[0];
                const res = client.db.addTrackToPlaylist(userId, name, tr);
                await interaction.editReply({
                    embeds: [res.ok ? successEmbed(`Added **${truncate(tr.title, 44)}** to **${name}**.`) : warnEmbed(res.error!)],
                });
                return;
            }

            if (sub === 'remove') {
                const name = interaction.options.getString('name', true);
                const pos = interaction.options.getInteger('position', true);
                const res = client.db.removeTrackFromPlaylist(userId, name, pos);
                await interaction.reply({
                    embeds: [res.ok ? successEmbed(`Removed **${truncate(res.title ?? 'track', 44)}** from **${name}**.`) : warnEmbed(res.error!)],
                    ephemeral: true,
                });
                return;
            }

            if (sub === 'play') {
                if (!interaction.guild) return;
                const vc = await requireVoiceChannel(client, interaction, true);
                if (!vc) return;
                const name = interaction.options.getString('name', true);
                const tracks = client.db.getPlaylistTracks(userId, name);
                if (!tracks || tracks.length === 0) {
                    await interaction.reply({ embeds: [warnEmbed(`Playlist **${name}** is empty or does not exist.`)], ephemeral: true });
                    return;
                }
                const player = await client.players.createOrGet(interaction.guild.id, vc.id, interaction.channelId);
                const requester = makeRequester(interaction.user);
                let added = 0;
                for (const item of tracks) {
                    const tr: SashaTrack = { ...item, requester };
                    if (player.validateTrack(tr)) continue;
                    const { startNow } = player.enqueue(tr);
                    if (startNow) await player.playImmediate(tr);
                    added++;
                }
                await interaction.reply({ embeds: [playlistAddedEmbed(name, added, requester.tag)] });
                return;
            }

            if (sub === 'export') {
                const name = interaction.options.getString('name', true);
                const tracks = client.db.getPlaylistTracks(userId, name);
                if (!tracks) {
                    await interaction.reply({ embeds: [warnEmbed(`Playlist **${name}** not found.`)], ephemeral: true });
                    return;
                }
                const json = JSON.stringify({ name, exportedBy: interaction.user.username, tracks }, null, 2);
                const file = new AttachmentBuilder(Buffer.from(json, 'utf8'), {
                    name: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`,
                });
                await interaction.reply({
                    embeds: [successEmbed(`Exported **${tracks.length}** tracks from **${name}**.`)],
                    files: [file],
                    ephemeral: true,
                });
                return;
            }

            if (sub === 'import') {
                const name = interaction.options.getString('name', true);
                const url = interaction.options.getString('url', true);
                const node = client.players.getBestNode();
                if (!node) {
                    await interaction.reply({ embeds: [warnEmbed('No audio nodes are connected.')], ephemeral: true });
                    return;
                }
                await interaction.deferReply({ ephemeral: true });
                const resolved = await resolveQuery(node, url, makeRequester(interaction.user));
                if (resolved.tracks.length === 0) {
                    await interaction.editReply({ embeds: [warnEmbed('Could not read any tracks from that URL.')] });
                    return;
                }
                const created = client.db.createPlaylist(userId, name);
                if (!created.ok) {
                    await interaction.editReply({ embeds: [warnEmbed(created.error!)] });
                    return;
                }
                let imported = 0;
                for (const tr of resolved.tracks.slice(0, 200)) {
                    const r = client.db.addTrackToPlaylist(userId, name, tr);
                    if (r.ok) imported++;
                }
                await interaction.editReply({
                    embeds: [successEmbed(`Imported **${imported}** tracks into **${name}**.`)],
                });
            }
        },
    },
    {
        category: 'Library',
        data: new SlashCommandBuilder()
            .setName('stats')
            .setDescription('View listening analytics, leaderboards, and Server Wrapped')
            .addStringOption((opt) =>
                opt
                    .setName('scope')
                    .setDescription('Stats view')
                    .addChoices(
                        { name: 'Server Overview', value: 'server' },
                        { name: 'My Listening', value: 'me' },
                        { name: '30-Day Wrapped', value: 'wrapped' },
                        { name: 'Listener Leaderboard', value: 'leaderboard' }
                    )
            ),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const scope = interaction.options.getString('scope') ?? 'server';
            const sinceMs = scope === 'wrapped' ? Date.now() - 30 * 24 * 60 * 60 * 1000 : undefined;
            const stats = client.db.getStats({
                guildId: scope === 'me' ? undefined : interaction.guild.id,
                userId: scope === 'me' ? interaction.user.id : undefined,
                sinceMs,
            });

            if (stats.totalPlays === 0) {
                await interaction.reply({
                    embeds: [warnEmbed('No listening history recorded yet. Play a few tracks first.')],
                    ephemeral: true,
                });
                return;
            }

            if (scope === 'leaderboard') {
                const board = stats.topListeners
                    .map((l, i) => `\`0${i + 1}\`  **${l.label}**  ${GLYPHS.dot}  ${l.count} plays  ${GLYPHS.dot}  \`${formatHours(l.totalMs)}\``)
                    .join('\n');
                await interaction.reply({ embeds: [infoEmbed(board, 'TOP LISTENERS')] });
                return;
            }

            const topTracks = stats.topTracks
                .map((tr, i) => `\`0${i + 1}\`  ${truncate(tr.label, 34)}  ${GLYPHS.dot}  \`${tr.count}×\``)
                .join('\n');
            const topArtists = stats.topArtists
                .map((a, i) => `\`0${i + 1}\`  ${truncate(a.label, 34)}  ${GLYPHS.dot}  \`${a.count}×\``)
                .join('\n');

            const title =
                scope === 'me'
                    ? 'MY LISTENING'
                    : scope === 'wrapped'
                      ? '30-DAY WRAPPED'
                      : 'SERVER ANALYTICS';

            const embed = infoEmbed(divider(), title).addFields(
                { name: 'Plays', value: `\`${stats.totalPlays}\``, inline: true },
                { name: 'Listening', value: `\`${formatHours(stats.totalMs)}\``, inline: true },
                { name: 'Unique', value: `\`${stats.uniqueTracks}\``, inline: true },
                { name: 'Top Tracks', value: topTracks || '*None*', inline: false },
                { name: 'Top Artists', value: topArtists || '*None*', inline: false }
            );

            await interaction.reply({ embeds: [embed] });
        },
    },
];
