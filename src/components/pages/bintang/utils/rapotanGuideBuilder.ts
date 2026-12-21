import {
  averageScore,
  computeSubjectAverages,
} from '../../../../services/childDevelopmentStats';
import { DEFAULT_KKTP } from '../../../../services/academicAnalyticsService';
import { getAcademicPredicate } from '../../student-detail/child-development/utils/parentMeetingBriefing';

export type RapotanPriority = 'khusus' | 'pembiasaan' | 'apresiasi';

export interface RapotanStudentInput {
  id: string;
  name: string;
  gender?: string | null;
  nisn?: string | null;
  parent_name?: string | null;
  parent_phone?: string | null;
}

export interface RapotanEvaluationInput {
  student_id: string;
  month: string;
  adab_score: string | null;
  kedisiplinan_score: string | null;
  kerapian_score: string | null;
  adab_notes?: string | null;
  kedisiplinan_notes?: string | null;
  kerapian_notes?: string | null;
  catatan_wali?: string | null;
  is_published?: boolean | null;
}

export interface RapotanObservationInput {
  student_id: string;
  date: string;
  aspect: string;
  observation: string;
  is_positive: boolean;
}

export interface RapotanAttendanceInput {
  student_id: string;
  status: string;
}

export interface RapotanViolationInput {
  student_id: string;
  date: string;
  description: string;
  severity?: string | null;
  points?: number | null;
  context_notes?: string | null;
  follow_up_notes?: string | null;
}

export interface RapotanAcademicRecordInput {
  student_id: string;
  subject: string;
  score: number;
  assessment_name?: string | null;
  notes?: string | null;
  created_at?: string | null;
}

export interface RapotanQuizPointInput {
  student_id: string;
  quiz_name: string;
  points: number;
  category?: string | null;
  subject?: string | null;
  quiz_date?: string | null;
}

export interface RapotanAchievementInput {
  student_id: string;
  title: string;
  category?: string | null;
  level?: string | null;
  rank?: string | null;
  date?: string | null;
}

export interface RapotanExtracurricularInput {
  student_id: string;
  name: string;
  grade?: string | null;
  score?: number | null;
  description?: string | null;
}

export interface RapotanViolationRecord {
  date: string;
  description: string;
  severity: 'ringan' | 'sedang' | 'berat';
  points: number;
  context: string;
  followUp: string;
}

export interface RapotanSubjectAssessment {
  name: string;
  score: number;
  notes: string;
  createdAt: string | null;
}

export interface RapotanSubjectDetail {
  subject: string;
  average: number;
  predicate: string;
  belowKkm: boolean;
  assessments: RapotanSubjectAssessment[];
}

export interface RapotanStudentCard {
  no: number;
  id: string;
  name: string;
  callName: string;
  gender: string;
  nisn: string;
  parentName: string;
  parentPhone: string;
  priority: RapotanPriority;
  priorityLabel: string;
  attendance: {
    hadir: number;
    sakit: number;
    izin: number;
    alpha: number;
    total: number;
    pct: number;
  };
  academic: {
    kkm: number;
    hasData: boolean;
    overallAverage: number;
    predicate: string;
    totalRecords: number;
    subjects: RapotanSubjectDetail[];
    topSubjects: Array<{ subject: string; average: number }>;
    belowKkmSubjects: Array<{ subject: string; average: number }>;
  };
  bintangLatest: {
    month: string;
    adab: string;
    kedisiplinan: string;
    kerapian: string;
    adabNotes: string;
    kedisiplinanNotes: string;
    kerapianNotes: string;
    catatanWali: string;
    isPublished: boolean;
  };
  bintangTrend: Array<{
    monthLabel: string;
    adab: string;
    kedisiplinan: string;
    kerapian: string;
    isPublished: boolean;
  }>;
  positiveObservations: Array<{
    date: string;
    aspect: string;
    observation: string;
  }>;
  quizSummary: {
    count: number;
    totalPoints: number;
  };
  achievements: Array<{
    title: string;
    level: string;
    rank: string;
    date: string;
  }>;
  extracurriculars: Array<{
    name: string;
    grade: string;
    score: number | null;
    description: string;
  }>;
  violations: RapotanViolationRecord[];
  violationSummary: {
    count: number;
    totalPoints: number;
    byType: Array<{ label: string; count: number }>;
  };
  apresiasi: string[];
  fokusEvaluasi: string[];
  saranRumah: string[];
  skripBicara: string;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];

export function formatIndonesianShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  return `${Number.isFinite(day) ? day : parts[2]} ${MONTHS_SHORT[monthIdx] || parts[1]} ${parts[0]}`;
}

export function monthToShortLabel(monthKey: string): string {
  const parts = monthKey.split('-');
  if (parts.length !== 2) return monthKey;
  const idx = Number(parts[1]) - 1;
  return MONTHS_SHORT[idx] || parts[1];
}

function toTitleName(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .map((part) => (part.endsWith('.') ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()))
    .join(' ');
}

function getCallName(titleName: string): string {
  const parts = titleName.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Ananda';
  if (parts[0].endsWith('.') && parts.length > 1) return parts[1];
  if (parts[0].toLowerCase() === 'muhammad' || parts[0].toLowerCase() === 'mohammad') {
    return parts[1] || parts[0];
  }
  return parts[0];
}

function normalizeSeverity(raw?: string | null): 'ringan' | 'sedang' | 'berat' {
  const s = (raw || '').toLowerCase().trim();
  if (s === 'berat') return 'berat';
  if (s === 'sedang') return 'sedang';
  return 'ringan';
}

function lowerFirst(text: string): string {
  if (!text) return '';
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function formatParentGreeting(parentName: string): string {
  const cleaned = parentName.trim();
  if (!cleaned) return 'Ayah/Bunda';
  if (/^(bapak|ibu|pak|bu|bp\.?|ayah|bunda)\b/i.test(cleaned)) return cleaned;
  return `Bapak/Ibu ${cleaned}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSubjectPairList(subjects: Array<{ subject: string; average: number }>): string {
  return subjects.map((s) => `${s.subject} (${s.average})`).join(', ');
}

export function buildRapotanGuideCards(params: {
  students: RapotanStudentInput[];
  evaluations: RapotanEvaluationInput[];
  attendance: RapotanAttendanceInput[];
  violations: RapotanViolationInput[];
  academicRecords?: RapotanAcademicRecordInput[];
  quizPoints?: RapotanQuizPointInput[];
  achievements?: RapotanAchievementInput[];
  extracurriculars?: RapotanExtracurricularInput[];
  observations?: RapotanObservationInput[];
  kkm?: number;
}): RapotanStudentCard[] {
  const kkm = params.kkm ?? DEFAULT_KKTP;

  const evalsByStudent = new Map<string, RapotanEvaluationInput[]>();
  for (const ev of params.evaluations) {
    const arr = evalsByStudent.get(ev.student_id) || [];
    arr.push(ev);
    evalsByStudent.set(ev.student_id, arr);
  }

  const obsByStudent = new Map<string, RapotanObservationInput[]>();
  for (const ob of params.observations || []) {
    if (!ob.is_positive || !ob.observation?.trim()) continue;
    const arr = obsByStudent.get(ob.student_id) || [];
    arr.push(ob);
    obsByStudent.set(ob.student_id, arr);
  }

  const attByStudent = new Map<string, { hadir: number; sakit: number; izin: number; alpha: number }>();
  for (const row of params.attendance) {
    const cur = attByStudent.get(row.student_id) || { hadir: 0, sakit: 0, izin: 0, alpha: 0 };
    const st = (row.status || '').toLowerCase();
    if (st === 'hadir') cur.hadir += 1;
    else if (st === 'sakit') cur.sakit += 1;
    else if (st === 'izin') cur.izin += 1;
    else if (st === 'alpha' || st === 'alpa') cur.alpha += 1;
    attByStudent.set(row.student_id, cur);
  }

  const viosByStudent = new Map<string, RapotanViolationRecord[]>();
  for (const v of params.violations) {
    const arr = viosByStudent.get(v.student_id) || [];
    arr.push({
      date: v.date,
      description: (v.description || '').trim(),
      severity: normalizeSeverity(v.severity),
      points: Number(v.points || 0),
      context: (v.context_notes || '').trim(),
      followUp: (v.follow_up_notes || '').trim(),
    });
    viosByStudent.set(v.student_id, arr);
  }

  const acaByStudent = new Map<string, RapotanAcademicRecordInput[]>();
  for (const rec of params.academicRecords || []) {
    if (!Number.isFinite(Number(rec.score))) continue;
    const arr = acaByStudent.get(rec.student_id) || [];
    arr.push({ ...rec, score: Number(rec.score) });
    acaByStudent.set(rec.student_id, arr);
  }

  const quizByStudent = new Map<string, RapotanQuizPointInput[]>();
  for (const q of params.quizPoints || []) {
    const arr = quizByStudent.get(q.student_id) || [];
    arr.push(q);
    quizByStudent.set(q.student_id, arr);
  }

  const achByStudent = new Map<string, RapotanAchievementInput[]>();
  for (const a of params.achievements || []) {
    if (!a.title?.trim()) continue;
    const arr = achByStudent.get(a.student_id) || [];
    arr.push(a);
    achByStudent.set(a.student_id, arr);
  }

  const extraByStudent = new Map<string, RapotanExtracurricularInput[]>();
  for (const e of params.extracurriculars || []) {
    if (!e.name?.trim()) continue;
    const arr = extraByStudent.get(e.student_id) || [];
    arr.push(e);
    extraByStudent.set(e.student_id, arr);
  }

  const sortedStudents = [...params.students].sort((a, b) => a.name.localeCompare(b.name, 'id'));

  return sortedStudents.map((student, index) => {
    const formattedName = toTitleName(student.name);
    const callName = getCallName(formattedName);
    const parentName = (student.parent_name || '').trim();
    const parentPhone = (student.parent_phone || '').trim();

    // Academic breakdown (canonical average via childDevelopmentStats)
    const studentAca = acaByStudent.get(student.id) || [];
    const hasAcademicData = studentAca.length > 0;
    const overallAverage = hasAcademicData ? averageScore(studentAca) : 0;
    const academicPredicate = getAcademicPredicate(overallAverage, kkm, hasAcademicData);

    const assessmentsBySubject = new Map<string, RapotanSubjectAssessment[]>();
    for (const rec of studentAca) {
      const subjectKey = (rec.subject || 'Umum').trim();
      const arr = assessmentsBySubject.get(subjectKey) || [];
      arr.push({
        name: (rec.assessment_name || 'Penilaian').trim(),
        score: Math.round(rec.score * 10) / 10,
        notes: (rec.notes || '').trim(),
        createdAt: rec.created_at ?? null,
      });
      assessmentsBySubject.set(subjectKey, arr);
    }

    const rawSubjectAverages = computeSubjectAverages(studentAca);
    const subjects: RapotanSubjectDetail[] = rawSubjectAverages
      .map((s) => {
        const assessments = [...(assessmentsBySubject.get(s.subject) || [])].sort((a, b) =>
          (a.createdAt || '').localeCompare(b.createdAt || '') || a.name.localeCompare(b.name, 'id')
        );
        return {
          subject: s.subject,
          average: s.average,
          predicate: getAcademicPredicate(s.average, kkm, true),
          belowKkm: s.average < kkm,
          assessments,
        };
      })
      .sort((a, b) => a.subject.localeCompare(b.subject, 'id'));

    const rankedSubjects = [...rawSubjectAverages].sort(
      (a, b) => b.average - a.average || a.subject.localeCompare(b.subject, 'id')
    );
    const topSubjects = rankedSubjects.slice(0, 2);
    const belowKkmSubjects = rankedSubjects
      .filter((s) => s.average < kkm)
      .sort((a, b) => a.average - b.average || a.subject.localeCompare(b.subject, 'id'));

    // BINTANG evaluations (both published and latest draft included)
    const studentEvals = [...(evalsByStudent.get(student.id) || [])].sort((a, b) =>
      a.month.localeCompare(b.month)
    );
    const latestEval = studentEvals[studentEvals.length - 1];
    const bintangLatest = {
      month: latestEval?.month || '-',
      adab: latestEval?.adab_score || '-',
      kedisiplinan: latestEval?.kedisiplinan_score || '-',
      kerapian: latestEval?.kerapian_score || '-',
      adabNotes: (latestEval?.adab_notes || '').trim(),
      kedisiplinanNotes: (latestEval?.kedisiplinan_notes || '').trim(),
      kerapianNotes: (latestEval?.kerapian_notes || '').trim(),
      catatanWali: (latestEval?.catatan_wali || '').trim(),
      isPublished: Boolean(latestEval?.is_published),
    };
    const hasBintang = bintangLatest.month !== '-';
    const bintangTrend = studentEvals.slice(-6).map((e) => ({
      monthLabel: monthToShortLabel(e.month),
      adab: e.adab_score || '-',
      kedisiplinan: e.kedisiplinan_score || '-',
      kerapian: e.kerapian_score || '-',
      isPublished: Boolean(e.is_published),
    }));

    // Positive daily observations
    const positiveObservations = [...(obsByStudent.get(student.id) || [])]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 5)
      .map((o) => ({
        date: o.date,
        aspect: (o.aspect || 'Umum').trim(),
        observation: o.observation.trim(),
      }));

    // Quiz / class participation
    const studentQuizzes = quizByStudent.get(student.id) || [];
    const quizSummary = {
      count: studentQuizzes.length,
      totalPoints: studentQuizzes.reduce((acc, q) => acc + Number(q.points || 0), 0),
    };

    // Achievements & extracurriculars
    const achievements = [...(achByStudent.get(student.id) || [])]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .map((a) => ({
        title: a.title.trim(),
        level: (a.level || '').trim(),
        rank: (a.rank || '').trim(),
        date: a.date || '',
      }));

    const extracurriculars = [...(extraByStudent.get(student.id) || [])]
      .sort((a, b) => a.name.localeCompare(b.name, 'id'))
      .map((e) => ({
        name: e.name.trim(),
        grade: (e.grade || '').trim(),
        score: typeof e.score === 'number' && Number.isFinite(e.score) ? e.score : null,
        description: (e.description || '').trim(),
      }));

    // Attendance
    const att = attByStudent.get(student.id) || { hadir: 0, sakit: 0, izin: 0, alpha: 0 };
    const totalDays = att.hadir + att.sakit + att.izin + att.alpha;
    const pct = totalDays > 0 ? Math.round((att.hadir / totalDays) * 1000) / 10 : 0;

    // Violations
    const studentVios = [...(viosByStudent.get(student.id) || [])].sort((a, b) =>
      b.date.localeCompare(a.date)
    );
    const typeCounts = new Map<string, number>();
    for (const v of studentVios) {
      if (!v.description) continue;
      typeCounts.set(v.description, (typeCounts.get(v.description) || 0) + 1);
    }
    const byType = Array.from(typeCounts.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'id'));

    const totalPoints = studentVios.reduce((acc, v) => acc + v.points, 0);
    const hasHeavyOrMedium = studentVios.some((v) => v.severity === 'berat' || v.severity === 'sedang');
    const latestHasLowGrade = [bintangLatest.adab, bintangLatest.kedisiplinan, bintangLatest.kerapian].some(
      (g) => g === 'C' || g === 'D'
    );

    let priority: RapotanPriority = 'apresiasi';
    let priorityLabel = 'Apresiasi & Teladan';
    if (
      hasHeavyOrMedium ||
      studentVios.length >= 11 ||
      att.alpha >= 3 ||
      latestHasLowGrade ||
      (hasAcademicData && (overallAverage < kkm - 10 || belowKkmSubjects.length >= 3))
    ) {
      priority = 'khusus';
      priorityLabel = 'Perlu Obrolan Khusus';
    } else if (
      studentVios.length >= 4 ||
      (totalDays > 0 && pct < 92) ||
      [bintangLatest.adab, bintangLatest.kedisiplinan, bintangLatest.kerapian].includes('B') ||
      (hasAcademicData && belowKkmSubjects.length > 0)
    ) {
      priority = 'pembiasaan';
      priorityLabel = 'Pendampingan Pembiasaan';
    }

    const allLatestA =
      bintangLatest.adab === 'A' &&
      bintangLatest.kedisiplinan === 'A' &&
      bintangLatest.kerapian === 'A';
    const consistentAllA =
      bintangTrend.length >= 3 &&
      bintangTrend.every((m) => m.adab === 'A' && m.kedisiplinan === 'A' && m.kerapian === 'A');

    // 1. Apresiasi (Akademik + Sosial/BINTANG + Kehadiran + Prestasi)
    const apresiasi: string[] = [];
    if (hasAcademicData) {
      const topText = topSubjects.length > 0 ? `, tertinggi di ${formatSubjectPairList(topSubjects)}` : '';
      apresiasi.push(
        `Rata-rata akademik ${overallAverage} (${academicPredicate}) dari ${studentAca.length} penilaian${topText}.`
      );
    }

    if (totalDays > 0 && pct === 100) {
      apresiasi.push(`Kehadiran sempurna 100% (${att.hadir} dari ${totalDays} hari efektif tanpa absen).`);
    } else if (totalDays > 0 && pct >= 95 && att.alpha === 0) {
      apresiasi.push(`Kehadiran sangat baik (${att.hadir} dari ${totalDays} hari efektif, 0 alpa).`);
    } else if (totalDays > 0 && att.alpha === 0) {
      apresiasi.push(`Tidak pernah alpa sepanjang semester (hadir ${att.hadir} dari ${totalDays} hari).`);
    }

    const draftNote = hasBintang && !bintangLatest.isPublished ? ' (draft)' : '';
    if (consistentAllA) {
      apresiasi.push(
        `Rapor BINTANG konsisten meraih A penuh selama ${bintangTrend.length} bulan berturut-turut${draftNote}.`
      );
    } else if (allLatestA) {
      apresiasi.push(
        `Pada evaluasi bulan terakhir (${monthToShortLabel(bintangLatest.month)}${draftNote}), seluruh aspek Rapor BINTANG mencapai predikat A.`
      );
    } else if (bintangLatest.adab === 'A') {
      apresiasi.push(`Aspek Adab terjaga baik pada predikat A di evaluasi bulan terakhir${draftNote}.`);
    }

    if (achievements.length > 0) {
      const achSummary = achievements
        .slice(0, 2)
        .map((a) => `${a.title}${a.rank ? ` (${a.rank})` : ''}`)
        .join(', ');
      apresiasi.push(`Meraih prestasi: ${achSummary}.`);
    } else if (extracurriculars.length > 0) {
      const extraSummary = extracurriculars
        .slice(0, 2)
        .map((e) => `${e.name}${e.grade ? ` (${e.grade})` : ''}`)
        .join(', ');
      apresiasi.push(`Aktif mengikuti ekstrakurikuler: ${extraSummary}.`);
    } else if (quizSummary.count > 0) {
      apresiasi.push(
        `Aktif berpartisipasi di kelas (${quizSummary.count} aktivitas keaktifan, ${quizSummary.totalPoints} poin).`
      );
    }

    if (studentVios.length === 0) {
      apresiasi.push('Tertib mengikuti tata tertib madrasah (0 catatan pelanggaran sepanjang semester).');
    } else if (apresiasi.length === 0) {
      apresiasi.push(`${callName} tetap bersemangat mengikuti kegiatan belajar bersama teman-teman di kelas.`);
    }

    if (positiveObservations.length > 0) {
      const latestObs = positiveObservations[0];
      apresiasi.push(`Catatan positif (${latestObs.aspect}): ${latestObs.observation}.`);
    }

    // 2. Evaluasi (Akademik < KKM + Pelanggaran + Kehadiran)
    const fokusEvaluasi: string[] = [];
    if (hasAcademicData && belowKkmSubjects.length > 0) {
      fokusEvaluasi.push(
        `Perlu penguatan akademik pada ${belowKkmSubjects.length} mapel di bawah KKM (${kkm}): ${formatSubjectPairList(belowKkmSubjects)}.`
      );
    } else if (hasAcademicData && rankedSubjects.length > 1) {
      const lowest = rankedSubjects[rankedSubjects.length - 1];
      if (lowest.average < 85 && !topSubjects.some((t) => t.subject === lowest.subject)) {
        fokusEvaluasi.push(
          `Semua mapel sudah tuntas di atas KKM (${kkm}), namun ${lowest.subject} (${lowest.average}) masih bisa ditingkatkan.`
        );
      }
    }

    if (studentVios.length === 0) {
      fokusEvaluasi.push('Tidak ada catatan pelanggaran sepanjang semester (0 catatan).');
    } else {
      const topSummary = byType
        .slice(0, 3)
        .map((t) => `${t.count}× ${t.label.toLowerCase()}`)
        .join(', ');
      fokusEvaluasi.push(`Tercatat ${studentVios.length} catatan kejadian selama semester: ${topSummary}.`);

      const notable = studentVios.filter((v) => v.context).slice(0, 2);
      if (notable.length > 0) {
        const examples = notable
          .map((v) => `${formatIndonesianShortDate(v.date)}: ${v.context}`)
          .join('; ');
        fokusEvaluasi.push(`Contoh catatan lapangan: ${examples}.`);
      }
    }

    if (att.alpha > 0) {
      fokusEvaluasi.push(`Tercatat ${att.alpha} hari tanpa keterangan (alpa) — mohon konfirmasi jika berhalangan hadir.`);
    }
    if (att.sakit >= 7) {
      fokusEvaluasi.push(`Perhatian pada kesehatan: tercatat ${att.sakit} hari tidak masuk karena sakit.`);
    }
    if (att.izin >= 5) {
      fokusEvaluasi.push(`Tercatat ${att.izin} hari izin sehingga beberapa pertemuan tatap muka terlewat.`);
    }

    // 3. Saran Kolaborasi di Rumah (Akademik + Sosial/Kebiasaan + Kesehatan)
    const saranRumah: string[] = [];
    if (belowKkmSubjects.length > 0) {
      const focusNames = belowKkmSubjects
        .slice(0, 2)
        .map((s) => s.subject)
        .join(' dan ');
      saranRumah.push(
        `Dampingi ${callName} mengulang materi ${focusNames} sekitar 20–25 menit setiap hari melalui contoh soal bertahap.`
      );
    } else if (hasAcademicData && rankedSubjects.length > 1) {
      const lowest = rankedSubjects[rankedSubjects.length - 1];
      if (lowest.average < 85 && !topSubjects.some((t) => t.subject === lowest.subject)) {
        saranRumah.push(
          `Ajak ${callName} berlatih ringan pada ${lowest.subject} agar capaian antar-mapel semakin merata.`
        );
      }
    }

    const joinedTypes = byType.map((t) => t.label.toLowerCase()).join(' ');
    if (joinedTypes.includes('terlambat')) {
      saranRumah.push('Tata ulang jam tidur malam dan jadwal berangkat 15 menit lebih awal agar hadir tepat waktu.');
    }
    if (joinedTypes.includes('atribut') || joinedTypes.includes('seragam') || joinedTypes.includes('buku')) {
      saranRumah.push('Biasakan mengecek kelengkapan atribut seragam (ikat pinggang/dasi/topi) dan buku mapel setiap malam.');
    }
    if (joinedTypes.includes('bermain') || joinedTypes.includes('kbm') || joinedTypes.includes('tugas')) {
      saranRumah.push('Ingatkan batas waktu bermain dan belajar, serta pastikan mainan tidak terbawa ke dalam tas sekolah.');
    }
    if (
      joinedTypes.includes('kotor') ||
      joinedTypes.includes('memukul') ||
      joinedTypes.includes('mendorong') ||
      joinedTypes.includes('mengejek') ||
      joinedTypes.includes('melawan')
    ) {
      saranRumah.push('Sampaikan secara tegas dan hangat di rumah agar menjaga ucapan santun, tidak main tangan saat bercanda/emosi, serta menghormati guru.');
    }
    if (att.sakit >= 7) {
      saranRumah.push('Tetap jaga pola istirahat, asupan nutrisi, dan daya tahan tubuh Ananda untuk semester depan.');
    }
    if (saranRumah.length === 0) {
      saranRumah.push(`Pertahankan pola pendampingan positif di rumah dan berikan apresiasi atas usaha serta ketertiban ${callName}.`);
    }

    // Build candid yet warm ~60-second spoken script covering Academic + BINTANG/Social
    const greetingTarget = formatParentGreeting(parentName);
    const openingParts: string[] = [];
    if (hasAcademicData) {
      const topSentence = topSubjects.length > 0 ? `, dengan keunggulan pada ${formatSubjectPairList(topSubjects)}` : '';
      openingParts.push(
        `secara akademik rata-rata ${callName} mencapai ${overallAverage} (${academicPredicate})${topSentence}`
      );
    }
    if (hasBintang) {
      const draftSpoken = bintangLatest.isPublished ? '' : ' (masih draft)';
      openingParts.push(
        `pada Rapor BINTANG bulan ${monthToShortLabel(bintangLatest.month)}${draftSpoken} memperoleh Adab ${bintangLatest.adab}, Kedisiplinan ${bintangLatest.kedisiplinan}, dan Kerapian ${bintangLatest.kerapian}`
      );
    }
    const openingBody =
      openingParts.length > 0
        ? `${openingParts.join(', dan ')}.`
        : `${lowerFirst(apresiasi[0])}`;
    const opening = `Assalamu'alaikum ${greetingTarget}. Alhamdulillah ${openingBody}`;

    const middleParts: string[] = [];
    if (hasAcademicData && belowKkmSubjects.length > 0) {
      middleParts.push(
        `mata pelajaran yang masih perlu kita kuatkan bersama adalah ${formatSubjectPairList(belowKkmSubjects)} (di bawah KKM ${kkm})`
      );
    }
    if (studentVios.length === 0) {
      if (att.sakit >= 7) {
        middleParts.push(`dari sisi tata tertib tidak ada catatan pelanggaran, hanya perlu kita jaga kesehatannya karena sempat ${att.sakit} hari sakit`);
      } else {
        middleParts.push('tidak ada catatan pelanggaran sama sekali selama satu semester penuh');
      }
    } else {
      const top2 = byType
        .slice(0, 2)
        .map((t) => `${t.count} kali ${t.label.toLowerCase()}`)
        .join(' dan ');
      middleParts.push(
        `terdapat ${studentVios.length} catatan pembinaan semester ini, di antaranya ${top2}`
      );
    }
    const middle =
      middleParts.length > 0
        ? ` Izin kami sampaikan apa adanya, ${middleParts.join('; serta ')}.`
        : '';

    const closing = ` Mohon kerja sama ${greetingTarget} di rumah: ${lowerFirst(saranRumah[0])}`;

    return {
      no: index + 1,
      id: student.id,
      name: formattedName,
      callName,
      gender: student.gender || '-',
      nisn: student.nisn || '',
      parentName,
      parentPhone,
      priority,
      priorityLabel,
      attendance: {
        hadir: att.hadir,
        sakit: att.sakit,
        izin: att.izin,
        alpha: att.alpha,
        total: totalDays,
        pct,
      },
      academic: {
        kkm,
        hasData: hasAcademicData,
        overallAverage,
        predicate: academicPredicate,
        totalRecords: studentAca.length,
        subjects,
        topSubjects,
        belowKkmSubjects,
      },
      bintangLatest,
      bintangTrend,
      positiveObservations,
      quizSummary,
      achievements,
      extracurriculars,
      violations: studentVios,
      violationSummary: {
        count: studentVios.length,
        totalPoints,
        byType,
      },
      apresiasi,
      fokusEvaluasi,
      saranRumah,
      skripBicara: `${opening}${middle}${closing}`,
    };
  });
}

export function buildRapotanWhatsAppText(
  card: RapotanStudentCard,
  className: string,
  semesterLabel: string,
  showPoints: boolean,
  parentNote = ''
): string {
  const bintangStatus =
    card.bintangLatest.month === '-'
      ? 'Belum ada evaluasi'
      : `Adab ${card.bintangLatest.adab} | Kedisiplinan ${card.bintangLatest.kedisiplinan} | Kerapian ${card.bintangLatest.kerapian}${card.bintangLatest.isPublished ? '' : ' (Draft)'}`;

  const greeting = card.parentName
    ? `Kepada Yth. ${formatParentGreeting(card.parentName)} (Wali dari Ananda *${card.name}*),`
    : `Kepada Yth. Ayah/Bunda Wali Murid dari Ananda *${card.name}*,`;

  const lines: string[] = [
    "Assalamu'alaikum Warahmatullahi Wabarakatuh,",
    '',
    greeting,
    '',
    `Berikut ringkasan perkembangan *${card.name}* (${className}, ${semesterLabel}):`,
    '',
  ];

  if (card.academic.hasData) {
    lines.push(
      `*Akademik (Rata-rata: ${card.academic.overallAverage} — ${card.academic.predicate}, KKM ${card.academic.kkm}):*`
    );
    for (const s of card.academic.subjects) {
      const status = s.belowKkm ? 'Perlu Penguatan' : 'Tuntas';
      lines.push(`• ${s.subject}: *${s.average}* (${s.predicate} · ${status})`);
    }
    lines.push('');
  }

  const attendanceText =
    card.attendance.total > 0
      ? `Hadir ${card.attendance.hadir}/${card.attendance.total} (${card.attendance.pct}%) | S:${card.attendance.sakit} I:${card.attendance.izin} A:${card.attendance.alpha}`
      : 'Belum ada data';

  lines.push(
    `*Kehadiran:* ${attendanceText}`,
    `*Rapor BINTANG${card.bintangLatest.month !== '-' ? ` (${monthToShortLabel(card.bintangLatest.month)})` : ''}:* ${bintangStatus}`
  );

  if (card.bintangLatest.catatanWali) {
    lines.push(`_Catatan Wali Kelas:_ ${card.bintangLatest.catatanWali}`);
  }

  if (card.achievements.length > 0) {
    lines.push(
      `*Prestasi:* ${card.achievements.slice(0, 3).map((a) => `${a.title}${a.rank ? ` (${a.rank})` : ''}`).join(', ')}`
    );
  }
  if (card.extracurriculars.length > 0) {
    lines.push(
      `*Ekstrakurikuler:* ${card.extracurriculars.map((e) => `${e.name}${e.grade ? ` (${e.grade})` : ''}`).join(', ')}`
    );
  }
  if (card.quizSummary.count > 0) {
    lines.push(`*Keaktifan Kelas:* ${card.quizSummary.count} aktivitas (${card.quizSummary.totalPoints} poin)`);
  }

  lines.push(
    '',
    '*Apresiasi:*',
    ...card.apresiasi.map((x) => `- ${x}`),
    '',
    '*Catatan Evaluasi:*',
    ...card.fokusEvaluasi.map((x) => `- ${x}`),
    '',
    '*Saran Kolaborasi di Rumah:*',
    ...card.saranRumah.map((x) => `- ${x}`)
  );

  if (card.violations.length > 0) {
    lines.push(
      '',
      `*Rincian Pelanggaran (${card.violationSummary.count} kejadian${showPoints ? `, ${card.violationSummary.totalPoints} poin` : ''}):*`
    );
    for (const v of card.violations) {
      lines.push(
        `- ${formatIndonesianShortDate(v.date)}: ${v.description}${v.context ? ` (${v.context})` : ''}${showPoints ? ` [${v.points} poin]` : ''}`
      );
    }
  } else {
    lines.push('', '*Rincian Pelanggaran:* 0 catatan sepanjang semester.');
  }

  if (parentNote.trim()) {
    lines.push('', `Catatan Diskusi Wali Murid: ${parentNote.trim()}`);
  }

  lines.push('', 'Terima kasih atas kerja sama dan pendampingan Ayah/Bunda di rumah.', "Wassalamu'alaikum Warahmatullahi Wabarakatuh.");
  return lines.join('\n');
}

export function buildRapotanPrintHtml(
  cards: RapotanStudentCard[],
  meta: {
    schoolName: string;
    className: string;
    semesterLabel: string;
    teacherName: string;
  },
  showPoints: boolean,
  notesByStudentId: Record<string, string> = {}
): string {
  const isSingle = cards.length === 1;
  const blocks = cards
    .map((card, idx) => {
      const att = card.attendance;
      const b = card.bintangLatest;
      const bintangLabel =
        b.month === '-'
          ? 'Belum ada evaluasi'
          : `${monthToShortLabel(b.month)}${b.isPublished ? '' : ' (Draft)'}: A ${b.adab} • K ${b.kedisiplinan} • R ${b.kerapian}`;
      const trend = card.bintangTrend
        .map((m) => `${m.monthLabel}${m.isPublished ? '' : '*'}: ${m.adab}/${m.kedisiplinan}/${m.kerapian}`)
        .join(' | ');
      const shownVios = isSingle ? card.violations : card.violations.slice(0, 6);
      const note = (notesByStudentId[card.id] || '').trim();

      const academicHtml = card.academic.hasData
        ? `<div class="section">
             <div class="col-title">NILAI AKADEMIK LENGKAP (Rata-rata ${card.academic.overallAverage} · ${escapeHtml(card.academic.predicate)} · KKM ${card.academic.kkm})</div>
             <table>
               <thead>
                 <tr>
                   <th>Mata Pelajaran</th>
                   <th>Rincian Penilaian</th>
                   <th class="num">Rata-rata</th>
                   <th class="center">Status</th>
                 </tr>
               </thead>
               <tbody>
                 ${card.academic.subjects
                   .map(
                     (s) => `<tr>
                       <td><strong>${escapeHtml(s.subject)}</strong></td>
                       <td class="detail">${s.assessments
                         .map((a) => `${escapeHtml(a.name)}: ${a.score}`)
                         .join(' · ')}</td>
                       <td class="num"><strong>${s.average}</strong> <span class="muted">(${escapeHtml(s.predicate)})</span></td>
                       <td class="center"><span class="badge ${s.belowKkm ? 'badge-warn' : 'badge-ok'}">${s.belowKkm ? 'Perlu Penguatan' : 'Tuntas'}</span></td>
                     </tr>`
                   )
                   .join('')}
               </tbody>
             </table>
           </div>`
        : `<div class="meta" style="margin-bottom:8px;"><strong>Nilai Akademik:</strong> Belum ada nilai yang tercatat pada semester ini.</div>`;

      const socialExtrasParts: string[] = [];
      if (card.bintangLatest.catatanWali) {
        socialExtrasParts.push(`<div><strong>Catatan Wali (BINTANG):</strong> ${escapeHtml(card.bintangLatest.catatanWali)}</div>`);
      }
      if (card.positiveObservations.length > 0) {
        socialExtrasParts.push(
          `<div><strong>Observasi Positif:</strong> ${card.positiveObservations
            .slice(0, 3)
            .map((o) => `${escapeHtml(o.aspect)} — ${escapeHtml(o.observation)}`)
            .join('; ')}</div>`
        );
      }
      if (card.achievements.length > 0) {
        socialExtrasParts.push(
          `<div><strong>Prestasi:</strong> ${card.achievements
            .slice(0, 3)
            .map((a) => `${escapeHtml(a.title)}${a.rank ? ` (${escapeHtml(a.rank)})` : ''}`)
            .join(', ')}</div>`
        );
      }
      if (card.extracurriculars.length > 0) {
        socialExtrasParts.push(
          `<div><strong>Ekstrakurikuler:</strong> ${card.extracurriculars
            .map((e) => `${escapeHtml(e.name)}${e.grade ? ` (${escapeHtml(e.grade)})` : ''}`)
            .join(', ')}</div>`
        );
      }
      if (card.quizSummary.count > 0) {
        socialExtrasParts.push(
          `<div><strong>Keaktifan Kelas:</strong> ${card.quizSummary.count} aktivitas (${card.quizSummary.totalPoints} poin)</div>`
        );
      }
      const socialExtrasHtml =
        socialExtrasParts.length > 0
          ? `<div class="social-box">${socialExtrasParts.join('')}</div>`
          : '';

      const vioHtml =
        card.violations.length === 0
          ? `<div class="box-ok"><strong>Rekam Pelanggaran:</strong> 0 catatan sepanjang semester (Sangat tertib).</div>`
          : `<div class="box-warn">
               <div class="box-title">REKAM CATATAN PELANGGARAN (${card.violationSummary.count} kejadian${showPoints ? ` • ${card.violationSummary.totalPoints} poin` : ''})</div>
               <div class="sub">${card.violationSummary.byType.map((t) => `${escapeHtml(t.label)} (${t.count}×)`).join(' • ')}</div>
               <ul>
                 ${shownVios
                   .map(
                     (v) =>
                       `<li><strong>${escapeHtml(formatIndonesianShortDate(v.date))}</strong> — ${escapeHtml(v.description)}${v.context ? ` <em>(${escapeHtml(v.context)})</em>` : ''}${showPoints ? ` [${v.points} poin]` : ''}</li>`
                   )
                   .join('')}
                 ${!isSingle && card.violations.length > shownVios.length ? `<li>...dan ${card.violations.length - shownVios.length} catatan lainnya.</li>` : ''}
               </ul>
             </div>`;

      return `
        <section class="card ${!isSingle && idx < cards.length - 1 ? 'page-break' : ''}">
          <div class="head">
            <div>
              <div class="meta">${escapeHtml(meta.schoolName.toUpperCase())} • PEGANGAN WALI KELAS ${escapeHtml(meta.className.toUpperCase())} • ${escapeHtml(meta.semesterLabel.toUpperCase())}</div>
              <h2>${String(card.no).padStart(2, '0')}. ${escapeHtml(card.name)}</h2>
              <div class="meta">Panggilan: ${escapeHtml(card.callName)} • ${escapeHtml(card.gender)}${card.nisn ? ` • NISN ${escapeHtml(card.nisn)}` : ''}${card.parentName ? ` • Wali: ${escapeHtml(card.parentName)}` : ''}</div>
            </div>
            <div class="right">
              <span class="pill">${escapeHtml(card.priorityLabel)}</span>
              <div class="stat">Akademik: ${card.academic.hasData ? `${card.academic.overallAverage} (${escapeHtml(card.academic.predicate)})` : '-'} • Hadir ${att.total > 0 ? `${att.pct}%` : '-'}</div>
              <div class="meta">H:${att.hadir} S:${att.sakit} I:${att.izin} A:${att.alpha} • BINTANG ${escapeHtml(bintangLabel)}</div>
            </div>
          </div>
          ${trend ? `<div class="meta" style="margin-bottom:6px;"><strong>Tren BINTANG (Adab/Disiplin/Rapi):</strong> ${escapeHtml(trend)}${card.bintangTrend.some((m) => !m.isPublished) ? ' <span class="muted">(* = draft)</span>' : ''}</div>` : ''}
          <div class="script">
            <div class="script-title">POIN BICARA SIAP UCAP (AKADEMIK &amp; SOSIAL)</div>
            <div>“${escapeHtml(card.skripBicara)}”</div>
          </div>
          ${academicHtml}
          ${socialExtrasHtml}
          ${vioHtml}
          <div class="grid">
            <div>
              <div class="col-title">APRESIASI &amp; KELEBIHAN</div>
              <ul>${card.apresiasi.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
            </div>
            <div>
              <div class="col-title">EVALUASI &amp; SARAN RUMAH</div>
              <ul>
                ${card.fokusEvaluasi.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}
                ${card.saranRumah.slice(0, 3).map((x) => `<li><em>Saran:</em> ${escapeHtml(x)}</li>`).join('')}
              </ul>
            </div>
          </div>
          <div class="note"><strong>Catatan Orang Tua / Tindak Lanjut:</strong> ${note ? escapeHtml(note) : '_______________________________________________________________________'}</div>
        </section>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Pegangan Rapotan ${escapeHtml(meta.className)} — ${escapeHtml(meta.semesterLabel)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm 12mm; }
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; font-size: 10.5px; line-height: 1.4; }
    .card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; break-inside: avoid; }
    .page-break { page-break-after: always; break-after: page; }
    .head { display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 7px; }
    .head h2 { margin: 2px 0; font-size: 14.5px; }
    .meta { font-size: 9.5px; color: #475569; }
    .muted { color: #64748b; font-weight: 400; }
    .right { text-align: right; }
    .pill { display: inline-block; border: 1px solid #64748b; border-radius: 999px; padding: 2px 8px; font-size: 9px; font-weight: 600; }
    .stat { font-size: 10px; font-weight: 600; margin-top: 3px; }
    .script { background: #f8fafc; border: 1px solid #cbd5e1; border-left: 3px solid #047857; border-radius: 6px; padding: 7px 10px; margin-bottom: 8px; }
    .script-title { font-size: 9px; font-weight: 700; color: #047857; margin-bottom: 2px; }
    .section { margin-bottom: 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5px; margin-top: 3px; }
    th, td { border: 1px solid #e2e8f0; padding: 3.5px 6px; text-align: left; vertical-align: top; }
    th { background: #f8fafc; color: #334155; font-weight: 700; font-size: 9px; }
    td.num, th.num { text-align: right; white-space: nowrap; }
    td.center, th.center { text-align: center; white-space: nowrap; }
    td.detail { color: #475569; font-size: 9px; }
    .badge { display: inline-block; border-radius: 999px; padding: 1px 6px; font-size: 8.5px; font-weight: 600; }
    .badge-ok { background: #dcfce7; color: #166534; }
    .badge-warn { background: #fef3c7; color: #92400e; }
    .social-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 9px; margin-bottom: 8px; font-size: 9.5px; display: grid; gap: 3px; }
    .box-ok { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 6px 9px; margin-bottom: 8px; color: #166534; font-size: 9.5px; }
    .box-warn { background: #fffbeb; border: 1px solid #fed7aa; border-radius: 6px; padding: 6px 9px; margin-bottom: 8px; }
    .box-title { font-size: 9px; font-weight: 700; color: #9a3412; margin-bottom: 2px; }
    .sub { font-size: 9px; color: #7c2d12; margin-bottom: 3px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 8px; }
    .col-title { font-size: 9px; font-weight: 700; color: #334155; margin-bottom: 3px; }
    ul { margin: 0; padding-left: 14px; font-size: 9.5px; }
    li { margin-bottom: 2px; }
    .note { border-top: 1px dashed #cbd5e1; padding-top: 6px; font-size: 9.5px; color: #475569; }
  </style>
</head>
<body>${blocks}</body>
</html>`;
}
