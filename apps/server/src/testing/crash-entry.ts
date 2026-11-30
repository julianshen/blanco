import { startServer } from "../server.ts";
import { PgliteStorage } from "../storage.ts";
import type { CommitInput, CommitResult, StoragePort } from "../storage.ts";
import { createFileAssetStore } from "../assets.ts";
import type { AssetStore } from "../assets.ts";

type CrashPoint = "off" | "before-commit" | "after-commit" | "asset-put";

function kill(): never {
  process.kill(process.pid, "SIGKILL");
  throw new Error("SIGKILL did not stop the process");
}

function crashStorage(base: StoragePort, point: CrashPoint): StoragePort {
  if (point !== "before-commit" && point !== "after-commit") return base;
  return new Proxy(base, {
    get(target, property, receiver) {
      if (property === "commit") {
        return async (input: CommitInput): Promise<CommitResult> => {
          if (point === "before-commit") kill();
          const result = await target.commit(input);
          kill();
          return result;
        };
      }
      const value: unknown = Reflect.get(target, property, receiver);
      if (typeof value === "function") return (value as (...args: never[]) => unknown).bind(target);
      return value;
    },
  });
}

function crashAssetStore(directory: string, digest: string): AssetStore {
  const store = createFileAssetStore(directory);
  let killed = false;
  return {
    async put(key, bytes) {
      if (!killed && key.endsWith(digest)) {
        killed = true;
        await store.put(key, bytes.slice(0, Math.max(1, Math.floor(bytes.length / 2))));
        kill();
      }
      await store.put(key, bytes);
    },
    read: (key) => store.read(key),
  };
}

async function main(): Promise<void> {
  const point = (process.env["CRASH_POINT"] ?? "off") as CrashPoint;
  const port = Number(process.env["CRASH_PORT"]);
  const database = process.env["CRASH_DB"];
  const assetDir = process.env["CRASH_ASSETS"];
  const assetDigest = process.env["CRASH_ASSET_SHA"] ?? "";
  if (!Number.isSafeInteger(port) || !database || !assetDir) {
    throw new Error("CRASH_PORT, CRASH_DB and CRASH_ASSETS are required");
  }
  const base = new PgliteStorage(database);
  const server = await startServer({
    config: {
      port,
      host: "127.0.0.1",
      databaseUrl: database,
      assetDir,
      demoIdentityEnabled: true,
      allowedOrigins: [],
      inviteSecretKey: "crash-test-invite-key",
    },
    storage: crashStorage(base, point),
    ...(point === "asset-put" ? { assetStore: crashAssetStore(assetDir, assetDigest) } : {}),
  });
  process.stdout.write(`crash server listening ${server.url}\n`);
  const shutdown = (): void => {
    void server.close().finally(() => {
      process.exit(0);
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
