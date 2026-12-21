/**
 * @fileoverview Semester Transition Hook
 *
 * Detects when the active semester has ended and provides logic to:
 * 1. Find the next semester (within the same academic year or the next one).
 * 2. Auto-create a new academic year + 2 default semesters if none exist.
 * 3. Activate the next semester via the `activate_semester` RPC.
 *
 * The hook does NOT auto-activate — it exposes state for a confirmation banner.
 *
 * @module hooks/useSemesterTransition
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { supabase } from '../services/supabase';
import { useAuth } from './useAuth';
import { useSemester, SemesterWithYear } from '../contexts/SemesterContext';
import { useToast } from './useToast';
import { logger } from '../services/logger';
import { formatLocalDate } from './dashboard/dashboardHelpers';

interface TransitionTarget {
    semester: SemesterWithYear;
    academicYearName: string;
}

interface SemesterTransitionState {
    /** Whether the active semester has ended and a transition is needed */
    needsTransition: boolean;
    /** The next semester to transition to (null if still being determined) */
    target: TransitionTarget | null;
    /** Whether the hook is currently creating a new academic year */
    isCreating: boolean;
    /** Whether the transition (activation) is in progress */
    isTransitioning: boolean;
    /** Perform the actual transition (activate next semester + lock old one) */
    performTransition: () => Promise<void>;
    /** Dismiss the banner for today */
    dismiss: () => void;
    /** Whether the user has dismissed the banner today */
    isDismissed: boolean;
}

const DISMISS_KEY = 'semester-transition-dismissed';

function parseLocalDate(value: string): Date {
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (dateOnlyMatch) {
        const [, year, month, day] = dateOnlyMatch;
        return new Date(Number(year), Number(month) - 1, Number(day));
    }
    return new Date(value);
}

/**
 * Check if the user has dismissed the transition banner today.
 */
function isDismissedToday(): boolean {
    try {
        const stored = localStorage.getItem(DISMISS_KEY);
        if (!stored) return false;
        const today = formatLocalDate(new Date());
        return stored === today;
    } catch {
        return false;
    }
}

export function useSemesterTransition(): SemesterTransitionState {
    const { user, isAdmin } = useAuth();
    const { activeSemester, activeAcademicYear, semesters, refreshSemester } = useSemester();
    const toast = useToast();

    const [isCreating, setIsCreating] = useState(false);
    const [isTransitioning, setIsTransitioning] = useState(false);
    const [isDismissed, setIsDismissed] = useState(() => isDismissedToday());
    const [autoCreatedTarget, setAutoCreatedTarget] = useState<TransitionTarget | null>(null);
    const autoCreateAttemptedForRef = useRef<string | null>(null);

    // ──────────────────────────────────────────────────────────
    // 1. Determine if the active semester has ended
    // ──────────────────────────────────────────────────────────
    const hasEnded = useMemo(() => {
        if (!isAdmin) return false;
        if (!activeSemester) return false;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const endDate = parseLocalDate(activeSemester.end_date);
        endDate.setHours(23, 59, 59, 999);
        return today > endDate;
    }, [activeSemester, isAdmin]);

    // ──────────────────────────────────────────────────────────
    // 2. Find the next semester from existing data
    // ──────────────────────────────────────────────────────────
    const existingTarget = useMemo((): TransitionTarget | null => {
        if (!hasEnded || !activeSemester) return null;

        // Case A: Next semester within the same academic year (Ganjil → Genap)
        if (activeSemester.semester_number === 1) {
            const nextSem = semesters.find(
                s => s.academic_year_id === activeSemester.academic_year_id
                    && s.semester_number === 2
                    && s.id !== activeSemester.id
            );
            if (nextSem) {
                return {
                    semester: nextSem,
                    academicYearName: nextSem.academic_years?.name || activeAcademicYear?.name || '',
                };
            }
        }

        // Case B: Next academic year's first semester (Genap → next year's Ganjil)
        if (activeSemester.semester_number === 2 && activeAcademicYear) {
            const currentEndDate = parseLocalDate(activeAcademicYear.end_date);
            currentEndDate.setHours(23, 59, 59, 999);
            const nextYear = semesters.find(s => {
                const semStart = parseLocalDate(s.start_date);
                return semStart > currentEndDate && s.semester_number === 1;
            });
            if (nextYear) {
                return {
                    semester: nextYear,
                    academicYearName: nextYear.academic_years?.name || '',
                };
            }
        }

        return null;
    }, [hasEnded, activeSemester, activeAcademicYear, semesters]);

    // ──────────────────────────────────────────────────────────
    // 3. Auto-create next academic year (and missing semesters) if none exists
    // ──────────────────────────────────────────────────────────
    const createNextAcademicYear = useCallback(async () => {
        if (!user || !activeAcademicYear || !activeSemester) return;
        if (activeSemester.semester_number !== 2) return; // Only when Genap ends
        if (autoCreateAttemptedForRef.current === activeSemester.id) return;

        autoCreateAttemptedForRef.current = activeSemester.id;
        setIsCreating(true);
        try {
            // Calculate next academic year dates using local date parsing
            const currentEndYear = parseLocalDate(activeAcademicYear.end_date).getFullYear();
            const nextStartYear = currentEndYear;
            const nextYearName = `${nextStartYear}/${nextStartYear + 1}`;

            // Check if it already exists (race condition guard)
            const { data: existingYear, error: existingYearError } = await supabase
                .from('academic_years')
                .select('id')
                .eq('name', nextYearName)
                .is('deleted_at', null)
                .maybeSingle();

            if (existingYearError) throw existingYearError;

            let yearId = existingYear?.id;

            if (!yearId) {
                const newYearStart = `${nextStartYear}-07-01`;
                const newYearEnd = `${nextStartYear + 1}-06-30`;

                const { data: yearData, error: yearError } = await supabase
                    .from('academic_years')
                    .insert({
                        name: nextYearName,
                        start_date: newYearStart,
                        end_date: newYearEnd,
                        is_active: false,
                        user_id: user.id,
                    })
                    .select('id')
                    .single();

                if (yearError) throw yearError;
                yearId = yearData.id;
            } else {
                // Year exists: check if it already has semesters
                const { data: existingSems, error: existingSemsError } = await supabase
                    .from('semesters')
                    .select('*, academic_years(*)')
                    .eq('academic_year_id', yearId)
                    .is('deleted_at', null);

                if (existingSemsError) throw existingSemsError;

                if (existingSems && existingSems.length > 0) {
                    const ganjilSem = (existingSems as unknown as SemesterWithYear[]).find(
                        s => s.semester_number === 1
                    );
                    if (ganjilSem) {
                        setAutoCreatedTarget({
                            semester: ganjilSem,
                            academicYearName: nextYearName,
                        });
                    }
                    await refreshSemester();
                    return;
                }
            }

            // Create 2 default semesters (for newly created year or existing year without semesters)
            const sem1Start = `${nextStartYear}-07-01`;
            const sem1End = `${nextStartYear}-12-31`;
            const sem2Start = `${nextStartYear + 1}-01-01`;
            const sem2End = `${nextStartYear + 1}-06-30`;

            const { data: semData, error: semError } = await supabase
                .from('semesters')
                .insert([
                    {
                        academic_year_id: yearId,
                        name: 'Ganjil',
                        semester_number: 1,
                        start_date: sem1Start,
                        end_date: sem1End,
                        is_active: false,
                        is_locked: false,
                        user_id: user.id,
                    },
                    {
                        academic_year_id: yearId,
                        name: 'Genap',
                        semester_number: 2,
                        start_date: sem2Start,
                        end_date: sem2End,
                        is_active: false,
                        is_locked: false,
                        user_id: user.id,
                    },
                ] as any)
                .select('*, academic_years(*)');

            if (semError) throw semError;

            const ganjilSem = (semData as unknown as SemesterWithYear[])?.find(s => s.semester_number === 1);
            if (ganjilSem) {
                setAutoCreatedTarget({
                    semester: ganjilSem,
                    academicYearName: nextYearName,
                });
            }

            await refreshSemester();
            logger.info(`Auto-created academic year ${nextYearName}`, undefined, 'SemesterTransition');
        } catch (error) {
            logger.error('Failed to auto-create academic year', error as Error, undefined, 'SemesterTransition');
            toast.error('Gagal membuat tahun ajaran baru secara otomatis.');
        } finally {
            setIsCreating(false);
        }
    }, [user, activeAcademicYear, activeSemester, refreshSemester, toast]);

    // Trigger auto-creation once per ended semester when no next target found
    useEffect(() => {
        if (
            hasEnded
            && !existingTarget
            && !autoCreatedTarget
            && !isCreating
            && activeSemester?.semester_number === 2
            && activeSemester?.id !== autoCreateAttemptedForRef.current
            && user
        ) {
            createNextAcademicYear();
        }
    }, [hasEnded, existingTarget, autoCreatedTarget, isCreating, activeSemester, user, createNextAcademicYear]);

    // ──────────────────────────────────────────────────────────
    // 4. Combined target (existing or auto-created)
    // ──────────────────────────────────────────────────────────
    const target = existingTarget || autoCreatedTarget;

    // ──────────────────────────────────────────────────────────
    // 5. Perform Transition
    // ──────────────────────────────────────────────────────────
    const performTransition = useCallback(async () => {
        if (!target || !activeSemester) return;

        const targetYearId = target.semester.academic_year_id;
        if (!targetYearId) {
            toast.error('Tahun ajaran untuk semester tujuan tidak ditemukan.');
            return;
        }

        setIsTransitioning(true);
        try {
            // Activate the next semester via RPC first so a failed transition never leaves the old semester locked with no active successor
            const { error } = await supabase.rpc('activate_semester', {
                p_semester_id: target.semester.id,
                p_year_id: targetYearId,
            });

            if (error) throw error;

            // Lock the old semester only after activation succeeds
            const { error: lockError } = await supabase
                .from('semesters')
                .update({ is_locked: true })
                .eq('id', activeSemester.id);

            if (lockError) {
                logger.error('Failed to lock previous semester after activation', lockError as unknown as Error, undefined, 'SemesterTransition');
                toast.error('Semester baru aktif, tetapi gagal mengunci semester sebelumnya. Silakan kunci manual di Pengaturan.');
            } else {
                toast.success(
                    `Berhasil beralih ke Semester ${target.semester.name} - ${target.academicYearName}! 🎉`
                );
            }

            // Clear dismiss state & auto-created target
            localStorage.removeItem(DISMISS_KEY);
            setIsDismissed(false);
            setAutoCreatedTarget(null);

            // Refresh global semester context
            await refreshSemester();
        } catch (error) {
            logger.error('Semester transition failed', error as Error, undefined, 'SemesterTransition');
            toast.error('Gagal beralih semester. Silakan coba lagi atau beralih manual dari Pengaturan.');
        } finally {
            setIsTransitioning(false);
        }
    }, [target, activeSemester, refreshSemester, toast]);

    // ──────────────────────────────────────────────────────────
    // 6. Dismiss for today
    // ──────────────────────────────────────────────────────────
    const dismiss = useCallback(() => {
        const today = formatLocalDate(new Date());
        localStorage.setItem(DISMISS_KEY, today);
        setIsDismissed(true);
    }, []);

    return {
        needsTransition: hasEnded && !!target && !isDismissed,
        target,
        isCreating,
        isTransitioning,
        performTransition,
        dismiss,
        isDismissed,
    };
}
