import React, { useMemo } from 'react';
import { StudentRow, AttendanceRecord, AttendanceStatus } from '../../types';
import { statusOptions } from '../../constants';
import { InfoIcon, PencilIcon, Share2Icon } from '../Icons';
import { CheckSquare, Square } from 'lucide-react';
import { createWhatsAppLink, generateAttendanceMessage } from '../../utils/whatsappUtils';
import { getStudentAvatar, getDefaultAvatar } from '../../utils/avatarUtils';

interface AttendanceStudentCardProps {
    student: StudentRow;
    index: number;
    record?: AttendanceRecord;
    isSelected: boolean;
    isHighlighted: boolean;
    formattedDate: string;
    onStatusChange: (studentId: string, status: AttendanceStatus) => void;
    onNoteClick: (studentId: string, currentNote: string) => void;
    onToggleSelect: (studentId: string) => void;
    isLocked?: boolean;
}

export const AttendanceStudentCard = React.memo<AttendanceStudentCardProps>(({
    student,
    index,
    record,
    isSelected,
    isHighlighted,
    formattedDate,
    onStatusChange,
    onNoteClick,
    onToggleSelect,
    isLocked = false,
}) => {
    return (
        <div
            id={`student-${student.id}`}
            className={`
                attendance-student-card group flex flex-col p-3 sm:p-4 rounded-xl bg-white dark:bg-slate-900 border shadow-sm
                sm:hover:shadow-md sm:hover:border-emerald-500/40 dark:sm:hover:border-emerald-500/40 sm:hover:-translate-y-0.5
                transition-colors duration-150 card-interactive
                ${isHighlighted ? 'ring-2 ring-emerald-500' : ''}
                ${isSelected
                    ? 'border-emerald-400 dark:border-emerald-600 bg-emerald-50/50 dark:bg-emerald-900/10'
                    : 'border-slate-200/80 dark:border-white/10'
                }
            `}
            style={{ contentVisibility: 'auto', containIntrinsicSize: '150px' }}
        >
            {/* Student actions use a separate row on small screens. */}
            <div className="grid grid-cols-[44px_40px_minmax(0,1fr)] gap-x-2 gap-y-1 items-start min-w-0 sm:flex sm:items-center">
                <button type="button"
                    onClick={() => onToggleSelect(student.id)}
                    disabled={isLocked}
                    className="shrink-0 w-11 h-11 -ml-2 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 active:scale-90 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg"
                    aria-label={isSelected ? `Batalkan pilihan ${student.name}` : `Pilih ${student.name}`}
                    aria-pressed={isSelected}
                >
                    <span className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors duration-150
                        ${isSelected
                            ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/30'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600'
                        }
                    `}>
                        {isSelected ? (
                            <CheckSquare className="w-4 h-4" />
                        ) : (
                            <Square className="w-3.5 h-3.5" />
                        )}
                    </span>
                </button>

                <span className="hidden lg:block text-slate-600 dark:text-slate-300 font-bold font-mono w-6 text-right flex-shrink-0 text-sm">{index + 1}</span>
                <div className="relative shrink-0">
                    <img
                        src={getStudentAvatar(student.avatar_url, student.gender, student.id, student.name, 'sm')}
                        alt={student.name}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                            const target = e.currentTarget;
                            const fallbackSrc = getDefaultAvatar(student.gender, student.id);
                            if (target.src !== fallbackSrc) {
                                target.src = fallbackSrc;
                            }
                        }}
                        className="w-10 h-10 rounded-full object-cover border-2 border-white dark:border-slate-700 shadow-sm"
                    />
                    {record?.status && (() => {
                        const statusOpt = statusOptions.find(opt => opt.value === record.status);
                        if (!statusOpt) return null;
                        return (
                            <div className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border-2 border-white dark:border-slate-800 flex items-center justify-center text-white
                                ${statusOpt.value === 'Hadir' ? 'bg-emerald-500' :
                                    statusOpt.value === 'Sakit' ? 'bg-sky-500' :
                                        statusOpt.value === 'Izin' ? 'bg-amber-500' : 'bg-rose-500'}`}
                            >
                                <statusOpt.icon className="w-3 h-3" />
                            </div>
                        );
                    })()}
                </div>
                <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-sm lg:text-base leading-snug text-slate-800 dark:text-white !whitespace-normal !overflow-visible !text-clip break-words">
                        {student.name}
                    </h4>
                    {(() => {
                        const isSystemNote = record?.note?.includes('[Auto-fill');
                        const customNote = isSystemNote ? '' : (record?.note || '');

                        if (customNote) {
                            return (
                                <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium truncate flex items-center gap-1 mt-0.5" title={customNote}>
                                    <InfoIcon className="w-3 h-3 shrink-0" /> {customNote}
                                </p>
                            );
                        }

                        if (record?.status) {
                            return (
                                <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                                    Status: <span className="font-semibold text-slate-700 dark:text-slate-200">{record.status}</span>
                                </p>
                            );
                        }

                        return (
                            <p className="text-sm font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                                Belum diabsen
                            </p>
                        );
                    })()}
                </div>

                <div className="col-span-3 flex flex-wrap items-center justify-end gap-1 sm:ml-auto sm:shrink-0">
                {(() => {
                    const isSystemNote = record?.note?.includes('[Auto-fill');
                    const customNote = isSystemNote ? '' : (record?.note || '');
                    const hasCustomNote = !!customNote.trim();

                    return (
                        <button type="button"
                            onClick={() => onNoteClick(student.id, customNote)}
                            disabled={isLocked}
                            className={`
                                shrink-0 w-11 h-11 flex items-center justify-center rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 active:scale-90 duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500
                                ${hasCustomNote
                                    ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 font-bold'
                                    : 'text-slate-600 hover:text-emerald-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                                }
                            `}
                            title={isLocked ? 'Semester terkunci' : (hasCustomNote ? `Edit catatan: "${customNote}"` : 'Tambah catatan')}
                            aria-label={isLocked ? 'Catatan dinonaktifkan karena semester terkunci' : (hasCustomNote ? 'Edit catatan siswa' : 'Tambah catatan siswa')}
                        >
                            <PencilIcon className="w-4 h-4" aria-hidden="true" />
                            <span className="sr-only">{hasCustomNote ? 'Edit catatan' : 'Tambah catatan'}</span>
                        </button>
                    );
                })()}
                {(() => {
                    const hasValidPhone = !!(student.parent_phone && student.parent_phone.trim().replace(/\D/g, '').length >= 8);
                    return hasValidPhone ? (
                        <a
                            href={createWhatsAppLink(student.parent_phone!, generateAttendanceMessage(student.name, record?.status || 'Belum Diabsen', formattedDate))}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 w-11 h-11 -mr-1 flex items-center justify-center rounded-xl transition-colors text-slate-600 dark:text-slate-300 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 cursor-pointer active:scale-90 duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                            title="Kirim notifikasi via WhatsApp"
                            aria-label={`Kirim notifikasi kehadiran ${student.name} via WhatsApp`}
                        >
                            <Share2Icon className="w-4 h-4" aria-hidden="true" />
                        </a>
                    ) : (
                        <div className="flex items-center gap-1 -mr-1">
                            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 sm:hidden">
                                No. WA belum diisi
                            </span>
                            <button type="button"
                                disabled
                                className="shrink-0 w-11 h-11 flex items-center justify-center rounded-xl text-slate-400 dark:text-slate-500 cursor-not-allowed opacity-60"
                                title="Nomor WhatsApp orang tua belum diisi"
                                aria-label="Kirim via WhatsApp (nomor orang tua tidak tersedia)"
                            >
                                <Share2Icon className="w-4 h-4" aria-hidden="true" />
                            </button>
                        </div>
                    );
                })()}
                </div>
            </div>

            {/* 2. Attendance status buttons */}
            <div className="mt-2 sm:mt-3 bg-slate-100/70 dark:bg-slate-800/60 p-1.5 sm:p-2 rounded-xl border border-slate-200/60 dark:border-slate-700/50">
                <div
                    role="group"
                    aria-label={`Status kehadiran ${student.name}`}
                    className="grid grid-cols-3 min-[390px]:grid-cols-5 gap-1 sm:gap-2 w-full"
                    data-tutorial="attendance-status-group"
                >
                    {statusOptions.map((opt) => {
                        const isActive = record?.status === opt.value;
                        const initial = opt.value.charAt(0).toUpperCase();

                        let circleClass = "";
                        let textClass = "";

                        if (isActive) {
                            if (opt.value === AttendanceStatus.Hadir) {
                                circleClass = "bg-emerald-500 border-emerald-500 text-white shadow-sm ring-2 ring-emerald-500 ring-offset-2 dark:ring-offset-slate-800";
                            } else if (opt.value === AttendanceStatus.Sakit) {
                                circleClass = "bg-sky-500 border-sky-500 text-white shadow-sm ring-2 ring-sky-500 ring-offset-2 dark:ring-offset-slate-800";
                            } else if (opt.value === AttendanceStatus.Izin) {
                                circleClass = "bg-amber-500 border-amber-500 text-white shadow-sm ring-2 ring-amber-500 ring-offset-2 dark:ring-offset-slate-800";
                            } else if (opt.value === AttendanceStatus.Alpha) {
                                circleClass = "bg-rose-500 border-rose-500 text-white shadow-sm ring-2 ring-rose-500 ring-offset-2 dark:ring-offset-slate-800";
                            } else if (opt.value === AttendanceStatus.Libur) {
                                circleClass = "bg-purple-500 border-purple-500 text-white shadow-sm ring-2 ring-purple-500 ring-offset-2 dark:ring-offset-slate-800";
                            }
                            textClass = "text-slate-800 dark:text-white font-bold";
                        } else {
                            circleClass = "bg-white/50 dark:bg-slate-800 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 group-hover/btn:border-brand-300 dark:group-hover/btn:border-brand-500 shadow-sm transition-colors duration-150";
                            textClass = "text-slate-600 dark:text-slate-300 font-medium group-hover/btn:text-brand-600 dark:group-hover/btn:text-brand-400";
                        }

                        return (
                            <button type="button"
                                key={opt.value}
                                onClick={() => onStatusChange(student.id, opt.value)}
                                disabled={isLocked}
                                className="group/btn flex flex-col items-center justify-start gap-1 py-1 px-0.5 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-800 min-h-[44px] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 active:scale-90 transition-colors duration-150 select-none"
                                title={isLocked ? 'Semester terkunci' : opt.label}
                                aria-label={`${opt.label} untuk ${student.name}`}
                                aria-pressed={isActive}
                            >
                                <div className={`w-8 h-8 sm:w-9 sm:h-9 lg:w-10 lg:h-10 rounded-full border flex items-center justify-center shrink-0 transition-colors duration-150 ${circleClass}`}>
                                    <span className="text-xs lg:text-sm font-bold">{initial}</span>
                                </div>
                                <span className={`text-xs transition-colors w-full text-center whitespace-nowrap overflow-hidden text-ellipsis ${textClass}`}>
                                    {opt.label}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

        </div>
    );
});
AttendanceStudentCard.displayName = 'AttendanceStudentCard';

interface AttendanceListProps {
    students: StudentRow[];
    attendanceRecords: Record<string, AttendanceRecord>;
    selectedDate: string;
    selectedStudents: Set<string>;
    onStatusChange: (studentId: string, status: AttendanceStatus) => void;
    onNoteClick: (studentId: string, currentNote: string) => void;
    onToggleSelect: (studentId: string) => void;
    onSelectAll: () => void;
    highlightedStudentId?: string | null;
    showSelectionHeader?: boolean;
    isLocked?: boolean;
}

export const AttendanceList: React.FC<AttendanceListProps> = ({
    students,
    attendanceRecords,
    selectedDate,
    selectedStudents,
    onStatusChange,
    onNoteClick,
    onToggleSelect,
    onSelectAll,
    highlightedStudentId,
    showSelectionHeader = true,
    isLocked = false,
}) => {
    const formattedDate = new Date(`${selectedDate}T00:00:00`).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });

    const allSelected = useMemo(() => {
        return students.length > 0 && students.every(s => selectedStudents.has(s.id));
    }, [students, selectedStudents]);

    return (
        <div className="space-y-2 lg:space-y-3">
            {isLocked && (
                <p className="px-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                    Semester terkunci — perubahan status, catatan, dan pilihan siswa dinonaktifkan.
                </p>
            )}
            {/* Select All Header */}
            {showSelectionHeader && <div className="flex items-center justify-between px-1 pb-1">
                <button type="button"
                    onClick={onSelectAll}
                    disabled={isLocked}
                    className="min-h-11 flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-lg disabled:cursor-not-allowed disabled:opacity-50"
                >
                    {allSelected ? (
                        <CheckSquare className="w-4 h-4 text-emerald-500" />
                    ) : (
                        <Square className="w-4 h-4" />
                    )}
                    {allSelected ? 'Batal Pilih Semua' : `Pilih Semua (${students.length})`}
                </button>
                {selectedStudents.size > 0 && (
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 px-2.5 py-1 rounded-full border border-emerald-200/50 dark:border-emerald-800">
                        {selectedStudents.size} terpilih
                    </span>
                )}
            </div>}

            {students.map((student, index) => (
                <AttendanceStudentCard
                    key={student.id}
                    student={student}
                    index={index}
                    record={attendanceRecords[student.id]}
                    isSelected={selectedStudents.has(student.id)}
                    isHighlighted={highlightedStudentId === student.id}
                    formattedDate={formattedDate}
                    onStatusChange={onStatusChange}
                    onNoteClick={onNoteClick}
                    onToggleSelect={onToggleSelect}
                    isLocked={isLocked}
                />
            ))}
        </div>
    );
};
