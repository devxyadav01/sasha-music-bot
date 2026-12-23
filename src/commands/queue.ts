import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ComponentType,
    SlashCommandBuilder,
} from 'discord.js';
import type { SashaClient } from '../client/SashaClient';
import { GLYPHS } from '../theme';
import type { SashaTrack, SlashCommand } from '../types';
import { infoEmbed, queuePageEmbed, successEmbed, warnEmbed } from '../ui/Embeds';
import { formatDuration, truncate } from '../utils/format';
import { makeRequester, requireDj, requireVoiceChannel } from '../utils/guards';

export const queueCommands: SlashCommand[] = [
    {
        category: 'Queue',
        data: new SlashCommandBuilder()
            .setName('queue')
            .setDescription('Browse the upcoming queue')
            .addIntegerOption((opt) => opt.setName('page').setDescription('Page number').setMinValue(1)),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const player = client.players.get(interaction.guild.id);
            if (!player || (!player.current && player.queue.length === 0)) {
                await interaction.reply({ embeds: [warnEmbed('The queue is currently empty.')], ephemeral: true });
                return;
            }

            let page = interaction.options.getInteger('page') ?? 1;
            const buildRow = (cur: number, total: number) =>
                new ActionRowBuilder<ButtonBuilder>().addComponents(
                    new ButtonBuilder()
                        .setCustomId('q:prev')
                        .setLabel(GLYPHS.prev)
                        .setStyle(ButtonStyle.Secondary)
                        .setDisabled(cur <= 1),
                    new ButtonBuilder()
                        .setCustomId('q:next')
                        .setLabel(GLYPHS.next)
                        .setStyle(ButtonStyle.Secondary)
                        .setDisabled(cur >= total)
                );

            const initial = queuePageEmbed(player, page);
            page = Math.min(page, initial.totalPages);
            const msg = await interaction.reply({
                embeds: [initial.embed],
                components: initial.totalPages > 1 ? [buildRow(page, initial.totalPages)] : [],
                fetchReply: true,
            });

            if (initial.totalPages <= 1) return;

            const collector = msg.createMessageComponentCollector({
                componentType: ComponentType.Button,
                time: 60_000,
            });
            collector.on('collect', async (btn) => {
                if (btn.user.id !== interaction.user.id) {
                    await btn.reply({ content: 'Run `/queue` to browse your own page.', ephemeral: true });
                    return;
                }
                if (btn.customId === 'q:prev') page = Math.max(1, page - 1);
                if (btn.customId === 'q:next') page++;
                const updated = queuePageEmbed(player, page);
                page = Math.min(page, updated.totalPages);
                await btn.update({
                    embeds: [updated.embed],
                    components: [buildRow(page, updated.totalPages)],
                });
            });
            collector.on('end', () => {
                msg.edit({ components: [] }).catch(() => undefined);
            });
        },
    },
    {
        category: 'Queue',
        data: new SlashCommandBuilder()
            .setName('move')
            .setDescription('Move a queued track to a new position')
            .addIntegerOption((opt) => opt.setName('from').setDescription('Current position').setRequired(true).setMinValue(1))
            .addIntegerOption((opt) => opt.setName('to').setDescription('Target position').setRequired(true).setMinValue(1)),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            if (!(await requireDj(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player || player.queue.length === 0) {
                await interaction.reply({ embeds: [warnEmbed('The queue is empty.')], ephemeral: true });
                return;
            }
            const from = interaction.options.getInteger('from', true);
            const to = interaction.options.getInteger('to', true);
            const moved = player.move(from - 1, to - 1);
            if (!moved) {
                await interaction.reply({ embeds: [warnEmbed('Invalid queue position.')], ephemeral: true });
                return;
            }
            await interaction.reply({
                embeds: [successEmbed(`Moved **${truncate(moved.title, 44)}** to position **#${Math.min(to, player.queue.length)}**.`)],
            });
        },
    },
    {
        category: 'Queue',
        data: new SlashCommandBuilder()
            .setName('swap')
            .setDescription('Swap two tracks in the queue')
            .addIntegerOption((opt) => opt.setName('first').setDescription('First position').setRequired(true).setMinValue(1))
            .addIntegerOption((opt) => opt.setName('second').setDescription('Second position').setRequired(true).setMinValue(1)),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            if (!(await requireDj(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            const a = interaction.options.getInteger('first', true);
            const b = interaction.options.getInteger('second', true);
            if (!player || !player.swap(a - 1, b - 1)) {
                await interaction.reply({ embeds: [warnEmbed('Invalid queue positions.')], ephemeral: true });
                return;
            }
            await interaction.reply({ embeds: [successEmbed(`Swapped track **#${a}** and **#${b}**.`)] });
        },
    },
    {
        category: 'Queue',
        data: new SlashCommandBuilder()
            .setName('remove')
            .setDescription('Remove a track from the queue by position')
            .addIntegerOption((opt) => opt.setName('position').setDescription('Queue position').setRequired(true).setMinValue(1)),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            if (!(await requireDj(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            const pos = interaction.options.getInteger('position', true);
            const removed = player?.remove(pos - 1);
            if (!removed) {
                await interaction.reply({ embeds: [warnEmbed(`No track found at position #${pos}.`)], ephemeral: true });
                return;
            }
            await interaction.reply({
                embeds: [successEmbed(`Removed **${truncate(removed.title, 48)}** from the queue.`)],
            });
        },
    },
    {
        category: 'Queue',
        data: new SlashCommandBuilder().setName('dedupe').setDescription('Remove duplicate tracks from the queue'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            if (!(await requireDj(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player) {
                await interaction.reply({ embeds: [warnEmbed('The queue is empty.')], ephemeral: true });
                return;
            }
            const count = player.removeDuplicates();
            await interaction.reply({
                embeds: [
                    successEmbed(
                        count > 0
                            ? `Removed **${count}** duplicate track${count === 1 ? '' : 's'}.`
                            : 'No duplicate tracks found in the queue.'
                    ),
                ],
            });
        },
    },
    {
        category: 'Queue',
        data: new SlashCommandBuilder().setName('shuffle').setDescription('Shuffle all upcoming tracks in the queue'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player || player.queue.length < 2) {
                await interaction.reply({ embeds: [warnEmbed('Add at least two tracks before shuffling.')], ephemeral: true });
                return;
            }
            const count = player.shuffle();
            await interaction.reply({ embeds: [successEmbed(`${GLYPHS.shuffle}  Shuffled **${count}** queued tracks.`)] });
        },
    },
    {
        category: 'Queue',
        data: new SlashCommandBuilder()
            .setName('skipto')
            .setDescription('Jump straight to a specific position in the queue')
            .addIntegerOption((opt) => opt.setName('position').setDescription('Target track position').setRequired(true).setMinValue(1)),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            if (!(await requireDj(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            const pos = interaction.options.getInteger('position', true);
            if (!player || pos > player.queue.length) {
                await interaction.reply({ embeds: [warnEmbed(`Queue only has ${player?.queue.length ?? 0} track(s).`)], ephemeral: true });
                return;
            }
            player.queue.splice(0, pos - 1);
            await player.skip();
            await interaction.reply({
                embeds: [successEmbed(`${GLYPHS.next}  Jumped to **${truncate(player.current?.title ?? 'track', 48)}**.`)],
            });
        },
    },
    {
        category: 'Queue',
        data: new SlashCommandBuilder().setName('clear').setDescription('Clear all upcoming tracks while keeping the current song'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            if (!(await requireDj(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player || player.queue.length === 0) {
                await interaction.reply({ embeds: [warnEmbed('The queue is already empty.')], ephemeral: true });
                return;
            }
            const count = player.queue.length;
            player.queue = [];
            player.emitDashboardUpdate(true);
            await interaction.reply({ embeds: [successEmbed(`Cleared **${count}** track${count === 1 ? '' : 's'} from the queue.`)] });
        },
    },
    {
        category: 'Queue',
        data: new SlashCommandBuilder().setName('history').setDescription('View recently played tracks in this session'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const player = client.players.get(interaction.guild.id);
            if (!player || player.history.length === 0) {
                await interaction.reply({ embeds: [warnEmbed('No tracks played in this session yet.')], ephemeral: true });
                return;
            }
            const lines = player.history
                .slice(0, 12)
                .map(
                    (tr, i) =>
                        `\`${String(i + 1).padStart(2, '0')}\`  ${truncate(tr.title, 38)}  ${GLYPHS.dot}  \`${(tr.isStream ? 'live' : formatDuration(tr.length)).padStart(5, ' ')}\``
                )
                .join('\n');
            await interaction.reply({ embeds: [infoEmbed(lines, 'RECENT HISTORY')], ephemeral: true });
        },
    },
    {
        category: 'Queue',
        data: new SlashCommandBuilder()
            .setName('fairqueue')
            .setDescription('Toggle round-robin interleaving so everyone gets equal turns'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireDj(client, interaction))) return;
            const settings = client.db.getSettings(interaction.guild.id);
            const next = !settings.fairQueue;
            client.db.updateSettings(interaction.guild.id, { fairQueue: next });
            const player = client.players.get(interaction.guild.id);
            if (player) {
                player.fairQueue = next;
                if (next) player.interleaveFairQueue();
                player.emitDashboardUpdate(true);
            }
            await interaction.reply({
                embeds: [successEmbed(`Fair round-robin queue is now **${next ? 'enabled' : 'disabled'}**.`)],
            });
        },
    },
    {
        category: 'Queue',
        data: new SlashCommandBuilder()
            .setName('savequeue')
            .setDescription('Snapshot the current queue so you can restore it later')
            .addStringOption((opt) => opt.setName('name').setDescription('Snapshot name').setRequired(true)),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const player = client.players.get(interaction.guild.id);
            if (!player || (!player.current && player.queue.length === 0)) {
                await interaction.reply({ embeds: [warnEmbed('There is nothing in the queue to save.')], ephemeral: true });
                return;
            }
            const name = interaction.options.getString('name', true).slice(0, 32);
            client.db.saveQueue(interaction.guild.id, name, player.current, player.queue, player.loop);
            const total = (player.current ? 1 : 0) + player.queue.length;
            await interaction.reply({
                embeds: [successEmbed(`Saved **${total}** tracks as snapshot \`${name}\`.`)],
            });
        },
    },
    {
        category: 'Queue',
        data: new SlashCommandBuilder()
            .setName('loadqueue')
            .setDescription('Restore a saved queue snapshot')
            .addStringOption((opt) => opt.setName('name').setDescription('Snapshot name (leave blank to list saved)').setRequired(false)),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            const name = interaction.options.getString('name');
            if (!name) {
                const list = client.db.listSavedQueues(interaction.guild.id);
                if (list.length === 0) {
                    await interaction.reply({ embeds: [warnEmbed('No saved queues in this server yet.')], ephemeral: true });
                    return;
                }
                const text = list
                    .map((s) => `${GLYPHS.bullet}  \`${s.name}\`  ${GLYPHS.dot}  ${s.trackCount} tracks`)
                    .join('\n');
                await interaction.reply({ embeds: [infoEmbed(text, 'SAVED QUEUES')], ephemeral: true });
                return;
            }

            const vc = await requireVoiceChannel(client, interaction, true);
            if (!vc) return;
            const snapshot = client.db.loadQueue(interaction.guild.id, name);
            if (!snapshot) {
                await interaction.reply({ embeds: [warnEmbed(`No snapshot named \`${name}\`.`)], ephemeral: true });
                return;
            }

            const player = await client.players.createOrGet(interaction.guild.id, vc.id, interaction.channelId);
            const requester = makeRequester(interaction.user);
            player.loop = snapshot.loop;
            for (const item of snapshot.tracks) {
                const tr: SashaTrack = { ...item, requester };
                const { startNow } = player.enqueue(tr);
                if (startNow) await player.playImmediate(tr);
            }
            await interaction.reply({
                embeds: [successEmbed(`Loaded **${snapshot.tracks.length}** tracks from \`${name}\`.`)],
            });
        },
    },
];
