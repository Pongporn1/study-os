-- StudyOS Folder Lifecycle & Future-Proof Spaces Migration
-- Adds space_kind (course | work | project | personal), optional group_name,
-- pinned flag, and archived flag so graduated courses become searchable history
-- while seamlessly supporting work, project, and personal folders later.

ALTER TABLE courses ADD COLUMN space_kind TEXT NOT NULL DEFAULT 'course';
ALTER TABLE courses ADD COLUMN group_name TEXT;
ALTER TABLE courses ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE courses ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_courses_owner_archive
  ON courses(owner_id, archived, pinned, code);
