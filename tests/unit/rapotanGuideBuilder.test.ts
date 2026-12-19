import { describe, it, expect } from 'vitest';
import {
  buildRapotanGuideCards,
  buildRapotanPrintHtml,
  buildRapotanWhatsAppText,
  formatIndonesianShortDate,
} from '../../src/components/pages/bintang/utils/rapotanGuideBuilder';

describe('rapotanGuideBuilder', () => {
  it('formats ISO dates into concise Indonesian short dates', () => {
    expect(formatIndonesianShortDate('2026-12-09')).toBe('9 Des 2026');
    expect(formatIndonesianShortDate('2026-08-17')).toBe('17 Agt 2026');
  });

  it('classifies students into khusus, pembiasaan, and apresiasi priorities with accurate summaries', () => {
    const cards = buildRapotanGuideCards({
      students: [
        { id: 's-1', name: 'MUHAMMAD FAIZ RAMADHAN', gender: 'L', nisn: '0123456789' },
        { id: 's-2', name: 'AISYAH PUTRI', gender: 'P', nisn: null },
        { id: 's-3', name: 'BUDI SANTOSO', gender: 'L', nisn: '0987654321' },
      ],
      evaluations: [
        {
          student_id: 's-1',
          month: '2026-11',
          adab_score: 'C',
          kedisiplinan_score: 'B',
          kerapian_score: 'A',
          is_published: true,
        },
        {
          student_id: 's-2',
          month: '2026-10',
          adab_score: 'A',
          kedisiplinan_score: 'A',
          kerapian_score: 'A',
          is_published: true,
        },
        {
          student_id: 's-2',
          month: '2026-11',
          adab_score: 'A',
          kedisiplinan_score: 'A',
          kerapian_score: 'A',
          is_published: true,
        },
        {
          student_id: 's-3',
          month: '2026-11',
          adab_score: 'A',
          kedisiplinan_score: 'B',
          kerapian_score: 'A',
          is_published: false,
        },
      ],
      attendance: [
        { student_id: 's-1', status: 'Hadir' },
        { student_id: 's-1', status: 'Alpha' },
        { student_id: 's-2', status: 'Hadir' },
        { student_id: 's-2', status: 'Hadir' },
        { student_id: 's-3', status: 'Hadir' },
        { student_id: 's-3', status: 'Sakit' },
      ],
      violations: [
        {
          student_id: 's-1',
          date: '2026-11-10',
          description: 'Tidak memakai ikat pinggang',
          severity: 'ringan',
          points: 5,
        },
        {
          student_id: 's-1',
          date: '2026-11-14',
          description: 'Berkelahi ringan di kelas',
          severity: 'sedang',
          points: 15,
          context_notes: 'Sudah dimediasi wali kelas',
        },
      ],
    });

    // Sorted alphabetically by student name (Aisyah -> Budi -> Muhammad)
    expect(cards.map((c) => c.id)).toEqual(['s-2', 's-3', 's-1']);

    const aisyah = cards[0];
    expect(aisyah.priority).toBe('apresiasi');
    expect(aisyah.attendance.pct).toBe(100);
    expect(aisyah.violations).toHaveLength(0);

    const budi = cards[1];
    expect(budi.priority).toBe('pembiasaan');

    const faiz = cards[2];
    expect(faiz.callName).toBe('Faiz');
    expect(faiz.priority).toBe('khusus');
    expect(faiz.violationSummary.count).toBe(2);
    expect(faiz.violationSummary.totalPoints).toBe(20);
    // Chronological descending order
    expect(faiz.violations[0].date).toBe('2026-11-14');
  });

  it('respects showPoints toggle in WhatsApp export and escapes HTML in print output', () => {
    const [card] = buildRapotanGuideCards({
      students: [{ id: 's-xss', name: 'Ananda <script>alert(1)</script>', gender: 'L' }],
      evaluations: [],
      attendance: [{ student_id: 's-xss', status: 'Hadir' }],
      violations: [
        {
          student_id: 's-xss',
          date: '2026-11-01',
          description: 'Terlambat <b>apel</b>',
          severity: 'ringan',
          points: 5,
        },
      ],
    });

    const waHidden = buildRapotanWhatsAppText(card, 'Kelas 3A', 'Ganjil 2026/2027', false, 'Siap pantau di rumah');
    expect(waHidden).not.toContain('5 poin');
    expect(waHidden).toContain('Catatan Diskusi Wali Murid: Siap pantau di rumah');

    const waShown = buildRapotanWhatsAppText(card, 'Kelas 3A', 'Ganjil 2026/2027', true);
    expect(waShown).toContain('5 poin');

    const html = buildRapotanPrintHtml(
      [card],
      {
        schoolName: 'MI Al Irsyad Kota Madiun',
        className: 'Kelas 3A',
        semesterLabel: 'Ganjil 2026/2027',
        teacherName: 'Pak Guru',
      },
      false,
      { 's-xss': '<img src=x onerror=alert(1)>' }
    );
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;img src=x');
  });

  it('includes full academic breakdown, draft BINTANG labels, parent greeting, and social highlights', () => {
    const [card] = buildRapotanGuideCards({
      students: [
        {
          id: 's-full',
          name: 'ZAHRA AMALIA',
          gender: 'P',
          nisn: '0111222333',
          parent_name: 'Ibu Siti',
          parent_phone: '081234567890',
        },
      ],
      evaluations: [
        {
          student_id: 's-full',
          month: '2026-12',
          adab_score: 'A',
          kedisiplinan_score: 'A',
          kerapian_score: 'A',
          adab_notes: 'Sangat sopan',
          catatan_wali: 'Pertahankan semangat belajar',
          is_published: false,
        },
      ],
      observations: [
        {
          student_id: 's-full',
          date: '2026-12-05',
          aspect: 'Adab',
          observation: 'Membantu teman yang kesulitan',
          is_positive: true,
        },
      ],
      attendance: [
        { student_id: 's-full', status: 'Hadir' },
        { student_id: 's-full', status: 'Hadir' },
      ],
      violations: [],
      academicRecords: [
        {
          student_id: 's-full',
          subject: 'Matematika',
          score: 70,
          assessment_name: 'PH 1',
          created_at: '2026-09-01T08:00:00Z',
        },
        {
          student_id: 's-full',
          subject: 'Matematika',
          score: 68,
          assessment_name: 'SAS',
          created_at: '2026-12-01T08:00:00Z',
        },
        {
          student_id: 's-full',
          subject: 'Bahasa Indonesia',
          score: 90,
          assessment_name: 'PH 1',
          created_at: '2026-09-02T08:00:00Z',
        },
      ],
      quizPoints: [
        {
          student_id: 's-full',
          quiz_name: 'Diskusi Kelompok',
          points: 5,
        },
      ],
      achievements: [
        {
          student_id: 's-full',
          title: 'Lomba Tahfidz',
          rank: 'Juara 2',
          level: 'Kecamatan',
          date: '2026-11-20',
        },
      ],
      extracurriculars: [
        {
          student_id: 's-full',
          name: 'Pramuka',
          grade: 'A',
          score: 92,
        },
      ],
      kkm: 75,
    });

    expect(card.academic.hasData).toBe(true);
    // Canonical average across 3 records: round((70 + 68 + 90) / 3) = 76
    expect(card.academic.overallAverage).toBe(76);
    expect(card.academic.subjects.map((s) => s.subject)).toEqual(['Bahasa Indonesia', 'Matematika']);
    expect(card.academic.belowKkmSubjects).toEqual([{ subject: 'Matematika', average: 69 }]);
    expect(card.academic.topSubjects[0]).toEqual({ subject: 'Bahasa Indonesia', average: 90 });
    expect(card.priority).toBe('pembiasaan');
    expect(card.bintangLatest.isPublished).toBe(false);
    expect(card.bintangLatest.catatanWali).toBe('Pertahankan semangat belajar');
    expect(card.skripBicara).toContain("Assalamu'alaikum Ibu Siti.");
    expect(card.skripBicara).not.toContain('Bapak/Ibu Ibu');
    expect(card.skripBicara).toContain('masih draft');
    expect(card.skripBicara).toContain('Matematika (69)');
    expect(card.positiveObservations).toHaveLength(1);
    expect(card.quizSummary).toEqual({ count: 1, totalPoints: 5 });

    const wa = buildRapotanWhatsAppText(card, 'Kelas 3A', 'Ganjil 2026/2027', false);
    expect(wa).toContain('Bahasa Indonesia: *90*');
    expect(wa).toContain('Matematika: *69*');
    expect(wa).toContain('(Draft)');
    expect(wa).toContain('Lomba Tahfidz (Juara 2)');
    expect(wa).toContain('Pramuka (A)');

    const html = buildRapotanPrintHtml(
      [card],
      {
        schoolName: 'MI Al Irsyad Kota Madiun',
        className: 'Kelas 3A',
        semesterLabel: 'Ganjil 2026/2027',
        teacherName: 'Pak Bagas',
      },
      false
    );
    expect(html).toContain('NILAI AKADEMIK LENGKAP');
    expect(html).toContain('PH 1: 70');
    expect(html).toContain('SAS: 68');
    expect(html).toContain('Perlu Penguatan');
    expect(html).toContain('(Draft)');
    expect(html).toContain('Lomba Tahfidz');
    expect(html).toContain('Pertahankan semangat belajar');
  });

  it('escapes HTML inside academic subjects, assessment names, and notes', () => {
    const [card] = buildRapotanGuideCards({
      students: [{ id: 's-esc', name: 'Raka Pratama', gender: 'L' }],
      evaluations: [
        {
          student_id: 's-esc',
          month: '2026-12',
          adab_score: 'A',
          kedisiplinan_score: 'A',
          kerapian_score: 'A',
          catatan_wali: '<script>evil()</script>',
          is_published: true,
        },
      ],
      attendance: [],
      violations: [],
      academicRecords: [
        {
          student_id: 's-esc',
          subject: '<b>IPA</b>',
          score: 88,
          assessment_name: '<svg onload=alert(1)>',
        },
      ],
      observations: [
        {
          student_id: 's-esc',
          date: '2026-12-01',
          aspect: 'Adab',
          observation: '<img src=x onerror=alert(2)>',
          is_positive: true,
        },
      ],
    });

    const html = buildRapotanPrintHtml(
      [card],
      {
        schoolName: 'MI Al Irsyad',
        className: 'Kelas 3A',
        semesterLabel: 'Ganjil',
        teacherName: 'Guru',
      },
      false
    );
    expect(html).not.toContain('<b>IPA</b>');
    expect(html).not.toContain('<svg onload=');
    expect(html).not.toContain('<script>evil()');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;b&gt;IPA&lt;/b&gt;');
    expect(html).toContain('&lt;svg onload=alert(1)&gt;');
  });
});
