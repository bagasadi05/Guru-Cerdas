import React from 'react';
import {
    Calendar,
    ClipboardCheck,
    FileText,
    Users,
    HeartPulse,
    Bus,
    GraduationCap,
    Trophy,
    CreditCard,
    Flag
} from 'lucide-react';
import { AnnouncementTemplate, AnnouncementTemplateIcon } from './types';

// Re-export Announcement type and pagination constants for convenience
export type { Announcement } from './types';
export { USER_PAGE_SIZE, LOG_PAGE_SIZE } from './utils';

const currentYear = new Date().getFullYear();
const nextYear = currentYear + 1;

/**
 * Icon mapping for announcement templates
 */
export const templateIconMap: Record<AnnouncementTemplateIcon, React.ReactNode> = {
    calendar: <Calendar size={20} className="text-brand-500" />,
    'clipboard-check': <ClipboardCheck size={20} className="text-brand-500" />,
    'file-text': <FileText size={20} className="text-brand-500" />,
    users: <Users size={20} className="text-brand-500" />,
    'heart-pulse': <HeartPulse size={20} className="text-brand-500" />,
    bus: <Bus size={20} className="text-brand-500" />,
    'graduation-cap': <GraduationCap size={20} className="text-brand-500" />,
    trophy: <Trophy size={20} className="text-brand-500" />,
    'credit-card': <CreditCard size={20} className="text-brand-500" />,
    flag: <Flag size={20} className="text-brand-500" />,
};

/**
 * Pre-defined announcement templates for quick creation
 */
export const announcementTemplates: AnnouncementTemplate[] = [
    {
        id: 'semester-break',
        title: 'Libur Semester Ganjil',
        content: `Libur semester ganjil tahun ajaran ${currentYear}/${nextYear} akan dimulai pada tanggal 20 Desember ${currentYear} sampai 5 Januari ${nextYear}. Selamat berlibur!`,
        audience_type: 'all',
        category: 'Akademik',
        icon: 'calendar'
    },
    {
        id: 'exam-schedule',
        title: 'Jadwal Ujian Semester',
        content: `Ujian Akhir Semester tahun ajaran ${currentYear}/${nextYear} akan dilaksanakan mulai tanggal 15-22 Desember ${currentYear}. Harap siswa mempersiapkan diri dengan baik.`,
        audience_type: 'students',
        category: 'Akademik',
        icon: 'clipboard-check'
    },
    {
        id: 'report-card',
        title: 'Pengambilan Rapor',
        content: `Pengambilan rapor semester ganjil tahun ajaran ${currentYear}/${nextYear} dilaksanakan pada tanggal 19 Desember ${currentYear}. Harap orang tua hadir tepat waktu.`,
        audience_type: 'parents',
        category: 'Akademik',
        icon: 'file-text'
    },
    {
        id: 'parent-meeting',
        title: 'Rapat Wali Murid',
        content: `Rapat wali murid akan dilaksanakan pada hari Sabtu, 14 Desember ${currentYear} pukul 09.00 WIB. Kehadiran wali murid sangat diharapkan.`,
        audience_type: 'parents',
        category: 'Umum',
        icon: 'users'
    },
    {
        id: 'vaccination',
        title: 'Vaksinasi Siswa',
        content: `Akan diadakan vaksinasi booster untuk seluruh siswa pada tanggal 10 Januari ${nextYear}. Harap orang tua hadir mendampingi.`,
        audience_type: 'all',
        category: 'Kesehatan',
        icon: 'heart-pulse'
    },
    {
        id: 'field-trip',
        title: 'Study Tour',
        content: `Study tour ke museum nasional akan dilaksanakan pada tanggal 25 Januari ${nextYear}. Biaya Rp 150.000 per siswa.`,
        audience_type: 'all',
        category: 'Kegiatan',
        icon: 'bus'
    },
    {
        id: 'teacher-training',
        title: 'Pelatihan Guru',
        content: `Pelatihan pengembangan metode pembelajaran akan dilaksanakan pada 5-7 Januari ${nextYear}. Semua guru wajib hadir.`,
        audience_type: 'teachers',
        category: 'Profesional',
        icon: 'graduation-cap'
    },
    {
        id: 'extracurricular',
        title: 'Pendaftaran Ekstrakurikuler',
        content: `Pendaftaran ekstrakurikuler semester genap dibuka mulai 8-15 Januari ${nextYear}. Silakan daftar melalui wali kelas.`,
        audience_type: 'students',
        category: 'Kegiatan',
        icon: 'trophy'
    },
    {
        id: 'payment-reminder',
        title: 'Pembayaran SPP',
        content: 'Mohon segera menyelesaikan pembayaran SPP bulan ini paling lambat tanggal 10. Terima kasih atas kerjasamanya.',
        audience_type: 'parents',
        category: 'Administrasi',
        icon: 'credit-card'
    },
    {
        id: 'independence-day',
        title: 'Peringatan Hari Kemerdekaan',
        content: `Dalam rangka memperingati Hari Kemerdekaan RI, akan diadakan upacara dan lomba-lomba pada 17 Agustus ${nextYear}.`,
        audience_type: 'all',
        category: 'Kegiatan',
        icon: 'flag'
    }
];
