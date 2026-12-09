import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
import { Input } from './Input';
import {
    calculateFormulaScore,
    analyzeAndAdjustGradesWithAI,
    AIStudentAdjustment,
    getTargetAvgRange
} from '../../services/gradeAdjustmentService';
import { parseScore } from '../pages/mass-input/hooks/mutations/useSubjectGradeMutation';
import { useToast } from '../../hooks/useToast';
import { useAuth } from '../../hooks/useAuth';
import { exportGradesWithTemplate } from '../../utils/gradeExporter';
import { logger } from '../../services/logger';
import {
    SparklesIcon,
    PrinterIcon,
    FileSpreadsheetIcon,
    SaveIcon,
    PlayCircleIcon,
    RefreshCwIcon
} from '../Icons';

interface UnifiedGradeAdjustmentModalProps {
    isOpen: boolean;
    onClose: () => void;
    students: Array<{ id: string; name: string; nis?: string | null; nisn?: string | null }>;
    scores: Record<string, string>; // original inputted scores for single assessment
    onApply: (finalScores: Record<string, string>) => void | Promise<void>;
    kkm?: number;
    subject: string;
    assessmentName: string;
    className: string;
    semesterLabel?: string;
    saveLabel?: string;
    availableAssessments?: string[];
    onAssessmentChange?: (name: string) => void;
    /** Map of assessmentName -> { [studentId]: scoreString } for Multi-PH matrix view */
    multiAssessmentScores?: Record<string, Record<string, string>>;
    /** Callback to save all assessments at once in Multi-PH matrix view */
    onApplyMulti?: (finalScoresByAssessment: Record<string, Record<string, string>>) => void | Promise<void>;
    academicCategory?: 'ph' | 'sas';
}

interface CellData {
    hasScore: boolean;
    original: number | null;
    formula: number | null;
    ai: number | null;
    aiRationale: string;
}

export const UnifiedGradeAdjustmentModal: React.FC<UnifiedGradeAdjustmentModalProps> = ({
    isOpen,
    onClose,
    students,
    scores,
    onApply,
    kkm = 75,
    subject,
    assessmentName,
    className,
    semesterLabel = 'Semester Ganjil',
    saveLabel = 'Terapkan & Simpan Nilai',
    availableAssessments,
    onAssessmentChange,
    multiAssessmentScores,
    onApplyMulti,
    academicCategory = 'ph',
}) => {
    const toast = useToast();
    const { user } = useAuth();
    const [isExporting, setIsExporting] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [aiProgressText, setAiProgressText] = useState<string>('');
    const aiRequestIdRef = useRef(0);
    const isOpenRef = useRef(isOpen);

    useEffect(() => {
        isOpenRef.current = isOpen;
    }, [isOpen]);

    // Batas nilai katrol: Kelas 1-3 = 81-98, Kelas 4-6 = 84-98
    const targetAvgRange = useMemo(() => getTargetAvgRange(className), [className]);

    const assessmentsList = useMemo(() => {
        if (availableAssessments && availableAssessments.length > 0) {
            return availableAssessments;
        }
        return assessmentName && assessmentName !== '__ALL__' ? [assessmentName] : [];
    }, [availableAssessments, assessmentName]);

    const isMultiMode = useMemo(() => {
        return (
            assessmentName === '__ALL__' &&
            assessmentsList.length > 1 &&
            Boolean(multiAssessmentScores)
        );
    }, [assessmentName, assessmentsList.length, multiAssessmentScores]);

    const categoryLabel = academicCategory === 'sas' ? 'SAS / SAT' : 'PH';

    // Excel formula configuration: Score * weight + constant (string inputs so typing decimals never jumps)
    const [weightInput, setWeightInput] = useState<string>('0.6');
    const [constantInput, setConstantInput] = useState<string>('40');

    const weight = useMemo(() => {
        const parsed = parseFloat(weightInput.replace(',', '.'));
        return Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : 0;
    }, [weightInput]);

    const constant = useMemo(() => {
        const parsed = parseFloat(constantInput.replace(',', '.'));
        return Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : 0;
    }, [constantInput]);

    // AI Adjustment state (single & multi)
    const [aiAdjustments, setAiAdjustments] = useState<AIStudentAdjustment[]>([]);
    const [multiAiAdjustments, setMultiAiAdjustments] = useState<Record<string, AIStudentAdjustment[]>>({});
    const [classAnalysis, setClassAnalysis] = useState<string>('');
    const [isAiLoading, setIsAiLoading] = useState<boolean>(false);

    // Default to 'formula' so Excel formula calculation immediately reflects in Nilai Akhir
    const [activeScenario, setActiveScenario] = useState<'original' | 'formula' | 'ai'>('formula');

    // Final scores to save (single mode & multi mode)
    const [finalScores, setFinalScores] = useState<Record<string, string>>({});
    const [multiFinalScores, setMultiFinalScores] = useState<Record<string, Record<string, string>>>({});

    // Track manual overrides (single: studentId; multi: `${assessName}::${studentId}`)
    const [manualOverrides, setManualOverrides] = useState<Set<string>>(new Set());

    const aiAdjustmentById = useMemo(() => {
        return new Map(aiAdjustments.map(a => [a.student_id, a]));
    }, [aiAdjustments]);

    const multiAiAdjustmentByKey = useMemo(() => {
        const map = new Map<string, AIStudentAdjustment>();
        Object.entries(multiAiAdjustments).forEach(([assessName, list]) => {
            list.forEach(adj => {
                map.set(`${assessName}::${adj.student_id}`, adj);
            });
        });
        return map;
    }, [multiAiAdjustments]);

    // Single-assessment list data (strictly clamped to targetAvgRange.min - targetAvgRange.max)
    const listData = useMemo(() => {
        const activeScoreSource =
            !isMultiMode && multiAssessmentScores && multiAssessmentScores[assessmentName]
                ? multiAssessmentScores[assessmentName]
                : scores;

        return students.map((s, index) => {
            const parsedOriginal = parseScore(activeScoreSource[s.id]);
            const hasScore = parsedOriginal !== null && parsedOriginal >= 0 && parsedOriginal <= 100;
            const original = hasScore ? parsedOriginal : null;
            const formula = hasScore
                ? calculateFormulaScore(parsedOriginal, weight, constant, targetAvgRange.min, targetAvgRange.max)
                : null;
            const aiData = hasScore ? aiAdjustmentById.get(s.id) : undefined;
            const aiVal = hasScore ? (aiData ? aiData.ai_score : formula) : null;
            const aiRationale = aiData ? aiData.rationale : '';

            return {
                id: s.id,
                name: s.name,
                nis: s.nis ?? '',
                nisn: s.nisn ?? '',
                hasScore,
                original,
                formula,
                ai: aiVal,
                aiRationale,
                index: index + 1
            };
        });
    }, [students, scores, multiAssessmentScores, assessmentName, isMultiMode, weight, constant, aiAdjustmentById, targetAvgRange]);

    // Multi-assessment matrix data (all PH / SAS columns simultaneously)
    const multiListData = useMemo(() => {
        if (!isMultiMode || !multiAssessmentScores) return [];

        return students.map((s, index) => {
            const assessments: Record<string, CellData> = {};
            assessmentsList.forEach(assessName => {
                const rawVal = multiAssessmentScores[assessName]?.[s.id];
                const parsedOriginal = parseScore(rawVal);
                const hasScore = parsedOriginal !== null && parsedOriginal >= 0 && parsedOriginal <= 100;
                const original = hasScore ? parsedOriginal : null;
                const formula = hasScore
                    ? calculateFormulaScore(parsedOriginal, weight, constant, targetAvgRange.min, targetAvgRange.max)
                    : null;
                const aiData = hasScore ? multiAiAdjustmentByKey.get(`${assessName}::${s.id}`) : undefined;
                const aiVal = hasScore ? (aiData ? aiData.ai_score : formula) : null;
                const aiRationale = aiData ? aiData.rationale : '';

                assessments[assessName] = {
                    hasScore,
                    original,
                    formula,
                    ai: aiVal,
                    aiRationale,
                };
            });

            return {
                id: s.id,
                name: s.name,
                nis: s.nis ?? '',
                nisn: s.nisn ?? '',
                index: index + 1,
                assessments,
            };
        });
    }, [isMultiMode, multiAssessmentScores, students, assessmentsList, weight, constant, targetAvgRange, multiAiAdjustmentByKey]);

    // Sync finalScores (single mode) when modal opens or scenario/formula changes
    useEffect(() => {
        if (!isOpen || isMultiMode) return;

        setFinalScores(prev => {
            const next: Record<string, string> = {};
            listData.forEach(item => {
                if (manualOverrides.has(item.id)) {
                    next[item.id] = prev[item.id] !== undefined ? prev[item.id] : (item.original !== null ? String(item.original) : '');
                    return;
                }
                if (!item.hasScore) {
                    next[item.id] = '';
                    return;
                }
                if (activeScenario === 'original') {
                    next[item.id] = item.original !== null ? String(item.original) : '';
                } else if (activeScenario === 'formula') {
                    next[item.id] = item.formula !== null ? String(item.formula) : '';
                } else if (activeScenario === 'ai') {
                    next[item.id] = item.ai !== null ? String(item.ai) : '';
                }
            });
            return next;
        });
    }, [isOpen, isMultiMode, activeScenario, listData, manualOverrides]);

    // Sync multiFinalScores (multi mode) when modal opens or scenario/formula changes
    useEffect(() => {
        if (!isOpen || !isMultiMode) return;

        setMultiFinalScores(prev => {
            const next: Record<string, Record<string, string>> = {};
            assessmentsList.forEach(assessName => {
                next[assessName] = {};
                multiListData.forEach(student => {
                    const cell = student.assessments[assessName];
                    const overrideKey = `${assessName}::${student.id}`;
                    if (manualOverrides.has(overrideKey)) {
                        const prevVal = prev[assessName]?.[student.id];
                        next[assessName][student.id] = prevVal !== undefined ? prevVal : (cell?.original !== null ? String(cell.original) : '');
                        return;
                    }
                    if (!cell || !cell.hasScore) {
                        next[assessName][student.id] = '';
                        return;
                    }
                    if (activeScenario === 'original') {
                        next[assessName][student.id] = cell.original !== null ? String(cell.original) : '';
                    } else if (activeScenario === 'formula') {
                        next[assessName][student.id] = cell.formula !== null ? String(cell.formula) : '';
                    } else if (activeScenario === 'ai') {
                        next[assessName][student.id] = cell.ai !== null ? String(cell.ai) : '';
                    }
                });
            });
            return next;
        });
    }, [isOpen, isMultiMode, activeScenario, multiListData, assessmentsList, manualOverrides]);

    // Reset AI & manual overrides when switching assessment pill inside modal
    useEffect(() => {
        if (!isOpen) return;
        aiRequestIdRef.current += 1;
        setAiAdjustments([]);
        setMultiAiAdjustments({});
        setClassAnalysis('');
        setManualOverrides(new Set());
        setIsAiLoading(false);
        setAiProgressText('');
        setActiveScenario(prev => (prev === 'ai' ? 'formula' : prev));
    }, [assessmentName, isOpen]);

    // Reset settings when modal closes
    useEffect(() => {
        if (!isOpen) {
            aiRequestIdRef.current += 1;
            setAiAdjustments([]);
            setMultiAiAdjustments({});
            setClassAnalysis('');
            setActiveScenario('formula');
            setManualOverrides(new Set());
            setFinalScores({});
            setMultiFinalScores({});
            setIsAiLoading(false);
            setAiProgressText('');
        }
    }, [isOpen]);

    // Calculate class averages & passing stats for the preview header
    const stats = useMemo(() => {
        const values: number[] = [];
        if (isMultiMode) {
            Object.values(multiFinalScores).forEach(assessMap => {
                Object.values(assessMap).forEach(v => {
                    const parsed = parseScore(v);
                    if (parsed !== null) values.push(parsed);
                });
            });
        } else {
            Object.values(finalScores).forEach(v => {
                const parsed = parseScore(v);
                if (parsed !== null) values.push(parsed);
            });
        }

        if (values.length === 0) return { avg: 0, passingCount: 0, passingPct: 0, totalCount: 0 };
        const sum = values.reduce((a, b) => a + b, 0);
        const avg = Math.round(sum / values.length);
        const passingCount = values.filter(v => v >= kkm).length;
        const passingPct = Math.round((passingCount / values.length) * 100);

        return {
            avg,
            passingCount,
            passingPct,
            totalCount: values.length
        };
    }, [isMultiMode, multiFinalScores, finalScores, kkm]);

    const hasAiResults = isMultiMode
        ? Object.keys(multiAiAdjustments).length > 0
        : aiAdjustments.length > 0;

    // Trigger AI Audit via Gemini (supports both single and multi-PH mode)
    const handleRunAiAudit = async () => {
        const requestId = ++aiRequestIdRef.current;

        if (isMultiMode) {
            const assessmentsWithScores = assessmentsList.filter(assessName =>
                multiListData.some(s => s.assessments[assessName]?.hasScore)
            );
            if (assessmentsWithScores.length === 0) {
                toast.warning('Belum ada nilai siswa yang dapat diaudit AI.');
                return;
            }

            setIsAiLoading(true);
            toast.info(`Menghubungi AI untuk menganalisis ${assessmentsWithScores.length} penilaian...`);

            try {
                const nextMultiAi: Record<string, AIStudentAdjustment[]> = {};
                const analyses: string[] = [];
                let hadFallback = false;

                for (let i = 0; i < assessmentsWithScores.length; i++) {
                    if (!isOpenRef.current || aiRequestIdRef.current !== requestId) return;
                    const assessName = assessmentsWithScores[i];
                    setAiProgressText(`Menganalisis ${assessName} (${i + 1}/${assessmentsWithScores.length})...`);

                    const studentPayload = multiListData
                        .filter(s => s.assessments[assessName]?.hasScore && s.assessments[assessName].original !== null)
                        .map(s => ({
                            id: s.id,
                            name: s.name,
                            score: s.assessments[assessName].original as number,
                        }));

                    const result = await analyzeAndAdjustGradesWithAI(
                        studentPayload,
                        subject,
                        assessName,
                        kkm,
                        weight,
                        constant,
                        targetAvgRange
                    );

                    if (!isOpenRef.current || aiRequestIdRef.current !== requestId) return;
                    nextMultiAi[assessName] = result.adjustments;
                    if (result.class_analysis) {
                        analyses.push(`${assessName}: ${result.class_analysis}`);
                    }
                    if (result.isFallback) hadFallback = true;
                }

                setMultiAiAdjustments(nextMultiAi);
                setClassAnalysis(analyses.join('\n\n'));
                setActiveScenario('ai');
                if (hadFallback) {
                    toast.warning('Sebagian/seluruh audit AI menggunakan rumus katrol default.');
                } else {
                    toast.success(`Analisis AI berhasil diterapkan untuk ${assessmentsWithScores.length} penilaian!`);
                }
            } catch (error: unknown) {
                if (!isOpenRef.current || aiRequestIdRef.current !== requestId) return;
                const message = error instanceof Error ? error.message : 'Terjadi kesalahan';
                toast.error(`Gagal melakukan audit AI: ${message}`);
            } finally {
                if (aiRequestIdRef.current === requestId) {
                    setIsAiLoading(false);
                    setAiProgressText('');
                }
            }
            return;
        }

        // Single-assessment AI audit
        const gradedStudents = listData.filter(d => d.hasScore && d.original !== null);
        if (gradedStudents.length === 0) {
            toast.warning('Belum ada nilai siswa yang dapat diaudit AI.');
            return;
        }

        setIsAiLoading(true);
        setAiProgressText('Menganalisis...');
        toast.info('Menghubungi AI untuk menganalisis sebaran nilai...');

        try {
            const studentPayload = gradedStudents.map(d => ({
                id: d.id,
                name: d.name,
                score: d.original as number
            }));

            const result = await analyzeAndAdjustGradesWithAI(
                studentPayload,
                subject,
                assessmentName,
                kkm,
                weight,
                constant,
                targetAvgRange
            );

            if (!isOpenRef.current || aiRequestIdRef.current !== requestId) {
                return;
            }

            setAiAdjustments(result.adjustments);
            setClassAnalysis(result.class_analysis);
            setActiveScenario('ai');
            if (result.isFallback) {
                toast.warning('AI sedang tidak tersedia. Menggunakan perhitungan rumus katrol default.');
            } else {
                toast.success('Analisis AI berhasil diterapkan!');
            }
        } catch (error: unknown) {
            if (!isOpenRef.current || aiRequestIdRef.current !== requestId) return;
            const message = error instanceof Error ? error.message : 'Terjadi kesalahan';
            toast.error(`Gagal melakukan audit AI: ${message}`);
        } finally {
            if (aiRequestIdRef.current === requestId) {
                setIsAiLoading(false);
                setAiProgressText('');
            }
        }
    };

    // Apply manual override (single mode)
    const handleManualScoreChange = (studentId: string, value: string) => {
        const trimmed = value.trim();
        let val = '';
        if (trimmed !== '') {
            const parsed = parseScore(trimmed);
            if (parsed === null) return;
            const clamped = Math.max(0, Math.min(100, Math.round(parsed * 10) / 10));
            val = String(clamped);
        }
        setFinalScores(prev => ({ ...prev, [studentId]: val }));
        setManualOverrides(prev => {
            const next = new Set(prev);
            next.add(studentId);
            return next;
        });
    };

    // Apply manual override (multi mode)
    const handleMultiManualScoreChange = (assessName: string, studentId: string, value: string) => {
        const trimmed = value.trim();
        let val = '';
        if (trimmed !== '') {
            const parsed = parseScore(trimmed);
            if (parsed === null) return;
            const clamped = Math.max(0, Math.min(100, Math.round(parsed * 10) / 10));
            val = String(clamped);
        }
        setMultiFinalScores(prev => ({
            ...prev,
            [assessName]: {
                ...(prev[assessName] || {}),
                [studentId]: val,
            }
        }));
        setManualOverrides(prev => {
            const next = new Set(prev);
            next.add(`${assessName}::${studentId}`);
            return next;
        });
    };

    // Clear overrides and reset to scenario
    const handleResetOverrides = () => {
        setManualOverrides(new Set());
        toast.info('Penyesuaian manual direset.');
    };

    const handlePrint = () => {
        window.print();
    };

    // Export preview grades to Excel (supports both single and multi-PH sheets!)
    const handleExportExcel = async () => {
        if (isExporting) return;
        setIsExporting(true);
        try {
            if (isMultiMode) {
                const compoundScores: Record<string, string> = {};
                assessmentsList.forEach(assessName => {
                    const assessMap = multiFinalScores[assessName] || {};
                    Object.entries(assessMap).forEach(([studentId, val]) => {
                        compoundScores[`${studentId}_${assessName}`] = val;
                    });
                });

                await exportGradesWithTemplate(
                    multiListData,
                    compoundScores,
                    subject,
                    academicCategory === 'sas' ? '-- Semua SAS / SAT --' : '-- Semua PH --',
                    assessmentsList,
                    className,
                    activeScenario,
                    kkm
                );
            } else {
                await exportGradesWithTemplate(
                    listData,
                    finalScores,
                    subject,
                    assessmentName,
                    [assessmentName],
                    className,
                    activeScenario,
                    kkm
                );
            }
            toast.success('Daftar nilai berhasil diexport ke Excel menggunakan template sekolah!');
        } catch (error: unknown) {
            logger.error('Failed to export grades', error instanceof Error ? error : String(error));
            const message = error instanceof Error ? error.message : String(error);
            toast.error(`Gagal mengekspor data: ${message}`);
        } finally {
            setIsExporting(false);
        }
    };

    // Save final scores and close modal
    const handleSave = async () => {
        if (isSaving) return;
        setIsSaving(true);
        try {
            if (isMultiMode && onApplyMulti) {
                await onApplyMulti(multiFinalScores);
            } else {
                await onApply(finalScores);
            }
            onClose();
        } catch (error: unknown) {
            logger.error('Failed to apply katrol scores', error instanceof Error ? error : String(error));
            const message = error instanceof Error ? error.message : 'Gagal menyimpan nilai katrol.';
            toast.error(message);
        } finally {
            setIsSaving(false);
        }
    };

    const evaluationHeaderLabel = isMultiMode
        ? `Semua ${categoryLabel} (${assessmentsList.join(', ')})`
        : assessmentName;

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title="Katrol Nilai & Pratinjau Cetak Lembar Nilai"
            maxWidth="max-w-[98vw]"
        >
            <div className="flex flex-col gap-3 h-[80vh] overflow-hidden">
                {/* Assessment View Switcher: Semua PH (Semua Kolom) vs Per PH Detail */}
                {assessmentsList.length > 1 && onAssessmentChange && (
                    <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0">
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300 mr-1">
                            Tampilan Tabel:
                        </span>
                        <button
                            type="button"
                            onClick={() => onAssessmentChange('__ALL__')}
                            className={`px-3 py-1 rounded-lg text-xs font-bold border transition-all ${
                                isMultiMode
                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                            }`}
                        >
                            Semua {categoryLabel} ({assessmentsList.length} Kolom)
                        </button>
                        {assessmentsList.map((name) => {
                            const isActive = !isMultiMode && name === assessmentName;
                            return (
                                <button
                                    key={name}
                                    type="button"
                                    onClick={() => onAssessmentChange(name)}
                                    className={`px-3 py-1 rounded-lg text-xs font-bold border transition-all ${
                                        isActive
                                            ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'
                                    }`}
                                >
                                    {name}
                                </button>
                            );
                        })}
                        <span className="ml-auto text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            Batas Katrol ({className || 'Kelas'}): {targetAvgRange.min}–{targetAvgRange.max}
                        </span>
                    </div>
                )}

                <div className="flex flex-col lg:flex-row gap-6 flex-1 min-h-0 overflow-hidden">
                    {/* LEFT COLUMN: Controls & Configurations */}
                    <div className="w-full lg:w-[31%] flex flex-col gap-4 overflow-y-auto pr-2 pb-4 custom-scrollbar h-full">
                        {/* Excel Formula Config Card */}
                        <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700">
                            <div className="flex items-center justify-between gap-2 mb-2">
                                <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                                    <span className="w-2 h-4 rounded-sm bg-brand-600"></span>
                                    Bobot Rumus Katrol
                                </h3>
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                                    Rentang {targetAvgRange.min}–{targetAvgRange.max}
                                </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                                Formula: <code>(NilaiAsli × {weight}) + {constant}</code>
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">
                                Otomatis dibatasi: <strong>Kls 1–3: 81–98</strong> • <strong>Kls 4–6: 84–98</strong>
                            </p>

                            <div className="flex flex-wrap gap-1.5 mb-3">
                                {[
                                    { label: '60% + 40', w: '0.6', c: '40' },
                                    { label: '50% + 50', w: '0.5', c: '50' },
                                    { label: '40% + 60', w: '0.4', c: '60' },
                                    { label: '70% + 30', w: '0.7', c: '30' },
                                ].map(preset => (
                                    <button
                                        key={preset.label}
                                        type="button"
                                        onClick={() => {
                                            setWeightInput(preset.w);
                                            setConstantInput(preset.c);
                                            setActiveScenario('formula');
                                        }}
                                        className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-all ${
                                            weightInput === preset.w && constantInput === preset.c
                                                ? 'bg-brand-600 text-white border-brand-600'
                                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'
                                        }`}
                                    >
                                        {preset.label}
                                    </button>
                                ))}
                            </div>

                            <div className="space-y-3">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                        Persentase Bobot (Desimal 0 - 1)
                                    </label>
                                    <div className="flex items-center gap-2">
                                        <Input
                                            type="text"
                                            inputMode="decimal"
                                            value={weightInput}
                                            onChange={(e) => {
                                                const raw = e.target.value;
                                                if (/^[0-9]*[.,]?[0-9]*$/.test(raw)) {
                                                    setWeightInput(raw);
                                                    setActiveScenario('formula');
                                                }
                                            }}
                                            onBlur={() => setWeightInput(String(weight))}
                                            placeholder="0.6"
                                            className="h-9 py-1 text-sm text-center font-semibold"
                                        />
                                        <span className="text-xs text-slate-500 font-medium whitespace-nowrap">({Math.round(weight * 100)}%)</span>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                        Konstanta Tambahan (0 - 100)
                                    </label>
                                    <Input
                                        type="text"
                                        inputMode="decimal"
                                        value={constantInput}
                                        onChange={(e) => {
                                            const raw = e.target.value;
                                            if (/^[0-9]*[.,]?[0-9]*$/.test(raw)) {
                                                setConstantInput(raw);
                                                setActiveScenario('formula');
                                            }
                                        }}
                                        onBlur={() => setConstantInput(String(constant))}
                                        placeholder="40"
                                        className="h-9 py-1 text-sm text-center font-semibold"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* AI Audit Activation */}
                        <div className="p-4 bg-brand-50/50 dark:bg-brand-950/10 border border-brand-200/50 dark:border-brand-900/30 rounded-2xl">
                            <h3 className="text-sm font-bold text-brand-950 dark:text-brand-300 mb-2 flex items-center gap-1.5">
                                <SparklesIcon className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                                Audit AI Cerdas ({targetAvgRange.min}–{targetAvgRange.max})
                            </h3>
                            <p className="text-xs text-brand-900/70 dark:text-brand-400/70 mb-4 leading-relaxed">
                                {isMultiMode
                                    ? `AI akan menganalisis seluruh ${assessmentsList.length} kolom ${categoryLabel} sekaligus dalam batas ${targetAvgRange.min}–${targetAvgRange.max}.`
                                    : `AI akan mendeteksi bias kompresi nilai, melindungi siswa berprestasi tinggi dalam batas ${targetAvgRange.min}–${targetAvgRange.max}.`}
                            </p>

                            <Button
                                onClick={handleRunAiAudit}
                                disabled={isAiLoading || students.length === 0}
                                className="w-full h-10 bg-brand-600 hover:bg-brand-700 text-white font-bold flex items-center justify-center gap-1.5 shadow-md shadow-brand-600/20"
                            >
                                {isAiLoading ? (
                                    <>
                                        <RefreshCwIcon className="w-4 h-4 animate-spin" />
                                        {aiProgressText || 'Menganalisis...'}
                                    </>
                                ) : (
                                    <>
                                        <PlayCircleIcon className="w-4 h-4" />
                                        {isMultiMode ? `Audit AI Semua ${categoryLabel}` : 'Jalankan Audit AI'}
                                    </>
                                )}
                            </Button>

                            {classAnalysis && (
                                <div className="mt-4 p-3 bg-white dark:bg-slate-900 rounded-xl border border-brand-100 dark:border-brand-950 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 max-h-36 overflow-y-auto whitespace-pre-line">
                                    <strong className="text-brand-600 dark:text-brand-400">Analisis Kelas AI:</strong>
                                    <p className="mt-1">{classAnalysis}</p>
                                </div>
                            )}
                        </div>

                        {/* Scenario Selector */}
                        <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700">
                            <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300 mb-3 flex items-center gap-1.5">
                                <span className="w-2 h-4 rounded-sm bg-emerald-500"></span>
                                Pilih Skenario Nilai
                            </h3>
                            <div className="flex flex-col gap-2">
                                <button type="button"
                                    onClick={() => setActiveScenario('original')}
                                    className={`text-left px-3 py-2 text-xs font-semibold rounded-lg border transition-all ${
                                        activeScenario === 'original'
                                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                    }`}
                                >
                                    Skenario A: Nilai Asli
                                </button>
                                <button type="button"
                                    onClick={() => setActiveScenario('formula')}
                                    className={`text-left px-3 py-2 text-xs font-semibold rounded-lg border transition-all ${
                                        activeScenario === 'formula'
                                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                    }`}
                                >
                                    Skenario B: Rumus Excel ({Math.round(weight * 100)}% + {constant}) [{targetAvgRange.min}–{targetAvgRange.max}]
                                </button>
                                <button type="button"
                                    onClick={() => setActiveScenario('ai')}
                                    disabled={!hasAiResults}
                                    className={`text-left px-3 py-2 text-xs font-semibold rounded-lg border transition-all flex items-center justify-between ${
                                        activeScenario === 'ai'
                                            ? 'bg-brand-900 text-white border-brand-900 dark:bg-brand-400 dark:text-slate-950 dark:border-brand-400'
                                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 disabled:opacity-40'
                                    }`}
                                >
                                    <span>Skenario C: Rekomendasi AI</span>
                                    <SparklesIcon className="w-3.5 h-3.5" />
                                </button>
                            </div>

                            {manualOverrides.size > 0 && (
                                <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                                    <span className="text-xxs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                                        {manualOverrides.size} Edit Manual
                                    </span>
                                    <button type="button"
                                        onClick={handleResetOverrides}
                                        className="text-xxs font-bold text-slate-400 hover:text-red-500 transition-colors"
                                    >
                                        Reset Manual
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* Action Cards */}
                        <div className="flex flex-col gap-2 mt-auto">
                            <Button
                                onClick={handlePrint}
                                variant="outline"
                                className="w-full flex items-center justify-center gap-1.5 font-bold h-11 border-slate-200 dark:border-slate-700"
                            >
                                <PrinterIcon className="w-4 h-4" />
                                Cetak Laporan
                            </Button>
                            <Button
                                onClick={handleExportExcel}
                                disabled={isExporting || students.length === 0}
                                variant="outline"
                                className="w-full flex items-center justify-center gap-1.5 font-bold h-11 text-emerald-600 border-emerald-200 dark:border-emerald-950 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 disabled:opacity-50"
                            >
                                <FileSpreadsheetIcon className="w-4 h-4" />
                                {isExporting ? 'Mengekspor...' : isMultiMode ? `Export Excel Semua ${categoryLabel}` : 'Export Excel (Template)'}
                            </Button>
                            <Button
                                onClick={handleSave}
                                disabled={isSaving || students.length === 0}
                                className="w-full flex items-center justify-center gap-1.5 font-bold h-12 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-green-500 hover:to-emerald-500 shadow-lg shadow-green-500/20 disabled:opacity-50"
                            >
                                <SaveIcon className="w-4 h-4" />
                                {isSaving ? 'Menyimpan...' : saveLabel}
                            </Button>
                        </div>
                    </div>

                    {/* RIGHT COLUMN: Print Preview Paper document */}
                    <div className="w-full lg:w-[69%] bg-slate-200/50 dark:bg-slate-900/50 p-3 sm:p-5 rounded-3xl flex flex-col items-center overflow-y-auto overflow-x-auto custom-scrollbar h-full">
                        <div className="print-area w-full bg-white text-slate-900 p-5 sm:p-8 rounded-lg shadow-xl border border-slate-300/40 relative min-h-[70vh] flex flex-col justify-between font-sans overflow-x-auto">
                            <style>{`
                                @media print {
                                    body * {
                                        visibility: hidden;
                                    }
                                    .print-area, .print-area * {
                                        visibility: visible;
                                    }
                                    @page {
                                        size: A4 ${isMultiMode && assessmentsList.length >= 4 ? 'landscape' : 'portrait'};
                                        margin: 10mm;
                                    }
                                    .print-area {
                                        position: static !important;
                                        width: 100% !important;
                                        padding: 0 !important;
                                        margin: 0 !important;
                                        border: none !important;
                                        box-shadow: none !important;
                                        background: white !important;
                                        overflow: visible !important;
                                    }
                                    .print-area table {
                                        page-break-inside: auto;
                                    }
                                    .print-area tr {
                                        page-break-inside: avoid;
                                    }
                                    .no-print {
                                        display: none !important;
                                    }
                                }
                            `}</style>

                            <div>
                                {/* Kop Surat Sekolah */}
                                <div className="flex items-center justify-between pb-4 border-b-2 border-slate-900 mb-6">
                                    <div className="w-16">
                                        <img src="/logo_sekolah.png" alt="Logo Sekolah" className="w-full h-auto object-contain" />
                                    </div>
                                    <div className="flex-1 flex flex-col items-center justify-center text-center">
                                        <h1 className="text-xl font-bold uppercase tracking-wider leading-snug">
                                            {user?.school_name || 'MI AL IRSYAD KOTA MADIUN'}
                                        </h1>
                                        <p className="text-xs text-slate-500 font-medium">
                                            Kementerian Agama Republik Indonesia – Kantor Kota Madiun
                                        </p>
                                        <h2 className="text-sm font-extrabold uppercase mt-4 tracking-widest text-slate-800 bg-slate-100 px-3 py-1 rounded">
                                            LEMBAR NILAI HASIL KATROL & PRATINJAU EVALUASI
                                        </h2>
                                    </div>
                                    <div className="w-16">
                                        <img src="/logo_kemenag.png" alt="Logo Kemenag" className="w-full h-auto object-contain" />
                                    </div>
                                </div>

                                {/* Meta Info Grid */}
                                <div className="grid grid-cols-2 gap-y-2 gap-x-6 text-xs text-slate-700 mb-6 pb-4 border-b border-slate-200">
                                    <div className="flex justify-between border-b border-slate-100 py-1">
                                        <span className="font-semibold">Mata Pelajaran:</span>
                                        <span className="font-bold text-slate-900">{subject}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-slate-100 py-1">
                                        <span className="font-semibold">Kelas:</span>
                                        <span className="font-bold text-slate-900">{className}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-slate-100 py-1">
                                        <span className="font-semibold">Jenis Evaluasi:</span>
                                        <span className="font-bold text-slate-900 text-right">{evaluationHeaderLabel}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-slate-100 py-1">
                                        <span className="font-semibold">Semester:</span>
                                        <span className="font-bold text-slate-900">{semesterLabel}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-slate-100 py-1">
                                        <span className="font-semibold">KKM / Batas Katrol:</span>
                                        <span className="font-bold text-slate-900">{kkm} / {targetAvgRange.min}–{targetAvgRange.max}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-slate-100 py-1">
                                        <span className="font-semibold">Rerata Kelas (Akhir):</span>
                                        <span className="font-bold text-slate-900">{stats.avg}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-slate-100 py-1">
                                        <span className="font-semibold">Ketuntasan Nilai:</span>
                                        <span className="font-bold text-slate-900">{stats.passingPct}% ({stats.passingCount}/{stats.totalCount} Tuntas)</span>
                                    </div>
                                    <div className="flex justify-between border-b border-slate-100 py-1">
                                        <span className="font-semibold">Skenario Terpilih:</span>
                                        <span className="font-bold text-brand-600 capitalize">
                                            {activeScenario === 'formula'
                                                ? `Rumus (${Math.round(weight * 100)}%+${constant})`
                                                : activeScenario === 'ai'
                                                    ? 'Rekomendasi AI'
                                                    : 'Nilai Asli'}
                                        </span>
                                    </div>
                                </div>

                                {/* Core Grading Table: Multi-PH Matrix OR Single-Assessment Detail */}
                                <div className="overflow-x-auto">
                                    {isMultiMode ? (
                                        <table className="w-full text-xs text-left border-collapse border border-slate-300" aria-label="Tabel Katrol Semua Penilaian">
                                            <thead>
                                                <tr className="bg-slate-100 text-slate-800 uppercase text-xxs tracking-wider border-b border-slate-300">
                                                    <th className="border border-slate-300 p-2 text-center w-8">No</th>
                                                    <th className="border border-slate-300 p-2 min-w-[180px]">Nama Siswa</th>
                                                    {assessmentsList.map(assessName => (
                                                        <th key={assessName} className="border border-slate-300 p-2 text-center min-w-[74px]">
                                                            {assessName}
                                                        </th>
                                                    ))}
                                                    <th className="border border-slate-300 p-2 text-center w-20 bg-slate-200/70">Rata-rata</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {multiListData.map((student) => {
                                                    const rowValues: number[] = [];
                                                    assessmentsList.forEach(assessName => {
                                                        const valStr = multiFinalScores[assessName]?.[student.id];
                                                        const num = parseScore(valStr);
                                                        if (num !== null) rowValues.push(num);
                                                    });
                                                    const rowAvg = rowValues.length > 0
                                                        ? Math.round((rowValues.reduce((a, b) => a + b, 0) / rowValues.length) * 10) / 10
                                                        : null;

                                                    return (
                                                        <tr key={student.id} className="hover:bg-slate-50 border-b border-slate-200">
                                                            <td className="border border-slate-300 p-2 text-center font-medium text-slate-500">
                                                                {student.index}
                                                            </td>
                                                            <td className="border border-slate-300 p-2 font-bold text-slate-800">
                                                                {student.name}
                                                            </td>
                                                            {assessmentsList.map(assessName => {
                                                                const cell = student.assessments[assessName];
                                                                const scoreValue = multiFinalScores[assessName]?.[student.id] ?? '';
                                                                const numericScore = scoreValue !== '' ? Number(scoreValue) : 0;
                                                                const isFailed = scoreValue !== '' && numericScore < kkm;
                                                                const overrideKey = `${assessName}::${student.id}`;
                                                                const isOverridden = manualOverrides.has(overrideKey);
                                                                const showOrigHint =
                                                                    activeScenario !== 'original' &&
                                                                    cell?.original !== null &&
                                                                    scoreValue !== '' &&
                                                                    String(cell.original) !== scoreValue;

                                                                return (
                                                                    <td key={assessName} className="border border-slate-300 p-1 text-center align-middle">
                                                                        <div className="flex flex-col items-center justify-center">
                                                                            <input
                                                                                type="number"
                                                                                min="0"
                                                                                max={100}
                                                                                step="any"
                                                                                placeholder="-"
                                                                                aria-label={`${assessName} ${student.name}`}
                                                                                value={scoreValue}
                                                                                onChange={(e) => handleMultiManualScoreChange(assessName, student.id, e.target.value)}
                                                                                className={`no-print w-14 text-center text-xs font-bold border rounded p-1 focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                                                                                    isFailed
                                                                                        ? 'border-rose-300 bg-rose-50 text-rose-700'
                                                                                        : isOverridden
                                                                                            ? 'border-amber-300 bg-amber-50 text-amber-800'
                                                                                            : 'border-slate-200 text-slate-900 bg-white'
                                                                                }`}
                                                                            />
                                                                            {showOrigHint && (
                                                                                <span className="no-print text-[10px] text-slate-400 font-medium mt-0.5 leading-none">
                                                                                    Asli: {cell.original}
                                                                                </span>
                                                                            )}
                                                                            <span className="hidden print:inline-block font-bold text-xs">
                                                                                {scoreValue || '-'}
                                                                            </span>
                                                                        </div>
                                                                    </td>
                                                                );
                                                            })}
                                                            <td className="border border-slate-300 p-2 text-center font-extrabold text-slate-900 bg-slate-50">
                                                                {rowAvg !== null ? rowAvg : '-'}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    ) : (
                                        <table className="w-full text-xs text-left border-collapse border border-slate-300" aria-label="Tabel Penyesuaian Nilai Siswa">
                                            <thead>
                                                <tr className="bg-slate-100 text-slate-800 uppercase text-xxs tracking-wider border-b border-slate-300">
                                                    <th className="border border-slate-300 p-2 text-center w-8">No</th>
                                                    <th className="border border-slate-300 p-2">Nama Siswa</th>
                                                    <th className="border border-slate-300 p-2 text-center w-20">Nilai Asli</th>
                                                    <th className="border border-slate-300 p-2 text-center w-24">Rumus ({Math.round(weight * 100)}%+{constant})</th>
                                                    <th className="border border-slate-300 p-2 text-center w-20">Rekomendasi AI</th>
                                                    <th className="border border-slate-300 p-2 text-center w-24">Nilai Akhir</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {listData.map((item) => {
                                                    const scoreValue = finalScores[item.id] !== undefined ? finalScores[item.id] : '';
                                                    const numericScore = scoreValue !== '' ? Number(scoreValue) : 0;
                                                    const isFailed = scoreValue !== '' && numericScore < kkm;
                                                    const isAiAdjusted = aiAdjustments.length > 0 && item.ai !== item.formula;

                                                    return (
                                                        <tr key={item.id} className="hover:bg-slate-50 border-b border-slate-200">
                                                            <td className="border border-slate-300 p-2 text-center font-medium text-slate-500">{item.index}</td>
                                                            <td className="border border-slate-300 p-2 font-bold text-slate-800">
                                                                <div className="flex flex-col">
                                                                    <span>{item.name}</span>
                                                                    {isAiAdjusted && activeScenario === 'ai' && item.aiRationale && (
                                                                        <span className="no-print text-xxs text-brand-500 font-medium italic mt-0.5">
                                                                            ✨ {item.aiRationale}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </td>
                                                            <td className="border border-slate-300 p-2 text-center text-slate-500 font-semibold">{item.original ?? '-'}</td>
                                                            <td className="border border-slate-300 p-2 text-center text-slate-500 font-semibold">{item.formula ?? '-'}</td>
                                                            <td className="border border-slate-300 p-2 text-center text-slate-500 font-semibold">
                                                                <span>{item.ai ?? '-'}</span>
                                                                {isAiAdjusted && <span className="no-print text-brand-500 ml-1">✨</span>}
                                                            </td>
                                                            <td className="border border-slate-300 p-1 text-center font-bold">
                                                                <div className="relative flex items-center justify-center">
                                                                    <input
                                                                        type="number"
                                                                        min="0"
                                                                        max={100}
                                                                        step="any"
                                                                        placeholder="-"
                                                                        aria-label={`Nilai akhir ${item.name}`}
                                                                        value={scoreValue}
                                                                        onChange={(e) => handleManualScoreChange(item.id, e.target.value)}
                                                                        className={`no-print w-16 text-center text-xs font-bold border rounded p-1 focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                                                                            isFailed
                                                                                ? 'border-rose-300 bg-rose-50 text-rose-700'
                                                                                : manualOverrides.has(item.id)
                                                                                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                                                                                    : 'border-slate-200 text-slate-900 bg-white'
                                                                        }`}
                                                                    />
                                                                    <span className="hidden print:inline-block font-extrabold text-sm">
                                                                        {scoreValue || '-'}
                                                                    </span>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    )}
                                </div>
                            </div>

                            {/* Signatures section at bottom of paper */}
                            <div className="mt-12 flex justify-between items-end text-xs text-slate-700">
                                <div>
                                    <p className="mb-12">Mengetahui,<br />Kepala Madrasah</p>
                                    <p className="font-bold border-t border-slate-500 pt-1 w-44">( ______________________ )</p>
                                </div>
                                <div className="text-right">
                                    <p className="mb-12">{new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}<br />Guru Kelas / Mapel</p>
                                    <p className="font-bold border-t border-slate-500 pt-1 w-44 ml-auto">( {user?.name || 'Nama Guru'} )</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </Modal>
    );
};
