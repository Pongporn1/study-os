import { HugeiconsIcon } from "@hugeicons/react";
import {
  CloudIcon,
  Logout01Icon,
  Moon02Icon,
  Notification01Icon,
  RefreshIcon,
  SentIcon,
  Sun03Icon,
} from "@hugeicons/core-free-icons";
import { useState } from "react";

import { BotCustomizerPanel } from "@/components/BotCustomizer";
import type { PushStatusState } from "@/components/PushToggleButton";
import { studyApi } from "@/lib/api";
import type { CoursesResponse, OverviewResponse } from "@/lib/types";

interface SettingsTabProps {
  isDark: boolean;
  onToggleTheme: () => void;
  push: PushStatusState;
  overview: OverviewResponse | null;
  coursesData: CoursesResponse | null;
  onRefresh: () => Promise<void>;
  onLogout: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function SettingsTab({
  isDark,
  onToggleTheme,
  push,
  overview,
  coursesData,
  onRefresh,
  onLogout,
  onToast,
}: SettingsTabProps) {
  const [opsOutput, setOpsOutput] = useState<string | null>(null);
  const [opsMode, setOpsMode] = useState<"sync" | "drive" | "morning" | null>(
    null,
  );
  const [opsBusy, setOpsBusy] = useState(false);
  const [alertText, setAlertText] = useState("");

  const telemetry = overview?.sync_telemetry;
  const resourcesCount = coursesData?.resources.length ?? 0;
  const driveWatchCount =
    coursesData?.drive_watches.length ?? telemetry?.drive_watch_count ?? 0;

  const runOps = async (
    kind: "sync" | "drive" | "morning",
    dryRun: boolean,
  ) => {
    setOpsBusy(true);
    try {
      if (kind === "sync") {
        const res = await studyApi.syncCalendar(dryRun);
        setOpsOutput(
          `[Calendar ${dryRun ? "Dry-Run" : "APPLIED"}] created=${res.created} updated=${res.updated} deleted=${res.deleted} skipped=${res.skipped}`,
        );
        setOpsMode(dryRun ? "sync" : null);
        onToast(dryRun ? "พรีวิว Calendar Sync แล้ว" : "ซิงก์ Calendar สำเร็จ");
      } else if (kind === "drive") {
        const res = await studyApi.checkDrive(dryRun);
        setOpsOutput(
          `[Drive ${dryRun ? "Dry-Run" : "APPLIED"}] folders=${res.checked_folders} new_files=${res.total_new_files}`,
        );
        setOpsMode(dryRun ? "drive" : null);
        onToast(dryRun ? "ตรวจ Drive Dry-Run แล้ว" : "อัปเดต Drive สำเร็จ");
      } else {
        const res = await studyApi.runMorningNotify(dryRun);
        const text = res.messages.map((m) => m.text).join("\n---\n");
        setOpsOutput(text || `sent=${res.sent_count}`);
        setOpsMode(dryRun ? "morning" : null);
        onToast(dryRun ? "พรีวิว Morning Digest แล้ว" : "ส่ง Morning Digest แล้ว");
      }
      if (!dryRun) {
        await onRefresh();
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ");
    } finally {
      setOpsBusy(false);
    }
  };

  const handleSendAlert = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!alertText.trim()) return;
    setOpsBusy(true);
    try {
      const res = await studyApi.sendCustomAlert({
        message: alertText.trim(),
        channel: "all",
        dry_run: false,
      });
      setOpsOutput(`[Alert] sent=${res.sent_count}\n${res.text}`);
      setAlertText("");
      onToast(
        res.sent_count > 0 ? "ส่งแจ้งเตือนเรียบร้อย" : "พรีวิวข้อความแล้ว",
      );
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ส่งไม่สำเร็จ");
    } finally {
      setOpsBusy(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      {/* 1. Mobile Push Notifications */}
      <section className="mac-card p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl"
              style={{
                background: push.subscribed
                  ? "var(--success-soft)"
                  : "var(--accent-soft)",
                color: push.subscribed ? "var(--success)" : "var(--accent)",
              }}
            >
              <HugeiconsIcon icon={Notification01Icon} className="h-4.5 w-4.5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">
                  แจ้งเตือนบนมือถือ (Push Notification)
                </h2>
                <span
                  className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                  style={{
                    background: push.subscribed
                      ? "var(--success-soft)"
                      : "var(--bg-inset)",
                    color: push.subscribed
                      ? "var(--success)"
                      : "var(--text-tertiary)",
                  }}
                >
                  {push.subscribed ? "เปิดอยู่" : "ยังไม่เปิด"}
                </span>
              </div>
              <p
                className="mt-1 text-xs leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                รับแจ้งเตือนจาก Gemini MCP, สรุปเช้า 07:30 และเตือนก่อนส่ง 24 ชม. / 3 ชม.
                ขึ้นหน้าจอล็อกโดยตรง
                {push.deviceCount > 0
                  ? ` · เชื่อมต่อแล้ว ${push.deviceCount} เครื่อง`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {push.subscribed ? (
              <>
                <button
                  type="button"
                  disabled={push.busy}
                  onClick={() => void push.sendTest()}
                  className="mac-btn-primary flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold"
                >
                  <HugeiconsIcon icon={SentIcon} className="h-3.5 w-3.5" />
                  <span>ทดสอบเด้งเข้ามือถือ</span>
                </button>
                <button
                  type="button"
                  disabled={push.busy}
                  onClick={() => void push.disable()}
                  className="mac-btn-glass px-3.5 py-2 text-xs font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  ปิดบนเครื่องนี้
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={push.busy}
                onClick={() => void push.enable()}
                className="mac-btn-primary flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
              >
                <HugeiconsIcon icon={Notification01Icon} className="h-3.5 w-3.5" />
                <span>{push.busy ? "กำลังตั้งค่า…" : "เปิดแจ้งเตือนมือถือ"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Send manual alert to Mobile Push + Gemini Feed */}
        <form
          onSubmit={handleSendAlert}
          className="mt-4 flex gap-2 border-t pt-4"
          style={{ borderColor: "var(--border-outer)" }}
        >
          <input
            type="text"
            value={alertText}
            onChange={(e) => setAlertText(e.target.value)}
            placeholder="ส่งข้อความแจ้งเตือนด่วนเข้ามือถือ + Gemini Feed..."
            className="mac-input flex-1 px-3.5 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={opsBusy || !alertText.trim()}
            className="mac-btn-glass flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
          >
            <HugeiconsIcon icon={SentIcon} className="h-3.5 w-3.5" />
            <span>ส่ง</span>
          </button>
        </form>
      </section>

      {/* 2. Bot Avatar Customizer Studio */}
      <section className="mac-card p-4 md:p-5">
        <div className="mb-3">
          <h2 className="text-sm font-semibold">
            ปรับแต่งตัวละคร Bot Agent (Gemini Feed)
          </h2>
          <p
            className="mt-0.5 text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            เลือกรูปร่างทั้ง 18 แบบ สี พื้นผิว หมวก แว่น หูฟัง และชื่อผู้ส่งของแต่ละเอเจนต์ได้เอง
          </p>
        </div>
        <BotCustomizerPanel onToast={onToast} />
      </section>

      {/* 2. Appearance / Theme */}
      <section className="mac-card p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl"
              style={{
                background: "var(--bg-inset)",
                color: "var(--text-primary)",
              }}
            >
              <HugeiconsIcon
                icon={isDark ? Moon02Icon : Sun03Icon}
                className="h-4.5 w-4.5"
              />
            </span>
            <div>
              <h2 className="text-sm font-semibold">รูปแบบหน้าจอและธีม</h2>
              <p
                className="mt-0.5 text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                สลับระหว่างโหมดมืดและโหมดสว่าง (คีย์ลัด{" "}
                <span className="font-mono">⌘D</span>)
              </p>
            </div>
          </div>

          <div
            className="inline-flex rounded-full p-1"
            style={{
              background: "var(--bg-inset)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <button
              type="button"
              onClick={() => {
                if (!isDark) onToggleTheme();
              }}
              className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all"
              style={{
                background: isDark ? "var(--lens-bg)" : "transparent",
                color: isDark ? "var(--text-primary)" : "var(--text-tertiary)",
                boxShadow: isDark ? "var(--lens-shadow)" : "none",
              }}
            >
              <HugeiconsIcon icon={Moon02Icon} className="h-3.5 w-3.5" />
              <span>โหมดมืด</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (isDark) onToggleTheme();
              }}
              className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all"
              style={{
                background: !isDark ? "var(--lens-bg)" : "transparent",
                color: !isDark ? "var(--text-primary)" : "var(--text-tertiary)",
                boxShadow: !isDark ? "var(--lens-shadow)" : "none",
              }}
            >
              <HugeiconsIcon icon={Sun03Icon} className="h-3.5 w-3.5" />
              <span>โหมดสว่าง</span>
            </button>
          </div>
        </div>
      </section>

      {/* 3. Sync Calendar, Google Drive & Morning Digest */}
      <section className="mac-card p-4 md:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <HugeiconsIcon
              icon={RefreshIcon}
              className="h-4 w-4"
              style={{ color: "var(--accent)" }}
            />
            <span>ซิงก์ปฏิทิน · Google Drive · ระบบอัตโนมัติ</span>
          </div>
          <span
            className="text-[11px]"
            style={{ color: "var(--text-tertiary)" }}
          >
            {telemetry?.calendar_synced_count ?? 0} คาบซิงก์ · {resourcesCount}{" "}
            ลิงก์ · {driveWatchCount} โฟลเดอร์ Drive
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={opsBusy}
            onClick={() => void runOps("sync", true)}
            className="mac-btn-glass flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold"
          >
            <HugeiconsIcon icon={RefreshIcon} className="h-3.5 w-3.5" />
            <span>Sync Calendar (Dry-Run)</span>
          </button>
          <button
            type="button"
            disabled={opsBusy}
            onClick={() => void runOps("drive", true)}
            className="mac-btn-glass flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold"
          >
            <HugeiconsIcon icon={CloudIcon} className="h-3.5 w-3.5" />
            <span>ตรวจ Drive</span>
          </button>
          <button
            type="button"
            disabled={opsBusy}
            onClick={() => void runOps("morning", true)}
            className="mac-btn-glass flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold"
          >
            <HugeiconsIcon icon={Notification01Icon} className="h-3.5 w-3.5" />
            <span>พรีวิว Morning Digest</span>
          </button>
          {opsMode ? (
            <button
              type="button"
              disabled={opsBusy}
              onClick={() => void runOps(opsMode, false)}
              className="mac-btn-primary px-4 py-1.5 text-xs font-semibold"
            >
              ยืนยัน Apply
            </button>
          ) : null}
        </div>

        {opsOutput ? (
          <pre
            className="mt-3 max-h-48 overflow-auto rounded-2xl p-3 font-mono text-[11px] whitespace-pre-wrap"
            style={{
              background: "var(--bg-inset)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            {opsOutput}
          </pre>
        ) : null}
      </section>

      {/* 4. Account & Session */}
      <section className="mac-card p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">บัญชีและเซสชัน</h2>
            <p
              className="mt-0.5 text-xs"
              style={{ color: "var(--text-secondary)" }}
            >
              StudyOS · Cloudflare Workers + D1 Live · Timezone Asia/Bangkok (+07)
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="mac-btn-glass flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
            style={{
              color: "var(--danger)",
              borderColor: "rgba(255, 69, 58, 0.28)",
            }}
          >
            <HugeiconsIcon icon={Logout01Icon} className="h-3.5 w-3.5" />
            <span>ออกจากระบบ</span>
          </button>
        </div>
      </section>
    </div>
  );
}
