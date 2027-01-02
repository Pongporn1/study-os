import {
  RiAddLine,
  RiArrowRightLine,
  RiBellLine,
  RiBookOpenLine,
  RiCheckLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiExternalLinkLine,
  RiGlobalLine,
  RiMapPinLine,
  RiEqualizerLine,
  RiTimeLine,
  RiUser3Line,
} from "@remixicon/react";
import { memo, type RefObject } from "react";
import { createPortal } from "react-dom";

import { formatThaiFullDate, isSafeExternalUrl } from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type { CourseListItem, DashboardCalendarSession } from "@/lib/types";

import {
  computePopoverCoords,
  type CalendarEventItem,
  type PopoverState,
} from "./calendar-types";

interface CalendarEventPopoverProps {
  popover: PopoverState | null;
  popoverRef: RefObject<HTMLDivElement | null>;
  measuredPopoverHeight: number | null;
  popoverEventsForDay: CalendarEventItem[];
  activeEventCourse: CourseListItem | null;
  togglingTaskId: string | null;
  readOnly: boolean;
  onClose: () => void;
  onSelectDayEvent: (ev: CalendarEventItem) => void;
  onOpenAddSessionForDate?: (iso: string) => void;
  onRequestOverrideSession?: (
    session: DashboardCalendarSession,
    date: string,
  ) => void;
  onDeleteSession?: (session: DashboardCalendarSession) => Promise<void> | void;
  onToggleTask: (taskId: string) => Promise<void>;
  onFilterTasksByCourse?: (courseCode: string | null) => void;
}

const AVATAR_TONES = [
  "bui-feed-icon--lime",
  "bui-feed-icon--pink",
  "bui-feed-icon--blue",
  "bui-feed-icon--purple",
] as const;

function splitInstructors(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/\/|,|·/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function initialOf(label: string): string {
  const cleaned = label
    .replace(/^(ผศ\.|รศ\.|ศ\.|ดร\.|อ\.|Dr\.|Prof\.|\s)+/gi, "")
    .replace(/^[\u0E40-\u0E44]+/, "")
    .trim();
  return (cleaned[0] ?? label[0] ?? "?").toUpperCase();
}

export const CalendarEventPopover = memo(function CalendarEventPopover({
  popover,
  popoverRef,
  measuredPopoverHeight,
  popoverEventsForDay,
  activeEventCourse,
  togglingTaskId,
  readOnly,
  onClose,
  onSelectDayEvent,
  onOpenAddSessionForDate,
  onRequestOverrideSession,
  onDeleteSession,
  onToggleTask,
  onFilterTasksByCourse,
}: CalendarEventPopoverProps) {
  const locale = useLocale();

  if (!popover || typeof window === "undefined") return null;

  const popoverWidth = Math.min(312, window.innerWidth - 24);
  const popoverEstHeight =
    measuredPopoverHeight ?? (popover.mode === "day" ? 340 : 420);
  const pos = computePopoverCoords(popover.rect, popoverWidth, popoverEstHeight);

  const instructors = splitInstructors(activeEventCourse?.instructor);
  const hasDrive = isSafeExternalUrl(activeEventCourse?.drive_url);
  const hasLms = isSafeExternalUrl(activeEventCourse?.lms_url);

  const content = (
    <>
      {/* Mobile Bottom Sheet Backdrop */}
      {pos.isMobileSheet ? (
        <div
          className="fixed inset-0 z-[68] bg-black/40 backdrop-blur-[2px]"
          onClick={onClose}
          aria-hidden="true"
        />
      ) : null}

      <div
        ref={popoverRef}
        role="dialog"
        aria-label={
          popover.mode === "event"
            ? popover.event?.title ?? tx(locale, "รายละเอียดกิจกรรม", "Event details")
            : tx(locale, `รายการวันที่ ${popover.date}`, `Events on ${popover.date}`)
        }
        className={`bui-cal-popover fixed z-[70] overflow-y-auto p-2.5 ${
          pos.isMobileSheet
            ? "inset-x-0 bottom-0 max-h-[85dvh] w-full rounded-t-[24px] rounded-b-none pb-6"
            : "max-h-[calc(100dvh-32px)] rounded-[20px]"
        }`}
        style={
          pos.isMobileSheet
            ? undefined
            : {
                width: `${popoverWidth}px`,
                top: `${pos.top}px`,
                left: `${pos.left}px`,
                transformOrigin: pos.origin,
              }
        }
      >
        {pos.isMobileSheet ? (
          <div className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-current opacity-20" />
        ) : null}

        {popover.mode === "day" ? (
          <div className="flex flex-col gap-2">
            {/* Day Header Sub-card */}
            <div className="bui-cal-subcard flex items-start justify-between gap-2 rounded-[12px] px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-[15px] leading-[21px] font-semibold">
                  {formatThaiFullDate(popover.date)}
                </div>
                <div className="bui-cal-muted text-[12.5px]">
                  {tx(
                    locale,
                    `${popoverEventsForDay.length} รายการ`,
                    `${popoverEventsForDay.length} events`,
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="bui-cal-mini-action flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md"
                aria-label={tx(locale, "ปิด", "Close")}
              >
                <RiCloseLine className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Event Pills List */}
            <div className="flex max-h-64 flex-col gap-1.5 overflow-y-auto px-0.5">
              {popoverEventsForDay.map((ev) => (
                <button
                  key={ev.key}
                  type="button"
                  onClick={() => onSelectDayEvent(ev)}
                  className={`bui-cal-chip bui-cal-chip--${ev.tone} flex w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left ${
                    ev.done ? "is-done" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div
                      className={`bui-cal-chip-title truncate text-[13px] font-medium ${
                        ev.done ? "line-through" : ""
                      }`}
                    >
                      {ev.title}
                    </div>
                    <div className="bui-cal-chip-time mt-0.5 truncate text-[11px]">
                      {ev.courseCode ? `${ev.courseCode} · ` : ""}
                      {ev.statusLabel}
                    </div>
                  </div>
                  {ev.timeLabel ? (
                    <span className="bui-cal-chip-time shrink-0 text-[11.5px] font-medium tabular-nums">
                      {ev.timeLabel}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>

            {/* Footer Add Button */}
            {!readOnly && onOpenAddSessionForDate ? (
              <button
                type="button"
                onClick={() => {
                  const targetDate = popover.date;
                  onClose();
                  onOpenAddSessionForDate(targetDate);
                }}
                className="bui-cal-primary-btn mt-0.5 flex h-8 w-full cursor-pointer items-center justify-center gap-1 rounded-[10px] text-[12.5px] font-medium"
              >
                <RiAddLine className="h-3.5 w-3.5" />
                <span>{tx(locale, "เพิ่มคาบวันนี้", "Add event on this day")}</span>
              </button>
            ) : null}
          </div>
        ) : popover.event ? (
          (() => {
            const ev = popover.event;
            const primaryResourceUrl = hasDrive
              ? activeEventCourse?.drive_url
              : hasLms
                ? activeEventCourse?.lms_url
                : null;
            const primaryResourceLabel = hasDrive
              ? "Drive"
              : hasLms
                ? "LMS"
                : null;

            return (
              <div className="flex flex-col gap-2">
                {/* 1. BoardUI Title & Date Card */}
                <div className="bui-cal-subcard flex items-start justify-between gap-2 rounded-[12px] px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <h3
                      className={`text-[15.5px] leading-[21px] font-semibold tracking-[-0.01em] ${
                        ev.done ? "line-through opacity-65" : ""
                      }`}
                    >
                      {ev.title}
                    </h3>
                    <div className="bui-cal-muted mt-0.5 text-[13px] leading-[18px] font-medium">
                      {formatThaiFullDate(ev.date)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="bui-cal-mini-action flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md"
                    aria-label={tx(locale, "ปิดรายละเอียด", "Close details")}
                  >
                    <RiCloseLine className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* 2. BoardUI Course / Resource Row (mirrors Google Meet | code | Join) */}
                {activeEventCourse || ev.courseCode ? (
                  <div className="bui-cal-subcard flex min-h-9 items-center justify-between gap-2 rounded-[12px] py-1.5 pr-1.5 pl-2.5">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md bui-cal-chip--${ev.tone}`}
                      >
                        <RiBookOpenLine className="h-3 w-3" />
                      </span>
                      <span className="min-w-0 truncate text-[13px] font-medium">
                        {activeEventCourse?.name ?? ev.courseCode}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {ev.courseCode ? (
                        <span className="bui-cal-pill rounded-md px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums">
                          {ev.courseCode}
                        </span>
                      ) : null}
                      {primaryResourceUrl && primaryResourceLabel ? (
                        <a
                          href={primaryResourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bui-cal-primary-btn inline-flex h-6 items-center gap-0.5 rounded-md px-2 text-[11.5px] font-semibold no-underline"
                        >
                          <span>{primaryResourceLabel}</span>
                        </a>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {/* 3. BoardUI Time & Duration Row */}
                <div className="bui-cal-subcard flex min-h-9 items-center justify-between gap-2 rounded-[12px] py-1.5 pr-1.5 pl-2.5">
                  <div className="flex min-w-0 items-center gap-2 text-[13px] font-medium tabular-nums">
                    <RiTimeLine className="bui-cal-muted h-[16px] w-[16px] shrink-0" />
                    {ev.startTime && ev.endTime ? (
                      <span className="inline-flex items-center gap-1">
                        <span>{ev.startTime}</span>
                        <RiArrowRightLine className="bui-cal-muted h-3.5 w-3.5" />
                        <span>{ev.endTime}</span>
                      </span>
                    ) : (
                      <span>{ev.timeRange}</span>
                    )}
                  </div>
                  {ev.durationLabel ? (
                    <span className="bui-cal-pill shrink-0 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium tabular-nums">
                      {ev.durationLabel}
                    </span>
                  ) : null}
                </div>

                {/* 4. BoardUI Location / Timezone Row */}
                <div className="bui-cal-subcard flex min-h-9 items-center justify-between gap-2 rounded-[12px] py-1.5 pr-1.5 pl-2.5">
                  <div className="flex min-w-0 items-center gap-2 text-[13px]">
                    {ev.room || activeEventCourse?.room ? (
                      <>
                        <RiMapPinLine className="bui-cal-muted h-[16px] w-[16px] shrink-0" />
                        <span className="bui-cal-muted shrink-0">
                          {tx(locale, "ห้อง", "Room")}
                        </span>
                        <span className="truncate font-medium">
                          {ev.room ?? activeEventCourse?.room}
                        </span>
                      </>
                    ) : (
                      <>
                        <RiGlobalLine className="bui-cal-muted h-[16px] w-[16px] shrink-0" />
                        <span className="bui-cal-muted shrink-0">GMT+7</span>
                        <span className="truncate font-medium">Bangkok</span>
                      </>
                    )}
                  </div>
                  {hasDrive && hasLms && activeEventCourse?.lms_url ? (
                    <a
                      href={activeEventCourse.lms_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="CMU LMS"
                      className="bui-cal-mini-action inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium no-underline"
                    >
                      <span>LMS</span>
                      <RiExternalLinkLine className="h-3 w-3" />
                    </a>
                  ) : null}
                </div>

                {/* 5. BoardUI Instructors & Notes Card (mirrors Participants card) */}
                {instructors.length > 0 || ev.notes ? (
                  <div className="bui-cal-subcard flex flex-col gap-1.5 rounded-[12px] py-2 pr-2 pl-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[12.5px] font-medium">
                        <RiUser3Line className="bui-cal-muted h-[15px] w-[15px] shrink-0" />
                        <span className="bui-cal-muted">
                          {instructors.length > 0
                            ? tx(locale, "ผู้สอน & รายละเอียด", "Instructors & details")
                            : tx(locale, "รายละเอียด", "Notes")}
                        </span>
                      </div>
                      {ev.weightPct !== null ? (
                        <span className="bui-cal-pill rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums">
                          {ev.weightPct}%
                        </span>
                      ) : null}
                    </div>

                    {instructors.length > 0 ? (
                      <div className="flex flex-col gap-1 pt-0.5">
                        {instructors.map((person, idx) => (
                          <div
                            key={person}
                            className="flex items-center gap-2 py-0.5"
                          >
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                                AVATAR_TONES[idx % AVATAR_TONES.length]
                              }`}
                            >
                              {initialOf(person)}
                            </span>
                            <span className="min-w-0 truncate text-[12.5px] font-medium">
                              {person}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {ev.notes ? (
                      <p className="bui-cal-muted mt-0.5 text-[12px] leading-relaxed">
                        {ev.notes}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {/* 6. BoardUI Status / Reminders Row + Quick Action Controls */}
                <div className="bui-cal-subcard flex min-h-9 items-center justify-between gap-2 rounded-[12px] py-1.5 pr-1.5 pl-2.5">
                  <div className="flex min-w-0 items-center gap-2 text-[13px]">
                    <RiBellLine className="bui-cal-muted h-[16px] w-[16px] shrink-0" />
                    <span className="bui-cal-muted shrink-0">
                      {tx(locale, "สถานะ", "Status")}
                    </span>
                    <span className="truncate font-medium">
                      {ev.statusLabel}
                      {ev.weightPct !== null &&
                      instructors.length === 0 &&
                      !ev.notes
                        ? ` · ${ev.weightPct}%`
                        : ""}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {!readOnly && ev.kind === "session" && ev.session ? (
                      <>
                        {onRequestOverrideSession ? (
                          <button
                            type="button"
                            onClick={() => {
                              const sess = ev.session!;
                              const d = ev.date;
                              onClose();
                              onRequestOverrideSession(sess, d);
                            }}
                            title={tx(locale, "เปลี่ยนสถานะคาบ", "Override session")}
                            className="bui-cal-mini-action flex h-6 w-6 cursor-pointer items-center justify-center rounded-md"
                          >
                            <RiEqualizerLine className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        {onDeleteSession ? (
                          <button
                            type="button"
                            onClick={() => {
                              const sess = ev.session!;
                              onClose();
                              void onDeleteSession(sess);
                            }}
                            title={tx(locale, "ลบคาบ", "Delete session")}
                            className="bui-cal-mini-action flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-rose-500"
                          >
                            <RiDeleteBinLine className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </>
                    ) : ev.kind === "task" && ev.task ? (
                      <>
                        {!readOnly ? (
                          <button
                            type="button"
                            disabled={togglingTaskId === ev.task.id}
                            onClick={() => void onToggleTask(ev.task!.id)}
                            className="bui-cal-primary-btn inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-[11.5px] font-semibold disabled:opacity-60"
                          >
                            <RiCheckLine className="h-3.5 w-3.5" />
                            <span>
                              {ev.done
                                ? tx(locale, "ทำใหม่", "Reopen")
                                : tx(locale, "เสร็จ", "Done")}
                            </span>
                          </button>
                        ) : null}
                        {onFilterTasksByCourse ? (
                          <button
                            type="button"
                            onClick={() => {
                              const code = ev.courseCode;
                              onClose();
                              onFilterTasksByCourse(code);
                            }}
                            title={tx(locale, "ดูในหน้างาน", "View in Tasks")}
                            className="bui-cal-mini-action inline-flex h-6 cursor-pointer items-center rounded-md px-1.5 text-[11px] font-medium"
                          >
                            {tx(locale, "งาน", "Tasks")}
                          </button>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })()
        ) : null}
      </div>
    </>
  );

  return createPortal(content, document.body);
});
