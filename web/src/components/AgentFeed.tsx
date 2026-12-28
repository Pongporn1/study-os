import { HugeiconsIcon } from "@hugeicons/react";
import {
  Calendar03Icon,
  Cancel01Icon,
  PencilEdit02Icon,
  RefreshIcon,
  SentIcon,
  SparklesIcon,
} from "@hugeicons/core-free-icons";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  AgentBotAvatar,
  useBotRoster,
} from "@/components/AgentBotAvatar";
import { studyApi } from "@/lib/api";
import {
  courseAccentColor,
  formatRelativeThaiTime,
  formatThaiDateShort,
} from "@/lib/format";
import type {
  AgentAlertSource,
  AgentFeedItem,
  DashboardNextSession,
} from "@/lib/types";

type FeedFilter = "all" | "mcp" | "drive" | "cron";

const SOURCE_STYLE: Record<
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

interface AgentFeedProps {
  variant: "sidebar" | "strip";
  items: AgentFeedItem[];
  unreadCount: number;
  nextSession: DashboardNextSession | null;
  refreshing: boolean;
  onRefresh: () => Promise<void> | void;
  onOpenMessage: (item: AgentFeedItem, visibleList: AgentFeedItem[]) => void;
  onMarkAllRead: () => Promise<void> | void;
  onJumpToDate: (iso: string, msg?: string) => void;
  onOpenAddReminder: () => void;
  onCustomizeBot: (source: AgentAlertSource) => void;
  onToast: (message: string) => void;
}

export function AgentFeed({
  variant,
  items,
  unreadCount,
  nextSession,
  refreshing,
  onRefresh,
  onOpenMessage,
  onMarkAllRead,
  onJumpToDate,
  onOpenAddReminder,
  onCustomizeBot,
  onToast,
}: AgentFeedProps) {
  const { roster } = useBotRoster();
  const [filter, setFilter] = useState<FeedFilter>("all");
  const [composerOpen, setComposerOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickMessage, setQuickMessage] = useState("");
  const [sendingNote, setSendingNote] = useState(false);

  const [newIds, setNewIds] = useState<Record<string, boolean>>({});
  const seenIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (seenIdsRef.current === null) {
      seenIdsRef.current = new Set(items.map((a) => a.id));
      return;
    }
    const fresh: Record<string, boolean> = {};
    for (const a of items) {
      if (!seenIdsRef.current.has(a.id)) {
        fresh[a.id] = true;
        seenIdsRef.current.add(a.id);
      }
    }
    if (Object.keys(fresh).length > 0) {
      setNewIds((prev) => ({ ...prev, ...fresh }));
    }
  }, [items]);

  const filteredItems = useMemo(() => {
    if (filter === "all") return items;
    if (filter === "mcp") {
      return items.filter((a) => a.source === "mcp" || a.source === "proposal");
    }
    return items.filter((a) => a.source === filter);
  }, [items, filter]);

  const handleSendQuickPin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const body = quickMessage.trim();
    if (!body || sendingNote) return;
    setSendingNote(true);
    try {
      await studyApi.sendCustomAlert({
        title: quickTitle.trim() || "Gemini แจ้งเตือน",
        message: body,
        channel: "all",
        dry_run: false,
      });
      setQuickTitle("");
      setQuickMessage("");
      setComposerOpen(false);
      setFilter("all");
      onToast("ส่งแจ้งเตือนเข้า Gemini Feed แล้ว");
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "บันทึกแจ้งเตือนไม่สำเร็จ");
    } finally {
      setSendingNote(false);
    }
  };

  const renderCard = (item: AgentFeedItem, extraClass: string) => {
    const st = SOURCE_STYLE[item.source] ?? SOURCE_STYLE.mcp;
    const botProfile = roster[item.source] ?? roster.mcp;
    const isNew = Boolean(newIds[item.id]);

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onOpenMessage(item, filteredItems)}
        className={`agent-feed-item flex cursor-pointer items-start gap-2.5 p-2.5 text-left ${extraClass} ${
          item.read ? "is-read" : ""
        } ${isNew ? "is-new" : ""}`}
      >
        {/* Borderless floating BotAvatar (no box clipping jump overscan) */}
        <div className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-visible">
          <AgentBotAvatar
            source={item.source}
            profileOverride={botProfile}
            size={34}
            interactive={false}
            state={item.read ? "sleeping" : "default"}
            seedKey={item.id}
            jumpEvery={item.read ? 0 : 12}
          />
          {!item.read ? (
            <span
              className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full"
              style={{
                background: "var(--accent)",
                boxShadow: "0 0 6px rgba(10, 132, 255, 0.85)",
              }}
            />
          ) : null}
        </div>

        <div className="min-w-0 flex-1">
          <div className="mb-0.5 flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1">
              <span
                className="truncate text-[10.5px] font-semibold"
                style={{ color: "var(--text-secondary)" }}
              >
                {botProfile.shortName}
              </span>
              <span
                className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] leading-none font-bold"
                style={{ background: st.bg, color: st.color }}
              >
                {st.label}
              </span>
              {item.course_code ? (
                <span
                  className="hidden shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9px] leading-none font-semibold sm:inline"
                  style={{
                    background: `${courseAccentColor(item.course_code)}22`,
                    color: courseAccentColor(item.course_code),
                  }}
                >
                  {item.course_code}
                </span>
              ) : null}
              {item.starred ? (
                <svg
                  className="h-2.5 w-2.5 shrink-0"
                  style={{ color: "var(--warning)" }}
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-label="ติดดาว"
                >
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                </svg>
              ) : null}
            </div>

            <span
              className="shrink-0 text-[9.5px] tabular-nums"
              style={{ color: "var(--text-tertiary)" }}
            >
              {formatRelativeThaiTime(item.created_at)}
            </span>
          </div>

          <div className="line-clamp-1 text-[11.5px] leading-snug font-semibold">
            {item.title}
          </div>
          {item.body ? (
            <div
              className="mt-0.5 line-clamp-2 text-[10.5px] leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              {item.body}
            </div>
          ) : null}
        </div>
      </button>
    );
  };

  /* iPad & Mobile Always-Visible Horizontal Strip (< 1024px) */
  if (variant === "strip") {
    return (
      <section aria-label="Gemini Feed" className="mb-4 lg:hidden">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <AgentBotAvatar
              source="mcp"
              size={24}
              interactive={true}
              state={
                refreshing || sendingNote
                  ? "working"
                  : unreadCount > 0
                    ? "default"
                    : "sleeping"
              }
              whirl={refreshing || sendingNote ? 1 : 0}
              seedKey="header-strip-bot"
            />
            <span className="text-xs font-bold tracking-tight whitespace-nowrap">
              Gemini Feed
            </span>
            <span
              className="rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
              style={{
                background: "var(--accent-soft)",
                color: "var(--accent)",
                opacity: unreadCount > 0 ? 1 : 0.45,
              }}
            >
              {unreadCount}
            </span>

            {/* Filter pills visible on iPad (>=768px), hidden on Mobile (<768px) to avoid crowding */}
            <div className="ml-1 hidden items-center gap-1 md:flex">
              {(
                [
                  { id: "all", label: "ทั้งหมด" },
                  { id: "mcp", label: "MCP" },
                  { id: "drive", label: "Drive" },
                  { id: "cron", label: "Cron" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`feed-filter-pill ${filter === tab.id ? "active" : ""}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onCustomizeBot(filter === "all" ? "mcp" : filter)}
              className="mac-btn-glass flex h-6 w-6 items-center justify-center"
              title="ปรับแต่งตัวละคร Bot"
              aria-label="ปรับแต่งตัวละคร Bot"
            >
              <HugeiconsIcon icon={PencilEdit02Icon} className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={() => setComposerOpen((v) => !v)}
              className="mac-btn-glass flex items-center gap-1 px-2 py-1 text-[10px] font-semibold"
              title="ส่งแจ้งเตือนเข้า Gemini Feed"
            >
              <HugeiconsIcon
                icon={composerOpen ? Cancel01Icon : SparklesIcon}
                className="h-3 w-3"
                style={{ color: "var(--accent)" }}
              />
              <span>{composerOpen ? "ปิด" : "ส่งเตือน"}</span>
            </button>

            <button
              type="button"
              onClick={() => void onMarkAllRead()}
              className="mac-btn-glass flex h-6 w-6 items-center justify-center"
              title="อ่านทั้งหมด"
              aria-label="อ่านทั้งหมด"
            >
              <svg
                className="h-3 w-3"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M18 6 7 17l-5-5" />
                <path d="m22 10-7.5 7.5L13 16" />
              </svg>
            </button>

            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              className="mac-btn-glass flex h-6 w-6 items-center justify-center"
              title="รีเฟรชแจ้งเตือน"
              aria-label="รีเฟรชแจ้งเตือน"
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>

        {composerOpen ? (
          <form
            onSubmit={handleSendQuickPin}
            className="mb-2.5 space-y-2 rounded-2xl p-3"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="หัวข้อ (ไม่ใส่ก็ได้)"
              className="mac-input w-full px-3 py-1.5 text-xs"
            />
            <textarea
              rows={2}
              value={quickMessage}
              onChange={(e) => setQuickMessage(e.target.value)}
              placeholder="พิมพ์ข้อความเตือนลง Gemini Feed + มือถือ..."
              className="mac-input w-full resize-none px-3 py-1.5 text-xs"
              required
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setComposerOpen(false);
                  onOpenAddReminder();
                }}
                className="mac-btn-glass flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                <HugeiconsIcon icon={Calendar03Icon} className="h-3 w-3" />
                <span>ตั้งเตือนมีเวลา</span>
              </button>
              <button
                type="submit"
                disabled={sendingNote || !quickMessage.trim()}
                className="mac-btn-primary flex items-center gap-1 px-3 py-1 text-[11px] font-semibold"
              >
                <HugeiconsIcon icon={SentIcon} className="h-3 w-3" />
                <span>{sendingNote ? "กำลังส่ง…" : "ส่ง"}</span>
              </button>
            </div>
          </form>
        ) : null}

        {filteredItems.length === 0 ? (
          <div
            className="flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-[11px]"
            style={{
              background: "var(--bg-card)",
              border: "1px dashed var(--border-outer)",
              color: "var(--text-tertiary)",
            }}
          >
            <span>ยังไม่มีแจ้งเตือนใหม่จาก Gemini · MCP / Cron จะเด้งขึ้นอัตโนมัติ</span>
            {nextSession ? (
              <button
                type="button"
                onClick={() =>
                  onJumpToDate(
                    nextSession.date,
                    `เปิดวันที่ ${formatThaiDateShort(nextSession.date)}`,
                  )
                }
                className="shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-semibold"
                style={{
                  background: "var(--accent-soft)",
                  color: "var(--accent)",
                }}
              >
                {nextSession.course_code} ·{" "}
                {nextSession.is_today
                  ? "วันนี้"
                  : formatThaiDateShort(nextSession.date)}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1">
            {filteredItems.map((item) =>
              renderCard(item, "w-[244px] sm:w-[256px] shrink-0 snap-start"),
            )}
          </div>
        )}
      </section>
    );
  }

  /* PC Vertical Sidebar Feed (>= 1024px) — No outer box, thin border-top + bottom fade mask */
  return (
    <div
      aria-label="Gemini Feed"
      className="agent-feed-box mt-4 hidden min-h-0 flex-1 flex-col pt-4 lg:flex"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <AgentBotAvatar
            source="mcp"
            size={26}
            interactive={true}
            state={
              refreshing || sendingNote
                ? "working"
                : unreadCount > 0
                  ? "default"
                  : "sleeping"
            }
            whirl={refreshing || sendingNote ? 1 : 0}
            seedKey="header-sidebar-bot"
          />
          <span className="text-xs font-bold tracking-tight whitespace-nowrap">
            Gemini Feed
          </span>
          <span
            id="agentFeedBadge"
            className="rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
            style={{
              background: "var(--accent-soft)",
              color: "var(--accent)",
              opacity: unreadCount > 0 ? 1 : 0.45,
            }}
          >
            {unreadCount}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onCustomizeBot(filter === "all" ? "mcp" : filter)}
            className="mac-btn-glass flex h-6 w-6 items-center justify-center"
            title="ปรับแต่งตัวละคร Bot"
            aria-label="ปรับแต่งตัวละคร Bot"
          >
            <HugeiconsIcon icon={PencilEdit02Icon} className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={() => setComposerOpen((v) => !v)}
            className="mac-btn-glass flex items-center gap-1 px-2 py-1 text-[10px] font-semibold"
            title="ส่งแจ้งเตือน / ปักหมุดเข้า Gemini Feed"
          >
            <HugeiconsIcon
              icon={composerOpen ? Cancel01Icon : SparklesIcon}
              className="h-3 w-3"
              style={{ color: "var(--accent)" }}
            />
            <span>{composerOpen ? "ปิด" : "ส่งเตือน"}</span>
          </button>

          <button
            type="button"
            onClick={() => void onMarkAllRead()}
            className="mac-btn-glass flex h-6 w-6 items-center justify-center"
            title="อ่านทั้งหมด"
            aria-label="อ่านทั้งหมด"
          >
            <svg
              className="h-3 w-3"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 6 7 17l-5-5" />
              <path d="m22 10-7.5 7.5L13 16" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={refreshing}
            className="mac-btn-glass flex h-6 w-6 items-center justify-center"
            title="รีเฟรชแจ้งเตือนจาก D1 / MCP"
            aria-label="รีเฟรชแจ้งเตือน"
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      </div>

      {composerOpen ? (
        <form
          onSubmit={handleSendQuickPin}
          className="mb-2.5 space-y-2 rounded-xl p-2.5"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="หัวข้อ (ไม่ใส่ก็ได้)"
            className="mac-input w-full px-2.5 py-1.5 text-[11.5px]"
          />
          <textarea
            rows={2}
            value={quickMessage}
            onChange={(e) => setQuickMessage(e.target.value)}
            placeholder="พิมพ์ข้อความเตือนลง Gemini Feed..."
            className="mac-input w-full resize-none px-2.5 py-1.5 text-[11.5px]"
            required
          />
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => {
                setComposerOpen(false);
                onOpenAddReminder();
              }}
              className="mac-btn-glass flex items-center gap-1 px-2 py-1 text-[10px] font-medium"
              style={{ color: "var(--text-secondary)" }}
            >
              <HugeiconsIcon icon={Calendar03Icon} className="h-3 w-3" />
              <span>ตั้งเตือนมีเวลา</span>
            </button>
            <button
              type="submit"
              disabled={sendingNote || !quickMessage.trim()}
              className="mac-btn-primary flex items-center gap-1 px-2.5 py-1 text-[10.5px] font-semibold"
            >
              <HugeiconsIcon icon={SentIcon} className="h-3 w-3" />
              <span>{sendingNote ? "กำลังส่ง…" : "บันทึก"}</span>
            </button>
          </div>
        </form>
      ) : null}

      <div
        id="agentFeedFilters"
        className="mb-2.5 flex items-center gap-1 overflow-x-auto"
      >
        {(
          [
            { id: "all", label: "ทั้งหมด" },
            { id: "mcp", label: "MCP" },
            { id: "drive", label: "Drive" },
            { id: "cron", label: "Cron" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`feed-filter-pill ${filter === tab.id ? "active" : ""}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        id="agentFeedList"
        className="agent-feed-scroll min-h-0 flex-1 space-y-2 overflow-y-auto pb-6"
      >
        {filteredItems.length === 0 ? (
          <div
            className="flex flex-col items-center rounded-xl p-3 text-center text-[11px] leading-relaxed"
            style={{
              background: "var(--bg-card)",
              border: "1px dashed var(--border-outer)",
              color: "var(--text-tertiary)",
            }}
          >
            <AgentBotAvatar
              source={filter === "all" ? "mcp" : filter}
              size={48}
              interactive={true}
              state="default"
              seedKey={`empty-${filter}`}
              className="mb-1.5"
            />
            <div>
              {filter === "all"
                ? "ยังไม่มีแจ้งเตือนใหม่จาก Gemini"
                : "ไม่มีแจ้งเตือนในหมวดนี้"}
            </div>
            {filter === "all" ? (
              <>
                <div className="mt-1 text-[10px] leading-relaxed">
                  แจ้งเตือนจาก MCP <code>send_notification</code>, Drive และ Cron
                  จะเด้งขึ้นมาอัตโนมัติ
                </div>
                {nextSession ? (
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToDate(
                        nextSession.date,
                        `เปิดวันที่ ${formatThaiDateShort(nextSession.date)}`,
                      )
                    }
                    className="mt-2.5 w-full rounded-lg px-2.5 py-1.5 text-left text-[10.5px] transition-colors"
                    style={{
                      background: "var(--bg-inset)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    <span
                      className="font-semibold"
                      style={{ color: "var(--accent)" }}
                    >
                      คาบถัดไป ·{" "}
                      {nextSession.is_today
                        ? "วันนี้"
                        : formatThaiDateShort(nextSession.date)}
                    </span>{" "}
                    · {nextSession.course_code}
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
        ) : (
          filteredItems.map((item) => renderCard(item, "w-full"))
        )}
      </div>
    </div>
  );
}
