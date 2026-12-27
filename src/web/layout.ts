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
  --font-sans: "IBM Plex Sans Thai", "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;

  /* Warm Archival Paper — Light */
  --bg: #F6F5F1;
  --surface: #FFFFFF;
  --surface-2: #EFEDE7;
  --surface-hover: #E7E4DC;
  --rail-bg: #F1EFE9;
  --nav-bg: rgba(246, 245, 241, 0.9);
  --border: #E2DFD7;
  --border-strong: #CCC8BD;
  --text: #161614;
  --text-secondary: #4E4D47;
  --muted: #6C6A62;

  /* Brand & Semantic */
  --accent: #1D4ED8;
  --accent-hover: #1E40AF;
  --accent-soft: #EBF1FE;
  --accent-text: #1E3A8A;
  --on-accent: #FFFFFF;

  --ok-bg: #E7F6EC;
  --ok-text: #14532D;
  --warn-bg: #FEF3D6;
  --warn-text: #7C3E08;
  --danger-bg: #FDE8E8;
  --danger-text: #991B1B;
  --danger-solid: #B91C1C;
  --muted-badge-bg: #EAE7DF;
  --muted-badge-text: #525049;
  --makeup-bg: #EFE9FE;
  --makeup-text: #5B21B6;

  --shadow-sm: 0 1px 2px rgba(22, 22, 20, 0.04);
  --shadow-lg: 0 16px 40px rgba(22, 22, 20, 0.14);
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 14px;
  --ease-out: cubic-bezier(0.2, 0, 0, 1);
}

:root[data-theme="dark"] {
  --bg: #111110;
  --surface: #191917;
  --surface-2: #22221F;
  --surface-hover: #2B2B27;
  --rail-bg: #151513;
  --nav-bg: rgba(17, 17, 16, 0.92);
  --border: #2B2B27;
  --border-strong: #3E3E38;
  --text: #F2F1EC;
  --text-secondary: #BEBCB4;
  --muted: #939188;

  --accent: #5B8DEF;
  --accent-hover: #739FF2;
  --accent-soft: rgba(91, 141, 239, 0.16);
  --accent-text: #A5C4FA;
  --on-accent: #0B1221;

  --ok-bg: rgba(34, 197, 94, 0.16);
  --ok-text: #86EFAC;
  --warn-bg: rgba(245, 158, 11, 0.18);
  --warn-text: #FCD34D;
  --danger-bg: rgba(239, 68, 68, 0.18);
  --danger-text: #FCA5A5;
  --danger-solid: #DC2626;
  --muted-badge-bg: #252521;
  --muted-badge-text: #A09E95;
  --makeup-bg: rgba(167, 139, 250, 0.18);
  --makeup-text: #D4C5FE;

  --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.25);
  --shadow-lg: 0 20px 48px rgba(0, 0, 0, 0.55);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #111110;
    --surface: #191917;
    --surface-2: #22221F;
    --surface-hover: #2B2B27;
    --rail-bg: #151513;
    --nav-bg: rgba(17, 17, 16, 0.92);
    --border: #2B2B27;
    --border-strong: #3E3E38;
    --text: #F2F1EC;
    --text-secondary: #BEBCB4;
    --muted: #939188;

    --accent: #5B8DEF;
    --accent-hover: #739FF2;
    --accent-soft: rgba(91, 141, 239, 0.16);
    --accent-text: #A5C4FA;
    --on-accent: #0B1221;

    --ok-bg: rgba(34, 197, 94, 0.16);
    --ok-text: #86EFAC;
    --warn-bg: rgba(245, 158, 11, 0.18);
    --warn-text: #FCD34D;
    --danger-bg: rgba(239, 68, 68, 0.18);
    --danger-text: #FCA5A5;
    --danger-solid: #DC2626;
    --muted-badge-bg: #252521;
    --muted-badge-text: #A09E95;
    --makeup-bg: rgba(167, 139, 250, 0.18);
    --makeup-text: #D4C5FE;

    --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.25);
    --shadow-lg: 0 20px 48px rgba(0, 0, 0, 0.55);
  }
}

*, *::before, *::after { box-sizing: border-box; }

html, body {
  margin: 0;
  padding: 0;
  overflow-x: clip;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 15px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
  -webkit-text-size-adjust: 100%;
  -webkit-tap-highlight-color: transparent;
  overscroll-behavior-y: contain;
  caret-color: var(--accent);
  scrollbar-color: var(--border-strong) transparent;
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
}
a:hover { text-decoration: underline; }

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

.topbar {
  position: sticky;
  top: 0;
  z-index: 25;
  background: var(--nav-bg);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border-bottom: 1px solid var(--border);
  padding-top: env(safe-area-inset-top);
}
.topbar-inner {
  max-width: 1040px;
  margin: 0 auto;
  padding: 10px 16px;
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
}
.brand:hover { text-decoration: none; }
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
  max-width: 820px;
  margin: 0 auto;
  padding: 18px 16px calc(96px + env(safe-area-inset-bottom));
}

@media (min-width: 920px) {
  .topbar { display: none; }
  .bottom-nav { display: none !important; }

  .app-shell {
    flex-direction: row;
    max-width: 1240px;
    margin: 0 auto;
  }

  .sidebar {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    position: sticky;
    top: 0;
    height: 100dvh;
    width: 232px;
    flex-shrink: 0;
    padding: 20px 14px;
    background: var(--rail-bg);
    border-right: 1px solid var(--border);
  }
  .sidebar-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 10px 16px;
    color: var(--text);
    font-weight: 700;
    font-size: 1.05rem;
    letter-spacing: -0.02em;
  }
  .sidebar-brand:hover { text-decoration: none; }
  .sidebar-date {
    padding: 0 10px 14px;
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
    color: var(--text-secondary);
    font-weight: 500;
    font-size: 0.9375rem;
    transition: background-color 150ms var(--ease-out), color 150ms var(--ease-out);
  }
  .rail-link:hover {
    background: var(--surface-hover);
    color: var(--text);
    text-decoration: none;
  }
  .rail-link.active {
    background: var(--surface);
    color: var(--text);
    font-weight: 600;
    box-shadow: var(--shadow-sm);
    border: 1px solid var(--border);
  }
  .rail-link-left {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .sidebar-footer {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 12px;
    border-top: 1px solid var(--border);
  }
  .main-wrap {
    max-width: 960px;
    padding: 28px 36px 56px;
  }
}

/* --- Page Header & Summary Strip --- */
.page-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}
.page-title {
  margin: 0;
  font-size: 1.45rem;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.2;
  overflow-wrap: break-word;
  min-width: 0;
}
.page-subtitle {
  margin: 3px 0 0;
  font-size: 0.875rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.head-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.status-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1px;
  background: var(--border);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  overflow: hidden;
  margin-bottom: 18px;
}
.status-cell {
  background: var(--surface);
  padding: 12px 14px;
  min-width: 0;
}
.status-label {
  font-size: 0.8125rem;
  color: var(--muted);
  margin-bottom: 2px;
}
.status-value {
  font-size: 1rem;
  font-weight: 700;
  color: var(--text);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
@media (max-width: 560px) {
  .status-strip {
    grid-template-columns: 1fr;
  }
  .status-cell {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
  }
  .status-label { margin-bottom: 0; }
}

/* --- Surface & Hairline Lists (zero nested cards) --- */
.panel {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  margin-bottom: 14px;
}
.panel.is-today {
  border-color: var(--accent);
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
}
.panel-head.clean {
  border-bottom: 0;
  padding-bottom: 8px;
}
.panel-body {
  padding: 14px 16px;
}
.panel-title {
  font-weight: 650;
  font-size: 0.95rem;
  letter-spacing: -0.01em;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.row-list {
  display: flex;
  flex-direction: column;
}
.row-item {
  padding: 12px 16px;
  border-top: 1px solid var(--border);
  transition: background-color 140ms var(--ease-out);
}
.row-item:first-child { border-top: 0; }
.row-item:hover { background: var(--surface-2); }
.row-item.is-no_class { opacity: 0.66; }
.row-item.is-no_class .item-title { text-decoration: line-through; }
.row-item.is-done { opacity: 0.62; }
.row-item.is-done .item-title { text-decoration: line-through; }

.session-grid {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) auto;
  gap: 10px 14px;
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
  word-break: break-word;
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
  padding: 10px 16px;
  border-top: 1px dashed var(--border);
  background: var(--surface-2);
  font-size: 0.875rem;
}
.due-strip:last-child {
  border-bottom-left-radius: calc(var(--radius-lg) - 1px);
  border-bottom-right-radius: calc(var(--radius-lg) - 1px);
}

/* --- Badges (semantic surface + tinted text, sentence/short label) --- */
.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.35;
  white-space: nowrap;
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

/* --- Buttons (consistent vocabulary, 0.96 press scale, 44px touch on mobile) --- */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 40px;
  padding: 0 14px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-family: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  touch-action: manipulation;
  text-decoration: none;
  transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out), color 150ms var(--ease-out), transform 150ms var(--ease-out);
}
.btn:hover:not(:disabled) {
  background: var(--surface-2);
  border-color: var(--border-strong);
  text-decoration: none;
}
.btn:not(:disabled):active {
  transform: scale(0.96);
}
.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.btn-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}
.btn-primary:hover:not(:disabled) {
  background: var(--accent-hover);
  border-color: var(--accent-hover);
}
.btn-ok {
  background: var(--ok-bg);
  border-color: transparent;
  color: var(--ok-text);
}
.btn-ok:hover:not(:disabled) {
  filter: brightness(0.96);
}
.btn-danger {
  background: var(--danger-bg);
  border-color: transparent;
  color: var(--danger-text);
}
.btn-danger:hover:not(:disabled) {
  background: var(--danger-solid);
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
.btn-ghost:hover:not(:disabled) {
  background: var(--surface-hover);
  border-color: transparent;
  color: var(--text);
}
.btn-icon {
  min-width: 36px;
  width: 36px;
  min-height: 36px;
  height: 36px;
  padding: 0;
}
.btn-sm {
  min-height: 32px;
  padding: 0 10px;
  font-size: 0.8125rem;
}
@media (max-width: 919px) {
  .btn { min-height: 44px; }
  .btn-sm { min-height: 36px; }
  .btn-icon { min-width: 40px; width: 40px; min-height: 40px; height: 40px; }
}

/* --- Week Nav & Filter Pills --- */
.week-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 16px;
}
.week-nav-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.toolbar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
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

.pills {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 4px;
  margin-bottom: 14px;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.pills::-webkit-scrollbar { display: none; }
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
  transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out), color 150ms var(--ease-out);
}
.pill:hover {
  background: var(--surface-2);
  color: var(--text);
  text-decoration: none;
}
.pill.active {
  background: var(--text);
  border-color: var(--text);
  color: var(--bg);
}
@media (max-width: 919px) {
  .pill { min-height: 40px; }
}

.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 22px 2px 10px;
  font-size: 0.875rem;
  font-weight: 650;
  color: var(--text-secondary);
}

/* --- Task Rows --- */
.task-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.task-check-btn {
  width: 24px;
  height: 24px;
  margin-top: 1px;
  flex-shrink: 0;
  border-radius: 7px;
  border: 1.75px solid var(--border-strong);
  background: var(--surface);
  color: transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  position: relative;
  transition: background-color 150ms var(--ease-out), border-color 150ms var(--ease-out), color 150ms var(--ease-out), transform 150ms var(--ease-out);
}
/* Invisible 44px touch halo without bloating visual checkbox */
.task-check-btn::after {
  content: "";
  position: absolute;
  inset: -10px;
}
.task-check-btn:hover:not(:disabled) {
  border-color: var(--accent);
}
.task-check-btn:not(:disabled):active {
  transform: scale(0.92);
}
.row-item.is-done .task-check-btn {
  background: var(--ok-text);
  border-color: var(--ok-text);
  color: var(--surface);
}
.task-body { flex: 1; min-width: 0; }

/* --- Forms & Collapsible Panels --- */
details.disclosure {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  margin-bottom: 14px;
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
}
details.disclosure > summary::-webkit-details-marker { display: none; }
details.disclosure[open] > summary {
  border-bottom: 1px solid var(--border);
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
  transition: border-color 150ms var(--ease-out), background-color 150ms var(--ease-out);
}
input:focus, select:focus, textarea:focus {
  background: var(--surface);
  border-color: var(--accent);
}
input::placeholder, textarea::placeholder {
  color: var(--muted);
}
textarea { min-height: 76px; resize: vertical; }
@media (max-width: 919px) {
  input, select { min-height: 44px; }
}

/* --- Tables & Diff --- */
.table-wrap { overflow-x: auto; }
.diff-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
}
.diff-table th, .diff-table td {
  text-align: left;
  padding: 9px 8px;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}
.diff-table th {
  color: var(--muted);
  font-weight: 600;
  font-size: 0.8125rem;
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
  word-break: break-word;
}

/* --- Native Dialog (used only for focused multi-field edits) --- */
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
}
dialog.modal::backdrop {
  background: rgba(17, 17, 16, 0.56);
  backdrop-filter: blur(3px);
}
dialog.modal[open] {
  animation: modal-in 220ms var(--ease-out);
}
@keyframes modal-in {
  from { opacity: 0; transform: translateY(8px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

/* --- Toast --- */
.toast {
  position: fixed;
  left: 50%;
  bottom: calc(84px + env(safe-area-inset-bottom));
  transform: translateX(-50%) translateY(8px) scale(0.97);
  background: var(--text);
  color: var(--bg);
  padding: 10px 16px;
  border-radius: 999px;
  font-size: 0.875rem;
  font-weight: 600;
  z-index: 50;
  opacity: 0;
  pointer-events: none;
  max-width: 90vw;
  text-align: center;
  box-shadow: var(--shadow-lg);
  transition: opacity 180ms var(--ease-out), transform 180ms var(--ease-out);
}
.toast.show {
  opacity: 1;
  transform: translateX(-50%) translateY(0) scale(1);
}
@media (min-width: 920px) {
  .toast { bottom: 28px; }
}

/* --- Mobile Bottom Navigation (4 concise destinations, iOS native glass bar) --- */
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
  padding: 6px 8px calc(8px + env(safe-area-inset-bottom));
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
  transition: background-color 150ms var(--ease-out), color 150ms var(--ease-out);
}
.nav-tab:hover { text-decoration: none; color: var(--text); }
.nav-tab.active {
  background: var(--accent-soft);
  color: var(--accent-text);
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

/* --- Auth Shell (iOS Standalone safe-area aware) --- */
.auth-shell {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: calc(24px + env(safe-area-inset-top)) 16px calc(24px + env(safe-area-inset-bottom));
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

/* --- Reduced Motion Support (always gate travel/scale) --- */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  .btn:not(:disabled):active { transform: scale(0.96); }
}
`;

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('studyos_theme');if(t==='dark'||t==='light'){document.documentElement.setAttribute('data-theme',t);var m=document.querySelector('meta[name="theme-color"][data-dynamic]');if(m)m.setAttribute('content',t==='dark'?'#111110':'#F6F5F1');}}catch(e){}})();`;

const SHELL_RUNTIME_SCRIPT = `
function syncThemeColorMeta(theme) {
  var m = document.querySelector('meta[name="theme-color"][data-dynamic]');
  if (m) m.setAttribute('content', theme === 'dark' ? '#111110' : '#F6F5F1');
}
function showToast(msg) {
  var el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
}
function toggleTheme() {
  var root = document.documentElement;
  var current = root.getAttribute('data-theme');
  var isDark = current === 'dark' || (!current && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var next = isDark ? 'light' : 'dark';
  root.classList.add('no-transitions');
  root.setAttribute('data-theme', next);
  syncThemeColorMeta(next);
  try { localStorage.setItem('studyos_theme', next); } catch (e) {}
  void root.offsetHeight;
  requestAnimationFrame(function () { root.classList.remove('no-transitions'); });
  showToast(next === 'dark' ? 'โหมดมืด' : 'โหมดสว่าง');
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
document.addEventListener('click', function (ev) {
  var tbtn = ev.target.closest('[data-toggle-theme]');
  if (tbtn) { toggleTheme(); }
});
`;

const PWA_HEAD_TAGS = `  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/favicon.ico" sizes="32x32" type="image/png">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
  <meta name="application-name" content="StudyOS">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="StudyOS">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="theme-color" content="#F6F5F1" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#111110" media="(prefers-color-scheme: dark)">
  <meta name="theme-color" content="#111110" data-dynamic>`;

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
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${escapeHtml(pageTitle)}</title>
${PWA_HEAD_TAGS}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap" rel="stylesheet">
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
      <a href="/" class="rail-link${options.activeTab === "week" ? " active" : ""}">
        <span class="rail-link-left">${icons.calendar(17)}<span>สัปดาห์นี้</span></span>
      </a>
      <a href="/tasks" class="rail-link${options.activeTab === "tasks" ? " active" : ""}">
        <span class="rail-link-left">${icons.checkSquare(17)}<span>งานและเตือน</span></span>
      </a>
      <a href="/courses" class="rail-link${options.activeTab === "courses" ? " active" : ""}">
        <span class="rail-link-left">${icons.bookOpen(17)}<span>วิชาและโปรเจกต์</span></span>
      </a>
      <a href="/proposals" class="rail-link${options.activeTab === "proposals" ? " active" : ""}">
        <span class="rail-link-left">${icons.inbox(17)}<span>อนุมัติ</span></span>
        ${mirrorBadgeHtml}
      </a>
    </nav>
  </div>
  <div class="sidebar-footer">
    <button type="button" class="btn btn-ghost" style="justify-content:flex-start" data-toggle-theme>
      ${icons.moon(16)}<span>สลับธีมสี</span>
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
      <button type="button" class="btn btn-ghost btn-icon" data-toggle-theme aria-label="สลับธีมสว่างหรือมืด">${icons.moon(16)}</button>
      <form method="POST" action="/logout" style="margin:0">
        <button type="submit" class="btn btn-ghost btn-icon" aria-label="ออกจากระบบ">${icons.logOut(16)}</button>
      </form>
    </div>
  </div>
</header>`;

  const bottomNav = `<nav class="bottom-nav" aria-label="Mobile navigation">
  <div class="bottom-nav-inner">
    <a href="/" class="nav-tab${options.activeTab === "week" ? " active" : ""}">
      ${icons.calendar(19)}
      <span>สัปดาห์นี้</span>
    </a>
    <a href="/tasks" class="nav-tab${options.activeTab === "tasks" ? " active" : ""}">
      ${icons.checkSquare(19)}
      <span>งาน</span>
    </a>
    <a href="/courses" class="nav-tab${options.activeTab === "courses" ? " active" : ""}">
      ${icons.bookOpen(19)}
      <span>วิชา</span>
    </a>
    <a href="/proposals" class="nav-tab${options.activeTab === "proposals" ? " active" : ""}">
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
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${escapeHtml(pageTitle)}</title>
${PWA_HEAD_TAGS}
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap" rel="stylesheet">
  <script>${THEME_INIT_SCRIPT}</script>
  <style>${STYLES}</style>
</head>
<body>
<div class="app-shell">
  ${sidebar}
  <div style="flex:1;min-width:0;display:flex;flex-direction:column">
    ${topbar}
    <main class="main-wrap">
      ${options.bodyHtml}
    </main>
  </div>
</div>
<div id="toast" class="toast" role="status" aria-live="polite"></div>
${bottomNav}
<script>${SHELL_RUNTIME_SCRIPT}${options.scriptJs ?? ""}</script>
</body>
</html>`;
}
