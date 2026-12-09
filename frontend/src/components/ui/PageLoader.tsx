import { Loader2 } from 'lucide-react';

interface PageLoaderProps {
  label?: string;
}

export function PageLoader({ label = 'Loading ASTROCODE...' }: PageLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen items-center justify-center bg-canvas text-content-secondary"
    >
      <div className="flex items-center gap-2.5 rounded-panel border border-border-subtle bg-surface px-4 py-2.5 text-sm shadow-sm">
        <Loader2 className="h-4 w-4 animate-spin text-accent-primary" />
        <span>{label}</span>
      </div>
    </div>
  );
}

export function PanelLoader({ label = 'Loading panel...' }: PageLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-full min-h-[120px] w-full items-center justify-center gap-2 bg-surface/60 p-4 text-xs text-content-secondary"
    >
      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-primary" />
      <span>{label}</span>
    </div>
  );
}
