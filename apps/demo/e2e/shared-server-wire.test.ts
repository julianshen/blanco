import type { Actor, ClientFrame, HttpBodies, SubmitOp, Scene, ServerFrame } from "@blanco/model";
import { expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

export async function request<T>(
  origin: string,
  path: string,
  options: { readonly token?: string; readonly body?: unknown; readonly key?: string } = {},
): Promise<T> {
  const response = await fetch(new URL(`/api/v1${path}`, origin), {
    method: options.body === undefined ? "GET" : "POST",
    headers: {
      ...(options.token === undefined ? {} : { Authorization: `Bearer ${options.token}` }),
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(options.key === undefined ? {} : { "Idempotency-Key": options.key }),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  if (!response.ok)
    throw new Error(`${path} returned ${String(response.status)}: ${await response.text()}`);
  return (await response.json()) as T;
}

export function identity(origin: string, id: Actor["id"]): Promise<HttpBodies["demoSession"]> {
  return request<HttpBodies["demoSession"]>(origin, "/demo/sessions", { body: { identity: id } });
}

export async function rawSubmit(
  origin: string,
  token: string,
  boardId: string,
  id: string,
  ops: readonly SubmitOp[],
): Promise<readonly ServerFrame[]> {
  const { ticket, epoch, head, channels } = await request<HttpBodies["sessionTicket"]>(
    origin,
    `/boards/${boardId}/sessions`,
    { token, body: {} },
  );
  const url = new URL(channels.ws, origin);
  url.protocol = "ws:";
  const socket = new WebSocket(url);
  const frames: ServerFrame[] = [];
  socket.addEventListener("open", () => {
    socket.send(
      JSON.stringify({ t: "hello", ticket, epoch, since: head, protocol: 2 } satisfies ClientFrame),
    );
  });
  socket.addEventListener("message", (event: MessageEvent<unknown>) => {
    if (typeof event.data !== "string") throw new Error("Expected JSON text");
    const frame = JSON.parse(event.data) as ServerFrame;
    frames.push(frame);
    if (frame.t === "ready") {
      socket.send(
        JSON.stringify({
          t: "submit",
          txn: { boardId, id, epoch, baseSeq: head, ops },
        } satisfies ClientFrame),
      );
    }
  });
  try {
    await expect
      .poll(() =>
        frames.some((frame) => frame.t === "ack" || frame.t === "reject" || frame.t === "error"),
      )
      .toBe(true);
    return frames;
  } finally {
    socket.close();
  }
}

export async function seedKanban(origin: string, boardId: string): Promise<void> {
  const { token } = await identity(origin, "ian");
  const scene = JSON.parse(
    await readFile(
      new URL("../../../contracts-draft/examples/scene.json", import.meta.url),
      "utf8",
    ),
  ) as Scene;
  const frames = await rawSubmit(
    origin,
    token,
    boardId,
    "seed-kanban",
    scene.nodes.map((node) => ({
      op: "node.add",
      node:
        node.type === "blanco.kanban.card"
          ? { ...node, props: { ...node.props, deadline: null, checklist: {} } }
          : node,
    })),
  );
  expect(frames).toContainEqual(expect.objectContaining({ t: "ack", seq: 1 }));
}

interface CapturedFrames {
  readonly sent: ClientFrame[];
  readonly received: ServerFrame[];
  holdAcks(): void;
  forwardAcks(): void;
  disconnect(): Promise<void>;
}

export async function watchRoom(page: Page): Promise<CapturedFrames> {
  const sent: ClientFrame[] = [];
  const received: ServerFrame[] = [];
  let hold = false;
  let disconnect: (() => Promise<void>) | undefined;
  await page.routeWebSocket(/\/api\/v1\/boards\/[^/]+\/ws$/, (ws) => {
    const server = ws.connectToServer();
    let linked = true;
    disconnect = async () => {
      linked = false;
      const options = { code: 1001, reason: "Test network loss" };
      await Promise.allSettled([ws.close(options), server.close(options)]);
    };
    ws.onMessage((data) => {
      if (!linked) return;
      const frame = JSON.parse(String(data)) as ClientFrame;
      // Keep the hello watermarks while omitting the one-use credential.
      sent.push(frame.t === "hello" ? { ...frame, ticket: "[redacted]" } : frame);
      server.send(data);
    });
    server.onMessage((data) => {
      if (!linked) return;
      const frame = JSON.parse(String(data)) as ServerFrame;
      received.push(frame);
      if (!hold || frame.t !== "ack") ws.send(data);
    });
  });
  return {
    sent,
    received,
    holdAcks() {
      hold = true;
    },
    forwardAcks() {
      hold = false;
    },
    async disconnect() {
      if (!disconnect) throw new Error("No shared board socket to disconnect");
      await disconnect();
    },
  };
}
