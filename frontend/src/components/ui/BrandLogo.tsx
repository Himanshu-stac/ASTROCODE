interface BrandLogoProps {
  size?: 'sm' | 'md';
  showTagline?: boolean;
}

export function BrandLogo({ size = 'md', showTagline = false }: BrandLogoProps) {
  const iconBox = size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';
  const iconSvg = size === 'sm' ? 'h-4 w-4' : 'h-4 w-4';
  const wordSize = size === 'sm' ? 'text-sm' : 'text-[15px]';

  return (
    <div className="inline-flex items-center gap-2.5">
      <div
        className={`flex ${iconBox} shrink-0 items-center justify-center rounded-lg border border-accent-primary/30 bg-gradient-to-br from-accent-primary/20 to-accent-secondary/15 text-accent-primary`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className={iconSvg}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m8 9-4 3 4 3" />
          <path d="m16 9 4 3-4 3" />
          <path d="m13.5 6-3 12" />
        </svg>
      </div>
      <div className="flex items-baseline gap-2">
        <span className={`${wordSize} font-semibold tracking-tight text-content-primary`}>
          ASTROCODE
        </span>
        {showTagline && (
          <span className="hidden text-[11px] font-medium tracking-wide text-content-muted sm:inline">
            CHILL, PILL and CODE
          </span>
        )}
      </div>
    </div>
  );
}
