import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { createDb, ensureSchema, type DbHandle } from "../src/db/client.js";
import {
  ingestProposals,
  sessions,
  tasks,
} from "../src/db/schema.js";
import { seedFromFile } from "../src/db/seed.js";
import { markTaskDone } from "../src/core/tasks.js";
import { ConflictError } from "../src/core/validators.js";
import { computeIngestDiff } from "../src/ingest/diff.js";
import {
  listProposals,
  proposeIngest,
  reviewProposal,
} from "../src/ingest/apply.js";
import { extractIngestFromFile } from "../src/ingest/extractor.js";
import { IngestPayloadSchema } from "../src/ingest/schema.js";

describe("StudyOS Phase 3 — Human-in-the-Loop Syllabus Ingestor", () => {
  let handle: DbHandle;
  const fixedNow = new Date("2026-12-27T21:30:00+07:00");

  beforeEach(async () => {
    handle = createDb({ url: ":memory:" });
    await ensureSchema(handle.client);
    await seedFromFile(handle.db, "seeds/2569-2.json", fixedNow);
  });

  afterEach(() => {
    handle.client.close();
  });

  it("stages pending proposal via propose_ingest without mutating core tables", async () => {
    const sessionsBefore = await handle.db.select().from(sessions);
    const tasksBefore = await handle.db.select().from(tasks);

    const proposed = await proposeIngest(
      handle.db,
      {
        source_kind: "syllabus_pdf",
        source_ref: "261306-syllabus-v2.pdf",
        course_code: "261306",
        payload: {
          sessions: [
            {
              id: "261306-2027-03-16",
              course_code: "261306",
              session_no: 29,
              date: "2027-03-16",
              start_time: "11:00",
              end_time: "12:30",
              title: "Makeup Lecture: Final Review",
              status: "makeup",
            },
          ],
          tasks: [
            {
              id: "261306-hw07",
              course_code: "261306",
              title: "HW 07 Joint Distributions",
              type: "homework",
              due_at: "2027-01-12T23:59:00+07:00",
              status: "todo",
              priority: "high",
            },
          ],
        },
      },
      { now: fixedNow },
    );

    expect(proposed.status).toBe("pending");
    expect(proposed.proposal_id).toMatch(/^prop_20261227_[0-9a-f]{4}$/);
    expect(proposed.diff_summary.counts.create).toBe(2);
    expect(proposed.diff_summary.counts.update).toBe(0);
    expect(proposed.preview_text).toContain("[CREATE] session:261306-2027-03-16");
    expect(proposed.preview_text).toContain("[CREATE] task:261306-hw07");

    // Main tables MUST remain completely untouched!
    const sessionsAfter = await handle.db.select().from(sessions);
    const tasksAfter = await handle.db.select().from(tasks);
    expect(sessionsAfter).toHaveLength(sessionsBefore.length);
    expect(tasksAfter).toHaveLength(tasksBefore.length);

    const pendingList = await listProposals(handle.db, "pending");
    expect(pendingList).toHaveLength(1);
    expect(pendingList[0]?.id).toBe(proposed.proposal_id);
  });

  it("computes create, update (before->after), unchanged, and protects done tasks from reverting to todo", async () => {
    // Mark 261449-a1 as DONE in DB first
    await markTaskDone(handle.db, { task_id: "261449-a1" }, { now: fixedNow });

    const payload = IngestPayloadSchema.parse({
      sessions: [
        // Unchanged session
        {
          id: "261449-2026-12-28",
          course_code: "261449",
          session_no: 13,
          date: "2026-12-28",
          start_time: "09:30",
          end_time: "11:00",
          title: "Session 13: Test levels & test doubles",
          status: "class",
        },
        // Updated session (title & readings changed)
        {
          id: "261306-2027-01-05",
          course_code: "261306",
          session_no: 13,
          date: "2027-01-05",
          start_time: "11:00",
          end_time: "12:30",
          title: "Lecture 13: Joint Distributions (Updated)",
          readings: "Handout #11 + Annotated Notes",
          status: "class",
        },
        // Brand new session
        {
          id: "261449-2027-03-15",
          course_code: "261449",
          session_no: 31,
          date: "2027-03-15",
          start_time: "09:30",
          end_time: "11:00",
          title: "Session 31: Mutation Testing Makeup",
          status: "makeup",
        },
      ],
      tasks: [
        // Attempt to overwrite DONE task 261449-a1 back to 'todo' + update notes
        {
          id: "261449-a1",
          course_code: "261449",
          title: "A1 Test Plan",
          type: "assignment",
          due_at: "2026-12-27T23:59:00+07:00",
          weight_pct: 8,
          status: "todo",
          notes: "Updated rubric note from syllabus",
        },
      ],
    });

    const diff = await computeIngestDiff(handle.db, payload);

    expect(diff.counts).toEqual({
      create: 1,
      update: 2,
      unchanged: 1,
      protected_done_status: 1,
    });

    const unchangedEntry = diff.entries.find(
      (e) => e.entity_id === "261449-2026-12-28",
    );
    expect(unchangedEntry?.operation).toBe("unchanged");

    const updatedSessionEntry = diff.entries.find(
      (e) => e.entity_id === "261306-2027-01-05",
    );
    expect(updatedSessionEntry?.operation).toBe("update");
    expect(updatedSessionEntry?.changes).toEqual(
      expect.arrayContaining([
        {
          field: "readings",
          before: "Handout #11",
          after: "Handout #11 + Annotated Notes",
        },
      ]),
    );

    const protectedTaskEntry = diff.entries.find(
      (e) => e.entity_id === "261449-a1",
    );
    expect(protectedTaskEntry?.operation).toBe("update");
    expect(protectedTaskEntry?.flags).toContain("protected_done_status");
    // Status change MUST NOT be proposed!
    expect(
      protectedTaskEntry?.changes.some((c) => c.field === "status"),
    ).toBe(false);
    expect(protectedTaskEntry?.changes).toEqual([
      {
        field: "notes",
        before: "SUT #1: icn_freeze",
        after: "Updated rubric note from syllabus",
      },
    ]);
  });

  it("applies approved proposal atomically, keeps done tasks done, and blocks duplicate approval", async () => {
    await markTaskDone(handle.db, { task_id: "261449-a1" }, { now: fixedNow });

    const proposed = await proposeIngest(
      handle.db,
      {
        source_kind: "text",
        source_ref: "syllabus-update.json",
        course_code: "261449",
        payload: {
          sessions: [
            {
              id: "261449-2027-03-15",
              course_code: "261449",
              session_no: 31,
              date: "2027-03-15",
              start_time: "09:30",
              end_time: "11:00",
              title: "Session 31: Mutation Testing Makeup",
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
              notes: "Syllabus v2 note",
            },
          ],
        },
      },
      { now: fixedNow },
    );

    const applied = await reviewProposal(
      handle.db,
      {
        proposal_id: proposed.proposal_id,
        action: "approve",
        note: "Verified against CMU Mango syllabus",
      },
      { now: fixedNow },
    );

    expect(applied.status).toBe("applied");
    expect(applied.decision_note).toBe("Verified against CMU Mango syllabus");
    expect(applied.applied_counts).toEqual({
      courses: 0,
      sessions: 1,
      tasks: 1,
      resources: 0,
      protected_done_status: 1,
    });

    // Verify new session inserted
    const [newSession] = await handle.db
      .select()
      .from(sessions)
      .where(eq(sessions.id, "261449-2027-03-15"));
    expect(newSession?.title).toBe("Session 31: Mutation Testing Makeup");

    // Verify done task remained 'done' while safe field ('notes') updated!
    const [a1] = await handle.db
      .select()
      .from(tasks)
      .where(eq(tasks.id, "261449-a1"));
    expect(a1?.status).toBe("done");
    expect(a1?.notes).toBe("Syllabus v2 note");

    // Verify proposal record transitioned to 'applied'
    const [propRow] = await handle.db
      .select()
      .from(ingestProposals)
      .where(eq(ingestProposals.id, proposed.proposal_id));
    expect(propRow?.status).toBe("applied");

    // Second approve attempt MUST be rejected with ConflictError
    await expect(
      reviewProposal(handle.db, {
        proposal_id: proposed.proposal_id,
        action: "approve",
      }),
    ).rejects.toThrow(ConflictError);
  });

  it("rejects proposal cleanly without modifying any core table", async () => {
    const proposed = await proposeIngest(
      handle.db,
      {
        source_kind: "syllabus_image",
        source_ref: "board-photo.png",
        course_code: "261306",
        payload: {
          tasks: [
            {
              id: "261306-bogus-quiz",
              course_code: "261306",
              title: "Hallucinated Quiz",
              type: "quiz",
              status: "todo",
            },
          ],
        },
      },
      { now: fixedNow },
    );

    const rejected = await reviewProposal(
      handle.db,
      {
        proposal_id: proposed.proposal_id,
        action: "reject",
        note: "Wrong date parsed from photo",
      },
      { now: fixedNow },
    );

    expect(rejected.status).toBe("rejected");
    expect(rejected.applied_counts).toBeNull();

    const [bogus] = await handle.db
      .select()
      .from(tasks)
      .where(eq(tasks.id, "261306-bogus-quiz"));
    expect(bogus).toBeUndefined();

    // Cannot approve after rejection
    await expect(
      reviewProposal(handle.db, {
        proposal_id: proposed.proposal_id,
        action: "approve",
      }),
    ).rejects.toThrow(ConflictError);
  });

  it("supports direct .json extraction (no key) and Gemini REST extraction (mocked fetch)", async () => {
    const tempDir = mkdtempSync(join(tmpdir(), "study-os-ingest-"));
    try {
      // 1. Direct JSON file (no API key needed)
      const jsonPath = join(tempDir, "schedule.json");
      writeFileSync(
        jsonPath,
        JSON.stringify({
          tasks: [
            {
              id: "261441-proj1",
              course_code: "261441",
              title: "Edge Pipeline Prototype",
              type: "project",
              due_at: "2027-01-20T23:59:00+07:00",
            },
          ],
        }),
        "utf8",
      );

      const jsonExtracted = await extractIngestFromFile(jsonPath);
      expect(jsonExtracted.source_kind).toBe("text");
      expect(jsonExtracted.payload.tasks[0]?.id).toBe("261441-proj1");

      // 2. PDF file via mocked Gemini REST API
      const pdfPath = join(tempDir, "syllabus.pdf");
      writeFileSync(pdfPath, Buffer.from("%PDF-1.4 fake syllabus bytes"));

      const mockFetch = vi.fn<typeof fetch>(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        expect(url).toContain("generativelanguage.googleapis.com");
        expect(init?.headers).toMatchObject({
          "x-goog-api-key": "mock-gemini-key",
        });
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        sessions: [
                          {
                            id: "261441-2027-01-06",
                            course_code: "261441",
                            date: "2027-01-06",
                            start_time: "13:00",
                            end_time: "14:30",
                            title: "Lecture 1: IoT Architecture",
                            status: "class",
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      });

      const pdfExtracted = await extractIngestFromFile(pdfPath, {
        courseCode: "261441",
        env: { GEMINI_API_KEY: "mock-gemini-key" },
        fetchFn: mockFetch,
      });

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(pdfExtracted.source_kind).toBe("syllabus_pdf");
      expect(pdfExtracted.payload.sessions[0]?.id).toBe("261441-2027-01-06");
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects empty or invalid ingest payloads with ZodError", async () => {
    await expect(
      proposeIngest(handle.db, {
        source_kind: "text",
        source_ref: "empty.json",
        payload: {},
      }),
    ).rejects.toThrow(ZodError);

    await expect(
      proposeIngest(handle.db, {
        source_kind: "text",
        source_ref: "bad-date.json",
        payload: {
          sessions: [
            {
              id: "bad-s1",
              course_code: "261306",
              date: "2026-02-30",
              title: "Invalid Date",
            },
          ],
        },
      }),
    ).rejects.toThrow(ZodError);
  });
});
