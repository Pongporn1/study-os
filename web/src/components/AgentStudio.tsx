import {
  botAvatarPalette,
  botAvatarTypes,
  type BotAvatarFace,
  type BotAvatarGlasses,
  type BotAvatarHat,
  type BotAvatarShading,
  type BotAvatarState,
  type BotAvatarType,
} from "bot-avatars";
import {
  RiAddLine,
  RiDeleteBinLine,
  RiDownload2Line,
  RiPlayLine,
  RiRobot2Line,
  RiSaveLine,
  RiUploadCloud2Line,
} from "@remixicon/react";
import { useEffect, useMemo, useState } from "react";

import {
  AgentBotAvatar,
  DEFAULT_BOT_ROSTER,
  syncBotRosterFromAgents,
  type AgentBotProfile,
} from "@/components/AgentBotAvatar";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/buttons/button-group";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { ComboBox, ComboBoxItem } from "@/components/base/combobox/combobox";
import { FileUpload } from "@/components/base/file-upload/file-upload";
import {
  Modal,
  ModalBody,
  ModalHeader,
} from "@/components/base/modal/modal";
import { SearchField } from "@/components/base/search-field/search-field";
import { Switch } from "@/components/base/switch/switch";
import { studyApi } from "@/lib/api";
import type {
  AgentAlertSource,
  AgentScheduleMode,
  StudyAgent,
  WorkspaceMode,
} from "@/lib/types";

const SCOPE_OPTIONS: Array<{ id: WorkspaceMode; label: string }> = [
  { id: "personal", label: "ส่วนบุคคล" },
  { id: "team", label: "ทีม" },
  { id: "organization", label: "องค์กร" },
];

const SOURCE_OPTIONS: Array<{ id: AgentAlertSource; label: string }> = [
  { id: "mcp", label: "Gemini MCP" },
  { id: "drive", label: "Drive Sync" },
  { id: "cron", label: "Cron อัตโนมัติ" },
  { id: "proposal", label: "Proposal Gate" },
];

const MODEL_OPTIONS = [
  { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro · คิดวิเคราะห์ลึก" },
  { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash · เร็วและประหยัด" },
  { id: "claude-sonnet-4", name: "Claude Sonnet · โค้ดและเอกสาร" },
  { id: "gpt-4.1", name: "GPT-4.1 · วางแผนทีม/องค์กร" },
  { id: "deterministic-cron", name: "Deterministic Cron Engine" },
  { id: "custom-mcp", name: "Custom External MCP Agent" },
];

const SCHEDULE_OPTIONS: Array<{ id: AgentScheduleMode; label: string }> = [
  { id: "manual", label: "เรียกใช้เอง / ผ่าน MCP" },
  { id: "morning_digest", label: "สรุปเช้า 07:30 (+07)" },
  { id: "deadline_watch", label: "เฝ้าเดดไลน์ 24 ชม. / 3 ชม." },
  { id: "drive_watch", label: "เมื่อมีไฟล์ใหม่ใน Drive" },
];

const CAPABILITY_TOOLS = [
  { id: "calendar", label: "ปฏิทินและตารางเรียน" },
  { id: "tasks", label: "งาน การบ้าน และเดดไลน์" },
  { id: "courses", label: "รายวิชาและไฟล์เอกสาร" },
  { id: "drive", label: "Google Drive Sync" },
  { id: "notifications", label: "แจ้งเตือน Feed + มือถือ" },
  { id: "proposals", label: "อนุมัติ Proposal (HITL)" },
];

const SHAPE_LABELS: Record<BotAvatarType, string> = {
  star: "ดาว",
  clover: "โคลเวอร์",
  flower: "ดอกไม้",
  cat: "แมว",
  cloud: "เมฆ",
  droid: "ดรอยด์",
  mech: "หุ่นยนต์",
  alien: "เอเลี่ยน",
  ghost: "ผีน้อย",
  blob: "สไลม์",
  circle: "กลม",
  square: "เหลี่ยม",
  triangle: "สามเหลี่ยม",
  drop: "หยดน้ำ",
  hexagon: "หกเหลี่ยม",
  pill: "แคปซูล",
  pebble: "หินมน",
  puddle: "แอ่งน้ำ",
};

const SHADING_OPTIONS: Array<{ id: BotAvatarShading; label: string }> = [
  { id: "crisp", label: "คมชัด (เร็วสุด)" },
  { id: "smooth", label: "นุ่มนวล" },
  { id: "plastic", label: "มันวาว 3D" },
  { id: "fabric", label: "ตุ๊กตาขนฟู" },
  { id: "flat", label: "Flat" },
];

const HAT_OPTIONS: Array<{ id: BotAvatarHat; label: string }> = [
  { id: "none", label: "ไม่ใส่" },
  { id: "beret", label: "เบเร่ต์" },
  { id: "beanie", label: "บีนนี่" },
  { id: "crown", label: "มงกุฎ" },
  { id: "party", label: "ปาร์ตี้" },
];

const GLASSES_OPTIONS: Array<{ id: BotAvatarGlasses; label: string }> = [
  { id: "none", label: "ไม่ใส่" },
  { id: "round", label: "กลม" },
  { id: "square", label: "เหลี่ยม" },
  { id: "shades", label: "กันแดด" },
];

const COLOR_SWATCHES = [
  "#5b8cff",
  "#22c55e",
  "#fbbf24",
  "#fb7185",
  "#a855f7",
  "#14b8a6",
  "#f97316",
  "#38bdf8",
  "#ec4899",
];

interface DraftAgent {
  id?: string;
  name: string;
  short_name: string;
  source_key: AgentAlertSource;
  scope: WorkspaceMode;
  role_description: string;
  system_prompt: string;
  model: string;
  tools: string[];
  schedule_mode: AgentScheduleMode;
  enabled: boolean;
  is_builtin: boolean;
  avatar: {
    type: BotAvatarType;
    color: string;
    face: BotAvatarFace;
    shading: BotAvatarShading;
    hat: BotAvatarHat;
    glasses: BotAvatarGlasses;
    headphones: boolean;
    bowTie: boolean;
    accessoryColor: string;
  };
}

function agentToDraft(agent: StudyAgent): DraftAgent {
  const def = DEFAULT_BOT_ROSTER[agent.source_key] ?? DEFAULT_BOT_ROSTER.mcp;
  const cfg = (agent.avatar_config ?? {}) as Partial<AgentBotProfile>;
  return {
    id: agent.id,
    name: agent.name,
    short_name: agent.short_name,
    source_key: agent.source_key,
    scope: agent.scope,
    role_description: agent.role_description,
    system_prompt: agent.system_prompt,
    model: agent.model || "gemini-2.5-pro",
    tools: Array.isArray(agent.tools) ? agent.tools : [],
    schedule_mode: agent.schedule_mode ?? "manual",
    enabled: agent.enabled,
    is_builtin: agent.is_builtin,
    avatar: {
      type: (cfg.type as BotAvatarType) ?? def.type,
      color: typeof cfg.color === "string" ? cfg.color : def.color,
      face: (cfg.face as BotAvatarFace) ?? def.face,
      shading: (cfg.shading as BotAvatarShading) ?? "crisp",
      hat: (cfg.hat as BotAvatarHat) ?? def.hat,
      glasses: (cfg.glasses as BotAvatarGlasses) ?? def.glasses,
      headphones: Boolean(cfg.headphones ?? def.headphones),
      bowTie: Boolean(cfg.bowTie ?? def.bowTie),
      accessoryColor:
        typeof cfg.accessoryColor === "string"
          ? cfg.accessoryColor
          : def.accessoryColor,
    },
  };
}

function newBlankDraft(defaultScope: WorkspaceMode = "personal"): DraftAgent {
  return {
    name: "New Team Agent",
    short_name: "Team Bot",
    source_key: "mcp",
    scope: defaultScope,
    role_description: "ช่วยสรุปงาน ประสานงานทีม และเตือนกำหนดส่งสำคัญ",
    system_prompt:
      "You are a focused StudyOS & Workspace AI agent. Summarize deadlines, cite source files, and alert teammates clearly.",
    model: "gemini-2.5-pro",
    tools: ["calendar", "tasks", "notifications"],
    schedule_mode: "manual",
    enabled: true,
    is_builtin: false,
    avatar: {
      type: "mech",
      color: "#a855f7",
      face: "mouth",
      shading: "crisp",
      hat: "none",
      glasses: "none",
      headphones: false,
      bowTie: false,
      accessoryColor: "#1e293b",
    },
  };
}

function draftToProfile(draft: DraftAgent): AgentBotProfile {
  return {
    source: draft.source_key,
    type: draft.avatar.type,
    face: draft.avatar.face,
    color: draft.avatar.color,
    shading: draft.avatar.shading,
    hat: draft.avatar.hat,
    glasses: draft.avatar.glasses,
    headphones: draft.avatar.headphones,
    bowTie: draft.avatar.bowTie,
    accessoryColor: draft.avatar.accessoryColor,
    baseSeed: 0.25,
    shortName: draft.short_name || draft.name,
    senderName: draft.name,
    senderSub: draft.role_description || "StudyOS Agent",
  };
}

interface AgentStudioPanelProps {
  agents: StudyAgent[];
  initialSource?: AgentAlertSource;
  defaultScope?: WorkspaceMode;
  onAgentsChanged: () => Promise<void>;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

export function AgentStudioPanel({
  agents,
  initialSource,
  defaultScope = "personal",
  onAgentsChanged,
  onToast,
}: AgentStudioPanelProps) {
  const [search, setSearch] = useState("");
  const [scopeFilter, setScopeFilter] = useState<"all" | WorkspaceMode>("all");
  const [selectedId, setSelectedId] = useState<string | "new">(() => {
    if (initialSource) {
      const match = agents.find((a) => a.source_key === initialSource);
      if (match) return match.id;
    }
    return agents[0]?.id ?? "new";
  });
  const [draft, setDraft] = useState<DraftAgent>(() => {
    const match = initialSource
      ? agents.find((a) => a.source_key === initialSource)
      : agents[0];
    return match ? agentToDraft(match) : newBlankDraft(defaultScope);
  });
  const [previewState, setPreviewState] = useState<BotAvatarState>("default");
  const [showImport, setShowImport] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [showAppearance, setShowAppearance] = useState(false);

  // Sync draft when initialSource changes or agents first hydrate
  useEffect(() => {
    if (selectedId === "new") return;
    const found =
      agents.find((a) => a.id === selectedId) ??
      (initialSource ? agents.find((a) => a.source_key === initialSource) : null) ??
      agents[0];
    if (found) {
      setSelectedId(found.id);
      setDraft(agentToDraft(found));
    }
  }, [agents, selectedId, initialSource]);

  const filteredAgents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agents.filter((a) => {
      if (scopeFilter !== "all" && a.scope !== scopeFilter) return false;
      if (!q) return true;
      return `${a.name} ${a.short_name} ${a.role_description} ${a.model}`
        .toLowerCase()
        .includes(q);
    });
  }, [agents, search, scopeFilter]);

  const handleSelectAgent = (agent: StudyAgent) => {
    setSelectedId(agent.id);
    setDraft(agentToDraft(agent));
  };

  const handleCreateNew = () => {
    setSelectedId("new");
    setDraft(newBlankDraft(defaultScope));
  };

  const toggleTool = (toolId: string, checked: boolean) => {
    setDraft((prev) => {
      const next = checked
        ? Array.from(new Set([...prev.tools, toolId]))
        : prev.tools.filter((t) => t !== toolId);
      return { ...prev, tools: next };
    });
  };

  const handleSave = async () => {
    if (!draft.name.trim() || saving) return;
    setSaving(true);
    try {
      const res = await studyApi.upsertAgent({
        ...(draft.id ? { id: draft.id } : {}),
        name: draft.name.trim(),
        short_name: draft.short_name.trim() || draft.name.trim().slice(0, 22),
        source_key: draft.source_key,
        scope: draft.scope,
        role_description: draft.role_description.trim(),
        system_prompt: draft.system_prompt.trim(),
        model: draft.model.trim() || "gemini-2.5-pro",
        tools: draft.tools,
        schedule_mode: draft.schedule_mode,
        avatar_config: draft.avatar,
        enabled: draft.enabled,
      });
      setSelectedId(res.agent.id);
      setDraft(agentToDraft(res.agent));
      const updatedList = agents.some((a) => a.id === res.agent.id)
        ? agents.map((a) => (a.id === res.agent.id ? res.agent : a))
        : [...agents, res.agent];
      syncBotRosterFromAgents(updatedList);
      await onAgentsChanged();
      onToast(
        res.action === "created"
          ? `สร้าง Agent "${res.agent.name}" แล้ว`
          : `บันทึก Agent "${res.agent.name}" แล้ว`,
        "success",
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "บันทึก Agent ไม่สำเร็จ",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRunNow = async () => {
    if (!draft.id || running) {
      onToast("กรุณากดบันทึก Agent ก่อนทดสอบรันครับ", "info");
      return;
    }
    setRunning(true);
    try {
      await studyApi.runAgent(draft.id);
      await onAgentsChanged();
      onToast(`ส่งรายงานทดสอบจาก "${draft.name}" เข้า Gemini Feed + มือถือแล้ว`, "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "รัน Agent ไม่สำเร็จ", "error");
    } finally {
      setRunning(false);
    }
  };

  const handleDelete = async () => {
    if (!draft.id || draft.is_builtin) return;
    if (!window.confirm(`ลบ Agent "${draft.name}" หรือไม่?`)) return;
    try {
      await studyApi.deleteAgent(draft.id);
      setSelectedId(agents[0]?.id ?? "new");
      await onAgentsChanged();
      onToast(`ลบ Agent "${draft.name}" แล้ว`, "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "ลบ Agent ไม่สำเร็จ", "error");
    }
  };

  const handleExportJson = () => {
    const payload = {
      name: draft.name,
      short_name: draft.short_name,
      source_key: draft.source_key,
      scope: draft.scope,
      role_description: draft.role_description,
      system_prompt: draft.system_prompt,
      model: draft.model,
      tools: draft.tools,
      schedule_mode: draft.schedule_mode,
      avatar_config: draft.avatar,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(draft.short_name || "agent").toLowerCase().replace(/[^a-z0-9ก-๙_-]+/gi, "-")}.agent.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast("ส่งออกไฟล์ Agent JSON สำหรับแชร์ให้ทีมแล้ว", "success");
  };

  const handleImportAgentFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (typeof parsed.name !== "string" || !parsed.name.trim()) {
        onToast("ไฟล์ JSON ไม่มีฟิลด์ name ของ Agent", "error");
        return;
      }
      const res = await studyApi.upsertAgent({
        name: parsed.name,
        short_name:
          typeof parsed.short_name === "string"
            ? parsed.short_name
            : parsed.name.slice(0, 22),
        source_key:
          parsed.source_key === "drive" ||
          parsed.source_key === "cron" ||
          parsed.source_key === "proposal"
            ? parsed.source_key
            : "mcp",
        scope:
          parsed.scope === "team" || parsed.scope === "organization"
            ? parsed.scope
            : "team",
        role_description:
          typeof parsed.role_description === "string"
            ? parsed.role_description
            : "",
        system_prompt:
          typeof parsed.system_prompt === "string" ? parsed.system_prompt : "",
        model:
          typeof parsed.model === "string" ? parsed.model : "gemini-2.5-pro",
        tools: Array.isArray(parsed.tools)
          ? parsed.tools.filter((x): x is string => typeof x === "string")
          : ["calendar", "tasks"],
        schedule_mode: "manual",
        avatar_config:
          parsed.avatar_config && typeof parsed.avatar_config === "object"
            ? (parsed.avatar_config as Record<string, unknown>)
            : undefined,
        enabled: true,
      });
      setSelectedId(res.agent.id);
      setDraft(agentToDraft(res.agent));
      setShowImport(false);
      await onAgentsChanged();
      onToast(`นำเข้า Agent "${res.agent.name}" สำเร็จ`, "success");
    } catch {
      onToast("อ่านไฟล์ Agent JSON ไม่สำเร็จ", "error");
    }
  };

  const liveProfile = draftToProfile(draft);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left Sidebar Roster (Agent List + Search + Scope Filter + Create/Import) */}
      <div className="flex flex-col gap-3 lg:col-span-4">
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="small"
            leadingIcon={RiAddLine}
            onClick={handleCreateNew}
            className="flex-1"
          >
            สร้าง Agent ใหม่
          </Button>
          <Button
            variant="secondary"
            size="small"
            iconOnly
            leadingIcon={RiUploadCloud2Line}
            aria-label="นำเข้า Agent JSON"
            onClick={() => setShowImport((v) => !v)}
          />
        </div>

        {showImport ? (
          <div className="rounded-2xl p-2" style={{ background: "var(--bg-inset)" }}>
            <FileUpload
              allowedExtensions={["json"]}
              maxBytes={2 * 1024 * 1024}
              onUploadComplete={(file) => void handleImportAgentFile(file)}
            />
          </div>
        ) : null}

        <SearchField
          aria-label="ค้นหา Agent"
          placeholder="ค้นหา Agent หรือโมเดล..."
          size="small"
          value={search}
          onChange={setSearch}
        />

        <ButtonGroup size="small" aria-label="กรองขอบเขต Agent" className="w-full">
          {(
            [
              { id: "all", label: "ทั้งหมด" },
              { id: "personal", label: "ส่วนตัว" },
              { id: "team", label: "ทีม" },
              { id: "organization", label: "องค์กร" },
            ] as const
          ).map((s) => (
            <ButtonGroupItem
              key={s.id}
              size="small"
              selected={scopeFilter === s.id}
              onClick={() => setScopeFilter(s.id)}
              className="flex-1 text-xs"
            >
              {s.label}
            </ButtonGroupItem>
          ))}
        </ButtonGroup>

        <div className="max-h-[430px] space-y-1.5 overflow-y-auto pr-0.5">
          {filteredAgents.map((a) => {
            const active = selectedId === a.id;
            const profile = draftToProfile(agentToDraft(a));
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => handleSelectAgent(a)}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl p-2.5 text-left transition-colors"
                style={{
                  background: active ? "var(--lens-bg)" : "var(--bg-inset)",
                  border: `1px solid ${
                    active ? "var(--accent)" : "var(--border-outer)"
                  }`,
                }}
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-visible">
                  <AgentBotAvatar
                    source={a.source_key}
                    profileOverride={profile}
                    size={32}
                    interactive={false}
                    paused={!active}
                    state={a.enabled ? "default" : "sleeping"}
                    seedKey={a.id}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-xs font-semibold">
                      {a.name}
                    </span>
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{
                        background: a.enabled
                          ? "var(--success)"
                          : "var(--text-tertiary)",
                      }}
                    />
                  </div>
                  <div
                    className="mt-0.5 flex items-center gap-1.5 text-[10.5px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    <span className="truncate font-mono">{a.model}</span>
                    <span>·</span>
                    <span>
                      {a.scope === "organization"
                        ? "องค์กร"
                        : a.scope === "team"
                          ? "ทีม"
                          : "ส่วนตัว"}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
          {filteredAgents.length === 0 ? (
            <div
              className="rounded-xl p-4 text-center text-xs"
              style={{
                background: "var(--bg-inset)",
                color: "var(--text-tertiary)",
              }}
            >
              ไม่พบ Agent ในหมวดนี้
            </div>
          ) : null}
        </div>
      </div>

      {/* Right Agent Creator / Editor Workbench */}
      <div
        className="space-y-4 rounded-2xl p-4 lg:col-span-8"
        style={{
          background: "var(--bg-inset)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        {/* Top Agent Identity & Live Bot Stage */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-visible">
              <AgentBotAvatar
                source={draft.source_key}
                profileOverride={liveProfile}
                size={60}
                interactive={true}
                state={previewState}
                whirl={previewState === "working" ? 1 : 0}
                seedKey={`studio-${draft.id ?? "new"}`}
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold">
                  {draft.name || "Untitled Agent"}
                </h3>
                <Chip
                  variant="caption"
                  color={
                    draft.scope === "organization"
                      ? "purple"
                      : draft.scope === "team"
                        ? "blue"
                        : "gray"
                  }
                >
                  {draft.scope === "organization"
                    ? "องค์กร"
                    : draft.scope === "team"
                      ? "ทีม"
                      : "ส่วนบุคคล"}
                </Chip>
                {draft.is_builtin ? (
                  <Chip variant="caption" color="lime">
                    System
                  </Chip>
                ) : null}
              </div>
              <p
                className="mt-0.5 text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                {draft.role_description || "กำหนดบทบาท เครื่องมือ และ Prompt ด้านล่าง"}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <ButtonGroup size="small" aria-label="ท่าทางพรีวิว">
                  {(
                    [
                      { id: "default", label: "ปกติ" },
                      { id: "working", label: "กำลังทำงาน" },
                      { id: "sleeping", label: "หลับ" },
                    ] as const
                  ).map((st) => (
                    <ButtonGroupItem
                      key={st.id}
                      size="small"
                      selected={previewState === st.id}
                      onClick={() => setPreviewState(st.id)}
                      className="text-[11px]"
                    >
                      {st.label}
                    </ButtonGroupItem>
                  ))}
                </ButtonGroup>
                <Button
                  variant="secondary"
                  size="xs"
                  leadingIcon={RiRobot2Line}
                  onClick={() => setShowAppearance((v) => !v)}
                >
                  {showAppearance ? "ซ่อนแต่งหน้าตา" : "แต่งตัวละคร Bot"}
                </Button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Switch
              isSelected={draft.enabled}
              onChange={(checked) =>
                setDraft((prev) => ({ ...prev, enabled: checked }))
              }
            >
              {draft.enabled ? "เปิดใช้งาน" : "ปิดชั่วคราว"}
            </Switch>
          </div>
        </div>

        {/* Collapsible Bot Appearance Studio */}
        {showAppearance ? (
          <div
            className="space-y-3 rounded-xl p-3"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-outer)",
            }}
          >
            <div>
              <div
                className="mb-1.5 text-[11px] font-semibold"
                style={{ color: "var(--text-secondary)" }}
              >
                รูปร่างตัวละคร (18 แบบ)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {botAvatarTypes.map((t) => {
                  const active = draft.avatar.type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          avatar: {
                            ...prev.avatar,
                            type: t,
                            color: botAvatarPalette[t] ?? prev.avatar.color,
                          },
                        }))
                      }
                      className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium"
                      style={{
                        background: active ? "var(--accent-soft)" : "var(--bg-inset)",
                        color: active ? "var(--accent)" : "var(--text-secondary)",
                        border: `1px solid ${
                          active ? "var(--accent)" : "var(--border-outer)"
                        }`,
                      }}
                    >
                      {SHAPE_LABELS[t] ?? t}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div
                  className="mb-1.5 text-[11px] font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  สีตัวบอท
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          avatar: { ...prev.avatar, color: hex },
                        }))
                      }
                      className="h-6 w-6 cursor-pointer rounded-full border-2"
                      style={{
                        background: hex,
                        borderColor:
                          draft.avatar.color === hex ? "#fff" : "transparent",
                      }}
                      aria-label={`เลือกสี ${hex}`}
                    />
                  ))}
                  <input
                    type="color"
                    value={draft.avatar.color}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        avatar: { ...prev.avatar, color: e.target.value },
                      }))
                    }
                    className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
                  />
                </div>
              </div>

              <div>
                <div
                  className="mb-1.5 text-[11px] font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  พื้นผิว & ใบหน้า
                </div>
                <div className="flex flex-wrap gap-1">
                  {SHADING_OPTIONS.map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          avatar: { ...prev.avatar, shading: sh.id },
                        }))
                      }
                      className="cursor-pointer rounded-lg px-2 py-1 text-[10.5px] font-medium"
                      style={{
                        background:
                          draft.avatar.shading === sh.id
                            ? "var(--accent-soft)"
                            : "var(--bg-inset)",
                        color:
                          draft.avatar.shading === sh.id
                            ? "var(--accent)"
                            : "var(--text-secondary)",
                      }}
                    >
                      {sh.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        avatar: {
                          ...prev.avatar,
                          face: prev.avatar.face === "eyes" ? "mouth" : "eyes",
                        },
                      }))
                    }
                    className="cursor-pointer rounded-lg px-2 py-1 text-[10.5px] font-medium"
                    style={{
                      background: "var(--bg-inset)",
                      color: "var(--text-primary)",
                    }}
                  >
                    หน้า: {draft.avatar.face === "mouth" ? "ตา+ปาก" : "ตาอย่างเดียว"}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1">
                <span style={{ color: "var(--text-tertiary)" }}>หมวก:</span>
                {HAT_OPTIONS.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        avatar: { ...prev.avatar, hat: h.id },
                      }))
                    }
                    className="cursor-pointer rounded-md px-2 py-0.5 text-[10.5px]"
                    style={{
                      background:
                        draft.avatar.hat === h.id
                          ? "var(--accent-soft)"
                          : "var(--bg-inset)",
                      color:
                        draft.avatar.hat === h.id
                          ? "var(--accent)"
                          : "var(--text-secondary)",
                    }}
                  >
                    {h.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <span style={{ color: "var(--text-tertiary)" }}>แว่น:</span>
                {GLASSES_OPTIONS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        avatar: { ...prev.avatar, glasses: g.id },
                      }))
                    }
                    className="cursor-pointer rounded-md px-2 py-0.5 text-[10.5px]"
                    style={{
                      background:
                        draft.avatar.glasses === g.id
                          ? "var(--accent-soft)"
                          : "var(--bg-inset)",
                      color:
                        draft.avatar.glasses === g.id
                          ? "var(--accent)"
                          : "var(--text-secondary)",
                    }}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
              <Checkbox
                size="sm"
                isSelected={draft.avatar.headphones}
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    avatar: { ...prev.avatar, headphones: v },
                  }))
                }
              >
                หูฟัง
              </Checkbox>
              <Checkbox
                size="sm"
                isSelected={draft.avatar.bowTie}
                onChange={(v) =>
                  setDraft((prev) => ({
                    ...prev,
                    avatar: { ...prev.avatar, bowTie: v },
                  }))
                }
              >
                หูกระต่าย
              </Checkbox>
            </div>
          </div>
        ) : null}

        {/* Core Agent Configuration Form */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              className="mb-1 block text-xs font-semibold"
              style={{ color: "var(--text-secondary)" }}
            >
              ชื่อ Agent
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, name: e.target.value }))
              }
              placeholder="เช่น โบ (Gemini MCP) หรือ QA Sprint Bot"
              className="mac-input w-full px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label
              className="mb-1 block text-xs font-semibold"
              style={{ color: "var(--text-secondary)" }}
            >
              ชื่อย่อในการ์ดแจ้งเตือน
            </label>
            <input
              type="text"
              value={draft.short_name}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, short_name: e.target.value }))
              }
              placeholder="เช่น โบ · Gemini"
              className="mac-input w-full px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              className="mb-1 block text-xs font-semibold"
              style={{ color: "var(--text-secondary)" }}
            >
              ระดับการใช้งาน (Personal / Team / Org)
            </label>
            <ButtonGroup size="small" aria-label="ระดับการใช้งาน" className="w-full">
              {SCOPE_OPTIONS.map((sc) => (
                <ButtonGroupItem
                  key={sc.id}
                  size="small"
                  selected={draft.scope === sc.id}
                  onClick={() => setDraft((prev) => ({ ...prev, scope: sc.id }))}
                  className="flex-1 text-xs"
                >
                  {sc.label}
                </ButtonGroupItem>
              ))}
            </ButtonGroup>
          </div>

          <div>
            <ComboBox
              label="โมเดล AI"
              size="small"
              placeholder="เลือกหรือพิมพ์ชื่อโมเดล..."
              allowsCustomValue
              defaultItems={MODEL_OPTIONS}
              inputValue={draft.model}
              onInputChange={(val) =>
                setDraft((prev) => ({ ...prev, model: val }))
              }
              onSelectionChange={(key) => {
                if (typeof key === "string") {
                  setDraft((prev) => ({ ...prev, model: key }));
                }
              }}
            >
              {(item) => (
                <ComboBoxItem id={item.id} textValue={item.id}>
                  {item.name}
                </ComboBoxItem>
              )}
            </ComboBox>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              className="mb-1 block text-xs font-semibold"
              style={{ color: "var(--text-secondary)" }}
            >
              ช่องทางใน Gemini Feed
            </label>
            <select
              value={draft.source_key}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  source_key: e.target.value as AgentAlertSource,
                }))
              }
              className="mac-input w-full px-3 py-2 text-xs"
            >
              {SOURCE_OPTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              className="mb-1 block text-xs font-semibold"
              style={{ color: "var(--text-secondary)" }}
            >
              จังหวะการทำงาน (Trigger)
            </label>
            <select
              value={draft.schedule_mode}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  schedule_mode: e.target.value as AgentScheduleMode,
                }))
              }
              className="mac-input w-full px-3 py-2 text-xs"
            >
              {SCHEDULE_OPTIONS.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label
            className="mb-1 block text-xs font-semibold"
            style={{ color: "var(--text-secondary)" }}
          >
            บทบาทหน้าที่โดยย่อ
          </label>
          <input
            type="text"
            value={draft.role_description}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, role_description: e.target.value }))
            }
            placeholder="เช่น สรุปงานค้างและเตือนสอบให้ทั้งกลุ่ม"
            className="mac-input w-full px-3 py-2 text-xs"
          />
        </div>

        {/* Capabilities Checkboxes (BoardUI Checkbox) */}
        <div>
          <div
            className="mb-2 text-xs font-semibold"
            style={{ color: "var(--text-secondary)" }}
          >
            สิทธิ์และเครื่องมือที่อนุญาต (MCP Tools & Scopes)
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {CAPABILITY_TOOLS.map((tool) => (
              <Checkbox
                key={tool.id}
                size="sm"
                isSelected={draft.tools.includes(tool.id)}
                onChange={(checked) => toggleTool(tool.id, checked)}
              >
                {tool.label}
              </Checkbox>
            ))}
          </div>
        </div>

        {/* System Prompt */}
        <div>
          <label
            className="mb-1 block text-xs font-semibold"
            style={{ color: "var(--text-secondary)" }}
          >
            คำสั่งระบบ (System Prompt / Instructions)
          </label>
          <textarea
            rows={3}
            value={draft.system_prompt}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, system_prompt: e.target.value }))
            }
            placeholder="ระบุแนวทางการสรุปงาน โทนภาษา เงื่อนไขการแจ้งเตือนทีม..."
            className="mac-input w-full resize-none px-3 py-2 text-xs leading-relaxed"
          />
        </div>

        {/* Action Footer */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
          style={{ borderColor: "var(--border-outer)" }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="small"
              leadingIcon={RiSaveLine}
              disabled={saving || !draft.name.trim()}
              onClick={() => void handleSave()}
            >
              {saving ? "กำลังบันทึก…" : "บันทึก Agent"}
            </Button>
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiPlayLine}
              disabled={running || !draft.id}
              onClick={() => void handleRunNow()}
            >
              {running ? "กำลังส่ง…" : "ทดสอบรันเข้า Feed"}
            </Button>
            <Button
              variant="ghost"
              size="small"
              leadingIcon={RiDownload2Line}
              onClick={handleExportJson}
            >
              Export แชร์ทีม
            </Button>
          </div>

          {!draft.is_builtin && draft.id ? (
            <Button
              variant="danger"
              size="small"
              leadingIcon={RiDeleteBinLine}
              onClick={() => void handleDelete()}
            >
              ลบ Agent
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

interface AgentStudioModalProps {
  open: boolean;
  initialSource?: AgentAlertSource;
  agents: StudyAgent[];
  defaultScope?: WorkspaceMode;
  onClose: () => void;
  onAgentsChanged: () => Promise<void>;
  onToast: (msg: string, status?: "success" | "error" | "info") => void;
}

export function AgentStudioModal({
  open,
  initialSource,
  agents,
  defaultScope,
  onClose,
  onAgentsChanged,
  onToast,
}: AgentStudioModalProps) {
  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="xl"
    >
      <ModalHeader
        title="Agent Creator Studio"
        description="สร้าง ปรับแต่ง และแชร์ AI Agent สำหรับใช้งานส่วนตัว ทีม หรือองค์กร (ซิงก์จริงลง D1)"
      />
      <ModalBody>
        <AgentStudioPanel
          agents={agents}
          initialSource={initialSource}
          defaultScope={defaultScope}
          onAgentsChanged={onAgentsChanged}
          onToast={onToast}
        />
      </ModalBody>
    </Modal>
  );
}
