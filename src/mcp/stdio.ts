import "dotenv/config";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { initDefaultDb } from "../db/client.js";
import { createStudyOsMcpServer } from "./tools.js";

async function main(): Promise<void> {
  const handle = await initDefaultDb();
  const server = createStudyOsMcpServer(handle.db);
  const transport = new StdioServerTransport();

  const shutdown = async () => {
    try {
      await server.close();
    } finally {
      handle.client.close();
    }
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void shutdown();
  });
  process.on("SIGTERM", () => {
    void shutdown();
  });

  await server.connect(transport);
}

main().catch((error: unknown) => {
  process.stderr.write(
    `[study-os stdio] Fatal error: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`,
  );
  process.exit(1);
});
