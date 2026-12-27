import { readFileSync } from "node:fs";
import { basename, extname, resolve } from "node:path";
import { z } from "zod";
import type { IngestSourceKind } from "../db/schema.js";
import { IngestPayloadSchema, type IngestPayload } from "./schema.js";

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_API_BASE =
  "https://generativelanguage.googleapis.com/v1beta/models";

const geminiEnvSchema = z.object({
  GEMINI_API_KEY: z
    .string()
    .trim()
    .min(
      1,
      "GEMINI_API_KEY is required for direct PDF/image/text extraction via CLI (or pass a pre-structured .json file / use MCP propose_ingest from your AI Agent).",
    ),
  GEMINI_MODEL: z.string().trim().min(1).default(DEFAULT_GEMINI_MODEL),
});

const geminiResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({
          parts: z.array(
            z.object({
              text: z.string().optional(),
            }),
          ),
        }),
      }),
    )
    .min(1),
});

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".md": "text/markdown",
  ".txt": "text/plain",
  ".json": "application/json",
};

export function inferSourceKindFromPath(filePath: string): IngestSourceKind {
  const ext = extname(filePath).toLowerCase();
  if (ext === ".pdf") {
    return "syllabus_pdf";
  }
  if (ext === ".png" || ext === ".jpg" || ext === ".jpeg" || ext === ".webp") {
    return "syllabus_image";
  }
  return "text";
}

function buildExtractionSystemPrompt(courseCodeHint?: string): string {
  const hint = courseCodeHint
    ? `Target course_code hint: "${courseCodeHint}".`
    : "Infer course_code from the syllabus if present.";

  return [
    "Extract academic syllabus/schedule data into STRICT JSON matching this schema:",
    "{",
    '  "courses": [{ "code": "string", "name": "string", "term": "string", "instructor?": "string|null", "instructor_email?": "string|null", "room?": "string|null", "schedule_summary?": "string|null", "lms_url?": "string|null", "drive_url?": "string|null", "mine_book_path?": "string|null" }],',
    '  "sessions": [{ "id": "<course_code>-<YYYY-MM-DD>", "course_code": "string", "session_no?": "int|null", "date": "YYYY-MM-DD", "start_time?": "HH:MM|null", "end_time?": "HH:MM|null", "title": "string", "readings?": "string|null", "status": "class|no_class|self_study|exam|makeup", "override_note?": "string|null" }],',
    '  "tasks": [{ "id": "<course_code>-<slug>", "course_code?": "string|null", "project_id?": "string|null", "title": "string", "type": "assignment|homework|quiz|exam|project|reading", "due_at?": "YYYY-MM-DDTHH:MM:SS+07:00|null", "weight_pct?": "number|null", "status": "todo", "priority?": "low|medium|high|critical", "notes?": "string|null" }],',
    '  "resources": [{ "id": "string", "course_code?": "string|null", "project_id?": "string|null", "title": "string", "kind": "syllabus|handout|drive_folder|repo|mine_note", "url": "string" }]',
    "}",
    "Rules:",
    "- All dates MUST use YYYY-MM-DD and all due_at datetimes MUST include Asia/Bangkok offset +07:00.",
    "- Omit empty arrays or return []. Include only factual entries from the document.",
    hint,
  ].join("\n");
}

export interface ExtractFileOptions {
  courseCode?: string;
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
}

export interface ExtractedIngestResult {
  source_kind: IngestSourceKind;
  source_ref: string;
  payload: IngestPayload;
}

/**
 * Provider-agnostic file extractor:
 * - `.json`: parsed and validated directly with Zod (zero external API required).
 * - `.pdf` / `.png` / `.jpg` / `.jpeg` / `.webp` / `.md` / `.txt`:
 *   calls Gemini REST API (`responseMimeType: "application/json"`) via native fetch,
 *   then validates strictly through `IngestPayloadSchema`.
 */
export async function extractIngestFromFile(
  filePath: string,
  options: ExtractFileOptions = {},
): Promise<ExtractedIngestResult> {
  const absolutePath = resolve(filePath);
  const ext = extname(absolutePath).toLowerCase();
  const mimeType = MIME_BY_EXT[ext];

  if (!mimeType) {
    throw new Error(
      `Unsupported ingest file extension "${ext}". Supported: ${Object.keys(MIME_BY_EXT).join(", ")}`,
    );
  }

  const sourceKind = inferSourceKindFromPath(absolutePath);
  const sourceRef = basename(absolutePath);

  if (ext === ".json") {
    const rawText = readFileSync(absolutePath, "utf8");
    const parsedJson: unknown = JSON.parse(rawText);
    const payload = IngestPayloadSchema.parse(parsedJson);
    return { source_kind: sourceKind, source_ref: sourceRef, payload };
  }

  const env = options.env ?? process.env;
  const geminiConfig = geminiEnvSchema.parse({
    GEMINI_API_KEY: env.GEMINI_API_KEY,
    GEMINI_MODEL: env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
  });

  const fetchFn = options.fetchFn ?? fetch;
  const promptText = buildExtractionSystemPrompt(options.courseCode);

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [{ text: promptText }];

  if (ext === ".md" || ext === ".txt") {
    const docText = readFileSync(absolutePath, "utf8");
    parts.push({ text: `Source document (${sourceRef}):\n\n${docText}` });
  } else {
    const bytes = readFileSync(absolutePath);
    parts.push({
      inlineData: {
        mimeType,
        data: bytes.toString("base64"),
      },
    });
  }

  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(geminiConfig.GEMINI_MODEL)}:generateContent`;
  const response = await fetchFn(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": geminiConfig.GEMINI_API_KEY,
    },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(
      `Gemini extraction API failed with HTTP ${response.status}`,
    );
  }

  const rawBody: unknown = await response.json();
  const validatedResponse = geminiResponseSchema.parse(rawBody);
  const candidate = validatedResponse.candidates[0];
  const jsonText = candidate?.content.parts
    .map((p) => p.text ?? "")
    .join("")
    .trim();

  if (!jsonText) {
    throw new Error("Gemini extraction returned empty JSON content");
  }

  const extractedRaw: unknown = JSON.parse(jsonText);
  const payload = IngestPayloadSchema.parse(extractedRaw);

  return {
    source_kind: sourceKind,
    source_ref: sourceRef,
    payload,
  };
}
