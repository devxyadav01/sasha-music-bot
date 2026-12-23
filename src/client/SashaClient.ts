import { Client, Collection, GatewayIntentBits, Partials } from 'discord.js';
import { Connectors, Shoukaku } from 'shoukaku';
import { PlayerManager } from '../audio/PlayerManager';
import { config } from '../config';
import { SashaDatabase } from '../database/Database';
import { LyricsService } from '../services/LyricsService';
import { RequestChannelService } from '../services/RequestChannel';
import type { PrefixCommand, SlashCommand } from '../types';
import { CooldownManager } from '../utils/Cooldown';
import { logger } from '../utils/Logger';
import type { DashboardServer } from '../web/DashboardServer';

export class SashaClient extends Client {
    readonly shoukaku: Shoukaku;
    readonly db: SashaDatabase;
    readonly players: PlayerManager;
    readonly lyrics: LyricsService;
    readonly requestChannel: RequestChannelService;
    readonly cooldowns: CooldownManager;
    readonly slashCommands = new Collection<string, SlashCommand>();
    readonly prefixCommands = new Collection<string, PrefixCommand>();
    dashboard: DashboardServer | null = null;

    constructor() {
        super({
            intents: [
                GatewayIntentBits.Guilds,
                GatewayIntentBits.GuildVoiceStates,
                GatewayIntentBits.GuildMessages,
                GatewayIntentBits.MessageContent,
            ],
            partials: [Partials.Channel, Partials.Message],
        });

        this.db = new SashaDatabase();
        this.players = new PlayerManager(this);
        this.lyrics = new LyricsService();
        this.requestChannel = new RequestChannelService(this);
        this.cooldowns = new CooldownManager();

        this.shoukaku = new Shoukaku(new Connectors.DiscordJS(this), config.nodes, {
            moveOnDisconnect: true,
            resume: true,
            resumeTimeout: 60,
            reconnectTries: 10,
            reconnectInterval: 5,
            restTimeout: 10000,
            voiceConnectionTimeout: 15,
        });

        this.bindShoukakuEvents();
    }

    private bindShoukakuEvents(): void {
        this.shoukaku.on('ready', (name, reconnected) => {
            logger.ok('lavalink', `Node "${name}" ${reconnected ? 'reconnected' : 'ready'}`);
            if (this.isReady()) {
                this.players.restoreTwentyFourSeven().catch(() => undefined);
            }
        });

        this.shoukaku.on('error', (name, error) => {
            logger.error('lavalink', `Node "${name}" error: ${error.message}`);
        });

        this.shoukaku.on('close', (name, code, reason) => {
            logger.warn('lavalink', `Node "${name}" closed (${code}): ${reason || 'no reason'}`);
        });

        this.shoukaku.on('disconnect', (name, count) => {
            logger.warn('lavalink', `Node "${name}" disconnected (${count} players affected)`);
        });
    }
}
