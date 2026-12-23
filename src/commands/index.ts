import type { PrefixCommand, SlashCommand } from '../types';
import { audioCommands } from './audio';
import { playMessageContextCommand } from './contextMenu';
import { libraryCommands } from './library';
import { playbackCommands } from './playback';
import { prefixCommands } from './prefix';
import { queueCommands } from './queue';
import { utilityCommands } from './utility';

export const allSlashCommands: SlashCommand[] = [
    ...playbackCommands,
    ...queueCommands,
    ...audioCommands,
    ...libraryCommands,
    ...utilityCommands,
];

export const allPrefixCommands: PrefixCommand[] = prefixCommands;

export const allCommandPayloads = () => [
    ...allSlashCommands.map((c) => c.data.toJSON()),
    playMessageContextCommand.toJSON(),
];
