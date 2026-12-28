import { icons } from "./icons.js";

export type ActiveNavTab = "week" | "tasks" | "courses" | "proposals" | "none";

/**
 * Escapes all HTML-significant characters to prevent XSS in SSR templates.
 */
export function escapeHtml(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface LayoutOptions {
  title: string;
  rawTitle?: boolean;
  activeTab: ActiveNavTab;
  pendingProposalsCount: number;
  todayLabel: string;
  authenticated: boolean;
  bodyHtml: string;
  scriptJs?: string;
}

const STYLES = `
:root {
  --font-sans: "IBM Plex Sans Thai", "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;

  /* Raw Light / Dark palette pairs (OKLCH, warm archival paper + cobalt ink) */
  --bg-light: oklch(97.1% 0.006 85);
  --bg-dark: oklch(18.2% 0.004 85);
  --surface-light: oklch(99.7% 0.002 85);
  --surface-dark: oklch(21.8% 0.005 85);
  --surface-2-light: oklch(94.6% 0.008 85);
  --surface-2-dark: oklch(25.4% 0.006 85);
  --surface-hover-light: oklch(91.8% 0.01 85);
  --surface-hover-dark: oklch(29.2% 0.007 85);
  --rail-bg-light: oklch(95.4% 0.007 85);
  --rail-bg-dark: oklch(20.1% 0.004 85);
  --nav-bg-light: oklch(97.1% 0.006 85 / 0.92);
  --nav-bg-dark: oklch(18.2% 0.004 85 / 0.92);
  --border-light: oklch(89.6% 0.01 85);
  --border-dark: oklch(30.4% 0.007 85);
  --border-strong-light: oklch(81.5% 0.012 85);
  --border-strong-dark: oklch(38.2% 0.008 85);
  --text-light: oklch(19.5% 0.005 85);
  --text-dark: oklch(95.2% 0.005 85);
  --text-secondary-light: oklch(40.2% 0.008 85);
  --text-secondary-dark: oklch(78.8% 0.008 85);
  --muted-light: oklch(50.2% 0.008 85);
  --muted-dark: oklch(65.5% 0.008 85);

  --accent-light: oklch(47.2% 0.195 262);
  --accent-dark: oklch(70.5% 0.145 258);
  --accent-hover-light: oklch(41.5% 0.185 262);
  --accent-hover-dark: oklch(76.2% 0.135 258);
  --accent-soft-light: oklch(94.5% 0.032 260);
  --accent-soft-dark: oklch(70.5% 0.145 258 / 0.16);
  --accent-text-light: oklch(37.5% 0.155 262);
  --accent-text-dark: oklch(83.2% 0.105 256);
  --on-accent-light: oklch(99% 0.002 260);
  --on-accent-dark: oklch(17% 0.025 260);

  --ok-bg-light: oklch(94.8% 0.038 152);
  --ok-bg-dark: oklch(72% 0.15 150 / 0.16);
  --ok-text-light: oklch(36.5% 0.105 152);
  --ok-text-dark: oklch(84.5% 0.125 152);
  --ok-solid-light: oklch(48% 0.135 152);
  --ok-solid-dark: oklch(72% 0.14 152);

  --warn-bg-light: oklch(95.2% 0.055 82);
  --warn-bg-dark: oklch(78% 0.145 78 / 0.18);
  --warn-text-light: oklch(42.5% 0.115 62);
  --warn-text-dark: oklch(86.2% 0.12 82);

  --danger-bg-light: oklch(94.6% 0.04 22);
  --danger-bg-dark: oklch(66% 0.19 24 / 0.18);
  --danger-text-light: oklch(43.5% 0.165 24);
  --danger-text-dark: oklch(82.5% 0.12 22);
  --danger-solid-light: oklch(49.5% 0.195 25);
  --danger-solid-dark: oklch(61.5% 0.195 25);

  --muted-badge-bg-light: oklch(92.5% 0.008 85);
  --muted-badge-bg-dark: oklch(26.5% 0.006 85);
  --muted-badge-text-light: oklch(42% 0.008 85);
  --muted-badge-text-dark: oklch(73% 0.008 85);

  --makeup-bg-light: oklch(94% 0.038 292);
  --makeup-bg-dark: oklch(74% 0.125 292 / 0.18);
  --makeup-text-light: oklch(42% 0.165 292);
  --makeup-text-dark: oklch(84% 0.105 292);

  --shadow-card-light: 0 0 0 0.5px oklch(19.5% 0.005 85 / 0.06), 0 1px 2px oklch(19.5% 0.005 85 / 0.04);
  --shadow-card-dark: 0 1px 2px oklch(0% 0 0 / 0.28);
  --shadow-lg-light: 0 16px 40px oklch(19.5% 0.005 85 / 0.14);
  --shadow-lg-dark: 0 20px 48px oklch(0% 0 0 / 0.58);
  --scroll-shadow-light: oklch(19.5% 0.005 85 / 0.12);
  --scroll-shadow-dark: oklch(0% 0 0 / 0.44);

  /* Default (Light) resolved tokens + prefers-color-scheme fallback */
  --bg: var(--bg-light);
  --surface: var(--surface-light);
  --surface-2: var(--surface-2-light);
  --surface-hover: var(--surface-hover-light);
  --rail-bg: var(--rail-bg-light);
  --nav-bg: var(--nav-bg-light);
  --border: var(--border-light);
  --border-strong: var(--border-strong-light);
  --text: var(--text-light);
  --text-secondary: var(--text-secondary-light);
  --muted: var(--muted-light);
  --accent: var(--accent-light);
  --accent-hover: var(--accent-hover-light);
  --accent-soft: var(--accent-soft-light);
  --accent-text: var(--accent-text-light);
  --on-accent: var(--on-accent-light);
  --ok-bg: var(--ok-bg-light);
  --ok-text: var(--ok-text-light);
  --ok-solid: var(--ok-solid-light);
  --warn-bg: var(--warn-bg-light);
  --warn-text: var(--warn-text-light);
  --danger-bg: var(--danger-bg-light);
  --danger-text: var(--danger-text-light);
  --danger-solid: var(--danger-solid-light);
  --muted-badge-bg: var(--muted-badge-bg-light);
  --muted-badge-text: var(--muted-badge-text-light);
  --makeup-bg: var(--makeup-bg-light);
  --makeup-text: var(--makeup-text-light);
  --shadow-sm: var(--shadow-card-light);
  --shadow-lg: var(--shadow-lg-light);
  --scroll-shadow: var(--scroll-shadow-light);

  --radius-xs: 6px;
  --radius-sm: 8px;
  --radius-md: 11px;
  --radius-lg: 14px;
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);

  color-scheme: light dark;
}

:root[data-theme="light"] {
  color-scheme: light;
}

:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: var(--bg-dark);
  --surface: var(--surface-dark);
  --surface-2: var(--surface-2-dark);
  --surface-hover: var(--surface-hover-dark);
  --rail-bg: var(--rail-bg-dark);
  --nav-bg: var(--nav-bg-dark);
  --border: var(--border-dark);
  --border-strong: var(--border-strong-dark);
  --text: var(--text-dark);
  --text-secondary: var(--text-secondary-dark);
  --muted: var(--muted-dark);
  --accent: var(--accent-dark);
  --accent-hover: var(--accent-hover-dark);
  --accent-soft: var(--accent-soft-dark);
  --accent-text: var(--accent-text-dark);
  --on-accent: var(--on-accent-dark);
  --ok-bg: var(--ok-bg-dark);
  --ok-text: var(--ok-text-dark);
  --ok-solid: var(--ok-solid-dark);
  --warn-bg: var(--warn-bg-dark);
  --warn-text: var(--warn-text-dark);
  --danger-bg: var(--danger-bg-dark);
  --danger-text: var(--danger-text-dark);
  --danger-solid: var(--danger-solid-dark);
  --muted-badge-bg: var(--muted-badge-bg-dark);
  --muted-badge-text: var(--muted-badge-text-dark);
  --makeup-bg: var(--makeup-bg-dark);
  --makeup-text: var(--makeup-text-dark);
  --shadow-sm: var(--shadow-card-dark);
  --shadow-lg: var(--shadow-lg-dark);
  --scroll-shadow: var(--scroll-shadow-dark);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: var(--bg-dark);
    --surface: var(--surface-dark);
    --surface-2: var(--surface-2-dark);
    --surface-hover: var(--surface-hover-dark);
    --rail-bg: var(--rail-bg-dark);
    --nav-bg: var(--nav-bg-dark);
    --border: var(--border-dark);
    --border-strong: var(--border-strong-dark);
    --text: var(--text-dark);
    --text-secondary: var(--text-secondary-dark);
    --muted: var(--muted-dark);
    --accent: var(--accent-dark);
    --accent-hover: var(--accent-hover-dark);
    --accent-soft: var(--accent-soft-dark);
    --accent-text: var(--accent-text-dark);
    --on-accent: var(--on-accent-dark);
    --ok-bg: var(--ok-bg-dark);
    --ok-text: var(--ok-text-dark);
    --ok-solid: var(--ok-solid-dark);
    --warn-bg: var(--warn-bg-dark);
    --warn-text: var(--warn-text-dark);
    --danger-bg: var(--danger-bg-dark);
    --danger-text: var(--danger-text-dark);
    --danger-solid: var(--danger-solid-dark);
    --muted-badge-bg: var(--muted-badge-bg-dark);
    --muted-badge-text: var(--muted-badge-text-dark);
    --makeup-bg: var(--makeup-bg-dark);
    --makeup-text: var(--makeup-text-dark);
    --shadow-sm: var(--shadow-card-dark);
    --shadow-lg: var(--shadow-lg-dark);
    --scroll-shadow: var(--scroll-shadow-dark);
  }
}

@supports (color: light-dark(white, black)) {
  :root {
    --bg: light-dark(var(--bg-light), var(--bg-dark));
    --surface: light-dark(var(--surface-light), var(--surface-dark));
    --surface-2: light-dark(var(--surface-2-light), var(--surface-2-dark));
    --surface-hover: light-dark(var(--surface-hover-light), var(--surface-hover-dark));
    --rail-bg: light-dark(var(--rail-bg-light), var(--rail-bg-dark));
    --nav-bg: light-dark(var(--nav-bg-light), var(--nav-bg-dark));
    --border: light-dark(var(--border-light), var(--border-dark));
    --border-strong: light-dark(var(--border-strong-light), var(--border-strong-dark));
    --text: light-dark(var(--text-light), var(--text-dark));
    --text-secondary: light-dark(var(--text-secondary-light), var(--text-secondary-dark));
    --muted: light-dark(var(--muted-light), var(--muted-dark));
    --accent: light-dark(var(--accent-light), var(--accent-dark));
    --accent-hover: light-dark(var(--accent-hover-light), var(--accent-hover-dark));
    --accent-soft: light-dark(var(--accent-soft-light), var(--accent-soft-dark));
    --accent-text: light-dark(var(--accent-text-light), var(--accent-text-dark));
    --on-accent: light-dark(var(--on-accent-light), var(--on-accent-dark));
    --ok-bg: light-dark(var(--ok-bg-light), var(--ok-bg-dark));
    --ok-text: light-dark(var(--ok-text-light), var(--ok-text-dark));
    --ok-solid: light-dark(var(--ok-solid-light), var(--ok-solid-dark));
    --warn-bg: light-dark(var(--warn-bg-light), var(--warn-bg-dark));
    --warn-text: light-dark(var(--warn-text-light), var(--warn-text-dark));
    --danger-bg: light-dark(var(--danger-bg-light), var(--danger-bg-dark));
    --danger-text: light-dark(var(--danger-text-light), var(--danger-text-dark));
    --danger-solid: light-dark(var(--danger-solid-light), var(--danger-solid-dark));
    --muted-badge-bg: light-dark(var(--muted-badge-bg-light), var(--muted-badge-bg-dark));
    --muted-badge-text: light-dark(var(--muted-badge-text-light), var(--muted-badge-text-dark));
    --makeup-bg: light-dark(var(--makeup-bg-light), var(--makeup-bg-dark));
    --makeup-text: light-dark(var(--makeup-text-light), var(--makeup-text-dark));
    --scroll-shadow: light-dark(var(--scroll-shadow-light), var(--scroll-shadow-dark));
  }
}

*, *::before, *::after { box-sizing: border-box; }

html {
  scrollbar-gutter: stable;
  scroll-padding-top: 72px;
  scroll-padding-bottom: calc(88px + env(safe-area-inset-bottom, 0px));
  accent-color: var(--accent);
  scrollbar-color: var(--border-strong) transparent;
}

html, body {
  margin: 0;
  padding: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 15px;
  line-height: 1.5;
  font-synthesis: none;
  overflow-wrap: break-word;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
  -webkit-text-size-adjust: 100%;
  -webkit-tap-highlight-color: transparent;
  overscroll-behavior-y: contain;
  caret-color: var(--accent);
}

h1, h2, h3 {
  text-wrap: balance;
}
p, li {
  text-wrap: pretty;
}

::selection {
  background: var(--accent-soft);
  color: var(--accent-text);
}

.no-transitions, .no-transitions *, .no-transitions *::before, .no-transitions *::after {
  transition: none !important;
}

a {
  color: var(--accent-text);
  text-decoration: none;
  text-underline-offset: 3px;
  overflow-wrap: break-word;
}
@media (hover: hover) and (pointer: fine) {
  a:hover { text-decoration: underline; }
}

:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  transition: none;
}

.ico { flex-shrink: 0; display: inline-block; vertical-align: middle; }
.brand-mark { color: var(--accent); flex-shrink: 0; }
.tabular { font-variant-numeric: tabular-nums; }
.mono {
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.muted { color: var(--muted); font-size: 0.875rem; }
.secondary { color: var(--text-secondary); }
.small { font-size: 0.8125rem; }
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* --- App Shell: Mobile Topbar + Bottom Nav | Desktop Persistent Rail --- */
.app-shell {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}
.content-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 25;
  background: var(--nav-bg);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border-bottom: 1px solid var(--border);
  padding-top: env(safe-area-inset-top, 0px);
}
.topbar-inner {
  max-width: 1120px;
  margin: 0 auto;
  padding: 10px max(16px, env(safe-area-inset-left, 0px));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  font-weight: 700;
  font-size: 1rem;
  letter-spacing: -0.015em;
  color: var(--text);
  white-space: nowrap;
}
.brand-sub {
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.topbar-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.sidebar {
  display: none;
}

.main-wrap {
  flex: 1;
  width: 100%;
  max-width: 1080px;
  margin: 0 auto;
  padding: 18px 16px calc(96px + env(safe-area-inset-bottom, 0px));
}

@media (min-width: 920px) {
  .topbar { display: none; }
  .bottom-nav { display: none !important; }

  .app-shell {
    flex-direction: row;
    max-width: 1360px;
    margin: 0 auto;
  }

  .sidebar {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    position: sticky;
    top: 0;
    height: 100dvh;
    width: 236px;
    flex-shrink: 0;
    padding: 20px 14px;
    background: var(--rail-bg);
    border-right: 1px solid var(--border);
  }
  .sidebar-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 10px 12px;
    color: var(--text);
    font-weight: 700;
    font-size: 1.05rem;
    letter-spacing: -0.02em;
  }
  .sidebar-date {
    padding: 0 10px 16px;
    font-size: 0.8125rem;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .sidebar-nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .rail-link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 40px;
    padding: 8px 11px;
    border-radius: var(--radius-sm);
    border: 1px solid transparent;
    color: var(--text-secondary);
    font-weight: 500;
    font-size: 0.9375rem;
    transition: background-color 120ms var(--ease-out), color 120ms var(--ease-out);
  }
  .rail-link.active {
    background: var(--surface);
    color: var(--text);
    font-weight: 600;
    box-shadow: var(--shadow-sm);
    border-color: var(--border);
  }
  .rail-link-left {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .sidebar-footer {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 12px;
    border-top: 1px solid var(--border);
  }
  .main-wrap {
    padding: 26px 32px 56px;
  }
}

@media (hover: hover) and (pointer: fine) {
  .brand:hover, .sidebar-brand:hover { text-decoration: none; }
  .rail-link:hover {
    background: var(--surface-hover);
    color: var(--text);
    text-decoration: none;
  }
  .rail-link.active:hover {
    background: var(--surface);
  }
}

/* --- Page Header & Operate Metric Strip --- */
.page-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px 16px;
  margin-bottom: 16px;
}
.page-title {
  margin: 0;
  font-size: 1.45rem;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.2;
  min-width: 0;
}
.page-subtitle {
  margin: 4px 0 0;
  font-size: 0.875rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
}
.head-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.metric-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1px;
  background: var(--border);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  overflow: hidden;
  margin-bottom: 16px;
  box-shadow: var(--shadow-sm);
}
.metric-cell {
  background: var(--surface);
  padding: 11px 14px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  color: inherit;
  transition: background-color 140ms var(--ease-out);
}
.metric-label {
  font-size: 0.76rem;
  font-weight: 500;
  color: var(--muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.metric-value {
  font-size: 1rem;
  font-weight: 700;
  color: var(--text);
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.metric-sub {
  font-size: 0.76rem;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.metric-value.is-warn { color: var(--warn-text); }
.metric-value.is-danger { color: var(--danger-text); }
.metric-value.is-ok { color: var(--ok-text); }

@media (hover: hover) and (pointer: fine) {
  a.metric-cell:hover {
    background: var(--surface-2);
    text-decoration: none;
  }
}

@media (max-width: 680px) {
  .metric-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .metric-cell {
    padding: 10px 12px;
  }
  .metric-cell:last-child {
    grid-column: 1 / -1;
  }
  .metric-value {
    font-size: 0.94rem;
  }
}
@media (max-width: 340px) {
  .metric-strip {
    grid-template-columns: 1fr;
  }
}

/* --- Progress Bar (5px crisp semantic bar) --- */
.progress-track {
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: var(--surface-2);
  overflow: hidden;
  margin-top: 4px;
}
.progress-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--accent);
  transition: width 240ms var(--ease-out);
}
.progress-fill.is-ok {
  background: var(--ok-solid);
}

/* --- Unified Top Hub: Monthly Calendar + Exam Schedule Side-by-Side --- */
.top-hub {
  display: grid;
  grid-template-columns: minmax(0, 1.32fr) minmax(300px, 1fr);
  gap: 16px;
  align-items: stretch;
  margin-bottom: 18px;
}
.top-hub > .panel {
  margin-bottom: 0;
  display: flex;
  flex-direction: column;
}
@media (max-width: 959px) {
  .top-hub {
    grid-template-columns: 1fr;
    gap: 14px;
  }
}

/* --- Monthly Calendar --- */
.cal-head-nav {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.cal-month-title {
  font-weight: 700;
  font-size: 0.96rem;
  letter-spacing: -0.015em;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.cal-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-2);
  font-size: 0.75rem;
  color: var(--text-secondary);
}
.cal-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.cal-body {
  padding: 10px 12px 12px;
}
.cal-weekdays {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 3px;
  margin-bottom: 4px;
}
.cal-dow {
  text-align: center;
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--muted);
  padding: 3px 0;
}
.cal-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 3px;
}
.cal-cell {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text);
  font-family: inherit;
  border-radius: var(--radius-sm);
  min-height: 44px;
  padding: 4px 2px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  cursor: pointer;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  transition: background-color 120ms var(--ease-out), border-color 120ms var(--ease-out), color 120ms var(--ease-out);
}
.cal-cell-num {
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.cal-cell-dots {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-height: 6px;
}
.cal-cell.is-out {
  opacity: 0.34;
}
.cal-cell.is-has-event {
  background: var(--surface-2);
}
.cal-cell.is-exam {
  background: var(--danger-bg);
  color: var(--danger-text);
  border-color: color-mix(in oklch, var(--danger-solid) 32%, transparent);
}
.cal-cell.is-exam .cal-cell-num {
  font-weight: 700;
}
.cal-cell.is-today {
  box-shadow: inset 0 0 0 1.75px var(--accent);
  color: var(--accent-text);
}
.cal-cell.is-today .cal-cell-num {
  font-weight: 700;
}
.cal-cell.is-selected {
  background: var(--text);
  color: var(--bg);
  border-color: var(--text);
  box-shadow: none;
}
.cal-cell.is-selected .day-dot-class,
.cal-cell.is-selected .day-dot-muted {
  background: var(--bg);
}
@media (hover: hover) and (pointer: fine) {
  .cal-cell:hover {
    background: var(--surface-hover);
  }
  .cal-cell.is-exam:hover {
    filter: brightness(0.96);
  }
  .cal-cell.is-selected:hover {
    background: var(--text);
  }
}

.cal-detail {
  margin-top: auto;
  border-top: 1px solid var(--border);
  background: var(--surface-2);
  padding: 12px 16px;
  border-bottom-left-radius: calc(var(--radius-lg) - 1px);
  border-bottom-right-radius: calc(var(--radius-lg) - 1px);
}
.cal-detail-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  margin-bottom: 8px;
}
.cal-detail-title {
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--text);
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.cal-detail-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 0.8125rem;
}
.cal-detail-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cal-detail-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: var(--radius-sm);
  background: var(--surface);
  border: 1px solid var(--border);
  font-size: 0.82rem;
}
.cal-detail-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

/* --- Combined Top Exam Schedule Rows (clickable to jump calendar) --- */
.exam-btn {
  appearance: none;
  width: 100%;
  text-align: left;
  border: 0;
  border-top: 1px solid var(--border);
  background: transparent;
  color: inherit;
  font-family: inherit;
  padding: 11px 16px;
  cursor: pointer;
  touch-action: manipulation;
  transition: background-color 120ms var(--ease-out);
}
.exam-btn:first-child {
  border-top: 0;
}
.exam-btn.is-active-exam {
  background: var(--danger-bg);
}
@media (hover: hover) and (pointer: fine) {
  .exam-btn:hover {
    background: var(--surface-2);
  }
  .exam-btn.is-active-exam:hover {
    background: var(--danger-bg);
  }
}

/* --- 2-Column Asymmetric Operate Dashboard Grid --- */
.dash-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.48fr) minmax(300px, 1fr);
  gap: 18px;
  align-items: start;
  margin-bottom: 18px;
}
.dash-main, .dash-rail, .dash-bottom {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.dash-bottom .panel {
  margin-bottom: 0;
}
@media (max-width: 1020px) {
  .dash-grid {
    grid-template-columns: 1fr;
    gap: 16px;
  }
}

.week-section-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 2px 2px 0;
}
.week-section-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: var(--text);
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

/* --- Pending HITL Callout Banner --- */
.hitl-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  padding: 12px 16px;
  margin-bottom: 16px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-strong);
  background: var(--warn-bg);
  color: var(--warn-text);
}
.hitl-banner-copy {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  font-size: 0.875rem;
  font-weight: 600;
}

/* --- 7-Day Week Jump Bar --- */
.week-strip {
  display: grid;
  grid-template-columns: repeat(7, minmax(64px, 1fr));
  gap: 6px;
  overflow-x: auto;
  touch-action: pan-x pan-y;
  padding-bottom: 2px;
  scrollbar-width: auto;
}
.day-chip {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-height: 54px;
  padding: 6px 4px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-secondary);
  text-align: center;
  transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), color 140ms var(--ease-out);
}
.day-chip-dow {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--muted);
}
.day-chip-num {
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--text);
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
}
.day-chip-dots {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 6px;
}
.day-dot {
  width: 5px;
  height: 5px;
  border-radius: 999px;
}
.day-dot-class { background: var(--accent); }
.day-dot-exam { background: var(--danger-solid); }
.day-dot-due { background: var(--warn-text); }
.day-dot-muted { background: var(--border-strong); }
.day-chip.is-today {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.day-chip.is-today .day-chip-dow,
.day-chip.is-today .day-chip-num {
  color: var(--accent-text);
}
.day-chip.is-quiet {
  background: var(--bg);
}
@media (hover: hover) and (pointer: fine) {
  .day-chip:hover {
    background: var(--surface-2);
    border-color: var(--border-strong);
    text-decoration: none;
  }
  .day-chip.is-today:hover {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
}

/* --- Panels & Hairline Lists (zero nested cards) --- */
.panel {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  margin-bottom: 14px;
}
.dash-main .panel,
.dash-rail .panel {
  margin-bottom: 0;
}
.panel.is-today {
  border-color: var(--accent);
}
.panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 10px;
  padding: 11px 16px;
  border-bottom: 1px solid var(--border);
}
.panel-head.clean {
  border-bottom: 0;
  padding-bottom: 6px;
}
.panel-body {
  padding: 14px 16px;
}
.panel-title {
  margin: 0;
  font-weight: 650;
  font-size: 0.9375rem;
  letter-spacing: -0.01em;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
}
.panel-link {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--accent-text);
  white-space: nowrap;
}

.row-list {
  display: flex;
  flex-direction: column;
}
.row-item {
  padding: 11px 16px;
  border-top: 1px solid var(--border);
  transition: background-color 120ms var(--ease-out);
}
.row-item:first-child { border-top: 0; }
.row-item.is-compact {
  padding: 9px 14px;
}
.row-item.is-no_class { opacity: 0.68; }
.row-item.is-no_class .item-title { text-decoration: line-through; }
.row-item.is-done { opacity: 0.62; }
.row-item.is-done .item-title { text-decoration: line-through; }

@media (hover: hover) and (pointer: fine) {
  .row-item:hover { background: var(--surface-2); }
}

/* Compact quiet day bar inside weekly schedule */
.day-quiet-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 16px;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border);
  background: transparent;
  color: var(--muted);
  font-size: 0.84rem;
}

.week-days-stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.session-grid {
  display: grid;
  grid-template-columns: 94px minmax(0, 1fr) auto;
  gap: 8px 14px;
  align-items: start;
}
.session-time {
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  color: var(--text-secondary);
  padding-top: 2px;
  font-variant-numeric: tabular-nums;
}
.item-title {
  font-weight: 600;
  font-size: 0.9375rem;
  color: var(--text);
  overflow-wrap: break-word;
}
.meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-top: 4px;
  font-size: 0.8125rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.row-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
@media (max-width: 600px) {
  .session-grid {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .session-time {
    grid-column: 1 / -1;
    padding-top: 0;
  }
}

.due-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 16px;
  border-top: 1px dashed var(--border);
  background: var(--surface-2);
  font-size: 0.84rem;
}
.due-strip:last-child {
  border-bottom-left-radius: calc(var(--radius-lg) - 1px);
  border-bottom-right-radius: calc(var(--radius-lg) - 1px);
}

/* --- Badges (semantic surface + tinted text) --- */
.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: var(--radius-xs);
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.35;
  white-space: nowrap;
  flex-shrink: 0;
}
.badge-class { background: var(--accent-soft); color: var(--accent-text); }
.badge-no_class { background: var(--muted-badge-bg); color: var(--muted-badge-text); }
.badge-self_study { background: var(--warn-bg); color: var(--warn-text); }
.badge-exam { background: var(--danger-bg); color: var(--danger-text); }
.badge-makeup { background: var(--makeup-bg); color: var(--makeup-text); }
.badge-ok { background: var(--ok-bg); color: var(--ok-text); }
.badge-warn { background: var(--warn-bg); color: var(--warn-text); }
.badge-danger { background: var(--danger-bg); color: var(--danger-text); }
.badge-muted { background: var(--muted-badge-bg); color: var(--muted-badge-text); }
.badge-today { background: var(--accent); color: var(--on-accent); }

/* --- Buttons (consistent vocabulary, 0.97 press scale, 44px touch on coarse pointer) --- */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 38px;
  padding: 0 13px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-family: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 120ms var(--ease-out);
}
.btn:not(:disabled):active {
  transform: scale(0.97);
}
.btn:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
.btn-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}
.btn-ok {
  background: var(--ok-bg);
  border-color: transparent;
  color: var(--ok-text);
}
.btn-danger {
  background: var(--danger-bg);
  border-color: transparent;
  color: var(--danger-text);
}
.btn-danger-solid {
  background: var(--danger-solid);
  border-color: var(--danger-solid);
  color: #FFFFFF;
}
.btn-ghost {
  background: transparent;
  border-color: transparent;
  color: var(--text-secondary);
  min-height: 36px;
  padding: 0 10px;
  font-weight: 500;
}
.btn-icon {
  min-width: 34px;
  width: 34px;
  min-height: 34px;
  height: 34px;
  padding: 0;
  position: relative;
}
.btn-sm {
  min-height: 32px;
  padding: 0 10px;
  font-size: 0.8125rem;
}

/* Width-locked async button swap (zero horizontal jitter) */
.btn-swap {
  display: inline-grid;
  align-items: center;
  justify-items: center;
}
.btn-swap > span {
  grid-area: 1 / 1;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.btn-swap > .swap-busy { visibility: hidden; }
.btn.is-busy .btn-swap > .swap-idle { visibility: hidden; }
.btn.is-busy .btn-swap > .swap-busy { visibility: visible; }

@media (hover: hover) and (pointer: fine) {
  .btn:hover:not(:disabled) {
    background: var(--surface-2);
    border-color: var(--border-strong);
    text-decoration: none;
  }
  .btn-primary:hover:not(:disabled) {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
  }
  .btn-ok:hover:not(:disabled) {
    filter: brightness(0.95);
  }
  .btn-danger:hover:not(:disabled) {
    background: var(--danger-solid);
    color: #FFFFFF;
  }
  .btn-danger-solid:hover:not(:disabled) {
    filter: brightness(0.92);
  }
  .btn-ghost:hover:not(:disabled) {
    background: var(--surface-hover);
    border-color: transparent;
    color: var(--text);
  }
}

@media (pointer: coarse), (max-width: 919px) {
  .btn { min-height: 44px; }
  .btn-sm { min-height: 38px; }
  .btn-icon { min-width: 40px; width: 40px; min-height: 40px; height: 40px; }
}

/* --- Week Nav & Filter Pills --- */
.week-nav-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.toolbar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.search-box {
  position: relative;
  flex: 1 1 220px;
  min-width: 0;
}
.search-box .ico {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--muted);
  pointer-events: none;
}
.search-box input {
  padding-left: 36px;
}
.filter-count-pill {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.pills {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  touch-action: pan-x pan-y;
  padding-bottom: 4px;
  margin-bottom: 14px;
  -webkit-overflow-scrolling: touch;
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 13px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-secondary);
  font-size: 0.84rem;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
  transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), color 140ms var(--ease-out);
}
.pill.active {
  background: var(--text);
  border-color: var(--text);
  color: var(--bg);
}
@media (hover: hover) and (pointer: fine) {
  .pill:hover {
    background: var(--surface-2);
    color: var(--text);
    text-decoration: none;
  }
  .pill.active:hover {
    background: var(--text);
    color: var(--bg);
  }
}
@media (pointer: coarse), (max-width: 919px) {
  .pill { min-height: 40px; }
}

.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 20px 2px 10px;
  font-size: 0.875rem;
  font-weight: 650;
  color: var(--text-secondary);
}
.dash-main .section-heading:first-child,
.dash-rail .section-heading:first-child {
  margin-top: 0;
}

/* --- Task Rows --- */
.task-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.task-check-btn {
  width: 22px;
  height: 22px;
  margin-top: 2px;
  flex-shrink: 0;
  border-radius: 6px;
  border: 1.75px solid var(--border-strong);
  background: var(--surface);
  color: transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  position: relative;
  touch-action: manipulation;
  transition: background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), color 140ms var(--ease-out), transform 120ms var(--ease-out);
}
/* Invisible 44px touch halo without bloating visual checkbox */
.task-check-btn::after {
  content: "";
  position: absolute;
  inset: -11px;
}
@media (hover: hover) and (pointer: fine) {
  .task-check-btn:hover:not(:disabled) {
    border-color: var(--accent);
  }
}
.task-check-btn:not(:disabled):active {
  transform: scale(0.92);
}
.row-item.is-done .task-check-btn {
  background: var(--ok-solid);
  border-color: var(--ok-solid);
  color: #FFFFFF;
}
.task-body { flex: 1; min-width: 0; }

/* --- Exam & Project Compact Rows --- */
.exam-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 4px 12px;
  align-items: center;
}
.sync-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1px;
  background: var(--border);
  border-bottom: 1px solid var(--border);
}
.sync-cell {
  background: var(--surface);
  padding: 10px 12px;
  min-width: 0;
}
.sync-label {
  font-size: 0.72rem;
  color: var(--muted);
}
.sync-val {
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

/* --- Scannable Tables with CSS Scroll Shadow Affordance --- */
.table-wrap {
  overflow-x: auto;
  touch-action: pan-x pan-y;
  border-bottom-left-radius: calc(var(--radius-lg) - 1px);
  border-bottom-right-radius: calc(var(--radius-lg) - 1px);
  background:
    linear-gradient(to right, var(--surface) 30%, transparent) left / 2.2rem 100% no-repeat local,
    linear-gradient(to left, var(--surface) 30%, transparent) right / 2.2rem 100% no-repeat local,
    radial-gradient(farthest-side at 0 50%, var(--scroll-shadow), transparent) left / 0.75rem 100% no-repeat scroll,
    radial-gradient(farthest-side at 100% 50%, var(--scroll-shadow), transparent) right / 0.75rem 100% no-repeat scroll,
    var(--surface);
}
.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
}
.data-table th, .data-table td {
  text-align: left;
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}
.data-table tbody tr:last-child td {
  border-bottom: 0;
}
.data-table th {
  color: var(--muted);
  font-weight: 600;
  font-size: 0.78rem;
  white-space: nowrap;
}
.data-table th.num, .data-table td.num {
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.data-table td:last-child a {
  white-space: nowrap;
}
@media (hover: hover) and (pointer: fine) {
  .data-table tbody tr:hover {
    background: var(--surface-2);
  }
}

.diff-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
}
.diff-table th, .diff-table td {
  text-align: left;
  padding: 9px 10px;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}
.diff-table tbody tr:last-child td {
  border-bottom: 0;
}
.diff-table th {
  color: var(--muted);
  font-weight: 600;
  font-size: 0.78rem;
  white-space: nowrap;
}
.diff-before {
  color: var(--danger-text);
  text-decoration: line-through;
  opacity: 0.85;
}
.diff-after {
  color: var(--ok-text);
  font-weight: 600;
}

/* --- Forms & Smooth Native Disclosures --- */
details.disclosure {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  margin-bottom: 14px;
}
.dash-main details.disclosure,
.dash-rail details.disclosure {
  margin-bottom: 0;
}
details.disclosure > summary {
  cursor: pointer;
  list-style: none;
  padding: 12px 16px;
  font-weight: 600;
  font-size: 0.9375rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  user-select: none;
  -webkit-user-select: none;
}
details.disclosure > summary::-webkit-details-marker { display: none; }
details.disclosure > summary .chev {
  color: var(--muted);
  transition: transform 180ms var(--ease-out);
}
details.disclosure[open] > summary {
  border-bottom: 1px solid var(--border);
}
details.disclosure[open] > summary .chev {
  transform: rotate(180deg);
}
details.disclosure::details-content {
  interpolate-size: allow-keywords;
  overflow: clip;
  contain: layout;
}
details.disclosure:not([open])::details-content {
  block-size: 0;
}
@media (prefers-reduced-motion: no-preference) {
  details.disclosure::details-content {
    transition: block-size 220ms var(--ease-out), content-visibility 220ms allow-discrete;
  }
}
.disclosure-body {
  padding: 14px 16px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.form-full { grid-column: 1 / -1; }
@media (max-width: 560px) {
  .form-grid { grid-template-columns: 1fr; }
}

label.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--text-secondary);
}
input, select, textarea {
  min-height: 40px;
  padding: 8px 11px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font-size: 0.9375rem;
  font-family: inherit;
  width: 100%;
  transition: border-color 140ms var(--ease-out), background-color 140ms var(--ease-out);
}
input:focus, select:focus, textarea:focus {
  background: var(--surface);
  border-color: var(--accent);
}
input:not([type="range"]):user-invalid,
select:user-invalid,
textarea:user-invalid {
  border-color: var(--danger-solid);
}
input::placeholder, textarea::placeholder {
  color: var(--muted);
}
textarea { min-height: 76px; resize: vertical; }
/* Prevent iOS Safari auto-zoom on touch inputs */
@media (pointer: coarse), (max-width: 919px) {
  input, select, textarea {
    font-size: 16px;
    min-height: 44px;
  }
}

.notice-box {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  font-size: 0.84rem;
  font-weight: 500;
  margin-bottom: 12px;
}
.notice-warn { background: var(--warn-bg); color: var(--warn-text); }
.notice-danger { background: var(--danger-bg); color: var(--danger-text); }
.notice-ok { background: var(--ok-bg); color: var(--ok-text); }

.action-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.utility-output {
  margin-top: 12px;
  padding: 12px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  border: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.empty-state {
  padding: 20px 16px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  color: var(--muted);
  font-size: 0.875rem;
}

/* --- Native Modal Dialog (top-layer, overscroll contained, @starting-style enter/exit) --- */
dialog.modal {
  width: min(520px, calc(100vw - 24px));
  max-height: calc(100dvh - 32px);
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-lg);
  overflow: auto;
  opacity: 0;
  transform: translateY(8px) scale(0.97);
  transition:
    opacity 160ms var(--ease-out),
    transform 160ms var(--ease-out),
    display 160ms allow-discrete,
    overlay 160ms allow-discrete;
}
dialog.modal:modal {
  overscroll-behavior: contain;
}
dialog.modal[open] {
  opacity: 1;
  transform: translateY(0) scale(1);
  transition:
    opacity 220ms var(--ease-out),
    transform 220ms var(--ease-out),
    display 220ms allow-discrete,
    overlay 220ms allow-discrete;
}
@starting-style {
  dialog.modal[open] {
    opacity: 0;
    transform: translateY(8px) scale(0.97);
  }
}
dialog.modal::backdrop {
  background: oklch(14% 0.004 85 / 0.56);
  backdrop-filter: blur(3px);
  overflow: hidden;
  overscroll-behavior: contain;
  opacity: 0;
  transition: opacity 160ms var(--ease-out), display 160ms allow-discrete, overlay 160ms allow-discrete;
}
dialog.modal[open]::backdrop {
  opacity: 1;
  transition: opacity 220ms var(--ease-out), display 220ms allow-discrete, overlay 220ms allow-discrete;
}
@starting-style {
  dialog.modal[open]::backdrop {
    opacity: 0;
  }
}
@media (max-width: 560px) {
  dialog.modal {
    width: 100vw;
    max-width: 100vw;
    margin: auto 0 0;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    border-bottom: 0;
    padding-bottom: env(safe-area-inset-bottom, 0px);
    transform: translateY(18px);
  }
  @starting-style {
    dialog.modal[open] {
      opacity: 0;
      transform: translateY(18px);
    }
  }
}

/* --- Toast with optional Undo button --- */
.toast {
  position: fixed;
  left: 50%;
  bottom: calc(84px + env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%) translateY(8px) scale(0.97);
  background: var(--text);
  color: var(--bg);
  padding: 9px 14px;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 600;
  z-index: 60;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  max-width: min(92vw, 480px);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  box-shadow: var(--shadow-lg);
  transition:
    opacity 180ms var(--ease-out),
    transform 180ms var(--ease-out),
    visibility 180ms var(--ease-out);
}
.toast.show {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transform: translateX(-50%) translateY(0) scale(1);
}
.toast-undo {
  background: transparent;
  border: 1px solid currentColor;
  color: inherit;
  border-radius: 999px;
  padding: 3px 10px;
  font-family: inherit;
  font-size: 0.8125rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
@media (min-width: 920px) {
  .toast { bottom: 28px; }
}

/* --- Mobile Bottom Navigation (4 concise destinations) --- */
.bottom-nav {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 30;
  background: var(--nav-bg);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border-top: 1px solid var(--border);
  padding: 6px max(8px, env(safe-area-inset-left, 0px)) calc(8px + env(safe-area-inset-bottom, 0px)) max(8px, env(safe-area-inset-right, 0px));
  user-select: none;
  -webkit-user-select: none;
}
.bottom-nav-inner {
  max-width: 680px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
}
.nav-tab {
  position: relative;
  min-height: 48px;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  color: var(--muted);
  font-size: 0.75rem;
  font-weight: 600;
  transition: background-color 140ms var(--ease-out), color 140ms var(--ease-out);
}
.nav-tab.active {
  background: var(--accent-soft);
  color: var(--accent-text);
}
@media (hover: hover) and (pointer: fine) {
  .nav-tab:hover { text-decoration: none; color: var(--text); }
}
.nav-badge {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--danger-solid);
  color: #FFFFFF;
  font-size: 0.72rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.bottom-nav .nav-badge {
  position: absolute;
  top: 4px;
  right: calc(50% - 24px);
}

/* --- Auth Shell --- */
.auth-shell {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: calc(24px + env(safe-area-inset-top, 0px)) 16px calc(24px + env(safe-area-inset-bottom, 0px));
}
.auth-card {
  width: 100%;
  max-width: 400px;
}
.app-icon-hero {
  width: 68px;
  height: 68px;
  border-radius: 16px;
  display: block;
  box-shadow: var(--shadow-lg);
}

/* --- Accessibility: Reduced Motion, Reduced Transparency, Forced Colors --- */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .btn:not(:disabled):active,
  .task-check-btn:not(:disabled):active {
    transform: none;
  }
}

@media (prefers-reduced-transparency: reduce) {
  .topbar, .bottom-nav {
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    background: var(--bg);
  }
  dialog.modal::backdrop {
    backdrop-filter: none;
    background: rgba(0, 0, 0, 0.72);
  }
}

@media (forced-colors: active) {
  .panel, .metric-strip, .day-chip, .btn, .badge, dialog.modal {
    border: 1px solid CanvasText;
    box-shadow: none;
  }
  .progress-fill {
    background: Highlight;
  }
}
`;

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('studyos_theme');if(t==='dark'||t==='light'){document.documentElement.setAttribute('data-theme',t);var m=document.querySelector('meta[name="theme-color"][data-dynamic]');if(m)m.setAttribute('content',t==='dark'?'#121210':'#F6F5F1');}}catch(e){}})();`;

const SUN_SVG_JSON = JSON.stringify(icons.sun(16));
const MOON_SVG_JSON = JSON.stringify(icons.moon(16));

const SHELL_RUNTIME_SCRIPT = `
var __SUN_SVG = ${SUN_SVG_JSON};
var __MOON_SVG = ${MOON_SVG_JSON};
function resolveIsDark() {
  var cur = document.documentElement.getAttribute('data-theme');
  if (cur === 'dark') return true;
  if (cur === 'light') return false;
  return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}
function syncThemeUi() {
  var dark = resolveIsDark();
  var m = document.querySelector('meta[name="theme-color"][data-dynamic]');
  if (m) m.setAttribute('content', dark ? '#121210' : '#F6F5F1');
  document.querySelectorAll('[data-toggle-theme]').forEach(function (btn) {
    var icoSlot = btn.querySelector('[data-theme-ico]');
    var lblSlot = btn.querySelector('[data-theme-label]');
    if (icoSlot) icoSlot.innerHTML = dark ? __SUN_SVG : __MOON_SVG;
    if (lblSlot) lblSlot.textContent = dark ? 'โหมดสว่าง' : 'โหมดมืด';
    btn.setAttribute('aria-label', dark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด');
  });
}
function showToast(msg, opts) {
  var el = document.getElementById('toast');
  if (!el) return;
  el.textContent = '';
  var span = document.createElement('span');
  span.textContent = msg;
  el.appendChild(span);
  var duration = (opts && opts.durationMs) || (opts && opts.onUndo ? 8000 : 2800);
  if (opts && typeof opts.onUndo === 'function') {
    var undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'toast-undo';
    undoBtn.textContent = opts.undoLabel || 'เลิกทำ';
    undoBtn.addEventListener('click', function () {
      clearTimeout(window.__toastTimer);
      el.classList.remove('show');
      opts.onUndo();
    });
    el.appendChild(undoBtn);
  }
  el.classList.add('show');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(function () { el.classList.remove('show'); }, duration);
}
function toggleTheme() {
  var root = document.documentElement;
  var next = resolveIsDark() ? 'light' : 'dark';
  root.classList.add('no-transitions');
  root.setAttribute('data-theme', next);
  try { localStorage.setItem('studyos_theme', next); } catch (e) {}
  syncThemeUi();
  void root.offsetHeight;
  requestAnimationFrame(function () { root.classList.remove('no-transitions'); });
  showToast(next === 'dark' ? 'เปลี่ยนเป็นโหมดมืดแล้ว' : 'เปลี่ยนเป็นโหมดสว่างแล้ว');
}
function updatePendingBadges(delta) {
  var els = document.querySelectorAll('[data-pending-badge]');
  els.forEach(function (el) {
    var next = Math.max(0, Number(el.textContent || '0') + delta);
    el.textContent = String(next);
    el.style.display = next > 0 ? 'inline-flex' : 'none';
  });
}
async function apiPost(url, payload) {
  var res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {})
  });
  var data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || data.error || ('HTTP ' + res.status));
  }
  return data;
}
function armTwoStepButton(btn, label) {
  if (btn.getAttribute('data-armed') === '1') {
    if (btn.__armTimer) { clearTimeout(btn.__armTimer); btn.__armTimer = null; }
    btn.removeAttribute('data-armed');
    return true;
  }
  btn.__origHtml = btn.innerHTML;
  btn.__origClass = btn.className;
  btn.setAttribute('data-armed', '1');
  btn.classList.remove('btn-ghost', 'btn-icon');
  btn.classList.add('btn-danger', 'btn-sm');
  btn.textContent = label || 'ยืนยันลบ?';
  btn.__armTimer = setTimeout(function () {
    if (btn.isConnected && btn.getAttribute('data-armed') === '1') {
      btn.removeAttribute('data-armed');
      btn.className = btn.__origClass;
      btn.innerHTML = btn.__origHtml;
    }
  }, 4000);
  return false;
}
function confirmDestructive(opts) {
  return new Promise(function (resolve) {
    var dlg = document.getElementById('confirm-dialog');
    if (!dlg) { resolve(true); return; }
    var titleEl = document.getElementById('confirm-dialog-title');
    var bodyEl = document.getElementById('confirm-dialog-body');
    var okBtn = document.getElementById('confirm-dialog-ok');
    if (titleEl) titleEl.textContent = opts.title || 'ยืนยันการดำเนินการ';
    if (bodyEl) bodyEl.textContent = opts.body || '';
    if (okBtn) okBtn.textContent = opts.confirmLabel || 'ยืนยันลบ';
    function onClose() {
      var accepted = dlg.returnValue === 'confirm';
      dlg.returnValue = '';
      dlg.removeEventListener('close', onClose);
      resolve(accepted);
    }
    dlg.addEventListener('close', onClose);
    dlg.showModal();
  });
}
/* Progressive light-dismiss fallback when <dialog closedby="any"> is unsupported */
if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
  document.addEventListener('pointerdown', function (e) {
    var d = e.target;
    if (d && d.tagName === 'DIALOG' && d.getAttribute('closedby') === 'any' && d.open) {
      var r = d.getBoundingClientRect();
      d.__outDown = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    }
  });
  document.addEventListener('pointerup', function (e) {
    var d = e.target;
    if (d && d.tagName === 'DIALOG' && d.getAttribute('closedby') === 'any' && d.open && d.__outDown) {
      var r = d.getBoundingClientRect();
      var out = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      d.__outDown = false;
      if (out) d.close();
    }
  });
}
document.addEventListener('click', function (ev) {
  var tbtn = ev.target.closest('[data-toggle-theme]');
  if (tbtn) { toggleTheme(); }
});
if (window.matchMedia) {
  var mq = window.matchMedia('(prefers-color-scheme: dark)');
  if (mq.addEventListener) mq.addEventListener('change', syncThemeUi);
}
syncThemeUi();
`;

const PWA_HEAD_TAGS = `  <meta name="color-scheme" content="light dark">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/favicon.ico" sizes="32x32" type="image/png">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
  <meta name="application-name" content="StudyOS">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="StudyOS">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="theme-color" content="#F6F5F1" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#121210" media="(prefers-color-scheme: dark)">
  <meta name="theme-color" content="#121210" data-dynamic>`;

const FONT_LINKS = `  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">`;

const CONFIRM_DIALOG_HTML = `<dialog class="modal" id="confirm-dialog" closedby="any" aria-labelledby="confirm-dialog-title">
  <div class="panel-head">
    <h1 class="panel-title" id="confirm-dialog-title">ยืนยันการลบ</h1>
    <button type="button" class="btn btn-ghost btn-icon" onclick="document.getElementById('confirm-dialog').close()" aria-label="ปิดหน้าต่าง">${icons.x(16)}</button>
  </div>
  <form method="dialog" class="panel-body">
    <p id="confirm-dialog-body" class="secondary" style="margin:0 0 16px;font-size:0.9rem"></p>
    <div class="action-row" style="justify-content:flex-end;margin-top:0">
      <button type="submit" value="cancel" class="btn" autofocus>ยกเลิก</button>
      <button type="submit" value="confirm" id="confirm-dialog-ok" class="btn btn-danger-solid">ยืนยันลบ</button>
    </div>
  </form>
</dialog>`;

export function renderLayout(options: LayoutOptions): string {
  const pageTitle = options.rawTitle
    ? options.title
    : `${options.title} — StudyOS`;
  const badgeStyle =
    options.pendingProposalsCount > 0 ? "" : ' style="display:none"';
  const primaryBadgeHtml = `<span class="nav-badge" data-pending-badge${badgeStyle} id="nav-pending-badge">${escapeHtml(options.pendingProposalsCount)}</span>`;
  const mirrorBadgeHtml = `<span class="nav-badge" data-pending-badge${badgeStyle}>${escapeHtml(options.pendingProposalsCount)}</span>`;

  if (!options.authenticated) {
    return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
  <title>${escapeHtml(pageTitle)}</title>
${PWA_HEAD_TAGS}
${FONT_LINKS}
  <script>${THEME_INIT_SCRIPT}</script>
  <style>${STYLES}</style>
</head>
<body>
<main class="auth-shell">
  <div class="auth-card">
    ${options.bodyHtml}
  </div>
</main>
<div id="toast" class="toast" role="status" aria-live="polite"></div>
<script>${SHELL_RUNTIME_SCRIPT}${options.scriptJs ?? ""}</script>
</body>
</html>`;
  }

  const sidebar = `<aside class="sidebar" aria-label="Primary navigation">
  <div>
    <a href="/" class="sidebar-brand">${icons.brand(22)}<span>StudyOS</span></a>
    <div class="sidebar-date">Bangkok (+07) ${escapeHtml(options.todayLabel)}</div>
    <nav class="sidebar-nav">
      <a href="/" class="rail-link${options.activeTab === "week" ? " active" : ""}"${options.activeTab === "week" ? ' aria-current="page"' : ""}>
        <span class="rail-link-left">${icons.calendar(17)}<span>ภาพรวม</span></span>
      </a>
      <a href="/tasks" class="rail-link${options.activeTab === "tasks" ? " active" : ""}"${options.activeTab === "tasks" ? ' aria-current="page"' : ""}>
        <span class="rail-link-left">${icons.checkSquare(17)}<span>งานและเตือน</span></span>
      </a>
      <a href="/courses" class="rail-link${options.activeTab === "courses" ? " active" : ""}"${options.activeTab === "courses" ? ' aria-current="page"' : ""}>
        <span class="rail-link-left">${icons.bookOpen(17)}<span>วิชาและโปรเจกต์</span></span>
      </a>
      <a href="/proposals" class="rail-link${options.activeTab === "proposals" ? " active" : ""}"${options.activeTab === "proposals" ? ' aria-current="page"' : ""}>
        <span class="rail-link-left">${icons.inbox(17)}<span>อนุมัติ</span></span>
        ${mirrorBadgeHtml}
      </a>
    </nav>
  </div>
  <div class="sidebar-footer">
    <button type="button" class="btn btn-ghost" style="justify-content:flex-start" data-toggle-theme>
      <span data-theme-ico>${icons.moon(16)}</span><span data-theme-label>สลับธีมสี</span>
    </button>
    <form method="POST" action="/logout" style="margin:0">
      <button type="submit" class="btn btn-ghost" style="width:100%;justify-content:flex-start">
        ${icons.logOut(16)}<span>ออกจากระบบ</span>
      </button>
    </form>
  </div>
</aside>`;

  const topbar = `<header class="topbar">
  <div class="topbar-inner">
    <a href="/" class="brand">${icons.brand(20)}<span>StudyOS</span><span class="brand-sub">${escapeHtml(options.todayLabel)}</span></a>
    <div class="topbar-actions">
      <button type="button" class="btn btn-ghost btn-icon" data-toggle-theme aria-label="สลับธีมสว่างหรือมืด"><span data-theme-ico>${icons.moon(16)}</span></button>
      <form method="POST" action="/logout" style="margin:0">
        <button type="submit" class="btn btn-ghost btn-icon" aria-label="ออกจากระบบ">${icons.logOut(16)}</button>
      </form>
    </div>
  </div>
</header>`;

  const bottomNav = `<nav class="bottom-nav" aria-label="Mobile navigation">
  <div class="bottom-nav-inner">
    <a href="/" class="nav-tab${options.activeTab === "week" ? " active" : ""}"${options.activeTab === "week" ? ' aria-current="page"' : ""}>
      ${icons.calendar(19)}
      <span>ภาพรวม</span>
    </a>
    <a href="/tasks" class="nav-tab${options.activeTab === "tasks" ? " active" : ""}"${options.activeTab === "tasks" ? ' aria-current="page"' : ""}>
      ${icons.checkSquare(19)}
      <span>งาน</span>
    </a>
    <a href="/courses" class="nav-tab${options.activeTab === "courses" ? " active" : ""}"${options.activeTab === "courses" ? ' aria-current="page"' : ""}>
      ${icons.bookOpen(19)}
      <span>วิชา</span>
    </a>
    <a href="/proposals" class="nav-tab${options.activeTab === "proposals" ? " active" : ""}"${options.activeTab === "proposals" ? ' aria-current="page"' : ""}>
      ${icons.inbox(19)}
      <span>อนุมัติ</span>
      ${primaryBadgeHtml}
    </a>
  </div>
</nav>`;

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
  <title>${escapeHtml(pageTitle)}</title>
${PWA_HEAD_TAGS}
${FONT_LINKS}
  <script>${THEME_INIT_SCRIPT}</script>
  <style>${STYLES}</style>
</head>
<body>
<div class="app-shell">
  ${sidebar}
  <div class="content-col">
    ${topbar}
    <main class="main-wrap">
      ${options.bodyHtml}
    </main>
  </div>
</div>
${CONFIRM_DIALOG_HTML}
<div id="toast" class="toast" role="status" aria-live="polite"></div>
${bottomNav}
<script>${SHELL_RUNTIME_SCRIPT}${options.scriptJs ?? ""}</script>
</body>
</html>`;
}
