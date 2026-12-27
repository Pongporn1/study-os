import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { tasks } from "../src/db/schema.js";
import { seedFromFile } from "../src/db/seed.js";
import worker, {
  CRON_UNIFIED,
  createWorkerHandler,
  runScheduledJob,
  type WorkerEnv,
} from "../src/mcp/worker.js";
import type { CalendarApiClient } from "../src/sync/google-calendar.js";
import type { DriveApiClient } from "../src/sync/google-drive.js";

describe("StudyOS — Cloudflare Workers Adapter", () => {
  let handle: DbHandle;
  const fixedNow = new Date("2026-12-27T23:10:00+07:00");

  const mockEnv: WorkerEnv = {
    DB_URL: "libsql://study-os-mock.turso.io",
    DB_AUTH_TOKEN: "mock-turso-token",
    MCP_AUTH_TOKEN: "worker-secret-token",
    TZ: "Asia/Bangkok",
    SYNC_SELF_STUDY_AS_EVENT: "true",
  };

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);
  });

  afterEach(() => {
    handle.client.close();
  });

  it("handles GET /health and enforces 401 Bearer auth on /mcp via default worker.fetch", async () => {
    const healthRes = await worker.fetch(
      new Request("https://study-os.workers.dev/health"),
      mockEnv,
    );
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as {
      status: string;
      service: string;
      timezone: string;
    };
    expect(healthJson.status).toBe("ok");
    expect(healthJson.service).toBe("study-os");
    expect(healthJson.timezone).toBe("Asia/Bangkok (+07:00)");

    const unauthMcp = await worker.fetch(
      new Request("https://study-os.workers.dev/mcp", {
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
      }),
      mockEnv,
    );
    expect(unauthMcp.status).toBe(401);

    const wrongBearer = await worker.fetch(
      new Request("https://study-os.workers.dev/mcp", {
        method: "POST",
        headers: {
          Authorization: "Bearer wrong-token",
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {},
        }),
      }),
      mockEnv,
    );
    expect(wrongBearer.status).toBe(401);
  });

  it("serves all 11 MCP tools and executes get_agenda over WebStandardStreamableHTTPServerTransport", async () => {
    const testWorker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
    });

    const listRes = await testWorker.fetch(
      new Request("https://study-os.workers.dev/mcp", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${mockEnv.MCP_AUTH_TOKEN}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {},
        }),
      }),
      mockEnv,
    );

    expect(listRes.status).toBe(200);
    const listText = await listRes.text();
    for (const toolName of [
      "get_agenda",
      "list_deadlines",
      "upsert_task",
      "override_session",
      "get_course_overview",
      "list_projects",
      "sync_calendar",
      "run_notifications",
      "propose_ingest",
      "review_proposal",
      "check_drive_updates",
    ]) {
      expect(listText).toContain(toolName);
    }

    const callRes = await testWorker.fetch(
      new Request("https://study-os.workers.dev/mcp", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${mockEnv.MCP_AUTH_TOKEN}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "get_agenda", arguments: { date: "2026-12-29" } },
        }),
      }),
      mockEnv,
    );

    expect(callRes.status).toBe(200);
    expect(callRes.headers.get("access-control-allow-origin")).toBe("*");
    const callText = await callRes.text();
    expect(callText).toContain("261306-2026-12-29");
    expect(callText).toContain(`\\"has_class\\":false`);

    // CORS preflight OPTIONS /mcp works without auth (204 + standard MCP headers)
    const preflightRes = await testWorker.fetch(
      new Request("https://study-os.workers.dev/mcp", { method: "OPTIONS" }),
      mockEnv,
    );
    expect(preflightRes.status).toBe(204);
    expect(preflightRes.headers.get("access-control-allow-origin")).toBe("*");
    expect(preflightRes.headers.get("access-control-allow-headers")).toContain(
      "Authorization",
    );
    expect(preflightRes.headers.get("access-control-allow-headers")).toContain(
      "MCP-Protocol-Version",
    );

    // Clients sending Accept: application/json only (e.g. Gemini Custom MCP) still succeed
    const jsonOnlyAcceptRes = await testWorker.fetch(
      new Request("https://study-os.workers.dev/mcp", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${mockEnv.MCP_AUTH_TOKEN}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "initialize",
          params: {
            protocolVersion: "2025-03-26",
            capabilities: {},
            clientInfo: { name: "gemini-custom-mcp", version: "1.0.0" },
          },
        }),
      }),
      mockEnv,
    );
    expect(jsonOnlyAcceptRes.status).toBe(200);
    expect(await jsonOnlyAcceptRes.text()).toContain("study-os");

    // DELETE /mcp returns 204 cleanly for stateless disconnect
    const deleteRes = await testWorker.fetch(
      new Request("https://study-os.workers.dev/mcp", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${mockEnv.MCP_AUTH_TOKEN}` },
      }),
      mockEnv,
    );
    expect(deleteRes.status).toBe(204);
  });

  it("serves Web Dashboard (/login, /, /tasks) and /api/* with Secure HttpOnly cookies on Workers", async () => {
    const testWorker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
    });

    // Unauthenticated GET / -> 302 /login
    const unauthHome = await testWorker.fetch(
      new Request("https://study-os.workers.dev/"),
      mockEnv,
    );
    expect(unauthHome.status).toBe(302);
    expect(unauthHome.headers.get("location")).toBe("/login?next=%2F");

    // GET /login -> 200 HTML
    const loginPage = await testWorker.fetch(
      new Request("https://study-os.workers.dev/login"),
      mockEnv,
    );
    expect(loginPage.status).toBe(200);
    expect(await loginPage.text()).toContain("MCP_AUTH_TOKEN");

    // POST /login with valid token over HTTPS -> 303 + HttpOnly; SameSite=Lax; Secure
    const loginPost = await testWorker.fetch(
      new Request("https://study-os.workers.dev/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "https://study-os.workers.dev",
        },
        body: new URLSearchParams({
          token: mockEnv.MCP_AUTH_TOKEN,
          next: "/?week=2026-12-28",
        }).toString(),
      }),
      mockEnv,
    );
    expect(loginPost.status).toBe(303);
    expect(loginPost.headers.get("location")).toBe("/?week=2026-12-28");
    const setCookie = loginPost.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Secure");

    const cookiePair = setCookie.split(";")[0] ?? "";

    // Authenticated GET /?week=2026-12-28 -> 200 with real class & no_class data
    const weekRes = await testWorker.fetch(
      new Request("https://study-os.workers.dev/?week=2026-12-28", {
        headers: { Cookie: cookiePair },
      }),
      mockEnv,
    );
    expect(weekRes.status).toBe(200);
    const weekHtml = await weekRes.text();
    expect(weekHtml).toContain("[CLASS]");
    expect(weekHtml).toContain("[NO CLASS]");
    expect(weekHtml).toContain("[SELF-STUDY]");
    expect(weekHtml).toContain("413A");

    // Jan-Mar 2027 weeks show all 4 courses (261449, 261306, 261441, 206162) + exams & Big Data Workshop
    const midtermWeekHtml = await (
      await testWorker.fetch(
        new Request("https://study-os.workers.dev/?week=2027-01-18", {
          headers: { Cookie: cookiePair },
        }),
        mockEnv,
      )
    ).text();
    expect(midtermWeekHtml).toContain("[EXAM]");
    expect(midtermWeekHtml).toContain("261306");
    expect(midtermWeekHtml).toContain("206162");
    expect(midtermWeekHtml).toContain("สอบกลางภาค Calculus 2");

    const febWeekHtml = await (
      await testWorker.fetch(
        new Request("https://study-os.workers.dev/?week=2027-02-01", {
          headers: { Cookie: cookiePair },
        }),
        mockEnv,
      )
    ).text();
    expect(febWeekHtml).toContain("261449");
    expect(febWeekHtml).toContain("261306");
    expect(febWeekHtml).toContain("261441");
    expect(febWeekHtml).toContain("Big Data Workshop");

    const marFinalWeekHtml = await (
      await testWorker.fetch(
        new Request("https://study-os.workers.dev/?week=2027-03-15", {
          headers: { Cookie: cookiePair },
        }),
        mockEnv,
      )
    ).text();
    expect(marFinalWeekHtml).toContain("[EXAM]");
    expect(marFinalWeekHtml).toContain("[261306] Final Exam");
    expect(marFinalWeekHtml).toContain("สอบปลายภาค Calculus 2");

    // Authenticated POST /api/tasks/:id/toggle -> flips status in DB
    const toggleRes = await testWorker.fetch(
      new Request("https://study-os.workers.dev/api/tasks/261449-a1/toggle", {
        method: "POST",
        headers: {
          Cookie: cookiePair,
          Origin: "https://study-os.workers.dev",
          "Content-Type": "application/json",
        },
        body: "{}",
      }),
      mockEnv,
    );
    expect(toggleRes.status).toBe(200);

    const [updatedTask] = await handle.db
      .select()
      .from(tasks)
      .where(eq(tasks.id, "261449-a1"));
    expect(updatedTask?.status).toBe("done");

    // Unknown route -> 404 JSON
    const notFound = await testWorker.fetch(
      new Request("https://study-os.workers.dev/unknown-path", {
        headers: { Cookie: cookiePair },
      }),
      mockEnv,
    );
    expect(notFound.status).toBe(404);
  });

  it("executes Cloudflare Cron Triggers (07:30 +07:00 morning & every-3h deadlines) safely", async () => {
    const mockFetch = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    const mockCalendar: CalendarApiClient = {
      createEvent: vi.fn(async () => ({ id: "evt-cron-1" })),
      updateEvent: vi.fn(async (_c, id) => ({ id })),
      deleteEvent: vi.fn(async () => {}),
    };
    const mockDrive: DriveApiClient = {
      listFolderFiles: vi.fn(async () => [
        {
          id: "cron-file-1",
          name: "261306-ho11.pdf",
          mimeType: "application/pdf",
          modifiedTime: "2026-12-27T14:00:00Z",
          webViewLink: "https://drive.google.com/file/d/cron-file-1/view",
        },
      ]),
    };

    const cronEnv: WorkerEnv = {
      ...mockEnv,
      DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/111/mock",
    };

    // 1. Unified Cron at 07:30 +07:00 on Dec 28 -> runs Sync + Morning Digest + Deadlines + Drive
    const morningSummary = await runScheduledJob(CRON_UNIFIED, cronEnv, {
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => new Date("2026-12-28T07:30:00+07:00"),
      fetchFn: mockFetch,
      syncCalendarDeps: { calendarClient: mockCalendar, calendarId: "primary" },
      driveCheckDeps: { driveClient: mockDrive },
    });

    expect(morningSummary.cron).toBe(CRON_UNIFIED);
    expect(morningSummary.steps.sync_calendar).toMatchObject({ created: 62 });
    expect(morningSummary.steps.notify_morning).toMatchObject({ sent_count: 1 });
    expect(morningSummary.steps.drive_check).toMatchObject({
      total_new_files: 1,
      resources_upserted: 1,
      notifications_sent: 1,
    });

    // 2. Unified Cron at 22:30 +07:00 on Dec 27 (non-morning tick) -> runs Deadlines + skips Google gracefully
    mockFetch.mockClear();
    const periodicSummary = await runScheduledJob(CRON_UNIFIED, cronEnv, {
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => new Date("2026-12-27T22:30:00+07:00"),
      fetchFn: mockFetch,
    });

    expect(periodicSummary.cron).toBe(CRON_UNIFIED);
    expect(periodicSummary.steps.notify_morning).toBeUndefined();
    expect(periodicSummary.steps.notify_deadlines).toMatchObject({
      messages_count: 1,
      sent_count: 1,
    });
    expect(periodicSummary.steps.drive_check).toEqual({
      skipped: "google_oauth_not_configured",
    });
  });

  it("supports MCP OAuth 2.1 (RFC 9728/8414/7591 + PKCE S256 + refresh) for Gemini Custom MCP", async () => {
    const testWorker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
    });
    const base = "https://study-os.workers.dev";
    const geminiRedirect =
      "https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-test123";

    // 1. Unauthenticated /mcp advertises RFC 9728 resource_metadata
    const unauthRes = await testWorker.fetch(
      new Request(`${base}/mcp`, { method: "POST", body: "{}" }),
      mockEnv,
    );
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get("www-authenticate")).toContain(
      `resource_metadata="${base}/.well-known/oauth-protected-resource"`,
    );

    // 2. Discovery endpoints (RFC 9728 + RFC 8414 + OIDC fallback)
    const prmRes = await testWorker.fetch(
      new Request(`${base}/.well-known/oauth-protected-resource`),
      mockEnv,
    );
    expect(prmRes.status).toBe(200);
    const prmJson = (await prmRes.json()) as {
      resource: string;
      authorization_servers: string[];
    };
    expect(prmJson.resource).toBe(`${base}/mcp`);
    expect(prmJson.authorization_servers).toEqual([base]);

    const prmMcpRes = await testWorker.fetch(
      new Request(`${base}/.well-known/oauth-protected-resource/mcp`),
      mockEnv,
    );
    expect(prmMcpRes.status).toBe(200);

    const asRes = await testWorker.fetch(
      new Request(`${base}/.well-known/oauth-authorization-server`),
      mockEnv,
    );
    expect(asRes.status).toBe(200);
    const asJson = (await asRes.json()) as {
      authorization_endpoint: string;
      token_endpoint: string;
      registration_endpoint: string;
      code_challenge_methods_supported: string[];
    };
    expect(asJson.authorization_endpoint).toBe(`${base}/oauth/authorize`);
    expect(asJson.token_endpoint).toBe(`${base}/oauth/token`);
    expect(asJson.registration_endpoint).toBe(`${base}/oauth/register`);
    expect(asJson.code_challenge_methods_supported).toEqual(["S256"]);

    // 3. Dynamic Client Registration (public PKCE client)
    const dcrRes = await testWorker.fetch(
      new Request(`${base}/oauth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_name: "Google Gemini",
          redirect_uris: [geminiRedirect],
          token_endpoint_auth_method: "none",
        }),
      }),
      mockEnv,
    );
    expect(dcrRes.status).toBe(201);
    const dcrJson = (await dcrRes.json()) as {
      client_id: string;
      token_endpoint_auth_method: string;
    };
    expect(dcrJson.client_id.startsWith("sos_")).toBe(true);
    expect(dcrJson.client_id.length).toBeLessThanOrEqual(32);
    expect(dcrJson.token_endpoint_auth_method).toBe("none");

    // Rejects unauthorized redirect_uri directly without redirecting
    const badRedirectRes = await testWorker.fetch(
      new Request(
        `${base}/oauth/authorize?response_type=code&client_id=${encodeURIComponent(dcrJson.client_id)}&redirect_uri=${encodeURIComponent("https://evil.example.com/cb")}&code_challenge=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&code_challenge_method=S256`,
      ),
      mockEnv,
    );
    expect(badRedirectRes.status).toBe(400);

    // 4. GET /oauth/authorize -> consent page + CSRF cookie
    const codeVerifier =
      "study_os_pkce_verifier_1234567890_abcdefghijklmnopqrstuvwxyz";
    const codeChallenge = createHash("sha256")
      .update(codeVerifier, "ascii")
      .digest("base64url");

    const longGoogleState = "google_gal_state_".padEnd(2400, "x");
    const authGetRes = await testWorker.fetch(
      new Request(
        `${base}/oauth/authorize?response_type=code&client_id=${encodeURIComponent(dcrJson.client_id)}&redirect_uri=${encodeURIComponent(geminiRedirect)}&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256&state=${encodeURIComponent(longGoogleState)}&resource=${encodeURIComponent(`${base}/mcp`)}`,
      ),
      mockEnv,
    );
    expect(authGetRes.status).toBe(200);
    const authHtml = await authGetRes.text();
    expect(authHtml).toContain("Google Gemini");
    expect(authHtml).toContain("oauth-redirect.googleusercontent.com");
    const txMatch = authHtml.match(/name="oauth_tx"\s+value="([^"]+)"/);
    expect(txMatch?.[1]).toBeTruthy();
    const oauthTx = txMatch?.[1] ?? "";
    const txCookiePair = (authGetRes.headers.get("set-cookie") ?? "").split(
      ";",
    )[0] ?? "";
    expect(txCookiePair).toContain("study_os_oauth_tx=");

    // Wrong token on consent POST -> 401 (also verifies Origin: "null" + Sec-Fetch-Site: same-origin passes CSRF)
    const wrongConsentRes = await testWorker.fetch(
      new Request(`${base}/oauth/authorize`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "null",
          "Sec-Fetch-Site": "same-origin",
          Cookie: txCookiePair,
        },
        body: new URLSearchParams({
          oauth_tx: oauthTx,
          decision: "allow",
          token: "wrong-secret",
        }).toString(),
      }),
      mockEnv,
    );
    expect(wrongConsentRes.status).toBe(401);

    // Origin: "null" with cross-site Sec-Fetch-Site is still blocked (403)
    const crossSiteNullRes = await testWorker.fetch(
      new Request(`${base}/oauth/authorize`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: "null",
          "Sec-Fetch-Site": "cross-site",
          Cookie: txCookiePair,
        },
        body: new URLSearchParams({
          oauth_tx: oauthTx,
          decision: "allow",
          token: mockEnv.MCP_AUTH_TOKEN,
        }).toString(),
      }),
      mockEnv,
    );
    expect(crossSiteNullRes.status).toBe(403);

    // Valid token on consent POST -> 302 with code & state
    const allowRes = await testWorker.fetch(
      new Request(`${base}/oauth/authorize`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: base,
          Cookie: txCookiePair,
        },
        body: new URLSearchParams({
          oauth_tx: oauthTx,
          decision: "allow",
          token: mockEnv.MCP_AUTH_TOKEN,
        }).toString(),
      }),
      mockEnv,
    );
    expect(allowRes.status).toBe(302);
    const redirectLocation = new URL(allowRes.headers.get("location") ?? "");
    expect(`${redirectLocation.origin}${redirectLocation.pathname}`).toBe(
      geminiRedirect,
    );
    expect(redirectLocation.searchParams.get("state")).toBe(longGoogleState);
    const authCode = redirectLocation.searchParams.get("code") ?? "";
    expect(authCode.startsWith("ac.")).toBe(true);

    // 5. Wrong PKCE code_verifier -> 400 invalid_grant
    const badPkceRes = await testWorker.fetch(
      new Request(`${base}/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: authCode,
          client_id: dcrJson.client_id,
          redirect_uri: geminiRedirect,
          code_verifier:
            "wrong_verifier_1234567890_abcdefghijklmnopqrstuvwxyz_0000",
        }).toString(),
      }),
      mockEnv,
    );
    expect(badPkceRes.status).toBe(400);

    // 6. Valid PKCE token exchange -> access_token + refresh_token
    const tokenRes = await testWorker.fetch(
      new Request(`${base}/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: authCode,
          client_id: dcrJson.client_id,
          redirect_uri: geminiRedirect,
          code_verifier: codeVerifier,
          resource: `${base}/mcp`,
        }).toString(),
      }),
      mockEnv,
    );
    expect(tokenRes.status).toBe(200);
    const tokenJson = (await tokenRes.json()) as {
      access_token: string;
      refresh_token: string;
      token_type: string;
      expires_in: number;
    };
    expect(tokenJson.token_type).toBe("Bearer");
    expect(tokenJson.access_token.startsWith("at.")).toBe(true);
    expect(tokenJson.refresh_token.startsWith("rt.")).toBe(true);
    expect(tokenJson.expires_in).toBe(3600);

    // 7. Access /mcp using the issued OAuth access_token
    const mcpRes = await testWorker.fetch(
      new Request(`${base}/mcp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 10,
          method: "tools/list",
          params: {},
        }),
      }),
      mockEnv,
    );
    expect(mcpRes.status).toBe(200);
    expect(await mcpRes.text()).toContain("get_agenda");

    // 8. Refresh token exchange produces a working new access_token
    const refreshRes = await testWorker.fetch(
      new Request(`${base}/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: tokenJson.refresh_token,
          client_id: dcrJson.client_id,
        }).toString(),
      }),
      mockEnv,
    );
    expect(refreshRes.status).toBe(200);
    const refreshJson = (await refreshRes.json()) as { access_token: string };
    expect(refreshJson.access_token.startsWith("at.")).toBe(true);

    // 9. Rotating MCP_AUTH_TOKEN instantly invalidates prior OAuth tokens
    const rotatedRes = await testWorker.fetch(
      new Request(`${base}/mcp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 11,
          method: "tools/list",
          params: {},
        }),
      }),
      { ...mockEnv, MCP_AUTH_TOKEN: "rotated-new-secret" },
    );
    expect(rotatedRes.status).toBe(401);
  });

  it("supports confidential DCR clients and HTTPS Client ID Metadata Documents", async () => {
    const metadataUrl = "https://gemini-client.example.com/oauth/client.json";
    const callbackUrl =
      "https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-meta";

    const mockFetch = vi.fn<typeof fetch>(async (input) => {
      if (String(input) === metadataUrl) {
        return new Response(
          JSON.stringify({
            client_id: metadataUrl,
            client_name: "Gemini Metadata Client",
            redirect_uris: [callbackUrl],
            token_endpoint_auth_method: "none",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const testWorker = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
      fetchFn: mockFetch,
    });
    const base = "https://study-os.workers.dev";

    // Confidential DCR client (RFC 7591 default when token_endpoint_auth_method omitted)
    // gets short sos_ client_id + ssec_ client_secret and works with Basic auth (even without PKCE)
    const confReg = await testWorker.fetch(
      new Request(`${base}/oauth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_name: "OpenAuth Confidential",
          redirect_uris: [callbackUrl],
        }),
      }),
      mockEnv,
    );
    expect(confReg.status).toBe(201);
    const confJson = (await confReg.json()) as {
      client_id: string;
      client_secret: string;
      token_endpoint_auth_method: string;
    };
    expect(confJson.client_id.startsWith("sos_")).toBe(true);
    expect(confJson.client_secret.startsWith("ssec_")).toBe(true);
    expect(confJson.token_endpoint_auth_method).toBe("client_secret_basic");

    // Confidential authorize without PKCE -> consent -> Basic auth token exchange
    const confAuthGet = await testWorker.fetch(
      new Request(
        `${base}/oauth/authorize?response_type=code&client_id=${encodeURIComponent(confJson.client_id)}&redirect_uri=${encodeURIComponent(callbackUrl)}&state=gal-state`,
      ),
      mockEnv,
    );
    expect(confAuthGet.status).toBe(200);
    const confHtml = await confAuthGet.text();
    const confTx = confHtml.match(/name="oauth_tx"\s+value="([^"]+)"/)?.[1] ?? "";
    const confTxCookie = (confAuthGet.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    const confAllow = await testWorker.fetch(
      new Request(`${base}/oauth/authorize`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Origin: base,
          Cookie: confTxCookie,
        },
        body: new URLSearchParams({
          oauth_tx: confTx,
          decision: "allow",
          token: mockEnv.MCP_AUTH_TOKEN,
        }).toString(),
      }),
      mockEnv,
    );
    expect(confAllow.status).toBe(302);
    const confCode = new URL(confAllow.headers.get("location") ?? "").searchParams.get("code") ?? "";

    // Missing secret -> 401 invalid_client
    const noSecretToken = await testWorker.fetch(
      new Request(`${base}/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: confCode,
          client_id: confJson.client_id,
          redirect_uri: callbackUrl,
        }).toString(),
      }),
      mockEnv,
    );
    expect(noSecretToken.status).toBe(401);

    // Valid HTTP Basic auth -> 200 access_token
    const basicCreds = Buffer.from(
      `${confJson.client_id}:${confJson.client_secret}`,
      "utf8",
    ).toString("base64");
    const confTokenRes = await testWorker.fetch(
      new Request(`${base}/oauth/token`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicCreds}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: confCode,
          redirect_uri: callbackUrl,
        }).toString(),
      }),
      mockEnv,
    );
    expect(confTokenRes.status).toBe(200);
    const confTokenJson = (await confTokenRes.json()) as { access_token: string };
    expect(confTokenJson.access_token.startsWith("at.")).toBe(true);

    // Client ID Metadata Document resolution on /oauth/authorize
    const codeChallenge = createHash("sha256")
      .update("meta_verifier_1234567890_abcdefghijklmnopqrstuvwxyz", "ascii")
      .digest("base64url");
    const metaAuth = await testWorker.fetch(
      new Request(
        `${base}/oauth/authorize?response_type=code&client_id=${encodeURIComponent(metadataUrl)}&redirect_uri=${encodeURIComponent(callbackUrl)}&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256`,
      ),
      mockEnv,
    );
    expect(metaAuth.status).toBe(200);
    expect(await metaAuth.text()).toContain("Gemini Metadata Client");
  });
});
