import React, { useState, useMemo, useEffect, useRef } from 'react';
import { CustomDropdown } from '../../../ui/CustomDropdown';
import { DownloadIcon, FileTextIcon, FileSpreadsheetIcon, ShieldAlertIcon, SearchIcon } from '../../../Icons';
import { SlidersHorizontal, Files, Loader2 } from 'lucide-react';
import { ClassRow, ViolationRow, StudentRow, StudentFilter } from '../types';
import {
    exportBulkViolationsToExcel,
    exportBulkViolationsToPDF,
    exportViolationsToPDF,
} from '../../../../services/violationExport';
import { useToast } from '../../../../hooks/useToast';
import { useAuth } from '../../../../hooks/useAuth';
import { SemesterSelector } from '../../../ui/SemesterSelector';
import { useUserSettings } from '../../../../hooks/useUserSettings';
import { useSemester } from '../../../../contexts/SemesterContext';
import { Checkbox } from '../../../ui/Checkbox';
import { getStudentAvatar } from '../../../../utils/avatarUtils';

interface ViolationExportPanelProps {
    classes: ClassRow[] | undefined;
    selectedClass: string;
    setSelectedClass: (id: string) => void;
    isLoadingClasses: boolean;
    existingViolations: ViolationRow[] | undefined;
    studentsData: StudentRow[] | undefined;
    isLoadingViolations: boolean;
}

const StudentAvatar: React.FC<{
    name: string;
    avatarUrl: string | null | undefined;
    gender?: string | null;
    studentId?: string;
}> = ({ name, avatarUrl, gender, studentId }) => {
    const [imgError, setImgError] = useState(false);
    const resolvedAvatar = getStudentAvatar(avatarUrl, gender, studentId, name, 'sm');

    return imgError ? (
        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-brand-600 to-brand-700 flex items-center justify-center text-white font-bold text-sm shrink-0">
            {name.charAt(0).toUpperCase()}
        </div>
    ) : (
        <img src={resolvedAvatar} alt={name} className="w-9 h-9 rounded-full object-cover shrink-0" onError={() => setImgError(true)} />
    );
};

export const ViolationExportPanel: React.FC<ViolationExportPanelProps> = ({
    classes,
    selectedClass,
    setSelectedClass,
    isLoadingClasses,
    existingViolations,
    studentsData,
    isLoadingViolations
}) => {
    const toast = useToast();
    const { user } = useAuth();
    const { activeSemester, semesters } = useSemester();
    const [semesterFilter, setSemesterFilter] = useState<string>(() => activeSemester?.id || 'all');
    const hasManualSemesterChange = useRef(false);
    const { schoolName } = useUserSettings();

    useEffect(() => {
        if (activeSemester?.id && !hasManualSemesterChange.current) {
            setSemesterFilter(activeSemester.id);
        }
    }, [activeSemester?.id]);

    const handleSemesterFilterChange = (value: string) => {
        hasManualSemesterChange.current = true;
        setSemesterFilter(value);
        setMonthFilter('all');
    };

    const effectiveSemesterFilter = semesterFilter;

    const [monthFilter, setMonthFilter] = useState<string>('all');
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
    const [studentFilter, setStudentFilter] = useState<StudentFilter>('all');
    const [includeCleanStudents, setIncludeCleanStudents] = useState(false);
    const [exportingMode, setExportingMode] = useState<'pdf_merged' | 'pdf_separate' | 'excel' | null>(null);

    const className = classes?.find(c => c.id === selectedClass)?.name || 'Kelas';

    const selectedSemesterObj = useMemo(() => {
        if (effectiveSemesterFilter === 'all') return null;
        return semesters.find(s => s.id === effectiveSemesterFilter) || null;
    }, [effectiveSemesterFilter, semesters]);

    const semesterLabel = useMemo(() => {
        if (effectiveSemesterFilter === 'all') return 'Semua Semester';
        if (!selectedSemesterObj) return activeSemester?.name || undefined;
        return selectedSemesterObj.academic_years?.name
            ? `${selectedSemesterObj.academic_years.name} - ${selectedSemesterObj.name}`
            : selectedSemesterObj.name;
    }, [effectiveSemesterFilter, selectedSemesterObj, activeSemester?.name]);

    const formatMonthKeyLabel = (monthKey: string): string => {
        const months = [
            'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
            'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
        ];
        const parts = monthKey.split('-');
        if (parts.length !== 2) return monthKey;
        const year = parts[0];
        const monthIdx = Number(parts[1]) - 1;
        return months[monthIdx] ? `${months[monthIdx]} ${year}` : monthKey;
    };

    useEffect(() => {
        setTimeout(() => setSelectedStudentIds(new Set()), 0);
    }, [studentsData, selectedClass]);

    const filteredStudents = useMemo(() => {
        if (!studentsData) return [];
        let result = studentsData;
        if (searchTerm) {
            result = result.filter(s => s.name.toLowerCase().includes(searchTerm.toLowerCase()));
        }
        if (studentFilter === 'selected') {
            result = result.filter(s => selectedStudentIds.has(s.id));
        } else if (studentFilter === 'unselected') {
            result = result.filter(s => !selectedStudentIds.has(s.id));
        }
        return result;
    }, [studentsData, searchTerm, studentFilter, selectedStudentIds]);

    const isAllSelected = filteredStudents.length > 0 && filteredStudents.every(s => selectedStudentIds.has(s.id));

    const handleSelectAll = (checked: boolean) => {
        setSelectedStudentIds(prev => {
            const next = new Set(prev);
            filteredStudents.forEach(s => {
                if (checked) next.add(s.id);
                else next.delete(s.id);
            });
            return next;
        });
    };

    const handleToggleStudent = (studentId: string) => {
        setSelectedStudentIds(prev => {
            const next = new Set(prev);
            if (next.has(studentId)) next.delete(studentId);
            else next.add(studentId);
            return next;
        });
    };

    const violationsBySemester = useMemo(() => {
        const list = existingViolations || [];
        if (effectiveSemesterFilter === 'all') return list;
        return list.filter(v => v.semester_id === effectiveSemesterFilter);
    }, [existingViolations, effectiveSemesterFilter]);

    const monthOptions = useMemo(() => {
        const countsByMonth = new Map<string, number>();
        violationsBySemester.forEach(v => {
            const key = (v.date || '').slice(0, 7);
            if (/^\d{4}-\d{2}$/.test(key)) {
                countsByMonth.set(key, (countsByMonth.get(key) || 0) + 1);
            }
        });

        const monthKeys = new Set<string>(countsByMonth.keys());

        if (selectedSemesterObj?.start_date && selectedSemesterObj?.end_date) {
            const start = new Date(`${selectedSemesterObj.start_date.slice(0, 7)}-01T00:00:00Z`);
            const end = new Date(`${selectedSemesterObj.end_date.slice(0, 7)}-01T00:00:00Z`);
            if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
                const cursor = new Date(start);
                let guard = 0;
                while (cursor <= end && guard < 18) {
                    const ym = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`;
                    monthKeys.add(ym);
                    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
                    guard += 1;
                }
            }
        }

        const sortedKeys = Array.from(monthKeys).sort((a, b) => a.localeCompare(b));
        return [
            { value: 'all', label: `Semua Bulan (${violationsBySemester.length} pelanggaran)` },
            ...sortedKeys.map(key => {
                const count = countsByMonth.get(key) || 0;
                return {
                    value: key,
                    label: `${formatMonthKeyLabel(key)} (${count})`,
                };
            }),
        ];
    }, [violationsBySemester, selectedSemesterObj]);

    const violationsByPeriod = useMemo(() => {
        if (monthFilter === 'all') return violationsBySemester;
        return violationsBySemester.filter(v => (v.date || '').startsWith(monthFilter));
    }, [violationsBySemester, monthFilter]);

    const periodLabel = useMemo(() => {
        const monthName = monthFilter !== 'all' ? formatMonthKeyLabel(monthFilter) : '';
        if (semesterLabel && monthName) return `${semesterLabel} • ${monthName}`;
        return monthName || semesterLabel;
    }, [semesterLabel, monthFilter]);

    const violationCountByStudent = useMemo(() => {
        const map = new Map<string, number>();
        violationsByPeriod.forEach(v => {
            map.set(v.student_id, (map.get(v.student_id) || 0) + 1);
        });
        return map;
    }, [violationsByPeriod]);

    const filteredViolations = useMemo(() => {
        if (selectedStudentIds.size === 0) return violationsByPeriod;
        return violationsByPeriod.filter(v => selectedStudentIds.has(v.student_id));
    }, [violationsByPeriod, selectedStudentIds]);

    const violationCount = filteredViolations.length;
    const totalPoints = filteredViolations.reduce((sum, v) => sum + v.points, 0);
    const uniqueStudentsWithViolations = new Set(filteredViolations.map(v => v.student_id)).size;

    const mergedPdfStudentCount = includeCleanStudents
        ? selectedStudentIds.size
        : uniqueStudentsWithViolations;

    const handleExport = async (mode: 'pdf_merged' | 'pdf_separate' | 'excel') => {
        if (exportingMode) return;
        if (selectedStudentIds.size === 0) {
            toast.warning('Pilih setidaknya satu siswa untuk diekspor.');
            return;
        }
        if (!studentsData) {
            toast.warning('Data siswa belum siap untuk diekspor.');
            return;
        }

        const allowZeroViolationExport = mode === 'pdf_merged' && includeCleanStudents;
        if (!allowZeroViolationExport && filteredViolations.length === 0) {
            toast.warning('Tidak ada data pelanggaran pada periode ini untuk diekspor.');
            return;
        }

        const selectedStudents = studentsData.filter(s => selectedStudentIds.has(s.id));
        const normalizedStudents = selectedStudents.map(s => ({
            id: s.id,
            name: s.name,
            gender: s.gender,
            avatar_url: s.avatar_url,
        }));

        setExportingMode(mode);
        try {
            if (mode === 'pdf_merged') {
                toast.info('Menyusun 1 file PDF gabungan semua siswa...');
                const result = await exportBulkViolationsToPDF({
                    className,
                    schoolName,
                    violations: filteredViolations,
                    students: normalizedStudents,
                    teacherName: user?.name,
                    includeStudentsWithoutViolations: includeCleanStudents,
                    semesterLabel: periodLabel,
                    monthSlug: monthFilter !== 'all' ? monthFilter : undefined,
                });

                if (result.exportedCount === 0) {
                    toast.warning('Tidak ada siswa terpilih yang memiliki data pelanggaran untuk diekspor.');
                } else {
                    toast.success(`1 file PDF gabungan (${result.exportedCount} siswa) berhasil diunduh!`);
                }
            } else if (mode === 'pdf_separate') {
                let exportedCount = 0;

                for (const student of selectedStudents) {
                    const studentViolations = filteredViolations.filter(v => v.student_id === student.id);
                    if (studentViolations.length === 0) continue;

                    await exportViolationsToPDF({
                        studentName: student.name,
                        className,
                        schoolName,
                        violations: studentViolations,
                        teacherName: user?.name,
                    });
                    exportedCount += 1;

                    // Small delay between downloads to prevent browser blocking
                    await new Promise(resolve => setTimeout(resolve, 300));
                }

                if (exportedCount === 0) {
                    toast.warning('Tidak ada siswa terpilih yang memiliki data pelanggaran untuk diekspor.');
                } else {
                    toast.success(`${exportedCount} file PDF terpisah berhasil diunduh!`);
                }
            } else {
                toast.info('Memproses export Excel...');
                await exportBulkViolationsToExcel({
                    className,
                    schoolName,
                    violations: filteredViolations,
                    students: normalizedStudents,
                    teacherName: user?.name,
                });
                toast.success('Rekap Pelanggaran (Excel) berhasil diunduh!');
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Gagal mengekspor laporan pelanggaran.');
        } finally {
            setExportingMode(null);
        }
    };

    const filterTabs: { value: StudentFilter; label: string }[] = [
        { value: 'all', label: 'Semua' },
        { value: 'selected', label: 'Terpilih' },
        { value: 'unselected', label: 'Belum Dipilih' },
    ];

    return (
        <div className="lg:col-span-3 animate-fade-in-up">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left Column: Configuration */}
                <div className="lg:col-span-1 space-y-6">
                    <div className="bg-white dark:bg-slate-900 rounded-xl transition-all border border-slate-200 dark:border-slate-700 p-5 shadow-sm">
                        <h3 className="font-bold text-lg mb-4 text-slate-900 dark:text-white flex items-center gap-2">
                            <SlidersHorizontal className="w-5 h-5 text-brand-500" />
                            Konfigurasi
                        </h3>

                        <div className="space-y-4">
                            <div>
                                <label htmlFor="export-class-select" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Kelas</label>
                                <CustomDropdown
                                    id="export-class-select"
                                    value={selectedClass}
                                    onChange={setSelectedClass}
                                    disabled={isLoadingClasses}
                                    placeholder="-- Pilih Kelas --"
                                    options={classes?.map(c => ({ value: c.id, label: c.name })) || []}
                                    className="border-slate-200 dark:border-white/10 focus:ring-brand-500"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Filter Semester</label>
                                <SemesterSelector value={semesterFilter} onChange={handleSemesterFilterChange} showIcon={true} />
                            </div>

                            <div>
                                <label htmlFor="month-select" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">Filter Bulan</label>
                                <CustomDropdown
                                    id="month-select"
                                    value={monthFilter}
                                    onChange={setMonthFilter}
                                    disabled={isLoadingViolations}
                                    placeholder="Semua Bulan"
                                    options={monthOptions}
                                    className="border-slate-200 dark:border-white/10 focus:ring-brand-500"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Stats Card */}
                    <div className="bg-white dark:bg-slate-900 rounded-xl transition-all border border-slate-200 dark:border-slate-700 p-5 shadow-sm">
                        <h3 className="font-bold text-lg mb-4 text-slate-900 dark:text-white flex items-center gap-2">
                            <ShieldAlertIcon className="w-5 h-5 text-orange-500" />
                            Statistik
                        </h3>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="p-3 rounded-xl bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800/30 text-center">
                                <p className="text-2xl font-bold text-orange-600 dark:text-orange-400">{violationCount}</p>
                                <p className="text-xs text-orange-500">Pelanggaran</p>
                            </div>
                            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/30 text-center">
                                <p className="text-2xl font-bold text-red-600 dark:text-red-400">{totalPoints}</p>
                                <p className="text-xs text-red-500">Total Poin</p>
                            </div>
                            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/30 text-center">
                                <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{uniqueStudentsWithViolations}</p>
                                <p className="text-xs text-blue-500">Siswa Melanggar</p>
                            </div>
                            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-center">
                                <p className="text-2xl font-bold text-slate-600 dark:text-slate-400">{selectedStudentIds.size}</p>
                                <p className="text-xs text-slate-500">Dipilih</p>
                            </div>
                        </div>
                    </div>

                    {/* Export Card */}
                    {selectedStudentIds.size > 0 && (
                        <div className="bg-gradient-to-br from-brand-700 to-emerald-800 rounded-2xl p-5 shadow-lg text-white space-y-3.5">
                            <div>
                                <h3 className="font-bold text-lg flex items-center gap-2">
                                    <DownloadIcon className="w-5 h-5" />
                                    Export Laporan
                                </h3>
                                <p className="text-xs text-emerald-100/90 mt-1 leading-relaxed">
                                    Semua siswa terpilih digabung dalam 1 file PDF (1 siswa per halaman) agar langsung siap cetak.
                                </p>
                            </div>

                            <label htmlFor="export-include-clean" className="flex items-center gap-2.5 min-h-[44px] text-xs text-emerald-50 cursor-pointer select-none bg-white/10 hover:bg-white/15 transition rounded-xl px-3 py-2.5">
                                <input
                                    id="export-include-clean"
                                    type="checkbox"
                                    checked={includeCleanStudents}
                                    onChange={(e) => setIncludeCleanStudents(e.target.checked)}
                                    disabled={exportingMode !== null}
                                    className="h-4 w-4 rounded accent-emerald-400 shrink-0"
                                />
                                <span>Sertakan siswa tanpa pelanggaran (0 poin)</span>
                            </label>

                            <button
                                type="button"
                                onClick={() => void handleExport('pdf_merged')}
                                disabled={exportingMode !== null || mergedPdfStudentCount === 0}
                                className="w-full min-h-[48px] px-4 py-2.5 bg-white hover:bg-emerald-50 text-emerald-950 rounded-xl font-bold text-sm shadow-sm inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                            >
                                {exportingMode === 'pdf_merged' ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin text-emerald-700 shrink-0" />
                                        <span className="text-emerald-950">Menyusun PDF...</span>
                                    </>
                                ) : (
                                    <>
                                        <FileTextIcon className="w-5 h-5 text-emerald-700 shrink-0" />
                                        <span className="text-emerald-950">
                                            1 PDF Gabungan ({mergedPdfStudentCount} Siswa)
                                        </span>
                                    </>
                                )}
                            </button>

                            <div className="grid grid-cols-2 gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => void handleExport('excel')}
                                    disabled={exportingMode !== null || violationCount === 0}
                                    className="min-h-[44px] px-3 py-2 bg-white/15 hover:bg-white/25 border border-white/25 text-white rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                                >
                                    {exportingMode === 'excel' ? (
                                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                    ) : (
                                        <FileSpreadsheetIcon className="w-4 h-4 shrink-0" />
                                    )}
                                    <span>Excel</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void handleExport('pdf_separate')}
                                    disabled={exportingMode !== null || uniqueStudentsWithViolations === 0}
                                    title="Unduh file PDF terpisah satu per satu untuk setiap siswa yang memiliki pelanggaran"
                                    className="min-h-[44px] px-3 py-2 bg-white/15 hover:bg-white/25 border border-white/25 text-white rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                                >
                                    {exportingMode === 'pdf_separate' ? (
                                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                    ) : (
                                        <Files className="w-4 h-4 shrink-0" />
                                    )}
                                    <span>PDF Terpisah</span>
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Right Column: Student List */}
                <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl transition-all border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col overflow-hidden">
                    {/* Search & Filter Tabs */}
                    <div className="p-4 border-b border-slate-200 dark:border-slate-800">
                        <div className="relative mb-3">
                            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Cari nama siswa..."
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                                className="w-full h-10 pl-10 pr-4 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
                            />
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {filterTabs.map(tab => (
                                <button type="button"
                                    key={tab.value}
                                    onClick={() => setStudentFilter(tab.value)}
                                    className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${studentFilter === tab.value ? 'bg-brand-600 text-white shadow-xs' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Table Header */}
                    <div className="grid grid-cols-12 gap-4 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <div className="col-span-1 flex items-center min-h-[44px] sm:min-h-0">
                            <Checkbox checked={isAllSelected} onChange={e => handleSelectAll(e.target.checked)} aria-label="Pilih semua siswa" />
                        </div>
                        <div className="col-span-7 flex items-center">Nama Siswa</div>
                        <div className="col-span-4 flex items-center justify-end text-right">Status</div>
                    </div>

                    {/* Table Body */}
                    <div className="flex-grow overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                        {isLoadingViolations ? (
                            <div className="p-8 text-center text-sm text-gray-500">Memuat data...</div>
                        ) : filteredStudents.length === 0 ? (
                            <div className="p-8 text-center text-sm text-gray-500">Tidak ada siswa ditemukan.</div>
                        ) : (
                            filteredStudents.map(student => {
                                const count = violationCountByStudent.get(student.id) || 0;
                                const isChecked = selectedStudentIds.has(student.id);
                                return (
                                    <div
                                        key={student.id}
                                        onClick={() => handleToggleStudent(student.id)}
                                        className="grid grid-cols-12 gap-4 items-center px-4 py-3 min-h-[44px] cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                                    >
                                        <div className="col-span-1 flex items-center min-h-[44px]">
                                            <Checkbox
                                                checked={isChecked}
                                                onClick={(e) => e.stopPropagation()}
                                                onChange={(e) => {
                                                    e.stopPropagation();
                                                    handleToggleStudent(student.id);
                                                }}
                                                aria-label={`Pilih ${student.name}`}
                                            />
                                        </div>
                                        <div className="col-span-7 flex items-center gap-3 min-w-0">
                                            <StudentAvatar name={student.name} avatarUrl={student.avatar_url} gender={student.gender} studentId={student.id} />
                                            <div className="min-w-0">
                                                <span className="font-medium text-slate-800 dark:text-white uppercase text-sm block truncate">{student.name}</span>
                                                <span className={`text-[11px] ${count > 0 ? 'text-orange-600 dark:text-orange-400 font-medium' : 'text-slate-400'}`}>
                                                    {count > 0 ? `${count} catatan pelanggaran` : '0 pelanggaran'}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="col-span-4 text-right">
                                            <span className={`text-xs italic ${isChecked ? 'text-emerald-500' : 'text-slate-400'}`}>
                                                {isChecked ? 'Dipilih' : 'Belum dipilih'}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
