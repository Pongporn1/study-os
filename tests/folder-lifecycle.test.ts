import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { seedFromFile } from "../src/db/seed.js";
import {
  archiveCoursesByTerm,
  listCourses,
  patchCourseMeta,
  upsertCourse,
} from "../src/core/courses.js";
import { createWorkerHandler, type WorkerEnv } from "../src/mcp/worker.js";
import {
  createSignedSessionCookieValue,
  SESSION_COOKIE_NAME,
} from "../src/web/auth.js";

describe("StudyOS — Future-Proof Folder Lifecycle (Spaces, Pin, Archive & Term History)", () => {
  let handle: DbHandle;
  const fixedNow = new Date("2027-01-01T02:55:00+07:00");

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);
  });

  afterEach(() => {
    handle.client.close();
  });

  it("supports creating work/project/personal spaces alongside university courses, pinning, and archiving by folder or entire term", async () => {
    // 1. Create a future career work folder alongside university courses
    const created = await upsertCourse(
      handle.db,
      {
        code: "ENG-CORE",
        name: "Backend Platform Engineering",
        term: "2027 · Q1",
        space_kind: "work",
        group_name: "Engineering Team",
        pinned: true,
      },
      { now: fixedNow },
    );
    expect(created.action).toBe("created");
    expect(created.course.space_kind).toBe("work");
    expect(created.course.group_name).toBe("Engineering Team");
    expect(created.course.pinned).toBe(1);
    expect(created.course.archived).toBe(0);

    // 2. Verify pinned folders float to the top of listCourses
    const initialList = await listCourses(handle.db);
    expect(initialList.courses[0]?.code).toBe("ENG-CORE");

    // 3. Pin an active university course
    const pinned = await patchCourseMeta(
      handle.db,
      "261306",
      { pinned: true, group_name: "Year 3" },
      { now: fixedNow },
    );
    expect(pinned.course.pinned).toBe(1);
    expect(pinned.course.group_name).toBe("Year 3");

    // 4. Archive an entire graduated semester ("2/2569") -> auto-unpins & moves to archive without deleting data
    const batch = await archiveCoursesByTerm(
      handle.db,
      { term: "2/2569", archived: true },
      { now: fixedNow },
    );
    expect(batch.updated_count).toBeGreaterThanOrEqual(4);

    // Active-only query now shows ONLY the career work folder!
    const activeOnly = await listCourses(handle.db, { include_archived: false });
    expect(activeOnly.courses.map((c) => c.code)).toEqual(["ENG-CORE"]);

    // Full query still retains 100% of graduated history
    const allWithHistory = await listCourses(handle.db);
    const archived261306 = allWithHistory.courses.find(
      (c) => c.code === "261306",
    );
    expect(archived261306?.archived).toBe(1);
    expect(archived261306?.pinned).toBe(0);
  });

  it("exposes owner-scoped PATCH /api/courses/:code and POST /api/courses/archive-term with strict tenant isolation", async () => {
    const authToken = "folder-lifecycle-secret";
    const env: WorkerEnv = { MCP_AUTH_TOKEN: authToken, TZ: "Asia/Bangkok" };
    const worker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
    });

    const ownerHeaders = {
      Authorization: `Bearer ${authToken}`,
      "Content-Type": "application/json",
    };

    // PATCH pin + space_kind on owner course
    const patchRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/courses/206162", {
        method: "PATCH",
        headers: ownerHeaders,
        body: JSON.stringify({ pinned: true, group_name: "Midterm Focus" }),
      }),
      env,
    );
    expect(patchRes.status).toBe(200);
    expect(await patchRes.json()).toMatchObject({
      course: { code: "206162", pinned: 1, group_name: "Midterm Focus" },
    });

    // Archive entire term via API
    const termRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/courses/archive-term", {
        method: "POST",
        headers: ownerHeaders,
        body: JSON.stringify({ term: "2/2569", archived: true }),
      }),
      env,
    );
    expect(termRes.status).toBe(200);
    expect(await termRes.json()).toMatchObject({
      term: "2/2569",
      archived: true,
    });

    // Non-owner user cannot patch owner's course (404)
    const otherCookie = `${SESSION_COOKIE_NAME}=${createSignedSessionCookieValue(
      authToken,
      { ownerId: "usr_other9999999999", role: "user", email: "other@example.com" },
      fixedNow,
    )}`;
    const crossPatch = await worker.fetch(
      new Request("https://study-os.workers.dev/api/courses/206162", {
        method: "PATCH",
        headers: {
          Cookie: otherCookie,
          Origin: "https://study-os.workers.dev",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ archived: false }),
      }),
      env,
    );
    expect(crossPatch.status).toBe(404);
  });
});
