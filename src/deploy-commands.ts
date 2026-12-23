import { REST, Routes } from 'discord.js';
import { allCommandPayloads } from './commands';
import { assertBotCredentials, config } from './config';
import { logger } from './utils/Logger';

export async function deployCommands(): Promise<void> {
    assertBotCredentials();
    const rest = new REST({ version: '10' }).setToken(config.discordToken);
    const body = allCommandPayloads();

    logger.info('deploy', `Registering ${body.length} application commands…`);
    if (config.devGuildId) {
        await rest.put(Routes.applicationGuildCommands(config.clientId, config.devGuildId), { body });
        logger.ok('deploy', `Registered instantly for guild ${config.devGuildId}`);
    } else {
        await rest.put(Routes.applicationCommands(config.clientId), { body });
        logger.ok('deploy', 'Registered globally (may take up to ~1 hour to appear everywhere)');
    }
}

if (require.main === module) {
    deployCommands().catch((err) => {
        logger.error('deploy', 'Failed to register commands', err);
        process.exit(1);
    });
}
