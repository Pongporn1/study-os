import { useSyncExternalStore } from "react";

export type AppLocale = "th" | "en";

const STORAGE_KEY = "study-os-lang";

function readInitialLocale(): AppLocale {
  if (typeof window === "undefined") return "th";
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "th") return saved;
  } catch {
    // Ignore storage errors
  }
  return "th";
}

let currentLocale: AppLocale = readInitialLocale();
const listeners = new Set<() => void>();

export function getLocale(): AppLocale {
  return currentLocale;
}

export function restoreLocale(): void {
  currentLocale = readInitialLocale();
  if (typeof document !== "undefined") {
    document.documentElement.lang = currentLocale;
  }
}

export function setLocale(next: AppLocale): void {
  if (next === currentLocale) return;
  currentLocale = next;
  if (typeof document !== "undefined") {
    document.documentElement.lang = next;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage errors
  }
  for (const listener of listeners) {
    listener();
  }
}

export function toggleLocale(): AppLocale {
  const next: AppLocale = currentLocale === "th" ? "en" : "th";
  setLocale(next);
  return next;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Reactive hook subscribed to the global TH/EN language preference. */
export function useLocale(): AppLocale {
  return useSyncExternalStore(subscribe, getLocale, () => "th");
}

/** Concise inline bilingual text picker (`tx(locale, "ไทย", "English")`). */
export function tx(locale: AppLocale, th: string, en: string): string {
  return locale === "en" ? en : th;
}
