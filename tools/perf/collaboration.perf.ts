import { cpus, platform, release } from "node:os";
import { randomUUID } from "node:crypto";
import { test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { WebSocket } from "ws";
import type { RawData } from "ws";
import { applyOps, canonicalDigestSync } from "@blanco/model";
import type {
  ClientFrame,
  CommitFrame,
  HttpBodies,
  Scene,
  ServerFrame,
  SubmitOp,
  SubmitTxn,
} from "@blanco/model";
import { launchSharedServer } from "../../apps/demo/e2e/shared-server-process.test";
import { statistics, writeResult } from "./helpers";

const requestedDuration = Number(process.env.COLLAB_DURATION_MS ?? "300000");
const interval = Number(process.env.COLLAB_INTERVAL_MS ?? "1000");
const browserCount = Math.max(2, Number(process.env.COLLAB_BROWSER_MEMBERS ?? "2"));
const headlessCount = Math.max(0, Number(process.env.COLLAB_HEADLESS_MEMBERS ?? "18"));
const DURATION =
  Number.isFinite(requestedDuration) && requestedDuration > 0 ? requestedDuration : 300_000;
const INTERVAL = Number.isFinite(interval) && interval >= 100 ? interval : 1_000;
const BROWSERS = Number.isFinite(browserCount) ? Math.min(2, browserCount) : 2;
const HEADLESS = Number.isFinite(headlessCount) ? headlessCount : 18;
const TICKS = Math.max(1, Math.floor(DURATION / INTERVAL));
const RUN = randomUUID().replace(/-/gu, "").slice(0, 8);
const TOKEN = new RegExp(`collab-${RUN}-[bh]\\d+-\\d+`, "u");

const emptyScene = (boardId: string, title: string): Scene => ({
  format: "blanco",
  version: 1,
  id: boardId,
  title,
  nodes: [],
  edges: [],
  assets: [],
});

interface Member {
  readonly id: string;
  readonly kind: "browser" | "headless";
  readonly actorId: string;
  epoch: number;
  head: number;
  contiguous: number;
  readonly submitted: Map<string, number>;
  readonly delivered: Map<string, number>;
  readonly commits: Map<number, CommitFrame>;
  readonly committed: Set<string>;
  readonly acked: Set<string>;
  readonly rejected: Set<string>;
  readonly pending: Set<string>;
  currentNode?: string;
  disconnectCount: number;
  submitErrors: number;
}

interface BrowserMember extends Member {
  readonly kind: "browser";
  readonly context: Awaited<ReturnType<Browser["newContext"]>>;
  readonly page: Page;
  visibleCount: number;
}

interface HeadlessMember extends Member {
  readonly kind: "headless";
  readonly socket: WebSocket;
}

interface HttpResult {
  readonly status: number;
  readonly body: unknown;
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

async function createBoard(origin: string, token: string, title: string): Promise<string> {
  const response = await http(origin, "POST", "/boards", {
    token,
    key: `collab-${RUN}`,
    body: { title },
  });
  if (response.status !== 201) throw new Error("Could not create board");
  return (response.body as HttpBodies["board"]).boardId;
}

async function boardHead(origin: string, token: string, boardId: string): Promise<number> {
  const response = await http(origin, "GET", `/boards/${boardId}`, { token });
  if (response.status !== 200) throw new Error("Could not read board");
  return (response.body as HttpBodies["board"]).head;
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

function socketUrl(origin: string, path: string): string {
  const url = new URL(path, origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.href;
}

function textOf(data: RawData | string): string {
  if (typeof data === "string") return data;
  if (Buffer.isBuffer(data)) return data.toString("utf8");
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  return Buffer.from(data).toString("utf8");
}

function noteCommit(member: Member, frame: CommitFrame, at: number): void {
  member.commits.set(frame.seq, frame);
  member.committed.add(frame.txnId);
  member.delivered.set(frame.txnId, at);
  member.pending.delete(frame.txnId);
  member.head = Math.max(member.head, frame.seq);
  while (member.commits.has(member.contiguous + 1)) member.contiguous += 1;
}

function member(kind: "browser" | "headless", index: number, actorId: string): Member {
  return {
    id: `${kind}-${String(index)}`,
    kind,
    actorId,
    epoch: 1,
    head: 0,
    contiguous: 0,
    submitted: new Map(),
    delivered: new Map(),
    commits: new Map(),
    committed: new Set(),
    acked: new Set(),
    rejected: new Set(),
    pending: new Set(),
    disconnectCount: 0,
    submitErrors: 0,
  };
}

async function installVisibleProbe(page: Page): Promise<void> {
  await page.evaluate((source) => {
    const pattern = new RegExp(source, "u");
    const observed = new Map<string, number>();
    const visit = (node: Node): void => {
      if (!(node instanceof Element)) return;
      const options = node.matches('[role="option"]')
        ? [node]
        : [...node.querySelectorAll('[role="option"]')];
      for (const option of options) {
        const label = option.getAttribute("aria-label") ?? "";
        const match = pattern.exec(label);
        if (match && !observed.has(match[0])) observed.set(match[0], Date.now());
      }
    };
    const observer = new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) visit(node);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    (
      window as unknown as {
        __collabVisible?: { observed: Map<string, number>; count: () => number };
      }
    ).__collabVisible = {
      observed,
      count: () => document.querySelectorAll('[role="option"]').length,
    };
  }, TOKEN.source);
}

async function openBrowserMember(
  browser: Browser,
  origin: string,
  boardId: string,
  title: string,
  actorId: string,
  index: number,
): Promise<BrowserMember> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const base = member("browser", index, actorId);
  const value: BrowserMember = {
    ...base,
    kind: "browser",
    context,
    page,
    visibleCount: 0,
  };
  page.on("pageerror", () => {
    value.disconnectCount += 1;
  });
  await context.addInitScript({
    content: `(() => {
      const Native = window.WebSocket;
      const sockets = [];
      const tracker = { count: 0 };
      function Tracked(url, protocols) {
        const socket = new Native(url, protocols);
        const frames = [];
        socket.__frames = frames;
        socket.addEventListener("message", (event) => {
          if (typeof event.data !== "string") return;
          try {
            frames.push({ frame: JSON.parse(event.data), at: Date.now() });
          } catch {
            // Ignore non-frame messages.
          }
        });
        socket.addEventListener("close", () => {
          tracker.count += 1;
        });
        sockets.push(socket);
        return socket;
      }
      Tracked.prototype = Native.prototype;
      Object.setPrototypeOf(Tracked, Native);
      window.WebSocket = Tracked;
      window.__collabSockets = sockets;
      window.__collabCloses = tracker;
    })();`,
  });
  await page.goto(
    `${origin}/?shared=1&room=${encodeURIComponent(boardId)}&identity=${encodeURIComponent(actorId)}`,
  );
  await page.getByRole("heading", { name: title }).waitFor({ timeout: 20_000 });
  await page.waitForFunction(() => {
    const state = document.querySelector('[aria-label="Save state"]');
    return state?.textContent.includes("Synced") === true;
  });
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page
    .getByRole("dialog", { name: "More tools", exact: true })
    .getByRole("button", { name: "Object list", exact: true })
    .click();
  await page.getByRole("dialog", { name: "Sections" }).waitFor({ timeout: 10_000 });
  await installVisibleProbe(page);
  return value;
}

async function openHeadlessMember(
  origin: string,
  boardId: string,
  title: string,
  token: string,
  actorId: string,
  index: number,
): Promise<HeadlessMember> {
  const issued = await ticket(origin, boardId, token);
  const socket = new WebSocket(socketUrl(origin, issued.channels.ws));
  const base = member("headless", index, actorId);
  const value: HeadlessMember = {
    ...base,
    kind: "headless",
    socket,
    epoch: issued.epoch,
    head: issued.head,
  };
  socket.on("message", (data: RawData) => {
    const frame = JSON.parse(textOf(data)) as ServerFrame;
    if (frame.t === "commit") noteCommit(value, frame, Date.now());
    else if (frame.t === "ack") {
      value.acked.add(frame.txnId);
      value.pending.delete(frame.txnId);
    } else if (frame.t === "reject" || frame.t === "error") {
      const txnId = "txnId" in frame ? frame.txnId : "";
      if (txnId) value.rejected.add(txnId);
      value.pending.delete(txnId);
    }
  });
  socket.on("close", () => {
    value.disconnectCount += 1;
  });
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
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${value.id} did not become ready`));
    }, 20_000);
    const onMessage = (data: RawData): void => {
      const frame = JSON.parse(textOf(data)) as ServerFrame;
      if (frame.t === "ready") {
        clearTimeout(timer);
        socket.off("message", onMessage);
        resolve();
      }
    };
    socket.on("message", onMessage);
  });
  return value;
}

function transaction(
  boardId: string,
  epoch: number,
  baseSeq: number,
  id: string,
  memberIndex: number,
  tick: number,
  previous: string | undefined,
): SubmitTxn {
  const order = `${String(memberIndex).padStart(2, "0")}${String(tick).padStart(4, "0")}h`;
  const ops: SubmitOp[] = previous === undefined ? [] : [{ op: "node.remove", id: previous }];
  ops.push({
    op: "node.add",
    node: {
      id,
      type: "core.rect",
      v: 1,
      parentId: null,
      order,
      pose: {
        x: (tick % 40) * 24,
        y: memberIndex * 30 + Math.floor(tick / 40) * 24,
        w: 20,
        h: 20,
        r: 0,
      },
      props: { fill: null, stroke: "border.strong" },
      texts: { label: id },
      assetIds: [],
    },
  });
  return { boardId, epoch, baseSeq, id, ops };
}
async function submitBrowser(
  value: BrowserMember,
  boardId: string,
  index: number,
  tick: number,
): Promise<void> {
  const id = `collab-${RUN}-b${String(index)}-${String(tick)}`;
  const txn = transaction(boardId, value.epoch, value.head, id, index, tick, value.currentNode);
  const payload = JSON.stringify({ t: "submit", txn } satisfies ClientFrame);
  const submittedAt = Date.now();
  const sent = await value.page.evaluate((frame) => {
    const sockets =
      (
        window as unknown as {
          __collabSockets?: { readyState: number; send(data: string): void }[];
        }
      ).__collabSockets ?? [];
    const socket = [...sockets].reverse().find((item) => item.readyState === 1);
    if (!socket) return false;
    socket.send(frame);
    return true;
  }, payload);
  if (!sent) {
    value.submitErrors += 1;
    return;
  }
  value.submitted.set(id, submittedAt);
  value.pending.add(id);
  value.currentNode = id;
}

async function readBrowserFrames(value: BrowserMember): Promise<void> {
  const result = await value.page.evaluate(() => {
    const sockets =
      (
        window as unknown as {
          __collabSockets?: (WebSocket & { __frames?: { frame: unknown; at: number }[] })[];
          __collabCloses?: { count: number };
        }
      ).__collabSockets ?? [];
    return {
      frames: sockets.flatMap((socket) => socket.__frames ?? []),
      closes:
        (window as unknown as { __collabCloses?: { count: number } }).__collabCloses?.count ?? 0,
    };
  });
  for (const item of result.frames) {
    const frame = item.frame as ServerFrame;
    if (frame.t === "commit") {
      value.commits.set(frame.seq, frame);
      value.committed.add(frame.txnId);
      value.delivered.set(frame.txnId, item.at);
      value.pending.delete(frame.txnId);
      value.head = Math.max(value.head, frame.seq);
      while (value.commits.has(value.contiguous + 1)) value.contiguous += 1;
    } else if (frame.t === "ack") {
      value.acked.add(frame.txnId);
    } else if (frame.t === "reject" || frame.t === "error") {
      const txnId = "txnId" in frame ? frame.txnId : "";
      if (txnId) value.rejected.add(txnId);
    }
  }
  value.disconnectCount += result.closes;
}

function submitHeadless(value: HeadlessMember, boardId: string, index: number, tick: number): void {
  const id = `collab-${RUN}-h${String(index)}-${String(tick)}`;
  if (value.socket.readyState !== WebSocket.OPEN) {
    value.submitErrors += 1;
    return;
  }
  const txn = transaction(boardId, value.epoch, value.head, id, index + 2, tick, value.currentNode);
  value.submitted.set(id, Date.now());
  value.pending.add(id);
  value.currentNode = id;
  value.socket.send(JSON.stringify({ t: "submit", txn } satisfies ClientFrame));
}

async function sleepUntil(at: number): Promise<void> {
  const delay = at - Date.now();
  if (delay > 0) await new Promise<void>((resolve) => setTimeout(resolve, delay));
}

function contiguous(member: Member, head: number): boolean {
  return member.contiguous >= head;
}

test("A-09 collaboration: 20-member five-minute run against the reference server", async ({
  browser,
}) => {
  const service = await launchSharedServer();
  try {
    const title = "Collaboration perf";
    const ian = await identity(service.server, "ian");
    const boardId = await createBoard(service.server, ian, title);
    await service.stop();
    await service.provisionMembers(boardId);
    await service.start();
    const tokens = {
      ian: await identity(service.server, "ian"),
      yuki: await identity(service.server, "yuki"),
    };
    const actors = ["ian", "yuki"];
    const browserMembers: BrowserMember[] = [];
    for (let index = 0; index < BROWSERS; index += 1) {
      browserMembers.push(
        await openBrowserMember(
          browser,
          service.origin,
          boardId,
          title,
          actors[index % actors.length] ?? "ian",
          index,
        ),
      );
    }
    const headlessMembers: HeadlessMember[] = [];
    for (let index = 0; index < HEADLESS; index += 1) {
      const actor = actors[index % actors.length] ?? "ian";
      const token = actor === "yuki" ? tokens.yuki : tokens.ian;
      headlessMembers.push(
        await openHeadlessMember(service.server, boardId, title, token, actor, index),
      );
    }
    const members: Member[] = [...browserMembers, ...headlessMembers];
    const start = Date.now();
    const browserVersion = browser.version();
    const firstBrowser = browserMembers[0];
    const userAgent = await firstBrowser.page.evaluate(() => navigator.userAgent);

    const loops = members.map(async (value, memberIndex) => {
      for (let tick = 0; tick < TICKS; tick += 1) {
        await sleepUntil(start + tick * INTERVAL);
        if (value.kind === "browser")
          await submitBrowser(value as BrowserMember, boardId, memberIndex, tick);
        else submitHeadless(value as HeadlessMember, boardId, memberIndex - BROWSERS, tick);
      }
    });
    await Promise.all(loops);
    const writesStoppedAt = Date.now();
    const targetHead = await boardHead(service.server, tokens.ian, boardId);

    const convergenceDeadline = writesStoppedAt + 30_000;
    let convergedAt: number | undefined;
    while (Date.now() < convergenceDeadline) {
      const states = await Promise.all(
        browserMembers.map(async (value) => {
          const probe = await value.page.evaluate(() => {
            const state = (
              window as unknown as {
                __collabVisible?: { count: () => number };
              }
            ).__collabVisible;
            return state?.count() ?? -1;
          });
          value.visibleCount = probe;
          return probe;
        }),
      );
      const settled =
        headlessMembers.every(
          (value) => contiguous(value, targetHead) && value.pending.size === 0,
        ) && states.every((count) => count === members.length);
      if (settled) {
        convergedAt = Date.now();
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const convergenceMs = convergedAt === undefined ? null : convergedAt - writesStoppedAt;

    await Promise.all(browserMembers.map(async (value) => readBrowserFrames(value)));

    const observed = await Promise.all(
      browserMembers.map(async (value) => {
        const entries = await value.page.evaluate(() => {
          const state = (
            window as unknown as {
              __collabVisible?: { observed: Map<string, number> };
            }
          ).__collabVisible;
          return state ? [...state.observed.entries()] : [];
        });
        return entries;
      }),
    );
    const visibleMaps = new Map<Member, Map<string, number>>();
    browserMembers.forEach((value, index) => {
      visibleMaps.set(value, new Map(observed[index] ?? []));
    });

    const deliverySamples: number[] = [];
    const visibleSamples: number[] = [];
    let visibilityTimeouts = 0;
    for (const value of members) {
      for (const [txnId, submittedAt] of value.submitted) {
        const delivered = members
          .filter((other) => other !== value)
          .flatMap((other) => {
            const at = other.delivered.get(txnId);
            return at === undefined ? [] : [at - submittedAt];
          });
        if (delivered.length > 0) deliverySamples.push(Math.min(...delivered));
        const visible = browserMembers
          .filter((other) => other !== value)
          .flatMap((other) => {
            const at = visibleMaps.get(other)?.get(txnId);
            return at === undefined ? [] : [at - submittedAt];
          });
        if (visible.length > 0) visibleSamples.push(Math.min(...visible));
        else visibilityTimeouts += 1;
      }
    }

    const commitSource = browserMembers[0];
    let scene = emptyScene(boardId, title);
    let replayError = "";
    for (let seq = 1; seq <= targetHead; seq += 1) {
      const frame = commitSource.commits.get(seq);
      if (!frame) {
        replayError = `Missing commit ${String(seq)}`;
        break;
      }
      const applied = applyOps(scene, frame.ops, { requestId: frame.txnId });
      if (!applied.ok) {
        replayError = applied.problem.message;
        break;
      }
      scene = applied.value.scene;
    }
    const rejected = members.reduce((sum, value) => sum + value.rejected.size, 0);
    const submitted = members.reduce((sum, value) => sum + value.submitted.size, 0);
    const accepted = members.reduce(
      (sum, value) =>
        sum +
        [...value.submitted.keys()].filter(
          (txnId) => value.acked.has(txnId) || value.committed.has(txnId),
        ).length,
      0,
    );
    const disconnects = members.reduce((sum, value) => sum + value.disconnectCount, 0);
    const submitErrors = members.reduce((sum, value) => sum + value.submitErrors, 0);
    const missingCommits = members.filter((value) => !contiguous(value, targetHead)).length;
    const optionMismatches = browserMembers.filter(
      (value) => value.visibleCount !== members.length,
    ).length;

    writeResult("collaboration.json", {
      metric: "collaboration",
      boardId,
      durationMs: DURATION,
      requestedDurationMs: requestedDuration,
      intervalMs: INTERVAL,
      ticks: TICKS,
      actualWriteMs: writesStoppedAt - start,
      members: {
        browser: BROWSERS,
        headless: HEADLESS,
        total: members.length,
        target: 20,
        note: "target 20: 2 real browser members and 18 headless WebSocket members",
      },
      transactions: {
        expected: members.length * TICKS,
        submitted,
        accepted,
        rejected,
        visibilityTimeouts,
      },
      remoteDeliveryMs: deliverySamples.length > 0 ? statistics(deliverySamples) : null,
      remoteVisibilityMs: visibleSamples.length > 0 ? statistics(visibleSamples) : null,
      visibilityMethod:
        "browser: first MutationObserver record of the object option in the phone Object list; headless: commit delivery",
      convergenceMs,
      targets: {
        remoteVisibilityP95Ms: 500,
        convergenceMs: 5_000,
        durationMs: 300_000,
        members: 20,
      },
      failures: {
        rejected,
        visibilityTimeouts,
        disconnects,
        submitErrors,
        missingCommits,
        optionMismatches,
        replayError,
        finalDigest: canonicalDigestSync(scene),
        targetHead,
      },
      environment: {
        browser: "chromium",
        version: browserVersion,
        userAgent,
        platform: platform(),
        release: release(),
        node: process.version,
        cpus: cpus().length,
        playwright: "headless",
        server: service.server,
        demo: service.origin,
        browserViewport: { width: 390, height: 844 },
      },
    });

    for (const value of browserMembers) await value.context.close();
    for (const value of headlessMembers) value.socket.close();
  } finally {
    await service.close();
  }
});
