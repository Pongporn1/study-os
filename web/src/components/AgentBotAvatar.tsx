import {
  BotAvatar,
  type BotAvatarFace,
  type BotAvatarGlasses,
  type BotAvatarHat,
  type BotAvatarShading,
  type BotAvatarState,
  type BotAvatarType,
} from "bot-avatars";

import type { AgentAlertSource } from "@/lib/types";

export interface AgentBotProfile {
  source: AgentAlertSource;
  type: BotAvatarType;
  face: BotAvatarFace;
  color: string;
  hat: BotAvatarHat;
  glasses: BotAvatarGlasses;
  headphones: boolean;
  bowTie: boolean;
  accessoryColor: string;
  baseSeed: number;
  shortName: string;
  senderName: string;
  senderSub: string;
}

export const AGENT_BOT_ROSTER: Record<AgentAlertSource, AgentBotProfile> = {
  mcp: {
    source: "mcp",
    type: "star",
    face: "mouth",
    color: "#5b8cff",
    hat: "none",
    glasses: "none",
    headphones: false,
    bowTie: false,
    accessoryColor: "#1e293b",
    baseSeed: 0.13,
    shortName: "โบ · Gemini",
    senderName: "โบ (Gemini MCP)",
    senderSub: "ถึง ฉัน · ผ่าน StudyOS MCP",
  },
  drive: {
    source: "drive",
    type: "cloud",
    face: "eyes",
    color: "#10b981",
    hat: "none",
    glasses: "round",
    headphones: false,
    bowTie: false,
    accessoryColor: "#0f172a",
    baseSeed: 0.37,
    shortName: "Drive Sync",
    senderName: "Google Drive Sync",
    senderSub: "ถึง ฉัน · โฟลเดอร์รายวิชา",
  },
  cron: {
    source: "cron",
    type: "droid",
    face: "eyes",
    color: "#f59e0b",
    hat: "none",
    glasses: "none",
    headphones: true,
    bowTie: false,
    accessoryColor: "#1f2937",
    baseSeed: 0.63,
    shortName: "StudyOS Cron",
    senderName: "StudyOS Cron",
    senderSub: "ถึง ฉัน · ระบบเตือนอัตโนมัติ",
  },
  proposal: {
    source: "proposal",
    type: "clover",
    face: "mouth",
    color: "#f43f5e",
    hat: "beret",
    glasses: "none",
    headphones: false,
    bowTie: false,
    accessoryColor: "#1e1b4b",
    baseSeed: 0.87,
    shortName: "Proposal Bot",
    senderName: "StudyOS Proposal Gate",
    senderSub: "ถึง ฉัน · รอตรวจสอบก่อนอัปเดต",
  },
};

function hashSeed(input: string, fallback: number): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const n = ((h >>> 0) % 1000) / 1000;
  return Number.isFinite(n) ? n : fallback;
}

interface AgentBotAvatarProps {
  source: AgentAlertSource;
  size?: number;
  state?: BotAvatarState;
  shading?: BotAvatarShading;
  interactive?: boolean;
  seedKey?: string;
  whirl?: number;
  jumpEvery?: number;
  className?: string;
}

export function AgentBotAvatar({
  source,
  size = 36,
  state = "default",
  shading = "plastic",
  interactive = false,
  seedKey,
  whirl = 0,
  jumpEvery,
  className,
}: AgentBotAvatarProps) {
  const profile = AGENT_BOT_ROSTER[source] ?? AGENT_BOT_ROSTER.mcp;
  const seed = seedKey ? hashSeed(seedKey, profile.baseSeed) : profile.baseSeed;

  return (
    <BotAvatar
      type={profile.type}
      face={profile.face}
      color={profile.color}
      hat={profile.hat}
      glasses={profile.glasses}
      headphones={profile.headphones}
      bowTie={profile.bowTie}
      accessoryColor={profile.accessoryColor}
      size={size}
      state={state}
      shading={shading}
      interactive={interactive}
      seed={seed}
      whirl={whirl}
      theme="auto"
      jumpEvery={jumpEvery ?? (state === "sleeping" ? 0 : 10)}
      className={className}
      aria-label={profile.senderName}
    />
  );
}
