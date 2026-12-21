import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../services/supabase';
import { useAuth } from './useAuth';
import { useToast } from './useToast';
import { logger } from '../services/logger';

export interface UserSettings {
    user_id: string;
    school_name: string;
    kkm: number;
    updated_at?: string;
}

const DEFAULT_KKM = 75;
const DEFAULT_SCHOOL_NAME = 'MI AL IRSYAD KOTA MADIUN';

const getKkmStorageKey = (userId: string) => `user_settings:${userId}:kkm`;

const readStoredKkm = (userId: string): number => {
    if (typeof localStorage === 'undefined') return DEFAULT_KKM;

    const raw = localStorage.getItem(getKkmStorageKey(userId));
    if (raw === null || raw.trim() === '') return DEFAULT_KKM;

    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 && value <= 100 ? value : DEFAULT_KKM;
};

const writeStoredKkm = (userId: string, value: number | undefined): number | undefined => {
    if (typeof localStorage === 'undefined' || value === undefined) return undefined;

    const parsed = Number(value);
    const normalizedValue = Number.isFinite(parsed)
        ? Math.min(100, Math.max(0, parsed))
        : DEFAULT_KKM;
    localStorage.setItem(getKkmStorageKey(userId), String(normalizedValue));
    return normalizedValue;
};

const normalizeSettings = (data: {
    user_id: string;
    school_name: string | null;
    updated_at?: string | null;
}, kkmOverride?: number): UserSettings => ({
    user_id: data.user_id,
    school_name: data.school_name || DEFAULT_SCHOOL_NAME,
    kkm: kkmOverride !== undefined ? kkmOverride : readStoredKkm(data.user_id),
    updated_at: data.updated_at ?? undefined,
});

const USER_SETTINGS_COLUMNS = 'user_id, school_name, updated_at';

export const useUserSettings = () => {
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const toast = useToast();

    // Fetch settings
    const { data: settings, isLoading } = useQuery({
        queryKey: ['userSettings', user?.id],
        queryFn: async () => {
            if (!user) return null;

            // Try to fetch existing settings
            const { data, error } = await supabase
                .from('user_settings')
                .select(USER_SETTINGS_COLUMNS)
                .eq('user_id', user.id)
                .maybeSingle();

            if (error) throw error;

            if (!data) {
                // Conflict-safe initialization to avoid 23505 race across tabs/mounts
                const defaultSettings = {
                    user_id: user.id,
                    school_name: DEFAULT_SCHOOL_NAME,
                };

                const { data: newData, error: upsertError } = await supabase
                    .from('user_settings')
                    .upsert(defaultSettings, { onConflict: 'user_id', ignoreDuplicates: true })
                    .select(USER_SETTINGS_COLUMNS)
                    .maybeSingle();

                if (upsertError) {
                    if (upsertError.code === '23505') {
                        const { data: existingAfterRace, error: refetchError } = await supabase
                            .from('user_settings')
                            .select(USER_SETTINGS_COLUMNS)
                            .eq('user_id', user.id)
                            .single();
                        if (refetchError) throw refetchError;
                        return normalizeSettings(existingAfterRace);
                    }
                    throw upsertError;
                }

                if (newData) {
                    return normalizeSettings(newData);
                }

                // ignoreDuplicates returned empty because another request won the race
                const { data: existingData, error: existingError } = await supabase
                    .from('user_settings')
                    .select(USER_SETTINGS_COLUMNS)
                    .eq('user_id', user.id)
                    .single();
                if (existingError) throw existingError;
                return normalizeSettings(existingData);
            }

            return normalizeSettings(data);
        },
        enabled: !!user,
        staleTime: 1000 * 60 * 5, // 5 minutes
    });

    // Update mutation
    const { mutate: updateSettings, isPending: isUpdating } = useMutation({
        mutationFn: async (newSettings: Partial<UserSettings>) => {
            if (!user) throw new Error('No user logged in');

            const { kkm, ...databaseSettings } = newSettings;
            const parsedKkm = kkm === undefined ? undefined : Number(kkm);
            const normalizedKkm = parsedKkm === undefined
                ? undefined
                : (Number.isFinite(parsedKkm)
                    ? Math.min(100, Math.max(0, parsedKkm))
                    : DEFAULT_KKM);

            const { data, error } = await supabase
                .from('user_settings')
                .upsert(
                    {
                        user_id: user.id,
                        ...databaseSettings,
                        updated_at: new Date().toISOString()
                    },
                    { onConflict: 'user_id' }
                )
                .select(USER_SETTINGS_COLUMNS)
                .single();

            if (error) throw error;
            return {
                settings: normalizeSettings(data, normalizedKkm),
                pendingKkm: normalizedKkm,
            };
        },
        onSuccess: ({ settings: savedSettings, pendingKkm }) => {
            // Persist KKM to localStorage ONLY after DB upsert succeeds
            if (user && pendingKkm !== undefined) {
                writeStoredKkm(user.id, pendingKkm);
            }
            queryClient.setQueryData(['userSettings', user?.id], savedSettings);
            toast.success('Pengaturan berhasil disimpan');
        },
        onError: (err: any) => {
            logger.error('Error updating settings', err instanceof Error ? err : new Error(String(err)), undefined, 'UserSettings');
            toast.error('Gagal menyimpan pengaturan');
        }
    });

    return {
        settings,
        isLoading,
        updateSettings,
        isUpdating,
        schoolName: settings?.school_name ?? DEFAULT_SCHOOL_NAME,
        kkm: settings?.kkm ?? DEFAULT_KKM // Default KKM 75
    };
};
