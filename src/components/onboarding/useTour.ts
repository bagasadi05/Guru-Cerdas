import { createContext, useContext } from 'react';

export interface TourStep {
    id: string;
    target: string; // CSS selector
    title: string;
    content: string;
    position?: 'top' | 'bottom' | 'left' | 'right' | 'center';
    action?: {
        label: string;
        onClick: () => void;
    };
    onEnter?: () => void;
    onExit?: () => void;
}

export interface TourContextValue {
    isActive: boolean;
    currentStep: number;
    steps: TourStep[];
    start: (steps: TourStep[]) => void;
    next: () => void;
    prev: () => void;
    skip: () => void;
    complete: () => void;
    goTo: (step: number) => void;
}

export const TourContext = createContext<TourContextValue | null>(null);

export const useTour = (): TourContextValue => {
    const context = useContext(TourContext);
    if (!context) {
        throw new Error('useTour must be used within TourProvider');
    }
    return context;
};
