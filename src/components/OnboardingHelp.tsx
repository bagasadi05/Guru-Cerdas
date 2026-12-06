import React, { useState, useEffect, useRef } from 'react';
import { X, ChevronRight, Play, Pause, Volume2, VolumeX, Maximize, HelpCircle, Search, Book, Video, Lightbulb } from 'lucide-react';
import { sanitizeDangerousHtml } from '../utils/sanitize';
import { TourProvider } from './onboarding/TourContext';
import { useTour, type TourStep } from './onboarding/useTour';

export { TourProvider, useTour, type TourStep };

/**
 * Onboarding & Help System
 * Features: Product tour, contextual tooltips, help center, video tutorials
 */

// ============================================
// TYPES
// ============================================

export interface HelpArticle {
    id: string;
    title: string;
    content: string;
    category: string;
    tags: string[];
    videoUrl?: string;
}

// ============================================
// CONTEXTUAL TOOLTIP
// ============================================

interface TooltipProps {
    content: string | React.ReactNode;
    children: React.ReactElement;
    position?: 'top' | 'bottom' | 'left' | 'right';
    delay?: number;
    showIcon?: boolean;
}

export const Tooltip: React.FC<TooltipProps> = ({
    content,
    children,
    position = 'top',
    delay = 200,
    showIcon = false
}) => {
    const [isVisible, setIsVisible] = useState(false);
    const timeoutRef = useRef<NodeJS.Timeout>();
    const triggerRef = useRef<HTMLDivElement>(null);

    const handleMouseEnter = () => {
        timeoutRef.current = setTimeout(() => setIsVisible(true), delay);
    };

    const handleMouseLeave = () => {
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        setIsVisible(false);
    };

    const positionClasses = {
        top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
        bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
        left: 'right-full top-1/2 -translate-y-1/2 mr-2',
        right: 'left-full top-1/2 -translate-y-1/2 ml-2'
    };

    const arrowClasses = {
        top: 'top-full left-1/2 -translate-x-1/2 border-t-slate-900 dark:border-t-slate-100 border-x-transparent border-b-transparent',
        bottom: 'bottom-full left-1/2 -translate-x-1/2 border-b-slate-900 dark:border-b-slate-100 border-x-transparent border-t-transparent',
        left: 'left-full top-1/2 -translate-y-1/2 border-l-slate-900 dark:border-l-slate-100 border-y-transparent border-r-transparent',
        right: 'right-full top-1/2 -translate-y-1/2 border-r-slate-900 dark:border-r-slate-100 border-y-transparent border-l-transparent'
    };

    return (
        <div
            ref={triggerRef}
            className="relative inline-flex items-center"
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
        >
            {children}
            {showIcon && (
                <HelpCircle className="w-3.5 h-3.5 ml-1 text-slate-400" />
            )}
            {isVisible && (
                <div
                    className={`absolute z-50 ${positionClasses[position]}`}
                    role="tooltip"
                >
                    <div className="relative px-3 py-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm rounded-lg shadow-lg whitespace-nowrap max-w-xs">
                        {content}
                        <div className={`absolute w-0 h-0 border-4 ${arrowClasses[position]}`} />
                    </div>
                </div>
            )}
        </div>
    );
};

// ============================================
// HELP CENTER
// ============================================

interface HelpCenterProps {
    isOpen: boolean;
    onClose: () => void;
    articles: HelpArticle[];
    onArticleClick?: (article: HelpArticle) => void;
}

export const HelpCenter: React.FC<HelpCenterProps> = ({
    isOpen,
    onClose,
    articles,
    onArticleClick
}) => {
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
    const [selectedArticle, setSelectedArticle] = useState<HelpArticle | null>(null);

    const categories = [...new Set(articles.map(a => a.category))];

    const filteredArticles = articles.filter(article => {
        const matchesSearch = !searchQuery ||
            article.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
            article.tags.some(tag => tag.toLowerCase().includes(searchQuery.toLowerCase()));
        const matchesCategory = !selectedCategory || article.category === selectedCategory;
        return matchesSearch && matchesCategory;
    });

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/50" onClick={onClose} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }} role="presentation" aria-hidden="true" />

            <div className="relative w-full max-w-3xl max-h-[80dvh] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-scale-in">
                {/* Header */}
                <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-brand-100 dark:bg-brand-900/40 flex items-center justify-center">
                            <Book className="w-5 h-5 text-brand-600 dark:text-brand-400" />
                        </div>
                        <div>
                            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                                {selectedArticle ? selectedArticle.title : 'Pusat Bantuan'}
                            </h2>
                            {selectedArticle && (
                                <button type="button"
                                    onClick={() => setSelectedArticle(null)}
                                    className="text-sm text-brand-600"
                                >
                                    ← Kembali
                                </button>
                            )}
                        </div>
                    </div>
                    <button type="button" onClick={onClose} aria-label="Tutup bantuan" className="p-2 text-slate-400 hover:text-slate-600">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {selectedArticle ? (
                    /* Article View */
                    <div className="flex-1 overflow-y-auto p-6">
                        {selectedArticle.videoUrl && (
                            <VideoPlayer url={selectedArticle.videoUrl} className="mb-6" />
                        )}
                        <div className="prose dark:prose-invert max-w-none [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_img]:shadow-md">
                            <div dangerouslySetInnerHTML={{ __html: sanitizeDangerousHtml(selectedArticle.content) }} />
                        </div>
                    </div>
                ) : (
                    <>
                        {/* Search */}
                        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="Cari artikel bantuan..."
                                    aria-label="Cari artikel bantuan"
                                    className="w-full pl-10 pr-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:ring-2 focus:ring-brand-500"
                                />
                            </div>
                        </div>

                        {/* Categories */}
                        <div className="flex items-center gap-2 p-4 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
                            <button type="button"
                                onClick={() => setSelectedCategory(null)}
                                className={`px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${!selectedCategory
                                    ? 'bg-brand-100 dark:bg-brand-900/40 text-brand-700'
                                    : 'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'
                                    }`}
                            >
                                Semua
                            </button>
                            {categories.map(cat => (
                                <button type="button"
                                    key={cat}
                                    onClick={() => setSelectedCategory(cat)}
                                    className={`px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${selectedCategory === cat
                                        ? 'bg-brand-100 dark:bg-brand-900/40 text-brand-700'
                                        : 'text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'
                                        }`}
                                >
                                    {cat}
                                </button>
                            ))}
                        </div>

                        {/* Articles List */}
                        <div className="flex-1 overflow-y-auto p-4">
                            <div className="grid gap-3">
                                {filteredArticles.map(article => (
                                    <button type="button"
                                        key={article.id}
                                        onClick={() => {
                                            setSelectedArticle(article);
                                            onArticleClick?.(article);
                                        }}
                                        className="flex items-start gap-3 p-4 bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-left transition-colors"
                                    >
                                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${article.videoUrl
                                            ? 'bg-red-100 dark:bg-red-900/40 text-red-700'
                                            : 'bg-blue-100 dark:bg-blue-900/40 text-blue-700'
                                            }`}>
                                            {article.videoUrl ? <Video className="w-5 h-5" /> : <Book className="w-5 h-5" />}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <h3 className="font-medium text-slate-900 dark:text-white">
                                                {article.title}
                                            </h3>
                                            <p className="text-sm text-slate-500 mt-0.5 line-clamp-2">
                                                {article.content.replace(/<[^>]*>/g, '').substring(0, 100)}...
                                            </p>
                                            <div className="flex items-center gap-2 mt-2">
                                                <span className="text-xs text-brand-600 bg-brand-50 dark:bg-brand-900/40 px-2 py-0.5 rounded">
                                                    {article.category}
                                                </span>
                                            </div>
                                        </div>
                                        <ChevronRight className="w-5 h-5 text-slate-400" />
                                    </button>
                                ))}

                                {filteredArticles.length === 0 && (
                                    <div className="text-center py-8 text-slate-500">
                                        Tidak ada artikel ditemukan
                                    </div>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

// ============================================
// VIDEO PLAYER
// ============================================

interface VideoPlayerProps {
    url: string;
    className?: string;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({ url, className = '' }) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isMuted, setIsMuted] = useState(false);
    const [progress, setProgress] = useState(0);
    const [duration, setDuration] = useState(0);
    const currentTime = duration > 0 ? (progress / 100) * duration : 0;

    const togglePlay = () => {
        if (videoRef.current) {
            if (isPlaying) {
                videoRef.current.pause();
            } else {
                videoRef.current.play();
            }
            setIsPlaying(!isPlaying);
        }
    };

    const toggleMute = () => {
        if (videoRef.current) {
            videoRef.current.muted = !isMuted;
            setIsMuted(!isMuted);
        }
    };

    const handleTimeUpdate = () => {
        if (videoRef.current) {
            setProgress((videoRef.current.currentTime / videoRef.current.duration) * 100);
        }
    };

    const handleLoadedMetadata = () => {
        if (videoRef.current) {
            setDuration(videoRef.current.duration);
        }
    };

    const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
        if (videoRef.current) {
            const rect = e.currentTarget.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const percentage = x / rect.width;
            videoRef.current.currentTime = percentage * videoRef.current.duration;
        }
    };

    const toggleFullscreen = () => {
        if (videoRef.current) {
            if (document.fullscreenElement) {
                document.exitFullscreen();
            } else {
                videoRef.current.requestFullscreen();
            }
        }
    };

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    return (
        <div className={`relative rounded-xl overflow-hidden bg-black group ${className}`}>
            <video
                ref={videoRef}
                src={url}
                onTimeUpdate={handleTimeUpdate}
                onLoadedMetadata={handleLoadedMetadata}
                onEnded={() => setIsPlaying(false)}
                className="w-full aspect-video"
            />

            {/* Controls overlay */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent opacity-0 group-hover:opacity-100 transition-opacity">
                {/* Center play button */}
                {!isPlaying && (
                    <button type="button"
                        onClick={togglePlay}
                        className="absolute inset-0 flex items-center justify-center"
                    >
                        <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur flex items-center justify-center">
                            <Play className="w-8 h-8 text-white ml-1" />
                        </div>
                    </button>
                )}

                {/* Bottom controls */}
                <div className="absolute bottom-0 left-0 right-0 p-4">
                    {/* Progress bar */}
                    <div
                        className="h-1 bg-white/30 rounded-full mb-3 cursor-pointer"
                        onClick={handleSeek}
                    >
                        <div
                            className="h-full bg-brand-600 rounded-full"
                            style={{ width: `${progress}%` }}
                        />
                    </div>

                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <button type="button"
                                onClick={togglePlay}
                                aria-label={isPlaying ? 'Jeda video' : 'Putar video'}
                                className="text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black rounded"
                            >
                                {isPlaying ? <Pause className="w-5 h-5" aria-hidden="true" /> : <Play className="w-5 h-5" aria-hidden="true" />}
                            </button>
                            <button type="button"
                                onClick={toggleMute}
                                aria-label={isMuted ? 'Aktifkan suara' : 'Bisukan'}
                                className="text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black rounded"
                            >
                                {isMuted ? <VolumeX className="w-5 h-5" aria-hidden="true" /> : <Volume2 className="w-5 h-5" aria-hidden="true" />}
                            </button>
                            <span className="text-sm text-white/80">
                                {formatTime(currentTime)} / {formatTime(duration)}
                            </span>
                        </div>
                        <button type="button"
                            onClick={toggleFullscreen}
                            aria-label="Layar penuh"
                            className="text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black rounded"
                        >
                            <Maximize className="w-5 h-5" aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

// ============================================
// FEATURE TIP
// ============================================

interface FeatureTipProps {
    id: string;
    title: string;
    description: string;
    position?: 'top' | 'bottom' | 'left' | 'right';
    children: React.ReactNode;
}

export const FeatureTip: React.FC<FeatureTipProps> = ({
    id,
    title,
    description,
    position = 'bottom',
    children
}) => {
    const [isVisible, setIsVisible] = useState(false);
    const storageKey = `feature_tip_${id}`;

    useEffect(() => {
        const dismissed = localStorage.getItem(storageKey);
        if (!dismissed) {
            setTimeout(() => setIsVisible(true), 1000);
        }
    }, [storageKey]);

    const dismiss = () => {
        setIsVisible(false);
        localStorage.setItem(storageKey, 'true');
    };

    const positionClasses = {
        top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
        bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
        left: 'right-full top-1/2 -translate-y-1/2 mr-2',
        right: 'left-full top-1/2 -translate-y-1/2 ml-2'
    };

    return (
        <div className="relative inline-block">
            {children}
            {isVisible && (
                <div className={`absolute z-50 ${positionClasses[position]} animate-scale-in`}>
                    <div className="w-64 p-4 bg-brand-600 text-white rounded-xl shadow-lg">
                        <div className="flex items-start gap-2 mb-2">
                            <Lightbulb className="w-5 h-5 flex-shrink-0" />
                            <h4 className="font-medium">{title}</h4>
                        </div>
                        <p className="text-sm text-brand-100 mb-3">{description}</p>
                        <button type="button"
                            onClick={dismiss}
                            className="text-sm font-medium text-brand-200 hover:text-white"
                        >
                            Mengerti
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

// ============================================
// HELP BUTTON
// ============================================

export const HelpButton: React.FC<{
    onClick: () => void;
    className?: string;
}> = ({ onClick, className = '' }) => {
    return (
        <button type="button"
            id="tour-help-button"
            onClick={onClick}
            className={`fixed bottom-24 lg:bottom-4 right-4 w-12 h-12 bg-brand-600 hover:bg-brand-700 text-white rounded-full shadow-lg flex items-center justify-center z-40 transition-all hover:scale-105 ${className}`}
            aria-label="Bantuan"
        >
            <HelpCircle className="w-6 h-6" />
        </button>
    );
};

// ============================================
// EXPORTS
// ============================================

export default {
    TourProvider,
    useTour,
    Tooltip,
    HelpCenter,
    VideoPlayer,
    FeatureTip,
    HelpButton
};
