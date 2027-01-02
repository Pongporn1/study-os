import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { ingestProposals, sessions, tasks } from "../src/db/schema.js";
import { seedFromFile } from "../src/db/seed.js";
import { markTaskDone } from "../src/core/tasks.js";
import { proposeIngest } from "../src/ingest/apply.js";
import { createHttpMcpServer } from "../src/mcp/http.js";
import type { CalendarApiClient } from "../src/sync/google-calendar.js";
import type { DriveApiClient } from "../src/sync/google-drive.js";

describe("StudyOS Phase 4 — Thin Mobile-First Web Dashboard", () => {
  let handle: DbHandle;
  let server: Server;
  let baseUrl: string;

  const authToken = "phase4-super-secret-token";
  const fixedNow = new Date("2026-12-27T21:30:00+07:00");

  let mockCalendarClient: CalendarApiClient;
  let mockDriveClient: DriveApiClient;

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);

    mockCalendarClient = {
      createEvent: vi.fn(async () => ({ id: "evt-mock-1" })),
      updateEvent: vi.fn(async (_c, id) => ({ id })),
      deleteEvent: vi.fn(async () => {}),
    };

    mockDriveClient = {
      listFolderFiles: vi.fn(async () => [
        {
          id: "drv-ho11",
          name: "261306-ho11.pdf",
          mimeType: "application/pdf",
          modifiedTime: "2026-12-27T14:00:00Z",
          webViewLink: "https://drive.google.com/file/d/drv-ho11/view",
        },
      ]),
    };

    server = createHttpMcpServer({
      db: handle.db,
      authToken,
      nowProvider: () => fixedNow,
      syncCalendarDeps: {
        calendarClient: mockCalendarClient,
        calendarId: "academic-companion",
      },
      driveCheckDeps: {
        driveClient: mockDriveClient,
        channels: [],
      },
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
    const res = await fetch(`${baseUrl}/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Origin: baseUrl,
      },
      body: new URLSearchParams({ token: authToken, next: "/" }).toString(),
      redirect: "manual",
    });
    expect(res.status).toBe(303);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    // Raw secret must never be stored directly in the cookie value
    expect(setCookie).not.toContain(authToken);
    const cookiePair = setCookie.split(";")[0] ?? "";
    expect(cookiePair).toContain("study_os_session=");
    return cookiePair;
  }

  it("redirects unauthenticated GET / to /login (302) and returns 401 on unauthenticated POST /api/*", async () => {
    const webRes = await fetch(`${baseUrl}/`, { redirect: "manual" });
    expect(webRes.status).toBe(302);
    expect(webRes.headers.get("location")).toBe("/login?next=%2F");

    const tasksPageRes = await fetch(`${baseUrl}/tasks`, {
      redirect: "manual",
    });
    expect(tasksPageRes.status).toBe(302);
    expect(tasksPageRes.headers.get("location")).toBe("/login?next=%2Ftasks");

    const apiToggleRes = await fetch(`${baseUrl}/api/tasks/261449-a1/toggle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(apiToggleRes.status).toBe(401);

    const apiCreateRes = await fetch(`${baseUrl}/api/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Unauthorized task" }),
    });
    expect(apiCreateRes.status).toBe(401);
  });

  it("rejects wrong token on POST /login with 401, sets HttpOnly cookie on valid token, and blocks cross-origin CSRF", async () => {
    const badFormRes = await fetch(`${baseUrl}/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Origin: baseUrl,
      },
      body: new URLSearchParams({ token: "wrong-token" }).toString(),
      redirect: "manual",
    });
    expect(badFormRes.status).toBe(401);
    expect(badFormRes.headers.get("set-cookie")).toBeNull();

    const badJsonRes = await fetch(`${baseUrl}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseUrl },
      body: JSON.stringify({ token: "wrong-token" }),
    });
    expect(badJsonRes.status).toBe(401);

    // Open redirect attempt must fall back to "/"
    const safeRedirectRes = await fetch(`${baseUrl}/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Origin: baseUrl,
      },
      body: new URLSearchParams({
        token: authToken,
        next: "//evil.example/phish",
      }).toString(),
      redirect: "manual",
    });
    expect(safeRedirectRes.status).toBe(303);
    expect(safeRedirectRes.headers.get("location")).toBe("/");

    const cookie = await loginAndGetCookie();

    // Cross-origin CSRF attempt with valid session cookie MUST be rejected with 403
    const csrfRes = await fetch(`${baseUrl}/api/tasks/261449-a1/toggle`, {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: "https://evil.example",
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    expect(csrfRes.status).toBe(403);
  });

  it("renders authenticated GET /, GET /tasks, and GET /proposals with real data and strict XSS escaping", async () => {
    const cookie = await loginAndGetCookie();

    // Stage a pending proposal containing XSS payload and protected_done_status
    await markTaskDone(handle.db, { task_id: "261449-a1" }, { now: fixedNow });
    const xssString = `<script>alert("xss")</script>`;

    await proposeIngest(
      handle.db,
      {
        source_kind: "text",
        source_ref: `syllabus-${xssString}.pdf`,
        course_code: "261306",
        payload: {
          sessions: [
            {
              id: "261306-2027-03-16",
              course_code: "261306",
              date: "2027-03-16",
              start_time: "11:00",
              end_time: "12:30",
              title: `Makeup Lecture ${xssString}`,
              status: "makeup",
            },
          ],
          tasks: [
            {
              id: "261449-a1",
              course_code: "261449",
              title: "A1 Test Plan",
              type: "assignment",
              status: "todo",
            },
          ],
        },
      },
      { now: fixedNow },
    );

    // Create a task with XSS payload via POST /api/tasks
    const createRes = await fetch(`${baseUrl}/api/tasks`, {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: baseUrl,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: "xss-test-task",
        title: `Read ${xssString}`,
        type: "reading",
        status: "todo",
        course_code: "261306",
        due_at: "2026-12-28T23:59:00+07:00",
      }),
    });
    expect(createRes.status).toBe(201);

    // 1. GET /?week=2026-12-28 (Mon Dec 28 -> Sun Jan 3)
    const weekRes = await fetch(`${baseUrl}/?week=2026-12-28`, {
      headers: { Cookie: cookie },
    });
    expect(weekRes.status).toBe(200);
    const weekHtml = await weekRes.text();
    expect(weekHtml).toContain("[CLASS]");
    expect(weekHtml).toContain("[NO CLASS]");
    expect(weekHtml).toContain("[SELF-STUDY]");
    expect(weekHtml).toContain("413A");
    expect(weekHtml).toContain("Session 13: Test levels &amp; test doubles");
    // Bottom nav badge shows 1 pending proposal
    expect(weekHtml).toContain(`id="nav-pending-badge">1<`);
    // XSS escaped on week page due task
    expect(weekHtml).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(weekHtml).not.toContain(xssString);

    // 2. GET /tasks
    const tasksRes = await fetch(`${baseUrl}/tasks`, {
      headers: { Cookie: cookie },
    });
    expect(tasksRes.status).toBe(200);
    const tasksHtml = await tasksRes.text();
    expect(tasksHtml).toContain("การบ้านที่ 6: PMF &amp; CDF");
    expect(tasksHtml).toContain("Midterm Exam");
    expect(tasksHtml).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(tasksHtml).not.toContain(xssString);

    // 3. GET /proposals
    const propRes = await fetch(`${baseUrl}/proposals`, {
      headers: { Cookie: cookie },
    });
    expect(propRes.status).toBe(200);
    const propHtml = await propRes.text();
    expect(propHtml).toContain("CREATE");
    expect(propHtml).toContain("protected_done_status");
    expect(propHtml).toContain("Approve &amp; Apply");
    expect(propHtml).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(propHtml).not.toContain(xssString);
  });

  it("toggles task status in DB via POST /api/tasks/:id/toggle", async () => {
    const cookie = await loginAndGetCookie();

    // Initially 'todo'
    const [before] = await handle.db
      .select()
      .from(tasks)
      .where(eq(tasks.id, "261449-a1"));
    expect(before?.status).toBe("todo");

    // Toggle 1: todo -> done
    const res1 = await fetch(`${baseUrl}/api/tasks/261449-a1/toggle`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: "{}",
    });
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as { task: { status: string } };
    expect(body1.task.status).toBe("done");

    const [mid] = await handle.db
      .select()
      .from(tasks)
      .where(eq(tasks.id, "261449-a1"));
    expect(mid?.status).toBe("done");

    // Toggle 2: done -> todo (also verify Bearer auth works on /api/*)
    const res2 = await fetch(`${baseUrl}/api/tasks/261449-a1/toggle`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${authToken}`,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    expect(res2.status).toBe(200);
    const [after] = await handle.db
      .select()
      .from(tasks)
      .where(eq(tasks.id, "261449-a1"));
    expect(after?.status).toBe("todo");
  });

  it("approves and rejects proposals via API routes and enforces transactional safety", async () => {
    const cookie = await loginAndGetCookie();

    const pApprove = await proposeIngest(
      handle.db,
      {
        source_kind: "syllabus_pdf",
        source_ref: "261306-v3.pdf",
        course_code: "261306",
        payload: {
          sessions: [
            {
              id: "261306-2027-03-16",
              course_code: "261306",
              date: "2027-03-16",
              start_time: "11:00",
              end_time: "12:30",
              title: "Makeup Lecture: Final Review",
              status: "makeup",
            },
          ],
        },
      },
      { now: fixedNow },
    );

    const pReject = await proposeIngest(
      handle.db,
      {
        source_kind: "syllabus_image",
        source_ref: "bad-ocr.png",
        course_code: "261306",
        payload: {
          tasks: [
            {
              id: "261306-bogus-task",
              course_code: "261306",
              title: "Bogus OCR Task",
              type: "quiz",
              status: "todo",
            },
          ],
        },
      },
      { now: fixedNow },
    );

    // Approve pApprove
    const approveRes = await fetch(
      `${baseUrl}/api/proposals/${pApprove.proposal_id}/approve`,
      {
        method: "POST",
        headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
        body: JSON.stringify({ note: "Approved from mobile" }),
      },
    );
    expect(approveRes.status).toBe(200);
    const approveData = (await approveRes.json()) as { status: string };
    expect(approveData.status).toBe("applied");

    const [createdSession] = await handle.db
      .select()
      .from(sessions)
      .where(eq(sessions.id, "261306-2027-03-16"));
    expect(createdSession?.title).toBe("Makeup Lecture: Final Review");

    const [propAppliedRow] = await handle.db
      .select()
      .from(ingestProposals)
      .where(eq(ingestProposals.id, pApprove.proposal_id));
    expect(propAppliedRow?.status).toBe("applied");

    // Duplicate approve returns 409 Conflict
    const dupRes = await fetch(
      `${baseUrl}/api/proposals/${pApprove.proposal_id}/approve`,
      {
        method: "POST",
        headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
        body: "{}",
      },
    );
    expect(dupRes.status).toBe(409);

    // Reject pReject
    const rejectRes = await fetch(
      `${baseUrl}/api/proposals/${pReject.proposal_id}/reject`,
      {
        method: "POST",
        headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
        body: JSON.stringify({ note: "OCR hallucination" }),
      },
    );
    expect(rejectRes.status).toBe(200);
    const rejectData = (await rejectRes.json()) as { status: string };
    expect(rejectData.status).toBe("rejected");

    const [bogusTask] = await handle.db
      .select()
      .from(tasks)
      .where(eq(tasks.id, "261306-bogus-task"));
    expect(bogusTask).toBeUndefined();
  });

  it("supports dry-run Calendar Sync and Drive Check via /api/sync/* routes", async () => {
    const cookie = await loginAndGetCookie();

    const calRes = await fetch(`${baseUrl}/api/sync/calendar`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: JSON.stringify({ dry_run: true }),
    });
    expect(calRes.status).toBe(200);
    const calBody = (await calRes.json()) as {
      dry_run: boolean;
      created: number;
    };
    expect(calBody.dry_run).toBe(true);
    expect(calBody.created).toBe(86);
    expect(mockCalendarClient.createEvent).not.toHaveBeenCalled();

    const drvRes = await fetch(`${baseUrl}/api/sync/drive`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: JSON.stringify({ dry_run: true }),
    });
    expect(drvRes.status).toBe(200);
    const drvBody = (await drvRes.json()) as {
      dry_run: boolean;
      total_new_files: number;
    };
    expect(drvBody.dry_run).toBe(true);
    expect(drvBody.total_new_files).toBe(1);
  });

  it("serves /courses hub tabs and full web CRUD routes (sessions, courses, projects, resources, delete task, custom alert)", async () => {
    const cookie = await loginAndGetCookie();

    // GET /courses tabs
    for (const tab of ["courses", "projects", "resources"]) {
      const res = await fetch(`${baseUrl}/courses?tab=${tab}`, {
        headers: { Cookie: cookie },
      });
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain("วิชาและโปรเจกต์");
    }

    // Create & override & delete session
    const sessCreate = await fetch(`${baseUrl}/api/sessions`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: JSON.stringify({
        course_code: "261449",
        date: "2027-01-14",
        start_time: "09:30",
        end_time: "11:00",
        title: "Review Session",
        status: "class",
      }),
    });
    expect(sessCreate.status).toBe(201);

    const sessOverride = await fetch(`${baseUrl}/api/sessions/override`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: JSON.stringify({
        course_code: "261449",
        date: "2027-01-14",
        status: "no_class",
        override_note: "Cancelled via UI",
      }),
    });
    expect(sessOverride.status).toBe(200);

    const sessDelete = await fetch(`${baseUrl}/api/sessions/delete`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: JSON.stringify({ id: "261449-2027-01-14" }),
    });
    expect(sessDelete.status).toBe(200);

    // Create & delete reminder task
    const remCreate = await fetch(`${baseUrl}/api/tasks`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "rem-ui-1",
        title: "เตือนเตรียมสไลด์",
        type: "reminder",
        status: "todo",
        due_at: "2026-12-29T10:00:00+07:00",
      }),
    });
    expect(remCreate.status).toBe(201);

    const remDel = await fetch(`${baseUrl}/api/tasks/rem-ui-1/delete`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: "{}",
    });
    expect(remDel.status).toBe(200);

    // Custom alert preview (no channels configured -> 200 with formatted text + warning)
    const alertRes = await fetch(`${baseUrl}/api/notify/send`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "ทดสอบเตือน",
        message: "ข้อความทดสอบจากหน้าเว็บ",
        dry_run: true,
      }),
    });
    expect(alertRes.status).toBe(200);
    const alertJson = (await alertRes.json()) as { text: string };
    expect(alertJson.text).toContain("ทดสอบเตือน");
  });

  it("serves public PWA manifest, Apple Touch PNG icon, and clean StudyOS login metadata without auth", async () => {
    const manifestRes = await fetch(`${baseUrl}/manifest.webmanifest`);
    expect(manifestRes.status).toBe(200);
    const manifest = (await manifestRes.json()) as {
      short_name: string;
      display: string;
      start_url: string;
      icons: Array<{ src: string; sizes: string }>;
    };
    expect(manifest.short_name).toBe("StudyOS");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/");
    expect(manifest.icons.some((i) => i.src === "/apple-touch-icon.png")).toBe(true);

    const iconRes = await fetch(`${baseUrl}/apple-touch-icon.png`);
    expect(iconRes.status).toBe(200);
    expect(iconRes.headers.get("content-type")).toBe("image/png");
    const iconBytes = new Uint8Array(await iconRes.arrayBuffer());
    // Valid PNG magic signature
    expect(Array.from(iconBytes.slice(0, 4))).toEqual([137, 80, 78, 71]);

    const loginRes = await fetch(`${baseUrl}/login`);
    expect(loginRes.status).toBe(200);
    const loginHtml = await loginRes.text();
    expect(loginHtml).toContain("<title>StudyOS</title>");
    expect(loginHtml).toContain('apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"');
    expect(loginHtml).toContain('name="apple-mobile-web-app-title" content="StudyOS"');
  });

  it("renders complete Operate dashboard on GET / with top monthly calendar, combined exam schedule, metrics, weekly schedule, courses table, deadlines, projects, HITL banner, and sync telemetry", async () => {
    const cookie = await loginAndGetCookie();

    // Mark one task done so completion percentage is non-zero and stage one pending proposal
    await markTaskDone(handle.db, { task_id: "261449-a1" }, { now: fixedNow });
    await proposeIngest(
      handle.db,
      {
        source_kind: "text",
        source_ref: "midterm-update.md",
        course_code: "261449",
        payload: {
          tasks: [
            {
              id: "261449-review-note",
              course_code: "261449",
              title: "Review Test Doubles",
              type: "reading",
              status: "todo",
            },
          ],
        },
      },
      { now: fixedNow },
    );

    const res = await fetch(`${baseUrl}/?week=2026-12-28`, {
      headers: { Cookie: cookie },
    });
    expect(res.status).toBe(200);
    const html = await res.text();

    // Modern Web Guidance & mobile-native craft hooks
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain("interactive-widget=resizes-content");
    expect(html).toContain('id="confirm-dialog"');

    // Pending HITL banner
    expect(html).toContain("Proposal จาก AI รอตรวจสอบ");
    expect(html).toContain("ตรวจสอบคิวอนุมัติ");

    // 3-cell contextual metrics
    expect(html).toContain("คาบเรียนถัดไป");
    expect(html).toContain("งานด่วน ≤ 72 ชม.");
    expect(html).toContain("ความคืบหน้างาน");

    // Top unified hub: interactive Monthly Calendar + combined clickable Exam Schedule
    expect(html).toContain('id="monthly-calendar"');
    expect(html).toContain("ธันวาคม 2026");
    expect(html).toContain('data-cal-date="2026-12-28"');
    expect(html).toContain('id="top-exam-list"');
    expect(html).toContain('data-cal-jump="2027-01-21"');
    expect(html).toContain("ตารางสอบ");
    expect(html).toContain("Midterm Exam");
    expect(html).toContain("Final Exam");

    // Weekly schedule section
    expect(html).toContain("ตารางเรียนรายสัปดาห์");
    expect(html).toContain('id="day-2026-12-28"');

    // Course workload table (all 4 seeded courses)
    expect(html).toContain("รายวิชาทั้งหมด (4)");
    expect(html).toContain("Probability and Statistics");
    expect(html).toContain("Software Testing for CPE");
    expect(html).toContain("IoT and Big Data");
    expect(html).toContain("Calculus 2");

    // Actionable deadlines rail + active projects + sync telemetry
    expect(html).toContain("งานด่วนและกำลังจะถึง");
    expect(html).toContain("data-toggle-task=");
    expect(html).toContain("โปรเจกต์ที่กำลังทำ");
    expect(html).toContain("icn_freeze");
    expect(html).toContain("piggynote");
    expect(html).toContain("ซิงก์และระบบอัตโนมัติ");
    expect(html).toContain("1 โฟลเดอร์");
  });

  it("exposes JSON read/auth APIs (/api/auth/*, /api/overview, /api/tasks, /api/courses, /api/proposals) reusing core queries", async () => {
    // Public auth status before login
    const statusBefore = await fetch(`${baseUrl}/api/auth/status`);
    expect(statusBefore.status).toBe(200);
    const statusBeforeJson = (await statusBefore.json()) as {
      authenticated: boolean;
      today: string;
    };
    expect(statusBeforeJson.authenticated).toBe(false);
    expect(statusBeforeJson.today).toBe("2026-12-27");

    // Protected GET APIs return 401 before auth
    for (const path of ["/api/overview", "/api/tasks", "/api/courses", "/api/proposals"]) {
      const unauth = await fetch(`${baseUrl}${path}`);
      expect(unauth.status).toBe(401);
    }

    // Login via JSON /api/auth/login
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseUrl },
      body: JSON.stringify({ token: "wrong" }),
    });
    expect(badLogin.status).toBe(401);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseUrl },
      body: JSON.stringify({ token: authToken }),
    });
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get("set-cookie") ?? "";
    const cookie = setCookie.split(";")[0] ?? "";
    expect(cookie).toContain("study_os_session=");

    const statusAfter = await fetch(`${baseUrl}/api/auth/status`, {
      headers: { Cookie: cookie },
    });
    expect(statusAfter.status).toBe(200);
    expect(((await statusAfter.json()) as { authenticated: boolean }).authenticated).toBe(true);

    // GET /api/overview?week=2026-12-28
    const ovRes = await fetch(`${baseUrl}/api/overview?week=2026-12-28`, {
      headers: { Cookie: cookie },
    });
    expect(ovRes.status).toBe(200);
    const ovJson = (await ovRes.json()) as {
      today: string;
      week: { monday: string; sunday: string };
      agenda: { classes: unknown[]; non_class_sessions: unknown[] };
      courses: Array<{ code: string }>;
      exams: Array<{ id: string; type: string; weight_pct: number | null }>;
      kpi: { week_class_count: number; pending_proposals_count: number };
    };
    expect(ovJson.today).toBe("2026-12-27");
    expect(ovJson.week.monday).toBe("2026-12-28");
    expect(ovJson.agenda.classes.length).toBeGreaterThan(0);
    expect(ovJson.courses.length).toBe(4);
    expect(ovJson.exams.length).toBeGreaterThan(0);
    expect(ovJson.exams.every((e) => e.type === "exam")).toBe(true);
    expect(ovJson.kpi.week_class_count).toBe(ovJson.agenda.classes.length);

    // GET /api/tasks & filtered by course
    const tasksRes = await fetch(`${baseUrl}/api/tasks?course=261306`, {
      headers: { Cookie: cookie },
    });
    expect(tasksRes.status).toBe(200);
    const tasksJson = (await tasksRes.json()) as {
      count: number;
      tasks: Array<{ course_code: string | null }>;
      courses: unknown[];
      projects: unknown[];
    };
    expect(tasksJson.count).toBeGreaterThan(0);
    expect(tasksJson.tasks.every((t) => t.course_code === "261306")).toBe(true);

    // GET /api/courses & GET /api/courses/:code
    const coursesRes = await fetch(`${baseUrl}/api/courses`, {
      headers: { Cookie: cookie },
    });
    expect(coursesRes.status).toBe(200);
    const coursesJson = (await coursesRes.json()) as {
      courses: Array<{ code: string; sessions_count: number }>;
      projects: unknown[];
      resources: unknown[];
      drive_watches: unknown[];
    };
    expect(coursesJson.courses.length).toBe(4);
    expect(coursesJson.projects.length).toBeGreaterThan(0);

    const courseOneRes = await fetch(`${baseUrl}/api/courses/261449`, {
      headers: { Cookie: cookie },
    });
    expect(courseOneRes.status).toBe(200);
    const courseOne = (await courseOneRes.json()) as { course: { code: string } };
    expect(courseOne.course.code).toBe("261449");

    // Stage proposal and verify GET /api/proposals
    await proposeIngest(
      handle.db,
      {
        source_kind: "text",
        source_ref: "api-test.txt",
        course_code: "261306",
        payload: {
          tasks: [
            {
              id: "261306-api-prop-1",
              course_code: "261306",
              title: "API Proposal Task",
              type: "homework",
              status: "todo",
            },
          ],
        },
      },
      { now: fixedNow },
    );
    const propRes = await fetch(`${baseUrl}/api/proposals`, {
      headers: { Cookie: cookie },
    });
    expect(propRes.status).toBe(200);
    const propJson = (await propRes.json()) as {
      count: number;
      pending_count: number;
      proposals: Array<{ id: string; status: string; diff_summary: unknown }>;
    };
    expect(propJson.pending_count).toBe(1);
    expect(propJson.proposals[0]?.diff_summary).toBeTruthy();

    // Logout clears cookie
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl },
    });
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("set-cookie") ?? "").toContain("Max-Age=0");
  });

  it("publishes Gemini agent alerts into /api/overview agent_alerts and dismisses them", async () => {
    const cookie = await loginAndGetCookie();

    // Send an agent-channel alert (same backend path as MCP send_notification)
    const sendRes = await fetch(`${baseUrl}/api/notify/send`, {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: baseUrl,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Gemini เตือนก่อนเข้าเรียน",
        message: "อย่าลืมส่งแล็บ 261449 ก่อน 18:00 น.",
        channel: "agent",
        dry_run: false,
      }),
    });
    expect(sendRes.status).toBe(200);
    const sendJson = (await sendRes.json()) as {
      sent_count: number;
      warnings: string[];
    };
    expect(sendJson.sent_count).toBe(1);
    expect(sendJson.warnings).toEqual([]);

    // Confirm alert appears in GET /api/overview agent_alerts
    const ov1Res = await fetch(`${baseUrl}/api/overview`, {
      headers: { Cookie: cookie },
    });
    expect(ov1Res.status).toBe(200);
    const ov1 = (await ov1Res.json()) as {
      agent_alerts: Array<{
        id: string;
        kind: string;
        source: string;
        title: string;
        body: string;
        action_type: string;
        action_id: string | null;
      }>;
    };
    const geminiAlert = ov1.agent_alerts.find(
      (a) => a.kind === "gemini" && a.title === "Gemini เตือนก่อนเข้าเรียน",
    );
    expect(geminiAlert).toBeDefined();
    expect(geminiAlert?.source).toBe("mcp");
    expect(geminiAlert?.body).toContain("261449");
    expect(geminiAlert?.action_type).toBe("dismiss");
    expect(geminiAlert?.action_id).toBeTruthy();

    // Dismiss the alert via POST /api/agent-feed/dismiss
    const dismissRes = await fetch(`${baseUrl}/api/agent-feed/dismiss`, {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: baseUrl,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ dedupe_key: geminiAlert!.action_id }),
    });
    expect(dismissRes.status).toBe(200);

    // Confirm alert is gone from GET /api/overview
    const ov2Res = await fetch(`${baseUrl}/api/overview`, {
      headers: { Cookie: cookie },
    });
    expect(ov2Res.status).toBe(200);
    const ov2 = (await ov2Res.json()) as {
      agent_alerts: Array<{ id: string; title: string }>;
    };
    expect(
      ov2.agent_alerts.some((a) => a.id === geminiAlert!.id),
    ).toBe(false);
  });
});

