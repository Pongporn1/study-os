import { useSyncExternalStore } from "react";

export type AccentPresetId =
  | "blue"
  | "indigo"
  | "mint"
  | "rose"
  | "amber"
  | "cyan";

export type FontScalePreset = "compact" | "default" | "comfortable";

export interface UserPreferences {
  accent: AccentPresetId;
  fontScale: FontScalePreset;
  feedPollSec: 0 | 30 | 45 | 120;
  reduceMotion: boolean;
}

export const ACCENT_PRESETS: Array<{
  id: AccentPresetId;
  label: string;
  hex: string;
  lightHex: string;
  softDark: string;
  softLight: string;
}> = [
  {
    id: "blue",
    label: "Apple Blue",
    hex: "#0a84ff",
    lightHex: "#007aff",
    softDark: "rgba(10, 132, 255, 0.18)",
    softLight: "rgba(0, 122, 255, 0.12)",
  },
  {
    id: "indigo",
    label: "Mac Indigo",
    hex: "#7c7aff",
    lightHex: "#5856d6",
    softDark: "rgba(124, 122, 255, 0.20)",
    softLight: "rgba(88, 86, 214, 0.13)",
  },
  {
    id: "mint",
    label: "Mint Green",
    hex: "#30d158",
    lightHex: "#248a3d",
    softDark: "rgba(48, 209, 88, 0.18)",
    softLight: "rgba(36, 138, 61, 0.12)",
  },
  {
    id: "rose",
    label: "Berry Rose",
    hex: "#ff4f79",
    lightHex: "#e11d48",
    softDark: "rgba(255, 79, 121, 0.18)",
    softLight: "rgba(225, 29, 72, 0.12)",
  },
  {
    id: "amber",
    label: "Solar Amber",
    hex: "#ff9f0a",
    lightHex: "#d97706",
    softDark: "rgba(255, 159, 10, 0.18)",
    softLight: "rgba(217, 119, 6, 0.13)",
  },
  {
    id: "cyan",
    label: "Sky Cyan",
    hex: "#38bdf8",
    lightHex: "#0284c7",
    softDark: "rgba(56, 189, 248, 0.18)",
    softLight: "rgba(2, 132, 199, 0.12)",
  },
];

const FONT_SCALE_MAP: Record<FontScalePreset, string> = {
  compact: "94%",
  default: "100%",
  comfortable: "106%",
};

const STORAGE_KEY = "study-os-ui-prefs-v1";

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  accent: "blue",
  fontScale: "default",
  feedPollSec: 45,
  reduceMotion: false,
};

let cachedPrefs: UserPreferences | null = null;
const listeners = new Set<() => void>();

function loadPreferences(): UserPreferences {
  if (typeof window === "undefined") return DEFAULT_USER_PREFERENCES;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_USER_PREFERENCES;
    const p = JSON.parse(raw) as Partial<UserPreferences>;
    const validAccent = ACCENT_PRESETS.some((a) => a.id === p.accent)
      ? (p.accent as AccentPresetId)
      : "blue";
    const validScale: FontScalePreset =
      p.fontScale === "compact" || p.fontScale === "comfortable"
        ? p.fontScale
        : "default";
    const validPoll: 0 | 30 | 45 | 120 =
      p.feedPollSec === 0 || p.feedPollSec === 30 || p.feedPollSec === 120
        ? p.feedPollSec
        : 45;
    return {
      accent: validAccent,
      fontScale: validScale,
      feedPollSec: validPoll,
      reduceMotion: Boolean(p.reduceMotion),
    };
  } catch {
    return DEFAULT_USER_PREFERENCES;
  }
}

export function getUserPreferences(): UserPreferences {
  if (!cachedPrefs) {
    cachedPrefs = loadPreferences();
  }
  return cachedPrefs;
}

export function applyPreferencesToDom(prefs: UserPreferences): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const isDark = root.classList.contains("dark");
  const preset =
    ACCENT_PRESETS.find((a) => a.id === prefs.accent) ?? ACCENT_PRESETS[0]!;

  if (prefs.accent === "blue") {
    root.style.removeProperty("--accent");
    root.style.removeProperty("--accent-soft");
    root.style.removeProperty("--color-accent-500");
    root.style.removeProperty("--color-accent-600");
  } else {
    root.style.setProperty("--accent", isDark ? preset.hex : preset.lightHex);
    root.style.setProperty(
      "--accent-soft",
      isDark ? preset.softDark : preset.softLight,
    );
    root.style.setProperty("--color-accent-500", preset.hex);
    root.style.setProperty("--color-accent-600", preset.lightHex);
  }

  root.style.fontSize = FONT_SCALE_MAP[prefs.fontScale];
  root.classList.toggle("reduce-motion", prefs.reduceMotion);
}

export function restoreUserPreferences(): UserPreferences {
  const prefs = getUserPreferences();
  applyPreferencesToDom(prefs);
  return prefs;
}

export function updateUserPreferences(
  patch: Partial<UserPreferences>,
): UserPreferences {
  const next: UserPreferences = {
    ...getUserPreferences(),
    ...patch,
  };
  cachedPrefs = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  applyPreferencesToDom(next);
  for (const fn of listeners) fn();
  return next;
}

export function resetUserPreferences(): UserPreferences {
  cachedPrefs = { ...DEFAULT_USER_PREFERENCES };
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem("study-os-sidebar-collapsed");
  } catch {
    // Ignore storage errors
  }
  applyPreferencesToDom(cachedPrefs);
  for (const fn of listeners) fn();
  return cachedPrefs;
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useUserPreferences(): UserPreferences {
  return useSyncExternalStore(
    subscribe,
    getUserPreferences,
    () => DEFAULT_USER_PREFERENCES,
  );
}

export function downloadStudyBackup(data: Record<string, unknown>, today: string): void {
  const payload = {
    exported_at: new Date().toISOString(),
    service: "study-os",
    license: "free-forever",
    ...data,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `studyos-backup-${today || "export"}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
