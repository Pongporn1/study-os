import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { formatBangkokIso } from "../core/time.js";
import { seedFileSchema, type SeedFileData } from "../core/validators.js";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function sqlVal(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "NULL";
  }
  return `'${value.replace(/'/g, "''")}'`;
}

export function buildD1SeedSql(
  data: SeedFileData,
  now: Date = new Date(),
): string {
  const ts = formatBangkokIso(now);
  const stmts: string[] = [
    `-- Idempotent StudyOS Seed (${data.term}) generated at ${ts}`,
  ];

  for (const c of data.courses) {
    stmts.push(
      `INSERT INTO courses (code, name, term, instructor, instructor_email, room, schedule_summary, lms_url, drive_url, mine_book_path, updated_at) VALUES (${sqlVal(c.code)}, ${sqlVal(c.name)}, ${sqlVal(c.term)}, ${sqlVal(c.instructor)}, ${sqlVal(c.instructor_email)}, ${sqlVal(c.room)}, ${sqlVal(c.schedule_summary)}, ${sqlVal(c.lms_url)}, ${sqlVal(c.drive_url)}, ${sqlVal(c.mine_book_path)}, ${sqlVal(ts)}) ON CONFLICT(code) DO UPDATE SET name=excluded.name, term=excluded.term, instructor=excluded.instructor, instructor_email=excluded.instructor_email, room=excluded.room, schedule_summary=excluded.schedule_summary, lms_url=excluded.lms_url, drive_url=excluded.drive_url, mine_book_path=excluded.mine_book_path, updated_at=excluded.updated_at;`,
    );
  }

  for (const p of data.projects) {
    stmts.push(
      `INSERT INTO projects (id, name, course_code, repo_url, status, next_milestone, notes, updated_at) VALUES (${sqlVal(p.id)}, ${sqlVal(p.name)}, ${sqlVal(p.course_code)}, ${sqlVal(p.repo_url)}, ${sqlVal(p.status)}, ${sqlVal(p.next_milestone)}, ${sqlVal(p.notes)}, ${sqlVal(ts)}) ON CONFLICT(id) DO UPDATE SET name=excluded.name, course_code=excluded.course_code, repo_url=excluded.repo_url, status=excluded.status, next_milestone=excluded.next_milestone, notes=excluded.notes, updated_at=excluded.updated_at;`,
    );
  }

  for (const s of data.sessions) {
    stmts.push(
      `INSERT INTO sessions (id, course_code, session_no, date, start_time, end_time, title, readings, status, override_note, updated_at) VALUES (${sqlVal(s.id)}, ${sqlVal(s.course_code)}, ${sqlVal(s.session_no)}, ${sqlVal(s.date)}, ${sqlVal(s.start_time)}, ${sqlVal(s.end_time)}, ${sqlVal(s.title)}, ${sqlVal(s.readings)}, ${sqlVal(s.status)}, ${sqlVal(s.override_note)}, ${sqlVal(ts)}) ON CONFLICT(id) DO UPDATE SET course_code=excluded.course_code, session_no=excluded.session_no, date=excluded.date, start_time=excluded.start_time, end_time=excluded.end_time, title=excluded.title, readings=excluded.readings, status=excluded.status, override_note=excluded.override_note, updated_at=excluded.updated_at;`,
    );
  }

  for (const t of data.tasks) {
    // Never revert a task already marked 'done' back to 'todo' during re-seeding
    stmts.push(
      `INSERT INTO tasks (id, course_code, project_id, title, type, due_at, weight_pct, status, priority, notes, updated_at) VALUES (${sqlVal(t.id)}, ${sqlVal(t.course_code)}, ${sqlVal(t.project_id)}, ${sqlVal(t.title)}, ${sqlVal(t.type)}, ${sqlVal(t.due_at)}, ${sqlVal(t.weight_pct)}, ${sqlVal(t.status)}, ${sqlVal(t.priority)}, ${sqlVal(t.notes)}, ${sqlVal(ts)}) ON CONFLICT(id) DO UPDATE SET course_code=excluded.course_code, project_id=excluded.project_id, title=excluded.title, type=excluded.type, due_at=excluded.due_at, weight_pct=excluded.weight_pct, status=CASE WHEN tasks.status = 'done' THEN 'done' ELSE excluded.status END, priority=excluded.priority, notes=excluded.notes, updated_at=excluded.updated_at;`,
    );
  }

  for (const r of data.resources) {
    stmts.push(
      `INSERT INTO resources (id, course_code, project_id, title, kind, url, last_checked_at) VALUES (${sqlVal(r.id)}, ${sqlVal(r.course_code)}, ${sqlVal(r.project_id)}, ${sqlVal(r.title)}, ${sqlVal(r.kind)}, ${sqlVal(r.url)}, ${sqlVal(r.last_checked_at ?? ts)}) ON CONFLICT(id) DO UPDATE SET course_code=excluded.course_code, project_id=excluded.project_id, title=excluded.title, kind=excluded.kind, url=excluded.url, last_checked_at=excluded.last_checked_at;`,
    );
  }

  for (const f of data.drive_watched_folders) {
    // Preserve known_file_ids_json & last_checked_at across idempotent re-seeds
    stmts.push(
      `INSERT INTO drive_watched_folders (id, course_code, folder_id, label, known_file_ids_json, last_checked_at) VALUES (${sqlVal(f.id)}, ${sqlVal(f.course_code)}, ${sqlVal(f.folder_id)}, ${sqlVal(f.label)}, ${sqlVal(JSON.stringify(f.known_file_ids))}, NULL) ON CONFLICT(id) DO UPDATE SET course_code=excluded.course_code, folder_id=excluded.folder_id, label=excluded.label;`,
    );
  }

  return stmts.join("\n") + "\n";
}

function main(): void {
  const args = process.argv.slice(2);
  const isLocal = args.includes("--local");
  const fileArg = args.find((a) => !a.startsWith("--"));
  const seedPath = resolve(PROJECT_ROOT, fileArg ?? "seeds/2569-2.json");

  const raw: unknown = JSON.parse(readFileSync(seedPath, "utf8"));
  const data = seedFileSchema.parse(raw);
  const sqlContent = buildD1SeedSql(data);

  const tmpDir = resolve(PROJECT_ROOT, ".wrangler/tmp");
  mkdirSync(tmpDir, { recursive: true });
  const sqlOutPath = resolve(tmpDir, "d1-seed.sql");
  writeFileSync(sqlOutPath, sqlContent, "utf8");

  const targetFlag = isLocal ? "--local" : "--remote";
  const npxBin = process.platform === "win32" ? "npx.cmd" : "npx";
  execFileSync(
    npxBin,
    ["wrangler", "d1", "execute", "study-os-db", targetFlag, "--file", sqlOutPath],
    {
      cwd: PROJECT_ROOT,
      stdio: "inherit",
      shell: process.platform === "win32",
    },
  );
}

main();
