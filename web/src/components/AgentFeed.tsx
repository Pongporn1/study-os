import { HugeiconsIcon } from "@hugeicons/react";
import { PencilEdit02Icon, RefreshIcon } from "@hugeicons/core-free-icons";
import { memo, useEffect, useMemo, useRef, useState } from "react";

import {
  AgentBotAvatar,
  useBotRoster,
} from "@/components/AgentBotAvatar";
import { NotificationBadge } from "@/components/NotificationBadge";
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
  collapsed?: boolean;
  onExpandSidebar?: () => void;
  items: AgentFeedItem[];
  unreadCount: number;
  nextSession: DashboardNextSession | null;
  refreshing: boolean;
  onRefresh: () => Promise<void> | void;
  onOpenMessage: (item: AgentFeedItem, visibleList: AgentFeedItem[]) => void;
  onMarkAllRead: () => Promise<void> | void;
  onJumpToDate: (iso: string, msg?: string) => void;
  onCustomizeBot: (source: AgentAlertSource) => void;
}

export const AgentFeed = memo(function AgentFeed({
  variant,
  collapsed = false,
  onExpandSidebar,
  items,
  unreadCount,
  nextSession,
  refreshing,
  onRefresh,
  onOpenMessage,
  onMarkAllRead,
  onJumpToDate,
  onCustomizeBot,
}: AgentFeedProps) {
  const { roster } = useBotRoster();
  const [filter, setFilter] = useState<FeedFilter>("all");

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

  const renderCard = (item: AgentFeedItem, idx: number, extraClass: string) => {
    const st = SOURCE_STYLE[item.source] ?? SOURCE_STYLE.mcp;
    const botProfile = roster[item.source] ?? roster.mcp;
    const isNew = Boolean(newIds[item.id]);
    const pauseAvatar = collapsed || item.read || idx >= 3;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onOpenMessage(item, filteredItems)}
        className={`agent-feed-item flex cursor-pointer items-start gap-2.5 p-2.5 text-left ${extraClass} ${
          item.read ? "is-read" : ""
        } ${isNew ? "is-new" : ""}`}
      >
        {/* Borderless floating BotAvatar with transitions.dev Notification badge */}
        <div className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-visible">
          <AgentBotAvatar
            source={item.source}
            profileOverride={botProfile}
            size={34}
            interactive={false}
            paused={pauseAvatar}
            state={item.read ? "sleeping" : "default"}
            seedKey={item.id}
            jumpEvery={item.read ? 0 : 12}
          />
          <NotificationBadge open={!item.read} dot tight tone="accent" />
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
          <div className="flex min-w-0 items-center gap-2">
            <div className="relative inline-flex items-center justify-center">
              <AgentBotAvatar
                source="mcp"
                size={24}
                interactive={true}
                paused={!refreshing && unreadCount === 0}
                state={
                  refreshing
                    ? "working"
                    : unreadCount > 0
                      ? "default"
                      : "sleeping"
                }
                whirl={refreshing ? 1 : 0}
                seedKey="header-strip-bot"
              />
              <NotificationBadge count={unreadCount} max={9} tone="danger" tight />
            </div>
            <span className="text-xs font-bold tracking-tight whitespace-nowrap">
              Gemini Feed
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
            {filteredItems.map((item, idx) =>
              renderCard(item, idx, "w-[244px] sm:w-[256px] shrink-0 snap-start"),
            )}
          </div>
        )}
      </section>
    );
  }

  /* PC Vertical Sidebar Feed (>= 1024px) — No outer box, thin border-top + bottom fade mask + compact rail bot when collapsed */
  return (
    <div
      aria-label="Gemini Feed"
      className="agent-feed-box relative mt-4 hidden min-h-0 flex-1 flex-col pt-3 lg:flex"
    >
      {/* Collapsed Rail Bot Trigger (only runs avatar canvas when sidebar is actually collapsed) */}
      <div className="sidebar-feed-rail" aria-hidden={!collapsed}>
        <button
          type="button"
          tabIndex={collapsed ? 0 : -1}
          onClick={() => onExpandSidebar?.()}
          className="nav-item sidebar-tip-anchor relative flex h-11 w-11 items-center justify-center"
          aria-label="เปิด Gemini Feed"
        >
          <span className="relative inline-flex items-center justify-center">
            {collapsed ? (
              <AgentBotAvatar
                source="mcp"
                size={30}
                interactive={true}
                paused={!refreshing && unreadCount === 0}
                state={
                  refreshing
                    ? "working"
                    : unreadCount > 0
                      ? "default"
                      : "sleeping"
                }
                whirl={refreshing ? 1 : 0}
                seedKey="rail-sidebar-bot"
              />
            ) : null}
            <NotificationBadge count={unreadCount} max={9} tone="danger" tight />
          </span>
          <span className="sidebar-tooltip" aria-hidden="true">
            Gemini Feed{unreadCount > 0 ? ` (${unreadCount} ใหม่)` : ""}
          </span>
        </button>
      </div>

      {/* Expanded Full Vertical Gemini Feed (clipped wrapper + stable 264px inner width prevents text re-wrapping during collapse) */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div
          className="sidebar-feed-expanded flex min-h-0 w-[264px] flex-1 flex-col"
          aria-hidden={collapsed}
        >
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-2">
            <div className="relative inline-flex items-center justify-center">
              <AgentBotAvatar
                source="mcp"
                size={26}
                interactive={!collapsed}
                paused={collapsed || (!refreshing && unreadCount === 0)}
                state={
                  refreshing
                    ? "working"
                    : unreadCount > 0
                      ? "default"
                      : "sleeping"
                }
                whirl={refreshing ? 1 : 0}
                seedKey="header-sidebar-bot"
              />
              <NotificationBadge count={unreadCount} max={9} tone="danger" tight />
            </div>
            <span className="text-xs font-bold tracking-tight whitespace-nowrap">
              Gemini Feed
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              tabIndex={collapsed ? -1 : 0}
              onClick={() => onCustomizeBot(filter === "all" ? "mcp" : filter)}
              className="mac-btn-glass flex h-6 w-6 items-center justify-center"
              title="ปรับแต่งตัวละคร Bot"
              aria-label="ปรับแต่งตัวละคร Bot"
            >
              <HugeiconsIcon icon={PencilEdit02Icon} className="h-3 w-3" />
            </button>

            <button
              type="button"
              tabIndex={collapsed ? -1 : 0}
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
              tabIndex={collapsed ? -1 : 0}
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

        <div
          id="agentFeedFilters"
          className="mb-2.5 flex items-center gap-1 overflow-x-auto px-1"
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
              tabIndex={collapsed ? -1 : 0}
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
                      tabIndex={collapsed ? -1 : 0}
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
            filteredItems.map((item, idx) => renderCard(item, idx, "w-full"))
          )}
        </div>
        </div>
      </div>
    </div>
  );
});
