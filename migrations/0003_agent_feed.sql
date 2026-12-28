-- StudyOS D1 Migration 0003: Rich Gemini Agent Feed & Gmail-style Message Reader
CREATE TABLE IF NOT EXISTS agent_feed_items (
  id TEXT PRIMARY KEY NOT NULL,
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
);

CREATE INDEX IF NOT EXISTS idx_agent_feed_active_created
  ON agent_feed_items(archived, created_at);

CREATE INDEX IF NOT EXISTS idx_agent_feed_unread
  ON agent_feed_items(archived, read_at);

CREATE INDEX IF NOT EXISTS idx_agent_feed_dedupe
  ON agent_feed_items(dedupe_key);
