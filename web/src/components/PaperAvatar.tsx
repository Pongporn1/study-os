import { memo, useEffect, useRef, useState } from "react";

export type PaperShape =
  | "star"
  | "heart"
  | "cloud"
  | "diamond"
  | "shield"
  | "slender"
  | "pocket"
  | "petal"
  | "flower";

export type PaperExpression =
  | "neutral"
  | "happy"
  | "angry"
  | "thinking"
  | "shook"
  | "curious"
  | "wink"
  | "sleepy"
  | "sad"
  | "worried"
  | "skeptical"
  | "focused"
  | "excited"
  | "calm"
  | "shy"
  | "confused";

export type PaperAvatarState = "default" | "working" | "sleeping";

export const PAPER_SHAPES: Array<{
  id: PaperShape;
  label: string;
  en: string;
}> = [
  { id: "star", label: "ดาว", en: "Star" },
  { id: "heart", label: "หัวใจ", en: "Heart" },
  { id: "cloud", label: "ก้อนเมฆ", en: "Cloud" },
  { id: "diamond", label: "เพชร", en: "Diamond" },
  { id: "shield", label: "โล่", en: "Shield" },
  { id: "slender", label: "ถั่ว", en: "Slender" },
  { id: "pocket", label: "กระเป๋า", en: "Pocket" },
  { id: "petal", label: "กลีบ", en: "Petal" },
  { id: "flower", label: "ดอกไม้", en: "Flower" },
];

export const PAPER_EXPRESSIONS: Array<{
  id: PaperExpression;
  label: string;
  en: string;
}> = [
  { id: "neutral", label: "ปกติ", en: "Neutral" },
  { id: "happy", label: "ดีใจ", en: "Happy" },
  { id: "angry", label: "โกรธ", en: "Angry" },
  { id: "thinking", label: "ครุ่นคิด", en: "Thinking" },
  { id: "shook", label: "ตกใจ", en: "Shook" },
  { id: "curious", label: "สงสัย", en: "Curious" },
  { id: "wink", label: "ขยิบตา", en: "Wink" },
  { id: "sleepy", label: "ง่วง", en: "Sleepy" },
  { id: "sad", label: "เศร้า", en: "Sad" },
  { id: "worried", label: "กังวล", en: "Worried" },
  { id: "skeptical", label: "เอ๊ะใจ", en: "Skeptical" },
  { id: "focused", label: "ตั้งใจ", en: "Focused" },
  { id: "excited", label: "ตื่นเต้น", en: "Excited" },
  { id: "calm", label: "สงบ", en: "Calm" },
  { id: "shy", label: "เขิน", en: "Shy" },
  { id: "confused", label: "งง", en: "Confused" },
];

export const PAPER_COLORS: Array<{
  hex: string;
  edge: string;
  name: string;
}> = [
  { hex: "#437EF7", edge: "#004DE9", name: "Blue" },
  { hex: "#27b5a2", edge: "#00957c", name: "Teal" },
  { hex: "#8554F6", edge: "#3E00CD", name: "Violet" },
  { hex: "#E34798", edge: "#D3006D", name: "Pink" },
  { hex: "#E74241", edge: "#CF0100", name: "Red" },
  { hex: "#f47327", edge: "#d83f00", name: "Orange" },
  { hex: "#1bb4ce", edge: "#0093ad", name: "Cyan" },
  { hex: "#88c81c", edge: "#6aa400", name: "Lime" },
  { hex: "#36c15c", edge: "#009f13", name: "Green" },
];

/**
 * Exact BoardUI Folded-Paper silhouettes in a 100×100 coordinate box
 * (centered slightly left to reserve room for the right/bottom 3D folded rim).
 */
export const SHAPE_GEOMETRY: Record<
  PaperShape,
  { path: string; faceX: number; faceY: number; eyeScale?: number }
> = {
  // Plump, rounded 5-point BoardUI Star with distinct cozy bottom legs & subtle organic tilt
  star: {
    path: "M 46 8 C 53 7 58 21 63 25 C 69 29 84 26 88 33 C 92 40 79 51 78 58 C 77 65 85 79 78 85 C 71 91 58 80 50 80 C 42 80 29 91 22 85 C 15 79 23 65 21 58 C 19 51 7 42 10 35 C 13 28 29 29 34 25 C 39 21 39 9 46 8 Z",
    faceX: 48,
    faceY: 51,
    eyeScale: 1.0,
  },
  // Plump rounded BoardUI Heart
  heart: {
    path: "M 48 27 C 41 13 21 12 13 26 C 6 39 12 58 29 74 C 38 82 44 88 48 89 C 52 88 58 82 67 74 C 84 58 90 39 83 26 C 75 12 55 13 48 27 Z",
    faceX: 48,
    faceY: 48,
    eyeScale: 1.0,
  },
  // Cozy asymmetric BoardUI Cloud (clean soft flat base, tall right-center dome)
  cloud: {
    path: "M 21 76 C 10 76 5 68 7 58 C 8 51 14 46 21 45 C 22 33 31 24 44 24 C 48 24 51 25 54 27 C 59 20 68 18 75 22 C 83 26 86 35 84 44 C 90 47 93 54 91 62 C 89 71 81 76 70 76 Z",
    faceX: 49,
    faceY: 54,
    eyeScale: 0.96,
  },
  // Rounded BoardUI Diamond (cushion rotated square)
  diamond: {
    path: "M 48 8 C 53 8 57 11 61 16 L 82 39 C 86 44 86 52 82 57 L 61 80 C 57 85 53 88 48 88 C 43 88 39 85 35 80 L 14 57 C 10 52 10 44 14 39 L 35 16 C 39 11 43 8 48 8 Z",
    faceX: 48,
    faceY: 48,
    eyeScale: 1.0,
  },
  // Iconic sleeker BoardUI Shield (crisp arched peak, rounded shoulders, clean soft tip)
  shield: {
    path: "M 48 8 C 53 8 71 19 79 23 C 83 25 84 29 84 35 C 84 47 82 59 77 68 C 72 78 56 88 48 90 C 40 88 24 78 19 68 C 14 59 12 47 12 35 C 12 29 13 25 17 23 C 25 19 43 8 48 8 Z",
    faceX: 48,
    faceY: 47,
    eyeScale: 1.06,
  },
  // Sleek tall organic BoardUI Slender bean/pebble
  slender: {
    path: "M 48 10 C 62 10 72 19 73 33 C 74 45 78 56 76 69 C 74 82 62 90 47 90 C 32 90 21 82 20 68 C 19 55 23 45 25 32 C 27 19 35 10 48 10 Z",
    faceX: 48,
    faceY: 49,
    eyeScale: 1.0,
  },
  // Crisp soft-rounded squircle BoardUI Pocket
  pocket: {
    path: "M 27 14 C 40 13 57 13 70 14 C 81 15 84 21 85 34 C 86 47 85 63 83 74 C 81 83 74 86 61 87 C 48 88 35 87 24 85 C 15 83 12 77 11 65 C 10 52 11 36 13 26 C 15 18 19 15 27 14 Z",
    faceX: 48,
    faceY: 49,
    eyeScale: 1.02,
  },
  // Asymmetric tilted teardrop BoardUI Petal (soft top-left apex, plump lower-right curve)
  petal: {
    path: "M 35 11 C 48 10 70 22 79 39 C 87 55 84 75 70 84 C 56 92 34 89 22 76 C 11 64 10 43 18 27 C 23 17 28 12 35 11 Z",
    faceX: 48,
    faceY: 51,
    eyeScale: 1.0,
  },
  // 6-petal soft rounded BoardUI Flower blossom
  flower: {
    path: "M 48 10 C 56 10 61 16 62 22 C 68 18 77 20 82 27 C 86 34 83 43 78 48 C 83 53 86 62 82 69 C 77 76 68 78 62 74 C 61 80 56 87 48 87 C 40 87 35 80 34 74 C 28 78 19 76 14 69 C 10 62 13 53 18 48 C 13 43 10 34 14 27 C 19 20 28 18 34 22 C 35 16 40 10 48 10 Z",
    faceX: 48,
    faceY: 49,
    eyeScale: 0.96,
  },
};

// --- Color Math: Derive BoardUI Pastel Front + Rich Deeper 3D Fold Sidewall from ANY Hex ---

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "8").slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) return [67, 126, 247];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s * 100, l * 100];
}

export interface PaperTonalPalette {
  faceTop: string;
  faceMid: string;
  faceBottom: string;
  foldTop: string;
  foldBottom: string;
  wheelBg: string;
  ink: string;
}

/**
 * Converts a vivid BoardUI swatch color (e.g. #27b5a2 Teal or #f47327 Orange) into
 * BoardUI's signature tactile pastel cardstock front + rich saturated folded 3D edge.
 */
export function derivePaperPalette(hex: string): PaperTonalPalette {
  const [r, g, b] = hexToRgb(hex);
  const [h, s] = rgbToHsl(r, g, b);
  const hue = Math.round(h);
  const faceSat = Math.round(Math.max(42, Math.min(76, s * 0.78)));
  const foldSat = Math.round(Math.max(48, Math.min(82, s * 0.86)));
  const wheelSat = Math.round(Math.max(38, Math.min(62, s * 0.62)));

  // Warm hues (yellow/orange) read slightly brighter optically; adjust gently for parity
  const isWarm = hue >= 15 && hue <= 75;
  const faceL = isWarm ? 78 : 79;
  const foldTopL = isWarm ? 53 : 51;
  const foldBotL = isWarm ? 43 : 41;

  return {
    faceTop: `hsl(${hue}, ${Math.min(82, faceSat + 4)}%, ${faceL + 4}%)`,
    faceMid: `hsl(${hue}, ${faceSat}%, ${faceL}%)`,
    faceBottom: `hsl(${hue}, ${Math.max(36, faceSat - 3)}%, ${faceL - 5}%)`,
    foldTop: `hsl(${hue}, ${foldSat}%, ${foldTopL}%)`,
    foldBottom: `hsl(${hue}, ${Math.min(88, foldSat + 6)}%, ${foldBotL}%)`,
    wheelBg: `hsl(${hue}, ${wheelSat}%, 82%)`,
    ink: "#16171A",
  };
}

// --- Cached Procedural Cotton-Paper Grain Texture (shared across all avatars, created once) ---

let cachedGrainCanvas: HTMLCanvasElement | null = null;

function getGrainTile(): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  if (cachedGrainCanvas) return cachedGrainCanvas;
  const size = 96;
  const tile = document.createElement("canvas");
  tile.width = size;
  tile.height = size;
  const gctx = tile.getContext("2d");
  if (!gctx) return null;

  const img = gctx.createImageData(size, size);
  const data = img.data;
  // Deterministic PRNG so grain is organic and crisp without flickering
  let s = 133791;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < data.length; i += 4) {
    const v = rand();
    if (v > 0.62) {
      // Soft light paper fibers
      data[i] = 255;
      data[i + 1] = 252;
      data[i + 2] = 246;
      data[i + 3] = Math.round((v - 0.62) * 58);
    } else if (v < 0.38) {
      // Fine dark cotton cardstock speckles
      data[i] = 48;
      data[i + 1] = 36;
      data[i + 2] = 28;
      data[i + 3] = Math.round((0.38 - v) * 62);
    } else {
      data[i + 3] = 0;
    }
  }
  gctx.putImageData(img, 0, 0);
  cachedGrainCanvas = tile;
  return tile;
}

// Cached Path2D silhouettes (avoids re-parsing SVG path strings on every frame)
const pathCache = new Map<PaperShape, Path2D>();

function getShapePath2D(shape: PaperShape): Path2D {
  const cached = pathCache.get(shape);
  if (cached) return cached;
  const p = new Path2D((SHAPE_GEOMETRY[shape] ?? SHAPE_GEOMETRY.star).path);
  pathCache.set(shape, p);
  return p;
}

// --- Pure Canvas Face Renderer (Exact 16 BoardUI Dark-Ink Minimalist Eye Expressions) ---

function drawPill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rot = 0,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (rot !== 0) ctx.rotate(rot);
  ctx.beginPath();
  if (ry <= rx * 1.08) {
    ctx.ellipse(0, 0, rx, Math.max(0.9, ry), 0, 0, Math.PI * 2);
  } else {
    const r = rx;
    const straight = Math.max(0, ry - r);
    ctx.moveTo(-r, -straight);
    ctx.arc(0, -straight, r, Math.PI, 0, false);
    ctx.lineTo(r, straight);
    ctx.arc(0, straight, r, 0, Math.PI, false);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}

function drawArcEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  upward: boolean,
  lineWidth = 3.8,
): void {
  ctx.save();
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (upward) {
    ctx.moveTo(cx - rx, cy + ry * 0.45);
    ctx.quadraticCurveTo(cx, cy - ry * 1.05, cx + rx, cy + ry * 0.45);
  } else {
    ctx.moveTo(cx - rx, cy - ry * 0.35);
    ctx.quadraticCurveTo(cx, cy + ry * 0.95, cx + rx, cy - ry * 0.35);
  }
  ctx.stroke();
  ctx.restore();
}

function drawBrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  bend = 0,
  lineWidth = 3.4,
): void {
  ctx.save();
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  if (bend === 0) {
    ctx.lineTo(x2, y2);
  } else {
    ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + bend, x2, y2);
  }
  ctx.stroke();
  ctx.restore();
}

function drawHalfLiddedEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  lidOffset: number,
  tilt = 0,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (tilt !== 0) ctx.rotate(tilt);
  ctx.beginPath();
  ctx.rect(-rx - 4, lidOffset, rx * 2 + 8, ry + 6);
  ctx.clip();
  drawPill(ctx, 0, 0, rx, ry, 0);
  ctx.restore();

  // Crisp flat eyelid line on top
  ctx.save();
  ctx.translate(cx, cy);
  if (tilt !== 0) ctx.rotate(tilt);
  ctx.lineWidth = 3.0;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-rx - 1.4, lidOffset);
  ctx.lineTo(rx + 1.4, lidOffset);
  ctx.stroke();
  ctx.restore();
}

function drawBoardUiFace(
  ctx: CanvasRenderingContext2D,
  expression: PaperExpression,
  cx: number,
  cy: number,
  scale: number,
  blinkSquash: number,
  ink: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;

  const sp = 10.2; // crisp BoardUI eye spacing
  const lx = -sp;
  const rx = sp;
  const b = Math.max(0.08, blinkSquash);

  switch (expression) {
    case "neutral": {
      // Signature bold tall vertical rounded dark pills (matching BoardUI Security agent Shield)
      drawPill(ctx, lx, 0, 5.1, 11.8 * b, -0.06);
      drawPill(ctx, rx, 0, 5.1, 11.8 * b, -0.06);
      break;
    }
    case "happy": {
      drawArcEye(ctx, lx, 0.5, 6.8, 6.8, true, 4.2);
      drawArcEye(ctx, rx, 0.5, 6.8, 6.8, true, 4.2);
      break;
    }
    case "excited": {
      drawArcEye(ctx, lx, 0, 7.2, 9.2, true, 4.5);
      drawArcEye(ctx, rx, 0, 7.2, 9.2, true, 4.5);
      break;
    }
    case "angry": {
      drawHalfLiddedEye(ctx, lx, 1.5, 5.0, 8.6 * b, -2.5, 0.28);
      drawHalfLiddedEye(ctx, rx, 1.5, 5.0, 8.6 * b, -2.5, -0.28);
      break;
    }
    case "thinking": {
      // Iconic BoardUI Thinking face (matches Orange Star): plump tall left pill + chunky right oval + crisp brow
      drawPill(ctx, lx, 1.2, 5.2, 10.2 * b, -0.04);
      drawPill(ctx, rx, 2.4, 5.2, 7.6 * b, 0);
      drawBrow(ctx, rx - 5.6, -9.2, rx + 6.0, -7.8, -0.8, 3.5);
      break;
    }
    case "shook": {
      drawPill(ctx, lx, 0, 5.1, 14.8 * b, 0);
      drawPill(ctx, rx, 0, 5.1, 14.8 * b, 0);
      break;
    }
    case "curious": {
      drawPill(ctx, lx, 0.5, 5.0, 10.8 * b, 0);
      drawPill(ctx, rx, 1.4, 5.1, 7.2 * b, 0);
      drawBrow(ctx, lx - 5.2, -13.2, lx + 5.2, -11.8, -2.2, 3.2);
      break;
    }
    case "wink": {
      drawArcEye(ctx, lx, 1.2, 6.2, 4.8, true, 3.9);
      drawPill(ctx, rx, 0, 5.1, 11.2 * b, 0);
      break;
    }
    case "sleepy": {
      drawArcEye(ctx, lx, 1.0, 6.6, 5.8, false, 3.9);
      drawArcEye(ctx, rx, 1.0, 6.6, 5.8, false, 3.9);
      break;
    }
    case "calm": {
      drawArcEye(ctx, lx, 0.8, 6.6, 3.8, false, 3.5);
      drawArcEye(ctx, rx, 0.8, 6.6, 3.8, false, 3.5);
      break;
    }
    case "sad": {
      drawPill(ctx, lx, 2.8, 4.9, 8.2 * b, 0);
      drawPill(ctx, rx, 2.8, 4.9, 8.2 * b, 0);
      drawBrow(ctx, lx - 5.8, -7.8, lx + 5.0, -11.0, -0.5, 3.3);
      drawBrow(ctx, rx - 5.0, -11.0, rx + 5.8, -7.8, -0.5, 3.3);
      break;
    }
    case "worried": {
      drawPill(ctx, lx, 3.0, 4.4, 6.8 * b, 0);
      drawPill(ctx, rx, 3.0, 4.4, 6.8 * b, 0);
      drawBrow(ctx, lx - 5.8, -6.2, lx + 4.8, -10.8, -0.8, 3.3);
      drawBrow(ctx, rx - 4.8, -10.8, rx + 5.8, -6.2, -0.8, 3.3);
      break;
    }
    case "skeptical": {
      drawHalfLiddedEye(ctx, lx, 1.2, 5.1, 8.0 * b, -1.8, 0);
      drawHalfLiddedEye(ctx, rx, 1.2, 5.1, 8.0 * b, -1.8, 0);
      break;
    }
    case "focused": {
      drawPill(ctx, lx, 0.6, 4.6, 10.0 * b, 0.14);
      drawPill(ctx, rx, 0.6, 4.6, 10.0 * b, -0.14);
      drawBrow(ctx, lx - 5.4, -11.0, lx + 5.0, -9.0, 0, 3.4);
      drawBrow(ctx, rx - 5.0, -9.0, rx + 5.4, -11.0, 0, 3.4);
      break;
    }
    case "shy": {
      drawPill(ctx, lx * 0.86, 3.2, 4.2, 6.0 * b, 0);
      drawPill(ctx, rx * 0.86, 3.2, 4.2, 6.0 * b, 0);
      break;
    }
    case "confused": {
      drawHalfLiddedEye(ctx, lx, 1.6, 5.0, 7.8 * b, -2.0, 0.1);
      drawPill(ctx, rx, 0.4, 5.0, 10.4 * b, 0);
      drawBrow(ctx, rx - 4.8, -13.2, rx + 5.4, -11.6, -2.2, 3.2);
      break;
    }
  }

  ctx.restore();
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
  /** Renders only the 3D folded shape without eyes (for the shape selector arc). */
  silhouetteOnly?: boolean;
  /** Renders only the dark-ink eyes centered (for the circular emotion wheel). */
  faceOnly?: boolean;
  className?: string;
  label?: string;
}

export const PaperAvatar = memo(function PaperAvatar({
  shape = "star",
  expression = "neutral",
  color = "#437EF7",
  size = 40,
  state = "default",
  interactive = false,
  paused = false,
  seed = 0.25,
  silhouetteOnly = false,
  faceOnly = false,
  className,
  label = "StudyOS AI Agent",
}: PaperAvatarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ active: boolean; gx: number; gy: number }>({
    active: false,
    gx: 0,
    gy: 0,
  });
  const hopUntilRef = useRef<number>(0);
  const [inView, setInView] = useState(true);

  // Pause canvas loop automatically when scrolled offscreen
  useEffect(() => {
    const el = canvasRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInView(entry.isIntersecting);
      },
      { rootMargin: "40px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const backing = Math.max(1, Math.round(size * dpr));
    if (canvas.width !== backing || canvas.height !== backing) {
      canvas.width = backing;
      canvas.height = backing;
    }

    const palette = derivePaperPalette(color);
    const geo = SHAPE_GEOMETRY[shape] ?? SHAPE_GEOMETRY.star;
    const shapePath = getShapePath2D(shape);
    const grainTile = getGrainTile();
    const grainPattern = grainTile ? ctx.createPattern(grainTile, "repeat") : null;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const shouldAnimate =
      !paused && !reducedMotion && !silhouetteOnly && !faceOnly && inView;

    // Smooth wander & blink state (seeded so sibling avatars never move/blink in unison)
    const phase = seed * 19.37;
    let curGx = 0;
    let curGy = 0;
    let targetGx = 0;
    let targetGy = 0;
    let nextWanderAt = performance.now() + 900 + (seed * 2400) % 2400;
    let nextBlinkAt = performance.now() + 1400 + (seed * 3100) % 3100;
    let blinkStartAt = -1;

    const renderFrame = (nowMs: number) => {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const scale = size / 100;
      ctx.scale(scale, scale);

      const effectiveExpression: PaperExpression =
        state === "sleeping" ? "sleepy" : expression;

      // Face-only mode for BoardUI circular Emotion Wheel buttons (bold & readable at 34px)
      if (faceOnly) {
        drawBoardUiFace(ctx, effectiveExpression, 50, 50, 1.78, 1, palette.ink);
        ctx.restore();
        return;
      }

      // Compute organic gaze wander, blink, breath, and click-hop
      let blinkSquash = 1;
      let bobY = 0;
      let bodyRot = 0;
      let bodyScaleX = 1;
      let bodyScaleY = 1;

      if (shouldAnimate) {
        const tSec = nowMs / 1000 + phase;

        if (state === "sleeping") {
          bobY = Math.sin(tSec * 1.4) * 1.2;
          targetGx = 0;
          targetGy = 1.4;
        } else if (state === "working") {
          bobY = Math.sin(tSec * 4.4) * 1.8;
          bodyRot = Math.sin(tSec * 2.2) * 0.04;
          targetGx = Math.sin(tSec * 2.8) * 5.2;
          targetGy = Math.cos(tSec * 1.9) * 1.8;
        } else if (pointerRef.current.active) {
          targetGx = pointerRef.current.gx;
          targetGy = pointerRef.current.gy;
          bobY = Math.sin(tSec * 1.9) * 0.85;
        } else {
          bobY = Math.sin(tSec * 1.8) * 0.9;
          if (nowMs >= nextWanderAt) {
            // Pick a subtle organic gaze target (or return to center)
            const r1 = Math.sin(nowMs * 0.013 + phase) * 43758.5453;
            const f1 = r1 - Math.floor(r1);
            const r2 = Math.sin(nowMs * 0.029 + phase * 1.7) * 23421.631;
            const f2 = r2 - Math.floor(r2);
            if (f1 < 0.32) {
              targetGx = 0;
              targetGy = 0;
            } else {
              targetGx = (f1 - 0.5) * 9.5;
              targetGy = (f2 - 0.5) * 4.8;
            }
            nextWanderAt = nowMs + 1600 + f2 * 2600;
          }
        }

        // Smooth exponential eye interpolation
        curGx += (targetGx - curGx) * 0.14;
        curGy += (targetGy - curGy) * 0.14;

        // Independent natural blink (~145ms total)
        if (state !== "sleeping") {
          if (blinkStartAt < 0 && nowMs >= nextBlinkAt) {
            blinkStartAt = nowMs;
          }
          if (blinkStartAt >= 0) {
            const elapsed = nowMs - blinkStartAt;
            const dur = 145;
            if (elapsed >= dur) {
              blinkStartAt = -1;
              const r = Math.sin(nowMs * 0.017 + phase) * 19381.1;
              const frac = r - Math.floor(r);
              nextBlinkAt = nowMs + 2800 + frac * 3400;
            } else {
              const p = elapsed / dur;
              blinkSquash = p < 0.5 ? 1 - p * 1.84 : 0.08 + (p - 0.5) * 1.84;
            }
          }
        }

        // Click hop squash & stretch
        if (hopUntilRef.current > nowMs) {
          const p = 1 - (hopUntilRef.current - nowMs) / 460;
          const arc = Math.sin(p * Math.PI);
          bobY -= arc * 8.5;
          bodyScaleX = 1 - arc * 0.07;
          bodyScaleY = 1 + arc * 0.08;
          bodyRot += Math.sin(p * Math.PI * 2) * 0.08;
        }
      }

      // Subtle 3D head turn coupled to gaze (matches BoardUI tight right/bottom-right foldDepth: 15)
      const foldDx = 4.6 - curGx * 0.16;
      const foldDy = 1.5 - curGy * 0.06;

      ctx.save();
      ctx.translate(50, 50 + bobY);
      if (bodyRot !== 0) ctx.rotate(bodyRot);
      if (bodyScaleX !== 1 || bodyScaleY !== 1) ctx.scale(bodyScaleX, bodyScaleY);
      ctx.translate(-50, -50);

      // 1. Continuous 3D Folded Sidewall / Edge Layer (foldDepth: 15 aesthetic)
      const foldGrad = ctx.createLinearGradient(25, 10, 88, 92);
      foldGrad.addColorStop(0, palette.foldTop);
      foldGrad.addColorStop(1, palette.foldBottom);

      const extrudeSteps = size >= 72 ? 16 : size >= 36 ? 10 : 6;
      ctx.fillStyle = foldGrad;
      for (let i = extrudeSteps; i >= 1; i--) {
        const t = i / extrudeSteps;
        ctx.save();
        ctx.translate(foldDx * t, foldDy * t);
        ctx.fill(shapePath);
        ctx.restore();
      }

      // 2. Matte Pastel Cardstock Front Face
      const faceGrad = ctx.createLinearGradient(14, 10, 86, 90);
      faceGrad.addColorStop(0, palette.faceTop);
      faceGrad.addColorStop(0.55, palette.faceMid);
      faceGrad.addColorStop(1, palette.faceBottom);
      ctx.fillStyle = faceGrad;
      ctx.fill(shapePath);

      // 3. Tactile Paper-Grain Texture + Soft Inner Edge Shading clipped inside silhouette
      ctx.save();
      ctx.clip(shapePath);

      if (grainPattern) {
        ctx.save();
        ctx.globalAlpha = size >= 48 ? 0.56 : 0.34;
        ctx.scale(0.58, 0.58);
        ctx.fillStyle = grainPattern;
        ctx.fillRect(0, 0, 180, 180);
        ctx.restore();
      }

      // Subtle inner rim highlight on top-left & crisp paper edge definition
      ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
      ctx.lineWidth = 1.6;
      ctx.save();
      ctx.translate(0.7, 0.7);
      ctx.stroke(shapePath);
      ctx.restore();

      ctx.strokeStyle = "rgba(0, 0, 0, 0.06)";
      ctx.lineWidth = 1.2;
      ctx.save();
      ctx.translate(-0.7, -0.5);
      ctx.stroke(shapePath);
      ctx.restore();

      ctx.restore();

      // 4. Expressive Minimalist Dark-Ink Eyes (NO mouths, NO cheeks, NO white dots)
      if (!silhouetteOnly) {
        const eyeScale = geo.eyeScale ?? 1;
        drawBoardUiFace(
          ctx,
          effectiveExpression,
          geo.faceX + curGx,
          geo.faceY + curGy,
          eyeScale,
          blinkSquash,
          palette.ink,
        );
      }

      ctx.restore();
      ctx.restore();
    };

    renderFrame(performance.now());

    if (!shouldAnimate) return;

    let rafId = 0;
    const loop = (nowMs: number) => {
      renderFrame(nowMs);
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    shape,
    expression,
    color,
    size,
    state,
    paused,
    seed,
    silhouetteOnly,
    faceOnly,
    inView,
  ]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || silhouetteOnly || faceOnly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    pointerRef.current = {
      active: true,
      gx: Math.max(-6, Math.min(6, nx * 6.2)),
      gy: Math.max(-3.5, Math.min(3.5, ny * 3.6)),
    };
  };

  const handlePointerLeave = () => {
    pointerRef.current.active = false;
  };

  const handleClick = () => {
    if (!interactive || silhouetteOnly || faceOnly) return;
    hopUntilRef.current = performance.now() + 460;
  };

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={label}
      onPointerMove={interactive ? handlePointerMove : undefined}
      onPointerLeave={interactive ? handlePointerLeave : undefined}
      onClick={interactive ? handleClick : undefined}
      className={[
        "inline-block shrink-0 select-none",
        interactive ? "cursor-pointer" : "",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        width: size,
        height: size,
        maxWidth: "100%",
        objectFit: "contain",
      }}
    />
  );
});

/** Tiny SVG silhouette glyph helper (kept exported for legacy icon slots). */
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
