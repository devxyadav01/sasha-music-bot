// ─────────────────────────────────────────────────────────────
//  ✦ Sasha — Nocturne Rose / Velvet Obsidian Design System
//  Strict cohesive aesthetic palette & minimalist symbols.
//  No random or funky cartoon emojis anywhere in the UI.
// ─────────────────────────────────────────────────────────────

export const BRAND = {
    name: 'Sasha',
    mark: '✦',
    tagline: 'high-precision audio',
    footer: '✦  Sasha  ·  nocturne audio',
} as const;

export const COLORS = {
    primary: 0xc9a7eb,   // Soft Lavender — Now Playing & brand
    mist: 0x95c5f0,      // Mist Blue — Queue, Lyrics, Info
    sage: 0xa6d9b8,      // Sage Mist — Success, Saved, Added
    champagne: 0xe8c89b, // Warm Champagne — Votes, Warnings, Idle
    rose: 0xd99b9b,      // Dusty Rose — Errors, Removals, Restricted
    obsidian: 0x2b2d38,  // Velvet Obsidian — Subtle neutral embeds
} as const;

export const GLYPHS = {
    brand: '✦',
    play: '▸',
    pause: '‖',
    stop: '▪',
    prev: '‹‹',
    next: '››',
    replay: '↺',
    loopTrack: '⟳',
    loopQueue: '⟲',
    shuffle: '⇄',
    autoplay: '∞',
    heart: '♥',
    heartOutline: '♡',
    queue: '≡',
    note: '♪',
    lyrics: '¶',
    filter: '⊞',
    dashboard: '◈',
    node: '◇',
    admin: '⌘',
    join: '⎆',
    leave: '⎋',
    volDown: '−',
    volUp: '+',
    sound: '◖',
    ok: '✓',
    warn: '△',
    err: '×',
    dot: '·',
    pipe: '│',
    dash: '—',
    branch: '↳',
    idle: '◌',
    spark: '✧',
    bullet: '◦',
    star: '★',
    arrow: '→',
    search: '⌕',
} as const;

export const LINE = '──────────────────────────────';

export function progressBar(positionMs: number, durationMs: number, length = 18): string {
    if (!durationMs || durationMs <= 0 || !Number.isFinite(durationMs)) {
        return `●${'─'.repeat(length - 1)}`;
    }
    const ratio = Math.max(0, Math.min(1, positionMs / durationMs));
    const head = Math.min(length - 1, Math.round(ratio * (length - 1)));
    const before = '━'.repeat(head);
    const after = '─'.repeat(Math.max(0, length - 1 - head));
    return `${before}◉${after}`;
}

export function divider(_length?: number): string {
    return LINE;
}

export function header(category: string, detail?: string): string {
    const left = `${GLYPHS.brand}  ${category.toUpperCase()}`;
    return detail ? `${left}  ${GLYPHS.dot}  ${detail.toUpperCase()}` : left;
}
