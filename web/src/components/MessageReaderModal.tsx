import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  BookOpen01Icon,
  Calendar03Icon,
  Cancel01Icon,
  LinkSquare01Icon,
  PencilEdit02Icon,
  SlidersHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { useEffect, useMemo } from "react";

import {
  AgentBotAvatar,
  useBotRoster,
} from "@/components/AgentBotAvatar";
import { AttachmentCard } from "@/components/AttachmentCard";
import {
  courseAccentColor,
  formatBangkokTimestamp,
  formatRelativeThaiTime,
  formatThaiDateShort,
  isSafeExternalUrl,
  THAI_MONTHS_SHORT,
} from "@/lib/format";
import type {
  AgentAlertSource,
  AgentFeedItem,
  DashboardTab,
} from "@/lib/types";

function extractCourseCodes(item: AgentFeedItem): string[] {
  const found = new Set<string>();
  if (item.course_code) found.add(item.course_code);
  const text = `${item.title}\n${item.full_body}`;
  const matches = text.match(/\b(?:261449|261306|206162|261441|\d{6})\b/g);
  if (matches) {
    for (const m of matches) found.add(m);
  }
  return Array.from(found).slice(0, 4);
}

function extractJumpDates(item: AgentFeedItem): string[] {
  const found = new Set<string>();
  if (item.jump_date) found.add(item.jump_date);
  const text = `${item.title}\n${item.full_body}`;

  // 1. ISO YYYY-MM-DD dates
  const isoMatches = text.match(/\b20\d{2}-\d{2}-\d{2}\b/g);
  if (isoMatches) {
    for (const d of isoMatches) found.add(d);
  }

  // 2. Thai short dates e.g. "21 ม.ค.", "4 ม.ค.", "16 มี.ค."
  const refYear = Number(item.created_at.slice(0, 4)) || 2026;
  const refMonth = Number(item.created_at.slice(5, 7)) || 12;
  const thaiDateRe =
    /(\d{1,2})\s*(ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.)/g;
  let match: RegExpExecArray | null;
  while ((match = thaiDateRe.exec(text)) !== null) {
    const day = Number(match[1]);
    const mIdx = THAI_MONTHS_SHORT.indexOf(
      match[2] as (typeof THAI_MONTHS_SHORT)[number],
    );
    if (day >= 1 && day <= 31 && mIdx >= 0) {
      const month = mIdx + 1;
      const year = month < refMonth - 2 ? refYear + 1 : refYear;
      found.add(
        `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      );
    }
  }

  return Array.from(found).slice(0, 3);
}

function extractExternalUrls(item: AgentFeedItem): string[] {
  const urls = new Set<string>();
  const metaObj = item.meta ?? {};
  if (
    typeof metaObj.web_view_link === "string" &&
    isSafeExternalUrl(metaObj.web_view_link)
  ) {
    urls.add(metaObj.web_view_link);
  }
  const urlMatches = item.full_body.match(/https?:\/\/[^\s)>"']+/g);
  if (urlMatches) {
    for (const raw of urlMatches) {
      const clean = raw.replace(/[.,;]+$/, "");
      if (isSafeExternalUrl(clean)) urls.add(clean);
    }
  }
  return Array.from(urls).slice(0, 2);
}

function resolveReadableSource(item: AgentFeedItem): {
  label: string;
  targetTab: DashboardTab;
} {
  const dedupe = item.dedupe_key ?? "";
  if (item.source === "drive" || dedupe.startsWith("drive:")) {
    return { label: "Google Drive Watch · โฟลเดอร์รายวิชา", targetTab: "courses" };
  }
  if (item.source === "proposal" || dedupe.startsWith("proposal:")) {
    return { label: "Proposal Gate · เปิดคิวอนุมัติ", targetTab: "proposals" };
  }
  if (item.source === "cron" || dedupe.startsWith("morning:") || dedupe.startsWith("deadline")) {
    return {
      label: dedupe.startsWith("deadline")
        ? "StudyOS Cron · เตือนเดดไลน์อัตโนมัติ"
        : "StudyOS Cron · สรุปเช้าอัตโนมัติ",
      targetTab: "settings",
    };
  }
  return { label: "Gemini MCP · แจ้งเตือนตรง", targetTab: "tasks" };
}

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
  onFilterTasksByCourse: (code: string) => void;
  onCustomizeBot: (source: AgentAlertSource) => void;
  onToast: (msg: string) => void;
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
  onFilterTasksByCourse,
  onCustomizeBot,
  onToast,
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

  const detectedCourses = useMemo(
    () => (item ? extractCourseCodes(item) : []),
    [item],
  );
  const detectedDates = useMemo(
    () => (item ? extractJumpDates(item) : []),
    [item],
  );
  const detectedUrls = useMemo(
    () => (item ? extractExternalUrls(item) : []),
    [item],
  );

  if (!item) return null;

  const badge = SOURCE_BADGE[item.source] ?? SOURCE_BADGE.mcp;
  const botProfile = roster[item.source] ?? roster.mcp;
  const sourceInfo = resolveReadableSource(item);
  const primaryJumpDate = item.jump_date ?? detectedDates[0] ?? null;

  const handleCopyBody = async () => {
    try {
      await navigator.clipboard.writeText(`${item.title}\n\n${item.full_body}`);
      onToast("คัดลอกข้อความแล้ว");
    } catch {
      onToast("ไม่สามารถคัดลอกข้อความได้");
    }
  };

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

          {/* Gmail-style File & Link Attachments (Drive files or external URLs in message) */}
          {(() => {
            const metaFiles: Array<{ title: string; href: string | null; subtitle?: string }> = [];
            const rawFiles =
              item.meta && Array.isArray((item.meta as Record<string, unknown>).new_files)
                ? ((item.meta as Record<string, unknown>).new_files as Array<Record<string, unknown>>)
                : [];
            for (const f of rawFiles) {
              const name = typeof f.name === "string" ? f.name : null;
              const link =
                typeof f.webViewLink === "string"
                  ? f.webViewLink
                  : typeof f.url === "string"
                    ? f.url
                    : null;
              if (name) {
                metaFiles.push({
                  title: name,
                  href: link,
                  subtitle:
                    typeof f.mimeType === "string" && f.mimeType.includes("pdf")
                      ? "PDF · Google Drive"
                      : "Google Drive",
                });
              }
            }
            const seenHref = new Set(metaFiles.map((x) => x.href).filter(Boolean));
            for (const url of detectedUrls) {
              if (seenHref.has(url)) continue;
              let label = "External Link";
              try {
                const parsed = new URL(url);
                const seg = parsed.pathname.split("/").filter(Boolean).pop();
                label = seg && seg.includes(".")
                  ? decodeURIComponent(seg)
                  : parsed.hostname.replace(/^www\./, "");
              } catch {
                label = "ลิงก์แนบ";
              }
              metaFiles.push({
                title: label,
                href: url,
                subtitle: url.includes("drive.google.com")
                  ? "Google Drive"
                  : undefined,
              });
            }
            if (metaFiles.length === 0) return null;

            return (
              <div className="mt-5">
                <div
                  className="mb-2 text-[11px] font-semibold"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  ไฟล์และลิงก์แนบ ({metaFiles.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {metaFiles.map((att, idx) => (
                    <AttachmentCard
                      key={`${att.title}-${idx}`}
                      title={att.title}
                      subtitle={att.subtitle}
                      href={att.href}
                      className="w-[228px]"
                    />
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Interactive Source & Quick-Jump Action Card */}
          <div
            className="mt-6 rounded-2xl p-3.5 text-xs"
            style={{
              background: "var(--bg-inset)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="text-[11px] font-semibold"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  แหล่งที่มาและลิงก์ที่เกี่ยวข้อง
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyBody()}
                className="mac-btn-glass px-2.5 py-1 text-[10.5px] font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                คัดลอกข้อความ
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Clickable Source Origin Action */}
              <button
                type="button"
                onClick={() => {
                  onSwitchTab(sourceInfo.targetTab);
                  onClose();
                }}
                className="mac-btn-glass flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold"
                style={{ color: "var(--accent)" }}
              >
                <HugeiconsIcon
                  icon={SlidersHorizontalIcon}
                  className="h-3 w-3"
                />
                <span>{sourceInfo.label}</span>
              </button>

              {/* Clickable Course Filter Chips */}
              {detectedCourses.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    onFilterTasksByCourse(code);
                    onClose();
                  }}
                  className="mac-btn-glass flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold"
                  style={{ color: courseAccentColor(code) }}
                >
                  <HugeiconsIcon icon={BookOpen01Icon} className="h-3 w-3" />
                  <span>ดูงานวิชา {code}</span>
                </button>
              ))}

              {/* Clickable Calendar Jump Date Chips */}
              {detectedDates.map((iso) => (
                <button
                  key={iso}
                  type="button"
                  onClick={() => {
                    onJumpToDate(
                      iso,
                      `เปิดวันที่ ${formatThaiDateShort(iso)} จาก Gemini Feed`,
                    );
                    onClose();
                  }}
                  className="mac-btn-glass flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  <HugeiconsIcon icon={Calendar03Icon} className="h-3 w-3" />
                  <span>ปฏิทิน {formatThaiDateShort(iso)}</span>
                </button>
              ))}

              {/* External Drive / URL Chips */}
              {detectedUrls.map((url) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mac-btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold"
                  style={{ color: "var(--success)" }}
                >
                  <HugeiconsIcon icon={LinkSquare01Icon} className="h-3 w-3" />
                  <span>
                    {url.includes("drive.google.com")
                      ? "เปิดไฟล์ใน Google Drive"
                      : "เปิดลิงก์ภายนอก"}
                  </span>
                </a>
              ))}
            </div>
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
            {primaryJumpDate ? (
              <button
                type="button"
                onClick={() => {
                  onJumpToDate(
                    primaryJumpDate,
                    `เปิดวันที่ ${formatThaiDateShort(primaryJumpDate)} จาก Gemini Feed`,
                  );
                  onClose();
                }}
                className="mac-btn-primary flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold"
              >
                <HugeiconsIcon icon={Calendar03Icon} className="h-3.5 w-3.5" />
                <span>เปิดปฏิทิน {formatThaiDateShort(primaryJumpDate)}</span>
              </button>
            ) : null}

            {item.target_tab &&
            (item.target_tab !== "overview" || !primaryJumpDate) ? (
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
