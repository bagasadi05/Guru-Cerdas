import { isAiEnabled, supabase } from './supabase';
import { generateGeminiJson } from './geminiService';
import { logger } from './logger';
import { sanitizeAnalysisData } from '../utils/textSanitizer';
import * as childStats from './childDevelopmentStats';
import type { Json } from './database.types';

export interface ChildDevelopmentAchievementItem {
  title: string;
  category?: string | null;
  level?: string | null;
  rank?: string | null;
  date?: string | null;
}

export interface ChildDevelopmentExtracurricularItem {
  name: string;
  grade?: string | null;
  score?: number | null;
}

export interface ChildDevelopmentTeacherNote {
  title: string;
  notes?: string | null;
  category?: string | null;
  date?: string | null;
}

export interface ChildDevelopmentData {
  student: {
    id: string;
    name: string;
    age?: number;
    birthDate?: string | null;
    class?: string;
    parentName?: string | null;
    parentPhone?: string | null;
  };
  academicRecords: Array<{
    subject: string;
    score: number;
    assessment_name?: string;
    notes?: string;
    created_at?: string | null;
  }>;
  attendanceRecords: Array<{
    status: string;
    date: string;
  }>;
  violations: Array<{
    description: string;
    points: number;
    date: string;
    severity?: string | null;
    context_notes?: string | null;
    follow_up_status?: string | null;
    follow_up_notes?: string | null;
    type?: string | null;
    recorded_by_name?: string | null;
  }>;
  quizPoints: Array<{
    activity: string;
    points: number;
    date: string;
  }>;
  kkm?: number;
  semesterLabel?: string;
  academicYearName?: string;
  achievements?: ChildDevelopmentAchievementItem[];
  extracurriculars?: ChildDevelopmentExtracurricularItem[];
  teacherNotes?: ChildDevelopmentTeacherNote[];
}

export interface CognitiveDevelopmentAnalysis {
  strengths: string[];
  areasForDevelopment: string[];
  learningStyle: string;
  criticalThinking: string;
  academicComparison: string;
}

export interface AffectiveDevelopmentAnalysis {
  positiveCharacters: string[];
  socialSkills: string;
  characterDevelopmentAreas: string[];
  emotionalIntelligence: string;
  discipline: string;
}

export interface PsychomotorDevelopmentAnalysis {
  motorSkills: string;
  outstandingSkills: string[];
  areasNeedingStimulation: string[];
  coordination: string;
}

export interface ParentRecommendations {
  homeSupport: string[];
  neededStimulation: {
    cognitive: string[];
    affective: string[];
    psychomotor: string[];
  };
  developmentPlan: {
    threeMonths: string[];
    sixMonths: string[];
  };
  warningsSigns: string[];
}

export interface ComprehensiveChildAnalysis {
  summary: {
    name: string;
    age?: number;
    class: string;
    overallAssessment: string;
  };
  cognitive: CognitiveDevelopmentAnalysis;
  affective: AffectiveDevelopmentAnalysis;
  psychomotor: PsychomotorDevelopmentAnalysis;
  recommendations: ParentRecommendations;
  generatedBy?: 'AI' | 'Offline Fallback';
  generatedAt?: string;
  dataFingerprint?: string;
}

function isUpperElementary(className?: string, age?: number): boolean {
  if (typeof age === 'number' && age >= 10) return true;
  if (!className) return false;
  return /\b([456]|IV|V|VI)\b/i.test(className);
}

function generateFallbackAnalysis(
  data: ChildDevelopmentData,
  averageScore: number,
  attendanceRate: number,
  totalViolations: number
): ComprehensiveChildAnalysis {
  const displayName = childStats.formatStudentDisplayName(data.student.name) || data.student.name;
  const resolvedAge =
    data.student.age ?? childStats.calculateStudentAge(data.student.birthDate) ?? undefined;
  const kkm = data.kkm ?? 75;
  const upperGrade = isUpperElementary(data.student.class, resolvedAge);

  const validAcademic = (data.academicRecords || []).filter(
    (r) => r && typeof r.score === 'number'
  );
  const validAttendance = (data.attendanceRecords || []).filter((r) => r && r.status);
  const validViolations = (data.violations || []).filter((v) => v && v.description);
  const validQuizPoints = (data.quizPoints || []).filter((q) => q && q.activity);
  const achievements = data.achievements || [];
  const extracurriculars = data.extracurriculars || [];

  const subjectAverages = childStats
    .computeSubjectAverages(validAcademic)
    .sort((a, b) => b.average - a.average);
  const topSubjects = subjectAverages.slice(0, 2);
  const belowKkmSubjects = subjectAverages.filter((s) => s.average < kkm);
  const lowestSubject =
    subjectAverages.length > 1 ? subjectAverages[subjectAverages.length - 1] : null;
  const totalViolationPoints = validViolations.reduce((sum, v) => sum + (v.points || 0), 0);
  const hadirCount = validAttendance.filter((a) => a.status.trim().toLowerCase() === 'hadir').length;
  const alphaCount = validAttendance.filter((a) => a.status.trim().toLowerCase() === 'alpha').length;
  const keaktifan = childStats.engagementScore(validQuizPoints);
  const quizTotalPoints = validQuizPoints.reduce((sum, q) => sum + (q.points || 0), 0);

  const performanceLevel =
    averageScore >= 85
      ? 'sangat baik'
      : averageScore >= kkm
      ? 'baik'
      : averageScore >= 65
      ? 'cukup baik'
      : 'memerlukan pendampingan khusus';

  const topSubjectText =
    topSubjects.length > 0
      ? ` Capaian paling menonjol terdapat pada mata pelajaran ${topSubjects
          .map((s) => `${s.subject} (${s.average})`)
          .join(' dan ')}.`
      : '';

  const disciplineText =
    totalViolations === 0
      ? 'Tidak terdapat catatan pelanggaran tata tertib selama periode ini.'
      : `Terdapat ${totalViolations} catatan pembinaan kedisiplinan (${totalViolationPoints} poin) yang perlu kita dampingi bersama.`;

  const attendanceText =
    validAttendance.length > 0
      ? `tingkat kehadiran ${attendanceRate}% (${hadirCount} dari ${validAttendance.length} hari)`
      : 'kehadiran yang baik';

  const cognitiveStrengths: string[] = [];
  if (validAcademic.length > 0) {
    cognitiveStrengths.push(
      `Rata-rata nilai akademik mencapai ${averageScore} (${performanceLevel}) dari ${validAcademic.length} penilaian.`
    );
  }
  if (topSubjects.length > 0) {
    cognitiveStrengths.push(
      `Penguasaan materi paling kuat terlihat pada ${topSubjects
        .map((s) => `${s.subject} (${s.average})`)
        .join(' dan ')}.`
    );
  }
  if (achievements.length > 0) {
    cognitiveStrengths.push(
      `Berhasil menorehkan prestasi: ${achievements
        .slice(0, 2)
        .map((a) => a.title)
        .join(', ')}.`
    );
  }
  if (cognitiveStrengths.length < 3) {
    cognitiveStrengths.push(
      averageScore >= kkm
        ? 'Ananda mampu mengikuti alur pembelajaran dan menyelesaikan tugas kelas dengan konsisten.'
        : 'Ananda menunjukkan kesungguhan dalam mengikuti proses belajar dan mengerjakan tugas harian.'
    );
  }

  const cognitiveAreas: string[] = [];
  if (belowKkmSubjects.length > 0) {
    cognitiveAreas.push(
      `Perlu penguatan konsep dan latihan bertahap pada mata pelajaran di bawah KKM (${kkm}): ${belowKkmSubjects
        .slice(0, 3)
        .map((s) => `${s.subject} (${s.average})`)
        .join(', ')}.`
    );
  } else if (lowestSubject && lowestSubject.average < 85) {
    cognitiveAreas.push(
      `Masih ada ruang peningkatan pada ${lowestSubject.subject} (${lowestSubject.average}) agar capaiannya setara dengan mata pelajaran unggulan.`
    );
  } else {
    cognitiveAreas.push(
      'Pertahankan konsistensi belajar dan latih pengerjaan soal pemecahan masalah tingkat lanjut.'
    );
  }
  cognitiveAreas.push(
    upperGrade
      ? 'Biasakan merangkum materi pelajaran dengan kata-kata sendiri sebelum evaluasi.'
      : 'Perkuat pemahaman dasar melalui latihan singkat dan rutin bersama Bapak/Ibu di rumah.'
  );

  const positiveCharacters: string[] = [];
  if (validAttendance.length > 0) {
    positiveCharacters.push(
      `Kehadiran tercatat ${attendanceRate}% (${hadirCount}/${validAttendance.length} hari).`
    );
  }
  positiveCharacters.push(
    totalViolations === 0
      ? 'Tertib mengikuti aturan sekolah tanpa catatan pelanggaran.'
      : 'Menunjukkan sikap kooperatif saat diarahkan oleh guru dalam pembinaan disiplin.'
  );
  if (extracurriculars.length > 0) {
    positiveCharacters.push(
      `Aktif mengikuti kegiatan ekstrakurikuler: ${extracurriculars
        .slice(0, 2)
        .map((e) => e.name)
        .join(', ')}.`
    );
  } else {
    positiveCharacters.push(
      'Mampu bekerja sama dan berinteraksi secara positif dengan teman sebaya di kelas.'
    );
  }

  const characterAreas: string[] = [];
  if (totalViolations > 0) {
    characterAreas.push(
      `Pendampingan konsisten terkait kedisiplinan (${totalViolations} catatan, ${totalViolationPoints} poin), khususnya: ${validViolations[0].description}.`
    );
  }
  if (alphaCount > 0 || attendanceRate < 90) {
    characterAreas.push(
      alphaCount > 0
        ? `Perlu perhatian pada ketidakhadiran tanpa keterangan (${alphaCount} hari) agar ritme belajar tidak tertinggal.`
        : 'Jaga konsistensi kehadiran agar Ananda tidak tertinggal materi inti di kelas.'
    );
  }
  if (characterAreas.length === 0) {
    characterAreas.push(
      'Terus dorong kemandirian, kepercayaan diri saat berpendapat, dan tanggung jawab terhadap tugas harian.'
    );
  }

  const practicalSubjects = ['pjok', 'seni', 'sbdp', 'prakarya', 'keterampilan', 'seni budaya'];
  const practicalRecords = validAcademic.filter((r) =>
    practicalSubjects.some((p) => (r.subject || '').toLowerCase().includes(p))
  );
  const practicalAvg =
    practicalRecords.length > 0
      ? Math.round(practicalRecords.reduce((s, r) => s + r.score, 0) / practicalRecords.length)
      : null;

  const motorSkills =
    practicalAvg !== null && practicalAvg >= 80
      ? `Kemampuan praktik dan keterampilan berkarya sangat baik (rata-rata ${practicalAvg}).`
      : keaktifan >= 60
      ? 'Aktif berpartisipasi dan terampil dalam kegiatan praktik serta penugasan kelas.'
      : 'Keterampilan praktik dan koordinasi berkembang sesuai tahap usianya.';

  const outstandingSkills: string[] = [];
  if (practicalAvg !== null && practicalAvg >= kkm) {
    outstandingSkills.push(`Capaian nilai praktik/seni baik (rata-rata ${practicalAvg}).`);
  }
  if (validQuizPoints.length > 0) {
    outstandingSkills.push(
      `Berpartisipasi aktif dalam kegiatan kelas (${validQuizPoints.length} aktivitas, ${quizTotalPoints} poin).`
    );
  }
  if (extracurriculars.length > 0) {
    outstandingSkills.push(
      `Mengembangkan bakat melalui ekstrakurikuler ${extracurriculars[0].name}${
        extracurriculars[0].grade ? ` (predikat ${extracurriculars[0].grade})` : ''
      }.`
    );
  }
  if (topSubjects[0] && topSubjects[0].average >= 80 && outstandingSkills.length < 3) {
    outstandingSkills.push(`Menonjol dalam tugas dan praktik ${topSubjects[0].subject} (${topSubjects[0].average}).`);
  }
  if (outstandingSkills.length === 0) {
    outstandingSkills.push('Menunjukkan kemauan untuk terlibat dalam kegiatan praktik di kelas.');
  }

  const areasNeedingStimulation: string[] = [];
  if (keaktifan < 40) {
    areasNeedingStimulation.push(
      'Dorong Ananda untuk lebih berani angkat tangan, bertanya, atau mempresentasikan hasil kerjanya di kelas.'
    );
  }
  if (practicalAvg !== null && practicalAvg < kkm) {
    areasNeedingStimulation.push(
      'Berikan waktu latihan tambahan untuk tugas praktik, kerapian tulisan, atau proyek kreatif di rumah.'
    );
  }
  areasNeedingStimulation.push(
    upperGrade
      ? 'Dukung aktivitas olahraga teratur atau kegiatan ekstrakurikuler yang sesuai minat Ananda.'
      : 'Ajak Ananda rutin beraktivitas fisik ringan di luar ruangan serta melatih kerapian menulis dan berkarya.'
  );

  const homeSupport: string[] = [];
  if (belowKkmSubjects.length > 0) {
    homeSupport.push(
      `Fokuskan pendampingan belajar di rumah pada ${belowKkmSubjects
        .slice(0, 2)
        .map((s) => s.subject)
        .join(' dan ')} melalui latihan singkat 20-30 menit secara rutin.`
    );
  } else {
    homeSupport.push(
      'Pertahankan jadwal belajar mandiri yang teratur di rumah serta tanyakan materi yang dipelajari Ananda setiap hari.'
    );
  }
  if (totalViolations > 0) {
    homeSupport.push(
      'Bangun kesepakatan jadwal dan aturan harian di rumah dengan pendekatan dialog yang hangat untuk mendukung kedisiplinan di sekolah.'
    );
  } else {
    homeSupport.push(
      'Berikan apresiasi secara spesifik atas usaha dan kedisiplinan Ananda, tidak hanya pada angka nilai.'
    );
  }
  homeSupport.push(
    upperGrade
      ? 'Latih kemandirian Ananda menyiapkan buku pelajaran, jadwal tugas, dan target belajarnya sendiri.'
      : 'Dampingi kebiasaan membaca 15 menit setiap hari serta pastikan waktu istirahat malam tercukupi.'
  );

  return {
    summary: {
      name: displayName,
      age: resolvedAge,
      class: data.student.class || 'SD/MI',
      overallAssessment:
        validAcademic.length > 0
          ? `Ananda ${displayName} menunjukkan perkembangan belajar yang ${performanceLevel} dengan rata-rata nilai ${averageScore} dan ${attendanceText}.${topSubjectText} ${disciplineText}`
          : `Ananda ${displayName} tercatat memiliki ${attendanceText}. ${disciplineText} Nilai akademik semester ini masih dalam proses pengumpulan.`,
    },
    cognitive: {
      strengths: cognitiveStrengths.slice(0, 4),
      areasForDevelopment: cognitiveAreas.slice(0, 3),
      learningStyle:
        practicalAvg !== null && practicalAvg >= averageScore
          ? 'Visual dan Praktik Langsung'
          : 'Kombinasi Visual dan Auditori',
      criticalThinking:
        averageScore >= 85
          ? 'Mampu memahami konsep dengan cepat dan menerapkannya pada soal evaluasi secara mandiri.'
          : averageScore >= kkm
          ? 'Mampu menangkap inti materi dengan baik dan terus berkembang dalam analisis soal.'
          : 'Memerlukan penjelasan bertahap dengan contoh konkret agar konsep lebih mudah dipahami.',
      academicComparison:
        averageScore >= 85
          ? `Melampaui kriteria ketuntasan minimal (KKM ${kkm}) dengan sangat baik.`
          : averageScore >= kkm
          ? `Memenuhi kriteria ketuntasan minimal (KKM ${kkm}) dengan baik.`
          : `Masih berada di bawah KKM (${kkm}) sehingga memerlukan pendampingan terarah bersama orang tua.`,
    },
    affective: {
      positiveCharacters: positiveCharacters.slice(0, 4),
      socialSkills:
        'Mampu bersosialisasi dan menjalin kerja sama yang baik bersama teman kelas serta guru.',
      characterDevelopmentAreas: characterAreas.slice(0, 3),
      emotionalIntelligence:
        totalViolations === 0
          ? 'Mampu mengelola emosi dan menaati kesepakatan kelas dengan baik.'
          : 'Sedang berproses memperkuat pengendalian diri dan kepatuhan terhadap aturan bersama.',
      discipline:
        attendanceRate >= 95 && totalViolations === 0
          ? 'Sangat Baik'
          : attendanceRate >= 85 && totalViolations <= 1
          ? 'Baik'
          : attendanceRate >= 75
          ? 'Cukup'
          : 'Perlu Pendampingan',
    },
    psychomotor: {
      motorSkills,
      outstandingSkills: outstandingSkills.slice(0, 3),
      areasNeedingStimulation: areasNeedingStimulation.slice(0, 3),
      coordination:
        keaktifan >= 70
          ? 'Koordinasi gerak dan partisipasi kegiatan praktik sangat baik.'
          : keaktifan >= 40
          ? 'Koordinasi dan keaktifan dalam kegiatan praktik berkembang dengan baik.'
          : 'Koordinasi berkembang sesuai tahapan, dapat ditingkatkan melalui keterlibatan aktif di kelas.',
    },
    recommendations: {
      homeSupport,
      neededStimulation: {
        cognitive: [
          belowKkmSubjects.length > 0
            ? `Ulangi materi dasar ${belowKkmSubjects[0].subject} secara bertahap dengan contoh soal sehari-hari.`
            : 'Berikan tantangan bacaan atau soal penalaran agar daya analisis Ananda semakin terasah.',
          'Biasakan sesi diskusi singkat setelah belajar agar Ananda terlatih menjelaskan kembali pemahamannya.',
        ],
        affective: [
          'Berikan tanggung jawab harian yang jelas di rumah untuk melatih kemandirian dan kedisiplinan.',
          'Jaga komunikasi rutin antara Bapak/Ibu dan wali kelas agar pembiasaan di rumah dan sekolah selaras.',
        ],
        psychomotor: [
          upperGrade
            ? 'Jadwalkan aktivitas olahraga atau hobi kreatif secara teratur 2-3 kali seminggu untuk menjaga kebugaran dan fokus.'
            : 'Dukung aktivitas fisik ringan di luar ruangan serta latihan keterampilan tangan sesuai minat Ananda.',
          'Kurangi waktu layar berlebih menjelang tidur agar kebugaran dan konsentrasi di sekolah tetap terjaga.',
        ],
      },
      developmentPlan: {
        threeMonths: [
          belowKkmSubjects.length > 0
            ? `Meningkatkan capaian ${belowKkmSubjects[0].subject} agar melampaui KKM (${kkm}).`
            : `Mempertahankan rata-rata nilai di atas ${Math.max(kkm, averageScore - 2)} secara konsisten.`,
          attendanceRate < 90
            ? 'Meningkatkan konsistensi kehadiran minimal 90%.'
            : 'Mempertahankan tingkat kehadiran di atas 90%.',
          totalViolations > 0
            ? 'Membangun kebiasaan tertib agar tidak ada catatan pelanggaran baru.'
            : 'Meningkatkan keaktifan bertanya dan keberanian tampil di kelas.',
        ],
        sixMonths: [
          `Seluruh mata pelajaran tuntas di atas KKM (${kkm}) dengan perkembangan yang stabil.`,
          'Kemandirian belajar dan kebiasaan menyiapkan perlengkapan sekolah terbentuk dengan baik.',
          'Terlibat aktif dalam kegiatan pengembangan minat atau ekstrakurikuler pilihan.',
        ],
      },
      warningsSigns: [
        'Penurunan semangat belajar atau keengganan berangkat sekolah yang berlangsung berulang.',
        'Perubahan suasana hati atau kesulitan berkonsentrasi yang mencolok di rumah maupun kelas.',
        'Penurunan nilai pada beberapa evaluasi berturut-turut tanpa sebab yang jelas.',
        'Pola tidur tidak teratur atau kelelahan yang memengaruhi kehadiran dan fokus belajar.',
      ],
    },
    generatedBy: 'Offline Fallback',
    dataFingerprint: childStats.buildAnalysisDataFingerprint({
      academicRecords: validAcademic,
      attendanceRecords: validAttendance,
      violations: validViolations,
      quizPoints: validQuizPoints,
    }),
  };
}

export async function generateComprehensiveChildAnalysis(
  data: ChildDevelopmentData,
  options?: { bypassCache?: boolean }
): Promise<ComprehensiveChildAnalysis> {
  const validAcademicRecords = (data?.academicRecords || []).filter(
    (r) => r && typeof r.score === 'number'
  );
  const validAttendanceRecords = (data?.attendanceRecords || []).filter((r) => r && r.status);
  const validViolations = (data?.violations || []).filter((v) => v && v.description);
  const validQuizPoints = (data?.quizPoints || []).filter((q) => q && q.activity);
  const fingerprint = childStats.buildAnalysisDataFingerprint({
    academicRecords: validAcademicRecords,
    attendanceRecords: validAttendanceRecords,
    violations: validViolations,
    quizPoints: validQuizPoints,
  });

  try {
    // Validate data
    if (!data || !data.student?.name) {
      throw new Error('Data siswa tidak lengkap');
    }

    const displayName = childStats.formatStudentDisplayName(data.student.name) || data.student.name;
    const resolvedAge =
      data.student.age ?? childStats.calculateStudentAge(data.student.birthDate) ?? undefined;
    const kkm = data.kkm ?? 75;

    // Calculate statistics (single source of truth)
    const averageScore = childStats.averageScore(validAcademicRecords);
    const subjectAverages = childStats
      .computeSubjectAverages(validAcademicRecords)
      .sort((a, b) => b.average - a.average);
    const belowKkm = subjectAverages.filter((s) => s.average < kkm);

    const attendanceSummary = {
      total: validAttendanceRecords.length,
      hadir: validAttendanceRecords.filter((r) => r.status.trim().toLowerCase() === 'hadir').length,
      sakit: validAttendanceRecords.filter((r) => r.status.trim().toLowerCase() === 'sakit').length,
      izin: validAttendanceRecords.filter((r) => r.status.trim().toLowerCase() === 'izin').length,
      alpha: validAttendanceRecords.filter((r) => r.status.trim().toLowerCase() === 'alpha').length,
    };

    const attendanceRate = childStats.attendanceRate(validAttendanceRecords);

    const violationSummary = {
      total: validViolations.length,
      totalPoints: validViolations.reduce((sum, v) => sum + (v.points || 0), 0),
      recent: validViolations.slice(-3),
    };

    // Check if AI is available
    if (!isAiEnabled) {
      logger.warn('AI service not available, using fallback analysis');
      return generateFallbackAnalysis(data, averageScore, attendanceRate, violationSummary.total);
    }

    const systemInstruction = `Anda adalah seorang wali kelas SD/MI yang berpengalaman, santun, objektif, dan hangat saat menyampaikan laporan perkembangan siswa kepada orang tua pada momen pengambilan rapor.

PANDUAN GAYA BAHASA & AKURASI:
1. Sapaan & Nada: Gunakan bahasa Indonesia yang sopan, hangat, jelas, dan langsung pada inti agar mudah disampaikan lisan oleh guru ke wali murid. Gunakan sapaan "Bapak/Ibu" dan "Ananda ${displayName}". DILARANG menggunakan sapaan gaul/tidak baku seperti "ya Bun!", "lho", "banget", "seru banget", atau panggilan berlebihan.
2. Bersih Tanpa Emoji & Markdown: DILARANG menggunakan emoji dan DILARANG menggunakan simbol markdown (**, *, #) di dalam nilai JSON. Tulis kalimat yang rapi dan siap dibacakan.
3. Wajib Akurat dengan Angka Data: Setiap angka yang Anda sebutkan (rata-rata nilai, nilai per mata pelajaran, persentase kehadiran, jumlah pelanggaran) HARUS 100% sama dengan data yang diberikan. Jangan mengarang angka atau usia jika usia tidak dicantumkan.
4. Spesifik & Sesuai Jenjang: Sebutkan mata pelajaran unggulan dan mata pelajaran di bawah KKM secara spesifik bila ada. Sesuaikan saran pendampingan di rumah dengan jenjang kelas/usia siswa (jangan menyarankan mainan TK seperti origami/lego untuk siswa kelas atas).
5. Konstruktif & Solutif: Mulai dengan apresiasi nyata, sampaikan area yang perlu ditingkatkan secara jujur namun santun, lalu berikan langkah praktis yang bisa dilakukan orang tua di rumah.`;

    const achievementsText =
      data.achievements && data.achievements.length > 0
        ? data.achievements
            .slice(0, 5)
            .map((a) => `${a.title}${a.rank ? ` (${a.rank})` : ''}${a.level ? ` tingkat ${a.level}` : ''}`)
            .join('; ')
        : 'Belum ada catatan prestasi';

    const extracurricularText =
      data.extracurriculars && data.extracurriculars.length > 0
        ? data.extracurriculars
            .slice(0, 5)
            .map((e) => `${e.name}${e.grade ? ` (Predikat ${e.grade})` : ''}`)
            .join('; ')
        : 'Belum ada data ekstrakurikuler';

    const teacherNotesText =
      data.teacherNotes && data.teacherNotes.length > 0
        ? data.teacherNotes
            .slice(0, 3)
            .map((n) => `${n.title}${n.notes ? `: ${n.notes.slice(0, 120)}` : ''}`)
            .join(' | ')
        : 'Tidak ada catatan tambahan';

    const prompt = `Susun laporan perkembangan siswa yang mudah disampaikan kepada wali murid saat pengambilan rapor berdasarkan data berikut:

PROFIL SISWA:
- Nama: ${displayName}
- Kelas: ${data.student.class || 'SD/MI'}${resolvedAge ? `\n- Usia: ${resolvedAge} tahun` : ''}${data.semesterLabel ? `\n- Periode: ${data.semesterLabel}` : ''}
- KKM Sekolah: ${kkm}

AKADEMIK:
- Jumlah penilaian: ${validAcademicRecords.length}
- Rata-rata keseluruhan: ${averageScore}
- Rata-rata per mata pelajaran (urut tertinggi): ${subjectAverages.length > 0 ? subjectAverages.map((s) => `${s.subject} (${s.average})`).join(', ') : 'Belum ada data nilai'}
- Mapel di bawah KKM (${kkm}): ${belowKkm.length > 0 ? belowKkm.map((s) => `${s.subject} (${s.average})`).join(', ') : 'Tidak ada (semua tuntas)'}

KEHADIRAN:
- Persentase hadir: ${attendanceRate}% (${attendanceSummary.hadir}/${attendanceSummary.total} hari)
- Rincian: Hadir ${attendanceSummary.hadir}, Sakit ${attendanceSummary.sakit}, Izin ${attendanceSummary.izin}, Alpha ${attendanceSummary.alpha}

KEDISIPLINAN & PERILAKU:
- Pelanggaran: ${violationSummary.total} catatan (${violationSummary.totalPoints} poin)${violationSummary.recent.length > 0 ? `\n- Catatan terakhir: ${violationSummary.recent.map((v) => `${v.description} (${v.points} poin)`).join('; ')}` : ''}

KEAKTIFAN, PRESTASI & EKSTRAKURIKULER:
- Partisipasi kuis/keaktifan kelas: ${validQuizPoints.length} aktivitas (${validQuizPoints.reduce((s, q) => s + (q.points || 0), 0)} poin)
- Prestasi: ${achievementsText}
- Ekstrakurikuler: ${extracurricularText}
- Catatan guru: ${teacherNotesText}

Berikan hasil dalam format JSON valid dengan struktur persis berikut:
{"summary":{"name":"${displayName}","class":"${data.student.class || 'SD/MI'}","overallAssessment":""},"cognitive":{"strengths":[],"areasForDevelopment":[],"learningStyle":"","criticalThinking":"","academicComparison":""},"affective":{"positiveCharacters":[],"socialSkills":"","characterDevelopmentAreas":[],"emotionalIntelligence":"","discipline":""},"psychomotor":{"motorSkills":"","outstandingSkills":[],"areasNeedingStimulation":[],"coordination":""},"recommendations":{"homeSupport":[],"neededStimulation":{"cognitive":[],"affective":[],"psychomotor":[]},"developmentPlan":{"threeMonths":[],"sixMonths":[]},"warningsSigns":[]}}`;

    // Call AI via OpenRouter
    const rawAnalysis = await generateGeminiJson<ComprehensiveChildAnalysis>(
      prompt,
      systemInstruction,
      'child-analysis',
      options
    );

    const sanitized = sanitizeAnalysisData(rawAnalysis);
    return {
      ...sanitized,
      summary: {
        ...sanitized.summary,
        name: displayName,
        age: resolvedAge,
        class: data.student.class || sanitized.summary?.class || 'SD/MI',
      },
      generatedBy: 'AI',
      dataFingerprint: fingerprint,
    };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Error generating child development analysis', undefined, error);
    logger.error('Error details:', errorMessage);

    const averageScore = childStats.averageScore(validAcademicRecords);
    const attendanceRate = childStats.attendanceRate(validAttendanceRecords);

    return sanitizeAnalysisData(
      generateFallbackAnalysis(data, averageScore, attendanceRate, validViolations.length)
    );
  }
}

export async function generateQuickInsights(
  data: ChildDevelopmentData
): Promise<{
  strengthSummary: string;
  concernSummary: string;
  quickTips: string[];
}> {
  try {
    const validAcademicRecords = (data.academicRecords || []).filter(r => r && typeof r.score === 'number');
    const validAttendanceRecords = (data.attendanceRecords || []).filter(r => r && r.status);
    const validViolations = (data.violations || []).filter(v => v && v.description);

    const averageScore = childStats.averageScore(validAcademicRecords);

    const _attendanceRate = validAttendanceRecords.length > 0
      ? Math.round((validAttendanceRecords.filter(r => r.status.trim().toLowerCase() === 'hadir').length / validAttendanceRecords.length) * 100)
      : 100;

    return {
      strengthSummary: averageScore >= 75 ? 'Siswa menunjukkan prestasi akademik yang baik' : 'Siswa menunjukkan usaha dalam belajar',
      concernSummary: validViolations.length > 3 ? 'Perlu perhatian pada aspek kedisiplinan' : 'Tidak ada concern khusus',
      quickTips: [
        'Pertahankan komunikasi terbuka dengan anak setiap hari',
        'Dukung kegiatan belajar di rumah dengan jadwal teratur',
        'Apresiasi setiap usaha dan kemajuan yang dicapai'
      ]
    };
  } catch (error) {
    logger.error('Error generating quick insights', undefined, error);
    return {
      strengthSummary: 'Siswa menunjukkan potensi yang baik',
      concernSummary: 'Tidak ada concern khusus',
      quickTips: [
        'Pertahankan komunikasi terbuka dengan anak',
        'Dukung kegiatan belajar di rumah',
        'Apresiasi setiap kemajuan yang dicapai'
      ]
    };
  }
}

export async function getLatestAnalysisFromDb(
  studentId: string
): Promise<ComprehensiveChildAnalysis | null> {
  try {
    const { data, error } = await supabase
      .from('student_development_analyses')
      .select('analysis_data, generated_by')
      .eq('student_id', studentId)
      .is('deleted_at', null)
      .or('analysis_data->>isComparative.is.null,analysis_data->>isComparative.neq.true')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    // Comparative analyses share this table with a different JSON shape; never
    // return one as a single analysis.
    if ((data.analysis_data as Record<string, unknown> | null)?.isComparative === true) return null;

    const analysis = sanitizeAnalysisData(data.analysis_data as unknown as ComprehensiveChildAnalysis);
    return {
      ...analysis,
      generatedBy: data.generated_by as 'AI' | 'Offline Fallback'
    };
  } catch (error) {
    logger.error('Gagal mengambil analisis dari database', undefined, error);
    throw error;
  }
}

export async function saveAnalysisToDb(
  studentId: string,
  analysis: ComprehensiveChildAnalysis,
  generatedBy: 'AI' | 'Offline Fallback',
  academicYearId?: string | null,
  semesterId?: string | null
): Promise<void> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Pengguna tidak terautentikasi');

    const analysisWithSource = {
      ...analysis,
      generatedBy,
    };

    // Scope lookup by (student_id, user_id, semester_id) and skip comparative rows
    // so saving Semester 2 never overwrites Semester 1 or comparative records.
    let lookupQuery = supabase
      .from('student_development_analyses')
      .select('id')
      .eq('student_id', studentId)
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .or('analysis_data->>isComparative.is.null,analysis_data->>isComparative.neq.true');

    lookupQuery = semesterId
      ? lookupQuery.eq('semester_id', semesterId)
      : lookupQuery.is('semester_id', null);

    const { data: existing, error: lookupError } = await lookupQuery.limit(1).maybeSingle();
    if (lookupError) throw lookupError;

    if (existing?.id) {
      const { error } = await supabase
        .from('student_development_analyses')
        .update({
          analysis_data: analysisWithSource as unknown as NonNullable<Json>,
          generated_by: generatedBy,
          academic_year_id: academicYearId || null,
          semester_id: semesterId || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id)
        .is('deleted_at', null);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('student_development_analyses')
        .insert({
          student_id: studentId,
          user_id: user.id,
          academic_year_id: academicYearId || null,
          semester_id: semesterId || null,
          analysis_data: analysisWithSource as unknown as NonNullable<Json>,
          generated_by: generatedBy,
        });
      if (error) throw error;
    }
  } catch (error) {
    logger.error('Gagal menyimpan analisis ke database', undefined, error);
    throw error;
  }
}

// === COMPARATIVE DEVELOPMENT ANALYSIS TYPES & FUNCTIONS ===

export interface ComparativeChildAnalysis {
  summary: {
    name: string;
    class: string;
    overallComparison: string;
  };
  cognitive: {
    semester1Strengths: string[];
    semester2Strengths: string[];
    comparisonNarrative: string;
  };
  affective: {
    semester1PositiveCharacters: string[];
    semester2PositiveCharacters: string[];
    comparisonNarrative: string;
  };
  psychomotor: {
    semester1Skills: string[];
    semester2Skills: string[];
    comparisonNarrative: string;
  };
  recommendations: {
    homeSupport: string[];
    stimulation: {
      cognitive: string[];
      affective: string[];
      psychomotor: string[];
    };
  };
  generatedBy?: 'AI' | 'Offline Fallback';
  isComparative: boolean;
}

export async function getAnalysisForSemesterFromDb(
  studentId: string,
  semesterId: string
): Promise<ComprehensiveChildAnalysis | null> {
  try {
    const { data, error } = await supabase
      .from('student_development_analyses')
      .select('analysis_data, generated_by')
      .eq('student_id', studentId)
      .eq('semester_id', semesterId)
      .is('deleted_at', null)
      .or('analysis_data->>isComparative.is.null,analysis_data->>isComparative.neq.true')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    if ((data.analysis_data as Record<string, unknown> | null)?.isComparative === true) return null;

    const analysis = sanitizeAnalysisData(data.analysis_data as unknown as ComprehensiveChildAnalysis);
    return {
      ...analysis,
      generatedBy: data.generated_by as 'AI' | 'Offline Fallback',
    };
  } catch (error) {
    logger.error('Gagal mengambil analisis semester dari database', undefined, error);
    throw error;
  }
}

export async function getComparativeAnalysisFromDb(
  studentId: string,
  academicYearId: string
): Promise<ComparativeChildAnalysis | null> {
  try {
    const { data, error } = await supabase
      .from('student_development_analyses')
      .select('analysis_data, generated_by')
      .eq('student_id', studentId)
      .eq('academic_year_id', academicYearId)
      .eq('analysis_data->>isComparative', 'true')
      .is('semester_id', null)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    if ((data.analysis_data as Record<string, unknown> | null)?.isComparative !== true) return null;

    const analysis = sanitizeAnalysisData(data.analysis_data as unknown as ComparativeChildAnalysis);
    return {
      ...analysis,
      generatedBy: data.generated_by as 'AI' | 'Offline Fallback',
    };
  } catch (error) {
    logger.error('Gagal mengambil analisis komparatif dari database', undefined, error);
    throw error;
  }
}

export async function saveComparativeAnalysisToDb(
  studentId: string,
  academicYearId: string,
  analysis: ComparativeChildAnalysis,
  generatedBy: 'AI' | 'Offline Fallback'
): Promise<void> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Pengguna tidak terautentikasi');

    const analysisWithSource = {
      ...analysis,
      generatedBy,
      isComparative: true,
    };

    const { data: existing, error: lookupError } = await supabase
      .from('student_development_analyses')
      .select('id')
      .eq('student_id', studentId)
      .eq('academic_year_id', academicYearId)
      .eq('analysis_data->>isComparative', 'true')
      .is('semester_id', null)
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();
    if (lookupError) throw lookupError;

    if (existing?.id) {
      const { error } = await supabase
        .from('student_development_analyses')
        .update({
          analysis_data: analysisWithSource as unknown as NonNullable<Json>,
          generated_by: generatedBy,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id)
        .is('deleted_at', null);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('student_development_analyses')
        .insert({
          student_id: studentId,
          user_id: user.id,
          academic_year_id: academicYearId,
          semester_id: null,
          analysis_data: analysisWithSource as unknown as NonNullable<Json>,
          generated_by: generatedBy,
        });
      if (error) throw error;
    }
  } catch (error) {
    logger.error('Gagal menyimpan analisis komparatif ke database', undefined, error);
    throw error;
  }
}

export function generateComparativeFallbackAnalysis(
  data1: ChildDevelopmentData,
  _data2: ChildDevelopmentData,
  avgScore1: number,
  avgScore2: number,
  attRate1: number,
  attRate2: number,
  violations1: number,
  violations2: number
): ComparativeChildAnalysis {
  const name = childStats.formatStudentDisplayName(data1.student.name) || data1.student.name;
  const studentClass = data1.student.class || 'SD/MI';
  const progressDelta = avgScore2 - avgScore1;
  const progressText =
    progressDelta > 0
      ? `mengalami peningkatan sebesar ${progressDelta} poin`
      : progressDelta === 0
      ? 'menjaga capaian belajar dengan stabil'
      : `mengalami penyesuaian sebesar ${Math.abs(progressDelta)} poin seiring meningkatnya tingkat kesulitan materi`;

  const attendanceText =
    attRate2 >= attRate1
      ? `kehadiran tetap terjaga baik di angka ${attRate2}% (Semester 1: ${attRate1}%)`
      : `tingkat kehadiran tercatat ${attRate2}% (Semester 1: ${attRate1}%)`;

  return {
    summary: {
      name,
      class: studentClass,
      overallComparison: `Perkembangan belajar Ananda ${name} dari Semester 1 ke Semester 2 secara akademik ${progressText}, dari rata-rata ${avgScore1} pada Semester 1 menjadi ${avgScore2} pada Semester 2. Dari sisi kedisiplinan, ${attendanceText}. Terima kasih kepada Bapak/Ibu atas dukungan dan pendampingan selama satu tahun ajaran ini.`,
    },
    cognitive: {
      semester1Strengths: [
        `Rata-rata capaian akademik Semester 1 tercatat ${avgScore1}.`,
        'Menunjukkan fondasi pemahaman materi dasar dan ketertiban menyelesaikan tugas.',
      ],
      semester2Strengths: [
        `Rata-rata capaian akademik Semester 2 tercatat ${avgScore2}.`,
        'Semakin terbiasa mengikuti evaluasi dengan cakupan materi yang lebih luas.',
      ],
      comparisonNarrative: `Secara akademik, Ananda ${name} bergerak dari rata-rata ${avgScore1} di Semester 1 ke ${avgScore2} di Semester 2. Pendampingan yang konsisten di rumah dan sekolah akan membantu mempertahankan tren positif di jenjang berikutnya.`,
    },
    affective: {
      semester1PositiveCharacters: [
        `Kehadiran Semester 1 mencapai ${attRate1}%.`,
        violations1 === 0
          ? 'Tertib mengikuti peraturan sekolah tanpa catatan pelanggaran.'
          : `Tercatat ${violations1} catatan pembinaan kedisiplinan yang menjadi bahan pendampingan.`,
      ],
      semester2PositiveCharacters: [
        `Kehadiran Semester 2 mencapai ${attRate2}%.`,
        violations2 === 0
          ? 'Menjaga kedisiplinan dengan baik tanpa catatan pelanggaran.'
          : `Tercatat ${violations2} catatan pembinaan yang perlu terus didampingi bersama.`,
      ],
      comparisonNarrative: `Perkembangan sikap dan kedisiplinan Ananda ${name} menunjukkan kematangan interaksi bersama teman dan guru. Kerja sama antara Bapak/Ibu dan sekolah sangat membantu menjaga kebiasaan baik ini.`,
    },
    psychomotor: {
      semester1Skills: [
        'Terlibat dalam kegiatan praktik dan aktivitas kelas pada Semester 1.',
        'Mampu menyelesaikan penugasan keterampilan sesuai arahan guru.',
      ],
      semester2Skills: [
        'Menunjukkan peningkatan kepercayaan diri dalam kegiatan praktik di Semester 2.',
        'Koordinasi dan kemandirian dalam menyelesaikan tugas semakin terarah.',
      ],
      comparisonNarrative:
        'Aspek keterampilan dan partisipasi Ananda berkembang selaras dengan kematangan belajar sepanjang dua semester.',
    },
    recommendations: {
      homeSupport: [
        'Luangkan waktu singkat setiap hari untuk menanyakan kegiatan belajar Ananda di sekolah dan mengecek jadwal tugas.',
        'Apresiasi usaha dan kedisiplinan Ananda secara spesifik untuk menjaga motivasi belajar di tahun ajaran berikutnya.',
        'Pertahankan rutinitas belajar, membaca, dan waktu istirahat yang teratur di rumah.',
      ],
      stimulation: {
        cognitive: [
          'Biasakan latihan soal pemecahan masalah secara bertahap dan diskusi singkat tentang bacaan sehari-hari.',
          'Review mata pelajaran yang masih perlu penguatan sebelum memasuki tahun ajaran baru.',
        ],
        affective: [
          'Berikan tanggung jawab harian sesuai usia di rumah untuk melatih kemandirian dan kepedulian.',
          'Biasakan berdialog tenang saat menghadapi kesulitan agar Ananda terlatih mengelola emosi.',
        ],
        psychomotor: [
          'Dukung aktivitas olahraga teratur atau kegiatan ekstrakurikuler yang sesuai minat Ananda.',
          'Fasilitasi kegiatan kreatif atau praktik mandiri yang melatih ketelitian dan koordinasi.',
        ],
      },
    },
    generatedBy: 'Offline Fallback',
    isComparative: true,
  };
}

export async function generateComparativeChildAnalysis(
  data1: ChildDevelopmentData,
  data2: ChildDevelopmentData,
  options?: { bypassCache?: boolean }
): Promise<ComparativeChildAnalysis> {
  const validAcademicRecords1 = (data1?.academicRecords || []).filter(
    (r) => r && typeof r.score === 'number'
  );
  const validAcademicRecords2 = (data2?.academicRecords || []).filter(
    (r) => r && typeof r.score === 'number'
  );
  const avgScore1 = childStats.averageScore(validAcademicRecords1);
  const avgScore2 = childStats.averageScore(validAcademicRecords2);
  const attend1 = (data1?.attendanceRecords || []).filter((r) => r && r.status);
  const attend2 = (data2?.attendanceRecords || []).filter((r) => r && r.status);
  const attRate1 = childStats.attendanceRate(attend1);
  const attRate2 = childStats.attendanceRate(attend2);
  const violationsCount1 = (data1?.violations || []).length;
  const violationsCount2 = (data2?.violations || []).length;

  try {
    if (!data1 || !data1.student?.name || !data2) {
      throw new Error('Data siswa untuk perbandingan tidak lengkap');
    }

    const displayName = childStats.formatStudentDisplayName(data1.student.name) || data1.student.name;
    const resolvedAge =
      data1.student.age ?? childStats.calculateStudentAge(data1.student.birthDate) ?? undefined;

    const attSummary1 = {
      total: attend1.length,
      hadir: attend1.filter((r) => r.status.trim().toLowerCase() === 'hadir').length,
      sakit: attend1.filter((r) => r.status.trim().toLowerCase() === 'sakit').length,
      izin: attend1.filter((r) => r.status.trim().toLowerCase() === 'izin').length,
      alpha: attend1.filter((r) => r.status.trim().toLowerCase() === 'alpha').length,
    };
    const attSummary2 = {
      total: attend2.length,
      hadir: attend2.filter((r) => r.status.trim().toLowerCase() === 'hadir').length,
      sakit: attend2.filter((r) => r.status.trim().toLowerCase() === 'sakit').length,
      izin: attend2.filter((r) => r.status.trim().toLowerCase() === 'izin').length,
      alpha: attend2.filter((r) => r.status.trim().toLowerCase() === 'alpha').length,
    };

    if (!isAiEnabled) {
      logger.warn('AI service not available, using comparative fallback analysis');
      return sanitizeAnalysisData(
        generateComparativeFallbackAnalysis(
          data1,
          data2,
          avgScore1,
          avgScore2,
          attRate1,
          attRate2,
          violationsCount1,
          violationsCount2
        )
      );
    }

    const systemInstruction = `Anda adalah seorang wali kelas SD/MI yang santun, objektif, dan hangat saat menyampaikan perbandingan perkembangan siswa Semester 1 dan Semester 2 kepada wali murid saat kenaikan kelas/pengambilan rapor.

PANDUAN GAYA BAHASA & AKURASI:
1. Gunakan sapaan "Bapak/Ibu" dan "Ananda ${displayName}". Hindari bahasa gaul ("ya Bun!", "lho", "banget").
2. DILARANG menggunakan emoji dan simbol markdown (**, *, #) di dalam nilai JSON.
3. Angka nilai, kehadiran, dan pelanggaran HARUS persis sesuai data Semester 1 dan Semester 2 yang diberikan.
4. Sampaikan perbandingan secara jujur, konstruktif, dan mudah dibacakan langsung ke orang tua.`;

    const subjAvg1 = childStats.computeSubjectAverages(validAcademicRecords1);
    const subjAvg2 = childStats.computeSubjectAverages(validAcademicRecords2);

    const prompt = `Susun analisis perbandingan perkembangan siswa antara Semester 1 (Ganjil) dan Semester 2 (Genap):

SISWA: ${displayName}${resolvedAge ? `, Usia: ${resolvedAge} tahun` : ''}, Kelas: ${data1.student.class || 'SD/MI'}

DATA SEMESTER 1 (GANJIL):
- Rata-rata Nilai Akademik: ${avgScore1}
- Rata-rata per Mapel: ${subjAvg1.length > 0 ? subjAvg1.map((s) => `${s.subject} (${s.average})`).join(', ') : 'Belum ada data'}
- Kehadiran: ${attRate1}% (${attSummary1.hadir}/${attSummary1.total} hari; S:${attSummary1.sakit}, I:${attSummary1.izin}, A:${attSummary1.alpha})
- Pelanggaran: ${violationsCount1} catatan
- Kuis/Partisipasi: ${(data1.quizPoints || []).length} aktivitas

DATA SEMESTER 2 (GENAP):
- Rata-rata Nilai Akademik: ${avgScore2}
- Rata-rata per Mapel: ${subjAvg2.length > 0 ? subjAvg2.map((s) => `${s.subject} (${s.average})`).join(', ') : 'Belum ada data'}
- Kehadiran: ${attRate2}% (${attSummary2.hadir}/${attSummary2.total} hari; S:${attSummary2.sakit}, I:${attSummary2.izin}, A:${attSummary2.alpha})
- Pelanggaran: ${violationsCount2} catatan
- Kuis/Partisipasi: ${(data2.quizPoints || []).length} aktivitas

Hasilkan respons dalam format JSON dengan struktur persis seperti ini:
{
  "summary": {
    "name": "${displayName}",
    "class": "${data1.student.class || 'SD/MI'}",
    "overallComparison": ""
  },
  "cognitive": {
    "semester1Strengths": [],
    "semester2Strengths": [],
    "comparisonNarrative": ""
  },
  "affective": {
    "semester1PositiveCharacters": [],
    "semester2PositiveCharacters": [],
    "comparisonNarrative": ""
  },
  "psychomotor": {
    "semester1Skills": [],
    "semester2Skills": [],
    "comparisonNarrative": ""
  },
  "recommendations": {
    "homeSupport": [],
    "stimulation": {
      "cognitive": [],
      "affective": [],
      "psychomotor": []
    }
  }
}`;

    const rawAnalysis = await generateGeminiJson<ComparativeChildAnalysis>(
      prompt,
      systemInstruction,
      'child-analysis',
      options
    );
    const analysis = sanitizeAnalysisData(rawAnalysis);
    return {
      ...analysis,
      summary: {
        ...analysis.summary,
        name: displayName,
        class: data1.student.class || analysis.summary?.class || 'SD/MI',
      },
      generatedBy: 'AI',
      isComparative: true,
    };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Error generating comparative child development analysis', undefined, error);
    logger.error('Error details:', errorMessage);

    return sanitizeAnalysisData(
      generateComparativeFallbackAnalysis(
        data1,
        data2,
        avgScore1,
        avgScore2,
        attRate1,
        attRate2,
        violationsCount1,
        violationsCount2
      )
    );
  }
}

