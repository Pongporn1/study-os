import {
  RiAddLine,
  RiArrowDownSLine,
  RiArrowUpSLine,
  RiDeleteBinLine,
  RiDownload2Line,
  RiGlobalLine,
  RiNotification3Line,
  RiPlayLine,
  RiRobot2Line,
  RiSaveLine,
  RiShuffleLine,
  RiSparkling2Line,
  RiStopCircleLine,
  RiUploadCloud2Line,
  RiVolumeUpLine,
} from "@remixicon/react";
import { useEffect, useMemo, useState } from "react";

import {
  agentToBotProfile,
  DEFAULT_BOT_ROSTER,
  speakWithAgentVoice,
  stopAgentSpeech,
  syncBotRosterFromAgents,
} from "@/components/AgentBotAvatar";
import {
  derivePaperPalette,
  PAPER_COLORS,
  PAPER_EXPRESSIONS,
  PAPER_SHAPES,
  PaperAvatar,
  type PaperAvatarState,
  type PaperExpression,
  type PaperShape,
} from "@/components/PaperAvatar";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/buttons/button-group";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { ComboBox, ComboBoxItem } from "@/components/base/combobox/combobox";
import { FileUpload } from "@/components/base/file-upload/file-upload";
import { Modal, ModalBody, ModalHeader } from "@/components/base/modal/modal";
import { SearchField } from "@/components/base/search-field/search-field";
import { Switch } from "@/components/base/switch/switch";
import { studyApi } from "@/lib/api";
import type {
  AgentAlertSource,
  AgentScheduleMode,
  StudyAgent,
  WorkspaceMode,
} from "@/lib/types";

const AI_MODELS = [
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro · วางแผนและวิเคราะห์เชิงลึก" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash · เร็ว ประหยัด เตือนไว" },
  { id: "claude-sonnet-4", label: "Claude Sonnet · สรุปเอกสารและโค้ด" },
  { id: "gpt-4.1-mini", label: "GPT-4.1 Mini · ตรวจเช็กตารางอัตโนมัติ" },
  { id: "studyos-cron", label: "StudyOS Deterministic Cron Engine" },
];

const AGENT_TOOLS = [
  { id: "get_agenda", label: "ดูตารางเรียน", desc: "อ่านคาบเรียนประจำวัน/สัปดาห์" },
  { id: "list_deadlines", label: "เช็กเดดไลน์", desc: "ตรวจสอบงานใกล้ครบกำหนด" },
  { id: "upsert_task", label: "สร้าง/แก้งาน", desc: "บันทึกงานและการบ้านลง D1" },
  { id: "send_notification", label: "ส่งแจ้งเตือน", desc: "โพสต์ลง Gemini Feed + มือถือ" },
  { id: "check_drive_updates", label: "สแกน Google Drive", desc: "ตรวจจับสไลด์และชีทใหม่" },
  { id: "propose_ingest", label: "สร้าง Proposal", desc: "เสนออัปเดตให้เจ้าของอนุมัติ" },
  { id: "sync_calendar", label: "ซิงก์ปฏิทิน", desc: "ส่งออก Google Calendar" },
  { id: "list_courses", label: "ดูรายวิชา", desc: "เข้าถึงรายวิชาและโปรเจกต์" },
];

const LANGUAGE_OPTIONS = [
  { id: "auto", label: "Auto-detect (อัตโนมัติ)" },
  { id: "th", label: "ไทย (Thai)" },
  { id: "en", label: "English" },
  { id: "ja", label: "日本語 (Japanese)" },
  { id: "zh", label: "中文 (Chinese)" },
  { id: "es", label: "Español" },
  { id: "fr", label: "Français" },
  { id: "de", label: "Deutsch" },
];

const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5] as const;

const SCHEDULE_LABELS: Record<AgentScheduleMode, string> = {
  manual: "กดสั่งเอง",
  morning_digest: "สรุปเช้า 07:30",
  deadline_watch: "เตือนเดดไลน์ทุก 3 ชม.",
  drive_watch: "เฝ้าไฟล์ Google Drive",
};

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
  // Cute Paper Avatar + Preferences stored in avatar_config
  shape: PaperShape;
  expression: PaperExpression;
  color: string;
  language: string;
  notifyEnabled: boolean;
  voiceName: string;
  playbackRate: number;
}

function agentToDraft(agent: StudyAgent): DraftAgent {
  const profile = agentToBotProfile(agent);
  return {
    id: agent.id,
    name: agent.name,
    short_name: agent.short_name,
    source_key: agent.source_key,
    scope: agent.scope,
    role_description: agent.role_description,
    system_prompt: agent.system_prompt,
    model: agent.model || "gemini-2.5-flash",
    tools: [...agent.tools],
    schedule_mode: agent.schedule_mode,
    enabled: agent.enabled,
    is_builtin: agent.is_builtin,
    shape: profile.shape,
    expression: profile.expression,
    color: profile.color,
    language: profile.language,
    notifyEnabled: profile.notifyEnabled,
    voiceName: profile.voiceName,
    playbackRate: profile.playbackRate,
  };
}

function newBlankDraft(defaultScope: WorkspaceMode = "personal"): DraftAgent {
  const randomShape =
    PAPER_SHAPES[Math.floor(Math.random() * PAPER_SHAPES.length)]?.id ?? "cloud";
  const randomColor =
    PAPER_COLORS[Math.floor(Math.random() * PAPER_COLORS.length)]?.hex ?? "#437EF7";
  return {
    name: "น้องผู้ช่วย StudyOS",
    short_name: "Helper",
    source_key: "mcp",
    scope: defaultScope,
    role_description:
      "ช่วยสรุปงานสำคัญ วางแผนอ่านหนังสือ และเตือนก่อนถึงกำหนดส่งอย่างเป็นมิตร",
    system_prompt:
      "สรุปงานสำคัญที่ใกล้ถึงกำหนดเป็นภาษาไทยสั้นกระชับ เรียงตามลำดับความเร่งด่วน พร้อมแนะนำขั้นตอนถัดไป",
    model: "gemini-2.5-flash",
    tools: ["get_agenda", "list_deadlines", "send_notification"],
    schedule_mode: "manual",
    enabled: true,
    is_builtin: false,
    shape: randomShape,
    expression: "happy",
    color: randomColor,
    language: "auto",
    notifyEnabled: true,
    voiceName: "system",
    playbackRate: 1,
  };
}

function useBrowserVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
    return window.speechSynthesis.getVoices();
  });

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    const update = () => setVoices(synth.getVoices());
    update();
    synth.addEventListener?.("voiceschanged", update);
    return () => {
      synth.removeEventListener?.("voiceschanged", update);
    };
  }, []);

  return voices;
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
    const initial =
      (initialSource
        ? agents.find((a) => a.source_key === initialSource)
        : agents[0]) ?? null;
    return initial ? agentToDraft(initial) : newBlankDraft(defaultScope);
  });
  const [previewState, setPreviewState] = useState<PaperAvatarState>("default");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const browserVoices = useBrowserVoices();

  // Stop any preview speech on unmount
  useEffect(() => () => stopAgentSpeech(), []);

  useEffect(() => {
    if (initialSource && agents.length > 0) {
      const match = agents.find((a) => a.source_key === initialSource);
      if (match) {
        setSelectedId(match.id);
        setDraft(agentToDraft(match));
      }
    }
  }, [initialSource, agents]);

  useEffect(() => {
    if (selectedId === "new") return;
    const found = agents.find((a) => a.id === selectedId);
    if (found) {
      setDraft(agentToDraft(found));
    } else if (agents.length > 0) {
      setSelectedId(agents[0].id);
      setDraft(agentToDraft(agents[0]));
    }
  }, [agents, selectedId]);

  const filteredAgents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agents.filter((a) => {
      if (scopeFilter !== "all" && a.scope !== scopeFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.short_name.toLowerCase().includes(q) ||
        a.role_description.toLowerCase().includes(q) ||
        a.model.toLowerCase().includes(q)
      );
    });
  }, [agents, search, scopeFilter]);

  const sortedVoices = useMemo(() => {
    const thai = browserVoices.filter((v) => v.lang.toLowerCase().startsWith("th"));
    const english = browserVoices.filter((v) => v.lang.toLowerCase().startsWith("en"));
    const others = browserVoices.filter(
      (v) =>
        !v.lang.toLowerCase().startsWith("th") &&
        !v.lang.toLowerCase().startsWith("en"),
    );
    return [...thai, ...english, ...others].slice(0, 24);
  }, [browserVoices]);

  const selectAgent = (agent: StudyAgent) => {
    stopAgentSpeech();
    setSpeaking(false);
    setSelectedId(agent.id);
    setDraft(agentToDraft(agent));
  };

  const handleCreateNew = () => {
    stopAgentSpeech();
    setSpeaking(false);
    setSelectedId("new");
    setDraft(newBlankDraft(defaultScope));
  };

  const handleShuffleAppearance = () => {
    const nextShape =
      PAPER_SHAPES[Math.floor(Math.random() * PAPER_SHAPES.length)]?.id ?? "star";
    const nextExpression =
      PAPER_EXPRESSIONS[Math.floor(Math.random() * PAPER_EXPRESSIONS.length)]?.id ??
      "happy";
    const nextColor =
      PAPER_COLORS[Math.floor(Math.random() * PAPER_COLORS.length)]?.hex ?? "#7DA6FF";
    setDraft((prev) => ({
      ...prev,
      shape: nextShape,
      expression: nextExpression,
      color: nextColor,
    }));
  };

  const toggleTool = (toolId: string, checked: boolean) => {
    setDraft((prev) => {
      const next = new Set(prev.tools);
      if (checked) next.add(toolId);
      else next.delete(toolId);
      return { ...prev, tools: Array.from(next) };
    });
  };

  const handlePreviewVoice = () => {
    if (speaking) {
      stopAgentSpeech();
      setSpeaking(false);
      return;
    }
    if (draft.voiceName === "off") {
      onToast("ปิดเสียงอ่านอยู่ — เลือกเสียงระบบก่อนลองฟังครับ", "info");
      return;
    }
    const sampleText =
      draft.language === "en"
        ? `Hi! I'm ${draft.name}. ${draft.role_description || "I'm ready to help you stay on top of your schedule."}`
        : `สวัสดีครับ ผมคือ ${draft.name} พร้อมช่วยดูแลตารางเรียนและเตือนงานสำคัญให้คุณแล้วครับ`;
    setSpeaking(true);
    const ok = speakWithAgentVoice(sampleText, {
      voiceName: draft.voiceName,
      language: draft.language,
      playbackRate: draft.playbackRate,
      onEnd: () => setSpeaking(false),
    });
    if (!ok) {
      setSpeaking(false);
      onToast("เบราว์เซอร์นี้ไม่รองรับเสียงอ่าน Web Speech", "info");
    }
  };

  const handleSave = async () => {
    if (!draft.name.trim()) {
      onToast("กรุณากรอกชื่อ Agent ก่อนบันทึก", "error");
      return;
    }
    setSaving(true);
    try {
      const res = await studyApi.upsertAgent({
        id: draft.id,
        name: draft.name.trim(),
        short_name: draft.short_name.trim() || draft.name.trim().slice(0, 14),
        source_key: draft.source_key,
        scope: draft.scope,
        role_description: draft.role_description.trim(),
        system_prompt: draft.system_prompt.trim(),
        model: draft.model || "gemini-2.5-flash",
        tools: draft.tools,
        schedule_mode: draft.schedule_mode,
        enabled: draft.enabled,
        avatar_config: {
          shape: draft.shape,
          expression: draft.expression,
          color: draft.color,
          language: draft.language,
          notifyEnabled: draft.notifyEnabled,
          voiceName: draft.voiceName,
          playbackRate: draft.playbackRate,
        },
      });
      syncBotRosterFromAgents([res.agent]);
      setSelectedId(res.agent.id);
      setDraft(agentToDraft(res.agent));
      await onAgentsChanged();
      onToast(`บันทึกน้อง ${res.agent.name} เรียบร้อยแล้ว`, "success");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "บันทึก Agent ไม่สำเร็จ",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!draft.id || draft.is_builtin) return;
    setSaving(true);
    try {
      await studyApi.deleteAgent(draft.id);
      await onAgentsChanged();
      setSelectedId(agents[0]?.id ?? "new");
      onToast(`ลบ ${draft.name} แล้ว`, "info");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "ลบ Agent ไม่สำเร็จ",
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRunNow = async () => {
    if (!draft.id) {
      onToast("บันทึก Agent ก่อนทดสอบรันเข้าฟีด", "info");
      return;
    }
    setRunning(true);
    setPreviewState("working");
    try {
      await studyApi.runAgent(draft.id, {
        title: `${draft.name} · รายงานสถานะด่วน`,
        message:
          draft.role_description ||
          `${draft.name} ทำงานตามคำสั่งพร้อมตรวจสอบตารางเรียนและงานที่เปิดอยู่เรียบร้อย`,
      });
      await onAgentsChanged();
      onToast(`ส่งข้อความจาก ${draft.name} เข้า Gemini Feed แล้ว`, "success");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "ทดสอบรัน Agent ไม่สำเร็จ",
        "error",
      );
    } finally {
      setRunning(false);
      window.setTimeout(() => setPreviewState("default"), 1400);
    }
  };

  const handleExportJson = () => {
    const payload = {
      schema: "studyos-paper-agent/v2",
      name: draft.name,
      short_name: draft.short_name,
      source_key: draft.source_key,
      scope: draft.scope,
      role_description: draft.role_description,
      system_prompt: draft.system_prompt,
      model: draft.model,
      tools: draft.tools,
      schedule_mode: draft.schedule_mode,
      avatar_config: {
        shape: draft.shape,
        expression: draft.expression,
        color: draft.color,
        language: draft.language,
        notifyEnabled: draft.notifyEnabled,
        voiceName: draft.voiceName,
        playbackRate: draft.playbackRate,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `studyos-agent-${(draft.short_name || "agent").toLowerCase().replace(/[^a-z0-9ก-๙_-]+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast("ดาวน์โหลดไฟล์แชร์ Agent (.json) แล้ว", "success");
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const name = typeof parsed.name === "string" ? parsed.name.trim() : "";
      if (!name) {
        onToast("ไฟล์ JSON ไม่มีฟิลด์ name ของ Agent", "error");
        return;
      }
      const cfg = (parsed.avatar_config ?? {}) as Record<string, unknown>;
      const def = DEFAULT_BOT_ROSTER.mcp;
      setSelectedId("new");
      setDraft({
        name,
        short_name:
          typeof parsed.short_name === "string" ? parsed.short_name : name.slice(0, 14),
        source_key:
          parsed.source_key === "drive" ||
          parsed.source_key === "cron" ||
          parsed.source_key === "proposal"
            ? parsed.source_key
            : "mcp",
        scope:
          parsed.scope === "team" || parsed.scope === "organization"
            ? parsed.scope
            : defaultScope,
        role_description:
          typeof parsed.role_description === "string" ? parsed.role_description : "",
        system_prompt:
          typeof parsed.system_prompt === "string" ? parsed.system_prompt : "",
        model: typeof parsed.model === "string" ? parsed.model : "gemini-2.5-flash",
        tools: Array.isArray(parsed.tools)
          ? parsed.tools.filter((x): x is string => typeof x === "string")
          : ["get_agenda", "list_deadlines"],
        schedule_mode:
          parsed.schedule_mode === "morning_digest" ||
          parsed.schedule_mode === "deadline_watch" ||
          parsed.schedule_mode === "drive_watch"
            ? parsed.schedule_mode
            : "manual",
        enabled: true,
        is_builtin: false,
        shape: (typeof cfg.shape === "string"
          ? cfg.shape
          : def.shape) as PaperShape,
        expression: (typeof cfg.expression === "string"
          ? cfg.expression
          : def.expression) as PaperExpression,
        color: typeof cfg.color === "string" ? cfg.color : def.color,
        language: typeof cfg.language === "string" ? cfg.language : "auto",
        notifyEnabled:
          typeof cfg.notifyEnabled === "boolean" ? cfg.notifyEnabled : true,
        voiceName: typeof cfg.voiceName === "string" ? cfg.voiceName : "system",
        playbackRate:
          typeof cfg.playbackRate === "number" ? cfg.playbackRate : 1,
      });
      setShowImport(false);
      onToast(`นำเข้า ${name} แล้ว กดบันทึกเพื่อเพิ่มเข้าพื้นที่ทำงาน`, "info");
    } catch {
      onToast("อ่านไฟล์ Agent JSON ไม่สำเร็จ", "error");
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* LEFT RAIL: Compact Agent Roster */}
      <div className="flex flex-col gap-3 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <RiRobot2Line className="h-4 w-4 text-text-brand" />
            <span>ทีมน้อง Agent ({agents.length})</span>
          </div>
          <Button
            variant="primary"
            size="xs"
            leadingIcon={RiAddLine}
            onClick={handleCreateNew}
          >
            สร้างใหม่
          </Button>
        </div>

        <SearchField
          aria-label="ค้นหา Agent"
          placeholder="ค้นหาชื่อ หรือบทบาท…"
          value={search}
          onChange={setSearch}
          size="small"
        />

        <ButtonGroup size="small" aria-label="กรองตามระดับการใช้งาน">
          {(
            [
              { id: "all", label: "ทั้งหมด" },
              { id: "personal", label: "ส่วนตัว" },
              { id: "team", label: "ทีม" },
              { id: "organization", label: "องค์กร" },
            ] as const
          ).map((item) => (
            <ButtonGroupItem
              key={item.id}
              selected={scopeFilter === item.id}
              onClick={() => setScopeFilter(item.id)}
            >
              {item.label}
            </ButtonGroupItem>
          ))}
        </ButtonGroup>

        <div className="max-h-[470px] space-y-1.5 overflow-y-auto pr-0.5">
          {filteredAgents.map((agent) => {
            const active = selectedId === agent.id;
            const p = agentToBotProfile(agent);
            return (
              <button
                key={agent.id}
                type="button"
                onClick={() => selectAgent(agent)}
                className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition-[background-color,border-color,color]"
                style={{
                  background: active
                    ? "var(--bg-card-hover)"
                    : "var(--bg-inset)",
                  border: active
                    ? "1.5px solid var(--accent)"
                    : "1px solid var(--border-outer)",
                }}
              >
                <div className="relative shrink-0">
                  <PaperAvatar
                    shape={p.shape}
                    expression={p.expression}
                    color={p.color}
                    size={38}
                    paused={!active}
                    seed={p.baseSeed}
                    label={agent.name}
                  />
                  <span
                    className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2"
                    style={{
                      borderColor: "var(--bg-card)",
                      background: agent.enabled
                        ? "var(--success)"
                        : "var(--text-tertiary)",
                    }}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-semibold">
                      {agent.name}
                    </span>
                    <span
                      className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{
                        background: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      {agent.short_name}
                    </span>
                  </div>
                  <div
                    className="mt-0.5 truncate text-[11px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    {agent.role_description || SCHEDULE_LABELS[agent.schedule_mode]}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* RIGHT SIDEBAR BLOCK: Cute Paper Agent Creator */}
      <div
        className="flex flex-col gap-4 rounded-3xl p-4 lg:col-span-7"
        style={{
          background: "var(--bg-inset)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        {/* 1. Hero Animated Paper Avatar Stage */}
        <div
          className="relative overflow-hidden rounded-2xl p-4"
          style={{
            background: `radial-gradient(circle at 50% 24%, ${draft.color}33 0%, transparent 72%), var(--bg-card)`,
            border: "1px solid var(--border-outer)",
          }}
        >
          {/* Stage Top Bar */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-bold">
                {draft.name || "น้อง Agent ใหม่"}
              </span>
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
                {draft.short_name ||
                  (draft.scope === "organization"
                    ? "องค์กร"
                    : draft.scope === "team"
                      ? "ทีม"
                      : "ส่วนตัว")}
              </Chip>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setPreviewState((s) =>
                    s === "default"
                      ? "working"
                      : s === "working"
                        ? "sleeping"
                        : "default",
                  )
                }
                className="mac-btn-glass flex items-center gap-1 px-2 py-1 text-[11px] font-medium"
                title="เปลี่ยนท่าทางพรีวิว"
              >
                <RiSparkling2Line className="h-3.5 w-3.5" />
                <span>
                  {previewState === "default"
                    ? "ปกติ"
                    : previewState === "working"
                      ? "ตื่นเต้น"
                      : "งีบหลับ"}
                </span>
              </button>
              <button
                type="button"
                onClick={handleShuffleAppearance}
                className="mac-btn-glass flex items-center gap-1 px-2 py-1 text-[11px] font-medium"
                title="สุ่มทรง สีหน้า และสีกระดาษ"
              >
                <RiShuffleLine className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">สุ่มน้อง</span>
              </button>
            </div>
          </div>

          {/* BoardUI Circular 16-Emotion Wheel + Big 162px Interactive Folded-Paper Avatar */}
          {(() => {
            const palette = derivePaperPalette(draft.color);
            const activeShapeIdx = Math.max(
              0,
              PAPER_SHAPES.findIndex((s) => s.id === draft.shape),
            );
            const shapeCount = PAPER_SHAPES.length;
            const arcOffsets = [-2, -1, 0, 1, 2];

            return (
              <div className="mt-3 flex flex-col items-center">
                <div
                  role="group"
                  aria-label="Agent emotion"
                  className="relative flex h-[268px] w-[268px] items-center justify-center"
                >
                  {/* 16 circular emotion buttons orbiting the hero avatar */}
                  {PAPER_EXPRESSIONS.map((exp, idx) => {
                    const angleDeg = (idx / PAPER_EXPRESSIONS.length) * 360;
                    const active = draft.expression === exp.id;
                    return (
                      <button
                        key={exp.id}
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({ ...p, expression: exp.id }))
                        }
                        title={`${exp.en} (${exp.label})`}
                        aria-label={exp.en}
                        aria-pressed={active}
                        className="absolute top-1/2 left-1/2 flex h-[34px] w-[34px] -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-2 transition-[transform,box-shadow,border-color] duration-150 hover:scale-110"
                        style={{
                          backgroundColor: palette.wheelBg,
                          borderColor: active
                            ? "var(--text-primary)"
                            : "rgba(255,255,255,0.65)",
                          boxShadow: active
                            ? "0 4px 12px rgba(0,0,0,0.22)"
                            : "0 1px 4px rgba(0,0,0,0.08)",
                          transform: `rotate(${angleDeg}deg) translateY(-116px) rotate(${-angleDeg}deg)${active ? " scale(1.16)" : ""}`,
                        }}
                      >
                        <PaperAvatar
                          expression={exp.id}
                          color={draft.color}
                          size={28}
                          faceOnly
                          paused
                          label={exp.en}
                        />
                      </button>
                    );
                  })}

                  {/* Centered 162×162 Live Canvas Avatar */}
                  <div title="ขยับเมาส์หรือคลิกที่น้องเพื่อทดสอบแอนิเมชัน">
                    <PaperAvatar
                      shape={draft.shape}
                      expression={draft.expression}
                      color={draft.color}
                      size={162}
                      state={speaking ? "working" : previewState}
                      interactive={true}
                      seed={0.22}
                      label={draft.name}
                    />
                  </div>
                </div>

                {/* Curved 9-Shape Silhouette Arc Carousel (matches BoardUI Agent Creator) */}
                <div
                  role="listbox"
                  aria-label="Avatar shape"
                  className="relative mt-1 flex h-[76px] w-full max-w-[330px] items-center justify-center overflow-hidden"
                >
                  {arcOffsets.map((offset) => {
                    const idx =
                      (activeShapeIdx + offset + shapeCount) % shapeCount;
                    const s = PAPER_SHAPES[idx]!;
                    const active = offset === 0;
                    const tx = offset * 62;
                    const ty = Math.abs(offset) === 2 ? -10 : Math.abs(offset) === 1 ? -2 : 4;
                    const scale = active ? 1.04 : Math.abs(offset) === 1 ? 0.92 : 0.84;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => setDraft((p) => ({ ...p, shape: s.id }))}
                        title={`${s.en} (${s.label})`}
                        aria-label={`${s.en} shape`}
                        className="absolute flex h-14 w-14 cursor-pointer items-center justify-center rounded-2xl transition-[transform,background-color,box-shadow,opacity] duration-200 hover:opacity-100"
                        style={{
                          transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
                          opacity: active ? 1 : Math.abs(offset) === 1 ? 0.88 : 0.68,
                          background: active
                            ? "var(--bg-inset)"
                            : "transparent",
                          border: active
                            ? "1.5px solid var(--border-strong)"
                            : "1.5px solid transparent",
                          boxShadow: active
                            ? "0 4px 12px rgba(0,0,0,0.08)"
                            : "none",
                        }}
                      >
                        <PaperAvatar
                          shape={s.id}
                          color={draft.color}
                          size={48}
                          silhouetteOnly
                          paused
                          label={`${s.en} silhouette`}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* All 9 Shapes Quick Dots + 10 BoardUI Glossy Color Swatches */}
                <div
                  role="group"
                  aria-label="Avatar color"
                  className="mt-3 flex flex-wrap items-center justify-center gap-2 border-t pt-3"
                  style={{ borderColor: "var(--border-outer)" }}
                >
                  {PAPER_COLORS.map((swatch) => {
                    const active =
                      draft.color.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({ ...p, color: swatch.hex }))
                        }
                        title={swatch.name}
                        aria-label={swatch.name}
                        className="relative h-[26px] w-[26px] cursor-pointer overflow-hidden rounded-full transition-transform duration-150 ease-out hover:scale-110"
                        style={{
                          background: `radial-gradient(closest-side circle at 50% 50%, ${swatch.hex} 0%, ${swatch.edge} 100%)`,
                          boxShadow: active
                            ? "0 0 0 2px var(--bg-card), 0 0 0 4px var(--text-primary)"
                            : "inset 0 1px 2px rgba(255,255,255,0.45), 0 1px 3px rgba(0,0,0,0.18)",
                          transform: active ? "scale(1.12)" : undefined,
                        }}
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-1 top-0.5 h-2.5 rounded-full bg-gradient-to-b from-[#ffffff88] to-[#ffffff00] blur-[0.5px]"
                        />
                      </button>
                    );
                  })}
                  <label
                    className="relative flex h-[26px] w-[26px] cursor-pointer items-center justify-center overflow-hidden rounded-full transition-transform duration-150 ease-out hover:scale-110"
                    style={{
                      background:
                        "conic-gradient(from 0deg, #ff5f6d, #ffc371, #f9f871, #38ef7d, #00c9ff, #8e54e9, #ff5f6d)",
                      boxShadow: "0 1px 3px rgba(0,0,0,0.22)",
                    }}
                    title="เลือกสีเอง (Custom color)"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1 top-0.5 h-2.5 rounded-full bg-gradient-to-b from-[#ffffff99] to-[#ffffff00] blur-[0.5px]"
                    />
                    <input
                      type="color"
                      value={draft.color}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, color: e.target.value }))
                      }
                      aria-label="Custom avatar color"
                      className="h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </div>
            );
          })()}
        </div>

        {/* 2. Profile Fields (Name / Label / Description) */}
        <div
          className="space-y-3 rounded-2xl p-3.5"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-outer)",
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                className="mb-1 block text-[11px] font-semibold"
                style={{ color: "var(--text-secondary)" }}
              >
                ชื่อ (Name)
              </label>
              <input
                value={draft.name}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, name: e.target.value }))
                }
                placeholder="เช่น โบ · Gemini หรือ ผู้ช่วยวางแผนสอบ"
                className="glass-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label
                className="mb-1 block text-[11px] font-semibold"
                style={{ color: "var(--text-secondary)" }}
              >
                ป้าย (Label)
              </label>
              <input
                value={draft.short_name}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, short_name: e.target.value }))
                }
                placeholder="MCP / Team"
                className="glass-input w-full px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label
              className="mb-1 block text-[11px] font-semibold"
              style={{ color: "var(--text-secondary)" }}
            >
              คำอธิบาย (Description)
            </label>
            <textarea
              rows={2}
              value={draft.role_description}
              onChange={(e) =>
                setDraft((p) => ({ ...p, role_description: e.target.value }))
              }
              placeholder="อธิบายว่าน้อง Agent ตัวนี้ช่วยงานอะไรบ้าง…"
              className="glass-input w-full resize-none px-3 py-2 text-xs leading-relaxed"
            />
          </div>
        </div>

        {/* 3. Language, Notifications & Voice Preferences */}
        <div
          className="space-y-3 rounded-2xl p-3.5"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-outer)",
          }}
        >
          {/* Language */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <RiGlobalLine className="h-4 w-4 text-text-secondary" />
              <span>ภาษา (Language)</span>
            </div>
            <select
              value={draft.language}
              onChange={(e) =>
                setDraft((p) => ({ ...p, language: e.target.value }))
              }
              className="glass-input min-w-[180px] px-2.5 py-1.5 text-xs"
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          {/* Notifications */}
          <div
            className="flex items-center justify-between gap-3 border-t pt-3"
            style={{ borderColor: "var(--border-outer)" }}
          >
            <div className="flex items-start gap-2">
              <RiNotification3Line className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary" />
              <div>
                <div className="text-xs font-semibold">การแจ้งเตือน</div>
                <div
                  className="text-[11px]"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  แสดงแจ้งเตือนเมื่อ Agent ส่งข้อความเข้าฟีด
                </div>
              </div>
            </div>
            <Switch
              isSelected={draft.notifyEnabled}
              onChange={(checked) =>
                setDraft((p) => ({ ...p, notifyEnabled: checked }))
              }
              aria-label="เปิดการแจ้งเตือนของ Agent"
            />
          </div>

          {/* Voice + Preview */}
          <div
            className="space-y-2.5 border-t pt-3"
            style={{ borderColor: "var(--border-outer)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <RiVolumeUpLine className="h-4 w-4 text-text-secondary" />
                <span>เสียงอ่าน (Voice)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={draft.voiceName}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, voiceName: e.target.value }))
                  }
                  className="glass-input max-w-[205px] px-2.5 py-1.5 text-xs"
                >
                  <option value="off">ปิดเสียง (Off)</option>
                  <option value="system">เสียงระบบอัตโนมัติ (System)</option>
                  {sortedVoices.map((v) => (
                    <option key={`${v.name}-${v.lang}`} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
                <Button
                  variant="secondary"
                  size="xs"
                  leadingIcon={speaking ? RiStopCircleLine : RiPlayLine}
                  onClick={handlePreviewVoice}
                  aria-label="ลองฟังเสียง"
                >
                  {speaking ? "หยุด" : "ลองฟัง"}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className="text-[11px] font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                ความเร็วเสียง (Playback speed)
              </span>
              <ButtonGroup size="small" aria-label="ความเร็วเสียงอ่าน">
                {PLAYBACK_SPEEDS.map((rate) => (
                  <ButtonGroupItem
                    key={rate}
                    selected={draft.playbackRate === rate}
                    onClick={() =>
                      setDraft((p) => ({ ...p, playbackRate: rate }))
                    }
                  >
                    {rate}×
                  </ButtonGroupItem>
                ))}
              </ButtonGroup>
            </div>
          </div>
        </div>

        {/* 4. Collapsible Advanced Team / Model / MCP Tools / JSON Share */}
        <div
          className="rounded-2xl"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-outer)",
          }}
        >
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold"
          >
            <span>
              ตั้งค่าขั้นสูง (ระดับทีม/องค์กร · โมเดล · Prompt · MCP Tools · แชร์ไฟล์)
            </span>
            {showAdvanced ? (
              <RiArrowUpSLine className="h-4 w-4 text-text-secondary" />
            ) : (
              <RiArrowDownSLine className="h-4 w-4 text-text-secondary" />
            )}
          </button>

          {showAdvanced ? (
            <div
              className="space-y-3 border-t p-3.5"
              style={{ borderColor: "var(--border-outer)" }}
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    className="mb-1 block text-[11px] font-semibold"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    ระดับการใช้งาน
                  </label>
                  <select
                    value={draft.scope}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        scope: e.target.value as WorkspaceMode,
                      }))
                    }
                    className="glass-input w-full px-2.5 py-1.5 text-xs"
                  >
                    <option value="personal">ส่วนตัว (Personal)</option>
                    <option value="team">ทีม / กลุ่มเรียน (Team)</option>
                    <option value="organization">องค์กร (Organization)</option>
                  </select>
                </div>
                <div>
                  <label
                    className="mb-1 block text-[11px] font-semibold"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    ช่องทางฟีด
                  </label>
                  <select
                    value={draft.source_key}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        source_key: e.target.value as AgentAlertSource,
                      }))
                    }
                    disabled={draft.is_builtin}
                    className="glass-input w-full px-2.5 py-1.5 text-xs"
                  >
                    <option value="mcp">Gemini MCP</option>
                    <option value="drive">Google Drive</option>
                    <option value="cron">StudyOS Cron</option>
                    <option value="proposal">Proposal Gate</option>
                  </select>
                </div>
                <div>
                  <label
                    className="mb-1 block text-[11px] font-semibold"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    รอบการทำงาน
                  </label>
                  <select
                    value={draft.schedule_mode}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        schedule_mode: e.target.value as AgentScheduleMode,
                      }))
                    }
                    className="glass-input w-full px-2.5 py-1.5 text-xs"
                  >
                    <option value="manual">กดสั่งเอง</option>
                    <option value="morning_digest">สรุปเช้า 07:30</option>
                    <option value="deadline_watch">เตือนเดดไลน์ทุก 3 ชม.</option>
                    <option value="drive_watch">เฝ้าไฟล์ Google Drive</option>
                  </select>
                </div>
              </div>

              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <ComboBox
                    label="AI Model"
                    size="small"
                    allowsCustomValue
                    inputValue={draft.model}
                    onInputChange={(val) =>
                      setDraft((p) => ({ ...p, model: val }))
                    }
                    onSelectionChange={(key) => {
                      if (key !== null) {
                        setDraft((p) => ({ ...p, model: String(key) }));
                      }
                    }}
                  >
                    {AI_MODELS.map((m) => (
                      <ComboBoxItem key={m.id} id={m.id} textValue={m.id}>
                        <span className="truncate text-xs">{m.label}</span>
                      </ComboBoxItem>
                    ))}
                  </ComboBox>
                </div>
                <Switch
                  isSelected={draft.enabled}
                  onChange={(checked) =>
                    setDraft((p) => ({ ...p, enabled: checked }))
                  }
                  className="pb-1.5"
                >
                  เปิดใช้งาน
                </Switch>
              </div>

              <div>
                <label
                  className="mb-1 block text-[11px] font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  System Prompt / คำสั่งประจำตัว
                </label>
                <textarea
                  rows={3}
                  value={draft.system_prompt}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, system_prompt: e.target.value }))
                  }
                  placeholder="กำหนดน้ำเสียง กฎการสรุป หรือสิ่งที่ต้องแจ้งเตือน…"
                  className="glass-input w-full resize-none px-3 py-2 text-xs leading-relaxed"
                />
              </div>

              <div>
                <div
                  className="mb-1.5 text-[11px] font-semibold"
                  style={{ color: "var(--text-secondary)" }}
                >
                  สิทธิ์เครื่องมือ MCP ({draft.tools.length})
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {AGENT_TOOLS.map((tool) => (
                    <div
                      key={tool.id}
                      className="rounded-xl px-2.5 py-2"
                      style={{
                        background: "var(--bg-inset)",
                        border: "1px solid var(--border-outer)",
                      }}
                    >
                      <Checkbox
                        size="sm"
                        isSelected={draft.tools.includes(tool.id)}
                        onChange={(checked) => toggleTool(tool.id, checked)}
                      >
                        <span className="flex flex-col">
                          <span className="text-xs font-semibold">
                            {tool.label}
                          </span>
                          <span
                            className="text-[10.5px]"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {tool.desc}
                          </span>
                        </span>
                      </Checkbox>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  variant="secondary"
                  size="xs"
                  leadingIcon={RiDownload2Line}
                  onClick={handleExportJson}
                >
                  Export แชร์ทีม (.json)
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  leadingIcon={RiUploadCloud2Line}
                  onClick={() => setShowImport((v) => !v)}
                >
                  นำเข้า Agent JSON
                </Button>
              </div>

              {showImport ? (
                <FileUpload
                  allowedExtensions={["json"]}
                  onUploadComplete={(file) => {
                    void handleImportFile(file);
                  }}
                />
              ) : null}
            </div>
          ) : null}
        </div>

        {/* 5. Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="small"
              loading={saving}
              leadingIcon={RiSaveLine}
              onClick={() => void handleSave()}
            >
              บันทึกน้อง Agent
            </Button>
            {draft.id ? (
              <Button
                variant="secondary"
                size="small"
                loading={running}
                leadingIcon={RiPlayLine}
                onClick={() => void handleRunNow()}
              >
                ทดสอบส่งเข้าฟีด
              </Button>
            ) : null}
          </div>

          {!draft.is_builtin && draft.id ? (
            <Button
              variant="danger"
              size="small"
              leadingIcon={RiDeleteBinLine}
              onClick={() => void handleDelete()}
            >
              ลบ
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
        if (!next) {
          stopAgentSpeech();
          onClose();
        }
      }}
      size="xl"
    >
      <ModalHeader
        title="Agent Creator"
        description="ปั้นตัวตนให้น้อง Agent — เลือกทรงกระดาษ 9 แบบ สีหน้า 6 อารมณ์ สี ภาษา และเสียงอ่านได้เอง"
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
