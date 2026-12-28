import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, RefreshIcon } from "@hugeicons/core-free-icons";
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
import { useEffect, useState } from "react";

import {
  AgentBotAvatar,
  useBotRoster,
} from "@/components/AgentBotAvatar";
import type { AgentAlertSource } from "@/lib/types";

const AGENT_TABS: Array<{ id: AgentAlertSource; label: string }> = [
  { id: "mcp", label: "Gemini MCP" },
  { id: "drive", label: "Drive Sync" },
  { id: "cron", label: "Cron" },
  { id: "proposal", label: "Proposal" },
];

const SHAPE_LABELS: Record<BotAvatarType, string> = {
  star: "ดาว",
  clover: "โคลเวอร์",
  flower: "ดอกไม้",
  cat: "แมว",
  cloud: "ก้อนเมฆ",
  droid: "ดรอยด์",
  mech: "หุ่นยนต์",
  alien: "เอเลี่ยน",
  ghost: "ผีน้อย",
  blob: "สไลม์",
  circle: "กลม",
  square: "สี่เหลี่ยม",
  triangle: "สามเหลี่ยม",
  drop: "หยดน้ำ",
  hexagon: "หกเหลี่ยม",
  pill: "แคปซูล",
  pebble: "ก้อนหิน",
  puddle: "แอ่งน้ำ",
};

const SHADING_OPTIONS: Array<{ id: BotAvatarShading; label: string }> = [
  { id: "crisp", label: "ขอบคม (ลื่นสุด)" },
  { id: "smooth", label: "นุ่มนวล" },
  { id: "plastic", label: "กระจกเงา" },
  { id: "fabric", label: "ขนฟู" },
  { id: "flat", label: "เรียบ" },
];

const HAT_OPTIONS: Array<{ id: BotAvatarHat; label: string }> = [
  { id: "none", label: "ไม่ใส่" },
  { id: "beret", label: "เบเรต์" },
  { id: "beanie", label: "ไหมพรม" },
  { id: "party", label: "ปาร์ตี้" },
  { id: "crown", label: "มงกุฎ" },
];

const GLASSES_OPTIONS: Array<{ id: BotAvatarGlasses; label: string }> = [
  { id: "none", label: "ไม่ใส่" },
  { id: "round", label: "กลม" },
  { id: "square", label: "เหลี่ยม" },
  { id: "shades", label: "กันแดด" },
];

const COLOR_SWATCHES = [
  "#5b8cff",
  "#38bdf8",
  "#a78bfa",
  "#f472b6",
  "#fb7185",
  "#fb923c",
  "#fbbf24",
  "#22c55e",
  "#14b8a6",
  "#e2e8f0",
];

interface BotCustomizerPanelProps {
  initialSource?: AgentAlertSource;
  onToast?: (msg: string) => void;
}

export function BotCustomizerPanel({
  initialSource = "mcp",
  onToast,
}: BotCustomizerPanelProps) {
  const { roster, updateBot, resetBot, resetAll } = useBotRoster();
  const [activeSource, setActiveSource] =
    useState<AgentAlertSource>(initialSource);
  const [previewState, setPreviewState] = useState<BotAvatarState>("default");

  useEffect(() => {
    setActiveSource(initialSource);
  }, [initialSource]);

  const current = roster[activeSource];

  return (
    <div className="space-y-4">
      {/* Agent Selector Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex flex-wrap gap-1 rounded-2xl p-1"
          style={{
            background: "var(--bg-inset)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          {AGENT_TABS.map((tab) => {
            const selected = activeSource === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSource(tab.id)}
                className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all"
                style={{
                  background: selected ? "var(--lens-bg)" : "transparent",
                  color: selected
                    ? "var(--text-primary)"
                    : "var(--text-tertiary)",
                  boxShadow: selected ? "var(--lens-shadow)" : "none",
                }}
              >
                <AgentBotAvatar
                  source={tab.id}
                  size={20}
                  interactive={false}
                  jumpEvery={0}
                  seedKey={`tab-${tab.id}`}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            resetBot(activeSource);
            onToast?.(`รีเซ็ตบอท ${current.shortName} เป็นค่าเริ่มต้นแล้ว`);
          }}
          className="mac-btn-glass flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium"
          style={{ color: "var(--text-secondary)" }}
        >
          <HugeiconsIcon icon={RefreshIcon} className="h-3 w-3" />
          <span>รีเซ็ตบอทนี้</span>
        </button>
      </div>

      {/* Live Interactive Preview Stage (borderless so the bot jumps freely) */}
      <div
        className="flex flex-col items-center justify-between gap-4 rounded-2xl px-4 py-5 sm:flex-row"
        style={{
          background: "var(--bg-inset)",
          border: "1px solid var(--border-outer)",
        }}
      >
        <div className="flex items-center gap-5">
          <div
            className="flex h-24 w-24 items-center justify-center overflow-visible"
            title="คลิกเพื่อให้บอทกระโดด!"
          >
            <AgentBotAvatar
              source={activeSource}
              profileOverride={current}
              size={84}
              state={previewState}
              interactive={true}
              whirl={previewState === "working" ? 1 : 0}
              seedKey={`preview-${activeSource}`}
            />
          </div>
          <div>
            <div className="text-sm font-bold">{current.senderName}</div>
            <div
              className="mt-0.5 text-xs"
              style={{ color: "var(--text-secondary)" }}
            >
              ชื่อสั้นบนการ์ด: <b>{current.shortName}</b>
            </div>
            <div className="mt-2.5 flex items-center gap-1">
              {(
                [
                  { id: "default", label: "ปกติ" },
                  { id: "working", label: "ทำงาน" },
                  { id: "sleeping", label: "หลับตา" },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setPreviewState(st.id)}
                  className={`feed-filter-pill ${previewState === st.id ? "active" : ""}`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            resetAll();
            onToast?.("รีเซ็ตบอททุกตัวเป็นค่าเริ่มต้นแล้ว");
          }}
          className="text-[11px] underline opacity-70 hover:opacity-100"
          style={{ color: "var(--text-tertiary)" }}
        >
          รีเซ็ตทั้งหมด
        </button>
      </div>

      {/* Names */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <label
            className="mb-1 block text-[11px] font-semibold"
            style={{ color: "var(--text-secondary)" }}
          >
            ชื่อสั้นบนการ์ดฟีด
          </label>
          <input
            type="text"
            value={current.shortName}
            onChange={(e) =>
              updateBot(activeSource, { shortName: e.target.value })
            }
            placeholder="เช่น โบ · Gemini"
            className="mac-input w-full px-3 py-1.5 text-xs"
          />
        </div>
        <div>
          <label
            className="mb-1 block text-[11px] font-semibold"
            style={{ color: "var(--text-secondary)" }}
          >
            ชื่อผู้ส่งในหน้าอ่านข้อความ
          </label>
          <input
            type="text"
            value={current.senderName}
            onChange={(e) =>
              updateBot(activeSource, { senderName: e.target.value })
            }
            placeholder="เช่น โบ (Gemini MCP)"
            className="mac-input w-full px-3 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* 18 Body Shapes */}
      <div>
        <div
          className="mb-1.5 text-[11px] font-semibold"
          style={{ color: "var(--text-secondary)" }}
        >
          รูปร่างตัวบอท (18 แบบ)
        </div>
        <div className="flex flex-wrap gap-1.5">
          {botAvatarTypes.map((shape) => {
            const active = current.type === shape;
            return (
              <button
                key={shape}
                type="button"
                onClick={() => updateBot(activeSource, { type: shape })}
                className="rounded-full px-2.5 py-1 text-[11px] font-medium transition-all"
                style={{
                  background: active ? "var(--accent-soft)" : "var(--bg-inset)",
                  color: active ? "var(--accent)" : "var(--text-secondary)",
                  border: active
                    ? "1px solid var(--accent)"
                    : "1px solid var(--border-outer)",
                }}
              >
                {SHAPE_LABELS[shape] ?? shape}
              </button>
            );
          })}
        </div>
      </div>

      {/* Color Swatches + Custom Color Picker */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span
            className="text-[11px] font-semibold"
            style={{ color: "var(--text-secondary)" }}
          >
            สีตัวบอท
          </span>
          <button
            type="button"
            onClick={() =>
              updateBot(activeSource, {
                color: botAvatarPalette[current.type] ?? "#5b8cff",
              })
            }
            className="text-[10.5px] font-medium hover:underline"
            style={{ color: "var(--accent)" }}
          >
            ใช้สีประจำทรงนี้
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {COLOR_SWATCHES.map((hex) => {
            const active = current.color.toLowerCase() === hex.toLowerCase();
            return (
              <button
                key={hex}
                type="button"
                onClick={() => updateBot(activeSource, { color: hex })}
                aria-label={`เลือกสี ${hex}`}
                className="h-6 w-6 rounded-full transition-transform hover:scale-110"
                style={{
                  background: hex,
                  boxShadow: active
                    ? "0 0 0 2px var(--bg-canvas), 0 0 0 4px var(--accent)"
                    : "inset 0 1px 2px rgba(255,255,255,0.4)",
                }}
              />
            );
          })}
          <label className="mac-btn-glass flex cursor-pointer items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium">
            <input
              type="color"
              value={current.color}
              onChange={(e) =>
                updateBot(activeSource, { color: e.target.value })
              }
              className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
            />
            <span>กำหนดสีเอง</span>
          </label>
        </div>
      </div>

      {/* Shading & Face */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <div
            className="mb-1.5 text-[11px] font-semibold"
            style={{ color: "var(--text-secondary)" }}
          >
            พื้นผิว (Shading)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SHADING_OPTIONS.map((opt) => {
              const active = current.shading === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateBot(activeSource, { shading: opt.id })}
                  className="rounded-full px-2.5 py-1 text-[11px] font-medium"
                  style={{
                    background: active
                      ? "var(--accent-soft)"
                      : "var(--bg-inset)",
                    color: active ? "var(--accent)" : "var(--text-secondary)",
                    border: active
                      ? "1px solid var(--accent)"
                      : "1px solid var(--border-outer)",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div
            className="mb-1.5 text-[11px] font-semibold"
            style={{ color: "var(--text-secondary)" }}
          >
            หน้าตา
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "eyes", label: "ตาอย่างเดียว" },
                { id: "mouth", label: "ตา + ปาก" },
              ] as Array<{ id: BotAvatarFace; label: string }>
            ).map((opt) => {
              const active = current.face === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateBot(activeSource, { face: opt.id })}
                  className="rounded-full px-3 py-1 text-[11px] font-medium"
                  style={{
                    background: active
                      ? "var(--accent-soft)"
                      : "var(--bg-inset)",
                    color: active ? "var(--accent)" : "var(--text-secondary)",
                    border: active
                      ? "1px solid var(--accent)"
                      : "1px solid var(--border-outer)",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Hat & Glasses */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <div
            className="mb-1.5 text-[11px] font-semibold"
            style={{ color: "var(--text-secondary)" }}
          >
            หมวก
          </div>
          <div className="flex flex-wrap gap-1.5">
            {HAT_OPTIONS.map((opt) => {
              const active = current.hat === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateBot(activeSource, { hat: opt.id })}
                  className="rounded-full px-2.5 py-1 text-[11px] font-medium"
                  style={{
                    background: active
                      ? "var(--accent-soft)"
                      : "var(--bg-inset)",
                    color: active ? "var(--accent)" : "var(--text-secondary)",
                    border: active
                      ? "1px solid var(--accent)"
                      : "1px solid var(--border-outer)",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div
            className="mb-1.5 text-[11px] font-semibold"
            style={{ color: "var(--text-secondary)" }}
          >
            แว่นตา
          </div>
          <div className="flex flex-wrap gap-1.5">
            {GLASSES_OPTIONS.map((opt) => {
              const active = current.glasses === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateBot(activeSource, { glasses: opt.id })}
                  className="rounded-full px-2.5 py-1 text-[11px] font-medium"
                  style={{
                    background: active
                      ? "var(--accent-soft)"
                      : "var(--bg-inset)",
                    color: active ? "var(--accent)" : "var(--text-secondary)",
                    border: active
                      ? "1px solid var(--accent)"
                      : "1px solid var(--border-outer)",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Accessories Toggles */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() =>
            updateBot(activeSource, { headphones: !current.headphones })
          }
          className="rounded-full px-3 py-1 text-[11px] font-semibold"
          style={{
            background: current.headphones
              ? "var(--accent-soft)"
              : "var(--bg-inset)",
            color: current.headphones
              ? "var(--accent)"
              : "var(--text-secondary)",
            border: current.headphones
              ? "1px solid var(--accent)"
              : "1px solid var(--border-outer)",
          }}
        >
          🎧 หูฟัง {current.headphones ? "✓" : ""}
        </button>

        <button
          type="button"
          onClick={() => updateBot(activeSource, { bowTie: !current.bowTie })}
          className="rounded-full px-3 py-1 text-[11px] font-semibold"
          style={{
            background: current.bowTie
              ? "var(--accent-soft)"
              : "var(--bg-inset)",
            color: current.bowTie ? "var(--accent)" : "var(--text-secondary)",
            border: current.bowTie
              ? "1px solid var(--accent)"
              : "1px solid var(--border-outer)",
          }}
        >
          🎀 หูกระต่าย {current.bowTie ? "✓" : ""}
        </button>

        <label className="mac-btn-glass flex cursor-pointer items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium">
          <input
            type="color"
            value={current.accessoryColor}
            onChange={(e) =>
              updateBot(activeSource, { accessoryColor: e.target.value })
            }
            className="h-3.5 w-3.5 cursor-pointer rounded border-0 bg-transparent p-0"
          />
          <span>สีอุปกรณ์</span>
        </label>
      </div>
    </div>
  );
}

interface BotCustomizerModalProps {
  source: AgentAlertSource | null;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function BotCustomizerModal({
  source,
  onClose,
  onToast,
}: BotCustomizerModalProps) {
  useEffect(() => {
    if (!source) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [source, onClose]);

  if (!source) return null;

  return (
    <div
      className="mac-modal-backdrop fixed inset-0 z-[58] flex items-center justify-center p-3 md:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="glass-dialog-panel max-h-[90dvh] w-full max-w-2xl overflow-y-auto p-5 md:p-6"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold">ปรับแต่งตัวละคร Bot Agent</h3>
            <p className="text-[11px]" style={{ color: "var(--text-tertiary)" }}>
              บันทึกอัตโนมัติลงเครื่องและอัปเดตทั้ง Gemini Feed ทันที
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="mac-btn-glass flex h-8 w-8 items-center justify-center"
            aria-label="ปิดหน้าต่างปรับแต่งบอท"
          >
            <HugeiconsIcon icon={Cancel01Icon} className="h-4 w-4" />
          </button>
        </div>

        <BotCustomizerPanel initialSource={source} onToast={onToast} />
      </div>
    </div>
  );
}
