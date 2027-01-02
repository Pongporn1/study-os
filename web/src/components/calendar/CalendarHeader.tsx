import {
  RiAddLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiBookOpenLine,
  RiCalendarCheckLine,
  RiCalendarEventLine,
  RiCheckLine,
  RiCloseLine,
  RiCollapseDiagonalLine,
  RiExpandDiagonalLine,
  RiGraduationCapLine,
  RiInbox2Line,
  RiLayoutGridLine,
  RiSparklingLine,
  RiTaskLine,
} from "@remixicon/react";
import { memo, useEffect, useMemo, useRef, useState } from "react";

import {
  getMonthNamesFull,
  getWeekdaysMonFirst,
} from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type { CourseListItem, DashboardCalendarDay } from "@/lib/types";

import {
  buildCalendarCells,
  type CalendarFilter,
} from "./calendar-types";

interface CalendarHeaderProps {
  todayIso: string;
  calYear: number;
  calMonth: number;
  selectedDate: string;
  filter: CalendarFilter;
  courseFilter: string | null;
  courses: CourseListItem[];
  calendarDays: Record<string, DashboardCalendarDay>;
  monthSummary: {
    classes: number;
    study: number;
    exams: number;
    tasks: number;
  };
  expanded: boolean;
  readOnly: boolean;
  onChangeFilter: (next: CalendarFilter) => void;
  onChangeCourseFilter: (courseCode: string | null) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSelectDateJump: (iso: string) => void;
  onJumpToToday: () => void;
  onToggleExpanded: () => void;
  onOpenAddSessionForDate?: (iso: string) => void;
}

const COURSE_BADGE_TONES = [
  "bui-feed-icon--blue",
  "bui-feed-icon--purple",
  "bui-feed-icon--lime",
  "bui-feed-icon--pink",
  "bui-feed-icon--teal",
  "bui-feed-icon--red",
] as const;

export const CalendarHeader = memo(function CalendarHeader({
  todayIso,
  calYear,
  calMonth,
  selectedDate,
  filter,
  courseFilter,
  courses,
  calendarDays,
  monthSummary,
  expanded,
  readOnly,
  onChangeFilter,
  onChangeCourseFilter,
  onPrevMonth,
  onNextMonth,
  onSelectDateJump,
  onJumpToToday,
  onToggleExpanded,
  onOpenAddSessionForDate,
}: CalendarHeaderProps) {
  const locale = useLocale();
  const monthsFull = getMonthNamesFull(locale);
  const weekdaysMonFirst = getWeekdaysMonFirst(locale);

  const [inboxOpen, setInboxOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(calYear);
  const [pickerMonth, setPickerMonth] = useState(calMonth);

  const inboxRef = useRef<HTMLDivElement>(null);
  const switcherRef = useRef<HTMLDivElement>(null);

  // Keep mini-calendar synced whenever main calendar changes or re-opens
  useEffect(() => {
    setPickerYear(calYear);
    setPickerMonth(calMonth);
  }, [calYear, calMonth, switcherOpen]);

  // Dismiss dropdowns on outside click or Escape
  useEffect(() => {
    if (!inboxOpen && !switcherOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setInboxOpen(false);
        setSwitcherOpen(false);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (inboxOpen && inboxRef.current && target && !inboxRef.current.contains(target)) {
        setInboxOpen(false);
      }
      if (
        switcherOpen &&
        switcherRef.current &&
        target &&
        !switcherRef.current.contains(target)
      ) {
        setSwitcherOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [inboxOpen, switcherOpen]);

  const pickerCells = useMemo(
    () => buildCalendarCells(pickerYear, pickerMonth, false),
    [pickerYear, pickerMonth],
  );

  const monthLabel = `${monthsFull[calMonth]} ${calYear}`;
  const pickerMonthLabel = `${monthsFull[pickerMonth]} ${pickerYear}`;
  const hasActiveFilter = filter !== "all" || courseFilter !== null;

  const activeFilterLabel = useMemo(() => {
    const parts: string[] = [];
    if (filter === "class") parts.push(tx(locale, "คาบเรียน", "Classes"));
    else if (filter === "study") parts.push(tx(locale, "อ่านเอง", "Self-Study"));
    else if (filter === "exam") parts.push(tx(locale, "สอบ", "Exams"));
    else if (filter === "task") parts.push(tx(locale, "งาน/ควิซ", "Tasks"));
    if (courseFilter) parts.push(courseFilter);
    return parts.join(" · ");
  }, [filter, courseFilter, locale]);

  const handlePickerPrev = () => {
    if (pickerMonth === 0) {
      setPickerYear((y) => y - 1);
      setPickerMonth(11);
    } else {
      setPickerMonth((m) => m - 1);
    }
  };

  const handlePickerNext = () => {
    if (pickerMonth === 11) {
      setPickerYear((y) => y + 1);
      setPickerMonth(0);
    } else {
      setPickerMonth((m) => m + 1);
    }
  };

  const feedTypeOptions: Array<{
    id: CalendarFilter;
    label: string;
    count: number;
    toneClass: string;
    icon: typeof RiLayoutGridLine;
  }> = [
    {
      id: "all",
      label: tx(locale, "กิจกรรมทั้งหมด", "All events"),
      count:
        monthSummary.classes +
        monthSummary.study +
        monthSummary.exams +
        monthSummary.tasks,
      toneClass: "bui-feed-icon--blue",
      icon: RiLayoutGridLine,
    },
    {
      id: "class",
      label: tx(locale, "ตารางเรียน", "Class sessions"),
      count: monthSummary.classes,
      toneClass: "bui-feed-icon--blue",
      icon: RiGraduationCapLine,
    },
    {
      id: "study",
      label: tx(locale, "แผนอ่านหนังสือ", "Self-study plan"),
      count: monthSummary.study,
      toneClass: "bui-feed-icon--lime",
      icon: RiSparklingLine,
    },
    {
      id: "exam",
      label: tx(locale, "ตารางสอบ", "Exams"),
      count: monthSummary.exams,
      toneClass: "bui-feed-icon--pink",
      icon: RiCalendarEventLine,
    },
    {
      id: "task",
      label: tx(locale, "งานและควิซ", "Tasks & deadlines"),
      count: monthSummary.tasks,
      toneClass: "bui-feed-icon--purple",
      icon: RiTaskLine,
    },
  ];

  return (
    <div className="mb-2.5 flex shrink-0 flex-wrap items-center justify-between gap-2">
      {/* Left: BoardUI Month Heading + Active Filter Chip */}
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="truncate px-0.5 text-[18px] leading-[24px] font-semibold tracking-[-0.015em] sm:text-[20px] sm:leading-[26px]">
          {monthLabel}
        </h2>
        {hasActiveFilter ? (
          <button
            type="button"
            onClick={() => {
              onChangeFilter("all");
              onChangeCourseFilter(null);
            }}
            className="bui-cal-filter-tag inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80"
            title={tx(locale, "ล้างตัวกรอง", "Clear filter")}
          >
            <span className="truncate max-w-[130px]">{activeFilterLabel}</span>
            <RiCloseLine className="h-3 w-3 shrink-0" />
          </button>
        ) : null}
      </div>

      {/* Right: BoardUI Controls Cluster (Inbox Feeds · Expandable Month Switcher · Expand · + New event) */}
      <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
        {/* 1. Inbox / Calendar Feeds Dropdown */}
        <div ref={inboxRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setInboxOpen((v) => !v);
              setSwitcherOpen(false);
            }}
            aria-label={tx(locale, "กรองฟีดปฏิทิน", "Calendar feeds & filters")}
            aria-expanded={inboxOpen}
            title={tx(locale, "กรองฟีดปฏิทินและรายวิชา", "Calendar feeds & filters")}
            className={`bui-cal-icon-btn relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] ${
              inboxOpen ? "is-open" : ""
            }`}
          >
            <RiInbox2Line className="h-[18px] w-[18px]" />
            {hasActiveFilter ? (
              <span
                className="bui-cal-badge-dot absolute top-1.5 right-1.5 h-2 w-2 rounded-full"
                aria-hidden="true"
              />
            ) : null}
          </button>

          {inboxOpen ? (
            <div
              role="menu"
              className="bui-cal-dropdown absolute right-0 z-40 mt-2 w-[268px] max-w-[calc(100vw-24px)] rounded-2xl p-2.5 sm:left-auto sm:right-0"
            >
              <div className="flex flex-col gap-3">
                {/* Group 1: StudyOS Event Feeds */}
                <div>
                  <div className="bui-cal-dropdown-heading px-2 pb-1 text-[12px] font-medium">
                    {tx(locale, "ฟีดกิจกรรม", "Event feeds")}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {feedTypeOptions.map((opt) => {
                      const Icon = opt.icon;
                      const isActive = filter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            onChangeFilter(opt.id);
                            setInboxOpen(false);
                          }}
                          className={`bui-cal-dropdown-row flex w-full cursor-pointer items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-[13px] font-medium ${
                            isActive ? "is-active" : ""
                          }`}
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${opt.toneClass}`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span className="min-w-0 flex-1 truncate">
                            {opt.label}
                          </span>
                          <span className="text-[11px] tabular-nums opacity-55">
                            {opt.count}
                          </span>
                          {isActive ? (
                            <RiCheckLine className="h-3.5 w-3.5 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Full-bleed BoardUI Divider */}
                {courses.length > 0 ? (
                  <>
                    <div className="bui-cal-dropdown-divider -mx-2.5 h-px" />
                    <div>
                      <div className="bui-cal-dropdown-heading px-2 pb-1 text-[12px] font-medium">
                        {tx(locale, "ปฏิทินรายวิชา", "Course calendars")}
                      </div>
                      <div className="flex max-h-40 flex-col gap-0.5 overflow-y-auto">
                        {courses.map((course, idx) => {
                          const isActive = courseFilter === course.code;
                          const toneClass =
                            COURSE_BADGE_TONES[idx % COURSE_BADGE_TONES.length];
                          return (
                            <button
                              key={course.code}
                              type="button"
                              onClick={() => {
                                onChangeCourseFilter(
                                  isActive ? null : course.code,
                                );
                                setInboxOpen(false);
                              }}
                              className={`bui-cal-dropdown-row flex w-full cursor-pointer items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-[13px] font-medium ${
                                isActive ? "is-active" : ""
                              }`}
                            >
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${toneClass}`}
                              >
                                <RiBookOpenLine className="h-3 w-3" />
                              </span>
                              <span className="min-w-0 flex-1 truncate">
                                <span className="font-semibold">
                                  {course.code}
                                </span>{" "}
                                <span className="opacity-70">{course.name}</span>
                              </span>
                              {isActive ? (
                                <RiCheckLine className="h-3.5 w-3.5 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                ) : null}

                {/* Footer Action: Jump to Today / Reset */}
                <button
                  type="button"
                  onClick={() => {
                    onChangeFilter("all");
                    onChangeCourseFilter(null);
                    onJumpToToday();
                    setInboxOpen(false);
                  }}
                  className="bui-cal-dropdown-footer flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[12.5px] font-medium"
                >
                  <RiCalendarCheckLine className="h-3.5 w-3.5" />
                  <span>
                    {hasActiveFilter
                      ? tx(locale, "รีเซ็ตและไปวันนี้", "Reset & jump to today")
                      : tx(locale, "ไปที่วันนี้", "Jump to today")}
                  </span>
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* 2. BoardUI Expandable Month Switcher Pill (click center to drop down mini-calendar) */}
        <div
          ref={switcherRef}
          className="relative h-9 w-[178px] sm:w-[228px] xl:w-[244px]"
        >
          <div
            className={`bui-cal-switcher absolute top-0 right-0 z-30 flex flex-col overflow-hidden rounded-[10px] ${
              switcherOpen
                ? "is-open w-[284px] max-w-[calc(100vw-24px)] rounded-[14px] sm:w-[300px]"
                : "w-full"
            }`}
          >
            {/* Pill Top Row */}
            <div className="flex h-9 items-center justify-between gap-1 px-2">
              <button
                type="button"
                onClick={switcherOpen ? handlePickerPrev : onPrevMonth}
                className="bui-cal-switcher-arrow flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md"
                aria-label={tx(locale, "เดือนก่อนหน้า", "Previous month")}
              >
                <RiArrowLeftSLine className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setSwitcherOpen((v) => !v);
                  setInboxOpen(false);
                }}
                aria-expanded={switcherOpen}
                title={tx(
                  locale,
                  "คลิกเพื่อเปิดปฏิทินย่อเลือกวัน",
                  "Click to jump to a date",
                )}
                className="min-w-0 flex-1 cursor-pointer truncate rounded-md px-1 py-1 text-center text-[13px] leading-5 font-medium transition-opacity hover:opacity-80"
              >
                {switcherOpen ? pickerMonthLabel : monthLabel}
              </button>

              <button
                type="button"
                onClick={switcherOpen ? handlePickerNext : onNextMonth}
                className="bui-cal-switcher-arrow flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md"
                aria-label={tx(locale, "เดือนถัดไป", "Next month")}
              >
                <RiArrowRightSLine className="h-4 w-4" />
              </button>
            </div>

            {/* Expanded Mini-Calendar Jump Picker */}
            {switcherOpen ? (
              <div className="px-3 pt-1 pb-3">
                <div className="mb-1.5 grid grid-cols-7 text-center">
                  {weekdaysMonFirst.map((wd) => (
                    <span
                      key={wd}
                      className="bui-cal-weekday-mini flex h-6 items-center justify-center text-[11px] font-medium"
                    >
                      {wd}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-y-1 text-center">
                  {pickerCells.map((cell) => {
                    const isToday = cell.iso === todayIso;
                    const isSelected = cell.iso === selectedDate;
                    const dayEntry = calendarDays[cell.iso];
                    const hasItems =
                      Boolean(dayEntry?.sessions.length) ||
                      Boolean(dayEntry?.tasks.length);
                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() => {
                          setSwitcherOpen(false);
                          onSelectDateJump(cell.iso);
                        }}
                        className={`bui-cal-mini-day relative mx-auto flex h-8 w-8 cursor-pointer flex-col items-center justify-center rounded-lg text-[12.5px] font-medium tabular-nums ${
                          cell.isOtherMonth ? "is-outside" : ""
                        } ${isSelected ? "is-selected" : ""} ${
                          isToday ? "is-today" : ""
                        }`}
                      >
                        <span>{cell.day}</span>
                        {hasItems && !isToday ? (
                          <span className="bui-cal-mini-dot absolute bottom-1 h-1 w-1 rounded-full" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2.5 flex items-center justify-between border-t pt-2" style={{ borderColor: "var(--bui-cal-border)" }}>
                  <span className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                    {tx(locale, "เลือกวันเพื่อกระโดดไปยังวันที่ต้องการ", "Pick a date to jump")}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onJumpToToday();
                    }}
                    className="cursor-pointer rounded-md px-2 py-0.5 text-[11.5px] font-semibold text-[#2563eb] transition-colors hover:bg-blue-500/10 dark:text-[#60a5fa]"
                  >
                    {tx(locale, "วันนี้", "Today")}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* 3. Expand Full-Width Toggle (Desktop xl:) */}
        <button
          type="button"
          onClick={onToggleExpanded}
          className="bui-cal-icon-btn hidden h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] xl:inline-flex"
          title={
            expanded
              ? tx(locale, "ย่อกลับคู่ตารางสอบ", "Split view with exams")
              : tx(locale, "ขยายปฏิทินเต็มความกว้าง", "Expand calendar full width")
          }
          aria-label={
            expanded
              ? tx(locale, "แบ่ง 2 คอลัมน์", "Split view")
              : tx(locale, "ขยายเต็มความกว้าง", "Expand calendar")
          }
        >
          {expanded ? (
            <RiCollapseDiagonalLine className="h-[17px] w-[17px]" />
          ) : (
            <RiExpandDiagonalLine className="h-[17px] w-[17px]" />
          )}
        </button>

        {/* 4. BoardUI Primary Blue "+ New event" Button */}
        {!readOnly && onOpenAddSessionForDate ? (
          <button
            type="button"
            onClick={() => onOpenAddSessionForDate(selectedDate)}
            className="bui-cal-primary-btn inline-flex h-9 cursor-pointer items-center gap-1 rounded-[10px] px-2.5 text-[13px] font-medium sm:px-3"
          >
            <RiAddLine className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">
              {tx(locale, "เพิ่มคาบ", "New event")}
            </span>
          </button>
        ) : null}
      </div>
    </div>
  );
});
