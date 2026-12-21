import React from 'react';

export type SwitchProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Switch = React.forwardRef<HTMLInputElement, SwitchProps>(
  ({ className, checked, ...props }, ref) => {
    return (
      <label className={`relative inline-flex items-center min-h-[44px] min-w-[44px] justify-center cursor-pointer${className ? ` ${className}` : ''}`}>
        <input
          type="checkbox"
          role="switch"
          aria-checked={checked !== undefined ? Boolean(checked) : undefined}
          checked={checked}
          className="sr-only peer"
          ref={ref}
          {...props}
        />
        <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500/50 dark:peer-focus-visible:ring-emerald-400/50 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-1/2 after:-translate-y-1/2 after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-emerald-600 relative"></div>
      </label>
    );
  }
);
Switch.displayName = 'Switch';
