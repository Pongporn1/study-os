import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import { seedFromFile } from "../src/db/seed.js";
import { createWorkerHandler, type WorkerEnv } from "../src/mcp/worker.js";

interface JsonRpcResponse {
  result?: {
    tools?: Array<{ name: string }>;
    isError?: boolean;
    content?: Array<{ type: string; text: string }>;
  };
  error?: { code: number; message: string };
}

describe("StudyOS — Full Management MCP Toolset (24 tools)", () => {
  let handle: DbHandle;
  const fixedNow = new Date("2026-12-28T09:00:00+07:00");
  const mockEnv: WorkerEnv = {
    MCP_AUTH_TOKEN: "mgmt-test-token",
    TZ: "Asia/Bangkok",
    SYNC_SELF_STUDY_AS_EVENT: "true",
    DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/12345/mock-hook",
  };

  let mockFetch: ReturnType<typeof vi.fn<typeof fetch>>;
  let workerApp: ReturnType<typeof createWorkerHandler>;

  async function callMcp(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<JsonRpcResponse> {
    const res = await workerApp.fetch(
      new Request("https://study-os.workers.dev/mcp", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${mockEnv.MCP_AUTH_TOKEN}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method,
          params,
        }),
      }),
      mockEnv,
    );
    expect(res.status).toBe(200);
    return (await res.json()) as JsonRpcResponse;
  }

  async function callTool<T>(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<{ isError: boolean; data: T }> {
    const rpc = await callMcp("tools/call", { name, arguments: args });
    const text = rpc.result?.content?.[0]?.text ?? "{}";
    return {
      isError: Boolean(rpc.result?.isError),
      data: JSON.parse(text) as T,
    };
  }

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);
    mockFetch = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    workerApp = createWorkerHandler({
      dbFactory: () => ({ db: handle.db }),
      nowProvider: () => fixedNow,
      fetchFn: mockFetch,
    });
  });

  afterEach(() => {
    handle.client.close();
  });

  it("exposes all 24 full-management MCP tools in tools/list", async () => {
    const rpc = await callMcp("tools/list");
    const names = (rpc.result?.tools ?? []).map((t) => t.name);
    expect(names).toHaveLength(24);
    for (const expected of [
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
      "list_tasks",
      "delete_task",
      "list_courses",
      "upsert_course",
      "delete_course",
      "upsert_session",
      "delete_session",
      "upsert_project",
      "delete_project",
      "manage_resources",
      "manage_drive_watches",
      "list_proposals",
      "send_notification",
    ]) {
      expect(names).toContain(expected);
    }
  });

  it("manages courses & sessions (list, create, update, delete)", async () => {
    const listed = await callTool<{ count: number; courses: Array<{ code: string }> }>(
      "list_courses",
    );
    expect(listed.isError).toBe(false);
    expect(listed.data.count).toBe(4);

    // Create new course
    const createdCourse = await callTool<{ action: string; course: { code: string; room: string | null } }>(
      "upsert_course",
      {
        code: "261499",
        name: "Senior Project Seminar",
        term: "2/2569",
        room: "Room 520",
      },
    );
    expect(createdCourse.isError).toBe(false);
    expect(createdCourse.data.action).toBe("created");
    expect(createdCourse.data.course.room).toBe("Room 520");

    // Update course preserving room
    const updatedCourse = await callTool<{ action: string; course: { name: string; room: string | null } }>(
      "upsert_course",
      {
        code: "261499",
        name: "Senior Project Seminar (Updated)",
        term: "2/2569",
      },
    );
    expect(updatedCourse.data.action).toBe("updated");
    expect(updatedCourse.data.course.room).toBe("Room 520");

    // Create & delete session (auto-id)
    const createdSession = await callTool<{
      action: string;
      session: { id: string; status: string };
    }>("upsert_session", {
      course_code: "261499",
      date: "2027-01-12",
      start_time: "13:00",
      end_time: "15:00",
      title: "Proposal Defense",
      status: "makeup",
    });
    expect(createdSession.isError).toBe(false);
    expect(createdSession.data.action).toBe("created");
    expect(createdSession.data.session.id).toBe("261499-2027-01-12");

    const deletedSession = await callTool<{ deleted: boolean; deleted_count: number }>(
      "delete_session",
      { course_code: "261499", date: "2027-01-12" },
    );
    expect(deletedSession.isError).toBe(false);
    expect(deletedSession.data.deleted_count).toBe(1);

    // Delete course
    const deletedCourse = await callTool<{ deleted: boolean; code: string }>(
      "delete_course",
      { code: "261499" },
    );
    expect(deletedCourse.isError).toBe(false);
    expect(deletedCourse.data.code).toBe("261499");
  });

  it("manages tasks, reminders (auto-id + search + delete), projects, resources, drive watches, proposals & custom notifications", async () => {
    // 1. Create a reminder without specifying id
    const rem = await callTool<{
      action: string;
      task: { id: string; type: string; status: string; due_at: string | null };
    }>("upsert_task", {
      title: "ส่งเอกสารขอทุนก่อนเที่ยง",
      type: "reminder",
      priority: "high",
      due_at: "2026-12-29T11:30:00+07:00",
    });
    expect(rem.isError).toBe(false);
    expect(rem.data.action).toBe("created");
    expect(rem.data.task.type).toBe("reminder");
    expect(rem.data.task.status).toBe("todo");

    // 2. Search via list_tasks
    const found = await callTool<{ count: number; tasks: Array<{ id: string }> }>(
      "list_tasks",
      { type: "reminder", query: "ขอทุน" },
    );
    expect(found.isError).toBe(false);
    expect(found.data.count).toBe(1);
    expect(found.data.tasks[0]?.id).toBe(rem.data.task.id);

    // 3. Delete reminder
    const delRem = await callTool<{ deleted: boolean }>("delete_task", {
      id: rem.data.task.id,
    });
    expect(delRem.isError).toBe(false);
    expect(delRem.data.deleted).toBe(true);

    // 4. Create & delete project
    const proj = await callTool<{ action: string; project: { id: string } }>(
      "upsert_project",
      {
        name: "Gemini Study Bot",
        course_code: "261449",
        next_milestone: "Ship full CRUD MCP",
      },
    );
    expect(proj.isError).toBe(false);
    expect(proj.data.project.id).toBe("gemini_study_bot");

    // 5. Manage resources (upsert -> list -> delete)
    const resUp = await callTool<{ action: string; resource: { id: string } }>(
      "manage_resources",
      {
        action: "upsert",
        project_id: "gemini_study_bot",
        title: "MCP Spec",
        kind: "handout",
        url: "https://modelcontextprotocol.io",
      },
    );
    expect(resUp.isError).toBe(false);
    expect(resUp.data.action).toBe("created");

    const resList = await callTool<{ count: number }>("manage_resources", {
      action: "list",
      project_id: "gemini_study_bot",
    });
    expect(resList.data.count).toBe(1);

    const resDel = await callTool<{ action: string }>("manage_resources", {
      action: "delete",
      id: resUp.data.resource.id,
    });
    expect(resDel.data.action).toBe("deleted");

    const projDel = await callTool<{ deleted: boolean }>("delete_project", {
      id: "gemini_study_bot",
    });
    expect(projDel.data.deleted).toBe(true);

    // 6. Manage drive watches (upsert -> list -> delete)
    const watchUp = await callTool<{ action: string; folder: { id: string } }>(
      "manage_drive_watches",
      {
        action: "upsert",
        course_code: "261449",
        folder_id: "folder_abc_123",
        label: "261449 Slides",
      },
    );
    expect(watchUp.isError).toBe(false);
    expect(watchUp.data.action).toBe("created");

    const watchList = await callTool<{ count: number }>("manage_drive_watches", {
      action: "list",
      course_code: "261449",
    });
    expect(watchList.data.count).toBe(1);

    const watchDel = await callTool<{ action: string }>("manage_drive_watches", {
      action: "delete",
      id: watchUp.data.folder.id,
    });
    expect(watchDel.data.action).toBe("deleted");

    // 7. List proposals after staging one
    const staged = await callTool<{ proposal_id: string }>("propose_ingest", {
      source_kind: "text",
      source_ref: "chat note",
      payload: {
        tasks: [
          {
            id: "261306-pop-quiz",
            course_code: "261306",
            title: "Pop Quiz 1",
            type: "quiz",
          },
        ],
      },
    });
    expect(staged.isError).toBe(false);

    const props = await callTool<{ count: number; proposals: Array<{ id: string }> }>(
      "list_proposals",
      { status: "pending" },
    );
    expect(props.isError).toBe(false);
    expect(props.data.proposals.some((p) => p.id === staged.data.proposal_id)).toBe(true);

    // 8. Send custom notification immediately to Discord (mocked fetch)
    const notify = await callTool<{
      sent_count: number;
      text: string;
      configured_channels: string[];
    }>("send_notification", {
      title: "เตือนอ่านหนังสือ",
      message: "คืนนี้ทบทวน 261306 Joint Distributions",
      channel: "discord",
    });
    expect(notify.isError).toBe(false);
    expect(notify.data.sent_count).toBe(1);
    expect(notify.data.text).toContain("เตือนอ่านหนังสือ");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
