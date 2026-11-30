import { loadConfig } from "./config.ts";
import { startServer } from "./server.ts";

async function main(): Promise<void> {
  const config = loadConfig();
  const running = await startServer({ config });
  process.stdout.write(`blanco server listening on ${running.url}\n`);
  let closing = false;
  const shutdown = (signal: string): void => {
    if (closing) return;
    closing = true;
    process.stdout.write(`blanco server stopping after ${signal}\n`);
    void running
      .close()
      .then(() => {
        process.exit(0);
      })
      .catch(() => {
        process.exit(1);
      });
  };
  process.on("SIGINT", () => {
    shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    shutdown("SIGTERM");
  });
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "unknown error";
  process.stderr.write(`blanco server failed to start: ${message}\n`);
  process.exit(1);
});
