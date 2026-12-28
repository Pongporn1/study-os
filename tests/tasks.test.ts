import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { seedFromFile } from "../src/db/seed.js";
import { listDeadlines, markTaskDone, upsertTask } from "../src/core/tasks.js";
import { NotFoundError } from "../src/core/validators.js";
import { createHttpMcpServer } from "../src/mcp/http.js";
import type { AddressInfo } from "node:net";

describe("StudyOS Deadlines, Tasks & Validation", () => {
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

  it("computes days_remaining and is_overdue accurately in Asia/Bangkok (+07:00)", async () => {
    const res = await listDeadlines(
      handle.db,
      { days_ahead: 30 },
      { now: fixedNow },
    );

    expect(res.count).toBe(12);
    expect(res.overdue_count).toBe(0);
    expect(res.tasks.map((t) => t.id)).toEqual([
      "261449-a1",
      "261449-cp5",
      "261306-hw05-1",
      "261306-hw05-2",
      "206162-quiz-04",
      "261449-at1",
      "261449-l13-14-ex1",
      "261306-hw06",
      "206162-quiz-05",
      "261306-midterm",
      "206162-midterm",
      "261449-midterm",
    ]);

    expect(res.tasks[0]?.days_remaining).toBe(0);
    expect(res.tasks[0]?.is_overdue).toBe(false);

    expect(res.tasks[1]?.days_remaining).toBe(8);
    expect(res.tasks[1]?.is_overdue).toBe(false);

    expect(res.tasks[2]?.days_remaining).toBe(9);
    expect(res.tasks[2]?.is_overdue).toBe(false);

    expect(res.tasks[9]?.days_remaining).toBe(25);
    expect(res.tasks[9]?.is_overdue).toBe(false);

    expect(res.tasks[11]?.days_remaining).toBe(29);
    expect(res.tasks[11]?.is_overdue).toBe(false);
  });

  it("marks tasks overdue strictly according to +07:00 across UTC midnight boundary", async () => {
    // 2026-12-27T17:05:00Z === 2026-12-28T00:05:00+07:00
    // In UTC it's still Dec 27, but in Bangkok it's Dec 28 (past 23:59 +07:00 on Dec 27)
    const bangkokAfterMidnight = new Date("2026-12-27T17:05:00Z");

    const res = await listDeadlines(
      handle.db,
      { course_code: "261449", days_ahead: 30 },
      { now: bangkokAfterMidnight },
    );

    const a1 = res.tasks.find((t) => t.id === "261449-a1");
    expect(a1).toBeDefined();
    expect(a1?.is_overdue).toBe(true);
    expect(a1?.days_remaining).toBe(-1);
    expect(res.overdue_count).toBe(1);

    // Same Bangkok day, 30s past due -> days_remaining=0 and is_overdue=true
    const sameDayPastDue = new Date("2026-12-27T23:59:30+07:00");
    const sameDayRes = await listDeadlines(
      handle.db,
      { course_code: "261449", days_ahead: 1 },
      { now: sameDayPastDue },
    );
    expect(sameDayRes.tasks[0]?.days_remaining).toBe(0);
    expect(sameDayRes.tasks[0]?.is_overdue).toBe(true);
  });

  it("supports upsert_task create & update, preserving omitted fields and normalizing offsets to +07:00", async () => {
    const created = await upsertTask(
      handle.db,
      {
        id: "261441-lab1",
        title: "IoT MQTT Lab 1",
        type: "assignment",
        status: "todo",
        priority: "high",
        course_code: "261441",
        // Pass UTC Z timestamp — must normalize to +07:00
        due_at: "2026-12-30T16:59:00Z",
        weight_pct: 5,
      },
      { now: fixedNow },
    );

    expect(created.action).toBe("created");
    expect(created.task.due_at).toBe("2026-12-30T23:59:00+07:00");
    expect(created.task.course_code).toBe("261441");
    expect(created.task.weight_pct).toBe(5);

    const updated = await upsertTask(
      handle.db,
      {
        id: "261441-lab1",
        title: "IoT MQTT Lab 1 (Revised)",
        type: "assignment",
        status: "in_progress",
      },
      { now: fixedNow },
    );

    expect(updated.action).toBe("updated");
    expect(updated.task.title).toBe("IoT MQTT Lab 1 (Revised)");
    expect(updated.task.status).toBe("in_progress");
    // Preserved omitted optional fields
    expect(updated.task.due_at).toBe("2026-12-30T23:59:00+07:00");
    expect(updated.task.course_code).toBe("261441");
    expect(updated.task.weight_pct).toBe(5);
  });

  it("hides done tasks by default in list_deadlines and reveals them with include_done=true", async () => {
    await markTaskDone(handle.db, { task_id: "261449-a1" }, { now: fixedNow });

    const withoutDone = await listDeadlines(
      handle.db,
      { course_code: "261449", days_ahead: 30 },
      { now: fixedNow },
    );
    expect(withoutDone.tasks.some((t) => t.id === "261449-a1")).toBe(false);

    const withDone = await listDeadlines(
      handle.db,
      { course_code: "261449", days_ahead: 30, include_done: true },
      { now: fixedNow },
    );
    const a1 = withDone.tasks.find((t) => t.id === "261449-a1");
    expect(a1?.status).toBe("done");
  });

  it("rejects invalid task inputs with ZodError and unknown foreign keys with NotFoundError", async () => {
    // Missing timezone offset on due_at
    await expect(
      upsertTask(handle.db, {
        id: "bad-1",
        title: "Bad due date",
        type: "homework",
        status: "todo",
        due_at: "2026-12-27T23:59:00",
      }),
    ).rejects.toThrow(ZodError);

    // Invalid calendar date in due_at
    await expect(
      upsertTask(handle.db, {
        id: "bad-2",
        title: "Feb 30",
        type: "homework",
        status: "todo",
        due_at: "2026-02-30T23:59:00+07:00",
      }),
    ).rejects.toThrow(ZodError);

    // Invalid status enum
    await expect(
      upsertTask(handle.db, {
        id: "bad-3",
        title: "Bad status",
        type: "homework",
        status: "finished",
      }),
    ).rejects.toThrow(ZodError);

    // Invalid days_ahead
    await expect(
      listDeadlines(handle.db, { days_ahead: -5 }),
    ).rejects.toThrow(ZodError);

    // Non-existent course FK
    await expect(
      upsertTask(handle.db, {
        id: "bad-fk",
        title: "Missing course",
        type: "homework",
        status: "todo",
        course_code: "999999",
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it("serves GET /health and enforces Bearer auth on POST /mcp", async () => {
    const server = createHttpMcpServer({
      db: handle.db,
      authToken: "secret-test-token",
      nowProvider: () => fixedNow,
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });

    try {
      const addr = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      const healthRes = await fetch(`${baseUrl}/health`);
      expect(healthRes.status).toBe(200);
      const healthBody = (await healthRes.json()) as {
        status: string;
        service: string;
      };
      expect(healthBody.status).toBe("ok");
      expect(healthBody.service).toBe("study-os");

      const unauthRes = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {},
        }),
      });
      expect(unauthRes.status).toBe(401);

      const authRes = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          Authorization: "Bearer secret-test-token",
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {},
        }),
      });
      expect(authRes.status).toBe(200);
      const bodyText = await authRes.text();
      expect(bodyText).toContain("get_agenda");
      expect(bodyText).toContain("list_deadlines");
      expect(bodyText).toContain("upsert_task");
      expect(bodyText).toContain("override_session");
      expect(bodyText).toContain("get_course_overview");
      expect(bodyText).toContain("list_projects");
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });
});
