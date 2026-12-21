import { supabase } from '../../../../../services/supabase';
import { getJsPDF, getAutoTable } from '../../../../../utils/dynamicImports';
import { addPdfHeader, ensureLogosLoaded } from '../../../../../utils/pdfHeaderUtils';
import { formatExportDate } from '../../../../../utils/exportFormatUtils';
import { fetchAllPages } from '../../../../../utils/fetchAllPages';
import {
    parseLocalDate,
    getActiveMeetingDays,
    compareEnrollmentsByClassAndName,
    resolveAttendancePeriod,
    MonthPeriodItem,
} from '../../extracurricularUtils';
import type { CellHookData, RowInput, CellInput } from 'jspdf-autotable';
import {
    DEFAULT_SCHOOL_NAME,
    formatSignatureDateLine,
    normalizeAttendanceStatus,
    sanitizeFileNamePart,
    type AutoTableDoc,
    type ExportAttendanceOptions,
} from './types';

interface PeriodAttendanceRow {
    id?: string;
    student_id: string | null;
    extracurricular_student_id: string | null;
    date: string;
    status: string;
}

const MAX_DAYS_PER_DETAIL_PAGE = 18;
const MAX_MONTHS_PER_SUMMARY_PAGE = 6;

function chunkArray<T>(items: T[], chunkSize: number): T[][] {
    if (items.length === 0) return [[]];
    const chunks: T[][] = [];
    for (let i = 0; i < items.length; i += chunkSize) {
        chunks.push(items.slice(i, i + chunkSize));
    }
    return chunks;
}

export async function exportAttendancePDF(options: ExportAttendanceOptions): Promise<void> {
    const { selectedExtracurricular, enrollments, queryClient } = options;
    const period = resolveAttendancePeriod(options);
    const schoolName = options.schoolName?.trim() || DEFAULT_SCHOOL_NAME;

    const periodAttendance = await queryClient.fetchQuery({
        queryKey: [
            'export_attendance_period',
            selectedExtracurricular.id,
            period.startDate,
            period.endDate,
        ],
        queryFn: async () =>
            fetchAllPages<PeriodAttendanceRow>((from, to) =>
                supabase
                    .from('extracurricular_attendance')
                    .select('id, student_id, extracurricular_student_id, date, status')
                    .eq('extracurricular_id', selectedExtracurricular.id)
                    .is('deleted_at', null)
                    .gte('date', period.startDate)
                    .lte('date', period.endDate)
                    .order('id', { ascending: true })
                    .range(from, to)
            ),
    });

    // Scope attendance records strictly to currently enrolled active participants
    const activeParticipantKeys = new Set(
        enrollments.map((e) => `${e.participantType}:${e.participantId}`)
    );

    const exportAttendanceMap: Record<string, string> = {};
    const recordedDaysByMonthKey: Record<string, Set<number>> = {};

    periodAttendance?.forEach((record) => {
        const id = record.student_id
            ? `student:${record.student_id}`
            : record.extracurricular_student_id
              ? `extracurricular_student:${record.extracurricular_student_id}`
              : '';
        if (!id || !activeParticipantKeys.has(id)) return;

        const normalizedStatus = normalizeAttendanceStatus(record.status);
        exportAttendanceMap[`${id}:${record.date}`] = normalizedStatus;

        const { year, month, day } = parseLocalDate(record.date);
        const mKey = `${year}-${month}`;
        if (!recordedDaysByMonthKey[mKey]) {
            recordedDaysByMonthKey[mKey] = new Set<number>();
        }
        recordedDaysByMonthKey[mKey].add(day);
    });

    const activeMeetingDaysByMonth: Record<string, { day: number; dayName: string }[]> = {};
    period.months.forEach((m) => {
        const mKey = `${m.year}-${m.month}`;
        const recordedSet = recordedDaysByMonthKey[mKey] || new Set<number>();
        activeMeetingDaysByMonth[mKey] = getActiveMeetingDays(
            m.year,
            m.month,
            m.daysInMonth,
            selectedExtracurricular.schedule_day,
            recordedSet
        );
    });

    const sortedEnrollments = [...enrollments].sort(compareEnrollmentsByClassAndName);

    const { default: jsPDF } = await getJsPDF();
    const { default: autoTable } = await getAutoTable();
    const doc = new jsPDF('l', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const maxTitleWidth = Math.max(120, pageWidth - 28);
    const sigMaxWidth = 95;

    await ensureLogosLoaded();

    const printDateStr = new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
    const coachDisplay =
        selectedExtracurricular.coach_name?.trim() ||
        '....................................';
    const sigDateText = formatSignatureDateLine(options.city, printDateStr);

    const drawFooter = () => {
        doc.setFontSize(8);
        doc.setTextColor(100);
        doc.text(
            `Dicetak dari ${schoolName} pada ${new Date().toLocaleDateString('id-ID')}`,
            14,
            pageHeight - 6
        );
        doc.text(
            `Halaman ${doc.internal.pages!.length - 1}`,
            pageWidth - 25,
            pageHeight - 6
        );
    };

    const drawSignature = (finalY: number) => {
        const rightColX = pageWidth - 60;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(0, 0, 0);
        doc.text(sigDateText, rightColX, finalY + 6, {
            align: 'center',
            maxWidth: sigMaxWidth,
        });
        doc.text(
            `Pembina Ekstrakurikuler ${selectedExtracurricular.name}`,
            rightColX,
            finalY + 10.5,
            { align: 'center', maxWidth: sigMaxWidth }
        );
        doc.setFont('helvetica', 'bold');
        doc.text(`( ${coachDisplay} )`, rightColX, finalY + 28, {
            align: 'center',
            maxWidth: sigMaxWidth,
        });
    };

    // Helper to draw single month attendance page(s) into doc, chunking wide day columns
    const drawSingleMonthPage = (m: MonthPeriodItem) => {
        const mKey = `${m.year}-${m.month}`;
        const activeMeetingDays = activeMeetingDaysByMonth[mKey] || [];
        const dayChunks = chunkArray(activeMeetingDays, MAX_DAYS_PER_DETAIL_PAGE);

        // Precompute full-month totals per enrollment so split chunks still report accurate H/S/I/A
        const fullMonthTotals = new Map<string, { h: number; s: number; iz: number; a: number }>();
        sortedEnrollments.forEach((enrollment) => {
            const id = `${enrollment.participantType}:${enrollment.participantId}`;
            let h = 0,
                s = 0,
                iz = 0,
                a = 0;
            activeMeetingDays.forEach((item) => {
                const dateStr = `${m.year}-${String(m.month + 1).padStart(2, '0')}-${String(item.day).padStart(2, '0')}`;
                const status = exportAttendanceMap[`${id}:${dateStr}`] || '';
                if (status === 'hadir') h++;
                else if (status === 'sakit') s++;
                else if (status === 'izin') iz++;
                else if (status === 'alpha') a++;
            });
            fullMonthTotals.set(id, { h, s, iz, a });
        });

        dayChunks.forEach((dayChunk, chunkIdx) => {
            if (chunkIdx > 0) {
                doc.addPage('a4', 'l');
            }
            const isLastChunk = chunkIdx === dayChunks.length - 1;
            const partLabel =
                dayChunks.length > 1 ? ` (Bagian ${chunkIdx + 1}/${dayChunks.length})` : '';

            const headerY = addPdfHeader(doc, {
                schoolName,
                orientation: 'landscape',
            });

            const titleText = `DAFTAR HADIR EKSTRAKURIKULER ${selectedExtracurricular.name.toUpperCase()}${partLabel}`;
            const subText = `BULAN: ${m.monthName.toUpperCase()} ${m.year} - TAHUN PELAJARAN ${period.academicYear}`;
            const infoText = `PEMBINA: ${(selectedExtracurricular.coach_name || '-').toUpperCase()} • JADWAL: ${(selectedExtracurricular.schedule_day || '-').toUpperCase()} ${selectedExtracurricular.schedule_time || ''}`;

            doc.setFontSize(11);
            doc.setFont('helvetica', 'bold');
            doc.text(titleText, pageWidth / 2, headerY - 1, {
                align: 'center',
                maxWidth: maxTitleWidth,
            });
            doc.setFontSize(8.5);
            doc.setFont('helvetica', 'normal');
            doc.text(subText, pageWidth / 2, headerY + 3.5, {
                align: 'center',
                maxWidth: maxTitleWidth,
            });
            doc.setFontSize(8);
            doc.text(infoText, pageWidth / 2, headerY + 7.5, {
                align: 'center',
                maxWidth: maxTitleWidth,
            });

            doc.setDrawColor(15, 118, 110);
            doc.setLineWidth(0.4);
            doc.line(14, headerY + 10.5, pageWidth - 14, headerY + 10.5);
            doc.setDrawColor(0, 0, 0);

            const hasDays = dayChunk.length > 0;
            const dayColCount = hasDays ? dayChunk.length : 1;

            const headRow1: CellInput[] = [
                {
                    content: 'NO',
                    rowSpan: 2,
                    styles: {
                        halign: 'center' as const,
                        valign: 'middle' as const,
                        fillColor: [51, 65, 85],
                    },
                },
                {
                    content: 'NAMA SISWA',
                    rowSpan: 2,
                    styles: {
                        halign: 'left' as const,
                        valign: 'middle' as const,
                        fillColor: [51, 65, 85],
                    },
                },
                {
                    content: 'KELAS',
                    rowSpan: 2,
                    styles: {
                        halign: 'center' as const,
                        valign: 'middle' as const,
                        fillColor: [51, 65, 85],
                    },
                },
                {
                    content: 'TANGGAL PERTEMUAN',
                    colSpan: Math.max(1, dayColCount),
                    styles: {
                        halign: 'center' as const,
                        valign: 'middle' as const,
                        fillColor: [245, 158, 11],
                    },
                },
            ];

            if (isLastChunk) {
                headRow1.push({
                    content: 'JUMLAH',
                    colSpan: 4,
                    styles: {
                        halign: 'center' as const,
                        valign: 'middle' as const,
                        fillColor: [2, 132, 199],
                    },
                });
            }

            const headRow2: CellInput[] = hasDays
                ? dayChunk.map((item) => ({
                      content: `${item.day}\n(${item.dayName})`,
                      styles: {
                          halign: 'center' as const,
                          valign: 'middle' as const,
                          fillColor: [253, 230, 138],
                          textColor: [15, 23, 42] as [number, number, number],
                      },
                  }))
                : [
                      {
                          content: '-',
                          styles: {
                              halign: 'center' as const,
                              valign: 'middle' as const,
                              fillColor: [253, 230, 138],
                              textColor: [15, 23, 42] as [number, number, number],
                          },
                      },
                  ];

            // Consistent H/S/I/A order matching cumulative exports
            if (isLastChunk) {
                headRow2.push(
                    {
                        content: 'H',
                        styles: {
                            halign: 'center' as const,
                            valign: 'middle' as const,
                            fillColor: [186, 230, 253],
                            textColor: [21, 128, 61] as [number, number, number],
                        },
                    },
                    {
                        content: 'S',
                        styles: {
                            halign: 'center' as const,
                            valign: 'middle' as const,
                            fillColor: [186, 230, 253],
                            textColor: [180, 83, 9] as [number, number, number],
                        },
                    },
                    {
                        content: 'I',
                        styles: {
                            halign: 'center' as const,
                            valign: 'middle' as const,
                            fillColor: [186, 230, 253],
                            textColor: [29, 78, 216] as [number, number, number],
                        },
                    },
                    {
                        content: 'A',
                        styles: {
                            halign: 'center' as const,
                            valign: 'middle' as const,
                            fillColor: [186, 230, 253],
                            textColor: [185, 28, 28] as [number, number, number],
                        },
                    }
                );
            }

            const tableRows = sortedEnrollments.map((enrollment, index) => {
                const id = `${enrollment.participantType}:${enrollment.participantId}`;
                const dailyStatuses = hasDays
                    ? dayChunk.map((item) => {
                          const dateStr = `${m.year}-${String(m.month + 1).padStart(2, '0')}-${String(item.day).padStart(2, '0')}`;
                          const status = exportAttendanceMap[`${id}:${dateStr}`] || '';
                          if (status === 'hadir') return 'H';
                          if (status === 'sakit') return 'S';
                          if (status === 'izin') return 'I';
                          if (status === 'alpha') return 'A';
                          if (status === 'libur') return 'L';
                          return '';
                      })
                    : ['-'];

                const totals = fullMonthTotals.get(id) || { h: 0, s: 0, iz: 0, a: 0 };
                return isLastChunk
                    ? [
                          index + 1,
                          enrollment.name,
                          enrollment.className || '-',
                          ...dailyStatuses,
                          String(totals.h),
                          String(totals.s),
                          String(totals.iz),
                          String(totals.a),
                      ]
                    : [index + 1, enrollment.name, enrollment.className || '-', ...dailyStatuses];
            });

            const summaryStartIdx = 3 + dayColCount;

            autoTable(doc, {
                head: [headRow1, headRow2] as RowInput[],
                body: tableRows,
                startY: headerY + 12.5,
                theme: 'grid',
                showHead: 'everyPage',
                margin: { top: 12, bottom: 45, left: 10, right: 10 },
                styles: { fontSize: 6.5, cellPadding: 0.6, halign: 'center' },
                columnStyles: {
                    0: { cellWidth: 8, halign: 'center' },
                    1: { cellWidth: 45, halign: 'left', fontStyle: 'bold' },
                    2: { cellWidth: 16, halign: 'center' },
                },
                alternateRowStyles: { fillColor: [248, 250, 252] },
                didParseCell: (data: CellHookData) => {
                    if (data.section === 'body') {
                        const colIdx = data.column.index;
                        const val = String(data.cell.raw || '');
                        if (colIdx >= 3 && colIdx < summaryStartIdx) {
                            if (val === 'H') {
                                data.cell.styles.textColor = [21, 128, 61];
                                data.cell.styles.fontStyle = 'bold';
                            } else if (val === 'S') {
                                data.cell.styles.textColor = [180, 83, 9];
                                data.cell.styles.fillColor = [254, 243, 199];
                                data.cell.styles.fontStyle = 'bold';
                            } else if (val === 'I') {
                                data.cell.styles.textColor = [29, 78, 216];
                                data.cell.styles.fillColor = [219, 234, 254];
                                data.cell.styles.fontStyle = 'bold';
                            } else if (val === 'A') {
                                data.cell.styles.textColor = [185, 28, 28];
                                data.cell.styles.fillColor = [254, 226, 226];
                                data.cell.styles.fontStyle = 'bold';
                            } else if (val === 'L') {
                                data.cell.styles.textColor = [100, 116, 139];
                                data.cell.styles.fillColor = [226, 232, 240];
                                data.cell.styles.fontStyle = 'bold';
                            }
                        } else if (isLastChunk && colIdx >= summaryStartIdx) {
                            data.cell.styles.fontStyle = 'bold';
                            data.cell.styles.fillColor = [240, 249, 255];
                            if (colIdx === summaryStartIdx)
                                data.cell.styles.textColor = [21, 128, 61];
                            else if (colIdx === summaryStartIdx + 1)
                                data.cell.styles.textColor = [180, 83, 9];
                            else if (colIdx === summaryStartIdx + 2)
                                data.cell.styles.textColor = [29, 78, 216];
                            else if (colIdx === summaryStartIdx + 3)
                                data.cell.styles.textColor = [185, 28, 28];
                        }
                    }
                },
                didDrawPage: drawFooter,
            });

            if (isLastChunk) {
                const finalY = (doc as unknown as AutoTableDoc).lastAutoTable?.finalY || headerY + 20;
                drawSignature(finalY);
            }
        });
    };

    // ==========================================
    // CASE A: 1 BULAN (SINGLE MONTH)
    // ==========================================
    if (period.months.length === 1) {
        drawSingleMonthPage(period.months[0]);
    }
    // ==========================================
    // CASE B: BULAN - BULAN / SEMESTER
    // ==========================================
    else {
        // Precompute per-month & cumulative totals per enrollment
        const enrollmentStats = new Map<
            string,
            {
                monthly: Map<string, { h: number; s: number; i: number; a: number }>;
                cumH: number;
                cumS: number;
                cumI: number;
                cumA: number;
            }
        >();

        sortedEnrollments.forEach((enrollment) => {
            const id = `${enrollment.participantType}:${enrollment.participantId}`;
            const monthly = new Map<string, { h: number; s: number; i: number; a: number }>();
            let cumH = 0,
                cumS = 0,
                cumI = 0,
                cumA = 0;

            period.months.forEach((m) => {
                const mKey = `${m.year}-${m.month}`;
                const days = activeMeetingDaysByMonth[mKey] || [];
                let mH = 0,
                    mS = 0,
                    mI = 0,
                    mA = 0;
                days.forEach((item) => {
                    const dateStr = `${m.year}-${String(m.month + 1).padStart(2, '0')}-${String(item.day).padStart(2, '0')}`;
                    const status = exportAttendanceMap[`${id}:${dateStr}`] || '';
                    if (status === 'hadir') mH++;
                    else if (status === 'sakit') mS++;
                    else if (status === 'izin') mI++;
                    else if (status === 'alpha') mA++;
                    // 'libur' is excluded from totals & % Hadir denominator
                });
                monthly.set(mKey, { h: mH, s: mS, i: mI, a: mA });
                cumH += mH;
                cumS += mS;
                cumI += mI;
                cumA += mA;
            });

            enrollmentStats.set(id, { monthly, cumH, cumS, cumI, cumA });
        });

        const monthChunks = chunkArray(period.months, MAX_MONTHS_PER_SUMMARY_PAGE);

        monthChunks.forEach((monthChunk, chunkIdx) => {
            if (chunkIdx > 0) {
                doc.addPage('a4', 'l');
            }
            const isLastChunk = chunkIdx === monthChunks.length - 1;
            const partLabel =
                monthChunks.length > 1 ? ` (Bagian ${chunkIdx + 1}/${monthChunks.length})` : '';

            const headerY = addPdfHeader(doc, {
                schoolName,
                orientation: 'landscape',
            });

            const titleText = `REKAPITULASI PRESENSI EKSTRAKURIKULER ${selectedExtracurricular.name.toUpperCase()}${partLabel}`;
            const subText = period.titlePeriodText;
            const infoText = `PEMBINA: ${(selectedExtracurricular.coach_name || '-').toUpperCase()} • JADWAL: ${(selectedExtracurricular.schedule_day || '-').toUpperCase()} ${selectedExtracurricular.schedule_time || ''} • TOTAL ANGGOTA: ${enrollments.length} SISWA`;

            doc.setFontSize(11);
            doc.setFont('helvetica', 'bold');
            doc.text(titleText, pageWidth / 2, headerY - 1, {
                align: 'center',
                maxWidth: maxTitleWidth,
            });
            doc.setFontSize(8.5);
            doc.setFont('helvetica', 'normal');
            doc.text(subText, pageWidth / 2, headerY + 3.5, {
                align: 'center',
                maxWidth: maxTitleWidth,
            });
            doc.setFontSize(8);
            doc.text(infoText, pageWidth / 2, headerY + 7.5, {
                align: 'center',
                maxWidth: maxTitleWidth,
            });

            doc.setDrawColor(15, 118, 110);
            doc.setLineWidth(0.4);
            doc.line(14, headerY + 10.5, pageWidth - 14, headerY + 10.5);
            doc.setDrawColor(0, 0, 0);

            const headRow1: CellInput[] = [
                {
                    content: 'NO',
                    rowSpan: 2,
                    styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [51, 65, 85] },
                },
                {
                    content: 'NAMA SISWA',
                    rowSpan: 2,
                    styles: { halign: 'left' as const, valign: 'middle' as const, fillColor: [51, 65, 85] },
                },
                {
                    content: 'KELAS',
                    rowSpan: 2,
                    styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [51, 65, 85] },
                },
                ...monthChunk.map((m) => ({
                    content: `${m.monthName.toUpperCase()} ${m.year}`,
                    colSpan: 4,
                    styles: {
                        halign: 'center' as const,
                        valign: 'middle' as const,
                        fillColor: [245, 158, 11] as [number, number, number],
                        textColor: [255, 255, 255] as [number, number, number],
                    },
                })),
            ];

            if (isLastChunk) {
                headRow1.push({
                    content: 'TOTAL REKAPITULASI',
                    colSpan: 5,
                    styles: {
                        halign: 'center' as const,
                        valign: 'middle' as const,
                        fillColor: [2, 132, 199],
                        textColor: [255, 255, 255] as [number, number, number],
                    },
                });
            }

            const headRow2: CellInput[] = [];
            monthChunk.forEach(() => {
                headRow2.push(
                    { content: 'H', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [254, 243, 199], textColor: [21, 128, 61] as [number, number, number] } },
                    { content: 'S', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [254, 243, 199], textColor: [180, 83, 9] as [number, number, number] } },
                    { content: 'I', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [254, 243, 199], textColor: [29, 78, 216] as [number, number, number] } },
                    { content: 'A', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [254, 243, 199], textColor: [185, 28, 28] as [number, number, number] } }
                );
            });
            if (isLastChunk) {
                headRow2.push(
                    { content: 'H', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [186, 230, 253], textColor: [21, 128, 61] as [number, number, number] } },
                    { content: 'S', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [186, 230, 253], textColor: [180, 83, 9] as [number, number, number] } },
                    { content: 'I', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [186, 230, 253], textColor: [29, 78, 216] as [number, number, number] } },
                    { content: 'A', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [186, 230, 253], textColor: [185, 28, 28] as [number, number, number] } },
                    { content: '%', styles: { halign: 'center' as const, valign: 'middle' as const, fillColor: [186, 230, 253], textColor: [15, 23, 42] as [number, number, number] } }
                );
            }

            const summaryRows = sortedEnrollments.map((enrollment, index) => {
                const id = `${enrollment.participantType}:${enrollment.participantId}`;
                const stats = enrollmentStats.get(id);
                const monthlyCols: string[] = [];

                monthChunk.forEach((m) => {
                    const mKey = `${m.year}-${m.month}`;
                    const mStats = stats?.monthly.get(mKey) || { h: 0, s: 0, i: 0, a: 0 };
                    monthlyCols.push(
                        String(mStats.h),
                        String(mStats.s),
                        String(mStats.i),
                        String(mStats.a)
                    );
                });

                if (!isLastChunk) {
                    return [index + 1, enrollment.name, enrollment.className || '-', ...monthlyCols];
                }

                const cumH = stats?.cumH || 0;
                const cumS = stats?.cumS || 0;
                const cumI = stats?.cumI || 0;
                const cumA = stats?.cumA || 0;
                const totalMeetings = cumH + cumS + cumI + cumA;
                const pct = totalMeetings > 0 ? Math.round((cumH / totalMeetings) * 100) : 0;

                return [
                    index + 1,
                    enrollment.name,
                    enrollment.className || '-',
                    ...monthlyCols,
                    String(cumH),
                    String(cumS),
                    String(cumI),
                    String(cumA),
                    `${pct}%`,
                ];
            });

            autoTable(doc, {
                head: [headRow1, headRow2] as RowInput[],
                body: summaryRows,
                startY: headerY + 12.5,
                theme: 'grid',
                showHead: 'everyPage',
                margin: { top: 12, bottom: 45, left: 10, right: 10 },
                styles: { fontSize: 6.5, cellPadding: 0.6, halign: 'center' },
                columnStyles: {
                    0: { cellWidth: 8, halign: 'center' },
                    1: { cellWidth: 42, halign: 'left', fontStyle: 'bold' },
                    2: { cellWidth: 14, halign: 'center' },
                },
                alternateRowStyles: { fillColor: [248, 250, 252] },
                didDrawPage: drawFooter,
            });

            if (isLastChunk) {
                const finalY = (doc as unknown as AutoTableDoc).lastAutoTable?.finalY || headerY + 20;
                drawSignature(finalY);
            }
        });

        // If includeMonthlyDetails is true, render detailed day-by-day sheet for each month
        if (period.includeMonthlyDetails) {
            period.months.forEach((m) => {
                doc.addPage('a4', 'l');
                drawSingleMonthPage(m);
            });
        }
    }

    doc.save(
        `Presensi_${sanitizeFileNamePart(selectedExtracurricular.name)}_${sanitizeFileNamePart(period.filePeriodName, 'Periode')}_${formatExportDate()}.pdf`
    );
}