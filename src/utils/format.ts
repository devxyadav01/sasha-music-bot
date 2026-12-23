export function formatDuration(ms: number | undefined | null): string {
    if (!ms || ms <= 0 || !Number.isFinite(ms)) return '0:00';
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

export function formatHours(ms: number): string {
    if (!ms || ms <= 0) return '0.0h';
    return `${(ms / 3_600_000).toFixed(1)}h`;
}

export function parseTimeToMs(input: string): number | null {
    const trimmed = input.trim().toLowerCase();
    if (!trimmed) return null;

    // Support raw seconds: "90" or "90s"
    if (/^\d+s?$/.test(trimmed)) {
        return Number.parseInt(trimmed, 10) * 1000;
    }

    // Support mm:ss or hh:mm:ss
    if (/^\d{1,2}(:\d{1,2}){1,2}$/.test(trimmed)) {
        const parts = trimmed.split(':').map((p) => Number.parseInt(p, 10));
        if (parts.some((p) => Number.isNaN(p) || p < 0)) return null;
        if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000;
        if (parts.length === 3) return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
    }

    // Support "1h2m30s"
    const match = trimmed.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    if (match && (match[1] || match[2] || match[3])) {
        const h = Number.parseInt(match[1] ?? '0', 10);
        const m = Number.parseInt(match[2] ?? '0', 10);
        const s = Number.parseInt(match[3] ?? '0', 10);
        return (h * 3600 + m * 60 + s) * 1000;
    }

    return null;
}

export function truncate(text: string, max = 52): string {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean.length <= max) return clean;
    return `${clean.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function cleanTrackTitle(title: string): string {
    return title
        .replace(/\(official\s*(music\s*)?(video|audio|lyric(s)?|visualizer|hd|4k|mv)\)/gi, '')
        .replace(/\[official\s*(music\s*)?(video|audio|lyric(s)?|visualizer|hd|4k|mv)\]/gi, '')
        .replace(/\((lyrics?|audio|visualizer|hd|4k|explicit|clean)\)/gi, '')
        .replace(/\[(lyrics?|audio|visualizer|hd|4k|explicit|clean)\]/gi, '')
        .replace(/\s*\|.*$/, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

export function isUrl(input: string): boolean {
    try {
        const u = new URL(input.trim());
        return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
        return false;
    }
}

export function extractTimestampMs(url: string): number {
    try {
        const u = new URL(url);
        const t = u.searchParams.get('t') ?? u.searchParams.get('start');
        if (!t) return 0;
        const parsed = parseTimeToMs(t);
        return parsed ?? 0;
    } catch {
        return 0;
    }
}

export function extractUrlFromText(text: string): string | null {
    const match = text.match(/https?:\/\/[^\s<>]+/i);
    return match ? match[0] : null;
}

export function chunkArray<T>(items: T[], size: number): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += size) {
        out.push(items.slice(i, i + size));
    }
    return out;
}

export function safeMarkdown(text: string): string {
    return text.replace(/([[\]()\\*_`~])/g, '\\$1');
}

export function sourceLabel(sourceName: string | undefined): string {
    switch ((sourceName ?? '').toLowerCase()) {
        case 'youtube':
        case 'youtubemusic':
            return 'YouTube';
        case 'spotify':
            return 'Spotify';
        case 'applemusic':
            return 'Apple Music';
        case 'soundcloud':
            return 'SoundCloud';
        case 'deezer':
            return 'Deezer';
        case 'tidal':
            return 'Tidal';
        case 'bandcamp':
            return 'Bandcamp';
        case 'twitch':
            return 'Twitch';
        case 'vimeo':
            return 'Vimeo';
        case 'http':
            return 'Stream';
        default:
            return sourceName ? sourceName.charAt(0).toUpperCase() + sourceName.slice(1) : 'Audio';
    }
}

export function looksExplicit(title: string, author?: string): boolean {
    const combined = `${title} ${author ?? ''}`;
    return /\b(explicit|parental advisory|nsfw|uncensored|18\+)\b/i.test(combined);
}
