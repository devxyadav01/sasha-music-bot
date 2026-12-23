import type { FilterOptions } from 'shoukaku';

export interface FilterPreset {
    id: string;
    label: string;
    description: string;
    filters: FilterOptions;
}

const makeEq = (gains: number[]) =>
    gains.map((gain, band) => ({ band, gain }));

export const FILTER_PRESETS: Record<string, FilterPreset> = {
    clear: {
        id: 'clear',
        label: 'Studio Pure',
        description: 'Bit-exact passthrough with zero DSP coloring',
        filters: {},
    },
    normalize: {
        id: 'normalize',
        label: 'Warm Balance',
        description: 'Optional subtle warmth leveling (uses DSP)',
        filters: {
            equalizer: makeEq([0.04, 0.03, 0.01, 0, -0.01, -0.01, 0, 0.01, 0.02, 0.02, 0.01, 0, -0.01, -0.02, -0.02]),
        },
    },
    bassboost: {
        id: 'bassboost',
        label: 'Bass Boost',
        description: 'Warm, punchy low-end boost',
        filters: {
            equalizer: makeEq([0.28, 0.24, 0.18, 0.10, 0.04, 0, -0.02, -0.02, 0, 0, 0, 0, 0, 0, 0]),
        },
    },
    bassheavy: {
        id: 'bassheavy',
        label: 'Deep Sub',
        description: 'Heavy sub-bass presence',
        filters: {
            equalizer: makeEq([0.45, 0.38, 0.28, 0.16, 0.05, -0.03, -0.04, -0.03, 0, 0, 0, 0, 0, 0, 0]),
        },
    },
    nightcore: {
        id: 'nightcore',
        label: 'Nightcore',
        description: 'Crisp elevated tempo and pitch',
        filters: {
            timescale: { speed: 1.24, pitch: 1.24, rate: 1.0 },
        },
    },
    vaporwave: {
        id: 'vaporwave',
        label: 'Vaporwave',
        description: 'Dreamy slowed-down tape feel',
        filters: {
            timescale: { speed: 0.86, pitch: 0.84, rate: 1.0 },
            equalizer: makeEq([0.15, 0.12, 0.06, 0, 0, 0, 0, -0.04, -0.06, -0.08, -0.08, -0.06, -0.04, 0, 0]),
        },
    },
    slowed: {
        id: 'slowed',
        label: 'Slowed + Warm',
        description: 'Silky slowed playback with mellow highs',
        filters: {
            timescale: { speed: 0.88, pitch: 0.90, rate: 1.0 },
            lowPass: { smoothing: 12 },
        },
    },
    '8d': {
        id: '8d',
        label: '8D Spatial',
        description: 'Smooth rotating stereo soundstage',
        filters: {
            rotation: { rotationHz: 0.16 },
        },
    },
    karaoke: {
        id: 'karaoke',
        label: 'Karaoke',
        description: 'Center vocal reduction for sing-alongs',
        filters: {
            karaoke: { level: 1.0, monoLevel: 1.0, filterBand: 220.0, filterWidth: 100.0 },
        },
    },
    lofi: {
        id: 'lofi',
        label: 'Lo-Fi Room',
        description: 'Soft analog warmth and gentle roll-off',
        filters: {
            lowPass: { smoothing: 18 },
            equalizer: makeEq([0.14, 0.10, 0.04, 0, -0.02, -0.04, -0.04, -0.06, -0.08, -0.10, -0.12, -0.14, -0.16, -0.18, -0.20]),
        },
    },
    soft: {
        id: 'soft',
        label: 'Velvet Soft',
        description: 'Relaxed highs for late-night listening',
        filters: {
            equalizer: makeEq([0.08, 0.06, 0.02, 0, 0, -0.04, -0.06, -0.08, -0.10, -0.12, -0.12, -0.12, -0.14, -0.14, -0.16]),
        },
    },
    trebleboost: {
        id: 'trebleboost',
        label: 'Air & Clarity',
        description: 'Crisp upper harmonics and vocal presence',
        filters: {
            equalizer: makeEq([0, 0, 0, 0, 0, 0.04, 0.08, 0.12, 0.16, 0.18, 0.20, 0.22, 0.20, 0.16, 0.12]),
        },
    },
    pop: {
        id: 'pop',
        label: 'Pop Curve',
        description: 'Clean V-curve tuned for vocals and kick',
        filters: {
            equalizer: makeEq([0.08, 0.12, 0.10, 0.04, -0.02, -0.04, 0, 0.06, 0.12, 0.14, 0.12, 0.08, 0.04, 0, 0]),
        },
    },
    electronic: {
        id: 'electronic',
        label: 'Electronic',
        description: 'Tight bass and sparkling synth highs',
        filters: {
            equalizer: makeEq([0.20, 0.18, 0.10, 0, -0.06, -0.04, 0, 0.08, 0.14, 0.18, 0.18, 0.14, 0.10, 0.08, 0.06]),
        },
    },
    rock: {
        id: 'rock',
        label: 'Rock Stage',
        description: 'Balanced guitars and punchy drums',
        filters: {
            equalizer: makeEq([0.16, 0.14, 0.10, 0.04, -0.04, -0.06, -0.02, 0.04, 0.10, 0.14, 0.16, 0.14, 0.10, 0.06, 0.04]),
        },
    },
};

export const FILTER_LIST: FilterPreset[] = Object.values(FILTER_PRESETS);

export function getFilterPreset(id: string): FilterPreset | undefined {
    return FILTER_PRESETS[id.toLowerCase()];
}

export function needsFilterPipeline(
    presetId: string,
    speed: number,
    pitch: number,
    normalize: boolean,
    customEq?: number[] | null
): boolean {
    if (customEq && customEq.length > 0) return true;
    if (normalize) return true;
    if (presetId && presetId.toLowerCase() !== 'clear') return true;
    if (Math.abs(speed - 1.0) > 0.01) return true;
    if (Math.abs(pitch - 1.0) > 0.01) return true;
    return false;
}

export function mergeFilters(
    presetId: string,
    speed: number,
    pitch: number,
    normalize: boolean,
    customEq?: number[] | null
): FilterOptions {
    const preset = getFilterPreset(presetId) ?? FILTER_PRESETS.clear;
    const out: FilterOptions = { ...preset.filters };

    if (customEq && customEq.length > 0) {
        out.equalizer = customEq.slice(0, 15).map((gain, band) => ({
            band,
            gain: Math.max(-0.25, Math.min(1.0, gain)),
        }));
    } else if (!out.equalizer && normalize) {
        out.equalizer = FILTER_PRESETS.normalize.filters.equalizer;
    }

    if (Math.abs(speed - 1.0) > 0.01 || Math.abs(pitch - 1.0) > 0.01) {
        const base = out.timescale ?? {};
        out.timescale = {
            speed: Math.max(0.25, Math.min(3.0, (base.speed ?? 1.0) * speed)),
            pitch: Math.max(0.25, Math.min(3.0, (base.pitch ?? 1.0) * pitch)),
            rate: base.rate ?? 1.0,
        };
    }

    return out;
}
