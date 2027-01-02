import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { seedFromFile } from "../src/db/seed.js";
import { createHttpMcpServer } from "../src/mcp/http.js";
import type { StudyAgentDto, WorkspaceSnapshot } from "../src/core/workspace.js";

describe("StudyOS Workspace, Team Members, AI Agents Studio & Upload Ingest API", () => {
  let handle: DbHandle;
  let server: Server;
  let baseUrl: string;
  const authToken = "workspace-studio-secret";
  const fixedNow = new Date("2026-12-29T18:00:00+07:00");

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);

    server = createHttpMcpServer({
      db: handle.db,
      authToken,
      nowProvider: () => fixedNow,
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    handle.client.close();
  });

  async function loginCookie(): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseUrl },
      body: JSON.stringify({ token: authToken }),
    });
    expect(res.status).toBe(200);
    return (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  }

  it("loads default workspace + 4 built-in agents, updates profile to team/org, and manages members & custom agents", async () => {
    const cookie = await loginCookie();

    // 1. GET /api/workspace auto-initializes profile + 4 built-in agents
    const snapRes = await fetch(`${baseUrl}/api/workspace`, {
      headers: { Cookie: cookie },
    });
    expect(snapRes.status).toBe(200);
    const snap = (await snapRes.json()) as WorkspaceSnapshot;
    expect(snap.profile.id).toBe("default");
    expect(snap.profile.workspace_mode).toBe("personal");
    expect(snap.agents).toHaveLength(4);
    expect(snap.members).toHaveLength(0);

    // 2. PATCH /api/workspace/profile -> switch to Organization mode
    const profRes = await fetch(`${baseUrl}/api/workspace/profile`, {
      method: "PATCH",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: JSON.stringify({
        display_name: "Ball CPE",
        workspace_name: "CMU Software Lab",
        workspace_mode: "organization",
        role_title: "Team Lead",
        avatar_color: "lime",
      }),
    });
    expect(profRes.status).toBe(200);
    const profJson = (await profRes.json()) as {
      profile: WorkspaceSnapshot["profile"];
    };
    expect(profJson.profile.workspace_mode).toBe("organization");
    expect(profJson.profile.workspace_name).toBe("CMU Software Lab");

    // 3. POST /api/workspace/members -> add collaborator + delete
    const memRes = await fetch(`${baseUrl}/api/workspace/members`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "ก้องภพ",
        email: "khongpop@cmu.ac.th",
        role: "admin",
        department: "261449 QA Team",
        avatar_color: "pink",
      }),
    });
    expect(memRes.status).toBe(201);
    const memJson = (await memRes.json()) as {
      member: { id: string; name: string; role: string };
    };
    expect(memJson.member.role).toBe("admin");

    // 4. POST /api/agents -> create custom org agent + run it into Agent Feed + delete
    const createAgentRes = await fetch(`${baseUrl}/api/agents`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Sprint QA Reviewer",
        short_name: "QA Bot",
        source_key: "mcp",
        scope: "team",
        role_description: "ช่วยตรวจ PR และเช็คเดดไลน์โปรเจกต์กลุ่ม",
        system_prompt: "Track sprint deadlines for icn_freeze team.",
        model: "gemini-2.5-pro",
        tools: ["tasks", "calendar", "notifications"],
        schedule_mode: "deadline_watch",
        avatar_config: { type: "mech", color: "#8b5cf6", shading: "crisp" },
        enabled: true,
      }),
    });
    expect(createAgentRes.status).toBe(201);
    const agentJson = (await createAgentRes.json()) as { agent: StudyAgentDto };
    expect(agentJson.agent.name).toBe("Sprint QA Reviewer");
    expect(agentJson.agent.scope).toBe("team");

    // Run the custom agent -> inserts real feed alert
    const runRes = await fetch(
      `${baseUrl}/api/agents/${encodeURIComponent(agentJson.agent.id)}/run`,
      {
        method: "POST",
        headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
        body: JSON.stringify({ message: "เช็คสปรินต์เรียบร้อย งานครบกำหนด 0 รายการ" }),
      },
    );
    expect(runRes.status).toBe(200);
    const runJson = (await runRes.json()) as { ok: true; feed_item_id: string };
    expect(runJson.feed_item_id).toBeTruthy();

    // Delete custom agent & member
    const delAgent = await fetch(
      `${baseUrl}/api/agents/${encodeURIComponent(agentJson.agent.id)}/delete`,
      { method: "POST", headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" }, body: "{}" },
    );
    expect(delAgent.status).toBe(200);

    const delMem = await fetch(
      `${baseUrl}/api/workspace/members/${encodeURIComponent(memJson.member.id)}/delete`,
      { method: "POST", headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" }, body: "{}" },
    );
    expect(delMem.status).toBe(200);
  });

  it("stages uploaded JSON schedule/syllabus file via POST /api/ingest/upload into HITL Proposals", async () => {
    const cookie = await loginCookie();

    const uploadPayload = {
      filename: "team-sprint-update.json",
      course_code: "261449",
      content: JSON.stringify({
        tasks: [
          {
            id: "261449-team-demo-upload",
            course_code: "261449",
            title: "Team Demo Sprint 2",
            type: "project",
            status: "todo",
          },
        ],
      }),
    };

    const res = await fetch(`${baseUrl}/api/ingest/upload`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: baseUrl, "Content-Type": "application/json" },
      body: JSON.stringify(uploadPayload),
    });
    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      proposal: { id: string; status: string; source_ref: string };
    };
    expect(json.proposal.status).toBe("pending");
    expect(json.proposal.source_ref).toBe("team-sprint-update.json");
  });
});
