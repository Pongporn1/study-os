import {
  RiCalendarCheckLine,
  RiCheckLine,
  RiCloseLine,
  RiCloudLine,
  RiDatabase2Line,
  RiDeleteBinLine,
  RiDownload2Line,
  RiFileCopyLine,
  RiFolderLine,
  RiGroupLine,
  RiLogoutBoxRLine,
  RiMoonLine,
  RiNotification3Line,
  RiPaletteLine,
  RiPlayLine,
  RiRefreshLine,
  RiRobot2Line,
  RiSettingsLine,
  RiSparkling2Line,
  RiSunLine,
  RiTerminalBoxLine,
  RiUserAddLine,
  RiUserLine,
} from "@remixicon/react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { agentToBotProfile, syncBotRosterFromAgents } from "@/components/AgentBotAvatar";
import { PaperAvatar } from "@/components/PaperAvatar";
import type { PushStatusState } from "@/components/PushToggleButton";
import { Avatar } from "@/components/base/avatar/avatar";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/buttons/button-group";
import { FileUpload } from "@/components/base/file-upload/file-upload";
import { Switch } from "@/components/base/switch/switch";
import { studyApi } from "@/lib/api";
import {
  ACCENT_PRESETS,
  downloadStudyBackup,
  resetUserPreferences,
  updateUserPreferences,
  useUserPreferences,
  type FontScalePreset,
} from "@/lib/preferences";
import type {
  AgentFeedItem,
  AuthUser,
  CoursesResponse,
  OverviewResponse,
  ProposalsResponse,
  StudyAgent,
  TasksResponse,
  WorkspaceAvatarColor,
  WorkspaceMemberRole,
  WorkspaceMode,
  WorkspaceSnapshot,
} from "@/lib/types";

export type StudySettingsPage =
  | "general"
  | "profile"
  | "appearance"
  | "agents"
  | "team"
  | "mcp"
  | "storage";

interface StudySettingsModalProps {
  isOpen: boolean;
  defaultPage?: StudySettingsPage;
  onClose: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  push: PushStatusState;
  today: string;
  overview: OverviewResponse | null;
  tasksData: TasksResponse | null;
  coursesData: CoursesResponse | null;
  proposalsData: ProposalsResponse | null;
  feedItems: AgentFeedItem[];
  workspace: WorkspaceSnapshot | null;
  authUser?: AuthUser | null;
  isOwner?: boolean;
  onRefreshAll: () => Promise<void>;
  onRefreshWorkspace: () => Promise<void>;
  onOpenAgentCreator: () => void;
  onSwitchToProposals: () => void;
  onLogout: () => Promise<void>;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

const AVATAR_COLORS: WorkspaceAvatarColor[] = ["blue", "lime", "pink", "neutral"];

const ROLE_LABELS: Record<WorkspaceMemberRole, string> = {
  owner: "เจ้าของ",
  admin: "ผู้ดูแล",
  editor: "แก้ไขได้",
  viewer: "ดูอย่างเดียว",
};

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "S";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

export function StudySettingsModal({
  isOpen,
  defaultPage = "general",
  onClose,
  isDark,
  onToggleTheme,
  sidebarCollapsed,
  onToggleSidebar,
  push,
  today,
  overview,
  tasksData,
  coursesData,
  proposalsData,
  feedItems,
  workspace,
  authUser = null,
  isOwner = true,
  onRefreshAll,
  onRefreshWorkspace,
  onOpenAgentCreator,
  onSwitchToProposals,
  onLogout,
  onToast,
}: StudySettingsModalProps) {
  const [page, setPage] = useState<StudySettingsPage>(defaultPage);
  const prefs = useUserPreferences();

  // Real D1 profile state
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [workspaceName, setWorkspaceName] = useState("StudyOS");
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("personal");
  const [avatarColor, setAvatarColor] = useState<WorkspaceAvatarColor>("blue");
  const [savingProfile, setSavingProfile] = useState(false);

  // Real D1 team member form
  const [memberName, setMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<WorkspaceMemberRole>("editor");
  const [memberDept, setMemberDept] = useState("");
  const [addingMember, setAddingMember] = useState(false);

  // Live action busy flags
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [uploadCourse, setUploadCourse] = useState("");

  useEffect(() => {
    if (isOpen) {
      setPage(defaultPage);
    }
  }, [isOpen, defaultPage]);

  useEffect(() => {
    if (!workspace?.profile) return;
    setDisplayName(workspace.profile.display_name);
    setEmail(workspace.profile.email ?? "");
    setRoleTitle(workspace.profile.role_title ?? "");
    setWorkspaceName(workspace.profile.workspace_name);
    setWorkspaceMode(workspace.profile.workspace_mode);
    setAvatarColor(workspace.profile.avatar_color);
  }, [workspace]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  const coursesList = overview?.courses ?? coursesData?.courses ?? [];
  const agents = workspace?.agents ?? [];
  const members = workspace?.members ?? [];
  const driveWatches = coursesData?.drive_watches ?? [];
  const mcpUrl =
    typeof window !== "undefined" ? `${window.location.origin}/mcp` : "/mcp";
  const mcpJsonSnippet = JSON.stringify(
    {
      mcpServers: {
        "study-os": {
          url: mcpUrl,
        },
      },
    },
    null,
    2,
  );

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`คัดลอก ${label} แล้ว`, "success");
    } catch {
      onToast(`คัดลอก ${label} ไม่สำเร็จ`, "error");
    }
  };

  const handleSaveProfile = async (regenerateCode = false) => {
    if (!displayName.trim()) {
      onToast("กรุณากรอกชื่อที่แสดง", "error");
      return;
    }
    setSavingProfile(true);
    try {
      await studyApi.updateWorkspaceProfile({
        display_name: displayName.trim(),
        email: email.trim() || null,
        role_title: roleTitle.trim() || null,
        workspace_name: workspaceName.trim() || "StudyOS",
        workspace_mode: workspaceMode,
        avatar_color: avatarColor,
        regenerate_share_code: regenerateCode,
      });
      await onRefreshWorkspace();
      onToast(
        regenerateCode
          ? "สุ่มรหัสแชร์พื้นที่ทำงานใหม่แล้ว"
          : "บันทึกโปรไฟล์ลง D1 เรียบร้อย",
        "success",
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "บันทึกโปรไฟล์ไม่สำเร็จ",
        "error",
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSwitchMode = async (mode: WorkspaceMode) => {
    setWorkspaceMode(mode);
    setBusyKey(`mode-${mode}`);
    try {
      await studyApi.updateWorkspaceProfile({ workspace_mode: mode });
      await onRefreshWorkspace();
      onToast(
        mode === "personal"
          ? "สลับเป็นโหมดส่วนบุคคลแล้ว"
          : mode === "team"
            ? "สลับเป็นโหมดทีมแล้ว"
            : "สลับเป็นโหมดองค์กรแล้ว",
        "success",
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "สลับโหมดไม่สำเร็จ",
        "error",
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleAgent = async (agent: StudyAgent, enabled: boolean) => {
    setBusyKey(`agent-${agent.id}`);
    try {
      const res = await studyApi.upsertAgent({
        id: agent.id,
        name: agent.name,
        short_name: agent.short_name,
        source_key: agent.source_key,
        scope: agent.scope,
        role_description: agent.role_description,
        system_prompt: agent.system_prompt,
        model: agent.model,
        tools: agent.tools,
        schedule_mode: agent.schedule_mode,
        avatar_config: agent.avatar_config,
        enabled,
      });
      syncBotRosterFromAgents([res.agent]);
      await onRefreshWorkspace();
      onToast(
        `${enabled ? "เปิด" : "พัก"}การทำงานของ ${agent.name} แล้ว`,
        "info",
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "อัปเดตสถานะ Agent ไม่สำเร็จ",
        "error",
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunAgent = async (agent: StudyAgent) => {
    setBusyKey(`run-${agent.id}`);
    try {
      await studyApi.runAgent(agent.id, {
        title: `${agent.name} · อัปเดตด่วน`,
        message:
          agent.role_description ||
          `${agent.name} ตรวจสอบตารางเรียนและเดดไลน์เรียบร้อยแล้ว`,
      });
      await onRefreshAll();
      onToast(`ส่งรายงานจาก ${agent.name} เข้าฟีดแล้ว`, "success");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "รัน Agent ไม่สำเร็จ",
        "error",
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim()) {
      onToast("กรุณากรอกชื่อสมาชิก", "error");
      return;
    }
    setAddingMember(true);
    try {
      await studyApi.upsertWorkspaceMember({
        name: memberName.trim(),
        email: memberEmail.trim() || null,
        role: memberRole,
        department: memberDept.trim() || null,
        avatar_color:
          AVATAR_COLORS[members.length % AVATAR_COLORS.length] ?? "blue",
      });
      setMemberName("");
      setMemberEmail("");
      setMemberDept("");
      await onRefreshWorkspace();
      onToast("เพิ่มสมาชิกเข้าพื้นที่ทำงานแล้ว", "success");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "เพิ่มสมาชิกไม่สำเร็จ",
        "error",
      );
    } finally {
      setAddingMember(false);
    }
  };

  const handleDeleteMember = async (id: string, name: string) => {
    setBusyKey(`del-member-${id}`);
    try {
      await studyApi.deleteWorkspaceMember(id);
      await onRefreshWorkspace();
      onToast(`นำ ${name} ออกจากทีมแล้ว`, "info");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "ลบสมาชิกไม่สำเร็จ",
        "error",
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleSyncCalendar = async (dryRun: boolean) => {
    setBusyKey(dryRun ? "cal-dry" : "cal-live");
    try {
      const res = await studyApi.syncCalendar(dryRun);
      await onRefreshAll();
      onToast(
        dryRun
          ? `Dry-run ปฏิทิน: สร้าง ${res.created}, อัปเดต ${res.updated}, ข้าม ${res.skipped}`
          : `ซิงก์ปฏิทินจริงสำเร็จ: สร้าง ${res.created}, อัปเดต ${res.updated}`,
        "success",
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "ซิงก์ปฏิทินไม่สำเร็จ",
        "error",
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleCheckDrive = async (dryRun: boolean) => {
    setBusyKey(dryRun ? "drive-dry" : "drive-live");
    try {
      const res = await studyApi.checkDrive(dryRun);
      await onRefreshAll();
      onToast(
        `สแกน ${res.checked_folders} โฟลเดอร์: พบไฟล์ใหม่ ${res.total_new_files} ไฟล์`,
        "success",
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "สแกน Google Drive ไม่สำเร็จ",
        "error",
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunMorningDigest = async () => {
    setBusyKey("morning");
    try {
      const res = await studyApi.runMorningNotify(false);
      await onRefreshAll();
      onToast(
        res.sent_count > 0
          ? `ส่งสรุปเช้าเข้าฟีดแล้ว (${res.sent_count} รายการ)`
          : "สรุปเช้าของวันนี้ส่งไปแล้ว (กันส่งซ้ำ)",
        "info",
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "รันสรุปเช้าไม่สำเร็จ",
        "error",
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleUploadIngest = async (file: File) => {
    setBusyKey("upload");
    try {
      const content = await file.text();
      await studyApi.uploadIngestFile({
        filename: file.name,
        course_code: uploadCourse || null,
        content,
      });
      await onRefreshAll();
      onToast(
        `นำเข้า ${file.name} เข้าคิวอนุมัติ (Proposals) แล้ว`,
        "success",
      );
      onClose();
      onSwitchToProposals();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "อัปโหลดไฟล์เข้า Proposals ไม่สำเร็จ",
        "error",
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleExportBackup = () => {
    downloadStudyBackup(
      {
        today,
        workspace,
        overview,
        tasks: tasksData?.tasks ?? [],
        courses: coursesData?.courses ?? [],
        resources: coursesData?.resources ?? [],
        proposals: proposalsData?.proposals ?? [],
        agent_feed: feedItems,
      },
      today,
    );
    onToast("ดาวน์โหลดไฟล์สำรองข้อมูล StudyOS (.json) แล้ว", "success");
  };

  const handleResetLocalUi = () => {
    resetUserPreferences();
    onToast("รีเซ็ตค่าหน้าตาบนเครื่องนี้เป็นค่าเริ่มต้นแล้ว (ข้อมูล D1 ยังอยู่ครบ)", "info");
  };

  const navGroups: Array<{
    title: string;
    items: Array<{
      id: StudySettingsPage;
      label: string;
      icon: typeof RiSettingsLine;
      badge?: number;
    }>;
  }> = [
    {
      title: "StudyOS",
      items: [
        { id: "general", label: "ทั่วไป & ฟรี 100%", icon: RiSettingsLine },
        { id: "profile", label: "บัญชี & โปรไฟล์", icon: RiUserLine },
        { id: "appearance", label: "หน้าตา & ธีม", icon: RiPaletteLine },
        { id: "agents", label: "น้อง Agent", icon: RiRobot2Line, badge: agents.length },
      ],
    },
    {
      title: "เชื่อมต่อ & ข้อมูล",
      items: [
        { id: "team", label: "ทีม & แชร์งาน", icon: RiGroupLine, badge: members.length + 1 },
        { id: "mcp", label: "MCP & ซิงก์จริง", icon: RiCloudLine },
        { id: "storage", label: "ข้อมูล & สำรอง", icon: RiDatabase2Line },
      ],
    },
  ];

  const pageTitleMap: Record<StudySettingsPage, string> = {
    general: "ทั่วไป & สถานะระบบ",
    profile: "บัญชี & พื้นที่ทำงาน",
    appearance: "หน้าตา ธีม & สีเน้น",
    agents: "จัดการน้อง Agent",
    team: "ทีม & สมาชิกในพื้นที่ทำงาน",
    mcp: "MCP, Google Sync & อัปโหลดไฟล์",
    storage: "ฐานข้อมูล D1 & สำรองข้อมูล",
  };

  const modal = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm md:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ตั้งค่า StudyOS"
        className="flex h-[min(640px,90dvh)] w-full max-w-[900px] flex-col overflow-hidden rounded-3xl border shadow-2xl md:flex-row"
        style={{
          background: "var(--bg-card)",
          borderColor: "var(--border-strong)",
          color: "var(--text-primary)",
        }}
      >
        {/* Left Navigation Rail (BoardUI Settings Modal Shell) */}
        <aside
          className="flex shrink-0 flex-row gap-2 overflow-x-auto border-b p-2.5 md:w-[232px] md:flex-col md:overflow-y-auto md:border-r md:border-b-0 md:p-3"
          style={{
            background: "var(--bg-inset)",
            borderColor: "var(--border-outer)",
          }}
        >
          {navGroups.map((group) => (
            <div key={group.title} className="flex shrink-0 flex-row gap-1 md:flex-col md:mb-2">
              <div
                className="hidden px-2.5 pb-1 text-[11px] font-semibold md:block"
                style={{ color: "var(--text-tertiary)" }}
              >
                {group.title}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = page === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPage(item.id)}
                    className="flex shrink-0 items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors"
                    style={{
                      background: active ? "var(--bg-card-hover)" : "transparent",
                      color: active ? "var(--text-primary)" : "var(--text-secondary)",
                    }}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap">{item.label}</span>
                    {typeof item.badge === "number" ? (
                      <span
                        className="ml-auto hidden rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums md:inline-block"
                        style={{
                          background: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </aside>

        {/* Right Scrollable Content Pane */}
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Fixed Header */}
          <div
            className="flex shrink-0 items-center justify-between border-b px-5 py-3.5 md:px-7"
            style={{ borderColor: "var(--border-outer)" }}
          >
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-bold tracking-tight md:text-lg">
                {pageTitleMap[page]}
              </h2>
              <Chip variant="caption" color="lime">
                All Free · 100% Real
              </Chip>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างตั้งค่า"
              className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-black/10 dark:hover:bg-white/10"
            >
              <RiCloseLine className="h-4 w-4" />
            </button>
          </div>

          {/* Active Page Body */}
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 md:px-7">
            {/* 1. GENERAL (ALL FREE + LIVE STATUS) */}
            {page === "general" ? (
              <>
                {/* Real Open & Free Hero Card (replaces fake $149/mo card) */}
                <div
                  className="relative overflow-hidden rounded-2xl p-5"
                  style={{
                    background:
                      "linear-gradient(135deg, rgba(10,132,255,0.18) 0%, rgba(94,92,230,0.14) 55%, rgba(48,209,88,0.14) 100%)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{
                          background: "var(--bg-card)",
                          color: "var(--success)",
                        }}
                      >
                        <RiSparkling2Line className="h-3 w-3" />
                        <span>Self-Hosted · ฟรี 100% ไม่มีค่าใช้จ่าย</span>
                      </span>
                      <h3 className="mt-2 text-lg font-bold tracking-tight">
                        StudyOS Open Workspace — ฟรีทุกฟีเจอร์ตลอดชีพ
                      </h3>
                      <p
                        className="mt-1 text-xs leading-relaxed"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        รันบน Cloudflare Workers + D1 (`study-os-db`) ของคุณเอง ไม่จำกัดจำนวน Agent,
                        สมาชิกทีม, รายวิชา, 24 MCP Tools, Web Push และ Cron อัตโนมัติ (07:30 +07:00)
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div
                      className="rounded-xl px-3 py-2"
                      style={{ background: "var(--bg-card)" }}
                    >
                      <div className="text-[10.5px]" style={{ color: "var(--text-tertiary)" }}>
                        รายวิชา
                      </div>
                      <div className="text-base font-bold tabular-nums">
                        {coursesList.length}
                      </div>
                    </div>
                    <div
                      className="rounded-xl px-3 py-2"
                      style={{ background: "var(--bg-card)" }}
                    >
                      <div className="text-[10.5px]" style={{ color: "var(--text-tertiary)" }}>
                        งานที่เปิดอยู่
                      </div>
                      <div className="text-base font-bold tabular-nums">
                        {overview?.task_stats.open ?? 0}
                      </div>
                    </div>
                    <div
                      className="rounded-xl px-3 py-2"
                      style={{ background: "var(--bg-card)" }}
                    >
                      <div className="text-[10.5px]" style={{ color: "var(--text-tertiary)" }}>
                        น้อง Agent
                      </div>
                      <div className="text-base font-bold tabular-nums">
                        {agents.length}
                      </div>
                    </div>
                    <div
                      className="rounded-xl px-3 py-2"
                      style={{ background: "var(--bg-card)" }}
                    >
                      <div className="text-[10.5px]" style={{ color: "var(--text-tertiary)" }}>
                        สมาชิก
                      </div>
                      <div className="text-base font-bold tabular-nums">
                        {members.length + 1}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Workspace Mode Switcher */}
                <div
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <div>
                    <div className="text-xs font-semibold">โหมดพื้นที่ทำงาน</div>
                    <div
                      className="mt-0.5 text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      บันทึกลง D1 จริง เลือกใช้งานคนเดียว ทีม หรือองค์กร
                    </div>
                  </div>
                  <ButtonGroup size="small" aria-label="โหมดพื้นที่ทำงาน">
                    {(
                      [
                        { id: "personal", label: "ส่วนบุคคล" },
                        { id: "team", label: "ทีม" },
                        { id: "organization", label: "องค์กร" },
                      ] as const
                    ).map((m) => (
                      <ButtonGroupItem
                        key={m.id}
                        selected={workspaceMode === m.id}
                        disabled={busyKey === `mode-${m.id}`}
                        onClick={() => void handleSwitchMode(m.id)}
                      >
                        {m.label}
                      </ButtonGroupItem>
                    ))}
                  </ButtonGroup>
                </div>

                {/* Real Notifications & Live Auto-Poll */}
                <div className="space-y-3">
                  <div
                    className="text-xs font-semibold"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    การแจ้งเตือนและการอัปเดตจริง
                  </div>

                  <div
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
                    style={{
                      background: "var(--bg-inset)",
                      border: "1px solid var(--border-outer)",
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <RiNotification3Line className="h-4 w-4" />
                        <span>แจ้งเตือนบนมือถือ (Web Push)</span>
                        <Chip
                          variant="caption"
                          color={push.subscribed ? "lime" : "gray"}
                        >
                          {push.subscribed
                            ? `เปิดอยู่ (${push.deviceCount} เครื่อง)`
                            : "ยังไม่เปิด"}
                        </Chip>
                      </div>
                      <div
                        className="mt-0.5 text-[11px]"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {!push.supported
                          ? "เบราว์เซอร์นี้ไม่รองรับ Web Push"
                          : push.needsIosHomeScreen
                            ? "บน iPhone/iPad ให้กด Share → Add to Home Screen ก่อนเปิด"
                            : "ส่งแจ้งเตือนงานด่วนและข้อความจากน้อง Agent ขึ้นหน้าจอล็อกจริง"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {push.subscribed ? (
                        <Button
                          variant="secondary"
                          size="xs"
                          disabled={push.busy}
                          onClick={() => void push.sendTest()}
                        >
                          ทดสอบส่ง
                        </Button>
                      ) : null}
                      <Switch
                        isSelected={push.subscribed}
                        isDisabled={
                          push.busy || !push.supported || push.needsIosHomeScreen
                        }
                        onChange={(checked) => {
                          if (checked) void push.enable();
                          else void push.disable();
                        }}
                        aria-label="เปิดแจ้งเตือนมือถือ"
                      />
                    </div>
                  </div>

                  <div
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
                    style={{
                      background: "var(--bg-inset)",
                      border: "1px solid var(--border-outer)",
                    }}
                  >
                    <div>
                      <div className="text-xs font-semibold">
                        รอบดึงฟีดแจ้งเตือนอัตโนมัติ (Gemini Feed)
                      </div>
                      <div
                        className="mt-0.5 text-[11px]"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        ปรับความถี่การเช็กแจ้งเตือนใหม่บนหน้าเว็บได้ทันที
                      </div>
                    </div>
                    <select
                      value={prefs.feedPollSec}
                      onChange={(e) => {
                        const sec = Number(e.target.value) as 0 | 30 | 45 | 120;
                        updateUserPreferences({ feedPollSec: sec });
                        onToast(
                          sec === 0
                            ? "ปิดการดึงฟีดอัตโนมัติ (กดรีเฟรชเอง)"
                            : `ตั้งรอบเช็กฟีดใหม่ทุก ${sec} วินาทีแล้ว`,
                          "info",
                        );
                      }}
                      className="glass-input px-3 py-1.5 text-xs"
                    >
                      <option value={30}>ทุก 30 วินาที</option>
                      <option value={45}>ทุก 45 วินาที (แนะนำ)</option>
                      <option value={120}>ทุก 2 นาที (ประหยัดแบต)</option>
                      <option value={0}>ปิด (กดรีเฟรชเอง)</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      variant="secondary"
                      size="small"
                      loading={busyKey === "morning"}
                      leadingIcon={RiNotification3Line}
                      onClick={() => void handleRunMorningDigest()}
                    >
                      ส่งสรุปเช้าตอนนี้
                    </Button>
                    <Button
                      variant="secondary"
                      size="small"
                      loading={busyKey === "drive-live"}
                      leadingIcon={RiFolderLine}
                      onClick={() => void handleCheckDrive(false)}
                    >
                      สแกน Google Drive
                    </Button>
                    <Button
                      variant="secondary"
                      size="small"
                      leadingIcon={RiRefreshLine}
                      onClick={() => {
                        void onRefreshAll();
                        onToast("รีเฟรชข้อมูลจาก D1 แล้ว", "success");
                      }}
                    >
                      รีเฟรชข้อมูลทั้งหมด
                    </Button>
                  </div>
                </div>
              </>
            ) : null}

            {/* 2. PROFILE (REAL D1 UPDATE) */}
            {page === "profile" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-4">
                  <Avatar
                    size="lg"
                    color={avatarColor}
                    initials={initialsFrom(displayName || "StudyOS")}
                  />
                  <div>
                    <div className="text-sm font-bold">
                      {displayName || "ผู้ใช้งาน StudyOS"}
                    </div>
                    <div
                      className="text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {workspaceName} · {email || "ยังไม่ระบุอีเมล"}
                    </div>
                    <div className="mt-2 flex items-center gap-1.5">
                      {AVATAR_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatarColor(c)}
                          className="rounded-lg px-2 py-0.5 text-[11px] font-medium capitalize"
                          style={{
                            background:
                              avatarColor === c
                                ? "var(--accent-soft)"
                                : "var(--bg-inset)",
                            color:
                              avatarColor === c
                                ? "var(--accent)"
                                : "var(--text-secondary)",
                            border:
                              avatarColor === c
                                ? "1px solid var(--accent)"
                                : "1px solid var(--border-outer)",
                          }}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      className="mb-1 block text-xs font-semibold"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      ชื่อที่แสดง
                    </label>
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="glass-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      className="mb-1 block text-xs font-semibold"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      อีเมลติดต่อ
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="glass-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      className="mb-1 block text-xs font-semibold"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      ชื่อพื้นที่ทำงาน (Workspace)
                    </label>
                    <input
                      value={workspaceName}
                      onChange={(e) => setWorkspaceName(e.target.value)}
                      className="glass-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      className="mb-1 block text-xs font-semibold"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      ตำแหน่ง / สาขา / ทีม
                    </label>
                    <input
                      value={roleTitle}
                      onChange={(e) => setRoleTitle(e.target.value)}
                      placeholder="เช่น นักศึกษาวิศวะคอมฯ / หัวหน้าทีม"
                      className="glass-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3.5"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <div>
                    <div className="text-xs font-semibold">
                      รหัสแชร์พื้นที่ทำงาน (Share Code)
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold tracking-wider">
                      {workspace?.profile.share_code || "STUDY-OS"}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="xs"
                      leadingIcon={RiFileCopyLine}
                      onClick={() =>
                        void copyText(
                          workspace?.profile.share_code || "",
                          "รหัสแชร์พื้นที่ทำงาน",
                        )
                      }
                    >
                      คัดลอก
                    </Button>
                    <Button
                      variant="secondary"
                      size="xs"
                      leadingIcon={RiRefreshLine}
                      disabled={savingProfile}
                      onClick={() => void handleSaveProfile(true)}
                    >
                      สุ่มรหัสใหม่
                    </Button>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    variant="primary"
                    size="small"
                    loading={savingProfile}
                    leadingIcon={RiCheckLine}
                    onClick={() => void handleSaveProfile(false)}
                  >
                    บันทึกโปรไฟล์ลง D1
                  </Button>
                </div>
              </div>
            ) : null}

            {/* 3. APPEARANCE (REAL LIVE THEME + ACCENT + SCALE + MOTION) */}
            {page === "appearance" ? (
              <div className="space-y-4">
                <div
                  className="flex items-center justify-between gap-3 rounded-2xl p-4"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <div className="flex items-center gap-2.5">
                    {isDark ? (
                      <RiMoonLine className="h-4 w-4 text-text-brand" />
                    ) : (
                      <RiSunLine className="h-4 w-4 text-amber-500" />
                    )}
                    <div>
                      <div className="text-xs font-semibold">
                        โหมดสีหน้าจอ ({isDark ? "โหมดมืด Dark" : "โหมดสว่าง Light"})
                      </div>
                      <div
                        className="text-[11px]"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        สลับทันทีได้ทุกเมื่อด้วยคีย์ลัด ⌘D / Ctrl+D
                      </div>
                    </div>
                  </div>
                  <Button variant="secondary" size="small" onClick={onToggleTheme}>
                    สลับเป็น{isDark ? "โหมดสว่าง" : "โหมดมืด"}
                  </Button>
                </div>

                <div
                  className="space-y-3 rounded-2xl p-4"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <div>
                    <div className="text-xs font-semibold">
                      สีเน้นหลักของแอป (Accent Color)
                    </div>
                    <div
                      className="text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      เปลี่ยนสีปุ่ม แท็บที่เลือก และไฮไลท์ทั่วทั้ง StudyOS ทันที
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {ACCENT_PRESETS.map((preset) => {
                      const active = prefs.accent === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            updateUserPreferences({ accent: preset.id });
                            onToast(`เปลี่ยนสีเน้นเป็น ${preset.label} แล้ว`, "success");
                          }}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors"
                          style={{
                            background: active ? "var(--bg-card)" : "transparent",
                            border: active
                              ? `1.5px solid ${preset.hex}`
                              : "1px solid var(--border-outer)",
                          }}
                        >
                          <span
                            className="h-4 w-4 shrink-0 rounded-full shadow-inner"
                            style={{ background: preset.hex }}
                          />
                          <span className="truncate">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <div>
                    <div className="text-xs font-semibold">ขนาดตัวอักษร (Font Scale)</div>
                    <div
                      className="text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      ปรับความสบายตาในการอ่านตารางเรียนและจดหมาย
                    </div>
                  </div>
                  <ButtonGroup size="small" aria-label="ขนาดตัวอักษร">
                    {(
                      [
                        { id: "compact", label: "กะทัดรัด" },
                        { id: "default", label: "ปกติ" },
                        { id: "comfortable", label: "ใหญ่อ่านง่าย" },
                      ] as Array<{ id: FontScalePreset; label: string }>
                    ).map((s) => (
                      <ButtonGroupItem
                        key={s.id}
                        selected={prefs.fontScale === s.id}
                        onClick={() =>
                          updateUserPreferences({ fontScale: s.id })
                        }
                      >
                        {s.label}
                      </ButtonGroupItem>
                    ))}
                  </ButtonGroup>
                </div>

                <div
                  className="flex items-center justify-between gap-3 rounded-2xl p-4"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <div>
                    <div className="text-xs font-semibold">
                      ย่อแถบข้างบน PC (Compact Sidebar)
                    </div>
                    <div
                      className="text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      สลับขยาย/ย่อแถบด้านซ้ายได้ทุกเมื่อด้วยคีย์ลัด ⌘\
                    </div>
                  </div>
                  <Switch
                    isSelected={sidebarCollapsed}
                    onChange={() => onToggleSidebar()}
                    aria-label="ย่อแถบด้านข้าง"
                  />
                </div>

                <div
                  className="flex items-center justify-between gap-3 rounded-2xl p-4"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <div>
                    <div className="text-xs font-semibold">
                      ลดแอนิเมชัน (Reduce Motion)
                    </div>
                    <div
                      className="text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      ปิดการเคลื่อนไหวที่ไม่จำเป็นเพื่อความลื่นสูงสุดและประหยัดแบต
                    </div>
                  </div>
                  <Switch
                    isSelected={prefs.reduceMotion}
                    onChange={(checked) =>
                      updateUserPreferences({ reduceMotion: checked })
                    }
                    aria-label="ลดแอนิเมชัน"
                  />
                </div>
              </div>
            ) : null}

            {/* 4. AGENTS (LIVE D1 TOGGLE + RUN + OPEN CREATOR) */}
            {page === "agents" ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p
                    className="text-xs"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    เปิด/พักการทำงานของน้อง Agent แต่ละตัวใน D1 หรือกดปั้นน้องใหม่ใน Agent Creator
                  </p>
                  <Button
                    variant="primary"
                    size="small"
                    leadingIcon={RiRobot2Line}
                    onClick={() => {
                      onClose();
                      onOpenAgentCreator();
                    }}
                  >
                    เปิด Agent Creator
                  </Button>
                </div>

                <div className="space-y-2">
                  {agents.map((agent) => {
                    const p = agentToBotProfile(agent);
                    return (
                      <div
                        key={agent.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5"
                        style={{
                          background: "var(--bg-inset)",
                          border: "1px solid var(--border-outer)",
                        }}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <PaperAvatar
                            shape={p.shape}
                            expression={p.expression}
                            color={p.color}
                            size={40}
                            paused={!agent.enabled}
                            seed={p.baseSeed}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-bold">
                                {agent.name}
                              </span>
                              <Chip variant="caption" color="blue">
                                {agent.short_name}
                              </Chip>
                            </div>
                            <div
                              className="mt-0.5 truncate text-[11px]"
                              style={{ color: "var(--text-tertiary)" }}
                            >
                              {agent.role_description || agent.model}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            variant="secondary"
                            size="xs"
                            loading={busyKey === `run-${agent.id}`}
                            leadingIcon={RiPlayLine}
                            onClick={() => void handleRunAgent(agent)}
                          >
                            รันเข้าฟีด
                          </Button>
                          <Switch
                            isSelected={agent.enabled}
                            isDisabled={busyKey === `agent-${agent.id}`}
                            onChange={(checked) =>
                              void handleToggleAgent(agent, checked)
                            }
                            aria-label={`เปิดหรือพัก ${agent.name}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* 5. TEAM MEMBERS (REAL D1 CRUD) */}
            {page === "team" ? (
              <div className="space-y-4">
                <form
                  onSubmit={(e) => void handleAddMember(e)}
                  className="grid grid-cols-1 gap-2.5 rounded-2xl p-4 sm:grid-cols-2"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <input
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder="ชื่อสมาชิกใหม่ *"
                    className="glass-input px-3 py-2 text-xs"
                  />
                  <input
                    type="email"
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    placeholder="อีเมล (ไม่บังคับ)"
                    className="glass-input px-3 py-2 text-xs"
                  />
                  <input
                    value={memberDept}
                    onChange={(e) => setMemberDept(e.target.value)}
                    placeholder="กลุ่ม / ฝ่าย / วิชา (ไม่บังคับ)"
                    className="glass-input px-3 py-2 text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <select
                      value={memberRole}
                      onChange={(e) =>
                        setMemberRole(e.target.value as WorkspaceMemberRole)
                      }
                      className="glass-input flex-1 px-2.5 py-2 text-xs"
                    >
                      <option value="admin">ผู้ดูแล (Admin)</option>
                      <option value="editor">แก้ไขได้ (Editor)</option>
                      <option value="viewer">ดูอย่างเดียว (Viewer)</option>
                    </select>
                    <Button
                      type="submit"
                      variant="primary"
                      size="small"
                      loading={addingMember}
                      leadingIcon={RiUserAddLine}
                    >
                      เพิ่ม
                    </Button>
                  </div>
                </form>

                <div className="space-y-2">
                  {/* Owner */}
                  <div
                    className="flex items-center justify-between gap-3 rounded-2xl p-3"
                    style={{
                      background: "var(--bg-inset)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar
                        size="sm"
                        color={avatarColor}
                        initials={initialsFrom(displayName || "StudyOS")}
                      />
                      <div>
                        <div className="text-xs font-bold">
                          {displayName || "เจ้าของพื้นที่ทำงาน"}
                        </div>
                        <div
                          className="text-[11px]"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          {email || workspaceName}
                        </div>
                      </div>
                    </div>
                    <Chip variant="caption" color="purple">
                      เจ้าของ
                    </Chip>
                  </div>

                  {members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-2xl p-3"
                      style={{
                        background: "var(--bg-inset)",
                        border: "1px solid var(--border-outer)",
                      }}
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          size="sm"
                          color={m.avatar_color}
                          initials={initialsFrom(m.name)}
                        />
                        <div>
                          <div className="text-xs font-bold">{m.name}</div>
                          <div
                            className="text-[11px]"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {m.email || "ยังไม่ระบุอีเมล"}
                            {m.department ? ` · ${m.department}` : ""}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Chip
                          variant="caption"
                          color={
                            m.role === "admin"
                              ? "blue"
                              : m.role === "editor"
                                ? "lime"
                                : "gray"
                          }
                        >
                          {ROLE_LABELS[m.role]}
                        </Chip>
                        <Button
                          variant="ghost"
                          size="xs"
                          iconOnly
                          disabled={busyKey === `del-member-${m.id}`}
                          leadingIcon={RiDeleteBinLine}
                          aria-label={`ลบ ${m.name}`}
                          onClick={() => void handleDeleteMember(m.id, m.name)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* 6. MCP, REAL GOOGLE SYNC & REAL FILE UPLOAD */}
            {page === "mcp" ? (
              <div className="space-y-4">
                {isOwner ? (
                  <>
                    <div
                      className="space-y-2.5 rounded-2xl p-4"
                      style={{
                        background: "var(--bg-inset)",
                        border: "1px solid var(--border-outer)",
                      }}
                    >
                      <div className="flex items-center gap-2 text-xs font-bold">
                        <RiTerminalBoxLine className="h-4 w-4 text-text-brand" />
                        <span>MCP Server Endpoint (24 Tools · OAuth 2.1 + Bearer)</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <code
                          className="flex-1 truncate rounded-xl px-3 py-2 text-xs"
                          style={{ background: "var(--bg-card)" }}
                        >
                          {mcpUrl}
                        </code>
                        <Button
                          variant="secondary"
                          size="xs"
                          leadingIcon={RiFileCopyLine}
                          onClick={() => void copyText(mcpUrl, "MCP URL")}
                        >
                          คัดลอก URL
                        </Button>
                        <Button
                          variant="secondary"
                          size="xs"
                          leadingIcon={RiFileCopyLine}
                          onClick={() =>
                            void copyText(mcpJsonSnippet, "MCP JSON Config")
                          }
                        >
                          คัดลอก JSON
                        </Button>
                      </div>
                    </div>

                    {/* Real Calendar & Drive Sync */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div
                        className="space-y-2.5 rounded-2xl p-4"
                        style={{
                          background: "var(--bg-inset)",
                          border: "1px solid var(--border-outer)",
                        }}
                      >
                        <div className="flex items-center gap-2 text-xs font-bold">
                          <RiCalendarCheckLine className="h-4 w-4 text-text-brand" />
                          <span>Google Calendar Sync</span>
                        </div>
                        <div
                          className="text-[11px]"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          ซิงก์แล้ว {overview?.sync_telemetry.calendar_synced_count ?? 0} อีเวนต์
                          {overview?.sync_telemetry.last_calendar_sync_at
                            ? ` · ล่าสุด ${overview.sync_telemetry.last_calendar_sync_at.slice(0, 16).replace("T", " ")}`
                            : ""}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="secondary"
                            size="xs"
                            loading={busyKey === "cal-dry"}
                            onClick={() => void handleSyncCalendar(true)}
                          >
                            ทดสอบ (Dry-run)
                          </Button>
                          <Button
                            variant="primary"
                            size="xs"
                            loading={busyKey === "cal-live"}
                            onClick={() => void handleSyncCalendar(false)}
                          >
                            ซิงก์จริง
                          </Button>
                        </div>
                      </div>

                      <div
                        className="space-y-2.5 rounded-2xl p-4"
                        style={{
                          background: "var(--bg-inset)",
                          border: "1px solid var(--border-outer)",
                        }}
                      >
                        <div className="flex items-center gap-2 text-xs font-bold">
                          <RiFolderLine className="h-4 w-4 text-emerald-500" />
                          <span>Google Drive Watch ({driveWatches.length} โฟลเดอร์)</span>
                        </div>
                        <div
                          className="text-[11px]"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {driveWatches.length > 0
                            ? driveWatches.map((w) => w.course_code).join(", ")
                            : "ยังไม่มีโฟลเดอร์ที่เฝ้าดู"}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="secondary"
                            size="xs"
                            loading={busyKey === "drive-dry"}
                            onClick={() => void handleCheckDrive(true)}
                          >
                            สแกนทดสอบ
                          </Button>
                          <Button
                            variant="primary"
                            size="xs"
                            loading={busyKey === "drive-live"}
                            onClick={() => void handleCheckDrive(false)}
                          >
                            สแกนไฟล์ใหม่
                          </Button>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div
                    className="rounded-2xl p-4 text-xs leading-relaxed"
                    style={{
                      background: "var(--bg-inset)",
                      color: "var(--text-secondary)",
                      border: "1px solid var(--border-outer)",
                    }}
                  >
                    บัญชี {authUser?.email || "ส่วนตัว"} ใช้พื้นที่ฐานข้อมูลแยกอิสระ — การเชื่อมต่อ MCP, Google Calendar และ Google Drive ระดับเซิร์ฟเวอร์สงวนไว้สำหรับเจ้าของระบบ (Workspace Owner) เท่านั้น แต่คุณสามารถอัปโหลดไฟล์งานเข้า Proposals ด้านล่างได้ตามปกติ
                  </div>
                )}

                {/* Real Upload Ingest */}
                <div
                  className="space-y-2.5 rounded-2xl p-4"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold">
                      อัปโหลดไฟล์งาน / ตารางเรียนเข้า Proposals จริง
                    </div>
                    <select
                      value={uploadCourse}
                      onChange={(e) => setUploadCourse(e.target.value)}
                      className="glass-input px-2.5 py-1 text-xs"
                    >
                      <option value="">ไม่ระบุวิชา</option>
                      {coursesList.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} · {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <FileUpload
                    allowedExtensions={["json", "txt", "md"]}
                    onUploadComplete={(file) => void handleUploadIngest(file)}
                  />
                </div>
              </div>
            ) : null}

            {/* 7. STORAGE, BACKUP & SIGN OUT (100% REAL DATA) */}
            {page === "storage" ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {[
                    { label: "รายวิชาทั้งหมด", value: coursesList.length },
                    {
                      label: "งานทั้งหมด / เสร็จแล้ว",
                      value: `${overview?.task_stats.total ?? 0} / ${overview?.task_stats.done ?? 0}`,
                    },
                    {
                      label: "ตารางสอบ",
                      value: overview?.exams.length ?? 0,
                    },
                    {
                      label: "ข้อความในฟีด",
                      value: feedItems.length,
                    },
                    {
                      label: "คิว Proposals รออนุมัติ",
                      value: proposalsData?.pending_count ?? 0,
                    },
                    {
                      label: "ไฟล์/ชีทในระบบ",
                      value: coursesData?.resources.length ?? 0,
                    },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-2xl p-3.5"
                      style={{
                        background: "var(--bg-inset)",
                        border: "1px solid var(--border-outer)",
                      }}
                    >
                      <div
                        className="text-[11px]"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {stat.label}
                      </div>
                      <div className="mt-1 text-lg font-bold tabular-nums">
                        {stat.value}
                      </div>
                    </div>
                  ))}
                </div>

                <div
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <div>
                    <div className="text-xs font-semibold">
                      สำรองข้อมูล StudyOS ทั้งหมด (JSON Backup)
                    </div>
                    <div
                      className="mt-0.5 text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      ส่งออกข้อมูลจริงจาก D1 ทั้งรายวิชา งาน สอบ สมาชิก และน้อง Agent ฟรีไม่จำกัด
                    </div>
                  </div>
                  <Button
                    variant="primary"
                    size="small"
                    leadingIcon={RiDownload2Line}
                    onClick={handleExportBackup}
                  >
                    ดาวน์โหลด Backup
                  </Button>
                </div>

                <div
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <div>
                    <div className="text-xs font-semibold">
                      รีเซ็ตค่าหน้าตาบนอุปกรณ์นี้
                    </div>
                    <div
                      className="mt-0.5 text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      ล้างสีเน้น ขนาดฟอนต์ และการพับแถบข้างในเบราว์เซอร์ (ไม่ลบข้อมูลในฐานข้อมูล D1)
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="small"
                    onClick={handleResetLocalUi}
                  >
                    รีเซ็ตค่า UI
                  </Button>
                </div>

                <div
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
                  style={{
                    background: "var(--bg-inset)",
                    border: "1px solid var(--border-outer)",
                  }}
                >
                  <div>
                    <div className="text-xs font-semibold">ออกจากระบบ</div>
                    <div
                      className="mt-0.5 text-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      ล้างเซสชัน HttpOnly Cookie บนอุปกรณ์นี้
                    </div>
                  </div>
                  <Button
                    variant="danger"
                    size="small"
                    leadingIcon={RiLogoutBoxRLine}
                    onClick={() => {
                      onClose();
                      void onLogout();
                    }}
                  >
                    ออกจากระบบ
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
