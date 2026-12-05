import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface DashboardSectionProps {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  /** Whether the section is collapsible */
  collapsible?: boolean;
  /** Default open state for collapsible sections */
  defaultOpen?: boolean;
  /** Additional class names for the section wrapper */
  className?: string;
  /** Additional class names for the content area */
  contentClassName?: string;
  /** Optional action button in the header */
  action?: React.ReactNode;
  /** Tutorial data attribute */
  dataTutorial?: string;
}

export const DashboardSection: React.FC<DashboardSectionProps> = ({
  title,
  subtitle,
  icon,
  children,
  collapsible = false,
  defaultOpen = true,
  className = '',
  contentClassName = '',
  action,
  dataTutorial,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  const showHeader = title || collapsible || action;

  return (
    <section className={`space-y-3 ${className}`} data-tutorial={dataTutorial}>
      {showHeader && (
        <div
          className={`flex items-center justify-between gap-3 ${collapsible ? 'min-h-[44px] cursor-pointer select-none rounded-xl px-1 -mx-1 hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition-colors' : ''}`}
          onClick={collapsible ? () => setIsOpen(!isOpen) : undefined}
          role={collapsible ? 'button' : undefined}
          tabIndex={collapsible ? 0 : undefined}
          aria-expanded={collapsible ? isOpen : undefined}
          onKeyDown={collapsible ? (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsOpen(!isOpen);
            }
          } : undefined}
        >
          <div className="flex items-center gap-2 min-w-0">
            {icon}
            {title && (
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  {title}
                </h2>
                {subtitle && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
                )}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {action}
            {collapsible && (
              <span
                className="h-11 w-11 sm:h-9 sm:w-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                aria-hidden="true"
              >
                {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            )}
          </div>
        </div>
      )}

      {(!collapsible || isOpen) && (
        <div className={`animate-fade-in ${contentClassName}`}>
          {children}
        </div>
      )}
    </section>
  );
};
