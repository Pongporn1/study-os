import "dotenv/config";
import { defineConfig } from "drizzle-kit";

const dbUrl = process.env.DB_URL ?? "file:./data/study-os.db";
const dbAuthToken = process.env.DB_AUTH_TOKEN;

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "turso",
  dbCredentials: dbAuthToken
    ? { url: dbUrl, authToken: dbAuthToken }
    : { url: dbUrl },
});
