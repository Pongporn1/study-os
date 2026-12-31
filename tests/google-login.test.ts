import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { seedFromFile } from "../src/db/seed.js";
import { upsertWorkspaceMember } from "../src/core/workspace.js";
import { createWorkerHandler, type WorkerEnv } from "../src/mcp/worker.js";

function extractCookies(res: Response): string {
  const getSetCookie = (
    res.headers as unknown as { getSetCookie?: () => string[] }
  ).getSetCookie;
  const rawList =
    typeof getSetCookie === "function"
      ? getSetCookie.call(res.headers)
      : [res.headers.get("set-cookie") ?? ""].filter(Boolean);
  return rawList
    .map((c) => c.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

describe("StudyOS — Sign in with Google (Multi-User OAuth 2.0 + PKCE + Strict Owner Boundary)", () => {
  let handle: DbHandle;
  const fixedNow = new Date("2026-12-29T20:30:00+07:00");
  const baseEnv: WorkerEnv = {
    MCP_AUTH_TOKEN: "google-login-test-secret",
    GOOGLE_WEB_CLIENT_ID: "web-client-123.apps.googleusercontent.com",
    GOOGLE_WEB_CLIENT_SECRET: "web-secret-456",
    GOOGLE_ALLOWED_EMAILS: "owner@example.com",
    TZ: "Asia/Bangkok",
  };

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);
  });

  afterEach(() => {
    handle.client.close();
  });

  it("reports google_login_enabled accurately on GET /api/auth/status", async () => {
    const worker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
    });

    const enabledRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/auth/status"),
      baseEnv,
    );
    expect(enabledRes.status).toBe(200);
    expect(await enabledRes.json()).toMatchObject({
      authenticated: false,
      user: null,
      google_login_enabled: true,
    });

    const disabledRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/auth/status"),
      { MCP_AUTH_TOKEN: baseEnv.MCP_AUTH_TOKEN },
    );
    expect(await disabledRes.json()).toMatchObject({
      authenticated: false,
      user: null,
      google_login_enabled: false,
    });
  });

  it("grants owner role ONLY to allowlisted email, isolates other verified Google users (including workspace_members), and blocks tampered state / unverified email", async () => {
    let mockEmail = "owner@example.com";
    let mockVerified = true;
    let mockName = "Study Owner";
    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("oauth2.googleapis.com/token")) {
        return new Response(
          JSON.stringify({ access_token: "ya29.mock-access" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("openidconnect.googleapis.com/v1/userinfo")) {
        return new Response(
          JSON.stringify({
            email: mockEmail,
            email_verified: mockVerified,
            name: mockName,
            picture: "https://lh3.googleusercontent.com/mock.png",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("Not found", { status: 404 });
    });

    const worker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
      fetchFn: mockFetch,
    });

    // 1. Start OAuth flow
    const startRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/auth/google/start?next=/tasks"),
      baseEnv,
    );
    expect(startRes.status).toBe(302);
    const redirectUrl = new URL(startRes.headers.get("location")!);
    expect(redirectUrl.origin).toBe("https://accounts.google.com");
    expect(redirectUrl.searchParams.get("code_challenge_method")).toBe("S256");
    const state = redirectUrl.searchParams.get("state")!;
    const stateCookie = extractCookies(startRes);
    expect(stateCookie).toContain("study_os_g_oauth=");

    // 2. Reject tampered state
    const badStateRes = await worker.fetch(
      new Request(
        "https://study-os.workers.dev/api/auth/google/callback?code=abc&state=tampered",
        { headers: { Cookie: stateCookie } },
      ),
      baseEnv,
    );
    expect(badStateRes.status).toBe(302);
    expect(badStateRes.headers.get("location")).toContain("google_state_invalid");
    expect(extractCookies(badStateRes)).not.toContain("study_os_session=");

    // 3. Reject unverified Google email
    mockEmail = "unverified@example.com";
    mockVerified = false;
    const unverifiedRes = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/auth/google/callback?code=abc&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: stateCookie } },
      ),
      baseEnv,
    );
    expect(unverifiedRes.status).toBe(302);
    expect(unverifiedRes.headers.get("location")).toContain("google_unverified_email");
    expect(extractCookies(unverifiedRes)).not.toContain("study_os_session=");
    mockVerified = true;

    // 4. Allowlisted owner email receives role="owner" and sees seeded owner data
    mockEmail = "owner@example.com";
    mockName = "Study Owner";
    const ownerRes = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/auth/google/callback?code=good-code&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: stateCookie } },
      ),
      baseEnv,
    );
    expect(ownerRes.status).toBe(302);
    expect(ownerRes.headers.get("location")).toBe("/tasks");
    const ownerCookie = extractCookies(ownerRes);
    expect(ownerCookie).toContain("study_os_session=v2.");

    const ownerStatus = await worker.fetch(
      new Request("https://study-os.workers.dev/api/auth/status", {
        headers: { Cookie: ownerCookie },
      }),
      baseEnv,
    );
    expect(await ownerStatus.json()).toMatchObject({
      authenticated: true,
      user: {
        id: "owner",
        role: "owner",
        email: "owner@example.com",
        auth_method: "google",
      },
    });

    const ownerCoursesRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/courses", {
        headers: { Cookie: ownerCookie },
      }),
      baseEnv,
    );
    const ownerCourses = (await ownerCoursesRes.json()) as { courses: unknown[] };
    expect(ownerCourses.courses.length).toBeGreaterThan(0);

    // 5. Verified non-owner user receives their OWN isolated personal workspace (ZERO owner data!)
    mockEmail = "stranger@gmail.com";
    mockName = "Other Student";
    const userRes = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/auth/google/callback?code=user-code&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: stateCookie } },
      ),
      baseEnv,
    );
    expect(userRes.status).toBe(302);
    const userCookie = extractCookies(userRes);
    expect(userCookie).toContain("study_os_session=v2.");

    const userStatus = (await (
      await worker.fetch(
        new Request("https://study-os.workers.dev/api/auth/status", {
          headers: { Cookie: userCookie },
        }),
        baseEnv,
      )
    ).json()) as { authenticated: boolean; user: { id: string; role: string; email: string } };
    expect(userStatus.authenticated).toBe(true);
    expect(userStatus.user.role).toBe("user");
    expect(userStatus.user.id).toMatch(/^usr_[0-9a-f]{16}$/);
    expect(userStatus.user.email).toBe("stranger@gmail.com");

    const userOverview = (await (
      await worker.fetch(
        new Request("https://study-os.workers.dev/api/overview", {
          headers: { Cookie: userCookie },
        }),
        baseEnv,
      )
    ).json()) as { courses: unknown[]; all_tasks: unknown[] };
    expect(userOverview.courses).toHaveLength(0);
    expect(userOverview.all_tasks).toHaveLength(0);

    // 6. Being listed in owner's workspace_members MUST NOT grant owner access
    await upsertWorkspaceMember(
      handle.db,
      { name: "Teammate", email: "teammate@uni.ac.th", role: "admin" },
      { now: fixedNow },
    );
    mockEmail = "teammate@uni.ac.th";
    mockName = "Teammate";
    const memberRes = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/auth/google/callback?code=team-code&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: stateCookie } },
      ),
      baseEnv,
    );
    expect(memberRes.status).toBe(302);
    const memberCookie = extractCookies(memberRes);
    const memberStatus = (await (
      await worker.fetch(
        new Request("https://study-os.workers.dev/api/auth/status", {
          headers: { Cookie: memberCookie },
        }),
        baseEnv,
      )
    ).json()) as { user: { role: string; id: string } };
    expect(memberStatus.user.role).toBe("user");
    expect(memberStatus.user.id).not.toBe("owner");

    const memberTasks = (await (
      await worker.fetch(
        new Request("https://study-os.workers.dev/api/tasks", {
          headers: { Cookie: memberCookie },
        }),
        baseEnv,
      )
    ).json()) as { tasks: unknown[]; courses: unknown[] };
    expect(memberTasks.tasks).toHaveLength(0);
    expect(memberTasks.courses).toHaveLength(0);
  });
});
