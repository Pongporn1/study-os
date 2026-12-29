import { RiAlarmWarningLine, RiCalendarCheckLine } from "@remixicon/react";
import { useMemo } from "react";

import { Chip } from "@/components/base/badges/chip";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { formatThaiDateShort, taskTypeLabel } from "@/lib/format";
import type { TaskOverviewItem } from "@/lib/types";

interface CourseTasksBoardProps {
  tasks: TaskOverviewItem[];
  readOnly?: boolean;
  togglingTaskId?: string | null;
  onToggleTask?: (taskId: string) => void;
}

export function CourseTasksBoard({
  tasks,
  readOnly = false,
  togglingTaskId = null,
  onToggleTask,
}: CourseTasksBoardProps) {
  const exams = useMemo(
    () => tasks.filter((t) => t.type === "exam"),
    [tasks],
  );
  const workItems = useMemo(
    () => tasks.filter((t) => t.type !== "exam"),
    [tasks],
  );

  if (tasks.length === 0) {
    return (
      <div
        className="rounded-2xl py-8 text-center text-xs"
        style={{
          background: "var(--bg-inset)",
          color: "var(--text-tertiary)",
        }}
      >
        ยังไม่มีรายการงานหรือตารางสอบในรายวิชานี้
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Pinned Exams Section */}
      {exams.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <RiAlarmWarningLine className="h-4 w-4 text-rose-400" />
            <span>ตารางสอบ ({exams.length})</span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {exams.map((ex) => (
              <div
                key={ex.id}
                className="flex flex-col justify-between gap-2 rounded-2xl p-3.5"
                style={{
                  background: "var(--danger-soft)",
                  border: "1px solid rgba(255, 69, 58, 0.25)",
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-bold">{ex.title}</div>
                    {ex.due_at ? (
                      <div
                        className="mt-0.5 font-mono text-xs font-medium tabular-nums"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {formatThaiDateShort(ex.due_at.slice(0, 10))} ·{" "}
                        {ex.due_at.slice(11, 16)}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {ex.weight_pct !== null ? (
                      <Chip variant="caption" color="rose">
                        {ex.weight_pct}%
                      </Chip>
                    ) : null}
                    {ex.days_remaining !== null ? (
                      <Chip variant="caption" color="blue">
                        อีก {ex.days_remaining} วัน
                      </Chip>
                    ) : null}
                  </div>
                </div>
                {ex.notes ? (
                  <p
                    className="text-[11.5px] leading-relaxed"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {ex.notes}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Assignments / Quizzes / Readings */}
      {workItems.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <RiCalendarCheckLine className="h-4 w-4 text-sky-400" />
            <span>งาน ควิซ และกำหนดส่ง ({workItems.length})</span>
          </div>
          <div
            className="divide-y overflow-hidden rounded-2xl"
            style={{
              background: "var(--bg-inset)",
              border: "1px solid var(--border-outer)",
              borderColor: "var(--border-outer)",
            }}
          >
            {workItems.map((t) => {
              const isDone = t.status === "done";
              return (
                <div
                  key={t.id}
                  className="flex items-start justify-between gap-3 px-4 py-3"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    {!readOnly && onToggleTask ? (
                      <div className="pt-0.5">
                        <Checkbox
                          size="sm"
                          isSelected={isDone}
                          isDisabled={togglingTaskId === t.id}
                          onChange={() => onToggleTask(t.id)}
                          aria-label={`สลับสถานะ ${t.title}`}
                        />
                      </div>
                    ) : (
                      <span
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                        style={{
                          background: isDone
                            ? "var(--success)"
                            : t.is_overdue
                              ? "var(--danger)"
                              : "var(--accent)",
                        }}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-[13px] font-semibold ${
                          isDone ? "line-through opacity-55" : ""
                        }`}
                      >
                        {t.title}
                      </div>
                      <div
                        className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <span>{taskTypeLabel(t.type)}</span>
                        {t.weight_pct !== null ? (
                          <span className="font-semibold tabular-nums">
                            · {t.weight_pct}%
                          </span>
                        ) : null}
                        {t.due_at ? (
                          <span className="font-mono tabular-nums">
                            · ส่ง {formatThaiDateShort(t.due_at.slice(0, 10))}{" "}
                            {t.due_at.slice(11, 16)}
                          </span>
                        ) : null}
                      </div>
                      {t.notes ? (
                        <p
                          className="mt-0.5 text-[11.5px]"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          {t.notes}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <Chip
                    variant="caption"
                    color={
                      isDone
                        ? "lime"
                        : t.is_overdue
                          ? "rose"
                          : "gray"
                    }
                  >
                    {isDone
                      ? "เสร็จแล้ว"
                      : t.is_overdue
                        ? "เกินกำหนด"
                        : t.days_remaining !== null
                          ? `อีก ${t.days_remaining} วัน`
                          : "เปิดอยู่"}
                  </Chip>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
