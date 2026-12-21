import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback, useRef } from 'react';
import { supabase } from '../services/supabase';
import { logger } from '../services/logger';
import { SemesterRow, AcademicYearRow } from '../types';
import { useAuth } from '../hooks/useAuth';
import { autoInitializeSemesters, getCurrentAcademicTerm } from '../services/semesterAutoPilot';
import { getSemesterTerm } from '../utils/semesterUtils';

interface StudentAccessPeriod {
    canAccess: boolean;
    reason?: 'semester_locked' | 'maintenance' | 'expired';
}

// Extended Interface
export interface SemesterWithYear extends SemesterRow {
    academic_years: AcademicYearRow | null;
}

interface SemesterContextType {
    activeSemester: SemesterRow | null;
    activeAcademicYear: AcademicYearRow | null;
    currentSemesterId: string | null;
    semesters: SemesterWithYear[];
    isLoading: boolean;
    error: string | null;
    refreshSemester: () => Promise<void>;
    checkStudentAccess: () => StudentAccessPeriod;
    getSemesterByDate: (date: Date | string) => SemesterWithYear | undefined;
    isLocked: (idOrDate: string | Date) => boolean;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}[T ]/;

const parseLocalDate = (value: Date | string): Date => {
    if (value instanceof Date) return value;
    const trimmed = value.trim();
    if (DATE_ONLY_REGEX.test(trimmed)) {
        const [year, month, day] = trimmed.split('-').map(Number);
        return new Date(year, month - 1, day);
    }
    return new Date(trimmed);
};

const SemesterContext = createContext<SemesterContextType | undefined>(undefined);

export const SemesterProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const { userRole, user } = useAuth();
    const [activeSemester, setActiveSemester] = useState<SemesterRow | null>(null);
    const [activeAcademicYear, setActiveAcademicYear] = useState<AcademicYearRow | null>(null);
    const [semesters, setSemesters] = useState<SemesterWithYear[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const fetchSeqRef = useRef(0);

    const fetchSemestersData = useCallback(async () => {
        const seq = ++fetchSeqRef.current;
        setIsLoading(true);
        setError(null);
        try {
            const performFetch = async () => {
                // Fetch all semesters with academic year info
                const semestersQuery = supabase
                    .from('semesters')
                    .select('*, academic_years(*)')
                    .is('deleted_at', null);

                const { data: allSemesters, error: allSemestersError } =
                    typeof (semestersQuery as { order?: unknown }).order === 'function'
                        ? await (semestersQuery as unknown as { order: (column: string, options: { ascending: boolean }) => Promise<{ data: SemesterWithYear[] | null; error: { code?: string; message: string } | null }> })
                            .order('start_date', { ascending: false })
                        : await semestersQuery;

                // Find the active semester
                const { data: semesterData, error: semesterError } = await supabase
                    .from('semesters')
                    .select('*')
                    .eq('is_active', true)
                    .is('deleted_at', null)
                    .maybeSingle();

                return { allSemesters, allSemestersError, semesterData, semesterError };
            };

            let { allSemesters, allSemestersError, semesterData, semesterError } = await performFetch();
            if (seq !== fetchSeqRef.current) return;

            // Auto-Pilot Logic: Check if we need to initialize or switch semesters
            const isGlobalRole = userRole === 'admin' || userRole === 'kepala_madrasah' || userRole === 'waka_kesiswaan' || userRole === 'waka_kurikulum';
            if (isGlobalRole && !allSemestersError && !semesterError) {
                const { semesterType } = getCurrentAcademicTerm();
                const expectedTerm = semesterType === 'Ganjil' ? 'ganjil' : 'genap';
                const activeTerm = semesterData ? getSemesterTerm(semesterData.name, semesterData.start_date) : null;
                const isActiveCorrect = Boolean(semesterData) && activeTerm === expectedTerm;

                if (!allSemesters || allSemesters.length === 0 || !isActiveCorrect) {
                    logger.info('Auto-Pilot triggered: updating semesters...', undefined, 'SemesterContext');
                    const dataChanged = user ? await autoInitializeSemesters(user.id) : false;
                    if (seq !== fetchSeqRef.current) return;
                    if (dataChanged) {
                        // Re-fetch after auto generation
                        const newFetch = await performFetch();
                        if (seq !== fetchSeqRef.current) return;
                        allSemesters = newFetch.allSemesters;
                        allSemestersError = newFetch.allSemestersError;
                        semesterData = newFetch.semesterData;
                        semesterError = newFetch.semesterError;
                    }
                }
            }

            if (allSemestersError) {
                logger.error('Error fetching semesters', allSemestersError as unknown as Error, undefined, 'SemesterContext');
                setError(allSemestersError.message || 'Gagal memuat daftar semester.');
            } else {
                setSemesters((allSemesters as unknown as SemesterWithYear[]) ?? []);
            }

            if (semesterError) {
                if (semesterError.code !== 'PGRST116') {
                    logger.error('Error fetching active semester', semesterError as unknown as Error, undefined, 'SemesterContext');
                    setError(semesterError.message || 'Gagal memuat semester aktif.');
                }
                setActiveSemester(null);
                setActiveAcademicYear(null);
            } else if (!semesterData) {
                setActiveSemester(null);
                setActiveAcademicYear(null);
            } else {
                setActiveSemester(semesterData);

                // Guard null academic_year_id before querying academic_years
                if (!semesterData.academic_year_id) {
                    setActiveAcademicYear(null);
                } else {
                    const { data: yearData, error: yearError } = await supabase
                        .from('academic_years')
                        .select('*')
                        .eq('id', semesterData.academic_year_id)
                        .is('deleted_at', null)
                        .maybeSingle();

                    if (seq !== fetchSeqRef.current) return;

                    if (yearError) {
                        logger.error('Error fetching academic year', yearError as unknown as Error, undefined, 'SemesterContext');
                        setError(yearError.message || 'Gagal memuat tahun ajaran aktif.');
                        setActiveAcademicYear(null);
                    } else {
                        setActiveAcademicYear(yearData);
                    }
                }
            }
        } catch (err) {
            if (seq !== fetchSeqRef.current) return;
            logger.error('Unexpected error in fetchSemestersData', err as Error, undefined, 'SemesterContext');
            setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat semester.');
        } finally {
            if (seq === fetchSeqRef.current) {
                setIsLoading(false);
            }
        }
    }, [userRole, user]);

    useEffect(() => {
        fetchSemestersData();
    }, [fetchSemestersData]);

    const getSemesterByDate = useCallback((date: Date | string): SemesterWithYear | undefined => {
        const checkDate = parseLocalDate(date);
        if (Number.isNaN(checkDate.getTime())) return undefined;
        checkDate.setHours(0, 0, 0, 0);

        return semesters.find(s => {
            const start = parseLocalDate(s.start_date);
            const end = parseLocalDate(s.end_date);
            start.setHours(0, 0, 0, 0);
            end.setHours(23, 59, 59, 999);
            return checkDate >= start && checkDate <= end;
        });
    }, [semesters]);

    const isLocked = useCallback((idOrDate: string | Date): boolean => {
        if (idOrDate instanceof Date) {
            const semester = getSemesterByDate(idOrDate);
            return semester?.is_locked ?? false;
        }
        const trimmed = idOrDate.trim();
        if (DATE_ONLY_REGEX.test(trimmed) || ISO_DATETIME_REGEX.test(trimmed)) {
            const semester = getSemesterByDate(trimmed);
            return semester?.is_locked ?? false;
        }
        // Treat as semester UUID/ID
        const semester = semesters.find(s => s.id === trimmed);
        return semester?.is_locked ?? false;
    }, [semesters, getSemesterByDate]);

    const checkStudentAccess = useCallback((): StudentAccessPeriod => {
        if (!activeSemester) return { canAccess: true };
        return { canAccess: true };
    }, [activeSemester]);

    return (
        <SemesterContext.Provider value={{
            activeSemester,
            activeAcademicYear,
            currentSemesterId: activeSemester?.id || null,
            semesters,
            isLoading,
            error,
            refreshSemester: fetchSemestersData,
            checkStudentAccess,
            getSemesterByDate,
            isLocked
        }}>
            {children}
        </SemesterContext.Provider>
    );
};

export const useSemester = () => {
    const context = useContext(SemesterContext);
    if (context === undefined) {
        throw new Error('useSemester must be used within a SemesterProvider');
    }
    return context;
};

export const useOptionalSemester = () => {
    return useContext(SemesterContext);
};
