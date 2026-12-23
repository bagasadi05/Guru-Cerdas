import { supabase } from './supabase';
import type { Database, Json } from './database.types';
import { resolveModelId } from './modelIdResolver';
import { normalizeSoalEvaluasi, type AiModulAjarContent } from './modulAjarAiGenerator';

export type BoilerplateAiKontenJson = Partial<AiModulAjarContent> & {
  materi?: string;
};

export interface RefBoilerplateTopik {
  id: string;
  mata_pelajaran: string;
  topik: string;
  fase: string | null;
  tujuan_pembelajaran: string[];
  pemahaman_bermakna: string[];
  pertanyaan_pemantik: string[];
  lkpd_tugas: string;
  soal_evaluasi: string;
  pengayaan: string[];
  remedial: string[];
  daftar_pustaka: string[];
  is_verified: boolean;
  sumber_regulasi: string | null;
  konten_json?: BoilerplateAiKontenJson | null;
}

export interface RefSintaksKegiatan {
  id: string;
  model_id: string;
  urutan: number;
  nama_langkah: string;
  kegiatan_guru: string;
  kegiatan_siswa: string;
  estimasi_menit_persen: number;
}

export interface RefRubrikTemplate {
  id: string;
  kategori: string;
  kriteria: string;
  sangat_baik: string;
  baik: string;
  cukup: string;
  perlu_bimbingan: string;
  urutan: number;
}

export interface RefTemaKbc {
  id: string;
  nama_tema: string;
  deskripsi: string;
  tujuan: string;
  urutan: number;
}

export interface RefMateriInsersi {
  id: string;
  tema_id: string;
  konten: string;
  konteks_penggunaan: string;
  frasa_tp: string;
}

export interface RefBankTpIktp {
  id: string;
  cp_id: string;
  tujuan_pembelajaran: string;
  iktp: string[];
  is_verified: boolean;
}

export interface RefModelPembelajaran {
  id: string;
  nama_model: string;
  sintaks_inti: string[];
  kategori: string;
  sumber: string;
  kelebihan: string[];
  kekurangan: string[];
  cocok_untuk: string[];
  ref_sintaks_kegiatan?: RefSintaksKegiatan[];
}

type RawBoilerplateRow = Database['public']['Tables']['ref_boilerplate_topik']['Row'];

function toStringArray(value: Json | null | undefined): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

function unpackBoilerplate(item: RawBoilerplateRow | null | undefined): RefBoilerplateTopik | null {
  if (!item) return null;
  const parsedKontenJson =
    item.konten_json && typeof item.konten_json === 'object' && !Array.isArray(item.konten_json)
      ? (item.konten_json as BoilerplateAiKontenJson)
      : null;
  const result: RefBoilerplateTopik = {
    id: item.id,
    mata_pelajaran: item.mata_pelajaran,
    topik: item.topik,
    fase: item.fase,
    tujuan_pembelajaran: toStringArray(item.tujuan_pembelajaran),
    pemahaman_bermakna: toStringArray(item.pemahaman_bermakna),
    pertanyaan_pemantik: toStringArray(item.pertanyaan_pemantik),
    lkpd_tugas: item.lkpd_tugas,
    soal_evaluasi: item.soal_evaluasi,
    pengayaan: toStringArray(item.pengayaan),
    remedial: toStringArray(item.remedial),
    daftar_pustaka: toStringArray(item.daftar_pustaka),
    is_verified: Boolean(item.is_verified),
    sumber_regulasi: item.sumber_regulasi,
    konten_json: parsedKontenJson,
  };
  if (parsedKontenJson) {
    const ai = parsedKontenJson;
    if (result.tujuan_pembelajaran.length === 0) {
      result.tujuan_pembelajaran = ai.tujuanPembelajaran || [];
    }
    if (result.pemahaman_bermakna.length === 0) {
      result.pemahaman_bermakna = ai.pemahamanBermakna || [];
    }
    if (result.pertanyaan_pemantik.length === 0) {
      result.pertanyaan_pemantik = ai.pertanyaanPemantik || [];
    }
    if (!result.lkpd_tugas || result.lkpd_tugas.trim() === '') {
      result.lkpd_tugas = ai.lkpdTugas || '';
    }
    if (!result.soal_evaluasi || result.soal_evaluasi.trim() === '') {
      result.soal_evaluasi = normalizeSoalEvaluasi(ai.soalEvaluasi);
    }
    if (result.pengayaan.length === 0) {
      result.pengayaan = ai.pengayaan || [];
    }
    if (result.remedial.length === 0) {
      result.remedial = ai.remedial || [];
    }
    if (result.daftar_pustaka.length === 0) {
      result.daftar_pustaka = ai.daftarPustaka || [];
    }
  }
  return result;
}

const ALLOWED_FASE = new Set(['A', 'B', 'C']);

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function withLimit<T>(query: T, max: number): T {
  const candidate = query as { limit?: (n: number) => T };
  return typeof candidate.limit === 'function' ? candidate.limit(max) : query;
}

function buildBoilerplateVisibilityFilter(fase?: string): string {
  const normalizedFase = fase?.trim().toUpperCase();
  const safeFase = normalizedFase && ALLOWED_FASE.has(normalizedFase) ? normalizedFase : undefined;
  const verifiedCore = 'content_status.eq.verified,and(is_verified.eq.true,content_status.is.null)';
  return safeFase
    ? `and(or(${verifiedCore}),or(fase.eq.${safeFase},fase.is.null))`
    : verifiedCore;
}

export const modulAjarContentService = {
  // 0. Get Learning Models from DB
  async getLearningModels(): Promise<RefModelPembelajaran[]> {
    const query = withLimit(
      supabase
        .from('ref_model_pembelajaran')
        .select('*, ref_sintaks_kegiatan(*)')
        .order('nama_model', { ascending: true }),
      100,
    );
    const { data, error } = await query;

    if (error) {
      console.error('[getLearningModels] Query gagal:', error);
      throw new Error(`Gagal memuat model pembelajaran: ${error.message}`);
    }
    return (data ?? []) as unknown as RefModelPembelajaran[];
  },
  // 1a. Get Topik Recommendations
  async getTopikRecommendations(mapel: string): Promise<string[]> {
    const normMapel = mapel.toLowerCase().trim();
    if (!normMapel) return [];

    const escapedMapel = escapeLikePattern(normMapel);
    const query = withLimit(
      supabase
        .from('ref_boilerplate_topik')
        .select('topik')
        .ilike('mata_pelajaran', `%${escapedMapel}%`)
        .eq('content_status', 'verified'),
      100,
    );
    const { data, error } = await query;

    if (error) {
      console.error('[getTopikRecommendations] Query gagal:', error);
      throw new Error(`Gagal memuat rekomendasi topik: ${error.message}`);
    }
    if (data && data.length > 0) {
      return Array.from(new Set(data.map((d) => d.topik)));
    }

    // Fallback topic recommendations if DB has no verified topics for this subject yet
    const FALLBACK_RECOMMENDATIONS: Record<string, string[]> = {
      'matematika': ['penjumlahan', 'pengurangan', 'perkalian', 'pembagian', 'pecahan'],
      'bahasa indonesia': ['kosa kata baru', 'kalimat efektif', 'karangan narasi', 'puisi anak'],
      'ipas': ['fotosintesis', 'wujud zat', 'panca indra', 'ekosistem', 'gaya dan gerak'],
      'pendidikan pancasila': ['simbol pancasila', 'hak dan kewajiban', 'musyawarah', 'bhinneka tunggal ika'],
      'bahasa inggris': ['greetings', 'family and friends', 'numbers', 'daily activities'],
      'bahasa jawa': ['unggah ungguh basa', 'tembang dolanan', 'aksara jawa'],
      'akidah akhlak': ['asmaul husna', 'adab orang tua dan guru', 'akhlak terpuji'],
      'al-qur\'an hadis': ['surah pendek', 'hadis kebersihan', 'tajwid dasar'],
      'fikih': ['wudhu dan tayamum', 'shalat fardhu', 'puasa ramadhan'],
      'sejarah kebudayaan islam': ['kisah nabi muhammad saw', 'walisongo'],
      'bahasa arab': ['perkenalan', 'peralatan sekolah'],
      'tik': ['pengenalan komputer', 'etika berinternet']
    };

    for (const [key, topics] of Object.entries(FALLBACK_RECOMMENDATIONS)) {
      if (key.includes(normMapel) || normMapel.includes(key)) {
        return topics;
      }
    }
    return [];
  },

  // 1b. Get Boilerplate Topik (Exact match first, then partial)
  async getBoilerplate(mapel: string, topik: string, fase?: string): Promise<RefBoilerplateTopik | null> {
    const normMapel = mapel.toLowerCase().trim();
    const normTopik = topik.toLowerCase().trim();
    const visibilityFilter = buildBoilerplateVisibilityFilter(fase);

    // Hanya konten yang sudah di-review/verified yang boleh dipakai guru lain.
    // Draf (draft_ai/draft_manual) milik guru lain tidak boleh bocor sebagai
    // boilerplate sebelum admin meninjau (alur Bank Bersama).
    // Baris lama (pra-pipeline AI) hanya punya is_verified=true tanpa content_status —
    // tangkap keduanya agar konten verified tidak "hilang" dari guru.
    // Predikat fase dikelompokkan dengan AND(...) agar tidak membocorkan baris belum verified.
    const query = withLimit(
      supabase
        .from('ref_boilerplate_topik')
        .select('*')
        .eq('mata_pelajaran', normMapel)
        .eq('topik', normTopik)
        .or(visibilityFilter),
      20,
    );

    // Cek error! Query yang gagal (RLS/network/kolom hilang) TIDAK boleh
    // disamakan dengan "bank kosong" — nanti UI menyesatkan guru.
    const { data: exactMatches, error: exactError } = await query;
    if (exactError) {
      console.error('[getBoilerplate] Query exact gagal:', exactError);
      throw new Error(`Gagal membaca bank konten: ${exactError.message}`);
    }
    if (exactMatches && exactMatches.length > 0) {
      const specificMatch = exactMatches.find((item) => item.fase === fase);
      return unpackBoilerplate(specificMatch || exactMatches[0]);
    }

    // Fallback ilike dengan escaping karakter wildcard LIKE
    const escapedMapel = escapeLikePattern(normMapel);
    const escapedTopik = escapeLikePattern(normTopik);
    const fallbackQuery = withLimit(
      supabase
        .from('ref_boilerplate_topik')
        .select('*')
        .ilike('mata_pelajaran', `%${escapedMapel}%`)
        .ilike('topik', `%${escapedTopik}%`)
        .or(visibilityFilter),
      20,
    );

    const { data: partialMatches, error: partialError } = await fallbackQuery;
    if (partialError) {
      console.error('[getBoilerplate] Query fallback gagal:', partialError);
      throw new Error(`Gagal membaca bank konten: ${partialError.message}`);
    }
    if (partialMatches && partialMatches.length > 0) {
      const specificPartialMatch = partialMatches.find((item) => item.fase === fase);
      return unpackBoilerplate(specificPartialMatch || partialMatches[0]);
    }

    return null;
  },

  // 2. Get Sintaks Kegiatan with Interpolation
  async getSintaksKegiatan(modelId: string, placeholders: { topik: string; mapel: string; kelas: string }): Promise<RefSintaksKegiatan[]> {
    // UI legacy slug ('pbl') must be resolved to the real uuid PK, otherwise
    // PostgREST rejects it: invalid input syntax for type uuid (HTTP 400).
    const resolvedId = await resolveModelId(modelId);
    if (!resolvedId) return [];
    const query = withLimit(
      supabase
        .from('ref_sintaks_kegiatan')
        .select('*')
        .eq('model_id', resolvedId)
        .order('urutan', { ascending: true }),
      50,
    );
    const { data, error } = await query;

    if (error) {
      console.error('[getSintaksKegiatan] Query gagal:', error);
      throw new Error(`Gagal memuat sintaks kegiatan: ${error.message}`);
    }
    if (!data) return [];

    return data.map((item) => {
      let kegiatanGuru = item.kegiatan_guru;
      let kegiatanSiswa = item.kegiatan_siswa;

      // Interpolate {topik}, {mapel}, {kelas}
      for (const [key, value] of Object.entries(placeholders)) {
        const regex = new RegExp(`{${key}}`, 'gi');
        kegiatanGuru = kegiatanGuru.replace(regex, value);
        kegiatanSiswa = kegiatanSiswa.replace(regex, value);
      }
      return { ...item, kegiatan_guru: kegiatanGuru, kegiatan_siswa: kegiatanSiswa } as RefSintaksKegiatan;
    });
  },

  // 3. Get Rubrik Templates
  async getRubrikTemplates(kategori: string): Promise<RefRubrikTemplate[]> {
    const query = withLimit(
      supabase
        .from('ref_rubrik_template')
        .select('*')
        .eq('kategori', kategori)
        .order('urutan', { ascending: true }),
      50,
    );
    const { data, error } = await query;
    if (error) {
      console.error('[getRubrikTemplates] Query gagal:', error);
      throw new Error(`Gagal memuat template rubrik: ${error.message}`);
    }
    return (data ?? []) as unknown as RefRubrikTemplate[];
  },

  // 4. Get Tema KBC
  async getTemaKbc(): Promise<RefTemaKbc[]> {
    const query = withLimit(
      supabase.from('ref_tema_kbc').select('*').order('urutan', { ascending: true }),
      50,
    );
    const { data, error } = await query;
    if (error) {
      console.error('[getTemaKbc] Query gagal:', error);
      throw new Error(`Gagal memuat tema KBC: ${error.message}`);
    }
    return (data ?? []) as unknown as RefTemaKbc[];
  },

  // 5. Get Materi Insersi by Tema
  async getMateriInsersi(temaId: string): Promise<RefMateriInsersi[]> {
    const query = withLimit(
      supabase.from('ref_materi_insersi').select('*').eq('tema_id', temaId),
      100,
    );
    const { data, error } = await query;
    if (error) {
      console.error('[getMateriInsersi] Query gagal:', error);
      throw new Error(`Gagal memuat materi insersi: ${error.message}`);
    }
    return (data ?? []) as unknown as RefMateriInsersi[];
  },

  // 6. Get Bank TP & IKTP
  async getBankTp(cpId: string): Promise<RefBankTpIktp[]> {
    const query = withLimit(
      supabase.from('ref_bank_tp_iktp').select('*').eq('cp_id', cpId),
      100,
    );
    const { data, error } = await query;
    if (error) {
      console.error('[getBankTp] Query gagal:', error);
      throw new Error(`Gagal memuat bank TP & IKTP: ${error.message}`);
    }
    return (data ?? []) as unknown as RefBankTpIktp[];
  }
};
