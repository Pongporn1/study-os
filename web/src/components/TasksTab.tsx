import { useAutoAnimate } from "@formkit/auto-animate/react";
import NumberFlow from "@number-flow/react";
import {
  RiCalendarLine,
  RiCheckDoubleLine,
  RiDeleteBinLine,
  RiErrorWarningLine,
  RiLayoutColumnLine,
  RiListCheck2,
  RiPencilLine,
  RiTimeLine,
} from "@remixicon/react";
import { motion } from "motion/react";
import { memo, useDeferredValue, useMemo, useState } from "react";

import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/buttons/button-group";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { ComboBox, ComboBoxItem } from "@/components/base/combobox/combobox";
import { SearchField } from "@/components/base/search-field/search-field";
import { studyApi } from "@/lib/api";
import {
  courseAccentColor,
  extractDatePart,
  formatThaiDateShort,
  formatThaiFullDate,
  taskTypeLabel,
} from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type { TaskOverviewItem, TasksResponse } from "@/lib/types";

type TasksViewMode = "list" | "board";

const VIEW_STORAGE_KEY = "study-os-tasks-view-v1";

function loadTasksViewMode(): TasksViewMode {
  try {
    const saved = localStorage.getItem(VIEW_STORAGE_KEY);
    return saved === "board" ? "board" : "list";
  } catch {
    return "list";
  }
}

interface TasksTabProps {
  data: TasksResponse | null;
  activeCourseFilter: string | null;
  onChangeCourseFilter: (code: string | null) => void;
  onEditTask: (task: TaskOverviewItem) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

interface KanbanColumnProps {
  title: string;
  dotColor: string;
  badgeClass: string;
  icon: typeof RiTimeLine;
  items: TaskOverviewItem[];
  togglingId: string | null;
  emptyLabel: string;
  onToggle: (t: TaskOverviewItem) => void;
  onEdit: (t: TaskOverviewItem) => void;
  onDelete: (t: TaskOverviewItem) => void;
}

const KanbanColumn = memo(function KanbanColumn({
  title,
  dotColor,
  badgeClass,
  icon: Icon,
  items,
  togglingId,
  emptyLabel,
  onToggle,
  onEdit,
  onDelete,
}: KanbanColumnProps) {
  const locale = useLocale();
  const [colRef] = useAutoAnimate<HTMLDivElement>({
    duration: 210,
    easing: "ease-out",
  });

  return (
    <div className="bui-cal-tray flex min-h-[220px] flex-col rounded-2xl p-2.5">
      {/* Column Header (Kibo / Linear style) */}
      <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: dotColor }}
          />
          <Icon className="h-3.5 w-3.5 opacity-70" />
          <h3 className="text-[12.5px] font-semibold tracking-tight">{title}</h3>
        </div>
        <span
          className={`inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${badgeClass}`}
        >
          <NumberFlow value={items.length} />
        </span>
      </div>

      {/* Cards Stack */}
      <div ref={colRef} className="flex flex-1 flex-col gap-2">
        {items.length === 0 ? (
          <div
            className="flex flex-1 items-center justify-center rounded-xl border border-dashed py-8 text-center text-[11.5px]"
            style={{
              borderColor: "var(--bui-cal-border)",
              color: "var(--text-tertiary)",
            }}
          >
            {emptyLabel}
          </div>
        ) : (
          items.map((t) => {
            const isDone = t.status === "done";
            const accent = t.course_code ? courseAccentColor(t.course_code) : null;
            return (
              <div
                key={t.id}
                className="bui-cal-cell is-current group rounded-xl p-3"
              >
                <div className="flex items-start gap-2.5">
                  <div className="pt-0.5">
                    <Checkbox
                      size="md"
                      isSelected={isDone}
                      isDisabled={togglingId === t.id}
                      onChange={() => onToggle(t)}
                      aria-label={`สลับสถานะ ${t.title}`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {t.course_code && accent ? (
                        <span
                          className="rounded-md px-1.5 py-0.5 font-mono text-[10.5px] font-semibold"
                          style={{
                            background: `${accent}22`,
                            color: accent,
                          }}
                        >
                          {t.course_code}
                        </span>
                      ) : null}
                      <span
                        className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium"
                        style={{
                          background: "var(--bui-cal-subcard)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {taskTypeLabel(t.type)}
                      </span>
                      {t.weight_pct !== null ? (
                        <span className="bui-cal-pill rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                          {t.weight_pct}%
                        </span>
                      ) : null}
                    </div>

                    <div
                      className={`mt-1.5 text-[13px] leading-snug font-medium ${
                        isDone ? "line-through opacity-55" : ""
                      }`}
                    >
                      {t.title}
                    </div>

                    {t.notes ? (
                      <p
                        className="mt-1 line-clamp-2 text-[11px] leading-relaxed"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {t.notes}
                      </p>
                    ) : null}

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div
                        className="flex items-center gap-1 text-[11px] tabular-nums"
                        style={{
                          color:
                            !isDone && t.is_overdue
                              ? "var(--danger)"
                              : !isDone &&
                                  t.days_remaining !== null &&
                                  t.days_remaining <= 3
                                ? "var(--warning)"
                                : "var(--text-tertiary)",
                        }}
                      >
                        {t.due_at ? (
                          <>
                            <RiCalendarLine className="h-3 w-3 shrink-0" />
                            <span>
                              {formatThaiDateShort(
                                extractDatePart(t.due_at),
                                locale,
                              )}
                            </span>
                            {!isDone && t.days_remaining !== null ? (
                              <span className="font-semibold">
                                ·{" "}
                                {t.is_overdue
                                  ? tx(locale, "เกินกำหนด", "Overdue")
                                  : t.days_remaining === 0
                                    ? tx(locale, "วันนี้", "Today")
                                    : tx(
                                        locale,
                                        `อีก ${t.days_remaining} วัน`,
                                        `${t.days_remaining}d left`,
                                      )}
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span>{tx(locale, "ไม่มีกำหนดส่ง", "No due date")}</span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition-opacity group-hover:opacity-100">
                        <Button
                          variant="ghost"
                          size="xs"
                          iconOnly
                          leadingIcon={RiPencilLine}
                          aria-label={`แก้ไข ${t.title}`}
                          onClick={() => onEdit(t)}
                        />
                        <Button
                          variant="ghost"
                          size="xs"
                          iconOnly
                          leadingIcon={RiDeleteBinLine}
                          aria-label={`ลบ ${t.title}`}
                          onClick={() => onDelete(t)}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});

export const TasksTab = memo(function TasksTab({
  data,
  activeCourseFilter,
  onChangeCourseFilter,
  onEditTask,
  onRefresh,
  onToast,
}: TasksTabProps) {
  const locale = useLocale();
  const [filter, setFilter] = useState<"all" | "todo" | "done">("all");
  const [viewMode, setViewMode] = useState<TasksViewMode>(loadTasksViewMode);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [listRef] = useAutoAnimate<HTMLDivElement>({
    duration: 200,
    easing: "ease-out",
  });

  const handleViewModeChange = (next: TasksViewMode) => {
    setViewMode(next);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const courseOptions = useMemo(() => {
    const base = [
      { id: "__all__", name: tx(locale, "ทุกวิชา (ทั้งหมด)", "All Courses") },
    ];
    if (!data) return base;
    for (const c of data.courses) {
      base.push({ id: c.code, name: `${c.code} · ${c.name}` });
    }
    return base;
  }, [data, locale]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = deferredSearch.trim().toLowerCase();
    return data.tasks.filter((t) => {
      if (viewMode === "list") {
        if (filter === "todo" && t.status === "done") return false;
        if (filter === "done" && t.status !== "done") return false;
      }
      if (activeCourseFilter && t.course_code !== activeCourseFilter) return false;
      if (!q) return true;
      return `${t.title} ${t.course_code ?? ""} ${t.project_id ?? ""} ${t.notes ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [data, viewMode, filter, activeCourseFilter, deferredSearch]);

  const boardColumns = useMemo(() => {
    const urgent: TaskOverviewItem[] = [];
    const open: TaskOverviewItem[] = [];
    const done: TaskOverviewItem[] = [];
    for (const t of filtered) {
      if (t.status === "done") {
        done.push(t);
      } else if (
        t.is_overdue ||
        (t.days_remaining !== null && t.days_remaining <= 3)
      ) {
        urgent.push(t);
      } else {
        open.push(t);
      }
    }
    return { urgent, open, done };
  }, [filtered]);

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
          ? tx(locale, `ทำเครื่องหมายเสร็จแล้ว: ${t.title}`, `Completed: ${t.title}`)
          : tx(locale, `เปลี่ยนกลับเป็นรอดำเนินการ`, `Reopened: ${t.title}`),
        "success",
      );
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message
          : tx(locale, "สลับสถานะไม่สำเร็จ", "Failed to toggle task"),
        "error",
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (t: TaskOverviewItem) => {
    if (!window.confirm(tx(locale, `ลบงาน "${t.title}" หรือไม่?`, `Delete "${t.title}"?`)))
      return;
    try {
      await studyApi.deleteTask(t.id);
      onToast(tx(locale, `ลบงาน "${t.title}" แล้ว`, `Deleted "${t.title}"`), "success");
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message
          : tx(locale, "ลบงานไม่สำเร็จ", "Failed to delete task"),
        "error",
      );
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar: View Switcher (Motion Sliding Pill) + Status Filter + Course ComboBox + SearchField */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Motion-Primitives Shared-Layout View Switcher (List / Board) */}
          <div
            role="tablist"
            aria-label={tx(locale, "รูปแบบการแสดงผล", "Task view mode")}
            className="bui-cal-tray relative inline-flex items-center rounded-xl p-1"
          >
            {(
              [
                {
                  id: "list" as const,
                  label: tx(locale, "รายการ", "List"),
                  icon: RiListCheck2,
                },
                {
                  id: "board" as const,
                  label: tx(locale, "บอร์ด", "Board"),
                  icon: RiLayoutColumnLine,
                },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const isActive = viewMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleViewModeChange(opt.id)}
                  className="relative inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors"
                  style={{
                    color: isActive
                      ? "var(--text-primary)"
                      : "var(--text-secondary)",
                  }}
                >
                  {isActive ? (
                    <motion.span
                      layoutId="tasks-view-active-pill"
                      transition={{
                        type: "spring",
                        stiffness: 460,
                        damping: 36,
                      }}
                      className="bui-cal-cell is-current absolute inset-0 rounded-lg"
                    />
                  ) : null}
                  <Icon className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {viewMode === "list" ? (
            <ButtonGroup
              size="small"
              aria-label={tx(locale, "กรองสถานะงาน", "Filter tasks by status")}
            >
              <ButtonGroupItem
                size="small"
                selected={filter === "all"}
                onClick={() => setFilter("all")}
              >
                {tx(locale, "ทั้งหมด", "All")}
              </ButtonGroupItem>
              <ButtonGroupItem
                size="small"
                selected={filter === "todo"}
                onClick={() => setFilter("todo")}
              >
                {tx(locale, "ยังไม่เสร็จ", "Open")}
              </ButtonGroupItem>
              <ButtonGroupItem
                size="small"
                selected={filter === "done"}
                onClick={() => setFilter("done")}
              >
                {tx(locale, "เสร็จแล้ว", "Done")}
              </ButtonGroupItem>
            </ButtonGroup>
          ) : null}
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="w-full sm:w-56">
            <ComboBox
              aria-label={tx(locale, "กรองตามรายวิชา", "Filter by course")}
              placeholder={tx(locale, "กรองตามรายวิชา...", "Filter by course...")}
              size="small"
              defaultItems={courseOptions}
              selectedKey={activeCourseFilter ?? "__all__"}
              onSelectionChange={(key) => {
                if (!key || key === "__all__") onChangeCourseFilter(null);
                else onChangeCourseFilter(String(key));
              }}
            >
              {(item) => (
                <ComboBoxItem id={item.id} textValue={item.name}>
                  {item.name}
                </ComboBoxItem>
              )}
            </ComboBox>
          </div>

          <div className="w-full sm:w-64">
            <SearchField
              aria-label={tx(locale, "ค้นหางาน รหัสวิชา", "Search tasks")}
              placeholder={tx(
                locale,
                "ค้นหางาน รหัสวิชา โปรเจกต์...",
                "Search task, course, or project...",
              )}
              size="small"
              value={search}
              onChange={setSearch}
            />
          </div>
        </div>
      </div>

      {/* Quick Course Filter Pills + Animated NumberFlow Count */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeCourseFilter(null)}
            className={`course-pill px-3 py-1 text-xs ${
              activeCourseFilter === null ? "active" : ""
            }`}
          >
            {tx(locale, "ทุกวิชา", "All Courses")}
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
          className="inline-flex items-center gap-1 text-xs tabular-nums"
          style={{ color: "var(--text-secondary)" }}
        >
          <span>{tx(locale, "แสดง", "Showing")}</span>
          <NumberFlow value={filtered.length} className="font-semibold" />
          <span>{tx(locale, "รายการ", "items")}</span>
        </span>
      </div>

      {/* Kanban Board View (Kibo / Linear 3-Column Layout) */}
      {viewMode === "board" ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <KanbanColumn
            title={tx(locale, "ด่วน / เกินกำหนด", "Urgent & Overdue")}
            dotColor="#f43f5e"
            badgeClass="bui-feed-icon--pink"
            icon={RiErrorWarningLine}
            items={boardColumns.urgent}
            togglingId={togglingId}
            emptyLabel={tx(locale, "ไม่มีงานด่วนหรือเกินกำหนด", "No urgent tasks")}
            onToggle={(t) => void handleToggle(t)}
            onEdit={onEditTask}
            onDelete={(t) => void handleDelete(t)}
          />
          <KanbanColumn
            title={tx(locale, "รอดำเนินการ", "To Do")}
            dotColor="#2563eb"
            badgeClass="bui-feed-icon--blue"
            icon={RiTimeLine}
            items={boardColumns.open}
            togglingId={togglingId}
            emptyLabel={tx(locale, "ไม่มีงานที่กำลังรอทำ", "No open tasks")}
            onToggle={(t) => void handleToggle(t)}
            onEdit={onEditTask}
            onDelete={(t) => void handleDelete(t)}
          />
          <KanbanColumn
            title={tx(locale, "เสร็จแล้ว", "Done")}
            dotColor="#65a30d"
            badgeClass="bui-feed-icon--lime"
            icon={RiCheckDoubleLine}
            items={boardColumns.done}
            togglingId={togglingId}
            emptyLabel={tx(locale, "ยังไม่มีงานที่ทำเสร็จ", "No completed tasks yet")}
            onToggle={(t) => void handleToggle(t)}
            onEdit={onEditTask}
            onDelete={(t) => void handleDelete(t)}
          />
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="mac-card p-8 text-center text-xs"
          style={{ color: "var(--text-tertiary)" }}
        >
          {tx(locale, "ไม่มีรายการในหมวดนี้", "No items in this view")}
        </div>
      ) : (
        /* Smooth AutoAnimated List View */
        <div ref={listRef} className="space-y-2.5">
          {filtered.map((t) => {
            const isDone = t.status === "done";
            return (
              <div
                key={t.id}
                className="mac-card mac-card-interactive flex items-center justify-between gap-3 p-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Checkbox
                    size="md"
                    isSelected={isDone}
                    isDisabled={togglingId === t.id}
                    onChange={() => void handleToggle(t)}
                    aria-label={`สลับสถานะ ${t.title}`}
                  />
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
                          · {tx(locale, "กำหนดส่ง", "Due")}{" "}
                          {formatThaiFullDate(extractDatePart(t.due_at))}
                        </span>
                      ) : null}
                      {t.weight_pct !== null ? (
                        <span className="tabular-nums">· {t.weight_pct}%</span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="hidden sm:inline-flex">
                    <Chip
                      variant="caption"
                      color={isDone ? "lime" : t.is_overdue ? "rose" : "gray"}
                    >
                      {isDone
                        ? tx(locale, "เสร็จแล้ว", "Done")
                        : t.is_overdue
                          ? tx(locale, "เกินกำหนด", "Overdue")
                          : tx(locale, "รอดำเนินการ", "Open")}
                    </Chip>
                  </span>
                  <Button
                    variant="ghost"
                    size="xs"
                    iconOnly
                    leadingIcon={RiPencilLine}
                    aria-label={`แก้ไข ${t.title}`}
                    onClick={() => onEditTask(t)}
                  />
                  <Button
                    variant="ghost"
                    size="xs"
                    iconOnly
                    leadingIcon={RiDeleteBinLine}
                    aria-label={`ลบ ${t.title}`}
                    onClick={() => void handleDelete(t)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
