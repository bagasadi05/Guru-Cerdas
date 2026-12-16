export type RapotanPriority = 'khusus' | 'pembiasaan' | 'apresiasi';

export interface RapotanStudentInput {
  id: string;
  name: string;
  gender?: string | null;
  nisn?: string | null;
}

export interface RapotanEvaluationInput {
  student_id: string;
  month: string;
  adab_score: string | null;
  kedisiplinan_score: string | null;
  kerapian_score: string | null;
  is_published?: boolean | null;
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

export interface RapotanViolationRecord {
  date: string;
  description: string;
  severity: 'ringan' | 'sedang' | 'berat';
  points: number;
  context: string;
  followUp: string;
}

export interface RapotanStudentCard {
  no: number;
  id: string;
  name: string;
  callName: string;
  gender: string;
  nisn: string;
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
  bintangLatest: {
    month: string;
    adab: string;
    kedisiplinan: string;
    kerapian: string;
    isPublished: boolean;
  };
  bintangTrend: Array<{
    monthLabel: string;
    adab: string;
    kedisiplinan: string;
    kerapian: string;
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

function monthToShortLabel(monthKey: string): string {
  const parts = monthKey.split('-');
  if (parts.length !== 2) return monthKey;
  const idx = Number(parts[1]) - 1;
  return MONTHS_SHORT[idx] || parts[1];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildRapotanGuideCards(params: {
  students: RapotanStudentInput[];
  evaluations: RapotanEvaluationInput[];
  attendance: RapotanAttendanceInput[];
  violations: RapotanViolationInput[];
}): RapotanStudentCard[] {
  const evalsByStudent = new Map<string, RapotanEvaluationInput[]>();
  for (const ev of params.evaluations) {
    const arr = evalsByStudent.get(ev.student_id) || [];
    arr.push(ev);
    evalsByStudent.set(ev.student_id, arr);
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

  const sortedStudents = [...params.students].sort((a, b) => a.name.localeCompare(b.name, 'id'));

  return sortedStudents.map((student, index) => {
    const formattedName = toTitleName(student.name);
    const callName = getCallName(formattedName);

    const studentEvals = [...(evalsByStudent.get(student.id) || [])].sort((a, b) =>
      a.month.localeCompare(b.month)
    );
    const latestEval = studentEvals[studentEvals.length - 1];
    const bintangLatest = {
      month: latestEval?.month || '-',
      adab: latestEval?.adab_score || '-',
      kedisiplinan: latestEval?.kedisiplinan_score || '-',
      kerapian: latestEval?.kerapian_score || '-',
      isPublished: Boolean(latestEval?.is_published),
    };
    const bintangTrend = studentEvals.slice(-6).map((e) => ({
      monthLabel: monthToShortLabel(e.month),
      adab: e.adab_score || '-',
      kedisiplinan: e.kedisiplinan_score || '-',
      kerapian: e.kerapian_score || '-',
    }));

    const att = attByStudent.get(student.id) || { hadir: 0, sakit: 0, izin: 0, alpha: 0 };
    const totalDays = att.hadir + att.sakit + att.izin + att.alpha;
    const pct = totalDays > 0 ? Math.round((att.hadir / totalDays) * 1000) / 10 : 100;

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
    if (hasHeavyOrMedium || studentVios.length >= 11 || att.alpha >= 3 || latestHasLowGrade) {
      priority = 'khusus';
      priorityLabel = 'Perlu Obrolan Khusus';
    } else if (
      studentVios.length >= 4 ||
      pct < 92 ||
      [bintangLatest.adab, bintangLatest.kedisiplinan, bintangLatest.kerapian].includes('B')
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

    // Build candid, polite appreciation bullets
    const apresiasi: string[] = [];
    if (totalDays > 0 && pct === 100) {
      apresiasi.push(`Kehadiran sempurna 100% (${att.hadir} dari ${totalDays} hari efektif tanpa absen).`);
    } else if (totalDays > 0 && pct >= 95 && att.alpha === 0) {
      apresiasi.push(`Kehadiran sangat baik (${att.hadir} dari ${totalDays} hari efektif, 0 alpa).`);
    } else if (totalDays > 0 && att.alpha === 0) {
      apresiasi.push(`Tidak pernah alpa sepanjang semester (hadir ${att.hadir} dari ${totalDays} hari).`);
    }

    if (consistentAllA) {
      apresiasi.push(`Rapor BINTANG sangat konsisten meraih A penuh selama ${bintangTrend.length} bulan berturut-turut.`);
    } else if (allLatestA) {
      apresiasi.push(`Pada evaluasi bulan terakhir (${monthToShortLabel(bintangLatest.month)}), seluruh aspek Rapor BINTANG mencapai predikat A.`);
    } else if (bintangLatest.adab === 'A') {
      apresiasi.push('Aspek Adab terjaga baik pada predikat A di evaluasi bulan terakhir.');
    }

    if (studentVios.length === 0) {
      apresiasi.push('Tertib mengikuti tata tertib madrasah (0 catatan pelanggaran sepanjang semester).');
    } else if (apresiasi.length === 0) {
      apresiasi.push(`${callName} tetap bersemangat mengikuti kegiatan belajar bersama teman-teman di kelas.`);
    }

    // Build candid evaluation focus bullets
    const fokusEvaluasi: string[] = [];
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

    // Build practical home collaboration suggestions
    const saranRumah: string[] = [];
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
      saranRumah.push(`Pertahankan pola pendampingan positif di rumah dan berikan apresiasi atas ketertiban ${callName}.`);
    }

    // Build candid yet polite 45-second spoken script
    const opening = `Assalamu'alaikum Ayah/Bunda. Alhamdulillah ${apresiasi[0].charAt(0).toLowerCase()}${apresiasi[0].slice(1)}`;
    let middle = '';
    if (studentVios.length === 0) {
      middle =
        att.sakit >= 7
          ? ` Tidak ada catatan pelanggaran sama sekali semester ini, hanya perlu kita jaga kesehatannya karena sempat ${att.sakit} hari sakit.`
          : ' Tidak ada catatan pelanggaran sama sekali selama satu semester penuh.';
    } else {
      const top2 = byType
        .slice(0, 2)
        .map((t) => `${t.count} kali ${t.label.toLowerCase()}`)
        .join(' dan ');
      middle = ` Izin kami sampaikan apa adanya beberapa catatan selama semester ini (${studentVios.length} catatan), di antaranya ${top2}.`;
    }
    const closing = ` Mohon kerja sama Ayah/Bunda di rumah: ${saranRumah[0].charAt(0).toLowerCase()}${saranRumah[0].slice(1)}`;

    return {
      no: index + 1,
      id: student.id,
      name: formattedName,
      callName,
      gender: student.gender || '-',
      nisn: student.nisn || '',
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
      bintangLatest,
      bintangTrend,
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
  const lines: string[] = [
    `PEGANGAN RAPOTAN — ${card.name} (${className}, ${semesterLabel})`,
    `Kehadiran: Hadir ${card.attendance.hadir}/${card.attendance.total} (${card.attendance.pct}%) | S:${card.attendance.sakit} I:${card.attendance.izin} A:${card.attendance.alpha}`,
    `Rapor BINTANG (${monthToShortLabel(card.bintangLatest.month)}): Adab ${card.bintangLatest.adab} | Kedisiplinan ${card.bintangLatest.kedisiplinan} | Kerapian ${card.bintangLatest.kerapian}`,
    '',
    'Poin Bicara:',
    card.skripBicara,
    '',
    'Apresiasi:',
    ...card.apresiasi.map((x) => `- ${x}`),
    '',
    'Catatan Evaluasi:',
    ...card.fokusEvaluasi.map((x) => `- ${x}`),
    '',
    'Saran Kolaborasi di Rumah:',
    ...card.saranRumah.map((x) => `- ${x}`),
  ];

  if (card.violations.length > 0) {
    lines.push(
      '',
      `Rincian Pelanggaran (${card.violationSummary.count} kejadian${showPoints ? `, ${card.violationSummary.totalPoints} poin` : ''}):`
    );
    for (const v of card.violations) {
      lines.push(
        `- ${formatIndonesianShortDate(v.date)}: ${v.description}${v.context ? ` (${v.context})` : ''}${showPoints ? ` [${v.points} poin]` : ''}`
      );
    }
  } else {
    lines.push('', 'Rincian Pelanggaran: 0 catatan sepanjang semester.');
  }

  if (parentNote.trim()) {
    lines.push('', `Catatan Diskusi Wali Murid: ${parentNote.trim()}`);
  }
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
      const trend = card.bintangTrend
        .map((m) => `${m.monthLabel}: ${m.adab}/${m.kedisiplinan}/${m.kerapian}`)
        .join(' | ');
      const shownVios = isSingle ? card.violations : card.violations.slice(0, 6);
      const note = (notesByStudentId[card.id] || '').trim();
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
              <div class="meta">Panggilan: ${escapeHtml(card.callName)} • ${escapeHtml(card.gender)}${card.nisn ? ` • NISN ${escapeHtml(card.nisn)}` : ''}</div>
            </div>
            <div class="right">
              <span class="pill">${escapeHtml(card.priorityLabel)}</span>
              <div class="stat">Hadir ${att.hadir}/${att.total} (${att.pct}%) • S:${att.sakit} I:${att.izin} A:${att.alpha}</div>
              <div class="meta">BINTANG (${escapeHtml(monthToShortLabel(b.month))}): Adab ${escapeHtml(b.adab)} • Disiplin ${escapeHtml(b.kedisiplinan)} • Rapi ${escapeHtml(b.kerapian)}</div>
            </div>
          </div>
          ${trend ? `<div class="meta" style="margin-bottom:7px;"><strong>Tren BINTANG (A/K/R):</strong> ${escapeHtml(trend)}</div>` : ''}
          <div class="script">
            <div class="script-title">POIN BICARA SIAP UCAP (APA ADANYA &amp; SOPAN)</div>
            <div>“${escapeHtml(card.skripBicara)}”</div>
          </div>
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
                ${card.saranRumah.slice(0, 2).map((x) => `<li><em>Saran:</em> ${escapeHtml(x)}</li>`).join('')}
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
    @page { size: A4 portrait; margin: 11mm 13mm; }
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; font-size: 11px; line-height: 1.42; }
    .card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 13px 15px; margin-bottom: 12px; break-inside: avoid; }
    .page-break { page-break-after: always; break-after: page; }
    .head { display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 8px; }
    .head h2 { margin: 2px 0; font-size: 15px; }
    .meta { font-size: 10px; color: #475569; }
    .right { text-align: right; }
    .pill { display: inline-block; border: 1px solid #64748b; border-radius: 999px; padding: 2px 8px; font-size: 9.5px; font-weight: 600; }
    .stat { font-size: 10.5px; font-weight: 600; margin-top: 4px; }
    .script { background: #f8fafc; border: 1px solid #cbd5e1; border-left: 3px solid #047857; border-radius: 6px; padding: 7px 10px; margin-bottom: 8px; }
    .script-title { font-size: 9.5px; font-weight: 700; color: #047857; margin-bottom: 2px; }
    .box-ok { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 6px 9px; margin-bottom: 8px; color: #166534; font-size: 10px; }
    .box-warn { background: #fffbeb; border: 1px solid #fed7aa; border-radius: 6px; padding: 7px 9px; margin-bottom: 8px; }
    .box-title { font-size: 9.5px; font-weight: 700; color: #9a3412; margin-bottom: 2px; }
    .sub { font-size: 9.5px; color: #7c2d12; margin-bottom: 4px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 8px; }
    .col-title { font-size: 9.5px; font-weight: 700; color: #334155; margin-bottom: 3px; }
    ul { margin: 0; padding-left: 15px; font-size: 10px; }
    li { margin-bottom: 2px; }
    .note { border-top: 1px dashed #cbd5e1; padding-top: 6px; font-size: 10px; color: #475569; }
  </style>
</head>
<body>${blocks}</body>
</html>`;
}
