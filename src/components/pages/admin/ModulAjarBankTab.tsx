import React, { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../../services/supabase';
import type { Database, Json } from '../../../services/database.types';
import {
  Loader2,
  Plus,
  Archive,
  Search,
  X,
  CheckCircle2,
  XCircle,
  Sparkles,
  Activity,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';

type StatusFilter =
  | 'semua'
  | 'verified'
  | 'draft_ai'
  | 'draft_manual'
  | 'in_review'
  | 'rejected'
  | 'deprecated';

type ContentStatusValue = Exclude<StatusFilter, 'semua'>;

type BoilerplateRow = Database['public']['Tables']['ref_boilerplate_topik']['Row'];
type AiJobRow = Pick<
  Database['public']['Tables']['ai_content_jobs']['Row'],
  'id' | 'status' | 'request_fingerprint' | 'attempt_count' | 'created_at' | 'error_detail' | 'provider'
>;

interface AiKontenJsonPayload {
  tujuanPembelajaran?: string[];
  pemahamanBermakna?: string[];
  pertanyaanPemantik?: string[];
  lkpdTugas?: string;
  soalEvaluasi?: string;
  pengayaan?: string[];
  remedial?: string[];
}

interface GenerationMetadataPayload {
  latency_ms?: number;
  output_tokens?: number;
}

interface EditingItemMetadata {
  provider: string | null;
  latency?: number;
  tokens?: number;
  version: string | null;
  rawJson: Json | null;
}

const VALID_CONTENT_STATUSES: readonly ContentStatusValue[] = [
  'verified',
  'draft_ai',
  'draft_manual',
  'in_review',
  'rejected',
  'deprecated',
];

const isContentStatusValue = (value: string | null | undefined): value is ContentStatusValue =>
  typeof value === 'string' && VALID_CONTENT_STATUSES.includes(value as ContentStatusValue);

const getGenerationMetadata = (raw: Json | null | undefined): GenerationMetadataPayload =>
  raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as GenerationMetadataPayload) : {};

const toMultilineText = (value: Json | string | null | undefined): string => {
  if (Array.isArray(value)) return value.map(String).join('\n');
  return typeof value === 'string' ? value : '';
};

type ModulAjarJobRpc = (
  fn: 'cancel_modul_ajar_ai_job' | 'retry_modul_ajar_ai_job',
  params: { p_job_id: string }
) => Promise<{ error: { message: string } | null }>;

const callModulAjarJobRpc: ModulAjarJobRpc = (fn, params) =>
  (supabase.rpc as unknown as ModulAjarJobRpc)(fn, params);

interface BoilerplateFormState {
  id?: string;
  mata_pelajaran: string;
  topik: string;
  fase: string;
  tujuan_pembelajaran: string; // multiline
  pemahaman_bermakna: string; // multiline
  pertanyaan_pemantik: string; // multiline
  lkpd_tugas: string;
  soal_evaluasi: string;
  pengayaan: string; // multiline
  remedial: string; // multiline
  daftar_pustaka: string; // multiline
  is_verified: boolean;
  content_status: ContentStatusValue;
  sumber_regulasi: string;
}

interface ConfirmActionState {
  type: 'archive_topic' | 'cancel_job' | 'retry_job';
  id: string;
  label: string;
}

interface ToastMessage {
  type: 'success' | 'error';
  text: string;
}

const DATA_PAGE_SIZE = 500;
const JOBS_PAGE_SIZE = 10;

const PLACEHOLDER_REGEX = /\b(todo|tbd|placeholder|xxx)\b|isi di sini|nama sekolah/i;

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'semua', label: 'Semua' },
  { id: 'verified', label: 'Terverifikasi' },
  { id: 'draft_ai', label: 'Draft AI' },
  { id: 'draft_manual', label: 'Draft Manual' },
  { id: 'in_review', label: 'In Review' },
  { id: 'rejected', label: 'Ditolak' },
  { id: 'deprecated', label: 'Deprecated' },
];

const emptyFormState: BoilerplateFormState = {
  mata_pelajaran: '',
  topik: '',
  fase: '',
  tujuan_pembelajaran: '',
  pemahaman_bermakna: '',
  pertanyaan_pemantik: '',
  lkpd_tugas: '',
  soal_evaluasi: '',
  pengayaan: '',
  remedial: '',
  daftar_pustaka: '',
  is_verified: false,
  content_status: 'draft_manual',
  sumber_regulasi: '',
};

export const ModulAjarBankTab: React.FC = () => {
  const [data, setData] = useState<BoilerplateRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('semua');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<BoilerplateFormState>(emptyFormState);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [editingItemMetadata, setEditingItemMetadata] = useState<EditingItemMetadata | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [jobsError, setJobsError] = useState<string | null>(null);

  // Per-row pending action guard
  const [pendingRowIds, setPendingRowIds] = useState<Set<string>>(() => new Set());

  // Confirmation modal & toast state (replaces window.confirm / window.alert)
  const [confirmAction, setConfirmAction] = useState<ConfirmActionState | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // AI Queue State with pagination
  const [aiJobs, setAiJobs] = useState<AiJobRow[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [loadingMoreJobs, setLoadingMoreJobs] = useState(false);
  const [jobsHasMore, setJobsHasMore] = useState(false);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const addPending = (id: string) => {
    setPendingRowIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const removePending = (id: string) => {
    setPendingRowIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  // Escape key closes active modal (confirm modal takes precedence over editor modal)
  useEffect(() => {
    if (!isModalOpen && !confirmAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmAction) {
        if (!pendingRowIds.has(confirmAction.id)) {
          setConfirmAction(null);
        }
      } else if (isModalOpen && !submitting) {
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen, confirmAction, submitting, pendingRowIds]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const allRows: BoilerplateRow[] = [];
      let from = 0;

      // Paginate .range() requests to bypass PostgREST's 1,000-row cap
      while (true) {
        const to = from + DATA_PAGE_SIZE - 1;
        const { data: pageRows, error } = await supabase
          .from('ref_boilerplate_topik')
          .select('*')
          .order('mata_pelajaran', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          console.error('Gagal memuat bank konten:', error);
          setFetchError(`Gagal memuat bank konten: ${error.message}`);
          return;
        }

        if (!pageRows || pageRows.length === 0) break;
        allRows.push(...pageRows);
        if (pageRows.length < DATA_PAGE_SIZE) break;
        from += DATA_PAGE_SIZE;
      }

      setData(allRows);
    } catch (e: unknown) {
      console.error(e);
      const message = e instanceof Error ? e.message : 'kesalahan tidak diketahui';
      setFetchError(`Gagal memuat bank konten: ${message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAiJobs = useCallback(async (offset: number = 0, append: boolean = false) => {
    if (append) {
      setLoadingMoreJobs(true);
    } else {
      setLoadingJobs(true);
    }
    setJobsError(null);
    try {
      const to = offset + JOBS_PAGE_SIZE - 1;
      const { data: jobs, error } = await supabase
        .from('ai_content_jobs')
        .select(`
          id, status, request_fingerprint, attempt_count,
          created_at, error_detail, provider
        `)
        .order('created_at', { ascending: false })
        .range(offset, to);

      if (error) {
        console.error('Gagal memuat antrian AI:', error);
        setJobsError(`Gagal memuat antrian AI: ${error.message}`);
      } else {
        const rows = jobs || [];
        setAiJobs((prev) => (append ? [...prev, ...rows] : rows));
        setJobsHasMore(rows.length === JOBS_PAGE_SIZE);
      }
    } catch (e: unknown) {
      console.error(e);
      const message = e instanceof Error ? e.message : 'kesalahan tidak diketahui';
      setJobsError(`Gagal memuat antrian AI: ${message}`);
    } finally {
      setLoadingJobs(false);
      setLoadingMoreJobs(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
    void fetchAiJobs(0, false);
  }, [fetchData, fetchAiJobs]);

  const handleOpenCreate = () => {
    setEditingId(null);
    setFormState(emptyFormState);
    setFormError(null);
    setEditingItemMetadata(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: BoilerplateRow) => {
    setEditingId(item.id);

    // Isi dari kolom flatten dulu (sumber kebenaran), lalu timpa dengan
    // konten_json kalau punya nilai — jangan biarkan form kosong saat
    // konten_json cuma {} padahal kolom flatten terisi.
    const draft = { ...item };
    if (item.content_status === 'draft_ai' && item.konten_json && typeof item.konten_json === 'object' && !Array.isArray(item.konten_json)) {
      const ai = item.konten_json as AiKontenJsonPayload;
      if (Array.isArray(ai.tujuanPembelajaran) && ai.tujuanPembelajaran.length > 0) draft.tujuan_pembelajaran = ai.tujuanPembelajaran;
      if (Array.isArray(ai.pemahamanBermakna) && ai.pemahamanBermakna.length > 0) draft.pemahaman_bermakna = ai.pemahamanBermakna;
      if (Array.isArray(ai.pertanyaanPemantik) && ai.pertanyaanPemantik.length > 0) draft.pertanyaan_pemantik = ai.pertanyaanPemantik;
      if (ai.lkpdTugas) draft.lkpd_tugas = ai.lkpdTugas;
      if (ai.soalEvaluasi) draft.soal_evaluasi = ai.soalEvaluasi;
      if (Array.isArray(ai.pengayaan) && ai.pengayaan.length > 0) draft.pengayaan = ai.pengayaan;
      if (Array.isArray(ai.remedial) && ai.remedial.length > 0) draft.remedial = ai.remedial;
    }

    const genMeta = getGenerationMetadata(item.generation_metadata);
    setEditingItemMetadata({
      provider: item.generated_by_provider,
      latency: genMeta.latency_ms,
      tokens: genMeta.output_tokens,
      version: item.prompt_version,
      rawJson: item.konten_json,
    });

    const normalizedStatus: ContentStatusValue = isContentStatusValue(draft.content_status)
      ? draft.content_status
      : draft.is_verified === true
        ? 'verified'
        : 'draft_manual';

    setFormState({
      id: item.id,
      mata_pelajaran: draft.mata_pelajaran || '',
      topik: draft.topik || '',
      fase: draft.fase || '',
      tujuan_pembelajaran: toMultilineText(draft.tujuan_pembelajaran),
      pemahaman_bermakna: toMultilineText(draft.pemahaman_bermakna),
      pertanyaan_pemantik: toMultilineText(draft.pertanyaan_pemantik),
      lkpd_tugas: draft.lkpd_tugas || '',
      soal_evaluasi: draft.soal_evaluasi || '',
      pengayaan: toMultilineText(draft.pengayaan),
      remedial: toMultilineText(draft.remedial),
      daftar_pustaka: toMultilineText(draft.daftar_pustaka),
      is_verified: draft.is_verified ?? false,
      content_status: normalizedStatus,
      sumber_regulasi: draft.sumber_regulasi || '',
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const executeSave = async (forcePublish: boolean = false) => {
    if (submitting) return;
    setFormError(null);

    const normMapel = formState.mata_pelajaran.toLowerCase().trim();
    const normTopik = formState.topik.toLowerCase().trim();

    if (!normMapel) { setFormError('Mata Pelajaran wajib diisi.'); return; }
    if (!normTopik) { setFormError('Topik wajib diisi.'); return; }
    if (!formState.lkpd_tugas.trim()) { setFormError('LKPD & Tugas wajib diisi.'); return; }
    if (!formState.soal_evaluasi.trim()) { setFormError('Soal Evaluasi wajib diisi.'); return; }

    // Strict Publication Validation for Admin (allows legitimate '...' fill-in-the-blank items)
    if (forcePublish) {
      const fullText = `${formState.tujuan_pembelajaran} ${formState.lkpd_tugas} ${formState.soal_evaluasi}`;
      if (PLACEHOLDER_REGEX.test(fullText)) {
        setFormError('Gagal mempublikasikan: Konten masih mengandung placeholder (TODO / TBD / placeholder / XXX / "isi di sini" / "nama sekolah").');
        return;
      }
    }

    // Saving as draft MUST keep is_verified = false
    const isVerified = forcePublish;
    const newStatus: ContentStatusValue = forcePublish
      ? 'verified'
      : formState.content_status === 'verified'
        ? 'draft_manual'
        : formState.content_status;

    setSubmitting(true);
    if (forcePublish) setIsPublishing(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();

      const payload = {
        mata_pelajaran: normMapel,
        topik: normTopik,
        fase: formState.fase ? formState.fase.toUpperCase().trim() : null,
        tujuan_pembelajaran: formState.tujuan_pembelajaran.split('\n').filter((s) => s.trim()),
        pemahaman_bermakna: formState.pemahaman_bermakna.split('\n').filter((s) => s.trim()),
        pertanyaan_pemantik: formState.pertanyaan_pemantik.split('\n').filter((s) => s.trim()),
        lkpd_tugas: formState.lkpd_tugas.trim(),
        soal_evaluasi: formState.soal_evaluasi.trim(),
        pengayaan: formState.pengayaan.split('\n').filter((s) => s.trim()),
        remedial: formState.remedial.split('\n').filter((s) => s.trim()),
        daftar_pustaka: formState.daftar_pustaka.split('\n').filter((s) => s.trim()),
        is_verified: isVerified,
        content_status: newStatus,
        sumber_regulasi: formState.sumber_regulasi.trim() || null,
        // reviewed_* hanya di-set saat benar-benar diterbitkan (verified),
        // bukan saat sekadar menyimpan draft.
        ...(newStatus === 'verified'
          ? {
              reviewed_by: user?.id || null,
              reviewed_at: new Date().toISOString(),
            }
          : {}),
      };

      if (editingId) {
        const { error } = await supabase.from('ref_boilerplate_topik').update(payload).eq('id', editingId);
        if (error) throw error;
        setData((prev) => prev.map((item) => (item.id === editingId ? { ...item, ...payload } : item)));
        showToast(
          'success',
          forcePublish ? 'Topik berhasil diverifikasi dan diterbitkan.' : 'Perubahan draft berhasil disimpan.'
        );
      } else {
        const { data: inserted, error } = await supabase
          .from('ref_boilerplate_topik')
          .insert([payload])
          .select('*')
          .single();
        if (error) throw error;
        if (inserted) {
          setData((prev) => [inserted, ...prev]);
        }
        showToast(
          'success',
          forcePublish ? 'Topik baru berhasil diterbitkan.' : 'Draft topik baru berhasil disimpan.'
        );
      }
      setIsModalOpen(false);
    } catch (e: unknown) {
      console.error('Gagal menyimpan ke server:', e);
      const message = e instanceof Error ? e.message : 'Gagal menyimpan data.';
      setFormError(message);
    } finally {
      setSubmitting(false);
      setIsPublishing(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    const { type, id } = confirmAction;
    if (pendingRowIds.has(id)) return;

    addPending(id);
    try {
      if (type === 'archive_topic') {
        // Soft-delete: ref_boilerplate_topik has no deleted_at/is_active column;
        // content_status='deprecated' is enforced by CHECK constraint & dual-sync trigger sets is_verified=false.
        const { error } = await supabase
          .from('ref_boilerplate_topik')
          .update({ content_status: 'deprecated', is_verified: false })
          .eq('id', id);
        if (error) throw error;
        setData((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, content_status: 'deprecated', is_verified: false } : item
          )
        );
        showToast('success', 'Topik berhasil diarsipkan (status: Deprecated).');
      } else if (type === 'cancel_job') {
        const { error } = await callModulAjarJobRpc('cancel_modul_ajar_ai_job', { p_job_id: id });
        if (error) throw error;
        showToast('success', 'Job AI berhasil dibatalkan.');
        void fetchAiJobs(0, false);
      } else if (type === 'retry_job') {
        const { error } = await callModulAjarJobRpc('retry_modul_ajar_ai_job', { p_job_id: id });
        if (error) throw error;
        showToast('success', 'Job AI dijadwalkan ulang untuk diproses.');
        void fetchAiJobs(0, false);
      }
      setConfirmAction(null);
    } catch (e: unknown) {
      console.error('Aksi gagal:', e);
      const message = e instanceof Error ? e.message : 'kesalahan tidak diketahui';
      showToast('error', `Gagal memproses aksi: ${message}`);
    } finally {
      removePending(id);
    }
  };

  const filteredData = data.filter((d) => {
    if (statusFilter !== 'semua') {
      if (statusFilter === 'verified') {
        const isRowVerified =
          d.content_status === 'verified' || (d.content_status == null && d.is_verified === true);
        if (!isRowVerified) return false;
      } else if (d.content_status !== statusFilter) {
        return false;
      }
    }

    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      return (
        (d.mata_pelajaran?.toLowerCase() || '').includes(q) ||
        (d.topik?.toLowerCase() || '').includes(q)
      );
    }
    return true;
  });

  const isConfirmPending = confirmAction ? pendingRowIds.has(confirmAction.id) : false;

  return (
    <div className="space-y-6 pb-20">
      {/* In-app Toast Notification */}
      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 p-4 rounded-xl border text-sm font-medium shadow-sm ${
            toast.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            aria-label="Tutup notifikasi"
            onClick={() => setToast(null)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center -m-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Table Topik & Templates */}
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-6">
        {fetchError && (
          <div
            role="alert"
            className="mb-4 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl text-xs font-semibold text-red-700 dark:text-red-300 flex items-center justify-between gap-2"
          >
            <span>{fetchError}</span>
            <button
              type="button"
              onClick={() => void fetchData()}
              className="min-h-[44px] px-3 text-red-700 dark:text-red-200 hover:underline shrink-0 font-bold"
            >
              Coba lagi
            </button>
          </div>
        )}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              Bank Konten Modul Ajar
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Kelola dan tinjau (review) draf Modul Ajar AI.
            </p>
          </div>

          <div className="flex gap-2 items-center flex-wrap">
            <div
              className="flex flex-wrap bg-slate-100 dark:bg-slate-800 p-1 rounded-lg gap-1"
              role="group"
              aria-label="Filter status konten"
            >
              {STATUS_FILTERS.map((f) => (
                <button
                  type="button"
                  key={f.id}
                  aria-pressed={statusFilter === f.id}
                  onClick={() => setStatusFilter(f.id)}
                  className={`min-h-[44px] sm:min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    statusFilter === f.id
                      ? 'bg-white text-brand-700 dark:bg-slate-700 dark:text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <label htmlFor="modul-ajar-search" className="sr-only">
                Cari mata pelajaran atau topik
              </label>
              <input
                id="modul-ajar-search"
                type="text"
                placeholder="Cari mapel / topik..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="min-h-[44px] pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white w-48 focus:ring-2 focus:ring-brand-500"
              />
              <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            </div>
            <button
              type="button"
              onClick={handleOpenCreate}
              className="min-h-[44px] px-4 py-2 bg-brand-600 text-white rounded-lg text-sm font-semibold hover:bg-brand-700 flex items-center gap-2"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Manual
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" aria-label="Tabel Bank Modul Ajar">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200">
              <tr>
                <th className="p-3 font-semibold rounded-tl-lg">Topik &amp; Mapel</th>
                <th className="p-3 font-semibold">Fase</th>
                <th className="p-3 font-semibold">Status Konten</th>
                <th className="p-3 font-semibold rounded-tr-lg w-40 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
              {loading ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto text-brand-500" aria-label="Memuat data" />
                  </td>
                </tr>
              ) : filteredData.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-slate-600 dark:text-slate-300">
                    Tidak ada data.
                  </td>
                </tr>
              ) : (
                filteredData.map((row) => {
                  const isRowPending = pendingRowIds.has(row.id);
                  const isDeprecated = row.content_status === 'deprecated';
                  return (
                    <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 group transition-colors">
                      <td className="p-3">
                        <div className="font-bold text-slate-800 dark:text-slate-100 capitalize">{row.topik}</div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 font-medium capitalize mt-0.5">
                          {row.mata_pelajaran}
                        </div>
                      </td>
                      <td className="p-3 text-slate-700 dark:text-slate-300 font-semibold">
                        {row.fase ? `Fase ${row.fase}` : 'Semua'}
                      </td>
                      <td className="p-3">
                        {row.content_status === 'verified' || (row.content_status == null && row.is_verified === true) ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Terverifikasi
                          </span>
                        ) : row.content_status === 'draft_ai' ? (
                          <div className="flex flex-col items-start gap-1">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> Review AI
                            </span>
                            <span className="text-xs text-slate-600 dark:text-slate-300 font-medium ml-1">
                              {row.generated_by_provider || 'Auto'} &bull;{' '}
                              {(() => {
                                const latencyMs = getGenerationMetadata(row.generation_metadata).latency_ms;
                                return latencyMs ? `${(latencyMs / 1000).toFixed(1)}s` : '-';
                              })()}
                            </span>
                          </div>
                        ) : row.content_status === 'in_review' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300">
                            <Activity className="w-3.5 h-3.5" aria-hidden="true" /> In Review
                          </span>
                        ) : row.content_status === 'rejected' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-300">
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" /> Ditolak
                          </span>
                        ) : isDeprecated ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                            <Archive className="w-3.5 h-3.5" aria-hidden="true" /> Deprecated
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" /> Draf Manual
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(row)}
                            disabled={isRowPending}
                            className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 text-brand-700 bg-brand-50 dark:bg-brand-900/30 dark:text-brand-300 rounded-lg hover:bg-brand-100 font-bold text-xs transition-colors disabled:opacity-50"
                          >
                            {row.content_status === 'draft_ai' ? 'Review & Terbitkan' : 'Edit'}
                          </button>
                          {!isDeprecated && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({
                                  type: 'archive_topic',
                                  id: row.id,
                                  label: row.topik || 'topik ini',
                                })
                              }
                              disabled={isRowPending}
                              aria-label={`Arsipkan topik ${row.topik}`}
                              title="Arsipkan (Deprecated)"
                              className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] flex items-center justify-center p-2 text-red-700 bg-red-50 dark:bg-red-900/30 dark:text-red-300 rounded-lg hover:bg-red-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {isRowPending ? (
                                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <Archive className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* AI Queue Monitor Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Activity className="w-5 h-5 text-brand-500" aria-hidden="true" />
            AI Background Jobs (Monitor)
          </h3>
          <button
            type="button"
            onClick={() => void fetchAiJobs(0, false)}
            disabled={loadingJobs}
            aria-label="Muat ulang antrian AI"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loadingJobs ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
        {jobsError && (
          <div
            role="alert"
            className="mb-3 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl text-xs font-semibold text-red-700 dark:text-red-300 flex items-center justify-between gap-2"
          >
            <span>{jobsError}</span>
            <button
              type="button"
              onClick={() => void fetchAiJobs(0, false)}
              className="min-h-[44px] px-3 text-red-700 dark:text-red-200 hover:underline shrink-0 font-bold"
            >
              Coba lagi
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs" aria-label="Tabel Antrean Generator Modul AI">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200">
              <tr>
                <th className="p-2.5">Fingerprint (Topik)</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5">Provider</th>
                <th className="p-2.5">Error Detail</th>
                <th className="p-2.5">Dibuat</th>
                <th className="p-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
              {loadingJobs ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="p-2.5"><div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-32" /></td>
                    <td className="p-2.5"><div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-16" /></td>
                    <td className="p-2.5"><div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-16" /></td>
                    <td className="p-2.5"><div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-24" /></td>
                    <td className="p-2.5"><div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-16" /></td>
                    <td className="p-2.5 text-right"><div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-12 ml-auto" /></td>
                  </tr>
                ))
              ) : aiJobs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-slate-600 dark:text-slate-300">
                    Antrian kosong.
                  </td>
                </tr>
              ) : (
                aiJobs.map((job) => {
                  const isJobPending = pendingRowIds.has(job.id);
                  return (
                    <tr key={job.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/20">
                      <td
                        className="p-2.5 font-mono text-xs text-slate-700 dark:text-slate-300 max-w-[180px] truncate"
                        title={job.request_fingerprint}
                      >
                        {job.request_fingerprint}
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold text-xs ${
                            job.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : job.status === 'failed'
                                ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                                : job.status === 'cancelled'
                                  ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          }`}
                        >
                          {job.status}
                        </span>
                      </td>
                      <td className="p-2.5 font-semibold text-slate-700 dark:text-slate-300">{job.provider || '-'}</td>
                      <td className="p-2.5 text-red-700 dark:text-red-300 max-w-[160px] truncate" title={job.error_detail ?? undefined}>
                        {job.error_detail || '-'}
                      </td>
                      <td className="p-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {new Date(job.created_at).toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="p-2.5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {['pending', 'processing', 'retry_wait'].includes(job.status) && (
                            <button
                              type="button"
                              disabled={isJobPending}
                              onClick={() =>
                                setConfirmAction({
                                  type: 'cancel_job',
                                  id: job.id,
                                  label: job.request_fingerprint || job.id,
                                })
                              }
                              className="min-h-[44px] sm:min-h-[32px] px-2 text-red-700 dark:text-red-300 hover:underline font-bold disabled:opacity-50"
                            >
                              {isJobPending ? 'Proses...' : 'Batal'}
                            </button>
                          )}
                          {['failed', 'cancelled'].includes(job.status) && (
                            <button
                              type="button"
                              disabled={isJobPending}
                              onClick={() =>
                                setConfirmAction({
                                  type: 'retry_job',
                                  id: job.id,
                                  label: job.request_fingerprint || job.id,
                                })
                              }
                              className="min-h-[44px] sm:min-h-[32px] px-2 text-brand-700 dark:text-brand-300 hover:underline font-bold disabled:opacity-50"
                            >
                              {isJobPending ? 'Proses...' : 'Coba Lagi'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {jobsHasMore && !loadingJobs && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              disabled={loadingMoreJobs}
              onClick={() => void fetchAiJobs(aiJobs.length, true)}
              className="flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 transition-colors"
            >
              {loadingMoreJobs && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {loadingMoreJobs ? 'Memuat...' : 'Muat Lebih Banyak'}
            </button>
          </div>
        )}
      </div>

      {/* Modal Edit / Create / Review */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => {
            if (!submitting) setIsModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modul-ajar-modal-title"
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-4 mb-4 dark:border-slate-800">
              <div>
                <h3
                  id="modul-ajar-modal-title"
                  className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2"
                >
                  {formState.content_status === 'draft_ai' ? (
                    <>
                      <Sparkles className="w-5 h-5 text-amber-500" aria-hidden="true" /> Tinjau &amp; Verifikasi Draft AI
                    </>
                  ) : editingId ? (
                    'Edit Topik Modul Ajar'
                  ) : (
                    'Tambah Topik Modul Ajar Baru'
                  )}
                </h3>
                {editingItemMetadata && formState.content_status === 'draft_ai' && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 font-medium flex gap-3">
                    <span>
                      Provider: <strong className="text-brand-600 dark:text-brand-400">{editingItemMetadata.provider}</strong>
                    </span>
                    <span>
                      Waktu Proses:{' '}
                      <strong>
                        {editingItemMetadata.latency ? (editingItemMetadata.latency / 1000).toFixed(2) + 's' : '-'}
                      </strong>
                    </span>
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Tutup modal editor"
                disabled={submitting}
                onClick={() => setIsModalOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-full transition-colors disabled:opacity-50"
              >
                <X className="w-5 h-5 text-slate-600 dark:text-slate-300" aria-hidden="true" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mb-4 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl text-xs font-semibold text-red-700 dark:text-red-300"
              >
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 max-h-[65vh] overflow-y-auto pr-2 text-sm pb-4 custom-scrollbar">
              {/* Kolom Kiri: Identitas & Capaian */}
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label
                      htmlFor="mb-mata-pelajaran"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1 uppercase tracking-wider"
                    >
                      Mata Pelajaran *
                    </label>
                    <input
                      id="mb-mata-pelajaran"
                      type="text"
                      required
                      value={formState.mata_pelajaran}
                      onChange={(e) => setFormState({ ...formState, mata_pelajaran: e.target.value })}
                      className="w-full p-2.5 border border-slate-200 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white font-medium"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="mb-fase"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1 uppercase tracking-wider"
                    >
                      Fase
                    </label>
                    <input
                      id="mb-fase"
                      type="text"
                      value={formState.fase}
                      onChange={(e) => setFormState({ ...formState, fase: e.target.value })}
                      className="w-full p-2.5 border border-slate-200 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white uppercase font-bold text-center"
                      maxLength={1}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="mb-topik"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1 uppercase tracking-wider"
                  >
                    Topik *
                  </label>
                  <input
                    id="mb-topik"
                    type="text"
                    required
                    value={formState.topik}
                    onChange={(e) => setFormState({ ...formState, topik: e.target.value })}
                    className="w-full p-2.5 border border-slate-200 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white font-bold"
                  />
                </div>

                <div>
                  <label
                    htmlFor="mb-tujuan-pembelajaran"
                    className="block text-xs font-bold text-brand-700 dark:text-brand-300 mb-1 flex items-center gap-1.5 bg-brand-50 dark:bg-brand-950/30 p-1.5 rounded-t-lg border-b border-brand-100 dark:border-brand-900/50"
                  >
                    Tujuan Pembelajaran (1 Baris per TP)
                  </label>
                  <textarea
                    id="mb-tujuan-pembelajaran"
                    rows={4}
                    value={formState.tujuan_pembelajaran}
                    onChange={(e) => setFormState({ ...formState, tujuan_pembelajaran: e.target.value })}
                    className="w-full p-2.5 border border-slate-200 rounded-b-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="mb-pemahaman-bermakna"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    Pemahaman Bermakna
                  </label>
                  <textarea
                    id="mb-pemahaman-bermakna"
                    rows={3}
                    value={formState.pemahaman_bermakna}
                    onChange={(e) => setFormState({ ...formState, pemahaman_bermakna: e.target.value })}
                    className="w-full p-2.5 border border-slate-200 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="mb-pertanyaan-pemantik"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    Pertanyaan Pemantik
                  </label>
                  <textarea
                    id="mb-pertanyaan-pemantik"
                    rows={3}
                    value={formState.pertanyaan_pemantik}
                    onChange={(e) => setFormState({ ...formState, pertanyaan_pemantik: e.target.value })}
                    className="w-full p-2.5 border border-slate-200 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                  />
                </div>
              </div>

              {/* Kolom Kanan: Tugas, Evaluasi, Tindak Lanjut */}
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="mb-lkpd"
                    className="block text-xs font-bold text-emerald-700 dark:text-emerald-300 mb-1 flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/30 p-1.5 rounded-t-lg border-b border-emerald-100 dark:border-emerald-900/50"
                  >
                    LKPD / Tugas Praktik *
                  </label>
                  <textarea
                    id="mb-lkpd"
                    rows={4}
                    required
                    value={formState.lkpd_tugas}
                    onChange={(e) => setFormState({ ...formState, lkpd_tugas: e.target.value })}
                    className="w-full p-2.5 border border-slate-200 rounded-b-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="mb-soal-evaluasi"
                    className="block text-xs font-bold text-emerald-700 dark:text-emerald-300 mb-1 flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/30 p-1.5 rounded-t-lg border-b border-emerald-100 dark:border-emerald-900/50"
                  >
                    Soal Evaluasi *
                  </label>
                  <textarea
                    id="mb-soal-evaluasi"
                    rows={4}
                    required
                    value={formState.soal_evaluasi}
                    onChange={(e) => setFormState({ ...formState, soal_evaluasi: e.target.value })}
                    className="w-full p-2.5 border border-slate-200 rounded-b-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="mb-pengayaan"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1"
                    >
                      Pengayaan
                    </label>
                    <textarea
                      id="mb-pengayaan"
                      rows={3}
                      value={formState.pengayaan}
                      onChange={(e) => setFormState({ ...formState, pengayaan: e.target.value })}
                      className="w-full p-2.5 border border-slate-200 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="mb-remedial"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1"
                    >
                      Remedial
                    </label>
                    <textarea
                      id="mb-remedial"
                      rows={3}
                      value={formState.remedial}
                      onChange={(e) => setFormState({ ...formState, remedial: e.target.value })}
                      className="w-full p-2.5 border border-slate-200 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="mb-sumber-regulasi"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1"
                  >
                    Sumber / Regulasi
                  </label>
                  <input
                    id="mb-sumber-regulasi"
                    type="text"
                    value={formState.sumber_regulasi}
                    onChange={(e) => setFormState({ ...formState, sumber_regulasi: e.target.value })}
                    className="w-full p-2.5 border border-slate-200 rounded-lg dark:bg-slate-800 dark:border-slate-700 dark:text-white text-xs"
                    placeholder="Contoh: Kemenag 2025"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 border-t pt-5 mt-2 dark:border-slate-800">
              <div className="flex items-center gap-3">
                {formState.content_status === 'draft_ai' && (
                  <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                    Draft ini membutuhkan verifikasi sebelum diterbitkan.
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2 justify-end">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setIsModalOpen(false)}
                  className="min-h-[44px] px-5 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
                >
                  Batal
                </button>

                {formState.content_status !== 'verified' && (
                  <button
                    type="button"
                    onClick={() => void executeSave(false)}
                    disabled={submitting || isPublishing}
                    className="min-h-[44px] px-5 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex items-center gap-2 disabled:opacity-60"
                  >
                    {submitting && !isPublishing ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : null}
                    Simpan (Draft)
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void executeSave(true)}
                  disabled={submitting || isPublishing}
                  className="min-h-[44px] px-6 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-bold hover:bg-emerald-700 shadow-sm shadow-emerald-500/20 transition-all flex items-center gap-2 disabled:opacity-60"
                >
                  {isPublishing ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  )}
                  Verifikasi &amp; Terbitkan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal (replaces window.confirm) */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!isConfirmPending) setConfirmAction(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modul-ajar-confirm-title"
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <h3
                id="modul-ajar-confirm-title"
                className="text-lg font-bold text-slate-900 dark:text-white"
              >
                {confirmAction.type === 'archive_topic'
                  ? 'Arsipkan Topik Modul Ajar?'
                  : confirmAction.type === 'cancel_job'
                    ? 'Batalkan Job AI?'
                    : 'Ulangi Pemrosesan Job AI?'}
              </h3>
              <button
                type="button"
                aria-label="Tutup dialog konfirmasi"
                disabled={isConfirmPending}
                onClick={() => setConfirmAction(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center -m-2 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-5">
              {confirmAction.type === 'archive_topic' ? (
                <>
                  Topik <strong className="text-slate-900 dark:text-white">&ldquo;{confirmAction.label}&rdquo;</strong>{' '}
                  akan dinonaktifkan (status berubah menjadi <strong>Deprecated</strong> dan <code>is_verified</code> disetel ke <code>false</code>). Data tetap tersimpan dan dapat ditinjau kembali.
                </>
              ) : confirmAction.type === 'cancel_job' ? (
                <>
                  Job AI <strong className="font-mono text-xs">{confirmAction.label}</strong> akan dibatalkan.
                </>
              ) : (
                <>
                  Job AI <strong className="font-mono text-xs">{confirmAction.label}</strong> akan dimasukkan kembali ke antrian pemrosesan.
                </>
              )}
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={isConfirmPending}
                onClick={() => setConfirmAction(null)}
                className="min-h-[44px] px-5 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isConfirmPending}
                onClick={() => void executeConfirmedAction()}
                className={`min-h-[44px] flex items-center justify-center gap-2 px-5 py-2.5 text-white rounded-xl text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed ${
                  confirmAction.type === 'retry_job'
                    ? 'bg-brand-600 hover:bg-brand-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {isConfirmPending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {confirmAction.type === 'archive_topic'
                  ? 'Ya, Arsipkan'
                  : confirmAction.type === 'cancel_job'
                    ? 'Ya, Batalkan'
                    : 'Ya, Ulangi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
