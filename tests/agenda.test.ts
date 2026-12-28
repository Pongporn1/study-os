import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { tasks } from "../src/db/schema.js";
import { seedFromFile } from "../src/db/seed.js";
import { getAgenda, overrideSession } from "../src/core/agenda.js";
import { getCourseOverview } from "../src/core/courses.js";
import { listProjects } from "../src/core/projects.js";
import { markTaskDone } from "../src/core/tasks.js";
import { NotFoundError } from "../src/core/validators.js";

describe("StudyOS Agenda, Overrides, Courses & Projects", () => {
  let handle: DbHandle;
  const fixedNow = new Date("2026-12-27T20:50:00+07:00");

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);
  });

  afterEach(() => {
    handle.client.close();
  });

  it("seeds idempotently without duplicating records or reverting done tasks across repeated runs", async () => {
    await markTaskDone(handle.db, { task_id: "261449-a1" }, { now: fixedNow });

    const first = await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);
    const second = await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);

    expect(first.totals).toEqual({
      courses: 4,
      projects: 4,
      sessions: 62,
      tasks: 28,
      resources: 19,
      drive_watched_folders: 1,
    });
    expect(second.totals).toEqual(first.totals);

    // Must preserve tasks already marked 'done'
    const [a1] = await handle.db
      .select()
      .from(tasks)
      .where(eq(tasks.id, "261449-a1"));
    expect(a1?.status).toBe("done");
  });

  it("reports a regular class day (2026-12-28) with has_class=true", async () => {
    const agenda = await getAgenda(
      handle.db,
      { date: "2026-12-28" },
      { now: fixedNow },
    );

    expect(agenda.has_class).toBe(true);
    expect(agenda.summary.class_count).toBe(2);
    expect(agenda.summary.non_class_count).toBe(0);
    expect(agenda.classes).toHaveLength(2);
    expect(agenda.non_class_sessions).toHaveLength(0);

    const firstClass = agenda.classes[0];
    expect(firstClass).toBeDefined();
    expect(firstClass?.id).toBe("261449-2026-12-28");
    expect(firstClass?.course_code).toBe("261449");
    expect(firstClass?.room).toBe("413A");
    expect(firstClass?.start_time).toBe("09:30");
    expect(firstClass?.end_time).toBe("11:00");
    expect(firstClass?.status).toBe("class");
    expect(firstClass?.has_class).toBe(true);

    const secondClass = agenda.classes[1];
    expect(secondClass?.id).toBe("206162-2026-12-28");
    expect(secondClass?.course_code).toBe("206162");
    expect(secondClass?.start_time).toBe("16:30");
    expect(secondClass?.end_time).toBe("18:00");
  });

  it("does NOT report no_class day (2026-12-29) as a regular class", async () => {
    const agenda = await getAgenda(
      handle.db,
      { date: "2026-12-29" },
      { now: fixedNow },
    );

    expect(agenda.has_class).toBe(false);
    expect(agenda.summary.class_count).toBe(0);
    expect(agenda.classes).toHaveLength(0);
    expect(agenda.non_class_sessions).toHaveLength(1);

    const notice = agenda.non_class_sessions[0];
    expect(notice?.id).toBe("261306-2026-12-29");
    expect(notice?.status).toBe("no_class");
    expect(notice?.has_class).toBe(false);
  });

  it("does NOT report self_study day (2026-12-31) as a regular class", async () => {
    const agenda = await getAgenda(
      handle.db,
      { date: "2026-12-31" },
      { now: fixedNow },
    );

    expect(agenda.has_class).toBe(false);
    expect(agenda.summary.class_count).toBe(0);
    expect(agenda.classes).toHaveLength(0);
    expect(agenda.non_class_sessions).toHaveLength(2);

    const notice = agenda.non_class_sessions.find(
      (s) => s.id === "261449-2026-12-31",
    );
    expect(notice?.id).toBe("261449-2026-12-31");
    expect(notice?.status).toBe("self_study");
    expect(notice?.has_class).toBe(false);
  });

  it("reflects override_session immediately in get_agenda without deleting original record", async () => {
    const before = await getAgenda(
      handle.db,
      { date: "2026-12-28" },
      { now: fixedNow },
    );
    expect(before.has_class).toBe(true);
    expect(before.classes).toHaveLength(2);

    const overridden = await overrideSession(
      handle.db,
      {
        course_code: "261449",
        date: "2026-12-28",
        status: "no_class",
        override_note: "Class moved to self-study per instructor notice",
      },
      { now: fixedNow },
    );

    expect(overridden.updated_count).toBe(1);
    expect(overridden.previous_statuses).toEqual(["class"]);
    expect(overridden.session.id).toBe("261449-2026-12-28");
    expect(overridden.session.session_no).toBe(13);
    expect(overridden.session.title).toBe("Session 13: Test levels & test doubles");
    expect(overridden.session.status).toBe("no_class");
    expect(overridden.session.override_note).toBe(
      "Class moved to self-study per instructor notice",
    );

    const after = await getAgenda(
      handle.db,
      { date: "2026-12-28" },
      { now: fixedNow },
    );
    expect(after.has_class).toBe(true);
    expect(after.classes.map((c) => c.id)).toEqual(["206162-2026-12-28"]);
    expect(after.non_class_sessions).toHaveLength(1);
    expect(after.non_class_sessions[0]?.id).toBe("261449-2026-12-28");
    expect(after.non_class_sessions[0]?.status).toBe("no_class");
    expect(after.non_class_sessions[0]?.override_note).toBe(
      "Class moved to self-study per instructor notice",
    );

    // Next real class for 261449 skips overridden Dec 28 (no_class) and Dec 31 (self_study) -> Jan 4
    const overview = await getCourseOverview(
      handle.db,
      { course_code: "261449" },
      { now: fixedNow },
    );
    expect(overview.next_class?.id).toBe("261449-2027-01-04");
  });

  it("defaults get_agenda to today in Asia/Bangkok (+07:00) even across UTC date boundary", async () => {
    // 2026-12-27T18:30:00Z === 2026-12-28T01:30:00+07:00
    const bangkokDec28EarlyMorning = new Date("2026-12-27T18:30:00Z");

    const agenda = await getAgenda(
      handle.db,
      {},
      { now: bangkokDec28EarlyMorning },
    );

    expect(agenda.range).toEqual({ from: "2026-12-28", to: "2026-12-28" });
    expect(agenda.has_class).toBe(true);
    expect(agenda.classes[0]?.id).toBe("261449-2026-12-28");
  });

  it("returns course overview with next real class skipping no_class sessions", async () => {
    const overview = await getCourseOverview(
      handle.db,
      { course_code: "261306" },
      { now: fixedNow },
    );

    expect(overview.course.code).toBe("261306");
    expect(overview.course.lms_url).toBe(
      "https://mango-cmu.instructure.com/courses/34742",
    );
    expect(overview.next_class?.id).toBe("261306-2027-01-05");
    expect(overview.next_class?.status).toBe("class");
    expect(overview.pending_tasks).toHaveLength(5);
    expect(overview.resources.length).toBeGreaterThanOrEqual(2);
  });

  it("lists projects with accurate open_tasks_count", async () => {
    const res = await listProjects(handle.db, { status: "active" });

    expect(res.count).toBe(4);
    const icn = res.projects.find((p) => p.id === "icn_freeze");
    expect(icn).toBeDefined();
    expect(icn?.open_tasks_count).toBe(5);
    expect(icn?.repo_url).toBe("https://github.com/Khongpop3147/LastProject.git");
  });

  it("rejects invalid date formats, bad ranges, and invalid session statuses with ZodError", async () => {
    await expect(
      getAgenda(handle.db, { date: "2026-02-30" }),
    ).rejects.toThrow(ZodError);

    await expect(
      getAgenda(handle.db, { date: "28-12-2026" }),
    ).rejects.toThrow(ZodError);

    await expect(
      getAgenda(handle.db, { from: "2026-12-31", to: "2026-12-28" }),
    ).rejects.toThrow(ZodError);

    await expect(
      getAgenda(handle.db, { date: "2026-12-28", from: "2026-12-28" }),
    ).rejects.toThrow(ZodError);

    await expect(
      overrideSession(handle.db, {
        course_code: "261449",
        date: "2026-12-28",
        status: "cancelled",
        override_note: "Bad status",
      }),
    ).rejects.toThrow(ZodError);

    await expect(
      overrideSession(handle.db, {
        course_code: "261449",
        date: "2026-12-30",
        status: "no_class",
        override_note: "No session exists on Dec 30",
      }),
    ).rejects.toThrow(NotFoundError);
  });
});
