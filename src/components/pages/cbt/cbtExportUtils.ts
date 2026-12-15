/**
 * Utility helpers for Teacher CBT Dashboard:
 * - Export Exam Results to Excel (.xlsx) via lazy-loaded `exceljs`
 * - Print Official A4 Participant Login Cards (8 cards/sheet, dual school logos,
 *   auto QR Code to exam URL, cut guides, access code & token highlight box,
 *   proctor signature area, and print preview toolbar)
 *
 * Place at: src/components/pages/cbt/cbtExportUtils.ts
 */

import QRCode from 'qrcode';
import { getExcelJS } from '@/utils/dynamicImports';
import type {
  CbtItemAnalysisRow,
  CbtResultRow,
  CbtStudentCardRow,
} from '@/services/cbtService';

export function safeExcelCell(raw: unknown): string {
  const s = String(raw ?? '');
  const trimmed = s.trimStart();
  if (
    /^[=+\-@\t\r\n]/.test(s) ||
    /^[=+\-@]/.test(trimmed) ||
    /[\r\n]\s*[=+\-@]/.test(s)
  ) {
    return `'${s}`;
  }
  return s;
}

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatIndoDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const months = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  const mIdx = Number(parts[1]) - 1;
  if (mIdx < 0 || mIdx > 11) return isoDate;
  return `${Number(parts[2])} ${months[mIdx]} ${parts[0]}`;
}

function getDefaultAcademicYearLabel(): string {
  const now = new Date();
  const year = now.getFullYear();
  const startYear = now.getMonth() >= 6 ? year : year - 1;
  return `Tahun Pelajaran ${startYear}/${startYear + 1}`;
}

export interface ExportCbtResultsOptions {
  examDate?: string;
  academicYear?: string;
  schoolName?: string;
  kkm?: number;
  itemAnalysis?: CbtItemAnalysisRow[];
}

export async function exportCbtResultsToExcel(
  examTitle: string,
  subject: string,
  rows: CbtResultRow[],
  options: ExportCbtResultsOptions = {}
): Promise<void> {
  const ExcelJSModule = await getExcelJS();
  const ExcelJS =
    (ExcelJSModule as unknown as { default?: typeof ExcelJSModule }).default ?? ExcelJSModule;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Hasil CBT');

  ws.columns = [
    { key: 'no', width: 6 },
    { key: 'nis', width: 16 },
    { key: 'name', width: 32 },
    { key: 'className', width: 14 },
    { key: 'correct', width: 10 },
    { key: 'wrong', width: 10 },
    { key: 'unanswered', width: 10 },
    { key: 'scoreObtained', width: 15 },
    { key: 'maxScore', width: 14 },
    { key: 'scoreRatio', width: 14 },
    { key: 'grade', width: 14 },
    { key: 'status', width: 16 },
  ];

  // Exam metadata header
  const titleRow = ws.addRow([safeExcelCell(`HASIL UJIAN CBT — ${examTitle}`)]);
  titleRow.font = { bold: true, size: 13 };

  const metaParts: string[] = [`Mata Pelajaran: ${subject}`];
  if (options.examDate) metaParts.push(`Tanggal: ${formatIndoDate(options.examDate)}`);
  if (typeof options.kkm === 'number') metaParts.push(`KKM: ${options.kkm}`);
  if (options.schoolName) metaParts.push(options.schoolName);
  if (options.academicYear) metaParts.push(options.academicYear);

  const metaRow = ws.addRow([safeExcelCell(metaParts.join('  |  '))]);
  metaRow.font = { italic: true, size: 10 };

  const passedCount = rows.filter((r) => r.is_passed).length;
  const summaryRow = ws.addRow([
    safeExcelCell(`Total Peserta: ${rows.length}  |  Tuntas: ${passedCount}  |  Belum Tuntas: ${rows.length - passedCount}`),
  ]);
  summaryRow.font = { size: 10 };

  ws.addRow([]);

  const headerRow = ws.addRow([
    'No',
    'NIS',
    'Nama Siswa',
    'Kelas',
    'Benar',
    'Salah',
    'Kosong',
    'Skor Diperoleh',
    'Skor Maksimal',
    'Rasio Skor',
    'Nilai Akhir',
    'Status',
  ]);
  headerRow.font = { bold: true };

  rows.forEach((r, idx) => {
    const addedRow = ws.addRow({
      no: idx + 1,
      nis: safeExcelCell(r.student_nis),
      name: safeExcelCell(r.student_name),
      className: safeExcelCell(r.class_name),
      correct: r.correct_count,
      wrong: r.wrong_count,
      unanswered: r.unanswered_count,
      scoreObtained: r.total_score_obtained,
      maxScore: r.total_max_score,
      scoreRatio: `${r.total_score_obtained}/${r.total_max_score}`,
      grade: r.final_grade,
      status: r.is_passed ? 'TUNTAS' : 'BELUM TUNTAS',
    });

    // Force text format on score ratio cell so Excel never auto-parses "8/10" as a date
    const ratioCell = addedRow.getCell('scoreRatio');
    ratioCell.numFmt = '@';
  });

  if (options.itemAnalysis && options.itemAnalysis.length > 0) {
    const wsAnalysis = wb.addWorksheet('Analisis Butir Soal');
    wsAnalysis.columns = [
      { key: 'order', width: 8 },
      { key: 'type', width: 16 },
      { key: 'question', width: 48 },
      { key: 'participants', width: 16 },
      { key: 'correct', width: 14 },
      { key: 'difficultyP', width: 20 },
      { key: 'difficultyLabel', width: 18 },
      { key: 'discriminationD', width: 18 },
      { key: 'discriminationLabel', width: 22 },
    ];

    const aTitle = wsAnalysis.addRow([
      safeExcelCell(`ANALISIS BUTIR SOAL — ${examTitle}`),
    ]);
    aTitle.font = { bold: true, size: 13 };
    const aMeta = wsAnalysis.addRow([safeExcelCell(`Mata Pelajaran: ${subject}`)]);
    aMeta.font = { italic: true, size: 10 };
    wsAnalysis.addRow([]);

    const aHeader = wsAnalysis.addRow([
      'No',
      'Tipe Soal',
      'Ringkasan Pertanyaan',
      'Jumlah Peserta',
      'Jumlah Benar',
      'Indeks Kesukaran (P)',
      'Kategori Kesukaran',
      'Daya Pembeda (D)',
      'Kategori Daya Pembeda',
    ]);
    aHeader.font = { bold: true };

    for (const item of options.itemAnalysis) {
      const row = wsAnalysis.addRow({
        order: item.order_number,
        type: safeExcelCell(item.question_type),
        question: safeExcelCell(item.question_text),
        participants: item.total_participants,
        correct: item.correct_count,
        difficultyP: Number(item.difficulty_p ?? 0),
        difficultyLabel: safeExcelCell(item.difficulty_label),
        discriminationD: Number(item.discrimination_d ?? 0),
        discriminationLabel: safeExcelCell(item.discrimination_label),
      });
      row.getCell('difficultyP').numFmt = '0.00';
      row.getCell('discriminationD').numFmt = '0.00';
    }
  }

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
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export interface PrintParticipantCardsParams {
  examTitle: string;
  subject: string;
  examDate: string;
  examTime?: string;
  examToken: string;
  examUrl: string;
  schoolName?: string;
  academicYear?: string;
  students: CbtStudentCardRow[];
}

export async function printParticipantLoginCards(
  params: PrintParticipantCardsParams
): Promise<void> {
  const {
    examTitle,
    subject,
    examDate,
    examTime,
    examToken,
    examUrl,
    schoolName = 'MI Al Irsyad Kota Madiun',
    academicYear = getDefaultAcademicYearLabel(),
    students,
  } = params;

  // Open window synchronously before async QR generation so pop-up blockers never block it
  const win = window.open('', '_blank', 'width=980,height=760');
  if (!win) {
    window.alert('Pop-up diblokir browser. Izinkan pop-up untuk mencetak kartu peserta.');
    return;
  }

  let qrDataUrl = '';
  try {
    const qrTargetUrl = examToken ? `${examUrl}${examUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(examToken)}` : examUrl;
    qrDataUrl = await QRCode.toDataURL(qrTargetUrl, {
      width: 140,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
  } catch {
    qrDataUrl = '';
  }

  const origin = window.location.origin;
  const logoLeft = `${origin}/logo_kemenag.png`;
  const logoRight = `${origin}/logo_sekolah.png`;
  const prettyDate = formatIndoDate(examDate);
  const scheduleText = examTime ? `${prettyDate} • ${examTime}` : prettyDate;

  // Chunk into pages of 8 cards (2 columns x 4 rows per A4 sheet)
  const pages: CbtStudentCardRow[][] = [];
  for (let i = 0; i < students.length; i += 8) {
    pages.push(students.slice(i, i + 8));
  }

  const pagesHtml = pages
    .map(
      (group, pageIdx) => `
      <div class="sheet ${pageIdx < pages.length - 1 ? 'page-break' : ''}">
        <div class="grid">
          ${group
            .map(
              (s, idx) => `
              <article class="card">
                <header class="card-kop">
                  <img src="${escapeHtml(logoLeft)}" alt="" class="logo" onerror="this.style.visibility='hidden'" />
                  <div class="kop-center">
                    <div class="kop-title">KARTU PESERTA UJIAN CBT</div>
                    <div class="kop-school">${escapeHtml(schoolName)}</div>
                    <div class="kop-meta">${escapeHtml(academicYear)}</div>
                  </div>
                  <img src="${escapeHtml(logoRight)}" alt="" class="logo" onerror="this.style.visibility='hidden'" />
                </header>

                <div class="exam-strip">
                  <span class="exam-name">${escapeHtml(examTitle)}</span>
                  <span class="exam-subj">${escapeHtml(subject)}</span>
                </div>

                <div class="card-body">
                  <div class="info-col">
                    <div class="student-name">${escapeHtml(s.name)}</div>
                    <div class="info-grid">
                      <div><span class="lbl">Kelas</span><span class="val">${escapeHtml(s.class_name)}</span></div>
                      <div><span class="lbl">NIS</span><span class="val">${escapeHtml(s.nis || '-')}</span></div>
                      <div class="full"><span class="lbl">Jadwal</span><span class="val">${escapeHtml(scheduleText)}</span></div>
                    </div>

                    <div class="cred-box">
                      <div class="cred-item">
                        <span class="cred-lbl">KODE AKSES</span>
                        <span class="cred-code">${escapeHtml(s.access_code || 'BELUM DIATUR')}</span>
                      </div>
                      <div class="cred-divider"></div>
                      <div class="cred-item">
                        <span class="cred-lbl">TOKEN UJIAN</span>
                        <span class="cred-code token">${escapeHtml(examToken)}</span>
                      </div>
                    </div>
                  </div>

                  ${
                    qrDataUrl
                      ? `<div class="qr-col">
                           <img src="${qrDataUrl}" alt="QR Ujian" class="qr-img" />
                           <div class="qr-cap">Scan untuk ujian</div>
                         </div>`
                      : ''
                  }
                </div>

                <footer class="card-foot">
                  <div class="rules">
                    <strong>Tata Tertib:</strong> Wajib layar penuh (fullscreen). Dilarang pindah tab atau membuka aplikasi lain.
                    <div class="url">${escapeHtml(examUrl)}</div>
                  </div>
                  <div class="sign">
                    <div class="sign-lbl">No. ${pageIdx * 8 + idx + 1} • Paraf Pengawas</div>
                    <div class="sign-line"></div>
                  </div>
                </footer>
              </article>`
            )
            .join('')}
        </div>
      </div>`
    )
    .join('');

  win.document.write(`<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8" />
<title>Kartu Peserta CBT — ${escapeHtml(examTitle)}</title>
<style>
  @page { size: A4 portrait; margin: 8mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body {
    font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    background: #e2e8f0;
    color: #0f172a;
    margin: 0;
    padding: 0;
  }
  .toolbar {
    position: sticky;
    top: 0;
    z-index: 20;
    background: #0f172a;
    color: #f8fafc;
    padding: 10px 20px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    box-shadow: 0 2px 10px rgba(15, 23, 42, 0.25);
  }
  .toolbar-meta { font-size: 13px; }
  .toolbar-meta strong { color: #5eead4; }
  .toolbar-btn {
    background: #0d9488;
    color: #ffffff;
    border: none;
    border-radius: 8px;
    padding: 8px 16px;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .toolbar-btn:hover { background: #0f766e; }

  .sheet {
    width: 194mm;
    margin: 14px auto;
    background: #ffffff;
    padding: 4mm;
    border-radius: 6px;
    box-shadow: 0 4px 20px rgba(15, 23, 42, 0.12);
  }
  .page-break { page-break-after: always; }

  .grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 4.5mm;
  }

  .card {
    border: 1px dashed #94a3b8;
    border-radius: 8px;
    overflow: hidden;
    background: #ffffff;
    display: flex;
    flex-direction: column;
    break-inside: avoid;
    min-height: 65mm;
  }

  .card-kop {
    background: linear-gradient(135deg, #134e4a 0%, #0f766e 100%);
    color: #ffffff;
    padding: 6px 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .logo {
    width: 26px;
    height: 26px;
    object-fit: contain;
    background: #ffffff;
    border-radius: 6px;
    padding: 2px;
    flex-shrink: 0;
  }
  .kop-center { text-align: center; flex: 1; min-width: 0; }
  .kop-title { font-size: 9.5px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; }
  .kop-school { font-size: 10.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .kop-meta { font-size: 8px; opacity: 0.88; }

  .exam-strip {
    background: #f0fdfa;
    border-bottom: 1px solid #ccfbf1;
    padding: 4px 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 9px;
  }
  .exam-name { font-weight: 700; color: #115e59; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .exam-subj {
    background: #ccfbf1;
    color: #134e4a;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 8px;
    white-space: nowrap;
  }

  .card-body {
    padding: 7px 8px 6px;
    display: flex;
    gap: 8px;
    flex: 1;
    align-items: stretch;
  }
  .info-col { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; gap: 5px; }
  .student-name {
    font-size: 12px;
    font-weight: 800;
    color: #0f172a;
    line-height: 1.2;
    text-transform: uppercase;
  }
  .info-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2px 8px;
    font-size: 9px;
  }
  .info-grid .full { grid-column: 1 / -1; }
  .lbl { color: #64748b; margin-right: 4px; }
  .val { font-weight: 600; color: #1e293b; }

  .cred-box {
    background: #f8fafc;
    border: 1.2px solid #cbd5e1;
    border-radius: 6px;
    padding: 5px 7px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .cred-item { flex: 1; text-align: center; }
  .cred-divider { width: 1px; height: 24px; background: #cbd5e1; }
  .cred-lbl { display: block; font-size: 7px; font-weight: 700; color: #64748b; letter-spacing: 0.06em; }
  .cred-code {
    display: inline-block;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11.5px;
    font-weight: 800;
    letter-spacing: 0.1em;
    color: #0f172a;
    margin-top: 1px;
  }
  .cred-code.token {
    background: #0f766e;
    color: #ffffff;
    padding: 1px 6px;
    border-radius: 4px;
  }

  .qr-col {
    width: 68px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 4px;
    background: #ffffff;
  }
  .qr-img { width: 58px; height: 58px; display: block; }
  .qr-cap { font-size: 7px; font-weight: 600; color: #475569; margin-top: 2px; text-align: center; }

  .card-foot {
    border-top: 1px solid #e2e8f0;
    background: #f8fafc;
    padding: 4px 8px;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 8px;
  }
  .rules { font-size: 7.2px; color: #475569; line-height: 1.3; flex: 1; }
  .url { font-family: ui-monospace, monospace; font-size: 7px; color: #0f766e; margin-top: 1px; word-break: break-all; }
  .sign { width: 72px; text-align: center; flex-shrink: 0; }
  .sign-lbl { font-size: 7px; color: #64748b; }
  .sign-line { border-bottom: 1px dotted #94a3b8; height: 14px; }

  @media print {
    body { background: #ffffff; }
    .toolbar { display: none !important; }
    .sheet { width: auto; margin: 0; padding: 0; box-shadow: none; border-radius: 0; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-meta">
      Preview Kartu Peserta CBT — <strong>${students.length} siswa</strong> (${pages.length} lembar A4 • 8 kartu/lembar)
    </div>
    <button type="button" class="toolbar-btn" onclick="window.print()">Cetak / Simpan PDF</button>
  </div>
  ${pagesHtml}
</body>
</html>`);
  win.document.close();
}
