import type { LyricLine, LyricsResult } from '../types';
import { cleanTrackTitle } from '../utils/format';

interface LrcLibItem {
    trackName?: string;
    artistName?: string;
    syncedLyrics?: string | null;
    plainLyrics?: string | null;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const cache = new Map<string, { expiresAt: number; data: LyricsResult | null }>();

function parseLrc(lrc: string): LyricLine[] {
    const lines: LyricLine[] = [];
    for (const rawLine of lrc.split(/\r?\n/)) {
        const match = rawLine.match(/^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
        if (!match) continue;
        const min = Number.parseInt(match[1], 10);
        const sec = Number.parseInt(match[2], 10);
        const fracRaw = match[3] ?? '0';
        const frac = Number.parseInt(fracRaw.padEnd(3, '0').slice(0, 3), 10);
        const timeMs = (min * 60 + sec) * 1000 + frac;
        lines.push({ timeMs, text: match[4].trim() });
    }
    return lines.sort((a, b) => a.timeMs - b.timeMs);
}

export class LyricsService {
    async fetch(title: string, author?: string): Promise<LyricsResult | null> {
        const cleanedTitle = cleanTrackTitle(title);
        const cleanedAuthor = (author ?? '').replace(/-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
        const key = `${cleanedTitle.toLowerCase()}::${cleanedAuthor.toLowerCase()}`;

        const cached = cache.get(key);
        if (cached && cached.expiresAt > Date.now()) return cached.data;

        const attempts = [
            `${cleanedTitle} ${cleanedAuthor}`.trim(),
            cleanedTitle,
        ].filter(Boolean);

        for (const q of attempts) {
            try {
                const url = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
                const res = await fetch(url, {
                    headers: { 'User-Agent': 'SashaDiscordMusicBot/1.0 (+https://lrclib.net)' },
                    signal: AbortSignal.timeout(6000),
                });
                if (!res.ok) continue;
                const items = (await res.json()) as LrcLibItem[];
                if (!Array.isArray(items) || items.length === 0) continue;

                const pick =
                    items.find((i) => i.syncedLyrics && i.syncedLyrics.trim().length > 0) ??
                    items.find((i) => i.plainLyrics && i.plainLyrics.trim().length > 0);

                if (!pick) continue;

                const syncedLines = pick.syncedLyrics ? parseLrc(pick.syncedLyrics) : [];
                const result: LyricsResult = {
                    trackName: pick.trackName || cleanedTitle,
                    artistName: pick.artistName || cleanedAuthor || 'Unknown Artist',
                    synced: syncedLines.length > 0,
                    lines: syncedLines,
                    plain: pick.plainLyrics?.trim() || syncedLines.map((l) => l.text).join('\n'),
                    source: 'lrclib',
                };

                cache.set(key, { data: result, expiresAt: Date.now() + CACHE_TTL_MS });
                if (cache.size > 300) {
                    const now = Date.now();
                    for (const [k, v] of cache) {
                        if (v.expiresAt <= now) cache.delete(k);
                    }
                }
                return result;
            } catch {
                // Try next query
            }
        }

        cache.set(key, { data: null, expiresAt: Date.now() + 5 * 60 * 1000 });
        return null;
    }
}
