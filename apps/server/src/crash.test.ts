import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { WebSocket, WebSocketServer } from "ws";
import type { RawData } from "ws";
import { applyOps, canonicalDigestSync, sha256Hex } from "@blanco/model";
import type { ClientFrame, HttpBodies, Op, Scene, ServerFrame, SubmitOp } from "@blanco/model";
import { workshopShapes } from "@blanco/plugin-workshop/rules";
import { expect, test } from "vitest";
import { removeFixtureDirectory } from "./testing/remove-fixture-directory.ts";

const serverDir = fileURLToPath(new URL("../", import.meta.url));
const BLUE =
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAEklEQVR42mNQ8pj2HxkzkC4AACc4H/Fz7SvrAAAAAElFTkSuQmCC";
const RED =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR42mM4IafxH4QZYAwASIgINS9wm6gAAAAASUVORK5CYII=";
const GREEN =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR42mMQWRDwH4QZYAwAQ5wIDRRuCTcAAAAASUVORK5CYII=";

interface HttpResult {
  readonly status: number;
  readonly body: unknown;
}
interface AssetFixture {
  readonly id: string;
  readonly digest: string;
  readonly bytes: Uint8Array;
}
interface Setup {
  readonly boardId: string;
  readonly title: string;
  readonly otherBoardId: string;
  readonly ready: AssetFixture;
  readonly pending: AssetFixture;
}
interface ChildServer {
  readonly origin: string;
  readonly port: number;
  readonly child: ChildProcess;
  readonly exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
  kill(): Promise<void>;
  stop(): Promise<void>;
}
interface Client {
  readonly socket: WebSocket;
  readonly frames: ServerFrame[];
  send(frame: ClientFrame): void;
  waitFor(
    predicate: (frames: readonly ServerFrame[]) => boolean,
    timeoutMs?: number,
  ): Promise<void>;
  close(): Promise<void>;
}
interface Snapshot {
  readonly epoch: number;
  readonly head: number;
  readonly digest: string;
  readonly commits: readonly { seq: number; txnId: string; actorId: string; ops: readonly Op[] }[];
  readonly receipts: readonly {
    txnId: string;
    actorId: string;
    accepted: boolean;
    seq: number | null;
    result: unknown;
  }[];
  readonly activity: readonly {
    actorId: string;
    kind: string;
    outcome: string;
    affected: readonly string[];
  }[];
  readonly assets: readonly {
    id: string;
    state: string;
    sha256: string;
    size: number;
  }[];
}

function textOf(data: RawData): string {
  if (Buffer.isBuffer(data)) return data.toString("utf8");
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  return Buffer.from(data).toString("utf8");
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

async function launch(
  point: "off" | "before-commit" | "after-commit" | "asset-put",
  database: string,
  assets: string,
  extra: { readonly port?: number; readonly digest?: string } = {},
): Promise<ChildServer> {
  const port = extra.port ?? (await freePort());
  const child = spawn(process.execPath, ["--import", "tsx", "src/testing/crash-entry.ts"], {
    cwd: serverDir,
    env: {
      ...process.env,
      CRASH_POINT: point,
      CRASH_PORT: String(port),
      CRASH_DB: database,
      CRASH_ASSETS: assets,
      CRASH_ASSET_SHA: extra.digest ?? "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    child.once("exit", (code, signal) => {
      resolve({ code, signal });
    });
  });
  let output = "";
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Crash server startup timed out: ${output}`));
    }, 20_000);
    const record = (chunk: Buffer): void => {
      output = (output + chunk.toString()).slice(-4000);
      if (output.includes("crash server listening")) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout.on("data", record);
    child.stderr.on("data", record);
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    void exited.then(({ code, signal }) => {
      clearTimeout(timer);
      reject(
        new Error(
          `Crash server exited during startup (${String(code)}/${String(signal)}): ${output}`,
        ),
      );
    });
  });
  return {
    origin: `http://127.0.0.1:${String(port)}`,
    port,
    child,
    exited,
    async kill() {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      await exited;
    },
    async stop() {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
      await exited;
    },
  };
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

async function tokenFor(origin: string, identity: string): Promise<string> {
  const response = await http(origin, "POST", "/demo/sessions", { body: { identity } });
  if (response.status !== 200) throw new Error(`Could not sign in ${identity}`);
  return (response.body as HttpBodies["demoSession"]).token;
}

async function boardFor(origin: string, token: string, title: string): Promise<string> {
  const response = await http(origin, "POST", "/boards", {
    token,
    body: { title },
    key: `board-${randomUUID()}`,
  });
  if (response.status !== 201) throw new Error("Could not create board");
  return (response.body as HttpBodies["board"]).boardId;
}

async function reserve(
  origin: string,
  token: string,
  boardId: string,
  asset: AssetFixture,
  key: string,
): Promise<void> {
  const response = await http(origin, "POST", `/boards/${boardId}/assets`, {
    token,
    key,
    body: {
      assetId: asset.id,
      sha256: asset.digest,
      mediaType: "image/png",
      bytes: asset.bytes.byteLength,
      name: `${asset.id}.png`,
    },
  });
  if (response.status !== 201) throw new Error(`Reservation failed: ${String(response.status)}`);
}

async function upload(
  origin: string,
  token: string,
  boardId: string,
  asset: AssetFixture,
  signal?: AbortSignal,
): Promise<number> {
  const response = await fetch(
    `${origin}/api/v1/boards/${boardId}/assets/${encodeURIComponent(asset.id)}/content`,
    {
      method: "PUT",
      headers: { authorization: `Bearer ${token}` },
      body: asset.bytes,
      ...(signal === undefined ? {} : { signal }),
    },
  );
  await response.arrayBuffer();
  return response.status;
}

async function download(
  origin: string,
  token: string,
  boardId: string,
  assetId: string,
): Promise<{ readonly status: number; readonly bytes: Uint8Array }> {
  const response = await fetch(
    `${origin}/api/v1/boards/${boardId}/assets/${encodeURIComponent(assetId)}`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  return { status: response.status, bytes: new Uint8Array(await response.arrayBuffer()) };
}

async function prepare(database: string, assets: string): Promise<Setup> {
  const server = await launch("off", database, assets);
  try {
    const token = await tokenFor(server.origin, "ian");
    const boardId = await boardFor(server.origin, token, "Crash board");
    const yuki = await tokenFor(server.origin, "yuki");
    const otherBoardId = await boardFor(server.origin, yuki, "Other board");
    const ready: AssetFixture = {
      id: "ready-image",
      bytes: Uint8Array.from(Buffer.from(BLUE, "base64")),
      digest: "",
    };
    const pending: AssetFixture = {
      id: "pending-image",
      bytes: Uint8Array.from(Buffer.from(RED, "base64")),
      digest: "",
    };
    const readyAsset = { ...ready, digest: sha256Hex(ready.bytes) };
    const pendingAsset = { ...pending, digest: sha256Hex(pending.bytes) };
    await reserve(server.origin, token, boardId, readyAsset, `ready-${randomUUID()}`);
    if ((await upload(server.origin, token, boardId, readyAsset)) !== 204)
      throw new Error("Ready asset upload failed");
    await reserve(server.origin, token, boardId, pendingAsset, `pending-${randomUUID()}`);
    return {
      boardId,
      title: "Crash board",
      otherBoardId,
      ready: readyAsset,
      pending: pendingAsset,
    };
  } finally {
    await server.stop();
  }
}

async function inspect(database: string, boardId: string): Promise<Snapshot> {
  const db = new PGlite(database);
  await db.waitReady;
  try {
    const board = await db.query<{
      epoch: number | string;
      head: number | string;
      title: string;
    }>("SELECT epoch, head, title FROM boards WHERE id = $1", [boardId]);
    const epoch = Number(board.rows[0]?.epoch ?? 0);
    const head = Number(board.rows[0]?.head ?? 0);
    const title = board.rows[0]?.title ?? "";
    const commitRows = await db.query<{
      seq: number | string;
      txn_id: string;
      actor_id: string;
      ops: Op[];
    }>(
      "SELECT seq, txn_id, actor_id, ops FROM commits WHERE board_id = $1 AND epoch = $2 ORDER BY seq",
      [boardId, epoch],
    );
    let scene: Scene = {
      format: "blanco",
      version: 1,
      id: boardId,
      title,
      nodes: [],
      edges: [],
      assets: [],
    };
    for (const row of commitRows.rows) {
      const applied = applyOps(scene, row.ops, { requestId: row.txn_id });
      if (!applied.ok) throw new Error(`Cannot replay ${row.txn_id}: ${applied.problem.message}`);
      scene = applied.value.scene;
    }
    const receiptRows = await db.query<{
      txn_id: string;
      actor_id: string;
      accepted: boolean;
      seq: number | string | null;
      result: unknown;
    }>(
      "SELECT txn_id, actor_id, accepted, seq, result FROM receipts WHERE board_id = $1 ORDER BY txn_id",
      [boardId],
    );
    const activityRows = await db.query<{
      actor_id: string;
      kind: string;
      outcome: string;
      affected: string[];
    }>(
      "SELECT actor_id, kind, outcome, affected FROM audit_events WHERE board_id = $1 ORDER BY id",
      [boardId],
    );
    const assetRows = await db.query<{
      id: string;
      state: string;
      sha256: string;
      size_bytes: number | string;
    }>(
      "SELECT id, state, encode(sha256, 'hex') AS sha256, size_bytes FROM assets WHERE board_id = $1 ORDER BY id",
      [boardId],
    );
    return {
      epoch,
      head,
      digest: canonicalDigestSync(scene),
      commits: commitRows.rows.map((row) => ({
        seq: Number(row.seq),
        txnId: row.txn_id,
        actorId: row.actor_id,
        ops: row.ops,
      })),
      receipts: receiptRows.rows.map((row) => ({
        txnId: row.txn_id,
        actorId: row.actor_id,
        accepted: row.accepted,
        seq: row.seq === null ? null : Number(row.seq),
        result: row.result,
      })),
      activity: activityRows.rows.map((row) => ({
        actorId: row.actor_id,
        kind: row.kind,
        outcome: row.outcome,
        affected: row.affected,
      })),
      assets: assetRows.rows.map((row) => ({
        id: row.id,
        state: row.state,
        sha256: row.sha256,
        size: Number(row.size_bytes),
      })),
    };
  } finally {
    await db.close();
  }
}

function wsUrl(origin: string, boardId: string): string {
  const url = new URL(`/api/v1/boards/${encodeURIComponent(boardId)}/ws`, origin);
  url.protocol = "ws:";
  return url.href;
}

function client(socket: WebSocket, frames: ServerFrame[]): Client {
  return {
    socket,
    frames,
    send(frame) {
      socket.send(JSON.stringify(frame));
    },
    waitFor(predicate, timeoutMs = 10_000) {
      return new Promise<void>((resolve, reject) => {
        const started = Date.now();
        const check = (): void => {
          if (predicate(frames)) {
            clearInterval(timer);
            resolve();
          } else if (Date.now() - started > timeoutMs) {
            clearInterval(timer);
            reject(new Error("Timed out waiting for a client frame"));
          }
        };
        const timer = setInterval(check, 10);
        check();
      });
    },
    async close() {
      if (socket.readyState === WebSocket.CLOSED) return;
      await new Promise<void>((resolve) => {
        socket.once("close", () => {
          resolve();
        });
        socket.close();
      });
    },
  };
}

async function ticket(
  origin: string,
  boardId: string,
  token: string,
): Promise<HttpBodies["sessionTicket"]> {
  const response = await http(origin, "POST", `/boards/${boardId}/sessions`, { token });
  if (response.status !== 201) throw new Error(`Ticket failed: ${String(response.status)}`);
  return response.body as HttpBodies["sessionTicket"];
}

async function connect(
  origin: string,
  boardId: string,
  token: string,
  options: { readonly url?: string; readonly epoch?: number; readonly since?: number } = {},
): Promise<Client> {
  const issued = await ticket(origin, boardId, token);
  const socket = new WebSocket(options.url ?? wsUrl(origin, boardId));
  const frames: ServerFrame[] = [];
  socket.on("message", (data: RawData) => {
    const text = Array.isArray(data)
      ? Buffer.concat(data).toString("utf8")
      : Buffer.from(data as ArrayBuffer).toString("utf8");
    frames.push(JSON.parse(text) as ServerFrame);
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("open", () => {
      resolve();
    });
    socket.once("error", reject);
  });
  const result = client(socket, frames);
  result.send({
    t: "hello",
    ticket: issued.ticket,
    protocol: 2,
    epoch: options.epoch ?? issued.epoch,
    since: options.since ?? issued.head,
  });
  await result.waitFor((items) => items.some((frame) => frame.t === "ready"));
  return result;
}

function submit(
  value: Client,
  boardId: string,
  txnId: string,
  epoch: number,
  baseSeq: number,
  ops: readonly SubmitOp[],
): void {
  value.send({ t: "submit", txn: { boardId, epoch, baseSeq, id: txnId, ops } });
}

function addNode(id: string): Extract<Op, { op: "node.add" }> {
  return {
    op: "node.add",
    node: {
      id,
      type: "core.rect",
      v: 1,
      parentId: null,
      order: "h",
      pose: { x: 0, y: 0, w: 10, h: 10, r: 0 },
      props: { fill: null, stroke: "border.strong" },
      texts: { label: "" },
      assetIds: [],
    },
  };
}

async function crossRoomDenied(origin: string, otherBoardId: string, token: string): Promise<void> {
  expect((await http(origin, "POST", `/boards/${otherBoardId}/sessions`, { token })).status).toBe(
    404,
  );
  expect((await download(origin, token, otherBoardId, "ready-image")).status).toBe(404);
}

async function verifyAssets(origin: string, token: string, setup: Setup): Promise<void> {
  const ready = await download(origin, token, setup.boardId, setup.ready.id);
  expect(ready.status).toBe(200);
  expect(Buffer.from(ready.bytes)).toEqual(Buffer.from(setup.ready.bytes));
  const pending = await download(origin, token, setup.boardId, setup.pending.id);
  expect(pending.status).toBe(409);
  expect(await upload(origin, token, setup.boardId, setup.pending)).toBe(204);
  const completed = await download(origin, token, setup.boardId, setup.pending.id);
  expect(completed.status).toBe(200);
  expect(Buffer.from(completed.bytes)).toEqual(Buffer.from(setup.pending.bytes));
}

// Each crash case spawns and restarts a server process.
test("T-04 point 1: SIGKILL before the commit leaves no transaction or receipt, and a retry commits once", async () => {
  const root = await mkdtemp(join(tmpdir(), "blanco-crash-"));
  const database = join(root, "db");
  const assets = join(root, "assets");
  let first: ChildServer | undefined;
  let restarted: ChildServer | undefined;
  try {
    const setup = await prepare(database, assets);
    first = await launch("before-commit", database, assets);
    const firstToken = await tokenFor(first.origin, "ian");
    const editor = await connect(first.origin, setup.boardId, firstToken);
    submit(editor, setup.boardId, "before-commit-txn", 1, 0, [addNode("before-node")]);
    await first.exited;
    first = undefined;
    expect(editor.frames.some((frame) => frame.t === "ack" || frame.t === "commit")).toBe(false);
    const killed = await inspect(database, setup.boardId);
    expect(killed).toMatchObject({
      epoch: 1,
      head: 0,
      commits: [],
      receipts: [],
      activity: [],
    });
    expect(killed.assets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "pending-image", state: "pending" }),
        expect.objectContaining({ id: "ready-image", state: "ready" }),
      ]),
    );

    restarted = await launch("off", database, assets);
    const token = await tokenFor(restarted.origin, "ian");
    expect(
      await http(restarted.origin, "GET", `/boards/${setup.boardId}`, { token }),
    ).toMatchObject({ status: 200, body: { epoch: 1, head: 0 } });
    const editorAgain = await connect(restarted.origin, setup.boardId, token);
    submit(editorAgain, setup.boardId, "before-commit-txn", 1, 0, [addNode("before-node")]);
    await editorAgain.waitFor((items) => items.some((frame) => frame.t === "ack"));
    expect(editorAgain.frames.find((frame) => frame.t === "ack")).toMatchObject({
      txnId: "before-commit-txn",
      seq: 1,
    });
    await verifyAssets(restarted.origin, token, setup);
    await crossRoomDenied(restarted.origin, setup.otherBoardId, token);
    await editorAgain.close();
    await restarted.stop();
    restarted = undefined;
    const after = await inspect(database, setup.boardId);
    expect(after).toMatchObject({ epoch: 1, head: 1 });
    expect(after.commits).toHaveLength(1);
    expect(after.receipts).toHaveLength(1);
    expect(after.activity).toHaveLength(1);
    expect(after.assets.find((asset) => asset.id === "ready-image")?.state).toBe("ready");
    expect(after.assets.find((asset) => asset.id === "pending-image")?.state).toBe("ready");
  } finally {
    if (first) await first.kill();
    if (restarted) await restarted.stop();
    await removeFixtureDirectory(root);
  }
}, 60_000);

test("R-25 T-04 point 2: SIGKILL after the commit before ack replays the stored ack and rejects a different payload", async () => {
  const root = await mkdtemp(join(tmpdir(), "blanco-crash-"));
  const database = join(root, "db");
  const assets = join(root, "assets");
  let first: ChildServer | undefined;
  let restarted: ChildServer | undefined;
  try {
    const setup = await prepare(database, assets);
    first = await launch("after-commit", database, assets);
    const firstToken = await tokenFor(first.origin, "ian");
    const editor = await connect(first.origin, setup.boardId, firstToken);
    submit(editor, setup.boardId, "after-commit-txn", 1, 0, [addNode("after-node")]);
    await first.exited;
    first = undefined;
    const killed = await inspect(database, setup.boardId);
    expect(killed).toMatchObject({ epoch: 1, head: 1 });
    expect(killed.commits).toHaveLength(1);
    expect(killed.receipts).toHaveLength(1);
    expect(killed.receipts[0]).toMatchObject({
      txnId: "after-commit-txn",
      accepted: true,
      seq: 1,
    });
    expect(killed.activity).toHaveLength(1);

    restarted = await launch("off", database, assets);
    const token = await tokenFor(restarted.origin, "ian");
    expect(
      await http(restarted.origin, "GET", `/boards/${setup.boardId}`, { token }),
    ).toMatchObject({ status: 200, body: { epoch: 1, head: 1 } });
    const restartedOrigin = restarted.origin;
    const history = () =>
      http(restartedOrigin, "GET", `/boards/${setup.boardId}/history/me`, { token });
    const expectedHistory = {
      status: 200,
      body: {
        epoch: 1,
        asOfSeq: 1,
        revision: 1,
        undo: { kind: "target", txnId: "after-commit-txn" },
        redo: { kind: "unavailable", reason: "empty" },
      },
    };
    expect(await history()).toMatchObject(expectedHistory);
    const editorAgain = await connect(restarted.origin, setup.boardId, token);
    submit(editorAgain, setup.boardId, "after-commit-txn", 1, 0, [addNode("after-node")]);
    await editorAgain.waitFor((items) => items.some((frame) => frame.t === "ack"));
    expect(editorAgain.frames.find((frame) => frame.t === "ack")).toMatchObject({
      txnId: "after-commit-txn",
      seq: 1,
    });
    submit(editorAgain, setup.boardId, "after-commit-txn", 1, 0, [addNode("different-node")]);
    await editorAgain.waitFor((items) =>
      items.some((frame) => frame.t === "reject" || frame.t === "error"),
    );
    expect(
      editorAgain.frames.find((frame) => frame.t === "reject" || frame.t === "error"),
    ).toMatchObject({ problem: { code: "ID_REUSE" } });
    expect(await history()).toMatchObject(expectedHistory);
    await verifyAssets(restarted.origin, token, setup);
    await crossRoomDenied(restarted.origin, setup.otherBoardId, token);
    await editorAgain.close();
    await restarted.stop();
    restarted = undefined;
    const after = await inspect(database, setup.boardId);
    expect(after).toMatchObject({ epoch: killed.epoch, head: killed.head, digest: killed.digest });
    expect(after.commits).toEqual(killed.commits);
    expect(after.receipts).toEqual(killed.receipts);
    expect(after.activity).toEqual(killed.activity);
  } finally {
    if (first) await first.kill();
    if (restarted) await restarted.stop();
    await removeFixtureDirectory(root);
  }
}, 60_000);

test.each(["before-commit", "after-commit"] as const)(
  "R-25 U-02 R-19: SIGKILL at %s keeps vote compensation, receipt and heads together",
  async (point) => {
    const root = await mkdtemp(join(tmpdir(), "blanco-vote-crash-"));
    const database = join(root, "db");
    const assets = join(root, "assets");
    let active: ChildServer | undefined;
    try {
      active = await launch("off", database, assets);
      const origin = active.origin;
      const token = await tokenFor(origin, "ian");
      const boardId = await boardFor(origin, token, "Workshop crash board");
      const editor = await connect(origin, boardId, token);
      const add = (type: string, id: string, extra: Scene["nodes"][number]["props"]): SubmitOp => {
        const shape = workshopShapes.find((item) => item.type === `blanco.workshop.${type}`);
        if (!shape) throw new Error(`Unknown Workshop shape ${type}`);
        const defaults = shape.defaults();
        return {
          op: "node.add",
          node: {
            ...defaults,
            id,
            type: shape.type,
            v: shape.v,
            order: type === "round" ? "a" : "b",
            parentId: null,
            assetIds: [],
            props: { ...defaults.props, ...extra },
          },
        };
      };
      submit(editor, boardId, "setup", 1, 0, [
        add("round", "round", { budgetPerMember: 1 }),
        add("candidate", "candidate", { roundId: "round", ideaId: "idea" }),
      ]);
      await editor.waitFor((items) =>
        items.some((frame) => frame.t === "ack" && frame.txnId === "setup"),
      );
      submit(editor, boardId, "vote", 1, 1, [
        {
          op: "domain.run",
          command: "blanco.workshop.vote",
          input: { roundId: "round", ideaId: "idea", delta: 1 },
        },
      ]);
      await editor.waitFor((items) =>
        items.some((frame) => frame.t === "ack" && frame.txnId === "vote"),
      );
      await editor.close();
      await active.stop();

      active = await launch(point, database, assets);
      const crashing = await connect(active.origin, boardId, await tokenFor(active.origin, "ian"));
      const request: readonly SubmitOp[] = [
        { op: "history.undo", txnId: "vote", expectedRevision: 2 },
      ];
      submit(crashing, boardId, "undo-vote", 1, 2, request);
      expect(await active.exited).toMatchObject({ signal: "SIGKILL" });
      active = undefined;
      expect(
        crashing.frames.some((frame) => frame.t === "ack" && frame.txnId === "undo-vote"),
      ).toBe(false);

      const expectDurable = async (undone: boolean) => {
        const snapshot = await inspect(database, boardId);
        expect(snapshot.head).toBe(undone ? 3 : 2);
        expect(snapshot.commits.at(-1)).toMatchObject({
          txnId: undone ? "undo-vote" : "vote",
          ops: [{ op: "field.set", path: ["votes"], value: undone ? {} : { ian: 1 } }],
        });
        expect(snapshot.receipts.find(({ txnId }) => txnId === "undo-vote")).toEqual(
          undone ? expect.objectContaining({ seq: 3, accepted: true }) : undefined,
        );
        const db = new PGlite(database);
        try {
          await db.waitReady;
          const ledger = await db.query<{ value: number }>(
            "SELECT value FROM plugin_private_state WHERE board_id = $1 AND epoch = 1 AND key = $2",
            [boardId, "blanco.workshop.budget:round:ian"],
          );
          expect(ledger.rows).toEqual([{ value: undone ? 0 : 1 }]);
          const heads = await db.query<{
            revision: number | string;
            undo_ids: string[];
            redo_ids: string[];
          }>(
            "SELECT revision, undo_ids, redo_ids FROM actor_history WHERE board_id = $1 AND epoch = 1 AND actor_id = 'ian'",
            [boardId],
          );
          const head = heads.rows[0];
          expect(Number(head?.revision)).toBe(undone ? 3 : 2);
          expect(head?.undo_ids).toEqual(undone ? ["setup"] : ["setup", "vote"]);
          expect(head?.redo_ids).toEqual(undone ? ["undo-vote"] : []);
        } finally {
          await db.close();
        }
      };
      await expectDurable(point === "after-commit");

      active = await launch("off", database, assets);
      const resumed = await connect(active.origin, boardId, await tokenFor(active.origin, "ian"));
      submit(resumed, boardId, "undo-vote", 1, 2, request);
      await resumed.waitFor((items) =>
        items.some((frame) => frame.t === "ack" && frame.txnId === "undo-vote"),
      );
      expect(resumed.frames.find((frame) => frame.t === "ack")).toMatchObject({
        txnId: "undo-vote",
        seq: 3,
        outcome: "applied",
      });
      await resumed.close();
      await active.stop();
      active = undefined;
      await expectDurable(true);
    } finally {
      if (active) await active.stop();
      await removeFixtureDirectory(root);
    }
  },
  60_000,
);

interface HeldProxy {
  readonly url: string;
  readonly held: Promise<ServerFrame>;
  readonly observer: Promise<Client>;
  close(): Promise<void>;
}

async function holdCommitProxy(origin: string, boardId: string, token: string): Promise<HeldProxy> {
  const port = await freePort();
  const server = new WebSocketServer({ host: "127.0.0.1", port });
  await once(server, "listening");
  let heldResolve!: (frame: ServerFrame) => void;
  const held = new Promise<ServerFrame>((resolve) => {
    heldResolve = resolve;
  });
  let heldOnce = false;
  let observerResolve!: (client: Client) => void;
  const observer = new Promise<Client>((resolve) => {
    observerResolve = resolve;
  });
  const sockets = new Set<WebSocket>();
  server.on("connection", (clientSocket) => {
    sockets.add(clientSocket);
    const upstream = new WebSocket(wsUrl(origin, boardId));
    sockets.add(upstream);
    const pending: string[] = [];
    clientSocket.on("message", (data: RawData) => {
      const text = textOf(data);
      if (upstream.readyState === WebSocket.OPEN) upstream.send(text);
      else pending.push(text);
    });
    upstream.on("open", () => {
      for (const item of pending.splice(0)) upstream.send(item);
    });
    const frames: ServerFrame[] = [];
    const received: ServerFrame[] = [];
    upstream.on("message", (data: RawData) => {
      const parsed = JSON.parse(textOf(data)) as ServerFrame;
      frames.push(parsed);
      if (parsed.t === "commit" && !heldOnce) {
        heldOnce = true;
        heldResolve(parsed);
        return;
      }
      received.push(parsed);
      if (clientSocket.readyState === WebSocket.OPEN) clientSocket.send(textOf(data));
      if (parsed.t === "ready") observerResolve(client(clientSocket, received));
    });
    upstream.on("close", () => {
      clientSocket.close();
    });
    clientSocket.on("close", () => {
      upstream.close();
    });
  });
  const issued = await ticket(origin, boardId, token);
  const socket = new WebSocket(`ws://127.0.0.1:${String(port)}`);
  await new Promise<void>((resolve, reject) => {
    socket.once("open", () => {
      resolve();
    });
    socket.once("error", reject);
  });
  socket.send(
    JSON.stringify({
      t: "hello",
      ticket: issued.ticket,
      protocol: 2,
      epoch: issued.epoch,
      since: issued.head,
    } satisfies ClientFrame),
  );
  return {
    url: `ws://127.0.0.1:${String(port)}`,
    held,
    observer,
    async close() {
      for (const socket of sockets) socket.close();
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      });
    },
  };
}

test("T-04 point 3: SIGKILL after ack before the other client gets the broadcast still catches up once", async () => {
  const root = await mkdtemp(join(tmpdir(), "blanco-crash-"));
  const database = join(root, "db");
  const assets = join(root, "assets");
  let first: ChildServer | undefined;
  let restarted: ChildServer | undefined;
  let proxy: HeldProxy | undefined;
  try {
    const setup = await prepare(database, assets);
    first = await launch("off", database, assets);
    const firstToken = await tokenFor(first.origin, "ian");
    const submitter = await connect(first.origin, setup.boardId, firstToken);
    proxy = await holdCommitProxy(first.origin, setup.boardId, firstToken);
    const observer = await proxy.observer;
    submit(submitter, setup.boardId, "after-ack-txn", 1, 0, [addNode("after-ack-node")]);
    await submitter.waitFor((items) => items.some((frame) => frame.t === "ack"));
    const commit = await proxy.held;
    expect(commit).toMatchObject({ t: "commit", seq: 1, txnId: "after-ack-txn" });
    expect(observer.frames.some((frame) => frame.t === "commit")).toBe(false);
    await first.kill();
    first = undefined;
    await observer.close();
    await proxy.close();
    proxy = undefined;
    const killed = await inspect(database, setup.boardId);
    expect(killed).toMatchObject({ epoch: 1, head: 1 });
    expect(killed.commits).toHaveLength(1);
    expect(killed.receipts).toHaveLength(1);
    expect(killed.activity).toHaveLength(1);

    restarted = await launch("off", database, assets);
    const token = await tokenFor(restarted.origin, "ian");
    const catchup = await connect(restarted.origin, setup.boardId, token, {
      epoch: 1,
      since: 0,
    });
    await catchup.waitFor((items) => items.some((frame) => frame.t === "ready"));
    expect(catchup.frames.filter((frame) => frame.t === "commit")).toEqual([
      expect.objectContaining({ t: "commit", seq: 1, txnId: "after-ack-txn" }),
    ]);
    await verifyAssets(restarted.origin, token, setup);
    await crossRoomDenied(restarted.origin, setup.otherBoardId, token);
    await catchup.close();
    await restarted.stop();
    restarted = undefined;
    const after = await inspect(database, setup.boardId);
    expect(after).toMatchObject({ epoch: killed.epoch, head: killed.head, digest: killed.digest });
    expect(after.commits).toEqual(killed.commits);
    expect(after.receipts).toEqual(killed.receipts);
    expect(after.activity).toEqual(killed.activity);
    expect(after.assets.find((asset) => asset.id === "ready-image")?.state).toBe("ready");
    expect(after.assets.find((asset) => asset.id === "pending-image")?.state).toBe("ready");
  } finally {
    if (proxy) await proxy.close();
    if (first) await first.kill();
    if (restarted) await restarted.stop();
    await removeFixtureDirectory(root);
  }
}, 60_000);

test("T-04 asset PUT: SIGKILL during the write leaves the asset pending and the retry completes it", async () => {
  const root = await mkdtemp(join(tmpdir(), "blanco-crash-"));
  const database = join(root, "db");
  const assets = join(root, "assets");
  let first: ChildServer | undefined;
  let restarted: ChildServer | undefined;
  try {
    const setup = await prepare(database, assets);
    const partial: AssetFixture = {
      id: "partial-image",
      bytes: Uint8Array.from(Buffer.from(GREEN, "base64")),
      digest: "",
    };
    const asset = { ...partial, digest: sha256Hex(partial.bytes) };
    const setupServer = await launch("off", database, assets);
    try {
      const setupToken = await tokenFor(setupServer.origin, "ian");
      await reserve(
        setupServer.origin,
        setupToken,
        setup.boardId,
        asset,
        `partial-${randomUUID()}`,
      );
    } finally {
      await setupServer.stop();
    }

    first = await launch("asset-put", database, assets, { digest: asset.digest });
    const crashToken = await tokenFor(first.origin, "ian");
    const abort = new AbortController();
    const timer = setTimeout(() => {
      abort.abort();
    }, 3_000);
    let uploadStatus = 0;
    try {
      uploadStatus = await upload(first.origin, crashToken, setup.boardId, asset, abort.signal);
    } catch {
      uploadStatus = 0;
    } finally {
      clearTimeout(timer);
    }
    expect(uploadStatus === 0 || uploadStatus === 503).toBe(true);
    await first.exited;
    first = undefined;
    const killed = await inspect(database, setup.boardId);
    expect(killed.assets.find((item) => item.id === asset.id)?.state).toBe("pending");

    restarted = await launch("off", database, assets);
    const token = await tokenFor(restarted.origin, "ian");
    expect((await download(restarted.origin, token, setup.boardId, asset.id)).status).toBe(409);
    expect(await upload(restarted.origin, token, setup.boardId, asset)).toBe(204);
    const restored = await download(restarted.origin, token, setup.boardId, asset.id);
    expect(restored.status).toBe(200);
    expect(Buffer.from(restored.bytes)).toEqual(Buffer.from(asset.bytes));
    await restarted.stop();
    restarted = undefined;
    const after = await inspect(database, setup.boardId);
    expect(after.assets.find((item) => item.id === asset.id)?.state).toBe("ready");
    expect(after.assets.find((item) => item.id === asset.id)?.sha256).toBe(asset.digest);
  } finally {
    if (first) await first.kill();
    if (restarted) await restarted.stop();
    await removeFixtureDirectory(root);
  }
}, 60_000);
