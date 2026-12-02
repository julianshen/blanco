import { spawn, type ChildProcess } from "node:child_process";
import { randomFillSync, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { cpus, platform, release, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { PNG } from "pngjs";
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import type { ClientFrame, HttpBodies, ServerFrame } from "@blanco/model";
import { BASE_URL, writeResult } from "./helpers";

const SERVER_DIR = fileURLToPath(new URL("../../apps/server", import.meta.url));
const IMAGE_COUNT = 20;
const OFFLINE_MS = Math.max(1_000, Number(process.env.ASSET_OFFLINE_MS ?? "60000"));
const KILL_AFTER_IMAGE_ACKS = 8;
const INVITE_SECRET = randomBytes(32).toString("hex");

interface HttpResult {
  readonly status: number;
  readonly body: unknown;
}
interface ServerHandle {
  readonly origin: string;
  readonly port: number;
  child?: ChildProcess;
  start(): Promise<void>;
  kill(): Promise<void>;
  stop(): Promise<void>;
}
interface Capture {
  readonly sent: ClientFrame[];
  readonly received: ServerFrame[];
  disconnect(): Promise<void>;
}
interface ImageFile {
  readonly name: string;
  readonly buffer: Buffer;
}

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

function serverChild(port: number, database: string, assets: string): ChildProcess {
  return spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: String(port),
      DATABASE_URL: database,
      ASSET_DIR: assets,
      DEMO_IDENTITY_ENABLED: "1",
      INVITE_SECRET_KEY: INVITE_SECRET,
      ALLOWED_ORIGINS: BASE_URL,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

async function startServerHandle(
  port: number,
  database: string,
  assets: string,
): Promise<ServerHandle> {
  const handle: ServerHandle = {
    origin: `http://127.0.0.1:${String(port)}`,
    port,
    async start() {
      const child = serverChild(port, database, assets);
      handle.child = child;
      let output = "";
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`Server startup timed out: ${output}`));
        }, 20_000);
        const record = (chunk: Buffer): void => {
          output = (output + chunk.toString()).slice(-4000);
          if (output.includes("blanco server listening")) {
            clearTimeout(timer);
            resolve();
          }
        };
        child.stdout?.on("data", record);
        child.stderr?.on("data", record);
        child.once("error", (error) => {
          clearTimeout(timer);
          reject(error);
        });
        void once(child, "exit").then(() => {
          clearTimeout(timer);
          reject(new Error(`Server exited during startup: ${output}`));
        });
      });
    },
    async kill() {
      const child = handle.child;
      if (child === undefined) return;
      if (child.exitCode !== null || child.signalCode !== null) return;
      child.kill("SIGKILL");
      await once(child, "exit");
      handle.child = undefined;
    },
    async stop() {
      const child = handle.child;
      if (child === undefined) return;
      if (child.exitCode !== null || child.signalCode !== null) return;
      child.kill("SIGTERM");
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
      }, 5_000);
      try {
        await once(child, "exit");
      } finally {
        clearTimeout(timer);
      }
      handle.child = undefined;
    },
  };
  await handle.start();
  return handle;
}

async function http(
  origin: string,
  method: string,
  path: string,
  options: { readonly token?: string; readonly body?: unknown; readonly key?: string } = {},
): Promise<HttpResult> {
  const response = await fetch(`${origin}/api/v1${path}`, {
    method,
    headers: {
      ...(options.token === undefined ? {} : { authorization: `Bearer ${options.token}` }),
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
      ...(options.key === undefined ? {} : { "idempotency-key": options.key }),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text.length === 0 ? undefined : (JSON.parse(text) as unknown),
  };
}

async function identity(origin: string, actor: string): Promise<string> {
  const response = await http(origin, "POST", "/demo/sessions", { body: { identity: actor } });
  if (response.status !== 200) throw new Error(`Could not sign in ${actor}`);
  return (response.body as HttpBodies["demoSession"]).token;
}

async function boardHead(origin: string, token: string, boardId: string): Promise<number> {
  const response = await http(origin, "GET", `/boards/${boardId}`, { token });
  if (response.status !== 200) throw new Error("Could not read board");
  return (response.body as HttpBodies["board"]).head;
}

async function watch(page: Page): Promise<Capture> {
  const sent: ClientFrame[] = [];
  const received: ServerFrame[] = [];
  let disconnect: (() => Promise<void>) | undefined;
  await page.routeWebSocket(/\/api\/v1\/boards\/[^/]+\/ws$/, (ws) => {
    const upstream = ws.connectToServer();
    disconnect = async () => {
      const options = { code: 1001, reason: "Measured network loss" };
      await Promise.allSettled([ws.close(options), upstream.close(options)]);
    };
    ws.onMessage((data) => {
      sent.push(JSON.parse(String(data)) as ClientFrame);
      upstream.send(data);
    });
    upstream.onMessage((data) => {
      const text = Buffer.isBuffer(data) ? data.toString("utf8") : data;
      received.push(JSON.parse(text) as ServerFrame);
      ws.send(data);
    });
    ws.onClose(() => {
      void upstream.close();
    });
    upstream.onClose(() => {
      void ws.close();
    });
  });
  return {
    sent,
    received,
    async disconnect() {
      await disconnect?.();
    },
  };
}

async function openMember(
  browser: Browser,
  server: string,
  room: string,
  title: string,
  actor: string,
): Promise<{
  readonly context: Awaited<ReturnType<Browser["newContext"]>>;
  readonly page: Page;
  readonly capture: Capture;
}> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const capture = await watch(page);
  await page.goto(
    `${BASE_URL}/?server=${encodeURIComponent(server)}&shared=1&room=${encodeURIComponent(room)}&identity=${encodeURIComponent(actor)}`,
  );
  await page.getByRole("heading", { name: title }).waitFor({ timeout: 20_000 });
  await page.waitForFunction(() => {
    const state = document.querySelector('[aria-label="Save state"]');
    return state?.textContent.includes("Synced") === true;
  });
  return { context, page, capture };
}

async function waitForText(page: Page, expected: string, timeoutMs: number): Promise<void> {
  await page.waitForFunction(
    (value) => {
      const state = document.querySelector('[aria-label="Save state"]');
      return state?.textContent.includes(value) === true;
    },
    expected,
    { timeout: timeoutMs },
  );
}

function imageAssetIds(capture: Capture): Map<string, string> {
  const ids = new Map<string, string>();
  for (const frame of capture.sent) {
    if (frame.t !== "submit") continue;
    const attach = frame.txn.ops.find((op) => op.op === "asset.attach");
    if (attach?.op === "asset.attach") ids.set(frame.txn.id, attach.assetId);
  }
  return ids;
}

function imageAckCount(capture: Capture): number {
  const ids = imageAssetIds(capture);
  return new Set(
    capture.received
      .filter((frame) => frame.t === "ack" && ids.has(frame.txnId))
      .map((frame) => (frame.t === "ack" ? frame.txnId : "")),
  ).size;
}

function imageFiles(): readonly ImageFile[] {
  return Array.from({ length: IMAGE_COUNT }, (_item, index) => {
    const png = new PNG({ width: 500, height: 500 });
    randomFillSync(png.data);
    return {
      name: `recovery-${String(index)}.png`,
      buffer: PNG.sync.write(png),
    };
  });
}

async function insertImage(page: Page, file: ImageFile): Promise<void> {
  await page.waitForFunction(() => {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Insert image file"]');
    return input !== null && !input.disabled;
  });
  await page.getByLabel("Insert image file").setInputFiles({
    name: file.name,
    mimeType: "image/png",
    buffer: file.buffer,
  });
}

async function retryUploads(page: Page): Promise<number> {
  let clicked = 0;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const buttons = page.getByRole("button", { name: /Retry upload|Retry reservation/u });
    const count = await buttons.count();
    if (count === 0) return clicked;
    for (let index = 0; index < count; index += 1) {
      try {
        await buttons.nth(index).click({ timeout: 2_000 });
        clicked += 1;
      } catch {
        // The row can disappear while the retry starts.
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return clicked;
}

async function throttleUpload(page: Page, bytesPerSecond: number): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: bytesPerSecond,
    uploadThroughput: bytesPerSecond,
    connectionType: "cellular3g",
  });
}

async function inspect(database: string): Promise<{
  readonly assets: readonly { id: string; state: string; sha256: string; name: string }[];
  readonly commits: readonly string[];
  readonly receipts: readonly { txnId: string; accepted: boolean }[];
}> {
  const db = new PGlite(database);
  await db.waitReady;
  try {
    const assets = await db.query<{
      id: string;
      state: string;
      sha256: string;
      name: string;
    }>("SELECT id, state, encode(sha256, 'hex') AS sha256, name FROM assets ORDER BY id");
    const commits = await db.query<{ txn_id: string }>("SELECT txn_id FROM commits ORDER BY seq");
    const receipts = await db.query<{ txn_id: string; accepted: boolean }>(
      "SELECT txn_id, accepted FROM receipts ORDER BY txn_id",
    );
    return {
      assets: assets.rows,
      commits: commits.rows.map((row) => row.txn_id),
      receipts: receipts.rows.map((row) => ({ txnId: row.txn_id, accepted: row.accepted })),
    };
  } finally {
    await db.close();
  }
}

test("A-09 asset recovery: twenty 1 MB images across a SIGKILL and ten-minute offline target", async ({
  browser,
}) => {
  const root = await mkdtemp(join(tmpdir(), "blanco-asset-perf-"));
  const database = join(root, "db");
  const assets = join(root, "assets");
  const port = await freePort();
  const server = await startServerHandle(port, database, assets);
  let ianPage: Awaited<ReturnType<typeof openMember>> | undefined;
  let yukiPage: Awaited<ReturnType<typeof openMember>> | undefined;
  try {
    const title = "Asset recovery perf";
    const ianToken = await identity(server.origin, "ian");
    const created = await http(server.origin, "POST", "/boards", {
      token: ianToken,
      key: `asset-perf-${randomBytes(8).toString("hex")}`,
      body: { title },
    });
    if (created.status !== 201) throw new Error("Could not create board");
    const boardId = (created.body as HttpBodies["board"]).boardId;
    await server.stop();
    const db = new PGlite(database);
    await db.waitReady;
    try {
      await db.query(
        "INSERT INTO members (board_id, actor_id, role) VALUES ($1, 'yuki', 'editor')",
        [boardId],
      );
    } finally {
      await db.close();
    }
    await server.start();

    const ian = await openMember(browser, server.origin, boardId, title, "ian");
    const yuki = await openMember(browser, server.origin, boardId, title, "yuki");
    ianPage = ian;
    yukiPage = yuki;
    const files = imageFiles();
    let nextImage = 0;
    let killedImageAcks = 0;
    let startedAtKill = 0;
    let killedAt = 0;
    let restartedAt = 0;
    let retriesClicked = 0;
    let yukiEdits = 0;
    const editorAbort = new AbortController();
    const editor = (async () => {
      while (!editorAbort.signal.aborted) {
        try {
          await yuki.page.getByRole("button", { name: "Sticky note", exact: true }).click({
            timeout: 2_000,
          });
          yukiEdits += 1;
        } catch {
          // The editor may be between reconnects.
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    })();

    await throttleUpload(ian.page, 256 * 1024);
    for (; nextImage < files.length; nextImage += 1) {
      await insertImage(ian.page, files[nextImage]);
    }
    const ackDeadline = Date.now() + 60_000;
    while (imageAckCount(ian.capture) < KILL_AFTER_IMAGE_ACKS && Date.now() < ackDeadline) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    startedAtKill = nextImage;
    killedImageAcks = imageAckCount(ian.capture);
    killedAt = Date.now();
    await server.kill();
    editorAbort.abort();
    await editor;

    const restartStarted = Date.now();
    await server.start();
    restartedAt = Date.now();
    await ian.page.waitForFunction(() => {
      const state = document.querySelector('[aria-label="Save state"]');
      return (
        state?.textContent.includes("Synced") === true ||
        state?.textContent === "Syncing" ||
        state?.textContent.startsWith("Pending sync ·") === true
      );
    });
    await yuki.page.waitForFunction(() => {
      const state = document.querySelector('[aria-label="Save state"]');
      return (
        state?.textContent.includes("Synced") === true ||
        state?.textContent === "Syncing" ||
        state?.textContent.startsWith("Pending sync ·") === true
      );
    });

    await throttleUpload(ian.page, 50 * 1024 * 1024);
    let imagesDoneAt = 0;
    const imageDeadline = Date.now() + 180_000;
    while (Date.now() < imageDeadline) {
      retriesClicked += await retryUploads(ian.page);
      const synced = await ian.page.evaluate(() => {
        const state = document.querySelector('[aria-label="Save state"]');
        return state?.textContent.includes("Synced") === true;
      });
      if (synced) {
        imagesDoneAt = Date.now();
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    retriesClicked += await retryUploads(ian.page);
    const imageRecoveryMs = imagesDoneAt === 0 ? null : imagesDoneAt - restartStarted;
    await waitForText(ian.page, "Synced", 120_000);
    await waitForText(yuki.page, "Synced", 120_000);
    const imageSyncedAt = Date.now();

    const ianTokenAfter = await identity(server.origin, "ian");
    const headBeforeOffline = await boardHead(server.origin, ianTokenAfter, boardId);
    await yuki.context.setOffline(true);
    await yuki.capture.disconnect();
    await yuki.page.waitForFunction(
      () => {
        const state = document.querySelector('[aria-label="Save state"]');
        return state?.textContent.includes("Offline") === true;
      },
      undefined,
      { timeout: 10_000 },
    );
    const offlineClicksTarget = Math.max(1, Math.floor(OFFLINE_MS / 1_000));
    let offlineClicks = 0;
    const offlineStarted = Date.now();
    for (let index = 0; index < offlineClicksTarget; index += 1) {
      await yuki.page.getByRole("button", { name: "Sticky note", exact: true }).click({
        timeout: 2_000,
      });
      offlineClicks += 1;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
    const offlineElapsed = Date.now() - offlineStarted;
    const reconnectStarted = Date.now();
    await yuki.context.setOffline(false);
    await waitForText(yuki.page, "Synced", 120_000);
    await waitForText(ian.page, "Synced", 120_000);
    const offlineRecoveryMs = Date.now() - reconnectStarted;
    const offlineCommits = ian.capture.received.filter(
      (frame): frame is Extract<ServerFrame, { t: "commit" }> =>
        frame.t === "commit" && frame.seq > headBeforeOffline,
    );
    const offlineTxnIds = new Set(offlineCommits.map((frame) => frame.txnId));
    const lostWork = Math.max(0, offlineClicks - offlineTxnIds.size);
    const duplicateOffline = offlineCommits.length - offlineTxnIds.size;
    const acked = new Set<string>();
    for (const value of [ian, yuki]) {
      for (const frame of value.capture.received) if (frame.t === "ack") acked.add(frame.txnId);
    }

    await server.stop();
    const final = await inspect(database);
    const readyAssets = final.assets.filter((asset) => asset.state === "ready");
    const duplicateAssets =
      final.assets.length - new Set(final.assets.map((asset) => asset.id)).size;
    const duplicateCommits = final.commits.length - new Set(final.commits).size;
    const duplicateReceipts =
      final.receipts.length - new Set(final.receipts.map((receipt) => receipt.txnId)).size;
    const receiptIds = new Set(final.receipts.map((receipt) => receipt.txnId));
    const missingAckReceipts = [...acked].filter((txnId) => !receiptIds.has(txnId)).length;

    writeResult("asset-recovery.json", {
      metric: "asset-recovery",
      boardId,
      images: {
        count: IMAGE_COUNT,
        bytes: files.map((file) => file.buffer.length),
        totalBytes: files.reduce((sum, file) => sum + file.buffer.length, 0),
        killedAfterAcks: killedImageAcks,
        startedBeforeKill: startedAtKill,
      },
      server: { origin: server.origin, database, assets },
      recovery: {
        killAt: killedAt,
        restartAt: restartedAt,
        imageRecoveryMs,
        imageSyncedMs: imagesDoneAt === 0 ? null : imageSyncedAt - killedAt,
        retriesClicked,
        yukiEdits,
      },
      offline: {
        durationMs: OFFLINE_MS,
        elapsedMs: offlineElapsed,
        clicks: offlineClicks,
        commits: offlineCommits.length,
        uniqueCommits: offlineTxnIds.size,
        lostWork,
        duplicates: duplicateOffline,
        reconnectMs: offlineRecoveryMs,
      },
      integrity: {
        assets: final.assets.length,
        readyAssets: readyAssets.length,
        commits: final.commits.length,
        receipts: final.receipts.length,
        ackedTransactions: acked.size,
        missingAckReceipts,
        duplicateAssets,
        duplicateCommits,
        duplicateReceipts,
      },
      targets: {
        images: 20,
        offlineMs: 600_000,
        acknowledgedLost: 0,
        assetsLost: 0,
        duplicates: 0,
      },
      reduction:
        OFFLINE_MS < 600_000
          ? `Offline period shortened to ${String(OFFLINE_MS)} ms for this run; the source target is ten minutes.`
          : "Offline period ran for the full ten-minute target.",
      environment: {
        browser: "chromium",
        version: browser.version(),
        userAgent: await ian.page.evaluate(() => navigator.userAgent),
        platform: platform(),
        release: release(),
        node: process.version,
        cpus: cpus().length,
        playwright: "headless",
        viewport: { width: 1440, height: 900 },
      },
    });

    expect(lostWork, "offline lost work").toBe(0);
    expect(duplicateOffline, "duplicate offline work").toBe(0);
    expect(missingAckReceipts, "acknowledged transactions missing a receipt").toBe(0);
    expect(duplicateAssets, "duplicate assets").toBe(0);
    expect(duplicateCommits, "duplicate commits").toBe(0);
    expect(duplicateReceipts, "duplicate receipts").toBe(0);
    expect(readyAssets.length, "ready assets").toBe(IMAGE_COUNT);
    expect(offlineClicks, "offline clicks").toBe(offlineClicksTarget);

    await ianPage.context.close();
    await yukiPage.context.close();
  } finally {
    await server.stop();
    if (ianPage) await ianPage.context.close().catch(() => undefined);
    if (yukiPage) await yukiPage.context.close().catch(() => undefined);
    await rm(root, { force: true, recursive: true });
  }
});
