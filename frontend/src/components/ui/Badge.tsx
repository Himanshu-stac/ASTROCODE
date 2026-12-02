import type { ReactNode } from 'react';

export type BadgeVariant = 'default' | 'accent' | 'cyan' | 'success' | 'error' | 'warning';

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-panel text-content-secondary border-border-subtle',
  accent: 'bg-accent-primary/15 text-accent-primary border-accent-primary/30',
  cyan: 'bg-accent-secondary/15 text-accent-secondary border-accent-secondary/30',
  success: 'bg-status-success/15 text-status-success border-status-success/30',
  error: 'bg-status-error/15 text-status-error border-status-error/30',
  warning: 'bg-status-warning/15 text-status-warning border-status-warning/30',
};

export function Badge({ variant = 'default', children, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${variantClasses[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
