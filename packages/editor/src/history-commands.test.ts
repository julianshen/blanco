import { expect, it, vi } from "vitest";
import type { Receipt, Session, SessionStatus } from "@blanco/session";
import type { Plugin } from "./contracts";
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

it("TASK-43: camera-only setView does not notify availability listeners; selection, scene, and viewport (when read) do", async () => {
  const fake = createFakeSession();
  const editor = createEditor(fake.session, { plugins: [], newId: createTestId() });
  await Promise.resolve();
  let calls = 0;
  editor.subscribeAvailability(() => {
    calls += 1;
  });

  // Pure translation (pan) must not notify availability listeners
  editor.execute("core.view.pan", { dx: 120, dy: 80 }, "touch");
  await Promise.resolve();
  expect(calls).toBe(0);

  // Selection change notifies
  editor.execute("core.select.set", { ids: ["n1"] }, "toolbar");
  await Promise.resolve();
  expect(calls).toBe(1);

  // Scene change notifies
  fake.emitScene({ ...fake.session.snapshot().scene, nodes: [] });
  await Promise.resolve();
  expect(calls).toBe(2);

  // Viewport change notifies once a command has read viewport geometry
  expect(editor.availability("core.view.fit", { target: "board" }).available).toBe(false);
  editor.setViewport({ width: 800, height: 600 });
  await Promise.resolve();
  expect(calls).toBe(3);
});

it("TASK-43: a command whose availability reads view geometry still updates when the view changes", async () => {
  const fake = createFakeSession();
  const plugin: Plugin = {
    manifest: {
      id: "test.view.avail",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: ["test.view.avail.zoomed"],
      requires: [],
      optional: [],
    },
    activate: (host) => {
      host.registerCommand({
        id: "test.view.avail.zoomed",
        describe: () => "Zoomed only",
        availability: (context) =>
          context.view.camera.zoom > 1
            ? { available: true }
            : { available: false, reason: "Zoom in first" },
        run: () => ({ ok: true, value: { affected: [] } }),
      });
      return { ok: true as const, value: () => undefined };
    },
  };
  const editor = createEditor(fake.session, { plugins: [plugin], newId: createTestId() });
  await Promise.resolve();
  let calls = 0;
  editor.subscribeAvailability(() => {
    calls += 1;
  });

  expect(editor.availability("test.view.avail.zoomed", {})).toEqual({
    available: false,
    reason: "Zoom in first",
  });

  editor.execute("core.view.zoom", { factor: 2, at: { x: 0, y: 0 } }, "toolbar");
  await Promise.resolve();
  expect(calls).toBe(1);
  expect(editor.availability("test.view.avail.zoomed", {})).toEqual({ available: true });
});

it("RV43-02: focus, following, and core.view.previous presence notify on relevant transitions", async () => {
  let status: SessionStatus = { kind: "online", pending: 0 };
  const statusListeners = new Set<(s: SessionStatus) => void>();
  const fake = createFakeSession();
  const session: Session = {
    ...fake.session,
    status: () => status,
    subscribeStatus: (l) => {
      statusListeners.add(l);
      return () => {
        statusListeners.delete(l);
      };
    },
  };
  const plugin: Plugin = {
    manifest: {
      id: "test.rv4302",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: ["test.rv4302.focus", "test.rv4302.follow", "test.rv4302.set"],
      requires: [],
      optional: [],
    },
    activate: (host) => {
      host.registerCommand({
        id: "test.rv4302.focus",
        describe: () => "Focus check",
        availability: (ctx) =>
          ctx.view.focus !== null
            ? { available: true }
            : { available: false, reason: "No text focus" },
        run: () => ({ ok: true, value: { affected: [] } }),
      });
      host.registerCommand({
        id: "test.rv4302.follow",
        describe: () => "Follow check",
        availability: (ctx) =>
          ctx.view.following !== null
            ? { available: true }
            : { available: false, reason: "Not following" },
        run: () => ({ ok: true, value: { affected: [] } }),
      });
      host.registerCommand({
        id: "test.rv4302.set",
        describe: () => "Set view",
        availability: () => ({ available: true }),
        run: (ctx, input) => {
          ctx.setView(input as Parameters<typeof ctx.setView>[0]);
          return { ok: true, value: { affected: [] } };
        },
      });
      return { ok: true as const, value: () => undefined };
    },
  };
  const editor = createEditor(session, { plugins: [plugin], newId: createTestId() });
  await Promise.resolve();

  expect(editor.availability("test.rv4302.focus", {}).available).toBe(false);
  expect(editor.availability("test.rv4302.follow", {}).available).toBe(false);
  expect(editor.availability("core.view.previous", {}).available).toBe(false);

  let calls = 0;
  editor.subscribeAvailability(() => {
    calls += 1;
  });

  editor.execute("test.rv4302.set", { focus: { nodeId: "n1", field: "body" } }, "host");
  await Promise.resolve();
  expect(calls).toBe(1);
  expect(editor.availability("test.rv4302.focus", {}).available).toBe(true);

  editor.execute("test.rv4302.set", { following: "user-2" }, "host");
  await Promise.resolve();
  expect(calls).toBe(2);
  expect(editor.availability("test.rv4302.follow", {}).available).toBe(true);

  // First pan flips previousCamera false -> true
  editor.execute("core.view.pan", { dx: 10, dy: 0 }, "host");
  await Promise.resolve();
  expect(calls).toBe(3);
  expect(editor.availability("core.view.previous", {}).available).toBe(true);

  // Second pan keeps previousCamera true -> true, so no notification
  editor.execute("core.view.pan", { dx: 10, dy: 0 }, "host");
  await Promise.resolve();
  expect(calls).toBe(3);

  // Previous view flips previousCamera true -> false
  editor.execute("core.view.previous", {}, "host");
  await Promise.resolve();
  expect(calls).toBe(4);
  expect(editor.availability("core.view.previous", {}).available).toBe(false);

  // Opening/closed status makes write commands read-only, online restores
  status = { kind: "opening" };
  for (const l of [...statusListeners]) l(status);
  await Promise.resolve();
  expect(editor.availability("core.node.create", { type: "core.sticky" }).available).toBe(false);

  status = { kind: "closed" };
  for (const l of [...statusListeners]) l(status);
  await Promise.resolve();
  expect(editor.availability("core.node.create", { type: "core.sticky" }).available).toBe(false);

  status = { kind: "online", pending: 0 };
  for (const l of [...statusListeners]) l(status);
  await Promise.resolve();
  expect(editor.availability("core.node.create", { type: "core.sticky" }).available).toBe(true);
});

it("RV43-03 & RV43-04: per-evaluation view deps ignore zoom-only pan, drop on unregister, and live register/unregister notify", async () => {
  const fake = createFakeSession();
  let registry!: Parameters<Plugin["activate"]>[0];
  const plugin: Plugin = {
    manifest: {
      id: "test.rv4303",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: ["test.rv4303.shape"],
      commands: ["test.rv4303.zoomOnly", "test.rv4303.translate"],
      requires: [],
      optional: [],
    },
    activate: (host) => {
      registry = host;
      return { ok: true as const, value: () => undefined };
    },
  };
  const editor = createEditor(fake.session, { plugins: [plugin], newId: createTestId() });
  await Promise.resolve();

  let calls = 0;
  editor.subscribeAvailability(() => {
    calls += 1;
  });

  // Live register notifies
  const regZoom = registry.registerCommand({
    id: "test.rv4303.zoomOnly",
    describe: () => "Zoom only",
    availability: (ctx) =>
      ctx.view.camera.zoom > 1 ? { available: true } : { available: false, reason: "Zoom in" },
    run: () => ({ ok: true, value: { affected: [] } }),
  });
  expect(regZoom.ok).toBe(true);
  await Promise.resolve();
  expect(calls).toBe(1);

  // Evaluate zoom-only command; pan (translation only) must NOT notify
  expect(editor.availability("test.rv4303.zoomOnly", {}).available).toBe(false);
  editor.execute("core.view.pan", { dx: 50, dy: 50 }, "touch");
  await Promise.resolve();
  expect(calls).toBe(1);

  // Zoom DOES notify
  editor.execute("core.view.zoom", { factor: 2, at: { x: 0, y: 0 } }, "toolbar");
  await Promise.resolve();
  expect(calls).toBe(2);
  expect(editor.availability("test.rv4303.zoomOnly", {}).available).toBe(true);

  // Register translation reader, query it, then unregister -> notifies and drops its camera deps
  const regTrans = registry.registerCommand({
    id: "test.rv4303.translate",
    describe: () => "Translate reader",
    availability: (ctx) =>
      ctx.view.camera.offsetX > 100 ? { available: true } : { available: false, reason: "Pan" },
    run: () => ({ ok: true, value: { affected: [] } }),
  });
  expect(regTrans.ok).toBe(true);
  await Promise.resolve();
  expect(calls).toBe(3);

  expect(editor.availability("test.rv4303.translate", {}).available).toBe(false);
  if (regTrans.ok) regTrans.value();
  await Promise.resolve();
  expect(calls).toBe(4);
  expect(editor.availability("test.rv4303.translate", {}).available).toBe(false);

  // Panning after translate reader is unregistered must NOT notify
  editor.execute("core.view.pan", { dx: 25, dy: 0 }, "touch");
  await Promise.resolve();
  expect(calls).toBe(4);
});
