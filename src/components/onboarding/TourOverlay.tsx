import React, { useState, useEffect } from 'react';
import { ChevronRight, ChevronLeft, Check } from 'lucide-react';
import { useTour } from './useTour';

const TourOverlay: React.FC = () => {
    const { currentStep, steps, next, prev, skip, complete } = useTour();
    const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
    const step = steps[currentStep];

    useEffect(() => {
        if (!step) return;

        const findTarget = () => {
            const target = document.querySelector(step.target);
            if (target) {
                const rect = target.getBoundingClientRect();
                setTargetRect(rect);
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } else {
                setTargetRect(null);
            }
        };

        findTarget();
        window.addEventListener('resize', findTarget);
        return () => window.removeEventListener('resize', findTarget);
    }, [step]);

    if (!step) return null;

    const isLastStep = currentStep === steps.length - 1;
    const isFirstStep = currentStep === 0;

    const POPUP_WIDTH = 320; // w-80
    const getPopupStyle = (): React.CSSProperties => {
        const width = Math.min(POPUP_WIDTH, window.innerWidth - 16);
        const half = width / 2;
        const clampCenter = (x: number) => {
            const min = half + 8;
            const max = window.innerWidth - half - 8;
            return Math.min(Math.max(x, min), Math.max(min, max));
        };

        if (!targetRect || step.position === 'center') {
            return {
                top: Math.max(12, (window.innerHeight - 240) / 2),
                left: Math.max(8, (window.innerWidth - width) / 2),
                width,
            };
        }

        const offset = 12;

        switch (step.position || 'bottom') {
            case 'top':
                return {
                    bottom: window.innerHeight - targetRect.top + offset,
                    left: clampCenter(targetRect.left + targetRect.width / 2),
                    transform: 'translateX(-50%)',
                    width,
                };
            case 'bottom':
                return {
                    top: targetRect.bottom + offset,
                    left: clampCenter(targetRect.left + targetRect.width / 2),
                    transform: 'translateX(-50%)',
                    width,
                };
            case 'left':
                return {
                    top: targetRect.top + targetRect.height / 2,
                    right: window.innerWidth - targetRect.left + offset,
                    transform: 'translateY(-50%)',
                    width,
                };
            case 'right':
                return {
                    top: targetRect.top + targetRect.height / 2,
                    left: targetRect.right + offset,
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
            <svg className="absolute inset-0 w-full h-full">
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
                className="absolute w-80 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-5 animate-fade-in"
                style={getPopupStyle()}
            >
                <div className="flex items-center gap-1 mb-3">
                    {steps.map((_, i) => (
                        <div
                            key={i}
                            className={`h-1 flex-1 rounded-full transition-colors ${i <= currentStep ? 'bg-brand-600' : 'bg-slate-200 dark:bg-slate-700'}`}
                        />
                    ))}
                </div>

                <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                    {step.title}
                </h3>
                <p className="text-slate-600 dark:text-slate-400 mb-4">
                    {step.content}
                </p>

                {step.action && (
                    <button
                        type="button"
                        onClick={step.action.onClick}
                        className="w-full mb-3 px-4 py-2 bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-400 rounded-xl font-medium hover:bg-brand-200 dark:hover:bg-brand-900/60 transition-colors"
                    >
                        {step.action.label}
                    </button>
                )}

                <div className="flex items-center justify-between">
                    <button
                        type="button"
                        onClick={skip}
                        className="text-sm text-slate-500 hover:text-slate-700"
                    >
                        Lewati
                    </button>
                    <div className="flex items-center gap-2">
                        {!isFirstStep && (
                            <button
                                type="button"
                                onClick={prev}
                                className="p-2 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                            >
                                <ChevronLeft className="w-5 h-5" />
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={isLastStep ? complete : next}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-medium"
                        >
                            {isLastStep ? 'Selesai' : 'Lanjut'}
                            {isLastStep ? <Check className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TourOverlay;
