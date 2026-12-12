import React, { useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { quizRules, QuizFormValues } from '../schemas';
import { validationResolver } from '../../../../utils/formValidation';
import { schoolDate } from '../../../../utils/reminderDates';
import { Button } from '../../../ui/Button';
import { Input } from '../../../ui/Input';
import { QuizPointRow } from '../types';
import { PointCategory } from '../ActivityTab';

interface QuizFormProps {
    defaultValues: QuizPointRow | null;
    onSubmit: (data: QuizFormValues) => void;
    onClose: () => void;
    isPending: boolean;
}

// Category options for dropdown
const CATEGORY_OPTIONS: { value: PointCategory; label: string; icon: string }[] = [
    { value: 'bertanya', label: 'Bertanya', icon: '❓' },
    { value: 'menjawab', label: 'Menjawab', icon: '💡' },
    { value: 'presentasi', label: 'Presentasi', icon: '🎤' },
    { value: 'diskusi', label: 'Diskusi', icon: '💬' },
    { value: 'tugas_tambahan', label: 'Tugas Tambahan', icon: '📝' },
    { value: 'lainnya', label: 'Lainnya', icon: '⭐' },
];

// Quick activity suggestions based on category
const ACTIVITY_SUGGESTIONS: Record<PointCategory, string[]> = {
    bertanya: [
        'Aktif bertanya di kelas',
        'Bertanya saat diskusi',
        'Mengajukan pertanyaan kritis',
        'Bertanya untuk klarifikasi'
    ],
    menjawab: [
        'Menjawab pertanyaan guru',
        'Menjawab dengan benar',
        'Berani menjawab di depan kelas',
        'Membantu teman menjawab'
    ],
    presentasi: [
        'Presentasi tugas kelompok',
        'Presentasi individu',
        'Mempresentasikan hasil diskusi',
        'Demo proyek'
    ],
    diskusi: [
        'Aktif dalam diskusi kelompok',
        'Memimpin diskusi',
        'Memberikan pendapat',
        'Menyimpulkan diskusi'
    ],
    tugas_tambahan: [
        'Mengerjakan soal tambahan',
        'Membantu teman belajar',
        'Membuat catatan lengkap',
        'Proyek tambahan'
    ],
    lainnya: [
        'Partisipasi aktif',
        'Membantu guru',
        'Kontribusi positif',
        'Inisiatif baik'
    ]
};

export const QuizForm: React.FC<QuizFormProps> = ({ defaultValues, onSubmit, onClose, isPending }) => {
    const isSubmittingRef = useRef(false);
    const { register, handleSubmit, control, setValue, formState: { errors } } = useForm<QuizFormValues>({
        resolver: validationResolver<QuizFormValues>(quizRules),
        defaultValues: {
            quiz_date: defaultValues?.quiz_date || schoolDate(),
            subject: defaultValues?.subject || '',
            quiz_name: defaultValues?.quiz_name || '',
            category: defaultValues?.category || null,
        }
    });

    const selectedCategory = useWatch({ control, name: 'category' });
    const suggestions = (selectedCategory && ACTIVITY_SUGGESTIONS[selectedCategory as PointCategory]) || [];

    const handleSuggestionClick = (suggestion: string) => {
        setValue('quiz_name', suggestion);
    };

    const handleFormSubmit = (data: QuizFormValues) => {
        if (isSubmittingRef.current || isPending) return;
        isSubmittingRef.current = true;
        try {
            onSubmit(data);
        } finally {
            setTimeout(() => { isSubmittingRef.current = false; }, 800);
        }
    };

    return (
        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
            {/* Category Selection */}
            <div>
                <label className="block text-sm font-medium mb-2">Kategori Aktivitas</label>
                <div className="grid grid-cols-3 gap-2">
                    {CATEGORY_OPTIONS.map((cat) => (
                        <label
                            key={cat.value}
                            className={`flex items-center gap-2 p-3 min-h-[44px] rounded-lg border-2 cursor-pointer transition-all focus-within:ring-2 focus-within:ring-brand-500 ${selectedCategory === cat.value
                                    ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30'
                                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                                }`}
                        >
                            <input
                                type="radio"
                                value={cat.value}
                                {...register('category')}
                                className="sr-only"
                            />
                            <span className="text-lg">{cat.icon}</span>
                            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{cat.label}</span>
                        </label>
                    ))}
                </div>
            </div>

            {/* Quick Suggestions */}
            {(suggestions?.length ?? 0) > 0 && (
                <div>
                    <label className="block text-sm font-medium mb-2 text-gray-500">Pilih Cepat:</label>
                    <div className="flex flex-wrap gap-2">
                        {suggestions.map((suggestion) => (
                            <button
                                key={suggestion}
                                type="button"
                                onClick={() => handleSuggestionClick(suggestion)}
                                className="min-h-[44px] sm:min-h-[36px] px-3.5 py-2 sm:py-1 inline-flex items-center text-xs rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-brand-100 dark:hover:bg-brand-900/30 hover:text-brand-600 dark:hover:text-brand-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 cursor-pointer active:scale-95"
                            >
                                {suggestion}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            <div className="grid grid-cols-2 gap-4">
                <div>
                    <label htmlFor="quiz-date" className="block text-sm font-medium mb-1">Tanggal</label>
                    <Input id="quiz-date" aria-label="Tanggal" type="date" {...register('quiz_date')} error={errors.quiz_date?.message} />
                </div>
                <div>
                    <label htmlFor="quiz-subject" className="block text-sm font-medium mb-1">Mata Pelajaran</label>
                    <Input id="quiz-subject" aria-label="Mata Pelajaran" {...register('subject')} placeholder="cth. IPA" error={errors.subject?.message} />
                </div>
            </div>

            <div>
                <label htmlFor="quiz-activity-desc" className="block text-sm font-medium mb-1">Deskripsi Aktivitas</label>
                <Input
                    id="quiz-activity-desc"
                    aria-label="Deskripsi Aktivitas"
                    {...register('quiz_name')}
                    placeholder="cth. Aktif bertanya di kelas"
                    error={errors.quiz_name?.message}
                />
                <p className="text-xs text-gray-400 mt-1">Deskripsi singkat tentang aktivitas siswa</p>
            </div>

            <div className="flex justify-end gap-2 pt-4">
                <Button type="button" variant="ghost" onClick={onClose} className="min-h-[44px] px-4">Batal</Button>
                <Button type="submit" disabled={isPending} className="min-h-[44px] px-4">{isPending ? 'Menyimpan...' : 'Simpan'}</Button>
            </div>
        </form>
    );
};
