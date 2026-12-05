import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, MotionDiv } from './MotionComponents';
import { XCircleIcon } from '../Icons';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { duration, easing } from '../../styles/motion';

interface BottomSheetProps {
    isOpen: boolean;
    onClose: () => void;
    children: React.ReactNode;
    title?: string;
}

const SWIPE_DISMISS_THRESHOLD = 72;

const BottomSheet: React.FC<BottomSheetProps> = ({ isOpen, onClose, children, title }) => {
    const sheetRef = useRef<HTMLDivElement>(null);
    const previousActiveElement = useRef<HTMLElement | null>(null);
    const dragStartY = useRef<number | null>(null);
    const [dragOffset, setDragOffset] = useState(0);
    const [isDragging, setIsDragging] = useState(false);
    const { shouldReduceMotion } = useReducedMotion();
    const isClient = typeof document !== 'undefined';

    useEffect(() => {
        if (!isOpen) return;

        previousActiveElement.current = document.activeElement as HTMLElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        // Focus the sheet/container for accessibility
        const focusTimer = setTimeout(() => {
            const sheetContainer = sheetRef.current;
            if (sheetContainer) {
                const focusableElements = sheetContainer.querySelectorAll<HTMLElement>(
                    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
                );
                if (focusableElements.length > 0) {
                    focusableElements[0].focus();
                } else {
                    sheetContainer.focus();
                }
            }
        }, 100);

        return () => {
            clearTimeout(focusTimer);
            document.body.style.overflow = previousOverflow;
            previousActiveElement.current?.focus();
        };
    }, [isOpen]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (!isOpen) return;

            if (event.key === 'Escape') {
                onClose();
                return;
            }

            if (event.key === 'Tab' && sheetRef.current) {
                const focusableElements = sheetRef.current.querySelectorAll<HTMLElement>(
                    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
                );

                if (focusableElements.length === 0) return;

                const firstElement = focusableElements[0];
                const lastElement = focusableElements[focusableElements.length - 1];

                if (event.shiftKey && document.activeElement === firstElement) {
                    event.preventDefault();
                    lastElement.focus();
                } else if (!event.shiftKey && document.activeElement === lastElement) {
                    event.preventDefault();
                    firstElement.focus();
                }
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose]);

    const handleDragStart = (e: React.TouchEvent) => {
        if (e.touches.length !== 1) return;
        dragStartY.current = e.touches[0].clientY;
        setIsDragging(true);
    };

    const handleDragMove = (e: React.TouchEvent) => {
        if (dragStartY.current === null || e.touches.length !== 1) return;
        const deltaY = Math.max(0, e.touches[0].clientY - dragStartY.current);
        setDragOffset(deltaY);
    };

    const handleDragEnd = () => {
        if (dragStartY.current === null) return;
        const shouldClose = dragOffset >= SWIPE_DISMISS_THRESHOLD;
        dragStartY.current = null;
        setIsDragging(false);
        setDragOffset(0);
        if (shouldClose) {
            onClose();
        }
    };

    if (!isClient) return null;

    return createPortal(
        <AnimatePresence>
            {isOpen && (
                <div className="fixed inset-0 z-[10000] flex items-end justify-center sm:items-center">
                    {/* Backdrop */}
                    <MotionDiv
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: shouldReduceMotion ? 0 : duration.base }}
                        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
                        onClick={onClose}
                        aria-hidden="true"
                    />

                    {/* Sheet Content */}
                    <MotionDiv
                        ref={sheetRef}
                        tabIndex={-1}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="bottomsheet-title"
                        initial={shouldReduceMotion ? { opacity: 0 } : { y: '100%', scale: 1 }}
                        animate={shouldReduceMotion ? { opacity: 1 } : { y: dragOffset, scale: 1 }}
                        exit={shouldReduceMotion ? { opacity: 0 } : { y: '100%', scale: 1 }}
                        transition={
                            isDragging || shouldReduceMotion
                                ? { duration: 0 }
                                : { duration: duration.base, ease: easing.easeOut }
                        }
                        className="relative w-full max-w-lg bg-white dark:bg-slate-900 
                                  rounded-t-2xl sm:rounded-2xl shadow-xl 
                                  max-h-[85dvh] sm:max-h-[90dvh] flex flex-col focus:outline-none z-10"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Swipeable drag handle + header region on mobile */}
                        <div
                            onTouchStart={handleDragStart}
                            onTouchMove={handleDragMove}
                            onTouchEnd={handleDragEnd}
                            onTouchCancel={handleDragEnd}
                            className="touch-none shrink-0"
                        >
                            {/* Handle bar for mobile feel */}
                            <div
                                className="w-full flex justify-center pt-3 pb-1 sm:hidden cursor-grab active:cursor-grabbing"
                                onClick={onClose}
                                onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
                                role="presentation"
                                aria-hidden="true"
                            >
                                <div className="w-12 h-1.5 bg-gray-300 dark:bg-gray-700 rounded-full" />
                            </div>

                            {/* Header */}
                            <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 dark:border-gray-800">
                                <h3 id="bottomsheet-title" className="text-lg font-semibold text-gray-900 dark:text-white">
                                    {title || 'Menu'}
                                </h3>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    aria-label="Tutup bottom sheet"
                                    className="h-11 w-11 min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                                >
                                    <XCircleIcon className="w-6 h-6 text-gray-500" aria-hidden="true" />
                                </button>
                            </div>
                        </div>

                        {/* Scrollable Content */}
                        <div
                            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6"
                            style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1.5rem)' }}
                        >
                            {children}
                        </div>
                    </MotionDiv>
                </div>
            )}
        </AnimatePresence>,
        document.body
    );
};

export default BottomSheet;
