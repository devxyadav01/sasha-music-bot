import { SashaClient } from './client/SashaClient';
import { allPrefixCommands, allSlashCommands } from './commands';
import { assertBotCredentials, config } from './config';
import { deployCommands } from './deploy-commands';
import { registerEvents } from './events/registerEvents';
import { logger } from './utils/Logger';
import { DashboardServer } from './web/DashboardServer';

async function bootstrap(): Promise<void> {
    logger.banner();
    assertBotCredentials();

    const client = new SashaClient();
    await client.db.init();

    for (const cmd of allSlashCommands) {
        client.slashCommands.set(cmd.data.name, cmd);
    }
    for (const pCmd of allPrefixCommands) {
        client.prefixCommands.set(pCmd.name, pCmd);
    }
    logger.ok('commands', `Loaded ${client.slashCommands.size} slash + ${client.prefixCommands.size} prefix commands`);

    if (config.autoDeployCommands) {
        await deployCommands().catch((err) => {
            logger.warn('deploy', `Auto-deploy failed (continuing startup): ${String(err)}`);
        });
    }

    registerEvents(client);

    if (config.dashboard.enabled) {
        const dashboard = new DashboardServer(client);
        client.dashboard = dashboard;
        await dashboard.start();
    }

    const shutdown = async (signal: string) => {
        logger.warn('shutdown', `Received ${signal} — shutting down Sasha gracefully`);
        client.dashboard?.close();
        await client.players.destroyAll();
        client.db.close();
        client.destroy();
        process.exit(0);
    };

    process.once('SIGINT', () => void shutdown('SIGINT'));
    process.once('SIGTERM', () => void shutdown('SIGTERM'));
    process.on('unhandledRejection', (reason) => {
        logger.error('process', 'Unhandled promise rejection', reason);
    });
    process.on('uncaughtException', (err) => {
        logger.error('process', 'Uncaught exception', err);
    });

    await client.login(config.discordToken);
}

bootstrap().catch((err) => {
    logger.error('bootstrap', 'Fatal startup error', err);
    process.exit(1);
});
