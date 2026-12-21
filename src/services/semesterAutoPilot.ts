import { supabase } from './supabase';
import { logger } from './logger';
import { getSemesterTerm } from '../utils/semesterUtils';

/**
 * Helper to determine current academic year name and active semester based on date.
 * Indonesian Academic Year starts in July (Ganjil) and second half starts in January (Genap).
 */
export function getCurrentAcademicTerm(date: Date = new Date()) {
    const month = date.getMonth(); // 0-indexed, 0 = Jan, 6 = Jul
    const year = date.getFullYear();

    let academicYearName = '';
    let semesterType: 'Ganjil' | 'Genap' = 'Ganjil';
    let semesterNumber = 1;

    // July (6) to December (11) -> Ganjil
    if (month >= 6) {
        academicYearName = `${year}/${year + 1}`;
        semesterType = 'Ganjil';
        semesterNumber = 1;
    } else {
        // January (0) to June (5) -> Genap
        academicYearName = `${year - 1}/${year}`;
        semesterType = 'Genap';
        semesterNumber = 2;
    }

    return { academicYearName, semesterType, semesterNumber, date };
}

let inFlightAutoInit: Promise<boolean> | null = null;

async function runAutoInitializeSemesters(userId: string): Promise<boolean> {
    try {
        const { academicYearName, semesterType } = getCurrentAcademicTerm();
        const targetTerm = semesterType === 'Ganjil' ? 'ganjil' : 'genap';
        let dataChanged = false;

        // 1. Check/Create Academic Year
        const { data: existingAcademicYear, error: ayError } = await supabase
            .from('academic_years')
            .select('id, name, start_date, end_date, is_active')
            .eq('name', academicYearName)
            .is('deleted_at', null)
            .maybeSingle();

        if (ayError && ayError.code !== 'PGRST116') {
            logger.error('Error fetching academic year in AutoPilot', ayError as Error, undefined, 'SemesterAutoPilot');
            return false;
        }

        let academicYear = existingAcademicYear;
        const startYear = parseInt(academicYearName.split('/')[0], 10);

        if (!academicYear) {
            const { data: newAy, error: createAyError } = await supabase
                .from('academic_years')
                .insert({
                    name: academicYearName,
                    start_date: `${startYear}-07-01`,
                    end_date: `${startYear + 1}-06-30`,
                    is_active: false,
                    user_id: userId
                })
                .select('id, name, start_date, end_date, is_active')
                .single();

            if (createAyError || !newAy) {
                logger.error('Failed to auto-create academic year', (createAyError ?? new Error('No academic year returned')) as Error, undefined, 'SemesterAutoPilot');
                return false;
            }
            academicYear = newAy;
            dataChanged = true;
        }

        // 2. Check/Create Semesters for this Academic Year
        const { data: existingSemesters, error: esError } = await supabase
            .from('semesters')
            .select('id, name, semester_number, start_date, end_date, is_active, academic_year_id')
            .eq('academic_year_id', academicYear.id)
            .is('deleted_at', null);

        if (esError) {
            logger.error('Error fetching semesters in AutoPilot', esError as Error, undefined, 'SemesterAutoPilot');
            return dataChanged;
        }

        // Ensure Ganjil exists (match by normalized term/dates)
        const ganjilExists = existingSemesters?.find(
            s => s.semester_number === 1 || getSemesterTerm(s.name, s.start_date) === 'ganjil'
        );
        let ganjilId = ganjilExists?.id;
        if (!ganjilExists) {
            const { data: newGanjil, error: gError } = await supabase
                .from('semesters')
                .insert({
                    academic_year_id: academicYear.id,
                    name: 'Ganjil',
                    semester_number: 1,
                    start_date: `${startYear}-07-01`,
                    end_date: `${startYear}-12-31`,
                    is_active: false,
                    is_locked: false,
                    user_id: userId
                })
                .select('id')
                .single();
            if (gError) {
                logger.error('Failed to auto-create Ganjil semester', gError as Error, undefined, 'SemesterAutoPilot');
                return dataChanged;
            }
            if (newGanjil) {
                ganjilId = newGanjil.id;
                dataChanged = true;
            }
        }

        // Ensure Genap exists (match by normalized term/dates)
        const genapExists = existingSemesters?.find(
            s => s.semester_number === 2 || getSemesterTerm(s.name, s.start_date) === 'genap'
        );
        let genapId = genapExists?.id;
        if (!genapExists) {
            const { data: newGenap, error: geError } = await supabase
                .from('semesters')
                .insert({
                    academic_year_id: academicYear.id,
                    name: 'Genap',
                    semester_number: 2,
                    start_date: `${startYear + 1}-01-01`,
                    end_date: `${startYear + 1}-06-30`,
                    is_active: false,
                    is_locked: false,
                    user_id: userId
                })
                .select('id')
                .single();
            if (geError) {
                logger.error('Failed to auto-create Genap semester', geError as Error, undefined, 'SemesterAutoPilot');
                return dataChanged;
            }
            if (newGenap) {
                genapId = newGenap.id;
                dataChanged = true;
            }
        }

        // 3. Ensure the correct semester is active via atomic activate_semester RPC
        const targetActiveId = targetTerm === 'ganjil' ? ganjilId : genapId;
        if (!targetActiveId) {
            return dataChanged;
        }

        const { data: activeSemesters, error: activeError } = await supabase
            .from('semesters')
            .select('id')
            .eq('is_active', true)
            .is('deleted_at', null);

        if (activeError) {
            logger.error('Error checking active semesters in AutoPilot', activeError as Error, undefined, 'SemesterAutoPilot');
            return dataChanged;
        }

        const activeIds = activeSemesters?.map(s => s.id) || [];
        const needsSwitch = !activeIds.includes(targetActiveId) || activeIds.length !== 1 || !academicYear.is_active;

        if (needsSwitch) {
            const { error: rpcError } = await supabase.rpc('activate_semester', {
                p_semester_id: targetActiveId,
                p_year_id: academicYear.id,
            });
            if (rpcError) {
                logger.error('Failed to activate semester via RPC in AutoPilot', rpcError as Error, undefined, 'SemesterAutoPilot');
                return dataChanged;
            }
            dataChanged = true;
        }

        return dataChanged;
    } catch (error) {
        logger.error('Unexpected error in semester AutoPilot', error as Error, undefined, 'SemesterAutoPilot');
        return false;
    }
}

/**
 * Checks if the database has the current semester, if not, it automatically generates it.
 * Should only be called by an Admin/Global role to avoid RLS issues.
 */
export async function autoInitializeSemesters(userId: string): Promise<boolean> {
    if (inFlightAutoInit) {
        return inFlightAutoInit;
    }

    inFlightAutoInit = runAutoInitializeSemesters(userId).finally(() => {
        inFlightAutoInit = null;
    });

    return inFlightAutoInit;
}
