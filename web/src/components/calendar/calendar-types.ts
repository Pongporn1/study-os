import { sessionStatusLabel, taskTypeLabel } from "@/lib/format";
import type { AppLocale } from "@/lib/i18n";
import type {
  CourseListItem,
  DashboardCalendarDay,
  DashboardCalendarSession,
  DashboardCalendarTask,
  TaskOverviewItem,
} from "@/lib/types";

export type CalendarFilter = "all" | "class" | "study" | "exam" | "task";
export type EventCategory = "class" | "study" | "exam" | "task" | "off";
export type BoardEventTone =
  | "blue"
  | "lime"
  | "pink"
  | "purple"
  | "emerald"
  | "neutral";

export interface CalendarEventItem {
  key: string;
  kind: "session" | "task";
  category: EventCategory;
  tone: BoardEventTone;
  date: string;
  title: string;
  chipLabel: string;
  timeLabel: string;
  startTime: string | null;
  endTime: string | null;
  timeRange: string;
  durationLabel: string | null;
  courseCode: string | null;
  statusLabel: string;
  room: string | null;
  weightPct: number | null;
  notes: string | null;
  done: boolean;
  isOverdue: boolean;
  sortOrder: number;
  session?: DashboardCalendarSession;
  task?: DashboardCalendarTask;
}

export interface PopoverRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface PopoverState {
  mode: "event" | "day";
  date: string;
  event?: CalendarEventItem;
  rect: PopoverRect;
}

export interface CalendarCellData {
  iso: string;
  year: number;
  monthIdx: number;
  day: number;
  isOtherMonth: boolean;
  isWeekend: boolean;
}

export interface StudyMonthCalendarProps {
  todayIso: string;
  calYear: number;
  calMonth: number; // 0-indexed
  selectedDate: string;
  calendarDays: Record<string, DashboardCalendarDay>;
  courses: CourseListItem[];
  allTasks: TaskOverviewItem[];
  expanded: boolean;
  /** Hides write controls (add/edit/delete/toggle) for public read-only shared workspaces */
  readOnly?: boolean;
  onToggleExpanded: () => void;
  onChangeMonth: (year: number, month: number) => void;
  onSelectDate: (iso: string) => void;
  onJumpToToday: () => void;
  onOpenAddSessionForDate?: (iso: string) => void;
  onRequestOverrideSession?: (
    session: DashboardCalendarSession,
    date: string,
  ) => void;
  onDeleteSession?: (session: DashboardCalendarSession) => Promise<void> | void;
  onFilterTasksByCourse?: (courseCode: string | null) => void;
  onRefresh?: () => Promise<void>;
  onToast?: (msg: string) => void;
}

export const CATEGORY_TO_TONE: Record<EventCategory, BoardEventTone> = {
  class: "blue",
  study: "lime",
  exam: "pink",
  task: "purple",
  off: "neutral",
};

export const CATEGORY_DOT_COLOR: Record<EventCategory, string> = {
  class: "#2563eb",
  study: "#65a30d",
  exam: "#db2777",
  task: "#9333ea",
  off: "#71717a",
};

function parseTimeToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min)) return null;
  return h * 60 + min;
}

export function computeDurationLabel(
  start: string | null | undefined,
  end: string | null | undefined,
): string | null {
  const s = parseTimeToMinutes(start);
  const e = parseTimeToMinutes(end);
  if (s === null || e === null || e <= s) return null;
  const diff = e - s;
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function buildCalendarCells(
  calYear: number,
  calMonth: number,
  forceSixRows = false,
): CalendarCellData[] {
  const firstDay = new Date(Date.UTC(calYear, calMonth, 1));
  const startOffset = (firstDay.getUTCDay() + 6) % 7; // Mon=0..Sun=6
  const daysInMonth = new Date(
    Date.UTC(calYear, calMonth + 1, 0),
  ).getUTCDate();
  const prevMonthDays = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();
  const naturalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  const totalCells = forceSixRows ? 42 : naturalCells;

  const cells: CalendarCellData[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    let y = calYear;
    let m = calMonth;
    let d: number;
    let isOtherMonth = false;
    if (i < startOffset) {
      d = prevMonthDays - startOffset + i + 1;
      m = calMonth - 1;
      if (m < 0) {
        m = 11;
        y -= 1;
      }
      isOtherMonth = true;
    } else if (i >= startOffset + daysInMonth) {
      d = i - (startOffset + daysInMonth) + 1;
      m = calMonth + 1;
      if (m > 11) {
        m = 0;
        y += 1;
      }
      isOtherMonth = true;
    } else {
      d = i - startOffset + 1;
    }
    const iso = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const col = i % 7;
    cells.push({
      iso,
      year: y,
      monthIdx: m,
      day: d,
      isOtherMonth,
      isWeekend: col === 5 || col === 6,
    });
  }
  return cells;
}

function cleanSingleCourseChipLabel(
  title: string,
  courseCode: string | null,
): string {
  let cleaned = title.trim();
  if (courseCode) {
    const escaped = courseCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cleaned = cleaned
      .replace(new RegExp(`^\\[?${escaped}\\]?\\s*[:\\-–—·]?\\s*`, "i"), "")
      .trim();
  }
  return cleaned || courseCode || title;
}

export function buildDayEvents(
  iso: string,
  entry: DashboardCalendarDay | undefined,
  taskMap: Map<string, TaskOverviewItem>,
  locale: AppLocale,
  preferTitleLabel = false,
): CalendarEventItem[] {
  if (!entry) return [];
  const items: CalendarEventItem[] = [];

  for (const s of entry.sessions) {
    const category: EventCategory =
      s.status === "exam"
        ? "exam"
        : s.status === "class" || s.status === "makeup"
          ? "class"
          : s.status === "self_study"
            ? "study"
            : "off";
    const timeRange =
      s.start_time && s.end_time
        ? `${s.start_time} → ${s.end_time}`
        : s.start_time ?? "TBA";

    // Clean, compact BoardUI chip label: show concise title when viewing a single course,
    // or course code on multi-course overview so every pill stays crisp with its time.
    const chipLabel = preferTitleLabel
      ? cleanSingleCourseChipLabel(s.title, s.course_code)
      : s.course_code || s.title;

    items.push({
      key: `s:${s.id}`,
      kind: "session",
      category,
      tone: CATEGORY_TO_TONE[category],
      date: iso,
      title: s.title,
      chipLabel,
      timeLabel: s.start_time ?? "",
      startTime: s.start_time ?? null,
      endTime: s.end_time ?? null,
      timeRange,
      durationLabel: computeDurationLabel(s.start_time, s.end_time),
      courseCode: s.course_code,
      statusLabel: sessionStatusLabel(s.status),
      room: s.room,
      weightPct: null,
      notes: s.override_note,
      done: s.status === "no_class",
      isOverdue: false,
      sortOrder:
        category === "exam"
          ? 0
          : category === "class"
            ? 1
            : category === "study"
              ? 2
              : 3,
      session: s,
    });
  }

  for (const t of entry.tasks) {
    const fullTask = taskMap.get(t.id);
    const isExam = t.type === "exam";
    const done = t.status === "done";
    const category: EventCategory = isExam ? "exam" : "task";

    // Deduplicate overlapping exam session + exam task for the same course on the same day
    if (isExam && t.course_code) {
      const matchingExamSession = items.find(
        (existing) =>
          existing.kind === "session" &&
          existing.category === "exam" &&
          existing.courseCode === t.course_code,
      );
      if (matchingExamSession) {
        if (t.weight_pct !== null) matchingExamSession.weightPct = t.weight_pct;
        if (fullTask?.notes && !matchingExamSession.notes) {
          matchingExamSession.notes = fullTask.notes;
        }
        if (t.title.length > matchingExamSession.title.length) {
          matchingExamSession.title = t.title;
        }
        continue;
      }
    }

    const chipLabel = preferTitleLabel
      ? cleanSingleCourseChipLabel(t.title, t.course_code)
      : t.course_code ?? t.title;

    items.push({
      key: `t:${t.id}`,
      kind: "task",
      category,
      tone: CATEGORY_TO_TONE[category],
      date: iso,
      title: t.title,
      chipLabel,
      timeLabel: t.due_time || "",
      startTime: t.due_time || null,
      endTime: null,
      timeRange: t.due_time
        ? locale === "en"
          ? `Due ${t.due_time}`
          : `กำหนดส่ง ${t.due_time}`
        : locale === "en"
          ? "All day"
          : "ตลอดวัน",
      durationLabel: t.due_time
        ? locale === "en"
          ? "Due"
          : "ส่งงาน"
        : locale === "en"
          ? "All day"
          : "ทั้งวัน",
      courseCode: t.course_code,
      statusLabel: done
        ? locale === "en"
          ? "Done"
          : "เสร็จแล้ว"
        : taskTypeLabel(t.type),
      room: null,
      weightPct: t.weight_pct,
      notes: fullTask?.notes ?? null,
      done,
      isOverdue: t.is_overdue && !done,
      sortOrder: done ? 4 : isExam ? 0 : 2,
      task: t,
    });
  }

  items.sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return (a.timeLabel || "99:99").localeCompare(b.timeLabel || "99:99");
  });

  return items;
}

export function matchesFilter(
  item: CalendarEventItem,
  filter: CalendarFilter,
  courseFilter: string | null,
): boolean {
  if (courseFilter && item.courseCode !== courseFilter) return false;
  if (filter === "all") return true;
  if (filter === "class")
    return item.category === "class" || item.category === "off";
  if (filter === "study") return item.category === "study";
  if (filter === "exam") return item.category === "exam";
  return item.category === "task";
}

export function computePopoverCoords(
  rect: PopoverRect,
  popoverWidth: number,
  popoverHeight: number,
): { top: number; left: number; origin: string; isMobileSheet: boolean } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = 16;

  if (vw < 640) {
    return {
      left: 0,
      top: 0,
      origin: "bottom center",
      isMobileSheet: true,
    };
  }

  const clampedHeight = Math.min(popoverHeight, Math.max(180, vh - pad * 2));
  const spaceRight = vw - rect.right - pad;
  const spaceLeft = rect.left - pad;

  let left: number;
  let originX: string;
  if (spaceRight >= popoverWidth + 10) {
    left = rect.right + 10;
    originX = "left";
  } else if (spaceLeft >= popoverWidth + 10) {
    left = rect.left - popoverWidth - 10;
    originX = "right";
  } else {
    left = Math.max(pad, Math.min(vw - popoverWidth - pad, rect.left));
    originX = "center";
  }

  let top: number;
  let originY: string;
  if (rect.top + clampedHeight > vh - pad) {
    top = Math.min(vh - clampedHeight - pad, rect.bottom - clampedHeight + 8);
    originY = "bottom";
  } else {
    top = rect.top - 10;
    originY = "top";
  }
  top = Math.max(pad, Math.min(vh - clampedHeight - pad, top));

  return { top, left, origin: `${originX} ${originY}`, isMobileSheet: false };
}
