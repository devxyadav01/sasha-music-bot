import dotenv from 'dotenv';
import path from 'node:path';
import type { NodeOption } from 'shoukaku';

dotenv.config();

function parseNodes(raw: string | undefined): NodeOption[] {
    if (!raw || !raw.trim()) {
        return [
            {
                name: 'sasha-local',
                url: '127.0.0.1:2333',
                auth: 'sasha-secret-pass',
                secure: false,
            },
        ];
    }
    let normalized = raw.trim();
    // Strip wrapping single or double quotes added by some hosting panels
    if (
        (normalized.startsWith('"') && normalized.endsWith('"')) ||
        (normalized.startsWith("'") && normalized.endsWith("'"))
    ) {
        normalized = normalized.slice(1, -1).trim();
    }
    // Unescape \" produced by panels like VisiHost when saving JSON into .env
    if (normalized.includes('\\"')) {
        normalized = normalized.replace(/\\"/g, '"');
    }
    const parsed = JSON.parse(normalized) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error('LAVALINK_NODES must be a non-empty JSON array.');
    }
    return parsed.map((n, i) => {
        const obj = n as Record<string, unknown>;
        if (!obj.url || !obj.auth) {
            throw new Error(`LAVALINK_NODES[${i}] must include "url" and "auth".`);
        }
        return {
            name: String(obj.name ?? `node-${i + 1}`),
            url: String(obj.url),
            auth: String(obj.auth),
            secure: Boolean(obj.secure ?? false),
        };
    });
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
    if (value === undefined || value === '') return fallback;
    return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

function parseIntSafe(value: string | undefined, fallback: number): number {
    if (!value) return fallback;
    const n = Number.parseInt(value, 10);
    return Number.isFinite(n) ? n : fallback;
}

export const config = {
    discordToken: process.env.DISCORD_TOKEN?.trim() ?? '',
    clientId: process.env.DISCORD_CLIENT_ID?.trim() ?? '',
    devGuildId: process.env.DISCORD_DEV_GUILD_ID?.trim() ?? '',
    autoDeployCommands: parseBool(process.env.AUTO_DEPLOY_COMMANDS, false),
    defaultPrefix: process.env.DEFAULT_PREFIX?.trim() || 's!',
    defaultLocale: (process.env.DEFAULT_LOCALE?.trim() || 'en') as 'en' | 'hi' | 'es',
    botStatus: process.env.BOT_STATUS?.trim() || '/play · Sasha',
    vcStatusEmojiId: process.env.VC_STATUS_EMOJI_ID?.trim() || '1505600499649482892',
    vcStatusEnabled: parseBool(process.env.VC_STATUS_ENABLED, true),
    nodes: parseNodes(process.env.LAVALINK_NODES),
    databasePath: path.resolve(process.env.DATABASE_PATH?.trim() || './data/sasha.db'),
    dashboard: {
        enabled: parseBool(process.env.DASHBOARD_ENABLED, true),
        port: parseIntSafe(
            process.env.DASHBOARD_PORT || process.env.PORT || process.env.SERVER_PORT,
            3000
        ),
        host:
            process.env.DASHBOARD_HOST?.trim() ||
            (process.env.PORT || process.env.SERVER_PORT ? '0.0.0.0' : '127.0.0.1'),
        token: process.env.DASHBOARD_TOKEN?.trim() || '',
    },
    sponsorBlockCategories: (process.env.SPONSORBLOCK_CATEGORIES ?? 'sponsor,selfpromo,music_offtopic')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
} as const;

export function assertBotCredentials(): void {
    const missing: string[] = [];
    if (!config.discordToken) missing.push('DISCORD_TOKEN');
    if (!config.clientId) missing.push('DISCORD_CLIENT_ID');
    if (missing.length > 0) {
        throw new Error(
            `Missing required environment variable(s): ${missing.join(', ')}. Copy .env.example to .env and fill them in.`
        );
    }
}
