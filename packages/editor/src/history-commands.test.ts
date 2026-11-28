import { expect, it, vi } from "vitest";
import type { Receipt, Session, SessionStatus } from "@blanco/session";
import { createEditor } from "./create-editor";
import { createFakeSession, createTestId } from "./test-fake-session";

function editorFor(session: Session) {
  return createEditor(session, { plugins: [], newId: createTestId() });
}

function historySession(
  options: Parameters<typeof createFakeSession>[0] = {},
  targets: { undo: string | null; redo: string | null } = { undo: "original", redo: "reversed" },
) {
  const fake = createFakeSession(options);
  const session: Session = {
    ...fake.session,
    history: {
      undoTarget: () => targets.undo,
      redoTarget: () => targets.redo,
      subscribe: () => () => undefined,
    },
  };
  return { ...fake, session };
}

it.each(["undo", "redo"] as const)(
  "TASK-20: %s availability uses the matching current session target",
  (action) => {
    const targets = { undo: null, redo: null } as { undo: string | null; redo: string | null };
    const { session, submitted } = historySession({}, targets);
    const editor = editorFor(session);
    const id = `core.history.${action}`;
    expect(editor.availability(id, null)).toEqual({
      available: false,
      reason: `Nothing to ${action}`,
    });
    expect(editor.execute(id, null, "toolbar").ok).toBe(false);
    expect(submitted).toEqual([]);
    targets[action] = "available";
    expect(editor.availability(id, null)).toEqual({ available: true });
    editor.dispose();
  },
);

it.each(["undo", "redo"] as const)(
  "TASK-20: %s submits exactly one operation with the current target and preserves the session receipt",
  async (action) => {
    const targets = { undo: "original", redo: "reversed" };
    const { session } = historySession({}, targets);
    const outcome = action === "undo" ? "applied" : "noop";
    const settlement = {
      ok: true,
      value: {
        seq: 8,
        epoch: 1,
        outcome,
        skipped: outcome === "noop" ? [{ id: "node", field: "pose", reason: "changed" }] : [],
      },
    } as const;
    const receipt: Receipt = {
      txnId: "history-request",
      affected: ["node"],
      local: "volatile",
      settled: Promise.resolve(settlement),
    };
    const submit = vi.fn<Session["submit"]>(() => ({ ok: true, value: receipt }));
    const editor = editorFor({ ...session, submit });
    const id = `core.history.${action}`;
    expect(editor.availability(id, null).available).toBe(true);
    targets[action] = "latest";
    const result = editor.execute(id, null, "keyboard");
    expect(submit.mock.calls).toEqual([
      [[{ op: `history.${action}`, txnId: "latest" }], { description: "Undo" }],
    ]);
    if (!result.ok) throw new Error(result.problem.message);
    expect(result.value.affected).toEqual(receipt.affected);
    expect(result.value.receipt).toBe(receipt);
    expect(await result.value.receipt?.settled).toBe(settlement);
    editor.dispose();
  },
);

it("TASK-20: missing capability or port explains unavailable history and prevents submission", () => {
  const missingPort = createFakeSession();
  const missingCapability = historySession({ capabilities: [] });
  for (const { session, submitted } of [missingPort, missingCapability]) {
    const editor = editorFor(session);
    for (const id of ["core.history.undo", "core.history.redo"]) {
      expect(editor.availability(id, null)).toEqual({
        available: false,
        reason: "This board does not keep history",
      });
      expect(editor.execute(id, null, "toolbar").ok).toBe(false);
    }
    expect(submitted).toEqual([]);
    editor.dispose();
  }
});

it("TASK-20: viewers and read-only sessions cannot submit either history command", () => {
  for (const { session, submitted } of [
    historySession({ role: "viewer" }),
    historySession({ status: { kind: "read-only", reason: "lease" } }),
  ]) {
    const editor = editorFor(session);
    for (const id of ["core.history.undo", "core.history.redo"]) {
      expect(editor.availability(id, null)).toEqual({
        available: false,
        reason: "Session is read-only",
      });
      expect(editor.execute(id, null, "toolbar").ok).toBe(false);
    }
    expect(submitted).toEqual([]);
    editor.dispose();
  }
});

it("TASK-20 ruling: subscribeAvailability notifies on view, session, status, history, plugin changes; cleanup safe twice", async () => {
  let undo: string | null = "a";
  let redo: string | null = null;
  const histListeners = new Set<() => void>();
  let status: SessionStatus = { kind: "online", pending: 0 };
  const statusListeners = new Set<(s: SessionStatus) => void>();
  const fake = createFakeSession();
  const session = {
    ...fake.session,
    history: {
      undoTarget: () => undo,
      redoTarget: () => redo,
      subscribe: (l: () => void) => {
        histListeners.add(l);
        return () => {
          histListeners.delete(l);
        };
      },
    },
    status: () => status,
    subscribeStatus: (l: (s: SessionStatus) => void) => {
      statusListeners.add(l);
      return () => {
        statusListeners.delete(l);
      };
    },
  } as Session;
  const pluginCleanup = vi.fn();
  const plugin = {
    manifest: {
      id: "test.avail",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: [],
      requires: [],
      optional: [],
    },
    activate: () => ({ ok: true as const, value: pluginCleanup }),
  };
  const editor = createEditor(session, { plugins: [plugin], newId: createTestId() });
  const calls: number[] = [];
  const unsub = editor.subscribeAvailability(() => calls.push(calls.length + 1));

  editor.execute("core.select.set", { ids: ["n1"] }, "toolbar");
  await Promise.resolve();
  expect(calls.length).toBe(1);

  fake.emitScene({ ...fake.session.snapshot().scene, nodes: [] });
  await Promise.resolve();
  expect(calls.length).toBe(2);

  status = { kind: "read-only", reason: "lease" };
  for (const l of [...statusListeners]) l(status);
  await Promise.resolve();
  expect(calls.length).toBe(3);

  undo = "b";
  redo = "a";
  for (const l of [...histListeners]) l();
  for (const l of [...histListeners]) l(); // burst coalesced
  await Promise.resolve();
  expect(calls.length).toBe(4);

  editor.dispose(); // plugin unload
  expect(pluginCleanup).toHaveBeenCalledTimes(1);

  unsub();
  unsub(); // safe twice
});
