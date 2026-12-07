/**
 * Teacher CBT Management Dashboard for Guru-Cerdas (Fase 2)
 * Place at: src/components/pages/cbt/CbtDashboardPage.tsx
 * Route   : /cbt (inside <PrivateRoutes /> in src/App.tsx)
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCopy,
  FileUp,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { CbtExam, CbtQuestion, CbtQuestionBank, CbtQuestionType } from '@/types/cbt';
import {
  type CbtClassSummary,
  type CbtEssayAnswerRow,
  type CbtMonitoringRow,
  type CbtResultRow,
  generateExamToken,
  getExamMonitoring,
  getExamResults,
  gradeEssayAnswer,
  listActiveClasses,
  listEssayAnswers,
  listExams,
  listQuestionBanks,
  listQuestionsByBank,
  resetStudentSession,
  softDeleteExam,
  softDeleteQuestion,
  softDeleteQuestionBank,
  syncResultsToAcademicRecords,
  updateExamStatus,
  upsertExamWithSnapshot,
  upsertQuestionBank,
  upsertQuestionWithOptions,
} from '@/services/cbtService';
import { parseDocxQuestions, toUpsertQuestionInput } from './cbtWordImporter';
import { schoolDate } from '@/utils/reminderDates';

type TabKey = 'banks' | 'exams' | 'monitoring' | 'results';

const CbtDashboardPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabKey>('banks');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [classes, setClasses] = useState<CbtClassSummary[]>([]);
  const [banks, setBanks] = useState<CbtQuestionBank[]>([]);
  const [selectedBankId, setSelectedBankId] = useState<string>('');
  const [questions, setQuestions] = useState<CbtQuestion[]>([]);
  const [exams, setExams] = useState<CbtExam[]>([]);

  // Monitoring & results state
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [monitoringRows, setMonitoringRows] = useState<CbtMonitoringRow[]>([]);
  const [resultRows, setResultRows] = useState<CbtResultRow[]>([]);
  const [essayRows, setEssayRows] = useState<CbtEssayAnswerRow[]>([]);

  // Quick Bank form
  const [bankTitle, setBankTitle] = useState('');
  const [bankSubject, setBankSubject] = useState('');
  const [bankGrade, setBankGrade] = useState('');

  // Quick Question form
  const [qType, setQType] = useState<CbtQuestionType>('PG');
  const [qText, setQText] = useState('');
  const [qWeight, setQWeight] = useState(1);
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [qKey, setQKey] = useState('A');

  // Quick Exam form
  const [examTitle, setExamTitle] = useState('');
  const [examBankId, setExamBankId] = useState('');
  const [examClassIds, setExamClassIds] = useState<string[]>([]);
  const [examDate, setExamDate] = useState(() => schoolDate());
  const [examStart, setExamStart] = useState('07:30');
  const [examEnd, setExamEnd] = useState('10:00');
  const [examDuration, setExamDuration] = useState(60);
  const [examMaxCheat, setExamMaxCheat] = useState(3);
  const [examToken, setExamToken] = useState(() => generateExamToken());

  const notify = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 5000);
  };

  const loadCoreData = useCallback(async () => {
    setLoading(true);
    try {
      const [clsList, bankList, examList] = await Promise.all([
        listActiveClasses(),
        listQuestionBanks(),
        listExams(),
      ]);
      setClasses(clsList);
      setBanks(bankList);
      setExams(examList);
      if (!selectedBankId && bankList[0]) setSelectedBankId(bankList[0].id);
      if (!examBankId && bankList[0]) setExamBankId(bankList[0].id);
      if (!selectedExamId && examList[0]) setSelectedExamId(examList[0].id);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat data CBT.');
    } finally {
      setLoading(false);
    }
  }, [examBankId, selectedBankId, selectedExamId]);

  useEffect(() => {
    void loadCoreData();
  }, [loadCoreData]);

  useEffect(() => {
    if (!selectedBankId) {
      setQuestions([]);
      return;
    }
    void listQuestionsByBank(selectedBankId)
      .then(setQuestions)
      .catch((err) => notify('error', err instanceof Error ? err.message : 'Gagal memuat soal.'));
  }, [selectedBankId]);

  const loadExamOperationalData = useCallback(async (examId: string) => {
    if (!examId) return;
    setLoading(true);
    try {
      const [mon, res, ess] = await Promise.all([
        getExamMonitoring(examId),
        getExamResults(examId),
        listEssayAnswers(examId),
      ]);
      setMonitoringRows(mon);
      setResultRows(res);
      setEssayRows(ess);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat monitoring/hasil.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if ((activeTab === 'monitoring' || activeTab === 'results') && selectedExamId) {
      void loadExamOperationalData(selectedExamId);
    }
  }, [activeTab, selectedExamId, loadExamOperationalData]);

  const handleCreateBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankTitle.trim() || !bankSubject.trim()) return;
    try {
      const created = await upsertQuestionBank({
        title: bankTitle,
        subject: bankSubject,
        grade_level: bankGrade,
      });
      setBankTitle('');
      setBankSubject('');
      setBankGrade('');
      setSelectedBankId(created.id);
      await loadCoreData();
      notify('success', 'Bank soal berhasil dibuat.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat bank soal.');
    }
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBankId || !qText.trim()) return;
    try {
      const options =
        qType === 'ESSAY'
          ? []
          : [
              { option_label: 'A', option_text: optA, is_correct: qKey.toUpperCase().includes('A') },
              { option_label: 'B', option_text: optB, is_correct: qKey.toUpperCase().includes('B') },
              { option_label: 'C', option_text: optC, is_correct: qKey.toUpperCase().includes('C') },
              { option_label: 'D', option_text: optD, is_correct: qKey.toUpperCase().includes('D') },
            ].filter((o) => o.option_text.trim().length > 0);

      const answerKey =
        qType === 'PGK'
          ? qKey
              .toUpperCase()
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : qType === 'ESSAY'
            ? null
            : qKey.trim().toUpperCase();

      await upsertQuestionWithOptions({
        bank_id: selectedBankId,
        question_type: qType,
        question_text: qText,
        weight: qWeight,
        answer_key_json: answerKey,
        options,
      });

      setQText('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      const updated = await listQuestionsByBank(selectedBankId);
      setQuestions(updated);
      notify('success', 'Butir soal berhasil disimpan.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan soal.');
    }
  };

  const handleImportWord = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedBankId) return;
    setLoading(true);
    try {
      const parsed = await parseDocxQuestions(file);
      const validItems = parsed.filter((p) => p.valid);
      if (validItems.length === 0) {
        notify('error', 'Tidak ada soal valid ditemukan. Pastikan setiap soal diawali [SOAL].');
        return;
      }
      for (const item of validItems) {
        await upsertQuestionWithOptions(toUpsertQuestionInput(selectedBankId, item));
      }
      const updated = await listQuestionsByBank(selectedBankId);
      setQuestions(updated);
      notify('success', `Berhasil mengimpor ${validItems.length} soal dari Word.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membaca file .docx.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const bank = banks.find((b) => b.id === examBankId);
    if (!bank || !examTitle.trim()) {
      notify('error', 'Pilih bank soal dan isi judul ujian.');
      return;
    }
    setLoading(true);
    try {
      await upsertExamWithSnapshot({
        bank_id: bank.id,
        title: examTitle,
        subject: bank.subject,
        target_class_ids: examClassIds,
        exam_date: examDate,
        start_time: examStart,
        end_time: examEnd,
        duration_minutes: examDuration,
        max_cheat_violations: examMaxCheat,
        token: examToken,
        status: 'Aktif',
      });
      setExamTitle('');
      setExamToken(generateExamToken());
      await loadCoreData();
      notify('success', 'Jadwal ujian berhasil diterbitkan dengan snapshot soal terkunci.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat jadwal ujian.');
    } finally {
      setLoading(false);
    }
  };

  const handleSyncToAcademicRecords = async () => {
    if (!selectedExamId) return;
    setLoading(true);
    try {
      const res = await syncResultsToAcademicRecords(selectedExamId);
      if (res.success) {
        await loadExamOperationalData(selectedExamId);
        notify('success', `${res.synced_count ?? 0} nilai siswa disinkronkan ke Nilai Akademik.`);
      } else {
        notify('error', res.message ?? 'Sinkronisasi gagal.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal sinkronisasi nilai.');
    } finally {
      setLoading(false);
    }
  };

  const copyStudentLink = () => {
    const url = `${window.location.origin}/cbt/ujian`;
    void navigator.clipboard
      .writeText(url)
      .then(() => notify('success', `Link ujian siswa disalin: ${url}`))
      .catch(() => notify('error', `Gagal menyalin otomatis. Salin manual: ${url}`));
  };

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-6 pb-24 lg:pb-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            CBT Ujian Online
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Kelola bank soal, jadwal ujian serentak, monitoring anti-curang, dan sinkronisasi nilai.
          </p>
        </div>
        <button
          type="button"
          onClick={copyStudentLink}
          className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium shadow-sm w-full sm:w-auto"
        >
          <ClipboardCopy className="w-4 h-4 shrink-0" />
          Salin Link Ujian Siswa (/cbt/ujian)
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl text-sm font-medium border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {(
          [
            { id: 'banks', label: 'Bank Soal', icon: BookOpen },
            { id: 'exams', label: 'Jadwal Ujian', icon: CalendarClock },
            { id: 'monitoring', label: 'Monitoring Live', icon: Activity },
            { id: 'results', label: 'Hasil & Sinkron Nilai', icon: CheckCircle2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: BANK SOAL */}
      {activeTab === 'banks' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-4">
            <form
              onSubmit={handleCreateBank}
              className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
            >
              <h2 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4" /> Buat Bank Soal
              </h2>
              <input
                type="text"
                placeholder="Judul Bank Soal (mis. SAS Seni Budaya)"
                value={bankTitle}
                onChange={(e) => setBankTitle(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Mata Pelajaran"
                  value={bankSubject}
                  onChange={(e) => setBankSubject(e.target.value)}
                  required
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                />
                <input
                  type="text"
                  placeholder="Kelas (mis. 6)"
                  value={bankGrade}
                  onChange={(e) => setBankGrade(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
              >
                Simpan Bank Soal
              </button>
            </form>

            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Daftar Bank Soal ({banks.length})
              </h3>
              {banks.map((b) => (
                <div
                  key={b.id}
                  onClick={() => setSelectedBankId(b.id)}
                  className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between ${
                    selectedBankId === b.id
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="font-medium text-sm text-slate-900 dark:text-white">{b.title}</div>
                    <div className="text-xs text-slate-500">
                      {b.subject} {b.grade_level ? `• Kelas ${b.grade_level}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      if (window.confirm(`Hapus bank soal "${b.title}"?`)) {
                        void softDeleteQuestionBank(b.id)
                          .then(loadCoreData)
                          .catch((err) =>
                            notify('error', err instanceof Error ? err.message : 'Gagal menghapus bank soal.')
                          );
                      }
                    }}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                    title="Hapus Bank Soal"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2 space-y-4">
            {selectedBankId ? (
              <>
                <form
                  onSubmit={handleCreateQuestion}
                  className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-semibold text-slate-900 dark:text-white">Tambah Butir Soal</h2>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer">
                      <FileUp className="w-3.5 h-3.5" />
                      Impor Word (.docx)
                      <input type="file" accept=".docx" onChange={handleImportWord} className="hidden" />
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={qType}
                      onChange={(e) => setQType(e.target.value as CbtQuestionType)}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                    >
                      <option value="PG">Pilihan Ganda (PG)</option>
                      <option value="PGK">PG Kompleks (PGK)</option>
                      <option value="ESSAY">Essay (Koreksi Manual)</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      step={0.5}
                      value={qWeight}
                      onChange={(e) => setQWeight(Number(e.target.value))}
                      placeholder="Bobot"
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                    />
                    <input
                      type="text"
                      value={qKey}
                      onChange={(e) => setQKey(e.target.value)}
                      placeholder={qType === 'PGK' ? 'Kunci (A,C)' : 'Kunci (A)'}
                      disabled={qType === 'ESSAY'}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm disabled:opacity-50"
                    />
                  </div>

                  <textarea
                    rows={3}
                    placeholder="Tulis teks soal di sini..."
                    value={qText}
                    onChange={(e) => setQText(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                  />

                  {qType !== 'ESSAY' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input type="text" placeholder="Opsi A" value={optA} onChange={(e) => setOptA(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
                      <input type="text" placeholder="Opsi B" value={optB} onChange={(e) => setOptB(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
                      <input type="text" placeholder="Opsi C" value={optC} onChange={(e) => setOptC(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
                      <input type="text" placeholder="Opsi D" value={optD} onChange={(e) => setOptD(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
                    </div>
                  )}

                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
                  >
                    Simpan Soal
                  </button>
                </form>

                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                    Daftar Soal ({questions.length})
                  </h3>
                  {questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 text-sm">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {idx + 1}. [{q.question_type}] {q.question_text}
                        </div>
                        {q.options && q.options.length > 0 && (
                          <div className="text-xs text-slate-500 flex flex-wrap gap-3">
                            {q.options.map((o) => (
                              <span key={o.id} className={o.is_correct ? 'font-bold text-emerald-600' : ''}>
                                {o.option_label}. {o.option_text}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void softDeleteQuestion(q.id)
                            .then(() => listQuestionsByBank(selectedBankId).then(setQuestions))
                            .catch((err) =>
                              notify('error', err instanceof Error ? err.message : 'Gagal menghapus soal.')
                            );
                        }}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-sm text-slate-500 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
                Buat atau pilih Bank Soal di sebelah kiri terlebih dahulu.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: JADWAL UJIAN */}
      {activeTab === 'exams' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleCreateExam}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <h2 className="font-semibold text-slate-900 dark:text-white">Buat Jadwal Ujian Baru</h2>
            <input
              type="text"
              placeholder="Judul Ujian (mis. SAS Ganjil Matematika)"
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            />
            <select
              value={examBankId}
              onChange={(e) => setExamBankId(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            >
              <option value="">-- Pilih Bank Soal --</option>
              {banks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.subject})
                </option>
              ))}
            </select>

            <div>
              <div className="text-xs font-medium text-slate-500 mb-1">
                Kelas Peserta (kosongkan = semua kelas)
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {classes.map((c) => {
                  const checked = examClassIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setExamClassIds((prev) =>
                          checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs border ${
                        checked
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} required className="px-2.5 min-h-[42px] py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs" />
              <div className="grid grid-cols-2 sm:contents gap-2">
                <input type="time" value={examStart} onChange={(e) => setExamStart(e.target.value)} required className="px-2.5 min-h-[42px] py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs" />
                <input type="time" value={examEnd} onChange={(e) => setExamEnd(e.target.value)} required className="px-2.5 min-h-[42px] py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] text-slate-500">Durasi (mnt)</label>
                <input type="number" min={5} value={examDuration} onChange={(e) => setExamDuration(Number(e.target.value))} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Maks. Curang</label>
                <input type="number" min={0} value={examMaxCheat} onChange={(e) => setExamMaxCheat(Number(e.target.value))} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Token</label>
                <input type="text" value={examToken} onChange={(e) => setExamToken(e.target.value.toUpperCase())} className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-mono uppercase" />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-50"
            >
              Terbitkan Ujian
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {exams.map((ex) => (
              <div
                key={ex.id}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">{ex.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        ex.status === 'Aktif'
                          ? 'bg-emerald-100 text-emerald-700'
                          : ex.status === 'Selesai'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {ex.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {ex.subject} • {ex.exam_date} ({ex.start_time.slice(0, 5)}–{ex.end_time.slice(0, 5)}) • {ex.duration_minutes} menit • Token:{' '}
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{ex.token}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void updateExamStatus(ex.id, ex.status === 'Aktif' ? 'Selesai' : 'Aktif')
                        .then(loadCoreData)
                        .catch((err) =>
                          notify('error', err instanceof Error ? err.message : 'Gagal mengubah status ujian.')
                        )
                    }
                    className="px-3 min-h-[40px] py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                  >
                    {ex.status === 'Aktif' ? 'Tutup Ujian' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`Hapus ujian "${ex.title}"?`)) {
                        void softDeleteExam(ex.id)
                          .then(loadCoreData)
                          .catch((err) =>
                            notify('error', err instanceof Error ? err.message : 'Gagal menghapus ujian.')
                          );
                      }
                    }}
                    className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-rose-500 hover:bg-rose-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: MONITORING LIVE */}
      {activeTab === 'monitoring' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="px-3 min-h-[42px] py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title} ({ex.token})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadExamOperationalData(selectedExamId)}
              className="inline-flex items-center gap-1.5 px-3 min-h-[42px] py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm"
            >
              <RefreshCw className="w-4 h-4" /> Refresh
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Siswa</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Pelanggaran Tab</th>
                  <th className="px-4 py-3">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {monitoringRows.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-medium">
                      {row.student_name} <span className="text-xs text-slate-400">({row.student_nis})</span>
                    </td>
                    <td className="px-4 py-3">{row.class_name}</td>
                    <td className="px-4 py-3">{row.status}</td>
                    <td className="px-4 py-3">
                      {row.cheat_count > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-semibold">
                          <ShieldAlert className="w-3.5 h-3.5" /> {row.cheat_count}x
                        </span>
                      ) : (
                        <span className="text-xs text-emerald-600">Aman</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() =>
                          void resetStudentSession(row.exam_id, row.student_id)
                            .then(() => {
                              notify('success', `Sesi login ${row.student_name} berhasil direset.`);
                              return loadExamOperationalData(selectedExamId);
                            })
                            .catch((err) =>
                              notify('error', err instanceof Error ? err.message : 'Gagal mereset sesi siswa.')
                            )
                        }
                        className="inline-flex items-center gap-1 px-2.5 min-h-[36px] py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 text-xs font-medium"
                      >
                        <Unlock className="w-3.5 h-3.5" /> Reset Login
                      </button>
                    </td>
                  </tr>
                ))}
                {monitoringRows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      Belum ada peserta pada ujian ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: HASIL & SINKRONISASI NILAI */}
      {activeTab === 'results' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="px-3 min-h-[42px] py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title} ({ex.subject})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleSyncToAcademicRecords}
              disabled={loading || resultRows.length === 0}
              className="inline-flex items-center gap-2 px-4 min-h-[44px] py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium disabled:opacity-50"
            >
              <Send className="w-4 h-4" /> Sinkronkan ke Nilai Akademik Guru-Cerdas
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Siswa</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3">Benar / Salah / Kosong</th>
                  <th className="px-4 py-3">Nilai Akhir</th>
                  <th className="px-4 py-3">Sinkron</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {resultRows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-medium">
                      {r.student_name} <span className="text-xs text-slate-400">({r.student_nis})</span>
                    </td>
                    <td className="px-4 py-3">{r.class_name}</td>
                    <td className="px-4 py-3 text-xs">
                      {r.correct_count} / {r.wrong_count} / {r.unanswered_count}
                    </td>
                    <td className="px-4 py-3 font-bold">
                      <span className={r.is_passed ? 'text-emerald-600' : 'text-rose-600'}>
                        {r.final_grade}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {r.synced_to_academic_records ? 'Sudah Sinkron' : 'Belum'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {essayRows.length > 0 && (
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                Koreksi Jawaban Essay ({essayRows.length})
              </h3>
              {essayRows.map((er) => (
                <div key={er.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs text-slate-500">
                    {er.student_name} ({er.student_nis}) — {er.question_text}
                  </div>
                  <div className="text-sm bg-slate-50 dark:bg-slate-800 p-2 rounded-lg">
                    {er.student_answer || '(Tidak dijawab)'}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={er.max_score}
                      step={0.5}
                      defaultValue={er.score_obtained}
                      onBlur={(e) => {
                        const val = Number(e.target.value);
                        if (!Number.isNaN(val)) {
                          void gradeEssayAnswer(er.id, val)
                            .then((res) => {
                              notify(
                                'success',
                                `Skor essay ${er.student_name} disimpan (Nilai akhir: ${res.final_grade ?? '-'}).`
                              );
                              return loadExamOperationalData(selectedExamId);
                            })
                            .catch((err) =>
                              notify('error', err instanceof Error ? err.message : 'Gagal menyimpan skor essay.')
                            );
                        }
                      }}
                      className="w-24 px-2 py-1.5 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
                    />
                    <span className="text-xs text-slate-500">/ maks {er.max_score}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CbtDashboardPage;
