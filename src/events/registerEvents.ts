import { ActivityType, Events, type Interaction, type MessageComponentInteraction } from 'discord.js';
import { getFilterPreset } from '../audio/Filters';
import type { SashaClient } from '../client/SashaClient';
import { handleMessageContextCommand, playMessageContextCommand } from '../commands/contextMenu';
import { config } from '../config';
import { GLYPHS } from '../theme';
import { CONTROLLER_IDS, buildControllerComponents } from '../ui/Controls';
import { errorEmbed, infoEmbed, nowPlayingEmbed, queuePageEmbed, successEmbed, syncedLyricsEmbed, warnEmbed } from '../ui/Embeds';
import { logger } from '../utils/Logger';
import { isDjOrAdmin, requireVoiceChannel } from '../utils/guards';

async function handleControllerComponent(
    client: SashaClient,
    interaction: MessageComponentInteraction
): Promise<void> {
    if (!interaction.guild) return;
    const player = client.players.get(interaction.guild.id);
    if (!player) {
        await interaction.reply({ embeds: [warnEmbed('No active player in this server.')], ephemeral: true });
        return;
    }

    const id = interaction.customId;

    // Non-destructive views don't require voice channel
    if (id === CONTROLLER_IDS.queue) {
        await interaction.reply({ embeds: [queuePageEmbed(player, 1).embed], ephemeral: true });
        return;
    }

    if (id === CONTROLLER_IDS.lyrics) {
        if (!player.current) {
            await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
            return;
        }
        await interaction.deferReply({ ephemeral: true });
        const result = await client.lyrics.fetch(player.current.title, player.current.author);
        if (!result) {
            await interaction.editReply({ embeds: [warnEmbed('No lyrics found for this track.')] });
            return;
        }
        await interaction.editReply({ embeds: [syncedLyricsEmbed(result, player.getPosition())] });
        return;
    }

    if (id === CONTROLLER_IDS.like) {
        if (!player.current) {
            await interaction.reply({ embeds: [warnEmbed('Nothing is currently playing.')], ephemeral: true });
            return;
        }
        const saved = client.db.toggleLike(interaction.user.id, player.current);
        await interaction.reply({
            embeds: [
                saved
                    ? successEmbed(`Saved **${player.current.title.slice(0, 48)}** to your Liked Songs.`, 'SAVED')
                    : infoEmbed(`Removed **${player.current.title.slice(0, 48)}** from your Liked Songs.`, 'REMOVED'),
            ],
            ephemeral: true,
        });
        await player.sendOrUpdateController(false).catch(() => undefined);
        return;
    }

    // All playback-mutating controls require being in the same voice channel
    if (!(await requireVoiceChannel(client, interaction, true))) return;
    const member = interaction.member as import('discord.js').GuildMember;

    if (id === CONTROLLER_IDS.filterSelect && interaction.isStringSelectMenu()) {
        if (!isDjOrAdmin(client, member)) {
            await interaction.reply({ embeds: [warnEmbed('DJ role required to change audio presets.')], ephemeral: true });
            return;
        }
        const presetId = interaction.values[0];
        const preset = getFilterPreset(presetId);
        if (preset) {
            await player.setFilter(preset.id);
        }
        await interaction.update({
            embeds: [nowPlayingEmbed(player, player.current ? client.db.isLiked(interaction.user.id, player.current.identifier) : false)],
            components: buildControllerComponents(player),
        });
        return;
    }

    if (id === CONTROLLER_IDS.actionSelect && interaction.isStringSelectMenu()) {
        const action = interaction.values[0];
        if (action === 'queue') {
            await interaction.reply({ embeds: [queuePageEmbed(player, 1).embed], ephemeral: true });
            return;
        }
        if (action === 'autoplay') {
            player.autoplay = !player.autoplay;
            client.db.updateSettings(interaction.guild.id, { autoplay: player.autoplay });
            player.emitDashboardUpdate(true);
            await interaction.update({ embeds: [nowPlayingEmbed(player)], components: buildControllerComponents(player) });
            return;
        }
        if (action === 'fairQueue') {
            player.fairQueue = !player.fairQueue;
            client.db.updateSettings(interaction.guild.id, { fairQueue: player.fairQueue });
            if (player.fairQueue) player.interleaveFairQueue();
            player.emitDashboardUpdate(true);
            await interaction.update({ embeds: [nowPlayingEmbed(player)], components: buildControllerComponents(player) });
            return;
        }
        if (action === 'replay') {
            await player.seek(0);
            await interaction.reply({ embeds: [successEmbed('Restarted from `0:00`.', 'REPLAY')], ephemeral: true });
            return;
        }
        if (action === 'dedupe') {
            const removed = player.removeDuplicates();
            await interaction.reply({
                embeds: [successEmbed(removed > 0 ? `Removed **${removed}** duplicate track${removed === 1 ? '' : 's'}.` : 'No duplicates found.')],
                ephemeral: true,
            });
            return;
        }
        if (action === 'clear') {
            if (!isDjOrAdmin(client, member)) {
                await interaction.reply({ embeds: [warnEmbed('DJ role required to clear the queue.')], ephemeral: true });
                return;
            }
            const count = player.queue.length;
            player.queue = [];
            player.emitDashboardUpdate(true);
            await interaction.update({ embeds: [nowPlayingEmbed(player)], components: buildControllerComponents(player) });
            await interaction.followUp({ embeds: [successEmbed(`Cleared **${count}** upcoming track${count === 1 ? '' : 's'}.`)], ephemeral: true });
            return;
        }
        if (action === 'pure') {
            if (!isDjOrAdmin(client, member)) {
                await interaction.reply({ embeds: [warnEmbed('DJ role required to reset audio filters.')], ephemeral: true });
                return;
            }
            await player.setFilter('clear');
            client.db.updateSettings(interaction.guild.id, { normalize: false });
            await interaction.update({ embeds: [nowPlayingEmbed(player)], components: buildControllerComponents(player) });
            return;
        }
    }

    if (id === CONTROLLER_IDS.toggle) {
        if (!isDjOrAdmin(client, member)) {
            await interaction.reply({ embeds: [warnEmbed('DJ role required to pause or resume.')], ephemeral: true });
            return;
        }
        await player.togglePause();
        await interaction.deferUpdate();
        return;
    }

    if (id === CONTROLLER_IDS.next) {
        const isReq = player.current?.requester.id === interaction.user.id;
        if (!isDjOrAdmin(client, member) && !isReq) {
            const vote = player.registerSkipVote(interaction.user.id);
            if (!vote.passed) {
                await interaction.reply({
                    embeds: [warnEmbed(`Skip vote: **${vote.votes}/${vote.required}** listeners.`)],
                    ephemeral: true,
                });
                return;
            }
        }
        await player.skip();
        await interaction.deferUpdate();
        return;
    }

    if (id === CONTROLLER_IDS.prev) {
        if (!isDjOrAdmin(client, member)) {
            await interaction.reply({ embeds: [warnEmbed('DJ role required to go back.')], ephemeral: true });
            return;
        }
        await player.previous();
        await interaction.deferUpdate();
        return;
    }

    if (id === CONTROLLER_IDS.loop) {
        player.cycleLoop();
        await interaction.update({
            embeds: [nowPlayingEmbed(player)],
            components: buildControllerComponents(player),
        });
        return;
    }

    if (id === CONTROLLER_IDS.shuffle) {
        player.shuffle();
        await interaction.update({
            embeds: [nowPlayingEmbed(player)],
            components: buildControllerComponents(player),
        });
        return;
    }

    if (id === CONTROLLER_IDS.autoplay) {
        player.autoplay = !player.autoplay;
        client.db.updateSettings(interaction.guild.id, { autoplay: player.autoplay });
        player.emitDashboardUpdate(true);
        await interaction.update({
            embeds: [nowPlayingEmbed(player)],
            components: buildControllerComponents(player),
        });
        return;
    }

    if (id === CONTROLLER_IDS.volDown) {
        await player.setVolume(player.volume - 10);
        await interaction.update({
            embeds: [nowPlayingEmbed(player)],
            components: buildControllerComponents(player),
        });
        return;
    }

    if (id === CONTROLLER_IDS.volUp) {
        await player.setVolume(player.volume + 10);
        await interaction.update({
            embeds: [nowPlayingEmbed(player)],
            components: buildControllerComponents(player),
        });
        return;
    }

    if (id === CONTROLLER_IDS.stop) {
        if (!isDjOrAdmin(client, member)) {
            const vote = player.registerStopVote(interaction.user.id);
            if (!vote.passed) {
                await interaction.reply({
                    embeds: [warnEmbed(`Stop vote: **${vote.votes}/${vote.required}** listeners.`)],
                    ephemeral: true,
                });
                return;
            }
        }
        await player.stopAndClear();
        await interaction.deferUpdate();
    }
}

export function registerEvents(client: SashaClient): void {
    client.once(Events.ClientReady, async (readyClient) => {
        logger.ok('discord', `Logged in as ${readyClient.user.tag} (${readyClient.guilds.cache.size} guilds)`);
        readyClient.user.setPresence({
            status: 'online',
            activities: [{ name: config.botStatus, type: ActivityType.Listening }],
        });
        await client.players.restoreTwentyFourSeven().catch(() => undefined);
    });

    client.on(Events.InteractionCreate, async (interaction: Interaction) => {
        try {
            if (interaction.isAutocomplete()) {
                const cmd = client.slashCommands.get(interaction.commandName);
                if (cmd?.autocomplete) await cmd.autocomplete(client, interaction);
                return;
            }

            if (interaction.isMessageContextMenuCommand() && interaction.commandName === playMessageContextCommand.name) {
                await handleMessageContextCommand(client, interaction);
                return;
            }

            if (interaction.isChatInputCommand()) {
                const cmd = client.slashCommands.get(interaction.commandName);
                if (!cmd) return;

                if (cmd.cooldownMs) {
                    const left = client.cooldowns.check(`${interaction.user.id}:${cmd.data.name}`, cmd.cooldownMs);
                    if (left > 0) {
                        await interaction.reply({
                            embeds: [warnEmbed(`Slow down a moment — try again in **${(left / 1000).toFixed(1)}s**.`)],
                            ephemeral: true,
                        });
                        return;
                    }
                }

                await cmd.execute(client, interaction);
                return;
            }

            if (
                (interaction.isButton() || interaction.isStringSelectMenu()) &&
                Object.values(CONTROLLER_IDS).includes(interaction.customId as never)
            ) {
                await handleControllerComponent(client, interaction);
            }
        } catch (err) {
            logger.error('interaction', 'Command or component handler threw an error', err);
            if (interaction.isRepliable()) {
                const msg = err instanceof Error ? err.message : 'Something unexpected happened.';
                const payload = { embeds: [errorEmbed(msg)], ephemeral: true };
                if (interaction.deferred || interaction.replied) {
                    await interaction.followUp(payload).catch(() => undefined);
                } else {
                    await interaction.reply(payload).catch(() => undefined);
                }
            }
        }
    });

    client.on(Events.MessageCreate, async (message) => {
        if (!message.guild || message.author.bot) return;

        // 1. Dedicated song-request channel takes priority
        const handledByRequestChannel = await client.requestChannel.handleMessage(message);
        if (handledByRequestChannel) return;

        // 2. Optional prefix command support
        const settings = client.db.getSettings(message.guild.id);
        const prefix = settings.prefix;
        if (!prefix || !message.content.startsWith(prefix)) return;

        const raw = message.content.slice(prefix.length).trim();
        if (!raw) return;
        const [cmdName, ...args] = raw.split(/\s+/);
        const key = cmdName.toLowerCase();
        const command =
            client.prefixCommands.get(key) ??
            client.prefixCommands.find((c) => c.aliases.includes(key));
        if (!command) return;

        try {
            await command.execute(client, message, args);
        } catch (err) {
            logger.error('prefix', `Command "${key}" failed`, err);
            await message.reply({ embeds: [errorEmbed('Could not execute that command.')] }).catch(() => undefined);
        }
    });

    client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
        const guildId = oldState.guild.id;
        const player = client.players.get(guildId);
        if (!player) return;

        // Bot itself moved or disconnected
        if (oldState.id === client.user?.id) {
            if (!newState.channelId) {
                // Confirm after 1.5s so transient drags/region switches don't kill the panel or queue.
                setTimeout(async () => {
                    const liveVc = oldState.guild.members.me?.voice.channelId ?? null;
                    if (liveVc) {
                        if (liveVc !== player.voiceChannelId) {
                            await player.handleMovedVoiceChannel(liveVc).catch(() => undefined);
                        }
                        return;
                    }
                    await player.destroy(true, { keepPanel: true }).catch(() => undefined);
                }, 1500);
                return;
            }
            if (oldState.channelId !== newState.channelId) {
                await player.handleMovedVoiceChannel(newState.channelId).catch(() => undefined);
            }
            return;
        }

        // Listener joined or left — check if voice channel is empty
        const listeners = player.getListenerCount();
        if (listeners === 0) {
            player.handleEmptyVoiceChannel();
        } else {
            player.clearIdleTimer();
        }
        player.emitDashboardUpdate(true);
    });
}
