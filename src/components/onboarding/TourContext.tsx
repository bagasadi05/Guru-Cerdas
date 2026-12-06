import React, { useState, useCallback, lazy, Suspense } from 'react';
import { TourContext, type TourStep } from './useTour';

// Loaded on demand only when a product tour is actively started.
const LazyTourOverlay = lazy(() => import('./TourOverlay'));

export const TourProvider: React.FC<{
    children: React.ReactNode;
    onComplete?: () => void;
    storageKey?: string;
}> = ({
    children,
    onComplete,
    storageKey = 'portal_guru_tour_completed',
}) => {
    const [isActive, setIsActive] = useState(false);
    const [currentStep, setCurrentStep] = useState(0);
    const [steps, setSteps] = useState<TourStep[]>([]);

    const start = useCallback((tourSteps: TourStep[]) => {
        if (localStorage.getItem(storageKey)) {
            return;
        }
        setSteps(tourSteps);
        setCurrentStep(0);
        setIsActive(true);
        tourSteps[0]?.onEnter?.();
    }, [storageKey]);

    const complete = useCallback(() => {
        steps[currentStep]?.onExit?.();
        setIsActive(false);
        localStorage.setItem(storageKey, 'true');
        onComplete?.();
    }, [currentStep, steps, onComplete, storageKey]);

    const next = useCallback(() => {
        if (currentStep < steps.length - 1) {
            steps[currentStep]?.onExit?.();
            setCurrentStep((prev) => prev + 1);
            steps[currentStep + 1]?.onEnter?.();
        } else {
            complete();
        }
    }, [currentStep, steps, complete]);

    const prev = useCallback(() => {
        if (currentStep > 0) {
            steps[currentStep]?.onExit?.();
            setCurrentStep((prev) => prev - 1);
            steps[currentStep - 1]?.onEnter?.();
        }
    }, [currentStep, steps]);

    const skip = useCallback(() => {
        steps[currentStep]?.onExit?.();
        setIsActive(false);
        localStorage.setItem(storageKey, 'true');
    }, [currentStep, steps, storageKey]);

    const goTo = useCallback((step: number) => {
        if (step >= 0 && step < steps.length) {
            steps[currentStep]?.onExit?.();
            setCurrentStep(step);
            steps[step]?.onEnter?.();
        }
    }, [currentStep, steps]);

    return (
        <TourContext.Provider value={{ isActive, currentStep, steps, start, next, prev, skip, complete, goTo }}>
            {children}
            {isActive && (
                <Suspense fallback={null}>
                    <LazyTourOverlay />
                </Suspense>
            )}
        </TourContext.Provider>
    );
};
