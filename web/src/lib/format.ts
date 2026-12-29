import { getLocale, type AppLocale } from "./i18n";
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

export const EN_MONTHS_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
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

export const EN_MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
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

export const EN_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const THAI_WEEKDAYS_SHORT = [
  "อา.",
  "จ.",
  "อ.",
  "พ.",
  "พฤ.",
  "ศ.",
  "ส.",
] as const;

export const EN_WEEKDAYS_SHORT = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

export const THAI_WEEKDAYS_MON_FIRST = [
  "จ.",
  "อ.",
  "พ.",
  "พฤ.",
  "ศ.",
  "ส.",
  "อา.",
] as const;

export const EN_WEEKDAYS_MON_FIRST = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;

export const URGENT_WINDOW_MS = 72 * 60 * 60 * 1000;

export function getMonthNamesFull(locale: AppLocale = getLocale()) {
  return locale === "en" ? EN_MONTHS_FULL : THAI_MONTHS_FULL;
}

export function getMonthNamesShort(locale: AppLocale = getLocale()) {
  return locale === "en" ? EN_MONTHS_SHORT : THAI_MONTHS_SHORT;
}

export function getWeekdaysMonFirst(locale: AppLocale = getLocale()) {
  return locale === "en" ? EN_WEEKDAYS_MON_FIRST : THAI_WEEKDAYS_MON_FIRST;
}

export function getDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1)).getUTCDay();
}

export function formatThaiDateShort(
  dateStr: string,
  locale: AppLocale = getLocale(),
): string {
  const parts = dateStr.split("-");
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const month = getMonthNamesShort(locale)[monthIdx] ?? "";
  return `${day} ${month}`;
}

export function formatThaiWeekdayShort(
  dateStr: string,
  locale: AppLocale = getLocale(),
): string {
  const names = locale === "en" ? EN_WEEKDAYS_SHORT : THAI_WEEKDAYS_SHORT;
  return names[getDayOfWeek(dateStr)] ?? "";
}

export function formatThaiFullDate(
  dateStr: string,
  locale: AppLocale = getLocale(),
): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dow = getDayOfWeek(dateStr);
  const weekdays = locale === "en" ? EN_WEEKDAYS : THAI_WEEKDAYS;
  const months = getMonthNamesShort(locale);
  if (locale === "en") {
    return `${weekdays[dow] ?? ""}, ${d} ${months[(m || 1) - 1] ?? ""} ${y}`;
  }
  return `${weekdays[dow] ?? ""} ${d} ${months[(m || 1) - 1] ?? ""} ${y}`;
}

export function formatThaiDayHeading(
  dateStr: string,
  locale: AppLocale = getLocale(),
): string {
  const dow = getDayOfWeek(dateStr);
  const weekdays = locale === "en" ? EN_WEEKDAYS : THAI_WEEKDAYS;
  return `${weekdays[dow] ?? ""} ${formatThaiDateShort(dateStr, locale)}`;
}

export function extractDatePart(iso: string): string {
  return iso.slice(0, 10);
}

export function formatThaiDateTime(
  iso: string,
  locale: AppLocale = getLocale(),
): string {
  const datePart = iso.slice(0, 10);
  const timePart = iso.slice(11, 16);
  return `${formatThaiDateShort(datePart, locale)} ${timePart}`;
}

export function formatBangkokTimestamp(
  iso: string | null | undefined,
  locale: AppLocale = getLocale(),
): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return formatThaiDateTime(iso, locale);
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
    const monthIdx =
      Number(parts.find((p) => p.type === "month")?.value ?? 1) - 1;
    const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
    const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
    const month = getMonthNamesShort(locale)[monthIdx] ?? "";
    return `${day} ${month} ${hour}:${minute}`;
  } catch {
    return formatThaiDateTime(iso, locale);
  }
}

export function formatRelativeThaiTime(
  iso: string | null | undefined,
  locale: AppLocale = getLocale(),
): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return formatThaiDateTime(iso, locale);
  const diffMs = Date.now() - ms;
  if (diffMs >= 0 && diffMs < 90_000) {
    return locale === "en" ? "Just now" : "เมื่อสักครู่";
  }
  if (diffMs >= 90_000 && diffMs < 3_600_000) {
    const mins = Math.floor(diffMs / 60_000);
    return locale === "en" ? `${mins}m ago` : `${mins} นาทีที่แล้ว`;
  }
  if (diffMs >= 3_600_000 && diffMs < 86_400_000) {
    const hrs = Math.floor(diffMs / 3_600_000);
    return locale === "en" ? `${hrs}h ago` : `${hrs} ชม. ที่แล้ว`;
  }
  return formatBangkokTimestamp(iso, locale);
}

export function addMinutesHHMM(hhmm: string, minsToAdd: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = Math.min(23 * 60 + 59, (h || 0) * 60 + (m || 0) + minsToAdd);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

export function sessionStatusLabel(
  status: SessionStatus,
  locale: AppLocale = getLocale(),
): string {
  if (locale === "en") {
    switch (status) {
      case "class":
        return "Class";
      case "no_class":
        return "No Class";
      case "self_study":
        return "Self-study";
      case "exam":
        return "Exam";
      case "makeup":
        return "Makeup";
    }
  }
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

export function taskTypeLabel(
  type: TaskType,
  locale: AppLocale = getLocale(),
): string {
  if (locale === "en") {
    switch (type) {
      case "assignment":
        return "Assignment";
      case "homework":
        return "Homework";
      case "quiz":
        return "Quiz";
      case "exam":
        return "Exam";
      case "project":
        return "Project";
      case "reading":
        return "Reading";
      case "reminder":
        return "Reminder";
    }
  }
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
  if (code === "206162") return "26162 Calc 2".replace("26162", "206162");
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
