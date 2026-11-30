import { rm } from "node:fs/promises";
import { loadConfig } from "./config.ts";

const config = loadConfig();
if (config.databaseUrl === "memory://") {
  process.stdout.write("Nothing to reset: DATABASE_URL is memory://\n");
} else {
  await rm(config.databaseUrl, { recursive: true, force: true });
  process.stdout.write(`Removed ${config.databaseUrl}\n`);
}
