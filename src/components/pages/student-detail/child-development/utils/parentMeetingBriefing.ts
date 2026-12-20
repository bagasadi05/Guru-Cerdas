import * as childStats from '../../../../../services/childDevelopmentStats';
import type { ChildDevelopmentData } from '../../../../../services/childDevelopmentAnalysis';
import type { SubjectAverage } from '../types/childDevelopmentTypes';

export interface ParentMeetingBriefingInput {
  studentData: ChildDevelopmentData;
  subjectAverages: SubjectAverage[];
  overallAverage: number;
  attendanceRate: number;
  kkm?: number;
  semesterLabel?: string;
}

export interface ParentMeetingAttendanceSummary {
  total: number;
  hadir: number;
  sakit: number;
  izin: number;
  alpha: number;
  rate: number;
}

export type ParentMeetingViolationSeverity = 'ringan' | 'sedang' | 'berat';

export interface ParentMeetingViolationRecord {
  date: string;
  description: string;
  points: number;
  severity: ParentMeetingViolationSeverity;
  contextNotes: string;
  followUpStatus: string;
  followUpNotes: string;
  recordedByName: string;
}

export interface ParentMeetingViolationTypeSummary {
  label: string;
  count: number;
  totalPoints: number;
}

export interface ParentMeetingViolationSummary {
  count: number;
  totalPoints: number;
  byType: ParentMeetingViolationTypeSummary[];
  bySeverity: Record<ParentMeetingViolationSeverity, number>;
  records: ParentMeetingViolationRecord[];
}

export interface ParentMeetingBriefing {
  displayName: string;
  callName: string;
  parentName: string;
  studentClass: string;
  studentAge: number | null;
  semesterLabel: string;
  kkm: number;
  hasAcademicData: boolean;
  overallAverage: number;
  academicPredicate: string;
  attendance: ParentMeetingAttendanceSummary;
  violationCount: number;
  violationPoints: number;
  violationSummary: ParentMeetingViolationSummary;
  topSubjects: SubjectAverage[];
  focusSubjects: SubjectAverage[];
  belowKkmCount: number;
  achievements: Array<{ title: string; rank?: string | null }>;
  extracurriculars: Array<{ name: string; grade?: string | null }>;
  talkingPoints: {
    apresiasi: string[];
    perluPerhatian: string[];
    saranRumah: string[];
  };
  shareableText: string;
  hasParentPhone: boolean;
}

function isUpperElementary(className?: string, age?: number | null): boolean {
  if (typeof age === 'number' && age >= 10) return true;
  if (!className) return false;
  return /\b([456]|IV|V|VI)\b/i.test(className);
}

function getCallName(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Ananda';
  if (parts[0].endsWith('.') && parts.length > 1) return parts[1];
  const firstLower = parts[0].toLowerCase();
  if (firstLower === 'muhammad' || firstLower === 'mohammad') {
    return parts[1] || parts[0];
  }
  return parts[0];
}

function normalizeSeverity(raw?: string | null): ParentMeetingViolationSeverity {
  const s = (raw || '').trim().toLowerCase();
  if (s === 'berat') return 'berat';
  if (s === 'sedang') return 'sedang';
  return 'ringan';
}

function formatParentGreeting(parentName: string, displayName: string): string {
  const cleaned = parentName.trim();
  if (!cleaned) return `Bapak/Ibu Wali Murid dari Ananda *${displayName}*`;
  const hasSalutation = /^(bapak|ibu|pak|bu|bp\.?|ayah|bunda)\b/i.test(cleaned);
  return hasSalutation
    ? `*${cleaned}* (Wali Murid dari Ananda *${displayName}*)`
    : `Bapak/Ibu *${cleaned}* (Wali Murid dari Ananda *${displayName}*)`;
}

export function getAcademicPredicate(score: number, kkm: number, hasData: boolean): string {
  if (!hasData) return 'Belum Ada Nilai';
  if (score >= 85) return 'Sangat Baik';
  if (score >= kkm) return 'Baik';
  if (score >= Math.max(60, kkm - 10)) return 'Cukup';
  return 'Perlu Pendampingan';
}

function formatSubjectList(subjects: SubjectAverage[]): string {
  return subjects.map((s) => `${s.subject} (${s.average})`).join(', ');
}

/**
 * Formats the shareable WhatsApp/copy message for parent meetings, honoring the
 * teacher's choice of whether to include raw violation point numbers.
 */
export function buildParentMeetingShareText(
  briefing: Pick<
    ParentMeetingBriefing,
    | 'displayName'
    | 'parentName'
    | 'studentClass'
    | 'semesterLabel'
    | 'kkm'
    | 'hasAcademicData'
    | 'overallAverage'
    | 'academicPredicate'
    | 'topSubjects'
    | 'belowKkmCount'
    | 'focusSubjects'
    | 'attendance'
    | 'violationSummary'
    | 'achievements'
    | 'extracurriculars'
    | 'talkingPoints'
  >,
  options: { showPoints?: boolean } = {}
): string {
  const showPoints = options.showPoints ?? true;
  const parentGreeting = formatParentGreeting(briefing.parentName, briefing.displayName);

  const lines: string[] = [
    "Assalamu'alaikum Warahmatullahi Wabarakatuh,",
    '',
    `Kepada Yth. ${parentGreeting},`,
    '',
    `Berikut kami sampaikan ringkasan perkembangan Ananda *${briefing.displayName}* (Kelas ${briefing.studentClass}) untuk periode *${briefing.semesterLabel}*:`,
    '',
    '*Ringkasan Capaian:*',
  ];

  if (briefing.hasAcademicData) {
    lines.push(
      `• Rata-rata Nilai: *${briefing.overallAverage}* (${briefing.academicPredicate}, KKM ${briefing.kkm})`
    );
    if (briefing.topSubjects.length > 0) {
      lines.push(`• Mapel Unggulan: ${formatSubjectList(briefing.topSubjects)}`);
    }
    if (briefing.belowKkmCount > 0) {
      lines.push(`• Perlu Penguatan (< KKM): ${formatSubjectList(briefing.focusSubjects)}`);
    }
  } else {
    lines.push('• Nilai Akademik: Masih dalam proses pengumpulan');
  }

  if (briefing.attendance.total > 0) {
    lines.push(
      `• Kehadiran: *${briefing.attendance.rate}%* (Hadir ${briefing.attendance.hadir}/${briefing.attendance.total} hari | S:${briefing.attendance.sakit}, I:${briefing.attendance.izin}, A:${briefing.attendance.alpha})`
    );
  }

  if (briefing.violationSummary.count === 0) {
    lines.push('• Kedisiplinan: Sangat baik (0 catatan pelanggaran)');
  } else {
    const pointSuffix = showPoints ? ` (${briefing.violationSummary.totalPoints} poin)` : '';
    lines.push(`• Kedisiplinan: ${briefing.violationSummary.count} catatan pembinaan${pointSuffix}`);
    const topTypes = briefing.violationSummary.byType
      .slice(0, 4)
      .map((t) => `${t.count}× ${t.label}`)
      .join(', ');
    if (topTypes) {
      lines.push(`  Rincian terbanyak: ${topTypes}`);
    }
  }

  if (briefing.achievements.length > 0) {
    lines.push(`• Prestasi: ${briefing.achievements.slice(0, 2).map((a) => a.title).join(', ')}`);
  }

  if (briefing.extracurriculars.length > 0) {
    lines.push(
      `• Ekstrakurikuler: ${briefing.extracurriculars
        .slice(0, 2)
        .map((e) => `${e.name}${e.grade ? ` (${e.grade})` : ''}`)
        .join(', ')}`
    );
  }

  lines.push('', '*Saran Pendampingan di Rumah:*');
  briefing.talkingPoints.saranRumah.slice(0, 3).forEach((tip, idx) => {
    lines.push(`${idx + 1}. ${tip}`);
  });

  lines.push(
    '',
    'Terima kasih banyak atas kerja sama dan pendampingan Bapak/Ibu. Apabila ada hal yang ingin didiskusikan lebih lanjut, kami siap membantu.',
    '',
    "Wassalamu'alaikum Warahmatullahi Wabarakatuh."
  );

  return lines.join('\n');
}

/**
 * Builds deterministic, live-data-synced talking points, full violation summary,
 * and a shareable WhatsApp/copy message for teacher–parent report-card meetings.
 */
export function buildParentMeetingBriefing({
  studentData,
  subjectAverages,
  overallAverage,
  attendanceRate,
  kkm: kkmParam,
  semesterLabel: semesterLabelParam,
}: ParentMeetingBriefingInput): ParentMeetingBriefing {
  const displayName =
    childStats.formatStudentDisplayName(studentData.student.name) || studentData.student.name;
  const callName = getCallName(displayName);
  const parentName = studentData.student.parentName?.trim() || '';
  const studentClass = studentData.student.class || 'SD/MI';
  const studentAge =
    studentData.student.age ?? childStats.calculateStudentAge(studentData.student.birthDate) ?? null;
  const kkm = kkmParam ?? studentData.kkm ?? 75;
  const semesterLabel = semesterLabelParam || studentData.semesterLabel || 'Semester Aktif';
  const upperGrade = isUpperElementary(studentClass, studentAge);

  const validAcademic = (studentData.academicRecords || []).filter(
    (r) => r && typeof r.score === 'number'
  );
  const hasAcademicData = validAcademic.length > 0;
  const academicPredicate = getAcademicPredicate(overallAverage, kkm, hasAcademicData);

  const attendanceRecords = (studentData.attendanceRecords || []).filter((a) => a && a.status);
  const attendance: ParentMeetingAttendanceSummary = {
    total: attendanceRecords.length,
    hadir: attendanceRecords.filter((a) => a.status.trim().toLowerCase() === 'hadir').length,
    sakit: attendanceRecords.filter((a) => a.status.trim().toLowerCase() === 'sakit').length,
    izin: attendanceRecords.filter((a) => a.status.trim().toLowerCase() === 'izin').length,
    alpha: attendanceRecords.filter((a) => {
      const st = a.status.trim().toLowerCase();
      return st === 'alpha' || st === 'alpa';
    }).length,
    rate: attendanceRate,
  };

  // Full structured violation summary (sorted newest first, grouped by description)
  const violationRecords: ParentMeetingViolationRecord[] = (studentData.violations || [])
    .filter((v) => v && v.description?.trim())
    .map((v) => ({
      date: v.date || '',
      description: v.description.trim(),
      points: Math.max(0, Number(v.points || 0)),
      severity: normalizeSeverity(v.severity),
      contextNotes: (v.context_notes || '').trim(),
      followUpStatus: (v.follow_up_status || '').trim(),
      followUpNotes: (v.follow_up_notes || '').trim(),
      recordedByName: (v.recorded_by_name || '').trim(),
    }))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const violationCount = violationRecords.length;
  const violationPoints = violationRecords.reduce((sum, v) => sum + v.points, 0);

  const bySeverity: Record<ParentMeetingViolationSeverity, number> = {
    ringan: 0,
    sedang: 0,
    berat: 0,
  };
  const typeMap = new Map<string, ParentMeetingViolationTypeSummary>();
  for (const v of violationRecords) {
    bySeverity[v.severity] += 1;
    const key = v.description.toLowerCase();
    const existing = typeMap.get(key);
    if (existing) {
      existing.count += 1;
      existing.totalPoints += v.points;
    } else {
      typeMap.set(key, { label: v.description, count: 1, totalPoints: v.points });
    }
  }
  const byType = Array.from(typeMap.values()).sort(
    (a, b) => b.count - a.count || b.totalPoints - a.totalPoints || a.label.localeCompare(b.label, 'id')
  );
  const violationSummary: ParentMeetingViolationSummary = {
    count: violationCount,
    totalPoints: violationPoints,
    byType,
    bySeverity,
    records: violationRecords,
  };

  const quizPoints = (studentData.quizPoints || []).filter((q) => q && q.activity);
  const quizPointsTotal = quizPoints.reduce((sum, q) => sum + (q.points || 0), 0);

  const achievements = studentData.achievements || [];
  const extracurriculars = studentData.extracurriculars || [];
  const teacherNotes = studentData.teacherNotes || [];

  const sortedSubjects = [...subjectAverages].sort((a, b) => b.average - a.average);
  const topSubjects = sortedSubjects.slice(0, 2);
  const belowKkmSubjects = [...subjectAverages]
    .filter((s) => s.average < kkm)
    .sort((a, b) => a.average - b.average || a.subject.localeCompare(b.subject, 'id'));
  const belowKkmCount = belowKkmSubjects.length;

  // Keep ALL below-KKM subjects so the displayed count and subject list always match.
  let focusSubjects: SubjectAverage[] = belowKkmSubjects;
  if (focusSubjects.length === 0 && sortedSubjects.length > 1) {
    const lowest = sortedSubjects[sortedSubjects.length - 1];
    if (lowest.average < 85 && !topSubjects.some((t) => t.subject === lowest.subject)) {
      focusSubjects = [lowest];
    }
  }

  // 1. Hal yang Membanggakan (warm, honest — never celebrate a below-KKM overall average)
  const apresiasi: string[] = [];
  if (hasAcademicData) {
    if (overallAverage >= kkm) {
      apresiasi.push(
        topSubjects.length > 0
          ? `Rata-rata nilai Ananda ${callName} mencapai ${overallAverage} (${academicPredicate}) dari ${validAcademic.length} penilaian, dengan capaian tertinggi pada ${formatSubjectList(topSubjects)}.`
          : `Rata-rata nilai Ananda ${callName} mencapai ${overallAverage} (${academicPredicate}) dari ${validAcademic.length} penilaian.`
      );
    } else if (topSubjects.length > 0) {
      const topAllTuntas = topSubjects.every((s) => s.average >= kkm);
      apresiasi.push(
        topAllTuntas
          ? `Ananda ${callName} sudah menunjukkan hasil tuntas yang baik pada ${formatSubjectList(topSubjects)} dari ${validAcademic.length} penilaian.`
          : `Dari ${validAcademic.length} penilaian, capaian tertinggi Ananda ${callName} berada pada ${formatSubjectList(topSubjects)}.`
      );
    } else {
      apresiasi.push(
        `Ananda ${callName} tetap bersemangat mengikuti ${validAcademic.length} penilaian pada periode ${semesterLabel}.`
      );
    }
  } else {
    apresiasi.push(
      `Ananda ${callName} mengikuti kegiatan pembelajaran di kelas ${studentClass} dengan baik pada periode ${semesterLabel}.`
    );
  }

  if (attendance.total > 0 && attendance.rate >= 90 && violationCount === 0) {
    apresiasi.push(
      `Kehadiran sangat tertib (${attendance.hadir}/${attendance.total} hari atau ${attendance.rate}%) tanpa catatan pelanggaran tata tertib.`
    );
  } else if (attendance.total > 0 && attendance.rate >= 90) {
    apresiasi.push(
      `Tingkat kehadiran sangat baik: hadir ${attendance.hadir} dari ${attendance.total} hari (${attendance.rate}%)${attendance.alpha === 0 ? ', tanpa alpa' : ''}.`
    );
  } else if (violationCount === 0) {
    apresiasi.push(
      'Ananda menunjukkan sikap tertib dan sopan di sekolah tanpa catatan pelanggaran tata tertib.'
    );
  }

  if (achievements.length > 0) {
    apresiasi.push(
      `Meraih prestasi: ${achievements
        .slice(0, 2)
        .map((a) => `${a.title}${a.rank ? ` (${a.rank})` : ''}`)
        .join(', ')}.`
    );
  } else if (extracurriculars.length > 0) {
    apresiasi.push(
      `Aktif di ekstrakurikuler ${extracurriculars
        .slice(0, 2)
        .map((e) => `${e.name}${e.grade ? ` (Predikat ${e.grade})` : ''}`)
        .join(', ')}.`
    );
  } else if (quizPoints.length > 0) {
    apresiasi.push(
      `Aktif berpartisipasi di kelas (${quizPoints.length} aktivitas keaktifan, ${quizPointsTotal} poin).`
    );
  }

  // 2. Hal yang Perlu Didampingi (counts always match listed subjects; summarizes violation patterns)
  const perluPerhatian: string[] = [];
  if (belowKkmCount > 0) {
    perluPerhatian.push(
      `Terdapat ${belowKkmCount} mata pelajaran di bawah KKM (${kkm}) yang perlu penguatan bersama: ${formatSubjectList(focusSubjects)}.`
    );
  } else if (focusSubjects.length > 0) {
    perluPerhatian.push(
      `Seluruh mata pelajaran sudah tuntas di atas KKM (${kkm}), namun ${formatSubjectList(focusSubjects)} masih bisa ditingkatkan agar semakin merata.`
    );
  }

  if (violationCount > 0) {
    const topPattern = byType
      .slice(0, 2)
      .map((t) => (byType.length === 1 && t.count === 1 ? t.label : `${t.count}× ${t.label}`))
      .join(', ');
    const patternDetail = topPattern
      ? violationCount === 1
        ? ` (terbaru: ${violationRecords[0].description})`
        : ` — paling sering: ${topPattern}`
      : '';
    perluPerhatian.push(
      `Tercatat ${violationCount} catatan pembinaan kedisiplinan (${violationPoints} poin)${patternDetail} yang perlu kita komunikasikan dengan hangat.`
    );
  }

  if (attendance.alpha > 0) {
    perluPerhatian.push(
      `Terdapat ${attendance.alpha} hari ketidakhadiran tanpa keterangan (Alpha); mohon konfirmasi ke wali kelas apabila Ananda berhalangan hadir.`
    );
  } else if (attendance.total > 0 && attendance.rate < 85) {
    perluPerhatian.push(
      `Kehadiran tercatat ${attendance.rate}% (Sakit ${attendance.sakit}, Izin ${attendance.izin}, Alpha ${attendance.alpha}); perlu pemulihan materi yang sempat tertinggal.`
    );
  }

  if (teacherNotes.length > 0 && perluPerhatian.length < 3) {
    const latestNote = teacherNotes[0];
    if (latestNote.title) {
      perluPerhatian.push(
        `Catatan guru (${latestNote.title}): ${
          latestNote.notes ? latestNote.notes.slice(0, 140) : 'Perlu menjadi perhatian bersama.'
        }`
      );
    }
  }

  if (perluPerhatian.length === 0) {
    perluPerhatian.push(
      hasAcademicData
        ? `Tidak ada kendala akademik maupun kedisiplinan yang menonjol; seluruh nilai sudah melampaui KKM (${kkm}). Fokus selanjutnya adalah menjaga konsistensi.`
        : 'Belum ada kendala yang tercatat; tetap pantau kebiasaan belajar rutin di rumah.'
    );
  }

  // 3. Saran Pendampingan di Rumah
  const saranRumah: string[] = [];
  if (belowKkmCount > 0) {
    saranRumah.push(
      `Dampingi ${callName} mengulang materi ${focusSubjects
        .slice(0, 2)
        .map((s) => s.subject)
        .join(' dan ')} sekitar 20-30 menit setiap hari melalui contoh soal bertahap.`
    );
  } else if (focusSubjects.length > 0) {
    saranRumah.push(
      `Berikan latihan ringan berkala pada ${focusSubjects[0].subject} serta ajak ${callName} menjelaskan kembali materi yang baru dipelajari.`
    );
  } else {
    saranRumah.push(
      upperGrade
        ? 'Pertahankan jadwal belajar mandiri di rumah dan beri ruang bagi Ananda mengeksplorasi bacaan atau latihan soal pemecahan masalah.'
        : 'Pertahankan kebiasaan belajar dan membaca 15-20 menit setiap hari dengan suasana yang tenang dan menyenangkan.'
    );
  }

  const joinedViolations = byType.map((t) => t.label.toLowerCase()).join(' ');
  if (violationCount > 0) {
    if (joinedViolations.includes('terlambat')) {
      saranRumah.push(
        'Tata ulang jam tidur malam dan jadwal berangkat 15 menit lebih awal agar Ananda dapat hadir tepat waktu.'
      );
    } else if (
      joinedViolations.includes('atribut') ||
      joinedViolations.includes('seragam') ||
      joinedViolations.includes('buku')
    ) {
      saranRumah.push(
        'Biasakan mengecek kelengkapan atribut seragam dan buku pelajaran bersama Ananda setiap malam sebelum tidur.'
      );
    } else {
      saranRumah.push(
        'Ajak Ananda berdiskusi dari hati ke hati mengenai kesepakatan aturan di rumah dan sekolah, lalu beri penguatan positif saat bersikap tertib.'
      );
    }
  } else {
    saranRumah.push(
      'Berikan apresiasi secara spesifik atas usaha, kerapian, dan kedisiplinan Ananda agar motivasi belajarnya terus terjaga.'
    );
  }

  saranRumah.push(
    upperGrade
      ? 'Pastikan waktu istirahat malam tercukupi dan bantu Ananda mengatur keseimbangan antara belajar, ekstrakurikuler, dan penggunaan gawai.'
      : 'Pastikan waktu tidur malam tercukupi serta biasakan Ananda menyiapkan buku dan perlengkapan sekolah sendiri sejak malam hari.'
  );

  const hasParentPhone = Boolean(studentData.student.parentPhone?.replace(/\D/g, '').length);

  const briefingBase = {
    displayName,
    callName,
    parentName,
    studentClass,
    studentAge,
    semesterLabel,
    kkm,
    hasAcademicData,
    overallAverage,
    academicPredicate,
    attendance,
    violationCount,
    violationPoints,
    violationSummary,
    topSubjects,
    focusSubjects,
    belowKkmCount,
    achievements,
    extracurriculars,
    talkingPoints: {
      apresiasi: apresiasi.slice(0, 3),
      perluPerhatian: perluPerhatian.slice(0, 3),
      saranRumah: saranRumah.slice(0, 3),
    },
    hasParentPhone,
  };

  return {
    ...briefingBase,
    shareableText: buildParentMeetingShareText(briefingBase, { showPoints: true }),
  };
}
