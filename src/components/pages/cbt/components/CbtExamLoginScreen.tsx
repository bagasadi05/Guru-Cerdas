import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, LogIn, ShieldCheck } from 'lucide-react';

interface CbtExamLoginScreenProps {
  nis: string;
  accessCode: string;
  examToken: string;
  busy: boolean;
  errorMsg: string;
  onChangeNis: (value: string) => void;
  onChangeAccessCode: (value: string) => void;
  onChangeExamToken: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const CbtExamLoginScreen: React.FC<CbtExamLoginScreenProps> = ({
  nis,
  accessCode,
  examToken,
  busy,
  errorMsg,
  onChangeNis,
  onChangeAccessCode,
  onChangeExamToken,
  onSubmit,
}) => {
  return (
    <div className="min-h-[100svh] bg-gradient-to-br from-brand-950 via-brand-900 to-emerald-950 flex items-center justify-center p-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-white/10 p-6 sm:p-8 space-y-5"
      >
        <div className="text-center space-y-2">
          <img
            src="/logo_sekolah.png"
            alt="Logo MI Al Irsyad"
            className="w-16 h-16 mx-auto object-contain drop-shadow"
          />
          <h1 className="text-2xl font-bold font-serif text-slate-900 dark:text-white">
            Portal Ujian CBT
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            MI Al Irsyad Kota Madiun • Masuk dengan Nama Siswa / NIS, Kode Akses, dan Token Ujian
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-medium border border-rose-200 dark:border-rose-800"
          >
            {errorMsg}
          </div>
        )}

        <div className="space-y-3.5">
          <div>
            <label htmlFor="cbt-nis" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Nama Siswa / NIS
            </label>
            <input
              id="cbt-nis"
              type="text"
              placeholder="Ketik nama lengkap, panggilan, atau NIS"
              value={nis}
              onChange={(e) => onChangeNis(e.target.value)}
              required
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500 transition"
            />
          </div>
          <div>
            <label htmlFor="cbt-access-code" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Kode Akses Siswa
            </label>
            <input
              id="cbt-access-code"
              type="text"
              autoComplete="off"
              spellCheck={false}
              placeholder="Kode 6 karakter dari Wali Kelas"
              value={accessCode}
              onChange={(e) => onChangeAccessCode(e.target.value.toUpperCase())}
              required
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 font-mono font-semibold uppercase tracking-widest focus:outline-none focus:ring-2 focus:ring-brand-500 transition"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Sama dengan kode akses Portal Siswa (dibuat guru di menu Data Siswa).
            </p>
          </div>
          <div>
            <label htmlFor="cbt-token" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Token Ujian
            </label>
            <input
              id="cbt-token"
              type="text"
              placeholder="Contoh: A7K9P2"
              value={examToken}
              onChange={(e) => onChangeExamToken(e.target.value.toUpperCase())}
              required
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-base text-slate-900 dark:text-white placeholder:text-slate-400 font-mono font-bold uppercase tracking-[0.25em] text-center focus:outline-none focus:ring-2 focus:ring-brand-500 transition"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full min-h-[48px] py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-lg shadow-brand-600/25 disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>{busy ? 'Memverifikasi...' : 'Mulai Ujian'}</span>
        </button>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col items-center gap-1">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Jawaban tersimpan otomatis & tahan sinyal putus</span>
          </div>
          <Link
            to="/"
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-400 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke pemilihan peran
          </Link>
        </div>
      </form>
    </div>
  );
};
