import { Time } from "@internationalized/date";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowRight01Icon,
  Cancel01Icon,
  SparklesIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState } from "react";

import { TimeField } from "@/components/base/time-field/time-field";
import { DateReel } from "@/components/DateReel";
import { studyApi } from "@/lib/api";
import {
  addMinutesHHMM,
  courseShortName,
  sessionStatusLabel,
  taskTypeLabel,
} from "@/lib/format";
import type {
  CourseListItem,
  SessionStatus,
  TaskOverviewItem,
  TaskPriority,
  TaskType,
} from "@/lib/types";

export type QuickModalMode = "task" | "session";

interface QuickAddModalProps {
  open: boolean;
  initialMode: QuickModalMode;
  initialDate: string;
  initialTaskType?: TaskType;
  today: string;
  courses: CourseListItem[];
  editingTask?: TaskOverviewItem | null;
  onClose: () => void;
  onSaved: (createdDate: string, message: string) => Promise<void> | void;
  onError: (message: string) => void;
}

const TASK_TYPES: TaskType[] = [
  "assignment",
  "homework",
  "quiz",
  "exam",
  "project",
  "reading",
  "reminder",
];

const SESSION_STATUSES: SessionStatus[] = [
  "class",
  "makeup",
  "exam",
  "self_study",
  "no_class",
];

export function QuickAddModal({
  open,
  initialMode,
  initialDate,
  initialTaskType = "assignment",
  today,
  courses,
  editingTask = null,
  onClose,
  onSaved,
  onError,
}: QuickAddModalProps) {
  const [mode, setMode] = useState<QuickModalMode>(initialMode);
  const [courseCode, setCourseCode] = useState<string>(courses[0]?.code ?? "");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(initialDate || today);
  const [time, setTime] = useState("09:30");
  const [taskType, setTaskType] = useState<TaskType>("assignment");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [weightPct, setWeightPct] = useState("");
  const [notes, setNotes] = useState("");
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>("class");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "done">("idle");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setSaveState("idle");
    if (editingTask) {
      setMode("task");
      setCourseCode(editingTask.course_code ?? "");
      setTitle(editingTask.title);
      setDate(editingTask.due_at ? editingTask.due_at.slice(0, 10) : initialDate || today);
      setTime(editingTask.due_at ? editingTask.due_at.slice(11, 16) : "23:59");
      setTaskType(editingTask.type);
      setPriority(editingTask.priority);
      setWeightPct(editingTask.weight_pct !== null ? String(editingTask.weight_pct) : "");
      setNotes(editingTask.notes ?? "");
    } else {
      setMode(initialMode);
      setCourseCode(courses[0]?.code ?? "");
      setTitle("");
      setDate(initialDate || today);
      setTime(initialMode === "task" ? "23:59" : "09:30");
      setTaskType(initialTaskType);
      setPriority(initialTaskType === "reminder" ? "high" : "medium");
      setWeightPct("");
      setNotes("");
      setSessionStatus("class");
    }
    const id = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(id);
  }, [open, initialMode, initialDate, initialTaskType, today, courses, editingTask]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }

    if (mode === "session" && !courseCode) {
      onError("กรุณาเลือกรายวิชาสำหรับคาบเรียน");
      return;
    }

    const parsedWeight = weightPct.trim() ? Number(weightPct.trim()) : null;
    if (
      parsedWeight !== null &&
      (Number.isNaN(parsedWeight) || parsedWeight < 0 || parsedWeight > 100)
    ) {
      onError("น้ำหนักคะแนนต้องอยู่ระหว่าง 0–100%");
      return;
    }

    setSaveState("saving");
    try {
      if (mode === "task") {
        await studyApi.upsertTask({
          ...(editingTask ? { id: editingTask.id, status: editingTask.status } : { status: "todo" }),
          title: trimmed,
          type: taskType,
          priority,
          course_code: courseCode || null,
          due_at: `${date}T${time}:00+07:00`,
          weight_pct: parsedWeight,
          notes: notes.trim() || null,
        });
      } else {
        await studyApi.upsertSession({
          course_code: courseCode,
          date,
          start_time: time,
          end_time: addMinutesHHMM(time, 90),
          title: trimmed,
          status: sessionStatus,
          override_note: notes.trim() || null,
        });
      }

      setSaveState("done");
      const msg = editingTask
        ? `อัปเดตงาน "${trimmed}" แล้ว`
        : mode === "task"
          ? `เพิ่มงาน "${trimmed}" แล้ว`
          : `เพิ่มคาบ "${trimmed}" แล้ว`;
      await onSaved(date, msg);
      window.setTimeout(() => {
        onClose();
        setSaveState("idle");
      }, 360);
    } catch (err) {
      setSaveState("idle");
      onError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
    }
  };

  return (
    <div
      id="modalBackdrop"
      className="mac-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-modal-title"
        className="glass-dialog-panel max-h-[92dvh] w-full max-w-lg overflow-y-auto p-5 md:p-6"
      >
        {/* Header */}
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-xl"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
            >
              <HugeiconsIcon icon={SparklesIcon} className="h-4 w-4" />
            </span>
            <div>
              <h3 id="quick-modal-title" className="text-base leading-tight font-bold">
                {editingTask
                  ? "แก้ไขงาน / เดดไลน์"
                  : mode === "task"
                    ? "เพิ่มงานใหม่"
                    : "เพิ่มคาบเรียนใหม่"}
              </h3>
              <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
                GlassDialog · GlassDateReel · GlassActionButton
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="mac-btn-glass flex h-8 w-8 items-center justify-center"
            aria-label="ปิดหน้าต่าง"
          >
            <HugeiconsIcon icon={Cancel01Icon} className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher (hidden when editing existing task) */}
        {!editingTask ? (
          <div className="glass-segmented mb-4" role="tablist">
            <div
              className="glass-segmented-lens"
              aria-hidden="true"
              style={{
                transform: mode === "task" ? "translateX(0%)" : "translateX(100%)",
              }}
            />
            <button
              type="button"
              role="tab"
              aria-selected={mode === "task"}
              onClick={() => {
                setMode("task");
                setTime("23:59");
              }}
              className={`glass-segmented-btn ${mode === "task" ? "active" : ""}`}
            >
              เพิ่มงาน / เดดไลน์
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "session"}
              onClick={() => {
                setMode("session");
                if (!courseCode && courses[0]) setCourseCode(courses[0].code);
                setTime("09:30");
              }}
              className={`glass-segmented-btn ${mode === "session" ? "active" : ""}`}
            >
              เพิ่มคาบเรียน
            </button>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Course Glass Pills */}
          <div>
            <label
              className="mb-2 block text-xs font-semibold"
              style={{ color: "var(--text-secondary)" }}
            >
              รายวิชา
            </label>
            <div className="flex flex-wrap gap-2">
              {mode === "task" ? (
                <button
                  type="button"
                  onClick={() => setCourseCode("")}
                  className={`course-pill px-3 py-1.5 text-xs ${courseCode === "" ? "active" : ""}`}
                >
                  ทั่วไป
                </button>
              ) : null}
              {courses.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setCourseCode(c.code)}
                  className={`course-pill px-3 py-1.5 text-xs ${courseCode === c.code ? "active" : ""}`}
                >
                  {courseShortName(c.code, c.name)}
                </button>
              ))}
            </div>
          </div>

          {/* GlassInput + Droplet Clear Button */}
          <div>
            <label
              htmlFor="quick-modal-name"
              className="mb-1.5 block text-xs font-semibold"
              style={{ color: "var(--text-secondary)" }}
            >
              {mode === "task" ? "ชื่องาน / เดดไลน์" : "หัวข้อคาบเรียน"}
            </label>
            <div className="relative flex items-center">
              <input
                ref={inputRef}
                id="quick-modal-name"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  mode === "task"
                    ? "เช่น สรุปแนวข้อสอบ S01–S16 หรือ ส่ง Lab 3"
                    : "เช่น Lecture 15: Integration Testing"
                }
                className="mac-input w-full py-2.5 pr-10 pl-3.5 text-sm"
              />
              <button
                type="button"
                onClick={() => {
                  setTitle("");
                  inputRef.current?.focus();
                }}
                className={`droplet-clear absolute right-2 flex h-6 w-6 items-center justify-center rounded-full ${
                  title.length === 0 ? "is-hidden" : ""
                }`}
                style={{
                  background: "var(--bg-card-hover)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-secondary)",
                }}
                aria-label="ล้างข้อความ"
              >
                <HugeiconsIcon icon={Cancel01Icon} className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Interactive 60fps GlassDateReel + Precise BoardUI TimeField (24h segments) */}
          <DateReel
            date={date}
            time={time}
            anchorIso={date || today}
            onChange={(nextDate, nextTime) => {
              setDate(nextDate);
              setTime(nextTime);
            }}
          />

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <TimeField
              label={mode === "task" ? "เวลากำหนดส่ง (พิมพ์ละเอียด 24 ชม.)" : "เวลาเริ่มคาบ (24 ชม.)"}
              size="small"
              hourCycle={24}
              value={(() => {
                const [hh, mm] = (time || "09:30").split(":").map(Number);
                return new Time(
                  Number.isFinite(hh) ? Math.min(23, Math.max(0, hh)) : 9,
                  Number.isFinite(mm) ? Math.min(59, Math.max(0, mm)) : 30,
                );
              })()}
              onChange={(val) => {
                if (!val) return;
                setTime(
                  `${String(val.hour).padStart(2, "0")}:${String(val.minute).padStart(2, "0")}`,
                );
              }}
            />
            <div>
              <label
                className="mb-1 block text-xs font-semibold"
                style={{ color: "var(--text-secondary)" }}
              >
                วันที่เลือก (YYYY-MM-DD)
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => {
                  if (e.target.value) setDate(e.target.value);
                }}
                className="mac-input h-8 w-full px-3 text-xs"
              />
            </div>
          </div>

          {/* Compact Details Row */}
          {mode === "task" ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div>
                <label
                  className="mb-1 block text-[11px] font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  ประเภท
                </label>
                <select
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value as TaskType)}
                  className="mac-input w-full px-3 py-2 text-xs"
                >
                  {TASK_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {taskTypeLabel(t)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  className="mb-1 block text-[11px] font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  น้ำหนัก (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={weightPct}
                  onChange={(e) => setWeightPct(e.target.value)}
                  placeholder="เช่น 10"
                  className="mac-input w-full px-3 py-2 text-xs"
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label
                  className="mb-1 block text-[11px] font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  โน้ตสั้นๆ
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ไม่บังคับ"
                  className="mac-input w-full px-3 py-2 text-xs"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  className="mb-1 block text-[11px] font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  สถานะคาบ
                </label>
                <select
                  value={sessionStatus}
                  onChange={(e) => setSessionStatus(e.target.value as SessionStatus)}
                  className="mac-input w-full px-3 py-2 text-xs"
                >
                  {SESSION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {sessionStatusLabel(st)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  className="mb-1 block text-[11px] font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  หมายเหตุ
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ห้องเรียน / เหตุผล"
                  className="mac-input w-full px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="mac-btn-glass px-4 py-2 text-xs font-semibold"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saveState !== "idle"}
              className={`mac-btn-primary glass-action-btn px-5 py-2 text-xs font-semibold ${
                saveState === "saving"
                  ? "is-saving"
                  : saveState === "done"
                    ? "is-done"
                    : ""
              }`}
            >
              <span>
                {saveState === "saving"
                  ? "กำลังบันทึก…"
                  : saveState === "done"
                    ? "บันทึกแล้ว ✓"
                    : "บันทึก"}
              </span>
              <span className="action-droplet">
                <HugeiconsIcon
                  icon={saveState === "done" ? Tick02Icon : ArrowRight01Icon}
                  className="h-3.5 w-3.5"
                />
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
