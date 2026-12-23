import type {
    AutocompleteInteraction,
    ChatInputCommandInteraction,
    Message,
    SlashCommandBuilder,
    SlashCommandOptionsOnlyBuilder,
    SlashCommandSubcommandsOnlyBuilder,
} from 'discord.js';
import type { SashaClient } from '../client/SashaClient';
import type { LocaleCode } from '../i18n';

export type LoopMode = 'off' | 'track' | 'queue';

export interface SashaRequester {
    id: string;
    tag: string;
    avatarUrl: string | null;
}

export interface SashaTrack {
    encoded: string;
    identifier: string;
    title: string;
    author: string;
    length: number;
    isStream: boolean;
    uri: string | null;
    artworkUrl: string | null;
    sourceName: string;
    isrc: string | null;
    requester: SashaRequester;
    startPositionMs?: number;
}

export interface GuildSettings {
    guildId: string;
    volume: number;
    djRoleId: string | null;
    twentyFourSeven: boolean;
    voiceChannelId: string | null;
    textChannelId: string | null;
    requestChannelId: string | null;
    requestMessageId: string | null;
    autoplay: boolean;
    fairQueue: boolean;
    normalize: boolean;
    crossfade: boolean;
    voteSkipRatio: number;
    maxTrackMinutes: number;
    maxQueueSize: number;
    idleTimeoutSeconds: number;
    defaultFilter: string;
    blockExplicit: boolean;
    locale: LocaleCode;
    prefix: string;
    cleanMessages: boolean;
    announceTracks: boolean;
    sponsorBlock: boolean;
    blacklistTerms: string[];
}

export interface SlashCommand {
    category: 'Playback' | 'Queue' | 'Audio' | 'Library' | 'Utility';
    data:
        | SlashCommandBuilder
        | SlashCommandOptionsOnlyBuilder
        | SlashCommandSubcommandsOnlyBuilder;
    cooldownMs?: number;
    execute(client: SashaClient, interaction: ChatInputCommandInteraction): Promise<void>;
    autocomplete?(client: SashaClient, interaction: AutocompleteInteraction): Promise<void>;
}

export interface PrefixCommand {
    name: string;
    aliases: string[];
    description: string;
    execute(client: SashaClient, message: Message, args: string[]): Promise<void>;
}

export interface LyricLine {
    timeMs: number;
    text: string;
}

export interface LyricsResult {
    trackName: string;
    artistName: string;
    synced: boolean;
    lines: LyricLine[];
    plain: string;
    source: 'lrclib';
}

export interface PlayerSnapshot {
    guildId: string;
    guildName: string;
    guildIcon: string | null;
    voiceChannelId: string;
    voiceChannelName: string;
    textChannelId: string;
    connected: boolean;
    playing: boolean;
    paused: boolean;
    position: number;
    volume: number;
    loop: LoopMode;
    autoplay: boolean;
    fairQueue: boolean;
    normalize: boolean;
    crossfade: boolean;
    activeFilter: string;
    speed: number;
    pitch: number;
    current: SashaTrack | null;
    queue: SashaTrack[];
    historyCount: number;
    listenerCount: number;
    nodeName: string | null;
    updatedAt: number;
}
