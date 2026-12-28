import type { SessionStatus, TaskType } from "./types";

const THAI_WEEKDAYS = [
  "อาทิตย์",
  "จันทร์",
  "อังคาร",
  "พุธ",
  "พฤหัสบดี",
  "ศุกร์",
  "เสาร์",
] as const;

const THAI_WEEKDAYS_SHORT = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."] as const;

const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
] as const;

export const URGENT_WINDOW_MS = 72 * 60 * 60 * 1000;

export function getDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1)).getUTCDay();
}

export function formatThaiDateShort(dateStr: string): string {
  const parts = dateStr.split("-");
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const month = THAI_MONTHS_SHORT[monthIdx] ?? "";
  return `${day} ${month}`;
}

export function formatThaiWeekdayShort(dateStr: string): string {
  return THAI_WEEKDAYS_SHORT[getDayOfWeek(dateStr)] ?? "";
}

export function formatThaiDayHeading(dateStr: string): string {
  const weekday = THAI_WEEKDAYS[getDayOfWeek(dateStr)] ?? "";
  return `${weekday} ${formatThaiDateShort(dateStr)}`;
}

export function extractDatePart(iso: string): string {
  return iso.slice(0, 10);
}

export function formatThaiDateTime(iso: string): string {
  const datePart = iso.slice(0, 10);
  const timePart = iso.slice(11, 16);
  return `${formatThaiDateShort(datePart)} · ${timePart}`;
}

export function formatRemainingThai(msRemaining: number): string {
  if (msRemaining <= 0) {
    return "เกินกำหนดแล้ว";
  }
  const totalHours = Math.floor(msRemaining / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days >= 1) {
    return hours > 0 ? `อีก ${days} วัน ${hours} ชม.` : `อีก ${days} วัน`;
  }
  if (totalHours >= 1) {
    return `อีก ${totalHours} ชม.`;
  }
  const mins = Math.max(1, Math.floor(msRemaining / (60 * 1000)));
  return `อีก ${mins} นาที`;
}

export function addDaysToDate(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + delta));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/** Converts GlassDateReel value ("2026-12-28T23:59") into Bangkok ISO ("2026-12-28T23:59:00+07:00"). */
export function dateReelToBangkokIso(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00+07:00`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}+07:00`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T23:59:00+07:00`;
  }
  return trimmed;
}

/** Converts Bangkok ISO ("2026-12-28T23:59:00+07:00") to GlassDateReel format ("2026-12-28T23:59"). */
export function bangkokIsoToDateReel(iso: string | null): string | null {
  if (!iso) return null;
  return iso.slice(0, 16);
}

export function sessionStatusLabel(status: SessionStatus): string {
  switch (status) {
    case "class":
      return "CLASS";
    case "no_class":
      return "NO CLASS";
    case "self_study":
      return "SELF-STUDY";
    case "exam":
      return "EXAM";
    case "makeup":
      return "MAKEUP";
  }
}

export function sessionStatusTone(status: SessionStatus): {
  pill: string;
  dot: string;
  bar: string;
} {
  switch (status) {
    case "class":
      return {
        pill: "bg-sky-500/15 text-sky-700 dark:bg-sky-400/20 dark:text-sky-200 ring-1 ring-sky-500/25",
        dot: "bg-sky-500",
        bar: "bg-sky-500",
      };
    case "exam":
      return {
        pill: "bg-rose-500/15 text-rose-700 dark:bg-rose-400/20 dark:text-rose-200 ring-1 ring-rose-500/25",
        dot: "bg-rose-500",
        bar: "bg-rose-500",
      };
    case "makeup":
      return {
        pill: "bg-violet-500/15 text-violet-700 dark:bg-violet-400/20 dark:text-violet-200 ring-1 ring-violet-500/25",
        dot: "bg-violet-500",
        bar: "bg-violet-500",
      };
    case "self_study":
      return {
        pill: "bg-amber-500/15 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200 ring-1 ring-amber-500/25",
        dot: "bg-amber-500",
        bar: "bg-amber-500",
      };
    case "no_class":
      return {
        pill: "bg-neutral-500/15 text-neutral-600 dark:bg-neutral-400/15 dark:text-neutral-300 ring-1 ring-neutral-500/20",
        dot: "bg-neutral-400",
        bar: "bg-neutral-400/70",
      };
  }
}

export function taskTypeLabel(type: TaskType): string {
  switch (type) {
    case "assignment":
      return "งานส่ง";
    case "homework":
      return "การบ้าน";
    case "quiz":
      return "ควิซ";
    case "exam":
      return "สอบ";
    case "project":
      return "โปรเจกต์";
    case "reading":
      return "อ่านเอง";
    case "reminder":
      return "เตือนความจำ";
  }
}

const COURSE_BADGE_PALETTE = [
  { bg: "bg-[#007AFF] text-white", dot: "#93c5fd" },
  { bg: "bg-[#5856D6] text-white", dot: "#c4b5fd" },
  { bg: "bg-[#0D9488] text-white", dot: "#99f6e4" },
  { bg: "bg-[#EA580C] text-white", dot: "#fed7aa" },
  { bg: "bg-[#DB2777] text-white", dot: "#fbcfe8" },
] as const;

export function courseBadgeStyle(code: string | null | undefined): {
  bg: string;
  dot: string;
} {
  if (!code) return COURSE_BADGE_PALETTE[0];
  let hash = 0;
  for (let i = 0; i < code.length; i += 1) {
    hash = (hash * 31 + code.charCodeAt(i)) >>> 0;
  }
  return COURSE_BADGE_PALETTE[hash % COURSE_BADGE_PALETTE.length];
}

export function isSafeExternalUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}
