import { memo, useCallback, useSyncExternalStore } from "react";

import {
  PAPER_EXPRESSIONS,
  PAPER_SHAPES,
  PaperAvatar,
  type PaperAvatarState,
  type PaperExpression,
  type PaperShape,
} from "@/components/PaperAvatar";
import type { AgentAlertSource, StudyAgent } from "@/lib/types";

export interface AgentBotProfile {
  source: AgentAlertSource;
  shape: PaperShape;
  expression: PaperExpression;
  color: string;
  language: string;
  notifyEnabled: boolean;
  voiceName: string;
  playbackRate: number;
  baseSeed: number;
  shortName: string;
  senderName: string;
  senderSub: string;
}

const VALID_SHAPES = new Set<string>(PAPER_SHAPES.map((s) => s.id));
const VALID_EXPRESSIONS = new Set<string>(PAPER_EXPRESSIONS.map((e) => e.id));

/** Maps both new BoardUI PaperShape names and legacy bot-avatars/paper values cleanly. */
export function resolvePaperShape(
  raw: unknown,
  fallback: PaperShape = "star",
): PaperShape {
  if (typeof raw !== "string") return fallback;
  if (VALID_SHAPES.has(raw)) return raw as PaperShape;
  const legacyMap: Record<string, PaperShape> = {
    squircle: "pocket",
    droid: "pocket",
    mech: "shield",
    square: "pocket",
    pill: "slender",
    pebble: "slender",
    puddle: "slender",
    blob: "slender",
    ghost: "cloud",
    circle: "petal",
    hexagon: "diamond",
    triangle: "diamond",
    drop: "petal",
    ticket: "flower",
    clover: "flower",
    cat: "shield",
    alien: "heart",
  };
  return legacyMap[raw] ?? fallback;
}

/** Maps both new 16 BoardUI PaperExpression names and legacy `face` values cleanly. */
export function resolvePaperExpression(
  raw: unknown,
  fallback: PaperExpression = "neutral",
): PaperExpression {
  if (typeof raw !== "string") return fallback;
  if (VALID_EXPRESSIONS.has(raw)) return raw as PaperExpression;
  const legacyMap: Record<string, PaperExpression> = {
    smile: "neutral",
    sparkle: "excited",
    mouth: "happy",
    eyes: "neutral",
  };
  return legacyMap[raw] ?? fallback;
}

export const DEFAULT_BOT_ROSTER: Record<AgentAlertSource, AgentBotProfile> = {
  mcp: {
    source: "mcp",
    shape: "star",
    expression: "thinking",
    color: "#f47327",
    language: "auto",
    notifyEnabled: true,
    voiceName: "system",
    playbackRate: 1,
    baseSeed: 0.13,
    shortName: "โบ · Gemini",
    senderName: "โบ (Gemini MCP)",
    senderSub: "ถึง ฉัน · ผ่าน StudyOS MCP",
  },
  drive: {
    source: "drive",
    shape: "cloud",
    expression: "curious",
    color: "#27b5a2",
    language: "auto",
    notifyEnabled: true,
    voiceName: "system",
    playbackRate: 1,
    baseSeed: 0.37,
    shortName: "Drive Sync",
    senderName: "Google Drive Sync",
    senderSub: "ถึง ฉัน · โฟลเดอร์รายวิชา",
  },
  cron: {
    source: "cron",
    shape: "shield",
    expression: "neutral",
    color: "#1bb4ce",
    language: "th",
    notifyEnabled: true,
    voiceName: "system",
    playbackRate: 1,
    baseSeed: 0.63,
    shortName: "StudyOS Cron",
    senderName: "StudyOS Cron",
    senderSub: "ถึง ฉัน · ระบบเตือนอัตโนมัติ",
  },
  proposal: {
    source: "proposal",
    shape: "flower",
    expression: "happy",
    color: "#8554F6",
    language: "th",
    notifyEnabled: true,
    voiceName: "system",
    playbackRate: 1,
    baseSeed: 0.87,
    shortName: "Proposal Bot",
    senderName: "StudyOS Proposal Gate",
    senderSub: "ถึง ฉัน · รอตรวจสอบก่อนอัปเดต",
  },
};

const STORAGE_KEY = "study-os-boardui-roster-v3";

type BotRosterMap = Record<AgentAlertSource, AgentBotProfile>;

const listeners = new Set<() => void>();
let cachedRoster: BotRosterMap | null = null;
let storageBound = false;

function normalizeProfile(
  source: AgentAlertSource,
  raw?: Partial<AgentBotProfile> & Record<string, unknown>,
): AgentBotProfile {
  const def = DEFAULT_BOT_ROSTER[source];
  if (!raw) return { ...def };
  return {
    source,
    shape: resolvePaperShape(raw.shape ?? raw.type, def.shape),
    expression: resolvePaperExpression(raw.expression ?? raw.face, def.expression),
    color: typeof raw.color === "string" && raw.color.startsWith("#") ? raw.color : def.color,
    language: typeof raw.language === "string" ? raw.language : def.language,
    notifyEnabled:
      typeof raw.notifyEnabled === "boolean" ? raw.notifyEnabled : def.notifyEnabled,
    voiceName: typeof raw.voiceName === "string" ? raw.voiceName : def.voiceName,
    playbackRate:
      typeof raw.playbackRate === "number" &&
      raw.playbackRate >= 0.5 &&
      raw.playbackRate <= 2
        ? raw.playbackRate
        : def.playbackRate,
    baseSeed: typeof raw.baseSeed === "number" ? raw.baseSeed : def.baseSeed,
    shortName:
      typeof raw.shortName === "string" && raw.shortName.trim()
        ? raw.shortName
        : def.shortName,
    senderName:
      typeof raw.senderName === "string" && raw.senderName.trim()
        ? raw.senderName
        : def.senderName,
    senderSub:
      typeof raw.senderSub === "string" && raw.senderSub.trim()
        ? raw.senderSub
        : def.senderSub,
  };
}

export function loadBotRoster(): BotRosterMap {
  if (typeof window === "undefined") return DEFAULT_BOT_ROSTER;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_BOT_ROSTER;
    const parsed = JSON.parse(raw) as Partial<
      Record<AgentAlertSource, Partial<AgentBotProfile> & Record<string, unknown>>
    >;
    return {
      mcp: normalizeProfile("mcp", parsed.mcp),
      drive: normalizeProfile("drive", parsed.drive),
      cron: normalizeProfile("cron", parsed.cron),
      proposal: normalizeProfile("proposal", parsed.proposal),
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
 * Extracts a PaperAvatar profile from any D1 `StudyAgent` record.
 */
export function agentToBotProfile(agent: StudyAgent): AgentBotProfile {
  const def = DEFAULT_BOT_ROSTER[agent.source_key] ?? DEFAULT_BOT_ROSTER.mcp;
  const cfg = (agent.avatar_config ?? {}) as Record<string, unknown>;
  return normalizeProfile(agent.source_key, {
    ...cfg,
    shortName: agent.short_name || def.shortName,
    senderName: agent.name || def.senderName,
    senderSub: agent.role_description
      ? `ถึง ฉัน · ${agent.role_description}`
      : def.senderSub,
  });
}

/**
 * Syncs D1 `study_agents` records into the live PaperAvatar roster so edits made
 * in Agent Creator immediately reflect across Gemini Feed and Message Reader.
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
    const base = current[src];
    const nextProfile = agentToBotProfile(match);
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
        [source]: normalizeProfile(source, {
          ...current[source],
          ...patch,
          source,
        }),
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

/** Browser Web Speech API helper used by Agent Creator preview & Message Reader. */
export function speakWithAgentVoice(
  text: string,
  opts: {
    voiceName?: string;
    language?: string;
    playbackRate?: number;
    onEnd?: () => void;
  } = {},
): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }
  if (opts.voiceName === "off") return false;
  const synth = window.speechSynthesis;
  synth.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = opts.playbackRate ?? 1;

  const voices = synth.getVoices();
  if (opts.voiceName && opts.voiceName !== "system") {
    const exact = voices.find((v) => v.name === opts.voiceName);
    if (exact) {
      utterance.voice = exact;
      utterance.lang = exact.lang;
    }
  } else {
    const langPrefix =
      opts.language && opts.language !== "auto"
        ? opts.language
        : /[\u0E00-\u0E7F]/.test(text)
          ? "th"
          : "en";
    utterance.lang = langPrefix === "th" ? "th-TH" : langPrefix;
    const preferred = voices.find((v) =>
      v.lang.toLowerCase().startsWith(langPrefix.toLowerCase()),
    );
    if (preferred) utterance.voice = preferred;
  }

  if (opts.onEnd) {
    utterance.onend = opts.onEnd;
    utterance.onerror = opts.onEnd;
  }
  synth.speak(utterance);
  return true;
}

export function stopAgentSpeech(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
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
  state?: PaperAvatarState;
  shadingOverride?: string;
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
  interactive = false,
  paused = false,
  seedKey,
  className,
}: AgentBotAvatarProps) {
  const { roster } = useBotRoster();
  const profile = profileOverride ?? roster[source] ?? DEFAULT_BOT_ROSTER.mcp;
  const seed = seedKey ? hashSeed(seedKey, profile.baseSeed) : profile.baseSeed;

  return (
    <PaperAvatar
      shape={profile.shape}
      expression={profile.expression}
      color={profile.color}
      size={size}
      state={state}
      interactive={interactive}
      paused={paused}
      seed={seed}
      label={profile.senderName}
      className={className}
    />
  );
});
