import { Download } from "lucide-react";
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
  type LeaseClaim,
} from "@blanco/local";
import {
  newId,
  type Id,
  type JsonValue,
  type Result,
  type Scene,
  type Sha256,
} from "@blanco/model";
import { Board, useEditor, type GridPreferenceStore } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, font, size } from "@blanco/theme";
import { paintedCamera } from "@blanco/konva";
import { StrictMode, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  createBoardCatalog,
  importedTitle,
  newBoardRecord,
  type BoardEntry,
} from "./board-catalog";
import { selectionPictures, useExportPreferences } from "./export-dialog";
import { BoardFiles } from "./board-files";
import { boardIdFromHash, boardLink } from "./board-route";
import { BoardViews } from "./board-views";
import { demoPlugin } from "./drag-tool";
import { createBoardGrid } from "./grid-preferences";
import { ExampleContents, exampleView, type ExampleView } from "./example-view";
import { demoActorId, examples, type Example } from "./examples";
import {
  decodeArchive,
  fileProblem,
  importedAssets,
  importedBackend,
  normalizeImportedAssetIds,
} from "./imported-boards";
import { InsertImage } from "./insert-image";
import { saveEditableFile, saveSessionEditableFile } from "./native-download";
import { ReloadRefusal, saveError } from "./offline-reload";
import { OfflineProvider, useOfflineMenuEntries } from "./offline-status";
import { StartPage } from "./start-page";
import "./fonts.css";
import "./style.css";
import "./phone.css";

export interface DemoTestHook {
  paintedCameraOffset(): number | undefined;
  snapshot(): Scene;
  camera(): Camera;
  cameraSettled(): boolean;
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
  document.documentElement.style.setProperty("--demo-font-ui", font.ui);
  container.style.setProperty("--canvas", color["surface.canvas"]);
  container.style.setProperty("--board-link-color", color["text.link"]);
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
    ...examples.map(({ plugin }) => plugin),
  ];
  const rules = collectRuleSet(plugins);
  if (!rules.ok) throw new Error(rules.problem.message);

  const entryUrl = new URL(location.href);
  if (entryUrl.searchParams.has("shared") || entryUrl.searchParams.has("server")) {
    const joining = entryUrl.searchParams.has("join");
    entryUrl.searchParams.delete("join");
    entryUrl.hash = "";
    const { SharedBoard } = await import("./shared-board");
    root.render(
      <StrictMode>
        <OfflineProvider board>
          <SharedBoard url={entryUrl} joining={joining} rules={rules.value} plugins={plugins} />
        </OfflineProvider>
      </StrictMode>,
    );
    return;
  }

  const backend = createIndexedDbBackend({ factory: indexedDB });
  const catalog = createBoardCatalog(indexedDB, backend);
  const temporary = new Map<
    Id,
    BoardEntry & {
      readonly backend: ReturnType<typeof createMemoryBackend>;
      readonly gridPreferences: GridPreferenceStore;
    }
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
  const publish = async (entry: BoardEntry, imported = false): Promise<Result<void>> => {
    const memoryTitles = () => [...temporary.values()].map(({ record }) => record.title);
    const saved = await catalog.create(entry, imported ? memoryTitles() : undefined);
    if (!saved.ok) {
      if (saved.problem.code !== "UNAVAILABLE") return saved;
      temporary.set(entry.record.boardId, {
        ...entry,
        record: imported
          ? { ...entry.record, title: importedTitle(entry.record.title, memoryTitles()) }
          : entry.record,
        backend: createMemoryBackend(),
        gridPreferences: createBoardGrid(undefined),
      });
    }
    if (!closed) location.hash = boardLink(entry.record.boardId);
    return { ok: true, value: undefined };
  };
  const create = async (example?: Example): Promise<Result<void>> => {
    const id = newId();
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
    return publish(
      {
        record: newBoardRecord(newId(), scene),
        archive: stored,
      },
      true,
    );
  };
  const list = async () => {
    const saved = await catalog.list();
    const local = [...temporary.values()].map(({ record }) => record);
    return {
      boards: saved.ok ? [...local, ...saved.value] : local,
      unavailable: !saved.ok,
    };
  };
  const rename = async (id: Id, title: string, claim?: LeaseClaim): Promise<Result<void>> => {
    const entry = temporary.get(id);
    if (!entry) return catalog.rename(id, title, claim);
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
    return saveEditableFile({ ...saved.value.scene, title: entry.value.record.title }, bytes);
  };
  const protectTemporaryBoards = (): void => {
    if (temporary.size)
      throw new ReloadRefusal(
        "Export your This tab only boards, then remove them from Your boards before updating.",
      );
  };
  const start = (message?: string): void => {
    root.render(
      <StrictMode>
        <OfflineProvider
          board={false}
          save={() => {
            protectTemporaryBoards();
            return Promise.resolve();
          }}
        >
          <StartPage
            list={list}
            create={create}
            importFile={importFile}
            rename={rename}
            clear={clear}
            exportBoard={exportBoard}
            {...(message ? { message } : {})}
          />
        </OfflineProvider>
      </StrictMode>,
    );
  };
  const observe = e2e
    ? (editor: Editor, disposeStage: () => void): (() => void) => {
        const hook: DemoTestHook = {
          snapshot: () => editor.session.snapshot().scene,
          camera: () => editor.view().camera,
          paintedCameraOffset: () =>
            paintedCamera(document.querySelector<HTMLElement>("[data-blanco-stage]"))?.offsetX,
          cameraSettled: () =>
            document.querySelector<HTMLElement>("[data-blanco-stage]")?.dataset["cameraSettled"] ===
            "true",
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
    // Shared URLs normally replace the document. The browser fixture mounts a real
    // room under the start page's existing coordinator to exercise a late board mount.
    const fixtureServer = e2e && entryUrl.searchParams.get("e2eSharedServer");
    if (fixtureServer) {
      const { SharedBoard } = await import("./shared-board");
      if (isClosed() || version !== routeVersion) return;
      const url = new URL(entryUrl);
      url.searchParams.set("server", fixtureServer);
      url.searchParams.set("room", id);
      root.render(
        <StrictMode>
          <OfflineProvider board>
            <SharedBoard url={url} joining={false} rules={rules.value} plugins={plugins} />
          </OfflineProvider>
        </StrictMode>,
      );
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
    let boardTitle = entry.value.record.title;
    let claim: LeaseClaim | undefined;
    let writing = Promise.resolve();
    let writeFailed = false;
    const writeInOrder = (operation: () => Promise<Result<void>>): Promise<Result<void>> => {
      const result = writing.then(operation);
      writing = result.then(
        (saved) => {
          if (!saved.ok) writeFailed = true;
        },
        () => {
          writeFailed = true;
        },
      );
      return result;
    };
    const opened = await createLocalAdapter({
      backend: {
        ...stored,
        async takeLease(...args) {
          const result = await stored.takeLease(...args);
          if (result.ok && result.value.kind === "acquired") claim = result.value.claim;
          return result;
        },
        applyTransaction(write, lease) {
          if (e2e) writes++;
          return writeInOrder(async () => {
            if (e2e && gate) await gate;
            return stored.applyTransaction(
              {
                ...write,
                board: { ...write.board, title: boardTitle },
                scene: { ...write.scene, title: boardTitle },
              },
              lease,
            );
          });
        },
      },
      rules: rules.value,
      actorId: demoActorId,
      actorName: "You",
      tabId: newId(),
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
    const gridKey = `grid:${id}`;
    const savedGrid = tabOnly ? undefined : await backend.settings.read(gridKey);
    const gridPreferences =
      temporary.get(id)?.gridPreferences ??
      createBoardGrid(savedGrid?.ok ? savedGrid.value : undefined, (grid) => {
        void backend.settings.write(gridKey, {
          ...grid,
        });
      });
    if (isClosed() || version !== routeVersion) {
      await local.close();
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
    const source = session;
    const example = exampleView(source.snapshot().scene);
    root.render(
      <StrictMode>
        <OfflineProvider
          board
          save={async (signal) => {
            protectTemporaryBoards();
            const result = await local.prepareReload?.(signal);
            await writing;
            if (result && !result.ok)
              throw new ReloadRefusal(saveError + " " + result.problem.message);
            if (!result || writeFailed) throw new Error("Local save unavailable");
          }}
        >
          <BoardViews
            boardId={id}
            key={id}
            session={source}
            plugins={plugins}
            example={example}
            gridPreferences={gridPreferences}
            primary={(viewControl, selectTool) => (
              <Demo
                observe={observe}
                importFile={importFile}
                initialTitle={boardTitle}
                rename={(title) =>
                  writeInOrder(async () => {
                    if (!claim && !tabOnly)
                      return fileProblem("CONFLICT", "This board is open in another tab");
                    const result = await rename(id, title, claim);
                    if (result.ok) boardTitle = title;
                    return result;
                  })
                }
                viewControl={viewControl}
                source={source}
                example={example}
                selectTool={selectTool}
              />
            )}
          />
        </OfflineProvider>
      </StrictMode>,
    );
  };
  const route = (): void => {
    const id = boardIdFromHash(location.hash);
    const version = ++routeVersion;
    routing = routing
      .then(() => show(id, version))
      .catch(() => {
        if (!closed && version === routeVersion) start("Could not open this board.");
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

function Demo({
  observe,
  importFile,
  viewControl,
  initialTitle,
  rename,
  source,
  example,
  selectTool,
}: {
  readonly observe: ((editor: Editor, disposeStage: () => void) => () => void) | undefined;
  readonly importFile: (file: File) => Promise<Result<void>>;
  readonly viewControl: {
    readonly id: string;
    readonly label: string;
    readonly onSelect: () => void;
  };
  readonly initialTitle: string;
  readonly rename: (title: string) => Promise<Result<void>>;
  readonly source: Session;
  readonly example: ExampleView;
  readonly selectTool: string;
}): ReactNode {
  const editor = useEditor();
  const offlineEntries = useOfflineMenuEntries();
  const [canvasVisible, setCanvasVisible] = useState(true);
  const [title, setTitle] = useState(initialTitle);
  const [fileAction, setFileAction] = useState<"picture" | "import" | "selection">();
  const exportTrigger = useRef<HTMLButtonElement>(null);
  const exportPreferences = useExportPreferences();
  const fileOpener = useRef<HTMLElement | null>(null);
  const moreTrigger = useRef<HTMLButtonElement>(null);
  const openFileAction = (
    action: "picture" | "import" | "selection",
    trigger = moreTrigger.current,
  ): void => {
    fileOpener.current = trigger;
    setFileAction(action);
  };
  const [fileIssue, setFileIssue] = useState("");
  const saveNative = (): void => {
    setFileIssue("");
    void saveSessionEditableFile(source, title)
      .then((result) => {
        if (!result.ok) setFileIssue(result.problem.message);
      })
      .catch(() => {
        setFileIssue("Could not save this file.");
      });
  };
  useEffect(() => {
    editor.execute("core.tool.set", { tool: selectTool }, "host");
    return observe?.(editor, () => {
      setCanvasVisible(false);
    });
  }, [editor, observe, selectTool]);

  const moreActions = (
    <>
      <a href="#">Your boards</a>
      <BoardFiles
        preferences={exportPreferences}
        importFile={importFile}
        source={source}
        title={title}
      />
    </>
  );
  return (
    <>
      <Board.Header
        moreTriggerRef={moreTrigger}
        leading={
          <a href="#" className="blanco-header-logo" aria-label="Your boards">
            b
          </a>
        }
        title={title}
        onRename={async (name) => {
          const result = await rename(name);
          if (result.ok) setTitle(name);
          return result;
        }}
        selectionPicture={selectionPictures(source, () => {
          openFileAction("selection");
        })}
        moreEntries={[
          ...offlineEntries,
          {
            id: "export-picture",
            label: "Export PNG or SVG",
            onDismiss: () => {
              setFileAction(undefined);
            },
            onSelect: () => {
              openFileAction("picture");
            },
          },
          { id: "export-native", label: "Save editable file", onSelect: saveNative },
          {
            id: "import-native",
            label: "Import .blanco",
            onDismiss: () => {
              setFileAction(undefined);
            },
            onSelect: () => {
              openFileAction("import");
            },
          },
          viewControl,
        ]}
        primaryAction={
          <button
            ref={exportTrigger}
            className="demo-header-primary demo-local-export"
            aria-label="Export"
            type="button"
            onClick={() => {
              if (fileAction === "picture") setFileAction(undefined);
              else openFileAction("picture", exportTrigger.current);
            }}
          >
            <Download
              aria-hidden="true"
              size={size["icon.size"]}
              strokeWidth={size["icon.stroke"]}
            />
            <span>Export</span>
          </button>
        }
        dismissPrimaryPanel={() => {
          setFileAction(undefined);
        }}
      />
      {fileIssue && (
        <p className="demo-header-notice" role="alert">
          {fileIssue}
        </p>
      )}
      <div
        data-blanco-occupied="panel"
        className="demo-header-file-panel"
        data-blanco-header-tools=""
        hidden={!fileAction}
      >
        {fileAction && (
          <BoardFiles
            preferences={exportPreferences}
            key={fileAction}
            importFile={importFile}
            source={source}
            title={title}
            desktop={{
              action: fileAction,
              close: () => {
                setFileAction(undefined);
              },
              restoreFocus: () => {
                const opener = fileOpener.current?.isConnected
                  ? fileOpener.current
                  : exportTrigger.current;
                opener?.focus({ preventScroll: true });
              },
            }}
          />
        )}
      </div>
      <InsertImage>
        {(open) => (
          <ExampleContents
            example={example}
            canvasVisible={canvasVisible}
            primary
            insertImage={open}
            moreActions={moreActions}
          />
        )}
      </InsertImage>
    </>
  );
}

void mount().catch(() => {
  const status = document.querySelector("#status");
  if (status) status.textContent = "Could not open this board.";
});
