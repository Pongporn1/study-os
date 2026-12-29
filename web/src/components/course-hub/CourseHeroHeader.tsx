import {
  RiAddLine,
  RiCalendarLine,
  RiExternalLinkLine,
  RiFolder3Line,
  RiFolderOpenLine,
  RiGlobalLine,
  RiLinksLine,
  RiMapPinLine,
  RiShareForwardLine,
  RiSparkling2Line,
  RiUser3Line,
} from "@remixicon/react";

import { courseAccentColor, isSafeExternalUrl } from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type { CourseListItem, CourseShareDto } from "@/lib/types";

interface CourseHeroHeaderProps {
  course: CourseListItem;
  resourceCount: number;
  sessionsCount: number;
  openTasksCount: number;
  /** Owner mode enables Share, Gemini Organize, Link Drive, and Add Resource controls. */
  readOnly?: boolean;
  share?: CourseShareDto | null;
  publicMeta?: {
    workspaceName: string;
    ownerName: string;
    customNote?: string | null;
  };
  onOpenShare?: () => void;
  onCopyGeminiPrompt?: () => void;
  onOpenAddResource?: () => void;
  onToggleLinkDrive?: () => void;
}

export function CourseHeroHeader({
  course,
  resourceCount,
  sessionsCount,
  openTasksCount,
  readOnly = false,
  share,
  publicMeta,
  onOpenShare,
  onCopyGeminiPrompt,
  onOpenAddResource,
  onToggleLinkDrive,
}: CourseHeroHeaderProps) {
  const locale = useLocale();
  const accent = courseAccentColor(course.code);
  const isSharedLive = Boolean(share?.enabled);

  return (
    <div className="space-y-4">
      {/* Top Row: Identity + Clean Uniform Action Bar */}
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex h-6 items-center rounded-full px-2.5 text-xs font-bold tracking-wide text-white"
              style={{ background: accent }}
            >
              {course.code}
            </span>
            <span
              className="inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-semibold"
              style={{
                background: "var(--bg-inset)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border-outer)",
              }}
            >
              {tx(locale, `ภาคเรียน ${course.term}`, `Term ${course.term}`)}
            </span>
            {readOnly ? (
              <span
                className="inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold"
                style={{
                  background: "var(--success-soft)",
                  color: "var(--success)",
                }}
              >
                <RiGlobalLine className="h-3 w-3" />
                <span>
                  {tx(
                    locale,
                    "แชร์สาธารณะ · อ่านอย่างเดียว",
                    "Public Share · Read-only",
                  )}
                </span>
              </span>
            ) : isSharedLive ? (
              <button
                type="button"
                onClick={onOpenShare}
                className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold transition-opacity hover:opacity-85"
                style={{
                  background: "var(--success-soft)",
                  color: "var(--success)",
                }}
                title={tx(
                  locale,
                  "จัดการลิงก์แชร์สาธารณะ",
                  "Manage public share link",
                )}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                <span>
                  {tx(locale, "กำลังแชร์สาธารณะ", "Publicly Shared")}
                </span>
              </button>
            ) : null}
          </div>

          <h2 className="text-xl leading-tight font-bold tracking-tight md:text-[22px]">
            {course.name}
          </h2>
        </div>

        {/* Uniform Height Action Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && onOpenShare ? (
            <button
              type="button"
              onClick={onOpenShare}
              className="mac-btn-glass inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
              style={
                isSharedLive
                  ? {
                      borderColor: "var(--success)",
                      color: "var(--success)",
                    }
                  : undefined
              }
            >
              <RiShareForwardLine className="h-3.5 w-3.5" />
              <span>
                {isSharedLive
                  ? tx(locale, "จัดการลิงก์แชร์", "Manage Share")
                  : tx(locale, "แชร์สาธารณะ", "Share")}
              </span>
            </button>
          ) : null}

          {isSafeExternalUrl(course.drive_url) ? (
            <a
              href={course.drive_url!}
              target="_blank"
              rel="noopener noreferrer"
              className="mac-btn-glass inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
            >
              <RiFolderOpenLine className="h-3.5 w-3.5 text-emerald-400" />
              <span>Google Drive</span>
              <RiExternalLinkLine className="h-3 w-3 opacity-60" />
            </a>
          ) : !readOnly && onToggleLinkDrive ? (
            <button
              type="button"
              onClick={onToggleLinkDrive}
              className="mac-btn-glass inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
            >
              <RiFolder3Line className="h-3.5 w-3.5 text-emerald-400" />
              <span>{tx(locale, "ผูกโฟลเดอร์ Drive", "Link Drive")}</span>
            </button>
          ) : null}

          {isSafeExternalUrl(course.lms_url) ? (
            <a
              href={course.lms_url!}
              target="_blank"
              rel="noopener noreferrer"
              className="mac-btn-glass inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
            >
              <RiLinksLine className="h-3.5 w-3.5 text-indigo-400" />
              <span>LMS</span>
            </a>
          ) : null}

          {!readOnly && onCopyGeminiPrompt ? (
            <button
              type="button"
              onClick={onCopyGeminiPrompt}
              className="mac-btn-glass inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
              title={tx(
                locale,
                "คัดลอกคำสั่งให้ Gemini MCP จัดระเบียบไฟล์จาก Google Drive",
                "Copy prompt for Gemini MCP to organize Google Drive files",
              )}
            >
              <RiSparkling2Line className="h-3.5 w-3.5 text-sky-400" />
              <span>{tx(locale, "Gemini จัดระเบียบ", "Gemini Organize")}</span>
            </button>
          ) : null}

          {!readOnly && onOpenAddResource ? (
            <button
              type="button"
              onClick={onOpenAddResource}
              className="mac-btn-primary inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
            >
              <RiAddLine className="h-3.5 w-3.5" />
              <span>{tx(locale, "แนบเอกสาร", "Attach File")}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Editorial 4-Cell Info Strip */}
      <div
        className="grid grid-cols-1 gap-2 rounded-2xl p-3 sm:grid-cols-2 xl:grid-cols-4"
        style={{
          background: "var(--bg-inset)",
          border: "1px solid var(--border-outer)",
        }}
      >
        <div className="flex items-start gap-2.5 px-1">
          <RiUser3Line
            className="mt-0.5 h-4 w-4 shrink-0"
            style={{ color: "var(--text-tertiary)" }}
          />
          <div className="min-w-0">
            <div
              className="text-[10.5px] font-medium"
              style={{ color: "var(--text-tertiary)" }}
            >
              {tx(locale, "ผู้สอน", "Instructor")}
            </div>
            <div className="truncate text-xs font-semibold" title={course.instructor ?? undefined}>
              {course.instructor || tx(locale, "ไม่ระบุผู้สอน", "TBA")}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5 px-1">
          <RiMapPinLine
            className="mt-0.5 h-4 w-4 shrink-0"
            style={{ color: "var(--text-tertiary)" }}
          />
          <div className="min-w-0">
            <div
              className="text-[10.5px] font-medium"
              style={{ color: "var(--text-tertiary)" }}
            >
              {tx(locale, "ตารางและห้องเรียน", "Schedule & Room")}
            </div>
            <div
              className="truncate text-xs font-semibold"
              title={course.schedule_summary ?? undefined}
            >
              {course.room
                ? tx(locale, `ห้อง ${course.room} · `, `Room ${course.room} · `)
                : ""}
              {course.schedule_summary ||
                tx(locale, "ดูในแท็บคาบเรียน", "See Sessions tab")}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5 px-1">
          <RiFolderOpenLine
            className="mt-0.5 h-4 w-4 shrink-0"
            style={{ color: "var(--text-tertiary)" }}
          />
          <div className="min-w-0">
            <div
              className="text-[10.5px] font-medium"
              style={{ color: "var(--text-tertiary)" }}
            >
              {tx(locale, "คลังเอกสาร", "Resources")}
            </div>
            <div className="text-xs font-semibold tabular-nums">
              {tx(
                locale,
                `${resourceCount} ไฟล์และลิงก์`,
                `${resourceCount} files & links`,
              )}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5 px-1">
          <RiCalendarLine
            className="mt-0.5 h-4 w-4 shrink-0"
            style={{ color: "var(--text-tertiary)" }}
          />
          <div className="min-w-0">
            <div
              className="text-[10.5px] font-medium"
              style={{ color: "var(--text-tertiary)" }}
            >
              {tx(locale, "ภาพรวมความคืบหน้า", "Overview")}
            </div>
            <div className="text-xs font-semibold tabular-nums">
              {tx(
                locale,
                `${sessionsCount} คาบเรียน · ${openTasksCount} งานเปิดอยู่`,
                `${sessionsCount} sessions · ${openTasksCount} open tasks`,
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Optional Owner Note on Public Share Page */}
      {publicMeta?.customNote ? (
        <div
          className="rounded-2xl px-4 py-3 text-xs leading-relaxed"
          style={{
            background: "var(--accent-soft)",
            border: "1px solid var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          <span className="font-bold">
            {tx(
              locale,
              `โน้ตจากผู้แชร์ (${publicMeta.ownerName}): `,
              `Note from ${publicMeta.ownerName}: `,
            )}
          </span>
          {publicMeta.customNote}
        </div>
      ) : null}
    </div>
  );
}
