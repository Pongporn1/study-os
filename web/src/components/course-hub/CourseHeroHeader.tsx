import {
  RiAddLine,
  RiArchiveDrawerLine,
  RiCalendarLine,
  RiExternalLinkLine,
  RiFolder3Line,
  RiFolderOpenLine,
  RiInboxUnarchiveLine,
  RiInformationLine,
  RiLinksLine,
  RiMapPinLine,
  RiPushpin2Fill,
  RiPushpin2Line,
  RiShareForwardLine,
  RiSparkling2Line,
  RiUser3Line,
} from "@remixicon/react";
import { useState, type ReactNode } from "react";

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
  /** Optional inline tab switcher rendered cleanly alongside the compact header bar. */
  tabsSlot?: ReactNode;
  onOpenShare?: () => void;
  onCopyGeminiPrompt?: () => void;
  onOpenAddResource?: () => void;
  onToggleLinkDrive?: () => void;
  onTogglePin?: () => void;
  onToggleArchive?: () => void;
}

export function CourseHeroHeader({
  course,
  resourceCount,
  sessionsCount,
  openTasksCount,
  readOnly = false,
  share,
  publicMeta,
  tabsSlot,
  onOpenShare,
  onCopyGeminiPrompt,
  onOpenAddResource,
  onToggleLinkDrive,
  onTogglePin,
  onToggleArchive,
}: CourseHeroHeaderProps) {
  const locale = useLocale();
  const [showDetails, setShowDetails] = useState(false);
  const accent = courseAccentColor(course.code);
  const isSharedLive = Boolean(share?.enabled);
  const isPinned = course.pinned === 1;
  const isArchived = course.archived === 1;

  return (
    <div className="space-y-2">
      {/* Ultra-Compact Single-Row Course Bar (maximizes screen height for folders & files) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Course Code + Title + Optional inline Tabs */}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className="inline-flex h-6 shrink-0 items-center rounded-lg px-2 text-[11px] font-bold tracking-wide text-white"
            style={{ background: accent }}
          >
            {course.code}
          </span>
          <h2 className="truncate text-[15px] leading-tight font-bold tracking-tight sm:text-base">
            {course.name}
          </h2>
          <span
            className="hidden text-[11px] font-medium xl:inline"
            style={{ color: "var(--text-tertiary)" }}
          >
            {course.term}
            {course.group_name ? ` · ${course.group_name}` : ""}
          </span>
          {!readOnly && isArchived ? (
            <span
              className="inline-flex h-5.5 shrink-0 items-center rounded-full px-2 text-[10.5px] font-semibold"
              style={{
                background: "var(--bg-inset)",
                color: "var(--text-tertiary)",
                border: "1px solid var(--border-outer)",
              }}
            >
              {tx(locale, "ประวัติที่เก็บไว้", "Archived")}
            </span>
          ) : null}
          {!readOnly && isSharedLive ? (
            <button
              type="button"
              onClick={onOpenShare}
              className="inline-flex h-5.5 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 text-[10.5px] font-semibold transition-opacity hover:opacity-85"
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
              <span className="hidden sm:inline">
                {tx(locale, "แชร์อยู่", "Shared")}
              </span>
            </button>
          ) : null}
          {tabsSlot ? (
            <div className="ml-0 sm:ml-1">{tabsSlot}</div>
          ) : null}
        </div>

        {/* Right: Slim Uniform Action Bar + On-Demand Course Info Button */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="mac-btn-glass inline-flex h-7.5 items-center gap-1 rounded-lg px-2 text-[11.5px] font-medium"
            style={
              showDetails
                ? {
                    borderColor: "var(--accent)",
                    color: "var(--accent)",
                    background: "var(--accent-soft)",
                  }
                : undefined
            }
            title={tx(
              locale,
              "ดูรายละเอียดผู้สอน ห้องเรียน และตาราง",
              "Toggle instructor, room & schedule info",
            )}
            aria-expanded={showDetails}
          >
            <RiInformationLine className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">
              {tx(locale, "ข้อมูลวิชา", "Info")}
            </span>
          </button>

          {!readOnly && onTogglePin && !isArchived ? (
            <button
              type="button"
              onClick={onTogglePin}
              className="mac-btn-glass inline-flex h-7.5 w-7.5 items-center justify-center rounded-lg"
              style={
                isPinned
                  ? {
                      borderColor: "var(--warning)",
                      color: "var(--warning)",
                      background: "var(--warning-soft)",
                    }
                  : undefined
              }
              title={
                isPinned
                  ? tx(locale, "เลิกปักหมุด", "Unpin folder")
                  : tx(locale, "ปักหมุดโฟลเดอร์", "Pin folder")
              }
              aria-label={
                isPinned
                  ? tx(locale, "เลิกปักหมุด", "Unpin folder")
                  : tx(locale, "ปักหมุดโฟลเดอร์", "Pin folder")
              }
            >
              {isPinned ? (
                <RiPushpin2Fill className="h-3.5 w-3.5" />
              ) : (
                <RiPushpin2Line className="h-3.5 w-3.5" />
              )}
            </button>
          ) : null}

          {!readOnly && onToggleArchive ? (
            <button
              type="button"
              onClick={onToggleArchive}
              className="mac-btn-glass inline-flex h-7.5 items-center gap-1 rounded-lg px-2 text-[11.5px] font-medium"
              style={
                isArchived
                  ? {
                      borderColor: "var(--success)",
                      color: "var(--success)",
                      background: "var(--success-soft)",
                    }
                  : undefined
              }
              title={
                isArchived
                  ? tx(locale, "กู้คืนกลับมาใช้งาน", "Restore from archive")
                  : tx(locale, "เก็บเข้าคลังประวัติ (Archive)", "Archive to history")
              }
            >
              {isArchived ? (
                <>
                  <RiInboxUnarchiveLine className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">
                    {tx(locale, "กู้คืน", "Restore")}
                  </span>
                </>
              ) : (
                <RiArchiveDrawerLine className="h-3.5 w-3.5" />
              )}
            </button>
          ) : null}

          {!readOnly && onOpenShare ? (
            <button
              type="button"
              onClick={onOpenShare}
              className="mac-btn-glass inline-flex h-7.5 items-center gap-1 rounded-lg px-2.5 text-[11.5px] font-semibold"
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
              <span className="hidden sm:inline">
                {tx(locale, "แชร์", "Share")}
              </span>
            </button>
          ) : null}

          {isSafeExternalUrl(course.drive_url) ? (
            <a
              href={course.drive_url!}
              target="_blank"
              rel="noopener noreferrer"
              className="mac-btn-glass inline-flex h-7.5 items-center gap-1 rounded-lg px-2.5 text-[11.5px] font-semibold"
              title="Google Drive"
            >
              <RiFolderOpenLine className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden md:inline">Drive</span>
              <RiExternalLinkLine className="h-2.5 w-2.5 opacity-60" />
            </a>
          ) : !readOnly && onToggleLinkDrive ? (
            <button
              type="button"
              onClick={onToggleLinkDrive}
              className="mac-btn-glass inline-flex h-7.5 items-center gap-1 rounded-lg px-2.5 text-[11.5px] font-semibold"
            >
              <RiFolder3Line className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">
                {tx(locale, "ผูก Drive", "Link Drive")}
              </span>
            </button>
          ) : null}

          {isSafeExternalUrl(course.lms_url) ? (
            <a
              href={course.lms_url!}
              target="_blank"
              rel="noopener noreferrer"
              className="mac-btn-glass inline-flex h-7.5 items-center gap-1 rounded-lg px-2 text-[11.5px] font-semibold"
              title="LMS"
            >
              <RiLinksLine className="h-3.5 w-3.5 text-indigo-400" />
              <span className="hidden md:inline">LMS</span>
            </a>
          ) : null}

          {!readOnly && onCopyGeminiPrompt ? (
            <button
              type="button"
              onClick={onCopyGeminiPrompt}
              className="mac-btn-glass inline-flex h-7.5 items-center gap-1 rounded-lg px-2 text-[11.5px] font-semibold"
              title={tx(
                locale,
                "คัดลอกคำสั่งให้ Gemini MCP จัดระเบียบไฟล์จาก Google Drive",
                "Copy prompt for Gemini MCP to organize Google Drive files",
              )}
            >
              <RiSparkling2Line className="h-3.5 w-3.5 text-sky-400" />
              <span className="hidden lg:inline">Gemini</span>
            </button>
          ) : null}

          {!readOnly && onOpenAddResource ? (
            <button
              type="button"
              onClick={onOpenAddResource}
              className="mac-btn-primary inline-flex h-7.5 items-center gap-1 rounded-lg px-2.5 text-[11.5px] font-semibold"
            >
              <RiAddLine className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {tx(locale, "แนบไฟล์", "Attach")}
              </span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Collapsible Course Metadata Strip (hidden by default to maximize folder/file viewing space) */}
      {showDetails ? (
        <div
          className="grid grid-cols-1 gap-2 rounded-xl p-2.5 sm:grid-cols-2 xl:grid-cols-4"
          style={{
            background: "var(--bg-inset)",
            border: "1px solid var(--border-outer)",
          }}
        >
          <div className="flex items-start gap-2 px-1">
            <RiUser3Line
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              style={{ color: "var(--text-tertiary)" }}
            />
            <div className="min-w-0">
              <div
                className="text-[10px] font-medium"
                style={{ color: "var(--text-tertiary)" }}
              >
                {tx(locale, "ผู้สอน", "Instructor")}
              </div>
              <div
                className="truncate text-[11.5px] font-semibold"
                title={course.instructor ?? undefined}
              >
                {course.instructor || tx(locale, "ไม่ระบุผู้สอน", "TBA")}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 px-1">
            <RiMapPinLine
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              style={{ color: "var(--text-tertiary)" }}
            />
            <div className="min-w-0">
              <div
                className="text-[10px] font-medium"
                style={{ color: "var(--text-tertiary)" }}
              >
                {tx(locale, "ตารางและห้องเรียน", "Schedule & Room")}
              </div>
              <div
                className="truncate text-[11.5px] font-semibold"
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

          <div className="flex items-start gap-2 px-1">
            <RiFolderOpenLine
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              style={{ color: "var(--text-tertiary)" }}
            />
            <div className="min-w-0">
              <div
                className="text-[10px] font-medium"
                style={{ color: "var(--text-tertiary)" }}
              >
                {tx(locale, "คลังเอกสาร", "Resources")}
              </div>
              <div className="text-[11.5px] font-semibold tabular-nums">
                {tx(
                  locale,
                  `${resourceCount} ไฟล์และลิงก์`,
                  `${resourceCount} files & links`,
                )}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 px-1">
            <RiCalendarLine
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              style={{ color: "var(--text-tertiary)" }}
            />
            <div className="min-w-0">
              <div
                className="text-[10px] font-medium"
                style={{ color: "var(--text-tertiary)" }}
              >
                {tx(locale, "ภาพรวม", "Overview")}
              </div>
              <div className="text-[11.5px] font-semibold tabular-nums">
                {tx(
                  locale,
                  `${sessionsCount} คาบเรียน · ${openTasksCount} งานเปิดอยู่`,
                  `${sessionsCount} sessions · ${openTasksCount} open tasks`,
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Slim Owner Note on Public Share Page */}
      {publicMeta?.customNote ? (
        <div
          className="rounded-xl px-3 py-1.5 text-[11.5px] leading-snug"
          style={{
            background: "var(--accent-soft)",
            border: "1px solid var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          <span className="font-bold">
            {tx(
              locale,
              `โน้ตจาก ${publicMeta.ownerName}: `,
              `Note from ${publicMeta.ownerName}: `,
            )}
          </span>
          {publicMeta.customNote}
        </div>
      ) : null}
    </div>
  );
}
