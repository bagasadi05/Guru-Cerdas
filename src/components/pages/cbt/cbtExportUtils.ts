/**
 * Utility helpers for Teacher CBT Dashboard:
 * - Export Exam Results to Excel (.xlsx) via `exceljs` (already installed in Guru-Cerdas)
 * - Print A4 Participant Login Cards (Nama, Kelas, NIS, Kode Akses, Token Ujian)
 *
 * Place at: src/components/pages/cbt/cbtExportUtils.ts
 */

import type { CbtResultRow, CbtStudentCardRow } from '@/services/cbtService';

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function exportCbtResultsToExcel(
  examTitle: string,
  subject: string,
  rows: CbtResultRow[]
): Promise<void> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Hasil CBT');

  ws.columns = [
    { header: 'No', key: 'no', width: 6 },
    { header: 'NIS', key: 'nis', width: 16 },
    { header: 'Nama Siswa', key: 'name', width: 32 },
    { header: 'Kelas', key: 'className', width: 14 },
    { header: 'Benar', key: 'correct', width: 10 },
    { header: 'Salah', key: 'wrong', width: 10 },
    { header: 'Kosong', key: 'unanswered', width: 10 },
    { header: 'Skor', key: 'score', width: 12 },
    { header: 'Nilai Akhir', key: 'grade', width: 14 },
    { header: 'Status', key: 'status', width: 16 },
  ];

  ws.getRow(1).font = { bold: true };

  rows.forEach((r, idx) => {
    ws.addRow({
      no: idx + 1,
      nis: r.student_nis,
      name: r.student_name,
      className: r.class_name,
      correct: r.correct_count,
      wrong: r.wrong_count,
      unanswered: r.unanswered_count,
      score: `${r.total_score_obtained}/${r.total_max_score}`,
      grade: r.final_grade,
      status: r.is_passed ? 'TUNTAS' : 'BELUM TUNTAS',
    });
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = `${examTitle}_${subject}`.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60);
  a.href = url;
  a.download = `Hasil_CBT_${safeName}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function printParticipantLoginCards(params: {
  examTitle: string;
  subject: string;
  examDate: string;
  examToken: string;
  examUrl: string;
  students: CbtStudentCardRow[];
}): void {
  const { examTitle, subject, examDate, examToken, examUrl, students } = params;
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    window.alert('Pop-up diblokir browser. Izinkan pop-up untuk mencetak kartu peserta.');
    return;
  }

  const cardsHtml = students
    .map(
      (s) => `
      <div class="card">
        <div class="card-head">
          <div class="title">KARTU PESERTA UJIAN CBT</div>
          <div class="sub">${escapeHtml(examTitle)} • ${escapeHtml(subject)}</div>
        </div>
        <table>
          <tr><td>Nama Siswa</td><td><strong>${escapeHtml(s.name)}</strong></td></tr>
          <tr><td>Kelas / NIS</td><td>${escapeHtml(s.class_name)} / ${escapeHtml(s.nis || '-')}</td></tr>
          <tr><td>Kode Akses</td><td><span class="mono">${escapeHtml(s.access_code || 'BELUM DIATUR')}</span></td></tr>
          <tr><td>Token Ujian</td><td><span class="mono token">${escapeHtml(examToken)}</span></td></tr>
          <tr><td>Tanggal</td><td>${escapeHtml(examDate)}</td></tr>
          <tr><td>Link Ujian</td><td class="url">${escapeHtml(examUrl)}</td></tr>
        </table>
      </div>`
    )
    .join('');

  win.document.write(`<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8" />
<title>Kartu Peserta — ${escapeHtml(examTitle)}</title>
<style>
  @page { size: A4; margin: 10mm; }
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
  .card { border: 1.5px solid #334155; border-radius: 8px; padding: 10px 12px; break-inside: avoid; }
  .card-head { border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; margin-bottom: 6px; }
  .title { font-size: 12px; font-weight: 800; letter-spacing: 0.04em; color: #0d7e9e; }
  .sub { font-size: 11px; color: #475569; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  td { padding: 2px 4px; vertical-align: top; }
  td:first-child { width: 88px; color: #475569; }
  .mono { font-family: ui-monospace, monospace; font-weight: 700; font-size: 12px; }
  .token { background: #eefbfd; color: #11657f; padding: 1px 6px; border-radius: 4px; border: 1px solid #a5e8f2; }
  .url { font-size: 10px; word-break: break-all; }
</style>
</head>
<body>
  <div class="grid">${cardsHtml}</div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`);
  win.document.close();
}
