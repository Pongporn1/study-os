import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { seedFromFile } from "../src/db/seed.js";
import { createAgentFeedItem } from "../src/core/agent-feed.js";
import { upsertCourseShare } from "../src/core/course-shares.js";
import { upsertWorkspaceMember } from "../src/core/workspace.js";
import { proposeIngest } from "../src/ingest/apply.js";
import { createWorkerHandler, type WorkerEnv } from "../src/mcp/worker.js";
import {
  createSignedSessionCookieValue,
  deriveSessionCookieValue,
  SESSION_COOKIE_NAME,
} from "../src/web/auth.js";

function extractCookieValue(res: Response, name: string): string | null {
  const getSetCookie = (
    res.headers as unknown as { getSetCookie?: () => string[] }
  ).getSetCookie;
  const rawList =
    typeof getSetCookie === "function"
      ? getSetCookie.call(res.headers)
      : [res.headers.get("set-cookie") ?? ""].filter(Boolean);
  for (const raw of rawList) {
    const first = raw.split(";")[0]?.trim() ?? "";
    if (first.startsWith(`${name}=`)) {
      return first;
    }
  }
  return null;
}

describe("StudyOS — Multi-User Data Isolation & Session Hardening", () => {
  let handle: DbHandle;
  const fixedNow = new Date("2026-12-31T10:00:00+07:00");
  const authToken = "isolation-test-super-secret-token";
  const baseEnv: WorkerEnv = {
    MCP_AUTH_TOKEN: authToken,
    GOOGLE_WEB_CLIENT_ID: "web-client.apps.googleusercontent.com",
    GOOGLE_WEB_CLIENT_SECRET: "web-secret",
    GOOGLE_ALLOWED_EMAILS: "owner@cmu.ac.th",
    TELEGRAM_BOT_TOKEN: "123456:fake-telegram-bot",
    TELEGRAM_CHAT_ID: "9999999",
    TZ: "Asia/Bangkok",
  };

  let ownerCookie: string;
  let userBCookie: string;
  let userBOwnerId: string;

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);

    ownerCookie = `${SESSION_COOKIE_NAME}=${createSignedSessionCookieValue(
      authToken,
      {
        ownerId: "owner",
        role: "owner",
        email: "owner@cmu.ac.th",
        name: "Pongporn",
        loginProvider: "google",
      },
      fixedNow,
    )}`;

    userBOwnerId = "usr_bbbb111122223333";
    userBCookie = `${SESSION_COOKIE_NAME}=${createSignedSessionCookieValue(
      authToken,
      {
        ownerId: userBOwnerId,
        role: "user",
        email: "friend@gmail.com",
        name: "Friend B",
        loginProvider: "google",
      },
      fixedNow,
    )}`;
  });

  afterEach(() => {
    handle.client.close();
  });

  it("rejects legacy v1 static hex cookies, tampered signatures, and expired v2 cookies immediately", async () => {
    const worker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
    });

    // Legacy v1 cookie MUST fail everywhere
    const legacyV1Cookie = `${SESSION_COOKIE_NAME}=${deriveSessionCookieValue(authToken)}`;
    const v1Overview = await worker.fetch(
      new Request("https://study-os.workers.dev/api/overview", {
        headers: { Cookie: legacyV1Cookie },
      }),
      baseEnv,
    );
    expect(v1Overview.status).toBe(401);

    const v1Status = (await (
      await worker.fetch(
        new Request("https://study-os.workers.dev/api/auth/status", {
          headers: { Cookie: legacyV1Cookie },
        }),
        baseEnv,
      )
    ).json()) as { authenticated: boolean; user: unknown };
    expect(v1Status.authenticated).toBe(false);
    expect(v1Status.user).toBeNull();

    // Tampered v2 cookie (flip last character of signature)
    const tamperedCookie = `${userBCookie.slice(0, -1)}${userBCookie.endsWith("a") ? "b" : "a"}`;
    const tamperedRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/overview", {
        headers: { Cookie: tamperedCookie },
      }),
      baseEnv,
    );
    expect(tamperedRes.status).toBe(401);

    // Expired v2 cookie (issued 15 days before fixedNow; max age is 14 days)
    const oldDate = new Date(fixedNow.getTime() - 15 * 24 * 60 * 60 * 1000);
    const expiredCookie = `${SESSION_COOKIE_NAME}=${createSignedSessionCookieValue(
      authToken,
      { ownerId: "owner", role: "owner", loginProvider: "token" },
      oldDate,
    )}`;
    const expiredRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/overview", {
        headers: { Cookie: expiredCookie },
      }),
      baseEnv,
    );
    expect(expiredRes.status).toBe(401);
  });

  it("completely isolates Owner and User B across all read/write APIs, even with identical course code '261306'", async () => {
    const mockFetch = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const worker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
      fetchFn: mockFetch,
    });

    // Seed an owner feed item, member, proposal, and public share
    const ownerFeed = await createAgentFeedItem(
      handle.db,
      {
        source: "mcp",
        title: "Owner Secret Note",
        body: "Private reminder for Pongporn only",
      },
      { now: fixedNow },
    );
    const ownerMember = await upsertWorkspaceMember(
      handle.db,
      { name: "Owner Friend", email: "of@example.com", role: "viewer" },
      { now: fixedNow },
    );
    const ownerProposal = await proposeIngest(
      handle.db,
      {
        source_kind: "text",
        source_ref: "owner-syllabus.txt",
        course_code: "261306",
        payload: {
          tasks: [
            {
              id: "owner-prop-t1",
              course_code: "261306",
              title: "Owner Private Proposal Task",
              type: "assignment",
              status: "todo",
            },
          ],
        },
      },
      { now: fixedNow },
    );
    const ownerShare = await upsertCourseShare(
      handle.db,
      "261306",
      { enabled: true, custom_note: "Owner's 261306 share" },
      { now: fixedNow },
    );

    // 1. User B sees ZERO owner data across every GET endpoint
    const [bOv, bTasks, bCourses, bProps, bFeed, bWs] = await Promise.all([
      worker.fetch(
        new Request("https://study-os.workers.dev/api/overview", {
          headers: { Cookie: userBCookie },
        }),
        baseEnv,
      ),
      worker.fetch(
        new Request("https://study-os.workers.dev/api/tasks", {
          headers: { Cookie: userBCookie },
        }),
        baseEnv,
      ),
      worker.fetch(
        new Request("https://study-os.workers.dev/api/courses", {
          headers: { Cookie: userBCookie },
        }),
        baseEnv,
      ),
      worker.fetch(
        new Request("https://study-os.workers.dev/api/proposals", {
          headers: { Cookie: userBCookie },
        }),
        baseEnv,
      ),
      worker.fetch(
        new Request("https://study-os.workers.dev/api/agent-feed", {
          headers: { Cookie: userBCookie },
        }),
        baseEnv,
      ),
      worker.fetch(
        new Request("https://study-os.workers.dev/api/workspace", {
          headers: { Cookie: userBCookie },
        }),
        baseEnv,
      ),
    ]);

    const ovJson = (await bOv.json()) as {
      courses: unknown[];
      all_tasks: unknown[];
      projects: unknown[];
      sync_telemetry: { calendar_synced_count: number };
      agent_alerts: unknown[];
    };
    expect(ovJson.courses).toHaveLength(0);
    expect(ovJson.all_tasks).toHaveLength(0);
    expect(ovJson.projects).toHaveLength(0);
    expect(ovJson.sync_telemetry.calendar_synced_count).toBe(0);
    expect(ovJson.agent_alerts).toHaveLength(0);

    expect(((await bTasks.json()) as { tasks: unknown[] }).tasks).toHaveLength(0);
    const bCoursesJson = (await bCourses.json()) as {
      courses: unknown[];
      sessions: unknown[];
      resources: unknown[];
      course_shares: unknown[];
    };
    expect(bCoursesJson.courses).toHaveLength(0);
    expect(bCoursesJson.sessions).toHaveLength(0);
    expect(bCoursesJson.resources).toHaveLength(0);
    expect(bCoursesJson.course_shares).toHaveLength(0);

    expect(((await bProps.json()) as { proposals: unknown[] }).proposals).toHaveLength(0);
    expect(((await bFeed.json()) as { items: unknown[] }).items).toHaveLength(0);

    const bWsJson = (await bWs.json()) as {
      profile: { display_name: string; email: string | null };
      members: unknown[];
    };
    expect(bWsJson.profile.display_name).toBe("Friend B");
    expect(bWsJson.profile.email).toBe("friend@gmail.com");
    expect(bWsJson.members).toHaveLength(0);

    // 2. Cross-tenant mutation attempts by User B against Owner's exact IDs MUST return 404
    const attackHeaders = {
      Cookie: userBCookie,
      "Content-Type": "application/json",
      Origin: "https://study-os.workers.dev",
    };

    const crossAttacks = await Promise.all([
      worker.fetch(
        new Request("https://study-os.workers.dev/api/tasks/261449-a1/toggle", {
          method: "POST",
          headers: attackHeaders,
        }),
        baseEnv,
      ),
      worker.fetch(
        new Request("https://study-os.workers.dev/api/tasks/261449-a1/delete", {
          method: "POST",
          headers: attackHeaders,
        }),
        baseEnv,
      ),
      worker.fetch(
        new Request("https://study-os.workers.dev/api/courses/261306/delete", {
          method: "POST",
          headers: attackHeaders,
        }),
        baseEnv,
      ),
      worker.fetch(
        new Request(
          `https://study-os.workers.dev/api/agent-feed/${ownerFeed!.id}`,
          {
            method: "PATCH",
            headers: attackHeaders,
            body: JSON.stringify({ archived: true }),
          },
        ),
        baseEnv,
      ),
      worker.fetch(
        new Request(
          `https://study-os.workers.dev/api/proposals/${ownerProposal.proposal_id}/approve`,
          {
            method: "POST",
            headers: attackHeaders,
            body: JSON.stringify({}),
          },
        ),
        baseEnv,
      ),
      worker.fetch(
        new Request(
          `https://study-os.workers.dev/api/workspace/members/${ownerMember.member.id}/delete`,
          {
            method: "POST",
            headers: attackHeaders,
          },
        ),
        baseEnv,
      ),
    ]);

    for (const res of crossAttacks) {
      expect(res.status).toBe(404);
    }

    // 3. User B creates their OWN course with the SAME code "261306", session, task, share, and feed alert
    const createCourseRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/courses", {
        method: "POST",
        headers: attackHeaders,
        body: JSON.stringify({
          code: "261306",
          name: "Friend B Private Prob Stat",
          term: "2/2569",
        }),
      }),
      baseEnv,
    );
    expect(createCourseRes.status).toBe(201);
    const createdCourse = (await createCourseRes.json()) as {
      course: { code: string; name: string };
    };
    // External code returned to User B is bare "261306" (no internal prefix leak!)
    expect(createdCourse.course.code).toBe("261306");

    const createSessionRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/sessions", {
        method: "POST",
        headers: attackHeaders,
        body: JSON.stringify({
          course_code: "261306",
          date: "2027-01-05",
          start_time: "13:00",
          end_time: "14:30",
          title: "Friend B Study Session",
          status: "self_study",
        }),
      }),
      baseEnv,
    );
    expect(createSessionRes.status).toBe(201);

    const createTaskRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/tasks", {
        method: "POST",
        headers: attackHeaders,
        body: JSON.stringify({
          title: "Friend B Homework",
          course_code: "261306",
          type: "homework",
          due_at: "2027-01-10T23:59:00+07:00",
        }),
      }),
      baseEnv,
    );
    expect(createTaskRes.status).toBe(201);

    const createShareRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/courses/261306/share", {
        method: "POST",
        headers: attackHeaders,
        body: JSON.stringify({
          enabled: true,
          custom_note: "Friend B's own share",
        }),
      }),
      baseEnv,
    );
    expect(createShareRes.status).toBe(200);
    const bShare = (
      (await createShareRes.json()) as { share: { share_token: string; course_code: string } }
    ).share;
    expect(bShare.course_code).toBe("261306");
    expect(bShare.share_token).not.toBe(ownerShare.share_token);

    // Public share endpoints stay strictly tenant-scoped
    const ownerPublicRes = (await (
      await worker.fetch(
        new Request(
          `https://study-os.workers.dev/api/public/courses/${ownerShare.share_token}`,
        ),
        baseEnv,
      )
    ).json()) as { course: { name: string }; tasks: Array<{ title: string }> };
    expect(ownerPublicRes.course.name).not.toContain("Friend B");
    expect(ownerPublicRes.tasks.some((t) => t.title === "Friend B Homework")).toBe(
      false,
    );

    const bPublicRes = (await (
      await worker.fetch(
        new Request(
          `https://study-os.workers.dev/api/public/courses/${bShare.share_token}`,
        ),
        baseEnv,
      )
    ).json()) as {
      course: { code: string; name: string };
      tasks: Array<{ title: string }>;
      sessions: Array<{ title: string }>;
    };
    expect(bPublicRes.course.code).toBe("261306");
    expect(bPublicRes.course.name).toBe("Friend B Private Prob Stat");
    expect(bPublicRes.tasks).toHaveLength(1);
    expect(bPublicRes.tasks[0]?.title).toBe("Friend B Homework");
    expect(bPublicRes.sessions).toHaveLength(1);

    // 4. User B's send_notification NEVER triggers Owner's Telegram/Discord webhook
    const bNotifyRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/notify/send", {
        method: "POST",
        headers: attackHeaders,
        body: JSON.stringify({
          title: "Friend B Test Alert",
          message: "Should only stay in Friend B feed",
        }),
      }),
      baseEnv,
    );
    expect(bNotifyRes.status).toBe(200);
    expect(mockFetch).not.toHaveBeenCalled();

    // Owner's courses/tasks/feed are 100% untouched by User B's writes
    const ownerCoursesAfter = (await (
      await worker.fetch(
        new Request("https://study-os.workers.dev/api/courses", {
          headers: { Cookie: ownerCookie },
        }),
        baseEnv,
      )
    ).json()) as {
      courses: Array<{ code: string; name: string }>;
      tasks: Array<{ title: string }>;
    };
    const owner261306 = ownerCoursesAfter.courses.find((c) => c.code === "261306");
    expect(owner261306?.name).not.toBe("Friend B Private Prob Stat");
    expect(
      ownerCoursesAfter.tasks.some((t) => t.title === "Friend B Homework"),
    ).toBe(false);

    const ownerFeedAfter = (await (
      await worker.fetch(
        new Request("https://study-os.workers.dev/api/agent-feed", {
          headers: { Cookie: ownerCookie },
        }),
        baseEnv,
      )
    ).json()) as { items: Array<{ title: string }> };
    expect(
      ownerFeedAfter.items.some((i) => i.title === "Friend B Test Alert"),
    ).toBe(false);
  });

  it("blocks non-owner users from server sync/cron endpoints and MCP OAuth auto-consent", async () => {
    const worker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
    });

    const userPostHeaders = {
      Cookie: userBCookie,
      "Content-Type": "application/json",
      Origin: "https://study-os.workers.dev",
    };

    const [calRes, driveRes, notifyRunRes] = await Promise.all([
      worker.fetch(
        new Request("https://study-os.workers.dev/api/sync/calendar", {
          method: "POST",
          headers: userPostHeaders,
          body: JSON.stringify({ dry_run: true }),
        }),
        baseEnv,
      ),
      worker.fetch(
        new Request("https://study-os.workers.dev/api/sync/drive", {
          method: "POST",
          headers: userPostHeaders,
          body: JSON.stringify({ dry_run: true }),
        }),
        baseEnv,
      ),
      worker.fetch(
        new Request("https://study-os.workers.dev/api/notify/run", {
          method: "POST",
          headers: userPostHeaders,
          body: JSON.stringify({ mode: "morning", dry_run: true }),
        }),
        baseEnv,
      ),
    ]);

    expect(calRes.status).toBe(403);
    expect(driveRes.status).toBe(403);
    expect(notifyRunRes.status).toBe(403);

    // Register a dummy MCP OAuth client and verify User B cookie does NOT get auto-approved
    const regRes = await worker.fetch(
      new Request("https://study-os.workers.dev/oauth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_name: "Test MCP Client",
          redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
        }),
      }),
      baseEnv,
    );
    const { client_id } = (await regRes.json()) as { client_id: string };

    const authUrl = new URL("https://study-os.workers.dev/oauth/authorize");
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("client_id", client_id);
    authUrl.searchParams.set(
      "redirect_uri",
      "https://claude.ai/api/mcp/auth_callback",
    );
    authUrl.searchParams.set("code_challenge", "a".repeat(43));
    authUrl.searchParams.set("code_challenge_method", "S256");
    authUrl.searchParams.set("state", "xyz");

    // User B cookie must still be prompted for owner MCP_AUTH_TOKEN (not auto-signed-in)
    const userBOauthGet = await worker.fetch(
      new Request(authUrl.toString(), { headers: { Cookie: userBCookie } }),
      baseEnv,
    );
    expect(userBOauthGet.status).toBe(200);
    const userBHtml = await userBOauthGet.text();
    expect(userBHtml).toContain('name="token"');

    const txMatch = /name="oauth_tx"\s+value="([^"]+)"/.exec(userBHtml);
    expect(txMatch?.[1]).toBeTruthy();
    const oauthTxCookie = extractCookieValue(userBOauthGet, "study_os_oauth_tx");
    expect(oauthTxCookie).toBeTruthy();

    // Submitting POST /oauth/authorize with valid oauth_tx + User B cookie (no owner token) MUST fail (401)
    const userBOauthPost = await worker.fetch(
      new Request("https://study-os.workers.dev/oauth/authorize", {
        method: "POST",
        headers: {
          Cookie: `${userBCookie}; ${oauthTxCookie!}`,
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "https://study-os.workers.dev",
        },
        body: new URLSearchParams({
          oauth_tx: txMatch![1]!,
          decision: "approve",
        }).toString(),
      }),
      baseEnv,
    );
    expect(userBOauthPost.status).toBe(401);

    // Meanwhile Owner cookie IS recognized as already signed in on MCP OAuth screen
    const ownerOauthGet = await worker.fetch(
      new Request(authUrl.toString(), { headers: { Cookie: ownerCookie } }),
      baseEnv,
    );
    expect(ownerOauthGet.status).toBe(200);
    const ownerHtml = await ownerOauthGet.text();
    expect(ownerHtml).not.toContain('name="token"');
  });

  it("rate-limits repeated invalid static token login attempts per IP and issues v2 cookie on valid login", async () => {
    const worker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
    });

    const attackerIp = "203.0.113.77";
    for (let i = 0; i < 10; i += 1) {
      const bad = await worker.fetch(
        new Request("https://study-os.workers.dev/api/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "https://study-os.workers.dev",
            "cf-connecting-ip": attackerIp,
          },
          body: JSON.stringify({ token: `wrong-token-${i}` }),
        }),
        baseEnv,
      );
      expect(bad.status).toBe(401);
    }

    // 11th attempt from attacker IP is throttled (429) even with correct token
    const throttled = await worker.fetch(
      new Request("https://study-os.workers.dev/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://study-os.workers.dev",
          "cf-connecting-ip": attackerIp,
        },
        body: JSON.stringify({ token: authToken }),
      }),
      baseEnv,
    );
    expect(throttled.status).toBe(429);

    // Legitimate login from another IP succeeds and sets a v2 cookie
    const good = await worker.fetch(
      new Request("https://study-os.workers.dev/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://study-os.workers.dev",
          "cf-connecting-ip": "198.51.100.12",
        },
        body: JSON.stringify({ token: authToken }),
      }),
      baseEnv,
    );
    expect(good.status).toBe(200);
    const issued = extractCookieValue(good, SESSION_COOKIE_NAME);
    expect(issued).toMatch(/^study_os_session=v2\./);
  });
});
