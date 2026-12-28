import { randomBytes } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { DrizzleD1Database } from "drizzle-orm/d1";
import type { StudyOsDb } from "../db/client.js";
import * as schema from "../db/schema.js";
import {
  courses,
  ingestProposals,
  resources,
  sessions,
  tasks,
  type IngestProposalRow,
  type IngestSourceKind,
  type ProposalStatus,
} from "../db/schema.js";
import { createAgentFeedItem } from "../core/agent-feed.js";
import { formatBangkokIso, todayBangkokDate } from "../core/time.js";
import {
  ConflictError,
  NotFoundError,
  proposalStatusSchema,
} from "../core/validators.js";
import type { CoreOptions } from "../core/agenda.js";
import {
  computeIngestDiff,
  formatDiffPreview,
  type IngestDiffReport,
} from "./diff.js";
import {
  IngestPayloadSchema,
  proposeIngestInputSchema,
  reviewProposalInputSchema,
  type ReviewAction,
} from "./schema.js";

export interface ProposeIngestResult {
  proposal_id: string;
  status: "pending";
  source_kind: IngestSourceKind;
  source_ref: string;
  course_code: string | null;
  created_at: string;
  diff_summary: IngestDiffReport;
  preview_text: string;
}

export interface AppliedCounts {
  courses: number;
  sessions: number;
  tasks: number;
  resources: number;
  protected_done_status: number;
}

export interface ReviewProposalResult {
  proposal_id: string;
  action: ReviewAction;
  status: "applied" | "rejected";
  decided_at: string;
  decision_note: string | null;
  applied_counts: AppliedCounts | null;
}

function generateProposalId(now: Date): string {
  const yyyymmdd = todayBangkokDate(now).replace(/-/g, "");
  const suffix = randomBytes(2).toString("hex");
  return `prop_${yyyymmdd}_${suffix}`;
}

/**
 * Stages a validated ingest proposal in `ingest_proposals` with status='pending'.
 * NEVER modifies courses, sessions, tasks, or resources directly.
 */
export async function proposeIngest(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<ProposeIngestResult> {
  const input = proposeIngestInputSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const createdAt = formatBangkokIso(now);

  const diff = await computeIngestDiff(db, input.payload);
  const proposalId = generateProposalId(now);
  const previewText = formatDiffPreview(proposalId, input.source_ref, diff);

  await db.insert(ingestProposals).values({
    id: proposalId,
    source_kind: input.source_kind,
    source_ref: input.source_ref,
    course_code: input.course_code ?? null,
    payload_json: JSON.stringify(input.payload),
    diff_summary_json: JSON.stringify(diff),
    status: "pending",
    created_at: createdAt,
    decided_at: null,
    decision_note: null,
  });

  await createAgentFeedItem(
    db,
    {
      source: "proposal",
      title: input.course_code
        ? `Gemini เสนออัปเดตข้อมูล (${input.course_code})`
        : "Gemini เสนออัปเดตข้อมูล",
      body: `${input.source_ref} · +${diff.counts.create} ใหม่ / ~${diff.counts.update} แก้ไข`,
      full_body: previewText,
      course_code: input.course_code ?? null,
      dedupe_key: `proposal:${proposalId}`,
      target_tab: "proposals",
      meta: {
        tool: "propose_ingest",
        proposal_id: proposalId,
        source_kind: input.source_kind,
        source_ref: input.source_ref,
        counts: diff.counts,
      },
    },
    { now },
  );

  return {
    proposal_id: proposalId,
    status: "pending",
    source_kind: input.source_kind,
    source_ref: input.source_ref,
    course_code: input.course_code ?? null,
    created_at: createdAt,
    diff_summary: diff,
    preview_text: previewText,
  };
}

export async function listProposals(
  db: StudyOsDb,
  status?: ProposalStatus,
): Promise<IngestProposalRow[]> {
  if (status !== undefined) {
    const validStatus = proposalStatusSchema.parse(status);
    return db
      .select()
      .from(ingestProposals)
      .where(eq(ingestProposals.status, validStatus))
      .orderBy(desc(ingestProposals.created_at), desc(ingestProposals.id));
  }
  return db
    .select()
    .from(ingestProposals)
    .orderBy(desc(ingestProposals.created_at), desc(ingestProposals.id));
}

export async function getProposal(
  db: StudyOsDb,
  proposalId: string,
): Promise<IngestProposalRow> {
  const [row] = await db
    .select()
    .from(ingestProposals)
    .where(eq(ingestProposals.id, proposalId))
    .limit(1);
  if (!row) {
    throw new NotFoundError(`Proposal "${proposalId}" not found`);
  }
  return row;
}

/**
 * Human-in-the-Loop review gate:
 * - 'reject': marks proposal rejected without modifying any core table.
 * - 'approve': applies all upserts atomically inside a single DB transaction
 *   (preserving task status='done') and transitions proposal to status='applied'.
 */
export async function reviewProposal(
  db: StudyOsDb,
  rawInput: unknown,
  options: CoreOptions = {},
): Promise<ReviewProposalResult> {
  const input = reviewProposalInputSchema.parse(rawInput);
  const now = options.now ?? new Date();
  const decidedAt = formatBangkokIso(now);

  const proposal = await getProposal(db, input.proposal_id);
  if (proposal.status !== "pending") {
    throw new ConflictError(
      `Proposal "${proposal.id}" has status "${proposal.status}" and cannot be reviewed again`,
    );
  }

  if (input.action === "reject") {
    await db
      .update(ingestProposals)
      .set({
        status: "rejected",
        decided_at: decidedAt,
        decision_note: input.note ?? null,
      })
      .where(eq(ingestProposals.id, proposal.id));

    return {
      proposal_id: proposal.id,
      action: "reject",
      status: "rejected",
      decided_at: decidedAt,
      decision_note: input.note ?? null,
      applied_counts: null,
    };
  }

  const parsedPayload = IngestPayloadSchema.parse(
    JSON.parse(proposal.payload_json) as unknown,
  );

  // Cloudflare D1 forbids interactive BEGIN/COMMIT transactions; use atomic d1.batch() instead.
  if (db instanceof DrizzleD1Database) {
    const d1Db = db as DrizzleD1Database<typeof schema>;
    const existingCourses = new Map(
      (await d1Db.select().from(courses)).map((r) => [r.code, r]),
    );
    const existingSessions = new Map(
      (await d1Db.select().from(sessions)).map((r) => [r.id, r]),
    );
    const existingTasks = new Map(
      (await d1Db.select().from(tasks)).map((r) => [r.id, r]),
    );
    const existingResources = new Map(
      (await d1Db.select().from(resources)).map((r) => [r.id, r]),
    );

    const statements: BatchItem<"sqlite">[] = [];
    let protectedDone = 0;

    for (const c of parsedPayload.courses) {
      const existing = existingCourses.get(c.code);
      if (!existing) {
        statements.push(
          d1Db.insert(courses).values({
            code: c.code,
            name: c.name,
            term: c.term,
            instructor: c.instructor ?? null,
            instructor_email: c.instructor_email ?? null,
            room: c.room ?? null,
            schedule_summary: c.schedule_summary ?? null,
            lms_url: c.lms_url ?? null,
            drive_url: c.drive_url ?? null,
            mine_book_path: c.mine_book_path ?? null,
            updated_at: decidedAt,
          }),
        );
      } else {
        statements.push(
          d1Db
            .update(courses)
            .set({
              name: c.name,
              term: c.term,
              instructor:
                c.instructor !== undefined ? c.instructor : existing.instructor,
              instructor_email:
                c.instructor_email !== undefined
                  ? c.instructor_email
                  : existing.instructor_email,
              room: c.room !== undefined ? c.room : existing.room,
              schedule_summary:
                c.schedule_summary !== undefined
                  ? c.schedule_summary
                  : existing.schedule_summary,
              lms_url: c.lms_url !== undefined ? c.lms_url : existing.lms_url,
              drive_url:
                c.drive_url !== undefined ? c.drive_url : existing.drive_url,
              mine_book_path:
                c.mine_book_path !== undefined
                  ? c.mine_book_path
                  : existing.mine_book_path,
              updated_at: decidedAt,
            })
            .where(eq(courses.code, c.code)),
        );
      }
    }

    for (const s of parsedPayload.sessions) {
      const existing = existingSessions.get(s.id);
      if (!existing) {
        statements.push(
          d1Db.insert(sessions).values({
            id: s.id,
            course_code: s.course_code,
            session_no: s.session_no ?? null,
            date: s.date,
            start_time: s.start_time ?? null,
            end_time: s.end_time ?? null,
            title: s.title,
            readings: s.readings ?? null,
            status: s.status,
            override_note: s.override_note ?? null,
            updated_at: decidedAt,
          }),
        );
      } else {
        statements.push(
          d1Db
            .update(sessions)
            .set({
              course_code: s.course_code,
              session_no:
                s.session_no !== undefined ? s.session_no : existing.session_no,
              date: s.date,
              start_time:
                s.start_time !== undefined ? s.start_time : existing.start_time,
              end_time:
                s.end_time !== undefined ? s.end_time : existing.end_time,
              title: s.title,
              readings:
                s.readings !== undefined ? s.readings : existing.readings,
              status: s.status,
              override_note:
                s.override_note !== undefined
                  ? s.override_note
                  : existing.override_note,
              updated_at: decidedAt,
            })
            .where(eq(sessions.id, s.id)),
        );
      }
    }

    for (const t of parsedPayload.tasks) {
      const existing = existingTasks.get(t.id);
      if (!existing) {
        statements.push(
          d1Db.insert(tasks).values({
            id: t.id,
            course_code: t.course_code ?? null,
            project_id: t.project_id ?? null,
            title: t.title,
            type: t.type,
            due_at: t.due_at ?? null,
            weight_pct: t.weight_pct ?? null,
            status: t.status,
            priority: t.priority ?? "medium",
            notes: t.notes ?? null,
            updated_at: decidedAt,
          }),
        );
      } else {
        const effectiveStatus =
          existing.status === "done" && t.status !== "done"
            ? (protectedDone++, "done" as const)
            : t.status;
        statements.push(
          d1Db
            .update(tasks)
            .set({
              course_code:
                t.course_code !== undefined
                  ? t.course_code
                  : existing.course_code,
              project_id:
                t.project_id !== undefined ? t.project_id : existing.project_id,
              title: t.title,
              type: t.type,
              due_at: t.due_at !== undefined ? t.due_at : existing.due_at,
              weight_pct:
                t.weight_pct !== undefined
                  ? t.weight_pct
                  : existing.weight_pct,
              status: effectiveStatus,
              priority:
                t.priority !== undefined ? t.priority : existing.priority,
              notes: t.notes !== undefined ? t.notes : existing.notes,
              updated_at: decidedAt,
            })
            .where(eq(tasks.id, t.id)),
        );
      }
    }

    for (const r of parsedPayload.resources) {
      const existing = existingResources.get(r.id);
      if (!existing) {
        statements.push(
          d1Db.insert(resources).values({
            id: r.id,
            course_code: r.course_code ?? null,
            project_id: r.project_id ?? null,
            title: r.title,
            kind: r.kind,
            url: r.url,
            last_checked_at: r.last_checked_at ?? decidedAt,
          }),
        );
      } else {
        statements.push(
          d1Db
            .update(resources)
            .set({
              course_code:
                r.course_code !== undefined
                  ? r.course_code
                  : existing.course_code,
              project_id:
                r.project_id !== undefined ? r.project_id : existing.project_id,
              title: r.title,
              kind: r.kind,
              url: r.url,
              last_checked_at: r.last_checked_at ?? decidedAt,
            })
            .where(eq(resources.id, r.id)),
        );
      }
    }

    const markAppliedStmt = d1Db
      .update(ingestProposals)
      .set({
        status: "applied",
        decided_at: decidedAt,
        decision_note: input.note ?? null,
      })
      .where(
        and(
          eq(ingestProposals.id, proposal.id),
          eq(ingestProposals.status, "pending"),
        ),
      );
    statements.push(markAppliedStmt);

    const [firstStmt, ...restStmts] = statements;
    if (firstStmt) {
      await d1Db.batch([firstStmt, ...restStmts]);
    }

    return {
      proposal_id: proposal.id,
      action: "approve",
      status: "applied",
      decided_at: decidedAt,
      decision_note: input.note ?? null,
      applied_counts: {
        courses: parsedPayload.courses.length,
        sessions: parsedPayload.sessions.length,
        tasks: parsedPayload.tasks.length,
        resources: parsedPayload.resources.length,
        protected_done_status: protectedDone,
      },
    };
  }

  const appliedCounts = await db.transaction(async (tx) => {
    const [fresh] = await tx
      .select()
      .from(ingestProposals)
      .where(eq(ingestProposals.id, proposal.id))
      .limit(1);

    if (!fresh || fresh.status !== "pending") {
      throw new ConflictError(
        `Proposal "${proposal.id}" is no longer pending`,
      );
    }

    let protectedDone = 0;

    // 1. Courses
    for (const c of parsedPayload.courses) {
      const [existing] = await tx
        .select()
        .from(courses)
        .where(eq(courses.code, c.code))
        .limit(1);

      if (!existing) {
        await tx.insert(courses).values({
          code: c.code,
          name: c.name,
          term: c.term,
          instructor: c.instructor ?? null,
          instructor_email: c.instructor_email ?? null,
          room: c.room ?? null,
          schedule_summary: c.schedule_summary ?? null,
          lms_url: c.lms_url ?? null,
          drive_url: c.drive_url ?? null,
          mine_book_path: c.mine_book_path ?? null,
          updated_at: decidedAt,
        });
      } else {
        await tx
          .update(courses)
          .set({
            name: c.name,
            term: c.term,
            instructor:
              c.instructor !== undefined ? c.instructor : existing.instructor,
            instructor_email:
              c.instructor_email !== undefined
                ? c.instructor_email
                : existing.instructor_email,
            room: c.room !== undefined ? c.room : existing.room,
            schedule_summary:
              c.schedule_summary !== undefined
                ? c.schedule_summary
                : existing.schedule_summary,
            lms_url: c.lms_url !== undefined ? c.lms_url : existing.lms_url,
            drive_url:
              c.drive_url !== undefined ? c.drive_url : existing.drive_url,
            mine_book_path:
              c.mine_book_path !== undefined
                ? c.mine_book_path
                : existing.mine_book_path,
            updated_at: decidedAt,
          })
          .where(eq(courses.code, c.code));
      }
    }

    // 2. Sessions
    for (const s of parsedPayload.sessions) {
      const [existing] = await tx
        .select()
        .from(sessions)
        .where(eq(sessions.id, s.id))
        .limit(1);

      if (!existing) {
        await tx.insert(sessions).values({
          id: s.id,
          course_code: s.course_code,
          session_no: s.session_no ?? null,
          date: s.date,
          start_time: s.start_time ?? null,
          end_time: s.end_time ?? null,
          title: s.title,
          readings: s.readings ?? null,
          status: s.status,
          override_note: s.override_note ?? null,
          updated_at: decidedAt,
        });
      } else {
        await tx
          .update(sessions)
          .set({
            course_code: s.course_code,
            session_no:
              s.session_no !== undefined ? s.session_no : existing.session_no,
            date: s.date,
            start_time:
              s.start_time !== undefined ? s.start_time : existing.start_time,
            end_time: s.end_time !== undefined ? s.end_time : existing.end_time,
            title: s.title,
            readings: s.readings !== undefined ? s.readings : existing.readings,
            status: s.status,
            override_note:
              s.override_note !== undefined
                ? s.override_note
                : existing.override_note,
            updated_at: decidedAt,
          })
          .where(eq(sessions.id, s.id));
      }
    }

    // 3. Tasks (enforce protected_done_status inside transaction!)
    for (const t of parsedPayload.tasks) {
      const [existing] = await tx
        .select()
        .from(tasks)
        .where(eq(tasks.id, t.id))
        .limit(1);

      if (!existing) {
        await tx.insert(tasks).values({
          id: t.id,
          course_code: t.course_code ?? null,
          project_id: t.project_id ?? null,
          title: t.title,
          type: t.type,
          due_at: t.due_at ?? null,
          weight_pct: t.weight_pct ?? null,
          status: t.status,
          priority: t.priority ?? "medium",
          notes: t.notes ?? null,
          updated_at: decidedAt,
        });
      } else {
        const effectiveStatus =
          existing.status === "done" && t.status !== "done"
            ? (protectedDone++, "done" as const)
            : t.status;

        await tx
          .update(tasks)
          .set({
            course_code:
              t.course_code !== undefined
                ? t.course_code
                : existing.course_code,
            project_id:
              t.project_id !== undefined ? t.project_id : existing.project_id,
            title: t.title,
            type: t.type,
            due_at: t.due_at !== undefined ? t.due_at : existing.due_at,
            weight_pct:
              t.weight_pct !== undefined ? t.weight_pct : existing.weight_pct,
            status: effectiveStatus,
            priority:
              t.priority !== undefined ? t.priority : existing.priority,
            notes: t.notes !== undefined ? t.notes : existing.notes,
            updated_at: decidedAt,
          })
          .where(eq(tasks.id, t.id));
      }
    }

    // 4. Resources
    for (const r of parsedPayload.resources) {
      const [existing] = await tx
        .select()
        .from(resources)
        .where(eq(resources.id, r.id))
        .limit(1);

      if (!existing) {
        await tx.insert(resources).values({
          id: r.id,
          course_code: r.course_code ?? null,
          project_id: r.project_id ?? null,
          title: r.title,
          kind: r.kind,
          url: r.url,
          last_checked_at: r.last_checked_at ?? decidedAt,
        });
      } else {
        await tx
          .update(resources)
          .set({
            course_code:
              r.course_code !== undefined
                ? r.course_code
                : existing.course_code,
            project_id:
              r.project_id !== undefined ? r.project_id : existing.project_id,
            title: r.title,
            kind: r.kind,
            url: r.url,
            last_checked_at: r.last_checked_at ?? decidedAt,
          })
          .where(eq(resources.id, r.id));
      }
    }

    await tx
      .update(ingestProposals)
      .set({
        status: "applied",
        decided_at: decidedAt,
        decision_note: input.note ?? null,
      })
      .where(eq(ingestProposals.id, proposal.id));

    return {
      courses: parsedPayload.courses.length,
      sessions: parsedPayload.sessions.length,
      tasks: parsedPayload.tasks.length,
      resources: parsedPayload.resources.length,
      protected_done_status: protectedDone,
    };
  });

  return {
    proposal_id: proposal.id,
    action: "approve",
    status: "applied",
    decided_at: decidedAt,
    decision_note: input.note ?? null,
    applied_counts: appliedCounts,
  };
}
