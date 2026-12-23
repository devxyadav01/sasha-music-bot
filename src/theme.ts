// ─────────────────────────────────────────────────────────────
//  Sasha — Nocturne Design System
//  Minimal, crisp, universally rendered typography.
//  Zero obscure symbols, zero missing-font boxes, zero double icons.
// ─────────────────────────────────────────────────────────────

export const BRAND = {
    name: 'Sasha',
    mark: '·',
    tagline: 'studio audio',
    footer: 'Sasha Audio',
} as const;

export const COLORS = {
    primary: 0xc9a7eb,   // Soft Lavender — Now Playing & active state
    mist: 0x95c5f0,      // Mist Blue — Queue, Lyrics, Info
    sage: 0xa6d9b8,      // Sage Mist — Confirmed / Saved
    champagne: 0xe8c89b, // Warm Champagne — Paused / Notice / Vote
    rose: 0xd99b9b,      // Dusty Rose — Errors / Restricted
    obsidian: 0x2b2d38,  // Velvet Obsidian — Idle / Neutral
} as const;

export const GLYPHS = {
    brand: '',
    play: '▸',
    pause: '‖',
    stop: '■',
    prev: '‹‹',
    next: '››',
    replay: '',
    loopTrack: '1',
    loopQueue: '∞',
    shuffle: '',
    autoplay: '',
    heart: '',
    heartOutline: '',
    queue: '',
    note: '',
    lyrics: '',
    filter: '',
    dashboard: '',
    node: '',
    admin: '',
    join: '',
    leave: '',
    volDown: '−',
    volUp: '+',
    sound: '',
    ok: '',
    warn: '',
    err: '',
    dot: '·',
    pipe: '|',
    dash: '—',
    branch: '↳',
    idle: '',
    spark: '',
    bullet: '•',
    star: '',
    arrow: '→',
    search: '',
} as const;

export const LINE = '──────────────────────────';

export function progressBar(positionMs: number, durationMs: number, length = 18): string {
    if (!durationMs || durationMs <= 0 || !Number.isFinite(durationMs)) {
        return `●${'─'.repeat(length - 1)}`;
    }
    const ratio = Math.max(0, Math.min(1, positionMs / durationMs));
    const head = Math.min(length - 1, Math.round(ratio * (length - 1)));
    const before = '━'.repeat(head);
    const after = '─'.repeat(Math.max(0, length - 1 - head));
    return `${before}●${after}`;
}

export function divider(_length?: number): string {
    return LINE;
}

export function header(category: string, detail?: string): string {
    const left = category.toUpperCase();
    return detail ? `${left}  ·  ${detail.toUpperCase()}` : left;
}
