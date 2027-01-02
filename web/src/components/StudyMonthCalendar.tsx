import {
  RiAddLine,
  RiCheckboxCircleLine,
  RiDeleteBinLine,
  RiEqualizerLine,
} from "@remixicon/react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  buildCalendarCells,
  buildDayEvents,
  CalendarEventPopover,
  CalendarHeader,
  CalendarMonthGrid,
  matchesFilter,
  type CalendarEventItem,
  type CalendarFilter,
  type PopoverState,
  type StudyMonthCalendarProps,
} from "@/components/calendar";
import { studyApi } from "@/lib/api";
import { courseAccentColor, formatThaiFullDate } from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type { CourseListItem, TaskOverviewItem } from "@/lib/types";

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
  const [filter, setFilter] = useState<CalendarFilter>("all");
  const [courseFilter, setCourseFilter] = useState<string | null>(null);
  const [highlightedDate, setHighlightedDate] = useState<string | null>(null);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [measuredPopoverHeight, setMeasuredPopoverHeight] = useState<
    number | null
  >(null);
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);
  const [rowChipCap, setRowChipCap] = useState<number>(2);

  const popoverRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const highlightTimerRef = useRef<number | null>(null);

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

  const calendarCells = useMemo(
    () => buildCalendarCells(calYear, calMonth, false),
    [calYear, calMonth],
  );

  const preferTitleLabel = courses.length <= 1 || courseFilter !== null;

  const eventsByIso = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const cell of calendarCells) {
      const built = buildDayEvents(
        cell.iso,
        calendarDays[cell.iso],
        taskMap,
        locale,
        preferTitleLabel,
      ).filter((ev) => matchesFilter(ev, filter, courseFilter));
      map.set(cell.iso, built);
    }
    return map;
  }, [
    calendarCells,
    calendarDays,
    taskMap,
    locale,
    preferTitleLabel,
    filter,
    courseFilter,
  ]);

  const monthSummary = useMemo(() => {
    let classes = 0;
    let study = 0;
    let exams = 0;
    let tasks = 0;
    for (const cell of calendarCells) {
      if (cell.isOtherMonth) continue;
      const items = buildDayEvents(
        cell.iso,
        calendarDays[cell.iso],
        taskMap,
        locale,
      );
      for (const item of items) {
        if (item.category === "exam") exams += 1;
        else if (item.category === "class") classes += 1;
        else if (item.category === "study") study += 1;
        else if (item.category === "task" && !item.done) tasks += 1;
      }
    }
    return { classes, study, exams, tasks };
  }, [calendarCells, calendarDays, taskMap, locale]);

  // Trigger transient BoardUI ring highlight on jump-to-date
  const triggerHighlight = useCallback((iso: string) => {
    setHighlightedDate(iso);
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedDate(null);
      highlightTimerRef.current = null;
    }, 1500);
  }, []);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  // Dismiss popover on Escape, outside click, or resize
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

  // Measure rendered popover height before paint so bottom-row popovers never clip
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

  // Measure actual calendar row height so BoardUI chips never clip vertically
  const weeksCount = Math.max(4, Math.ceil(calendarCells.length / 7));
  useEffect(() => {
    const el = gridRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const h = el.clientHeight;
      if (h <= 0) return;
      const rowH = h / weeksCount;
      // Exact cell budget: top day row (~26px) + N*(20px chip + 4px gap) + bottom padding
      const next = rowH >= 126 ? 4 : rowH >= 96 ? 3 : rowH >= 72 ? 2 : 1;
      setRowChipCap((prev) => (prev === next ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [weeksCount, expanded]);

  const handlePrevMonth = useCallback(() => {
    if (calMonth === 0) onChangeMonth(calYear - 1, 11);
    else onChangeMonth(calYear, calMonth - 1);
  }, [calYear, calMonth, onChangeMonth]);

  const handleNextMonth = useCallback(() => {
    if (calMonth === 11) onChangeMonth(calYear + 1, 0);
    else onChangeMonth(calYear, calMonth + 1);
  }, [calYear, calMonth, onChangeMonth]);

  const handleSelectDateJump = useCallback(
    (iso: string) => {
      const parts = iso.split("-").map((n) => Number.parseInt(n, 10));
      if (parts[0] && parts[1]) {
        const targetYear = parts[0];
        const targetMonth = parts[1] - 1;
        if (targetYear !== calYear || targetMonth !== calMonth) {
          onChangeMonth(targetYear, targetMonth);
        }
      }
      onSelectDate(iso);
      triggerHighlight(iso);
    },
    [calYear, calMonth, onChangeMonth, onSelectDate, triggerHighlight],
  );

  const handleJumpTodayWithRing = useCallback(() => {
    onJumpToToday();
    triggerHighlight(todayIso);
  }, [onJumpToToday, todayIso, triggerHighlight]);

  const openEventPopover = useCallback(
    (event: CalendarEventItem, el: HTMLElement, e: React.MouseEvent) => {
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
    },
    [onSelectDate],
  );

  const openDayOverflowPopover = useCallback(
    (iso: string, el: HTMLElement, e: React.MouseEvent) => {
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
    },
    [onSelectDate],
  );

  const handleToggleTask = useCallback(
    async (taskId: string) => {
      if (readOnly || togglingTaskId) return;
      setTogglingTaskId(taskId);
      try {
        const res = await studyApi.toggleTask(taskId);
        onToast?.(
          res.task.status === "done"
            ? tx(locale, "ทำเครื่องหมายงานเสร็จแล้ว", "Task marked as done")
            : tx(locale, "เปิดงานกลับมาทำใหม่แล้ว", "Task reopened"),
        );
        setPopover(null);
        await onRefresh?.();
      } catch (err) {
        onToast?.(
          err instanceof Error
            ? err.message
            : tx(locale, "อัปเดตสถานะงานไม่สำเร็จ", "Failed to update task"),
        );
      } finally {
        setTogglingTaskId(null);
      }
    },
    [readOnly, togglingTaskId, locale, onToast, onRefresh],
  );

  const maxVisibleChips = expanded ? 4 : rowChipCap;

  const selectedDayEvents = useMemo(
    () =>
      buildDayEvents(
        selectedDate,
        calendarDays[selectedDate],
        taskMap,
        locale,
        preferTitleLabel,
      ).filter((ev) => matchesFilter(ev, filter, courseFilter)),
    [
      selectedDate,
      calendarDays,
      taskMap,
      locale,
      preferTitleLabel,
      filter,
      courseFilter,
    ],
  );

  const popoverEventsForDay = popover
    ? eventsByIso.get(popover.date) ??
      buildDayEvents(popover.date, calendarDays[popover.date], taskMap, locale)
    : [];

  const activeEventCourse = popover?.event?.courseCode
    ? courseMap.get(popover.event.courseCode) ?? null
    : null;

  return (
    <div
      className={`mac-card flex flex-col p-3 md:p-4 ${
        expanded
          ? "xl:col-span-12"
          : "xl:col-span-8 xl:h-full xl:min-h-0 xl:p-3.5"
      }`}
    >
      {/* BoardUI CalendarHeader (Month Title · Inbox Feeds · Expandable Month Switcher · + New Event) */}
      <CalendarHeader
        todayIso={todayIso}
        calYear={calYear}
        calMonth={calMonth}
        selectedDate={selectedDate}
        filter={filter}
        courseFilter={courseFilter}
        courses={courses}
        calendarDays={calendarDays}
        monthSummary={monthSummary}
        expanded={expanded}
        readOnly={readOnly}
        onChangeFilter={setFilter}
        onChangeCourseFilter={setCourseFilter}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
        onSelectDateJump={handleSelectDateJump}
        onJumpToToday={handleJumpTodayWithRing}
        onToggleExpanded={onToggleExpanded}
        onOpenAddSessionForDate={onOpenAddSessionForDate}
      />

      {/* BoardUI Recessed Rounded-Card Month Grid */}
      <CalendarMonthGrid
        cells={calendarCells}
        eventsByIso={eventsByIso}
        todayIso={todayIso}
        selectedDate={selectedDate}
        highlightedDate={highlightedDate}
        maxVisibleChips={maxVisibleChips}
        expanded={expanded}
        readOnly={readOnly}
        popover={popover}
        gridRef={gridRef}
        onSelectDate={onSelectDate}
        onOpenEventPopover={openEventPopover}
        onOpenDayOverflowPopover={openDayOverflowPopover}
        onOpenAddSessionForDate={onOpenAddSessionForDate}
      />

      {/* PC Compact 1-Line Selected Day Strip (fits Overview cleanly in 100vh) */}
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
                {tx(
                  locale,
                  "ไม่มีคาบเรียนหรืองานในวันนี้",
                  "No classes or tasks on this day",
                )}
              </span>
            ) : (
              <div className="flex items-center gap-1.5">
                {selectedDayEvents.map((ev) => (
                  <button
                    key={ev.key}
                    type="button"
                    onClick={(e) => openEventPopover(ev, e.currentTarget, e)}
                    className={`bui-cal-chip bui-cal-chip--${ev.tone} inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                      ev.done ? "is-done" : ""
                    }`}
                  >
                    <span
                      className={`bui-cal-chip-title ${
                        ev.done ? "line-through" : ""
                      }`}
                    >
                      {ev.chipLabel}
                    </span>
                    {ev.timeLabel ? (
                      <span className="bui-cal-chip-time text-[10.5px] tabular-nums">
                        {ev.timeLabel}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            )}
          </div>
          {!readOnly && onOpenAddSessionForDate ? (
            <button
              type="button"
              onClick={() => onOpenAddSessionForDate(selectedDate)}
              className="bui-cal-mini-action inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[11.5px] font-medium"
            >
              <RiAddLine className="h-3.5 w-3.5" />
              <span>{tx(locale, "เพิ่มคาบวันนี้", "Add event")}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Selected Day Agenda Footer (Mobile / iPad < 1280px or when Expanded) */}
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
              {selectedDate} ·{" "}
              {tx(
                locale,
                `${selectedDayEvents.length} รายการ`,
                `${selectedDayEvents.length} items`,
              )}
            </div>
          </div>
          {!readOnly && onOpenAddSessionForDate ? (
            <button
              type="button"
              onClick={() => onOpenAddSessionForDate(selectedDate)}
              className="bui-cal-mini-action inline-flex h-8 cursor-pointer items-center gap-1 rounded-[10px] px-3 text-xs font-medium"
            >
              <RiAddLine className="h-3.5 w-3.5" />
              <span>{tx(locale, "เพิ่มคาบวันนี้", "Add event")}</span>
            </button>
          ) : null}
        </div>

        {selectedDayEvents.length === 0 ? (
          <div className="bui-cal-subcard rounded-2xl py-4 text-center text-xs bui-cal-muted">
            {tx(
              locale,
              "ไม่มีคาบเรียนหรืองานครบกำหนดในวันนี้",
              "No classes or tasks scheduled for this day",
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {selectedDayEvents.map((ev) => (
              <div
                key={ev.key}
                role="button"
                tabIndex={0}
                onClick={(e) => openEventPopover(ev, e.currentTarget, e)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openEventPopover(
                      ev,
                      e.currentTarget,
                      e as unknown as React.MouseEvent,
                    );
                  }
                }}
                className="bui-cal-subcard flex cursor-pointer items-start justify-between gap-3 rounded-2xl p-3 transition-opacity hover:opacity-95"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ev.courseCode ? (
                      <span
                        className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          background: `${courseAccentColor(ev.courseCode)}22`,
                          color: courseAccentColor(ev.courseCode),
                        }}
                      >
                        {ev.courseCode}
                      </span>
                    ) : null}
                    <span
                      className={`bui-cal-chip bui-cal-chip--${ev.tone} rounded-md px-2 py-0.5 text-[10.5px] font-medium`}
                    >
                      <span className="bui-cal-chip-title">{ev.statusLabel}</span>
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
                        {tx(locale, `ห้อง ${ev.room}`, `Room ${ev.room}`)}
                      </span>
                    ) : null}
                    {ev.weightPct !== null ? (
                      <span className="bui-cal-pill rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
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
                  <div
                    className="flex shrink-0 items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {onRequestOverrideSession ? (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestOverrideSession(ev.session!, selectedDate)
                        }
                        title={tx(locale, "เปลี่ยนสถานะคาบ", "Override session")}
                        aria-label={`เปลี่ยนสถานะ ${ev.title}`}
                        className="bui-cal-mini-action flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                      >
                        <RiEqualizerLine className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                    {onDeleteSession ? (
                      <button
                        type="button"
                        onClick={() => void onDeleteSession(ev.session!)}
                        title={tx(locale, "ลบคาบ", "Delete session")}
                        aria-label={`ลบคาบ ${ev.title}`}
                        className="bui-cal-mini-action flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-rose-500"
                      >
                        <RiDeleteBinLine className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                ) : !readOnly && ev.kind === "task" && ev.task ? (
                  <button
                    type="button"
                    disabled={togglingTaskId === ev.task.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleTask(ev.task!.id);
                    }}
                    className="bui-cal-mini-action inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold"
                  >
                    <RiCheckboxCircleLine
                      className="h-3.5 w-3.5"
                      style={{
                        color: ev.done
                          ? "var(--success)"
                          : "var(--text-secondary)",
                      }}
                    />
                    <span>
                      {ev.done
                        ? tx(locale, "เสร็จแล้ว", "Done")
                        : tx(locale, "ทำเสร็จ", "Mark done")}
                    </span>
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* BoardUI Anchored Event Details / Day Overflow Popover */}
      <CalendarEventPopover
        popover={popover}
        popoverRef={popoverRef}
        measuredPopoverHeight={measuredPopoverHeight}
        popoverEventsForDay={popoverEventsForDay}
        activeEventCourse={activeEventCourse}
        togglingTaskId={togglingTaskId}
        readOnly={readOnly}
        onClose={() => setPopover(null)}
        onSelectDayEvent={(ev) =>
          setPopover((prev) =>
            prev ? { ...prev, mode: "event", event: ev } : null,
          )
        }
        onOpenAddSessionForDate={onOpenAddSessionForDate}
        onRequestOverrideSession={onRequestOverrideSession}
        onDeleteSession={onDeleteSession}
        onToggleTask={handleToggleTask}
        onFilterTasksByCourse={onFilterTasksByCourse}
      />
    </div>
  );
});
