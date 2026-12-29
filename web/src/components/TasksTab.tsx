import { RiDeleteBinLine, RiPencilLine } from "@remixicon/react";
import { memo, useDeferredValue, useMemo, useState } from "react";

import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/buttons/button-group";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { ComboBox, ComboBoxItem } from "@/components/base/combobox/combobox";
import { SearchField } from "@/components/base/search-field/search-field";
import { studyApi } from "@/lib/api";
import {
  extractDatePart,
  formatThaiFullDate,
  taskTypeLabel,
} from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type { TaskOverviewItem, TasksResponse } from "@/lib/types";

interface TasksTabProps {
  data: TasksResponse | null;
  activeCourseFilter: string | null;
  onChangeCourseFilter: (code: string | null) => void;
  onEditTask: (task: TaskOverviewItem) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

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
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [togglingId, setTogglingId] = useState<string | null>(null);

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
      if (filter === "todo" && t.status === "done") return false;
      if (filter === "done" && t.status !== "done") return false;
      if (activeCourseFilter && t.course_code !== activeCourseFilter) return false;
      if (!q) return true;
      return `${t.title} ${t.course_code ?? ""} ${t.project_id ?? ""} ${t.notes ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [data, filter, activeCourseFilter, deferredSearch]);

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
        "success",
      );
      await onRefresh();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "สลับสถานะไม่สำเร็จ",
        "error",
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (t: TaskOverviewItem) => {
    if (!window.confirm(`ลบงาน "${t.title}" หรือไม่?`)) return;
    try {
      await studyApi.deleteTask(t.id);
      onToast(`ลบงาน "${t.title}" แล้ว`, "success");
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ลบงานไม่สำเร็จ", "error");
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Filter (BoardUI ButtonGroup) + Course ComboBox + SearchField */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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

      {/* Quick Course Filter Pills + Count */}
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
        <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
          {tx(
            locale,
            `แสดง ${filtered.length} รายการ`,
            `Showing ${filtered.length} items`,
          )}
        </span>
      </div>

      {/* Task Rows with BoardUI Checkbox + Chip + Buttons */}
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
                          · กำหนดส่ง{" "}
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
                        ? "เสร็จแล้ว"
                        : t.is_overdue
                          ? "เกินกำหนด"
                          : "รอดำเนินการ"}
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
