import { EmbedBuilder } from 'discord.js';
import { BRAND, COLORS, GLYPHS, divider, progressBar } from '../theme';
import type { GuildPlayer } from '../audio/GuildPlayer';
import type { LyricsResult, SashaTrack } from '../types';
import { formatDuration, sourceLabel, truncate } from '../utils/format';

export function baseEmbed(color: number = COLORS.primary): EmbedBuilder {
    return new EmbedBuilder().setColor(color).setFooter({ text: BRAND.footer });
}

export function successEmbed(message: string, title?: string): EmbedBuilder {
    const embed = baseEmbed(COLORS.sage).setDescription(`${GLYPHS.ok}  ${message}`);
    if (title) embed.setAuthor({ name: `${GLYPHS.brand} ${title}` });
    return embed;
}

export function infoEmbed(message: string, title?: string): EmbedBuilder {
    const embed = baseEmbed(COLORS.mist).setDescription(message);
    if (title) embed.setAuthor({ name: `${GLYPHS.brand} ${title}` });
    return embed;
}

export function warnEmbed(message: string, title?: string): EmbedBuilder {
    const embed = baseEmbed(COLORS.champagne).setDescription(`${GLYPHS.warn}  ${message}`);
    if (title) embed.setAuthor({ name: `${GLYPHS.brand} ${title}` });
    return embed;
}

export function errorEmbed(message: string, title?: string): EmbedBuilder {
    const embed = baseEmbed(COLORS.rose).setDescription(`${GLYPHS.err}  ${message}`);
    if (title) embed.setAuthor({ name: `${GLYPHS.brand} ${title}` });
    return embed;
}

export function trackAddedEmbed(track: SashaTrack, position: number, playNext = false): EmbedBuilder {
    const link = track.uri ? `[${truncate(track.title, 60)}](${track.uri})` : truncate(track.title, 60);
    const label = playNext ? 'QUEUED NEXT' : position === 0 ? 'PLAYING NOW' : `QUEUED  ${GLYPHS.dot}  #${position}`;
    const embed = baseEmbed(COLORS.primary)
        .setAuthor({ name: `${GLYPHS.brand} ${label}` })
        .setDescription(
            `**${link}**\n` +
                `${GLYPHS.branch}  ${truncate(track.author, 42)}  ${GLYPHS.dot}  ` +
                `${track.isStream ? 'live' : formatDuration(track.length)}  ${GLYPHS.dot}  ` +
                `${sourceLabel(track.sourceName)}`
        )
        .setFooter({ text: `${BRAND.name}  ${GLYPHS.dot}  requested by ${track.requester.tag}` });

    if (track.artworkUrl) embed.setThumbnail(track.artworkUrl);
    return embed;
}

export function playlistAddedEmbed(name: string, count: number, requesterTag: string, firstTrack?: SashaTrack): EmbedBuilder {
    const embed = baseEmbed(COLORS.sage)
        .setAuthor({ name: `${GLYPHS.brand} PLAYLIST QUEUED` })
        .setDescription(
            `**${truncate(name, 60)}**\n` +
                `${GLYPHS.branch}  ${count} track${count === 1 ? '' : 's'} added to the queue`
        )
        .setFooter({ text: `${BRAND.name}  ${GLYPHS.dot}  requested by ${requesterTag}` });

    if (firstTrack?.artworkUrl) embed.setThumbnail(firstTrack.artworkUrl);
    return embed;
}

export function nowPlayingEmbed(player?: GuildPlayer | null, liked = false): EmbedBuilder {
    const track = player?.current;
    if (!player || !track) {
        return baseEmbed(COLORS.obsidian)
            .setAuthor({ name: `${GLYPHS.brand} ${BRAND.name}  ${GLYPHS.dot}  IDLE` })
            .setDescription(
                `${GLYPHS.idle}  Nothing is playing right now.\n` +
                    `Use \`/play\` or drop a song title here to start listening.`
            );
    }

    const pos = player.getPosition();
    const statusLabel = player.paused ? 'PAUSED' : 'NOW PLAYING';
    const loopLabel =
        player.loop === 'track'
            ? `${GLYPHS.loopTrack} track`
            : player.loop === 'queue'
              ? `${GLYPHS.loopQueue} queue`
              : 'off';

    const titleLine = track.uri
        ? `**[${truncate(track.title, 58)}](${track.uri})**`
        : `**${truncate(track.title, 58)}**`;

    const bar = progressBar(pos, track.length, 16);
    const timeLine = track.isStream
        ? `\`${bar}\``
        : `\`${formatDuration(pos)}\`  ${bar}  \`${formatDuration(track.length)}\``;

    const metaParts = [
        `${GLYPHS.sound} ${player.volume}%`,
        `loop ${loopLabel}`,
        player.autoplay ? `${GLYPHS.autoplay} autoplay` : null,
        player.fairQueue ? `${GLYPHS.shuffle} fair` : null,
        player.activeFilter !== 'clear' ? `${GLYPHS.filter} ${player.activeFilter}` : null,
        liked ? `${GLYPHS.heart} saved` : null,
    ].filter(Boolean);

    const upNext = player.queue[0];
    const nextLine = upNext
        ? `\n\n${GLYPHS.dash} *up next*  ${GLYPHS.dot}  ${truncate(upNext.title, 44)} \`${upNext.isStream ? 'live' : formatDuration(upNext.length)}\``
        : '';

    const embed = baseEmbed(player.paused ? COLORS.champagne : COLORS.primary)
        .setAuthor({
            name: `${GLYPHS.brand} ${statusLabel}  ${GLYPHS.dot}  ${sourceLabel(track.sourceName)}`,
        })
        .setDescription(
            `${titleLine}\n` +
                `*${truncate(track.author, 50)}*\n\n` +
                `${timeLine}\n` +
                `${divider(24)}\n` +
                `${metaParts.join(`  ${GLYPHS.dot}  `)}` +
                nextLine
        )
        .setFooter({
            text: `${BRAND.name}  ${GLYPHS.dot}  ${track.requester.tag}  ${GLYPHS.dot}  ${player.queue.length} in queue`,
        });

    if (track.artworkUrl) {
        embed.setThumbnail(track.artworkUrl);
    }
    return embed;
}

export function requestChannelBannerEmbed(): EmbedBuilder {
    return baseEmbed(COLORS.obsidian)
        .setAuthor({ name: `${GLYPHS.brand} ${BRAND.name}  ${GLYPHS.dot}  SONG REQUESTS` })
        .setDescription(
            `Drop a **song name**, **artist**, or **link** directly in this channel.\n` +
                `${GLYPHS.branch}  Supports YouTube, Spotify, Apple Music, SoundCloud & streams.\n` +
                `${GLYPHS.branch}  Use the controls below to pause, skip, loop, filter, or view lyrics.`
        );
}

export function queuePageEmbed(player: GuildPlayer, page: number, pageSize = 10): { embed: EmbedBuilder; totalPages: number } {
    const total = player.queue.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.max(1, Math.min(page, totalPages));
    const start = (safePage - 1) * pageSize;
    const slice = player.queue.slice(start, start + pageSize);

    const totalMs =
        (player.current && !player.current.isStream ? Math.max(0, player.current.length - player.getPosition()) : 0) +
        player.queue.reduce((sum, tr) => sum + (tr.isStream ? 0 : tr.length), 0);

    const nowLine = player.current
        ? `${GLYPHS.play}  **${truncate(player.current.title, 48)}** \`${player.current.isStream ? 'live' : formatDuration(player.current.length)}\`\n` +
          `${GLYPHS.branch}  ${truncate(player.current.author, 36)} ${GLYPHS.dot} ${player.current.requester.tag}\n\n`
        : `${GLYPHS.idle}  *Nothing playing right now*\n\n`;

    const list =
        slice.length > 0
            ? slice
                  .map((tr, idx) => {
                      const num = String(start + idx + 1).padStart(2, '0');
                      const dur = tr.isStream ? 'live' : formatDuration(tr.length);
                      return `\`${num}\`  ${truncate(tr.title, 44)}  ${GLYPHS.dot}  \`${dur}\`\n     *${truncate(tr.author, 30)}* ${GLYPHS.dot} ${tr.requester.tag}`;
                  })
                  .join('\n')
            : `*${GLYPHS.idle}  Queue is empty — add tracks with \`/play\`.*`;

    const embed = baseEmbed(COLORS.mist)
        .setAuthor({ name: `${GLYPHS.brand} QUEUE  ${GLYPHS.dot}  ${total} track${total === 1 ? '' : 's'}` })
        .setDescription(`${nowLine}${divider(26)}\n${list}`)
        .setFooter({
            text: `page ${safePage}/${totalPages}  ${GLYPHS.dot}  ${formatDuration(totalMs)} remaining  ${GLYPHS.dot}  loop ${player.loop}`,
        });

    if (player.current?.artworkUrl) embed.setThumbnail(player.current.artworkUrl);
    return { embed, totalPages };
}

export function syncedLyricsEmbed(lyrics: LyricsResult, positionMs: number): EmbedBuilder {
    if (!lyrics.synced || lyrics.lines.length === 0) {
        const preview = truncate(lyrics.plain, 3400);
        return baseEmbed(COLORS.mist)
            .setAuthor({ name: `${GLYPHS.brand} LYRICS  ${GLYPHS.dot}  ${truncate(lyrics.trackName, 40)}` })
            .setDescription(`*${truncate(lyrics.artistName, 40)}*\n\n${preview}`)
            .setFooter({ text: `${BRAND.name}  ${GLYPHS.dot}  plain lyrics via lrclib` });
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
            const text = line.text || '· · ·';
            if (idx === activeIdx) return `${GLYPHS.play}  **${text}**`;
            return `   *${text}*`;
        })
        .join('\n');

    return baseEmbed(COLORS.primary)
        .setAuthor({ name: `${GLYPHS.brand} SYNCED LYRICS  ${GLYPHS.dot}  ${truncate(lyrics.trackName, 36)}` })
        .setDescription(`*${truncate(lyrics.artistName, 42)}*\n${divider(22)}\n${rendered}`)
        .setFooter({
            text: `${BRAND.name}  ${GLYPHS.dot}  ${formatDuration(positionMs)}  ${GLYPHS.dot}  lrclib`,
        });
}
