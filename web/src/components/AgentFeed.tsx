import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  Calendar03Icon,
  Cancel01Icon,
  Clock01Icon,
  InboxCheckIcon,
  Notification01Icon,
  PlusSignIcon,
  RefreshIcon,
  SentIcon,
  SparklesIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useMemo, useState } from "react";

import { studyApi } from "@/lib/api";
import {
  courseAccentColor,
  formatBangkokTimestamp,
  formatThaiDateShort,
} from "@/lib/format";
import type { AgentAlertItem, DashboardNextSession } from "@/lib/types";

type FeedFilter = "all" | "gemini" | "reminders";

interface AgentFeedProps {
  alerts: AgentAlertItem[];
  nextSession: DashboardNextSession | null;
  lastSyncedAt: string | null;
  refreshing: boolean;
  onRefresh: () => Promise<void> | void;
  onOpenProposals: () => void;
  onJumpToDate: (iso: string, msg?: string) => void;
  onOpenAddReminder: () => void;
  onToast: (message: string) => void;
}

export function AgentFeed({
  alerts,
  nextSession,
  lastSyncedAt,
  refreshing,
  onRefresh,
  onOpenProposals,
  onJumpToDate,
  onOpenAddReminder,
  onToast,
}: AgentFeedProps) {
  const [filter, setFilter] = useState<FeedFilter>("all");
  const [composerOpen, setComposerOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickMessage, setQuickMessage] = useState("");
  const [sendingNote, setSendingNote] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const visibleAlerts = useMemo(
    () => alerts.filter((a) => !dismissedIds[a.id]),
    [alerts, dismissedIds],
  );

  const geminiCount = useMemo(
    () =>
      visibleAlerts.filter(
        (a) => a.kind === "gemini" || a.kind === "proposal" || a.kind === "system",
      ).length,
    [visibleAlerts],
  );

  const reminderUrgentCount = useMemo(
    () =>
      visibleAlerts.filter(
        (a) => a.kind === "reminder" || a.kind === "urgent",
      ).length,
    [visibleAlerts],
  );

  const filteredAlerts = useMemo(() => {
    if (filter === "gemini") {
      return visibleAlerts.filter(
        (a) => a.kind === "gemini" || a.kind === "proposal" || a.kind === "system",
      );
    }
    if (filter === "reminders") {
      return visibleAlerts.filter(
        (a) => a.kind === "reminder" || a.kind === "urgent",
      );
    }
    return visibleAlerts;
  }, [visibleAlerts, filter]);

  const showFilters =
    visibleAlerts.length > 0 && geminiCount > 0 && reminderUrgentCount > 0;

  const handleDismiss = async (alert: AgentAlertItem) => {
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

  const handleCompleteReminder = async (alert: AgentAlertItem) => {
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
        title: quickTitle.trim() || "โน้ตเตือนจาก Gemini Feed",
        message: body,
        channel: "agent",
        dry_run: false,
      });
      setQuickTitle("");
      setQuickMessage("");
      setComposerOpen(false);
      onToast("ปักหมุดแจ้งเตือนไว้ที่แถบซ้ายแล้ว");
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "บันทึกแจ้งเตือนไม่สำเร็จ");
    } finally {
      setSendingNote(false);
    }
  };

  const handleCardBodyClick = (alert: AgentAlertItem) => {
    if (alert.action_type === "open_proposals") {
      onOpenProposals();
      return;
    }
    if (alert.jump_date) {
      onJumpToDate(
        alert.jump_date,
        `ข้ามไปยังวันที่ ${formatThaiDateShort(alert.jump_date)}`,
      );
      return;
    }
    setExpandedIds((prev) => ({ ...prev, [alert.id]: !prev[alert.id] }));
  };

  const renderBadgeAndIcon = (alert: AgentAlertItem) => {
    switch (alert.kind) {
      case "gemini":
        return {
          label: "Gemini",
          icon: SparklesIcon,
          iconBg: "linear-gradient(135deg, #4285f4, #9b72cb 58%, #d96570)",
          iconColor: "#ffffff",
          badgeClass: "gemini-pill",
        };
      case "proposal":
        return {
          label: "รอตรวจอนุมัติ",
          icon: InboxCheckIcon,
          iconBg: "var(--accent-soft)",
          iconColor: "var(--accent)",
          badgeStyle: {
            background: "var(--accent-soft)",
            color: "var(--accent)",
          },
        };
      case "reminder":
        return {
          label: "เตือนความจำ",
          icon: Notification01Icon,
          iconBg:
            alert.severity === "danger"
              ? "var(--danger-soft)"
              : "var(--warning-soft)",
          iconColor:
            alert.severity === "danger" ? "var(--danger)" : "var(--warning)",
          badgeStyle: {
            background:
              alert.severity === "danger"
                ? "var(--danger-soft)"
                : "var(--warning-soft)",
            color:
              alert.severity === "danger" ? "var(--danger)" : "var(--warning)",
          },
        };
      case "urgent":
        return {
          label: alert.severity === "danger" ? "เลยกำหนด" : "เร่งด่วน",
          icon: Alert02Icon,
          iconBg:
            alert.severity === "danger"
              ? "var(--danger-soft)"
              : "var(--warning-soft)",
          iconColor:
            alert.severity === "danger" ? "var(--danger)" : "var(--warning)",
          badgeStyle: {
            background:
              alert.severity === "danger"
                ? "var(--danger-soft)"
                : "var(--warning-soft)",
            color:
              alert.severity === "danger" ? "var(--danger)" : "var(--warning)",
          },
        };
      default:
        return {
          label: "อัตโนมัติ",
          icon: Clock01Icon,
          iconBg: "var(--bg-inset)",
          iconColor: "var(--text-secondary)",
          badgeStyle: {
            background: "var(--bg-inset)",
            color: "var(--text-secondary)",
          },
        };
    }
  };

  return (
    <section
      aria-label="Gemini Agent Feed"
      className="agent-feed-shell flex min-h-0 flex-1 flex-col p-3"
    >
      {/* Header */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="gemini-orb-badge relative flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white">
            <HugeiconsIcon icon={SparklesIcon} className="h-3.5 w-3.5" />
            <span
              className="absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full ring-2"
              style={{
                background: "var(--success)",
                boxShadow: "0 0 6px rgba(48, 209, 88, 0.7)",
                borderColor: "var(--bg-sidebar)",
              }}
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[12.5px] font-semibold tracking-tight">
                Gemini แจ้งเตือน
              </span>
              {visibleAlerts.length > 0 ? (
                <span className="gemini-pill rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold tabular-nums">
                  {visibleAlerts.length}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setComposerOpen((v) => !v)}
            className="mac-btn-glass flex h-6 w-6 items-center justify-center p-0"
            title="ปักหมุดแจ้งเตือน / เพิ่มเตือนความจำ"
            aria-label="ปักหมุดแจ้งเตือน"
          >
            <HugeiconsIcon
              icon={composerOpen ? Cancel01Icon : PlusSignIcon}
              className="h-3.5 w-3.5"
            />
          </button>
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={refreshing}
            className="mac-btn-glass flex h-6 w-6 items-center justify-center p-0"
            title="รีเฟรชแจ้งเตือนจาก Gemini"
            aria-label="รีเฟรชแจ้งเตือน"
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* Inline Quick Pin / Add Reminder Composer */}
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
            className="glass-input w-full px-2.5 py-1.5 text-[11.5px]"
          />
          <textarea
            rows={2}
            value={quickMessage}
            onChange={(e) => setQuickMessage(e.target.value)}
            placeholder="พิมพ์โน้ตปักหมุดเตือนไว้ด้านซ้าย..."
            className="glass-input w-full resize-none px-2.5 py-1.5 text-[11.5px]"
            required
          />
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => {
                setComposerOpen(false);
                onOpenAddReminder();
              }}
              className="mac-btn-glass flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium"
              style={{ color: "var(--text-secondary)" }}
            >
              <HugeiconsIcon icon={Calendar03Icon} className="h-3 w-3" />
              <span>ตั้งเตือนมีเวลา</span>
            </button>
            <button
              type="submit"
              disabled={sendingNote || !quickMessage.trim()}
              className="mac-btn-primary flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold"
            >
              <HugeiconsIcon icon={SentIcon} className="h-3 w-3" />
              <span>{sendingNote ? "กำลังบันทึก…" : "ปักหมุด"}</span>
            </button>
          </div>
        </form>
      ) : null}

      {/* Compact Filter Chips when mixed alert kinds exist */}
      {showFilters ? (
        <div className="mb-2 flex items-center gap-1">
          {(
            [
              { id: "all", label: `ทั้งหมด (${visibleAlerts.length})` },
              { id: "gemini", label: `Gemini (${geminiCount})` },
              { id: "reminders", label: `เตือน/ด่วน (${reminderUrgentCount})` },
            ] as const
          ).map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id)}
                className="rounded-full px-2 py-0.5 text-[10.5px] font-medium transition-colors"
                style={{
                  background: active ? "var(--accent-soft)" : "transparent",
                  color: active ? "var(--accent)" : "var(--text-tertiary)",
                  border: active
                    ? "1px solid rgba(10, 132, 255, 0.25)"
                    : "1px solid transparent",
                }}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Scrollable Feed Items */}
      <div className="min-h-[140px] flex-1 space-y-2 overflow-y-auto pr-0.5">
        {filteredAlerts.length === 0 ? (
          <div
            className="flex h-full flex-col justify-between rounded-2xl p-3 text-[11.5px] leading-relaxed"
            style={{
              background: "var(--bg-card)",
              border: "1px dashed var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            <div>
              <div
                className="mb-1 flex items-center gap-1.5 font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                <HugeiconsIcon
                  icon={SparklesIcon}
                  className="h-3.5 w-3.5"
                  style={{ color: "#9b72cb" }}
                />
                <span>Gemini พร้อมช่วยเตือนแล้ว</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                เมื่อให้ Gemini ส่งแจ้งเตือนผ่าน MCP (<code>send_notification</code>)
                เพิ่มเตือนความจำ หรือตรวจไฟล์ใหม่ ข้อความจะรวมอยู่ด้านซ้ายนี้ทันที
              </p>

              {nextSession ? (
                <button
                  type="button"
                  onClick={() =>
                    onJumpToDate(
                      nextSession.date,
                      `ข้ามไปคาบ ${nextSession.course_code}`,
                    )
                  }
                  className="mt-2.5 flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div className="min-w-0">
                    <div
                      className="text-[10px] font-semibold"
                      style={{ color: "var(--accent)" }}
                    >
                      คาบถัดไป ·{" "}
                      {nextSession.is_today
                        ? "วันนี้"
                        : formatThaiDateShort(nextSession.date)}
                      {nextSession.start_time
                        ? ` ${nextSession.start_time}`
                        : ""}
                    </div>
                    <div
                      className="truncate text-[11.5px] font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {nextSession.course_code} · {nextSession.title}
                    </div>
                  </div>
                </button>
              ) : null}
            </div>

            <div className="mt-3 flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenAddReminder}
                className="mac-btn-glass flex flex-1 items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium"
              >
                <HugeiconsIcon icon={Notification01Icon} className="h-3 w-3" />
                <span>ตั้งเตือน</span>
              </button>
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className="mac-btn-glass flex flex-1 items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium"
              >
                <HugeiconsIcon icon={PlusSignIcon} className="h-3 w-3" />
                <span>ปักหมุดโน้ต</span>
              </button>
            </div>
          </div>
        ) : (
          filteredAlerts.map((alert) => {
            const meta = renderBadgeAndIcon(alert);
            const isExpanded = Boolean(expandedIds[alert.id]);
            const isClickable =
              alert.action_type === "open_proposals" ||
              Boolean(alert.jump_date) ||
              alert.body.length > 72;

            return (
              <article
                key={alert.id}
                className="agent-alert-card p-2.5"
              >
                <div className="flex items-start gap-2">
                  {/* Left Badge / Check Trigger */}
                  {alert.action_type === "toggle_task" && alert.action_id ? (
                    <button
                      type="button"
                      onClick={() => void handleCompleteReminder(alert)}
                      disabled={busyId === alert.id}
                      title="ทำเครื่องหมายว่าเตือนนี้เสร็จแล้ว"
                      aria-label={`เช็กเสร็จ ${alert.title}`}
                      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-transform hover:scale-110 active:scale-95"
                      style={{
                        borderColor: meta.iconColor,
                        background: meta.iconBg,
                        color: meta.iconColor,
                      }}
                    >
                      <HugeiconsIcon icon={Tick02Icon} className="h-3 w-3" />
                    </button>
                  ) : (
                    <span
                      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
                      style={{
                        background: meta.iconBg,
                        color: meta.iconColor,
                      }}
                    >
                      <HugeiconsIcon icon={meta.icon} className="h-3 w-3" />
                    </span>
                  )}

                  {/* Body */}
                  <div
                    onClick={() => {
                      if (isClickable) handleCardBodyClick(alert);
                    }}
                    className={`min-w-0 flex-1 ${isClickable ? "cursor-pointer" : ""}`}
                  >
                    <div className="mb-1 flex flex-wrap items-center gap-1">
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[9.5px] leading-none font-semibold ${
                          meta.badgeClass ?? ""
                        }`}
                        style={meta.badgeStyle}
                      >
                        {meta.label}
                      </span>
                      {alert.course_code ? (
                        <span
                          className="rounded-full px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-semibold"
                          style={{
                            background: `${courseAccentColor(alert.course_code)}22`,
                            color: courseAccentColor(alert.course_code),
                          }}
                        >
                          {alert.course_code}
                        </span>
                      ) : null}
                    </div>

                    <div
                      className="text-[12px] leading-snug font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {alert.title}
                    </div>

                    {alert.body ? (
                      <p
                        className={`mt-0.5 text-[11px] leading-relaxed whitespace-pre-line ${
                          isExpanded ? "" : "line-clamp-3"
                        }`}
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {alert.body}
                      </p>
                    ) : null}

                    {alert.timestamp ? (
                      <div
                        className="mt-1.5 flex items-center gap-1 text-[10px] tabular-nums"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        <span>{formatBangkokTimestamp(alert.timestamp)}</span>
                        {alert.action_type === "open_proposals" ? (
                          <span style={{ color: "var(--accent)" }}>
                            · เปิดหน้าอนุมัติ →
                          </span>
                        ) : alert.jump_date ? (
                          <span style={{ color: "var(--accent)" }}>
                            · ดูปฏิทิน →
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {/* Right Dismiss Button for Gemini / System logs */}
                  {alert.action_type === "dismiss" && alert.action_id ? (
                    <button
                      type="button"
                      onClick={() => void handleDismiss(alert)}
                      disabled={busyId === alert.id}
                      title="รับทราบและซ่อนแจ้งเตือนนี้"
                      aria-label={`ซ่อน ${alert.title}`}
                      className="shrink-0 rounded-full p-1 opacity-65 transition-opacity hover:opacity-100"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      <HugeiconsIcon icon={Cancel01Icon} className="h-3 w-3" />
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Whisper-quiet sync footer */}
      <div
        className="mt-2 flex items-center justify-between border-t pt-2 text-[10px]"
        style={{
          borderColor: "var(--border-outer)",
          color: "var(--text-tertiary)",
        }}
      >
        <span>MCP Live · อัปเดตทุก 60 วิ</span>
        {lastSyncedAt ? (
          <span className="tabular-nums">ซิงก์ {lastSyncedAt}</span>
        ) : null}
      </div>
    </section>
  );
}
