import { EmbedBuilder } from 'discord.js';
import { BRAND, COLORS, GLYPHS, LINE, header, progressBar } from '../theme';
import type { GuildPlayer } from '../audio/GuildPlayer';
import type { LyricsResult, SashaTrack } from '../types';
import { formatDuration, sourceLabel, truncate } from '../utils/format';

export function baseEmbed(color: number = COLORS.primary): EmbedBuilder {
    return new EmbedBuilder().setColor(color).setFooter({ text: BRAND.footer });
}

export function successEmbed(message: string, title = 'CONFIRMED'): EmbedBuilder {
    return baseEmbed(COLORS.sage)
        .setAuthor({ name: header(title) })
        .setDescription(`${GLYPHS.ok}  ${message}`);
}

export function infoEmbed(message: string, title = 'OVERVIEW'): EmbedBuilder {
    return baseEmbed(COLORS.mist)
        .setAuthor({ name: header(title) })
        .setDescription(message);
}

export function warnEmbed(message: string, title = 'NOTICE'): EmbedBuilder {
    return baseEmbed(COLORS.champagne)
        .setAuthor({ name: header(title) })
        .setDescription(`${GLYPHS.warn}  ${message}`);
}

export function errorEmbed(message: string, title = 'ERROR'): EmbedBuilder {
    return baseEmbed(COLORS.rose)
        .setAuthor({ name: header(title) })
        .setDescription(`${GLYPHS.err}  ${message}`);
}

export function trackAddedEmbed(track: SashaTrack, position: number, playNext = false): EmbedBuilder {
    const link = track.uri
        ? `**[${truncate(track.title, 54)}](${track.uri})**`
        : `**${truncate(track.title, 54)}**`;

    const badge = playNext ? 'NEXT IN QUEUE' : position === 0 ? 'NOW PLAYING' : 'QUEUED';
    const dur = track.isStream ? 'live' : formatDuration(track.length);

    const embed = baseEmbed(position === 0 ? COLORS.primary : COLORS.mist)
        .setAuthor({ name: header(badge, sourceLabel(track.sourceName)) })
        .setDescription(`${link}\n*${truncate(track.author, 48)}*\n${LINE}`)
        .addFields(
            { name: 'Position', value: position === 0 ? '`live`' : `\`#${String(position).padStart(2, '0')}\``, inline: true },
            { name: 'Duration', value: `\`${dur}\``, inline: true },
            { name: 'Requested', value: `\`${truncate(track.requester.tag, 16)}\``, inline: true }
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
            { name: 'Requested', value: `\`${truncate(requesterTag, 16)}\``, inline: true }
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
                `${GLYPHS.idle}  Nothing is playing right now.\n` +
                    `${LINE}\n` +
                    `Use \`/play\` or drop a song title below to begin.`
            );
    }

    const pos = player.getPosition();
    const statusLabel = player.paused ? 'PAUSED' : 'NOW PLAYING';
    const loopLabel =
        player.loop === 'track' ? 'track' : player.loop === 'queue' ? 'queue' : 'off';
    const filterLabel =
        player.activeFilter === 'clear'
            ? player.normalize
                ? 'warm'
                : 'pure'
            : player.activeFilter;

    const titleLine = track.uri
        ? `**[${truncate(track.title, 54)}](${track.uri})**`
        : `**${truncate(track.title, 54)}**`;

    const bar = progressBar(pos, track.length, 18);
    const timeLine = track.isStream
        ? `\`LIVE\`  ${bar}  \`STREAM\``
        : `\`${formatDuration(pos)}\`  ${bar}  \`${formatDuration(track.length)}\``;

    const upNext = player.queue[0];
    const upNextLine = upNext
        ? `\n${GLYPHS.branch}  *next*  ${GLYPHS.dot}  ${truncate(upNext.title, 38)}  \`${upNext.isStream ? 'live' : formatDuration(upNext.length)}\``
        : '';

    const tags = [
        player.autoplay ? `${GLYPHS.autoplay} autoplay` : null,
        player.fairQueue ? `${GLYPHS.shuffle} fair` : null,
        liked ? `${GLYPHS.heart} saved` : null,
    ].filter(Boolean);

    const footerParts: string[] = [BRAND.footer];
    if (tags.length > 0) footerParts.push(tags.join(`  ${GLYPHS.dot}  `));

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
            { name: 'Node', value: `\`${truncate(player.nodeName ?? 'auto', 14)}\``, inline: true },
            { name: 'Requested', value: `\`${truncate(track.requester.tag, 14)}\``, inline: true }
        )
        .setFooter({ text: footerParts.join(`   ${GLYPHS.pipe}   `) });

    if (upNextLine) {
        embed.addFields({ name: 'Up Next', value: upNextLine.trim(), inline: false });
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
            `Drop a **song name**, **artist**, or **link** directly in this channel.\n` +
                `${LINE}\n` +
                `${GLYPHS.bullet}  YouTube Music  ${GLYPHS.dot}  YouTube  ${GLYPHS.dot}  Spotify  ${GLYPHS.dot}  SoundCloud\n` +
                `${GLYPHS.bullet}  Zero commands needed — messages are queued and cleared cleanly.`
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
        ? `${GLYPHS.play}  **${truncate(player.current.title, 44)}**  \`${player.current.isStream ? 'live' : formatDuration(player.current.length)}\`\n` +
          `${GLYPHS.branch}  *${truncate(player.current.author, 34)}*  ${GLYPHS.dot}  ${truncate(player.current.requester.tag, 16)}`
        : `${GLYPHS.idle}  *Nothing playing right now*`;

    const list =
        slice.length > 0
            ? slice
                  .map((tr, idx) => {
                      const num = String(start + idx + 1).padStart(2, '0');
                      const dur = (tr.isStream ? 'live' : formatDuration(tr.length)).padStart(5, ' ');
                      return `\`${num}\`  ${truncate(tr.title, 36)}  ${GLYPHS.dot}  \`${dur}\``;
                  })
                  .join('\n')
            : `${GLYPHS.idle}  *Queue is empty — add tracks with \`/play\`.*`;

    const embed = baseEmbed(COLORS.mist)
        .setAuthor({ name: header('QUEUE', `${total} TRACK${total === 1 ? '' : 'S'}`) })
        .setDescription(`${nowLine}\n${LINE}\n${list}`)
        .addFields(
            { name: 'Page', value: `\`${safePage} / ${totalPages}\``, inline: true },
            { name: 'Remaining', value: `\`${formatDuration(totalMs)}\``, inline: true },
            { name: 'Loop', value: `\`${player.loop}\``, inline: true }
        );

    if (player.current?.artworkUrl) embed.setThumbnail(player.current.artworkUrl);
    return { embed, totalPages };
}

export function syncedLyricsEmbed(lyrics: LyricsResult, positionMs: number): EmbedBuilder {
    if (!lyrics.synced || lyrics.lines.length === 0) {
        return baseEmbed(COLORS.mist)
            .setAuthor({ name: header('LYRICS', truncate(lyrics.trackName, 30)) })
            .setDescription(`*${truncate(lyrics.artistName, 44)}*\n${LINE}\n${truncate(lyrics.plain, 3200)}`)
            .setFooter({ text: `${BRAND.footer}   ${GLYPHS.pipe}   plain · lrclib` });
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
            if (idx === activeIdx) return `${GLYPHS.play}  **${text}**`;
            return `　  *${text}*`;
        })
        .join('\n');

    return baseEmbed(COLORS.primary)
        .setAuthor({ name: header('SYNCED LYRICS', truncate(lyrics.trackName, 28)) })
        .setDescription(`*${truncate(lyrics.artistName, 44)}*\n${LINE}\n${rendered}\n${LINE}`)
        .setFooter({
            text: `${BRAND.footer}   ${GLYPHS.pipe}   ${formatDuration(positionMs)} · lrclib`,
        });
}
