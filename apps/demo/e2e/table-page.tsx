import { collectRuleSet, type Editor, type Plugin } from "@blanco/editor";
import { readNativeFile, writeNativeFile } from "@blanco/export";
import { createIndexedDbBackend, createLocalAdapter, webLocksOwnership } from "@blanco/local";
import { newId, type JsonValue, type Op, type Result, type Scene } from "@blanco/model";
import { tablePlugin } from "@blanco/plugin-table";
import { tableEntity } from "@blanco/plugin-table/rules";
import { Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { createSharedAdapter } from "@blanco/shared-client";
import { createAuthority } from "@blanco/shared-client/testing";
import { useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { importedBackend } from "../src/imported-boards";

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

function observe(base: Session) {
  let listeners = 0;
  return {
    listeners: () => listeners,
    session: {
      boardId: base.boardId,
      get role() {
        return base.role;
      },
      get capabilities() {
        return base.capabilities;
      },
      snapshot: () => base.snapshot(),
      status: () => base.status(),
      subscribeStatus: (listener) => base.subscribeStatus(listener),
      submit: (ops, options) => base.submit(ops, options),
      text: (address) => base.text(address),
      assets: base.assets,
      close: () => base.close(),
      ...(base.history ? { history: base.history } : {}),
      ...(base.presence ? { presence: base.presence } : {}),
      ...(base.drafts ? { drafts: base.drafts } : {}),
      ...(base.exportPolicy ? { exportPolicy: base.exportPolicy } : {}),
      subscribe(listener) {
        const stop = base.subscribe(listener);
        let active = true;
        listeners += 1;
        return () => {
          if (!active) return;
          active = false;
          listeners -= 1;
          stop();
        };
      },
    } satisfies Session,
  };
}

type Side = "local" | "shared";
interface TableProbe {
  snapshot(side?: Side): Scene;
  select(id: string, side?: Side): void;
  selection(side: Side): readonly string[];
  execute(command: string, input: JsonValue, side?: Side): Result<void>;
  submit(ops: readonly Op[]): Result<void>;
  point(target: string, portId: string): { x: number; y: number };
  listeners(side: Side): number;
  close(): Promise<void>;
  nativeBytes(): readonly number[];
}

declare global {
  interface Window {
    __tableTest?: TableProbe;
  }
}

function Capture({
  side,
  editors,
}: {
  readonly side: Side;
  readonly editors: Map<Side, Editor>;
}): null {
  const editor = useEditor();
  useEffect(() => {
    editors.set(side, editor);
    return () => {
      editors.delete(side);
    };
  }, [editor, editors, side]);
  return null;
}

function Pane({
  side,
  session,
  plugins,
  editors,
}: {
  readonly side: Side;
  readonly session: Session;
  readonly plugins: readonly Plugin[];
  readonly editors: Map<Side, Editor>;
}): ReactNode {
  return (
    <section
      aria-label={side === "local" ? "Local table editor" : "Shared table editor"}
      style={{ minWidth: 0 }}
    >
      <BoardProvider session={session} plugins={plugins}>
        <Capture side={side} editors={editors} />
        <Board.Header />
        <Board.Toolbar />
        <main style={{ display: "flex", minWidth: 0 }}>
          <div style={{ height: 520, minWidth: 0, flex: 1 }}>
            <Board.Canvas />
          </div>
          <Board.Inspector />
        </main>
      </BoardProvider>
    </section>
  );
}

function Fixture({
  local,
  shared,
  plugins,
  editors,
}: {
  readonly local: Session;
  readonly shared: Session | undefined;
  readonly plugins: readonly Plugin[];
  readonly editors: Map<Side, Editor>;
}): ReactNode {
  const [showLocal, setShowLocal] = useState(true);
  return (
    <>
      {shared && showLocal && (
        <button
          type="button"
          onClick={() => {
            setShowLocal(false);
          }}
        >
          Close local view
        </button>
      )}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: shared && showLocal ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)",
        }}
      >
        {showLocal && <Pane side="local" session={local} plugins={plugins} editors={editors} />}
        {shared && <Pane side="shared" session={shared} plugins={plugins} editors={editors} />}
      </div>
    </>
  );
}

async function mount(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const plugins = params.get("plugin") === "off" ? [] : [tablePlugin];
  const rules = must(collectRuleSet(plugins));
  const response = await fetch("/e2e/fixtures/table.blanco");
  if (!response.ok) throw new Error("Missing table.blanco");
  const archive = must(readNativeFile(new Uint8Array(await response.arrayBuffer())));
  const boardId = archive.scene.id;
  const backend = importedBackend(
    createIndexedDbBackend({ factory: indexedDB, name: "er-table-fixture" }),
    boardId,
    archive,
  );
  const local = observe(
    must(
      await createLocalAdapter({
        backend,
        rules,
        actorId: "table-local",
        tabId: newId(),
        ownership: webLocksOwnership(navigator.locks),
        clock: {
          now: Date.now,
          every(ms, run) {
            const id = window.setInterval(run, ms);
            return () => {
              window.clearInterval(id);
            };
          },
        },
      }).open({ boardId }),
    ),
  );
  const authority = params.has("paired") ? createAuthority(archive.scene, rules) : undefined;
  const shared = authority
    ? observe(must(await createSharedAdapter(authority.options("table-shared")).open({ boardId })))
    : undefined;
  await authority?.flush();
  const interval = authority
    ? window.setInterval(() => {
        void authority.flush();
      }, 20)
    : undefined;
  const editors = new Map<Side, Editor>();
  function editor(side: Side): Editor {
    const view = editors.get(side);
    if (!view) throw new Error(`Missing ${side} editor`);
    return view;
  }
  const accepted = <T,>(result: Result<T>): Result<void> =>
    result.ok ? { ok: true, value: undefined } : result;

  window.__tableTest = {
    snapshot: (side = "local") => editor(side).session.snapshot().scene,
    select(id, side = "local") {
      must(editor(side).execute("core.select.set", { ids: [id] }, "host"));
    },
    selection: (side) => editor(side).view().selection,
    execute: (command, input, side = "local") =>
      accepted(editor(side).execute(command, input, "host")),
    submit: (ops) => accepted(local.session.submit(ops, undefined)),
    point(target, portId) {
      const current = editor("local");
      const node = current.session.snapshot().scene.nodes.find(({ id }) => id === target);
      const port = node && tableEntity.geometry.ports(node).find(({ id }) => id === portId);
      if (!node || !port) throw new Error(`Missing port ${portId}`);
      const camera = current.view().camera;
      return {
        x: (node.pose.x + port.at.x) * camera.zoom + camera.offsetX,
        y: (node.pose.y + port.at.y) * camera.zoom + camera.offsetY,
      };
    },
    listeners: (side) => (side === "local" ? local : shared)?.listeners() ?? 0,
    close: () => local.session.close(),
    nativeBytes: () => Array.from(must(writeNativeFile(local.session.snapshot().scene, new Map()))),
  };
  window.addEventListener(
    "pagehide",
    () => {
      window.clearInterval(interval);
      void local.session.close();
      void shared?.session.close();
    },
    { once: true },
  );
  const root = document.getElementById("root");
  if (!root) throw new Error("Missing table fixture root");
  createRoot(root).render(
    <Fixture local={local.session} shared={shared?.session} plugins={plugins} editors={editors} />,
  );
}

void mount().catch((error: unknown) => {
  document.body.textContent = error instanceof Error ? error.message : String(error);
});
