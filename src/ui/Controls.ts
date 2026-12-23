import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    StringSelectMenuBuilder,
} from 'discord.js';
import type { GuildPlayer } from '../audio/GuildPlayer';
import { FILTER_LIST, getFilterPreset } from '../audio/Filters';
import { GLYPHS } from '../theme';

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
    // Legacy aliases preserved for existing posted buttons
    queue: 'sasha:queue',
    autoplay: 'sasha:autoplay',
} as const;

/**
 * Perfectly symmetrical 4-row studio layout:
 *   Row 1: [ ‹‹ ] [ ‖ / ▸ ] [ ›› ] [ ⇄ ] [ ⟲ ]   (5 balanced transport icons)
 *   Row 2: [ −  ] [ +     ] [ ♡  ] [ ¶ ] [ ▪ ]   (5 balanced audio/action icons)
 *   Row 3: [ ⊞  Audio Preset · Studio Pure   ▾ ]  (full-width DSP selector)
 *   Row 4: [ ◈  Quick Actions                ▾ ]  (full-width utility menu)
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
            .setLabel(GLYPHS.prev)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.toggle)
            .setLabel(isPaused ? GLYPHS.play : GLYPHS.pause)
            .setStyle(isPaused ? ButtonStyle.Success : ButtonStyle.Primary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.next)
            .setLabel(GLYPHS.next)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.shuffle)
            .setLabel(GLYPHS.shuffle)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(!player || player.queue.length < 2),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.loop)
            .setLabel(loop === 'track' ? GLYPHS.loopTrack : GLYPHS.loopQueue)
            .setStyle(loop === 'off' ? ButtonStyle.Secondary : ButtonStyle.Success)
            .setDisabled(disabled)
    );

    const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.volDown)
            .setLabel(GLYPHS.volDown)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.volUp)
            .setLabel(GLYPHS.volUp)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.like)
            .setLabel(liked ? GLYPHS.heart : GLYPHS.heartOutline)
            .setStyle(liked ? ButtonStyle.Success : ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.lyrics)
            .setLabel(GLYPHS.lyrics)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.stop)
            .setLabel(GLYPHS.stop)
            .setStyle(ButtonStyle.Danger)
            .setDisabled(!player?.connected)
    );

    const filterMenu = new StringSelectMenuBuilder()
        .setCustomId(CONTROLLER_IDS.filterSelect)
        .setPlaceholder(`${GLYPHS.filter}  Audio Preset  ${GLYPHS.dot}  ${presetLabel}`)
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
        .setPlaceholder(`${GLYPHS.dashboard}  Quick Actions  ${GLYPHS.dot}  Queue, Autoplay, Replay…`)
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
