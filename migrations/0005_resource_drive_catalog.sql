-- Enrich resources table so Google Drive serves as a real, Gemini-organized course file database
ALTER TABLE resources ADD COLUMN category TEXT NOT NULL DEFAULT 'handout';
ALTER TABLE resources ADD COLUMN subfolder TEXT;
ALTER TABLE resources ADD COLUMN summary TEXT;
ALTER TABLE resources ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE resources ADD COLUMN mime_type TEXT;
ALTER TABLE resources ADD COLUMN file_size INTEGER;
ALTER TABLE resources ADD COLUMN drive_file_id TEXT;
ALTER TABLE resources ADD COLUMN modified_at TEXT;
ALTER TABLE resources ADD COLUMN organized_by TEXT NOT NULL DEFAULT 'manual';

CREATE INDEX IF NOT EXISTS idx_resources_drive_file_id ON resources(drive_file_id);
CREATE INDEX IF NOT EXISTS idx_resources_category ON resources(course_code, category);
