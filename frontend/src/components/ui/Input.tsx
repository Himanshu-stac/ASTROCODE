import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, leftIcon, rightSlot, className = '', id, ...props }, ref) => {
    const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-xs font-medium text-content-secondary">
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <span className="pointer-events-none absolute left-3 text-content-muted">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            className={`h-9 w-full rounded-md border bg-canvas px-3 text-sm text-content-primary placeholder:text-content-muted focus:outline-none focus:ring-2 focus:ring-accent-primary/50 ${
              leftIcon ? 'pl-9' : ''
            } ${rightSlot ? 'pr-9' : ''} ${
              error ? 'border-status-error' : 'border-border-subtle focus:border-accent-primary'
            } ${className}`}
            {...props}
          />
          {rightSlot && <div className="absolute right-2 flex items-center">{rightSlot}</div>}
        </div>
        {error ? (
          <p className="text-xs text-status-error">{error}</p>
        ) : hint ? (
          <p className="text-xs text-content-muted">{hint}</p>
        ) : null}
      </div>
    );
  },
);

Input.displayName = 'Input';
