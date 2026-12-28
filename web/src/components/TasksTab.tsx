import { HugeiconsIcon } from "@hugeicons/react";
import {
  Cancel01Icon,
  Delete02Icon,
  PencilEdit02Icon,
  Search01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useMemo, useState } from "react";

import { studyApi } from "@/lib/api";
import {
  extractDatePart,
  formatThaiFullDate,
  taskTypeLabel,
} from "@/lib/format";
import type { TaskOverviewItem, TasksResponse } from "@/lib/types";

interface TasksTabProps {
  data: TasksResponse | null;
  activeCourseFilter: string | null;
  onChangeCourseFilter: (code: string | null) => void;
  onEditTask: (task: TaskOverviewItem) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function TasksTab({
  data,
  activeCourseFilter,
  onChangeCourseFilter,
  onEditTask,
  onRefresh,
  onToast,
}: TasksTabProps) {
  const [filter, setFilter] = useState<"all" | "todo" | "done">("all");
  const [search, setSearch] = useState("");
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.tasks.filter((t) => {
      if (filter === "todo" && t.status === "done") return false;
      if (filter === "done" && t.status !== "done") return false;
      if (activeCourseFilter && t.course_code !== activeCourseFilter) return false;
      if (!q) return true;
      return `${t.title} ${t.course_code ?? ""} ${t.project_id ?? ""} ${t.notes ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [data, filter, activeCourseFilter, search]);

  if (!data) {
    return <div className="mac-card h-40 animate-pulse p-6" />;
  }

  const handleToggle = async (t: TaskOverviewItem) => {
    setTogglingId(t.id);
    try {
      const res = await studyApi.toggleTask(t.id);
      const isDone = res.task.status === "done";
      onToast(
        isDone
          ? `ทำเครื่องหมายเสร็จแล้ว: ${t.title}`
          : `เปลี่ยนกลับเป็นรอดำเนินการ`,
      );
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "สลับสถานะไม่สำเร็จ");
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (t: TaskOverviewItem) => {
    if (!window.confirm(`ลบงาน "${t.title}" หรือไม่?`)) return;
    try {
      await studyApi.deleteTask(t.id);
      onToast(`ลบงาน "${t.title}" แล้ว`);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ลบงานไม่สำเร็จ");
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex gap-1 rounded-full p-1"
          style={{
            background: "var(--bg-inset)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          {(
            [
              ["all", "ทั้งหมด"],
              ["todo", "ยังไม่เสร็จ"],
              ["done", "เสร็จแล้ว"],
            ] as const
          ).map(([val, label]) => {
            const active = filter === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => setFilter(val)}
                className="cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition"
                style={{
                  background: active ? "var(--lens-bg)" : "transparent",
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                  boxShadow: active ? "var(--lens-shadow)" : "none",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="relative flex w-full items-center sm:w-64">
          <span
            className="pointer-events-none absolute left-3"
            style={{ color: "var(--text-tertiary)" }}
          >
            <HugeiconsIcon icon={Search01Icon} className="h-3.5 w-3.5" />
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหางาน รหัสวิชา..."
            className="mac-input w-full py-1.5 pr-8 pl-8 text-xs"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full"
              style={{ color: "var(--text-secondary)" }}
              aria-label="ล้างคำค้น"
            >
              <HugeiconsIcon icon={Cancel01Icon} className="h-3 w-3" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Course Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeCourseFilter(null)}
            className={`course-pill px-3 py-1 text-xs ${activeCourseFilter === null ? "active" : ""}`}
          >
            ทุกวิชา
          </button>
          {data.courses.map((c) => (
            <button
              key={c.code}
              type="button"
              onClick={() =>
                onChangeCourseFilter(
                  activeCourseFilter === c.code ? null : c.code,
                )
              }
              className={`course-pill px-3 py-1 font-mono text-xs ${
                activeCourseFilter === c.code ? "active" : ""
              }`}
            >
              {c.code}
            </button>
          ))}
        </div>
        <span
          className="text-xs"
          style={{ color: "var(--text-secondary)" }}
        >
          คลิกวงกลมหน้างานเพื่อติ๊กเสร็จทันที ({filtered.length} รายการ)
        </span>
      </div>

      {/* Task Rows */}
      {filtered.length === 0 ? (
        <div
          className="mac-card p-8 text-center text-xs"
          style={{ color: "var(--text-tertiary)" }}
        >
          ไม่มีรายการในหมวดนี้
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((t) => {
            const isDone = t.status === "done";
            return (
              <div
                key={t.id}
                className="mac-card mac-card-interactive flex items-center justify-between gap-3 p-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    disabled={togglingId === t.id}
                    onClick={() => void handleToggle(t)}
                    aria-label="สลับสถานะงาน"
                    className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full transition"
                    style={{
                      border: `1.5px solid ${
                        isDone ? "var(--success)" : "var(--border-strong)"
                      }`,
                      background: isDone ? "var(--success)" : "transparent",
                      color: "#fff",
                    }}
                  >
                    {isDone ? (
                      <HugeiconsIcon icon={Tick02Icon} className="h-3 w-3" />
                    ) : null}
                  </button>
                  <div className="min-w-0">
                    <div
                      className={`truncate text-[13.5px] font-medium ${
                        isDone ? "line-through opacity-55" : ""
                      }`}
                    >
                      {t.title}
                    </div>
                    <div
                      className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {t.course_code ? (
                        <span
                          className="font-semibold"
                          style={{ color: "var(--accent)" }}
                        >
                          {t.course_code}
                        </span>
                      ) : null}
                      <span>{taskTypeLabel(t.type)}</span>
                      {t.due_at ? (
                        <span>
                          · กำหนดส่ง {formatThaiFullDate(extractDatePart(t.due_at))}
                        </span>
                      ) : null}
                      {t.weight_pct !== null ? (
                        <span className="tabular-nums">· {t.weight_pct}%</span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span
                    className="hidden rounded-full px-2.5 py-0.5 text-[11px] font-semibold sm:inline-block"
                    style={{
                      background: isDone
                        ? "var(--success-soft)"
                        : t.is_overdue
                          ? "var(--danger-soft)"
                          : "var(--bg-inset)",
                      color: isDone
                        ? "var(--success)"
                        : t.is_overdue
                          ? "var(--danger)"
                          : "var(--text-secondary)",
                    }}
                  >
                    {isDone
                      ? "เสร็จแล้ว"
                      : t.is_overdue
                        ? "เกินกำหนด"
                        : "รอดำเนินการ"}
                  </span>
                  <button
                    type="button"
                    onClick={() => onEditTask(t)}
                    aria-label={`แก้ไข ${t.title}`}
                    className="mac-btn-glass flex h-7 w-7 items-center justify-center"
                  >
                    <HugeiconsIcon
                      icon={PencilEdit02Icon}
                      className="h-3.5 w-3.5"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(t)}
                    aria-label={`ลบ ${t.title}`}
                    className="mac-btn-glass flex h-7 w-7 items-center justify-center"
                  >
                    <HugeiconsIcon icon={Delete02Icon} className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
