import type { SessionStatus, TaskType } from "./types";

export const THAI_MONTHS_FULL = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
] as const;

export const THAI_MONTHS_SHORT = [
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

export const THAI_WEEKDAYS = [
  "อาทิตย์",
  "จันทร์",
  "อังคาร",
  "พุธ",
  "พฤหัสบดี",
  "ศุกร์",
  "เสาร์",
] as const;

export const THAI_WEEKDAYS_SHORT = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."] as const;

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

export function formatThaiFullDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dow = getDayOfWeek(dateStr);
  return `${THAI_WEEKDAYS[dow] ?? ""} ${d} ${THAI_MONTHS_SHORT[(m || 1) - 1] ?? ""} ${y}`;
}

export function formatThaiDayHeading(dateStr: string): string {
  const dow = getDayOfWeek(dateStr);
  return `${THAI_WEEKDAYS[dow] ?? ""} ${formatThaiDateShort(dateStr)}`;
}

export function extractDatePart(iso: string): string {
  return iso.slice(0, 10);
}

export function formatThaiDateTime(iso: string): string {
  const datePart = iso.slice(0, 10);
  const timePart = iso.slice(11, 16);
  return `${formatThaiDateShort(datePart)} ${timePart}`;
}

export function formatBangkokTimestamp(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return formatThaiDateTime(iso);
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Bangkok",
      day: "numeric",
      month: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date(ms));
    const day = Number(parts.find((p) => p.type === "day")?.value ?? 1);
    const monthIdx = Number(parts.find((p) => p.type === "month")?.value ?? 1) - 1;
    const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
    const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
    return `${day} ${THAI_MONTHS_SHORT[monthIdx] ?? ""} ${hour}:${minute}`;
  } catch {
    return formatThaiDateTime(iso);
  }
}

export function formatRelativeThaiTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return formatThaiDateTime(iso);
  const diffMs = Date.now() - ms;
  if (diffMs >= 0 && diffMs < 90_000) return "เมื่อสักครู่";
  if (diffMs >= 90_000 && diffMs < 3_600_000) {
    return `${Math.floor(diffMs / 60_000)} นาทีที่แล้ว`;
  }
  if (diffMs >= 3_600_000 && diffMs < 86_400_000) {
    return `${Math.floor(diffMs / 3_600_000)} ชม. ที่แล้ว`;
  }
  return formatBangkokTimestamp(iso);
}

export function addMinutesHHMM(hhmm: string, minsToAdd: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = Math.min(23 * 60 + 59, (h || 0) * 60 + (m || 0) + minsToAdd);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

export function sessionStatusLabel(status: SessionStatus): string {
  switch (status) {
    case "class":
      return "มีเรียน";
    case "no_class":
      return "งดคลาส";
    case "self_study":
      return "อ่านเอง";
    case "exam":
      return "สอบ";
    case "makeup":
      return "ชดเชย";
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

const KNOWN_COURSE_COLORS: Record<string, string> = {
  "261449": "#0a84ff",
  "261306": "#5e5ce6",
  "206162": "#ff9f0a",
  "261441": "#30d158",
};

const FALLBACK_COURSE_COLORS = [
  "#0a84ff",
  "#5e5ce6",
  "#ff9f0a",
  "#30d158",
  "#ff375f",
  "#0d9488",
];

export function courseAccentColor(code: string | null | undefined): string {
  if (!code) return "#0a84ff";
  if (KNOWN_COURSE_COLORS[code]) return KNOWN_COURSE_COLORS[code];
  let hash = 0;
  for (let i = 0; i < code.length; i += 1) {
    hash = (hash * 31 + code.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_COURSE_COLORS[hash % FALLBACK_COURSE_COLORS.length];
}

export function courseShortName(code: string, name: string): string {
  if (code === "261449") return "261449 Testing";
  if (code === "261306") return "261306 ProbStat";
  if (code === "206162") return "206162 Calc 2";
  if (code === "261441") return "261441 IoT/BigData";
  const short = name.length > 14 ? `${name.slice(0, 14)}…` : name;
  return `${code} ${short}`;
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
