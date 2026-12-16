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
});
