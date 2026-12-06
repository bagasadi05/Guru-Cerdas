import React, { useState, useEffect, useRef } from 'react';
import { ChevronRight, ChevronLeft, Check } from 'lucide-react';
import { useTour } from './useTour';

const TourOverlay: React.FC = () => {
    const { currentStep, steps, next, prev, skip, complete } = useTour();
    const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
    const dialogRef = useRef<HTMLDivElement>(null);
    const primaryButtonRef = useRef<HTMLButtonElement>(null);
    const step = steps[currentStep];

    useEffect(() => {
        if (!step) return;

        const updateTargetRect = () => {
            const target = document.querySelector(step.target);
            if (target) {
                setTargetRect(target.getBoundingClientRect());
            } else {
                setTargetRect(null);
            }
        };

        const rafId = window.requestAnimationFrame(() => {
            const target = document.querySelector(step.target);
            if (target) {
                setTargetRect(target.getBoundingClientRect());
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } else {
                setTargetRect(null);
            }
        });

        window.addEventListener('resize', updateTargetRect);
        window.addEventListener('scroll', updateTargetRect, { passive: true, capture: true });
        return () => {
            window.cancelAnimationFrame(rafId);
            window.removeEventListener('resize', updateTargetRect);
            window.removeEventListener('scroll', updateTargetRect, true);
        };
    }, [step]);

    useEffect(() => {
        if (!step) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                skip();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [step, skip]);

    useEffect(() => {
        if (!step) return;
        const focusTarget = primaryButtonRef.current ?? dialogRef.current;
        if (focusTarget) {
            focusTarget.focus();
        }
    }, [currentStep, step]);

    if (!step) return null;

    const isLastStep = currentStep === steps.length - 1;
    const isFirstStep = currentStep === 0;

    const POPUP_WIDTH = 320; // w-80
    const getPopupStyle = (): React.CSSProperties => {
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const margin = 8;
        const width = Math.min(POPUP_WIDTH, viewportWidth - margin * 2);
        const half = width / 2;
        const clampCenter = (x: number) => {
            const min = half + margin;
            const max = viewportWidth - half - margin;
            return Math.min(Math.max(x, min), Math.max(min, max));
        };
        const clampLeft = (x: number) => {
            const min = margin;
            const max = Math.max(margin, viewportWidth - width - margin);
            return Math.min(Math.max(x, min), max);
        };

        if (!targetRect || step.position === 'center') {
            return {
                top: Math.max(12, (viewportHeight - 240) / 2),
                left: Math.max(margin, (viewportWidth - width) / 2),
                width,
            };
        }

        const offset = 12;
        const rawPosition = step.position || 'bottom';
        const isNarrowMobile = viewportWidth <= 480;
        const effectivePosition =
            isNarrowMobile && (rawPosition === 'left' || rawPosition === 'right')
                ? targetRect.bottom + offset + 220 <= viewportHeight
                    ? 'bottom'
                    : 'top'
                : rawPosition;

        switch (effectivePosition) {
            case 'top':
                return {
                    bottom: Math.max(margin, viewportHeight - targetRect.top + offset),
                    left: clampCenter(targetRect.left + targetRect.width / 2),
                    transform: 'translateX(-50%)',
                    width,
                };
            case 'bottom':
                return {
                    top: Math.min(targetRect.bottom + offset, Math.max(margin, viewportHeight - 220)),
                    left: clampCenter(targetRect.left + targetRect.width / 2),
                    transform: 'translateX(-50%)',
                    width,
                };
            case 'left':
                return {
                    top: Math.min(
                        Math.max(targetRect.top + targetRect.height / 2, 120),
                        Math.max(120, viewportHeight - 120)
                    ),
                    left: clampLeft(targetRect.left - offset - width),
                    transform: 'translateY(-50%)',
                    width,
                };
            case 'right':
                return {
                    top: Math.min(
                        Math.max(targetRect.top + targetRect.height / 2, 120),
                        Math.max(120, viewportHeight - 120)
                    ),
                    left: clampLeft(targetRect.right + offset),
                    transform: 'translateY(-50%)',
                    width,
                };
            default:
                return {};
        }
    };

    return (
        <div className="fixed inset-0 z-[100]">
            {/* Backdrop with hole */}
            <svg className="absolute inset-0 w-full h-full" aria-hidden="true">
                <defs>
                    <mask id="tour-mask">
                        <rect x="0" y="0" width="100%" height="100%" fill="white" />
                        {targetRect && (
                            <rect
                                x={targetRect.left - 8}
                                y={targetRect.top - 8}
                                width={targetRect.width + 16}
                                height={targetRect.height + 16}
                                rx="12"
                                fill="black"
                            />
                        )}
                    </mask>
                </defs>
                <rect
                    x="0"
                    y="0"
                    width="100%"
                    height="100%"
                    fill="rgba(0,0,0,0.7)"
                    mask="url(#tour-mask)"
                />
            </svg>

            {/* Target highlight */}
            {targetRect && (
                <div
                    aria-hidden="true"
                    className="absolute border-2 border-brand-500 rounded-xl animate-pulse pointer-events-none"
                    style={{
                        left: targetRect.left - 8,
                        top: targetRect.top - 8,
                        width: targetRect.width + 16,
                        height: targetRect.height + 16,
                    }}
                />
            )}

            {/* Tooltip popup */}
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="tour-overlay-title"
                aria-describedby="tour-overlay-content"
                tabIndex={-1}
                className="absolute w-80 max-w-[calc(100vw-16px)] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-5 animate-fade-in outline-none"
                style={getPopupStyle()}
            >
                <div className="flex items-center gap-1 mb-3" aria-hidden="true">
                    {steps.map((_, i) => (
                        <div
                            key={i}
                            className={`h-1 flex-1 rounded-full transition-colors ${i <= currentStep ? 'bg-brand-600' : 'bg-slate-200 dark:bg-slate-700'}`}
                        />
                    ))}
                </div>

                <h3
                    id="tour-overlay-title"
                    className="text-lg font-semibold text-slate-900 dark:text-white mb-2"
                >
                    {step.title}
                </h3>
                <p
                    id="tour-overlay-content"
                    className="text-slate-600 dark:text-slate-400 mb-4"
                >
                    {step.content}
                </p>

                {step.action && (
                    <button
                        type="button"
                        onClick={step.action.onClick}
                        className="w-full mb-3 px-4 min-h-[44px] py-2 bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-400 rounded-xl font-medium hover:bg-brand-200 dark:hover:bg-brand-900/60 transition-colors"
                    >
                        {step.action.label}
                    </button>
                )}

                <div className="flex items-center justify-between gap-2">
                    <button
                        type="button"
                        onClick={skip}
                        className="min-h-[44px] px-3 inline-flex items-center text-sm text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 rounded-xl transition-colors"
                    >
                        Lewati
                    </button>
                    <div className="flex items-center gap-2">
                        {!isFirstStep && (
                            <button
                                type="button"
                                onClick={prev}
                                aria-label="Langkah sebelumnya"
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
                            >
                                <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                            </button>
                        )}
                        <button
                            ref={primaryButtonRef}
                            type="button"
                            onClick={isLastStep ? complete : next}
                            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-medium transition-colors"
                        >
                            {isLastStep ? 'Selesai' : 'Lanjut'}
                            {isLastStep ? <Check className="w-4 h-4" aria-hidden="true" /> : <ChevronRight className="w-4 h-4" aria-hidden="true" />}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TourOverlay;
