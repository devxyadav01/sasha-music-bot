import { resolveQuery } from '../audio/Resolver';
import type { PrefixCommand } from '../types';
import { GLYPHS } from '../theme';
import { buildControllerComponents } from '../ui/Controls';
import { nowPlayingEmbed, queuePageEmbed, successEmbed, syncedLyricsEmbed, trackAddedEmbed, warnEmbed } from '../ui/Embeds';
import { truncate } from '../utils/format';
import { makeRequester } from '../utils/guards';

export const prefixCommands: PrefixCommand[] = [
    {
        name: 'play',
        aliases: ['p'],
        description: 'Play a song or URL',
        async execute(client, message, args) {
            if (!message.guild || !message.member) return;
            const query = args.join(' ').trim();
            if (!query) {
                await message.reply({ embeds: [warnEmbed('Usage: `play <song or link>`')] });
                return;
            }
            const vc = message.member.voice.channel;
            if (!vc) {
                await message.reply({ embeds: [warnEmbed('Join a voice channel first.')] });
                return;
            }
            const node = client.players.getBestNode();
            if (!node) {
                await message.reply({ embeds: [warnEmbed('No audio nodes are connected right now.')] });
                return;
            }
            const res = await resolveQuery(node, query, makeRequester(message.author));
            if (res.tracks.length === 0) {
                await message.reply({ embeds: [warnEmbed(`No matches found for **${truncate(query, 44)}**.`)] });
                return;
            }
            const player = await client.players.createOrGet(message.guild.id, vc.id, message.channel.id);
            const tr = res.tracks[0];
            const err = player.validateTrack(tr);
            if (err) {
                await message.reply({ embeds: [warnEmbed(err)] });
                return;
            }
            const { position, startNow } = player.enqueue(tr);
            if (startNow) await player.playImmediate(tr);
            await message.reply({ embeds: [trackAddedEmbed(tr, startNow ? 0 : position)] });
        },
    },
    {
        name: 'skip',
        aliases: ['s', 'next'],
        description: 'Skip the current track',
        async execute(client, message) {
            if (!message.guild) return;
            const player = client.players.get(message.guild.id);
            if (!player?.current) {
                await message.reply({ embeds: [warnEmbed('Nothing is currently playing.')] });
                return;
            }
            const skipped = await player.skip();
            await message.reply({ embeds: [successEmbed(`${GLYPHS.next}  Skipped **${truncate(skipped?.title ?? 'track', 44)}**.`)] });
        },
    },
    {
        name: 'pause',
        aliases: ['ps'],
        description: 'Pause playback',
        async execute(client, message) {
            if (!message.guild) return;
            const player = client.players.get(message.guild.id);
            if (!player?.current) return;
            await player.togglePause(true);
            await message.reply({ embeds: [successEmbed(`${GLYPHS.pause}  Playback paused.`)] });
        },
    },
    {
        name: 'resume',
        aliases: ['r'],
        description: 'Resume playback',
        async execute(client, message) {
            if (!message.guild) return;
            const player = client.players.get(message.guild.id);
            if (!player?.current) return;
            await player.togglePause(false);
            await message.reply({ embeds: [successEmbed(`${GLYPHS.play}  Playback resumed.`)] });
        },
    },
    {
        name: 'stop',
        aliases: ['st'],
        description: 'Stop playback and clear queue',
        async execute(client, message) {
            if (!message.guild) return;
            const player = client.players.get(message.guild.id);
            if (!player) return;
            await player.stopAndClear();
            await message.reply({ embeds: [successEmbed(`${GLYPHS.stop}  Playback stopped.`)] });
        },
    },
    {
        name: 'volume',
        aliases: ['vol', 'v'],
        description: 'Set volume (0-200)',
        async execute(client, message, args) {
            if (!message.guild) return;
            const player = client.players.get(message.guild.id);
            const val = Number.parseInt(args[0] ?? '', 10);
            if (Number.isNaN(val)) {
                const cur = player?.volume ?? client.db.getSettings(message.guild.id).volume;
                await message.reply({ embeds: [successEmbed(`${GLYPHS.sound}  Volume: **${cur}%**.`)] });
                return;
            }
            if (player) await player.setVolume(val);
            else client.db.updateSettings(message.guild.id, { volume: Math.max(0, Math.min(200, val)) });
            await message.reply({ embeds: [successEmbed(`${GLYPHS.sound}  Volume set to **${Math.max(0, Math.min(200, val))}%**.`)] });
        },
    },
    {
        name: 'nowplaying',
        aliases: ['np'],
        description: 'Show Now Playing card',
        async execute(client, message) {
            if (!message.guild) return;
            const player = client.players.get(message.guild.id);
            if (!player?.current) {
                await message.reply({ embeds: [warnEmbed('Nothing is currently playing.')] });
                return;
            }
            const liked = client.db.isLiked(message.author.id, player.current.identifier);
            await message.reply({
                embeds: [nowPlayingEmbed(player, liked)],
                components: buildControllerComponents(player, liked),
            });
        },
    },
    {
        name: 'queue',
        aliases: ['q'],
        description: 'Show queue',
        async execute(client, message, args) {
            if (!message.guild) return;
            const player = client.players.get(message.guild.id);
            if (!player) {
                await message.reply({ embeds: [warnEmbed('The queue is empty.')] });
                return;
            }
            const page = Math.max(1, Number.parseInt(args[0] ?? '1', 10) || 1);
            await message.reply({ embeds: [queuePageEmbed(player, page).embed] });
        },
    },
    {
        name: 'shuffle',
        aliases: ['sh', 'mix'],
        description: 'Shuffle queue',
        async execute(client, message) {
            if (!message.guild) return;
            const player = client.players.get(message.guild.id);
            if (!player || player.queue.length < 2) return;
            const count = player.shuffle();
            await message.reply({ embeds: [successEmbed(`${GLYPHS.shuffle}  Shuffled **${count}** tracks.`)] });
        },
    },
    {
        name: 'loop',
        aliases: ['lp'],
        description: 'Cycle loop mode',
        async execute(client, message) {
            if (!message.guild) return;
            const player = client.players.get(message.guild.id);
            if (!player) return;
            const mode = player.cycleLoop();
            await message.reply({ embeds: [successEmbed(`Loop mode: **${mode}**.`)] });
        },
    },
    {
        name: 'lyrics',
        aliases: ['ly'],
        description: 'Show lyrics for current track',
        async execute(client, message, args) {
            if (!message.guild) return;
            const player = client.players.get(message.guild.id);
            const query = args.join(' ').trim() || player?.current?.title;
            if (!query) return;
            const res = await client.lyrics.fetch(query, args.length ? undefined : player?.current?.author);
            if (!res) {
                await message.reply({ embeds: [warnEmbed('No lyrics found.')] });
                return;
            }
            await message.reply({ embeds: [syncedLyricsEmbed(res, args.length ? 0 : player?.getPosition() ?? 0)] });
        },
    },
];
