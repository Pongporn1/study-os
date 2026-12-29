-- Public read-only sharing links for individual courses (no login required for visitors)
CREATE TABLE IF NOT EXISTS course_shares (
  course_code TEXT PRIMARY KEY NOT NULL REFERENCES courses(code) ON DELETE CASCADE,
  share_token TEXT NOT NULL UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 1,
  show_resources INTEGER NOT NULL DEFAULT 1,
  show_sessions INTEGER NOT NULL DEFAULT 1,
  show_tasks INTEGER NOT NULL DEFAULT 1,
  custom_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_course_shares_token ON course_shares(share_token);
