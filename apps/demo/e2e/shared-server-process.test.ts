import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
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

export function startFixtureProcess(
  name: "backend" | "demo",
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  ready: RegExp,
  timeoutMs = 20_000,
): { pid: number | undefined; started: Promise<string>; stop: () => Promise<void> } {
  const watchdog = new URL("./shared-server-parent.test.ts", import.meta.url).href;
  const child = spawn(process.execPath, ["--import", watchdog, ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  const closed = new Promise<void>((resolve) => {
    child.once("close", () => {
      resolve();
    });
  });
  async function stop(): Promise<void> {
    child.kill("SIGTERM");
    const timer = setTimeout(() => child.kill("SIGKILL"), 5_000);
    try {
      await closed;
    } finally {
      clearTimeout(timer);
    }
  }
  let output = "";
  const started = new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `${name} startup timed out after ${String(timeoutMs)} ms: ${output || "(no output)"}`,
        ),
      );
    }, timeoutMs);
    function record(chunk: Buffer): void {
      output = (output + chunk.toString()).slice(-4000);
      const match = ready.exec(output);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    }
    child.stdout?.on("data", record);
    child.stderr?.on("data", record);
    child.once("error", reject);
    void closed.then(() => {
      clearTimeout(timer);
      reject(new Error(`${name} exited during startup: ${output}`));
    });
  }).catch(async (error: unknown) => {
    await stop();
    throw error;
  });
  return { pid: child.pid, started, stop };
}

function suiteDirectory(): string {
  const dir = process.env["BLANCO_E2E_POSTGRES_DIR"];
  if (!dir) throw new Error("Missing browser suite PostgreSQL setup");
  return dir;
}

export function createFixtureDirectory(): Promise<string> {
  return mkdtemp(join(suiteDirectory(), "fixture-"));
}

// A late file such as .DS_Store can appear between directory enumeration and removal.
export function removeFixtureDirectory(dir: string): Promise<void> {
  return rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
}

export async function copyEmptyDatabase(destination: string): Promise<void> {
  await cp(join(suiteDirectory(), "empty"), destination, {
    recursive: true,
    mode: constants.COPYFILE_FICLONE,
  });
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
  const dir = await createFixtureDirectory();
  const database = join(dir, "db");
  try {
    await copyEmptyDatabase(database);
  } catch (error) {
    await removeFixtureDirectory(dir);
    throw error;
  }
  const inviteSecretKey = randomBytes(32).toString("hex");
  const server = `http://127.0.0.1:${String(serverPort)}`;
  const origin = previewOrigin ?? `http://127.0.0.1:${String(demoPort)}`;
  const boot = () =>
    startFixtureProcess(
      "backend",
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
    : startFixtureProcess(
        "demo",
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
    await removeFixtureDirectory(dir);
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
