-- StudyOS D1 Migration 0004: Personal / Team / Organization Workspace Profile, Members, and AI Agents Studio
CREATE TABLE IF NOT EXISTS workspace_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  display_name TEXT NOT NULL,
  email TEXT,
  role_title TEXT,
  workspace_name TEXT NOT NULL,
  workspace_mode TEXT NOT NULL DEFAULT 'personal',
  avatar_color TEXT NOT NULL DEFAULT 'blue',
  avatar_url TEXT,
  share_code TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_members (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  email TEXT,
  role TEXT NOT NULL DEFAULT 'editor',
  department TEXT,
  avatar_color TEXT NOT NULL DEFAULT 'blue',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_workspace_members_role
  ON workspace_members(role, created_at);

CREATE TABLE IF NOT EXISTS study_agents (
  id TEXT PRIMARY KEY NOT NULL,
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
);

CREATE INDEX IF NOT EXISTS idx_study_agents_enabled_scope
  ON study_agents(enabled, scope, created_at);
