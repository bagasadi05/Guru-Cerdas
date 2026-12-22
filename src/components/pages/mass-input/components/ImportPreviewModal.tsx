import React, { useState, useEffect } from 'react';
import { Modal } from '../../../ui/Modal';
import { Button } from '../../../ui/Button';
import { Select } from '../../../ui/Select';
import { Input } from '../../../ui/Input';
import { CheckIcon, AlertTriangleIcon, XCircleIcon } from '../../../Icons';
import { findStudentMatch } from '../../../../utils/studentMatcher';
import { validateSingleGrade } from '../../../../utils/gradeValidator';

interface Student {
    id: string;
    name: string;
}

interface ParsedImportRow {
    name: string;
    score: string | number;
}

interface ImportPreviewModalProps {
    isOpen: boolean;
    onClose: () => void;
    parsedData: ParsedImportRow[];
    students: Student[];
    onConfirm: (mappedScores: Record<string, string>) => void;
}

interface MappedRow {
    excelName: string;
    score: string;
    selectedStudentId: string;
    method: 'exact' | 'partial' | 'token' | 'none';
    confidence: number;
}

export const ImportPreviewModal: React.FC<ImportPreviewModalProps> = ({
    isOpen,
    onClose,
    parsedData,
    students,
    onConfirm,
}) => {
    const [rows, setRows] = useState<MappedRow[]>([]);

    useEffect(() => {
        if (!isOpen || !parsedData || !students) return;

        const initialRows = parsedData.map(row => {
            const match = findStudentMatch(row.name, students);
            return {
                excelName: row.name,
                score: row.score !== undefined && row.score !== null ? String(row.score) : '',
                selectedStudentId: match.studentId,
                method: match.method,
                confidence: match.confidence,
            };
        });
        
        const timer = setTimeout(() => {
            setRows(initialRows);
        }, 0);
        return () => clearTimeout(timer);
    }, [parsedData, students, isOpen]);

    // Handle manual selection of student
    const handleStudentChange = (index: number, studentId: string) => {
        setRows(prev => {
            const next = [...prev];
            const student = students.find(s => s.id === studentId);
            if (student) {
                // If matched manually, determine if it is exact or manual
                const isExact = student.name.toLowerCase().trim() === next[index].excelName.toLowerCase().trim();
                next[index] = {
                    ...next[index],
                    selectedStudentId: studentId,
                    method: isExact ? 'exact' : 'partial',
                    confidence: isExact ? 100 : 90,
                };
            } else {
                next[index] = {
                    ...next[index],
                    selectedStudentId: '',
                    method: 'none',
                    confidence: 0,
                };
            }
            return next;
        });
    };

    // Handle manual change of score
    const handleScoreChange = (index: number, score: string) => {
        setRows(prev => {
            const next = [...prev];
            next[index] = { ...next[index], score };
            return next;
        });
    };

    // Validate each row's score dynamically
    const validatedRows = rows.map(row => {
        const normalizedScore = typeof row.score === 'string' ? row.score.trim().replace(',', '.') : row.score;
        const validation = validateSingleGrade(normalizedScore);
        return {
            ...row,
            validation,
        };
    });

    const mappedStudentIds = rows.map(r => r.selectedStudentId).filter(Boolean);
    const duplicateStudentIds = Array.from(new Set(mappedStudentIds.filter((id, index) => mappedStudentIds.indexOf(id) !== index)));
    const hasDuplicates = duplicateStudentIds.length > 0;

    const hasInvalidScores = validatedRows.some(r => r.selectedStudentId !== '' && r.score.trim() !== '' && !r.validation.isValid);
    const hasErrors = hasInvalidScores;

    // Calculate statistics
    const stats = rows.reduce((acc, row) => {
        if (row.method === 'exact') acc.exact++;
        else if (row.method === 'none') acc.unmatched++;
        else acc.fuzzy++;
        return acc;
    }, { exact: 0, fuzzy: 0, unmatched: 0 });

    const totalRows = rows.length;
    const canApply = rows.some(r => r.selectedStudentId !== '') && !hasInvalidScores;

    const handleApply = () => {
        const mappedScores: Record<string, string> = {};
        rows.forEach(row => {
            if (row.selectedStudentId && row.score.trim() !== '') {
                const parsedVal = parseFloat(row.score.trim().replace(',', '.'));
                if (!isNaN(parsedVal)) {
                    // Round to 2 decimal places
                    const rounded = Math.round(parsedVal * 100) / 100;
                    mappedScores[row.selectedStudentId] = String(Math.min(100, Math.max(0, rounded)));
                }
            }
        });
        onConfirm(mappedScores);
        onClose();
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="Pratinjau Impor Nilai Excel" maxWidth="max-w-4xl">
            <div className="space-y-4">
                {/* Duplicate Student Mapping Warning Banner */}
                {hasDuplicates && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 animate-fade-in">
                        <div className="flex items-start gap-2.5">
                            <AlertTriangleIcon className="w-5 h-5 text-amber-500 mt-0.5 flex-shrink-0" />
                            <div>
                                <p className="text-sm font-bold text-amber-800 dark:text-amber-300">
                                    Duplikasi Siswa Terdeteksi
                                </p>
                                <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                                    Dipetakan ganda: {
                                        duplicateStudentIds.map(id => students.find(s => s.id === id)?.name).filter(Boolean).join(', ')
                                    } (nilai baris terakhir yang akan dipakai).
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {/* Invalid Score Error Banner */}
                {hasErrors && (
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/30 animate-fade-in">
                        <div className="flex items-start gap-2.5">
                            <AlertTriangleIcon className="w-5 h-5 text-red-500 mt-0.5 flex-shrink-0" />
                            <div>
                                <p className="text-sm font-bold text-red-800 dark:text-red-300">
                                    Format Nilai Tidak Valid
                                </p>
                                <p className="text-xs text-red-700 dark:text-red-400 mt-0.5">
                                    Pastikan seluruh skor berupa angka 0–100 (maks. 2 desimal) sebelum menerapkan.
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {/* Summary Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800/60 p-3 rounded-xl text-center">
                        <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">Total Baris</span>
                        <span className="text-xl font-bold text-slate-700 dark:text-slate-200">{totalRows}</span>
                    </div>
                    <div className="bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/30 p-3 rounded-xl text-center">
                        <span className="block text-xs font-semibold text-emerald-600 dark:text-emerald-400">Cocok Sempurna</span>
                        <span className="text-xl font-bold text-emerald-700 dark:text-emerald-400">{stats.exact}</span>
                    </div>
                    <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30 p-3 rounded-xl text-center">
                        <span className="block text-xs font-semibold text-amber-600 dark:text-amber-400">Kecocokan Fuzzy</span>
                        <span className="text-xl font-bold text-amber-700 dark:text-amber-400">{stats.fuzzy}</span>
                    </div>
                    <div className="bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 p-3 rounded-xl text-center">
                        <span className="block text-xs font-semibold text-rose-600 dark:text-rose-400">Tidak Ditemukan</span>
                        <span className="text-xl font-bold text-rose-700 dark:text-rose-400">{stats.unmatched}</span>
                    </div>
                </div>

                {/* Color-coded match distribution bar */}
                {totalRows > 0 && (
                    <div className="space-y-1.5">
                        <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" aria-label="Ringkasan kecocokan impor">
                            {stats.exact > 0 && (
                                <div
                                    className="h-full bg-emerald-500 transition-all duration-300"
                                    style={{ width: `${(stats.exact / totalRows) * 100}%` }}
                                    title={`Cocok Sempurna: ${stats.exact}`}
                                />
                            )}
                            {stats.fuzzy > 0 && (
                                <div
                                    className="h-full bg-amber-400 transition-all duration-300"
                                    style={{ width: `${(stats.fuzzy / totalRows) * 100}%` }}
                                    title={`Fuzzy: ${stats.fuzzy}`}
                                />
                            )}
                            {stats.unmatched > 0 && (
                                <div
                                    className="h-full bg-rose-500 transition-all duration-300"
                                    style={{ width: `${(stats.unmatched / totalRows) * 100}%` }}
                                    title={`Tidak Ditemukan: ${stats.unmatched}`}
                                />
                            )}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>
                                Siap impor: <strong className="text-emerald-600 dark:text-emerald-400">{stats.exact + stats.fuzzy}/{totalRows}</strong> baris
                            </span>
                            {hasDuplicates && (
                                <span className="font-semibold text-amber-600 dark:text-amber-400">
                                    {duplicateStudentIds.length} siswa duplikat
                                </span>
                            )}
                        </div>
                    </div>
                )}

                {/* Table Container */}
                <div className="overflow-x-auto overflow-y-auto border border-gray-200 dark:border-gray-700 rounded-xl max-h-[350px]">
                    <table className="w-full text-sm text-left" aria-label="Tabel Pratinjau Impor Data">
                        <thead className="sticky top-0 bg-gray-50 dark:bg-gray-800 text-xs font-medium text-gray-500 uppercase tracking-wider border-b border-gray-200 dark:border-gray-700 z-10">
                            <tr>
                                <th className="px-4 py-3">Nama di Excel</th>
                                <th className="px-4 py-3">Status Pencocokan</th>
                                <th className="px-4 py-3">Nama Siswa Portal (Manual Override)</th>
                                <th className="px-4 py-3 w-24">Skor</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200 dark:divide-gray-700 bg-white dark:bg-gray-900">
                            {validatedRows.map((row, index) => {
                                const isInvalid = row.selectedStudentId !== '' && row.score.trim() !== '' && !row.validation.isValid;
                                return (
                                    <tr key={index} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                                        <td className="px-4 py-3 font-medium text-gray-900 dark:text-white max-w-[200px] truncate">
                                            {row.excelName}
                                        </td>
                                        <td className="px-4 py-3">
                                            {row.method === 'exact' && (
                                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/50">
                                                    <CheckIcon className="w-3.5 h-3.5 mr-1" />
                                                    Sempurna (100%)
                                                </span>
                                            )}
                                            {row.method !== 'exact' && row.method !== 'none' && (
                                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200 dark:border-amber-900/50">
                                                    <AlertTriangleIcon className="w-3.5 h-3.5 mr-1" />
                                                    Fuzzy ({row.confidence}%)
                                                </span>
                                            )}
                                            {row.method === 'none' && (
                                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50">
                                                    <XCircleIcon className="w-3.5 h-3.5 mr-1" />
                                                    Tidak Cocok
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 min-w-[220px]">
                                            <Select
                                                value={row.selectedStudentId}
                                                onChange={(e) => handleStudentChange(index, e.target.value)}
                                                className={`h-9 text-xs rounded-lg ${row.method === 'none' ? 'border-rose-300 dark:border-rose-800' : ''}`}
                                            >
                                                <option value="">-- Hubungkan dengan Siswa --</option>
                                                {students.map(s => (
                                                    <option key={s.id} value={s.id}>
                                                        {s.name}
                                                    </option>
                                                ))}
                                            </Select>
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="relative">
                                                <Input
                                                    type="text"
                                                    value={row.score}
                                                    onChange={(e) => handleScoreChange(index, e.target.value)}
                                                    className={`h-9 text-center font-semibold text-xs rounded-lg ${
                                                        isInvalid
                                                            ? 'border-red-500 focus:border-red-500 focus:ring-red-500 bg-red-50 dark:bg-red-950/20 text-red-900 dark:text-red-100'
                                                            : ''
                                                    }`}
                                                    placeholder="0-100"
                                                />
                                                {isInvalid && (
                                                    <span className="block mt-1 text-[10px] text-red-500 font-medium text-left">
                                                        {row.validation.error}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {/* Footer buttons */}
                <div className="flex justify-end gap-2 pt-2">
                    <Button variant="ghost" onClick={onClose}>
                        Batal
                    </Button>
                    <Button
                        onClick={handleApply}
                        disabled={!canApply}
                        className="bg-brand-600 hover:bg-brand-700 text-white shadow-md shadow-brand-600/20"
                    >
                        Terapkan Nilai
                    </Button>
                </div>
            </div>
        </Modal>
    );
};
