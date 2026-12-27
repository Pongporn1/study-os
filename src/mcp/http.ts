import "dotenv/config";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { initDefaultDb, type StudyOsDb } from "../db/client.js";
import { createStudyOsMcpServer } from "./tools.js";
import { isValidBearerHeader } from "../web/auth.js";
import {
  createJsonResponse,
  handleWebRequest,
  type WebRouterOptions,
} from "../web/routes.js";

const MAX_NODE_WEB_BODY_BYTES = 256 * 1024;

const httpEnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3333),
  MCP_AUTH_TOKEN: z.string().trim().min(1, "MCP_AUTH_TOKEN must be set"),
});

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    ...extraHeaders,
  });
  res.end(payload);
}

async function readNodeRequestBytes(req: IncomingMessage): Promise<Uint8Array> {
  return new Promise<Uint8Array>((resolveBytes, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_NODE_WEB_BODY_BYTES) {
        req.destroy();
        reject(new Error("Request body exceeds maximum allowed size"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolveBytes(new Uint8Array(Buffer.concat(chunks))));
    req.on("error", reject);
  });
}

async function nodeRequestToWebRequest(req: IncomingMessage): Promise<Request> {
  const method = (req.method ?? "GET").toUpperCase();
  const host = req.headers.host ?? "localhost";
  const protoHeader = req.headers["x-forwarded-proto"];
  const proto =
    typeof protoHeader === "string" &&
    protoHeader.split(",")[0]?.trim().toLowerCase() === "https"
      ? "https"
      : "http";
  const url = `${proto}://${host}${req.url ?? "/"}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const v of value) {
        headers.append(key, v);
      }
    } else {
      headers.set(key, value);
    }
  }

  if (method === "GET" || method === "HEAD") {
    return new Request(url, { method, headers });
  }

  const bodyBytes = await readNodeRequestBytes(req);
  const bodyBuffer = Buffer.from(bodyBytes);
  return new Request(url, {
    method,
    headers,
    body: bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
  });
}

async function writeWebResponseToNode(
  webRes: Response,
  res: ServerResponse,
): Promise<void> {
  const headers: Record<string, string | string[]> = {};
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") {
      return;
    }
    headers[key] = value;
  });

  const setCookies = webRes.headers.getSetCookie();
  if (setCookies.length > 0) {
    headers["set-cookie"] = setCookies;
  }

  const buffer = Buffer.from(await webRes.arrayBuffer());
  headers["content-length"] = String(buffer.byteLength);

  res.writeHead(webRes.status, headers);
  res.end(buffer);
}

export interface HttpMcpServerOptions {
  db: StudyOsDb;
  authToken: string;
  nowProvider?: () => Date;
  syncCalendarDeps?: WebRouterOptions["syncCalendarDeps"];
  driveCheckDeps?: WebRouterOptions["driveCheckDeps"];
}

export function createHttpMcpServer(options: HttpMcpServerOptions): Server {
  const nowProvider = options.nowProvider ?? (() => new Date());

  return createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://localhost");

      if (url.pathname === "/mcp") {
        if (!isValidBearerHeader(req.headers.authorization, options.authToken)) {
          sendJson(
            res,
            401,
            {
              error: "UNAUTHORIZED",
              message: "Missing or invalid Bearer token",
            },
            { "WWW-Authenticate": 'Bearer realm="study-os"' },
          );
          return;
        }

        if (req.method !== "POST") {
          sendJson(res, 405, {
            jsonrpc: "2.0",
            error: {
              code: -32000,
              message:
                "Method not allowed. Stateless Streamable HTTP MCP accepts POST /mcp.",
            },
            id: null,
          });
          return;
        }

        const mcpServer = createStudyOsMcpServer(options.db, () => ({
          now: nowProvider(),
          env: process.env,
        }));
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
        });

        res.on("close", () => {
          void transport.close();
          void mcpServer.close();
        });

        try {
          await mcpServer.connect(transport);
          await transport.handleRequest(req, res);
        } catch (error) {
          if (!res.headersSent) {
            sendJson(res, 500, {
              jsonrpc: "2.0",
              error: {
                code: -32603,
                message:
                  error instanceof Error
                    ? error.message
                    : "Internal MCP HTTP error",
              },
              id: null,
            });
          }
        }
        return;
      }

      try {
        const webReq = await nodeRequestToWebRequest(req);
        const webRes = await handleWebRequest(webReq, {
          db: options.db,
          authToken: options.authToken,
          nowProvider,
          env: process.env,
          syncCalendarDeps: options.syncCalendarDeps,
          driveCheckDeps: options.driveCheckDeps,
        });

        if (webRes) {
          await writeWebResponseToNode(webRes, res);
          return;
        }

        await writeWebResponseToNode(
          createJsonResponse(404, {
            error: "NOT_FOUND",
            message: `Route "${url.pathname}" not found`,
          }),
          res,
        );
      } catch (error) {
        if (!res.headersSent) {
          sendJson(res, 500, {
            error: "INTERNAL_ERROR",
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
    })();
  });
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  const env = httpEnvSchema.parse({
    PORT: process.env.PORT,
    MCP_AUTH_TOKEN: process.env.MCP_AUTH_TOKEN,
  });

  const handle = await initDefaultDb();
  const httpServer = createHttpMcpServer({
    db: handle.db,
    authToken: env.MCP_AUTH_TOKEN,
  });

  httpServer.listen(env.PORT, () => {
    console.log(
      `[study-os] Server listening on http://localhost:${env.PORT} (Web Dashboard: / | MCP: /mcp | Health: /health)`,
    );
  });

  const shutdown = () => {
    httpServer.close(() => {
      handle.client.close();
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
