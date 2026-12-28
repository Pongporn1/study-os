import { createDateInputController } from "@ui-sdk/react/date-input";
import { createTimeInputController } from "@ui-sdk/react/time-input";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { HugeiconsIcon } from "@hugeicons/react";
import { Calendar03Icon, SlidersHorizontalIcon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";

import { GlassButton } from "@/components/liquid-glass";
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
import { sessionStatusLabel } from "@/lib/format";
import type {
  AgendaSessionItem,
  CourseListItem,
  SessionStatus,
} from "@/lib/types";

const SESSION_STATUS_OPTIONS: Array<{ value: SessionStatus; label: string }> = [
  { value: "class", label: `${sessionStatusLabel("class")} · เรียนปกติ` },
  { value: "makeup", label: `${sessionStatusLabel("makeup")} · เรียนชดเชย` },
  { value: "exam", label: `${sessionStatusLabel("exam")} · สอบ` },
  { value: "self_study", label: `${sessionStatusLabel("self_study")} · อ่านเอง` },
  { value: "no_class", label: `${sessionStatusLabel("no_class")} · งดคลาส` },
];

interface SessionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
  courses: CourseListItem[];
  onSaved: () => Promise<void> | void;
}

export function SessionDialog({
  open,
  onOpenChange,
  today,
  courses,
  onSaved,
}: SessionDialogProps) {
  const [dateController] = useState(createDateInputController);
  const [startController] = useState(createTimeInputController);
  const [endController] = useState(createTimeInputController);

  const [courseCode, setCourseCode] = useState<string | null>(
    courses[0]?.code ?? null,
  );
  const [status, setStatus] = useState<SessionStatus>("class");
  const [dateVal, setDateVal] = useState<string | null>(today);
  const [startTime, setStartTime] = useState<string | null>("09:30");
  const [endTime, setEndTime] = useState<string | null>("11:00");
  const [title, setTitle] = useState("");
  const [titleError, setTitleError] = useState<string | null>(null);
  const [readings, setReadings] = useState("");
  const [overrideNote, setOverrideNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitleError(null);
    setCourseCode((prev) => prev ?? courses[0]?.code ?? null);
    setStatus("class");
    setDateVal(today);
    setStartTime("09:30");
    setEndTime("11:00");
    dateController.setValue(today);
    startController.setValue("09:30");
    endController.setValue("11:00");
    setTitle("");
    setReadings("");
    setOverrideNote("");
  }, [open, today, courses, dateController, startController, endController]);

  const courseOptions = courses.map((c) => ({
    value: c.code,
    label: `${c.code} · ${c.name}`,
  }));

  const applyTimePreset = (start: string, end: string) => {
    setStartTime(start);
    setEndTime(end);
    startController.setValue(start);
    endController.setValue(end);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!courseCode) {
      toast.error("กรุณาเลือกรายวิชา");
      return;
    }
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitleError("กรุณากรอกหัวข้อคาบเรียน");
      return;
    }

    const finalDate = (dateController.getValue() ?? dateVal ?? today).slice(0, 10);
    const finalStart = (startController.getValue() ?? startTime)?.slice(0, 5) ?? null;
    const finalEnd = (endController.getValue() ?? endTime)?.slice(0, 5) ?? null;

    setSubmitting(true);
    try {
      await studyApi.upsertSession({
        course_code: courseCode,
        date: finalDate,
        status,
        title: trimmedTitle,
        start_time: finalStart,
        end_time: finalEnd,
        readings: readings.trim() || null,
        override_note: overrideNote.trim() || null,
      });
      toast.success("บันทึกคาบเรียนเรียบร้อย", {
        description: `${courseCode} · ${finalDate}`,
      });
      onOpenChange(false);
      await onSaved();
    } catch (err) {
      toast.error("บันทึกคาบเรียนไม่สำเร็จ", {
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
          <HugeiconsIcon icon={Calendar03Icon} />
        </GlassDialogIcon>
        <GlassDialogTitle>เพิ่มหรืออัปเดตคาบเรียน</GlassDialogTitle>
        <GlassDialogDescription>
          เลือกวิชา วันที่ และเวลาเรียนตามเวลาไทย (+07:00)
        </GlassDialogDescription>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 py-1">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <GlassSelect
                label="รายวิชา"
                placeholder="เลือกรายวิชา"
                options={courseOptions}
                value={courseCode}
                onValueChange={setCourseCode}
                className="w-full"
              />
              <GlassSelect
                label="สถานะคาบ"
                options={SESSION_STATUS_OPTIONS}
                value={status}
                onValueChange={(v) => {
                  if (v) setStatus(v as SessionStatus);
                }}
                className="w-full"
              />
            </div>

            <Field name="title" invalid={Boolean(titleError)} className="flex flex-col gap-1.5">
              <FieldLabel className="text-xs font-semibold opacity-75">
                หัวข้อคาบเรียน
              </FieldLabel>
              <GlassInput
                size="md"
                required
                placeholder="เช่น Lecture 15: Joint Distributions"
                clearLabel="ล้างหัวข้อ"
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

            <div className="flex flex-col items-center gap-3 rounded-2xl bg-black/[0.04] p-3 dark:bg-white/[0.05]">
              <span className="self-start text-xs font-semibold opacity-80">
                วันที่เรียน
              </span>
              <GlassDateReel
                aria-label="วันที่เรียน"
                mode="date"
                locale="th-TH-u-ca-gregory"
                controller={dateController}
                defaultValue={today}
                onValueChange={setDateVal}
                className="max-w-full"
              />
              <div className="grid w-full grid-cols-2 gap-3 pt-1">
                <div className="flex flex-col items-center gap-1">
                  <span className="text-xs font-semibold opacity-75">เริ่ม</span>
                  <GlassDateReel
                    aria-label="เวลาเริ่มเรียน"
                    mode="time"
                    hourCycle={24}
                    minuteStep={5}
                    controller={startController}
                    defaultValue="09:30"
                    onValueChange={setStartTime}
                  />
                </div>
                <div className="flex flex-col items-center gap-1">
                  <span className="text-xs font-semibold opacity-75">สิ้นสุด</span>
                  <GlassDateReel
                    aria-label="เวลาสิ้นสุด"
                    mode="time"
                    hourCycle={24}
                    minuteStep={5}
                    controller={endController}
                    defaultValue="11:00"
                    onValueChange={setEndTime}
                  />
                </div>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <GlassButton
                  type="button"
                  size="sm"
                  onClick={() => applyTimePreset("09:30", "11:00")}
                >
                  09:30–11:00
                </GlassButton>
                <GlassButton
                  type="button"
                  size="sm"
                  onClick={() => applyTimePreset("11:00", "12:30")}
                >
                  11:00–12:30
                </GlassButton>
                <GlassButton
                  type="button"
                  size="sm"
                  onClick={() => applyTimePreset("13:00", "16:00")}
                >
                  13:00–16:00
                </GlassButton>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field name="readings" className="flex flex-col gap-1.5">
                <FieldLabel className="text-xs font-semibold opacity-75">
                  เอกสารประกอบ
                </FieldLabel>
                <GlassInput
                  size="md"
                  placeholder="เช่น Handout #12"
                  clearLabel="ล้างเอกสาร"
                  value={readings}
                  onValueChange={setReadings}
                  className="w-full"
                />
              </Field>
              <Field name="override_note" className="flex flex-col gap-1.5">
                <FieldLabel className="text-xs font-semibold opacity-75">
                  หมายเหตุ
                </FieldLabel>
                <GlassInput
                  size="md"
                  placeholder="เหตุผลงดคลาสหรือชดเชย"
                  clearLabel="ล้างหมายเหตุ"
                  value={overrideNote}
                  onValueChange={setOverrideNote}
                  className="w-full"
                />
              </Field>
            </div>
          </div>

          <GlassDialogFooter>
            <GlassDialogClose disabled={submitting}>ยกเลิก</GlassDialogClose>
            <GlassDialogClose type="submit" variant="solid" disabled={submitting}>
              {submitting ? "กำลังบันทึก…" : "บันทึกคาบเรียน"}
            </GlassDialogClose>
          </GlassDialogFooter>
        </form>
      </GlassDialogContent>
    </GlassDialog>
  );
}

interface OverrideSessionDialogProps {
  session: AgendaSessionItem | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void> | void;
}

export function OverrideSessionDialog({
  session,
  onOpenChange,
  onSaved,
}: OverrideSessionDialogProps) {
  const [status, setStatus] = useState<SessionStatus>("no_class");
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!session) return;
    setStatus(session.status);
    setNote(session.override_note ?? "");
    setNoteError(null);
  }, [session]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!session) return;
    const trimmed = note.trim();
    if (!trimmed) {
      setNoteError("กรุณาระบุเหตุผลหรือหมายเหตุการเปลี่ยนสถานะ");
      return;
    }
    setSubmitting(true);
    try {
      await studyApi.overrideSession({
        course_code: session.course_code,
        date: session.date,
        status,
        override_note: trimmed,
      });
      toast.success("เปลี่ยนสถานะคาบเรียนแล้ว", {
        description: `${session.course_code} (${session.date}) → ${sessionStatusLabel(status)}`,
      });
      onOpenChange(false);
      await onSaved();
    } catch (err) {
      toast.error("อัปเดตสถานะไม่สำเร็จ", {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassDialog open={Boolean(session)} onOpenChange={onOpenChange}>
      <GlassDialogContent>
        <GlassDialogIcon>
          <HugeiconsIcon icon={SlidersHorizontalIcon} />
        </GlassDialogIcon>
        <GlassDialogTitle>เปลี่ยนสถานะคาบเรียน</GlassDialogTitle>
        <GlassDialogDescription>
          {session
            ? `${session.course_code} · ${session.date} — ${session.title}`
            : ""}
        </GlassDialogDescription>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <GlassSelect
            label="สถานะใหม่"
            options={SESSION_STATUS_OPTIONS}
            value={status}
            onValueChange={(v) => {
              if (v) setStatus(v as SessionStatus);
            }}
            className="w-full"
          />

          <Field name="override_note" invalid={Boolean(noteError)} className="flex flex-col gap-1.5">
            <FieldLabel className="text-xs font-semibold opacity-75">
              หมายเหตุ / เหตุผล
            </FieldLabel>
            <GlassInput
              size="md"
              required
              placeholder="เช่น อาจารย์แจ้งงดคลาส หรือ ย้ายเป็นชดเชย"
              clearLabel="ล้างหมายเหตุ"
              value={note}
              onValueChange={(next) => {
                setNote(next);
                if (noteError) setNoteError(null);
              }}
              className="w-full"
            />
            {noteError ? (
              <GlassInputError match={true} hideAfter={0}>
                {noteError}
              </GlassInputError>
            ) : null}
          </Field>

          <GlassDialogFooter>
            <GlassDialogClose disabled={submitting}>ยกเลิก</GlassDialogClose>
            <GlassDialogClose type="submit" variant="solid" disabled={submitting}>
              {submitting ? "กำลังบันทึก…" : "บันทึกสถานะ"}
            </GlassDialogClose>
          </GlassDialogFooter>
        </form>
      </GlassDialogContent>
    </GlassDialog>
  );
}
