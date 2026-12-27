/**
 * Deterministic date/time utilities strictly anchored to Asia/Bangkok (+07:00).
 * Thailand observes UTC+07:00 year-round with no Daylight Saving Time.
 */

export const BANGKOK_TIMEZONE = "Asia/Bangkok";
export const BANGKOK_OFFSET = "+07:00";
export const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ISO_WITH_OFFSET_RE =
  /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.(\d{1,3}))?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

function isRealCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/**
 * Validates strict YYYY-MM-DD format AND verifies it is a real calendar date.
 */
export function isValidDateString(value: string): boolean {
  const match = DATE_RE.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return isRealCalendarDate(year, month, day);
}

/**
 * Validates strict HH:MM (24-hour) time format.
 */
export function isValidTimeString(value: string): boolean {
  return TIME_RE.test(value);
}

/**
 * Validates strict ISO 8601 datetime with explicit timezone offset (e.g. +07:00 or Z)
 * and verifies calendar date validity (rejects dates like 2026-02-30).
 */
export function isValidIsoDateTimeWithOffset(value: string): boolean {
  const match = ISO_WITH_OFFSET_RE.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isRealCalendarDate(year, month, day)) {
    return false;
  }
  return Number.isFinite(Date.parse(value));
}

/**
 * Formats a Date into canonical Bangkok ISO 8601 string: YYYY-MM-DDTHH:mm:ss+07:00
 */
export function formatBangkokIso(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + BANGKOK_OFFSET_MS);
  const y = pad4(shifted.getUTCFullYear());
  const m = pad2(shifted.getUTCMonth() + 1);
  const d = pad2(shifted.getUTCDate());
  const hh = pad2(shifted.getUTCHours());
  const mm = pad2(shifted.getUTCMinutes());
  const ss = pad2(shifted.getUTCSeconds());
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}${BANGKOK_OFFSET}`;
}

/**
 * Normalizes a validated ISO datetime with offset into canonical Asia/Bangkok (+07:00).
 */
export function normalizeToBangkokIso(isoWithOffset: string): string {
  if (!isValidIsoDateTimeWithOffset(isoWithOffset)) {
    throw new Error(
      `Invalid ISO 8601 datetime with timezone offset: "${isoWithOffset}". Expected format like "2026-12-27T23:59:00+07:00".`,
    );
  }
  return formatBangkokIso(new Date(Date.parse(isoWithOffset)));
}

/**
 * Returns YYYY-MM-DD for the given instant in Asia/Bangkok (+07:00).
 */
export function todayBangkokDate(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + BANGKOK_OFFSET_MS);
  return `${pad4(shifted.getUTCFullYear())}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

/**
 * Returns HH:MM for the given instant in Asia/Bangkok (+07:00).
 */
export function currentBangkokTimeHHMM(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + BANGKOK_OFFSET_MS);
  return `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
}

/**
 * Extracts the Asia/Bangkok (+07:00) calendar date (YYYY-MM-DD) from an ISO datetime.
 */
export function extractBangkokDate(isoWithOffset: string): string {
  if (!isValidIsoDateTimeWithOffset(isoWithOffset)) {
    throw new Error(`Invalid ISO 8601 datetime: "${isoWithOffset}"`);
  }
  return todayBangkokDate(new Date(Date.parse(isoWithOffset)));
}

function dateStringToUtcMs(dateStr: string): number {
  const match = DATE_RE.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date string: "${dateStr}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isRealCalendarDate(year, month, day)) {
    throw new Error(`Non-existent calendar date: "${dateStr}"`);
  }
  return Date.UTC(year, month - 1, day);
}

/**
 * Adds a signed integer number of calendar days to a YYYY-MM-DD date string.
 */
export function addCalendarDays(dateStr: string, days: number): string {
  const ms = dateStringToUtcMs(dateStr) + days * MS_PER_DAY;
  const d = new Date(ms);
  return `${pad4(d.getUTCFullYear())}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/**
 * Computes exact integer calendar-day difference: (toDate - fromDate).
 * Example: diffCalendarDays("2026-12-27", "2027-01-05") === 9.
 */
export function diffCalendarDays(fromDate: string, toDate: string): number {
  const diffMs = dateStringToUtcMs(toDate) - dateStringToUtcMs(fromDate);
  return Math.round(diffMs / MS_PER_DAY);
}

export interface BangkokWeekRange {
  monday: string;
  sunday: string;
  days: string[];
  prev_week: string;
  next_week: string;
}

/**
 * Computes the Monday–Sunday 7-day calendar week containing `anchorDate` (YYYY-MM-DD).
 */
export function getBangkokWeekRange(anchorDate: string): BangkokWeekRange {
  const utcMs = dateStringToUtcMs(anchorDate);
  const dow = new Date(utcMs).getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const daysSinceMonday = (dow + 6) % 7;
  const monday = addCalendarDays(anchorDate, -daysSinceMonday);
  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    days.push(addCalendarDays(monday, i));
  }
  return {
    monday,
    sunday: addCalendarDays(monday, 6),
    days,
    prev_week: addCalendarDays(monday, -7),
    next_week: addCalendarDays(monday, 7),
  };
}

/**
 * Returns day-of-week index (0=Sun, 1=Mon, ..., 6=Sat) for a YYYY-MM-DD string.
 */
export function getDayOfWeek(dateStr: string): number {
  return new Date(dateStringToUtcMs(dateStr)).getUTCDay();
}

export interface DeadlineCalculation {
  due_date_bangkok: string;
  days_remaining: number;
  is_overdue: boolean;
}

/**
 * Deterministically computes deadline countdown metrics relative to `now` in Asia/Bangkok (+07:00).
 * - `days_remaining`: Bangkok calendar day delta (dueDate - todayBangkok).
 *   0 = due today, 1 = due tomorrow, -1 = due yesterday.
 * - `is_overdue`: exact timestamp comparison (due_at < now).
 */
export function computeDeadlineMetrics(
  dueAtIso: string,
  now: Date = new Date(),
): DeadlineCalculation {
  const dueMs = Date.parse(dueAtIso);
  if (!Number.isFinite(dueMs)) {
    throw new Error(`Invalid due_at timestamp: "${dueAtIso}"`);
  }
  const today = todayBangkokDate(now);
  const dueDateBangkok = todayBangkokDate(new Date(dueMs));
  return {
    due_date_bangkok: dueDateBangkok,
    days_remaining: diffCalendarDays(today, dueDateBangkok),
    is_overdue: dueMs < now.getTime(),
  };
}
