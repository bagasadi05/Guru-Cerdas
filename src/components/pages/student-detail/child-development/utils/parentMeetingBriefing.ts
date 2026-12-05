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

export interface ParentMeetingBriefing {
  displayName: string;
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
  topSubjects: SubjectAverage[];
  focusSubjects: SubjectAverage[];
  belowKkmCount: number;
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
 * Builds deterministic, live-data-synced talking points and a shareable
 * WhatsApp/copy message for teacher–parent report-card pickup meetings.
 * Always reflects current semester records with zero drift.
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
    alpha: attendanceRecords.filter((a) => a.status.trim().toLowerCase() === 'alpha').length,
    rate: attendanceRate,
  };

  const violations = (studentData.violations || []).filter((v) => v && v.description);
  const violationCount = violations.length;
  const violationPoints = violations.reduce((sum, v) => sum + Math.max(0, v.points || 0), 0);

  const quizPoints = (studentData.quizPoints || []).filter((q) => q && q.activity);
  const quizPointsTotal = quizPoints.reduce((sum, q) => sum + (q.points || 0), 0);

  const achievements = studentData.achievements || [];
  const extracurriculars = studentData.extracurriculars || [];
  const teacherNotes = studentData.teacherNotes || [];

  const sortedSubjects = [...subjectAverages].sort((a, b) => b.average - a.average);
  const topSubjects = sortedSubjects.slice(0, 2);
  const belowKkmSubjects = [...subjectAverages]
    .filter((s) => s.average < kkm)
    .sort((a, b) => a.average - b.average);
  const belowKkmCount = belowKkmSubjects.length;

  let focusSubjects: SubjectAverage[] = belowKkmSubjects.slice(0, 3);
  if (focusSubjects.length === 0 && sortedSubjects.length > 1) {
    const lowest = sortedSubjects[sortedSubjects.length - 1];
    if (lowest.average < 85 && !topSubjects.some((t) => t.subject === lowest.subject)) {
      focusSubjects = [lowest];
    }
  }

  // 1. Apresiasi (Hal yang Membanggakan)
  const apresiasi: string[] = [];
  if (hasAcademicData) {
    if (topSubjects.length > 0) {
      apresiasi.push(
        `Rata-rata nilai Ananda ${displayName} mencapai ${overallAverage} (${academicPredicate}) dari ${validAcademic.length} penilaian, dengan capaian tertinggi pada ${formatSubjectList(topSubjects)}.`
      );
    } else {
      apresiasi.push(
        `Rata-rata nilai Ananda ${displayName} mencapai ${overallAverage} (${academicPredicate}) dari ${validAcademic.length} penilaian.`
      );
    }
  } else {
    apresiasi.push(
      `Ananda ${displayName} mengikuti kegiatan pembelajaran di kelas ${studentClass} dengan baik pada periode ${semesterLabel}.`
    );
  }

  if (attendance.total > 0 && attendance.rate >= 90 && violationCount === 0) {
    apresiasi.push(
      `Kehadiran sangat tertib (${attendance.hadir}/${attendance.total} hari atau ${attendance.rate}%) dan tidak ada catatan pelanggaran tata tertib.`
    );
  } else if (attendance.total > 0 && attendance.rate >= 90) {
    apresiasi.push(
      `Tingkat kehadiran sangat baik, hadir ${attendance.hadir} dari ${attendance.total} hari (${attendance.rate}%).`
    );
  } else if (violationCount === 0) {
    apresiasi.push(
      'Ananda menunjukkan sikap tertib dan sopan di sekolah tanpa catatan pelanggaran tata tertib.'
    );
  }

  if (achievements.length > 0) {
    apresiasi.push(
      `Meraih prestasi yang membanggakan: ${achievements
        .slice(0, 2)
        .map((a) => `${a.title}${a.rank ? ` (${a.rank})` : ''}`)
        .join(', ')}.`
    );
  } else if (extracurriculars.length > 0) {
    apresiasi.push(
      `Aktif mengembangkan minat dan bakat pada ekstrakurikuler ${extracurriculars
        .slice(0, 2)
        .map((e) => `${e.name}${e.grade ? ` (Predikat ${e.grade})` : ''}`)
        .join(', ')}.`
    );
  } else if (quizPoints.length > 0) {
    apresiasi.push(
      `Aktif berpartisipasi dalam kegiatan kelas (${quizPoints.length} aktivitas keaktifan, ${quizPointsTotal} poin).`
    );
  }

  // 2. Perlu Perhatian (Hal yang Perlu Ditingkatkan)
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
    const recentDesc = violations[0]?.description ? ` (terbaru: ${violations[0].description})` : '';
    perluPerhatian.push(
      `Tercatat ${violationCount} catatan pembinaan kedisiplinan (${violationPoints} poin)${recentDesc} yang perlu kita komunikasikan secara lembut kepada Ananda.`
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
        ? `Tidak ada kendala akademik maupun kedisiplinan yang menonjol; seluruh nilai sudah melampaui KKM (${kkm}). Fokus selanjutnya adalah menjaga konsistensi dan tantangan belajar.`
        : 'Belum ada kendala yang tercatat; tetap pantau kebiasaan belajar rutin di rumah.'
    );
  }

  // 3. Saran Pendampingan di Rumah
  const saranRumah: string[] = [];
  if (belowKkmCount > 0) {
    saranRumah.push(
      `Dampingi Ananda mengulang materi ${focusSubjects
        .slice(0, 2)
        .map((s) => s.subject)
        .join(' dan ')} sekitar 20-30 menit setiap hari melalui contoh soal bertahap.`
    );
  } else if (focusSubjects.length > 0) {
    saranRumah.push(
      `Berikan latihan ringan berkala pada ${focusSubjects[0].subject} serta ajak Ananda menjelaskan kembali materi yang baru dipelajari.`
    );
  } else {
    saranRumah.push(
      upperGrade
        ? 'Pertahankan jadwal belajar mandiri di rumah dan beri ruang bagi Ananda mengeksplorasi bacaan atau latihan soal pemecahan masalah.'
        : 'Pertahankan kebiasaan belajar dan membaca 15-20 menit setiap hari dengan suasana yang tenang dan menyenangkan.'
    );
  }

  if (violationCount > 0) {
    saranRumah.push(
      'Ajak Ananda berdiskusi dari hati ke hati mengenai kesepakatan aturan harian di rumah dan sekolah, lalu berikan penguatan positif saat Ananda bersikap tertib.'
    );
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

  // Shareable WhatsApp / Copy Text
  const parentGreeting = studentData.student.parentName?.trim()
    ? `Bapak/Ibu *${studentData.student.parentName.trim()}* (Wali Murid dari Ananda *${displayName}*)`
    : `Bapak/Ibu Wali Murid dari Ananda *${displayName}*`;

  const lines: string[] = [
    "Assalamu'alaikum Warahmatullahi Wabarakatuh,",
    '',
    `Kepada Yth. ${parentGreeting},`,
    '',
    `Berikut kami sampaikan ringkasan perkembangan Ananda *${displayName}* (Kelas ${studentClass}) untuk periode *${semesterLabel}*:`,
    '',
    '*Ringkasan Capaian:*',
  ];

  if (hasAcademicData) {
    lines.push(`• Rata-rata Nilai: *${overallAverage}* (${academicPredicate}, KKM ${kkm})`);
    if (topSubjects.length > 0) {
      lines.push(`• Mapel Unggulan: ${formatSubjectList(topSubjects)}`);
    }
    if (belowKkmCount > 0) {
      lines.push(`• Perlu Penguatan (< KKM): ${formatSubjectList(focusSubjects)}`);
    }
  } else {
    lines.push('• Nilai Akademik: Masih dalam proses pengumpulan');
  }

  if (attendance.total > 0) {
    lines.push(
      `• Kehadiran: *${attendance.rate}%* (Hadir ${attendance.hadir}/${attendance.total} hari | S:${attendance.sakit}, I:${attendance.izin}, A:${attendance.alpha})`
    );
  }

  lines.push(
    violationCount === 0
      ? '• Kedisiplinan: Sangat baik (0 catatan pelanggaran)'
      : `• Kedisiplinan: ${violationCount} catatan pembinaan (${violationPoints} poin)`
  );

  if (achievements.length > 0) {
    lines.push(`• Prestasi: ${achievements.slice(0, 2).map((a) => a.title).join(', ')}`);
  }

  if (extracurriculars.length > 0) {
    lines.push(
      `• Ekstrakurikuler: ${extracurriculars
        .slice(0, 2)
        .map((e) => `${e.name}${e.grade ? ` (${e.grade})` : ''}`)
        .join(', ')}`
    );
  }

  lines.push('', '*Saran Pendampingan di Rumah:*');
  saranRumah.slice(0, 3).forEach((tip, idx) => {
    lines.push(`${idx + 1}. ${tip}`);
  });

  lines.push(
    '',
    'Terima kasih banyak atas kerja sama dan pendampingan Bapak/Ibu. Apabila ada hal yang ingin didiskusikan lebih lanjut, kami siap membantu.',
    '',
    "Wassalamu'alaikum Warahmatullahi Wabarakatuh."
  );

  const hasParentPhone = Boolean(studentData.student.parentPhone?.replace(/\D/g, '').length);

  return {
    displayName,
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
    topSubjects,
    focusSubjects,
    belowKkmCount,
    talkingPoints: {
      apresiasi: apresiasi.slice(0, 3),
      perluPerhatian: perluPerhatian.slice(0, 3),
      saranRumah: saranRumah.slice(0, 3),
    },
    shareableText: lines.join('\n'),
    hasParentPhone,
  };
}
