import { RiTimeLine } from "@remixicon/react";
import { useMemo, useState } from "react";

import { Chip } from "@/components/base/badges/chip";
import { formatThaiDateShort, sessionStatusLabel } from "@/lib/format";
import type { CourseSessionRow } from "@/lib/types";

interface CourseSessionsTimelineProps {
  sessions: CourseSessionRow[];
  today: string;
}

export function CourseSessionsTimeline({
  sessions,
  today,
}: CourseSessionsTimelineProps) {
  const [scope, setScope] = useState<"upcoming" | "all" | "past">("upcoming");

  const filtered = useMemo(() => {
    if (scope === "upcoming") return sessions.filter((s) => s.date >= today);
    if (scope === "past") return sessions.filter((s) => s.date < today);
    return sessions;
  }, [sessions, scope, today]);

  const upcomingCount = useMemo(
    () => sessions.filter((s) => s.date >= today).length,
    [sessions, today],
  );
  const pastCount = sessions.length - upcomingCount;

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: "upcoming", label: "กำลังจะถึง", count: upcomingCount },
            { id: "all", label: "ทั้งหมด", count: sessions.length },
            { id: "past", label: "ที่ผ่านมาแล้ว", count: pastCount },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setScope(tab.id)}
            className={`feed-filter-pill inline-flex items-center gap-1.5 ${
              scope === tab.id ? "active" : ""
            }`}
          >
            <span>{tab.label}</span>
            <span className="tabular-nums opacity-75">{tab.count}</span>
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div
          className="rounded-2xl py-8 text-center text-xs"
          style={{
            background: "var(--bg-inset)",
            color: "var(--text-tertiary)",
          }}
        >
          ไม่มีคาบเรียนในช่วงเวลานี้
        </div>
      ) : (
        <div
          className="divide-y overflow-hidden rounded-2xl"
          style={{
            background: "var(--bg-inset)",
            border: "1px solid var(--border-outer)",
            borderColor: "var(--border-outer)",
          }}
        >
          {filtered.map((s) => {
            const isPast = s.date < today;
            const isToday = s.date === today;
            return (
              <div
                key={s.id}
                className={`flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${
                  isPast ? "opacity-65" : ""
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  {/* Date Column */}
                  <div
                    className="flex w-16 shrink-0 flex-col items-center rounded-xl py-1.5 text-center"
                    style={{
                      background: isToday
                        ? "var(--accent-soft)"
                        : "var(--bg-card)",
                      color: isToday ? "var(--accent)" : "var(--text-primary)",
                      border: "1px solid var(--border-outer)",
                    }}
                  >
                    <span className="text-xs font-bold tabular-nums">
                      {formatThaiDateShort(s.date)}
                    </span>
                    {s.start_time ? (
                      <span
                        className="mt-0.5 font-mono text-[10px] tabular-nums"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {s.start_time}
                      </span>
                    ) : null}
                  </div>

                  {/* Session Details */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold">
                        {s.title}
                      </span>
                      {s.session_no !== null ? (
                        <span
                          className="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                          style={{
                            background: "var(--bg-card)",
                            color: "var(--text-tertiary)",
                          }}
                        >
                          S{String(s.session_no).padStart(2, "0")}
                        </span>
                      ) : null}
                    </div>
                    {s.override_note || s.readings ? (
                      <p
                        className="mt-0.5 text-xs leading-relaxed"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {s.override_note ?? s.readings}
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Right Status + Time Range */}
                <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                  <Chip
                    variant="caption"
                    color={
                      s.status === "exam"
                        ? "rose"
                        : s.status === "no_class"
                          ? "gray"
                          : s.status === "self_study"
                            ? "yellow"
                            : "blue"
                    }
                  >
                    {sessionStatusLabel(s.status)}
                  </Chip>
                  {s.start_time && s.end_time ? (
                    <span
                      className="inline-flex items-center gap-1 font-mono text-[10.5px] tabular-nums"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      <RiTimeLine className="h-3 w-3" />
                      {s.start_time}–{s.end_time}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
