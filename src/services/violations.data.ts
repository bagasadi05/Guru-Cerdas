import { supabase } from './supabase';

export type BintangAspect = 'ADAB' | 'KEDISIPLINAN' | 'KERAPIAN';

export type ViolationItem = {
    code: string;
    description: string;
    points: number;
    category: 'Ringan' | 'Sedang' | 'Berat';
    /** Aspek BINTANG yang terpengaruh oleh pelanggaran ini */
    bintangAspect: BintangAspect;
};

export const violationList: ViolationItem[] = [
    // ── Pelanggaran Ringan – 3 Poin ──────────────────────────────────────
    // KEDISIPLINAN: kehadiran, kepatuhan waktu, aturan umum
    { code: '01', description: 'Terlambat masuk sekolah', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    // KERAPIAN: atribut, seragam, penampilan
    { code: '02', description: 'Tanpa bedge lokasi / Atribut sekolah (Topi, dasi, Rompi Dll.)', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    { code: '03', description: 'Tidak bersepatu hitam dan berkaos kaki putih', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    { code: '04', description: 'Tidak berpakaian rapi /dimodelkan', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    { code: '05', description: 'Memakai jaket, sweater atau rompi di sekolah tanpa ada izin', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    { code: '06', description: 'Tidak pakai topi saat upacara', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    { code: '07', description: 'Memakai aksesori (contoh: gelang, topi)', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    { code: '08', description: 'Tanpa tali pinggang hitam', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    // KEDISIPLINAN: keluar masuk, kepatuhan
    { code: '09', description: 'Keluar masuk ruang tanpa izin guru', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    { code: '10', description: 'Terlambat masuk setelah istirahat', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    { code: '11', description: 'Tidak memperhatikan saat KBM', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    // ADAB: kebersihan, sopan santun, etika
    { code: '12', description: 'Membuang sampah sembarangan', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    // KERAPIAN
    { code: '13', description: 'Berkuku panjang bagi putra-putri', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    // ADAB: kepatuhan
    { code: '14', description: 'Tidak patuh pada instruksi guru/petugas', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    // ADAB: kejujuran
    { code: '15', description: 'Pemalsuan identitas (atribut, kartu, atau tanda pengenal sekolah lain)', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    // KERAPIAN
    { code: '16', description: 'Pakaian dicoret-coret', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    { code: '17', description: 'Tidak memakai seragam olahraga pada saat jam pelajaran olahraga', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    // ADAB: keagamaan
    { code: '18', description: 'Tidak mengikuti kegiatan pembinaan keagamaan tanpa alasan yang jelas', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    // KERAPIAN
    { code: '19', description: 'Memakai make-up dan perhiasan yang berlebihan bagi putri', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    // ADAB: etika makan
    { code: '20', description: 'Makan sambil berdiri', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    // KEDISIPLINAN: aturan sekolah
    { code: '21', description: 'Membeli jajan di luar kantin sekolah', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    // ADAB: merusak/mencoret
    { code: '22', description: 'Mencoret-coret area sekolah (meja, tembok, dll.)', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    // KEDISIPLINAN: bermain
    { code: '23', description: 'Bermain kertas (disobek, mainan pesawat, dll.)', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    { code: '24', description: 'Bermain di jam pelajaran', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    // ADAB: sopan santun
    { code: '25', description: 'Berkata kotor', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    { code: '26', description: 'Memakai barang bukan miliknya', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    // KEDISIPLINAN
    { code: '27', description: 'Masuk di kelas lain tanpa izin', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },

    // ── Pelanggaran Sedang – 7 Poin ──────────────────────────────────────
    { code: '28', description: 'Tidak mengikuti upacara bendera', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '29', description: 'Pulang sekolah sebelum pelajaran selesai', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '30', description: 'Kabur pada jam pelajaran', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '31', description: 'Bawa HandPhone ke sekolah', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '32', description: 'Membawa komik, majalah, atau novel', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '33', description: 'Alpha >3 hari tanpa keterangan', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '34', description: 'Membuat keterangan palsu', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '35', description: 'Rambut panjang, Punk (L)', points: 7, category: 'Sedang', bintangAspect: 'KERAPIAN' },
    { code: '36', description: 'Mencat rambut dan bertato (L/P)', points: 7, category: 'Sedang', bintangAspect: 'KERAPIAN' },
    { code: '37', description: 'Pelecehan terhadap siswi perempuan', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '38', description: 'Merusak fasilitas sekolah', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '39', description: 'Ribut/mengganggu proses belajar', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '40', description: 'Mengganggu barang/kendaraan guru dan staf', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '41', description: 'Pemalsuan nilai dan tanda tangan Kepala sekolah, guru dan staf tata usaha', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '42', description: 'Mengolok-olok teman/mengejek', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },

    // ── Pelanggaran Berat ────────────────────────────────────────────────
    { code: '43', description: 'Melawan/menghina/mengejek kepala sekolah, guru, dan staf TU', points: 15, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '44', description: 'Meloncat pagar sekolah', points: 20, category: 'Berat', bintangAspect: 'KEDISIPLINAN' },
    { code: '45', description: 'Berkelahi/tawuran', points: 20, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '46', description: 'Membawa senjata tajam', points: 15, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '47', description: 'Mencuri', points: 20, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '48', description: 'Membawa buku, kaset, VCD Terlarang', points: 20, category: 'Berat', bintangAspect: 'KEDISIPLINAN' },
    { code: '49', description: 'Menodong teman', points: 15, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '50', description: 'Melabrak teman/adik kelas', points: 15, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '51', description: 'Perjudian', points: 20, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '52', description: 'Pengeroyokan/pemukulan', points: 20, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '53', description: 'Adu domba/provokasi', points: 15, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '54', description: 'Pencemaran nama baik sekolah', points: 20, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '55', description: 'Merokok / membawa rokok', points: 20, category: 'Berat', bintangAspect: 'KEDISIPLINAN' },
    { code: '56', description: 'Mengintimidasi /Meneror teman', points: 20, category: 'Berat', bintangAspect: 'ADAB' },

    // ── Penambahan Pelanggaran Baru (Ringan, Sedang, Berat) ──────────────
    // Ringan (3 Poin)
    { code: '57', description: 'Tidak membawa buku pelajaran / alat tulis / perlengkapan belajar', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    { code: '58', description: 'Tidak mengerjakan Pekerjaan Rumah (PR) / tugas mandiri', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    { code: '59', description: 'Makan atau mengunyah makanan/permen saat KBM berlangsung', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    { code: '60', description: 'Membawa mainan pribadi (kartu, gasing, boneka, lato-lato) ke dalam kelas', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    { code: '61', description: 'Bercanda atau tidak tertib saat berdoa bersama / apel pagi', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },

    // Sedang (7 Poin)
    { code: '62', description: 'Meninggalkan tugas piket kebersihan kelas tanpa izin', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '63', description: 'Mencontek saat ulangan atau asesmen', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '64', description: 'Mendorong, mencubit, atau menjahili teman saat bermain/antre', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '65', description: 'Menyalahgunakan HP / gawai saat jam pelajaran tanpa instruksi guru', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '66', description: 'Menggunakan Vape / Rokok Elektrik / Pods di lingkungan sekolah', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '67', description: 'Memalak / meminta uang saku atau barang teman secara paksa', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '68', description: 'Tidak mengikuti Sholat Berjamaah / Sholat Dhuha / Dzuhur tanpa uzur', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },

    // Berat (15 - 20 Poin)
    { code: '69', description: 'Membawa, mengonsumsi, atau mengedarkan Miras / Narkoba / Obat Terlarang (NAPZA)', points: 20, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '70', description: 'Perundungan siber (Cyberbullying) atau pelecehan melalui media sosial / grup chat', points: 20, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '71', description: 'Judi online / slot / taruhan digital saat jam sekolah', points: 20, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '72', description: 'Membawa benda berbahaya / petasan / bahan peledak ke sekolah', points: 15, category: 'Berat', bintangAspect: 'KEDISIPLINAN' },
    { code: '73', description: 'Menyimpan, melihat, atau menyebarkan konten/media pornografi digital', points: 20, category: 'Berat', bintangAspect: 'ADAB' },

    // ── Penambahan Pelanggaran Harian MI/SD (Ringan, Sedang, Berat) ──────
    // Ringan – 3 Poin (Ibadah & Adab)
    { code: '74', description: 'Tidak membawa perlengkapan ibadah (mukena, sarung, peci/songkok, sajadah, atau Al-Qur\'an/Iqra)', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    { code: '75', description: 'Bercanda, mengobrol, atau tidak khusyuk saat sholat berjamaah / mengaji / tahfidz', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    { code: '76', description: 'Tidak mengucapkan salam atau bersikap kurang sopan saat bertemu/berpapasan dengan guru', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    { code: '77', description: 'Menyela pembicaraan guru atau berbicara dengan nada tidak sopan', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    { code: '78', description: 'Makan atau minum dengan tangan kiri / tidak berdoa sebelum makan', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    { code: '79', description: 'Tidak menjaga kebersihan tempat wudhu / toilet atau bermain air sembarangan', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    { code: '80', description: 'Berlari-lari atau berteriak-teriak di dalam kelas, lorong, atau masjid saat jam belajar', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },
    { code: '81', description: 'Mengganggu teman yang sedang belajar atau beribadah', points: 3, category: 'Ringan', bintangAspect: 'ADAB' },

    // Ringan – 3 Poin (KBM & Ketertiban)
    { code: '82', description: 'Tidur atau meletakkan kepala di meja saat KBM berlangsung', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    { code: '83', description: 'Mengobrol sendiri saat guru menjelaskan materi pelajaran', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    { code: '84', description: 'Tidak mengumpulkan tugas kelas / lembar kerja tepat waktu tanpa alasan jelas', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    { code: '85', description: 'Tidak membawa buku penghubung / buku mutaba\'ah / kartu prestasi tahfidz', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    { code: '86', description: 'Tidak berbaris rapi saat masuk kelas, upacara, atau antre wudhu/kantin', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    { code: '87', description: 'Terlambat mengikuti pembiasaan pagi (tadarus, tahfidz, apel pagi, atau sholat dhuha)', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },
    { code: '88', description: 'Keluar kelas atau bermain di halaman saat pergantian jam pelajaran tanpa izin', points: 3, category: 'Ringan', bintangAspect: 'KEDISIPLINAN' },

    // Ringan – 3 Poin (Seragam & Kerapian)
    { code: '89', description: 'Memakai seragam tidak sesuai jadwal hari (nasional, batik, pramuka, atau busana muslim)', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    { code: '90', description: 'Baju seragam tidak dimasukkan (sesuai ketentuan) atau kancing baju tidak rapi', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    { code: '91', description: 'Tidak memakai jilbab sesuai ketentuan / jilbab tidak rapi / rambut terlihat keluar (putri)', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    { code: '92', description: 'Tidak memakai peci/songkok saat sholat berjamaah atau kegiatan keagamaan (putra)', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    { code: '93', description: 'Memakai sandal ke sekolah atau menginjak bagian belakang sepatu tanpa izin medis', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },
    { code: '94', description: 'Meja, laci, atau area tempat duduk kotor dan penuh sampah/kertas berserakan', points: 3, category: 'Ringan', bintangAspect: 'KERAPIAN' },

    // Sedang – 7 Poin
    { code: '95', description: 'Berbohong kepada guru, orang tua, atau teman terkait tugas/kejadian di sekolah', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '96', description: 'Membantah atau membentak nasihat guru dengan kata-kata kasar/nada tinggi', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '97', description: 'Mengucilkan, menjauhi, atau mengajak teman memusuhi siswa lain / perundungan sosial', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '98', description: 'Menyembunyikan, mengambil tanpa izin, atau merusak barang milik teman', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '99', description: 'Memukul, menendang, meludahi, atau menyakiti fisik teman', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '100', description: 'Memperlakukan Al-Qur\'an, Iqra, atau buku pelajaran agama secara tidak pantas', points: 7, category: 'Sedang', bintangAspect: 'ADAB' },
    { code: '101', description: 'Tidak mengikuti kegiatan ekstrakurikuler wajib (Pramuka/HW) tanpa keterangan', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '102', description: 'Berulang kali tidak mengerjakan PR / tugas sekolah lebih dari 3 kali', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '103', description: 'Keluar dari lingkungan madrasah/sekolah saat jam istirahat tanpa izin guru piket', points: 7, category: 'Sedang', bintangAspect: 'KEDISIPLINAN' },
    { code: '104', description: 'Memakai pakaian ketat, transparan, atau tidak sesuai ketentuan busana muslim/muslimah', points: 7, category: 'Sedang', bintangAspect: 'KERAPIAN' },

    // Berat – 20 Poin
    { code: '105', description: 'Menyakiti fisik teman hingga menyebabkan luka / cedera serius', points: 20, category: 'Berat', bintangAspect: 'ADAB' },
    { code: '106', description: 'Melakukan perundungan (bullying) fisik atau verbal secara berulang setelah pembinaan', points: 20, category: 'Berat', bintangAspect: 'ADAB' },
];



/**
 * Entri direktori siswa minimal untuk UI pemilihan siswa saat mencatat
 * pelanggaran kolaboratif (F17-2). Hanya berisi id, nama, dan nama kelas —
 * tidak ada nilai/profil/data sensitif lain.
 */
export type StudentDirectoryEntry = {
    id: string;
    name: string;
    class_name: string | null;
};

/**
 * Mengambil direktori siswa aktif (id, nama, nama kelas) via RPC
 * SECURITY DEFINER get_student_directory(). Dipakai agar SEMUA guru dapat
 * memilih siswa mana pun ketika mencatat pelanggaran, tanpa mengekspos data
 * sensitif siswa milik guru lain.
 */
export const getStudentDirectory = async (): Promise<StudentDirectoryEntry[]> => {
    const { data, error } = await supabase.rpc('get_student_directory');
    if (error) throw error;
    return (data || []) as StudentDirectoryEntry[];
};