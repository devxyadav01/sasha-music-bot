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
 * Bold, highlighted, symmetrical 4-row studio controller:
 *
 *   Row 1: [ « Previous ] [  Pause  ] [  Next »  ] [ Shuffle ] [   Loop   ]
 *   Row 2: [   Vol  −   ] [  Vol  + ] [   Save   ] [  Lyrics ] [   Stop   ]
 *   Row 3: [ Audio Preset — Studio Pure                                  ▾ ]
 *   Row 4: [ Quick Actions — Queue, Autoplay, Replay…                    ▾ ]
 */
export function buildControllerComponents(
    player?: GuildPlayer | null,
    liked = false
): ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] {
    const disabled = !player?.current;
    const isPaused = Boolean(player?.paused);
    const hasNext = Boolean(player && player.queue.length > 0);
    const loop = player?.loop ?? 'off';
    const autoplay = Boolean(player?.autoplay);
    const fairQueue = Boolean(player?.fairQueue);
    const activeFilter = player?.activeFilter ?? 'clear';
    const presetLabel = getFilterPreset(activeFilter)?.label ?? 'Studio Pure';

    const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.prev)
            .setLabel('«  Previous')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.toggle)
            .setLabel(isPaused ? 'Play Track' : 'Pause Track')
            .setStyle(isPaused ? ButtonStyle.Success : ButtonStyle.Primary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.next)
            .setLabel('Next  »')
            .setStyle(hasNext ? ButtonStyle.Primary : ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.shuffle)
            .setLabel('Shuffle')
            .setStyle(player && player.queue.length >= 2 ? ButtonStyle.Primary : ButtonStyle.Secondary)
            .setDisabled(!player || player.queue.length < 2),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.loop)
            .setLabel(loop === 'track' ? 'Loop: One' : loop === 'queue' ? 'Loop: All' : 'Loop: Off')
            .setStyle(loop === 'off' ? ButtonStyle.Secondary : ButtonStyle.Success)
            .setDisabled(disabled)
    );

    const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.volDown)
            .setLabel('Volume  −')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.volUp)
            .setLabel('Volume  +')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.like)
            .setLabel(liked ? 'Saved' : 'Save Track')
            .setStyle(liked ? ButtonStyle.Success : ButtonStyle.Primary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.lyrics)
            .setLabel('Live Lyrics')
            .setStyle(ButtonStyle.Primary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.stop)
            .setLabel('Stop Audio')
            .setStyle(ButtonStyle.Danger)
            .setDisabled(!player?.connected)
    );

    const filterMenu = new StringSelectMenuBuilder()
        .setCustomId(CONTROLLER_IDS.filterSelect)
        .setPlaceholder(`Audio Preset  —  ${presetLabel}`)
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
        .setPlaceholder('Quick Actions  —  Queue, Autoplay, Replay…')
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
