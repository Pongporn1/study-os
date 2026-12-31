import dotenv from "dotenv";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema.js";
import type { StudyOsDb } from "./types.js";
export { createWebDb, type StudyOsWebDb, type WebDbHandle } from "./web-client.js";
export type { StudyOsDb };

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
dotenv.config({ path: resolve(PROJECT_ROOT, ".env") });
dotenv.config();

export interface DbConnectionOptions {
  url?: string;
  authToken?: string;
}

export interface DbHandle {
  db: StudyOsDb;
  client: Client;
  url: string;
}

function defaultLocalDbUrl(): string {
  const defaultPath = resolve(PROJECT_ROOT, "data/study-os.db").replace(/\\/g, "/");
  return `file:${defaultPath}`;
}

function ensureLocalDirIfFileUrl(url: string): void {
  if (!url.startsWith("file:")) {
    return;
  }
  const rawPath = url.slice("file:".length);
  if (rawPath === ":memory:" || rawPath.startsWith("?mode=memory")) {
    return;
  }
  const cleanPath = rawPath.split("?")[0] ?? rawPath;
  if (!cleanPath) {
    return;
  }
  const resolvedPath = resolve(cleanPath);
  mkdirSync(dirname(resolvedPath), { recursive: true });
}

export function createDb(options: DbConnectionOptions = {}): DbHandle {
  const url = options.url ?? process.env.DB_URL ?? defaultLocalDbUrl();
  const authToken = options.authToken ?? process.env.DB_AUTH_TOKEN;

  ensureLocalDirIfFileUrl(url);

  const client = createClient(
    authToken ? { url, authToken } : { url },
  );

  const db = drizzle(client, { schema });
  return { db, client, url };
}

const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY NOT NULL,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    avatar_url TEXT,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email)`,
  `CREATE TABLE IF NOT EXISTS courses (
    code TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    name TEXT NOT NULL,
    term TEXT NOT NULL,
    space_kind TEXT NOT NULL DEFAULT 'course',
    group_name TEXT,
    pinned INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    instructor TEXT,
    instructor_email TEXT,
    room TEXT,
    schedule_summary TEXT,
    lms_url TEXT,
    drive_url TEXT,
    mine_book_path TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_courses_owner ON courses(owner_id)`,
  `CREATE INDEX IF NOT EXISTS idx_courses_owner_archive ON courses(owner_id, archived, pinned, code)`,
  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    name TEXT NOT NULL,
    course_code TEXT REFERENCES courses(code) ON DELETE SET NULL,
    repo_url TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    next_milestone TEXT,
    notes TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status)`,
  `CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    course_code TEXT NOT NULL REFERENCES courses(code) ON DELETE CASCADE,
    session_no INTEGER,
    date TEXT NOT NULL,
    start_time TEXT,
    end_time TEXT,
    title TEXT NOT NULL,
    readings TEXT,
    status TEXT NOT NULL,
    override_note TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_date ON sessions(date)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_course_date ON sessions(course_code, date)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_owner_date ON sessions(owner_id, date)`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    course_code TEXT REFERENCES courses(code) ON DELETE SET NULL,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    type TEXT NOT NULL,
    due_at TEXT,
    weight_pct REAL,
    status TEXT NOT NULL DEFAULT 'todo',
    priority TEXT NOT NULL DEFAULT 'medium',
    notes TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_due_at ON tasks(due_at)`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_course_code ON tasks(course_code)`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON tasks(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status)`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_owner_due ON tasks(owner_id, due_at)`,
  `CREATE TABLE IF NOT EXISTS resources (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    course_code TEXT REFERENCES courses(code) ON DELETE SET NULL,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    kind TEXT NOT NULL,
    url TEXT NOT NULL,
    last_checked_at TEXT,
    category TEXT NOT NULL DEFAULT 'handout',
    subfolder TEXT,
    summary TEXT,
    tags_json TEXT NOT NULL DEFAULT '[]',
    mime_type TEXT,
    file_size INTEGER,
    drive_file_id TEXT,
    modified_at TEXT,
    organized_by TEXT NOT NULL DEFAULT 'manual'
  )`,
  `CREATE INDEX IF NOT EXISTS idx_resources_course_code ON resources(course_code)`,
  `CREATE INDEX IF NOT EXISTS idx_resources_project_id ON resources(project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_resources_drive_file_id ON resources(drive_file_id)`,
  `CREATE INDEX IF NOT EXISTS idx_resources_category ON resources(course_code, category)`,
  `CREATE INDEX IF NOT EXISTS idx_resources_owner_course ON resources(owner_id, course_code)`,
  `CREATE TABLE IF NOT EXISTS calendar_sync_map (
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    calendar_id TEXT NOT NULL,
    calendar_event_id TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    synced_at TEXT NOT NULL,
    PRIMARY KEY (entity_type, entity_id, calendar_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_calendar_sync_map_calendar ON calendar_sync_map(calendar_id)`,
  `CREATE TABLE IF NOT EXISTS notification_logs (
    dedupe_key TEXT NOT NULL,
    channel TEXT NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    sent_at TEXT NOT NULL,
    summary TEXT NOT NULL,
    PRIMARY KEY (dedupe_key, channel)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notification_logs_sent_at ON notification_logs(sent_at)`,
  `CREATE INDEX IF NOT EXISTS idx_notification_logs_owner_sent ON notification_logs(owner_id, sent_at)`,
  `CREATE TABLE IF NOT EXISTS ingest_proposals (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    source_kind TEXT NOT NULL,
    source_ref TEXT NOT NULL,
    course_code TEXT,
    payload_json TEXT NOT NULL,
    diff_summary_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    decided_at TEXT,
    decision_note TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ingest_proposals_status ON ingest_proposals(status)`,
  `CREATE INDEX IF NOT EXISTS idx_ingest_proposals_created_at ON ingest_proposals(created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_ingest_proposals_owner_status ON ingest_proposals(owner_id, status)`,
  `CREATE TABLE IF NOT EXISTS drive_watched_folders (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    course_code TEXT NOT NULL REFERENCES courses(code) ON DELETE CASCADE,
    folder_id TEXT NOT NULL,
    label TEXT NOT NULL,
    known_file_ids_json TEXT NOT NULL DEFAULT '[]',
    last_checked_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_drive_watched_folders_course ON drive_watched_folders(course_code)`,
  `CREATE INDEX IF NOT EXISTS idx_drive_watched_folders_owner ON drive_watched_folders(owner_id, course_code)`,
  `CREATE TABLE IF NOT EXISTS oauth_clients (
    client_id TEXT PRIMARY KEY NOT NULL,
    client_name TEXT NOT NULL,
    redirect_uris_json TEXT NOT NULL,
    token_endpoint_auth_method TEXT NOT NULL,
    client_secret_hash TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    endpoint TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_push_subscriptions_updated_at ON push_subscriptions(updated_at)`,
  `CREATE INDEX IF NOT EXISTS idx_push_subscriptions_owner ON push_subscriptions(owner_id)`,
  `CREATE TABLE IF NOT EXISTS agent_feed_items (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    source TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    full_body TEXT NOT NULL,
    meta TEXT,
    course_code TEXT,
    dedupe_key TEXT,
    read_at TEXT,
    starred INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    jump_date TEXT,
    target_tab TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_agent_feed_active_created ON agent_feed_items(archived, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_agent_feed_unread ON agent_feed_items(archived, read_at)`,
  `CREATE INDEX IF NOT EXISTS idx_agent_feed_dedupe ON agent_feed_items(dedupe_key)`,
  `CREATE INDEX IF NOT EXISTS idx_agent_feed_owner_active ON agent_feed_items(owner_id, archived, created_at)`,
  `CREATE TABLE IF NOT EXISTS workspace_profiles (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    display_name TEXT NOT NULL,
    email TEXT,
    role_title TEXT,
    workspace_name TEXT NOT NULL,
    workspace_mode TEXT NOT NULL DEFAULT 'personal',
    avatar_color TEXT NOT NULL DEFAULT 'blue',
    avatar_url TEXT,
    share_code TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_workspace_profiles_owner ON workspace_profiles(owner_id)`,
  `CREATE TABLE IF NOT EXISTS workspace_members (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    name TEXT NOT NULL,
    email TEXT,
    role TEXT NOT NULL DEFAULT 'editor',
    department TEXT,
    avatar_color TEXT NOT NULL DEFAULT 'blue',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_workspace_members_role ON workspace_members(role, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_workspace_members_owner ON workspace_members(owner_id)`,
  `CREATE TABLE IF NOT EXISTS study_agents (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    name TEXT NOT NULL,
    short_name TEXT NOT NULL,
    source_key TEXT NOT NULL DEFAULT 'mcp',
    scope TEXT NOT NULL DEFAULT 'personal',
    role_description TEXT NOT NULL DEFAULT '',
    system_prompt TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT 'gemini-2.5-pro',
    tools_json TEXT NOT NULL DEFAULT '[]',
    schedule_mode TEXT NOT NULL DEFAULT 'manual',
    avatar_config_json TEXT NOT NULL DEFAULT '{}',
    enabled INTEGER NOT NULL DEFAULT 1,
    is_builtin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_study_agents_enabled_scope ON study_agents(enabled, scope, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_study_agents_owner ON study_agents(owner_id, enabled)`,
  `CREATE TABLE IF NOT EXISTS course_shares (
    course_code TEXT PRIMARY KEY NOT NULL REFERENCES courses(code) ON DELETE CASCADE,
    owner_id TEXT NOT NULL DEFAULT 'owner',
    share_token TEXT NOT NULL UNIQUE,
    enabled INTEGER NOT NULL DEFAULT 1,
    show_resources INTEGER NOT NULL DEFAULT 1,
    show_sessions INTEGER NOT NULL DEFAULT 1,
    show_tasks INTEGER NOT NULL DEFAULT 1,
    custom_note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_course_shares_token ON course_shares(share_token)`,
  `CREATE INDEX IF NOT EXISTS idx_course_shares_owner ON course_shares(owner_id)`,
];

export async function ensureSchema(client: Client): Promise<void> {
  await client.execute("PRAGMA foreign_keys = ON;");
  for (const statement of SCHEMA_STATEMENTS) {
    await client.execute(statement);
  }
}

let cachedHandle: DbHandle | null = null;

export function getDbHandle(): DbHandle {
  if (!cachedHandle) {
    cachedHandle = createDb();
  }
  return cachedHandle;
}

export async function initDefaultDb(): Promise<DbHandle> {
  const handle = getDbHandle();
  await ensureSchema(handle.client);
  return handle;
}
