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
        x="22"
        y="22"
        width="468"
        height="468"
        rx="98"
        fill="none"
        stroke="#fff7ed"
        strokeOpacity={darkMode ? 0.24 : 0.32}
        strokeWidth="6"
      />

      <path
        d="M256 168c-44-32-104-42-162-28-14 3-24 15-24 29v216c0 15 14 27 29 24 54-11 114 0 157 32 43-32 103-43 157-32 15 3 29-9 29-24V169c0-14-10-26-24-29-58-14-118-4-162 28z"
        fill="#7c2d12"
        fillOpacity="0.24"
        transform="translate(0 14)"
      />

      <path
        d="M256 162c-46-33-108-43-168-29-14 3-24 15-24 30v218c0 15 14 27 29 24 55-11 118 0 163 32 45-32 108-43 163-32 15 3 29-9 29-24V163c0-15-10-27-24-30-60-14-122-4-168 29z"
        fill={`url(#${coverId})`}
      />

      <path d="M238 386h36v68l-18-15-18 15z" fill={`url(#${ribbonId})`} />

      <path
        d="M256 146c-42-30-100-40-156-27-11 3-18 12-18 23v212c0 12 11 22 23 19 52-11 108-1 151 29 43-30 99-40 151-29 12 3 23-7 23-19V142c0-11-7-20-18-23-56-13-114-3-156 27z"
        fill="#fffdf9"
      />

      <path d="M256 146v256" stroke="#e2cbb0" strokeWidth="8" strokeLinecap="round" />

      <g stroke="#ea580c" strokeOpacity="0.34" strokeWidth="18" strokeLinecap="round">
        <line x1="122" y1="194" x2="220" y2="204" />
        <line x1="122" y1="246" x2="220" y2="256" />
        <line x1="122" y1="298" x2="196" y2="306" />
      </g>

      <g fill={`url(#${letterId})`}>
        <rect x="294" y="166" width="40" height="176" rx="12" />
        <rect x="294" y="166" width="110" height="38" rx="12" />
        <rect x="294" y="238" width="90" height="36" rx="12" />
      </g>
    </svg>
  );
}
