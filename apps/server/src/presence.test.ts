import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { setTimeout as delay } from "node:timers/promises";
import type { ClientFrame, PresenceValue, ServerFrame, WelcomeFrame } from "@blanco/model";
import type { RunningServer } from "./server.ts";
import {
  closeSocket,
  connect,
  createBoard,
  demoSession,
  expectReady,
  issueTicket,
  manualClock,
  recordFrames,
  sendClientFrame,
  startTestServer,
  waitOpen,
  type FrameRecorder,
} from "./test-support.ts";

interface Peer {
  readonly socket: ReturnType<typeof connect>;
  readonly recorder: FrameRecorder;
  readonly welcome: WelcomeFrame;
  readonly epoch: number;
}

async function open(server: RunningServer, boardId: string, token: string): Promise<Peer> {
  const ticket = await issueTicket(server, token, boardId);
  const socket = connect(server, boardId);
  await waitOpen(socket);
  const recorder = recordFrames(server, socket);
  const hello: ClientFrame = { t: "hello", ticket: ticket.ticket, protocol: 1, epoch: 0, since: 0 };
  sendClientFrame(server, socket, hello);
  await expectReady(server, socket);
  await recorder.waitFor((frames) => frames.some((frame) => frame.t === "ready"));
  const welcome = recorder.frames.find((frame): frame is WelcomeFrame => frame.t === "welcome");
  if (!welcome) throw new Error("Missing welcome");
  return { socket, recorder, welcome, epoch: ticket.epoch };
}

function value(ids: readonly string[] = ["n"]): PresenceValue {
  return { device: "desktop", selection: ids, cursor: { x: 10, y: 20 } };
}

function presence(frames: readonly ServerFrame[]): Extract<ServerFrame, { t: "presence.set" }>[] {
  return frames.filter(
    (frame): frame is Extract<ServerFrame, { t: "presence.set" }> => frame.t === "presence.set",
  );
}

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

describe("S4 presence relay", () => {
  it("S4: presence goes to room peers only, carries identity and does not advance seq", async () => {
    const server = await startTestServer();
    cleanups.push(() => server.close());
    const session = await demoSession(server, "ian");
    const created = await createBoard(server, session.token);
    await server.storage.upsertMember(created.board.boardId, "yuki", "editor");
    const yukiSession = await demoSession(server, "yuki");
    const yukiBoard = await createBoard(server, yukiSession.token, "Elsewhere");
    const ian = await open(server, created.board.boardId, session.token);
    const yuki = await open(server, created.board.boardId, yukiSession.token);
    const outsider = await open(server, yukiBoard.board.boardId, yukiSession.token);
    try {
      sendClientFrame(server, ian.socket, { t: "presence.set", value: value() });
      await yuki.recorder.waitFor((frames) => presence(frames).length === 1);
      const relayed = presence(yuki.recorder.frames)[0];
      expect(relayed).toEqual({
        t: "presence.set",
        actor: { id: "ian", name: "Ian" },
        sessionId: ian.welcome.sessionId,
        value: value(),
      });
      await delay(20);
      expect(presence(outsider.recorder.frames)).toEqual([]);
      const board = await server.storage.getBoard(created.board.boardId);
      expect(board?.head).toBe(0);
      expect(ian.recorder.frames.some((frame) => frame.t === "commit")).toBe(false);
    } finally {
      await Promise.all([
        closeSocket(ian.socket),
        closeSocket(yuki.socket),
        closeSocket(outsider.socket),
      ]);
    }
  });

  it("TASK70-V03: enforce size and rate, then relay the last of 20 values", async () => {
    const clock = manualClock();
    const server = await startTestServer({
      clock: clock.clock,
      config: { presenceExpiryMs: 30_000 },
    });
    cleanups.push(() => server.close());
    const session = await demoSession(server, "ian");
    const created = await createBoard(server, session.token);
    await server.storage.upsertMember(created.board.boardId, "yuki", "editor");
    const yukiSession = await demoSession(server, "yuki");
    const ian = await open(server, created.board.boardId, session.token);
    const yuki = await open(server, created.board.boardId, yukiSession.token);
    try {
      for (let index = 1; index <= 20; index += 1)
        sendClientFrame(server, ian.socket, {
          t: "presence.set",
          value: value([`n${String(index)}`]),
        });
      await yuki.recorder.waitFor((frames) => presence(frames).length >= 15);
      await delay(50);
      expect(presence(yuki.recorder.frames)).toHaveLength(15);

      const before = presence(yuki.recorder.frames).length;
      sendClientFrame(server, ian.socket, {
        t: "presence.set",
        value: value(Array.from({ length: 800 }, (_item, index) => `selection-${String(index)}`)),
      });
      await ian.recorder.waitFor((frames) =>
        frames.some((frame) => frame.t === "error" && frame.problem.code === "TOO_LARGE"),
      );
      await delay(20);
      expect(presence(yuki.recorder.frames)).toHaveLength(before);

      clock.advance(1_001);
      await yuki.recorder.waitFor((frames) => presence(frames).length === before + 1, 1_500);
      expect(presence(yuki.recorder.frames).at(-1)?.value?.selection).toEqual(["n20"]);
    } finally {
      await Promise.all([closeSocket(ian.socket), closeSocket(yuki.socket)]);
    }
  });

  it.each(["explicit null", "stalled receiver"] as const)(
    "TASK70-V03: retain only the final state for %s",
    async (scenario) => {
      const clock = manualClock();
      const server = await startTestServer({ clock: clock.clock });
      cleanups.push(() => server.close());
      const session = await demoSession(server, "ian");
      const {
        board: { boardId },
      } = await createBoard(server, session.token);
      await server.storage.upsertMember(boardId, "yuki", "editor");
      const yukiSession = await demoSession(server, "yuki");
      const ian = await open(server, boardId, session.token);
      const yuki = await open(server, boardId, yukiSession.token);
      const buffer =
        scenario === "stalled receiver"
          ? vi.spyOn(WebSocket.prototype, "bufferedAmount", "get").mockReturnValue(64 * 1024)
          : undefined;
      try {
        const count = scenario === "explicit null" ? 16 : 3;
        for (let index = 1; index <= count; index += 1) {
          sendClientFrame(server, ian.socket, { t: "presence.set", value: value([String(index)]) });
        }
        if (scenario === "explicit null")
          sendClientFrame(server, ian.socket, { t: "presence.set", value: null });
        sendClientFrame(server, ian.socket, { t: "ping", nonce: "processed" });
        await ian.recorder.waitFor((frames) =>
          frames.some((frame) => frame.t === "pong" && frame.nonce === "processed"),
        );

        const readyCount = scenario === "explicit null" ? 15 : 0;
        await yuki.recorder.waitFor((frames) => presence(frames).length >= readyCount);
        expect(presence(yuki.recorder.frames)).toHaveLength(readyCount);

        buffer?.mockRestore();
        clock.advance(1_001);
        await yuki.recorder.waitFor((frames) => presence(frames).length > readyCount, 1_500);
        expect(
          presence(yuki.recorder.frames)
            .slice(readyCount)
            .map((frame) => frame.value),
        ).toEqual([scenario === "explicit null" ? null : value(["3"])]);
      } finally {
        buffer?.mockRestore();
        await Promise.all([closeSocket(ian.socket), closeSocket(yuki.socket)]);
      }
    },
  );

  it("S4: disconnect and expiry publish value=null without touching the board head", async () => {
    const server = await startTestServer({ config: { presenceExpiryMs: 40 } });
    cleanups.push(() => server.close());
    const session = await demoSession(server, "ian");
    const created = await createBoard(server, session.token);
    await server.storage.upsertMember(created.board.boardId, "yuki", "editor");
    const yukiSession = await demoSession(server, "yuki");
    const yuki = await open(server, created.board.boardId, yukiSession.token);
    const first = await open(server, created.board.boardId, session.token);
    try {
      sendClientFrame(server, first.socket, { t: "presence.set", value: value() });
      await yuki.recorder.waitFor((frames) => presence(frames).length === 1);
      await closeSocket(first.socket);
      await yuki.recorder.waitFor((frames) =>
        presence(frames).some((frame) => frame.value === null),
      );
      expect(presence(yuki.recorder.frames).at(-1)).toMatchObject({
        t: "presence.set",
        actor: { id: "ian" },
        sessionId: first.welcome.sessionId,
        value: null,
      });

      const second = await open(server, created.board.boardId, session.token);
      sendClientFrame(server, second.socket, { t: "presence.set", value: value(["expiring"]) });
      await yuki.recorder.waitFor(
        (frames) => presence(frames).filter((frame) => frame.value === null).length === 2,
      );
      expect(presence(yuki.recorder.frames).at(-1)).toMatchObject({
        sessionId: second.welcome.sessionId,
        value: null,
      });
      await closeSocket(second.socket);
      const board = await server.storage.getBoard(created.board.boardId);
      expect(board?.head).toBe(0);
    } finally {
      await closeSocket(yuki.socket);
    }
  });
});
