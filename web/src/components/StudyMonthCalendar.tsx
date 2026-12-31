import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  BookOpen01Icon,
  Calendar03Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Delete02Icon,
  Location01Icon,
  PlusSignIcon,
  SlidersHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { AttachmentCard } from "@/components/AttachmentCard";
import { studyApi } from "@/lib/api";
import {
  courseAccentColor,
  formatThaiFullDate,
  getMonthNamesFull,
  getMonthNamesShort,
  getWeekdaysMonFirst,
  isSafeExternalUrl,
  sessionStatusLabel,
  taskTypeLabel,
} from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type {
  CourseListItem,
  DashboardCalendarDay,
  DashboardCalendarSession,
  DashboardCalendarTask,
  TaskOverviewItem,
} from "@/lib/types";

type CalendarFilter = "all" | "class" | "study" | "exam" | "task";
type EventCategory = "class" | "study" | "exam" | "task" | "off";

interface CalendarEventItem {
  key: string;
  kind: "session" | "task";
  category: EventCategory;
  date: string;
  title: string;
  chipLabel: string;
  timeLabel: string;
  timeRange: string;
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

interface PopoverState {
  mode: "event" | "day";
  date: string;
  event?: CalendarEventItem;
  rect: { top: number; left: number; right: number; bottom: number; width: number; height: number };
}

interface StudyMonthCalendarProps {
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
  onRequestOverrideSession?: (session: DashboardCalendarSession, date: string) => void;
  onDeleteSession?: (session: DashboardCalendarSession) => Promise<void> | void;
  onFilterTasksByCourse?: (courseCode: string | null) => void;
  onRefresh?: () => Promise<void>;
  onToast?: (msg: string) => void;
}

const CATEGORY_STYLE: Record<
  EventCategory,
  {
    dot: string;
    bg: string;
    border: string;
    text: string;
  }
> = {
  class: {
    dot: "#0a84ff",
    bg: "var(--accent-soft)",
    border: "rgba(10, 132, 255, 0.24)",
    text: "var(--text-primary)",
  },
  study: {
    dot: "#30d158",
    bg: "var(--success-soft)",
    border: "rgba(48, 209, 88, 0.30)",
    text: "var(--text-primary)",
  },
  exam: {
    dot: "#ff453a",
    bg: "var(--danger-soft)",
    border: "rgba(255, 69, 58, 0.30)",
    text: "var(--text-primary)",
  },
  task: {
    dot: "#f59e0b",
    bg: "var(--warning-soft)",
    border: "rgba(245, 158, 11, 0.28)",
    text: "var(--text-primary)",
  },
  off: {
    dot: "#8e8e93",
    bg: "var(--bg-inset)",
    border: "var(--border-outer)",
    text: "var(--text-secondary)",
  },
};

function buildDayEvents(
  iso: string,
  entry: DashboardCalendarDay | undefined,
  taskMap: Map<string, TaskOverviewItem>,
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
        ? `${s.start_time}–${s.end_time}`
        : s.start_time ?? "TBA";

    // Keep chip text ultra-clean so course code + time never truncate awkwardly;
    // chip color distinguishes Exam (red), Class (blue), Self-Study (green), Off (muted).
    const chipLabel = s.course_code;

    items.push({
      key: `s:${s.id}`,
      kind: "session",
      category,
      date: iso,
      title: s.title,
      chipLabel,
      timeLabel: s.start_time ?? "",
      timeRange,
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

    // Deduplicate overlapping exam session + exam task for the same course on the same day,
    // enriching the exam session with the task's weight & notes instead of showing 2 red chips.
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

    const chipLabel = t.course_code ?? t.title;

    items.push({
      key: `t:${t.id}`,
      kind: "task",
      category,
      date: iso,
      title: t.title,
      chipLabel,
      timeLabel: t.due_time || "",
      timeRange: t.due_time ? `กำหนดส่ง ${t.due_time}` : "ตลอดวัน",
      courseCode: t.course_code,
      statusLabel: done ? "เสร็จแล้ว" : taskTypeLabel(t.type),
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

function matchesFilter(item: CalendarEventItem, filter: CalendarFilter): boolean {
  if (filter === "all") return true;
  if (filter === "class") return item.category === "class" || item.category === "off";
  if (filter === "study") return item.category === "study";
  if (filter === "exam") return item.category === "exam";
  return item.category === "task";
}

function computePopoverCoords(
  rect: PopoverState["rect"],
  popoverWidth: number,
  popoverHeight: number,
): { top: number; left: number; origin: string } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = 16;
  const clampedHeight = Math.min(popoverHeight, Math.max(160, vh - pad * 2));

  if (vw < 640) {
    return {
      left: Math.max(pad, Math.round((vw - popoverWidth) / 2)),
      top: Math.max(
        pad,
        Math.min(
          vh - clampedHeight - pad,
          Math.round((vh - clampedHeight) / 2),
        ),
      ),
      origin: "center center",
    };
  }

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

  // Anchor upward when clicking bottom rows so the full card + buttons stay cleanly in view
  let top: number;
  let originY: string;
  if (rect.top + clampedHeight > vh - pad) {
    top = Math.min(vh - clampedHeight - pad, rect.bottom - clampedHeight + 8);
    originY = "bottom";
  } else {
    top = rect.top - 12;
    originY = "top";
  }
  top = Math.max(pad, Math.min(vh - clampedHeight - pad, top));

  return { top, left, origin: `${originX} ${originY}` };
}

export const StudyMonthCalendar = memo(function StudyMonthCalendar({
  todayIso,
  calYear,
  calMonth,
  selectedDate,
  calendarDays,
  courses,
  allTasks,
  expanded,
  readOnly = false,
  onToggleExpanded,
  onChangeMonth,
  onSelectDate,
  onJumpToToday,
  onOpenAddSessionForDate,
  onRequestOverrideSession,
  onDeleteSession,
  onFilterTasksByCourse,
  onRefresh,
  onToast,
}: StudyMonthCalendarProps) {
  const locale = useLocale();
  const monthsFull = getMonthNamesFull(locale);
  const monthsShort = getMonthNamesShort(locale);
  const weekdaysMonFirst = getWeekdaysMonFirst(locale);
  const [filter, setFilter] = useState<CalendarFilter>("all");
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [measuredPopoverHeight, setMeasuredPopoverHeight] = useState<
    number | null
  >(null);
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);
  const [rowChipCap, setRowChipCap] = useState<number>(2);
  const popoverRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const courseMap = useMemo(() => {
    const map = new Map<string, CourseListItem>();
    for (const c of courses) map.set(c.code, c);
    return map;
  }, [courses]);

  const taskMap = useMemo(() => {
    const map = new Map<string, TaskOverviewItem>();
    for (const t of allTasks) map.set(t.id, t);
    return map;
  }, [allTasks]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(Date.UTC(calYear, calMonth, 1));
    const startOffset = (firstDay.getUTCDay() + 6) % 7; // Mon=0..Sun=6
    const daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
    const prevMonthDays = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

    const cells: Array<{
      iso: string;
      day: number;
      monthIdx: number;
      isOtherMonth: boolean;
      isWeekend: boolean;
    }> = [];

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
        day: d,
        monthIdx: m,
        isOtherMonth,
        isWeekend: col === 5 || col === 6,
      });
    }
    return cells;
  }, [calYear, calMonth]);

  const eventsByIso = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const cell of calendarCells) {
      const built = buildDayEvents(cell.iso, calendarDays[cell.iso], taskMap).filter(
        (ev) => matchesFilter(ev, filter),
      );
      map.set(cell.iso, built);
    }
    return map;
  }, [calendarCells, calendarDays, taskMap, filter]);

  const monthSummary = useMemo(() => {
    let classes = 0;
    let study = 0;
    let exams = 0;
    let tasks = 0;
    for (const cell of calendarCells) {
      if (cell.isOtherMonth) continue;
      const items = buildDayEvents(cell.iso, calendarDays[cell.iso], taskMap);
      for (const item of items) {
        if (item.category === "exam") exams += 1;
        else if (item.category === "class") classes += 1;
        else if (item.category === "study") study += 1;
        else if (item.category === "task" && !item.done) tasks += 1;
      }
    }
    return { classes, study, exams, tasks };
  }, [calendarCells, calendarDays, taskMap]);

  // Dismiss popover on Escape, outside click, resize, or scroll
  useEffect(() => {
    if (!popover) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPopover(null);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (popoverRef.current && target && popoverRef.current.contains(target)) {
        return;
      }
      setPopover(null);
    };
    const onResize = () => setPopover(null);
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onResize);
    };
  }, [popover]);

  // Measure actual rendered popover height synchronously before paint so bottom-row events NEVER clip off-screen
  useLayoutEffect(() => {
    if (!popover) {
      setMeasuredPopoverHeight(null);
      return;
    }
    const el = popoverRef.current;
    if (!el) return;
    const h = Math.ceil(el.getBoundingClientRect().height);
    if (h > 0 && h !== measuredPopoverHeight) {
      setMeasuredPopoverHeight(h);
    }
  }, [popover, measuredPopoverHeight]);

  // Close popover when month changes
  useEffect(() => {
    setPopover(null);
  }, [calYear, calMonth]);

  // Measure actual calendar row height so chips NEVER clip vertically at any viewport size
  const weeksCount = Math.max(4, Math.ceil(calendarCells.length / 7));
  useEffect(() => {
    const el = gridRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const h = el.clientHeight;
      if (h <= 0) return;
      const rowH = h / weeksCount;
      // Exact cell budget: 8px padding + 18px header + 4px gap + N*19px chips + (N-1)*3px gaps
      const next = rowH >= 96 ? 3 : rowH >= 70 ? 2 : 1;
      setRowChipCap((prev) => (prev === next ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [weeksCount, expanded]);

  const handlePrevMonth = () => {
    if (calMonth === 0) onChangeMonth(calYear - 1, 11);
    else onChangeMonth(calYear, calMonth - 1);
  };

  const handleNextMonth = () => {
    if (calMonth === 11) onChangeMonth(calYear + 1, 0);
    else onChangeMonth(calYear, calMonth + 1);
  };

  const openEventPopover = (
    event: CalendarEventItem,
    el: HTMLElement,
    e: React.MouseEvent,
  ) => {
    e.stopPropagation();
    onSelectDate(event.date);
    const r = el.getBoundingClientRect();
    setPopover({
      mode: "event",
      date: event.date,
      event,
      rect: {
        top: r.top,
        left: r.left,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      },
    });
  };

  const openDayOverflowPopover = (
    iso: string,
    el: HTMLElement,
    e: React.MouseEvent,
  ) => {
    e.stopPropagation();
    onSelectDate(iso);
    const r = el.getBoundingClientRect();
    setPopover({
      mode: "day",
      date: iso,
      rect: {
        top: r.top,
        left: r.left,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      },
    });
  };

  const handleToggleTask = async (taskId: string) => {
    if (readOnly || togglingTaskId) return;
    setTogglingTaskId(taskId);
    try {
      const res = await studyApi.toggleTask(taskId);
      onToast?.(
        res.task.status === "done"
          ? "ทำเครื่องหมายงานเสร็จแล้ว"
          : "เปิดงานกลับมาทำใหม่แล้ว",
      );
      setPopover(null);
      await onRefresh?.();
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : "อัปเดตสถานะงานไม่สำเร็จ");
    } finally {
      setTogglingTaskId(null);
    }
  };

  // Mini today badge parts
  const todayParts = todayIso.split("-");
  const todayMonthShort = monthsShort[(Number(todayParts[1]) || 1) - 1] ?? "";
  const todayDayNum = Number(todayParts[2]) || 1;

  // Max chips dynamically measured from row height so no chip is ever sliced in half
  const maxVisibleChips = expanded ? 3 : rowChipCap;

  const selectedDayEvents = useMemo(
    () => buildDayEvents(selectedDate, calendarDays[selectedDate], taskMap),
    [selectedDate, calendarDays, taskMap],
  );

  const popoverEventsForDay = popover
    ? eventsByIso.get(popover.date) ??
      buildDayEvents(popover.date, calendarDays[popover.date], taskMap)
    : [];

  const popoverWidth =
    typeof window !== "undefined" ? Math.min(344, window.innerWidth - 24) : 344;
  const popoverEstHeight =
    measuredPopoverHeight ?? (popover?.mode === "day" ? 360 : 460);
  const popoverPos =
    popover && typeof window !== "undefined"
      ? computePopoverCoords(popover.rect, popoverWidth, popoverEstHeight)
      : null;

  const activeEventCourse = popover?.event?.courseCode
    ? courseMap.get(popover.event.courseCode) ?? null
    : null;

  return (
    <div
      className={`mac-card flex flex-col p-3.5 md:p-4 ${
        expanded
          ? "xl:col-span-12"
          : "xl:col-span-8 xl:h-full xl:min-h-0 xl:p-3.5"
      }`}
    >
      {/* Unified Single-Row Calendar Toolbar on PC (gives extra vertical space to week rows) */}
      <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Mini Calendar Date Tile (click to jump to today) */}
          <button
            type="button"
            onClick={onJumpToToday}
            title={tx(locale, "กลับไปวันนี้", "Jump to today")}
            className="cal-mini-tile flex h-8 w-8 shrink-0 flex-col overflow-hidden rounded-lg text-center transition-transform active:scale-95"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-strong)",
              boxShadow: "var(--shadow-card)",
            }}
          >
            <span
              className="flex h-3 items-center justify-center text-[8px] font-bold tracking-wide text-white"
              style={{
                background: "linear-gradient(180deg, #409cff 0%, #0a84ff 100%)",
              }}
            >
              {todayMonthShort}
            </span>
            <span className="flex flex-1 items-center justify-center text-[12px] leading-none font-bold tabular-nums">
              {todayDayNum}
            </span>
          </button>

          <div>
            <div className="flex items-baseline gap-2">
              <h2 className="text-[15px] leading-tight font-bold tracking-tight md:text-base">
                {monthsFull[calMonth]} {calYear}
              </h2>
              <span
                className="hidden text-[10.5px] sm:inline"
                style={{ color: "var(--text-secondary)" }}
              >
                <span className="tabular-nums">
                  {tx(
                    locale,
                    `${monthSummary.classes} คาบ`,
                    `${monthSummary.classes} classes`,
                  )}
                </span>
                {monthSummary.study > 0 ? (
                  <span
                    className="font-medium tabular-nums"
                    style={{ color: "var(--success)" }}
                  >
                    {" "}· {tx(locale, `${monthSummary.study} อ่านเอง`, `${monthSummary.study} study`)}
                  </span>
                ) : null}
                {monthSummary.exams > 0 ? (
                  <span
                    className="font-semibold tabular-nums"
                    style={{ color: "var(--danger)" }}
                  >
                    {" "}· {tx(locale, `${monthSummary.exams} สอบ`, `${monthSummary.exams} exams`)}
                  </span>
                ) : null}
                {monthSummary.tasks > 0 ? (
                  <span
                    className="font-medium tabular-nums"
                    style={{ color: "var(--warning)" }}
                  >
                    {" "}· {tx(locale, `${monthSummary.tasks} งาน`, `${monthSummary.tasks} tasks`)}
                  </span>
                ) : null}
              </span>
            </div>
          </div>

          {/* Inline Filter Pills on Desktop */}
          <div className="hidden items-center gap-0.5 xl:flex">
            {(
              [
                { id: "all", label: tx(locale, "ทั้งหมด", "All"), dot: null },
                { id: "class", label: tx(locale, "เรียน", "Class"), dot: "#0a84ff" },
                { id: "study", label: tx(locale, "อ่านเอง", "Study"), dot: "#30d158" },
                { id: "exam", label: tx(locale, "สอบ", "Exam"), dot: "#ff453a" },
                { id: "task", label: tx(locale, "ส่งงาน", "Task"), dot: "#f59e0b" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`feed-filter-pill flex items-center gap-1 ${
                  filter === f.id ? "active" : ""
                }`}
              >
                {f.dot ? (
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ background: f.dot }}
                  />
                ) : null}
                <span>{f.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Segmented Month Navigation */}
          <div
            className="inline-flex items-center rounded-full p-0.5"
            style={{
              background: "var(--bg-inset)",
              border: "1px solid var(--border-outer)",
            }}
          >
            <button
              type="button"
              onClick={handlePrevMonth}
              className="flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-card)]"
              aria-label={tx(locale, "เดือนก่อนหน้า", "Previous month")}
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onJumpToToday}
              className="h-6.5 cursor-pointer rounded-full px-2.5 text-[11.5px] font-semibold transition-colors hover:bg-[var(--bg-card)]"
            >
              {tx(locale, "วันนี้", "Today")}
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              className="flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-card)]"
              aria-label={tx(locale, "เดือนถัดไป", "Next month")}
            >
              <HugeiconsIcon icon={ArrowRight01Icon} className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Expand Full-Width Toggle (Desktop >= 1280px) */}
          <button
            type="button"
            onClick={onToggleExpanded}
            className="mac-btn-glass hidden h-7.5 items-center gap-1.5 px-2.5 text-[11.5px] font-medium xl:inline-flex"
            title={
              expanded
                ? tx(locale, "ย่อกลับคู่ตารางสอบ", "Split view with exams")
                : tx(locale, "ขยายปฏิทินเต็มความกว้าง", "Expand calendar full width")
            }
          >
            <svg
              className="h-3 w-3"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {expanded ? (
                <>
                  <path d="M4 14h6v6" />
                  <path d="M20 10h-6V4" />
                  <path d="m14 10 7-7" />
                  <path d="m3 21 7-7" />
                </>
              ) : (
                <>
                  <path d="M15 3h6v6" />
                  <path d="M9 21H3v-6" />
                  <path d="m21 3-7 7" />
                  <path d="m3 21 7-7" />
                </>
              )}
            </svg>
            <span>
              {expanded
                ? tx(locale, "แบ่ง 2 คอลัมน์", "Split View")
                : tx(locale, "ขยายกว้าง", "Expand")}
            </span>
          </button>

          {/* Quick Add Session (tablet/mobile only — PC page header already has เพิ่มคาบ) */}
          {!readOnly && onOpenAddSessionForDate ? (
            <button
              type="button"
              onClick={() => onOpenAddSessionForDate(selectedDate)}
              className="mac-btn-primary hidden h-7.5 items-center gap-1 px-3 text-xs font-semibold sm:inline-flex xl:hidden"
            >
              <HugeiconsIcon icon={PlusSignIcon} className="h-3.5 w-3.5" />
              <span>{tx(locale, "เพิ่มคาบ", "Add Session")}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Filter Pills Bar (Mobile & Tablet only — merged into top toolbar on PC xl:) */}
      <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 xl:hidden">
        <div className="flex items-center gap-1">
          {(
            [
              { id: "all", label: tx(locale, "ทั้งหมด", "All"), dot: null },
              { id: "class", label: tx(locale, "มีเรียน", "Class"), dot: "#0a84ff" },
              { id: "study", label: tx(locale, "อ่านเอง", "Study"), dot: "#30d158" },
              { id: "exam", label: tx(locale, "สอบ", "Exam"), dot: "#ff453a" },
              { id: "task", label: tx(locale, "ส่งงาน", "Task"), dot: "#f59e0b" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`feed-filter-pill flex items-center gap-1.5 ${
                filter === f.id ? "active" : ""
              }`}
            >
              {f.dot ? (
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: f.dot }}
                />
              ) : null}
              <span>{f.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Board-style Hairline Month Grid (fills exact remaining PC viewport height) */}
      <div
        className={`cal-board flex flex-col overflow-hidden rounded-2xl ${
          expanded ? "cal-board--expanded" : "xl:min-h-0 xl:flex-1"
        }`}
      >
        {/* Weekday Header Row */}
        <div
          className="grid shrink-0 grid-cols-7 border-b text-center text-[11px] font-semibold"
          style={{
            borderColor: "var(--border-outer)",
            background: "var(--bg-inset)",
            color: "var(--text-tertiary)",
          }}
        >
          {weekdaysMonFirst.map((label, idx) => (
            <div
              key={label}
              className="py-1"
              style={idx >= 5 ? { opacity: 0.72 } : undefined}
            >
              {label}
            </div>
          ))}
        </div>

        {/* Month Grid Cells */}
        <div
          ref={gridRef}
          className={`cal-board-grid grid grid-cols-7 ${
            expanded ? "" : "xl:min-h-0 xl:flex-1 xl:auto-rows-fr"
          }`}
        >
          {calendarCells.map(({ iso, day, monthIdx, isOtherMonth, isWeekend }) => {
            const events = eventsByIso.get(iso) ?? [];
            const isToday = iso === todayIso;
            const isSelected = iso === selectedDate;

            const visibleEvents = events.slice(0, maxVisibleChips);
            const overflowCount = Math.max(0, events.length - maxVisibleChips);

            return (
              <div
                key={iso}
                role="button"
                tabIndex={0}
                onClick={() => onSelectDate(iso)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectDate(iso);
                  }
                }}
                className={`cal-board-cell group relative flex flex-col overflow-hidden px-1.5 py-1 text-left outline-none ${
                  expanded
                    ? "md:min-h-[116px]"
                    : "md:min-h-[92px] xl:min-h-0"
                } ${isOtherMonth ? "is-outside" : ""} ${
                  isWeekend ? "is-weekend" : ""
                } ${isSelected ? "is-selected" : ""} ${
                  isToday ? "is-today" : ""
                }`}
              >
                {/* Cell Header: Date Number (left) + Overflow "+N" pill & Hover "+" (right) */}
                <div className="flex h-[19px] shrink-0 items-center justify-between gap-1">
                  <span
                    className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] leading-none font-semibold tabular-nums ${
                      isToday ? "cal-today-pill" : ""
                    }`}
                    style={
                      !isToday && isOtherMonth
                        ? { color: "var(--text-tertiary)" }
                        : undefined
                    }
                  >
                    {day === 1 && isOtherMonth
                      ? `${day} ${monthsShort[monthIdx]}`
                      : day}
                  </span>

                  <div className="flex items-center gap-0.5">
                    {overflowCount > 0 ? (
                      <button
                        type="button"
                        onClick={(e) =>
                          openDayOverflowPopover(iso, e.currentTarget, e)
                        }
                        title={`ดูทั้งหมด ${events.length} รายการ`}
                        className="hidden h-[17px] cursor-pointer items-center rounded-full px-1.5 text-[9.5px] leading-none font-bold tabular-nums transition-colors hover:brightness-110 md:inline-flex"
                        style={{
                          background: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        +{overflowCount}
                      </button>
                    ) : null}

                    {!readOnly && onOpenAddSessionForDate ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDate(iso);
                          onOpenAddSessionForDate(iso);
                        }}
                        title={tx(
                          locale,
                          `เพิ่มคาบวันที่ ${day} ${monthsShort[monthIdx]}`,
                          `Add session on ${day} ${monthsShort[monthIdx]}`,
                        )}
                        aria-label={`เพิ่มคาบวันที่ ${iso}`}
                        className="hidden h-4 w-4 cursor-pointer items-center justify-center rounded opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--bg-card-hover)] md:inline-flex"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        <HugeiconsIcon icon={PlusSignIcon} className="h-3 w-3" />
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Desktop & iPad (>= 768px): Exact-Height Un-Clipped Event Chips */}
                <div className="mt-1 hidden min-h-0 min-w-0 flex-1 flex-col gap-[3px] overflow-hidden md:flex">
                  {visibleEvents.map((ev) => {
                    const style = CATEGORY_STYLE[ev.category];
                    const isPopoverTarget =
                      popover?.mode === "event" && popover.event?.key === ev.key;
                    return (
                      <button
                        key={ev.key}
                        type="button"
                        onClick={(e) => openEventPopover(ev, e.currentTarget, e)}
                        title={`${ev.statusLabel}: ${ev.title}${ev.timeLabel ? ` (${ev.timeLabel})` : ""}`}
                        className={`cal-event-chip flex h-[19px] w-full shrink-0 min-w-0 items-center gap-1 rounded-[5px] px-1.5 text-left ${
                          ev.done ? "opacity-55" : ""
                        } ${isPopoverTarget ? "is-active" : ""}`}
                        style={{
                          background: style.bg,
                          border: `1px solid ${style.border}`,
                          color: style.text,
                        }}
                      >
                        <span
                          className="h-2.5 w-[2.5px] shrink-0 rounded-full"
                          style={{ background: style.dot }}
                        />
                        <span
                          className={`min-w-0 flex-1 truncate text-[10px] leading-none font-semibold tabular-nums ${
                            ev.done ? "line-through" : ""
                          }`}
                        >
                          {ev.chipLabel}
                        </span>
                        {ev.timeLabel ? (
                          <span className="hidden shrink-0 font-mono text-[9px] leading-none tabular-nums opacity-75 xl:inline">
                            {ev.timeLabel}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {/* Mobile (< 768px): Clean Compact Color Bars / Dots */}
                <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1 md:hidden">
                  {events.slice(0, 3).map((ev) => (
                    <span
                      key={ev.key}
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        background: CATEGORY_STYLE[ev.category].dot,
                        opacity: ev.done ? 0.4 : 1,
                      }}
                    />
                  ))}
                  {events.length > 3 ? (
                    <span
                      className="text-[9px] leading-none font-bold tabular-nums"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      +{events.length - 3}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* PC Compact 1-Line Selected Day Strip (keeps entire Overview inside 100vh with zero scroll) */}
      {!expanded ? (
        <div
          className="mt-2.5 hidden shrink-0 items-center justify-between gap-2 border-t pt-2.5 xl:flex"
          style={{ borderColor: "var(--border-outer)" }}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
            <span className="shrink-0 text-xs font-semibold whitespace-nowrap">
              {formatThaiFullDate(selectedDate)}
            </span>
            <span
              className="shrink-0 text-[11px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              ·
            </span>
            {selectedDayEvents.length === 0 ? (
              <span
                className="truncate text-xs"
                style={{ color: "var(--text-tertiary)" }}
              >
                ไม่มีคาบเรียนหรืองานในวันนี้
              </span>
            ) : (
              <div className="flex items-center gap-1.5">
                {selectedDayEvents.map((ev) => {
                  const st = CATEGORY_STYLE[ev.category];
                  return (
                    <button
                      key={ev.key}
                      type="button"
                      onClick={(e) => openEventPopover(ev, e.currentTarget, e)}
                      className="cal-event-chip inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap"
                      style={{
                        background: st.bg,
                        border: `1px solid ${st.border}`,
                        color: st.text,
                      }}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: st.dot }}
                      />
                      <span className={ev.done ? "line-through opacity-60" : ""}>
                        {ev.chipLabel}
                      </span>
                      {ev.timeLabel ? (
                        <span className="font-mono text-[10px] opacity-75 tabular-nums">
                          {ev.timeLabel}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {!readOnly && onOpenAddSessionForDate ? (
            <button
              type="button"
              onClick={() => onOpenAddSessionForDate(selectedDate)}
              className="mac-btn-glass flex shrink-0 items-center gap-1 px-2.5 py-1 text-[11px] font-medium"
            >
              <HugeiconsIcon icon={PlusSignIcon} className="h-3 w-3" />
              <span>เพิ่มคาบวันนี้</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Selected Day Agenda Footer (full vertical list on Mobile/iPad < 1280px or when expanded) */}
      <div
        className={`mt-4 border-t pt-4 ${expanded ? "" : "xl:hidden"}`}
        style={{ borderColor: "var(--border-outer)" }}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold">
              {formatThaiFullDate(selectedDate)}
            </div>
            <div
              className="font-mono text-[11px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              {selectedDate} · {selectedDayEvents.length} รายการ
            </div>
          </div>
          {!readOnly && onOpenAddSessionForDate ? (
            <button
              type="button"
              onClick={() => onOpenAddSessionForDate(selectedDate)}
              className="mac-btn-glass flex items-center gap-1 px-3 py-1.5 text-xs font-medium"
            >
              <HugeiconsIcon icon={PlusSignIcon} className="h-3.5 w-3.5" />
              <span>เพิ่มคาบวันนี้</span>
            </button>
          ) : null}
        </div>

        {selectedDayEvents.length === 0 ? (
          <div
            className="rounded-2xl py-4 text-center text-xs"
            style={{
              background: "var(--bg-inset)",
              color: "var(--text-tertiary)",
            }}
          >
            ไม่มีคาบเรียนหรืองานครบกำหนดในวันนี้
          </div>
        ) : (
          <div className="space-y-2">
            {selectedDayEvents.map((ev) => {
              const st = CATEGORY_STYLE[ev.category];
              return (
                <div
                  key={ev.key}
                  className="flex items-start justify-between gap-3 rounded-2xl p-3"
                  style={{
                    background:
                      ev.category === "task" && !ev.done
                        ? "var(--warning-soft)"
                        : ev.category === "exam"
                          ? "var(--danger-soft)"
                          : ev.category === "study"
                            ? "var(--success-soft)"
                            : "var(--bg-inset)",
                    border: `1px solid ${st.border}`,
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ background: st.dot }}
                      />
                      {ev.courseCode ? (
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          style={{
                            background: `${courseAccentColor(ev.courseCode)}22`,
                            color: courseAccentColor(ev.courseCode),
                          }}
                        >
                          {ev.courseCode}
                        </span>
                      ) : null}
                      <span
                        className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                        style={{
                          background: "var(--bg-card)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {ev.statusLabel}
                      </span>
                      <span
                        className="font-mono text-xs tabular-nums"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {ev.timeRange}
                      </span>
                      {ev.room ? (
                        <span
                          className="text-[11px]"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          ห้อง {ev.room}
                        </span>
                      ) : null}
                      {ev.weightPct !== null ? (
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
                          style={{
                            background: "var(--bg-card)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {ev.weightPct}%
                        </span>
                      ) : null}
                    </div>
                    <div
                      className={`mt-1 text-[13px] font-medium ${
                        ev.done ? "line-through opacity-60" : ""
                      }`}
                    >
                      {ev.title}
                    </div>
                    {ev.notes ? (
                      <div
                        className="mt-0.5 text-[11.5px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {ev.notes}
                      </div>
                    ) : null}
                  </div>

                  {!readOnly && ev.kind === "session" && ev.session ? (
                    <div className="flex shrink-0 items-center gap-1">
                      {onRequestOverrideSession ? (
                        <button
                          type="button"
                          onClick={() =>
                            onRequestOverrideSession(ev.session!, selectedDate)
                          }
                          title="เปลี่ยนสถานะคาบ"
                          aria-label={`เปลี่ยนสถานะ ${ev.title}`}
                          className="mac-btn-glass flex h-7 w-7 items-center justify-center"
                        >
                          <HugeiconsIcon
                            icon={SlidersHorizontalIcon}
                            className="h-3.5 w-3.5"
                          />
                        </button>
                      ) : null}
                      {onDeleteSession ? (
                        <button
                          type="button"
                          onClick={() => void onDeleteSession(ev.session!)}
                          title="ลบคาบ"
                          aria-label={`ลบคาบ ${ev.title}`}
                          className="mac-btn-glass flex h-7 w-7 items-center justify-center"
                        >
                          <HugeiconsIcon
                            icon={Delete02Icon}
                            className="h-3.5 w-3.5"
                          />
                        </button>
                      ) : null}
                    </div>
                  ) : !readOnly && ev.kind === "task" && ev.task ? (
                    <button
                      type="button"
                      disabled={togglingTaskId === ev.task.id}
                      onClick={() => void handleToggleTask(ev.task!.id)}
                      className="mac-btn-glass flex h-7 shrink-0 items-center gap-1 px-2.5 text-[11px] font-semibold"
                    >
                      <HugeiconsIcon
                        icon={CheckmarkCircle02Icon}
                        className="h-3.5 w-3.5"
                        style={{
                          color: ev.done
                            ? "var(--success)"
                            : "var(--text-secondary)",
                        }}
                      />
                      <span>{ev.done ? "เสร็จแล้ว" : "ทำเสร็จ"}</span>
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Anchored Event Details / Day Overflow Popover (rendered in Portal so it never clips) */}
      {popover && popoverPos
        ? createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              aria-label={
                popover.mode === "event"
                  ? popover.event?.title ?? "รายละเอียดกิจกรรม"
                  : `รายการวันที่ ${popover.date}`
              }
              className="cal-popover fixed z-[70] max-h-[calc(100dvh-32px)] overflow-y-auto rounded-2xl p-4"
              style={{
                width: `${popoverWidth}px`,
                top: `${popoverPos.top}px`,
                left: `${popoverPos.left}px`,
                transformOrigin: popoverPos.origin,
              }}
            >
              {popover.mode === "day" ? (
                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold">
                        {formatThaiFullDate(popover.date)}
                      </div>
                      <div
                        className="font-mono text-[11px]"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {popoverEventsForDay.length} รายการ
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPopover(null)}
                      className="mac-btn-glass flex h-7 w-7 items-center justify-center"
                      aria-label="ปิด"
                    >
                      <HugeiconsIcon icon={Cancel01Icon} className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="max-h-64 space-y-1.5 overflow-y-auto">
                    {popoverEventsForDay.map((ev) => {
                      const st = CATEGORY_STYLE[ev.category];
                      return (
                        <button
                          key={ev.key}
                          type="button"
                          onClick={() =>
                            setPopover({
                              ...popover,
                              mode: "event",
                              event: ev,
                            })
                          }
                          className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-card-hover)]"
                          style={{
                            background: st.bg,
                            border: `1px solid ${st.border}`,
                          }}
                        >
                          <span
                            className="h-3 w-1 shrink-0 rounded-full"
                            style={{ background: st.dot }}
                          />
                          <div className="min-w-0 flex-1">
                            <div
                              className={`truncate text-xs font-semibold ${
                                ev.done ? "line-through opacity-60" : ""
                              }`}
                            >
                              {ev.chipLabel}
                            </div>
                            <div
                              className="text-[10.5px]"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {ev.statusLabel} · {ev.timeRange}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {!readOnly && onOpenAddSessionForDate ? (
                    <div
                      className="mt-3 flex justify-end border-t pt-2.5"
                      style={{ borderColor: "var(--border-outer)" }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const targetDate = popover.date;
                          setPopover(null);
                          onOpenAddSessionForDate(targetDate);
                        }}
                        className="mac-btn-primary flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
                      >
                        <HugeiconsIcon icon={PlusSignIcon} className="h-3.5 w-3.5" />
                        <span>เพิ่มคาบวันนี้</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : popover.event ? (
                (() => {
                  const ev = popover.event;
                  const st = CATEGORY_STYLE[ev.category];
                  return (
                    <div>
                      {/* Popover Top Meta Row */}
                      <div className="mb-2.5 flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ background: st.dot }}
                          />
                          {ev.courseCode ? (
                            <span
                              className="rounded-full px-2 py-0.5 text-[11px] font-bold"
                              style={{
                                background: `${courseAccentColor(ev.courseCode)}24`,
                                color: courseAccentColor(ev.courseCode),
                              }}
                            >
                              {ev.courseCode}
                            </span>
                          ) : null}
                          <span
                            className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                            style={{ background: st.bg, color: st.dot }}
                          >
                            {ev.statusLabel}
                          </span>
                          {ev.weightPct !== null ? (
                            <span
                              className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums"
                              style={{
                                background: "var(--bg-inset)",
                                color: "var(--text-secondary)",
                              }}
                            >
                              น้ำหนัก {ev.weightPct}%
                            </span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => setPopover(null)}
                          className="mac-btn-glass flex h-6 w-6 shrink-0 items-center justify-center"
                          aria-label="ปิดรายละเอียด"
                        >
                          <HugeiconsIcon icon={Cancel01Icon} className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Event Title & Course Name */}
                      <h3
                        className={`text-[15px] leading-snug font-bold ${
                          ev.done ? "line-through opacity-70" : ""
                        }`}
                      >
                        {ev.title}
                      </h3>
                      {activeEventCourse ? (
                        <div
                          className="mt-0.5 flex items-center gap-1.5 text-xs"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          <HugeiconsIcon
                            icon={BookOpen01Icon}
                            className="h-3.5 w-3.5 shrink-0"
                          />
                          <span className="truncate">{activeEventCourse.name}</span>
                        </div>
                      ) : null}

                      {/* Details List */}
                      <div
                        className="mt-3 space-y-1.5 rounded-xl p-2.5 text-xs"
                        style={{
                          background: "var(--bg-inset)",
                          border: "1px solid var(--border-outer)",
                        }}
                      >
                        <div className="flex items-center gap-2">
                          <HugeiconsIcon
                            icon={Calendar03Icon}
                            className="h-3.5 w-3.5 shrink-0"
                            style={{ color: "var(--text-tertiary)" }}
                          />
                          <span className="font-medium">
                            {formatThaiFullDate(ev.date)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <HugeiconsIcon
                            icon={Clock01Icon}
                            className="h-3.5 w-3.5 shrink-0"
                            style={{ color: "var(--text-tertiary)" }}
                          />
                          <span className="font-mono tabular-nums">
                            {ev.timeRange}
                          </span>
                        </div>
                        {ev.room || activeEventCourse?.room ? (
                          <div className="flex items-center gap-2">
                            <HugeiconsIcon
                              icon={Location01Icon}
                              className="h-3.5 w-3.5 shrink-0"
                              style={{ color: "var(--text-tertiary)" }}
                            />
                            <span>
                              ห้อง {ev.room ?? activeEventCourse?.room}
                              {activeEventCourse?.instructor
                                ? ` · ${activeEventCourse.instructor}`
                                : ""}
                            </span>
                          </div>
                        ) : null}
                      </div>

                      {ev.notes ? (
                        <div
                          className="mt-2.5 rounded-xl px-3 py-2 text-xs leading-relaxed"
                          style={{
                            background: "var(--bg-card)",
                            border: "1px solid var(--border-subtle)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {ev.notes}
                        </div>
                      ) : null}

                      {/* Course Resource Attachment Cards */}
                      {activeEventCourse &&
                      (isSafeExternalUrl(activeEventCourse.lms_url) ||
                        isSafeExternalUrl(activeEventCourse.drive_url)) ? (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {isSafeExternalUrl(activeEventCourse.lms_url) ? (
                            <AttachmentCard
                              title={`${activeEventCourse.code}-lms`}
                              subtitle="CMU LMS"
                              href={activeEventCourse.lms_url}
                              kind="lms"
                              size="sm"
                              className="w-[146px]"
                            />
                          ) : null}
                          {isSafeExternalUrl(activeEventCourse.drive_url) ? (
                            <AttachmentCard
                              title={`${activeEventCourse.code}-drive`}
                              subtitle="Google Drive"
                              href={activeEventCourse.drive_url}
                              kind="drive"
                              size="sm"
                              className="w-[146px]"
                            />
                          ) : null}
                        </div>
                      ) : null}

                      {/* Action Footer (hidden in readOnly shared workspace unless filter link exists) */}
                      {!readOnly || (ev.kind === "task" && onFilterTasksByCourse) ? (
                        <div
                          className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                          style={{ borderColor: "var(--border-outer)" }}
                        >
                          {!readOnly && ev.kind === "session" && ev.session ? (
                            <>
                              {onRequestOverrideSession ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const sess = ev.session!;
                                    const d = ev.date;
                                    setPopover(null);
                                    onRequestOverrideSession(sess, d);
                                  }}
                                  className="mac-btn-primary flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold"
                                >
                                  <HugeiconsIcon
                                    icon={SlidersHorizontalIcon}
                                    className="h-3.5 w-3.5"
                                  />
                                  <span>เปลี่ยนสถานะ</span>
                                </button>
                              ) : null}
                              {onDeleteSession ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const sess = ev.session!;
                                    setPopover(null);
                                    void onDeleteSession(sess);
                                  }}
                                  className="mac-btn-glass flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
                                  style={{ color: "var(--danger)" }}
                                >
                                  <HugeiconsIcon
                                    icon={Delete02Icon}
                                    className="h-3.5 w-3.5"
                                  />
                                  <span>ลบคาบ</span>
                                </button>
                              ) : null}
                            </>
                          ) : ev.kind === "task" && ev.task ? (
                            <>
                              {!readOnly ? (
                                <button
                                  type="button"
                                  disabled={togglingTaskId === ev.task.id}
                                  onClick={() => void handleToggleTask(ev.task!.id)}
                                  className="mac-btn-primary flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold"
                                >
                                  <HugeiconsIcon
                                    icon={CheckmarkCircle02Icon}
                                    className="h-3.5 w-3.5"
                                  />
                                  <span>
                                    {ev.done ? "เปิดทำใหม่" : "ทำเสร็จแล้ว"}
                                  </span>
                                </button>
                              ) : null}
                              {onFilterTasksByCourse ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const code = ev.courseCode;
                                    setPopover(null);
                                    onFilterTasksByCourse(code);
                                  }}
                                  className="mac-btn-glass px-3 py-1.5 text-xs font-semibold"
                                >
                                  {tx(locale, "ดูในหน้างาน", "View in Tasks")}
                                </button>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })()
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
});
