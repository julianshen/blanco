import { expect, it } from "vitest";
import type { ServerFrame } from "@blanco/model";
import { createWebSocketTransport } from "./index";

class Socket extends EventTarget {
  readyState: WebSocket["readyState"] = 0;
  readonly sent: string[] = [];

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3;
    this.dispatchEvent(new Event("close"));
  }

  open(): void {
    this.readyState = 1;
    this.dispatchEvent(new Event("open"));
  }

  message(data: string): void {
    this.dispatchEvent(new MessageEvent<string>("message", { data }));
  }
}

it("buffers hello until the socket opens and emits parsed frames", () => {
  const socket = new Socket();
  const transport = createWebSocketTransport(() => socket);
  const connection = transport.connect("wss://example.test/sync");
  const received: ServerFrame[] = [];
  const stop = connection.onMessage((frame) => {
    received.push(frame);
  });
  const hello = { t: "hello", ticket: "ticket", protocol: 2, epoch: 0, since: 0 } as const;
  connection.send(hello);
  expect(socket.sent).toEqual([]);
  socket.open();
  expect(socket.sent).toEqual([JSON.stringify(hello)]);
  socket.message('{"t":"ready","epoch":1,"seq":0}');
  stop();
  stop();
  socket.message('{"t":"ready","epoch":1,"seq":1}');
  expect(received).toEqual([{ t: "ready", epoch: 1, seq: 0 }]);
  connection.close();
});

it.each(["not JSON", '{"t":"ack","epoch":1,"seq":"1"}', '{"t":"ready","epoch":0,"seq":1}'])(
  "closes exactly once on a malformed wire frame (%s)",
  (data) => {
    const socket = new Socket();
    const conn = createWebSocketTransport(() => socket).connect("wss://example.test/sync");
    let closed = 0;
    conn.onClose(() => {
      closed++;
    });
    socket.open();
    socket.message(data);
    conn.close();
    expect(closed).toBe(1);
    expect(socket.readyState).toBe(3);
  },
);

it("arch p18: delivers valid presence envelopes and drops a malformed advisory frame without closing", () => {
  const socket = new Socket();
  const connection = createWebSocketTransport(() => socket).connect("wss://example.test/sync");
  const received: ServerFrame[] = [];
  connection.onMessage((frame) => {
    received.push(frame);
  });
  socket.open();
  const member = {
    t: "presence.set",
    actor: { id: "a", name: "Actor" },
    sessionId: "one",
    value: { device: "phone", selection: ["card"], cursor: { x: 10, y: 15 } },
  };
  socket.message(JSON.stringify({ ...member, value: { device: "wrong", selection: [] } }));
  socket.message(JSON.stringify(member));
  socket.message(JSON.stringify({ ...member, value: null }));
  expect(received).toEqual([member, { ...member, value: null }]);
  expect(socket.readyState).toBe(1);
  connection.close();
});

it("TASK45-C01: malformed view geometry is discarded without closing the socket", () => {
  const socket = new Socket();
  const connection = createWebSocketTransport(() => socket).connect("wss://example.test/sync");
  const seen: ServerFrame[] = [];
  connection.onMessage((frame) => {
    seen.push(frame);
  });
  socket.open();
  const presence = {
    t: "presence.set",
    actor: { id: "a", name: "Alice" },
    sessionId: "session",
    value: { device: "phone", selection: [], view: { center: { x: 10, y: 25 }, zoom: 2 } },
  };
  socket.message(
    JSON.stringify({ ...presence, value: { ...presence.value, view: { center: null, zoom: -1 } } }),
  );
  socket.message(JSON.stringify(presence));
  expect(seen).toEqual([presence]);
  expect(socket.readyState).toBe(1);
  connection.close();
});

it.each([7, "📍".repeat(201), "Move <em>card</em>"])(
  "TASK-61: transport rejects commits with an invalid history description (%s)",
  (description) => {
    const socket = new Socket();
    const connection = createWebSocketTransport(() => socket).connect("wss://example.test/sync");
    const seen: ServerFrame[] = [];
    connection.onMessage((frame) => {
      seen.push(frame);
    });
    socket.open();
    socket.message(
      JSON.stringify({
        t: "commit",
        epoch: 1,
        seq: 1,
        txnId: "bad",
        actor: { id: "a", name: "Alice" },
        ops: [],
        at: 0,
        description,
      }),
    );
    expect(seen).toEqual([]);
    expect(socket.readyState).toBe(3);
  },
);

it.each([null, [null], [{ id: "image", name: "pixel.png" }]])(
  "TASK76-C01: rejects malformed commit asset metadata (%j)",
  (assets) => {
    const socket = new Socket();
    const connection = createWebSocketTransport(() => socket).connect("wss://example.test/sync");
    const seen: ServerFrame[] = [];
    connection.onMessage((frame) => {
      seen.push(frame);
    });
    socket.open();
    socket.message(
      JSON.stringify({
        t: "commit",
        epoch: 1,
        seq: 1,
        txnId: "invalid-image",
        actor: { id: "a", name: "Alice" },
        ops: [{ op: "asset.attach", assetId: "image" }],
        assets,
        at: 0,
      }),
    );
    expect(seen).toEqual([]);
    expect(socket.readyState).toBe(3);
  },
);
