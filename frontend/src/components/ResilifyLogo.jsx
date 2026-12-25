/**
 * Resilify AI — Custom Adaptive Brand Mark (ResilifyLogo.jsx)
 *
 * Crisp inline SVG replicating the interlocking circular orbital ring and
 * central four-point spark in slate-indigo (#2C3E5A), mist-periwinkle (#8FA8E8),
 * and eucalyptus-teal (#64C5B1). Adapts cleanly across both Dark & Light headers.
 */
import React, { useId } from "react";

export default function ResilifyLogo({
  size = 32,
  showWordmark = false,
  isActive = false,
  className = "",
}) {
  const uid = useId().replace(/:/g, "");
  const gradRibbonA = `resilify-ribbon-a-${uid}`;
  const gradRibbonB = `resilify-ribbon-b-${uid}`;
  const gradFold = `resilify-fold-${uid}`;
  const gradSpark = `resilify-spark-${uid}`;

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <span
        className={`relative inline-flex items-center justify-center flex-shrink-0 ${
          isActive ? "animate-breathe" : ""
        }`}
        style={{ width: size, height: size }}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute -inset-1 rounded-full bg-accent-primary/20 blur-md animate-pulse-slow"
          />
        )}
        <svg
          width={size}
          height={size}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="Resilify AI logo"
          className="relative z-10 overflow-visible"
        >
          <defs>
            <linearGradient id={gradRibbonA} x1="7" y1="26" x2="52" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#64C5B1" />
              <stop offset="48%" stopColor="#8FA8E8" />
              <stop offset="100%" stopColor="#D8F0EA" />
            </linearGradient>
            <linearGradient id={gradRibbonB} x1="57" y1="38" x2="12" y2="26" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#64C5B1" />
              <stop offset="48%" stopColor="#8FA8E8" />
              <stop offset="100%" stopColor="#D8F0EA" />
            </linearGradient>
            <linearGradient id={gradFold} x1="9" y1="14" x2="40" y2="52" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#2C3E5A" />
              <stop offset="100%" stopColor="#1D2B42" />
            </linearGradient>
            <linearGradient id={gradSpark} x1="20" y1="18" x2="44" y2="46" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E6F6F2" />
              <stop offset="55%" stopColor="#C8D9F6" />
              <stop offset="100%" stopColor="#64C5B1" />
            </linearGradient>
          </defs>

          {/* Subtle outer definition ring so the mark stays razor-sharp on Light surfaces */}
          <circle
            cx="32"
            cy="32"
            r="26"
            stroke="#2C3E5A"
            strokeOpacity="0.16"
            strokeWidth="0.9"
          />

          {/* Arm 1: Upper-left teal -> top mist-periwinkle -> right-center spark */}
          <g>
            <path
              d="M6.8 31.8 C7.5 20.2 16.4 10.6 28.6 8.6 C39.2 6.8 48.6 13.0 52.0 22.4 C46.8 14.8 37.0 11.4 27.6 13.4 C17.6 15.6 11.6 24.2 11.6 34.4 C11.6 41.4 14.6 47.6 19.6 51.8 C11.4 48.0 6.4 40.0 6.8 31.8 Z"
              fill={`url(#${gradFold})`}
            />
            <path
              d="M6.8 31.8 A25.4 25.4 0 0 1 48.9 12.8 C55.2 19.0 55.0 30.8 47.0 36.6 C42.4 39.8 37.8 40.6 34.8 43.4 C33.2 44.9 32.5 46.8 32 49.4 C32.3 43.4 33.4 38.4 36.8 35.6 C40.4 32.6 45.4 31.6 46.4 26.0 C47.5 20.0 42.6 13.2 33.0 12.2 C21.6 11.0 11.0 19.6 6.8 31.8 Z"
              fill={`url(#${gradRibbonA})`}
            />
          </g>

          {/* Arm 2: Symmetrical 180-degree orbital twin */}
          <g transform="rotate(180 32 32)">
            <path
              d="M6.8 31.8 C7.5 20.2 16.4 10.6 28.6 8.6 C39.2 6.8 48.6 13.0 52.0 22.4 C46.8 14.8 37.0 11.4 27.6 13.4 C17.6 15.6 11.6 24.2 11.6 34.4 C11.6 41.4 14.6 47.6 19.6 51.8 C11.4 48.0 6.4 40.0 6.8 31.8 Z"
              fill={`url(#${gradFold})`}
            />
            <path
              d="M6.8 31.8 A25.4 25.4 0 0 1 48.9 12.8 C55.2 19.0 55.0 30.8 47.0 36.6 C42.4 39.8 37.8 40.6 34.8 43.4 C33.2 44.9 32.5 46.8 32 49.4 C32.3 43.4 33.4 38.4 36.8 35.6 C40.4 32.6 45.4 31.6 46.4 26.0 C47.5 20.0 42.6 13.2 33.0 12.2 C21.6 11.0 11.0 19.6 6.8 31.8 Z"
              fill={`url(#${gradRibbonB})`}
            />
          </g>

          {/* Central four-point spark */}
          <path
            d="M32 16.4 Q33.6 30.3 44.6 32 Q33.6 33.7 32 47.6 Q30.4 33.7 19.4 32 Q30.4 30.3 32 16.4 Z"
            fill={`url(#${gradSpark})`}
          />
          <path
            d="M32 22.4 Q33.1 30.9 39.6 32 Q33.1 33.1 32 41.6 Q30.9 33.1 24.4 32 Q30.9 30.9 32 22.4 Z"
            fill="#2C3E5A"
          />
        </svg>
      </span>

      {showWordmark && (
        <span className="font-display font-bold tracking-tight text-[1.06rem] leading-none flex items-baseline gap-1">
          <span className="text-ink-primary">Resilify</span>
          <span className="text-accent-primary">AI</span>
        </span>
      )}
    </span>
  );
}
