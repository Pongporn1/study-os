import type { AgendaSessionItem } from "../core/agenda.js";
import { BANGKOK_OFFSET_MS } from "../core/time.js";

const THAI_SHORT_MONTHS = [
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

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatThaiShortDateTime(isoWithOffset: string): string {
  const ms = Date.parse(isoWithOffset);
  const shifted = new Date(ms + BANGKOK_OFFSET_MS);
  const day = shifted.getUTCDate();
  const month = THAI_SHORT_MONTHS[shifted.getUTCMonth()] ?? "";
  const hh = pad2(shifted.getUTCHours());
  const mm = pad2(shifted.getUTCMinutes());
  return `${day} ${month} ${hh}:${mm}`;
}

export function formatRemainingThai(msRemaining: number): string {
  if (msRemaining <= 0) {
    return "เกินกำหนดแล้ว";
  }
  const totalMinutes = Math.ceil(msRemaining / 60_000);
  if (totalMinutes < 60) {
    return `เหลือ ${totalMinutes} นาที`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 3 && remMinutes > 0) {
    return `เหลือ ${totalHours} ชม. ${remMinutes} นาที`;
  }
  if (totalHours < 24) {
    return `เหลือ ${totalHours} ชม.`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `เหลือ ${days} วัน ${remHours} ชม.` : `เหลือ ${days} วัน`;
}

export interface MorningTaskPreview {
  id: string;
  course_code: string | null;
  title: string;
  due_at: string;
  weight_pct: number | null;
  ms_remaining: number;
  is_overdue: boolean;
}

export interface NearestExamPreview {
  id: string;
  course_code: string | null;
  title: string;
  due_at: string;
  weight_pct: number | null;
  days_remaining: number;
}

export interface MorningDigestInput {
  date: string;
  classes: AgendaSessionItem[];
  nonClassSessions: AgendaSessionItem[];
  tasksDueWithin72h: MorningTaskPreview[];
  nearestExam: NearestExamPreview | null;
}

/**
 * Deterministic concise Thai Morning Digest (readable in ~5 seconds).
 */
export function formatMorningDigest(input: MorningDigestInput): string {
  const lines: string[] = [];
  lines.push(`📅 StudyOS เช้านี้ (${input.date})`);

  lines.push("");
  lines.push("🎓 ตารางเรียนวันนี้:");
  if (input.classes.length === 0) {
    lines.push("• ไม่มีคาบเรียนปกติวันนี้");
  } else {
    for (const c of input.classes) {
      const tag = c.status.toUpperCase();
      const time =
        c.start_time && c.end_time ? `${c.start_time}–${c.end_time}` : "TBA";
      const room = c.room ? ` ห้อง ${c.room}` : "";
      lines.push(`• [${tag}] ${time} | ${c.course_code}${room} — ${c.title}`);
    }
  }

  for (const n of input.nonClassSessions) {
    const label = n.status === "no_class" ? "NO CLASS" : "SELF-STUDY";
    const time =
      n.status === "self_study" && n.start_time && n.end_time
        ? ` ${n.start_time}–${n.end_time}`
        : "";
    const detail = n.override_note ? `${n.title} (${n.override_note})` : n.title;
    lines.push(`• [${label}] ${n.course_code}${time} — ${detail}`);
  }

  lines.push("");
  lines.push("⏰ งานครบกำหนดใน 72 ชม.:");
  if (input.tasksDueWithin72h.length === 0) {
    lines.push("• ไม่มีงานด่วนใน 72 ชม.");
  } else {
    for (const t of input.tasksDueWithin72h) {
      const course = t.course_code ? `[${t.course_code}] ` : "";
      const weight = t.weight_pct !== null ? ` (${t.weight_pct}%)` : "";
      const statusText = t.is_overdue
        ? "เกินกำหนด"
        : formatRemainingThai(t.ms_remaining);
      lines.push(
        `• ${course}${t.title}${weight} — ส่ง ${formatThaiShortDateTime(t.due_at)} (${statusText})`,
      );
    }
  }

  lines.push("");
  lines.push("📝 สอบใกล้สุด:");
  if (!input.nearestExam) {
    lines.push("• ไม่มีกำหนดสอบที่กำลังจะถึง");
  } else {
    const e = input.nearestExam;
    const course = e.course_code ? `[${e.course_code}] ` : "";
    const weight = e.weight_pct !== null ? ` (${e.weight_pct}%)` : "";
    const dayLabel =
      e.days_remaining === 0 ? "วันนี้!" : `อีก ${e.days_remaining} วัน`;
    lines.push(
      `• ${course}${e.title}${weight} — ${dayLabel} (${formatThaiShortDateTime(e.due_at)})`,
    );
  }

  return lines.join("\n");
}

export type DeadlineAlertWindow = "24h" | "3h";

export interface DeadlineAlertInput {
  id: string;
  course_code: string | null;
  title: string;
  due_at: string;
  weight_pct: number | null;
  window: DeadlineAlertWindow;
  ms_remaining: number;
}

/**
 * Deterministic concise Thai Deadline Alert (24h or 3h warning).
 */
export function formatDeadlineAlert(input: DeadlineAlertInput): string {
  const header =
    input.window === "3h"
      ? "🚨 ด่วนมาก (<3 ชม.) | StudyOS"
      : "⚠️ ใกล้ถึงกำหนด (<24 ชม.) | StudyOS";
  const course = input.course_code ? `[${input.course_code}] ` : "";
  const weight = input.weight_pct !== null ? ` (${input.weight_pct}%)` : "";
  return [
    header,
    `• ${course}${input.title}${weight}`,
    `• กำหนดส่ง: ${formatThaiShortDateTime(input.due_at)} (+07:00) | ${formatRemainingThai(input.ms_remaining)}`,
    `• ID: ${input.id}`,
  ].join("\n");
}

export interface DriveNewFileAlertInput {
  course_code: string;
  folder_label: string;
  file_name: string;
  modified_time: string;
  web_view_link: string;
}

/**
 * Deterministic concise Thai alert for a newly discovered Google Drive file.
 */
export function formatDriveNewFileAlert(input: DriveNewFileAlertInput): string {
  const modifiedLabel = Number.isFinite(Date.parse(input.modified_time))
    ? `${formatThaiShortDateTime(input.modified_time)} (+07:00)`
    : input.modified_time;
  return [
    "📂 ไฟล์ใหม่ใน Google Drive | StudyOS",
    `• [${input.course_code}] ${input.file_name}`,
    `• โฟลเดอร์: ${input.folder_label}`,
    `• อัปเดต: ${modifiedLabel}`,
    `• ลิงก์: ${input.web_view_link}`,
  ].join("\n");
}
