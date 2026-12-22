import { aiArtifactScope } from '../utils/aiArtifactScope';
import { throwIfAborted } from '../../../../lib/aiRequestPolicy';
import type { FieldOrigin } from './useModulAjarForm';
import { useRef, useState } from 'react';
import { supabase } from '../../../../services/supabase';
import { modulAjarContentService } from '../../../../services/modulAjarContentService';
import { resolveModelId } from '../../../../services/modelIdResolver';
import {
  generateModulAjarAiContent,
  normalizeSoalEvaluasi,
  type AiModulAjarContent,
} from '../../../../services/modulAjarAiGenerator';
import type { RefBoilerplateTopik } from '../../../../services/modulAjarContentService';
import { resolveLearningSyntax } from '../utils/syntaxResolver';
import { buildHtmlTemplate } from '../utils/templates/teacherHtmlTemplate';
import { FormState, RubrikRow } from '../types';
import type { Json } from '../../../../services/database.types';
import type { ContentField, ContentValues } from './useModulAjarForm';
import { buildAiPromptContext } from '../utils/aiPromptContext';

/** A row of the Kegiatan Inti table. */
interface ScenarioRow {
  name: string;
  fase: string;
  kegiatanGuru: string;
  kegiatanSiswa: string;
  alokasiWaktu?: string;
  pertemuan?: number;
}

/** AI output as it reaches the page; models use several names for the same parts. */
type AiDraftOutput = Partial<AiModulAjarContent> & {
  kegiatanInti?: object[];
  konteksSintaks?: object[];
  _resolvedSyntax?: ReturnType<typeof resolveLearningSyntax>;
  materiAjar?: string;
  glosarium?: string[];
  asesmenKeterampilan?: string;
  asesmenPengetahuan?: string;
};

/** Bank rows may carry these columns; the shared type does not list them. */
type BoilerplateRow = RefBoilerplateTopik & { capaian_pembelajaran?: string; kompetensi_awal?: string };

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Maps a scenario step in any of the spellings models and the bank use. */
const toScenarioRow = (step: object, idx: number): ScenarioRow => {
  const s = step as Record<string, unknown>;
  const name = text(s.name) || text(s.fase) || (s.urutan ? `Langkah ${s.urutan}` : `Langkah ${idx + 1}`);
  return {
    name,
    fase: name,
    kegiatanGuru: text(s.guru) || text(s.kegiatanGuru) || text(s.kegiatan_guru),
    kegiatanSiswa: text(s.siswa) || text(s.kegiatanSiswa) || text(s.kegiatan_siswa),
    alokasiWaktu: text(s.alokasiWaktu),
    pertemuan: typeof s.pertemuan === 'number' ? s.pertemuan : undefined,
  };
};

const fromResolvedSyntax = (syntax: ReturnType<typeof resolveLearningSyntax>): ScenarioRow[] =>
  syntax.steps.map((s) => ({
    name: s.name,
    fase: s.name,
    kegiatanGuru: s.teacherActivity,
    kegiatanSiswa: s.studentActivity,
  }));

const splitLines = (value: string | undefined, sep: string) =>
  (value || '').split(sep).map((line) => line.trim()).filter(Boolean);

/** Adds the KBC insertion phrase to each objective once, also on regenerate. */
const withMateriInsersi = (tujuan: string[], formState: FormState): string[] => {
  const frasa = formState.isKbcIntegrated ? formState.materiInsersi.trim() : '';
  if (!frasa) return tujuan;
  return tujuan.map((tp) => (tp.includes(`(${frasa})`) ? tp : `${tp.replace(/\.$/, '')} (${frasa}).`));
};

/** Topic-specific rubric used when the teacher picked none. Never stored in form state. */
const buildDefaultRubric = (formState: FormState): RubrikRow[] => {
  const topicLabel = formState.topik || formState.mataPelajaran || 'Materi Pembelajaran';
  const isKbc = formState.isKbcIntegrated || formState.curriculumApproach === 'Berbasis Cinta';
  const normModel = (formState.modelPembelajaran || '').toLowerCase();
  const metode = formState.metodePembelajaran || [];
  return [
    {
      kriteria: `1. Penguasaan Konsep & Nalar Kritis (${topicLabel})`,
      sangatBaik: `Mampu menjelaskan konsep esensial ${topicLabel} secara komprehensif, logis, dan menghubungkannya dengan contoh konkret kehidupan nyata secara mandiri.`,
      baik: `Mampu menjelaskan konsep dasar ${topicLabel} dengan benar dan memberikan contoh relevan dengan sedikit bimbingan guru.`,
      cukup: `Memahami sebagian konsep ${topicLabel}, namun masih memerlukan arahan saat menyelesaikan latihan pemecahan masalah.`,
      perluBimbingan: `Belum menguasai konsep dasar ${topicLabel} dan memerlukan bimbingan intensif serta scaffolding berkelanjutan.`,
    },
    {
      kriteria: normModel.includes('project')
        ? `2. Kreativitas & Kualitas Produk Proyek`
        : normModel.includes('problem')
          ? `2. Kemampuan Pemecahan Masalah & Penyelidikan`
          : normModel.includes('discovery') || normModel.includes('inquiry')
            ? `2. Keterampilan Observasi & Pengolahan Data`
            : `2. Keterampilan Eksplorasi & Pengerjaan LKPD`,
      sangatBaik: normModel.includes('project')
        ? `Menghasilkan karya/produk ${topicLabel} yang sangat rapi, kreatif, solutif, dan selesai tepat waktu sesuai jadwal perancangan.`
        : `Mampu merumuskan alternatif pemecahan masalah ${topicLabel} secara sistematis, mendalam, dan logis pada lembar kerja.`,
      baik: normModel.includes('project')
        ? `Menghasilkan produk ${topicLabel} yang baik, rapi, dan sesuai dengan kriteria yang ditentukan bersama kelompok.`
        : `Mampu mengidentifikasi dan menyelesaikan masalah ${topicLabel} pada LKPD dengan langkah-langkah yang tepat.`,
      cukup: normModel.includes('project')
        ? `Menghasilkan produk ${topicLabel} namun masih membutuhkan penyempurnaan pada aspek kerapian atau fungsi.`
        : `Mampu menyelesaikan sebagian masalah ${topicLabel} pada LKPD dengan arahan bertahap dari guru.`,
      perluBimbingan: normModel.includes('project')
        ? `Produk ${topicLabel} belum selesai atau belum memenuhi kriteria minimal, memerlukan pendampingan teknis penuh.`
        : `Kesulitan menyelesaikan langkah pemecahan masalah ${topicLabel} di LKPD dan memerlukan bimbingan langsung.`,
    },
    {
      kriteria: metode.includes('Eksperimen')
        ? `3. Keterampilan Praktik / Eksperimen Alat Peraga`
        : metode.includes('Role Playing')
          ? `3. Penghayatan Peran & Komunikasi Ekspresif`
          : `3. Keaktifan Kolaborasi & Presentasi Kelompok`,
      sangatBaik: metode.includes('Eksperimen')
        ? `Sangat terampil memanipulasi alat peraga ${topicLabel}, mematuhi prosedur kerja dengan disiplin, dan mencatat data secara akurat.`
        : `Sangat aktif berdiskusi, menghargai pendapat rekan kelompok, dan menyampaikan hasil karya ${topicLabel} dengan percaya diri dan komunikatif.`,
      baik: metode.includes('Eksperimen')
        ? `Mampu menggunakan alat peraga ${topicLabel} sesuai prosedur keselamatan dan mencatat data pengamatan dengan baik.`
        : `Aktif bekerja sama dalam kelompok dan mampu mempresentasikan hasil diskusi ${topicLabel} dengan jelas dan santun.`,
      cukup: metode.includes('Eksperimen')
        ? `Dapat menggunakan alat peraga ${topicLabel} namun masih ragu dalam prosedur pengamatan.`
        : `Cukup terlibat dalam kerja kelompok, namun masih pasif saat sesi berbagi dan presentasi di depan kelas.`,
      perluBimbingan: metode.includes('Eksperimen')
        ? `Belum mampu mengoperasikan alat peraga ${topicLabel} secara mandiri dan membutuhkan bimbingan langsung guru.`
        : `Kurang berpartisipasi dalam diskusi kelompok dan membutuhkan dorongan motivasi berkelanjutan.`,
    },
    {
      kriteria: isKbc
        ? `4. Karakter Kasih Sayang & Akhlak Mulia (Panca Cinta)`
        : `4. Sikap Gotong Royong & Mandiri (Profil Pelajar Pancasila)`,
      sangatBaik: isKbc
        ? `Selalu menunjukkan sikap saling mengasihi, peduli, tolong-menolong, dan bertutur kata santun kepada sesama teman serta guru selama proses belajar.`
        : `Selalu menunjukkan inisiatif mandiri, bekerja sama dengan tulus tanpa membeda-bedakan teman, dan bertanggung jawab penuh atas tugasnya.`,
      baik: isKbc
        ? `Menunjukkan sikap ramah, peduli, dan bekerja sama dengan baik bersama rekan sekelompok.`
        : `Mampu bekerja sama dengan baik dan menyelesaikan tanggung jawab tugas yang diberikan dengan tertib.`,
      cukup: isKbc
        ? `Cukup peduli terhadap teman, namun sesekali masih perlu diingatkan untuk menjaga sikap saling menghormati di kelas.`
        : `Cukup bekerja sama, namun terkadang masih bergantung pada inisiatif anggota kelompok lain.`,
      perluBimbingan: isKbc
        ? `Perlu pembiasaan intensif dalam menumbuhkan empati, keikhlasan, dan kasih sayang di lingkungan belajar.`
        : `Belum menunjukkan sikap kerja sama aktif dan memerlukan pendampingan pembiasaan karakter berkelanjutan.`,
    },
  ];
};

interface GeneratorProps {
  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  user: { id: string } | null | undefined;
  models: Array<{ id: string; nama_model?: string; sintaks_inti?: string[] }>;
  t: { lessonPlan: { validateSubject: string; saveSuccess: string; saveFailed: string } };
  isAiEnabled: boolean;
  logoBase64: string;
  fetchHistory: () => void;
  setGeneratedDocument: (doc: string) => void;
  /** Receives the inserted `lesson_plans.id` and the form the document was built from. */
  onDocumentSaved?: (lessonPlanId: string, builtFrom: FormState) => void;
  setAiCacheWarning: (warning: string | null) => void;
  /** True when a content field holds the teacher's own text (see useModulAjarForm). */
  isFieldOwnedByTeacher?: (field: ContentField) => boolean;
  /** Writes generated content back to fields the teacher does not own. */
  applyGeneratedContent?: (values: ContentValues) => void;
  getFieldOrigins?: () => Partial<Record<ContentField, FieldOrigin>>;
  notify?: { success: (message: string) => void; error: (message: string) => void };
}

export const useModulAjarGenerator = ({
  formState,
  setFormState,
  user,
  models,
  t,
  isAiEnabled,
  logoBase64,
  fetchHistory,
  setGeneratedDocument,
  onDocumentSaved,
  setAiCacheWarning,
  isFieldOwnedByTeacher,
  applyGeneratedContent,
  getFieldOrigins,
  notify,
}: GeneratorProps) => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAiGenerating, setIsAiGenerating] = useState(false);
  const submittingRef = useRef(false);

  const showSuccess = (message: string) => (notify ? notify.success(message) : alert(message));
  const showError = (message: string) => (notify ? notify.error(message) : alert(message));
  const isOwned = (field: ContentField) =>
    isFieldOwnedByTeacher
      ? isFieldOwnedByTeacher(field)
      : String(formState[field] ?? '').trim() !== '';
  const writeBack = (values: ContentValues) => {
    if (applyGeneratedContent) {
      applyGeneratedContent(values);
    } else {
      setFormState((prev) => ({ ...prev, ...values }));
    }
  };

  const generateManualModulAjar = async () => {
    if (!formState.mataPelajaran || !formState.topik) {
      showError(t.lessonPlan.validateSubject);
      return;
    }
    if (!user) {
      showError('Sesi login tidak ditemukan. Muat ulang halaman lalu coba lagi.');
      return;
    }
    if (submittingRef.current || isSubmitting) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    setAiCacheWarning(null);

    try {
      let bp: BoilerplateRow | null = await modulAjarContentService.getBoilerplate(
        formState.mataPelajaran,
        formState.topik,
        formState.fase,
      );

      let aiGeneratedData: AiModulAjarContent | null = null;

      if (!bp && isAiEnabled) {
        setIsAiGenerating(true);
        try {
          const aiContent = await generateModulAjarAiContent(
            formState.mataPelajaran,
            formState.topik,
            formState.fase,
            formState.modelPembelajaran,
            formState.metodePembelajaran,
            (msg) => setAiCacheWarning(msg),
            buildAiPromptContext(
              formState,
              isOwned('manualTujuanPembelajaran') ? formState.manualTujuanPembelajaran : '',
              models.find(model => model.id === formState.selectedModelId || model.nama_model === formState.modelPembelajaran)?.sintaks_inti,
              isOwned,
            ),
          );
          aiGeneratedData = aiContent;
          bp = {
            id: '',
            mata_pelajaran: formState.mataPelajaran,
            topik: formState.topik,
            fase: formState.fase,
            tujuan_pembelajaran: aiContent.tujuanPembelajaran,
            pemahaman_bermakna: aiContent.pemahamanBermakna,
            pertanyaan_pemantik: aiContent.pertanyaanPemantik,
            lkpd_tugas: aiContent.lkpdTugas,
            soal_evaluasi: aiContent.soalEvaluasi,
            pengayaan: aiContent.pengayaan,
            remedial: aiContent.remedial,
            daftar_pustaka: aiContent.daftarPustaka,
            is_verified: false,
            sumber_regulasi: null,
            konten_json: aiContent,
          };
        } catch (aiErr: unknown) {
          console.warn(
            '[AI Fallback] AI generation failed, continuing with template:',
            aiErr instanceof Error ? aiErr.message : aiErr,
          );
          setAiCacheWarning(
            'AI gagal menghasilkan konten. Modul dibuat dengan template generik — periksa koneksi/kuota AI lalu coba lagi.',
          );
        } finally {
          setIsAiGenerating(false);
        }
      }

      let modelIdToUse = formState.selectedModelId;
      const selectedModelObj = models.find(
        (m) => m.id === modelIdToUse || m.nama_model === formState.modelPembelajaran,
      );
      if (selectedModelObj) {
        modelIdToUse = selectedModelObj.id;
      } else {
        // Slug fallback (static catalog id seperti 'pbl') — resolve ke UUID DB.
        modelIdToUse = (await resolveModelId(modelIdToUse)) || modelIdToUse;
      }

      const sintaksList = modelIdToUse
        ? await modulAjarContentService.getSintaksKegiatan(modelIdToUse, {
            topik: formState.topik,
            mapel: formState.mataPelajaran,
            kelas: formState.kelas,
          })
        : [];

      let kegiatanIntiData: ScenarioRow[] = [];
      const aiSteps: unknown =
        aiGeneratedData?.skenarioPembelajaran || bp?.konten_json?.skenarioPembelajaran;

      if (Array.isArray(aiSteps) && aiSteps.length > 0) {
        kegiatanIntiData = aiSteps.map(toScenarioRow);
      } else {
        const resolvedSyntax = resolveLearningSyntax(
          sintaksList,
          selectedModelObj?.sintaks_inti,
          formState.modelPembelajaran,
          formState.metodePembelajaran,
          formState.topik,
          formState.mataPelajaran,
        );

        kegiatanIntiData = fromResolvedSyntax(resolvedSyntax);
      }

      let tujuanPembelajaranList: string[] = formState.manualTujuanPembelajaran
        ? formState.manualTujuanPembelajaran.split('\n').filter((line) => line.trim() !== '')
        : bp?.tujuan_pembelajaran &&
            Array.isArray(bp.tujuan_pembelajaran) &&
            bp.tujuan_pembelajaran.length > 0
          ? bp.tujuan_pembelajaran
          : [
              `Peserta didik dapat memahami dan menguasai materi ${formState.topik || formState.mataPelajaran} secara kontekstual dan bermakna.`,
            ];

      const pemahamanBermaknaList: string[] =
        bp?.pemahaman_bermakna &&
        Array.isArray(bp.pemahaman_bermakna) &&
        bp.pemahaman_bermakna.length > 0
          ? bp.pemahaman_bermakna
          : [
              `Peserta didik memahami konsep dasar ${formState.topik || formState.mataPelajaran} dan mampu menerapkannya dalam memecahkan permasalahan sehari-hari.`,
            ];

      const pertanyaanPemantikList: string[] = formState.manualPertanyaanPemantik
        ? formState.manualPertanyaanPemantik.split('\n').filter((line) => line.trim() !== '')
        : bp?.pertanyaan_pemantik &&
            Array.isArray(bp.pertanyaan_pemantik) &&
            bp.pertanyaan_pemantik.length > 0
          ? bp.pertanyaan_pemantik
          : [
              `Bagaimana kita memanfaatkan ${formState.topik || formState.mataPelajaran} dalam kegiatan kita sehari-hari?`,
              `Mengapa penting bagi kita untuk mempelajari konsep ${formState.topik || formState.mataPelajaran}?`,
            ];

      const hasEksperimen = (formState.metodePembelajaran || []).includes('Eksperimen');
      const normModelName = (formState.modelPembelajaran || '').toLowerCase();

      const defaultLkpdText = `### LKPD: Lembar Kerja Eksplorasi ${formState.topik || formState.mataPelajaran}
**Petunjuk Belajar:**
1. Berdoalah bersama kelompokmu sebelum memulai kegiatan.
2. Bacalah setiap langkah kegiatan dengan cermat dan bagi peran kerja secara adil.
3. Gunakan alat/bahan yang telah disiapkan untuk memecahkan persoalan secara kolaboratif.
4. Tuliskan hasil pengamatan, diskusi, dan kesimpulan kelompok pada lembar yang disediakan.

**Alat dan Bahan:**
* Lembar Kerja Peserta Didik (LKPD) dan alat tulis
* Media peraga / alat konkret pendukung materi ${formState.topik || formState.mataPelajaran}
* Sumber belajar atau bahan bacaan tematik

**Aktivitas 1: ${
        normModelName.includes('problem')
          ? 'Orientasi Masalah & Pengamatan Nyata'
          : normModelName.includes('project')
            ? 'Perancangan Sketsa Produk & Pembagian Tugas'
            : hasEksperimen
              ? 'Eksperimen & Uji Coba Alat Peraga'
              : 'Eksplorasi Konsep & Identifikasi Informasi'
      }**
${
  normModelName.includes('problem')
    ? `Amatilah fenomena atau kasus nyata terkait ${formState.topik || formState.mataPelajaran}. Diskusikan bersama kelompok: apa pokok permasalahan yang ditemukan dan bagaimana kemungkinan solusinya?`
    : normModelName.includes('project')
      ? `Rancanglah sebuah produk/karya kreatif yang berkaitan dengan ${formState.topik || formState.mataPelajaran}. Buatlah sketsa desain sederhana dan tuliskan peran tiap anggota kelompok!`
      : hasEksperimen
        ? `Lakukan manipulasi/uji coba alat peraga terkait konsep ${formState.topik || formState.mataPelajaran}. Catat setiap data dan fakta yang kalian temukan selama kegiatan berlangsung!`
        : `Cermatilah contoh ilustrasi dan penjelasan materi ${formState.topik || formState.mataPelajaran} yang disajikan. Tuliskan fakta dan bagian-bagian penting yang kalian temukan!`
}

[Kotak untuk Menggambar Bagan / Menuliskan Hasil Pengamatan Awal]

**Aktivitas 2: Diskusi Kelompok & Perumusan Solusi**
Diskusikan pertanyaan penuntun berikut bersama teman sekelompok:
1. Mengapa pemahaman tentang ${formState.topik || formState.mataPelajaran} sangat penting dalam kehidupan sehari-hari?
2. Apa langkah-langkah yang dilakukan kelompokmu untuk menyelesaikan persoalan pada materi ini?
3. Tuliskan kesimpulan akhir yang disepakati bersama oleh kelompok!

[Kotak untuk Menuliskan Hasil Diskusi dan Kesimpulan Kelompok]`;

      const defaultEvaluasiText = `1. Manakah dari pernyataan di bawah ini yang paling tepat menggambarkan konsep dasar dari ${formState.topik || formState.mataPelajaran}?
A. Konsep penting yang bermanfaat untuk menyelesaikan permasalahan kontekstual di sekitar kita.
B. Aturan hafalan yang tidak memiliki kegunaan nyata di kehidupan sehari-hari.
C. Materi yang hanya dipelajari di sekolah tanpa ada keterkaitan dengan lingkungan.
D. Gagasan yang tidak memerlukan pembuktian atau penalaran logis.

2. Mengapa kita perlu mempelajari dan memahami materi ${formState.topik || formState.mataPelajaran}?
A. Agar tugas cepat selesai tanpa perlu memahami konsep dasarnya.
B. Agar mampu memecahkan persoalan praktis secara mandiri, kritis, dan logis.
C. Hanya untuk memenuhi nilai ujian tanpa dipraktikkan.
D. Untuk mempersulit proses kerja sama dalam kelompok belajar.

3. Dalam menyelesaikan permasalahan terkait ${formState.topik || formState.mataPelajaran}, langkah awal yang paling tepat adalah...
A. Mengidentifikasi informasi penting dan merencanakan langkah penyelesaian secara terstruktur.
B. Langsung menebak jawaban tanpa membaca petunjuk soal.
C. Mengabaikan data dan fakta yang telah ditemukan selama eksplorasi.
D. Menyerahkan seluruh pekerjaan kepada teman sekelompok.

4. Jelaskan dengan kalimatmu sendiri, apa pengertian dan manfaat utama dari mempelajari ${formState.topik || formState.mataPelajaran}!
5. Berikan satu contoh kasus nyata di lingkungan rumah atau sekolah yang berkaitan dengan ${formState.topik || formState.mataPelajaran}, serta uraikan bagaimana cara menyelesaikannya!`;

      const lkpdText = formState.manualLkpdTugas || bp?.lkpd_tugas || defaultLkpdText;
      const evaluasiText = formState.manualSoalEvaluasi || bp?.soal_evaluasi || defaultEvaluasiText;

      // The form keeps the objectives without the KBC phrase; it is added here only.
      const baseTujuanPembelajaranList = tujuanPembelajaranList;
      tujuanPembelajaranList = withMateriInsersi(tujuanPembelajaranList, formState);

      // Build rich structured Pendahuluan & Penutup
      let pendahuluanData: unknown =
        aiGeneratedData?.kegiatanPendahuluan || bp?.konten_json?.kegiatanPendahuluan;
      if (!pendahuluanData || (Array.isArray(pendahuluanData) && pendahuluanData.length === 0)) {
        if (formState.isKbcIntegrated || formState.curriculumApproach === 'Berbasis Cinta') {
          pendahuluanData = [
            `Orientasi Kasih Sayang & Kondisi Belajar: Guru membuka pembelajaran dengan mengucapkan salam yang santun dan penuh kehangatan, menyapa kabar peserta didik, mengajak salah satu siswa memimpin doa pembuka (Basmalah & doa menuntut ilmu), memeriksa presensi kehadiran, serta mengajak peserta didik melakukan latihan hening kesadaran (Mindful Breathing) sejenak untuk menata hati dan menghadirkan rasa cinta pada ilmu pengetahuan.`,
            `Apersepsi Kontekstual & Nilai Kebaikan: Guru mengaitkan materi sebelumnya dengan topik ${formState.topik || formState.mataPelajaran}, menggali pengalaman nyata siswa yang mencerminkan rasa syukur, tolong-menolong, dan kepedulian terhadap sesama di lingkungan sekitar.`,
            `Motivasi & Nilai Keberkahan: Guru memberikan dorongan motivasi bahwa belajar ${formState.topik || formState.mataPelajaran} adalah bentuk ikhtiar menuntut ilmu yang membawa manfaat besar bagi kebaikan diri, keluarga, dan lingkungan ciptaan Allah Swt.`,
            `Pemberian Acuan, Tujuan Pembelajaran & Alur Belajar: Guru menyampaikan Tujuan Pembelajaran yang ingin dicapai dengan bahasa yang ramah anak, menjelaskan alur aktivitas eksplorasi kelompok dengan semangat gotong royong, serta aturan belajar yang berlandaskan saling menghargai.`,
            `Pertanyaan Pemantik Berbasis Cinta: Guru mengajukan pertanyaan pemantik kontekstual yang menyentuh hati dan memantik nalar kritis peserta didik terhadap permasalahan di sekitar yang berkaitan dengan ${formState.topik || formState.mataPelajaran}.`,
          ];
        } else {
          pendahuluanData = [
            `Orientasi & Penyiapan Kondisi Belajar: Guru mengawali pembelajaran dengan salam pembuka yang ramah, menyapa kabar peserta didik, meminta ketua kelas atau perwakilan siswa memimpin doa bersama secara khidmat, mengecek kehadiran serta kerapian ruang kelas, dan memandu aktivitas penyegaran singkat (Ice Breaking / Tepuk Semangat) untuk meningkatkan konsentrasi dan antusiasme belajar.`,
            `Apersepsi & Penggalian Pengetahuan Awal: Guru mengaitkan materi pertemuan sebelumnya dengan materi hari ini melalui sesi tanya jawab interaktif, memperlihatkan contoh konkret atau fenomena sederhana di lingkungan sekitar yang berkaitan langsung dengan topik ${formState.topik || formState.mataPelajaran}, dan mengecek kesiapan konsep prasyarat siswa.`,
            `Motivasi & Kebermaknaan Belajar: Guru menyampaikan motivasi kontekstual mengenai pentingnya memahami materi ${formState.topik || formState.mataPelajaran} serta bagaimana konsep ini sangat berguna untuk memecahkan persoalan praktis dalam kehidupan sehari-hari.`,
            `Pemberian Acuan, Tujuan & Mekanisme Pembelajaran: Guru memaparkan Capaian dan Tujuan Pembelajaran yang ditargetkan pada pertemuan hari ini, menginformasikan mekanisme kegiatan belajar (pembagian kelompok heterogen, pengerjaan LKPD kolaboratif, dan presentasi kelas), serta menyampaikan kriteria penilaian yang akan dilakukan.`,
            `Pengajuan Pertanyaan Pemantik: Guru melontarkan pertanyaan pemantik terbuka yang menantang rasa ingin tahu dan mengarahkan fokus pemikiran seluruh peserta didik ke inti materi pembelajaran.`,
          ];
        }
      }

      let penutupData: unknown = aiGeneratedData?.kegiatanPenutup || bp?.konten_json?.kegiatanPenutup;
      if (!penutupData || (Array.isArray(penutupData) && penutupData.length === 0)) {
        if (formState.isKbcIntegrated || formState.curriculumApproach === 'Berbasis Cinta') {
          penutupData = [
            `Simpulan Bersama & Penguatan Kasih Sayang: Guru bersama peserta didik merangkum intisari materi ${formState.topik || formState.mataPelajaran}, menyimpulkan pesan hikmah, dan menegaskan nilai-nilai cinta yang dipelajari hari ini.`,
            `Refleksi Diri & Ungkapan Syukur: Peserta didik menyampaikan refleksi perasaannya selama mengikuti kegiatan belajar dan mengungkapkan rasa syukur atas ilmu bermanfaat yang telah diperoleh.`,
            `Asesmen Formatif & Apresiasi Karakter: Guru melakukan cek pemahaman formatif kilat serta memberikan apresiasi hangat atas sikap saling menghargai dan kerja sama antarkelompok.`,
            `Tindak Lanjut & Rencana Pembelajaran Berikutnya: Guru memberikan arahan tindak lanjut (program pengayaan/remedial) serta memberikan gambaran topik inspiratif untuk pertemuan selanjutnya.`,
            `Doa & Salam Penutup Penuh Cinta: Pembelajaran ditutup dengan membaca Hamdalah, doa kaffaratul majelis bersama secara khidmat, dan salam penutup yang hangat.`,
          ];
        } else {
          penutupData = [
            `Simpulan Bersama & Konfirmasi Konsep: Guru membimbing peserta didik merangkum poin-poin utama materi ${formState.topik || formState.mataPelajaran}, meluruskan kesalahpahaman, dan menyimpulkan konsep esensial secara menyeluruh.`,
            `Refleksi Pembelajaran (Mindful Reflection): Peserta didik mengemukakan refleksi belajar mengenai pengalaman baru yang diperoleh, bagian aktivitas yang paling menyenangkan, dan hal yang masih perlu dipelajari lebih lanjut.`,
            `Asesmen Formatif & Umpan Balik: Guru memberikan umpan balik apresiatif atas keterlibatan aktif peserta didik dan melakukan evaluasi formatif singkat untuk mengukur ketercapaian tujuan pembelajaran.`,
            `Tindak Lanjut & Arahan Pertemuan Berikutnya: Guru memberikan arahan tindak lanjut (tugas mandiri, pengayaan bagi siswa yang tuntas, dan remedial bagi yang membutuhkan bimbingan) serta menginformasikan materi yang akan dipelajari pada pertemuan berikutnya.`,
            `Penutupan, Rasa Syukur & Doa Bersama: Guru mengajak seluruh peserta didik bersyukur atas kelancaran proses belajar dan menutup kelas dengan doa bersama yang dipimpin oleh ketua kelas serta salam penutup.`,
          ];
        }
      }

      const topicLabel = formState.topik || formState.mataPelajaran || 'Materi Pembelajaran';
      const isKbc = formState.isKbcIntegrated || formState.curriculumApproach === 'Berbasis Cinta';
      const normModel = (formState.modelPembelajaran || '').toLowerCase();

      const sikapText = isKbc
        ? `Teknik Asesmen: Observasi Sikap & Lembar Jurnal Kasih Sayang. Aspek yang dinilai mencakup pengamalan Panca Cinta: Cinta kepada Allah Swt., Cinta Rasulullah, Cinta Diri & Sesama (empati, santun, tolong-menolong), Cinta Lingkungan, serta Cinta Ilmu Pengetahuan pada saat mengeksplorasi materi ${topicLabel}.`
        : `Teknik Asesmen: Observasi Sikap & Jurnal Refleksi Profil Pelajar Pancasila. Aspek yang dinilai: Beriman & Bertakwa, Bernalar Kritis dalam menelaah persoalan ${topicLabel}, Gotong Royong dalam kerja sama kelompok, serta Mandiri dan Bertanggung Jawab dalam menyelesaikan tugas.`;

      const keterampilanText = `Teknik Asesmen: Unjuk Kerja / Kinerja Praktik, Diskusi Kelompok, dan Presentasi Karya. Aspek yang dinilai mencakup keterampilan ${
        normModel.includes('project')
          ? `merancang dan menghasilkan karya proyek ${topicLabel}`
          : normModel.includes('problem')
            ? `mengidentifikasi masalah dan merumuskan solusi alternatif ${topicLabel}`
            : normModel.includes('discovery') || normModel.includes('inquiry')
              ? `melakukan observasi, manipulasi alat peraga, dan pengolahan data ${topicLabel}`
              : `mengerjakan tahapan eksplorasi di LKPD ${topicLabel}`
      }, keaktifan komunikasi lisan, serta kerja sama tim.`;

      const pengetahuanText = `Teknik Asesmen: Tes Formatif Tertulis dan Lisan melalui Lembar Kerja Peserta Didik (LKPD) serta 5 butir Soal Evaluasi Mandiri (Pilihan Ganda & Uraian Analitis). Aspek yang dinilai mencakup penguasaan konsep esensial materi ${topicLabel} dan kemampuan nalar tingkat tinggi (HOTS).`;

      // Default rubric for this topic when the teacher picked none. Built into
      // a copy: writing it into form state made the next topic reuse it.
      const docFormState: FormState = {
        ...formState,
        rubrikAsesmen: formState.rubrikAsesmen?.length ? formState.rubrikAsesmen : buildDefaultRubric(formState),
      };

      const isAiGenerated = bp && bp.id === '';
      const manualData = {
        ...bp,
        tujuanPembelajaran: tujuanPembelajaranList,
        pemahamanBermakna: formState.manualPemahamanBermakna
          ? formState.manualPemahamanBermakna.split('\n').filter((line) => line.trim() !== '')
          : pemahamanBermaknaList,
        pertanyaanPemantik: pertanyaanPemantikList,
        materiAjar:
          formState.manualMateriAjar ||
          bp?.konten_json?.materiAjar ||
          bp?.konten_json?.materi ||
          '',
        lkpdTugas: lkpdText,
        soalEvaluasi: evaluasiText,
        kunciJawaban: formState.generatedAssessment?.soal === evaluasiText ? formState.generatedAssessment.kunci
          : aiGeneratedData?.soalEvaluasi === evaluasiText ? aiGeneratedData.kunciJawaban
          : !formState.manualSoalEvaluasi || formState.manualSoalEvaluasi === bp?.soal_evaluasi ? bp?.konten_json?.kunciJawaban || [] : [],
        kegiatanPendahuluan: pendahuluanData,
        kegiatanInti: kegiatanIntiData,
        kegiatanPenutup: penutupData,
        capaianPembelajaran:
          formState.capaianPembelajaran || bp?.capaian_pembelajaran || '',
        kompetensiAwal: formState.kompetensiAwal || bp?.kompetensi_awal || '',
        asesmenSikap: sikapText,
        asesmenKeterampilan: keterampilanText,
        asesmenPengetahuan: pengetahuanText,
        pengayaan: formState.manualPengayaan
          ? formState.manualPengayaan.split('\n\n').filter((line) => line.trim() !== '')
          : bp?.pengayaan && Array.isArray(bp.pengayaan) && bp.pengayaan.length > 0
            ? bp.pengayaan
            : [
                `Pendalaman materi ${formState.topik || formState.mataPelajaran} dengan tantangan pemecahan masalah tingkat lanjut.`,
              ],
        remedial: formState.manualRemedial
          ? formState.manualRemedial.split('\n\n').filter((line) => line.trim() !== '')
          : bp?.remedial && Array.isArray(bp.remedial) && bp.remedial.length > 0
            ? bp.remedial
            : [
                `Bimbingan individual terstruktur dan penugasan bertahap pada konsep esensial materi ${formState.topik || formState.mataPelajaran}.`,
              ],
        glosarium: formState.manualGlosarium
          ? formState.manualGlosarium.split('\n').filter((line) => line.trim() !== '')
          : Array.isArray(bp?.konten_json?.glosarium)
            ? bp.konten_json.glosarium
            : [],
        daftarPustaka: formState.manualDaftarPustaka
          ? formState.manualDaftarPustaka.split('\n').filter((line) => line.trim() !== '')
          : bp?.daftar_pustaka && Array.isArray(bp.daftar_pustaka) && bp.daftar_pustaka.length > 0
            ? bp.daftar_pustaka
            : [],
      };

      const totalJP = formState.jumlahPertemuan * formState.jpPerPertemuan;
      const htmlTemplate = buildHtmlTemplate(docFormState, manualData, totalJP, logoBase64);

      const { data: insertedPlan, error: insertError } = await supabase
        .from('lesson_plans')
        .insert({
          user_id: user?.id,
          document_type: formState.documentType,
          curriculum_approach: formState.curriculumApproach,
          generation_method: isAiGenerated ? 'AI' : formState.generationMethod || 'Manual',
          identity: {
            kelas: formState.kelas,
            fase: formState.fase,
            mapel: formState.mataPelajaran,
            topik: formState.topik,
            tahun: formState.tahunAjaran,
            semester: formState.semester,
            guru: formState.guru,
            satuanPendidikan: formState.satuanPendidikan,
            jenjang: formState.jenjang,
          },
          components: {
            target: formState.targetPeserta,
            cp: formState.capaianPembelajaran,
            kompetensiAwal: formState.kompetensiAwal,
            saranaPrasarana: formState.saranaPrasarana,
            profil: formState.profilPelajar,
            waktu: {
              pertemuan: formState.jumlahPertemuan,
              jp: formState.jpPerPertemuan,
              durasi: formState.durasiPerJp,
            },
            model: formState.modelPembelajaran,
            metode: formState.metodePembelajaran,
            alokasi: {
              pendahuluan: formState.alokasiPendahuluan,
              inti: formState.alokasiInti,
              penutup: formState.alokasiPenutup,
            },
            rubrik: docFormState.rubrikAsesmen.map((r) => ({ ...r })) as unknown as Json[],
            temaKbc: formState.temaKbc,
            materiInsersi: formState.materiInsersi,
            isKbcIntegrated: formState.isKbcIntegrated,
            modelPembelajaranKbc: formState.modelPembelajaranKbc,
            pendekatanPembelajaran: formState.pendekatanPembelajaran,
            teknikPembelajaran: formState.teknikPembelajaran,
            selectedModelId: formState.selectedModelId,
            tujuanPembelajaran: tujuanPembelajaranList,
            pemahamanBermakna: manualData.pemahamanBermakna,
            pertanyaanPemantik: pertanyaanPemantikList,
            materiAjar: manualData.materiAjar,
            lkpdTugas: lkpdText,
            soalEvaluasi: evaluasiText,
            kunciJawaban: manualData.kunciJawaban,
            pengayaan: manualData.pengayaan,
            remedial: manualData.remedial,
            glosarium: manualData.glosarium,
            daftarPustaka: manualData.daftarPustaka,
            asesmenSikap: manualData.asesmenSikap,
            paperSize: formState.paperSize,
          },
          generated_content: htmlTemplate,
        })
        .select('id')
        .single();

      if (insertError) {
        console.error('Gagal menyimpan modul ajar ke database:', insertError);
        throw new Error(`Gagal menyimpan ke database: ${insertError.message}`);
      }

      setGeneratedDocument(htmlTemplate);
      if (insertedPlan?.id) onDocumentSaved?.(insertedPlan.id, docFormState);
      writeBack({
        manualTujuanPembelajaran: baseTujuanPembelajaranList.join('\n'),
        manualPertanyaanPemantik: pertanyaanPemantikList.join('\n'),
        manualLkpdTugas: lkpdText,
        manualSoalEvaluasi: evaluasiText,
      });
      fetchHistory();
      showSuccess(
        isAiGenerated
          ? 'Modul ajar selesai disusun AI dan tersimpan di Riwayat. Drafnya juga dikirim ke Bank Bersama untuk ditinjau admin.'
          : t.lessonPlan.saveSuccess,
      );
    } catch (err: unknown) {
      console.error(err);
      showError(t.lessonPlan.saveFailed.replace('{message}', err instanceof Error ? err.message : String(err)));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const renderPrivateDraftAiModulAjar = async (aiOutput: AiDraftOutput, signal?: AbortSignal) => {
    throwIfAborted(signal);
    if (!user) return;
    const totalJP = formState.jumlahPertemuan * formState.jpPerPertemuan;
    setAiCacheWarning(aiOutput.quality?.warnings.join(' ') || null);

    let kegiatanIntiData: ScenarioRow[];
    const sourceSteps: object[] | undefined =
      aiOutput.skenarioPembelajaran || aiOutput.kegiatanInti || aiOutput.konteksSintaks;

    if (Array.isArray(sourceSteps) && sourceSteps.length > 0) {
      kegiatanIntiData = sourceSteps.map(toScenarioRow);
    } else {
      kegiatanIntiData = fromResolvedSyntax(
        aiOutput._resolvedSyntax || resolveLearningSyntax([], [], formState.modelPembelajaran),
      );
    }

    const pendahuluanData = aiOutput.kegiatanPendahuluan || [
      `Orientasi: Guru membuka kelas dengan salam hangat, meminta salah seorang siswa memimpin doa, mengecek kehadiran, dan menyiapkan kesiapan belajar siswa melalui apersepsi yang menyenangkan.`,
      `Apersepsi: Guru mengaitkan pengetahuan prasyarat atau peristiwa sehari-hari dengan topik ${formState.topik || formState.mataPelajaran}.`,
      `Motivasi & Tujuan: Guru menyampaikan tujuan pembelajaran, manfaat materi dalam kehidupan sehari-hari, serta alur kegiatan belajar dan bentuk penilaian.`,
      `Pemberian Acuan / Pemantik: Guru mengajukan pertanyaan pemantik kontekstual tentang ${formState.topik || formState.mataPelajaran} untuk memicu rasa ingin tahu siswa.`,
    ];

    const penutupData = aiOutput.kegiatanPenutup || [
      `Refleksi & Simpulan: Guru memandu siswa menyimpulkan poin inti topik ${formState.topik || formState.mataPelajaran}. Siswa merefleksikan pengalaman belajarnya secara terbuka.`,
      `Asesmen Formatif & Umpan Balik: Guru memberikan umpan balik apresiatif atas kerja sama siswa dan melakukan pengecekan pemahaman formatif singkat.`,
      `Tindak Lanjut: Guru menyampaikan tindak lanjut tugas pengayaan/remedial dan menginformasikan rencana materi pertemuan berikutnya.`,
      `Doa & Salam: Kelas ditutup dengan doa bersama dipimpin oleh salah satu siswa dan salam penutup.`,
    ];

    // What the teacher wrote (or filled per field with AI) wins over the
    // generated document; everything else comes from the AI output.
    const pick = <T,>(field: ContentField, own: () => T, ai: T): T => (isOwned(field) ? own() : ai);
    const asList = (value: unknown): string[] =>
      Array.isArray(value) ? value : typeof value === 'string' && value ? [value] : [];

    const draftData = {
      tujuanPembelajaran: pick(
        'manualTujuanPembelajaran',
        () => splitLines(formState.manualTujuanPembelajaran, '\n'),
        asList(aiOutput.tujuanPembelajaran),
      ),
      pemahamanBermakna: pick(
        'manualPemahamanBermakna',
        () => splitLines(formState.manualPemahamanBermakna, '\n'),
        asList(aiOutput.pemahamanBermakna),
      ),
      pertanyaanPemantik: pick(
        'manualPertanyaanPemantik',
        () => splitLines(formState.manualPertanyaanPemantik, '\n'),
        asList(aiOutput.pertanyaanPemantik),
      ),
      materiAjar: pick('manualMateriAjar', () => formState.manualMateriAjar || '', aiOutput.materiAjar || ''),
      lkpdTugas: pick('manualLkpdTugas', () => formState.manualLkpdTugas, aiOutput.lkpdTugas || ''),
      soalEvaluasi: pick(
        'manualSoalEvaluasi',
        () => formState.manualSoalEvaluasi,
        normalizeSoalEvaluasi(aiOutput.soalEvaluasi),
      ),
      kunciJawaban: Array.isArray(aiOutput.kunciJawaban) ? aiOutput.kunciJawaban : [],
      kegiatanPendahuluan: pendahuluanData,
      kegiatanInti: kegiatanIntiData,
      kegiatanPenutup: penutupData,
      capaianPembelajaran: formState.capaianPembelajaran || aiOutput.capaianPembelajaran || '',
      kompetensiAwal: pick('kompetensiAwal', () => formState.kompetensiAwal, aiOutput.kompetensiAwal || ''),
      asesmenSikap: formState.isKbcIntegrated
        ? 'Observasi sikap spiritual (rasa syukur, kecintaan pada ilmu) dan sikap sosial (kasih sayang, empati, kerja sama)'
        : 'Observasi sikap profil pelajar Pancasila (beriman, bernalar kritis, gotong royong, mandiri)',
      asesmenKeterampilan:
        aiOutput.asesmenKeterampilan ||
        'Penilaian unjuk kerja/proyek presentasi dan performa diskusi',
      asesmenPengetahuan: aiOutput.asesmenPengetahuan || 'Tes tertulis/lisan di akhir materi',
      pengayaan: pick('manualPengayaan', () => splitLines(formState.manualPengayaan, '\n\n'), asList(aiOutput.pengayaan)),
      remedial: pick('manualRemedial', () => splitLines(formState.manualRemedial, '\n\n'), asList(aiOutput.remedial)),
      glosarium: pick('manualGlosarium', () => splitLines(formState.manualGlosarium, '\n'), asList(aiOutput.glosarium)),
      daftarPustaka: pick(
        'manualDaftarPustaka',
        () => splitLines(formState.manualDaftarPustaka, '\n'),
        asList(aiOutput.daftarPustaka),
      ),
    };
    const baseTujuan = draftData.tujuanPembelajaran;
    draftData.tujuanPembelajaran = withMateriInsersi(baseTujuan, formState);

    const docFormState: FormState = {
      ...formState,
      rubrikAsesmen: formState.rubrikAsesmen?.length ? formState.rubrikAsesmen : buildDefaultRubric(formState),
    };
    const formValues: ContentValues = {
      manualTujuanPembelajaran: baseTujuan.join('\n'), manualPemahamanBermakna: draftData.pemahamanBermakna.join('\n'),
      manualPertanyaanPemantik: draftData.pertanyaanPemantik.join('\n'), manualMateriAjar: draftData.materiAjar,
      manualLkpdTugas: draftData.lkpdTugas, manualSoalEvaluasi: draftData.soalEvaluasi,
      manualPengayaan: draftData.pengayaan.join('\n\n'), manualRemedial: draftData.remedial.join('\n\n'),
      manualGlosarium: draftData.glosarium.join('\n'), manualDaftarPustaka: draftData.daftarPustaka.join('\n'), kompetensiAwal: draftData.kompetensiAwal,
    };
    const restoredForm = { ...formState, ...formValues, capaianPembelajaran: draftData.capaianPembelajaran };
    const aiArtifacts = aiOutput.artifact ? { scope: aiArtifactScope(restoredForm), content: aiOutput.artifact, values: Object.fromEntries(Object.entries(formValues).map(([key, value]) => [key, value ?? ''])) } : undefined;
    const origins = getFieldOrigins?.() ?? {};
    const aiFormContent = Object.fromEntries(Object.entries(formValues).map(([field, value]) => [field, { value: isOwned(field as ContentField) ? String(formState[field as ContentField] ?? '') : value, kind: isOwned(field as ContentField) ? origins[field as ContentField]?.kind === 'ai-field' ? 'ai-field' : 'teacher' : 'generated' }]));
    const htmlTemplate = buildHtmlTemplate(docFormState, draftData, totalJP, logoBase64);

    throwIfAborted(signal);
    const insert = supabase
      .from('lesson_plans')
      .insert({
        user_id: user?.id,
        document_type: formState.documentType,
        curriculum_approach: formState.curriculumApproach,
        generation_method: 'AI',
        identity: {
          kelas: formState.kelas,
          fase: formState.fase,
          mapel: formState.mataPelajaran,
          topik: formState.topik,
          tahun: formState.tahunAjaran,
          semester: formState.semester,
          guru: formState.guru,
          satuanPendidikan: formState.satuanPendidikan,
          jenjang: formState.jenjang,
        },
        components: {
          target: formState.targetPeserta,
          cp: draftData.capaianPembelajaran,
          kompetensiAwal: draftData.kompetensiAwal,
          saranaPrasarana: formState.saranaPrasarana,
          profil: formState.profilPelajar,
          waktu: {
            pertemuan: formState.jumlahPertemuan,
            jp: formState.jpPerPertemuan,
            durasi: formState.durasiPerJp,
          },
          model: formState.modelPembelajaran,
          metode: formState.metodePembelajaran,
          alokasi: {
            pendahuluan: formState.alokasiPendahuluan,
            inti: formState.alokasiInti,
            penutup: formState.alokasiPenutup,
          },
          rubrik: docFormState.rubrikAsesmen.map((r) => ({ ...r })) as unknown as Json[],
          temaKbc: formState.temaKbc,
          materiInsersi: formState.materiInsersi,
          isKbcIntegrated: formState.isKbcIntegrated,
          modelPembelajaranKbc: formState.modelPembelajaranKbc,
          pendekatanPembelajaran: formState.pendekatanPembelajaran,
          teknikPembelajaran: formState.teknikPembelajaran,
          selectedModelId: formState.selectedModelId,
          tujuanPembelajaran: Array.isArray(draftData.tujuanPembelajaran)
            ? draftData.tujuanPembelajaran
            : draftData.tujuanPembelajaran || [],
          pemahamanBermakna: draftData.pemahamanBermakna || [],
          pertanyaanPemantik: Array.isArray(draftData.pertanyaanPemantik)
            ? draftData.pertanyaanPemantik
            : draftData.pertanyaanPemantik || [],
          materiAjar: draftData.materiAjar || '',
          lkpdTugas: draftData.lkpdTugas || '',
          soalEvaluasi: draftData.soalEvaluasi || '',
          pengayaan: draftData.pengayaan || [],
          remedial: draftData.remedial || [],
          glosarium: draftData.glosarium || [],
          daftarPustaka: draftData.daftarPustaka || [],
          asesmenSikap: draftData.asesmenSikap || '',
          paperSize: formState.paperSize,
          aiFormContent: aiFormContent as unknown as Json,
          aiArtifacts: aiArtifacts as unknown as Json ?? null,
          aiCpSource: aiOutput.quality?.cpSource ?? 'guru',
          aiQuality: aiOutput.quality as unknown as Json ?? null,
          evaluasiTerstruktur: aiOutput.evaluasiTerstruktur as unknown as Json ?? null,
          aktivitasLkpd: aiOutput.aktivitasLkpd as unknown as Json ?? null,
          kunciJawaban: draftData.kunciJawaban,
        },
        generated_content: htmlTemplate,
      });
    const { data: insertedPlan, error: insertError } = await (signal ? insert.abortSignal(signal) : insert).select('id').single();
    throwIfAborted(signal);

    if (insertError) {
      console.error('Gagal menyimpan modul ajar AI ke database:', insertError);
      throw new Error(`Gagal menyimpan ke database: ${insertError.message}`);
    }

    setGeneratedDocument(htmlTemplate);
    if (insertedPlan?.id) onDocumentSaved?.(insertedPlan.id, docFormState);
    writeBack(formValues);
    setFormState(prev => ({ ...prev, capaianPembelajaran: draftData.capaianPembelajaran, aiCpSource: aiOutput.quality?.cpSource ?? 'guru', aiArtifacts, asesmenSikap: draftData.asesmenSikap, generatedAssessment: { soal: draftData.soalEvaluasi, kunci: draftData.kunciJawaban } }));
    fetchHistory();
  };

  return {
    generateManualModulAjar,
    renderPrivateDraftAiModulAjar,
    isSubmitting,
    isAiGenerating,
  };
};
