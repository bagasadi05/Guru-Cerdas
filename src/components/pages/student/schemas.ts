import { z } from 'zod';
import { ValidationService } from '../../../services/ValidationService';
import { ValidationRules } from '../../../types';

export const editStudentSchema = z.object({
    name: z.string().min(1, "Nama lengkap harus diisi"),
    gender: z.enum(["Laki-laki", "Perempuan"]),
    class_id: z.string().min(1, "Kelas harus dipilih"),
    birth_date: z.string().optional().nullable(),
    nis: z.string().optional().nullable(),
    nisn: z.string().optional().nullable(),
    parent_name: z.string().optional().nullable(),
    parent_phone: z.string().optional().nullable(),
});

export const editStudentRules: ValidationRules = {
    name: [ValidationService.validators.required("Nama lengkap harus diisi")],
    gender: [ValidationService.validators.required()],
    class_id: [ValidationService.validators.required("Kelas harus dipilih")],
    parent_phone: [ValidationService.validators.phoneNumber("Nomor WhatsApp/telepon tidak valid")],
};

export const reportSchema = z.object({
    date: z.string().min(1, "Tanggal harus diisi"),
    title: z.string().min(1, "Judul harus diisi"),
    notes: z.string().min(1, "Catatan harus diisi"),
    category: z.enum(['akademik', 'perilaku', 'kesehatan', 'prestasi', 'lainnya']).optional().nullable(),
    tags: z.array(z.string()).optional().nullable(),
});

export const reportRules: ValidationRules = {
    date: [ValidationService.validators.required("Tanggal harus diisi")],
    title: [ValidationService.validators.required("Judul harus diisi")],
    notes: [ValidationService.validators.required("Catatan harus diisi")],
    // category and tags are optional
};

export const academicSchema = z.object({
    subject: z.string().min(1, "Mata pelajaran harus diisi"),
    assessment_name: z.string().min(1, "Nama penilaian harus diisi"),
    score: z.number().min(0, "Nilai minimal 0").max(100, "Nilai maksimal 100"),
    notes: z.string().optional(),
});

export const academicRules: ValidationRules = {
    subject: [ValidationService.validators.required("Mata pelajaran harus diisi")],
    assessment_name: [ValidationService.validators.required("Nama penilaian harus diisi")],
    score: [
        ValidationService.validators.required("Nilai harus diisi"),
        ValidationService.validators.number("Nilai harus berupa angka"),
        {
            validate: (value: unknown) => {
                if (value === null || value === undefined || value === '') return true;
                const num = Number(value);
                return Number.isFinite(num) && num >= 0 && num <= 100;
            },
            message: "Nilai harus antara 0 sampai 100",
        },
    ],
    // notes is optional
};

export const quizSchema = z.object({
    quiz_date: z.string().min(1, "Tanggal harus diisi"),
    subject: z.string().min(1, "Mata pelajaran harus diisi"),
    quiz_name: z.string().min(1, "Aktivitas harus diisi"),
    category: z.enum(['bertanya', 'presentasi', 'tugas_tambahan', 'menjawab', 'diskusi', 'lainnya']).optional().nullable(),
});

export const quizRules: ValidationRules = {
    quiz_date: [ValidationService.validators.required("Tanggal harus diisi")],
    subject: [ValidationService.validators.required("Mata pelajaran harus diisi")],
    quiz_name: [ValidationService.validators.required("Aktivitas harus diisi")],
    // category is optional
};

export const violationSchema = z.object({
    date: z.string().min(1, "Tanggal harus diisi"),
    description: z.string().min(1, "Jenis pelanggaran harus dipilih"),
    context_notes: z.string().optional().nullable(),
    severity: z.enum(['ringan', 'sedang', 'berat']).optional().nullable(),
});

export const violationRules: ValidationRules = {
    date: [ValidationService.validators.required("Tanggal harus diisi")],
    description: [ValidationService.validators.required("Jenis pelanggaran harus dipilih")],
    // severity is optional
};

export const communicationSchema = z.object({
    message: z.string().min(1, "Pesan tidak boleh kosong"),
});

export const communicationRules: ValidationRules = {
    message: [ValidationService.validators.required("Pesan tidak boleh kosong")],
};

export const achievementSchema = z.object({
    title: z.string().min(1, "Nama/Judul prestasi harus diisi"),
    category: z.enum(['akademik', 'non_akademik', 'seni', 'olahraga', 'keagamaan', 'lainnya']),
    level: z.enum(['sekolah', 'kecamatan', 'kabupaten_kota', 'provinsi', 'nasional', 'internasional']),
    rank: z.enum(['juara_1', 'juara_2', 'juara_3', 'harapan', 'finalis', 'partisipan']).optional().nullable(),
    organizer: z.string().optional().nullable(),
    date: z.string().min(1, "Tanggal prestasi harus diisi"),
    description: z.string().optional().nullable(),
    points: z.number().min(0, "Poin tidak boleh negatif").optional().nullable(),
    evidence_file: z.any().optional().nullable(),
});

export const achievementRules: ValidationRules = {
    title: [ValidationService.validators.required("Nama/Judul prestasi harus diisi")],
    category: [ValidationService.validators.required("Kategori harus dipilih")],
    level: [ValidationService.validators.required("Tingkat kompetisi harus dipilih")],
    date: [ValidationService.validators.required("Tanggal prestasi harus diisi")],
    points: [
        ValidationService.validators.number("Poin harus berupa angka"),
        {
            validate: (value: unknown) => {
                if (value === null || value === undefined || value === '') return true;
                const num = Number(value);
                return Number.isFinite(num) && num >= 0;
            },
            message: "Poin tidak boleh negatif",
        },
    ],
};

export type EditStudentFormValues = z.infer<typeof editStudentSchema>;
export type ReportFormValues = z.infer<typeof reportSchema>;
export type AcademicFormValues = z.infer<typeof academicSchema>;
export type QuizFormValues = z.infer<typeof quizSchema>;
export type ViolationFormValues = z.infer<typeof violationSchema>;
export type CommunicationFormValues = z.infer<typeof communicationSchema>;
export type AchievementFormValues = z.infer<typeof achievementSchema>;