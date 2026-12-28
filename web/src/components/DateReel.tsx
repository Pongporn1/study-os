import { useEffect, useMemo, useRef } from "react";

import { THAI_MONTHS_SHORT } from "@/lib/format";

interface ReelItem {
  value: string;
  label: string;
}

const REEL_TIMES = [
  "08:00",
  "09:00",
  "09:30",
  "11:00",
  "12:00",
  "13:00",
  "13:30",
  "15:00",
  "16:00",
  "17:00",
  "19:00",
  "21:00",
  "23:59",
] as const;

interface MonthEntry {
  key: string;
  label: string;
  year: number;
  month: number;
  days: number;
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function buildMonthEntries(anchorIso: string): MonthEntry[] {
  const [ay, am] = anchorIso.split("-").map(Number);
  const startY = ay || 2026;
  const startM = am || 12;
  const list: MonthEntry[] = [];
  // 2 months back to 9 months ahead = 12 smooth months
  for (let offset = -2; offset <= 9; offset += 1) {
    const dt = new Date(Date.UTC(startY, startM - 1 + offset, 1));
    const year = dt.getUTCFullYear();
    const month = dt.getUTCMonth() + 1;
    list.push({
      key: `${year}-${String(month).padStart(2, "0")}`,
      label: `${THAI_MONTHS_SHORT[month - 1]} ${year}`,
      year,
      month,
      days: daysInMonth(year, month),
    });
  }
  return list;
}

function ReelColumn({
  items,
  selectedValue,
  ariaLabel,
  onSelect,
}: {
  items: ReelItem[];
  selectedValue: string;
  ariaLabel: string;
  onSelect: (val: string) => void;
}) {
  const colRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const isProgrammaticRef = useRef(false);

  useEffect(() => {
    const el = colRef.current;
    if (!el) return;
    const idx = Math.max(
      0,
      items.findIndex((it) => it.value === selectedValue),
    );
    const targetTop = idx * 36;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      isProgrammaticRef.current = true;
      el.scrollTop = targetTop;
      window.setTimeout(() => {
        isProgrammaticRef.current = false;
      }, 90);
    }
  }, [items, selectedValue]);

  const handleScroll = () => {
    if (isProgrammaticRef.current) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      const el = colRef.current;
      if (!el) return;
      const idx = Math.min(
        items.length - 1,
        Math.max(0, Math.round(el.scrollTop / 36)),
      );
      const picked = items[idx];
      if (picked && picked.value !== selectedValue) {
        onSelect(picked.value);
      }
    }, 65);
  };

  return (
    <div
      ref={colRef}
      className="reel-col"
      aria-label={ariaLabel}
      onScroll={handleScroll}
    >
      <div style={{ height: 36 }} />
      {items.map((item, idx) => {
        const isSelected = item.value === selectedValue;
        return (
          <div
            key={item.value}
            role="option"
            aria-selected={isSelected}
            className={`reel-item ${isSelected ? "selected" : ""}`}
            onClick={() => {
              colRef.current?.scrollTo({ top: idx * 36, behavior: "smooth" });
              onSelect(item.value);
            }}
          >
            {item.label}
          </div>
        );
      })}
      <div style={{ height: 36 }} />
    </div>
  );
}

interface DateReelProps {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  anchorIso: string;
  onChange: (nextDate: string, nextTime: string) => void;
}

export function DateReel({ date, time, anchorIso, onChange }: DateReelProps) {
  const months = useMemo(() => buildMonthEntries(anchorIso), [anchorIso]);
  const [y, m, d] = date.split("-").map(Number);
  const currentMonthKey = `${y || 2026}-${String(m || 12).padStart(2, "0")}`;
  const activeMonth =
    months.find((entry) => entry.key === currentMonthKey) ?? months[2] ?? months[0];
  const clampedDay = Math.min(d || 1, activeMonth.days);

  const dayItems: ReelItem[] = useMemo(
    () =>
      Array.from({ length: activeMonth.days }, (_, i) => ({
        value: String(i + 1),
        label: String(i + 1),
      })),
    [activeMonth.days],
  );

  const monthItems: ReelItem[] = useMemo(
    () => months.map((entry) => ({ value: entry.key, label: entry.label })),
    [months],
  );

  const timeItems: ReelItem[] = useMemo(() => {
    const base = [...REEL_TIMES] as string[];
    if (time && !base.includes(time)) {
      base.push(time);
      base.sort();
    }
    return base.map((t) => ({ value: t, label: t }));
  }, [time]);

  const emit = (nextMonth: MonthEntry, nextDay: number, nextTime: string) => {
    const safeDay = Math.min(nextDay, nextMonth.days);
    const iso = `${nextMonth.year}-${String(nextMonth.month).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
    onChange(iso, nextTime);
  };

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label
          className="text-xs font-semibold"
          style={{ color: "var(--text-secondary)" }}
        >
          วันและเวลา (GlassDateReel — เลื่อนหรือคลิกเลือกได้)
        </label>
        <span
          className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums"
          style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
        >
          {clampedDay} {activeMonth.label} · {time}
        </span>
      </div>
      <div className="reel-shell">
        <div className="reel-center-lens" aria-hidden="true" />
        <div className="grid grid-cols-3 gap-1">
          <ReelColumn
            items={dayItems}
            selectedValue={String(clampedDay)}
            ariaLabel="เลือกวันที่"
            onSelect={(val) => emit(activeMonth, Number(val), time)}
          />
          <ReelColumn
            items={monthItems}
            selectedValue={activeMonth.key}
            ariaLabel="เลือกเดือน"
            onSelect={(val) => {
              const target = months.find((entry) => entry.key === val) ?? activeMonth;
              emit(target, clampedDay, time);
            }}
          />
          <ReelColumn
            items={timeItems}
            selectedValue={time}
            ariaLabel="เลือกเวลา"
            onSelect={(val) => emit(activeMonth, clampedDay, val)}
          />
        </div>
      </div>
    </div>
  );
}
