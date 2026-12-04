/**
 * Performance Optimization Hooks
 * Auto-detect low-spec devices and manage animations accordingly
 */

import { useState, useEffect, useCallback, useMemo } from 'react';

const REDUCED_MOTION_KEY = 'portal_guru_reduced_motion';
const LOW_PERF_MODE_KEY = 'portal_guru_low_perf_mode';
const DEVICE_CHECK_KEY = 'portal_guru_device_checked';

/**
 * Easy Mode's live state, as carried by the root element. AccessibilityProvider
 * writes it, and index.html sets it before first paint.
 */
function readEasyModeAttribute(): boolean {
    if (typeof document === 'undefined') return false;
    return document.documentElement.getAttribute('data-easy-mode') === 'true';
}

interface NavigatorWithHints extends Navigator {
    deviceMemory?: number;
    connection?: { effectiveType?: string };
    mozConnection?: { effectiveType?: string };
    webkitConnection?: { effectiveType?: string };
}

/**
 * Detect if device is low performance based on hardware specs
 */
function detectLowPerformanceDevice(): boolean {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;

    const nav = navigator as NavigatorWithHints;

    // Check hardware concurrency (CPU cores)
    const cores = nav.hardwareConcurrency || 4;

    // Check device memory (RAM in GB) - Chromium only; do not penalize browsers that omit it
    const memory = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;

    // Check connection type for slow network
    const connection = nav.connection || nav.mozConnection || nav.webkitConnection;
    const isSlowConnection = connection?.effectiveType === '2g' || connection?.effectiveType === 'slow-2g';

    // Check if mobile
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(nav.userAgent);

    // Check screen size (smaller screens often mean lower-end devices)
    const isSmallScreen = window.innerWidth < 768;

    // Calculate score (lower = worse performance)
    let score = 10;
    if (cores <= 2) score -= 3;
    else if (cores <= 4) score -= 1;

    if (memory !== null) {
        if (memory <= 2) score -= 3;
        else if (memory <= 4) score -= 1;
    }

    if (isSlowConnection) score -= 2;
    if (isMobile && cores <= 4) score -= 1;
    if (isSmallScreen && isMobile) score -= 1;

    // Consider low performance if score is 6 or below
    return score <= 6;
}

/**
 * Initialize auto-detection on first load
 */
function initializeAutoDetection(): boolean {
    if (typeof window === 'undefined') return false;

    const hasBeenChecked = localStorage.getItem(DEVICE_CHECK_KEY);
    const storedLowPerf = localStorage.getItem(LOW_PERF_MODE_KEY);
    const userPreference = localStorage.getItem(REDUCED_MOTION_KEY);

    if (!hasBeenChecked) {
        const isLowPerf = detectLowPerformanceDevice();
        localStorage.setItem(DEVICE_CHECK_KEY, 'true');

        if (isLowPerf && userPreference === null) {
            // Auto-enable reduced motion for low-perf devices
            document.documentElement.classList.add('reduce-motion');
            localStorage.setItem(LOW_PERF_MODE_KEY, 'true');
            return true;
        }
    }

    return storedLowPerf === 'true';
}

/**
 * Hook to detect if user prefers reduced motion
 * Also includes auto-detection for low-performance devices
 */
export function useReducedMotion() {
    // Initialize auto-detection synchronously on first render
    const [autoLowPerfMode] = useState(() => initializeAutoDetection());

    // Check OS/browser preference
    const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
        if (typeof window === 'undefined') return false;
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    });

    // User manual toggle (stored in localStorage)
    const [userPreference, setUserPreference] = useState<boolean | null>(() => {
        if (typeof window === 'undefined') return null;
        const stored = localStorage.getItem(REDUCED_MOTION_KEY);
        return stored !== null ? stored === 'true' : null;
    });

    // Easy Mode implies calm motion. Its CSS already flattens transitions, but
    // Framer Motion animates in JS and ignores CSS durations entirely — without
    // this the sidebar pill, page transitions and AnimatePresence kept moving.
    // Read from the DOM attribute rather than the context so this hook stays
    // usable outside AccessibilityProvider.
    const [isEasyMode, setIsEasyMode] = useState(() => readEasyModeAttribute());

    useEffect(() => {
        const root = document.documentElement;
        const observer = new MutationObserver(() => setIsEasyMode(readEasyModeAttribute()));
        observer.observe(root, { attributes: true, attributeFilter: ['data-easy-mode'] });
        return () => observer.disconnect();
    }, []);

    // Listen for OS preference changes
    useEffect(() => {
        const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        const handleChange = (e: MediaQueryListEvent) => {
            setPrefersReducedMotion(e.matches);
        };

        mediaQuery.addEventListener('change', handleChange);
        return () => mediaQuery.removeEventListener('change', handleChange);
    }, []);

    // Apply/remove reduce-motion class based on current state
    useEffect(() => {
        const shouldReduce = isEasyMode
            || (userPreference !== null ? userPreference : (prefersReducedMotion || autoLowPerfMode));

        if (shouldReduce) {
            document.documentElement.classList.add('reduce-motion');
        } else {
            document.documentElement.classList.remove('reduce-motion');
        }
    }, [isEasyMode, userPreference, prefersReducedMotion, autoLowPerfMode]);

    // Final decision: Easy Mode > user preference > auto detection > OS preference.
    // Easy Mode outranks the manual toggle: someone who turned it on is asking
    // for a calmer screen, whatever they picked earlier.
    const shouldReduceMotion = useMemo(() => {
        if (isEasyMode) return true;
        if (userPreference !== null) return userPreference;
        return prefersReducedMotion || autoLowPerfMode;
    }, [isEasyMode, userPreference, prefersReducedMotion, autoLowPerfMode]);

    const setReducedMotion = useCallback((value: boolean) => {
        setUserPreference(value);
        localStorage.setItem(REDUCED_MOTION_KEY, String(value));
        if (!value) {
            document.documentElement.classList.remove('reduce-motion');
        } else {
            document.documentElement.classList.add('reduce-motion');
        }
    }, []);

    // Helper to get optimized animation props for external use
    const resetToSystemPreference = useCallback(() => {
        setUserPreference(null);
        localStorage.removeItem(REDUCED_MOTION_KEY);
        localStorage.removeItem(LOW_PERF_MODE_KEY);
        localStorage.removeItem(DEVICE_CHECK_KEY);
    }, []);

    return {
        shouldReduceMotion,
        prefersReducedMotion,
        userPreference,
        autoLowPerfMode,
        setReducedMotion,
        resetToSystemPreference,
        isLowPerfDevice: autoLowPerfMode
    };
}

/**
 * Hook to detect if device is likely low-performance
 */
export function useIsLowPerformanceDevice() {
    // Initialize synchronously to avoid flash
    const [isLowPerf] = useState(() => detectLowPerformanceDevice());
    return isLowPerf;
}

/**
 * Get optimized animation props based on device performance
 */
export function getOptimizedAnimationProps(shouldReduceMotion: boolean) {
    if (shouldReduceMotion) {
        return {
            initial: { opacity: 1 },
            animate: { opacity: 1 },
            exit: { opacity: 1 },
            transition: { duration: 0 }
        };
    }
    return {};
}

/**
 * Get optimized Framer Motion variants
 */
export function getOptimizedVariants(shouldReduceMotion: boolean) {
    if (shouldReduceMotion) {
        return {
            initial: { opacity: 1 },
            animate: { opacity: 1 },
            exit: { opacity: 1 }
        };
    }
    return null; // Use default variants
}

export default useReducedMotion;
