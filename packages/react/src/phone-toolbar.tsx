import type { Editor } from "@blanco/editor";
import type { Id, JsonValue, Scene } from "@blanco/model";
import { size } from "@blanco/theme";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useBoardContext } from "./board-provider";
import type { PhoneInteraction, PhoneMenu } from "./phone-interaction";
import { usePhoneLayout } from "./phone-layout";
import { PhoneSheet } from "./phone-sheet";
import { ObjectList } from "./panels";

export interface PhoneToolbarProps {
  readonly className?: string;
  readonly insertActions?: ReactNode;
  readonly moreActions?: ReactNode;
  /** Use a host's object selection and omit actions that require a canvas. */
  readonly followSelection?: boolean;
}

interface VisualArea {
  readonly height: number;
  readonly bottom: number;
}

function measureViewport(): VisualArea {
  const view = window.visualViewport;
  return {
    height: view?.height ?? window.innerHeight,
    bottom: view ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0,
  };
}

function useVisualArea(): VisualArea {
  const [area, setArea] = useState(measureViewport);
  useEffect(() => {
    const viewport = window.visualViewport;
    const onChange = (): void => {
      setArea(measureViewport());
    };
    viewport?.addEventListener("resize", onChange);
    viewport?.addEventListener("scroll", onChange);
    window.addEventListener("resize", onChange);
    return () => {
      viewport?.removeEventListener("resize", onChange);
      viewport?.removeEventListener("scroll", onChange);
      window.removeEventListener("resize", onChange);
    };
  }, []);
  return area;
}

function useAvailabilityVersion(editor: Editor): number {
  const version = useRef(0);
  return useSyncExternalStore(
    useCallback(
      (listener) =>
        editor.subscribeAvailability(() => {
          version.current += 1;
          listener();
        }),
      [editor],
    ),
    () => version.current,
  );
}

function PhoneActionButton({
  reason,
  children,
  ...props
}: {
  readonly reason?: string | undefined;
  readonly children: ReactNode;
} & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "disabled" | "title" | "aria-describedby"
>): ReactNode {
  const reasonId = useId();
  return (
    <>
      <button
        {...props}
        type="button"
        disabled={reason !== undefined}
        title={reason}
        aria-describedby={reason !== undefined ? reasonId : undefined}
      >
        {children}
      </button>
      {reason !== undefined && (
        <span id={reasonId} hidden>
          {reason}
        </span>
      )}
    </>
  );
}

const titles: Readonly<Record<PhoneMenu, string>> = {
  insert: "Insert",
  more: "More",
  arrange: "Arrange",
  objects: "Object list",
  search: "Search",
  ports: "Choose port",
};

function Menu({
  menu,
  editor,
  phone,
  scene,
  ids,
  writeReason,
  availVersion,
  canvasTools,
  create,
  run,
  focusBoard,
  insertActions,
  moreActions,
}: {
  readonly menu: PhoneMenu;
  readonly editor: Editor;
  readonly phone: PhoneInteraction;
  readonly scene: Scene;
  readonly ids: Id[];
  readonly writeReason: string | undefined;
  readonly availVersion: number;
  readonly canvasTools: boolean;
  readonly create: (type: string) => void;
  readonly run: (id: string, input: JsonValue) => boolean;
  readonly focusBoard: () => void;
  readonly insertActions: ReactNode;
  readonly moreActions: ReactNode;
}): ReactNode {
  const [query, setQuery] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [menu]);
  const { value: moreAvailability } = useMemo(
    () => ({
      version: availVersion,
      value:
        menu === "more"
          ? {
              undo: editor.availability("core.history.undo", {}),
              redo: editor.availability("core.history.redo", {}),
              fit: canvasTools
                ? editor.availability("core.view.fit", { target: "board" })
                : { available: false as const, reason: "Canvas unavailable" },
            }
          : null,
    }),
    [availVersion, canvasTools, editor, menu],
  );
  const openObject = (): void => {
    const id = editor.view().selection[0];
    if (id) phone.inspect(id);
  };
  const insertable = [
    ["core.rect", "Rectangle"],
    ["core.ellipse", "Ellipse"],
    ["core.diamond", "Diamond"],
    ["core.section", "Section"],
  ] as const;
  let entries: ReactNode;
  switch (menu) {
    case "insert":
      entries = (
        <>
          {insertable.map(([type, label]) => (
            <PhoneActionButton
              key={type}
              reason={writeReason}
              onClick={() => {
                create(type);
              }}
            >
              {label}
            </PhoneActionButton>
          ))}
          <PhoneActionButton
            reason={writeReason}
            onClick={() => {
              phone.mode("connect");
              focusBoard();
            }}
          >
            Connector
          </PhoneActionButton>
          {insertActions}
        </>
      );
      break;
    case "more":
      entries = (
        <>
          {(["Undo", "Redo"] as const).map((label) => {
            const id = `core.history.${label.toLowerCase()}`;
            const status = label === "Undo" ? moreAvailability?.undo : moreAvailability?.redo;
            const reason = status && !status.available ? status.reason : undefined;
            return (
              <PhoneActionButton
                key={id}
                reason={reason}
                onClick={() => {
                  if (run(id, {})) phone.update({ menu: null });
                }}
              >
                {label}
              </PhoneActionButton>
            );
          })}
          {canvasTools && (
            <button
              type="button"
              onClick={() => {
                phone.mode("multiple");
                focusBoard();
              }}
            >
              Select multiple
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              phone.update({ menu: "search" });
            }}
          >
            Search
          </button>
          <button
            type="button"
            onClick={() => {
              phone.update({ menu: "objects" });
            }}
          >
            Object list
          </button>
          {canvasTools && (
            <div className="blanco-phone-camera" role="group" aria-label="Camera">
              <PhoneActionButton
                reason={
                  moreAvailability?.fit && !moreAvailability.fit.available
                    ? moreAvailability.fit.reason
                    : undefined
                }
                onClick={() => {
                  if (run("core.view.fit", { target: "board" })) phone.update({ menu: null });
                }}
              >
                Fit board
              </PhoneActionButton>
              {[
                { label: "Pan left", dx: size["target.min"], dy: 0 },
                { label: "Pan right", dx: -size["target.min"], dy: 0 },
                { label: "Pan up", dx: 0, dy: size["target.min"] },
                { label: "Pan down", dx: 0, dy: -size["target.min"] },
              ].map(({ label, dx, dy }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    run("core.view.pan", { dx, dy });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {editor.view().groupPath.length > 0 && (
            <button
              type="button"
              onClick={() => {
                run("core.group.exit", {});
                phone.update({ menu: null });
              }}
            >
              Exit group
            </button>
          )}
          {moreActions}
        </>
      );
      break;
    case "arrange":
      entries = (
        <>
          <button
            type="button"
            disabled={!editor.availability("core.arrange.align", { ids, mode: "left" }).available}
            onClick={() => {
              if (run("core.arrange.align", { ids, mode: "left" })) phone.update({ menu: null });
            }}
          >
            Align left
          </button>
          <button
            type="button"
            disabled={!editor.availability("core.group.create", { ids }).available}
            onClick={() => {
              if (run("core.group.create", { ids })) phone.update({ menu: null });
            }}
          >
            Group
          </button>
        </>
      );
      break;
    case "objects":
      entries = (
        <div
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest("[role='option']"))
              openObject();
          }}
          onKeyDown={(event) => {
            if (event.defaultPrevented && (event.key === "Enter" || event.key === " "))
              openObject();
          }}
        >
          <ObjectList />
        </div>
      );
      break;
    case "search":
      entries = (
        <>
          <input
            aria-label="Search objects"
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.currentTarget.value);
            }}
          />
          {scene.nodes
            .map((node) => ({
              id: node.id,
              name: editor.shape(node.type)?.accessibleName(node) ?? node.type,
            }))
            .filter(({ name }) => name.toLowerCase().includes(query.toLowerCase()))
            .map(({ id, name }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  phone.inspect(id);
                }}
              >
                {name}
              </button>
            ))}
        </>
      );
      break;
    case "ports":
      entries = phone.read().ports.map(({ id, title, endpoint }) => (
        <button
          key={id}
          type="button"
          onClick={() => {
            phone.choosePort(endpoint);
            focusBoard();
          }}
        >
          {title}
        </button>
      ));
      break;
  }
  return (
    <section
      className="blanco-phone-sheet"
      role="dialog"
      aria-label={titles[menu]}
      data-height="half"
    >
      <header className="blanco-phone-sheet-title">
        <button
          type="button"
          onClick={() => {
            phone.back();
            if (!phone.read().menu) focusBoard();
          }}
        >
          Back
        </button>
        <h2 ref={heading} tabIndex={-1}>
          {titles[menu]}
        </h2>
      </header>
      <div className="blanco-phone-body blanco-phone-menu">{entries}</div>
    </section>
  );
}

function PhoneTools({
  className,
  insertActions,
  moreActions,
  followSelection,
}: PhoneToolbarProps): ReactNode {
  const { editor, phone } = useBoardContext();
  const state = useSyncExternalStore(phone.subscribe, phone.read, phone.read);
  const selectionIds = useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    useCallback(() => editor.view().selection, [editor]),
  );
  const scene = useSyncExternalStore(
    useCallback((listener) => editor.session.subscribe(listener), [editor]),
    useCallback(() => editor.session.snapshot().scene, [editor]),
  );
  const availVersion = useAvailabilityVersion(editor);
  const { value: stickyAvailability } = useMemo(
    () => ({
      version: availVersion,
      value: editor.availability("core.node.create", { type: "core.sticky" }),
    }),
    [availVersion, editor],
  );
  const writable = stickyAvailability.available;
  const writeReason = stickyAvailability.available ? undefined : stickyAvailability.reason;
  const root = useRef<HTMLDivElement>(null);
  const area = useVisualArea();
  const keyboard = area.bottom > 0 && area.height < window.innerHeight;
  const style = {
    "--phone-visual-height": `${String(area.height)}px`,
    "--phone-keyboard": `${String(area.bottom)}px`,
  } as CSSProperties;
  const stage = (): HTMLElement | null | undefined =>
    root.current?.closest("[data-blanco-board]")?.querySelector<HTMLElement>("[data-blanco-stage]");
  const focusBoard = (): void => {
    const target = stage() ?? root.current?.querySelector<HTMLElement>(".blanco-phone-bar button");
    target?.focus({ preventScroll: true });
  };
  const run = (id: string, input: JsonValue): boolean => {
    const result = editor.execute(id, input, "touch");
    if (!result.ok) {
      phone.report(result.problem);
      return false;
    }
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) phone.report(settled.problem);
    });
    return true;
  };
  const create = (type: string): void => {
    phone.create(type, stage());
  };
  const selection = selectionIds[0];
  useEffect(() => {
    if (
      followSelection &&
      state.mode === "select" &&
      selectionIds.length === 1 &&
      selection &&
      selection !== state.target
    )
      phone.inspect(selection);
  }, [followSelection, phone, selection, state.mode, state.target, selectionIds.length]);
  const ids = selectionIds.filter((id) => scene.nodes.some((node) => node.id === id));
  const { value: multipleAvailability } = useMemo(
    () => ({
      version: availVersion,
      value:
        state.mode === "multiple"
          ? {
              duplicate: editor.availability("core.node.duplicate", { ids }),
              delete: editor.availability("core.node.delete", { ids }),
            }
          : null,
    }),
    [availVersion, editor, ids, state.mode],
  );
  const node = scene.nodes.find((candidate) => candidate.id === state.target);
  return (
    <div
      className={["blanco-phone", className].filter(Boolean).join(" ")}
      ref={root}
      style={style}
      data-keyboard={keyboard}
    >
      {state.message && (
        <output className="blanco-phone-message" aria-label="Phone board feedback">
          {state.message}
        </output>
      )}
      {state.mode === "connect" ? (
        <div className="blanco-phone-bar" role="toolbar" aria-label="Connector tools">
          <button
            type="button"
            onClick={() => {
              phone.back();
              focusBoard();
            }}
          >
            Back
          </button>
          <span role="status">{state.source ? "Tap the target" : "Tap the source"}</span>
        </div>
      ) : state.mode === "multiple" ? (
        <div className="blanco-phone-bar" role="toolbar" aria-label="Selection tools">
          <span>{String(selectionIds.length)} selected</span>
          <button
            type="button"
            onClick={() => {
              phone.mode("select");
              focusBoard();
            }}
          >
            Done
          </button>
          {writable && (
            <>
              <button
                type="button"
                disabled={ids.length < 2}
                onClick={() => {
                  phone.update({ menu: "arrange" });
                }}
              >
                Arrange
              </button>
              <PhoneActionButton
                reason={
                  multipleAvailability?.duplicate && !multipleAvailability.duplicate.available
                    ? multipleAvailability.duplicate.reason
                    : undefined
                }
                onClick={() => {
                  run("core.node.duplicate", { ids });
                }}
              >
                Duplicate
              </PhoneActionButton>
              <PhoneActionButton
                reason={
                  multipleAvailability?.delete && !multipleAvailability.delete.available
                    ? multipleAvailability.delete.reason
                    : undefined
                }
                onClick={() => {
                  run("core.node.delete", { ids });
                }}
              >
                Delete
              </PhoneActionButton>
            </>
          )}
        </div>
      ) : (
        <div className="blanco-phone-bar" role="toolbar" aria-label="Phone tools">
          {!followSelection && (
            <button
              type="button"
              aria-pressed={state.mode === "pan"}
              onClick={() => {
                phone.mode(state.mode === "pan" ? "select" : "pan");
              }}
            >
              <span aria-hidden="true">{state.mode === "pan" ? "✥" : "↖"}</span>
              {state.mode === "pan" ? "Pan" : "Select"}
            </button>
          )}
          {writable && !followSelection && (
            <>
              <button
                type="button"
                aria-label="Sticky"
                onClick={() => {
                  create("core.sticky");
                }}
              >
                <span aria-hidden="true">▤</span>Sticky
              </button>
              <button
                type="button"
                aria-label="Text"
                onClick={() => {
                  create("core.text");
                }}
              >
                <span aria-hidden="true">T</span>Text
              </button>
              <button
                type="button"
                aria-expanded={state.menu === "insert"}
                onClick={() => {
                  phone.update({ menu: state.menu === "insert" ? null : "insert" });
                }}
              >
                <span aria-hidden="true">+</span>Insert
              </button>
            </>
          )}
          <button
            type="button"
            aria-expanded={state.menu === "more"}
            onClick={() => {
              phone.update({ menu: state.menu === "more" ? null : "more" });
            }}
          >
            <span aria-hidden="true">⋯</span>More
          </button>
        </div>
      )}
      {state.target && (
        <PhoneSheet
          key={state.target}
          phone={phone}
          editor={editor}
          target={state.target}
          node={node}
          keyboard={keyboard}
          viewportHeight={area.height}
          hidden={state.menu !== null}
          restoreFocus={focusBoard}
        />
      )}
      {state.menu && (
        <Menu
          menu={state.menu}
          editor={editor}
          phone={phone}
          scene={scene}
          ids={ids}
          writeReason={writeReason}
          availVersion={availVersion}
          canvasTools={!followSelection}
          create={create}
          run={run}
          focusBoard={focusBoard}
          insertActions={insertActions}
          moreActions={moreActions}
        />
      )}
    </div>
  );
}

/** Default phone chrome for a host that supplies its own canvas or desktop toolbar. */
export function PhoneToolbar(props: PhoneToolbarProps): ReactNode {
  return usePhoneLayout() ? <PhoneTools {...props} /> : null;
}
