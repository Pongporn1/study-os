import {
  RiBuilding2Line,
  RiCheckLine,
  RiCloudLine,
  RiDeleteBinLine,
  RiFileCopyLine,
  RiGroupLine,
  RiLogoutBoxRLine,
  RiMoonLine,
  RiNotification3Line,
  RiRefreshLine,
  RiRobot2Line,
  RiSendPlane2Line,
  RiShareForwardLine,
  RiSunLine,
  RiUploadCloud2Line,
  RiUserAddLine,
  RiUserSettingsLine,
} from "@remixicon/react";
import { useEffect, useState } from "react";

import { AgentStudioPanel } from "@/components/AgentStudio";
import { Avatar } from "@/components/base/avatar/avatar";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/buttons/button-group";
import { FileUpload } from "@/components/base/file-upload/file-upload";
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import {
  Popover,
  PopoverHeader,
  PopoverTrigger,
} from "@/components/base/popover/popover";
import { SocialButton } from "@/components/base/social-button/social-button";
import { Switch } from "@/components/base/switch/switch";
import type { PushStatusState } from "@/components/PushToggleButton";
import { studyApi } from "@/lib/api";
import type {
  AuthUser,
  CoursesResponse,
  OverviewResponse,
  WorkspaceAvatarColor,
  WorkspaceMemberRole,
  WorkspaceMode,
  WorkspaceSnapshot,
} from "@/lib/types";

type SettingsSection = "account" | "agents" | "team" | "sync" | "notifications";

const SECTION_TABS: Array<{
  id: SettingsSection;
  label: string;
  icon: typeof RiUserSettingsLine;
}> = [
  { id: "account", label: "บัญชี & พื้นที่ทำงาน", icon: RiUserSettingsLine },
  { id: "agents", label: "Agent Studio", icon: RiRobot2Line },
  { id: "team", label: "ทีม & แชร์งาน", icon: RiGroupLine },
  { id: "sync", label: "ซิงก์ & อัปโหลดไฟล์", icon: RiUploadCloud2Line },
  { id: "notifications", label: "แจ้งเตือน & ธีม", icon: RiNotification3Line },
];

const ROLE_LABELS: Record<WorkspaceMemberRole, string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  viewer: "Viewer",
};

const AVATAR_COLORS: WorkspaceAvatarColor[] = ["blue", "lime", "pink", "neutral"];

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "S";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

interface SettingsTabProps {
  isDark: boolean;
  onToggleTheme: () => void;
  push: PushStatusState;
  overview: OverviewResponse | null;
  coursesData: CoursesResponse | null;
  workspace: WorkspaceSnapshot | null;
  authUser?: AuthUser | null;
  isOwner?: boolean;
  onRefresh: () => Promise<void>;
  onRefreshWorkspace: () => Promise<void>;
  onSwitchToProposals: () => void;
  onLogout: () => Promise<void>;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

export function SettingsTab({
  isDark,
  onToggleTheme,
  push,
  overview,
  coursesData,
  workspace,
  authUser = null,
  isOwner = true,
  onRefresh,
  onRefreshWorkspace,
  onSwitchToProposals,
  onLogout,
  onToast,
}: SettingsTabProps) {
  const [section, setSection] = useState<SettingsSection>("account");

  // Account & Workspace Profile state
  const profile = workspace?.profile;
  const members = workspace?.members ?? [];
  const agents = workspace?.agents ?? [];

  const [displayName, setDisplayName] = useState(
    profile?.display_name ?? authUser?.name ?? "",
  );
  const [email, setEmail] = useState(profile?.email ?? authUser?.email ?? "");
  const [roleTitle, setRoleTitle] = useState(profile?.role_title ?? "");
  const [workspaceName, setWorkspaceName] = useState(
    profile?.workspace_name ?? "StudyOS Workspace",
  );
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(
    profile?.workspace_mode ?? "personal",
  );
  const [avatarColor, setAvatarColor] = useState<WorkspaceAvatarColor>(
    profile?.avatar_color ?? "blue",
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Team Member Modal state
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [mName, setMName] = useState("");
  const [mEmail, setMEmail] = useState("");
  const [mRole, setMRole] = useState<WorkspaceMemberRole>("editor");
  const [mDept, setMDept] = useState("");
  const [mColor, setMColor] = useState<WorkspaceAvatarColor>("blue");
  const [savingMember, setSavingMember] = useState(false);

  // Sync / Ops / Upload state
  const [opsOutput, setOpsOutput] = useState<string | null>(null);
  const [opsMode, setOpsMode] = useState<"sync" | "drive" | "morning" | null>(
    null,
  );
  const [opsBusy, setOpsBusy] = useState(false);
  const [alertText, setAlertText] = useState("");
  const [uploadCourse, setUploadCourse] = useState<string>("");
  const [lastUploadInfo, setLastUploadInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.display_name);
    setEmail(profile.email ?? "");
    setRoleTitle(profile.role_title ?? "");
    setWorkspaceName(profile.workspace_name);
    setWorkspaceMode(profile.workspace_mode);
    setAvatarColor(profile.avatar_color);
  }, [profile]);

  const telemetry = overview?.sync_telemetry;
  const resourcesCount = coursesData?.resources.length ?? 0;
  const driveWatchCount =
    coursesData?.drive_watches.length ?? telemetry?.drive_watch_count ?? 0;

  const handleSaveProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!displayName.trim() || !workspaceName.trim() || savingProfile) return;
    setSavingProfile(true);
    try {
      await studyApi.updateWorkspaceProfile({
        display_name: displayName.trim(),
        email: email.trim() || null,
        role_title: roleTitle.trim() || null,
        workspace_name: workspaceName.trim(),
        workspace_mode: workspaceMode,
        avatar_color: avatarColor,
      });
      await onRefreshWorkspace();
      onToast("บันทึกข้อมูลบัญชีและพื้นที่ทำงานแล้ว", "success");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "บันทึกข้อมูลไม่สำเร็จ",
        "error",
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!mName.trim() || savingMember) return;
    setSavingMember(true);
    try {
      await studyApi.upsertWorkspaceMember({
        name: mName.trim(),
        email: mEmail.trim() || null,
        role: mRole,
        department: mDept.trim() || null,
        avatar_color: mColor,
        status: "active",
      });
      setMemberModalOpen(false);
      setMName("");
      setMEmail("");
      setMDept("");
      setMRole("editor");
      await onRefreshWorkspace();
      onToast("เพิ่มสมาชิกเข้าพื้นที่ทำงานแล้ว", "success");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "เพิ่มสมาชิกไม่สำเร็จ",
        "error",
      );
    } finally {
      setSavingMember(false);
    }
  };

  const handleDeleteMember = async (id: string, name: string) => {
    if (!window.confirm(`นำ "${name}" ออกจากทีมหรือไม่?`)) return;
    try {
      await studyApi.deleteWorkspaceMember(id);
      await onRefreshWorkspace();
      onToast(`นำ "${name}" ออกจากพื้นที่ทำงานแล้ว`, "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ลบสมาชิกไม่สำเร็จ", "error");
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`คัดลอก ${label} แล้ว`, "success");
    } catch {
      onToast(text, "info");
    }
  };

  const handleUploadScheduleFile = async (file: File) => {
    try {
      const content = await file.text();
      const res = await studyApi.uploadIngestFile({
        filename: file.name,
        course_code: uploadCourse || null,
        content,
      });
      const counts = res.diff_summary.counts;
      setLastUploadInfo(
        `นำเข้า "${file.name}" เข้าคิวอนุมัติแล้ว (เพิ่มใหม่ ${counts.create} · อัปเดต ${counts.update} รายการ)`,
      );
      await onRefresh();
      onToast(
        `สร้าง Proposal จากไฟล์ "${file.name}" แล้ว · กดตรวจสอบในแท็บอนุมัติ`,
        "success",
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "อัปโหลดไฟล์ไม่สำเร็จ",
        "error",
      );
    }
  };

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
        onToast(
          dryRun ? "พรีวิว Calendar Sync แล้ว" : "ซิงก์ Calendar สำเร็จ",
          "success",
        );
      } else if (kind === "drive") {
        const res = await studyApi.checkDrive(dryRun);
        setOpsOutput(
          `[Drive ${dryRun ? "Dry-Run" : "APPLIED"}] folders=${res.checked_folders} new_files=${res.total_new_files}`,
        );
        setOpsMode(dryRun ? "drive" : null);
        onToast(
          dryRun ? "ตรวจ Drive Dry-Run แล้ว" : "อัปเดต Drive สำเร็จ",
          "success",
        );
      } else {
        const res = await studyApi.runMorningNotify(dryRun);
        const text = res.messages.map((m) => m.text).join("\n---\n");
        setOpsOutput(text || `sent=${res.sent_count}`);
        setOpsMode(dryRun ? "morning" : null);
        onToast(
          dryRun ? "พรีวิว Morning Digest แล้ว" : "ส่ง Morning Digest แล้ว",
          "success",
        );
      }
      if (!dryRun) {
        await onRefresh();
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ", "error");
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
        "success",
      );
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ส่งไม่สำเร็จ", "error");
    } finally {
      setOpsBusy(false);
    }
  };

  const mcpEndpointUrl =
    typeof window !== "undefined" ? `${window.location.origin}/mcp` : "/mcp";

  return (
    <div className="space-y-5">
      {/* Top Section Switcher (Account / Agent Studio / Team / Sync & Upload / Notifications) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {SECTION_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className="flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors"
                style={{
                  background: active ? "var(--lens-bg)" : "var(--bg-card)",
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                  border: `1px solid ${
                    active ? "var(--accent)" : "var(--border-outer)"
                  }`,
                  boxShadow: active ? "var(--lens-shadow)" : "none",
                }}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Share Workspace Popover (BoardUI Popover) */}
        <PopoverTrigger>
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiShareForwardLine}
          >
            แชร์พื้นที่ทำงาน
          </Button>
          <Popover showArrow placement="bottom end" className="w-[320px]">
            <PopoverHeader
              title="แชร์กับเพื่อนร่วมทีม / องค์กร"
              description="ส่ง Endpoint MCP หรือรหัส Workspace เพื่อเชื่อมต่อ Gemini, Claude หรือทีมงาน"
            />
            <div className="space-y-2.5 px-3 pb-3">
              <div
                className="rounded-xl p-2.5 text-xs"
                style={{
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-outer)",
                }}
              >
                <div
                  className="text-[10.5px] font-semibold"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  MCP Server Endpoint (OAuth 2.1 / Bearer)
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <code className="truncate font-mono text-[11px]">
                    {mcpEndpointUrl}
                  </code>
                  <Button
                    variant="ghost"
                    size="xs"
                    iconOnly
                    leadingIcon={RiFileCopyLine}
                    aria-label="คัดลอก MCP Endpoint"
                    onClick={() =>
                      void handleCopyText(mcpEndpointUrl, "MCP Endpoint")
                    }
                  />
                </div>
              </div>

              <div
                className="rounded-xl p-2.5 text-xs"
                style={{
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-outer)",
                }}
              >
                <div
                  className="text-[10.5px] font-semibold"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  Workspace Share Code
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <code className="font-mono text-xs font-bold">
                    {profile?.share_code ?? "sos_workspace"}
                  </code>
                  <Button
                    variant="ghost"
                    size="xs"
                    iconOnly
                    leadingIcon={RiFileCopyLine}
                    aria-label="คัดลอกรหัสแชร์"
                    onClick={() =>
                      void handleCopyText(
                        profile?.share_code ?? "",
                        "Workspace Code",
                      )
                    }
                  />
                </div>
              </div>
            </div>
          </Popover>
        </PopoverTrigger>
      </div>

      {/* SECTION 1: Account & Personal/Team/Org Workspace Settings */}
      {section === "account" ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <form
            onSubmit={handleSaveProfile}
            className="mac-card space-y-5 p-5 xl:col-span-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <Avatar
                  size="lg"
                  color={avatarColor}
                  initials={initialsFrom(displayName)}
                  alt={displayName}
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold">{displayName}</h2>
                    <Chip
                      variant="caption"
                      color={
                        workspaceMode === "organization"
                          ? "purple"
                          : workspaceMode === "team"
                            ? "blue"
                            : "gray"
                      }
                    >
                      {workspaceMode === "organization"
                        ? "Organization"
                        : workspaceMode === "team"
                          ? "Team"
                          : "Personal"}
                    </Chip>
                  </div>
                  <p
                    className="mt-0.5 text-xs"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {workspaceName} · {roleTitle || "Workspace Owner"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAvatarColor(c)}
                    className="cursor-pointer rounded-full p-0.5"
                    style={{
                      outline:
                        avatarColor === c ? "2px solid var(--accent)" : "none",
                    }}
                    aria-label={`สีโปรไฟล์ ${c}`}
                  >
                    <Avatar size="xs" color={c} initials={initialsFrom(displayName)} />
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  className="mb-1 block text-xs font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  ชื่อผู้ใช้งาน (Display Name)
                </label>
                <input
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mac-input w-full px-3.5 py-2 text-xs"
                />
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  อีเมล (Email)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@cmu.ac.th หรือ company.com"
                  className="mac-input w-full px-3.5 py-2 text-xs"
                />
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  ตำแหน่ง / สาขา (Role Title)
                </label>
                <input
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="เช่น CPE Student · Team Lead"
                  className="mac-input w-full px-3.5 py-2 text-xs"
                />
              </div>
              <div>
                <label
                  className="mb-1 block text-xs font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  ชื่อพื้นที่ทำงาน / องค์กร (Workspace Name)
                </label>
                <input
                  required
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  className="mac-input w-full px-3.5 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: "var(--text-secondary)" }}
              >
                โหมดการทำงาน (ปรับให้เหมาะกับงานส่วนตัว ทีม หรือองค์กร)
              </label>
              <ButtonGroup size="medium" aria-label="โหมดพื้นที่ทำงาน" className="w-full">
                <ButtonGroupItem
                  selected={workspaceMode === "personal"}
                  onClick={() => setWorkspaceMode("personal")}
                  className="flex-1 text-xs"
                >
                  ส่วนบุคคล (Personal)
                </ButtonGroupItem>
                <ButtonGroupItem
                  selected={workspaceMode === "team"}
                  onClick={() => setWorkspaceMode("team")}
                  className="flex-1 text-xs"
                >
                  ทีม / กลุ่มโปรเจกต์
                </ButtonGroupItem>
                <ButtonGroupItem
                  selected={workspaceMode === "organization"}
                  onClick={() => setWorkspaceMode("organization")}
                  className="flex-1 text-xs"
                >
                  องค์กร (Organization)
                </ButtonGroupItem>
              </ButtonGroup>
            </div>

            <div
              className="flex flex-wrap items-center justify-between gap-2 border-t pt-4"
              style={{ borderColor: "var(--border-outer)" }}
            >
              <Button
                type="submit"
                variant="primary"
                size="small"
                leadingIcon={RiCheckLine}
                disabled={savingProfile}
              >
                {savingProfile ? "กำลังบันทึก…" : "บันทึกข้อมูลบัญชี"}
              </Button>
              <Button
                variant="danger"
                size="small"
                leadingIcon={RiLogoutBoxRLine}
                onClick={() => void onLogout()}
              >
                ออกจากระบบ
              </Button>
            </div>
          </form>

          {/* Connected Services & Real Integrations (100% Real, All Free) */}
          <div className="mac-card space-y-4 p-5 xl:col-span-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold">
                  การเชื่อมต่อจริงของ StudyOS
                </h3>
                <p
                  className="mt-0.5 text-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  ทุกปุ่มเชื่อมกับบริการจริงในระบบของคุณ ฟรี 100% ไม่มีแพ็กเกจจ่ายเงิน
                </p>
              </div>
              <Chip variant="caption" color="lime">
                All Free
              </Chip>
            </div>

            <div className="space-y-2.5">
              <SocialButton
                brand="google"
                appearance="white"
                fullWidth
                size="small"
                onClick={() => {
                  setSection("sync");
                  onToast("เปิดหน้าซิงก์ Google Calendar & Drive แล้ว", "info");
                }}
              >
                ซิงก์ Google Calendar & Drive ({driveWatchCount} โฟลเดอร์)
              </SocialButton>
              <SocialButton
                brand="github"
                appearance="white"
                fullWidth
                size="small"
                onClick={() =>
                  void handleCopyText(
                    JSON.stringify(
                      { mcpServers: { "study-os": { url: mcpEndpointUrl } } },
                      null,
                      2,
                    ),
                    "MCP JSON Config สำหรับ Cursor / IDE",
                  )
                }
              >
                คัดลอก MCP Config สำหรับ IDE / Gemini
              </SocialButton>
              <SocialButton
                brand="discord"
                appearance="white"
                fullWidth
                size="small"
                onClick={() => setSection("notifications")}
              >
                ตั้งค่าแจ้งเตือนมือถือ (Push) & ช่องทางเตือน
              </SocialButton>
            </div>

            <div
              className="rounded-xl p-3 text-[11.5px] leading-relaxed"
              style={{
                background: "var(--bg-inset)",
                color: "var(--text-secondary)",
              }}
            >
              <div className="flex items-center gap-1.5 font-semibold">
                <RiBuilding2Line className="h-3.5 w-3.5" aria-hidden />
                <span>Self-Hosted บน Cloudflare Workers + D1 · ฟรีตลอดชีพ</span>
              </div>
              <p className="mt-1">
                เปิดใช้งาน 24 MCP Tools + OAuth 2.1 (PKCE), น้อง Paper Agent ไม่จำกัด, สมาชิกทีมไม่จำกัด และ Cron เตือนอัตโนมัติฟรีครบทุกฟีเจอร์ (กด ⌘, เพื่อเปิด Quick Settings ได้ทุกหน้า)
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* SECTION 2: Agent Creator Studio (replaces old Bot Customizer!) */}
      {section === "agents" ? (
        <section className="mac-card p-4 md:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">
                Agent Creator Studio (ส่วนตัว · ทีม · องค์กร)
              </h2>
              <p
                className="mt-0.5 text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                สร้าง แก้ไข ตั้งสิทธิ์เครื่องมือ ทดสอบรันเข้าฟีด และ Export/Import Agent JSON แชร์ให้คนอื่นได้จริง
              </p>
            </div>
            <Chip variant="caption" color="blue">
              {agents.length} Agents ใน D1
            </Chip>
          </div>
          <AgentStudioPanel
            agents={agents}
            defaultScope={workspaceMode}
            onAgentsChanged={async () => {
              await Promise.all([onRefreshWorkspace(), onRefresh()]);
            }}
            onToast={onToast}
          />
        </section>
      ) : null}

      {/* SECTION 3: Team Members & Collaboration */}
      {section === "team" ? (
        <section className="mac-card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold">
                สมาชิกในพื้นที่ทำงาน ({members.length + 1} คน)
              </h2>
              <p
                className="mt-0.5 text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                จัดรายชื่อเพื่อนร่วมกลุ่มโปรเจกต์ หรือสมาชิกในองค์กรพร้อมกำหนดบทบาทสิทธิ์
              </p>
            </div>
            <Button
              variant="primary"
              size="small"
              leadingIcon={RiUserAddLine}
              onClick={() => setMemberModalOpen(true)}
            >
              เพิ่มสมาชิกทีม
            </Button>
          </div>

          <div className="space-y-2">
            {/* Workspace Owner Row */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5"
              style={{
                background: "var(--bg-inset)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div className="flex items-center gap-3">
                <Avatar
                  size="md"
                  color={avatarColor}
                  initials={initialsFrom(displayName)}
                  alt={displayName}
                />
                <div>
                  <div className="text-sm font-semibold">{displayName}</div>
                  <div
                    className="text-xs"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {email || "เจ้าของพื้นที่ทำงาน"} · {roleTitle || workspaceName}
                  </div>
                </div>
              </div>
              <Chip variant="caption" color="purple">
                Owner
              </Chip>
            </div>

            {members.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5"
                style={{
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-outer)",
                }}
              >
                <div className="flex items-center gap-3">
                  <Avatar
                    size="md"
                    color={m.avatar_color}
                    initials={initialsFrom(m.name)}
                    alt={m.name}
                  />
                  <div>
                    <div className="text-sm font-semibold">{m.name}</div>
                    <div
                      className="text-xs"
                      style={{ color: "var(--text-secondary)" }}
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
                    leadingIcon={RiDeleteBinLine}
                    aria-label={`ลบ ${m.name}`}
                    onClick={() => void handleDeleteMember(m.id, m.name)}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Add Member Modal (BoardUI Modal) */}
          <Modal
            isOpen={memberModalOpen}
            onOpenChange={setMemberModalOpen}
            size="md"
          >
            <ModalHeader
              title="เพิ่มสมาชิกเข้าทีม / องค์กร"
              description="บันทึกข้อมูลผู้ร่วมงานและบทบาทลงฐานข้อมูล StudyOS"
            />
            <form onSubmit={handleAddMember}>
              <ModalBody className="space-y-3">
                <div>
                  <label
                    className="mb-1 block text-xs font-semibold"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    ชื่อสมาชิก
                  </label>
                  <input
                    required
                    value={mName}
                    onChange={(e) => setMName(e.target.value)}
                    placeholder="เช่น ก้องภพ หรือ สมชาย"
                    className="mac-input w-full px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label
                    className="mb-1 block text-xs font-semibold"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    อีเมล
                  </label>
                  <input
                    type="email"
                    value={mEmail}
                    onChange={(e) => setMEmail(e.target.value)}
                    placeholder="teammate@cmu.ac.th"
                    className="mac-input w-full px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      className="mb-1 block text-xs font-semibold"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      บทบาท (Role)
                    </label>
                    <select
                      value={mRole}
                      onChange={(e) =>
                        setMRole(e.target.value as WorkspaceMemberRole)
                      }
                      className="mac-input w-full px-3 py-2 text-sm"
                    >
                      <option value="admin">Admin (จัดการระบบได้)</option>
                      <option value="editor">Editor (แก้ไขงาน/ตารางได้)</option>
                      <option value="viewer">Viewer (ดูอย่างเดียว)</option>
                    </select>
                  </div>
                  <div>
                    <label
                      className="mb-1 block text-xs font-semibold"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      ทีม / แผนก / วิชา
                    </label>
                    <input
                      value={mDept}
                      onChange={(e) => setMDept(e.target.value)}
                      placeholder="เช่น 261449 QA Team"
                      className="mac-input w-full px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label
                    className="mb-1 block text-xs font-semibold"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    สีอวตาร
                  </label>
                  <div className="flex items-center gap-2">
                    {AVATAR_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setMColor(c)}
                        className="cursor-pointer rounded-full p-0.5"
                        style={{
                          outline:
                            mColor === c ? "2px solid var(--accent)" : "none",
                        }}
                      >
                        <Avatar
                          size="sm"
                          color={c}
                          initials={initialsFrom(mName || "T")}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </ModalBody>
              <ModalFooter>
                <Button
                  variant="secondary"
                  size="small"
                  onClick={() => setMemberModalOpen(false)}
                >
                  ยกเลิก
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="small"
                  disabled={savingMember || !mName.trim()}
                >
                  {savingMember ? "กำลังบันทึก…" : "เพิ่มสมาชิก"}
                </Button>
              </ModalFooter>
            </form>
          </Modal>
        </section>
      ) : null}

      {/* SECTION 4: Sync & Drag-and-Drop Syllabus/Schedule File Upload (BoardUI FileUpload) */}
      {section === "sync" ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <section className="mac-card space-y-4 p-5 xl:col-span-6">
            <div>
              <h2 className="text-base font-bold">
                อัปโหลดไฟล์ตาราง / งานเข้าคิวอนุมัติ (Drag & Drop)
              </h2>
              <p
                className="mt-0.5 text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                ลากไฟล์ <code>.json</code> (StudyOS payload) หรือไฟล์รายการงาน <code>.txt</code> / <code>.md</code> มาวาง ระบบจะส่งเข้าคิวอนุมัติ (Proposal Gate) ให้ตรวจ diff ก่อนบันทึกจริง
              </p>
            </div>

            <div>
              <label
                className="mb-1 block text-xs font-semibold"
                style={{ color: "var(--text-secondary)" }}
              >
                ผูกกับรายวิชา (ไม่บังคับ)
              </label>
              <select
                value={uploadCourse}
                onChange={(e) => setUploadCourse(e.target.value)}
                className="mac-input w-full px-3 py-2 text-xs"
              >
                <option value="">ไม่ระบุวิชา (ตามข้อมูลในไฟล์)</option>
                {(coursesData?.courses ?? []).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
            </div>

            <FileUpload
              allowedExtensions={["json", "txt", "md", "csv"]}
              maxBytes={4 * 1024 * 1024}
              onUploadComplete={(file) => void handleUploadScheduleFile(file)}
            />

            {lastUploadInfo ? (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 text-xs"
                style={{
                  background: "var(--success-soft)",
                  color: "var(--success)",
                }}
              >
                <span>{lastUploadInfo}</span>
                <Button
                  variant="primary"
                  size="xs"
                  onClick={onSwitchToProposals}
                >
                  ไปหน้าอนุมัติ
                </Button>
              </div>
            ) : null}
          </section>

          <section className="mac-card space-y-4 p-5 xl:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold">
                <RiRefreshLine
                  className="h-4 w-4"
                  style={{ color: "var(--accent)" }}
                  aria-hidden
                />
                <span>ซิงก์ปฏิทิน · Google Drive · Morning Digest</span>
              </div>
              {isOwner ? (
                <span
                  className="text-[11px]"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  {telemetry?.calendar_synced_count ?? 0} คาบซิงก์ · {resourcesCount}{" "}
                  ไฟล์ · {driveWatchCount} โฟลเดอร์
                </span>
              ) : (
                <Chip variant="caption" color="gray">
                  เฉพาะเจ้าของระบบ
                </Chip>
              )}
            </div>

            {isOwner ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="small"
                    leadingIcon={RiRefreshLine}
                    disabled={opsBusy}
                    onClick={() => void runOps("sync", true)}
                  >
                    Sync Calendar (Dry-Run)
                  </Button>
                  <Button
                    variant="secondary"
                    size="small"
                    leadingIcon={RiCloudLine}
                    disabled={opsBusy}
                    onClick={() => void runOps("drive", true)}
                  >
                    ตรวจ Drive
                  </Button>
                  <Button
                    variant="secondary"
                    size="small"
                    leadingIcon={RiNotification3Line}
                    disabled={opsBusy}
                    onClick={() => void runOps("morning", true)}
                  >
                    พรีวิว Morning Digest
                  </Button>
                  {opsMode ? (
                    <Button
                      variant="primary"
                      size="small"
                      disabled={opsBusy}
                      onClick={() => void runOps(opsMode, false)}
                    >
                      ยืนยัน Apply
                    </Button>
                  ) : null}
                </div>

                {opsOutput ? (
                  <pre
                    className="max-h-60 overflow-auto rounded-2xl p-3 font-mono text-[11px] whitespace-pre-wrap"
                    style={{
                      background: "var(--bg-inset)",
                      color: "var(--text-primary)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    {opsOutput}
                  </pre>
                ) : null}
              </>
            ) : (
              <div
                className="rounded-2xl p-4 text-xs leading-relaxed"
                style={{
                  background: "var(--bg-inset)",
                  color: "var(--text-secondary)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                บัญชีของคุณ ({authUser?.email || profile?.display_name || "บัญชีส่วนตัว"}) ทำงานอยู่ในพื้นที่ StudyOS ส่วนตัวที่แยกฐานข้อมูลออกจากเจ้าของระบบ 100% — การซิงก์ Google Calendar, Google Drive Watch และ Cron ระดับเซิร์ฟเวอร์สงวนไว้สำหรับเจ้าของระบบเท่านั้น แต่คุณสามารถอัปโหลดไฟล์งานเข้า Proposals ด้านซ้ายได้ตามปกติ
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* SECTION 5: Notifications, Mobile Push & Appearance */}
      {section === "notifications" ? (
        <div className="max-w-3xl space-y-5">
          <section className="mac-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold">
                    แจ้งเตือนบนมือถือ (Push Notification)
                  </h2>
                  <Chip variant="caption" color={push.subscribed ? "lime" : "gray"}>
                    {push.subscribed ? "เปิดอยู่" : "ยังไม่เปิด"}
                  </Chip>
                </div>
                <p
                  className="mt-1 text-xs leading-relaxed"
                  style={{ color: "var(--text-secondary)" }}
                >
                  รับแจ้งเตือนจาก Agents, สรุปเช้า 07:30 และเตือนก่อนส่ง 24 ชม. / 3 ชม.
                  ขึ้นหน้าจอล็อกโดยตรง
                  {push.deviceCount > 0
                    ? ` · เชื่อมต่อแล้ว ${push.deviceCount} เครื่อง`
                    : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {push.subscribed ? (
                  <>
                    <Button
                      variant="primary"
                      size="small"
                      leadingIcon={RiSendPlane2Line}
                      disabled={push.busy}
                      onClick={() => void push.sendTest()}
                    >
                      ทดสอบเด้งเข้ามือถือ
                    </Button>
                    <Button
                      variant="secondary"
                      size="small"
                      disabled={push.busy}
                      onClick={() => void push.disable()}
                    >
                      ปิดบนเครื่องนี้
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="primary"
                    size="small"
                    leadingIcon={RiNotification3Line}
                    disabled={push.busy}
                    onClick={() => void push.enable()}
                  >
                    {push.busy ? "กำลังตั้งค่า…" : "เปิดแจ้งเตือนมือถือ"}
                  </Button>
                )}
              </div>
            </div>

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
              <Button
                type="submit"
                variant="secondary"
                size="small"
                leadingIcon={RiSendPlane2Line}
                disabled={opsBusy || !alertText.trim()}
              >
                ส่ง
              </Button>
            </form>
          </section>

          <section className="mac-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold">รูปแบบหน้าจอและธีม</h2>
                <p
                  className="mt-0.5 text-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  สลับระหว่างโหมดมืดและโหมดสว่าง (คีย์ลัด{" "}
                  <span className="font-mono">⌘D</span>)
                </p>
              </div>

              <div className="flex items-center gap-3">
                <ButtonGroup size="small" aria-label="สลับธีม">
                  <ButtonGroupItem
                    size="small"
                    leadingIcon={RiMoonLine}
                    selected={isDark}
                    onClick={() => {
                      if (!isDark) onToggleTheme();
                    }}
                  >
                    โหมดมืด
                  </ButtonGroupItem>
                  <ButtonGroupItem
                    size="small"
                    leadingIcon={RiSunLine}
                    selected={!isDark}
                    onClick={() => {
                      if (isDark) onToggleTheme();
                    }}
                  >
                    โหมดสว่าง
                  </ButtonGroupItem>
                </ButtonGroup>
                <Switch isSelected={isDark} onChange={onToggleTheme} aria-label="โหมดมืด" />
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
