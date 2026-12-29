import {
  RiArrowLeftLine,
  RiCheckLine,
  RiFileCopyLine,
  RiGlobalLine,
  RiLockLine,
  RiLoginBoxLine,
  RiMoonLine,
  RiSunLine,
} from "@remixicon/react";
import { useEffect, useMemo, useState } from "react";

import { CourseHeroHeader } from "@/components/course-hub/CourseHeroHeader";
import {
  CourseHubTabs,
  type CourseHubTabId,
  type CourseHubTabItem,
} from "@/components/course-hub/CourseHubTabs";
import { CourseResourceBrowser } from "@/components/course-hub/CourseResourceBrowser";
import { CourseSessionsTimeline } from "@/components/course-hub/CourseSessionsTimeline";
import { CourseTasksBoard } from "@/components/course-hub/CourseTasksBoard";
import { StudyOsLogo } from "@/components/StudyOsLogo";
import { ApiError, studyApi } from "@/lib/api";
import { courseAccentColor, formatThaiDateShort } from "@/lib/format";
import type { PublicSharedCourseResponse } from "@/lib/types";

interface PublicCourseSharePageProps {
  token: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

export function PublicCourseSharePage({
  token,
  isDark,
  onToggleTheme,
  onToast,
}: PublicCourseSharePageProps) {
  const [data, setData] = useState<PublicSharedCourseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CourseHubTabId>("files");
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    studyApi
      .getPublicCourse(token)
      .then((res) => {
        if (!active) return;
        setData(res);
        // Choose first available section automatically
        if (res.share.show_resources) {
          setActiveTab("files");
        } else if (res.share.show_sessions) {
          setActiveTab("sessions");
        } else if (res.share.show_tasks) {
          setActiveTab("tasks");
        }
        document.title = `${res.course.code} ${res.course.name} · StudyOS Shared`;
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          setErrorMsg("ลิงก์แชร์รายวิชานี้ถูกปิดใช้งานหรือไม่มีอยู่แล้ว");
        } else {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "ไม่สามารถโหลดข้อมูลรายวิชาที่แชร์ได้",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const visibleTabs = useMemo<CourseHubTabItem[]>(() => {
    if (!data) return [];
    const list: CourseHubTabItem[] = [];
    if (data.share.show_resources) {
      list.push({
        id: "files",
        label: "ไฟล์และเอกสาร",
        count: data.resources.length,
      });
    }
    if (data.share.show_sessions) {
      list.push({
        id: "sessions",
        label: "ตารางคาบเรียน",
        count: data.sessions.length,
      });
    }
    if (data.share.show_tasks) {
      list.push({
        id: "tasks",
        label: "งาน & วันสอบ",
        count: data.tasks.length,
      });
    }
    return list;
  }, [data]);

  const handleCopyCurrentUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      onToast("คัดลอกลิงก์หน้านี้แล้ว", "success");
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      onToast("ไม่สามารถคัดลอกลิงก์ได้", "error");
    }
  };

  const openTasksCount = useMemo(
    () => (data?.tasks ?? []).filter((t) => t.status !== "done").length,
    [data],
  );

  return (
    <div
      className="mac-window relative z-10 flex min-h-dvh w-full flex-col"
      style={
        data
          ? {
              borderTop: `2px solid ${courseAccentColor(data.course.code)}`,
            }
          : undefined
      }
    >
      {/* Full-Width macOS Liquid Glass Top Bar */}
      <header
        className="sticky top-0 z-30 w-full border-b backdrop-blur-md"
        style={{
          background: "var(--tabbar-bg)",
          borderColor: "var(--border-outer)",
        }}
      >
        <div className="flex w-full items-center justify-between gap-3 px-4 py-3 md:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <StudyOsLogo size={32} className="shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-bold tracking-tight">
                  {data?.workspace_name ?? "StudyOS"}
                </span>
                <span
                  className="hidden items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold sm:inline-flex"
                  style={{
                    background: "var(--success-soft)",
                    color: "var(--success)",
                  }}
                >
                  <RiGlobalLine className="h-3 w-3" />
                  <span>Public Course Hub</span>
                </span>
              </div>
              <div
                className="truncate text-[11px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                {data
                  ? `แชร์โดย ${data.owner_display_name} · เปิดดูได้ไม่ต้องล็อกอิน`
                  : "คลังเอกสารรายวิชาแบบแชร์สาธารณะ"}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {data ? (
              <button
                type="button"
                onClick={() => void handleCopyCurrentUrl()}
                className="mac-btn-glass inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
              >
                {copiedLink ? (
                  <RiCheckLine className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <RiFileCopyLine className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">
                  {copiedLink ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="สลับโหมดสี"
              className="mac-btn-glass inline-flex h-8.5 w-8.5 items-center justify-center rounded-xl"
            >
              {isDark ? (
                <RiSunLine className="h-4 w-4" />
              ) : (
                <RiMoonLine className="h-4 w-4" />
              )}
            </button>

            <a
              href="/"
              className="mac-btn-glass inline-flex h-8.5 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
            >
              <RiLoginBoxLine className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">เข้าสู่ระบบ</span>
            </a>
          </div>
        </div>
      </header>

      {/* Full-Screen Edge-to-Edge Main Workspace */}
      <main className="flex w-full flex-1 flex-col px-4 py-5 md:px-6 lg:px-8">
        {loading ? (
          <div className="space-y-4">
            <div className="mac-card h-36 animate-pulse p-6" />
            <div className="mac-card h-96 animate-pulse p-6" />
          </div>
        ) : errorMsg || !data ? (
          <div className="m-auto w-full max-w-md py-12">
            <div className="mac-card space-y-4 p-7 text-center">
              <div
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl"
                style={{
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-outer)",
                }}
              >
                <RiLockLine
                  className="h-6 w-6"
                  style={{ color: "var(--text-tertiary)" }}
                />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold">ไม่สามารถเปิดลิงก์แชร์นี้ได้</h1>
                <p
                  className="text-xs leading-relaxed"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {errorMsg ?? "ลิงก์อาจถูกเจ้าของปิดการแชร์หรือเปลี่ยนลิงก์ใหม่แล้ว"}
                </p>
              </div>
              <div className="pt-1">
                <a
                  href="/"
                  className="mac-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  <RiArrowLeftLine className="h-3.5 w-3.5" />
                  <span>กลับหน้าหลัก StudyOS</span>
                </a>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex w-full flex-1 flex-col space-y-5">
            <CourseHeroHeader
              course={data.course}
              resourceCount={data.resources.length}
              sessionsCount={data.sessions.length}
              openTasksCount={openTasksCount}
              readOnly
              publicMeta={{
                workspaceName: data.workspace_name,
                ownerName: data.owner_display_name,
                customNote: data.share.custom_note,
              }}
            />

            <div
              className="border-t pt-4"
              style={{ borderColor: "var(--border-outer)" }}
            >
              <CourseHubTabs
                activeTab={activeTab}
                tabs={visibleTabs}
                onChange={setActiveTab}
              />
            </div>

            <div className="flex-1">
              {activeTab === "files" && data.share.show_resources ? (
                <CourseResourceBrowser
                  resources={data.resources}
                  readOnly
                  onToast={onToast}
                />
              ) : null}

              {activeTab === "sessions" && data.share.show_sessions ? (
                <CourseSessionsTimeline
                  sessions={data.sessions}
                  today={data.today}
                />
              ) : null}

              {activeTab === "tasks" && data.share.show_tasks ? (
                <CourseTasksBoard tasks={data.tasks} readOnly />
              ) : null}
            </div>
          </div>
        )}
      </main>

      {/* Full-Width Subtle Footer */}
      <footer
        className="w-full border-t px-4 py-3 text-center text-[11px] md:px-6 lg:px-8"
        style={{
          borderColor: "var(--border-outer)",
          color: "var(--text-tertiary)",
        }}
      >
        StudyOS Public Course Hub · แชร์แบบอ่านอย่างเดียว (ซ่อนโน้ตในเครื่องและเตือนส่วนตัวอัตโนมัติ)
        {data?.share.updated_at
          ? ` · อัปเดตลิงก์ล่าสุด ${formatThaiDateShort(data.share.updated_at.slice(0, 10))}`
          : ""}
      </footer>
    </div>
  );
}
