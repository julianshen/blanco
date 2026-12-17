import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const demoDir = fileURLToPath(new URL("../", import.meta.url));
const serverDir = fileURLToPath(new URL("../../server/", import.meta.url));

async function freePort(): Promise<number> {
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const address = socket.address();
  if (!address || typeof address === "string") throw new Error("Missing TCP address");
  await new Promise<void>((resolve, reject) => {
    socket.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
  return address.port;
}

function child(args: readonly string[], cwd: string, env: NodeJS.ProcessEnv, ready: RegExp) {
  const processHandle = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const closed = new Promise<void>((resolve) => {
    processHandle.once("close", () => {
      resolve();
    });
  });
  const started = new Promise<void>((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => {
      reject(new Error(`Process startup timed out: ${output}`));
    }, 20_000);
    function record(chunk: Buffer): void {
      output = (output + chunk.toString()).slice(-4000);
      if (ready.test(output)) {
        clearTimeout(timer);
        resolve();
      }
    }
    processHandle.stdout.on("data", record);
    processHandle.stderr.on("data", record);
    processHandle.once("error", reject);
    void closed.then(() => {
      clearTimeout(timer);
      reject(new Error(`Process exited during startup: ${output}`));
    });
  });
  return {
    started,
    async stop() {
      processHandle.kill("SIGTERM");
      const timer = setTimeout(() => {
        processHandle.kill("SIGKILL");
      }, 5_000);
      try {
        await closed;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export interface SharedServerFixture {
  readonly origin: string;
  readonly server: string;
  start(): Promise<void>;
  stop(): Promise<void>;
  provisionMembers(boardId: string): Promise<void>;
  close(): Promise<void>;
}

export async function launchSharedServer({
  pendingTransactionLimit,
  previewOrigin,
}: {
  readonly pendingTransactionLimit?: number;
  readonly previewOrigin?: string;
} = {}): Promise<SharedServerFixture> {
  const [serverPort, demoPort] = await Promise.all([freePort(), freePort()]);
  const dir = await mkdtemp(join(tmpdir(), "blanco-shared-e2e-"));
  const database = join(dir, "db");
  const inviteSecretKey = randomBytes(32).toString("hex");
  const server = `http://127.0.0.1:${String(serverPort)}`;
  const origin = previewOrigin ?? `http://127.0.0.1:${String(demoPort)}`;
  const boot = () =>
    child(
      ["--import", "tsx", "src/index.ts"],
      serverDir,
      {
        HOST: "127.0.0.1",
        PORT: String(serverPort),
        DATABASE_URL: database,
        ASSET_DIR: join(dir, "assets"),
        DEMO_IDENTITY_ENABLED: "1",
        INVITE_SECRET_KEY: inviteSecretKey,
        ALLOWED_ORIGINS: origin,
      },
      /blanco server listening/,
    );
  let backend = boot();
  const frontend = previewOrigin
    ? undefined
    : child(
        [
          "--input-type=module",
          "-e",
          `import { createServer } from "vite";
      const [port, cacheDir, pendingLimit] = process.argv.slice(1);
      const vite = await createServer({
        cacheDir,
        mode: "e2e",
        plugins: pendingLimit ? [{
          name: "test-outbox-limit",
          enforce: "pre",
          transform(source, id) {
            if (!id.endsWith("/packages/shared-client/src/outbox-limit.ts")) return;
            return source.replace(/MAX_PENDING_TRANSACTIONS = [0-9_]+/, "MAX_PENDING_TRANSACTIONS = " + pendingLimit);
          },
        }] : [],
        server: { host: "127.0.0.1", port: Number(port), strictPort: true, watch: null, hmr: false },
      });
      await vite.listen();
      process.stdout.write("Shared demo listening\\n");
      process.once("SIGTERM", () => {
        void vite.close().then(() => process.exit(0), () => process.exit(1));
      });`,
          String(demoPort),
          join(dir, "vite-cache"),
          pendingTransactionLimit === undefined ? "" : String(pendingTransactionLimit),
        ],
        demoDir,
        { BLANCO_SHARED_SERVER: server },
        /Shared demo listening/,
      );
  const close = async (): Promise<void> => {
    await Promise.all([frontend?.stop(), backend.stop()]);
    await rm(dir, { force: true, recursive: true });
  };
  try {
    await Promise.all([frontend?.started, backend.started]);
  } catch (error) {
    await close();
    throw error;
  }
  return {
    origin,
    server,
    stop: () => backend.stop(),
    async start() {
      backend = boot();
      await backend.started;
    },
    async provisionMembers(boardId: string) {
      // S3 has no membership API. Provision this fixture while the database is closed.
      await promisify(execFile)(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `import { PGlite } from "@electric-sql/pglite";
          const [path, board] = process.argv.slice(1);
          const db = new PGlite(path);
          try {
            await db.query(
              "INSERT INTO members (board_id, actor_id, role) VALUES ($1, 'yuki', 'editor'), ($1, 'viewer', 'viewer'), ($1, 'commenter', 'commenter')",
              [board],
            );
          } finally {
            await db.close();
          }`,
          database,
          boardId,
        ],
        { cwd: serverDir },
      );
    },
    close,
  };
}
