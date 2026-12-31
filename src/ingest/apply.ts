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
import {
  resolveOwnerId,
  scopeEntityId,
  toExternalCourseCode,
  toInternalCourseCode,
  toInternalCourseCodeNullable,
} from "../core/tenant.js";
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

function externalizeProposal(
  row: IngestProposalRow,
  ownerId: string,
): IngestProposalRow {
  return {
    ...row,
    course_code: toExternalCourseCode(row.course_code, ownerId),
  };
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
  const ownerId = resolveOwnerId(options.ownerId);
  const createdAt = formatBangkokIso(now);

  const diff = await computeIngestDiff(db, input.payload, ownerId);
  const proposalId = scopeEntityId(generateProposalId(now), ownerId);
  const previewText = formatDiffPreview(proposalId, input.source_ref, diff);
  const internalCourseCode = toInternalCourseCodeNullable(
    input.course_code ?? null,
    ownerId,
  );

  await db.insert(ingestProposals).values({
    id: proposalId,
    owner_id: ownerId,
    source_kind: input.source_kind,
    source_ref: input.source_ref,
    course_code: internalCourseCode,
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
    { now, ownerId },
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
  options: CoreOptions = {},
): Promise<IngestProposalRow[]> {
  const ownerId = resolveOwnerId(options.ownerId);
  if (status !== undefined) {
    const validStatus = proposalStatusSchema.parse(status);
    const rows = await db
      .select()
      .from(ingestProposals)
      .where(
        and(
          eq(ingestProposals.owner_id, ownerId),
          eq(ingestProposals.status, validStatus),
        ),
      )
      .orderBy(desc(ingestProposals.created_at), desc(ingestProposals.id));
    return rows.map((r) => externalizeProposal(r, ownerId));
  }
  const rows = await db
    .select()
    .from(ingestProposals)
    .where(eq(ingestProposals.owner_id, ownerId))
    .orderBy(desc(ingestProposals.created_at), desc(ingestProposals.id));
  return rows.map((r) => externalizeProposal(r, ownerId));
}

export async function getProposal(
  db: StudyOsDb,
  proposalId: string,
  options: CoreOptions = {},
): Promise<IngestProposalRow> {
  const ownerId = resolveOwnerId(options.ownerId);
  const [row] = await db
    .select()
    .from(ingestProposals)
    .where(
      and(
        eq(ingestProposals.owner_id, ownerId),
        eq(ingestProposals.id, proposalId),
      ),
    )
    .limit(1);
  if (!row) {
    throw new NotFoundError(`Proposal "${proposalId}" not found`);
  }
  return externalizeProposal(row, ownerId);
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
  const ownerId = resolveOwnerId(options.ownerId);
  const decidedAt = formatBangkokIso(now);

  const proposal = await getProposal(db, input.proposal_id, { ownerId });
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
      .where(
        and(
          eq(ingestProposals.owner_id, ownerId),
          eq(ingestProposals.id, proposal.id),
        ),
      );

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
      (
        await d1Db
          .select()
          .from(courses)
          .where(eq(courses.owner_id, ownerId))
      ).map((r) => [r.code, r]),
    );
    const existingSessions = new Map(
      (
        await d1Db
          .select()
          .from(sessions)
          .where(eq(sessions.owner_id, ownerId))
      ).map((r) => [r.id, r]),
    );
    const existingTasks = new Map(
      (
        await d1Db.select().from(tasks).where(eq(tasks.owner_id, ownerId))
      ).map((r) => [r.id, r]),
    );
    const existingResources = new Map(
      (
        await d1Db
          .select()
          .from(resources)
          .where(eq(resources.owner_id, ownerId))
      ).map((r) => [r.id, r]),
    );

    const statements: BatchItem<"sqlite">[] = [];
    let protectedDone = 0;

    for (const c of parsedPayload.courses) {
      const internalCode = toInternalCourseCode(c.code, ownerId);
      const existing = existingCourses.get(internalCode);
      if (!existing) {
        statements.push(
          d1Db.insert(courses).values({
            code: internalCode,
            owner_id: ownerId,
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
            .where(
              and(
                eq(courses.owner_id, ownerId),
                eq(courses.code, internalCode),
              ),
            ),
        );
      }
    }

    for (const s of parsedPayload.sessions) {
      const sid = scopeEntityId(s.id, ownerId);
      const internalCourseCode = toInternalCourseCode(s.course_code, ownerId);
      const existing = existingSessions.get(sid);
      if (!existing) {
        statements.push(
          d1Db.insert(sessions).values({
            id: sid,
            owner_id: ownerId,
            course_code: internalCourseCode,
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
              course_code: internalCourseCode,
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
            .where(
              and(eq(sessions.owner_id, ownerId), eq(sessions.id, sid)),
            ),
        );
      }
    }

    for (const t of parsedPayload.tasks) {
      const tid = scopeEntityId(t.id, ownerId);
      const internalCourseCode =
        t.course_code !== undefined
          ? toInternalCourseCodeNullable(t.course_code, ownerId)
          : undefined;
      const scopedProjectId =
        t.project_id !== undefined
          ? t.project_id
            ? scopeEntityId(t.project_id, ownerId)
            : null
          : undefined;
      const existing = existingTasks.get(tid);
      if (!existing) {
        statements.push(
          d1Db.insert(tasks).values({
            id: tid,
            owner_id: ownerId,
            course_code: internalCourseCode ?? null,
            project_id: scopedProjectId ?? null,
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
                internalCourseCode !== undefined
                  ? internalCourseCode
                  : existing.course_code,
              project_id:
                scopedProjectId !== undefined
                  ? scopedProjectId
                  : existing.project_id,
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
            .where(and(eq(tasks.owner_id, ownerId), eq(tasks.id, tid))),
        );
      }
    }

    for (const r of parsedPayload.resources) {
      const rid = scopeEntityId(r.id, ownerId);
      const internalCourseCode =
        r.course_code !== undefined
          ? toInternalCourseCodeNullable(r.course_code, ownerId)
          : undefined;
      const scopedProjectId =
        r.project_id !== undefined
          ? r.project_id
            ? scopeEntityId(r.project_id, ownerId)
            : null
          : undefined;
      const existing = existingResources.get(rid);
      if (!existing) {
        statements.push(
          d1Db.insert(resources).values({
            id: rid,
            owner_id: ownerId,
            course_code: internalCourseCode ?? null,
            project_id: scopedProjectId ?? null,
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
                internalCourseCode !== undefined
                  ? internalCourseCode
                  : existing.course_code,
              project_id:
                scopedProjectId !== undefined
                  ? scopedProjectId
                  : existing.project_id,
              title: r.title,
              kind: r.kind,
              url: r.url,
              last_checked_at: r.last_checked_at ?? decidedAt,
            })
            .where(
              and(eq(resources.owner_id, ownerId), eq(resources.id, rid)),
            ),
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
          eq(ingestProposals.owner_id, ownerId),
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
      .where(
        and(
          eq(ingestProposals.owner_id, ownerId),
          eq(ingestProposals.id, proposal.id),
        ),
      )
      .limit(1);

    if (!fresh || fresh.status !== "pending") {
      throw new ConflictError(
        `Proposal "${proposal.id}" is no longer pending`,
      );
    }

    let protectedDone = 0;

    // 1. Courses
    for (const c of parsedPayload.courses) {
      const internalCode = toInternalCourseCode(c.code, ownerId);
      const [existing] = await tx
        .select()
        .from(courses)
        .where(
          and(eq(courses.owner_id, ownerId), eq(courses.code, internalCode)),
        )
        .limit(1);

      if (!existing) {
        await tx.insert(courses).values({
          code: internalCode,
          owner_id: ownerId,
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
          .where(
            and(eq(courses.owner_id, ownerId), eq(courses.code, internalCode)),
          );
      }
    }

    // 2. Sessions
    for (const s of parsedPayload.sessions) {
      const sid = scopeEntityId(s.id, ownerId);
      const internalCourseCode = toInternalCourseCode(s.course_code, ownerId);
      const [existing] = await tx
        .select()
        .from(sessions)
        .where(and(eq(sessions.owner_id, ownerId), eq(sessions.id, sid)))
        .limit(1);

      if (!existing) {
        await tx.insert(sessions).values({
          id: sid,
          owner_id: ownerId,
          course_code: internalCourseCode,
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
            course_code: internalCourseCode,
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
          .where(and(eq(sessions.owner_id, ownerId), eq(sessions.id, sid)));
      }
    }

    // 3. Tasks (enforce protected_done_status inside transaction!)
    for (const t of parsedPayload.tasks) {
      const tid = scopeEntityId(t.id, ownerId);
      const internalCourseCode =
        t.course_code !== undefined
          ? toInternalCourseCodeNullable(t.course_code, ownerId)
          : undefined;
      const scopedProjectId =
        t.project_id !== undefined
          ? t.project_id
            ? scopeEntityId(t.project_id, ownerId)
            : null
          : undefined;
      const [existing] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.owner_id, ownerId), eq(tasks.id, tid)))
        .limit(1);

      if (!existing) {
        await tx.insert(tasks).values({
          id: tid,
          owner_id: ownerId,
          course_code: internalCourseCode ?? null,
          project_id: scopedProjectId ?? null,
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
              internalCourseCode !== undefined
                ? internalCourseCode
                : existing.course_code,
            project_id:
              scopedProjectId !== undefined
                ? scopedProjectId
                : existing.project_id,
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
          .where(and(eq(tasks.owner_id, ownerId), eq(tasks.id, tid)));
      }
    }

    // 4. Resources
    for (const r of parsedPayload.resources) {
      const rid = scopeEntityId(r.id, ownerId);
      const internalCourseCode =
        r.course_code !== undefined
          ? toInternalCourseCodeNullable(r.course_code, ownerId)
          : undefined;
      const scopedProjectId =
        r.project_id !== undefined
          ? r.project_id
            ? scopeEntityId(r.project_id, ownerId)
            : null
          : undefined;
      const [existing] = await tx
        .select()
        .from(resources)
        .where(and(eq(resources.owner_id, ownerId), eq(resources.id, rid)))
        .limit(1);

      if (!existing) {
        await tx.insert(resources).values({
          id: rid,
          owner_id: ownerId,
          course_code: internalCourseCode ?? null,
          project_id: scopedProjectId ?? null,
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
              internalCourseCode !== undefined
                ? internalCourseCode
                : existing.course_code,
            project_id:
              scopedProjectId !== undefined
                ? scopedProjectId
                : existing.project_id,
            title: r.title,
            kind: r.kind,
            url: r.url,
            last_checked_at: r.last_checked_at ?? decidedAt,
          })
          .where(and(eq(resources.owner_id, ownerId), eq(resources.id, rid)));
      }
    }

    await tx
      .update(ingestProposals)
      .set({
        status: "applied",
        decided_at: decidedAt,
        decision_note: input.note ?? null,
      })
      .where(
        and(
          eq(ingestProposals.owner_id, ownerId),
          eq(ingestProposals.id, proposal.id),
        ),
      );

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
