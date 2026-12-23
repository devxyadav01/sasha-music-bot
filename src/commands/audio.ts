import { SlashCommandBuilder } from 'discord.js';
import { FILTER_LIST, getFilterPreset } from '../audio/Filters';
import type { SlashCommand } from '../types';
import { GLYPHS } from '../theme';
import { successEmbed, warnEmbed } from '../ui/Embeds';
import { requireDj, requireVoiceChannel } from '../utils/guards';

export const audioCommands: SlashCommand[] = [
    {
        category: 'Audio',
        data: new SlashCommandBuilder()
            .setName('filter')
            .setDescription('Apply a live DSP audio preset without restarting the track')
            .addStringOption((opt) =>
                opt
                    .setName('preset')
                    .setDescription('Audio filter preset')
                    .setRequired(true)
                    .addChoices(...FILTER_LIST.slice(0, 15).map((f) => ({ name: f.label, value: f.id })))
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
            const id = interaction.options.getString('preset', true);
            const preset = getFilterPreset(id);
            if (!preset) {
                await interaction.reply({ embeds: [warnEmbed('Unknown preset.')], ephemeral: true });
                return;
            }
            await player.setFilter(preset.id);
            await interaction.reply({
                embeds: [successEmbed(`${GLYPHS.filter}  Filter set to **${preset.label}** — *${preset.description}*`)],
            });
        },
    },
    {
        category: 'Audio',
        data: new SlashCommandBuilder()
            .setName('speed')
            .setDescription('Adjust playback speed (0.5x – 2.0x)')
            .addNumberOption((opt) =>
                opt.setName('value').setDescription('Speed multiplier').setRequired(true).setMinValue(0.5).setMaxValue(2.0)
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
            const val = interaction.options.getNumber('value', true);
            await player.setSpeedPitch(val, player.pitch);
            await interaction.reply({ embeds: [successEmbed(`Playback speed set to **${val.toFixed(2)}×**.`)] });
        },
    },
    {
        category: 'Audio',
        data: new SlashCommandBuilder()
            .setName('pitch')
            .setDescription('Adjust audio pitch (0.5x – 2.0x)')
            .addNumberOption((opt) =>
                opt.setName('value').setDescription('Pitch multiplier').setRequired(true).setMinValue(0.5).setMaxValue(2.0)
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
            const val = interaction.options.getNumber('value', true);
            await player.setSpeedPitch(player.speed, val);
            await interaction.reply({ embeds: [successEmbed(`Audio pitch set to **${val.toFixed(2)}×**.`)] });
        },
    },
    {
        category: 'Audio',
        data: new SlashCommandBuilder()
            .setName('eq')
            .setDescription('Apply custom 3-band EQ tilt (bass, mid, treble from -0.25 to +0.50)')
            .addNumberOption((opt) => opt.setName('bass').setDescription('Low-end gain').setRequired(true).setMinValue(-0.25).setMaxValue(0.5))
            .addNumberOption((opt) => opt.setName('mid').setDescription('Mid-range gain').setRequired(true).setMinValue(-0.25).setMaxValue(0.5))
            .addNumberOption((opt) => opt.setName('treble').setDescription('High-end gain').setRequired(true).setMinValue(-0.25).setMaxValue(0.5)),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            if (!(await requireDj(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player?.current) {
                await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
                return;
            }
            const bass = interaction.options.getNumber('bass', true);
            const mid = interaction.options.getNumber('mid', true);
            const treble = interaction.options.getNumber('treble', true);
            const bands = [
                bass, bass, bass * 0.9, bass * 0.65, bass * 0.35,
                mid * 0.7, mid, mid, mid, mid * 0.7,
                treble * 0.4, treble * 0.7, treble * 0.9, treble, treble,
            ];
            await player.setCustomEq(bands);
            await interaction.reply({
                embeds: [
                    successEmbed(
                        `${GLYPHS.filter}  Custom EQ applied  ${GLYPHS.dot}  bass \`${bass.toFixed(2)}\`  mid \`${mid.toFixed(2)}\`  treble \`${treble.toFixed(2)}\``
                    ),
                ],
            });
        },
    },
    {
        category: 'Audio',
        data: new SlashCommandBuilder().setName('clearfilters').setDescription('Reset all active audio filters, speed, and pitch'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireVoiceChannel(client, interaction))) return;
            const player = client.players.get(interaction.guild.id);
            if (!player) {
                await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
                return;
            }
            await player.setFilter('clear');
            await interaction.reply({ embeds: [successEmbed('All audio filters reset to pure output.')] });
        },
    },
    {
        category: 'Audio',
        data: new SlashCommandBuilder().setName('normalize').setDescription('Toggle loudness normalization across tracks'),
        async execute(client, interaction) {
            if (!interaction.guild) return;
            if (!(await requireDj(client, interaction))) return;
            const settings = client.db.getSettings(interaction.guild.id);
            const next = !settings.normalize;
            client.db.updateSettings(interaction.guild.id, { normalize: next });
            const player = client.players.get(interaction.guild.id);
            if (player) {
                player.normalize = next;
                await player.applyAudioState();
            }
            await interaction.reply({
                embeds: [successEmbed(`Loudness normalization is now **${next ? 'enabled' : 'disabled'}**.`)],
            });
        },
    },
];
