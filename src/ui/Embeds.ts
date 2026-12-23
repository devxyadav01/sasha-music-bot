import { EmbedBuilder } from 'discord.js';
import { BRAND, COLORS, GLYPHS, LINE, header, progressBar } from '../theme';
import type { GuildPlayer } from '../audio/GuildPlayer';
import type { LyricsResult, SashaTrack } from '../types';
import { formatDuration, sourceLabel, truncate } from '../utils/format';

export function baseEmbed(color: number = COLORS.primary): EmbedBuilder {
    return new EmbedBuilder().setColor(color).setFooter({ text: BRAND.footer });
}

export function successEmbed(message: string, title = 'DONE'): EmbedBuilder {
    return baseEmbed(COLORS.sage)
        .setAuthor({ name: header(title) })
        .setDescription(message.trim());
}

export function infoEmbed(message: string, title = 'INFO'): EmbedBuilder {
    return baseEmbed(COLORS.mist)
        .setAuthor({ name: header(title) })
        .setDescription(message.trim());
}

export function warnEmbed(message: string, title = 'NOTICE'): EmbedBuilder {
    return baseEmbed(COLORS.champagne)
        .setAuthor({ name: header(title) })
        .setDescription(message.trim());
}

export function errorEmbed(message: string, title = 'ERROR'): EmbedBuilder {
    return baseEmbed(COLORS.rose)
        .setAuthor({ name: header(title) })
        .setDescription(message.trim());
}

export function trackAddedEmbed(track: SashaTrack, position: number, playNext = false): EmbedBuilder {
    const link = track.uri
        ? `**[${truncate(track.title, 54)}](${track.uri})**`
        : `**${truncate(track.title, 54)}**`;

    const badge = playNext ? 'QUEUED NEXT' : position === 0 ? 'NOW PLAYING' : 'ADDED TO QUEUE';
    const dur = track.isStream ? 'live' : formatDuration(track.length);

    const embed = baseEmbed(position === 0 ? COLORS.primary : COLORS.mist)
        .setAuthor({ name: header(badge, sourceLabel(track.sourceName)) })
        .setDescription(`${link}\n*${truncate(track.author, 48)}*\n${LINE}`)
        .addFields(
            { name: 'Position', value: position === 0 ? '`Now`' : `\`#${String(position).padStart(2, '0')}\``, inline: true },
            { name: 'Duration', value: `\`${dur}\``, inline: true },
            { name: 'Requested by', value: `\`${truncate(track.requester.tag, 16)}\``, inline: true }
        );

    if (track.artworkUrl) embed.setThumbnail(track.artworkUrl);
    return embed;
}

export function playlistAddedEmbed(
    name: string,
    count: number,
    requesterTag: string,
    firstTrack?: SashaTrack
): EmbedBuilder {
    const embed = baseEmbed(COLORS.sage)
        .setAuthor({ name: header('PLAYLIST QUEUED') })
        .setDescription(`**${truncate(name, 56)}**\n${LINE}`)
        .addFields(
            { name: 'Tracks', value: `\`${count}\``, inline: true },
            { name: 'Source', value: `\`${firstTrack ? sourceLabel(firstTrack.sourceName) : 'Library'}\``, inline: true },
            { name: 'Requested by', value: `\`${truncate(requesterTag, 16)}\``, inline: true }
        );

    if (firstTrack?.artworkUrl) embed.setThumbnail(firstTrack.artworkUrl);
    return embed;
}

export function nowPlayingEmbed(player?: GuildPlayer | null, liked = false): EmbedBuilder {
    const track = player?.current;
    if (!player || !track) {
        return baseEmbed(COLORS.obsidian)
            .setAuthor({ name: header(BRAND.name, 'IDLE') })
            .setDescription(
                `No track is currently playing.\n${LINE}\nUse \`/play\` or send a song title here to begin.`
            );
    }

    const pos = player.getPosition();
    const statusLabel = player.paused ? 'PAUSED' : 'NOW PLAYING';
    const loopLabel =
        player.loop === 'track' ? 'Track' : player.loop === 'queue' ? 'Queue' : 'Off';
    const filterLabel =
        player.activeFilter === 'clear'
            ? player.normalize
                ? 'Warm'
                : 'Pure'
            : player.activeFilter.charAt(0).toUpperCase() + player.activeFilter.slice(1);

    const titleLine = track.uri
        ? `**[${truncate(track.title, 54)}](${track.uri})**`
        : `**${truncate(track.title, 54)}**`;

    const bar = progressBar(pos, track.length, 18);
    const timeLine = track.isStream
        ? `\`LIVE\`  ${bar}  \`STREAM\``
        : `\`${formatDuration(pos)}\`  ${bar}  \`${formatDuration(track.length)}\``;

    const upNext = player.queue[0];

    const flags: string[] = [];
    if (player.autoplay) flags.push('Autoplay');
    if (player.fairQueue) flags.push('Fair Queue');
    if (liked) flags.push('Saved');

    const footerParts: string[] = [BRAND.footer];
    if (flags.length > 0) footerParts.push(flags.join('  ·  '));

    const embed = baseEmbed(player.paused ? COLORS.champagne : COLORS.primary)
        .setAuthor({ name: header(statusLabel, sourceLabel(track.sourceName)) })
        .setDescription(
            `${titleLine}\n` +
                `*${truncate(track.author, 48)}*\n\n` +
                `${timeLine}\n` +
                `${LINE}`
        )
        .addFields(
            { name: 'Volume', value: `\`${player.volume}%\``, inline: true },
            { name: 'Loop', value: `\`${loopLabel}\``, inline: true },
            { name: 'Queue', value: `\`${String(player.queue.length).padStart(2, '0')} track${player.queue.length === 1 ? '' : 's'}\``, inline: true },
            { name: 'Audio', value: `\`${filterLabel}\``, inline: true },
            { name: 'Node', value: `\`${truncate(player.nodeName ?? 'Auto', 14)}\``, inline: true },
            { name: 'Requested by', value: `\`${truncate(track.requester.tag, 14)}\``, inline: true }
        )
        .setFooter({ text: footerParts.join('  |  ') });

    if (upNext) {
        const nextDur = upNext.isStream ? 'live' : formatDuration(upNext.length);
        embed.addFields({
            name: 'Up Next',
            value: `${truncate(upNext.title, 44)}  ${GLYPHS.dot}  \`${nextDur}\``,
            inline: false,
        });
    }

    if (track.artworkUrl) {
        embed.setThumbnail(track.artworkUrl);
    }
    return embed;
}

export function requestChannelBannerEmbed(): EmbedBuilder {
    return baseEmbed(COLORS.obsidian)
        .setAuthor({ name: header(BRAND.name, 'SONG REQUESTS') })
        .setDescription(
            `Send a **song title**, **artist**, or **URL** in this channel to queue it instantly.\n` +
                `${LINE}\n` +
                `${GLYPHS.bullet}  Supports YouTube Music, YouTube, Spotify, SoundCloud, and live streams.\n` +
                `${GLYPHS.bullet}  Messages are queued automatically and cleared to keep this channel clean.`
        );
}

export function queuePageEmbed(
    player: GuildPlayer,
    page: number,
    pageSize = 10
): { embed: EmbedBuilder; totalPages: number } {
    const total = player.queue.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.max(1, Math.min(page, totalPages));
    const start = (safePage - 1) * pageSize;
    const slice = player.queue.slice(start, start + pageSize);

    const totalMs =
        (player.current && !player.current.isStream
            ? Math.max(0, player.current.length - player.getPosition())
            : 0) + player.queue.reduce((sum, tr) => sum + (tr.isStream ? 0 : tr.length), 0);

    const nowLine = player.current
        ? `**Now Playing** — ${truncate(player.current.title, 42)}  \`${player.current.isStream ? 'live' : formatDuration(player.current.length)}\`\n` +
          `*${truncate(player.current.author, 36)}*  ${GLYPHS.dot}  ${truncate(player.current.requester.tag, 16)}`
        : '*No track is currently playing.*';

    const list =
        slice.length > 0
            ? slice
                  .map((tr, idx) => {
                      const num = String(start + idx + 1).padStart(2, '0');
                      const dur = (tr.isStream ? 'live' : formatDuration(tr.length)).padStart(5, ' ');
                      return `\`${num}\`  ${truncate(tr.title, 38)}  ${GLYPHS.dot}  \`${dur}\``;
                  })
                  .join('\n')
            : '*Queue is empty. Use `/play` to add tracks.*';

    const embed = baseEmbed(COLORS.mist)
        .setAuthor({ name: header('QUEUE', `${total} TRACK${total === 1 ? '' : 'S'}`) })
        .setDescription(`${nowLine}\n${LINE}\n${list}`)
        .addFields(
            { name: 'Page', value: `\`${safePage} / ${totalPages}\``, inline: true },
            { name: 'Remaining', value: `\`${formatDuration(totalMs)}\``, inline: true },
            { name: 'Loop', value: `\`${player.loop.charAt(0).toUpperCase() + player.loop.slice(1)}\``, inline: true }
        );

    if (player.current?.artworkUrl) embed.setThumbnail(player.current.artworkUrl);
    return { embed, totalPages };
}

export function syncedLyricsEmbed(lyrics: LyricsResult, positionMs: number): EmbedBuilder {
    if (!lyrics.synced || lyrics.lines.length === 0) {
        return baseEmbed(COLORS.mist)
            .setAuthor({ name: header('LYRICS', truncate(lyrics.trackName, 30)) })
            .setDescription(`*${truncate(lyrics.artistName, 44)}*\n${LINE}\n${truncate(lyrics.plain, 3200)}`)
            .setFooter({ text: `${BRAND.footer}  |  Plain lyrics via LRCLIB` });
    }

    let activeIdx = 0;
    for (let i = 0; i < lyrics.lines.length; i++) {
        if (lyrics.lines[i].timeMs <= positionMs) activeIdx = i;
        else break;
    }

    const from = Math.max(0, activeIdx - 3);
    const to = Math.min(lyrics.lines.length, activeIdx + 6);
    const rendered = lyrics.lines
        .slice(from, to)
        .map((line, offset) => {
            const idx = from + offset;
            const text = line.text || '·  ·  ·';
            if (idx === activeIdx) return `**${text}**`;
            return `*${text}*`;
        })
        .join('\n');

    return baseEmbed(COLORS.primary)
        .setAuthor({ name: header('SYNCED LYRICS', truncate(lyrics.trackName, 28)) })
        .setDescription(`*${truncate(lyrics.artistName, 44)}*\n${LINE}\n${rendered}\n${LINE}`)
        .setFooter({
            text: `${BRAND.footer}  |  ${formatDuration(positionMs)}  ·  LRCLIB`,
        });
}
