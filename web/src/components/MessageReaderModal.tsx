import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Calendar03Icon,
  Cancel01Icon,
  LinkSquare01Icon,
  PencilEdit02Icon,
} from "@hugeicons/core-free-icons";
import { useEffect } from "react";

import {
  AgentBotAvatar,
  useBotRoster,
} from "@/components/AgentBotAvatar";
import {
  courseAccentColor,
  formatBangkokTimestamp,
  formatRelativeThaiTime,
  formatThaiDateShort,
  isSafeExternalUrl,
} from "@/lib/format";
import type {
  AgentAlertSource,
  AgentFeedItem,
  DashboardTab,
} from "@/lib/types";

const SOURCE_BADGE: Record<
  AgentAlertSource,
  { label: string; bg: string; color: string }
> = {
  mcp: { label: "MCP", bg: "var(--accent-soft)", color: "var(--accent)" },
  drive: { label: "Drive", bg: "var(--success-soft)", color: "var(--success)" },
  cron: { label: "Cron", bg: "var(--warning-soft)", color: "var(--warning)" },
  proposal: {
    label: "Proposal",
    bg: "var(--danger-soft)",
    color: "var(--danger)",
  },
};

const TAB_ACTION_LABELS: Record<DashboardTab, string> = {
  overview: "ไปหน้าภาพรวม",
  tasks: "ไปหน้างานและเตือน",
  courses: "ไปหน้าวิชาและโปรเจกต์",
  proposals: "เปิดหน้าอนุมัติ",
  settings: "ไปหน้าตั้งค่า",
};

interface MessageReaderModalProps {
  items: AgentFeedItem[];
  activeId: string | null;
  busy: boolean;
  onSelectId: (id: string) => void;
  onClose: () => void;
  onMarkUnread: (item: AgentFeedItem) => Promise<void> | void;
  onToggleStar: (item: AgentFeedItem) => Promise<void> | void;
  onArchive: (item: AgentFeedItem) => Promise<void> | void;
  onJumpToDate: (iso: string, msg?: string) => void;
  onSwitchTab: (tab: DashboardTab) => void;
  onCustomizeBot: (source: AgentAlertSource) => void;
}

export function MessageReaderModal({
  items,
  activeId,
  busy,
  onSelectId,
  onClose,
  onMarkUnread,
  onToggleStar,
  onArchive,
  onJumpToDate,
  onSwitchTab,
  onCustomizeBot,
}: MessageReaderModalProps) {
  const { roster } = useBotRoster();
  const currentIndex = activeId
    ? items.findIndex((i) => i.id === activeId)
    : -1;
  const item = currentIndex >= 0 ? items[currentIndex] : null;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < items.length - 1;

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft" && hasPrev) {
        e.preventDefault();
        onSelectId(items[currentIndex - 1]!.id);
      } else if (e.key === "ArrowRight" && hasNext) {
        e.preventDefault();
        onSelectId(items[currentIndex + 1]!.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item, hasPrev, hasNext, currentIndex, items, onClose, onSelectId]);

  if (!item) return null;

  const badge = SOURCE_BADGE[item.source] ?? SOURCE_BADGE.mcp;
  const botProfile = roster[item.source] ?? roster.mcp;
  const metaObj = item.meta ?? {};
  const toolName =
    typeof metaObj.tool === "string" ? metaObj.tool : `study-os/${item.source}`;
  const webLink =
    typeof metaObj.web_view_link === "string" &&
    isSafeExternalUrl(metaObj.web_view_link)
      ? metaObj.web_view_link
      : null;

  return (
    <div
      className="mac-modal-backdrop fixed inset-0 z-[55] flex items-center justify-center p-0 md:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reader-subject"
        className="reader-panel flex h-dvh w-screen flex-col overflow-hidden md:h-auto md:max-h-[86dvh] md:w-full md:max-w-2xl md:rounded-[26px]"
      >
        {/* 1. Gmail-style Top Toolbar */}
        <div
          className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2.5 md:px-5 md:py-3"
          style={{ borderColor: "var(--border-outer)" }}
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="mac-btn-glass flex h-8 w-8 items-center justify-center"
              aria-label="กลับ"
              title="กลับ (Esc)"
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} className="h-4 w-4" />
            </button>

            <span
              className="mx-0.5 h-4 w-px"
              style={{ background: "var(--border-outer)" }}
              aria-hidden="true"
            />

            {/* Archive */}
            <button
              type="button"
              disabled={busy}
              onClick={() => void onArchive(item)}
              className="mac-btn-glass flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium"
              aria-label="เก็บเข้าคลัง"
              title="เก็บเข้าคลัง (Archive)"
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect width="20" height="5" x="2" y="3" rx="1" />
                <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
                <path d="M10 12h4" />
              </svg>
              <span className="hidden sm:inline">เก็บคลัง</span>
            </button>

            {/* Mark Unread */}
            <button
              type="button"
              disabled={busy}
              onClick={() => void onMarkUnread(item)}
              className="mac-btn-glass flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium"
              aria-label="ทำเครื่องหมายยังไม่อ่าน"
              title="ทำเครื่องหมายยังไม่อ่าน"
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect width="20" height="16" x="2" y="4" rx="2" />
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
              </svg>
              <span className="hidden sm:inline">ยังไม่อ่าน</span>
            </button>

            {/* Star */}
            <button
              type="button"
              disabled={busy}
              onClick={() => void onToggleStar(item)}
              className="mac-btn-glass flex h-8 w-8 items-center justify-center"
              aria-label={item.starred ? "เลิกติดดาว" : "ติดดาว"}
              title={item.starred ? "เลิกติดดาว" : "ติดดาว"}
              style={
                item.starred
                  ? {
                      color: "var(--warning)",
                      background: "var(--warning-soft)",
                      borderColor: "rgba(255, 214, 10, 0.35)",
                    }
                  : undefined
              }
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill={item.starred ? "currentColor" : "none"}
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            </button>
          </div>

          {/* Position Counter & Prev / Next Navigation */}
          <div className="flex items-center gap-1.5">
            <span
              className="px-1.5 text-[11.5px] font-medium tabular-nums"
              style={{ color: "var(--text-tertiary)" }}
            >
              {currentIndex + 1} / {items.length}
            </span>
            <button
              type="button"
              disabled={!hasPrev}
              onClick={() => {
                if (hasPrev) onSelectId(items[currentIndex - 1]!.id);
              }}
              className="mac-btn-glass flex h-8 w-8 items-center justify-center"
              aria-label="ข้อความก่อนหน้า"
              title="ข้อความก่อนหน้า (←)"
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={() => {
                if (hasNext) onSelectId(items[currentIndex + 1]!.id);
              }}
              className="mac-btn-glass flex h-8 w-8 items-center justify-center"
              aria-label="ข้อความถัดไป"
              title="ข้อความถัดไป (→)"
            >
              <HugeiconsIcon icon={ArrowRight01Icon} className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Message Content */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-6 md:py-5">
          {/* 2. Subject & Source Label */}
          <div className="mb-4 flex flex-wrap items-start gap-2">
            <h2
              id="reader-subject"
              className="flex-1 text-lg leading-snug font-bold tracking-tight md:text-[21px]"
            >
              {item.title}
            </h2>
            <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                style={{ background: badge.bg, color: badge.color }}
              >
                {badge.label}
              </span>
              {item.course_code ? (
                <span
                  className="rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold"
                  style={{
                    background: `${courseAccentColor(item.course_code)}22`,
                    color: courseAccentColor(item.course_code),
                  }}
                >
                  {item.course_code}
                </span>
              ) : null}
            </div>
          </div>

          {/* 3. Sender Row with Borderless Interactive BotAvatar */}
          <div
            className="mb-5 flex items-center justify-between gap-3 border-b pb-4"
            style={{ borderColor: "var(--border-outer)" }}
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center overflow-visible"
                title="คลิกเพื่อให้บอทกระโดด!"
              >
                <AgentBotAvatar
                  source={item.source}
                  profileOverride={botProfile}
                  size={48}
                  interactive={true}
                  state={busy ? "working" : "default"}
                  whirl={busy ? 1 : 0}
                  seedKey={`reader-${item.id}`}
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[14px] font-semibold">
                    {botProfile.senderName}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCustomizeBot(item.source)}
                    className="mac-btn-glass flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium"
                    style={{ color: "var(--text-secondary)" }}
                    title="ปรับแต่งบอทตัวนี้"
                  >
                    <HugeiconsIcon icon={PencilEdit02Icon} className="h-2.5 w-2.5" />
                    <span>แต่งบอท</span>
                  </button>
                </div>
                <div
                  className="truncate text-[11.5px]"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  {botProfile.senderSub}
                </div>
              </div>
            </div>

            <div className="shrink-0 text-right">
              <div
                className="text-[11.5px] font-medium tabular-nums"
                style={{ color: "var(--text-secondary)" }}
              >
                {formatBangkokTimestamp(item.created_at)}
              </div>
              <div
                className="text-[10.5px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                {formatRelativeThaiTime(item.created_at)}
              </div>
            </div>
          </div>

          {/* 4. Full Message Body */}
          <div
            className="text-[14px] leading-[1.75] whitespace-pre-wrap md:text-[14.5px]"
            style={{ color: "var(--text-primary)" }}
          >
            {item.full_body}
          </div>

          {/* Metadata Source Chip */}
          <div
            className="mt-6 rounded-2xl p-3.5 text-xs"
            style={{
              background: "var(--bg-inset)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  แหล่งที่มา:
                </span>
                <code
                  className="rounded-md px-2 py-0.5 font-mono text-[11px]"
                  style={{
                    background: "var(--bg-card)",
                    color: "var(--accent)",
                  }}
                >
                  {toolName}
                </code>
                {typeof metaObj.mode === "string" ? (
                  <span
                    className="rounded-md px-2 py-0.5 font-mono text-[11px]"
                    style={{
                      background: "var(--bg-card)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    mode={metaObj.mode}
                  </span>
                ) : null}
                {typeof metaObj.channel === "string" ? (
                  <span
                    className="rounded-md px-2 py-0.5 font-mono text-[11px]"
                    style={{
                      background: "var(--bg-card)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    channel={metaObj.channel}
                  </span>
                ) : null}
              </div>

              {webLink ? (
                <a
                  href={webLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold hover:underline"
                  style={{ color: "var(--accent)" }}
                >
                  <HugeiconsIcon icon={LinkSquare01Icon} className="h-3.5 w-3.5" />
                  <span>เปิดใน Google Drive</span>
                </a>
              ) : null}
            </div>

            {item.dedupe_key ? (
              <div
                className="mt-2 truncate font-mono text-[10.5px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                ID: {item.id} · Key: {item.dedupe_key}
              </div>
            ) : null}
          </div>
        </div>

        {/* 5. Bottom Action Bar */}
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-4 py-3 md:px-6"
          style={{
            borderColor: "var(--border-outer)",
            background: "var(--bg-sidebar)",
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            {item.jump_date ? (
              <button
                type="button"
                onClick={() => {
                  onJumpToDate(
                    item.jump_date!,
                    `เปิดวันที่ ${formatThaiDateShort(item.jump_date!)} จาก Gemini Feed`,
                  );
                  onClose();
                }}
                className="mac-btn-primary flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold"
              >
                <HugeiconsIcon icon={Calendar03Icon} className="h-3.5 w-3.5" />
                <span>เปิดปฏิทิน {formatThaiDateShort(item.jump_date)}</span>
              </button>
            ) : null}

            {item.target_tab &&
            (item.target_tab !== "overview" || !item.jump_date) ? (
              <button
                type="button"
                onClick={() => {
                  onSwitchTab(item.target_tab!);
                  onClose();
                }}
                className="mac-btn-glass flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold"
              >
                <span>{TAB_ACTION_LABELS[item.target_tab]}</span>
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onToggleStar(item)}
              className="mac-btn-glass flex items-center gap-1.5 px-3 py-2 text-xs font-semibold"
              style={
                item.starred
                  ? {
                      color: "var(--warning)",
                      background: "var(--warning-soft)",
                    }
                  : undefined
              }
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill={item.starred ? "currentColor" : "none"}
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
              <span>{item.starred ? "ติดดาวแล้ว" : "ติดดาว"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="mac-btn-glass flex items-center gap-1 px-3.5 py-2 text-xs font-semibold"
            >
              <HugeiconsIcon icon={Cancel01Icon} className="h-3.5 w-3.5" />
              <span>ปิด</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
