import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { resources, tasks } from "../src/db/schema.js";
import { seedFromFile } from "../src/db/seed.js";
import { createHttpMcpServer } from "../src/mcp/http.js";

describe("StudyOS Public Course Sharing (/api/courses/:code/share & /api/public/courses/:token)", () => {
  let handle: DbHandle;
  let server: Server;
  let baseUrl: string;

  const authToken = "course-share-test-secret";
  const fixedNow = new Date("2026-12-29T18:00:00+07:00");

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);

    // Ensure 261306 has a private reminder + private mine_note to verify privacy filtering
    await handle.db
      .insert(tasks)
      .values({
        id: "rem-261306-private-test",
        course_code: "261306",
        project_id: null,
        title: "เตือนส่วนตัว ห้ามหลุดไปหน้าสาธารณะ",
        type: "reminder",
        due_at: "2027-01-10T18:00:00+07:00",
        weight_pct: null,
        status: "todo",
        priority: "medium",
        notes: "private reminder",
        updated_at: "2026-12-29T18:00:00+07:00",
      })
      .onConflictDoNothing();

    await handle.db
      .insert(resources)
      .values({
        id: "res-261306-local-mine-note",
        course_code: "261306",
        project_id: null,
        title: "MINE Book Private Local Path",
        kind: "mine_note",
        url: "C:\\Users\\secret\\private-notes.md",
        last_checked_at: "2026-12-29T18:00:00+07:00",
      })
      .onConflictDoNothing();

    server = createHttpMcpServer({
      db: handle.db,
      authToken,
      nowProvider: () => fixedNow,
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    handle.client.close();
  });

  async function loginAndGetCookie(): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: authToken }),
    });
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") ?? "";
    return setCookie.split(";")[0] ?? "";
  }

  it("blocks unauthenticated share mutation (401) and returns 404 for unknown share tokens", async () => {
    const unauthMutate = await fetch(`${baseUrl}/api/courses/261306/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: true }),
    });
    expect(unauthMutate.status).toBe(401);

    const unknownPublic = await fetch(
      `${baseUrl}/api/public/courses/cs_does_not_exist`,
    );
    expect(unknownPublic.status).toBe(404);
  });

  it("enables public read-only sharing for 261306 without login and filters out private mine_note, instructor_email, mine_book_path, and reminders", async () => {
    const cookie = await loginAndGetCookie();

    // Enable sharing with custom note
    const shareRes = await fetch(`${baseUrl}/api/courses/261306/share`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
      },
      body: JSON.stringify({
        enabled: true,
        show_resources: true,
        show_sessions: true,
        show_tasks: true,
        custom_note: "รวมเอกสารและตารางเรียน 261306 สำหรับเพื่อนร่วมคลาส",
      }),
    });
    expect(shareRes.status).toBe(200);
    const shareJson = (await shareRes.json()) as {
      share: {
        course_code: string;
        share_token: string;
        enabled: boolean;
        custom_note: string | null;
      };
    };
    expect(shareJson.share.course_code).toBe("261306");
    expect(shareJson.share.enabled).toBe(true);
    expect(shareJson.share.share_token).toMatch(/^cs_[A-Za-z0-9_-]{16,}$/);
    expect(shareJson.share.custom_note).toContain("261306");

    // Verify GET /api/courses includes course_shares
    const coursesRes = await fetch(`${baseUrl}/api/courses`, {
      headers: { Cookie: cookie },
    });
    expect(coursesRes.status).toBe(200);
    const coursesJson = (await coursesRes.json()) as {
      course_shares: Array<{ course_code: string; share_token: string; enabled: boolean }>;
    };
    expect(
      coursesJson.course_shares.some(
        (s) =>
          s.course_code === "261306" &&
          s.share_token === shareJson.share.share_token &&
          s.enabled,
      ),
    ).toBe(true);

    // Fetch public endpoint WITHOUT any cookies or Authorization header
    const publicRes = await fetch(
      `${baseUrl}/api/public/courses/${encodeURIComponent(shareJson.share.share_token)}`,
    );
    expect(publicRes.status).toBe(200);
    const publicJson = (await publicRes.json()) as {
      course: Record<string, unknown>;
      share: { custom_note: string | null };
      resources: Array<{ id: string; kind: string }>;
      sessions: Array<{ id: string; course_code: string }>;
      tasks: Array<{ id: string; type: string }>;
    };

    expect(publicJson.course.code).toBe("261306");
    expect(publicJson.share.custom_note).toContain("เพื่อนร่วมคลาส");
    expect(publicJson.resources.length).toBeGreaterThan(0);
    expect(publicJson.sessions.length).toBeGreaterThan(0);

    // Strict privacy checks
    expect(publicJson.course).not.toHaveProperty("mine_book_path");
    expect(publicJson.course).not.toHaveProperty("instructor_email");
    expect(publicJson.resources.some((r) => r.kind === "mine_note")).toBe(false);
    expect(
      publicJson.resources.some((r) => r.id === "res-261306-local-mine-note"),
    ).toBe(false);
    expect(publicJson.tasks.some((t) => t.type === "reminder")).toBe(false);
    expect(
      publicJson.tasks.some((t) => t.id === "rem-261306-private-test"),
    ).toBe(false);
  });

  it("respects section visibility toggles, disabling, and token regeneration", async () => {
    const cookie = await loginAndGetCookie();

    // 1. Enable with sessions & tasks hidden
    const firstRes = await fetch(`${baseUrl}/api/courses/261306/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        enabled: true,
        show_resources: true,
        show_sessions: false,
        show_tasks: false,
      }),
    });
    const firstToken = (
      (await firstRes.json()) as { share: { share_token: string } }
    ).share.share_token;

    const pub1 = await fetch(`${baseUrl}/api/public/courses/${firstToken}`);
    expect(pub1.status).toBe(200);
    const body1 = (await pub1.json()) as {
      resources: unknown[];
      sessions: unknown[];
      tasks: unknown[];
    };
    expect(body1.resources.length).toBeGreaterThan(0);
    expect(body1.sessions).toHaveLength(0);
    expect(body1.tasks).toHaveLength(0);

    // 2. Disable sharing -> public route immediately 404s
    const disableRes = await fetch(`${baseUrl}/api/courses/261306/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ enabled: false }),
    });
    expect(disableRes.status).toBe(200);

    const pubDisabled = await fetch(
      `${baseUrl}/api/public/courses/${firstToken}`,
    );
    expect(pubDisabled.status).toBe(404);

    // 3. Re-enable with regenerated token -> old token 404s, new token 200s
    const regenRes = await fetch(`${baseUrl}/api/courses/261306/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ enabled: true, regenerate_token: true }),
    });
    expect(regenRes.status).toBe(200);
    const secondToken = (
      (await regenRes.json()) as { share: { share_token: string } }
    ).share.share_token;
    expect(secondToken).not.toBe(firstToken);

    expect(
      (await fetch(`${baseUrl}/api/public/courses/${firstToken}`)).status,
    ).toBe(404);
    expect(
      (await fetch(`${baseUrl}/api/public/courses/${secondToken}`)).status,
    ).toBe(200);
  });
});
