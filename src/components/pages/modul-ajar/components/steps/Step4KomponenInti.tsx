import React from 'react';
import { Sparkles, Plus } from 'lucide-react';
import { FormState } from '../../types';
import { ENNIS_IKTP_BANK } from '../../constants/learningModels';
import { AiButton } from '../AiButton';

interface Step4KomponenIntiProps {
  formState: FormState;
  onChange: (field: keyof FormState, value: FormState[keyof FormState]) => void;
  onProfilToggle?: (profil: string) => void;
  PROFIL_OPTIONS?: string[];
  isGeneratingCP: boolean;
  onGenerateCP: () => void;
  t: {
    lessonPlan: {
      cp: string;
      cpSearching: string;
      cpLookup: string;
      tujuanPembelajaran: string;
      pertanyaanPemantik: string;
    };
  };
  aiProps: {
    onAiFillField?: (field: string, refresh?: boolean) => void;
    fieldValues?: Record<string, string>;
    fieldLoading?: Record<string, boolean>;
  };
  appendToField: (field: 'manualLkpdTugas' | 'manualSoalEvaluasi', snippet: string) => void;
}

export const Step4KomponenInti: React.FC<Step4KomponenIntiProps> = ({
  formState,
  onChange,
  isGeneratingCP,
  onGenerateCP,
  t,
  aiProps,
  appendToField,
}) => {
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between border-b pb-2 border-slate-100 dark:border-slate-800">
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">
          Langkah 4: Capaian Pembelajaran, LKPD & Asesmen Siswa
        </h3>
      </div>
      
      <div className="space-y-4">
        <div>
          <div className="flex flex-wrap justify-between items-end mb-1.5 gap-1.5">
            <label htmlFor="step4-cp" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">{t.lessonPlan.cp}</label>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onGenerateCP}
                disabled={isGeneratingCP || !formState.mataPelajaran}
                className="text-xs min-h-[36px] text-brand-600 dark:text-brand-400 font-medium flex items-center gap-1 hover:text-brand-700 bg-brand-50 dark:bg-brand-900/30 px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                {isGeneratingCP ? t.lessonPlan.cpSearching : t.lessonPlan.cpLookup}
              </button>
              <AiButton field="capaianPembelajaran" label="Bantu Tulis AI" {...aiProps} />
            </div>
          </div>
          <textarea 
            id="step4-cp"
            value={formState.capaianPembelajaran}
            onChange={(e) => onChange('capaianPembelajaran', e.target.value)}
            rows={4}
            className="w-full p-2.5 rounded-lg border border-slate-200 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-white resize-none focus:ring-2 focus:ring-brand-500 outline-none"
            placeholder="Salin atau ketik Capaian Pembelajaran (CP) sesuai keputusan BSKAP Kemendikbudristek..."
          />
        </div>

        {formState.generationMethod !== 'Manual' && (
          <div className="p-3.5 rounded-xl bg-brand-50/70 dark:bg-brand-950/30 border border-brand-200/80 dark:border-brand-800/50 text-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-brand-900 dark:text-brand-200 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-brand-600 dark:text-brand-400 shrink-0" aria-hidden="true" />
                <span>6 Komponen Disusun Otomatis oleh AI</span>
              </div>
              <span className="text-[11px] font-semibold text-brand-700 dark:text-brand-300">
                Lanjut Langkah 5 &rarr;
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['Tujuan Pembelajaran', 'Pemahaman Bermakna', 'Pertanyaan Pemantik', 'Materi Ajar', 'LKPD', 'Soal Evaluasi'].map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-900/70 border border-brand-200/80 dark:border-brand-800/60 text-[11px] font-semibold text-brand-800 dark:text-brand-200"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {item}
                </span>
              ))}
            </div>
          </div>
        )}

        {formState.generationMethod === 'Manual' && (
          <>
            <div>
              <div className="flex flex-wrap justify-between items-end mb-1">
                <label htmlFor="step4-tp" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">{t.lessonPlan.tujuanPembelajaran}</label>
                <AiButton field="manualTujuanPembelajaran" label="Bantu Tulis AI" {...aiProps} />
              </div>
              <textarea
                id="step4-tp"
                value={formState.manualTujuanPembelajaran}
                onChange={(e) => onChange('manualTujuanPembelajaran', e.target.value)}
                rows={3}
                className="w-full p-2.5 rounded-lg border border-slate-200 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-white resize-none focus:ring-2 focus:ring-brand-500 outline-none"
                placeholder="Contoh:&#10;1. Melalui media konkret, peserta didik dapat memahami perkalian dasar dengan tepat.&#10;2. Peserta didik dapat menyelesaikan soal cerita perkalian sederhana."
              />

              {/* Ennis Critical Thinking IKTP Bank */}
              <div className="mt-2.5 p-3 bg-brand-50/70 dark:bg-brand-950/30 rounded-xl border border-brand-200 dark:border-brand-800/50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-brand-900 dark:text-brand-200 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                    Contoh Indikator Keterampilan Berpikir (Klik + untuk isi):
                  </span>
                  <span className="text-[10px] bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-brand-300 px-2 py-0.5 rounded font-bold">
                    Inspirasi TP
                  </span>
                </div>
                <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                  {ENNIS_IKTP_BANK.map((cat, catIdx) => (
                    <div key={catIdx} className="space-y-1">
                      <span className="text-[11px] font-bold text-brand-800 dark:text-brand-300 block">
                        &bull; {cat.kategori}
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {cat.contohIktp.map((iktp, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              const current = formState.manualTujuanPembelajaran ? formState.manualTujuanPembelajaran + '\n' : '';
                              onChange('manualTujuanPembelajaran', current + iktp);
                            }}
                            className="px-2 py-1 bg-white dark:bg-slate-800 border border-brand-200 dark:border-brand-800 hover:border-brand-500 rounded text-[11px] text-brand-900 dark:text-brand-200 text-left transition-colors font-medium cursor-pointer"
                          >
                            + {iktp}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap justify-between items-end mb-1">
                <label htmlFor="step4-pemahaman" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Pemahaman Bermakna (Manfaat Pembelajaran)</label>
                <AiButton field="manualPemahamanBermakna" label="Bantu Tulis AI" {...aiProps} />
              </div>
              <textarea
                id="step4-pemahaman"
                value={formState.manualPemahamanBermakna || ''}
                onChange={(e) => onChange('manualPemahamanBermakna', e.target.value)}
                rows={3}
                className="w-full p-2.5 rounded-lg border border-slate-200 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-white resize-none focus:ring-2 focus:ring-brand-500 outline-none"
                placeholder="Contoh:&#10;1. Peserta didik memahami manfaat berhitung perkalian saat berbelanja di pasar atau warung.&#10;2. Menumbuhkan sikap teliti dan jujur dalam mengelola uang saku."
              />
            </div>

            <div>
              <div className="flex flex-wrap justify-between items-end mb-1">
                <label htmlFor="step4-pemantik" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">{t.lessonPlan.pertanyaanPemantik}</label>
                <AiButton field="manualPertanyaanPemantik" label="Bantu Tulis AI" {...aiProps} />
              </div>
              <textarea
                id="step4-pemantik"
                value={formState.manualPertanyaanPemantik}
                onChange={(e) => onChange('manualPertanyaanPemantik', e.target.value)}
                rows={3}
                className="w-full p-2.5 rounded-lg border border-slate-200 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-white resize-none focus:ring-2 focus:ring-brand-500 outline-none"
                placeholder="Contoh:&#10;Mengapa kita perlu mempelajari topik ini?&#10;Bagaimana perkalian mempermudah hitungan kita dalam kehidupan sehari-hari?"
              />
            </div>

            {/* Ringkasan Bahan Bacaan / Materi Ajar */}
            <div>
              <div className="flex flex-wrap justify-between items-end mb-1">
                <label htmlFor="step4-materi" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Ringkasan Bahan Bacaan / Materi Ajar Siswa
                </label>
                <AiButton field="manualMateriAjar" label="Bantu Rangkum AI" {...aiProps} />
              </div>
              <textarea
                id="step4-materi"
                value={formState.manualMateriAjar || ''}
                onChange={(e) => onChange('manualMateriAjar', e.target.value)}
                rows={4}
                className="w-full p-2.5 rounded-lg border border-slate-200 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-white resize-none focus:ring-2 focus:ring-brand-500 outline-none"
                placeholder="Tuliskan ringkasan materi pelajaran yang ramah anak, jelas, dan terstruktur..."
              />
            </div>

            {/* Manual LKPD & Tugas with Quick Insert Bar */}
            <div>
              <div className="flex flex-wrap justify-between items-end mb-1">
                <label htmlFor="step4-lkpd" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Lembar Kerja Peserta Didik (LKPD)
                </label>
                <AiButton field="manualLkpdTugas" label="Bantu Susun AI" {...aiProps} />
              </div>

              {/* Quick Insert Formatting Chips */}
              <div className="flex flex-wrap gap-1.5 mb-1.5">
                <button
                  type="button"
                  onClick={() => appendToField('manualLkpdTugas', '[Kotak untuk Menuliskan Jawaban / Menggambar Hasil]')}
                  className="px-2 py-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded text-[11px] font-medium hover:bg-emerald-100 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" /> [Kotak Jawaban Siswa]
                </button>
                <button
                  type="button"
                  onClick={() => appendToField('manualLkpdTugas', '### Aktivitas 1: Eksplorasi Bersama\nLakukan pengamatan dan diskusikan bersama kelompokmu.')}
                  className="px-2 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded text-[11px] font-medium hover:bg-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" /> Judul Aktivitas
                </button>
                <button
                  type="button"
                  onClick={() => appendToField('manualLkpdTugas', '* Petunjuk Pengerjaan:\n1. Bacalah basmalah sebelum memulai.\n2. Selesaikan tugas berikut secara berkelompok.')}
                  className="px-2 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded text-[11px] font-medium hover:bg-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" /> Petunjuk Pengerjaan
                </button>
              </div>

              <textarea
                id="step4-lkpd"
                value={formState.manualLkpdTugas}
                onChange={(e) => onChange('manualLkpdTugas', e.target.value)}
                rows={4}
                className="w-full p-2.5 rounded-lg border border-slate-200 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-white resize-none focus:ring-2 focus:ring-brand-500 outline-none"
                placeholder="Tuliskan petunjuk tugas atau panduan aktivitas belajar siswa..."
              />
            </div>

            {/* Manual Soal Evaluasi with Quick Insert Bar */}
            <div>
              <div className="flex flex-wrap justify-between items-end mb-1">
                <label htmlFor="step4-evaluasi" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Lembar Soal Asesmen / Evaluasi Akhir
                </label>
                <AiButton field="manualSoalEvaluasi" label="Bantu Buat AI" {...aiProps} />
              </div>

              {/* Quick Insert Formatting Chips */}
              <div className="flex flex-wrap gap-1.5 mb-1.5">
                <button
                  type="button"
                  onClick={() => appendToField('manualSoalEvaluasi', '1. Pertanyaan pilihan ganda nomor 1...\nA. Pilihan A\nB. Pilihan B\nC. Pilihan C\nD. Pilihan D')}
                  className="px-2 py-1 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded text-[11px] font-medium hover:bg-blue-100 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" /> Format Pilihan Ganda (A-D)
                </button>
                <button
                  type="button"
                  onClick={() => appendToField('manualSoalEvaluasi', '2. Tuliskan penjelasan atau kesimpulan dari pemahaman materi yang telah dipelajari!')}
                  className="px-2 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded text-[11px] font-medium hover:bg-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" /> Format Soal Uraian
                </button>
              </div>

              <textarea
                id="step4-evaluasi"
                value={formState.manualSoalEvaluasi}
                onChange={(e) => onChange('manualSoalEvaluasi', e.target.value)}
                rows={4}
                className="w-full p-2.5 rounded-lg border border-slate-200 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-white resize-none focus:ring-2 focus:ring-brand-500 outline-none"
                placeholder="Tuliskan butir-butir soal evaluasi pemahaman siswa..."
              />
            </div>

            {/* Asesmen Diferensiasi: Pengayaan & Remedial */}
            <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700/80 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wide">
                  Pembelajaran Berdiferensiasi (Pengayaan & Remedial)
                </h4>
                <span className="text-[10px] bg-brand-100 text-brand-800 dark:bg-brand-900/60 dark:text-brand-300 font-bold px-2 py-0.5 rounded-full">
                  Kurikulum Merdeka
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex flex-wrap justify-between items-end mb-1">
                    <label htmlFor="step4-pengayaan" className="block text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      🌟 Kegiatan Pengayaan (Siswa Cepat Paham)
                    </label>
                    <AiButton field="manualPengayaan" label="Bantu Buat AI" {...aiProps} />
                  </div>
                  <textarea
                    id="step4-pengayaan"
                    value={formState.manualPengayaan || ''}
                    onChange={(e) => onChange('manualPengayaan', e.target.value)}
                    rows={3}
                    className="w-full p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 text-xs dark:bg-slate-800 dark:text-white resize-none focus:ring-2 focus:ring-emerald-500 outline-none"
                    placeholder="Tantangan atau aktivitas eksplorasi tambahan bagi siswa yang telah mencapai tujuan pembelajaran..."
                  />
                </div>

                <div>
                  <div className="flex flex-wrap justify-between items-end mb-1">
                    <label htmlFor="step4-remedial" className="block text-xs font-semibold text-amber-700 dark:text-amber-300">
                      🛡️ Kegiatan Remedial (Siswa Butuh Bimbingan)
                    </label>
                    <AiButton field="manualRemedial" label="Bantu Buat AI" {...aiProps} />
                  </div>
                  <textarea
                    id="step4-remedial"
                    value={formState.manualRemedial || ''}
                    onChange={(e) => onChange('manualRemedial', e.target.value)}
                    rows={3}
                    className="w-full p-2.5 rounded-lg border border-amber-200 dark:border-amber-800/60 text-xs dark:bg-slate-800 dark:text-white resize-none focus:ring-2 focus:ring-amber-500 outline-none"
                    placeholder="Bimbingan khusus, penyederhanaan konsep, atau pendampingan bertahap bagi siswa yang belum tuntas..."
                  />
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
