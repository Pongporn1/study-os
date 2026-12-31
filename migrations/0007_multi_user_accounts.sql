-- StudyOS Multi-User Account Isolation Migration
-- Preserves 100% of existing owner records by defaulting owner_id = 'owner'.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email);

ALTER TABLE courses ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_courses_owner ON courses(owner_id);

ALTER TABLE projects ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id);

ALTER TABLE sessions ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_sessions_owner_date ON sessions(owner_id, date);

ALTER TABLE tasks ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_tasks_owner_due ON tasks(owner_id, due_at);

ALTER TABLE resources ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_resources_owner_course ON resources(owner_id, course_code);

ALTER TABLE notification_logs ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_notification_logs_owner_sent ON notification_logs(owner_id, sent_at);

ALTER TABLE ingest_proposals ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_ingest_proposals_owner_status ON ingest_proposals(owner_id, status);

ALTER TABLE drive_watched_folders ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_drive_watched_folders_owner ON drive_watched_folders(owner_id, course_code);

ALTER TABLE push_subscriptions ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_owner ON push_subscriptions(owner_id);

ALTER TABLE agent_feed_items ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_agent_feed_owner_active ON agent_feed_items(owner_id, archived, created_at);

ALTER TABLE workspace_profiles ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_workspace_profiles_owner ON workspace_profiles(owner_id);

ALTER TABLE workspace_members ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_workspace_members_owner ON workspace_members(owner_id);

ALTER TABLE study_agents ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_study_agents_owner ON study_agents(owner_id, enabled);

ALTER TABLE course_shares ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_course_shares_owner ON course_shares(owner_id);
