import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    StringSelectMenuBuilder,
} from 'discord.js';
import type { GuildPlayer } from '../audio/GuildPlayer';
import { FILTER_LIST } from '../audio/Filters';
import { GLYPHS } from '../theme';

export const CONTROLLER_IDS = {
    prev: 'sasha:prev',
    toggle: 'sasha:toggle',
    next: 'sasha:next',
    loop: 'sasha:loop',
    shuffle: 'sasha:shuffle',
    volDown: 'sasha:voldown',
    volUp: 'sasha:volup',
    like: 'sasha:like',
    lyrics: 'sasha:lyrics',
    queue: 'sasha:queue',
    autoplay: 'sasha:autoplay',
    stop: 'sasha:stop',
    filterSelect: 'sasha:filter',
} as const;

export function buildControllerComponents(
    player?: GuildPlayer | null,
    liked = false
): ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] {
    const disabled = !player?.current;
    const isPaused = Boolean(player?.paused);
    const loop = player?.loop ?? 'off';
    const autoplay = Boolean(player?.autoplay);
    const activeFilter = player?.activeFilter ?? 'clear';

    const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.prev)
            .setLabel(GLYPHS.prev)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.toggle)
            .setLabel(isPaused ? `${GLYPHS.play} Play` : `${GLYPHS.pause} Pause`)
            .setStyle(isPaused ? ButtonStyle.Success : ButtonStyle.Primary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.next)
            .setLabel(GLYPHS.next)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.loop)
            .setLabel(
                loop === 'track'
                    ? `${GLYPHS.loopTrack} One`
                    : loop === 'queue'
                      ? `${GLYPHS.loopQueue} All`
                      : `${GLYPHS.loopQueue} Loop`
            )
            .setStyle(loop === 'off' ? ButtonStyle.Secondary : ButtonStyle.Success)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.shuffle)
            .setLabel(`${GLYPHS.shuffle} Mix`)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(!player || player.queue.length < 2)
    );

    const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.volDown)
            .setLabel(`${GLYPHS.volDown} Vol`)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.volUp)
            .setLabel(`${GLYPHS.volUp} Vol`)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.like)
            .setLabel(liked ? `${GLYPHS.heart} Saved` : `${GLYPHS.heartOutline} Save`)
            .setStyle(liked ? ButtonStyle.Success : ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.lyrics)
            .setLabel(`${GLYPHS.lyrics} Lyrics`)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.stop)
            .setLabel(`${GLYPHS.stop} Stop`)
            .setStyle(ButtonStyle.Danger)
            .setDisabled(!player?.connected)
    );

    const row3 = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.queue)
            .setLabel(`${GLYPHS.queue} Queue`)
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(!player),
        new ButtonBuilder()
            .setCustomId(CONTROLLER_IDS.autoplay)
            .setLabel(`${GLYPHS.autoplay} Autoplay`)
            .setStyle(autoplay ? ButtonStyle.Success : ButtonStyle.Secondary)
            .setDisabled(!player)
    );

    const filterMenu = new StringSelectMenuBuilder()
        .setCustomId(CONTROLLER_IDS.filterSelect)
        .setPlaceholder(`${GLYPHS.filter}  Audio preset · ${activeFilter}`)
        .setDisabled(disabled)
        .addOptions(
            FILTER_LIST.slice(0, 15).map((f) => ({
                label: f.label,
                value: f.id,
                description: f.description,
                default: f.id === activeFilter,
            }))
        );

    const row4 = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(filterMenu);

    return [row1, row2, row3, row4];
}
