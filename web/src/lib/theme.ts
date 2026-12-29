import { applyPreferencesToDom, getUserPreferences } from "@/lib/preferences";

/**
 * Toggles Dark/Light mode without transition smear:
 * briefly disables CSS transitions for 1 frame, flushes styles, then restores them.
 */
export function applyThemeCleanly(nextDark: boolean): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.add("theme-switching");
  root.classList.toggle("dark", nextDark);
  applyPreferencesToDom(getUserPreferences());
  // Force synchronous style flush so color swap commits before transitions resume
  void window.getComputedStyle(root).color;
  requestAnimationFrame(() => {
    root.classList.remove("theme-switching");
  });
  try {
    localStorage.setItem("study-os-theme", nextDark ? "dark" : "light");
  } catch {
    // Ignore storage errors (private browsing / quota)
  }
}

export function extractPublicShareToken(pathname: string): string | null {
  const match = /^\/share\/course\/([^/]+)\/?$/.exec(pathname);
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}
