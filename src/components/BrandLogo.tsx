import { useId } from 'react';

interface BrandLogoProps {
  darkMode?: boolean;
  className?: string;
}

/**
 * Unified flash-Reader brand emblem combining an open two-page book
 * with a bold 'F' monogram on the right page.
 */
export function BrandLogo({ darkMode = false, className = 'h-11 w-11' }: BrandLogoProps) {
  const uid = useId();
  const bgId = `brand-bg-${uid}`;
  const coverId = `brand-cover-${uid}`;
  const letterId = `brand-f-${uid}`;
  const ribbonId = `brand-ribbon-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      className={className}
      role="img"
      aria-label="flash-Reader logo"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
          {darkMode ? (
            <>
              <stop offset="0%" stopColor="#d97706" />
              <stop offset="55%" stopColor="#b45309" />
              <stop offset="100%" stopColor="#78350f" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#fb923c" />
              <stop offset="52%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#d97706" />
            </>
          )}
        </linearGradient>
        <linearGradient id={coverId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffedd5" />
          <stop offset="100%" stopColor="#fdba74" />
        </linearGradient>
        <linearGradient id={letterId} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor={darkMode ? '#b45309' : '#ea580c'} />
          <stop offset="100%" stopColor={darkMode ? '#7c2d12' : '#9a3412'} />
        </linearGradient>
        <linearGradient id={ribbonId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>

      <rect width="512" height="512" rx="118" fill={`url(#${bgId})`} />
      <rect
        x="20"
        y="20"
        width="472"
        height="472"
        rx="100"
        fill="none"
        stroke="#fff7ed"
        strokeOpacity={darkMode ? 0.24 : 0.32}
        strokeWidth="6"
      />

      <path
        d="M256 154c-48-34-114-44-178-30-15 3-26 16-26 31v230c0 16 15 29 31 26 59-12 124 0 173 34 49-34 114-46 173-34 16 3 31-10 31-26V155c0-15-11-28-26-31-64-14-130-4-178 30z"
        fill="#7c2d12"
        fillOpacity="0.24"
        transform="translate(0 14)"
      />

      <path
        d="M256 148c-50-35-118-45-184-31-15 3-26 16-26 32v232c0 16 15 29 31 26 60-12 128 0 179 34 51-34 119-46 179-34 16 3 31-10 31-26V149c0-16-11-29-26-32-66-14-134-4-184 31z"
        fill={`url(#${coverId})`}
      />

      <path d="M236 392h40v72l-20-16-20 16z" fill={`url(#${ribbonId})`} />

      <path
        d="M256 130c-46-32-110-42-170-28-12 3-20 13-20 25v226c0 13 12 24 25 21 56-12 118-1 165 31 47-32 109-43 165-31 13 3 25-8 25-21V127c0-12-8-22-20-25-60-14-124-4-170 28z"
        fill="#fffdf9"
      />

      <path d="M256 130v275" stroke="#e2cbb0" strokeWidth="9" strokeLinecap="round" />

      <g stroke="#ea580c" strokeOpacity="0.38" strokeWidth="22" strokeLinecap="round">
        <line x1="108" y1="184" x2="216" y2="195" />
        <line x1="108" y1="242" x2="216" y2="253" />
        <line x1="108" y1="300" x2="192" y2="309" />
      </g>

      <g fill={`url(#${letterId})`}>
        <rect x="292" y="150" width="46" height="202" rx="13" />
        <rect x="292" y="150" width="122" height="44" rx="13" />
        <rect x="292" y="232" width="100" height="40" rx="13" />
      </g>
    </svg>
  );
}
