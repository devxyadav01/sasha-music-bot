import path from 'node:path';
import { ShardingManager } from 'discord.js';
import { assertBotCredentials, config } from './config';
import { logger } from './utils/Logger';

assertBotCredentials();
logger.banner();

const manager = new ShardingManager(path.join(__dirname, 'index.js'), {
    token: config.discordToken,
    totalShards: 'auto',
    respawn: true,
});

manager.on('shardCreate', (shard) => {
    logger.info('shard', `Launched shard #${shard.id}`);
});

manager.spawn().catch((err) => {
    logger.error('shard', 'Failed to spawn shards', err);
    process.exit(1);
});
