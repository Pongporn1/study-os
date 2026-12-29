import { memo, useId, useState } from "react";

export type PaperShape =
  | "cloud"
  | "clover"
  | "squircle"
  | "flower"
  | "star"
  | "blob"
  | "cat"
  | "ticket"
  | "drop";

export type PaperExpression =
  | "smile"
  | "happy"
  | "wink"
  | "curious"
  | "sparkle"
  | "calm";

export type PaperAvatarState = "default" | "working" | "sleeping";

export const PAPER_SHAPES: Array<{
  id: PaperShape;
  label: string;
  en: string;
}> = [
  { id: "cloud", label: "ก้อนเมฆ", en: "Cloud" },
  { id: "clover", label: "โคลเวอร์", en: "Clover" },
  { id: "squircle", label: "โมจิ", en: "Squircle" },
  { id: "flower", label: "ดอกไม้", en: "Flower" },
  { id: "star", label: "ดาวอ้วน", en: "Star" },
  { id: "cat", label: "น้องแมว", en: "Cat" },
  { id: "ticket", label: "คุกกี้", en: "Scallop" },
  { id: "blob", label: "พุดดิ้ง", en: "Mochi" },
  { id: "drop", label: "หยดน้ำ", en: "Drop" },
];

export const PAPER_EXPRESSIONS: Array<{
  id: PaperExpression;
  label: string;
}> = [
  { id: "smile", label: "ยิ้มใส" },
  { id: "happy", label: "ดีใจ ^ ^" },
  { id: "wink", label: "ขยิบตา" },
  { id: "curious", label: "สงสัย" },
  { id: "sparkle", label: "ตาวิบวับ" },
  { id: "calm", label: "ชิลล์" },
];

export const PAPER_COLORS: Array<{ hex: string; name: string }> = [
  { hex: "#7DA6FF", name: "Periwinkle" },
  { hex: "#FF8FA3", name: "Sakura Pink" },
  { hex: "#FFD166", name: "Butter Yellow" },
  { hex: "#5EEAD4", name: "Mint Paper" },
  { hex: "#C4B5FD", name: "Lavender" },
  { hex: "#FDBA74", name: "Peach Cream" },
  { hex: "#86EFAC", name: "Matcha Leaf" },
  { hex: "#67E8F9", name: "Sky Soda" },
  { hex: "#FCA5A5", name: "Berry Coral" },
];

/**
 * Hand-crafted smooth vector silhouettes in a 100×100 body box,
 * paired with each shape's optical face center (faceY).
 */
export const SHAPE_GEOMETRY: Record<
  PaperShape,
  { path: string; faceY: number; cheekSpread?: number }
> = {
  cloud: {
    path: "M 26 78 C 14 78 7 69 9 57 C 10 49 16 43 23 41 C 23 28 34 19 48 19 C 59 19 69 25 73 35 C 84 36 92 45 92 56 C 92 69 83 78 70 78 Z",
    faceY: 54,
  },
  clover: {
    path: "M 50 24 C 58 10 78 12 80 28 C 94 34 92 55 78 60 C 86 74 70 90 55 81 C 47 93 27 90 25 74 C 10 68 12 47 26 42 C 18 28 34 12 50 24 Z",
    faceY: 52,
  },
  squircle: {
    path: "M 50 12 C 77 12 88 23 88 50 C 88 77 77 88 50 88 C 23 88 12 77 12 50 C 12 23 23 12 50 12 Z",
    faceY: 51,
  },
  flower: {
    path: "M 50 10 C 60 10 65 18 65 24 C 72 20 82 23 86 32 C 90 40 85 48 80 51 C 86 56 89 66 83 74 C 78 82 68 82 63 78 C 61 86 56 91 50 91 C 44 91 39 86 37 78 C 32 82 22 82 17 74 C 11 66 14 56 20 51 C 15 48 10 40 14 32 C 18 23 28 20 35 24 C 35 18 40 10 50 10 Z",
    faceY: 51,
  },
  star: {
    path: "M 50 10 C 55 10 60 22 64 26 C 69 30 83 28 87 33 C 91 38 82 49 81 55 C 80 61 87 74 82 79 C 77 84 64 78 58 79 C 53 80 54 90 50 90 C 46 90 47 80 42 79 C 36 78 23 84 18 79 C 13 74 20 61 19 55 C 18 49 9 38 13 33 C 17 28 31 30 36 26 C 40 22 45 10 50 10 Z",
    faceY: 52,
    cheekSpread: 18,
  },
  cat: {
    path: "M 22 36 L 19 16 C 18 11 23 9 27 12 L 40 22 C 46 20 54 20 60 22 L 73 12 C 77 9 82 11 81 16 L 78 36 C 86 44 89 55 86 67 C 83 80 69 87 50 87 C 31 87 17 80 14 67 C 11 55 14 44 22 36 Z",
    faceY: 55,
  },
  ticket: {
    path: "M 50 11 C 56 11 60 15 65 16 C 70 17 76 15 80 20 C 85 24 83 30 84 35 C 85 40 89 44 89 50 C 89 56 85 60 84 65 C 83 70 85 76 80 80 C 76 85 70 83 65 84 C 60 85 56 89 50 89 C 44 89 40 85 35 84 C 30 83 24 85 20 80 C 15 76 17 70 16 65 C 15 60 11 56 11 50 C 11 44 15 40 16 35 C 17 30 15 24 20 20 C 24 15 30 17 35 16 C 40 15 44 11 50 11 Z",
    faceY: 51,
  },
  blob: {
    path: "M 48 14 C 66 13 84 23 87 42 C 90 61 81 82 61 86 C 42 90 19 84 14 66 C 9 48 16 27 32 18 C 37 15 42 14 48 14 Z",
    faceY: 52,
  },
  drop: {
    path: "M 50 11 C 56 11 85 42 85 60 C 85 78 70 89 50 89 C 30 89 15 78 15 60 C 15 42 44 11 50 11 Z",
    faceY: 59,
  },
};

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "8").slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) return [125, 166, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function adjustHex(hex: string, delta: number): string {
  const [r, g, b] = parseHexRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const nr = clamp(r + delta);
  const ng = clamp(g + delta);
  const nb = clamp(b + delta);
  return `rgb(${nr}, ${ng}, ${nb})`;
}

function pickInkColor(hex: string): string {
  const [r, g, b] = parseHexRgb(hex);
  // Relative luminance heuristic tuned for pastel paper readability
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luma > 0.44 ? "#1E1B2E" : "#FFFDF8";
}

function pickCheekColor(hex: string): string {
  const [r, g, b] = parseHexRgb(hex);
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  // Soft warm coral-pink cheeks that pop on both light pastel & deeper colors
  return luma > 0.55 ? "#FF6B8B" : "#FFA5BD";
}

export interface PaperAvatarProps {
  shape?: PaperShape;
  expression?: PaperExpression;
  color?: string;
  size?: number;
  state?: PaperAvatarState;
  interactive?: boolean;
  paused?: boolean;
  seed?: number;
  className?: string;
  label?: string;
}

export const PaperAvatar = memo(function PaperAvatar({
  shape = "star",
  expression = "happy",
  color = "#7DA6FF",
  size = 40,
  state = "default",
  interactive = false,
  paused = false,
  seed = 0.25,
  className,
  label = "StudyOS AI Agent",
}: PaperAvatarProps) {
  const uid = useId().replace(/:/g, "");
  const [hopping, setHopping] = useState(false);

  const geo = SHAPE_GEOMETRY[shape] ?? SHAPE_GEOMETRY.star;
  const ink = pickInkColor(color);
  const cheek = pickCheekColor(color);
  const lightStop = adjustHex(color, 26);
  const midStop = color;
  const deepStop = adjustHex(color, -24);
  const shadowFill = adjustHex(color, -46);

  const faceY = geo.faceY;
  const cheekSpread = geo.cheekSpread ?? 20;
  const eyeY = faceY - 4;
  const mouthY = faceY + 5.5;
  const delaySec = -((seed * 3.8) % 3.8);

  const activeExpression: PaperExpression | "sleeping" =
    state === "sleeping" ? "sleeping" : hopping ? "happy" : expression;

  const triggerHop = () => {
    if (!interactive) return;
    setHopping(true);
    window.setTimeout(() => setHopping(false), 520);
  };

  return (
    <span
      role="img"
      aria-label={label}
      onClick={interactive ? triggerHop : undefined}
      className={[
        "paper-avatar-root relative inline-flex shrink-0 select-none items-center justify-center",
        interactive ? "paper-avatar-interactive cursor-pointer" : "",
        hopping ? "paper-avatar-hop" : "",
        !paused && state === "default" ? "paper-avatar-idle" : "",
        !paused && state === "working" ? "paper-avatar-working" : "",
        !paused && state === "sleeping" ? "paper-avatar-sleeping" : "",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        width: size,
        height: size,
        ["--paper-delay" as string]: `${delaySec.toFixed(2)}s`,
      }}
    >
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        className="overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`pg-${uid}`} x1="18%" y1="10%" x2="82%" y2="92%">
            <stop offset="0%" stopColor={lightStop} />
            <stop offset="52%" stopColor={midStop} />
            <stop offset="100%" stopColor={deepStop} />
          </linearGradient>
          <linearGradient id={`ps-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.48" />
            <stop offset="48%" stopColor="#ffffff" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.06" />
          </linearGradient>
          <clipPath id={`pc-${uid}`}>
            <path d={geo.path} />
          </clipPath>
        </defs>

        <g className="paper-avatar-body">
          {/* Soft die-cut paper elevation layer */}
          <path
            d={geo.path}
            fill={shadowFill}
            opacity="0.34"
            transform="translate(0, 3.2)"
          />

          {/* White sticker cutout rim (gives crisp separation on dark/light glass) */}
          <path
            d={geo.path}
            fill="none"
            stroke="rgba(255,255,255,0.88)"
            strokeWidth="5.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Main matte craft paper body */}
          <path d={geo.path} fill={`url(#pg-${uid})`} />

          {/* Diagonal subtle paper fold highlight clipped inside shape */}
          <g clipPath={`url(#pc-${uid})`}>
            <path
              d="M -10 -10 L 82 -10 L 18 95 L -10 95 Z"
              fill={`url(#ps-${uid})`}
            />
            <path
              d={geo.path}
              fill="none"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="2.4"
              transform="translate(0, 1)"
            />
          </g>

          {/* Soft rosy cheeks */}
          <ellipse
            cx={50 - cheekSpread}
            cy={faceY + 3.5}
            rx="5.4"
            ry="3.1"
            fill={cheek}
            opacity={activeExpression === "sleeping" ? "0.28" : "0.45"}
          />
          <ellipse
            cx={50 + cheekSpread}
            cy={faceY + 3.5}
            rx="5.4"
            ry="3.1"
            fill={cheek}
            opacity={activeExpression === "sleeping" ? "0.28" : "0.45"}
          />

          {/* Expressive Kawaii Face */}
          <g className="paper-avatar-face">
            {activeExpression === "sleeping" ? (
              <>
                <path
                  d={`M 33 ${eyeY + 1} Q 38 ${eyeY + 5} 43 ${eyeY + 1}`}
                  fill="none"
                  stroke={ink}
                  strokeWidth="3.1"
                  strokeLinecap="round"
                />
                <path
                  d={`M 57 ${eyeY + 1} Q 62 ${eyeY + 5} 67 ${eyeY + 1}`}
                  fill="none"
                  stroke={ink}
                  strokeWidth="3.1"
                  strokeLinecap="round"
                />
                <circle cx="50" cy={mouthY + 1} r="2.2" fill={ink} opacity="0.7" />
              </>
            ) : activeExpression === "happy" ? (
              <>
                <g className={!paused ? "paper-avatar-eyes" : undefined}>
                  <path
                    d={`M 33 ${eyeY + 2} Q 38 ${eyeY - 4.5} 43 ${eyeY + 2}`}
                    fill="none"
                    stroke={ink}
                    strokeWidth="3.4"
                    strokeLinecap="round"
                  />
                  <path
                    d={`M 57 ${eyeY + 2} Q 62 ${eyeY - 4.5} 67 ${eyeY + 2}`}
                    fill="none"
                    stroke={ink}
                    strokeWidth="3.4"
                    strokeLinecap="round"
                  />
                </g>
                <path
                  d={`M 42 ${mouthY - 0.5} Q 50 ${mouthY + 8.5} 58 ${mouthY - 0.5}`}
                  fill="none"
                  stroke={ink}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
              </>
            ) : activeExpression === "wink" ? (
              <>
                <path
                  d={`M 33 ${eyeY - 2} L 42 ${eyeY + 1} L 33 ${eyeY + 4}`}
                  fill="none"
                  stroke={ink}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <g className={!paused ? "paper-avatar-eyes" : undefined}>
                  <ellipse cx="62" cy={eyeY} rx="3.9" ry="5.1" fill={ink} />
                  <circle cx="63.3" cy={eyeY - 1.6} r="1.45" fill="#ffffff" />
                </g>
                <path
                  d={`M 44 ${mouthY + 0.5} Q 50 ${mouthY + 6} 56 ${mouthY + 0.5}`}
                  fill="none"
                  stroke={ink}
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </>
            ) : activeExpression === "curious" ? (
              <>
                <g className={!paused ? "paper-avatar-eyes" : undefined}>
                  <circle cx="38" cy={eyeY} r="4.9" fill={ink} />
                  <circle cx="39.6" cy={eyeY - 1.7} r="1.75" fill="#ffffff" />
                  <circle cx="36.4" cy={eyeY + 1.6} r="0.85" fill="#ffffff" />
                  <circle cx="62" cy={eyeY} r="4.9" fill={ink} />
                  <circle cx="63.6" cy={eyeY - 1.7} r="1.75" fill="#ffffff" />
                  <circle cx="60.4" cy={eyeY + 1.6} r="0.85" fill="#ffffff" />
                </g>
                <ellipse
                  cx="50"
                  cy={mouthY + 2}
                  rx="3.1"
                  ry="3.6"
                  fill="none"
                  stroke={ink}
                  strokeWidth="2.9"
                />
              </>
            ) : activeExpression === "sparkle" ? (
              <>
                <g className={!paused ? "paper-avatar-eyes" : undefined}>
                  <path
                    d={`M 38 ${eyeY - 6} Q 38 ${eyeY} 44 ${eyeY} Q 38 ${eyeY} 38 ${eyeY + 6} Q 38 ${eyeY} 32 ${eyeY} Q 38 ${eyeY} 38 ${eyeY - 6} Z`}
                    fill={ink}
                  />
                  <path
                    d={`M 62 ${eyeY - 6} Q 62 ${eyeY} 68 ${eyeY} Q 62 ${eyeY} 62 ${eyeY + 6} Q 62 ${eyeY} 56 ${eyeY} Q 62 ${eyeY} 62 ${eyeY - 6} Z`}
                    fill={ink}
                  />
                </g>
                <path
                  d={`M 43 ${mouthY} Q 50 ${mouthY + 7} 57 ${mouthY}`}
                  fill="none"
                  stroke={ink}
                  strokeWidth="3.1"
                  strokeLinecap="round"
                />
              </>
            ) : activeExpression === "calm" ? (
              <>
                <path
                  d={`M 33 ${eyeY} Q 38 ${eyeY + 3.5} 43 ${eyeY}`}
                  fill="none"
                  stroke={ink}
                  strokeWidth="3.1"
                  strokeLinecap="round"
                />
                <path
                  d={`M 57 ${eyeY} Q 62 ${eyeY + 3.5} 67 ${eyeY}`}
                  fill="none"
                  stroke={ink}
                  strokeWidth="3.1"
                  strokeLinecap="round"
                />
                <path
                  d={`M 46 ${mouthY + 1.5} Q 50 ${mouthY + 4.5} 54 ${mouthY + 1.5}`}
                  fill="none"
                  stroke={ink}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </>
            ) : (
              /* smile (default) */
              <>
                <g className={!paused ? "paper-avatar-eyes" : undefined}>
                  <ellipse cx="38" cy={eyeY} rx="3.8" ry="5.1" fill={ink} />
                  <circle cx="39.3" cy={eyeY - 1.6} r="1.45" fill="#ffffff" />
                  <ellipse cx="62" cy={eyeY} rx="3.8" ry="5.1" fill={ink} />
                  <circle cx="63.3" cy={eyeY - 1.6} r="1.45" fill="#ffffff" />
                </g>
                <path
                  d={`M 43 ${mouthY} Q 50 ${mouthY + 6.5} 57 ${mouthY}`}
                  fill="none"
                  stroke={ink}
                  strokeWidth="3.1"
                  strokeLinecap="round"
                />
              </>
            )}
          </g>
        </g>

        {/* Working sparkles overlay */}
        {state === "working" ? (
          <g className="paper-avatar-sparkles" aria-hidden="true">
            <path
              d="M 86 12 Q 86 18 92 18 Q 86 18 86 24 Q 86 18 80 18 Q 86 18 86 12 Z"
              fill="#FBBF24"
            />
            <circle cx="15" cy="20" r="3.4" fill="#38BDF8" />
          </g>
        ) : null}

        {/* Sleeping zzz bubble */}
        {state === "sleeping" ? (
          <text
            x="76"
            y="24"
            fontSize="14"
            fontWeight="800"
            fill={ink}
            opacity="0.72"
            className="paper-avatar-zzz"
          >
            z
          </text>
        ) : null}
      </svg>
    </span>
  );
});

/** Tiny pure-silhouette glyph for shape selector buttons */
export function PaperShapeIcon({
  shape,
  className = "h-5 w-5",
}: {
  shape: PaperShape;
  className?: string;
}) {
  const geo = SHAPE_GEOMETRY[shape] ?? SHAPE_GEOMETRY.star;
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <path d={geo.path} fill="currentColor" />
    </svg>
  );
}
