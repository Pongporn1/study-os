import {
  BotAvatar,
  type BotAvatarFace,
  type BotAvatarGlasses,
  type BotAvatarHat,
  type BotAvatarShading,
  type BotAvatarState,
  type BotAvatarType,
} from "bot-avatars";
import { useCallback, useEffect, useState } from "react";

import type { AgentAlertSource } from "@/lib/types";

export interface AgentBotProfile {
  source: AgentAlertSource;
  type: BotAvatarType;
  face: BotAvatarFace;
  color: string;
  shading: BotAvatarShading;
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

export const DEFAULT_BOT_ROSTER: Record<AgentAlertSource, AgentBotProfile> = {
  mcp: {
    source: "mcp",
    type: "star",
    face: "mouth",
    color: "#5b8cff",
    shading: "crisp",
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
    color: "#22c55e",
    shading: "crisp",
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
    color: "#fbbf24",
    shading: "crisp",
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
    color: "#fb7185",
    shading: "crisp",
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

const STORAGE_KEY = "study-os-bot-roster-v1";
const CHANGE_EVENT = "study-os-bot-roster-change";

export function loadBotRoster(): Record<AgentAlertSource, AgentBotProfile> {
  if (typeof window === "undefined") return DEFAULT_BOT_ROSTER;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_BOT_ROSTER;
    const parsed = JSON.parse(raw) as Partial<
      Record<AgentAlertSource, Partial<AgentBotProfile>>
    >;
    return {
      mcp: { ...DEFAULT_BOT_ROSTER.mcp, ...parsed.mcp, source: "mcp" },
      drive: { ...DEFAULT_BOT_ROSTER.drive, ...parsed.drive, source: "drive" },
      cron: { ...DEFAULT_BOT_ROSTER.cron, ...parsed.cron, source: "cron" },
      proposal: {
        ...DEFAULT_BOT_ROSTER.proposal,
        ...parsed.proposal,
        source: "proposal",
      },
    };
  } catch {
    return DEFAULT_BOT_ROSTER;
  }
}

function saveBotRoster(roster: Record<AgentAlertSource, AgentBotProfile>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(roster));
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function useBotRoster() {
  const [roster, setRoster] = useState<
    Record<AgentAlertSource, AgentBotProfile>
  >(() => loadBotRoster());

  useEffect(() => {
    const sync = () => setRoster(loadBotRoster());
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const updateBot = useCallback(
    (source: AgentAlertSource, patch: Partial<AgentBotProfile>) => {
      const current = loadBotRoster();
      const next: Record<AgentAlertSource, AgentBotProfile> = {
        ...current,
        [source]: {
          ...current[source],
          ...patch,
          source,
        },
      };
      setRoster(next);
      saveBotRoster(next);
    },
    [],
  );

  const resetBot = useCallback((source: AgentAlertSource) => {
    const current = loadBotRoster();
    const next: Record<AgentAlertSource, AgentBotProfile> = {
      ...current,
      [source]: { ...DEFAULT_BOT_ROSTER[source] },
    };
    setRoster(next);
    saveBotRoster(next);
  }, []);

  const resetAll = useCallback(() => {
    const next: Record<AgentAlertSource, AgentBotProfile> = {
      mcp: { ...DEFAULT_BOT_ROSTER.mcp },
      drive: { ...DEFAULT_BOT_ROSTER.drive },
      cron: { ...DEFAULT_BOT_ROSTER.cron },
      proposal: { ...DEFAULT_BOT_ROSTER.proposal },
    };
    setRoster(next);
    saveBotRoster(next);
  }, []);

  return { roster, updateBot, resetBot, resetAll };
}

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
  profileOverride?: AgentBotProfile;
  size?: number;
  state?: BotAvatarState;
  shadingOverride?: BotAvatarShading;
  interactive?: boolean;
  seedKey?: string;
  whirl?: number;
  jumpEvery?: number;
  className?: string;
}

export function AgentBotAvatar({
  source,
  profileOverride,
  size = 36,
  state = "default",
  shadingOverride,
  interactive = false,
  seedKey,
  whirl = 0,
  jumpEvery,
  className,
}: AgentBotAvatarProps) {
  const { roster } = useBotRoster();
  const profile = profileOverride ?? roster[source] ?? DEFAULT_BOT_ROSTER.mcp;
  const seed = seedKey ? hashSeed(seedKey, profile.baseSeed) : profile.baseSeed;
  const activeShading = shadingOverride ?? profile.shading ?? "crisp";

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
      shading={activeShading}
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
