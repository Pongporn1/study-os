import { RiAddLine } from "@remixicon/react";
import { memo, type MouseEvent, type RefObject } from "react";

import { getMonthNamesShort, getWeekdaysMonFirst } from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";

import {
  CATEGORY_DOT_COLOR,
  type CalendarCellData,
  type CalendarEventItem,
  type PopoverState,
} from "./calendar-types";

interface CalendarMonthGridProps {
  cells: CalendarCellData[];
  eventsByIso: Map<string, CalendarEventItem[]>;
  todayIso: string;
  selectedDate: string;
  highlightedDate: string | null;
  maxVisibleChips: number;
  expanded: boolean;
  readOnly: boolean;
  popover: PopoverState | null;
  gridRef: RefObject<HTMLDivElement | null>;
  onSelectDate: (iso: string) => void;
  onOpenEventPopover: (
    ev: CalendarEventItem,
    el: HTMLElement,
    e: MouseEvent,
  ) => void;
  onOpenDayOverflowPopover: (
    iso: string,
    el: HTMLElement,
    e: MouseEvent,
  ) => void;
  onOpenAddSessionForDate?: (iso: string) => void;
}

export const CalendarMonthGrid = memo(function CalendarMonthGrid({
  cells,
  eventsByIso,
  todayIso,
  selectedDate,
  highlightedDate,
  maxVisibleChips,
  expanded,
  readOnly,
  popover,
  gridRef,
  onSelectDate,
  onOpenEventPopover,
  onOpenDayOverflowPopover,
  onOpenAddSessionForDate,
}: CalendarMonthGridProps) {
  const locale = useLocale();
  const weekdaysMonFirst = getWeekdaysMonFirst(locale);
  const monthsShort = getMonthNamesShort(locale);

  return (
    <div
      className={`bui-cal-tray flex w-full flex-col overflow-hidden rounded-2xl p-1.5 sm:overflow-visible sm:rounded-3xl sm:p-2.5 ${
        expanded ? "bui-cal-tray--expanded" : "xl:min-h-0 xl:flex-1"
      }`}
    >
      {/* Weekday Header Row */}
      <div className="mb-1 grid shrink-0 grid-cols-7 gap-1 sm:mb-1.5 sm:gap-2">
        {weekdaysMonFirst.map((label, idx) => (
          <div
            key={label}
            className="bui-cal-weekday flex items-center justify-center rounded-xl py-1 text-[11px] leading-4 font-medium sm:py-[5px] sm:text-[12.5px]"
            style={idx >= 5 ? { opacity: 0.72 } : undefined}
          >
            {label}
          </div>
        ))}
      </div>

      {/* Rounded-Card Month Grid */}
      <div
        ref={gridRef}
        className={`grid grid-cols-7 gap-1 sm:gap-2 ${
          expanded ? "" : "xl:min-h-0 xl:flex-1 xl:auto-rows-fr"
        }`}
      >
        {cells.map(({ iso, day, monthIdx, isOtherMonth }) => {
          const events = eventsByIso.get(iso) ?? [];
          const isToday = iso === todayIso;
          const isSelected = iso === selectedDate;
          const isHighlighted = iso === highlightedDate;

          // Reserve space cleanly when "+N more" is rendered above the chips
          const hasOverflow = events.length > maxVisibleChips;
          const visibleLimit =
            hasOverflow && maxVisibleChips >= 2
              ? Math.max(1, maxVisibleChips - 1)
              : maxVisibleChips;
          const visibleEvents = events.slice(0, visibleLimit);
          const overflowCount = Math.max(0, events.length - visibleEvents.length);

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
              className={`bui-cal-cell group relative flex flex-col overflow-hidden rounded-lg text-left outline-none sm:rounded-xl ${
                expanded
                  ? "min-h-[68px] sm:min-h-[104px] lg:min-h-[118px] xl:min-h-[132px]"
                  : "min-h-[62px] sm:min-h-[92px] xl:min-h-0"
              } ${isOtherMonth ? "is-outside" : "is-current"} ${
                isSelected ? "is-selected" : ""
              } ${isToday ? "is-today" : ""}`}
            >
              {/* Jump-to-date Accent Highlight Ring (BoardUI pulse) */}
              {isHighlighted ? (
                <span
                  aria-hidden="true"
                  className="bui-cal-highlight-ring pointer-events-none absolute inset-0 z-20 rounded-lg sm:rounded-xl"
                />
              ) : null}

              {/* Top Row: Day Number (left) + Hover Quick Add (right) */}
              <div className="flex shrink-0 items-center justify-between px-1.5 pt-1.5 sm:px-2 sm:pt-2">
                <span
                  className={`bui-cal-day-num inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-full px-1 text-[11px] leading-none font-medium tabular-nums sm:text-[12.5px] ${
                    isToday ? "is-today" : ""
                  } ${isOtherMonth ? "is-outside" : ""}`}
                >
                  {day === 1 && isOtherMonth
                    ? `${day} ${monthsShort[monthIdx]}`
                    : day}
                </span>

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
                    className="bui-cal-cell-add hidden h-5 w-5 cursor-pointer items-center justify-center rounded-md opacity-0 transition-opacity group-hover:opacity-100 md:inline-flex"
                  >
                    <RiAddLine className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              {/* Desktop & iPad (>= 768px): Bottom-Anchored BoardUI Event Chips + "+N more" Above */}
              <div className="mt-auto hidden min-h-0 min-w-0 flex-col gap-[3px] px-1 pt-1 pb-1 sm:gap-[4px] sm:px-1.5 sm:pb-1.5 md:flex">
                {overflowCount > 0 ? (
                  <button
                    type="button"
                    onClick={(e) =>
                      onOpenDayOverflowPopover(iso, e.currentTarget, e)
                    }
                    className="bui-cal-more-btn w-fit cursor-pointer truncate px-1 text-left text-[10.5px] leading-[14px] font-medium tabular-nums sm:text-[11.5px]"
                  >
                    {tx(locale, `+${overflowCount} เพิ่มเติม`, `+${overflowCount} more`)}
                  </button>
                ) : null}

                {visibleEvents.map((ev) => {
                  const isPopoverTarget =
                    popover?.mode === "event" && popover.event?.key === ev.key;
                  return (
                    <button
                      key={ev.key}
                      type="button"
                      onClick={(e) => onOpenEventPopover(ev, e.currentTarget, e)}
                      title={`${ev.statusLabel}: ${ev.title}${ev.timeLabel ? ` (${ev.timeLabel})` : ""}`}
                      className={`bui-cal-chip bui-cal-chip--${ev.tone} flex min-w-0 w-full shrink-0 cursor-pointer items-center justify-between gap-1 rounded-[5px] px-1.5 py-[2px] text-left sm:rounded-[6px] sm:py-[2.5px] ${
                        ev.done ? "is-done" : ""
                      } ${isPopoverTarget ? "is-active" : ""}`}
                    >
                      <span
                        className={`bui-cal-chip-title min-w-0 flex-1 truncate text-[10.5px] leading-[14px] font-medium sm:text-[11.5px] sm:leading-[16px] ${
                          ev.done ? "line-through" : ""
                        }`}
                      >
                        {ev.chipLabel}
                      </span>
                      {ev.timeLabel ? (
                        <span className="bui-cal-chip-time hidden shrink-0 text-[10px] leading-[14px] font-medium tabular-nums md:inline sm:text-[10.5px]">
                          {ev.timeLabel}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Mobile (< 768px): Compact Clean Dots / Mini Bars */}
              <div className="mt-auto flex flex-wrap items-center justify-center gap-1 px-1 pb-1.5 md:hidden">
                {events.slice(0, 3).map((ev) => (
                  <span
                    key={ev.key}
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      background: CATEGORY_DOT_COLOR[ev.category],
                      opacity: ev.done ? 0.35 : 1,
                    }}
                  />
                ))}
                {events.length > 3 ? (
                  <span
                    className="text-[9px] leading-none font-semibold tabular-nums"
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
  );
});
