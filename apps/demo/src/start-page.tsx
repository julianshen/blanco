import { Input } from "@blanco/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useKeyboardDialog } from "./sheet-viewport";
import { galleryVars } from "./gallery-theme";
import type { BoardRecord } from "@blanco/local";
import type { Id, Result } from "@blanco/model";
import { examples, type Example } from "./examples";
import { boardLink } from "./board-route";
import { OfflineStatus } from "./offline-status";

interface StartPageProps {
  readonly list: () => Promise<{ boards: BoardRecord[]; unavailable: boolean }>;
  readonly create: (example?: Example) => Promise<Result<void>>;
  readonly importFile: (file: File) => Promise<Result<void>>;
  readonly rename: (id: Id, title: string) => Promise<Result<void>>;
  readonly clear: (id: Id) => Promise<Result<void>>;
  readonly exportBoard: (id: Id) => Promise<Result<void>>;
  readonly message?: string;
}

function ExampleCard({
  example,
  disabled,
  open,
}: {
  readonly example: Example;
  readonly disabled: boolean;
  readonly open: () => void;
}): ReactNode {
  return (
    <button type="button" className="example-card" disabled={disabled} onClick={open}>
      <span className="example-preview" data-example={example.id} aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </span>
      <span className="example-copy">
        <strong>{example.name}</strong>
        <span>{example.description}</span>
        {example.id !== "kanban" && <small>Placeholder view</small>}
      </span>
    </button>
  );
}

interface Selection {
  readonly kind: "rename" | "clear";
  readonly board: BoardRecord;
}

function BoardDialog({
  selection,
  dismiss,
  rename,
  clear,
  exportBoard,
}: {
  readonly selection: Selection;
  readonly dismiss: () => void;
  readonly rename: (id: Id, title: string) => Promise<Result<void>>;
  readonly clear: () => Promise<Result<void>>;
  readonly exportBoard: () => Promise<Result<void>>;
}): ReactNode {
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  useKeyboardDialog(selection.kind === "rename" ? dialog : null);
  const [name, setName] = useState(selection.board.title);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (!dialog.current || dialog.current.open) return;
    dialog.current.showModal();
    nameField.current?.select();
  }, []);
  const title = boardTitle(selection.board);
  const run = (action: () => Promise<Result<void>>, close: boolean): void => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    void action()
      .then((result) => {
        if (!result.ok) setProblem(result.problem.message);
        else if (close) dismiss();
      })
      .catch((error: unknown) => {
        setProblem(error instanceof Error ? error.message : "Could not update this board");
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <dialog
      ref={dialog}
      aria-labelledby="board-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) dismiss();
      }}
    >
      <h2 id="board-dialog-title">
        {selection.kind === "rename" ? `Rename ${title}` : `Delete ${title}?`}
      </h2>
      {selection.kind === "rename" ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            run(() => rename(selection.board.boardId, name.trim()), true);
          }}
        >
          <label>
            Board name
            <Input
              ref={nameField}
              name="name"
              value={name}
              maxLength={120}
              required
              onChange={(event) => {
                setName(event.currentTarget.value);
              }}
            />
          </label>
          <div className="gallery-actions dialog-actions">
            <button type="button" disabled={busy} onClick={dismiss}>
              Cancel
            </button>
            <button className="gallery-primary" type="submit" disabled={busy || !name.trim()}>
              Save name
            </button>
          </div>
        </form>
      ) : (
        <>
          <p>
            This permanently removes this board and its saved content from this browser. Other
            boards and the original examples stay available.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              run(exportBoard, false);
            }}
          >
            Save editable file
          </button>
          <div className="gallery-actions dialog-actions">
            <button type="button" disabled={busy} onClick={dismiss}>
              Cancel
            </button>
            <button
              type="button"
              className="gallery-danger"
              disabled={busy}
              onClick={() => {
                run(clear, true);
              }}
            >
              Delete board
            </button>
          </div>
        </>
      )}
      {problem && <p role="alert">{problem}</p>}
    </dialog>
  );
}

function boardTitle(board: BoardRecord): string {
  return board.title || "Untitled board";
}

/** [draft] The local gallery and its board-scoped management dialogs. */
export function StartPage(props: StartPageProps): ReactNode {
  const [boards, setBoards] = useState<BoardRecord[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const { list } = props;
  useEffect(() => {
    let active = true;
    void list().then((result) => {
      if (!active) return;
      setBoards(result.boards);
      setUnavailable(result.unavailable);
    });
    return () => {
      active = false;
    };
  }, [list]);
  const open = (action: () => Promise<Result<void>>): void => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    void action()
      .then((result) => {
        if (!result.ok) setProblem(result.problem.message);
      })
      .catch(() => {
        setProblem("Could not open this board.");
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <div className="gallery" style={galleryVars}>
      <header className="gallery-header">
        <div>
          <span className="gallery-mark" aria-hidden="true">
            b
          </span>{" "}
          Blanco
        </div>
        <OfflineStatus disabled={busy || selection !== null} />
      </header>
      <main className="gallery-main">
        <h1>Start a board</h1>
        <div className="gallery-actions">
          <button
            className="gallery-primary"
            type="button"
            disabled={busy}
            onClick={() => {
              open(() => props.create());
            }}
          >
            Blank board
          </button>
          <label className="gallery-import">
            Import file
            <Input
              type="file"
              aria-label="Import file"
              accept=".blanco"
              disabled={busy}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) open(() => props.importFile(file));
              }}
            />
          </label>
          <a className="gallery-shared-link" href="?shared=1">
            Shared board
          </a>
        </div>
        {(problem || props.message) && (
          <p className="gallery-alert" role="alert">
            {problem || props.message}
          </p>
        )}
        {unavailable && (
          <p className="gallery-alert" role="status">
            <strong>This tab only</strong> · This browser is not keeping boards. Save an editable
            file before closing.
          </p>
        )}
        <section aria-labelledby="your-boards">
          <h2 id="your-boards">Your boards</h2>
          {boards?.length ? (
            <ul className="gallery-boards">
              {boards.map((board) => (
                <li key={board.boardId}>
                  <div>
                    <a href={boardLink(board.boardId)}>{boardTitle(board)}</a>
                    <small>Local · {new Date(board.openedAt).toLocaleDateString()}</small>
                  </div>
                  <div className="gallery-actions">
                    <button
                      type="button"
                      onClick={() => {
                        setSelection({ kind: "rename", board });
                      }}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelection({ kind: "clear", board });
                      }}
                    >
                      Delete board…
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            !unavailable && (
              <p>{boards ? "Boards you create are saved in this browser." : "Opening…"}</p>
            )
          )}
        </section>
        <section aria-labelledby="examples">
          <h2 id="examples">Examples</h2>
          <div className="examples-grid">
            {examples.map((example) => (
              <ExampleCard
                key={example.id}
                example={example}
                disabled={busy}
                open={() => {
                  open(() => props.create(example));
                }}
              />
            ))}
          </div>
        </section>
      </main>
      {selection && (
        <BoardDialog
          selection={selection}
          dismiss={() => {
            setSelection(null);
          }}
          rename={async (id, title) => {
            const result = await props.rename(id, title);
            if (result.ok)
              setBoards(
                (current) =>
                  current?.map((board) => (board.boardId === id ? { ...board, title } : board)) ??
                  null,
              );
            return result;
          }}
          clear={async () => {
            const result = await props.clear(selection.board.boardId);
            if (result.ok)
              setBoards(
                (current) =>
                  current?.filter((board) => board.boardId !== selection.board.boardId) ?? null,
              );
            return result;
          }}
          exportBoard={() => props.exportBoard(selection.board.boardId)}
        />
      )}
    </div>
  );
}
