import { memo, useMemo } from "react";

import { AgentBotAvatar } from "@/components/AgentBotAvatar";
import { NotificationBadge } from "@/components/NotificationBadge";
import {
  courseAccentColor,
  formatThaiDateShort,
  formatThaiDateTime,
} from "@/lib/format";
import { tx, useLocale } from "@/lib/i18n";
import type { AgentAlertSource, PublicSharedCourseResponse } from "@/lib/types";

type SharedTarget = "files" | "overview" | "sessions" | "tasks";

interface WelcomeFeedItem {
  id: string;
  source: AgentAlertSource;
  sender: string;
  label: string;
  title: string;
  body: string;
  target: SharedTarget | null;
}

const SOURCE_STYLE: Record<AgentAlertSource, { bg: string; color: string }> = {
  mcp: { bg: "var(--accent-soft)", color: "var(--accent)" },
  drive: { bg: "var(--success-soft)", color: "var(--success)" },
  cron: { bg: "var(--warning-soft)", color: "var(--warning)" },
  proposal: { bg: "var(--danger-soft)", color: "var(--danger)" },
};

interface SharedWelcomeFeedProps {
  data: PublicSharedCourseResponse;
  onNavigate: (target: SharedTarget) => void;
}

/**
 * Read-only "Gemini Feed" for the public shared workspace — same look as the
 * main app's sidebar feed, but the bots greet the visitor and point to what's
 * inside this one shared course (no private notifications are ever exposed).
 */
export const SharedWelcomeFeed = memo(function SharedWelcomeFeed({
  data,
  onNavigate,
}: SharedWelcomeFeedProps) {
  const locale = useLocale();
  const code = data.course.code;
  const courseColor = courseAccentColor(code);

  const items = useMemo<WelcomeFeedItem[]>(() => {
    const list: WelcomeFeedItem[] = [];

    list.push({
      id: "welcome",
      source: "mcp",
      sender: "Gemini",
      label: tx(locale, "ต้อนรับ", "Welcome"),
      title: tx(
        locale,
        `ยินดีต้อนรับสู่ ${code} 👋`,
        `Welcome to ${code} 👋`,
      ),
      body:
        data.share.custom_note?.trim() ||
        tx(
          locale,
          `${data.owner_display_name} แชร์วิชา ${data.course.name} ให้คุณ เปิดดูได้เลยโดยไม่ต้องล็อกอิน`,
          `${data.owner_display_name} shared ${data.course.name} with you. No login needed.`,
        ),
      target: null,
    });

    if (data.share.show_resources && data.resources.length > 0) {
      const videos = data.resources.filter((r) =>
        /\.(mp4|mov|webm|m4v)$/i.test(r.title ?? ""),
      ).length;
      list.push({
        id: "drive",
        source: "drive",
        sender: "Drive Sync",
        label: "Drive",
        title: tx(
          locale,
          `คลังไฟล์ ${data.resources.length} รายการพร้อมเปิด`,
          `${data.resources.length} files ready to open`,
        ),
        body: tx(
          locale,
          `ชีท PDF${videos > 0 ? ` · วิดีโอ ${videos} คลิป` : ""} · แตะเพื่อเปิดโฟลเดอร์วิชา`,
          `PDF handouts${videos > 0 ? ` · ${videos} videos` : ""} · tap to open the folder`,
        ),
        target: "files",
      });
    }

    if (data.share.show_tasks) {
      const exam = data.tasks.find(
        (t) => t.type === "exam" && t.status !== "done" && t.due_at,
      );
      if (exam?.due_at) {
        list.push({
          id: "exam",
          source: "cron",
          sender: "StudyOS Cron",
          label: tx(locale, "สอบ", "Exam"),
          title: exam.title,
          body: `${formatThaiDateTime(exam.due_at, locale)}${
            exam.weight_pct ? ` · ${exam.weight_pct}%` : ""
          }`,
          target: "tasks",
        });
      }
    }

    if (data.share.show_sessions) {
      const next = data.sessions.find(
        (s) =>
          s.date >= data.today &&
          (s.status === "class" || s.status === "makeup" || s.status === "exam"),
      );
      if (next) {
        list.push({
          id: "session",
          source: "proposal",
          sender: tx(locale, "ผู้ช่วยตาราง", "Schedule Bot"),
          label: tx(locale, "คาบเรียน", "Class"),
          title: tx(locale, "คาบเรียนถัดไป", "Next class"),
          body: `${formatThaiDateShort(next.date, locale)}${
            next.start_time ? ` · ${next.start_time}` : ""
          }${data.course.room ? ` · ${data.course.room}` : ""}`,
          target: "overview",
        });
      }
    }

    return list;
  }, [data, code, locale]);

  return (
    <section aria-label="Gemini Feed" className="space-y-2">
      <div className="flex items-center gap-2 px-1">
        <div className="relative inline-flex items-center justify-center">
          <AgentBotAvatar
            source="mcp"
            size={26}
            interactive
            seedKey="share-header-bot"
          />
          <NotificationBadge count={items.length} max={9} tone="danger" tight />
        </div>
        <span className="text-xs font-bold tracking-tight whitespace-nowrap">
          Gemini Feed
        </span>
        <span
          className="ml-auto shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9px] leading-none font-semibold"
          style={{ background: `${courseColor}22`, color: courseColor }}
        >
          {code}
        </span>
      </div>

      <div className="space-y-2">
        {items.map((item, idx) => {
          const st = SOURCE_STYLE[item.source];
          const clickable = item.target !== null;
          const isWelcome = item.id === "welcome";
          return (
            <button
              key={item.id}
              type="button"
              disabled={!clickable}
              onClick={() => item.target && onNavigate(item.target)}
              className={`agent-feed-item flex w-full items-start gap-2.5 p-2.5 text-left ${
                clickable ? "cursor-pointer" : "cursor-default"
              }`}
            >
              <div className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-visible">
                <AgentBotAvatar
                  source={item.source}
                  size={34}
                  interactive={isWelcome}
                  paused={idx >= 3}
                  state="default"
                  seedKey={`share-${item.id}`}
                />
                <NotificationBadge open={isWelcome} dot tight tone="accent" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="mb-0.5 flex min-w-0 items-center gap-1">
                  <span
                    className="truncate text-[10.5px] font-semibold"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {item.sender}
                  </span>
                  <span
                    className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] leading-none font-bold"
                    style={{ background: st.bg, color: st.color }}
                  >
                    {item.label}
                  </span>
                </div>
                <div className="line-clamp-1 text-[11.5px] leading-snug font-semibold">
                  {item.title}
                </div>
                <div
                  className={`mt-0.5 text-[10.5px] leading-relaxed ${
                    isWelcome ? "line-clamp-4" : "line-clamp-2"
                  }`}
                  style={{ color: "var(--text-secondary)" }}
                >
                  {item.body}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
});
