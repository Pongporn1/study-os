import { memo, useId } from "react";

interface StudyOsLogoProps {
  size?: number;
  className?: string;
}

/**
 * Unified StudyOS Liquid Glass app mark — deep sapphire squircle with a
 * symmetric layered glass "S" ribbon and cyan AI spark. Crisp from 16px to 512px.
 */
export const StudyOsLogo = memo(function StudyOsLogo({
  size = 36,
  className,
}: StudyOsLogoProps) {
  const uid = useId().replace(/:/g, "");

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`bg-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1B2B56" />
          <stop offset="52%" stopColor="#0F1833" />
          <stop offset="100%" stopColor="#090F22" />
        </linearGradient>
        <radialGradient id={`glowA-${uid}`} cx="22%" cy="18%" r="68%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.62" />
          <stop offset="48%" stopColor="#2563EB" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#0F1833" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`glowB-${uid}`} cx="84%" cy="84%" r="58%">
          <stop offset="0%" stopColor="#818CF8" stopOpacity="0.44" />
          <stop offset="100%" stopColor="#090F22" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`rim-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.44" />
          <stop offset="45%" stopColor="#93C5FD" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.08" />
        </linearGradient>
        <linearGradient id={`topS-${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#E0F2FE" />
          <stop offset="100%" stopColor="#BAE6FD" />
        </linearGradient>
        <linearGradient id={`botS-${uid}`} x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#7DD3FC" />
          <stop offset="50%" stopColor="#BAE6FD" />
          <stop offset="100%" stopColor="#FFFFFF" />
        </linearGradient>
        <linearGradient id={`spark-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>

      {/* macOS Squircle Glass Tile */}
      <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#bg-${uid})`} />
      <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#glowA-${uid})`} />
      <rect x="2" y="2" width="60" height="60" rx="16" fill={`url(#glowB-${uid})`} />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="15.25"
        fill="none"
        stroke={`url(#rim-${uid})`}
        strokeWidth="1.5"
      />

      {/* Soft inner elevation under the S ribbon */}
      <path
        d="M 41.5 22.5 C 38.5 18.2, 25.5 17.8, 21.5 23.2 C 18.2 27.6, 21.2 32.2, 32 34 C 42.8 35.8, 45.8 40.4, 42.5 44.8 C 38.5 50.2, 25.5 49.8, 22.5 45.5"
        fill="none"
        stroke="#030712"
        strokeOpacity="0.45"
        strokeWidth="7.8"
        strokeLinecap="round"
      />

      {/* Lower Glass Ribbon Half */}
      <path
        d="M 32 32 C 42.8 33.8, 45.8 38.4, 42.5 42.8 C 38.5 48.2, 25.5 47.8, 22.5 43.5"
        fill="none"
        stroke={`url(#botS-${uid})`}
        strokeWidth="7.2"
        strokeLinecap="round"
      />

      {/* Upper Glass Ribbon Half */}
      <path
        d="M 41.5 20.5 C 38.5 16.2, 25.5 15.8, 21.5 21.2 C 18.2 25.6, 21.2 30.2, 32 32"
        fill="none"
        stroke={`url(#topS-${uid})`}
        strokeWidth="7.2"
        strokeLinecap="round"
      />

      {/* Subtle top-edge glass sheen on upper arch */}
      <path
        d="M 39.2 19.1 C 35.6 16.4, 26.2 16.6, 22.6 20.8"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.85"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* Crisp 4-point AI Spark */}
      <path
        d="M 48.2 11.2 Q 48.2 16 53 16 Q 48.2 16 48.2 20.8 Q 48.2 16 43.4 16 Q 48.2 16 48.2 11.2 Z"
        fill={`url(#spark-${uid})`}
      />
    </svg>
  );
});
