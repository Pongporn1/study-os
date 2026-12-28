import { HugeiconsIcon } from "@hugeicons/react";
import {
  Calendar03Icon,
  Cancel01Icon,
  RefreshIcon,
  SentIcon,
  SparklesIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useEffect, useMemo, useRef, useState } from "react";

import { studyApi } from "@/lib/api";
import {
  courseAccentColor,
  formatRelativeThaiTime,
  formatThaiDateShort,
} from "@/lib/format";
import type {
  AgentAlertItem,
  AgentAlertSource,
  DashboardNextSession,
} from "@/lib/types";

type FeedFilter = "all" | "mcp" | "drive" | "cron";

const READ_STORAGE_KEY = "study-os-read-alerts";

function loadReadMap(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(READ_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, boolean>)
      : {};
  } catch {
    return {};
  }
}

function saveReadMap(map: Record<string, boolean>): void {
  try {
    // Cap stored keys to prevent unbounded localStorage growth
    const keys = Object.keys(map);
    const trimmed =
      keys.length > 120
        ? Object.fromEntries(keys.slice(-120).map((k) => [k, true]))
        : map;
    localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors
  }
}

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
  alerts: AgentAlertItem[];
  nextSession: DashboardNextSession | null;
  refreshing: boolean;
  onRefresh: () => Promise<void> | void;
  onOpenProposals: () => void;
  onOpenCourses: () => void;
  onJumpToDate: (iso: string, msg?: string) => void;
  onOpenAddReminder: () => void;
  onToast: (message: string) => void;
  onUnreadChange?: (count: number) => void;
}

export function AgentFeed({
  alerts,
  nextSession,
  refreshing,
  onRefresh,
  onOpenProposals,
  onOpenCourses,
  onJumpToDate,
  onOpenAddReminder,
  onToast,
  onUnreadChange,
}: AgentFeedProps) {
  const [filter, setFilter] = useState<FeedFilter>("all");
  const [composerOpen, setComposerOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickMessage, setQuickMessage] = useState("");
  const [sendingNote, setSendingNote] = useState(false);

  const [readMap, setReadMap] = useState<Record<string, boolean>>(() =>
    loadReadMap(),
  );
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [newIds, setNewIds] = useState<Record<string, boolean>>({});
  const seenIdsRef = useRef<Set<string> | null>(null);

  // Track newly arrived alert IDs for gentle slide-in entrance
  useEffect(() => {
    if (seenIdsRef.current === null) {
      seenIdsRef.current = new Set(alerts.map((a) => a.id));
      return;
    }
    const fresh: Record<string, boolean> = {};
    for (const a of alerts) {
      if (!seenIdsRef.current.has(a.id)) {
        fresh[a.id] = true;
        seenIdsRef.current.add(a.id);
      }
    }
    if (Object.keys(fresh).length > 0) {
      setNewIds((prev) => ({ ...prev, ...fresh }));
    }
  }, [alerts]);

  const visibleAlerts = useMemo(
    () => alerts.filter((a) => !dismissedIds[a.id]),
    [alerts, dismissedIds],
  );

  const unreadCount = useMemo(
    () => visibleAlerts.filter((a) => !readMap[a.id]).length,
    [visibleAlerts, readMap],
  );

  useEffect(() => {
    onUnreadChange?.(unreadCount);
  }, [unreadCount, onUnreadChange]);

  const filteredAlerts = useMemo(() => {
    if (filter === "all") return visibleAlerts;
    if (filter === "mcp") {
      return visibleAlerts.filter(
        (a) => a.source === "mcp" || a.source === "proposal",
      );
    }
    return visibleAlerts.filter((a) => a.source === filter);
  }, [visibleAlerts, filter]);

  const markRead = (id: string) => {
    setReadMap((prev) => {
      if (prev[id]) return prev;
      const next = { ...prev, [id]: true };
      saveReadMap(next);
      return next;
    });
    setNewIds((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleMarkAllRead = () => {
    const next = { ...readMap };
    for (const a of visibleAlerts) {
      next[a.id] = true;
    }
    setReadMap(next);
    setNewIds({});
    saveReadMap(next);
    onToast("อ่านแจ้งเตือน Gemini Feed ทั้งหมดแล้ว");
  };

  const handleDismiss = async (
    e: React.MouseEvent,
    alert: AgentAlertItem,
  ) => {
    e.stopPropagation();
    if (!alert.action_id || busyId) return;
    setDismissedIds((prev) => ({ ...prev, [alert.id]: true }));
    setBusyId(alert.id);
    try {
      await studyApi.dismissAgentAlert(alert.action_id);
      await onRefresh();
    } catch (err) {
      setDismissedIds((prev) => {
        const next = { ...prev };
        delete next[alert.id];
        return next;
      });
      onToast(err instanceof Error ? err.message : "ซ่อนแจ้งเตือนไม่สำเร็จ");
    } finally {
      setBusyId(null);
    }
  };

  const handleCompleteReminder = async (
    e: React.MouseEvent,
    alert: AgentAlertItem,
  ) => {
    e.stopPropagation();
    if (!alert.action_id || busyId) return;
    setDismissedIds((prev) => ({ ...prev, [alert.id]: true }));
    setBusyId(alert.id);
    try {
      await studyApi.toggleTask(alert.action_id);
      onToast(`เช็กเสร็จแล้ว: ${alert.title}`);
      await onRefresh();
    } catch (err) {
      setDismissedIds((prev) => {
        const next = { ...prev };
        delete next[alert.id];
        return next;
      });
      onToast(err instanceof Error ? err.message : "อัปเดตเตือนความจำไม่สำเร็จ");
    } finally {
      setBusyId(null);
    }
  };

  const handleSendQuickPin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const body = quickMessage.trim();
    if (!body || sendingNote) return;
    setSendingNote(true);
    try {
      await studyApi.sendCustomAlert({
        title: quickTitle.trim() || "Gemini แจ้งเตือน",
        message: body,
        channel: "agent",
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

  const handleCardClick = (alert: AgentAlertItem) => {
    markRead(alert.id);
    if (alert.action_type === "open_proposals") {
      onOpenProposals();
      return;
    }
    if (alert.jump_date) {
      onJumpToDate(
        alert.jump_date,
        `เปิดวันที่ ${formatThaiDateShort(alert.jump_date)} จาก Gemini Feed`,
      );
      return;
    }
    if (alert.source === "drive") {
      onOpenCourses();
      return;
    }
    setExpandedIds((prev) => ({ ...prev, [alert.id]: !prev[alert.id] }));
  };

  return (
    <div
      aria-label="Gemini Feed"
      className="agent-feed-box mt-4 flex min-h-0 flex-1 flex-col pt-4"
    >
      {/* Header matching studyos_liquid_glass_ui_1.html */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="agent-pulse shrink-0" aria-hidden="true" />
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
            onClick={handleMarkAllRead}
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

      {/* Inline Quick Alert Composer */}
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

      {/* Source Filter Pills (ทั้งหมด / MCP / Drive / Cron) */}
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

      {/* Scrollable Feed List with Fade Mask */}
      <div
        id="agentFeedList"
        className="agent-feed-scroll min-h-0 flex-1 space-y-2 overflow-y-auto pb-6"
      >
        {filteredAlerts.length === 0 ? (
          <div
            className="rounded-xl p-3 text-center text-[11px] leading-relaxed"
            style={{
              background: "var(--bg-card)",
              border: "1px dashed var(--border-outer)",
              color: "var(--text-tertiary)",
            }}
          >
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
          filteredAlerts.map((alert) => {
            const st = SOURCE_STYLE[alert.source] ?? SOURCE_STYLE.mcp;
            const isRead = Boolean(readMap[alert.id]);
            const isNew = Boolean(newIds[alert.id]);
            const isExpanded = Boolean(expandedIds[alert.id]);

            return (
              <div
                key={alert.id}
                role="button"
                tabIndex={0}
                onClick={() => handleCardClick(alert)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleCardClick(alert);
                  }
                }}
                className={`agent-feed-item w-full cursor-pointer p-2.5 text-left ${
                  isRead ? "is-read" : ""
                } ${isNew ? "is-new" : ""}`}
              >
                <div className="mb-1 flex items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[9.5px] font-bold"
                      style={{ background: st.bg, color: st.color }}
                    >
                      {st.label}
                    </span>
                    {alert.course_code ? (
                      <span
                        className="rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-semibold"
                        style={{
                          background: `${courseAccentColor(alert.course_code)}22`,
                          color: courseAccentColor(alert.course_code),
                        }}
                      >
                        {alert.course_code}
                      </span>
                    ) : null}
                    {!isRead ? (
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ background: "var(--accent)" }}
                      />
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {alert.timestamp ? (
                      <span
                        className="text-[10px] tabular-nums"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {formatRelativeThaiTime(alert.timestamp)}
                      </span>
                    ) : null}

                    {alert.action_type === "toggle_task" && alert.action_id ? (
                      <button
                        type="button"
                        onClick={(e) => void handleCompleteReminder(e, alert)}
                        disabled={busyId === alert.id}
                        title="เช็กเสร็จแล้ว"
                        aria-label={`เช็กเสร็จ ${alert.title}`}
                        className="flex h-4 w-4 items-center justify-center rounded-full border transition-transform hover:scale-110"
                        style={{
                          borderColor: "var(--success)",
                          background: "var(--success-soft)",
                          color: "var(--success)",
                        }}
                      >
                        <HugeiconsIcon icon={Tick02Icon} className="h-2.5 w-2.5" />
                      </button>
                    ) : alert.action_type === "dismiss" && alert.action_id ? (
                      <button
                        type="button"
                        onClick={(e) => void handleDismiss(e, alert)}
                        disabled={busyId === alert.id}
                        title="ลบแจ้งเตือนนี้"
                        aria-label={`ซ่อน ${alert.title}`}
                        className="rounded-full p-0.5 opacity-60 transition-opacity hover:opacity-100"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        <HugeiconsIcon
                          icon={Cancel01Icon}
                          className="h-2.5 w-2.5"
                        />
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="text-[11.5px] leading-snug font-semibold">
                  {alert.title}
                </div>
                {alert.body ? (
                  <div
                    className={`mt-0.5 text-[10.5px] leading-relaxed ${
                      isExpanded ? "whitespace-pre-line" : "line-clamp-2"
                    }`}
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {alert.body}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
