import { createDateInputController } from "@ui-sdk/react/date-input";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckListIcon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";

import { GlassButton } from "@/components/liquid-glass";
import { Switch } from "@/components/liquid-glass/controls/Switch";
import { GlassDateReel } from "@/components/liquid-glass/glass-date-reel";
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogIcon,
  GlassDialogTitle,
} from "@/components/liquid-glass/glass-dialog";
import { GlassInput, GlassInputError } from "@/components/liquid-glass/glass-input";
import { GlassSelect } from "@/components/liquid-glass/glass-select";
import { toast } from "@/components/liquid-glass/glass-toast";
import { studyApi } from "@/lib/api";
import {
  addDaysToDate,
  bangkokIsoToDateReel,
  dateReelToBangkokIso,
  taskTypeLabel,
} from "@/lib/format";
import type {
  CourseListItem,
  ProjectWithOpenTasks,
  TaskOverviewItem,
  TaskPriority,
  TaskStatus,
  TaskType,
} from "@/lib/types";

const TASK_TYPE_OPTIONS: Array<{ value: TaskType; label: string }> = [
  { value: "assignment", label: `${taskTypeLabel("assignment")} (Assignment)` },
  { value: "homework", label: `${taskTypeLabel("homework")} (Homework)` },
  { value: "quiz", label: `${taskTypeLabel("quiz")} (Quiz)` },
  { value: "exam", label: `${taskTypeLabel("exam")} (Exam)` },
  { value: "project", label: `${taskTypeLabel("project")} (Project)` },
  { value: "reading", label: `${taskTypeLabel("reading")} (Reading)` },
  { value: "reminder", label: `${taskTypeLabel("reminder")} (Reminder)` },
];

const PRIORITY_OPTIONS: Array<{ value: TaskPriority; label: string }> = [
  { value: "low", label: "ต่ำ (Low)" },
  { value: "medium", label: "ปกติ (Medium)" },
  { value: "high", label: "สูง (High)" },
  { value: "critical", label: "วิกฤต (Critical)" },
];

interface TaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
  courses: CourseListItem[];
  projects: ProjectWithOpenTasks[];
  editingTask?: TaskOverviewItem | null;
  defaultCourseCode?: string | null;
  defaultType?: TaskType;
  onSaved: () => Promise<void> | void;
}

export function TaskDialog({
  open,
  onOpenChange,
  today,
  courses,
  projects,
  editingTask = null,
  defaultCourseCode = null,
  defaultType = "assignment",
  onSaved,
}: TaskDialogProps) {
  const [dateController] = useState(createDateInputController);
  const [title, setTitle] = useState("");
  const [titleError, setTitleError] = useState<string | null>(null);
  const [type, setType] = useState<TaskType>(defaultType);
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [courseCode, setCourseCode] = useState<string | null>(defaultCourseCode);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [hasDueDate, setHasDueDate] = useState(true);
  const [dueReel, setDueReel] = useState<string | null>(`${today}T23:55`);
  const [weightPct, setWeightPct] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitleError(null);
    if (editingTask) {
      setTitle(editingTask.title);
      setType(editingTask.type);
      setPriority(editingTask.priority);
      setStatus(editingTask.status);
      setCourseCode(editingTask.course_code);
      setProjectId(editingTask.project_id);
      const reel = bangkokIsoToDateReel(editingTask.due_at);
      setHasDueDate(Boolean(reel));
      const nextReel = reel ?? `${today}T23:55`;
      setDueReel(nextReel);
      dateController.setValue(nextReel);
      setWeightPct(
        editingTask.weight_pct !== null ? String(editingTask.weight_pct) : "",
      );
      setNotes(editingTask.notes ?? "");
    } else {
      setTitle("");
      setType(defaultType);
      setPriority("medium");
      setStatus("todo");
      setCourseCode(defaultCourseCode ?? null);
      setProjectId(null);
      setHasDueDate(true);
      const initialReel = `${today}T23:55`;
      setDueReel(initialReel);
      dateController.setValue(initialReel);
      setWeightPct("");
      setNotes("");
    }
  }, [open, editingTask, today, defaultCourseCode, defaultType, dateController]);

  const courseOptions = [
    { value: "__none__", label: "ไม่ระบุวิชา" },
    ...courses.map((c) => ({
      value: c.code,
      label: `${c.code} · ${c.name}`,
    })),
  ];

  const projectOptions = [
    { value: "__none__", label: "ไม่ระบุโปรเจกต์" },
    ...projects.map((p) => ({
      value: p.id,
      label: p.name,
    })),
  ];

  const applyPreset = (val: string) => {
    setHasDueDate(true);
    setDueReel(val);
    dateController.setValue(val);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setTitleError("กรุณากรอกชื่องานหรือสิ่งที่ต้องเตือน");
      return;
    }

    const parsedWeight = weightPct.trim() ? Number(weightPct.trim()) : null;
    if (
      parsedWeight !== null &&
      (Number.isNaN(parsedWeight) || parsedWeight < 0 || parsedWeight > 100)
    ) {
      toast.error("น้ำหนักคะแนนต้องอยู่ระหว่าง 0–100%");
      return;
    }

    const activeReelValue = dateController.getValue() ?? dueReel;
    const dueAt = hasDueDate ? dateReelToBangkokIso(activeReelValue) : null;

    setSubmitting(true);
    try {
      await studyApi.upsertTask({
        ...(editingTask ? { id: editingTask.id } : {}),
        title: trimmed,
        type,
        status,
        priority,
        course_code: courseCode && courseCode !== "__none__" ? courseCode : null,
        project_id: projectId && projectId !== "__none__" ? projectId : null,
        due_at: dueAt,
        weight_pct: parsedWeight,
        notes: notes.trim() || null,
      });
      toast.success(editingTask ? "อัปเดตงานเรียบร้อย" : "เพิ่มงานเรียบร้อย", {
        description: trimmed,
      });
      onOpenChange(false);
      await onSaved();
    } catch (err) {
      toast.error("บันทึกงานไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassDialog open={open} onOpenChange={onOpenChange}>
      <GlassDialogContent className="w-[min(32rem,calc(100%-1.5rem))] max-h-[90dvh]">
        <GlassDialogIcon>
          <HugeiconsIcon icon={CheckListIcon} />
        </GlassDialogIcon>
        <GlassDialogTitle>
          {editingTask ? "แก้ไขงาน / เตือนความจำ" : "เพิ่มงานหรือตั้งเตือนใหม่"}
        </GlassDialogTitle>
        <GlassDialogDescription>
          กำหนดรายละเอียด รายวิชา และวันครบกำหนดตามเวลาไทย (+07:00)
        </GlassDialogDescription>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 py-1">
            <Field name="title" invalid={Boolean(titleError)} className="flex flex-col gap-1.5">
              <FieldLabel className="text-xs font-semibold opacity-75">
                ชื่องาน / รายการเตือน
              </FieldLabel>
              <GlassInput
                size="md"
                required
                placeholder="เช่น HW 07 หรือ เตือนส่งรายงานก่อนเที่ยง"
                clearLabel="ล้างชื่องาน"
                value={title}
                onValueChange={(next) => {
                  setTitle(next);
                  if (titleError) setTitleError(null);
                }}
                className="w-full"
              />
              {titleError ? (
                <GlassInputError match={true} hideAfter={0}>
                  {titleError}
                </GlassInputError>
              ) : null}
            </Field>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <GlassSelect
                label="ประเภท"
                options={TASK_TYPE_OPTIONS}
                value={type}
                onValueChange={(v) => {
                  if (v) setType(v as TaskType);
                }}
                className="w-full"
              />
              <GlassSelect
                label="ความสำคัญ"
                options={PRIORITY_OPTIONS}
                value={priority}
                onValueChange={(v) => {
                  if (v) setPriority(v as TaskPriority);
                }}
                className="w-full"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <GlassSelect
                label="รายวิชา"
                placeholder="เลือกรายวิชา"
                options={courseOptions}
                value={courseCode ?? "__none__"}
                onValueChange={(v) => setCourseCode(v === "__none__" ? null : v)}
                className="w-full"
              />
              <GlassSelect
                label="โปรเจกต์"
                placeholder="เลือกโปรเจกต์"
                options={projectOptions}
                value={projectId ?? "__none__"}
                onValueChange={(v) => setProjectId(v === "__none__" ? null : v)}
                className="w-full"
              />
            </div>

            <div className="rounded-2xl bg-black/[0.04] p-3 dark:bg-white/[0.05]">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold opacity-80">
                  กำหนดวันและเวลาส่ง (+07:00)
                </span>
                <Switch
                  label="ระบุวันส่ง"
                  size="sm"
                  checked={hasDueDate}
                  onChange={setHasDueDate}
                />
              </div>

              {hasDueDate ? (
                <div className="flex flex-col items-center gap-2.5 pt-1">
                  <GlassDateReel
                    aria-label="วันและเวลาครบกำหนด"
                    mode="datetime"
                    locale="th-TH-u-ca-gregory"
                    hourCycle={24}
                    minuteStep={5}
                    controller={dateController}
                    defaultValue={dueReel ?? `${today}T23:55`}
                    onValueChange={(v) => setDueReel(v)}
                    className="max-w-full"
                  />
                  <div className="flex flex-wrap justify-center gap-2">
                    <GlassButton
                      type="button"
                      size="sm"
                      onClick={() => applyPreset(`${today}T23:55`)}
                    >
                      คืนนี้ 23:55
                    </GlassButton>
                    <GlassButton
                      type="button"
                      size="sm"
                      onClick={() => applyPreset(`${addDaysToDate(today, 1)}T09:00`)}
                    >
                      พรุ่งนี้ 09:00
                    </GlassButton>
                    <GlassButton
                      type="button"
                      size="sm"
                      onClick={() => applyPreset(`${addDaysToDate(today, 7)}T23:55`)}
                    >
                      อีก 7 วัน
                    </GlassButton>
                  </div>
                </div>
              ) : (
                <p className="text-xs opacity-65">
                  ไม่กำหนดวันส่ง — รายการจะอยู่ในส่วนงานทั่วไป
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field name="weight_pct" className="flex flex-col gap-1.5">
                <FieldLabel className="text-xs font-semibold opacity-75">
                  น้ำหนักคะแนน (%)
                </FieldLabel>
                <GlassInput
                  size="md"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  placeholder="เช่น 15"
                  clearLabel="ล้างน้ำหนัก"
                  value={weightPct}
                  onValueChange={setWeightPct}
                  className="w-full"
                />
              </Field>

              <Field name="notes" className="flex flex-col gap-1.5 sm:col-span-2">
                <FieldLabel className="text-xs font-semibold opacity-75">
                  โน้ตเพิ่มเติม
                </FieldLabel>
                <GlassInput
                  size="md"
                  placeholder="รายละเอียดเพิ่มเติม (ไม่บังคับ)"
                  clearLabel="ล้างโน้ต"
                  value={notes}
                  onValueChange={setNotes}
                  className="w-full"
                />
              </Field>
            </div>
          </div>

          <GlassDialogFooter>
            <GlassDialogClose disabled={submitting}>ยกเลิก</GlassDialogClose>
            <GlassDialogClose type="submit" variant="solid" disabled={submitting}>
              {submitting
                ? "กำลังบันทึก…"
                : editingTask
                  ? "บันทึกการแก้ไข"
                  : "เพิ่มงาน"}
            </GlassDialogClose>
          </GlassDialogFooter>
        </form>
      </GlassDialogContent>
    </GlassDialog>
  );
}
