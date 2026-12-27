# study-os (Phase 1 + Phase 2 + Phase 3 + Phase 4)

Personal Academic & Project OS — a deterministic **Single Source of Truth** for courses, class schedules, holidays/overrides, deadlines, projects, and resources, accessible by any AI Agent (Gemini, OpenCode, Antigravity, Claude Code) via **MCP Server (11 Tools, stdio & Streamable HTTP)** and **CLI**, with:
- **Phase 1:** Deterministic Core (`Asia/Bangkok +07:00`), Drizzle ORM + SQLite/libSQL, MCP Server, CLI.
- **Phase 2:** Google Calendar One-Way Sync (`dry_run: true` default, SHA-256 `payload_hash`) + Deterministic Notifications (Telegram / Discord, `notification_logs` deduplication).
- **Phase 3:** Human-in-the-Loop Syllabus Ingestor (**Stage → Diff → Approve → Transactional Apply**, protecting `done` tasks) + Google Drive Watcher (`drive_watched_folders`).
- **Phase 4:** Thin Mobile-First Web Dashboard (Zero-bloat SSR HTML + CSS + minimal Vanilla JS, mounted directly on `src/mcp/http.ts` alongside `/mcp` and `/health`).

## Core Design Principles
- **Zero-Bloat Architecture:** No React / Next.js / Vite / Tailwind build steps — thin SSR web layer calls `src/core/`, `src/ingest/`, and `src/sync/` directly with zero duplicated business logic.
- **Deterministic Core (`Asia/Bangkok`, `+07:00`):** Zero LLM calls in scheduling, countdowns, calendar sync, drive watcher, or notifications.
- **Human-in-the-Loop Safety:** AI Agents cannot overwrite main syllabus tables directly — all bulk imports go through `propose_ingest` (`status = 'pending'`) → diff preview → `review_proposal` (`approve` / `reject`). Tasks marked `done` are protected from being reverted to `todo` (`protected_done_status`).
- **Strict TypeScript + Zod:** `"strict": true`, zero `any`, full Zod validation across MCP, CLI, Web/API, env, and seeds.
- **Security Built-In:** `crypto.timingSafeEqual` auth (`MCP_AUTH_TOKEN`), `HttpOnly; SameSite=Lax` HMAC-derived session cookie, Origin/Referer CSRF protection on cookie POSTs, and 100% HTML escaping to prevent XSS.
- **Zero-Docker Local Dev:** SQLite/libSQL (`file:./data/study-os.db`) locally, switching cleanly to Turso/Remote libSQL via `.env`.

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment locally (never commit .env)
cp .env.example .env

# 3. Push Drizzle schema (9 tables)
npx drizzle-kit push --force

# 4. Seed Term 2/2569 data (idempotent — safe to run repeatedly)
npm run db:seed

# 5. Verify typecheck & tests
npm run typecheck
npm test
```

### Environment Variables (`.env.example`)
| Variable | Purpose |
| :--- | :--- |
| `DB_URL` | `file:./data/study-os.db` (local) or `libsql://<db>.turso.io` (Turso) |
| `DB_AUTH_TOKEN` | Required when using remote Turso / libSQL |
| `MCP_AUTH_TOKEN` | Bearer token required by Streamable HTTP MCP (`POST /mcp`) |
| `PORT` | HTTP MCP port (default `3333`) |
| `TZ` | `Asia/Bangkok` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REFRESH_TOKEN` | Shared OAuth2 credentials for Google Calendar API v3 (`calendar`) + Drive API v3 (`drive.readonly`) |
| `GOOGLE_CALENDAR_ID` | Target calendar ID (`primary` or secondary calendar like `Academic Companion`) |
| `SYNC_SELF_STUDY_AS_EVENT` | `true` (default: sync as `[Self-Study][code] title`) or `false` (remove from calendar) |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Optional Telegram Bot API channel |
| `DISCORD_WEBHOOK_URL` | Optional Discord Webhook channel |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Optional — only for direct CLI extraction of `.pdf`/image/`.md` files (not needed for `.json` or MCP Agent-side extraction) |

---

## CLI Usage

Append `--json` to any command for machine-readable JSON output.

```bash
# Phase 1: Agenda, Deadlines, Tasks & Seed
npm run cli -- agenda
npm run cli -- agenda 2026-12-28
npm run cli -- agenda 2026-12-29
npm run cli -- agenda 2026-12-31
npm run cli -- due 30
npm run cli -- done 261449-a1
npm run cli -- seed

# Phase 2: Google Calendar One-Way Sync & Notifications (dry-run by default!)
npm run cli -- sync-calendar
npm run cli -- sync-calendar --apply
npm run cli -- notify morning --date 2026-12-28
npm run cli -- notify morning --apply
npm run cli -- notify deadlines
npm run cli -- notify deadlines --apply

# Phase 3: Human-in-the-Loop Syllabus Ingestor
npm run cli -- ingest path/to/syllabus.json --course 261306
npm run cli -- ingest path/to/syllabus.pdf --course 261306   # uses GEMINI_API_KEY
npm run cli -- proposals list
npm run cli -- proposals show <proposalId>
npm run cli -- proposals approve <proposalId> --note "Checked against Mango"
npm run cli -- proposals reject <proposalId> --note "Wrong dates"

# Phase 3: Google Drive Watcher (dry-run by default!)
npm run cli -- drive check
npm run cli -- drive check --course 261306
npm run cli -- drive check --apply
```

---

## MCP Tools (11 Tools — `src/mcp/tools.ts`)

| # | Tool | Purpose | Input |
| :--- | :--- | :--- | :--- |
| 1 | `get_agenda` | Sessions separated into `classes` (`has_class: true`) vs `non_class_sessions` (`no_class`/`self_study`) + `tasks_due` | `{ date?, from?, to? }` |
| 2 | `list_deadlines` | Tasks ordered by `due_at` with deterministic `days_remaining` and `is_overdue` (`+07:00`) | `{ course_code?, days_ahead?, include_done? }` |
| 3 | `upsert_task` | Create or update a single task by `id` (`{ action: "created" \| "updated", task }`) | `{ id, title, type, status, priority?, course_code?, project_id?, due_at?, weight_pct?, notes? }` |
| 4 | `override_session` | Update session `status` + `override_note` without deleting original record | `{ course_code, date, status, override_note }` |
| 5 | `get_course_overview` | Course metadata, next real `class` session, pending tasks, and resources | `{ course_code }` |
| 6 | `list_projects` | Projects (optionally filtered by `status`) with `open_tasks_count` | `{ status? }` |
| 7 | `sync_calendar` | One-way DB → Google Calendar sync (`dry_run` defaults to `true`) | `{ dry_run? }` |
| 8 | `run_notifications` | Thai Morning Digest or 24h/3h Deadline Alerts with deduplication (`dry_run` defaults to `true`) | `{ mode: "morning" \| "deadlines", date?, dry_run? }` |
| 9 | `propose_ingest` | Stage extracted courses/sessions/tasks/resources as `pending` proposal + diff preview (never mutates main tables) | `{ source_kind, source_ref, course_code?, payload }` |
| 10 | `review_proposal` | Human review gate: `approve` (atomic DB transaction, protects `done` tasks) or `reject` | `{ proposal_id, action: "approve" \| "reject", note? }` |
| 11 | `check_drive_updates` | Check watched Google Drive folders for new files (`dry_run` defaults to `true`; `dry_run: false` saves `resources` + notifies with dedupe `drive:<file_id>`) | `{ course_code?, dry_run? }` |

---

## Scheduled Automation (GitHub Actions)

See `.github/workflows/study-os-cron.yml`:
- **07:30 `+07:00` (`30 0 * * *` UTC):** Runs `sync-calendar --apply`, `notify morning --apply`, and `drive check --apply`.
- **Every 3 hours (`0 */3 * * *` UTC):** Runs `notify deadlines --apply` and `drive check --apply` (deduplicated via `notification_logs`).
- **Manual trigger (`workflow_dispatch`):** Supports `dry_run: true` to safely preview any job from the GitHub UI.

---

## Running MCP Servers

### 1. Local `stdio` MCP (Antigravity / OpenCode / Claude Code)
```bash
npm run mcp:stdio
```

#### Antigravity / Claude Code (`mcp_config.json` / `.mcp.json`)
```json
{
  "mcpServers": {
    "study-os": {
      "command": "node",
      "args": [
        "C:/Users/ballb/Downloads/StudyOs/node_modules/tsx/dist/cli.mjs",
        "C:/Users/ballb/Downloads/StudyOs/src/mcp/stdio.ts"
      ],
      "env": {
        "DB_URL": "file:C:/Users/ballb/Downloads/StudyOs/data/study-os.db",
        "TZ": "Asia/Bangkok"
      }
    }
  }
}
```

#### OpenCode (`opencode.json`)
```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "study-os": {
      "type": "local",
      "command": [
        "node",
        "C:/Users/ballb/Downloads/StudyOs/node_modules/tsx/dist/cli.mjs",
        "C:/Users/ballb/Downloads/StudyOs/src/mcp/stdio.ts"
      ],
      "environment": {
        "DB_URL": "file:C:/Users/ballb/Downloads/StudyOs/data/study-os.db",
        "TZ": "Asia/Bangkok"
      },
      "enabled": true
    }
  }
}
```

### 2. Streamable HTTP MCP + Thin Mobile-First Web Dashboard (Single Server)
Set `MCP_AUTH_TOKEN` in `.env`, then start the unified HTTP server:
```bash
npm run mcp:http
```

#### Endpoints
- **Web Dashboard:**
  - `GET /login` — Sign in with `MCP_AUTH_TOKEN` (`HttpOnly`, `SameSite=Lax` cookie)
  - `GET /` & `GET /?week=YYYY-MM-DD` — 7-day weekly schedule (`[CLASS]`, `[NO CLASS]`, `[SELF-STUDY]`, `[EXAM]`) + 2-step Dry-Run → Apply buttons for Calendar Sync & Drive Check
  - `GET /tasks` — Filter pills (`ทั้งหมด`, courses, `โปรเจกต์`), instant checkbox toggle (`POST /api/tasks/:id/toggle`), and collapsible Quick-Add task form (`POST /api/tasks`)
  - `GET /proposals` — Human-in-the-Loop proposal diff table (`before → after`, `protected_done_status` warning) with mobile `Approve & Apply` / `Reject` buttons
- **Health & MCP:**
  - `GET http://localhost:3333/health`
  - `POST http://localhost:3333/mcp` (`Authorization: Bearer <MCP_AUTH_TOKEN>`)

#### วิธีเปิดดูบนเครื่องและบนมือถือ
1. **บนเครื่องตัวเอง (Local):**
   - ตั้ง `MCP_AUTH_TOKEN=<รหัสผ่านของคุณ>` ใน `.env` แล้วรัน `npm run mcp:http`
   - เปิดเบราว์เซอร์ไปที่ `http://localhost:3333` → กรอก `MCP_AUTH_TOKEN` ที่หน้า `/login`
2. **บนมือถือใน Wi-Fi เดียวกัน (LAN):**
   - หา IP เครื่องคอม (Windows: รัน `ipconfig` ดู `IPv4 Address` เช่น `192.168.1.42`)
   - เปิดบนมือถือที่ `http://192.168.1.42:3333` (หากติด Firewall ให้เปิดพอร์ต TCP `3333` บน Private Network)
3. **เปิดจากนอกบ้านอย่างปลอดภัย (แนะนำ HTTPS):**
   - ใช้ **Cloudflare Workers Free** (แนะนำ — 0ms cold start, HTTPS ฟรี, ไม่หลับ 24 ชม. ดูขั้นตอนด้านล่าง) หรือ **Tailscale** / **Cloudflare Tunnel** (`cloudflared tunnel --url http://localhost:3333`) — เมื่ออยู่หลัง HTTPS (`https://` หรือ `X-Forwarded-Proto: https`) เซิร์ฟเวอร์จะติด flag `Secure` ให้ cookie อัตโนมัติ
   - บนมือถือ iOS Safari / Android Chrome สามารถกด **Add to Home Screen** เพื่อเปิดแบบ Web App เต็มจอพร้อม Bottom Navigation Bar ได้ทันที

---

### 3. Deploy ขึ้น Cloudflare Workers Free + Cloudflare D1 + Cron Triggers (0ms Cold Start, 24/7)

`wrangler.toml` และ `src/mcp/worker.ts` รันครบใน Cloudflare บัญชีเดียว:
- **Database:** Cloudflare D1 (`study-os-db`, APAC) ผ่าน `drizzle-orm/d1` (local dev/CLI/tests ยังใช้ SQLite `data/study-os.db` เดิม)
- **Web Dashboard + API + MCP (11 tools):** `/`, `/tasks`, `/proposals`, `/login`, `/api/*`, `/mcp`, `/health`
- **Cloudflare Cron Triggers (`scheduled` handler):**
  - `30 */3 * * *` (ใช้แค่ 1 cron slot: ยิง `07:30, 10:30, 13:30, 16:30, 19:30, 22:30, 01:30, 04:30 +07:00`): รอบ `07:30` รัน Calendar Sync + Morning Digest + Deadline Alerts + Drive Check; รอบทุก 3 ชม. อื่นๆ รัน Deadline Alerts + Drive Check (deduped ผ่าน `notification_logs`)

```bash
# 1. Push schema + seed Term 2/2569 ขึ้น Cloudflare D1 (idempotent)
npm run d1:migrate
npm run d1:seed

# 2. ตั้งรหัสผ่านหลัก (Secret เดียวที่จำเป็นสำหรับเริ่มใช้ Web Dashboard & /mcp)
npx wrangler secret put MCP_AUTH_TOKEN

# (Optional) ถ้าต้องการเปิด Google Calendar Sync / Drive Watcher / แจ้งเตือนผ่าน Cloudflare Cron:
# npx wrangler secret put GOOGLE_CLIENT_ID
# npx wrangler secret put GOOGLE_CLIENT_SECRET
# npx wrangler secret put GOOGLE_REFRESH_TOKEN
# npx wrangler secret put GOOGLE_CALENDAR_ID
# npx wrangler secret put TELEGRAM_BOT_TOKEN
# npx wrangler secret put TELEGRAM_CHAT_ID
# npx wrangler secret put DISCORD_WEBHOOK_URL

# 3. ทดสอบ bundle และ Deploy ขึ้น Cloudflare Workers Free
npm run worker:dry-run
npm run worker:deploy
```

หลัง deploy สำเร็จ คุณจะได้ URL `https://study-os.<your-subdomain>.workers.dev`:
- **เปิดบนมือถือ:** `https://study-os.<your-subdomain>.workers.dev` (ล็อกอินด้วย `MCP_AUTH_TOKEN`)
- **เชื่อมต่อ Remote MCP (Gemini / Remote Client):** `https://study-os.<your-subdomain>.workers.dev/mcp` พร้อม Header `Authorization: Bearer <MCP_AUTH_TOKEN>`
- **Health Check:** `https://study-os.<your-subdomain>.workers.dev/health`
