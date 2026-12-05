import React, { useMemo, useState } from 'react';
import { CardTitle, CardDescription } from '../../ui/Card';
import { Button } from '../../ui/Button';
import { PlusIcon, ShieldAlertIcon, PencilIcon, TrashIcon, AlertTriangleIcon, CameraIcon, BellIcon, FilterIcon, FileTextIcon, FileSpreadsheetIcon, DownloadIcon, LockIcon, UserIcon, MessageCircle, AlertCircle, Calendar } from 'lucide-react';
import { ViolationRow } from './types';
import { DropdownMenu, DropdownTrigger, DropdownContent, DropdownItem } from '../../ui/DropdownMenu';
import { SemesterSelector } from '../../ui/SemesterSelector';
import { exportViolationsToPDF, exportViolationsToExcel } from '../../../services/violationExport';
import { useAuth } from '../../../hooks/useAuth';
import { useToast } from '../../../hooks/useToast';
import { createWhatsAppLink, generateViolationMessage } from '../../../utils/whatsappUtils';
import { useSemester } from '../../../contexts/SemesterContext';
import { schoolDate } from '../../../utils/reminderDates';
import {
    buildViolationMonthOptions,
    filterViolationsByPeriodAndSeverity,
    formatViolationMonthLabel,
} from './violationMeta';

// Severity levels configuration
export const SEVERITY_LEVELS = {
    ringan: { label: 'Ringan', color: 'yellow', points: '3', bgClass: 'bg-yellow-50 dark:bg-yellow-900/20', textClass: 'text-yellow-700 dark:text-yellow-400', borderClass: 'border-yellow-200 dark:border-yellow-800' },
    sedang: { label: 'Sedang', color: 'orange', points: '7', bgClass: 'bg-orange-50 dark:bg-orange-900/20', textClass: 'text-orange-700 dark:text-orange-400', borderClass: 'border-orange-200 dark:border-orange-800' },
    berat: { label: 'Berat', color: 'red', points: '15-20', bgClass: 'bg-red-50 dark:bg-red-900/20', textClass: 'text-red-700 dark:text-red-400', borderClass: 'border-red-200 dark:border-red-800' },
} as const;

export type SeverityLevel = keyof typeof SEVERITY_LEVELS;
export const isSeverityLevel = (value: string | null | undefined): value is SeverityLevel =>
    !!value && value in SEVERITY_LEVELS;

export const renderSeverityIcon = (severity: SeverityLevel, className = "w-4 h-4 shrink-0") => {
    switch (severity) {
        case 'berat': return <ShieldAlertIcon className={`${className} text-rose-600 dark:text-rose-400`} />;
        case 'sedang': return <AlertTriangleIcon className={`${className} text-orange-600 dark:text-orange-400`} />;
        default: return <AlertCircle className={`${className} text-amber-600 dark:text-amber-400`} />;
    }
};



// Warning thresholds
const WARNING_THRESHOLD = 25;
const DANGER_THRESHOLD = 50;
const CRITICAL_THRESHOLD = 75;

interface ViolationsTabProps {
    violations: ViolationRow[];
    onAdd: () => void;
    onEdit: (record: ViolationRow) => void;
    onDelete: (id: string) => void;
    onNotifyParent?: (violation: ViolationRow) => void;

    isOnline: boolean;
    currentUserId?: string;
    studentName?: string;
    parentName?: string | null;
    parentPhone?: string | null;
    className?: string;
    selectedSemesterId?: string | null;
    onSelectSemesterId?: (semesterId: string | null) => void;
    semesterLabel?: string;
    isHomeroomTeacher?: boolean;
    canAdd?: boolean;
    canManageAllRecords?: boolean;
}

// Threshold Alert Component
const ThresholdAlert: React.FC<{ totalPoints: number; studentName?: string }> = ({ totalPoints, studentName }) => {
    if (totalPoints < WARNING_THRESHOLD) return null;

    let alertType: 'warning' | 'danger' | 'critical' = 'warning';
    let message = '';
    let recommendation = '';

    if (totalPoints >= CRITICAL_THRESHOLD) {
        alertType = 'critical';
        message = `PERINGATAN KRITIS: ${studentName || 'Siswa'} telah mengumpulkan ${totalPoints} poin pelanggaran!`;
        recommendation = 'Segera lakukan pemanggilan orang tua dan konseling intensif.';
    } else if (totalPoints >= DANGER_THRESHOLD) {
        alertType = 'danger';
        message = `PERINGATAN: ${studentName || 'Siswa'} telah mengumpulkan ${totalPoints} poin pelanggaran.`;
        recommendation = 'Pertimbangkan untuk menghubungi orang tua dan memberikan pembinaan khusus.';
    } else {
        message = `Perhatian: ${studentName || 'Siswa'} telah mengumpulkan ${totalPoints} poin pelanggaran.`;
        recommendation = 'Pantau perilaku siswa dan berikan bimbingan pencegahan.';
    }

    const alertStyles = {
        warning: 'bg-yellow-50 dark:bg-yellow-900/20 border-yellow-200 dark:border-yellow-800',
        danger: 'bg-orange-50 dark:bg-orange-900/20 border-orange-200 dark:border-orange-800',
        critical: 'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-800',
    };

    const textStyles = {
        warning: 'text-yellow-800 dark:text-yellow-200',
        danger: 'text-orange-800 dark:text-orange-200',
        critical: 'text-red-800 dark:text-red-200',
    };

    return (
        <div className={`mb-6 p-4 rounded-xl border-2 ${alertStyles[alertType]}`}>
            <div className="flex items-start gap-3">
                <AlertTriangleIcon className={`w-6 h-6 flex-shrink-0 ${textStyles[alertType]}`} />
                <div>
                    <p className={`font-bold ${textStyles[alertType]}`}>{message}</p>
                    <p className={`text-sm mt-1 ${textStyles[alertType]} opacity-80`}>{recommendation}</p>
                    <div className="flex items-center gap-4 mt-3">
                        <div className="flex items-center gap-2">
                            <div className={`w-full h-2 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden`} style={{ width: '200px' }}>
                                <div
                                    className={`h-full ${alertType === 'critical' ? 'bg-red-500' : alertType === 'danger' ? 'bg-orange-500' : 'bg-yellow-500'}`}
                                    style={{ width: `${Math.min(100, (totalPoints / 100) * 100)}%` }}
                                />
                            </div>
                            <span className={`text-xs font-bold ${textStyles[alertType]}`}>{totalPoints}/100</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

// Stats Summary
const ViolationStats: React.FC<{ violations: ViolationRow[] }> = ({ violations }) => {
    const stats = useMemo(() => {
        const totalPoints = violations.reduce((sum, v) => sum + v.points, 0);
        const bySeverity = {
            ringan: violations.filter(v => v.severity === 'ringan').length,
            sedang: violations.filter(v => v.severity === 'sedang').length,
            berat: violations.filter(v => v.severity === 'berat').length,
        };
        const notified = violations.filter(v => v.parent_notified).length;

        return { totalPoints, bySeverity, notified, total: violations.length };
    }, [violations]);

    const statItems = [
        { label: 'Total Poin', value: stats.totalPoints, badgeBg: 'bg-red-700', icon: ShieldAlertIcon },
        { label: 'Ringan', value: stats.bySeverity.ringan, badgeBg: 'bg-amber-500', icon: AlertCircle },
        { label: 'Sedang', value: stats.bySeverity.sedang, badgeBg: 'bg-orange-500', icon: AlertTriangleIcon },
        { label: 'Berat', value: stats.bySeverity.berat, badgeBg: 'bg-rose-600', icon: ShieldAlertIcon },
        { label: 'Notifikasi', value: stats.notified, badgeBg: 'bg-blue-600', icon: BellIcon },
    ];

    return (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
            {statItems.map((item) => (
                <div
                    key={item.label}
                    className={`bg-slate-50/80 dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 p-3 sm:p-3.5 flex items-center gap-3 transition-all hover:border-slate-300 dark:hover:border-slate-600 shadow-xs ${
                        item.label === 'Notifikasi' ? 'col-span-2 sm:col-span-1 lg:col-span-1' : ''
                    }`}
                >
                    <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 shadow-sm ${item.badgeBg}`}>
                        <item.icon className="w-5 h-5 text-white" strokeWidth={2.2} />
                    </div>
                    <div className="flex flex-col justify-center min-w-0">
                        <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight truncate">
                            {item.value}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate mt-0.5" title={item.label}>
                            {item.label}
                        </p>
                    </div>
                </div>
            ))}
        </div>
    );
};

// Violation Card Component
const ViolationCard: React.FC<{
    violation: ViolationRow;
    studentName?: string;
    parentName?: string | null;
    parentPhone?: string | null;
    onEdit: () => void;
    onDelete: () => void;
    onNotifyParent?: () => void;
    isOnline: boolean;
    isLocked?: boolean;
    currentUserId?: string;
    isHomeroomTeacher?: boolean;
    canManageAllRecords?: boolean;
}> = ({
    violation,
    studentName,
    parentName,
    parentPhone,
    onEdit,
    onDelete,
    onNotifyParent,
    isOnline,
    isLocked = false,
    currentUserId,
    isHomeroomTeacher = false,
    canManageAllRecords = false,
}) => {
    const toast = useToast();
    const severity = isSeverityLevel(violation.severity) ? SEVERITY_LEVELS[violation.severity] : SEVERITY_LEVELS.ringan;
    const isCreator = violation.user_id === currentUserId;
    const canModify = (isCreator || isHomeroomTeacher || canManageAllRecords) && !isLocked;

    const handleSendWhatsApp = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!parentPhone || parentPhone.trim() === '') {
            toast.error('Nomor WhatsApp orang tua belum terdaftar di profil siswa. Silakan lengkapi di form edit siswa.');
            return;
        }
        const message = generateViolationMessage(
            studentName || 'Siswa',
            {
                description: violation.description,
                points: violation.points,
                date: violation.date,
                severity: violation.severity,
                context_notes: violation.context_notes,
                recorded_by_name: violation.recorded_by_name,
            },
            parentName
        );
        const link = createWhatsAppLink(parentPhone, message);
        window.open(link, '_blank', 'noopener,noreferrer');

        if (onNotifyParent) {
            onNotifyParent();
        }
    };

    return (
        <div className={`group relative p-4 rounded-xl border-2 ${severity.borderClass} ${severity.bgClass} transition-all hover:shadow-md`}>
            {/* Header */}
            <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2">
                    {renderSeverityIcon(violation.severity as SeverityLevel)}
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${severity.bgClass} ${severity.textClass} border ${severity.borderClass}`}>
                        {severity.label}
                    </span>
                    {violation.parent_notified && (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 flex items-center gap-1">
                            <BellIcon className="w-3 h-3" />
                            Terkirim
                        </span>
                    )}
                </div>
                <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 sm:h-8 sm:w-8 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/30"
                        onClick={handleSendWhatsApp}
                        disabled={!isOnline}
                        title={parentPhone ? `Kirim WA ke Orang Tua (${parentPhone})` : 'Nomor WA orang tua belum diisi'}
                        aria-label="Kirim notifikasi via WhatsApp"
                    >
                        <MessageCircle className="h-4 w-4" />
                    </Button>
                    {!violation.parent_notified && onNotifyParent && (
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-11 w-11 sm:h-8 sm:w-8 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 text-blue-500 hover:text-blue-600"
                            onClick={onNotifyParent}
                            disabled={!isOnline}
                            title="Notifikasi Portal Siswa"
                            aria-label="Kirim notifikasi ke Portal Siswa"
                        >
                            <BellIcon className="h-4 w-4" />
                        </Button>
                    )}
                    <Button variant="ghost" size="icon" className="h-11 w-11 sm:h-8 sm:w-8 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0" onClick={onEdit} disabled={!isOnline || !canModify} title={!canModify ? 'Semester Terkunci' : 'Edit'} aria-label={!canModify ? 'Semester Terkunci' : 'Edit pelanggaran'}>
                        {canModify ? <PencilIcon className="h-4 w-4" /> : <LockIcon className="h-4 w-4 text-amber-500" />}
                    </Button>
                    <Button variant="ghost" size="icon" className="h-11 w-11 sm:h-8 sm:w-8 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 text-red-600 dark:text-red-400" onClick={onDelete} disabled={!isOnline || !canModify} title={!canModify ? 'Semester Terkunci' : 'Hapus'} aria-label={!canModify ? 'Semester Terkunci' : 'Hapus pelanggaran'}>
                        <TrashIcon className="h-4 w-4" />
                    </Button>
                </div>
            </div>

            {/* Content */}
            <div className="mb-3">
                <p className="font-semibold text-gray-900 dark:text-white text-base sm:text-lg leading-snug">{violation.description}</p>
                <div className="flex flex-wrap items-center gap-2 sm:gap-4 mt-2 text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                    <span>{new Date(violation.date).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
                    <span className={`font-bold ${severity.textClass}`}>+{violation.points} poin</span>
                </div>
                {violation.recorded_by_name && (
                    <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                        <UserIcon className="w-3 h-3 text-slate-400" />
                        Dicatat oleh: {violation.recorded_by_name}
                        {!isCreator && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                Guru Lain
                            </span>
                        )}
                    </p>
                )}
            </div>

            {/* Evidence */}
            {violation.evidence_url && (
                <div className="mb-3">
                    <a
                        href={violation.evidence_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/50 dark:bg-black/20 border border-gray-200 dark:border-gray-700 hover:bg-white dark:hover:bg-black/30 transition-colors text-sm"
                    >
                        <CameraIcon className="w-4 h-4" />
                        <span>Lihat Bukti</span>
                    </a>
                </div>
            )}

            {/* Keterangan / Konteks */}
            {violation.context_notes && (
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-300 pt-3 border-t border-gray-200 dark:border-gray-700 flex items-start gap-2">
                    <FileTextIcon className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                    <span>{violation.context_notes}</span>
                </p>
            )}
        </div>
    );
};

// Filter options
type SeverityFilter = SeverityLevel | 'all';

export const ViolationsTab: React.FC<ViolationsTabProps> = ({
    violations,
    onAdd,
    onEdit,
    onDelete,
    onNotifyParent,
    isOnline,
    currentUserId,
    studentName,
    parentName,
    parentPhone,
    className,
    isHomeroomTeacher = false,
    selectedSemesterId,
    onSelectSemesterId,
    semesterLabel,
    canAdd = true,
    canManageAllRecords = false,
}) => {
    const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('all');
    const [monthFilter, setMonthFilter] = useState<string>('all');

    const { isLocked, semesters, activeSemester } = useSemester();
    const { user } = useAuth();
    const toast = useToast();

    const currentMonthWib = useMemo(() => schoolDate().slice(0, 7), []);

    const selectedSemesterObj = useMemo(
        () => (selectedSemesterId ? semesters.find(s => s.id === selectedSemesterId) || null : null),
        [selectedSemesterId, semesters]
    );

    const monthOptions = useMemo(
        () =>
            buildViolationMonthOptions({
                violations,
                semesterRange: selectedSemesterObj,
                currentMonth: currentMonthWib,
            }),
        [violations, selectedSemesterObj, currentMonthWib]
    );

    const effectiveMonthFilter = useMemo(() => {
        if (monthFilter === 'all' || monthFilter === currentMonthWib) return monthFilter;
        return monthOptions.some(opt => opt.value === monthFilter) ? monthFilter : 'all';
    }, [monthFilter, currentMonthWib, monthOptions]);

    const currentMonthCount = useMemo(
        () => monthOptions.find(opt => opt.value === currentMonthWib)?.count ?? 0,
        [monthOptions, currentMonthWib]
    );

    const isCurrentMonthActive = effectiveMonthFilter === currentMonthWib;

    const handleSelectSemester = (semId: string) => {
        onSelectSemesterId?.(semId === 'all' ? null : semId);
        setMonthFilter('all');
    };

    const handleToggleCurrentMonth = () => {
        if (isCurrentMonthActive) {
            setMonthFilter('all');
            return;
        }
        // If user is browsing an older semester that does not cover the current month,
        // switch to the active semester so "Bulan Ini" immediately shows current-month records.
        if (
            onSelectSemesterId &&
            selectedSemesterObj &&
            activeSemester &&
            selectedSemesterObj.id !== activeSemester.id
        ) {
            const semStartMonth = selectedSemesterObj.start_date.slice(0, 7);
            const semEndMonth = selectedSemesterObj.end_date.slice(0, 7);
            if (currentMonthWib < semStartMonth || currentMonthWib > semEndMonth) {
                onSelectSemesterId(activeSemester.id);
            }
        }
        setMonthFilter(currentMonthWib);
    };

    const { periodViolations, filteredViolations } = useMemo(
        () =>
            filterViolationsByPeriodAndSeverity(violations, {
                monthFilter: effectiveMonthFilter,
                severityFilter,
            }),
        [violations, effectiveMonthFilter, severityFilter]
    );

    const totalPoints = useMemo(
        () => periodViolations.reduce((sum, v) => sum + v.points, 0),
        [periodViolations]
    );

    const hasActiveFilters = effectiveMonthFilter !== 'all' || severityFilter !== 'all';
    const activeMonthLabel =
        effectiveMonthFilter !== 'all' ? formatViolationMonthLabel(effectiveMonthFilter) : null;

    return (
        <div className="p-4 sm:p-6 space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/60">
                <div>
                    <CardTitle className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
                        <ShieldAlertIcon className="w-5 h-5 text-rose-500 shrink-0" /> Riwayat Pelanggaran
                    </CardTitle>
                    <CardDescription className="mt-1 text-slate-500 dark:text-slate-400 text-sm">
                        {activeMonthLabel
                            ? `Menampilkan catatan pelanggaran bulan ${activeMonthLabel}${semesterLabel ? ` (${semesterLabel})` : ''}.`
                            : 'Semua catatan pelanggaran tata tertib sekolah.'}
                    </CardDescription>
                </div>
                <div className="flex items-center gap-2.5 self-start sm:self-auto shrink-0">
                    <DropdownMenu>
                        <DropdownTrigger className="h-10 px-3.5 bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700/80 text-slate-700 dark:text-slate-200 rounded-xl border border-slate-200/80 dark:border-slate-700/80 font-medium text-sm transition-all flex items-center gap-2">
                            <DownloadIcon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                            Export
                        </DropdownTrigger>
                        <DropdownContent>
                            <DropdownItem onClick={async () => {
                                await exportViolationsToPDF({
                                    studentName: studentName || 'Siswa',
                                    className: className || '-',
                                    schoolName: user?.school_name || 'Sekolah',
                                    violations: filteredViolations,
                                    teacherName: user?.name
                                });
                                toast.success('Mengunduh Laporan PDF...');
                            }} icon={<FileTextIcon className="w-4 h-4 text-rose-500" />}>
                                Export PDF (Formal)
                            </DropdownItem>
                            <DropdownItem onClick={async () => {
                                await exportViolationsToExcel({
                                    studentName: studentName || 'Siswa',
                                    className: className || '-',
                                    schoolName: user?.school_name || 'Sekolah',
                                    violations: filteredViolations,
                                    teacherName: user?.name
                                });
                                toast.success('Mengunduh Data Excel...');
                            }} icon={<FileSpreadsheetIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}>
                                Export Excel
                            </DropdownItem>
                        </DropdownContent>
                    </DropdownMenu>
                    <Button
                        onClick={onAdd}
                        disabled={!isOnline || !canAdd}
                        className="h-10 px-4 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white font-medium rounded-xl shadow-sm transition-all flex items-center gap-2 text-sm"
                    >
                        <PlusIcon className="w-4 h-4" />
                        Tambah Pelanggaran
                    </Button>
                </div>
            </div>

            {/* Threshold Alert */}
            <ThresholdAlert totalPoints={totalPoints} studentName={studentName} />

            {/* Stats */}
            <ViolationStats violations={periodViolations} />

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 mb-6 pb-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center gap-1.5 shrink-0">
                    <FilterIcon className="w-4 h-4 text-gray-400" aria-hidden="true" />
                    <span className="text-sm text-gray-500 dark:text-slate-400">Filter:</span>
                </div>

                {/* Quick 1-click Current Month Toggle */}
                <button
                    type="button"
                    onClick={handleToggleCurrentMonth}
                    aria-pressed={isCurrentMonthActive}
                    className={`min-h-[38px] h-9 px-3 text-sm font-medium rounded-lg border inline-flex items-center gap-1.5 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                        isCurrentMonthActive
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/80'
                    }`}
                >
                    <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Bulan Ini</span>
                    {currentMonthCount > 0 && (
                        <span
                            className={`px-1.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                                isCurrentMonthActive
                                    ? 'bg-white/20 text-white'
                                    : 'bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300'
                            }`}
                        >
                            {currentMonthCount}
                        </span>
                    )}
                </button>

                {/* Month Filter */}
                <select
                    aria-label="Filter bulan pelanggaran"
                    value={effectiveMonthFilter}
                    onChange={(e) => setMonthFilter(e.target.value)}
                    className="min-h-[38px] h-9 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                    <option value="all">Semua Bulan</option>
                    {monthOptions.map(opt => (
                        <option key={opt.value} value={opt.value}>
                            {opt.label}
                        </option>
                    ))}
                </select>

                {/* Semester Selector (synced with page semester filter) */}
                {onSelectSemesterId && (
                    <SemesterSelector
                        value={selectedSemesterId || 'all'}
                        onChange={handleSelectSemester}
                        size="sm"
                        includeAllOption={true}
                        className="w-full sm:w-52"
                    />
                )}

                {/* Severity Filter */}
                <select
                    aria-label="Filter tingkat pelanggaran"
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value as SeverityFilter)}
                    className="min-h-[38px] h-9 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                    <option value="all">Semua Tingkat</option>
                    <option value="ringan">Ringan</option>
                    <option value="sedang">Sedang</option>
                    <option value="berat">Berat</option>
                </select>

                {hasActiveFilters && (
                    <button
                        type="button"
                        onClick={() => {
                            setMonthFilter('all');
                            setSeverityFilter('all');
                        }}
                        className="min-h-[36px] px-2 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                        Reset Filter
                    </button>
                )}
            </div>

            {/* Content */}
            {
                filteredViolations.length > 0 ? (
                    <div className="space-y-4">
                        {filteredViolations.map(v => {
                            // Check lock status using semester ID
                            const isViolationLocked = v.semester_id ? isLocked(v.semester_id) : isLocked(v.date);

                            return (
                                <ViolationCard
                                    key={v.id}
                                    violation={v}
                                    studentName={studentName}
                                    parentName={parentName}
                                    parentPhone={parentPhone}
                                    onEdit={() => onEdit(v)}
                                    onDelete={() => onDelete(v.id)}
                                    onNotifyParent={onNotifyParent ? () => onNotifyParent(v) : undefined}
                                    isOnline={isOnline}
                                    isLocked={isViolationLocked}
                                    currentUserId={currentUserId}
                                    isHomeroomTeacher={isHomeroomTeacher}
                                    canManageAllRecords={canManageAllRecords}
                                />
                            );
                        })}
                    </div>
                ) : (
                    <div className="flex flex-col items-center justify-center py-16 text-center">
                        <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800/50 flex items-center justify-center mb-4">
                            <ShieldAlertIcon className="w-8 h-8 text-slate-400 dark:text-slate-600" />
                        </div>
                        <h4 className="text-lg font-semibold text-slate-900 dark:text-white">
                            {activeMonthLabel
                                ? `Tidak Ada Pelanggaran pada ${activeMonthLabel}`
                                : violations.length === 0
                                    ? 'Tidak Ada Pelanggaran'
                                    : 'Tidak Ada Hasil Filter'}
                        </h4>
                        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                            {activeMonthLabel
                                ? `Belum ada catatan pelanggaran pada bulan ${activeMonthLabel}${severityFilter !== 'all' ? ` untuk tingkat ${SEVERITY_LEVELS[severityFilter].label}` : ''}.`
                                : violations.length === 0
                                    ? `Tidak ada pelanggaran untuk ${semesterLabel || 'semester yang dipilih'}.`
                                    : 'Coba ubah filter untuk melihat pelanggaran lainnya.'}
                        </p>
                        {hasActiveFilters && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    setMonthFilter('all');
                                    setSeverityFilter('all');
                                }}
                                className="mt-4"
                            >
                                Tampilkan Semua Bulan
                            </Button>
                        )}
                    </div>
                )
            }
        </div>
    );
};