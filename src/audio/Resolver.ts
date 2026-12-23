import { LoadType, type Node, type Track } from 'shoukaku';
import type { SashaRequester, SashaTrack } from '../types';
import { cleanTrackTitle, extractTimestampMs, isUrl } from '../utils/format';

export interface ResolvedMedia {
    type: 'track' | 'playlist' | 'search' | 'empty' | 'error';
    playlistName?: string;
    tracks: SashaTrack[];
    error?: string;
}

interface CacheEntry {
    expiresAt: number;
    tracks: SashaTrack[];
    type: 'track' | 'playlist' | 'search';
    playlistName?: string;
}

const CACHE_TTL_MS = 3 * 60 * 1000;
const resolveCache = new Map<string, CacheEntry>();

function toSashaTrack(raw: Track, requester: SashaRequester, startPositionMs = 0): SashaTrack {
    const info = raw.info;
    return {
        encoded: raw.encoded,
        identifier: info.identifier,
        title: info.title || 'Untitled Track',
        author: info.author || 'Unknown Artist',
        length: info.length ?? 0,
        isStream: Boolean(info.isStream),
        uri: info.uri ?? null,
        artworkUrl: info.artworkUrl ?? null,
        sourceName: info.sourceName ?? 'unknown',
        isrc: info.isrc ?? null,
        requester,
        startPositionMs: startPositionMs > 0 ? startPositionMs : undefined,
    };
}

function attachRequester(tracks: SashaTrack[], requester: SashaRequester, startPositionMs = 0): SashaTrack[] {
    return tracks.map((t) => ({
        ...t,
        requester,
        startPositionMs: startPositionMs > 0 ? startPositionMs : t.startPositionMs,
    }));
}

function pruneCache(): void {
    const now = Date.now();
    for (const [key, val] of resolveCache) {
        if (val.expiresAt <= now) resolveCache.delete(key);
    }
}

export async function resolveQuery(
    node: Node,
    rawQuery: string,
    requester: SashaRequester,
    options?: { allowCache?: boolean; preferredSource?: 'ytmsearch' | 'ytsearch' | 'scsearch' | 'spsearch' }
): Promise<ResolvedMedia> {
    const query = rawQuery.trim();
    if (!query) return { type: 'empty', tracks: [] };

    const urlMode = isUrl(query);
    const startPositionMs = urlMode ? extractTimestampMs(query) : 0;
    const preferred = options?.preferredSource ?? 'ytmsearch';
    const hasPrefix = /^(ytsearch|ytmsearch|scsearch|spsearch|amsearch|dzsearch):/i.test(query);

    const identifier = urlMode || hasPrefix ? query : `${preferred}:${query}`;
    const cacheKey = identifier.toLowerCase();

    if (options?.allowCache !== false) {
        const hit = resolveCache.get(cacheKey);
        if (hit && hit.expiresAt > Date.now()) {
            return {
                type: hit.type,
                playlistName: hit.playlistName,
                tracks: attachRequester(hit.tracks, requester, startPositionMs),
            };
        }
    }

    const candidates: string[] = [identifier];
    if (!urlMode && !hasPrefix) {
        for (const fallback of ['ytmsearch', 'ytsearch', 'scsearch'] as const) {
            const candidate = `${fallback}:${query}`;
            if (!candidates.includes(candidate)) candidates.push(candidate);
        }
    }

    let lastError: string | undefined;

    for (const attempt of candidates) {
        try {
            const result = await node.rest.resolve(attempt);
            if (!result || result.loadType === LoadType.EMPTY) continue;

            if (result.loadType === LoadType.ERROR) {
                lastError = result.data.message || 'Source rejected this request.';
                continue;
            }

            if (result.loadType === LoadType.TRACK) {
                const tracks = [toSashaTrack(result.data, requester, startPositionMs)];
                resolveCache.set(cacheKey, { type: 'track', tracks, expiresAt: Date.now() + CACHE_TTL_MS });
                if (resolveCache.size > 400) pruneCache();
                return { type: 'track', tracks };
            }

            if (result.loadType === LoadType.PLAYLIST) {
                const playlistName = result.data.info.name || 'Playlist';
                const tracks = result.data.tracks.map((tr) => toSashaTrack(tr, requester));
                if (tracks.length === 0) continue;
                resolveCache.set(cacheKey, {
                    type: 'playlist',
                    playlistName,
                    tracks,
                    expiresAt: Date.now() + CACHE_TTL_MS,
                });
                if (resolveCache.size > 400) pruneCache();
                return { type: 'playlist', playlistName, tracks };
            }

            if (result.loadType === LoadType.SEARCH) {
                const tracks = result.data.map((tr) => toSashaTrack(tr, requester, startPositionMs));
                if (tracks.length === 0) continue;
                resolveCache.set(cacheKey, { type: 'search', tracks, expiresAt: Date.now() + CACHE_TTL_MS });
                if (resolveCache.size > 400) pruneCache();
                return { type: 'search', tracks };
            }
        } catch (err) {
            lastError = err instanceof Error ? err.message : String(err);
        }
    }

    if (lastError) {
        return { type: 'error', tracks: [], error: lastError };
    }
    return { type: 'empty', tracks: [] };
}

/**
 * Fallback resolver used when an encoded track fails to play on a source
 * (geo-blocked, removed, rate-limited). Matches by ISRC first, then clean title + artist.
 */
export async function resolveFallbackTrack(node: Node, failed: SashaTrack): Promise<SashaTrack | null> {
    const queries: string[] = [];
    if (failed.isrc) {
        queries.push(`ytmsearch:"${failed.isrc}"`);
    }
    const clean = `${cleanTrackTitle(failed.title)} ${failed.author}`.trim();
    if (clean) {
        queries.push(`ytsearch:${clean}`);
        queries.push(`scsearch:${clean}`);
    }

    for (const q of queries) {
        try {
            const res = await node.rest.resolve(q);
            if (!res || res.loadType !== LoadType.SEARCH || res.data.length === 0) continue;
            const match = res.data.find((candidate) => {
                if (candidate.encoded === failed.encoded) return false;
                if (failed.length > 0 && candidate.info.length > 0) {
                    return Math.abs(candidate.info.length - failed.length) < 15_000;
                }
                return true;
            }) ?? res.data[0];

            if (match && match.encoded !== failed.encoded) {
                return toSashaTrack(match, failed.requester);
            }
        } catch {
            // Try next fallback
        }
    }
    return null;
}

/**
 * Finds a related track for Autoplay / Radio mode while avoiding recently played IDs.
 */
export async function resolveAutoplayTrack(
    node: Node,
    seed: SashaTrack,
    excludeIdentifiers: Set<string>,
    requester: SashaRequester
): Promise<SashaTrack | null> {
    // 1. YouTube Music Mix / Radio playlist when identifier looks like a YouTube video ID
    if (seed.sourceName.toLowerCase().includes('youtube') && /^[\w-]{11}$/.test(seed.identifier)) {
        try {
            const mixUrl = `https://www.youtube.com/watch?v=${seed.identifier}&list=RD${seed.identifier}`;
            const res = await node.rest.resolve(mixUrl);
            if (res && res.loadType === LoadType.PLAYLIST) {
                const candidate = res.data.tracks.find((tr) => !excludeIdentifiers.has(tr.info.identifier));
                if (candidate) return toSashaTrack(candidate, requester);
            }
        } catch {
            // Fall through to artist/title search
        }
    }

    // 2. Smart artist & title radio search fallback
    const searchTerms = [
        `ytmsearch:${seed.author} mix`,
        `ytmsearch:${cleanTrackTitle(seed.title)} ${seed.author}`,
        `scsearch:${seed.author}`,
    ];

    for (const q of searchTerms) {
        try {
            const res = await node.rest.resolve(q);
            if (!res || res.loadType !== LoadType.SEARCH) continue;
            const pick = res.data.find(
                (tr) =>
                    !excludeIdentifiers.has(tr.info.identifier) &&
                    !tr.info.isStream &&
                    tr.info.length > 45_000 &&
                    tr.info.length < 10 * 60_000
            );
            if (pick) return toSashaTrack(pick, requester);
        } catch {
            // Continue
        }
    }

    return null;
}
