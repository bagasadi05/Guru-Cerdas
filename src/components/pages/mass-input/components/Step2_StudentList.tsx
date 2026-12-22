import React, { useMemo, useState, Suspense, lazy } from 'react';
import { Input } from '../../../ui/Input';
import { Checkbox } from '../../../ui/Checkbox';
import { SearchIcon, BarChartIcon } from '../../../Icons';
import { FilterPills } from './FilterPills';
import { StudentRow, InputMode, StudentFilter, AcademicRecordRow, ClassRow, AttitudeRecordRow, QuizPointRow } from '../types';
import { QUIZ_ACTIVITY_CATEGORIES, BINTANG_ATTITUDE_ASPECTS } from '../constants';
import { useGridNavigation } from '../../../../hooks/useGridNavigation';
import { useMediaQuery } from '../../../../hooks/useMediaQuery';
import { StudentSortControls, GroupHeader, sortStudents, groupStudents, SortField, SortDirection, GroupBy } from '../../../ui/StudentSortControls';
import { GradeDistributionMini } from '../../../ui/GradeDistributionChart';
import { BatchFillInput } from '../../../ui/BatchFillInput';
import { Step2_StudentTableRow, Step2_StudentMobileCard } from './Step2_StudentItems';

const LazyVoiceGradeModal = lazy(() =>
    import('./VoiceGradeModal').then((m) => ({ default: m.VoiceGradeModal }))
);
import { isSasAssessmentName } from '../hooks/mutations/useSubjectGradeMutation';
import { getTargetAvgRange } from '../../../../services/gradeAdjustmentService';
import type { StudentViolationStatus } from '../violationInsights';
import { Mic, ChevronDown, ChevronUp, Zap, Star, Sparkles } from 'lucide-react';

// Shared empty value so rows without records keep the same prop identity
// and React.memo can skip them.
const NO_RECORDS: QuizPointRow[] = [];

// Rows mounted up front, and how many more each time the user nears the end.
// "Semua Kelas" can hold 600+ students; mounting them all at once freezes
// low-end phones.
const ROW_BATCH = 60;

interface Step2_StudentListProps {
    mode: InputMode | null;
    searchTerm: string;
    setSearchTerm: (term: string) => void;
    filterOptions: { value: StudentFilter; label: string }[];
    studentFilter: StudentFilter;
    setStudentFilter: (filter: StudentFilter) => void;
    isLoadingStudents: boolean;
    students: StudentRow[];
    isAllSelected: boolean;
    handleSelectAllStudents: (checked: boolean) => void;
    selectedStudentIds: Set<string>;
    handleStudentSelect: (id: string) => void;
    scores: Record<string, string>;
    handleScoreChange: (id: string, value: string) => void;
    handleBatchScoreChange?: (newScores: Record<string, string>) => void;
    onScoreFieldFocus?: (studentId: string | null) => void;
    validationErrors?: Record<string, string>;
    existingGrades: AcademicRecordRow[] | undefined;
    subjectAllGrades?: AcademicRecordRow[] | undefined;
    academicPrintCategory?: 'ph' | 'sas';
    academicPrintAssessment?: string;
    existingAttitudeRecords?: AttitudeRecordRow[];
    attitudePoints?: number;
    attitudeCategory?: string;
    attitudeDate?: string;
    existingQuizPoints?: QuizPointRow[];
    quizInfo?: { name: string; category?: string; subject: string; date: string; points: number; max_points: number };
    classes?: ClassRow[];
    selectedClass?: string;
    kkm?: number;
    onClearRequest?: () => void;
    violationStatusMap?: Map<string, StudentViolationStatus>;
    isLocked?: boolean;
    studentsError?: unknown;
}

export const Step2_StudentList: React.FC<Step2_StudentListProps> = ({
    mode, searchTerm, setSearchTerm, filterOptions, studentFilter, setStudentFilter,
    isLoadingStudents, students, isAllSelected, handleSelectAllStudents,
    selectedStudentIds, handleStudentSelect, scores, handleScoreChange, handleBatchScoreChange, onScoreFieldFocus, validationErrors = {}, existingGrades, subjectAllGrades, academicPrintCategory = 'ph', academicPrintAssessment = '__ALL__',
    existingAttitudeRecords: _existingAttitudeRecords,
    attitudePoints: _attitudePoints = 1, attitudeCategory = 'Adab & Akhlak', attitudeDate,
    existingQuizPoints, quizInfo,
    classes, selectedClass, kkm = 75,
    onClearRequest,
    violationStatusMap,
    isLocked = false,
    studentsError,
}) => {
    // Sorting and Grouping State
    const [sortConfig, setSortConfig] = useState<{ field: SortField; direction: SortDirection }>({
        field: 'index',
        direction: 'asc',
    });
    const [groupBy, setGroupBy] = useState<GroupBy>('none');
    const [showStats, setShowStats] = useState(false);
    const [showBatchFill, setShowBatchFill] = useState(false);
    const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);

    // Apply sorting
    const sortedStudents = useMemo(() => {
        if (!students) return [];
        return sortStudents(students, scores, sortConfig, students);
    }, [students, scores, sortConfig]);

    // Apply grouping
    const groupedStudents = useMemo(() => {
        if (mode !== 'subject_grade') {
            return [{ title: 'Semua Siswa', students: sortedStudents, color: 'indigo' }];
        }
        // Pass the teacher's KKM so the "Tuntas (≥x)" headers match the value
        // configured in the panel instead of the helper's 75 default.
        return groupStudents(sortedStudents, scores, groupBy, kkm);
    }, [sortedStudents, scores, groupBy, mode, kkm]);

    // Navigation for inputs
    const flatStudentList = useMemo(() => {
        return groupedStudents.flatMap(group => group.students);
    }, [groupedStudents]);

    const gridNav = useGridNavigation<HTMLInputElement>(
        flatStudentList.length,
        {
            columnsPerRow: 1,
            enabled: mode === 'subject_grade'
        }
    );

    // useGridNavigation returns a fresh object every render; depend on the
    // stable callbacks so the row props below don't change on every render.
    const { registerRef: registerGridRef, handleKeyDown: handleGridKeyDown } = gridNav;
    const registerInputRef = React.useCallback((index: number, el: HTMLInputElement | null) => {
        if (el && el.offsetParent !== null) {
            registerGridRef(index, el);
        } else if (!el) {
            registerGridRef(index, null);
        }
    }, [registerGridRef]);

    const activeClassName = useMemo(
        () => classes?.find(c => c.id === selectedClass)?.name || '',
        [classes, selectedClass]
    );

    const activeKatrolRange = useMemo(
        () => getTargetAvgRange(activeClassName),
        [activeClassName]
    );

    const { academicDisplayMap, academicSummary } = useMemo(() => {
        const map = new Map<string, { text: string; hasGrade: boolean; entries: Array<{ name: string; score: number }> }>();
        const emptySummary = { assessmentCount: 0, gradedStudents: 0, belowKkmCount: 0, avgScore: 0 };
        if (mode !== 'academic_print' || !subjectAllGrades) {
            return { academicDisplayMap: map, academicSummary: emptySummary };
        }

        const filtered = subjectAllGrades.filter(r => {
            const name = r.assessment_name || '';
            const matchesCat = academicPrintCategory === 'sas' ? isSasAssessmentName(name) : !isSasAssessmentName(name);
            if (!matchesCat) return false;
            if (academicPrintAssessment && academicPrintAssessment !== '__ALL__') {
                return name === academicPrintAssessment;
            }
            return true;
        });

        const uniqueAssessments = new Set<string>();
        const allScores: number[] = [];
        let belowKkmCount = 0;

        const byStudent = new Map<string, Array<{ name: string; score: number }>>();
        filtered.forEach(r => {
            const name = r.assessment_name || '-';
            const score = Number(r.score);
            uniqueAssessments.add(name);
            if (Number.isFinite(score)) {
                allScores.push(score);
                if (score < kkm) belowKkmCount++;
            }
            const arr = byStudent.get(r.student_id) || [];
            arr.push({ name, score });
            byStudent.set(r.student_id, arr);
        });

        byStudent.forEach((entries, studentId) => {
            if (entries.length === 0) return;
            entries.sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true, sensitivity: 'base' }));
            const perAssessmentText = entries.map(e => `${e.name}: ${e.score}`).join(' · ');
            map.set(studentId, {
                text: academicPrintAssessment && academicPrintAssessment !== '__ALL__'
                    ? String(entries[0].score)
                    : perAssessmentText,
                hasGrade: true,
                entries,
            });
        });

        const avgScore = allScores.length > 0
            ? Math.round((allScores.reduce((a, b) => a + b, 0) / allScores.length) * 10) / 10
            : 0;

        return {
            academicDisplayMap: map,
            academicSummary: {
                assessmentCount: uniqueAssessments.size,
                gradedStudents: map.size,
                belowKkmCount,
                avgScore,
            },
        };
    }, [mode, subjectAllGrades, academicPrintCategory, academicPrintAssessment, kkm]);

    const isDesktop = useMediaQuery('(min-width: 768px)');

    const [renderLimit, setRenderLimit] = useState(ROW_BATCH);
    React.useEffect(() => {
        setRenderLimit(ROW_BATCH);
    }, [selectedClass, mode]);

    // Cut the groups down to the first `renderLimit` rows, keeping group order.
    const visibleGroups = useMemo(() => {
        const withTotals = groupedStudents.map((group) => ({ ...group, total: group.students.length }));
        if (flatStudentList.length <= renderLimit) return withTotals;
        let remaining = renderLimit;
        const result: typeof withTotals = [];
        for (const group of withTotals) {
            if (remaining <= 0) break;
            result.push({ ...group, students: group.students.slice(0, remaining) });
            remaining -= group.total;
        }
        return result;
    }, [groupedStudents, flatStudentList.length, renderLimit]);
    const hasMoreRows = flatStudentList.length > renderLimit;

    // Expand renderLimit automatically when keyboard navigation reaches the batch boundary
    const pendingFocusIndexRef = React.useRef<number | null>(null);
    React.useEffect(() => {
        if (pendingFocusIndexRef.current !== null && pendingFocusIndexRef.current < renderLimit) {
            const targetIdx = pendingFocusIndexRef.current;
            pendingFocusIndexRef.current = null;
            const raf = requestAnimationFrame(() => {
                gridNav.focusItem(targetIdx);
            });
            return () => cancelAnimationFrame(raf);
        }
    }, [renderLimit, gridNav]);

    const handleRowKeyDown = React.useCallback((e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
        if (
            mode === 'subject_grade' &&
            ((e.key === 'Enter' && !e.shiftKey) || e.key === 'ArrowDown') &&
            index + 1 >= renderLimit &&
            index + 1 < flatStudentList.length
        ) {
            e.preventDefault();
            pendingFocusIndexRef.current = index + 1;
            setRenderLimit((limit) => Math.min(flatStudentList.length, limit + ROW_BATCH));
            return;
        }
        if (
            mode === 'subject_grade' &&
            e.key === 'End' &&
            e.ctrlKey &&
            hasMoreRows
        ) {
            e.preventDefault();
            pendingFocusIndexRef.current = flatStudentList.length - 1;
            setRenderLimit(flatStudentList.length);
            return;
        }
        handleGridKeyDown(e, index);
    }, [mode, renderLimit, flatStudentList.length, hasMoreRows, handleGridKeyDown]);

    const loadMoreRef = React.useRef<HTMLDivElement | null>(null);
    React.useEffect(() => {
        const sentinel = loadMoreRef.current;
        if (!hasMoreRows || !sentinel || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setRenderLimit((limit) => limit + ROW_BATCH);
                }
            },
            { rootMargin: '600px 0px' },
        );
        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [hasMoreRows, renderLimit]);

    // Auto-focus the first input once per class/mode.
    const hasAutoFocusedRef = React.useRef(false);
    React.useEffect(() => {
        hasAutoFocusedRef.current = false;
    }, [selectedClass, mode]);

    React.useEffect(() => {
        if (mode !== 'subject_grade' || flatStudentList.length === 0) return;
        if (hasAutoFocusedRef.current) return;
        hasAutoFocusedRef.current = true;
        const timer = setTimeout(() => {
            gridNav.focusItem(0);
        }, 100);
        return () => clearTimeout(timer);
    }, [mode, selectedClass, flatStudentList.length, gridNav]);

    const classMap = useMemo(() => {
        const map = new Map<string, string>();
        if (classes) {
            classes.forEach(c => map.set(c.id, c.name));
        }
        return map;
    }, [classes]);

    const existingGradesMap = useMemo(() => {
        const map = new Map<string, AcademicRecordRow>();
        if (existingGrades) {
            existingGrades.forEach(g => map.set(g.student_id, g));
        }
        return map;
    }, [existingGrades]);

    const studentQuizPointsCountMap = useMemo(() => {
        const map = new Map<string, number>();
        if (!existingQuizPoints) return map;
        for (const q of existingQuizPoints) {
            map.set(q.student_id, (map.get(q.student_id) || 0) + (q.points || 1));
        }
        return map;
    }, [existingQuizPoints]);

    const quizDate = quizInfo?.date;
    const studentQuizTodayMap = useMemo(() => {
        const map = new Map<string, QuizPointRow[]>();
        if (!existingQuizPoints || !quizDate) return map;
        for (const q of existingQuizPoints) {
            if (q.quiz_date === quizDate) {
                const list = map.get(q.student_id) || [];
                list.push(q);
                map.set(q.student_id, list);
            }
        }
        return map;
    }, [existingQuizPoints, quizDate]);

    const quizCategory = quizInfo?.category;
    const activeQuizCategory = useMemo(() => {
        const catKey = quizCategory || 'bertanya';
        return QUIZ_ACTIVITY_CATEGORIES.find(c => c.value === catKey) || { value: catKey, label: 'Keaktifan', icon: '⭐', IconComponent: Star };
    }, [quizCategory]);

    const currentAttitudeDate = attitudeDate;
    const currentAttitudeCategory = attitudeCategory;

    const activeAttitudeCategory = useMemo(() => {
        const catKey = currentAttitudeCategory || 'Adab & Akhlak';
        return BINTANG_ATTITUDE_ASPECTS.find(c => c.value === catKey) || { value: catKey, label: 'Sikap', icon: '🌟', IconComponent: Sparkles, menunjang: 'Menunjang Aspek Sikap', defaultActivity: 'Adab & Kesantunan' };
    }, [currentAttitudeCategory]);

    const studentAttitudePointsCountMap = useMemo(() => {
        const map = new Map<string, number>();
        if (!existingQuizPoints) return map;
        for (const q of existingQuizPoints) {
            const isAttitude = !q.subject || BINTANG_ATTITUDE_ASPECTS.some(a => a.value === q.category);
            if (isAttitude) {
                map.set(q.student_id, (map.get(q.student_id) || 0) + (q.points || 1));
            }
        }
        return map;
    }, [existingQuizPoints]);

    const studentAttitudeTodayMap = useMemo(() => {
        const map = new Map<string, QuizPointRow[]>();
        if (!existingQuizPoints || !currentAttitudeDate) return map;
        for (const q of existingQuizPoints) {
            const isAttitude = !q.subject || BINTANG_ATTITUDE_ASPECTS.some(a => a.value === q.category);
            if (isAttitude && q.quiz_date === currentAttitudeDate) {
                const list = map.get(q.student_id) || [];
                list.push(q);
                map.set(q.student_id, list);
            }
        }
        return map;
    }, [existingQuizPoints, currentAttitudeDate]);

    const globalIndexMap = useMemo(() => {
        const map = new Map<string, number>();
        flatStudentList.forEach((st, idx) => map.set(st.id, idx));
        return map;
    }, [flatStudentList]);

    return (
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex flex-col overflow-hidden shadow-sm animate-fade-in-right">
            {/* Header with Search, Filters, and Tools */}
            <div className="p-3.5 sm:p-5 border-b border-slate-200/80 dark:border-slate-800 flex-shrink-0 space-y-3 bg-slate-50/70 dark:bg-slate-800/40">
                {/* Row 1: Search + Voice Dictation + Quick Stats */}
                <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0 group">
                        <SearchIcon className="w-4 h-4 text-brand-600 dark:text-brand-300 absolute top-1/2 left-3 -translate-y-1/2 transition-colors group-focus-within:text-brand-500" />
                        <Input
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            placeholder="Cari nama siswa..."
                            className="pl-9 sm:pl-10 pr-3 w-full h-10 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-white rounded-xl placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-brand-500 focus:border-brand-500 transition-all text-xs sm:text-sm"
                        />
                    </div>

                    {mode === 'subject_grade' && (
                        <button
                            type="button"
                            onClick={() => setIsVoiceModalOpen(true)}
                            disabled={isLocked}
                            className="flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] h-11 sm:h-10 px-3 sm:px-3.5 rounded-xl text-xs sm:text-sm font-bold transition-all bg-brand-600 hover:bg-brand-700 text-white shadow-sm shadow-brand-600/20 active:scale-95 flex-shrink-0 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
                            title={isLocked ? 'Semester dikunci' : 'Input nilai menggunakan suara (Dikte)'}
                        >
                            <Mic className="w-3.5 h-3.5 text-brand-100" />
                            <span className="whitespace-nowrap">Dikte</span>
                            <span className="hidden md:inline whitespace-nowrap">Suara</span>
                        </button>
                    )}

                    {mode === 'academic_print' && students && students.length > 0 && (
                        <button
                            type="button"
                            onClick={() => handleSelectAllStudents(!isAllSelected)}
                            className={`flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] h-11 sm:h-10 px-3 sm:px-3.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex-shrink-0 border ${
                                isAllSelected
                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700/80 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                            title={isAllSelected ? 'Batalkan pilihan semua siswa' : 'Pilih semua siswa untuk cetak PDF'}
                        >
                            <span className="whitespace-nowrap">{isAllSelected ? 'Batal Pilih' : 'Pilih Semua'}</span>
                        </button>
                    )}

                    {mode === 'subject_grade' && (
                        <button
                            type="button"
                            onClick={() => setShowStats(!showStats)}
                            className={`flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] h-11 sm:h-10 px-3 sm:px-3.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 ${
                                showStats
                                    ? 'bg-emerald-600 text-white shadow-sm'
                                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 shadow-sm'
                            }`}
                            title="Grafik Statistik Nilai"
                        >
                            <BarChartIcon className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline whitespace-nowrap">Statistik</span>
                        </button>
                    )}
                </div>

                {/* Row 2: Filter Pills + Quick-fill Batch Edit Toggle */}
                <div className="flex items-center justify-between gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1 py-0.5">
                    <FilterPills options={filterOptions} currentValue={studentFilter} onFilterChange={setStudentFilter} />

                    {mode === 'subject_grade' && students && students.length > 0 && (
                        <button
                            type="button"
                            onClick={() => setShowBatchFill(prev => !prev)}
                            disabled={isLocked}
                            className={`flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-3 py-2 sm:py-1.5 text-xs font-bold rounded-full transition-all flex-shrink-0 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                                showBatchFill
                                    ? 'bg-amber-500 text-white shadow-sm'
                                    : 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 hover:bg-amber-100 dark:hover:bg-amber-500/20'
                            }`}
                            title={isLocked ? 'Semester dikunci' : 'Isi nilai massal sekaligus'}
                        >
                            <Zap className={`w-3.5 h-3.5 shrink-0 ${showBatchFill ? 'text-white' : 'text-amber-500'}`} />
                            <span className="whitespace-nowrap">Isi Massal</span>
                            {showBatchFill ? <ChevronUp className="w-3 h-3 ml-0.5" /> : <ChevronDown className="w-3 h-3 ml-0.5" />}
                        </button>
                    )}
                </div>

                {/* Compact Academic Summary Strip for Cetak Nilai Akademik */}
                {mode === 'academic_print' && students && students.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                        <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Penilaian</p>
                            <p className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                                {academicSummary.assessmentCount} {academicPrintCategory === 'sas' ? 'SAS/SAT' : 'PH'}
                            </p>
                        </div>
                        <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Rata-rata Asli</p>
                            <p className={`text-sm font-extrabold tabular-nums mt-0.5 ${academicSummary.avgScore >= kkm ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                {academicSummary.avgScore > 0 ? academicSummary.avgScore : '-'}
                            </p>
                        </div>
                        <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Di Bawah KKM ({kkm})</p>
                            <p className={`text-sm font-extrabold tabular-nums mt-0.5 ${academicSummary.belowKkmCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                {academicSummary.belowKkmCount > 0 ? `${academicSummary.belowKkmCount} nilai` : 'Semua Tuntas'}
                            </p>
                        </div>
                        <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Batas Katrol</p>
                            <p className="text-sm font-extrabold text-sky-600 dark:text-sky-400 tabular-nums mt-0.5">
                                {activeKatrolRange.min}–{activeKatrolRange.max}
                            </p>
                        </div>
                    </div>
                )}

                {/* Collapsible Batch Fill Bar */}
                {showBatchFill && mode === 'subject_grade' && (
                    <div className="animate-fade-in-down">
                        <BatchFillInput
                            students={students}
                            scores={scores}
                            onApply={(score) => {
                                if (handleBatchScoreChange) {
                                    const batch: Record<string, string> = {};
                                    students.forEach(s => { batch[s.id] = score; });
                                    handleBatchScoreChange(batch);
                                } else {
                                    students.forEach(s => handleScoreChange(s.id, score));
                                }
                            }}
                            onClearRequest={onClearRequest}
                            onClose={() => setShowBatchFill(false)}
                        />
                    </div>
                )}

                {/* Row 3: Sorting & Grouping Controls */}
                {mode === 'subject_grade' && students && students.length > 0 && (
                    <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800">
                        <StudentSortControls
                            sortConfig={sortConfig}
                            onSortChange={setSortConfig}
                            groupBy={groupBy}
                            onGroupByChange={setGroupBy}
                            showGrouping={true}
                        />
                    </div>
                )}

                {/* Mini Stats Display */}
                {showStats && mode === 'subject_grade' && (
                    <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 animate-fade-in-down">
                        <GradeDistributionMini scores={scores} kkm={kkm} />
                    </div>
                )}
            </div>

            <div className="flex-grow overflow-y-auto p-4 custom-scrollbar">
                {isLoadingStudents ? (
                    <div className="flex flex-col items-center justify-center h-64 text-brand-600 dark:text-brand-200">
                        <div className="w-10 h-10 border-4 border-brand-500 border-t-transparent rounded-full animate-spin mb-4"></div>
                        <p className="text-sm font-medium">Memuat data siswa...</p>
                    </div>
                ) : studentsError ? (
                    <div role="alert" className="flex flex-col items-center justify-center h-64 px-4 text-center text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40 rounded-2xl">
                        <p className="text-base font-bold">Gagal memuat data siswa.</p>
                        <p className="text-xs sm:text-sm opacity-80 mt-1 max-w-md">
                            {studentsError instanceof Error ? studentsError.message : 'Periksa koneksi internet Anda lalu coba muat ulang halaman.'}
                        </p>
                    </div>
                ) : students && students.length > 0 ? (
                    <>
                        {isDesktop ? (
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm border-separate border-spacing-y-2" aria-label="Tabel Input Nilai Siswa">
                                <thead>
                                    <tr className="text-slate-600 dark:text-slate-300">
                                        <th className="p-3.5 text-left w-14 font-extrabold tracking-wider uppercase text-[11px] bg-slate-100/80 dark:bg-slate-800/70 rounded-l-xl border-y border-l border-slate-200/80 dark:border-slate-700/80">
                                            <Checkbox
                                                checked={isAllSelected}
                                                onChange={e => handleSelectAllStudents(e.target.checked)}
                                                aria-label="Pilih semua siswa"
                                                className="border-slate-300 dark:border-white/30 data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600"
                                            />
                                        </th>
                                        <th className="p-3.5 text-center w-12 font-extrabold tracking-wider uppercase text-[11px] bg-slate-100/80 dark:bg-slate-800/70 border-y border-slate-200/80 dark:border-slate-700/80">No.</th>
                                        <th className="p-3.5 text-left font-extrabold tracking-wider uppercase text-[11px] bg-slate-100/80 dark:bg-slate-800/70 border-y border-slate-200/80 dark:border-slate-700/80">Nama Siswa</th>
                                        <th className={`p-3.5 text-left font-extrabold tracking-wider uppercase text-[11px] bg-slate-100/80 dark:bg-slate-800/70 rounded-r-xl border-y border-r border-slate-200/80 dark:border-slate-700/80 ${mode === 'subject_grade' ? 'w-80 min-w-[280px]' : mode === 'attitude' || mode === 'quiz' ? 'w-80 min-w-[280px]' : ''}`}>
                                            {mode === 'subject_grade' ? 'Input Nilai' : mode === 'attitude' ? 'Apresiasi Sikap (BINTANG)' : mode === 'quiz' ? 'Poin Keaktifan (BINTANG)' : mode === 'academic_print' ? 'Nilai Saat Ini' : 'Status Pilihan'}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleGroups.map((group) => (
                                        <React.Fragment key={group.title}>
                                            {groupBy !== 'none' && (
                                                <tr>
                                                    <td colSpan={4} className="pt-4 pb-2">
                                                        <GroupHeader title={group.title} count={group.total} color={group.color} />
                                                    </td>
                                                </tr>
                                            )}
                                            {group.students.map((s: StudentRow) => {
                                                const globalIndex = globalIndexMap.get(s.id) ?? 0;
                                                const isSelected = selectedStudentIds.has(s.id);
                                                const rawScore = scores[s.id] || '';
                                                const hasScore = mode === 'subject_grade' && rawScore.trim() !== '';

                                                return (
                                                    <Step2_StudentTableRow
                                                        key={s.id}
                                                        student={s}
                                                        globalIndex={globalIndex}
                                                        isSelected={isSelected}
                                                        hasScore={hasScore}
                                                        rawScore={rawScore}
                                                        kkm={kkm}
                                                        mode={mode}
                                                        gradeRecord={existingGradesMap.get(s.id)}
                                                        academicDisplayText={academicDisplayMap.get(s.id)?.text}
                                                        academicHasGrade={academicDisplayMap.get(s.id)?.hasGrade}
                                                        academicEntries={academicDisplayMap.get(s.id)?.entries}
                                                        katrolMax={activeKatrolRange.max}
                                                        classNameLabel={selectedClass === 'all' && classes ? (classMap.get(s.class_id || '') || 'Unknown Class') : undefined}
                                                        studentQuizPoints={studentQuizPointsCountMap.get(s.id) || 0}
                                                        todayQuizRecords={studentQuizTodayMap.get(s.id) || NO_RECORDS}
                                                        studentAttitudePoints={studentAttitudePointsCountMap.get(s.id) || 0}
                                                        todayAttitudeRecords={studentAttitudeTodayMap.get(s.id) || NO_RECORDS}
                                                        activeAttitudeCategory={activeAttitudeCategory}
                                                        activeQuizCategory={activeQuizCategory}
                                                        validationError={validationErrors[s.id]}
                                                violationRecordedOnDate={violationStatusMap?.get(s.id)?.recordedOnDate}
                                                violationSemesterPoints={violationStatusMap?.get(s.id)?.semesterPoints}
                                                        onSelect={handleStudentSelect}
                                                        onScoreChange={handleScoreChange}
                                                        onScoreFocus={onScoreFieldFocus}
                                                        registerInputRef={registerInputRef}
                                                        onKeyDown={handleRowKeyDown}
                                                        isLocked={isLocked}
                                                    />
                                                );
                                            })}
                                        </React.Fragment>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        ) : (
                        <div className="space-y-4">
                            {visibleGroups.map((group) => (
                                <React.Fragment key={group.title}>
                                    {groupBy !== 'none' && (
                                        <GroupHeader title={group.title} count={group.total} color={group.color} />
                                    )}
                                    {group.students.map((s: StudentRow) => {
                                        const globalIndex = globalIndexMap.get(s.id) ?? 0;
                                        const isSelected = selectedStudentIds.has(s.id);
                                        const rawScore = scores[s.id] || '';
                                        const hasScore = mode === 'subject_grade' && rawScore.trim() !== '';

                                        return (
                                            <Step2_StudentMobileCard
                                                key={s.id}
                                                student={s}
                                                globalIndex={globalIndex}
                                                isSelected={isSelected}
                                                hasScore={hasScore}
                                                rawScore={rawScore}
                                                kkm={kkm}
                                                mode={mode}
                                                gradeRecord={existingGradesMap.get(s.id)}
                                                academicDisplayText={academicDisplayMap.get(s.id)?.text}
                                                academicHasGrade={academicDisplayMap.get(s.id)?.hasGrade}
                                                academicEntries={academicDisplayMap.get(s.id)?.entries}
                                                katrolMax={activeKatrolRange.max}
                                                classNameLabel={selectedClass === 'all' && classes ? (classMap.get(s.class_id || '') || 'Unknown') : undefined}
                                                studentQuizPoints={studentQuizPointsCountMap.get(s.id) || 0}
                                                todayQuizRecords={studentQuizTodayMap.get(s.id) || NO_RECORDS}
                                                studentAttitudePoints={studentAttitudePointsCountMap.get(s.id) || 0}
                                                todayAttitudeRecords={studentAttitudeTodayMap.get(s.id) || NO_RECORDS}
                                                activeAttitudeCategory={activeAttitudeCategory}
                                                activeQuizCategory={activeQuizCategory}
                                                validationError={validationErrors[s.id]}
                                                violationRecordedOnDate={violationStatusMap?.get(s.id)?.recordedOnDate}
                                                violationSemesterPoints={violationStatusMap?.get(s.id)?.semesterPoints}
                                                onSelect={handleStudentSelect}
                                                onScoreChange={handleScoreChange}
                                                onScoreFocus={onScoreFieldFocus}
                                                registerInputRef={registerInputRef}
                                                onKeyDown={handleRowKeyDown}
                                                isLocked={isLocked}
                                            />
                                        );
                                    })}
                                </React.Fragment>
                            ))}
                        </div>
                        )}
                        {hasMoreRows && (
                            <div ref={loadMoreRef} className="py-4 text-center text-xs text-slate-400 dark:text-slate-500">
                                Memuat siswa lainnya… ({renderLimit} dari {flatStudentList.length})
                            </div>
                        )}
                    </>
                ) : (
                    <div className="flex flex-col items-center justify-center h-64 text-slate-400 dark:text-brand-200/60">
                        <SearchIcon className="w-12 h-12 mb-4 opacity-50" />
                        <p className="text-lg">Tidak ada siswa ditemukan.</p>
                        <p className="text-sm opacity-70">Coba ubah kata kunci atau filter.</p>
                    </div>
                )}
            </div>

            {/* Voice Grade Input Modal */}
            {mode === 'subject_grade' && isVoiceModalOpen && (
                <Suspense fallback={null}>
                    <LazyVoiceGradeModal
                        isOpen={isVoiceModalOpen}
                        onClose={() => setIsVoiceModalOpen(false)}
                        students={flatStudentList}
                        scores={scores}
                        onScoreChange={handleScoreChange}
                        kkm={kkm}
                    />
                </Suspense>
            )}
        </div>
    );
};
