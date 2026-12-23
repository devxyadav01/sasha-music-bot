import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    StringSelectMenuBuilder,
} from 'discord.js';
import type { GuildPlayer } from '../audio/GuildPlayer';
import { FILTER_LIST, getFilterPreset } from '../audio/Filters';

export const CONTROLLER_IDS = {
    prev: 'sasha:prev',
    toggle: 'sasha:toggle',
    next: 'sasha:next',
    shuffle: 'sasha:shuffle',
    loop: 'sasha:loop',
    volDown: 'sasha:voldown',
    volUp: 'sasha:volup',
    like: 'sasha:like',
    lyrics: 'sasha:lyrics',
    stop: 'sasha:stop',
    filterSelect: 'sasha:filter',
    actionSelect: 'sasha:actions',
    queue: 'sasha:queue',
    autoplay: 'sasha:autoplay',
} as const;

/**
 * Clean, symmetrical 4-row studio controller using crisp text labels
 * (renders identically on Windows, macOS, Linux, iOS, and Android):
 *
 *   Row 1: [ Prev ] [ Pause/Play ] [ Skip ] [ Shuffle ] [ Loop ]
 *   Row 2: [ Vol - ] [ Vol + ] [ Save ] [ Lyrics ] [ Stop ]
 *   Row 3: [ Audio Preset — Studio Pure                         ▾ ]
 *   Row 4: [ Quick Actions — Queue, Autoplay, Replay…           ▾ ]
 */
export function buildControllerComponents(
    player?: GuildPlayer | null,
    liked = false
): ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] {
    const disabled = !player?.current;
    const isPaused = Boolean(player?.paused);
    const loop = player?.loop ?? 'off';
    const autoplay = Boolean(player?.autoplay);
    const fairQueue = Boolean(player?.fairQueue);
    const activeFilter = player?.activeFilter ?? 'clear';
    const presetLabel = getFilterPreset(activeFilter)?.label ?? 'Studio Pure';

    const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.prev)
            .setLabel('Prev')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.toggle)
            .setLabel(isPaused ? 'Play' : 'Pause')
            .setStyle(isPaused ? ButtonStyle.Success : ButtonStyle.Primary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.next)
            .setLabel('Skip')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.shuffle)
            .setLabel('Shuffle')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(!player || player.queue.length < 2),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.loop)
            .setLabel(loop === 'track' ? 'Loop: 1' : loop === 'queue' ? 'Loop: All' : 'Loop')
            .setStyle(loop === 'off' ? ButtonStyle.Secondary : ButtonStyle.Success)
            .setDisabled(disabled)
    );

    const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.volDown)
            .setLabel('Vol -')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.volUp)
            .setLabel('Vol +')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.like)
            .setLabel(liked ? 'Saved' : 'Save')
            .setStyle(liked ? ButtonStyle.Success : ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.lyrics)
            .setLabel('Lyrics')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.stop)
            .setLabel('Stop')
            .setStyle(ButtonStyle.Danger)
            .setDisabled(!player?.connected)
    );

    const filterMenu = new StringSelectMenuBuilder()
        .setCustomId(CONTROLLER_IDS.filterSelect)
        .setPlaceholder(`Audio Preset — ${presetLabel}`)
        .setDisabled(disabled)
        .addOptions(
            FILTER_LIST.slice(0, 15).map((f) => ({
                label: f.label,
                value: f.id,
                description: f.description,
                default: f.id === activeFilter,
            }))
        );

    const actionMenu = new StringSelectMenuBuilder()
        .setCustomId(CONTROLLER_IDS.actionSelect)
        .setPlaceholder('Quick Actions — Queue, Autoplay, Replay…')
        .setDisabled(!player)
        .addOptions([
            {
                label: 'View Queue',
                value: 'queue',
                description: `${player?.queue.length ?? 0} track(s) waiting in queue`,
            },
            {
                label: `Autoplay Radio (${autoplay ? 'On' : 'Off'})`,
                value: 'autoplay',
                description: 'Toggle continuous similar-track radio',
            },
            {
                label: `Fair Queue (${fairQueue ? 'On' : 'Off'})`,
                value: 'fairQueue',
                description: 'Interleave tracks fairly across listeners',
            },
            {
                label: 'Replay Track',
                value: 'replay',
                description: 'Restart the current song from 0:00',
            },
            {
                label: 'Remove Duplicates',
                value: 'dedupe',
                description: 'Clean duplicate songs from the queue',
            },
            {
                label: 'Clear Upcoming Queue',
                value: 'clear',
                description: 'Keep playing current track, empty the rest',
            },
            {
                label: 'Reset to Studio Pure',
                value: 'pure',
                description: 'Disable all DSP filters for maximum clarity',
            },
        ]);

    return [
        row1,
        row2,
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(filterMenu),
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(actionMenu),
    ];
}
