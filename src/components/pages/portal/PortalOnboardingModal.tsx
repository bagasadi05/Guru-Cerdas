import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    BarChart3,
    Bell,
    ChevronLeft,
    ChevronRight,
    ClipboardCheck,
    MessageSquare,
    Sparkles,
    X,
} from 'lucide-react';

export const PORTAL_TUTORIAL_STORAGE_KEY = 'portal_wali_tutorial_seen_v1';

const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(',');

interface PortalOnboardingModalProps {
    isOpen: boolean;
    studentName: string;
    onClose: () => void;
    onOpenSettings?: () => void;
    onOpenCbt?: () => void;
}

interface TutorialStep {
    title: string;
    subtitle: string;
    description: string;
    highlights?: Array<{ label: string; tone: string }>;
    tips: string[];
    icon: React.ElementType;
    accentClass: string;
    actionLabel?: string;
    actionType?: 'settings' | 'cbt';
}

const STEPS: TutorialStep[] = [
    {
        title: 'Selamat Datang di Portal Wali',
        subtitle: '1 / 5 • Ringkasan Portal',
        description: 'Pantau perkembangan belajar anak dalam satu layar.',
        highlights: [
            { label: 'Nilai & Grafik', tone: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60' },
            { label: 'Absensi Harian', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60' },
            { label: 'Jadwal & ASH', tone: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60' },
            { label: 'Pesan Guru', tone: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60' },
        ],
        tips: [
            'Desktop: navigasi di bilah kiri.',
            'HP: 4 menu bawah + tombol "Lainnya".',
        ],
        icon: Sparkles,
        accentClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    },
    {
        title: 'Nilai, Absen & Rapor BINTANG',
        subtitle: '2 / 5 • Perkembangan',
        description: 'Semua capaian akademik dan karakter terpisah rapi per tab.',
        highlights: [
            { label: 'Perkembangan', tone: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60' },
            { label: 'Kehadiran', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60' },
            { label: 'Rapor BINTANG', tone: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60' },
        ],
        tips: [
            'Filter "Semua Smt / Ganjil / Genap" tersedia di kanan atas.',
        ],
        icon: BarChart3,
        accentClass: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    },
    {
        title: 'Ujian Online (CBT) & Jadwal ASH',
        subtitle: '3 / 5 • Ujian & Jadwal',
        description: 'Buka "Ujian Online (CBT)" lalu masuk dengan Nama/NISN dan Token Ujian dari guru.',
        tips: [
            'Jadwal pelajaran & Asesmen Sumatif Harian (ASH) ada di menu Jadwal & ASH.',
        ],
        icon: ClipboardCheck,
        accentClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
        actionLabel: 'Lihat Halaman Ujian CBT',
        actionType: 'cbt',
    },
    {
        title: 'Komunikasi Guru & Unduh PDF',
        subtitle: '4 / 5 • Komunikasi',
        description: 'Kirim pesan langsung ke wali kelas lewat menu Komunikasi.',
        tips: [
            'Unduh ringkasan perkembangan (PDF) dari Beranda atau menu Dokumen.',
        ],
        icon: MessageSquare,
        accentClass: 'bg-violet-500/15 text-violet-600 dark:text-violet-400',
    },
    {
        title: 'Simpan WA & Notifikasi',
        subtitle: '5 / 5 • Pengaturan',
        description: 'Simpan nomor WhatsApp aktif & nyalakan notifikasi agar info sekolah langsung masuk.',
        tips: [
            'Atur lewat ikon roda gigi di kanan atas.',
            'Panduan ini bisa dibuka ulang lewat tombol (?).',
        ],
        icon: Bell,
        accentClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
        actionLabel: 'Buka Pengaturan Sekarang',
        actionType: 'settings',
    },
];

export const PortalOnboardingModal: React.FC<PortalOnboardingModalProps> = ({
    isOpen,
    studentName,
    onClose,
    onOpenSettings,
    onOpenCbt,
}) => {
    const [stepIdx, setStepIdx] = useState(0);
    const dialogRef = useRef<HTMLDivElement>(null);

    const handleDismiss = useCallback(() => {
        setStepIdx(0);
        onClose();
    }, [onClose]);

    useEffect(() => {
        if (!isOpen) return;
        const previousActive = document.activeElement as HTMLElement | null;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const container = dialogRef.current;
        const getFocusable = () => (
            container
                ? Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
                    .filter((el) => el.offsetParent !== null)
                : []
        );

        const rafId = window.requestAnimationFrame(() => {
            const focusable = getFocusable();
            if (focusable.length > 0) {
                focusable[0].focus();
            } else {
                container?.focus();
            }
        });

        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                handleDismiss();
            } else if (e.key === 'ArrowRight') {
                setStepIdx((prev) => Math.min(STEPS.length - 1, prev + 1));
            } else if (e.key === 'ArrowLeft') {
                setStepIdx((prev) => Math.max(0, prev - 1));
            } else if (e.key === 'Tab') {
                const focusable = getFocusable();
                if (focusable.length === 0) {
                    e.preventDefault();
                    return;
                }
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                const active = document.activeElement as HTMLElement | null;
                if (e.shiftKey) {
                    if (!active || active === first || !container?.contains(active)) {
                        e.preventDefault();
                        last.focus();
                    }
                } else if (!active || active === last || !container?.contains(active)) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };
        document.addEventListener('keydown', handleKey);
        return () => {
            window.cancelAnimationFrame(rafId);
            document.removeEventListener('keydown', handleKey);
            document.body.style.overflow = previousOverflow;
            previousActive?.focus();
        };
    }, [isOpen, handleDismiss]);

    if (!isOpen) return null;

    const current = STEPS[stepIdx];
    const StepIcon = current.icon;
    const isFirst = stepIdx === 0;
    const isLast = stepIdx === STEPS.length - 1;

    const handleFinish = () => {
        try {
            localStorage.setItem(PORTAL_TUTORIAL_STORAGE_KEY, 'true');
        } catch {
            // Ignore storage errors in private browsing
        }
        setStepIdx(0);
        onClose();
    };

    const handleStepAction = () => {
        handleFinish();
        if (current.actionType === 'settings' && onOpenSettings) onOpenSettings();
        if (current.actionType === 'cbt' && onOpenCbt) onOpenCbt();
    };

    const modal = (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="portal-onboarding-title"
            onClick={handleFinish}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden outline-none"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Top Progress Bar */}
                <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800">
                    <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-emerald-600 transition-all duration-300"
                        style={{ width: `${((stepIdx + 1) / STEPS.length) * 100}%` }}
                    />
                </div>

                {/* Header */}
                <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-2">
                    <div className="flex items-center gap-3">
                        <div className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${current.accentClass}`}>
                            <StepIcon className="w-5 h-5" />
                        </div>
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-600 dark:text-emerald-400">
                                {current.subtitle}
                            </p>
                            <h3 id="portal-onboarding-title" className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                                {current.title}
                            </h3>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleFinish}
                        aria-label="Tutup panduan"
                        className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Body */}
                <div className="px-6 py-4 space-y-4">
                    {isFirst && (
                        <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 px-4 py-2.5 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200">
                            Assalamu&apos;alaikum! Panduan singkat portal <strong>{studentName}</strong>.
                        </div>
                    )}

                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {current.description}
                    </p>

                    {current.highlights && current.highlights.length > 0 && (
                        <div className={`grid gap-2 ${current.highlights.length === 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                            {current.highlights.map((chip) => (
                                <div
                                    key={chip.label}
                                    className={`rounded-xl border px-3 py-2 text-center text-xs font-semibold ${chip.tone}`}
                                >
                                    {chip.label}
                                </div>
                            ))}
                        </div>
                    )}

                    <ul className="space-y-2 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-4">
                        {current.tips.map((tip, i) => (
                            <li key={i} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                                <span className="mt-1 h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                                <span>{tip}</span>
                            </li>
                        ))}
                    </ul>

                    {current.actionLabel && (
                        <button
                            type="button"
                            onClick={handleStepAction}
                            className="w-full min-h-[44px] rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                        >
                            {current.actionLabel}
                        </button>
                    )}
                </div>

                {/* Step Dots + Footer Controls */}
                <div className="px-6 py-4 bg-slate-50/80 dark:bg-slate-900/80 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5" aria-hidden="true">
                        {STEPS.map((_, idx) => (
                            <span
                                key={idx}
                                className={`h-2 rounded-full transition-all duration-300 ${
                                    idx === stepIdx
                                        ? 'w-6 bg-emerald-600 dark:bg-emerald-400'
                                        : 'w-2 bg-slate-300 dark:bg-slate-700'
                                }`}
                            />
                        ))}
                    </div>

                    <div className="flex items-center gap-2">
                        {!isFirst ? (
                            <button
                                type="button"
                                onClick={() => setStepIdx((prev) => Math.max(0, prev - 1))}
                                className="inline-flex min-h-[44px] items-center gap-1 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                            >
                                <ChevronLeft className="w-4 h-4" />
                                Kembali
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={handleFinish}
                                className="min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition cursor-pointer"
                            >
                                Lewati
                            </button>
                        )}

                        {!isLast ? (
                            <button
                                type="button"
                                onClick={() => setStepIdx((prev) => Math.min(STEPS.length - 1, prev + 1))}
                                className="inline-flex min-h-[44px] items-center gap-1 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-emerald-500/20 transition cursor-pointer"
                            >
                                Lanjut
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={handleFinish}
                                className="inline-flex min-h-[44px] items-center px-5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-emerald-500/20 transition cursor-pointer"
                            >
                                Selesai & Mulai
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );

    return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
