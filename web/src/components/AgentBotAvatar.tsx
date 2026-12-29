import {
  BotAvatar,
  type BotAvatarFace,
  type BotAvatarGlasses,
  type BotAvatarHat,
  type BotAvatarShading,
  type BotAvatarState,
  type BotAvatarType,
} from "bot-avatars";
import { memo, useCallback, useSyncExternalStore } from "react";

import type { AgentAlertSource, StudyAgent } from "@/lib/types";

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

type BotRosterMap = Record<AgentAlertSource, AgentBotProfile>;

const listeners = new Set<() => void>();
let cachedRoster: BotRosterMap | null = null;
let storageBound = false;

export function loadBotRoster(): BotRosterMap {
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

function getRosterSnapshot(): BotRosterMap {
  if (!cachedRoster) {
    cachedRoster = loadBotRoster();
  }
  return cachedRoster;
}

function emitRosterChange(): void {
  for (const fn of listeners) fn();
}

function subscribeRoster(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  if (typeof window !== "undefined" && !storageBound) {
    storageBound = true;
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY) {
        cachedRoster = loadBotRoster();
        emitRosterChange();
      }
    });
  }
  return () => {
    listeners.delete(onStoreChange);
  };
}

function saveBotRoster(roster: BotRosterMap): void {
  cachedRoster = roster;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(roster));
  } catch {
    // Ignore storage errors
  }
  emitRosterChange();
}

/**
 * Syncs D1 `study_agents` records into the live BotAvatar roster so edits made
 * in Agent Creator Studio immediately reflect across Gemini Feed and Message Reader.
 */
export function syncBotRosterFromAgents(agents: StudyAgent[]): void {
  if (!agents || agents.length === 0) return;
  const current = { ...getRosterSnapshot() };
  let changed = false;

  const sources: AgentAlertSource[] = ["mcp", "drive", "cron", "proposal"];
  for (const src of sources) {
    const match =
      agents.find((a) => a.source_key === src && a.is_builtin) ??
      agents.find((a) => a.source_key === src);
    if (!match) continue;
    const cfg = (match.avatar_config ?? {}) as Partial<AgentBotProfile>;
    const base = current[src];
    const nextProfile: AgentBotProfile = {
      ...base,
      type: (cfg.type as BotAvatarType) ?? base.type,
      face: (cfg.face as BotAvatarFace) ?? base.face,
      color: typeof cfg.color === "string" ? cfg.color : base.color,
      shading: (cfg.shading as BotAvatarShading) ?? base.shading,
      hat: (cfg.hat as BotAvatarHat) ?? base.hat,
      glasses: (cfg.glasses as BotAvatarGlasses) ?? base.glasses,
      headphones:
        typeof cfg.headphones === "boolean" ? cfg.headphones : base.headphones,
      bowTie: typeof cfg.bowTie === "boolean" ? cfg.bowTie : base.bowTie,
      accessoryColor:
        typeof cfg.accessoryColor === "string"
          ? cfg.accessoryColor
          : base.accessoryColor,
      shortName: match.short_name || base.shortName,
      senderName: match.name || base.senderName,
      senderSub: match.role_description
        ? `ถึง ฉัน · ${match.role_description}`
        : base.senderSub,
    };
    if (JSON.stringify(nextProfile) !== JSON.stringify(base)) {
      current[src] = nextProfile;
      changed = true;
    }
  }

  if (changed) {
    saveBotRoster(current);
  }
}

export function useBotRoster() {
  const roster = useSyncExternalStore(
    subscribeRoster,
    getRosterSnapshot,
    () => DEFAULT_BOT_ROSTER,
  );

  const updateBot = useCallback(
    (source: AgentAlertSource, patch: Partial<AgentBotProfile>) => {
      const current = getRosterSnapshot();
      const next: BotRosterMap = {
        ...current,
        [source]: {
          ...current[source],
          ...patch,
          source,
        },
      };
      saveBotRoster(next);
    },
    [],
  );

  const resetBot = useCallback((source: AgentAlertSource) => {
    const current = getRosterSnapshot();
    const next: BotRosterMap = {
      ...current,
      [source]: { ...DEFAULT_BOT_ROSTER[source] },
    };
    saveBotRoster(next);
  }, []);

  const resetAll = useCallback(() => {
    const next: BotRosterMap = {
      mcp: { ...DEFAULT_BOT_ROSTER.mcp },
      drive: { ...DEFAULT_BOT_ROSTER.drive },
      cron: { ...DEFAULT_BOT_ROSTER.cron },
      proposal: { ...DEFAULT_BOT_ROSTER.proposal },
    };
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
  paused?: boolean;
  seedKey?: string;
  whirl?: number;
  jumpEvery?: number;
  className?: string;
}

export const AgentBotAvatar = memo(function AgentBotAvatar({
  source,
  profileOverride,
  size = 36,
  state = "default",
  shadingOverride,
  interactive = false,
  paused = false,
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
      interactive={interactive && !paused}
      paused={paused}
      seed={seed}
      whirl={whirl}
      theme="auto"
      jumpEvery={jumpEvery ?? (state === "sleeping" ? 0 : 10)}
      className={className}
      aria-label={profile.senderName}
    />
  );
});
