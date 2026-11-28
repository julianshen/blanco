import {
  collectRuleSet,
  type Camera,
  type Editor,
  type Preview,
  type ToolPointer,
} from "@blanco/editor";
import { writeNativeFile } from "@blanco/export";
import {
  createIndexedDbBackend,
  createLocalAdapter,
  createMemoryBackend,
  webLocksOwnership,
} from "@blanco/local";
import type { Id, JsonValue, Result, Scene, Sha256 } from "@blanco/model";
import { KanbanBoardSurface, kanbanPlugin } from "@blanco/plugin-kanban";
import { Board, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, size } from "@blanco/theme";
import { StrictMode, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { createBoardCatalog, newBoardRecord, type BoardEntry } from "./board-catalog";
import { BoardFiles } from "./board-files";
import { boardIdFromHash, boardLink } from "./board-route";
import { BoardViews } from "./board-views";
import { demoPlugin } from "./drag-tool";
import { examples, type Example } from "./examples";
import {
  decodeArchive,
  fileProblem,
  importedAssets,
  importedBackend,
  normalizeImportedAssetIds,
} from "./imported-boards";
import { saveEditableFile } from "./native-download";
import { OfflineStatus } from "./offline-status";
import { StartPage } from "./start-page";
import "./style.css";
import "./phone.css";

export interface DemoTestHook {
  snapshot(): Scene;
  camera(): Camera;
  selection(): readonly string[];
  execute(commandId: string, input: JsonValue, source?: "toolbar" | "keyboard" | "host"): void;
  writes(): number;
  pointers(): readonly { phase: string; pointer: ToolPointer }[];
  preview(): Preview | null;
  disposeStage(): void;
  delayWrites(): void;
  releaseWrites(): void;
  close(): Promise<void>;
}
declare global {
  interface Window {
    __blancoTest?: DemoTestHook;
  }
}

function emptyScene(id: Id, title: string): Scene {
  return { format: "blanco", version: 1, id, title, nodes: [], edges: [], assets: [] };
}

async function mount(): Promise<void> {
  const container = document.querySelector<HTMLElement>("#root");
  if (!container) throw new Error("Missing demo shell");
  container.style.setProperty("--canvas", color["surface.canvas"]);
  const root = createRoot(container);
  const e2e = import.meta.env.MODE === "e2e";
  let writes = 0;
  let gate: Promise<void> | null = null;
  let release: (() => void) | undefined;
  const pointers: { phase: string; pointer: ToolPointer }[] = [];
  const plugins = [
    demoPlugin(
      e2e
        ? (phase, pointer) => {
            pointers.push({ phase, pointer });
          }
        : undefined,
    ),
    ...examples.map((example) => (example.id === "kanban" ? kanbanPlugin : example.plugin)),
  ];
  const rules = collectRuleSet(plugins);
  if (!rules.ok) throw new Error(rules.problem.message);

  const backend = createIndexedDbBackend({ factory: indexedDB });
  const catalog = createBoardCatalog(indexedDB, backend);
  const temporary = new Map<
    Id,
    BoardEntry & { readonly backend: ReturnType<typeof createMemoryBackend> }
  >();
  let session: Session | null = null;
  let closed = false;
  const isClosed = (): boolean => closed;
  let routing = Promise.resolve();
  let routeVersion = 0;

  const releaseWrites = (): void => {
    release?.();
    gate = null;
  };
  const takeSession = async (): Promise<void> => {
    const previous = session;
    session = null;
    if (previous) {
      releaseWrites();
      await previous.close();
    }
  };
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("hashchange", route);
    root.unmount();
    await takeSession();
  };
  const onPageHide = (): void => {
    void close();
  };

  const entryAt = async (id: Id): Promise<Result<BoardEntry | null>> => {
    const entry = temporary.get(id);
    return entry ? { ok: true, value: entry } : await catalog.entry(id);
  };
  const contentAt = async (entry: BoardEntry) => {
    const loaded = entry.archive ? await decodeArchive(entry.archive) : undefined;
    if (loaded && !loaded.ok) return loaded;
    const id = entry.record.boardId;
    const archive = loaded?.value;
    const base = temporary.get(id)?.backend ?? {
      ...backend,
      async load(boardId: Id) {
        const stored = await backend.load(boardId);
        return stored.ok && stored.value === null
          ? fileProblem("NOT_FOUND", "This board is not in this browser")
          : stored;
      },
    };
    const seeded = importedBackend(
      base,
      id,
      archive ?? {
        scene: emptyScene(id, entry.record.title),
        assets: new Map(),
      },
    );
    return {
      ok: true as const,
      value: {
        archive,
        backend: {
          ...seeded,
          async load(boardId: Id) {
            const result = await seeded.load(boardId);
            if (!result.ok || !result.value || !temporary.has(boardId)) return result;
            return {
              ok: true as const,
              value: {
                ...result.value,
                board: { ...result.value.board, title: entry.record.title },
                scene: { ...result.value.scene, title: entry.record.title },
              },
            };
          },
        },
      },
    };
  };
  const publish = async (entry: BoardEntry): Promise<Result<void>> => {
    const saved = await catalog.create(entry);
    if (!saved.ok) {
      if (saved.problem.code !== "UNAVAILABLE") return saved;
      temporary.set(entry.record.boardId, { ...entry, backend: createMemoryBackend() });
    }
    if (!closed) location.hash = boardLink(entry.record.boardId);
    return { ok: true, value: undefined };
  };
  const create = async (example?: Example): Promise<Result<void>> => {
    const id = crypto.randomUUID();
    if (!example) return publish({ record: newBoardRecord(id, { title: "Untitled board" }) });
    const seed = { ...example.scene, id };
    const file = writeNativeFile(seed, new Map());
    if (!file.ok) return file;
    return publish({
      record: newBoardRecord(id, seed),
      archive: new Blob([new Uint8Array(file.value)]),
    });
  };
  const importFile = async (file: File): Promise<Result<void>> => {
    const archive = await decodeArchive(file);
    if (!archive.ok) return archive;
    const scene = normalizeImportedAssetIds(archive.value.scene);
    let stored: Blob = file;
    if (scene !== archive.value.scene) {
      const encoded = writeNativeFile(scene, archive.value.assets);
      if (!encoded.ok) return encoded;
      stored = new Blob([new Uint8Array(encoded.value)], { type: "application/zip" });
    }
    return publish({
      record: newBoardRecord(crypto.randomUUID(), scene),
      archive: stored,
    });
  };
  const list = async () => {
    const saved = await catalog.list();
    const local = [...temporary.values()].map(({ record }) => record);
    return {
      boards: saved.ok ? [...local, ...saved.value] : local,
      unavailable: !saved.ok,
    };
  };
  const rename = async (id: Id, title: string): Promise<Result<void>> => {
    const entry = temporary.get(id);
    if (!entry) return catalog.rename(id, title);
    temporary.set(id, { ...entry, record: { ...entry.record, title } });
    return { ok: true, value: undefined };
  };
  const clear = async (id: Id): Promise<Result<void>> =>
    temporary.delete(id) ? { ok: true, value: undefined } : await catalog.clear(id);
  const exportBoard = async (id: Id): Promise<Result<void>> => {
    const entry = await entryAt(id);
    if (!entry.ok) return entry;
    if (!entry.value) return fileProblem("NOT_FOUND", "This board is not in this browser");
    const content = await contentAt(entry.value);
    if (!content.ok) return content;
    const saved = await content.value.backend.load(id);
    if (!saved.ok) return saved;
    if (!saved.value) return fileProblem("NOT_FOUND", "This board is not in this browser");
    const bytes = new Map<Sha256, Uint8Array>(content.value.archive?.assets ?? []);
    for (const record of saved.value.assets ?? []) {
      if (!bytes.has(record.sha256)) {
        bytes.set(record.sha256, new Uint8Array(await record.blob.arrayBuffer()));
      }
    }
    return saveEditableFile(saved.value.scene, bytes);
  };
  const start = (message?: string): void => {
    root.render(
      <StrictMode>
        <StartPage
          list={list}
          create={create}
          importFile={importFile}
          rename={rename}
          clear={clear}
          exportBoard={exportBoard}
          {...(message ? { message } : {})}
        />
      </StrictMode>,
    );
  };
  const observe = e2e
    ? (editor: Editor, disposeStage: () => void): (() => void) => {
        const hook: DemoTestHook = {
          snapshot: () => editor.session.snapshot().scene,
          camera: () => editor.view().camera,
          selection: () => editor.view().selection,
          execute(commandId, input, source = "host") {
            editor.execute(commandId, input, source);
          },
          writes: () => writes,
          pointers: () => pointers,
          preview: () => editor.preview(),
          disposeStage,
          delayWrites() {
            gate = new Promise<void>((resolve) => {
              release = resolve;
            });
          },
          releaseWrites,
          close,
        };
        window.__blancoTest = hook;
        return () => {
          if (window.__blancoTest === hook) delete window.__blancoTest;
        };
      }
    : undefined;

  const show = async (id: Id | null, version: number): Promise<void> => {
    await takeSession();
    if (isClosed() || version !== routeVersion) return;
    if (!id) {
      start();
      return;
    }
    const entry = await entryAt(id);
    if (!entry.ok || !entry.value) {
      start(entry.ok ? "This board is not in this browser" : entry.problem.message);
      return;
    }
    const content = await contentAt(entry.value);
    if (!content.ok) {
      start(content.problem.message);
      return;
    }
    const stored = content.value.backend;
    const tabOnly = temporary.has(id);
    const opened = await createLocalAdapter({
      backend: e2e
        ? {
            ...stored,
            async applyTransaction(...args: Parameters<typeof stored.applyTransaction>) {
              writes++;
              if (gate) await gate;
              return stored.applyTransaction(...args);
            },
          }
        : stored,
      rules: rules.value,
      actorId: "demo-user",
      tabId: crypto.randomUUID(),
      ...(!tabOnly && "locks" in navigator
        ? { ownership: webLocksOwnership(navigator.locks) }
        : {}),
      clock: {
        now: () => Date.now(),
        every(ms, run) {
          const id = setInterval(run, ms);
          return () => {
            clearInterval(id);
          };
        },
      },
    }).open({ boardId: id });
    if (!opened.ok) {
      start(opened.problem.message);
      return;
    }
    const local = opened.value;
    if (isClosed() || version !== routeVersion) {
      await local.close();
      return;
    }
    const status = local.status();
    if (status.kind === "local" && status.tabOnly && !tabOnly) {
      await local.close();
      start("Could not open this saved local board. Its saved content is unchanged.");
      return;
    }
    const archive = content.value.archive;
    const assetsSession = archive ? importedAssets(local, archive) : local;
    const volatileStatus = { kind: "local", durable: false, tabOnly: true } as const;
    session = tabOnly
      ? {
          ...assetsSession,
          status: () =>
            assetsSession.status().kind === "closed" ? { kind: "closed" } : volatileStatus,
          subscribeStatus(listener) {
            return assetsSession.subscribeStatus((status) => {
              listener(status.kind === "closed" ? status : volatileStatus);
            });
          },
        }
      : assetsSession;
    const kanban = session
      .snapshot()
      .scene.nodes.find((node) => node.type === "blanco.kanban.board")?.id;
    root.render(
      <StrictMode>
        <BoardViews
          key={id}
          session={session}
          plugins={plugins}
          primary={(viewControl) => (
            <Demo
              observe={observe}
              importFile={importFile}
              viewControl={viewControl}
              {...(kanban ? { kanban } : {})}
            />
          )}
        />
      </StrictMode>,
    );
  };
  const route = (): void => {
    const id = boardIdFromHash(location.hash);
    const version = ++routeVersion;
    routing = routing
      .then(() => show(id, version))
      .catch((error: unknown) => {
        if (!closed && version === routeVersion)
          start(error instanceof Error ? error.message : "Could not open board");
      });
  };

  await catalog.migrate().catch(() => undefined);
  const url = new URL(location.href);
  const legacy = url.searchParams.get("board");
  if (legacy && !url.hash) {
    url.searchParams.delete("board");
    url.hash = boardLink(legacy);
    history.replaceState(null, "", url);
  }
  window.addEventListener("pagehide", onPageHide, { once: true });
  window.addEventListener("hashchange", route);
  route();
}

function InsertImage(): ReactNode {
  const editor = useEditor();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canInsert = editor.session.capabilities.includes("assets");
  if (!canInsert) return null;
  return (
    <section
      aria-label="Insert image"
      style={{
        position: "absolute",
        zIndex: 2,
        bottom: size.space["4"],
        insetInlineStart: size.space["3"],
        display: "grid",
        gap: size.space["1"],
        background: color["surface.panel"],
        borderRadius: size.radius.md,
        padding: size.space["2"],
      }}
    >
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        style={{
          cursor: busy ? "wait" : "pointer",
          minHeight: size["target.min"],
          paddingInline: size.space["3"],
          border: `1px solid ${color["border.default"]}`,
          borderRadius: size.radius.sm,
          background: color["surface.panel"],
          color: color["text.primary"],
          font: "inherit",
        }}
      >
        Insert image
      </button>
      <input
        ref={inputRef}
        type="file"
        aria-label="Insert image file"
        aria-hidden="true"
        tabIndex={-1}
        accept="image/png,image/jpeg,image/webp"
        disabled={busy}
        style={{ display: "none" }}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          setBusy(true);
          setError("");
          void editor.session.assets
            .stage(file, file.name)
            .then((staged) => {
              if (!staged.ok) {
                setError(staged.problem.message);
                return;
              }
              const outcome = editor.execute(
                "core.asset.insert",
                { assetId: staged.value.assetId },
                "toolbar",
              );
              if (!outcome.ok) {
                setError(outcome.problem.message);
                return;
              }
              void outcome.value.receipt?.settled
                .then((settled) => {
                  if (!settled.ok) setError(settled.problem.message);
                })
                .catch((err: unknown) => {
                  setError(err instanceof Error ? err.message : "Could not insert image");
                });
            })
            .catch((err: unknown) => {
              setError(err instanceof Error ? err.message : "Could not read asset bytes");
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      />
      {error && (
        <span role="alert" style={{ color: color["text.danger"] }}>
          {error}
        </span>
      )}
    </section>
  );
}

function Demo({
  observe,
  importFile,
  viewControl,
  kanban,
}: {
  readonly observe: ((editor: Editor, disposeStage: () => void) => () => void) | undefined;
  readonly importFile: (file: File) => Promise<Result<void>>;
  readonly viewControl: ReactNode;
  readonly kanban?: Id;
}): ReactNode {
  const editor = useEditor();
  const [canvasVisible, setCanvasVisible] = useState(true);
  useEffect(() => {
    editor.execute("core.tool.set", { tool: "demo.drag" }, "host");
    return observe?.(editor, () => {
      setCanvasVisible(false);
    });
  }, [editor, observe]);

  const moreActions = (
    <>
      <a href="#">Your boards</a>
      <BoardFiles importFile={importFile} />
    </>
  );
  return (
    <>
      <div className="demo-board-header">
        <Board.Header />
        <OfflineStatus />
      </div>
      <a
        href="#"
        className="board-home"
        style={{
          top: size["header.height"] + size.space["2"],
          left: size.space["3"],
          background: color["surface.panel"],
          color: color["text.link"],
          padding: size.space["2"],
          borderRadius: size.radius.sm,
        }}
      >
        Your boards
      </a>
      <div className="demo-desktop-actions">
        <BoardFiles importFile={importFile} />
      </div>
      {kanban ? (
        <main
          className="kanban-example"
          style={{
            display: "grid",
            gridTemplateColumns: `minmax(0, 1fr) ${String(size["inspector.width"])}px`,
            gap: size.space["4"],
            padding: size.space["4"],
            paddingTop: size["header.height"] + size.space["3"],
            background: color["surface.canvas"],
          }}
        >
          <KanbanBoardSurface editor={editor} boardId={kanban} />
          <Board.Inspector />
          <Board.Phone followSelection moreActions={moreActions} />
        </main>
      ) : (
        <>
          <Board.Toolbar insertActions={<InsertImage />} moreActions={moreActions} />
          <div className="demo-desktop-actions">
            <InsertImage />
          </div>
          <main id="board">{canvasVisible && <Board.Canvas />}</main>
        </>
      )}
      <div className="demo-primary-view-control">{viewControl}</div>
    </>
  );
}

void mount().catch((error: unknown) => {
  const status = document.querySelector("#status");
  if (status) status.textContent = error instanceof Error ? error.message : "Could not open board";
});
