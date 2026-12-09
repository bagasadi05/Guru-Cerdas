import { generateGeminiJson } from './geminiService';

export interface AIStudentAdjustment {
    student_id: string;
    student_name: string;
    original_score: number;
    formula_score: number;
    ai_score: number;
    rationale: string;
}

export interface AIGradeAdjustmentResult {
    class_analysis: string;
    adjustments: AIStudentAdjustment[];
    isFallback?: boolean;
}

const ROMAN_LEVEL_MAP: Record<string, number> = {
    VI: 6,
    V: 5,
    IV: 4,
    III: 3,
    II: 2,
    I: 1,
};

/**
 * Parse elementary class level (1-6) from Arabic or Roman numeral class names
 * such as "4A", "Kelas 5B", "III.B", "IV.A", or "VI.A".
 */
export const parseClassLevel = (className?: string): number | null => {
    if (!className) return null;
    const trimmed = className.trim().toUpperCase();
    const arabicMatch = trimmed.match(/\b([1-6])(?:[.\s-]?[A-Z])?\b/) || trimmed.match(/([1-6])/);
    if (arabicMatch) {
        return parseInt(arabicMatch[1], 10);
    }
    const romanMatch = trimmed.match(/\b(VI|IV|V|III|II|I)(?=[.\s-]|$)/);
    if (romanMatch && ROMAN_LEVEL_MAP[romanMatch[1]]) {
        return ROMAN_LEVEL_MAP[romanMatch[1]];
    }
    return null;
};

export const getTargetAvgRange = (className?: string): { min: number; max: number } => {
    const level = parseClassLevel(className);
    if (level !== null && level >= 4 && level <= 6) {
        return { min: 84, max: 98 };
    }
    return { min: 81, max: 98 };
};

const sanitizePromptLabel = (value: string, fallback: string): string => {
    const cleaned = (value || '')
        // eslint-disable-next-line no-control-regex
        .replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ')
        .replace(/["`\\]/g, '')
        .trim()
        .slice(0, 100);
    return cleaned || fallback;
};

/**
 * Apply the Excel-like grading formula: NewScore = (Score * Weight) + Constant
 * Returns rounded integer score between 0 and 100.
 */
export const calculateFormulaScore = (
    score: number,
    weight: number = 0.6,
    constant: number = 40,
    minGrade: number = 0,
    maxGrade: number = 100
): number => {
    if (!Number.isFinite(score)) return 0;
    if (score < 0 || score > 100) return score;
    const safeWeight = Number.isFinite(weight) ? weight : 0.6;
    const safeConstant = Number.isFinite(constant) ? constant : 40;
    const adjusted = (score * safeWeight) + safeConstant;
    return Math.min(maxGrade, Math.max(minGrade, Math.round(adjusted)));
};

/**
 * Call OpenRouter AI to analyze the grade distribution and generate a fair curve
 * that prevents compression issues in the 81-98 grade range.
 */
export const analyzeAndAdjustGradesWithAI = async (
    students: Array<{ id: string; name: string; score: number }>,
    subject: string,
    assessmentName: string,
    kkm: number = 75,
    formulaWeight: number = 0.6,
    formulaConstant: number = 40,
    targetAvgRange: { min: number; max: number } = { min: 81, max: 98 }
): Promise<AIGradeAdjustmentResult> => {
    const safeSubject = sanitizePromptLabel(subject, 'Mata Pelajaran');
    const safeAssessment = sanitizePromptLabel(assessmentName, 'Penilaian');

    // Keep formula_score uncapped at targetAvgRange.min so low scores retain differentiation
    // and anonymize student identifiers before sending to the external LLM.
    const anonymizedStudents = students.map((s, idx) => {
        const alias = `S${idx + 1}`;
        const formulaScore = calculateFormulaScore(s.score, formulaWeight, formulaConstant, 0, targetAvgRange.max);
        return {
            alias,
            student: s,
            original_score: s.score,
            formula_score: formulaScore
        };
    });

    const studentListForAI = anonymizedStudents.map(item => ({
        student_id: item.alias,
        original_score: item.original_score,
        formula_score: item.formula_score
    }));

    const systemInstruction = `Anda adalah asisten akademik AI Indonesia yang ahli dalam penilaian pendidikan dan statistika sekolah. Tugas Anda adalah melakukan audit nilai kelas dan memberikan penyesuaian (katrol) nilai yang adil.

Tujuan utama audit Anda adalah mencegah "efek kompresi" (high-tier compression bias) di mana siswa berprestasi tinggi (kisaran nilai asli 81-98) dirugikan karena selisih nilainya dipersempit dengan siswa bernilai rendah setelah rumus katrol linear applied.

PENTING: Rata-rata akhir kelas setelah penyesuaian (ai_score) WAJIB berada di kisaran target rata-rata sekolah: ${targetAvgRange.min} - ${targetAvgRange.max}.

Pedoman Penyesuaian AI (ai_score):
1. Batas nilai tertinggi (maksimal) setelah katrol adalah ${targetAvgRange.max}. Nilai siswa (ai_score) boleh mencapai ${targetAvgRange.max}, terutama bagi siswa dengan nilai asli tinggi.
2. Nilai terendah setelah katrol adalah ${targetAvgRange.min}. Tidak boleh ada nilai siswa (ai_score) di bawah ${targetAvgRange.min}.
3. Nilai di bawah KKM (${kkm}) yang terkatrol oleh rumus excel ke nilai tuntas (misal 50 menjadi 70) biarkan tuntas, namun pastikan siswa dengan nilai asli tinggi (81-98) mendapatkan apresiasi tambahan (ai_score lebih tinggi dari formula_score) agar jarak prestasi mereka tetap proporsional dan tidak terkejar terlalu dekat oleh siswa nilai rendah.
4. Rata-rata akhir rekomendasi nilai (ai_score) untuk seluruh siswa harus berada di rentang ${targetAvgRange.min} sampai ${targetAvgRange.max}.
5. Rekomendasi ai_score harus berkisar antara ${targetAvgRange.min} - ${targetAvgRange.max} dan merupakan bilangan bulat.
6. Justifikasi singkat (rationale) dalam Bahasa Indonesia untuk setiap penyesuaian.
7. Analisis kelas singkat (class_analysis) tentang sebaran prestasi.

Format JSON yang diharapkan:
{
  "class_analysis": "Analisis singkat tentang distribusi nilai kelas...",
  "adjustments": [
    {
      "student_id": "S1",
      "original_score": 85,
      "formula_score": 91,
      "ai_score": 93,
      "rationale": "Alasan penyesuaian..."
    }
  ]
}`;

    const prompt = `Lakukan audit nilai adil untuk mata pelajaran "${safeSubject}" - Penilaian "${safeAssessment}".
KKM Sekolah: ${kkm}
Rumus Excel yang diterapkan: =(${formulaWeight * 100}% * NilaiAsli) + ${formulaConstant}
Target Rata-rata Kelas: ${targetAvgRange.min} - ${targetAvgRange.max}

Daftar nilai siswa kelas:
${JSON.stringify(studentListForAI, null, 2)}

Tugas Anda:
1. Evaluasi sebaran nilai tersebut.
2. Hitung rekomendasi nilai baru (ai_score) yang adil untuk setiap siswa. Pastikan siswa di kisaran 81-98 tidak dirugikan oleh kompresi linear rumus tersebut, tidak ada nilai melebihi ${targetAvgRange.max} atau di bawah ${targetAvgRange.min}, dan RATA-RATA KELAS AKHIR memenuhi target (${targetAvgRange.min} - ${targetAvgRange.max}).
3. Kembalikan data dalam format JSON yang valid sesuai instruksi sistem.`;


    try {
        const result = await generateGeminiJson<AIGradeAdjustmentResult>(prompt, systemInstruction, 'grade-adjustment');
        
        // Remap anonymized aliases back to real student IDs and names locally
        const adjustmentByKey = new Map(
            (result.adjustments || []).map(a => [String(a.student_id || '').trim().toUpperCase(), a])
        );
        const resolvedAdjustments = anonymizedStudents.map(({ alias, student, original_score, formula_score }) => {
            const aiAdjusted =
                adjustmentByKey.get(alias.toUpperCase()) ||
                adjustmentByKey.get(String(student.id).trim().toUpperCase());
            const rawAiScore = aiAdjusted ? Number(aiAdjusted.ai_score) : NaN;
            const parsedAiScore = Number.isFinite(rawAiScore) ? Math.round(rawAiScore) : Math.max(targetAvgRange.min, formula_score);

            if (aiAdjusted) {
                return {
                    student_id: student.id,
                    student_name: student.name,
                    original_score,
                    formula_score,
                    ai_score: Math.min(targetAvgRange.max, Math.max(targetAvgRange.min, parsedAiScore)),
                    rationale: aiAdjusted.rationale || 'Penyesuaian terhitung otomatis.'
                };
            }

            return {
                student_id: student.id,
                student_name: student.name,
                original_score,
                formula_score,
                ai_score: Math.min(targetAvgRange.max, Math.max(targetAvgRange.min, formula_score)),
                rationale: 'Dipertahankan sesuai rumus default.'
            };
        });

        return {
            class_analysis: result.class_analysis || 'Analisis sebaran kelas berhasil diproses.',
            adjustments: resolvedAdjustments,
            isFallback: false
        };
    } catch (error) {
        console.error('Failed to adjust grades with AI:', error);
        return {
            class_analysis: 'Analisis AI tidak tersedia sementara waktu. Menggunakan formula default.',
            adjustments: anonymizedStudents.map(({ student, original_score, formula_score }) => ({
                student_id: student.id,
                student_name: student.name,
                original_score,
                formula_score,
                ai_score: formula_score,
                rationale: 'Menggunakan perhitungan rumus excel default.'
            })),
            isFallback: true
        };
    }
};
