import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  Delete02Icon,
  Folder01Icon,
  LinkSquare01Icon,
  Notification01Icon,
  PencilEdit02Icon,
  PlusSignIcon,
  Search01Icon,
} from "@hugeicons/core-free-icons";
import { useMemo, useState } from "react";

import {
  GlassBadge,
  GlassButton,
  GlassTabs,
} from "@/components/liquid-glass";
import { Checkbox } from "@/components/liquid-glass/controls/Checkbox";
import {
  createConfirm,
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogIcon,
  GlassDialogTitle,
} from "@/components/liquid-glass/glass-dialog";
import { GlassInput } from "@/components/liquid-glass/glass-input";
import { toast } from "@/components/liquid-glass/glass-toast";
import { studyApi } from "@/lib/api";
import {
  courseBadgeStyle,
  formatRemainingThai,
  formatThaiDateTime,
  isSafeExternalUrl,
  taskTypeLabel,
  URGENT_WINDOW_MS,
} from "@/lib/format";
import type { TaskOverviewItem, TasksResponse, TaskType } from "@/lib/types";

interface TasksTabProps {
  data: TasksResponse | null;
  activeCourseFilter: string | null;
  onChangeCourseFilter: (course: string | null) => void;
  onRefresh: () => Promise<void>;
  onOpenAddTask: (opts?: { courseCode?: string | null; type?: TaskType }) => void;
  onEditTask: (task: TaskOverviewItem) => void;
}

export function TasksTab({
  data,
  activeCourseFilter,
  onChangeCourseFilter,
  onRefresh,
  onOpenAddTask,
  onEditTask,
}: TasksTabProps) {
  const [viewMode, setViewMode] = useState<"all" | "reminders" | "projects">(
    "all",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [askDelete] = useState(() => createConfirm());
  const [deleteLabel, setDeleteLabel] = useState("");

  const filteredTasks = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.tasks.filter((t) => {
      if (activeCourseFilter && t.course_code !== activeCourseFilter) {
        return false;
      }
      if (viewMode === "reminders" && t.type !== "reminder") {
        return false;
      }
      if (viewMode === "projects" && !t.project_id) {
        return false;
      }
      if (!q) return true;
      const hay = `${t.title} ${t.course_code ?? ""} ${t.project_id ?? ""} ${t.notes ?? ""} ${t.type}`.toLowerCase();
      return hay.includes(q);
    });
  }, [data, activeCourseFilter, viewMode, searchQuery]);

  const { urgentTasks, upcomingTasks, doneTasks } = useMemo(() => {
    const urgent: TaskOverviewItem[] = [];
    const upcoming: TaskOverviewItem[] = [];
    const done: TaskOverviewItem[] = [];
    for (const t of filteredTasks) {
      if (t.status === "done") {
        done.push(t);
      } else if (
        t.is_overdue ||
        (t.ms_remaining !== null && t.ms_remaining <= URGENT_WINDOW_MS)
      ) {
        urgent.push(t);
      } else {
        upcoming.push(t);
      }
    }
    return { urgentTasks: urgent, upcomingTasks: upcoming, doneTasks: done };
  }, [filteredTasks]);

  if (!data) {
    return (
      <div className="rounded-[28px] border border-white/40 bg-white/50 p-6 text-sm opacity-70 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/50">
        กำลังโหลดรายการงานและเตือนความจำ…
      </div>
    );
  }

  const handleToggle = async (task: TaskOverviewItem) => {
    setTogglingId(task.id);
    try {
      const res = await studyApi.toggleTask(task.id);
      const isDone = res.task.status === "done";
      toast.success(isDone ? "ติ๊กงานเสร็จแล้ว" : "ย้อนกลับเป็นค้างทำ", {
        description: task.title,
      });
      await onRefresh();
    } catch (err) {
      toast.error("สลับสถานะงานไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (task: TaskOverviewItem) => {
    setDeleteLabel(task.title);
    const confirmed = await askDelete();
    if (!confirmed) return;
    try {
      await studyApi.deleteTask(task.id);
      toast.success("ลบงานเรียบร้อย", { description: task.title });
      await onRefresh();
    } catch (err) {
      toast.error("ลบงานไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const renderTaskRow = (t: TaskOverviewItem) => {
    const isDone = t.status === "done";
    const style = courseBadgeStyle(t.course_code);

    let dueLabel = "ไม่ระบุวันส่ง";
    let dueClass = "opacity-60";
    if (t.due_at) {
      const formatted = formatThaiDateTime(t.due_at);
      if (isDone) {
        dueLabel = `ส่ง ${formatted}`;
        dueClass = "opacity-60";
      } else if (t.is_overdue) {
        dueLabel = `เกินกำหนด · ${formatted}`;
        dueClass =
          "rounded-full bg-rose-500/15 px-2 py-0.5 text-rose-700 dark:text-rose-200 font-semibold";
      } else if (t.ms_remaining !== null && t.ms_remaining <= URGENT_WINDOW_MS) {
        dueLabel = `${formatRemainingThai(t.ms_remaining)} · ${formatted}`;
        dueClass =
          "rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-800 dark:text-amber-200 font-semibold";
      } else if (t.days_remaining !== null) {
        dueLabel = `อีก ${t.days_remaining} วัน · ${formatted}`;
        dueClass = "opacity-75";
      }
    }

    return (
      <div
        key={t.id}
        className={`flex items-start gap-3 rounded-2xl border p-3.5 transition-colors ${
          isDone
            ? "border-black/[0.04] bg-white/35 opacity-65 dark:border-white/[0.05] dark:bg-white/[0.03]"
            : "border-black/[0.06] bg-white/60 dark:border-white/[0.09] dark:bg-white/[0.05]"
        }`}
      >
        <div className="pt-0.5 [&_label]:sr-only">
          <Checkbox
            label={`สลับสถานะ ${t.title}`}
            shape="circle"
            size="md"
            checked={isDone}
            disabled={togglingId === t.id}
            onChange={() => void handleToggle(t)}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-sm font-semibold leading-snug ${isDone ? "line-through opacity-75" : ""}`}
            >
              {t.title}
            </span>
            {t.type === "exam" && t.weight_pct !== null ? (
              <GlassBadge
                className="w-[54px] bg-rose-600 text-white"
                dotColor="#fecdd3"
                speed={0.22}
              >
                {`${t.weight_pct}%`}
              </GlassBadge>
            ) : null}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                t.type === "reminder"
                  ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                  : t.type === "exam"
                    ? "bg-rose-500/15 text-rose-700 dark:text-rose-200"
                    : "bg-current/8 opacity-80"
              }`}
            >
              {t.type === "reminder" ? (
                <HugeiconsIcon icon={Notification01Icon} className="size-3" />
              ) : null}
              {taskTypeLabel(t.type)}
            </span>

            {t.course_code ? (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${style.bg}`}
              >
                {t.course_code}
              </span>
            ) : null}

            {t.project_id ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-200">
                <HugeiconsIcon icon={Folder01Icon} className="size-3" />
                {t.project_id}
              </span>
            ) : null}

            {t.priority === "critical" || t.priority === "high" ? (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                  t.priority === "critical"
                    ? "bg-rose-600 text-white"
                    : "bg-amber-500/20 text-amber-800 dark:text-amber-200"
                }`}
              >
                {t.priority}
              </span>
            ) : null}

            <span className={`text-[11px] tabular-nums ${dueClass}`}>
              {dueLabel}
            </span>

            {t.type !== "exam" && t.weight_pct !== null ? (
              <span className="rounded-full bg-current/8 px-2 py-0.5 text-[11px] font-semibold tabular-nums">
                {t.weight_pct}%
              </span>
            ) : null}
          </div>

          {t.notes ? (
            <p className="mt-1.5 text-xs opacity-70">{t.notes}</p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onEditTask(t)}
            aria-label={`แก้ไข ${t.title}`}
            title="แก้ไข"
            className="grid size-8 cursor-pointer place-items-center rounded-full bg-current/6 opacity-75 transition-colors hover:bg-current/12 hover:opacity-100"
          >
            <HugeiconsIcon icon={PencilEdit02Icon} className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleDelete(t)}
            aria-label={`ลบ ${t.title}`}
            title="ลบ"
            className="grid size-8 cursor-pointer place-items-center rounded-full bg-current/6 opacity-75 transition-colors hover:bg-rose-500/20 hover:text-rose-600 hover:opacity-100 dark:hover:text-rose-300"
          >
            <HugeiconsIcon icon={Delete02Icon} className="size-4" />
          </button>
        </div>
      </div>
    );
  };

  const openTotal = urgentTasks.length + upcomingTasks.length;

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-950 sm:text-3xl dark:text-white">
            งานและเตือนความจำ
          </h1>
          <p className="mt-0.5 text-sm font-medium text-neutral-700/85 dark:text-white/70">
            ค้างทำ {openTotal} รายการ · เสร็จแล้ว {doneTasks.length} รายการ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButton
            size="md"
            icon={<HugeiconsIcon icon={Notification01Icon} />}
            iconPosition="start"
            onClick={() =>
              onOpenAddTask({
                courseCode: activeCourseFilter,
                type: "reminder",
              })
            }
          >
            ตั้งเตือน
          </GlassButton>
          <GlassButton
            size="md"
            material="tinted"
            className="bg-[#007AFF] text-white dark:bg-[#0A84FF]"
            icon={<HugeiconsIcon icon={PlusSignIcon} />}
            iconPosition="start"
            onClick={() =>
              onOpenAddTask({
                courseCode: activeCourseFilter,
                type: "assignment",
              })
            }
          >
            เพิ่มงาน
          </GlassButton>
        </div>
      </div>

      {/* Search & Filter Row */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <GlassInput
          size="md"
          type="search"
          aria-label="ค้นหางาน"
          placeholder="ค้นหางาน รหัสวิชา หรือโน้ต..."
          clearLabel="ล้างคำค้น"
          start={<HugeiconsIcon icon={Search01Icon} />}
          value={searchQuery}
          onValueChange={setSearchQuery}
          className="w-full md:max-w-sm"
        />

        <GlassTabs
          aria-label="มุมมองรายการงาน"
          size="md"
          value={viewMode}
          onValueChange={(v) => {
            if (v === "all" || v === "reminders" || v === "projects") {
              setViewMode(v);
            }
          }}
          options={[
            { value: "all", label: "ทั้งหมด" },
            { value: "reminders", label: "เตือนความจำ" },
            { value: "projects", label: "โปรเจกต์" },
          ]}
        />
      </div>

      {/* Course Filter Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onChangeCourseFilter(null)}
          className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
            activeCourseFilter === null
              ? "bg-neutral-950 text-white shadow-sm dark:bg-white dark:text-neutral-950"
              : "bg-white/55 text-neutral-800 ring-1 ring-black/10 hover:bg-white/80 dark:bg-white/10 dark:text-white/85 dark:ring-white/15"
          }`}
        >
          ทุกวิชา
        </button>
        {data.courses.map((c) => {
          const active = activeCourseFilter === c.code;
          return (
            <button
              key={c.code}
              type="button"
              onClick={() =>
                onChangeCourseFilter(active ? null : c.code)
              }
              className={`cursor-pointer rounded-full px-3.5 py-1.5 font-mono text-xs font-semibold transition-all ${
                active
                  ? "bg-[#007AFF] text-white shadow-sm"
                  : "bg-white/55 text-neutral-800 ring-1 ring-black/10 hover:bg-white/80 dark:bg-white/10 dark:text-white/85 dark:ring-white/15"
              }`}
            >
              {c.code}
            </button>
          );
        })}
      </div>

      {/* Optional Projects summary strip when viewing projects */}
      {viewMode === "projects" && data.projects.length > 0 ? (
        <section className="rounded-[28px] border border-white/45 bg-white/55 p-4 backdrop-blur-xl dark:border-white/12 dark:bg-neutral-900/55">
          <h2 className="mb-3 text-xs font-bold tracking-wide uppercase opacity-70">
            โปรเจกต์ที่กำลังทำ ({data.projects.length})
          </h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {data.projects.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 rounded-2xl bg-white/60 p-3 ring-1 ring-black/[0.06] dark:bg-white/[0.05] dark:ring-white/[0.08]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{p.name}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs opacity-70">
                    {p.course_code ? (
                      <span className="font-mono font-semibold">
                        {p.course_code}
                      </span>
                    ) : null}
                    {p.next_milestone ? (
                      <span>Next: {p.next_milestone}</span>
                    ) : null}
                    {isSafeExternalUrl(p.repo_url) ? (
                      <a
                        href={p.repo_url!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sky-600 hover:underline dark:text-sky-300"
                      >
                        <HugeiconsIcon icon={LinkSquare01Icon} className="size-3" />
                        Repo
                      </a>
                    ) : null}
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-800 tabular-nums dark:text-amber-200">
                  ค้าง {p.open_tasks_count}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Urgent Section */}
      <section className="flex flex-col gap-2.5 rounded-[28px] border border-white/45 bg-white/55 p-5 backdrop-blur-xl dark:border-white/12 dark:bg-neutral-900/55">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold tracking-tight text-amber-700 dark:text-amber-300">
            ด่วน / เกินกำหนด (≤ 72 ชม.)
          </h2>
          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-800 tabular-nums dark:text-amber-200">
            {urgentTasks.length}
          </span>
        </div>
        {urgentTasks.length === 0 ? (
          <p className="py-2 text-xs opacity-65">ไม่มีงานด่วนภายใน 72 ชม.</p>
        ) : (
          <div className="flex flex-col gap-2.5">{urgentTasks.map(renderTaskRow)}</div>
        )}
      </section>

      {/* Upcoming Section */}
      <section className="flex flex-col gap-2.5 rounded-[28px] border border-white/45 bg-white/55 p-5 backdrop-blur-xl dark:border-white/12 dark:bg-neutral-900/55">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold tracking-tight text-neutral-950 dark:text-white">
            กำลังจะถึง
          </h2>
          <span className="rounded-full bg-current/10 px-2.5 py-0.5 text-xs font-bold tabular-nums">
            {upcomingTasks.length}
          </span>
        </div>
        {upcomingTasks.length === 0 ? (
          <p className="py-2 text-xs opacity-65">ไม่มีงานค้างเพิ่มเติม</p>
        ) : (
          <div className="flex flex-col gap-2.5">{upcomingTasks.map(renderTaskRow)}</div>
        )}
      </section>

      {/* Done Collapsible Section */}
      <section className="flex flex-col gap-2.5 rounded-[28px] border border-white/45 bg-white/45 p-5 backdrop-blur-xl dark:border-white/12 dark:bg-neutral-900/45">
        <button
          type="button"
          onClick={() => setShowDone((v) => !v)}
          className="flex w-full cursor-pointer items-center justify-between text-left"
        >
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold tracking-tight text-neutral-950 dark:text-white">
              เสร็จแล้ว
            </h2>
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-200">
              {doneTasks.length}
            </span>
          </div>
          <span className="text-xs font-semibold opacity-65">
            {showDone ? "ซ่อน" : "แสดงรายการ"}
          </span>
        </button>

        {showDone ? (
          doneTasks.length === 0 ? (
            <p className="py-2 text-xs opacity-65">ยังไม่มีงานที่เสร็จแล้ว</p>
          ) : (
            <div className="flex flex-col gap-2.5 pt-1">
              {doneTasks.map(renderTaskRow)}
            </div>
          )
        ) : null}
      </section>

      {/* Delete Task Confirm Dialog */}
      <GlassDialog alert controller={askDelete.controller}>
        <GlassDialogContent>
          <GlassDialogIcon>
            <HugeiconsIcon icon={Alert02Icon} />
          </GlassDialogIcon>
          <GlassDialogTitle>ลบรายการงานนี้หรือไม่?</GlassDialogTitle>
          <GlassDialogDescription>
            “{deleteLabel}” จะถูกลบออกจาก StudyOS อย่างถาวร
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>ยกเลิก</GlassDialogClose>
            <GlassDialogClose variant="solid" value="confirm">
              ลบงาน
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  );
}
