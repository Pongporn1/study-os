import "dotenv/config";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { z, ZodError } from "zod";
import { initDefaultDb, type StudyOsDb } from "./db/client.js";
import { DEFAULT_SEED_FILE, seedFromFile } from "./db/seed.js";
import { getAgenda, type AgendaResult } from "./core/agenda.js";
import {
  listDeadlines,
  markTaskDone,
  type ListDeadlinesResult,
} from "./core/tasks.js";
import {
  ConflictError,
  NotFoundError,
  proposalStatusSchema,
} from "./core/validators.js";
import {
  syncGoogleCalendar,
  type SyncCalendarResult,
} from "./sync/google-calendar.js";
import {
  checkDriveUpdates,
  type CheckDriveUpdatesResult,
} from "./sync/google-drive.js";
import {
  runNotifications,
  type RunNotificationsResult,
} from "./notify/runner.js";
import { extractIngestFromFile } from "./ingest/extractor.js";
import {
  getProposal,
  listProposals,
  proposeIngest,
  reviewProposal,
} from "./ingest/apply.js";
import {
  formatDiffPreview,
  type IngestDiffReport,
} from "./ingest/diff.js";

const cliDaysSchema = z
  .string()
  .regex(/^\d+$/, "days must be a non-negative integer")
  .transform((s) => Number(s))
  .pipe(z.number().int().min(0).max(3650));

const cliCommandSchema = z.enum([
  "agenda",
  "due",
  "done",
  "seed",
  "sync-calendar",
  "notify",
  "ingest",
  "proposals",
  "drive",
  "help",
]);

const proposalsSubcommandSchema = z.enum(["list", "show", "approve", "reject"]);
const driveSubcommandSchema = z.enum(["check"]);

export interface CliRuntime {
  db: StudyOsDb;
  now?: Date;
  stdout?: (line: string) => void;
  stderr?: (line: string) => void;
}

function formatAgendaHuman(agenda: AgendaResult): string {
  const lines: string[] = [];
  const rangeLabel =
    agenda.range.from === agenda.range.to
      ? agenda.range.from
      : `${agenda.range.from} -> ${agenda.range.to}`;
  const classBanner = agenda.has_class ? "HAS CLASS" : "NO REGULAR CLASS";

  lines.push(`=== StudyOS Agenda (${rangeLabel}) [${agenda.timezone}] ===`);
  lines.push(
    `Status: ${classBanner} | Classes: ${agenda.summary.class_count} | Non-class notices: ${agenda.summary.non_class_count} | Tasks due: ${agenda.summary.tasks_due_count}`,
  );

  if (agenda.classes.length > 0) {
    lines.push("");
    lines.push("Classes:");
    for (const c of agenda.classes) {
      const time =
        c.start_time && c.end_time
          ? `${c.start_time}-${c.end_time}`
          : c.start_time ?? "TBA";
      const room = c.room ? ` | Room ${c.room}` : "";
      const readings = c.readings ? ` | Readings: ${c.readings}` : "";
      lines.push(
        `  - [${c.status.toUpperCase()}] ${c.date} ${time} | ${c.course_code} ${c.course_name ?? ""}${room}`,
      );
      lines.push(`    ${c.title}${readings}`);
      if (c.override_note) {
        lines.push(`    Note: ${c.override_note}`);
      }
    }
  }

  if (agenda.non_class_sessions.length > 0) {
    lines.push("");
    lines.push("Non-class / Self-study notices (NOT regular classes):");
    for (const n of agenda.non_class_sessions) {
      const time =
        n.start_time && n.end_time ? ` ${n.start_time}-${n.end_time}` : "";
      const note = n.override_note ? ` — ${n.override_note}` : "";
      lines.push(
        `  - [${n.status.toUpperCase()}] ${n.date}${time} | ${n.course_code} ${n.course_name ?? ""} | ${n.title}${note}`,
      );
    }
  }

  if (agenda.classes.length === 0 && agenda.non_class_sessions.length === 0) {
    lines.push("");
    lines.push("Sessions: None scheduled.");
  }

  lines.push("");
  if (agenda.tasks_due.length === 0) {
    lines.push("Tasks due: None.");
  } else {
    lines.push("Tasks due:");
    for (const t of agenda.tasks_due) {
      const tag = t.is_overdue
        ? "OVERDUE"
        : t.days_remaining === 0
          ? "TODAY"
          : `in ${t.days_remaining}d`;
      const weight = t.weight_pct !== null ? ` (${t.weight_pct}%)` : "";
      const course = t.course_code ? `[${t.course_code}] ` : "";
      lines.push(
        `  - ${t.id} | ${course}${t.title}${weight} | due ${t.due_at} (${tag}) | status=${t.status} priority=${t.priority}`,
      );
    }
  }

  return lines.join("\n");
}

function formatDeadlinesHuman(result: ListDeadlinesResult): string {
  const lines: string[] = [];
  const filterInfo = result.course_code ? ` | course=${result.course_code}` : "";
  lines.push(
    `=== StudyOS Deadlines (next ${result.days_ahead}d${filterInfo}) [as of ${result.as_of}] ===`,
  );
  lines.push(
    `Total: ${result.count} | Overdue: ${result.overdue_count} | Include done: ${result.include_done}`,
  );

  if (result.tasks.length === 0) {
    lines.push("No deadlines in this window.");
    return lines.join("\n");
  }

  lines.push("");
  for (const t of result.tasks) {
    const countdown = t.is_overdue
      ? t.days_remaining < 0
        ? `OVERDUE ${Math.abs(t.days_remaining)}d`
        : "OVERDUE today"
      : t.days_remaining === 0
        ? "DUE TODAY"
        : `in ${t.days_remaining}d`;
    const course = t.course_code ? `[${t.course_code}] ` : "";
    const weight = t.weight_pct !== null ? ` (${t.weight_pct}%)` : "";
    lines.push(
      `  - ${t.id} | ${countdown.padEnd(11)} | ${t.due_at} | ${course}${t.title}${weight} | ${t.status}/${t.priority}`,
    );
  }
  return lines.join("\n");
}

function formatSyncCalendarHuman(res: SyncCalendarResult): string {
  const modeLabel = res.dry_run ? "DRY RUN (no changes applied)" : "APPLIED";
  const lines: string[] = [
    `=== StudyOS Google Calendar Sync [${modeLabel}] ===`,
    `Calendar: ${res.calendar_id} | Self-study as event: ${res.sync_self_study_as_event} | As of: ${res.as_of}`,
    `Summary: created=${res.created} updated=${res.updated} deleted=${res.deleted} skipped=${res.skipped}`,
  ];

  const nonSkipped = res.actions.filter((a) => a.action !== "skip");
  if (nonSkipped.length === 0) {
    lines.push("No pending calendar changes (100% up to date).");
  } else {
    lines.push("");
    lines.push("Actions:");
    for (const a of nonSkipped) {
      lines.push(
        `  - [${a.action.toUpperCase()}] (${a.entity_type}:${a.entity_id}) ${a.summary} — ${a.reason}`,
      );
    }
  }
  return lines.join("\n");
}

function formatNotificationsHuman(res: RunNotificationsResult): string {
  const modeLabel = res.dry_run ? "DRY RUN (preview only)" : "SENT";
  const channels =
    res.configured_channels.length > 0
      ? res.configured_channels.join(", ")
      : "none";
  const lines: string[] = [
    `=== StudyOS Notify:${res.mode} [${modeLabel}] ===`,
    `Date: ${res.date} | As of: ${res.as_of} | Channels: ${channels}`,
    `Stats: messages=${res.messages.length} sent=${res.sent_count} would_send=${res.would_send_count} skipped_duplicate=${res.skipped_duplicate_count}`,
  ];

  for (const w of res.warnings) {
    lines.push(`Warning: ${w}`);
  }

  if (res.messages.length === 0) {
    lines.push("");
    lines.push("No notifications to send for this window.");
  } else {
    for (const m of res.messages) {
      lines.push("");
      lines.push(`--- [${m.dedupe_key}] ---`);
      lines.push(m.text);
    }
  }

  if (res.deliveries.length > 0) {
    lines.push("");
    lines.push("Deliveries:");
    for (const d of res.deliveries) {
      lines.push(`  - [${d.status.toUpperCase()}] ${d.channel} :: ${d.dedupe_key}`);
    }
  }

  return lines.join("\n");
}

function formatDriveCheckHuman(res: CheckDriveUpdatesResult): string {
  const modeLabel = res.dry_run ? "DRY RUN (no DB/notify writes)" : "APPLIED";
  const lines: string[] = [
    `=== StudyOS Google Drive Watcher [${modeLabel}] ===`,
    `As of: ${res.as_of} | Folders checked: ${res.checked_folders} | New files: ${res.total_new_files} | Resources upserted: ${res.resources_upserted} | Notifications sent: ${res.notifications_sent}`,
  ];

  for (const w of res.warnings) {
    lines.push(`Warning: ${w}`);
  }

  for (const f of res.folders) {
    lines.push("");
    lines.push(
      `Folder [${f.course_code}] ${f.label} (${f.watch_id}) — new: ${f.new_files.length} (known: ${f.known_count_before} -> ${f.known_count_after})`,
    );
    if (f.new_files.length === 0) {
      lines.push("  (no new files)");
    } else {
      for (const file of f.new_files) {
        lines.push(
          `  - ${file.name} (${file.id}) | modified=${file.modifiedTime} | ${file.webViewLink}`,
        );
      }
    }
  }

  return lines.join("\n");
}

function usageText(): string {
  return [
    "StudyOS CLI (Asia/Bangkok +07:00)",
    "",
    "Usage:",
    "  agenda [YYYY-MM-DD] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--json]",
    "  due [days=30] [--course CODE] [--all] [--json]",
    "  done <taskId> [--json]",
    "  seed [seedFile] [--json]",
    "  sync-calendar [--apply] [--json]",
    "  notify <morning|deadlines> [--date YYYY-MM-DD] [--apply] [--json]",
    "  ingest <file_path> [--course CODE] [--json]",
    "  proposals list [--status pending|approved|rejected|applied] [--json]",
    "  proposals show <id> [--json]",
    "  proposals approve <id> [--note TEXT] [--json]",
    "  proposals reject <id> [--note TEXT] [--json]",
    "  drive check [--course CODE] [--apply] [--json]",
    "  help",
  ].join("\n");
}

interface ParsedArgs {
  positionals: string[];
  flags: Map<string, string | boolean>;
}

function parseFlags(args: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags = new Map<string, string | boolean>();

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === undefined) {
      continue;
    }
    if (
      token === "--json" ||
      token === "--all" ||
      token === "--include-done" ||
      token === "--apply"
    ) {
      flags.set(token, true);
    } else if (
      token === "--from" ||
      token === "--to" ||
      token === "--course" ||
      token === "--date" ||
      token === "--status" ||
      token === "--note"
    ) {
      const next = args[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error(`Flag ${token} requires a value`);
      }
      flags.set(token, next);
      i++;
    } else if (token.startsWith("--")) {
      throw new Error(`Unknown flag: ${token}`);
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

export async function runCli(
  argv: string[],
  runtime: CliRuntime,
): Promise<number> {
  const out = runtime.stdout ?? ((msg: string) => console.log(msg));
  const err = runtime.stderr ?? ((msg: string) => console.error(msg));

  const rawCommand = argv[0];
  if (!rawCommand || rawCommand === "-h" || rawCommand === "--help") {
    out(usageText());
    return 0;
  }

  try {
    const command = cliCommandSchema.parse(rawCommand);
    const { positionals, flags } = parseFlags(argv.slice(1));
    const asJson = flags.get("--json") === true;
    const nowOption = runtime.now ? { now: runtime.now } : {};

    switch (command) {
      case "help": {
        out(usageText());
        return 0;
      }

      case "agenda": {
        const fromFlag = flags.get("--from");
        const toFlag = flags.get("--to");
        const datePos = positionals[0];
        if (positionals.length > 1) {
          throw new Error("agenda accepts at most one positional date argument");
        }
        const input: Record<string, unknown> = {};
        if (datePos !== undefined) {
          input.date = datePos;
        }
        if (typeof fromFlag === "string") {
          input.from = fromFlag;
        }
        if (typeof toFlag === "string") {
          input.to = toFlag;
        }
        const result = await getAgenda(runtime.db, input, nowOption);
        out(asJson ? JSON.stringify(result, null, 2) : formatAgendaHuman(result));
        return 0;
      }

      case "due": {
        if (positionals.length > 1) {
          throw new Error("due accepts at most one positional days argument");
        }
        const rawDays = positionals[0];
        const daysAhead =
          rawDays !== undefined ? cliDaysSchema.parse(rawDays) : 30;
        const courseFlag = flags.get("--course");
        const includeDone =
          flags.get("--all") === true || flags.get("--include-done") === true;

        const input: Record<string, unknown> = {
          days_ahead: daysAhead,
          include_done: includeDone,
        };
        if (typeof courseFlag === "string") {
          input.course_code = courseFlag;
        }

        const result = await listDeadlines(runtime.db, input, nowOption);
        out(
          asJson ? JSON.stringify(result, null, 2) : formatDeadlinesHuman(result),
        );
        return 0;
      }

      case "done": {
        const taskId = positionals[0];
        if (!taskId || positionals.length > 1) {
          throw new Error("Usage: done <taskId>");
        }
        const updated = await markTaskDone(
          runtime.db,
          { task_id: taskId },
          nowOption,
        );
        if (asJson) {
          out(JSON.stringify({ status: "done", task: updated }, null, 2));
        } else {
          out(
            `Marked task "${updated.id}" (${updated.title}) as DONE at ${updated.updated_at}.`,
          );
        }
        return 0;
      }

      case "seed": {
        if (positionals.length > 1) {
          throw new Error("Usage: seed [seedFile]");
        }
        const targetFile = positionals[0] ?? DEFAULT_SEED_FILE;
        const summary = await seedFromFile(runtime.db, targetFile, runtime.now);
        out(JSON.stringify(summary, null, 2));
        return 0;
      }

      case "sync-calendar": {
        if (positionals.length > 0) {
          throw new Error("Usage: sync-calendar [--apply] [--json]");
        }
        const dryRun = flags.get("--apply") !== true;
        const result = await syncGoogleCalendar(runtime.db, {
          dryRun,
          now: runtime.now,
        });
        out(
          asJson
            ? JSON.stringify(result, null, 2)
            : formatSyncCalendarHuman(result),
        );
        return 0;
      }

      case "notify": {
        const modeArg = positionals[0];
        if (!modeArg || positionals.length > 1) {
          throw new Error(
            "Usage: notify <morning|deadlines> [--date YYYY-MM-DD] [--apply] [--json]",
          );
        }
        const dryRun = flags.get("--apply") !== true;
        const dateFlag = flags.get("--date");
        const input: Record<string, unknown> = {
          mode: modeArg,
          dry_run: dryRun,
        };
        if (typeof dateFlag === "string") {
          input.date = dateFlag;
        }
        const result = await runNotifications(runtime.db, input, {
          now: runtime.now,
        });
        out(
          asJson
            ? JSON.stringify(result, null, 2)
            : formatNotificationsHuman(result),
        );
        return 0;
      }

      case "ingest": {
        const filePath = positionals[0];
        if (!filePath || positionals.length > 1) {
          throw new Error("Usage: ingest <file_path> [--course CODE] [--json]");
        }
        const courseFlag = flags.get("--course");
        const courseCode =
          typeof courseFlag === "string" ? courseFlag : undefined;

        const extracted = await extractIngestFromFile(filePath, { courseCode });
        const proposed = await proposeIngest(
          runtime.db,
          {
            source_kind: extracted.source_kind,
            source_ref: extracted.source_ref,
            course_code: courseCode ?? null,
            payload: extracted.payload,
          },
          nowOption,
        );

        if (asJson) {
          out(JSON.stringify(proposed, null, 2));
        } else {
          out(
            [
              `=== StudyOS Ingest Staged [PENDING APPROVAL] ===`,
              proposed.preview_text,
              "",
              `Next: review with \`npm run cli -- proposals approve ${proposed.proposal_id}\` or \`proposals reject ${proposed.proposal_id}\``,
            ].join("\n"),
          );
        }
        return 0;
      }

      case "proposals": {
        const rawSub = positionals[0];
        if (!rawSub) {
          throw new Error(
            "Usage: proposals <list|show|approve|reject> [id] [--status STATUS] [--note TEXT] [--json]",
          );
        }
        const sub = proposalsSubcommandSchema.parse(rawSub);

        if (sub === "list") {
          const statusFlag = flags.get("--status");
          const status =
            typeof statusFlag === "string"
              ? proposalStatusSchema.parse(statusFlag)
              : undefined;
          const rows = await listProposals(runtime.db, status);
          if (asJson) {
            out(JSON.stringify({ count: rows.length, proposals: rows }, null, 2));
          } else if (rows.length === 0) {
            out("No ingest proposals found.");
          } else {
            const lines = [`=== StudyOS Ingest Proposals (${rows.length}) ===`];
            for (const p of rows) {
              const course = p.course_code ? `[${p.course_code}] ` : "";
              lines.push(
                `  - ${p.id} | ${p.status.toUpperCase().padEnd(8)} | ${course}${p.source_kind}:${p.source_ref} | created=${p.created_at}`,
              );
            }
            out(lines.join("\n"));
          }
          return 0;
        }

        const proposalId = positionals[1];
        if (!proposalId || positionals.length > 2) {
          throw new Error(`Usage: proposals ${sub} <proposalId>`);
        }

        if (sub === "show") {
          const row = await getProposal(runtime.db, proposalId);
          const diff = JSON.parse(row.diff_summary_json) as IngestDiffReport;
          if (asJson) {
            out(
              JSON.stringify(
                {
                  ...row,
                  payload: JSON.parse(row.payload_json) as unknown,
                  diff_summary: diff,
                },
                null,
                2,
              ),
            );
          } else {
            out(
              [
                `=== Proposal ${row.id} [${row.status.toUpperCase()}] ===`,
                `Source: ${row.source_kind} — ${row.source_ref} | Course: ${row.course_code ?? "-"}`,
                `Created: ${row.created_at} | Decided: ${row.decided_at ?? "-"} | Note: ${row.decision_note ?? "-"}`,
                "",
                formatDiffPreview(row.id, row.source_ref, diff),
              ].join("\n"),
            );
          }
          return 0;
        }

        const noteFlag = flags.get("--note");
        const reviewResult = await reviewProposal(
          runtime.db,
          {
            proposal_id: proposalId,
            action: sub,
            ...(typeof noteFlag === "string" ? { note: noteFlag } : {}),
          },
          nowOption,
        );

        if (asJson) {
          out(JSON.stringify(reviewResult, null, 2));
        } else if (reviewResult.status === "applied") {
          const c = reviewResult.applied_counts;
          out(
            `Approved & applied proposal "${reviewResult.proposal_id}" at ${reviewResult.decided_at} (courses=${c?.courses ?? 0}, sessions=${c?.sessions ?? 0}, tasks=${c?.tasks ?? 0}, resources=${c?.resources ?? 0}, protected_done=${c?.protected_done_status ?? 0}).`,
          );
        } else {
          out(
            `Rejected proposal "${reviewResult.proposal_id}" at ${reviewResult.decided_at}. Main tables were not modified.`,
          );
        }
        return 0;
      }

      case "drive": {
        const rawSub = positionals[0];
        if (!rawSub || positionals.length > 1) {
          throw new Error(
            "Usage: drive check [--course CODE] [--apply] [--json]",
          );
        }
        driveSubcommandSchema.parse(rawSub);
        const dryRun = flags.get("--apply") !== true;
        const courseFlag = flags.get("--course");
        const input: Record<string, unknown> = { dry_run: dryRun };
        if (typeof courseFlag === "string") {
          input.course_code = courseFlag;
        }
        const result = await checkDriveUpdates(runtime.db, input, {
          now: runtime.now,
        });
        out(
          asJson
            ? JSON.stringify(result, null, 2)
            : formatDriveCheckHuman(result),
        );
        return 0;
      }
    }
  } catch (error) {
    if (error instanceof ZodError) {
      const details = error.issues
        .map((i) => `${i.path.join(".") || "input"}: ${i.message}`)
        .join("; ");
      err(`Validation error: ${details}`);
      return 1;
    }
    if (error instanceof NotFoundError) {
      err(`Not found: ${error.message}`);
      return 1;
    }
    if (error instanceof ConflictError) {
      err(`Conflict: ${error.message}`);
      return 1;
    }
    err(`Error: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  const handle = await initDefaultDb();
  try {
    const code = await runCli(process.argv.slice(2), { db: handle.db });
    process.exitCode = code;
  } finally {
    handle.client.close();
  }
}
