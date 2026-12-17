import React, { useState } from 'react';

export interface RetryableExamImageProps {
  src: string;
  alt: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  title?: string;
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
  useSpanRetryTrigger?: boolean;
}

export const RetryableExamImage: React.FC<RetryableExamImageProps> = ({
  src,
  alt,
  className,
  loading,
  title,
  onClick,
  useSpanRetryTrigger = false,
}) => {
  const [loadState, setLoadState] = useState<{ src: string; failed: boolean; retryCount: number }>({
    src,
    failed: false,
    retryCount: 0,
  });

  const isCurrentSrc = loadState.src === src;
  const failed = isCurrentSrc && loadState.failed;
  const retryCount = isCurrentSrc ? loadState.retryCount : 0;

  if (failed) {
    const handleRetry = (e: React.SyntheticEvent) => {
      e.stopPropagation();
      e.preventDefault();
      setLoadState((prev) => ({
        src,
        failed: false,
        retryCount: (prev.src === src ? prev.retryCount : 0) + 1,
      }));
    };
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="inline-flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-200 mt-1"
      >
        <span>Gambar gagal dimuat.</span>
        {useSpanRetryTrigger ? (
          <span
            role="button"
            tabIndex={0}
            onClick={handleRetry}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') handleRetry(e);
            }}
            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
          >
            Muat Ulang
          </span>
        ) : (
          <button
            type="button"
            onClick={handleRetry}
            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
          >
            Muat Ulang
          </button>
        )}
      </div>
    );
  }

  const effectiveSrc =
    retryCount > 0 ? `${src}${src.includes('?') ? '&' : '?'}retry=${retryCount}` : src;

  return (
    <img
      src={effectiveSrc}
      alt={alt}
      loading={loading}
      decoding="async"
      title={title}
      onClick={onClick}
      onError={() =>
        setLoadState((prev) => ({
          src,
          failed: true,
          retryCount: prev.src === src ? prev.retryCount : 0,
        }))
      }
      className={className}
    />
  );
};
