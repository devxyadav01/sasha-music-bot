export type LocaleCode = 'en' | 'hi' | 'es';

const dictionaries = {
    en: {
        notInVoice: 'Join a voice channel first to control Sasha.',
        differentVoice: 'Join my current voice channel to use this control.',
        nothingPlaying: 'Nothing is currently playing.',
        djOnly: 'This action requires the DJ role or Manage Server permission.',
        queueEmpty: 'The queue is currently empty.',
        noNodes: 'No audio nodes are connected right now. Make sure Lavalink is running.',
        paused: 'Playback paused.',
        resumed: 'Playback resumed.',
        stopped: 'Playback stopped and queue cleared.',
        skipped: 'Skipped to the next track.',
        previous: 'Returned to the previous track.',
        shuffled: 'Queue shuffled.',
        cleared: 'Queue cleared.',
        liked: 'Saved to your Liked Songs.',
        unliked: 'Removed from your Liked Songs.',
        idleLeave: 'Left the voice channel after staying idle.',
    },
    hi: {
        notInVoice: 'Sasha ko control karne ke liye pehle voice channel join karein.',
        differentVoice: 'Is control ke liye mere voice channel me join karein.',
        nothingPlaying: 'Abhi koi track play nahi ho raha hai.',
        djOnly: 'Is action ke liye DJ role ya Manage Server permission chahiye.',
        queueEmpty: 'Queue abhi khaali hai.',
        noNodes: 'Abhi koi audio node connected nahi hai. Lavalink start karein.',
        paused: 'Playback pause ho gaya.',
        resumed: 'Playback resume ho gaya.',
        stopped: 'Playback ruk gaya aur queue clear ho gayi.',
        skipped: 'Agle track par skip kiya.',
        previous: 'Pichle track par wapas gaye.',
        shuffled: 'Queue shuffle ho gayi.',
        cleared: 'Queue clear ho gayi.',
        liked: 'Liked Songs me save ho gaya.',
        unliked: 'Liked Songs se hata diya gaya.',
        idleLeave: 'Idle rehne ke baad voice channel chhod diya.',
    },
    es: {
        notInVoice: 'Únete primero a un canal de voz para controlar a Sasha.',
        differentVoice: 'Únete a mi canal de voz para usar este control.',
        nothingPlaying: 'No hay nada reproduciéndose ahora.',
        djOnly: 'Esta acción requiere el rol DJ o el permiso Administrar Servidor.',
        queueEmpty: 'La cola está vacía.',
        noNodes: 'No hay nodos de audio conectados. Asegúrate de que Lavalink esté activo.',
        paused: 'Reproducción en pausa.',
        resumed: 'Reproducción reanudada.',
        stopped: 'Reproducción detenida y cola vaciada.',
        skipped: 'Saltado a la siguiente pista.',
        previous: 'Volviendo a la pista anterior.',
        shuffled: 'Cola mezclada.',
        cleared: 'Cola vaciada.',
        liked: 'Guardada en tus Canciones que te gustan.',
        unliked: 'Eliminada de tus Canciones que te gustan.',
        idleLeave: 'Salí del canal de voz tras estar inactivo.',
    },
} as const;

export type TranslationKey = keyof typeof dictionaries.en;

export function resolveLocale(raw?: string | null): LocaleCode {
    if (!raw) return 'en';
    const lower = raw.toLowerCase();
    if (lower.startsWith('hi')) return 'hi';
    if (lower.startsWith('es')) return 'es';
    return 'en';
}

export function t(locale: LocaleCode, key: TranslationKey): string {
    return dictionaries[locale]?.[key] ?? dictionaries.en[key];
}
