import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2, ClipboardCopy, ShieldCheck } from 'lucide-react';

export interface CbtExamReceiptCardProps {
  examTitle: string;
  subject?: string;
  studentName: string;
  studentNis?: string | null;
  participantId: string;
  submittedAt?: string | null;
  answeredCount: number;
  totalQuestions: number;
  statusLabel?: string;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function fnv1a32(input: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function encodeChunk(value: number, length: number): string {
  let num = value >>> 0;
  let out = '';
  const base = CODE_ALPHABET.length;
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[num % base];
    num = Math.floor(num / base);
  }
  return out;
}

/**
 * Deterministic, screenshot-friendly exam receipt code in the format CBT-XXXX-XXXX.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function buildExamReceiptCode(
  participantId: string,
  submittedAt?: string | null
): string {
  const cleanId = (participantId ?? '').trim();
  const cleanTime = (submittedAt ?? '').trim();
  const payload = `${cleanId}|${cleanTime}`;

  const h1 = fnv1a32(payload, 0x811c9dc5);
  const h2 = fnv1a32(`${cleanTime}|${cleanId}|cbt`, 0x01000193 ^ h1);

  return `CBT-${encodeChunk(h1, 4)}-${encodeChunk(h2, 4)}`;
}

function formatSubmittedTimestamp(submittedAt?: string | null): string {
  if (!submittedAt) return 'Waktu server tercatat';
  const date = new Date(submittedAt);
  if (Number.isNaN(date.getTime())) return submittedAt;

  try {
    const formatted = new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZone: 'Asia/Jakarta',
      hour12: false,
    }).format(date);
    return `${formatted} WIB`;
  } catch {
    return `${date.toLocaleString('id-ID')} WIB`;
  }
}

export const CbtExamReceiptCard: React.FC<CbtExamReceiptCardProps> = ({
  examTitle,
  subject,
  studentName,
  studentNis,
  participantId,
  submittedAt,
  answeredCount,
  totalQuestions,
  statusLabel = 'Terkumpul & Terverifikasi',
}) => {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const receiptCode = useMemo(
    () => buildExamReceiptCode(participantId, submittedAt),
    [participantId, submittedAt]
  );

  const formattedTime = useMemo(
    () => formatSubmittedTimestamp(submittedAt),
    [submittedAt]
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyReceipt = useCallback(async () => {
    const lines = [
      'BUKTI PENGUMPULAN UJIAN CBT',
      `Kode Bukti: ${receiptCode}`,
      `Status: ${statusLabel}`,
      `Ujian: ${examTitle}${subject ? ` (${subject})` : ''}`,
      `Peserta: ${studentName}${studentNis ? ` (NIS: ${studentNis})` : ''}`,
      `Jawaban Terisi: ${answeredCount} / ${totalQuestions} soal`,
      `Waktu Kumpul: ${formattedTime}`,
    ];
    const textToCopy = lines.join('\n');

    let success = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(textToCopy);
        success = true;
      }
    } catch {
      success = false;
    }

    if (!success) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = textToCopy;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        success = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        success = false;
      }
    }

    if (success) {
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 2500);
    }
  }, [
    answeredCount,
    examTitle,
    formattedTime,
    receiptCode,
    statusLabel,
    studentName,
    studentNis,
    subject,
    totalQuestions,
  ]);

  const safeTotal = Math.max(0, totalQuestions);
  const safeAnswered = Math.min(safeTotal, Math.max(0, answeredCount));

  return (
    <div className="w-full max-w-md mx-auto rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/80 shadow-lg overflow-hidden">
      {/* Verified Header Banner */}
      <div className="bg-emerald-50 dark:bg-emerald-950/50 border-b border-emerald-200/80 dark:border-emerald-800/60 px-5 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Bukti Pengumpulan Ujian
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {statusLabel}
            </div>
          </div>
        </div>
        <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
      </div>

      {/* Receipt Body */}
      <div className="p-5 space-y-4">
        {/* Receipt Code */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-dashed border-slate-300 dark:border-slate-700 px-4 py-3 text-center">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Kode Verifikasi
          </div>
          <div className="mt-1 font-mono text-xl font-extrabold tracking-widest text-slate-900 dark:text-white select-all">
            {receiptCode}
          </div>
        </div>

        {/* Details Grid */}
        <dl className="space-y-2.5 text-sm">
          <div className="flex items-start justify-between gap-3">
            <dt className="text-slate-500 dark:text-slate-400 shrink-0">Ujian</dt>
            <dd className="text-right font-semibold text-slate-900 dark:text-white">
              {examTitle}
              {subject ? (
                <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                  {subject}
                </span>
              ) : null}
            </dd>
          </div>

          <div className="flex items-start justify-between gap-3">
            <dt className="text-slate-500 dark:text-slate-400 shrink-0">Peserta</dt>
            <dd className="text-right font-semibold text-slate-900 dark:text-white">
              {studentName}
              {studentNis ? (
                <span className="block text-xs font-normal text-slate-500 dark:text-slate-400">
                  NIS: {studentNis}
                </span>
              ) : null}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500 dark:text-slate-400 shrink-0">Jawaban Terisi</dt>
            <dd className="text-right font-bold text-emerald-700 dark:text-emerald-300">
              {safeAnswered} / {safeTotal} soal
            </dd>
          </div>

          <div className="flex items-start justify-between gap-3">
            <dt className="text-slate-500 dark:text-slate-400 shrink-0">Waktu Server</dt>
            <dd className="text-right text-xs font-medium text-slate-700 dark:text-slate-200">
              {formattedTime}
            </dd>
          </div>
        </dl>

        {/* Copy Action */}
        <button
          type="button"
          onClick={() => void handleCopyReceipt()}
          className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer ${
            copied
              ? 'bg-emerald-600 text-white'
              : 'bg-brand-600 hover:bg-brand-700 text-white'
          }`}
        >
          {copied ? (
            <>
              <Check className="w-4 h-4" />
              Tersalin!
            </>
          ) : (
            <>
              <ClipboardCopy className="w-4 h-4" />
              Salin Bukti Ujian
            </>
          )}
        </button>

        <p className="text-[11px] text-center text-slate-400 dark:text-slate-500">
          Simpan atau tangkap layar kartu ini sebagai bukti resmi pengumpulan ujian.
        </p>
      </div>
    </div>
  );
};

export default CbtExamReceiptCard;
