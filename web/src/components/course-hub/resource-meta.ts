import type { AppLocale } from "@/lib/i18n";
import type {
  CourseListItem,
  ResourceCategory,
  ResourceKind,
  ResourceRow,
} from "@/lib/types";

export const RESOURCE_KINDS: Array<{ id: ResourceKind; label: string }> = [
  { id: "handout", label: "Handout / Slides (ชีทประกอบ, สไลด์, PDF)" },
  { id: "syllabus", label: "Syllabus / LMS (ประมวลรายวิชา)" },
  { id: "drive_folder", label: "Google Drive Folder" },
  { id: "repo", label: "Repository (GitHub)" },
  { id: "mine_note", label: "MINE Book / โน้ตในเครื่อง" },
];

export const CATEGORY_META: Record<
  ResourceCategory,
  {
    label: string;
    enLabel: string;
    shortLabel: string;
    enShortLabel: string;
    order: number;
    dotColor: string;
  }
> = {
  syllabus: {
    label: "ประมวลรายวิชา & LMS",
    enLabel: "Syllabus & LMS",
    shortLabel: "Syllabus / LMS",
    enShortLabel: "Syllabus",
    order: 1,
    dotColor: "#8b5cf6",
  },
  lecture_slides: {
    label: "สไลด์เลกเชอร์",
    enLabel: "Lecture Slides",
    shortLabel: "สไลด์",
    enShortLabel: "Slides",
    order: 2,
    dotColor: "#3b82f6",
  },
  handout: {
    label: "ชีทประกอบ / Handouts",
    enLabel: "Handouts & Sheets",
    shortLabel: "ชีทประกอบ",
    enShortLabel: "Handouts",
    order: 3,
    dotColor: "#0ea5e9",
  },
  homework: {
    label: "การบ้าน / งานส่ง / Lab",
    enLabel: "Homework & Labs",
    shortLabel: "งานส่ง / Lab",
    enShortLabel: "Homework",
    order: 4,
    dotColor: "#f59e0b",
  },
  exam_prep: {
    label: "เตรียมสอบ / แนวข้อสอบ",
    enLabel: "Exam Prep",
    shortLabel: "เตรียมสอบ",
    enShortLabel: "Exam Prep",
    order: 5,
    dotColor: "#ef4444",
  },
  recording: {
    label: "วิดีโอบันทึกการสอน",
    enLabel: "Lecture Recordings",
    shortLabel: "วิดีโอ",
    enShortLabel: "Videos",
    order: 6,
    dotColor: "#ec4899",
  },
  notes: {
    label: "โน้ตสรุป / MINE Book",
    enLabel: "Study Notes",
    shortLabel: "โน้ตสรุป",
    enShortLabel: "Notes",
    order: 7,
    dotColor: "#10b981",
  },
  folder: {
    label: "โฟลเดอร์ Google Drive หลัก",
    enLabel: "Google Drive Folders",
    shortLabel: "โฟลเดอร์ Drive",
    enShortLabel: "Drive Folders",
    order: 8,
    dotColor: "#22c55e",
  },
  project: {
    label: "โปรเจกต์ / Repository",
    enLabel: "Projects & Repos",
    shortLabel: "โปรเจกต์",
    enShortLabel: "Projects",
    order: 9,
    dotColor: "#6366f1",
  },
  other: {
    label: "เอกสารอื่นๆ",
    enLabel: "Other Files",
    shortLabel: "อื่นๆ",
    enShortLabel: "Other",
    order: 10,
    dotColor: "#64748b",
  },
};

export function getCategoryLabel(
  cat: ResourceCategory,
  locale: AppLocale,
): string {
  return locale === "en" ? CATEGORY_META[cat].enLabel : CATEGORY_META[cat].label;
}

export function getCategoryShortLabel(
  cat: ResourceCategory,
  locale: AppLocale,
): string {
  return locale === "en"
    ? CATEGORY_META[cat].enShortLabel
    : CATEGORY_META[cat].shortLabel;
}

export function parseTags(raw?: string): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

export function formatBytes(bytes?: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

export function resolveCategory(r: ResourceRow): ResourceCategory {
  if (r.category && r.category in CATEGORY_META) return r.category;
  const lower = r.title.toLowerCase();
  if (r.kind === "drive_folder") return "folder";
  if (r.kind === "syllabus") return "syllabus";
  if (r.kind === "mine_note") return "notes";
  if (r.kind === "repo") return "project";
  if (/\.(mp4|mov|mkv|webm)$/i.test(lower) || lower.includes("วิดีโอ")) {
    return "recording";
  }
  if (/\.(pptx|ppt)$/i.test(lower) || lower.includes("lecture")) {
    return "lecture_slides";
  }
  if (lower.includes("assignment") || lower.includes("ส่งงาน")) {
    return "homework";
  }
  return "handout";
}

export function detectFileBadge(r: ResourceRow): {
  ext: string;
  bg: string;
  color: string;
} {
  const lower = r.title.toLowerCase();
  const mime = (r.mime_type ?? "").toLowerCase();
  if (mime.startsWith("video/") || /\.(mp4|mov|mkv|webm)$/i.test(lower)) {
    return { ext: "MP4", bg: "rgba(236, 72, 153, 0.14)", color: "#f472b6" };
  }
  if (mime.includes("presentation") || /\.(pptx|ppt)$/i.test(lower)) {
    return { ext: "PPT", bg: "rgba(249, 115, 22, 0.14)", color: "#fb923c" };
  }
  if (mime.includes("spreadsheet") || r.url.includes("spreadsheets") || /\.(xlsx|csv)$/i.test(lower)) {
    return { ext: "XLS", bg: "rgba(34, 197, 94, 0.14)", color: "#4ade80" };
  }
  if (mime.includes("pdf") || lower.endsWith(".pdf")) {
    return { ext: "PDF", bg: "rgba(244, 63, 94, 0.14)", color: "#fb7185" };
  }
  if (mime.includes("markdown") || lower.endsWith(".md") || lower.endsWith(".markdown")) {
    return { ext: "MD", bg: "rgba(139, 92, 246, 0.16)", color: "#a78bfa" };
  }
  if (r.kind === "drive_folder" || r.url.includes("/drive/folders/")) {
    return { ext: "DRV", bg: "rgba(16, 185, 129, 0.14)", color: "#34d399" };
  }
  if (r.kind === "repo" || r.url.includes("github.com")) {
    return { ext: "GIT", bg: "rgba(148, 163, 184, 0.18)", color: "#cbd5e1" };
  }
  if (r.url.includes("instructure") || r.kind === "syllabus") {
    return { ext: "LMS", bg: "rgba(99, 102, 241, 0.15)", color: "#818cf8" };
  }
  if (r.kind === "mine_note") {
    return { ext: "NOTE", bg: "rgba(14, 165, 233, 0.14)", color: "#38bdf8" };
  }
  return { ext: "FILE", bg: "rgba(56, 189, 248, 0.14)", color: "#38bdf8" };
}

export function buildGeminiOrganizePrompt(course: CourseListItem): string {
  const driveHint = course.drive_url
    ? `โฟลเดอร์ Google Drive: ${course.drive_url}`
    : `ค้นหาโฟลเดอร์รายวิชา "${course.code} ${course.name}" ใน Google Drive ของฉัน`;
  return `ช่วยตรวจสอบไฟล์ทั้งหมดใน ${driveHint} สำหรับวิชา ${course.code} (${course.name}) แล้วเรียก MCP tool manage_resources ด้วย action="bulk_organize", course_code="${course.code}", organized_by="gemini_mcp", replace_drive_catalog=true เพื่อจัดหมวดหมู่ (syllabus / lecture_slides / handout / homework / exam_prep / recording / notes), ใส่ subfolder, เขียน summary สั้นๆ ภาษาไทย, ใส่ tags (เช่น Midterm/Final/Week) พร้อม drive_file_id และลิงก์เปิดไฟล์ให้ครบทุกไฟล์`;
}

export function buildPublicShareUrl(shareToken: string): string {
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://study-os.ballboss6183.workers.dev";
  return `${origin}/share/course/${encodeURIComponent(shareToken)}`;
}
