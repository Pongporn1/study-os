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

describe("StudyOS — Sign in with Google (OAuth 2.0 + PKCE + Email Allowlist)", () => {
  let handle: DbHandle;
  const fixedNow = new Date("2026-12-29T20:30:00+07:00");
  const baseEnv: WorkerEnv = {
    MCP_AUTH_TOKEN: "google-login-test-secret",
    GOOGLE_WEB_CLIENT_ID: "web-client-123.apps.googleusercontent.com",
    GOOGLE_WEB_CLIENT_SECRET: "web-secret-456",
    GOOGLE_ALLOWED_EMAILS: "owner@example.com, second@example.com",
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
      google_login_enabled: true,
    });

    const disabledRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/auth/status"),
      { MCP_AUTH_TOKEN: baseEnv.MCP_AUTH_TOKEN },
    );
    expect(await disabledRes.json()).toMatchObject({
      authenticated: false,
      google_login_enabled: false,
    });
  });

  it("completes full Google OAuth PKCE flow for allowlisted owner and blocks strangers or tampered state", async () => {
    let mockEmail = "owner@example.com";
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
            email_verified: true,
            name: "Study Owner",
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

    // 3. Reject unauthorized stranger email
    mockEmail = "stranger@evil.com";
    const strangerRes = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/auth/google/callback?code=abc&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: stateCookie } },
      ),
      baseEnv,
    );
    expect(strangerRes.status).toBe(302);
    expect(strangerRes.headers.get("location")).toContain("google_unauthorized");
    expect(extractCookies(strangerRes)).not.toContain("study_os_session=");

    // 4. Allow listed owner email and issue valid study_os_session HttpOnly cookie
    mockEmail = "owner@example.com";
    const okRes = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/auth/google/callback?code=good-code&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: stateCookie } },
      ),
      baseEnv,
    );
    expect(okRes.status).toBe(302);
    expect(okRes.headers.get("location")).toBe("/tasks");
    const sessionCookies = extractCookies(okRes);
    expect(sessionCookies).toContain("study_os_session=");

    // 5. Issued session cookie unlocks authenticated API
    const statusRes = await worker.fetch(
      new Request("https://study-os.workers.dev/api/auth/status", {
        headers: { Cookie: sessionCookies },
      }),
      baseEnv,
    );
    expect(await statusRes.json()).toMatchObject({ authenticated: true });

    // 6. Also allow active team member email from D1 workspace_members
    await upsertWorkspaceMember(
      handle.db,
      { name: "Teammate", email: "teammate@uni.ac.th", role: "editor" },
      { now: fixedNow },
    );
    mockEmail = "teammate@uni.ac.th";
    const memberRes = await worker.fetch(
      new Request(
        `https://study-os.workers.dev/api/auth/google/callback?code=team-code&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: stateCookie } },
      ),
      baseEnv,
    );
    expect(memberRes.status).toBe(302);
    expect(memberRes.headers.get("location")).toBe("/tasks");
    expect(extractCookies(memberRes)).toContain("study_os_session=");
  });
});
