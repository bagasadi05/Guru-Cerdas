/**
 * Notification Sound Settings Service
 * 
 * Manages notification sound preferences for Portal Guru.
 * Supports built-in sounds and custom user-uploaded sounds.
 */

import { storageGet, storageSet, storageRemove } from '../utils/storage';

/**
 * Available built-in sound types
 */
export type SoundType = 'default' | 'chime' | 'bell' | 'pop' | 'gentle' | 'custom' | 'none';

/**
 * Sound option configuration
 */
export interface SoundOption {
    id: SoundType;
    name: string;
    description: string;
    icon: string;
}

/**
 * Available built-in sounds
 */
export const SOUND_OPTIONS: SoundOption[] = [
    {
        id: 'default',
        name: 'Ding Dong',
        description: 'Nada klasik dua ketukan',
        icon: '🔔',
    },
    {
        id: 'chime',
        name: 'Chime',
        description: 'Nada manis ascending',
        icon: '✨',
    },
    {
        id: 'bell',
        name: 'Lonceng',
        description: 'Seperti lonceng sekolah',
        icon: '🎵',
    },
    {
        id: 'pop',
        name: 'Pop',
        description: 'Nada singkat dan ceria',
        icon: '💬',
    },
    {
        id: 'gentle',
        name: 'Lembut',
        description: 'Pengingat yang halus',
        icon: '🌸',
    },
    {
        id: 'custom',
        name: 'Custom',
        description: 'Upload nada sendiri',
        icon: '📁',
    },
    {
        id: 'none',
        name: 'Tanpa Suara',
        description: 'Notifikasi diam',
        icon: '🔇',
    },
];

/**
 * Storage keys
 */
const STORAGE_KEYS = {
    SCHEDULE_SOUND: 'portal_guru_schedule_sound',
    MESSAGE_SOUND: 'portal_guru_message_sound',
    CUSTOM_SOUND_URL: 'portal_guru_custom_sound_url',
    SOUND_VOLUME: 'portal_guru_sound_volume',
};

const DEFAULT_VOLUME = 0.7;
const VALID_SOUND_TYPES: readonly SoundType[] = ['default', 'chime', 'bell', 'pop', 'gentle', 'custom', 'none'];

const normalizeSoundType = (value: string | null, fallback: SoundType): SoundType => {
    if (value && (VALID_SOUND_TYPES as readonly string[]).includes(value)) {
        return value as SoundType;
    }
    return fallback;
};

const clampVolume = (value: number): number => {
    if (!Number.isFinite(value)) return DEFAULT_VOLUME;
    return Math.min(1, Math.max(0, value));
};

/**
 * Singleton AudioContext & custom Audio element
 */
let sharedAudioContext: AudioContext | null = null;
let customAudioElement: HTMLAudioElement | null = null;

const getAudioContext = (): AudioContext | null => {
    try {
        if (typeof window === 'undefined') return null;
        if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
            const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!AudioContextClass) return null;
            sharedAudioContext = new AudioContextClass();
        }
        if (sharedAudioContext.state === 'suspended') {
            sharedAudioContext.resume().catch(() => {
                // Ignore autoplay policy rejection
            });
        }
        return sharedAudioContext;
    } catch (e) {
        console.warn('Could not initialize AudioContext:', e);
        return null;
    }
};

const cleanupCustomAudio = (): void => {
    if (customAudioElement) {
        try {
            customAudioElement.pause();
            customAudioElement.currentTime = 0;
            customAudioElement.removeAttribute('src');
            customAudioElement.load();
        } catch {
            // Ignore cleanup errors
        }
        customAudioElement = null;
    }
};

/**
 * Get the selected schedule notification sound
 */
export const getScheduleSound = async (): Promise<SoundType> => {
    return normalizeSoundType(await storageGet(STORAGE_KEYS.SCHEDULE_SOUND), 'default');
};

/**
 * Set the schedule notification sound preference
 */
export const setScheduleSound = async (soundType: SoundType): Promise<void> => {
    await storageSet(STORAGE_KEYS.SCHEDULE_SOUND, normalizeSoundType(soundType, 'default'));
};

/**
 * Get the selected message notification sound
 */
export const getMessageSound = async (): Promise<SoundType> => {
    return normalizeSoundType(await storageGet(STORAGE_KEYS.MESSAGE_SOUND), 'pop');
};

/**
 * Set the message notification sound preference
 */
export const setMessageSound = async (soundType: SoundType): Promise<void> => {
    await storageSet(STORAGE_KEYS.MESSAGE_SOUND, normalizeSoundType(soundType, 'pop'));
};

/**
 * Get the notification volume (0-1)
 */
export const getSoundVolume = async (): Promise<number> => {
    const stored = await storageGet(STORAGE_KEYS.SOUND_VOLUME);
    if (stored === null || stored.trim() === '') return DEFAULT_VOLUME;
    return clampVolume(parseFloat(stored));
};

/**
 * Set the notification volume (clamped to [0, 1])
 */
export const setSoundVolume = async (volume: number): Promise<void> => {
    const clamped = clampVolume(volume);
    await storageSet(STORAGE_KEYS.SOUND_VOLUME, clamped.toString());
};

/**
 * Get custom sound URL from storage
 */
export const getCustomSoundUrl = async (): Promise<string | null> => {
    return storageGet(STORAGE_KEYS.CUSTOM_SOUND_URL);
};

/**
 * Store custom sound as base64 data URL
 */
export const setCustomSound = async (file: File): Promise<void> => {
    return new Promise((resolve, reject) => {
        // Validate file type
        if (!file.type.startsWith('audio/')) {
            reject(new Error('File harus berupa audio'));
            return;
        }

        // Validate file size (max 1MB)
        if (file.size > 1024 * 1024) {
            reject(new Error('Ukuran file maksimal 1MB'));
            return;
        }

        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const dataUrl = e.target?.result;
                if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:audio/')) {
                    reject(new Error('Data audio tidak valid'));
                    return;
                }
                cleanupCustomAudio();
                await storageSet(STORAGE_KEYS.CUSTOM_SOUND_URL, dataUrl);
                resolve();
            } catch (err) {
                reject(err instanceof Error ? err : new Error('Gagal menyimpan file audio'));
            }
        };
        reader.onerror = () => reject(new Error('Gagal membaca file'));
        reader.onabort = () => reject(new Error('Pembacaan file dibatalkan'));
        reader.readAsDataURL(file);
    });
};

/**
 * Clear custom sound
 */
export const clearCustomSound = async (): Promise<void> => {
    cleanupCustomAudio();
    await storageRemove(STORAGE_KEYS.CUSTOM_SOUND_URL);
};

/**
 * Play a synthesized built-in sound with volume applied
 */
const playToneSequence = async (soundType: Exclude<SoundType, 'custom' | 'none'>): Promise<void> => {
    try {
        const volume = await getSoundVolume();
        if (volume <= 0) return;

        const ctx = getAudioContext();
        if (!ctx) return;

        const now = ctx.currentTime;
        const masterGain = ctx.createGain();
        masterGain.connect(ctx.destination);

        if (soundType === 'default') {
            masterGain.gain.setValueAtTime(0.3 * volume, now);
            const osc1 = ctx.createOscillator();
            const g1 = ctx.createGain();
            osc1.connect(g1).connect(masterGain);
            osc1.type = 'sine';
            osc1.frequency.setValueAtTime(880, now);
            osc1.frequency.exponentialRampToValueAtTime(660, now + 0.15);
            g1.gain.setValueAtTime(0.4, now);
            g1.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
            osc1.start(now);
            osc1.stop(now + 0.4);

            const osc2 = ctx.createOscillator();
            const g2 = ctx.createGain();
            osc2.connect(g2).connect(masterGain);
            osc2.type = 'sine';
            osc2.frequency.setValueAtTime(660, now + 0.15);
            osc2.frequency.exponentialRampToValueAtTime(440, now + 0.5);
            g2.gain.setValueAtTime(0, now);
            g2.gain.setValueAtTime(0.3, now + 0.15);
            g2.gain.exponentialRampToValueAtTime(0.01, now + 0.6);
            osc2.start(now + 0.15);
            osc2.stop(now + 0.6);
        } else if (soundType === 'chime') {
            masterGain.gain.setValueAtTime(0.25 * volume, now);
            [523.25, 659.25, 783.99].forEach((freq, i) => {
                const start = now + i * 0.08;
                const osc = ctx.createOscillator();
                const g = ctx.createGain();
                osc.connect(g).connect(masterGain);
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, start);
                g.gain.setValueAtTime(0, now);
                g.gain.setValueAtTime(0.4, start);
                g.gain.exponentialRampToValueAtTime(0.01, start + 0.3);
                osc.start(start);
                osc.stop(start + 0.3);
            });
        } else if (soundType === 'bell') {
            masterGain.gain.setValueAtTime(0.3 * volume, now);
            [523.25, 659.25, 784].forEach((freq, i) => {
                const osc = ctx.createOscillator();
                const g = ctx.createGain();
                osc.connect(g).connect(masterGain);
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, now);
                g.gain.setValueAtTime(0.3 - i * 0.05, now);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
                osc.start(now);
                osc.stop(now + 0.8);
            });
        } else if (soundType === 'pop') {
            masterGain.gain.setValueAtTime(0.25 * volume, now);
            [587.33, 880].forEach((freq, i) => {
                const start = now + i * 0.08;
                const osc = ctx.createOscillator();
                const g = ctx.createGain();
                osc.connect(g).connect(masterGain);
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, start);
                g.gain.setValueAtTime(0, now);
                g.gain.setValueAtTime(0.35, start);
                g.gain.exponentialRampToValueAtTime(0.01, start + 0.12);
                osc.start(start);
                osc.stop(start + 0.15);
            });
        } else if (soundType === 'gentle') {
            masterGain.gain.setValueAtTime(0.25 * volume, now);
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.connect(g).connect(masterGain);
            osc.type = 'sine';
            osc.frequency.setValueAtTime(440, now);
            osc.frequency.exponentialRampToValueAtTime(330, now + 0.5);
            g.gain.setValueAtTime(0.3, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
            osc.start(now);
            osc.stop(now + 0.6);
        }
    } catch (e) {
        console.warn('Could not play notification sound:', e);
    }
};

/**
 * Play a preview of the selected sound
 */
export const previewSound = (soundType: SoundType): void => {
    const validType = normalizeSoundType(soundType, 'none');
    switch (validType) {
        case 'default':
        case 'chime':
        case 'bell':
        case 'pop':
        case 'gentle':
            void playToneSequence(validType);
            break;
        case 'custom':
            void playCustomSound();
            break;
        case 'none':
            break;
    }
};

/**
 * Play the actual notification based on context
 */
export const playScheduleNotification = async (): Promise<void> => {
    const soundType = await getScheduleSound();
    if (soundType !== 'none') {
        previewSound(soundType);
    }
};

/**
 * Play custom uploaded sound
 */
const playCustomSound = async (): Promise<void> => {
    const customUrl = await getCustomSoundUrl();
    if (!customUrl) {
        await playToneSequence('default');
        return;
    }

    try {
        cleanupCustomAudio();

        const volume = await getSoundVolume();
        if (volume <= 0) return;

        customAudioElement = new Audio(customUrl);
        customAudioElement.volume = volume;
        customAudioElement.onended = () => cleanupCustomAudio();
        customAudioElement.play().catch(e => {
            console.warn('Could not play custom sound:', e);
            cleanupCustomAudio();
            void playToneSequence('default');
        });
    } catch (e) {
        console.warn('Error playing custom sound:', e);
        cleanupCustomAudio();
        void playToneSequence('default');
    }
};

export default {
    SOUND_OPTIONS,
    getScheduleSound,
    setScheduleSound,
    getMessageSound,
    setMessageSound,
    getSoundVolume,
    setSoundVolume,
    getCustomSoundUrl,
    setCustomSound,
    clearCustomSound,
    previewSound,
    playScheduleNotification,
};
