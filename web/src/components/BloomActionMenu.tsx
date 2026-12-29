import { HugeiconsIcon } from "@hugeicons/react";
import {
  BookOpen01Icon,
  Calendar03Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  PlusSignIcon,
} from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState } from "react";

import { tx, useLocale } from "@/lib/i18n";

export interface BloomActionItem {
  id: string;
  label: string;
  hint: string;
  color: string;
  bg: string;
  icon: typeof PlusSignIcon;
  onSelect: () => void;
}

interface BloomActionMenuProps {
  compact?: boolean;
  onAddTask: () => void;
  onAddSession: () => void;
  onAddReminder: () => void;
  onOpenCourses: () => void;
}

/**
 * Animated Bloom Menu Button (pure composited CSS transforms + opacity, zero layout thrash).
 * Trigger button blooms open into a frosted Liquid Glass quick-create menu anchored top-right.
 */
export function BloomActionMenu({
  compact = false,
  onAddTask,
  onAddSession,
  onAddReminder,
  onOpenCourses,
}: BloomActionMenuProps) {
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (rootRef.current && target && rootRef.current.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const actions: BloomActionItem[] = [
    {
      id: "task",
      label: tx(locale, "เพิ่มงาน / การบ้าน", "New Task / Homework"),
      hint: tx(locale, "กำหนดส่ง + น้ำหนักคะแนน", "Due date + grade weight"),
      color: "var(--accent)",
      bg: "var(--accent-soft)",
      icon: CheckmarkCircle02Icon,
      onSelect: onAddTask,
    },
    {
      id: "session",
      label: tx(locale, "เพิ่มคาบเรียน / สอบ", "New Session / Exam"),
      hint: tx(locale, "ลงปฏิทิน + ห้องเรียน", "Schedule + classroom"),
      color: "#818cf8",
      bg: "rgba(129, 140, 248, 0.16)",
      icon: Calendar03Icon,
      onSelect: onAddSession,
    },
    {
      id: "reminder",
      label: tx(locale, "ตั้งเตือนความจำ", "Set Reminder"),
      hint: tx(locale, "แจ้งเตือนเข้าฟีดและมือถือ", "Notify feed & mobile push"),
      color: "var(--warning)",
      bg: "var(--warning-soft)",
      icon: Clock01Icon,
      onSelect: onAddReminder,
    },
    {
      id: "course",
      label: tx(locale, "เพิ่มวิชา / แนบเอกสาร", "Courses & Files"),
      hint: tx(locale, "โฟลเดอร์ไฟล์ & โปรเจกต์", "Drive folders & projects"),
      color: "var(--success)",
      bg: "var(--success-soft)",
      icon: BookOpen01Icon,
      onSelect: onOpenCourses,
    },
  ];

  return (
    <div ref={rootRef} className="bloom-menu relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={
          open
            ? tx(locale, "ปิดเมนูสร้างด่วน", "Close quick create menu")
            : tx(locale, "เปิดเมนูสร้างด่วน", "Open quick create menu")
        }
        data-open={open ? "true" : "false"}
        className={`bloom-trigger mac-btn-primary flex items-center gap-1.5 font-semibold ${
          compact
            ? "h-8 px-3 text-xs"
            : "h-9 px-3.5 text-[12.5px]"
        }`}
      >
        <span className="bloom-plus-icon inline-flex items-center justify-center">
          <HugeiconsIcon
            icon={PlusSignIcon}
            className={compact ? "h-3.5 w-3.5" : "h-4 w-4"}
          />
        </span>
        <span>
          {open
            ? tx(locale, "ปิด", "Close")
            : compact
              ? tx(locale, "เพิ่ม", "Add")
              : tx(locale, "สร้างใหม่", "New")}
        </span>
      </button>

      {/* Bloom Popover Panel */}
      <div
        role="menu"
        aria-hidden={!open}
        data-open={open ? "true" : "false"}
        className="bloom-panel absolute top-[calc(100%+8px)] right-0 z-[55] w-[244px] rounded-2xl p-1.5"
      >
        {actions.map((act, idx) => (
          <button
            key={act.id}
            type="button"
            role="menuitem"
            tabIndex={open ? 0 : -1}
            onClick={() => {
              setOpen(false);
              act.onSelect();
            }}
            className="bloom-item flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left"
            style={{
              transitionDelay: open ? `${idx * 26}ms` : "0ms",
            }}
          >
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
              style={{ background: act.bg, color: act.color }}
            >
              <HugeiconsIcon icon={act.icon} className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span
                className="block truncate text-xs font-semibold leading-tight"
                style={{ color: "var(--text-primary)" }}
              >
                {act.label}
              </span>
              <span
                className="mt-0.5 block truncate text-[10.5px] leading-tight"
                style={{ color: "var(--text-tertiary)" }}
              >
                {act.hint}
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
