import { AttributionLine } from "./change-attribution";
import {
  createElement,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { Editor } from "@blanco/editor";
import {
  parseTextKey,
  type Id,
  type JsonValue,
  type NodeTextAddress,
  type Problem,
  type Scene,
  type SceneNode,
} from "@blanco/model";
import { color, size, type as typography } from "@blanco/theme";
import { canWriteWithRole, useBoardContext } from "./board-provider";
import { ConnectionInspector } from "./connection-inspector";
import { CopyDraftText, rejectedOutline } from "./drafts";
import { bindTextInput } from "./text-input";
import { bindRemoteField } from "./remote-field";
import { usePhoneLayout } from "./phone-layout";
import type { PanelProps, PresentationRegistry } from "./contracts";

interface PanelDef {
  readonly id: string;
  readonly appliesTo: (selection: readonly SceneNode[]) => boolean;
  readonly sidebar: (props: PanelProps) => ReactNode;
  readonly sheet: (props: PanelProps) => ReactNode;
  readonly title: string;
}

export type PanelStore = PresentationRegistry & {
  subscribe(listener: () => void): () => void;
  snapshot(): readonly PanelDef[];
};

export function createPanelStore(): PanelStore {
  const panels = new Map<string, PanelDef>();
  const listeners = new Set<() => void>();
  let snap: readonly PanelDef[] = [];
  const emit = () => {
    snap = [...panels.values()];
    for (const l of [...listeners]) l();
  };
  return {
    registerPanel(id, panel) {
      if (panels.has(id)) {
        return {
          ok: false,
          problem: {
            code: "CONFLICT",
            message: `Panel ${id} already registered`,
            requestId: "react",
            retryable: false,
          },
        };
      }
      panels.set(id, {
        id,
        appliesTo: panel.appliesTo,
        sidebar: (props) => createElement(panel.sidebar, props),
        sheet: (props) => createElement(panel.sheet, props),
        title: panel.title,
      });
      emit();
      let done = false;
      return {
        ok: true,
        value: () => {
          if (done) return;
          done = true;
          panels.delete(id);
          emit();
        },
      };
    },
    registerView() {
      // [draft] View registration is not required by TASK-25; return inert cleanup.
      return { ok: true, value: () => undefined };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot() {
      return snap;
    },
  };
}

function usePanelStore(store: PanelStore): readonly PanelDef[] {
  return useSyncExternalStore(
    useCallback((l) => store.subscribe(l), [store]),
    useCallback(() => store.snapshot(), [store]),
    useCallback(() => store.snapshot(), [store]),
  );
}

const fieldStyle: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  minHeight: size["target.desktop"],
  padding: `${String(size.space["1"])}px ${String(size.space["2"])}px`,
  border: `1px solid ${color["border.default"]}`,
  borderRadius: size.radius.sm,
  font: "inherit",
  color: color["text.primary"],
  background: color["surface.panel"],
};
const labelStyle: CSSProperties = {
  display: "grid",
  gap: size.space["1"],
  fontSize: typography.caption.size,
  color: color["text.secondary"],
};
const sectionStyle: CSSProperties = { display: "grid", gap: size.space["2"] };

function problemMessage(problem: Problem): string {
  return problem.message;
}

function hasLockedAncestor(scene: Scene, node: SceneNode): boolean {
  let parentId = node.parentId;
  while (parentId) {
    const parent = scene.nodes.find((n) => n.id === parentId);
    if (!parent) return false;
    if (parent.locked) return true;
    parentId = parent.parentId;
  }
  return false;
}

function useScene(editor: Editor) {
  return useSyncExternalStore(
    useCallback((l) => editor.session.subscribe(l), [editor]),
    useCallback(() => editor.session.snapshot().scene, [editor]),
    useCallback(() => editor.session.snapshot().scene, [editor]),
  );
}
function useView(editor: Editor) {
  return useSyncExternalStore(
    useCallback((l) => editor.subscribeView(l), [editor]),
    useCallback(() => editor.view(), [editor]),
    useCallback(() => editor.view(), [editor]),
  );
}
function writableView(editor: Editor, role: "owner" | "editor" | "commenter" | "viewer"): boolean {
  const status = editor.session.status().kind;
  return (
    canWriteWithRole(role, undefined) &&
    status !== "read-only" &&
    status !== "opening" &&
    status !== "closed"
  );
}

function nodeExists(editor: Editor, id: Id): boolean {
  return editor.session.snapshot().scene.nodes.some((node) => node.id === id);
}

const poseFields = [
  ["x", "X"],
  ["y", "Y"],
  ["w", "W"],
  ["h", "H"],
  ["r", "Rotation"],
] as const;
type PoseKey = (typeof poseFields)[number][0];

function PoseInput({
  field,
  label,
  value,
  writable,
  deletedLabel,
  edit,
}: {
  readonly field: PoseKey;
  readonly label: string;
  readonly value: string;
  readonly writable: boolean;
  readonly deletedLabel: string | undefined;
  readonly edit: (value: string) => void;
}): ReactNode {
  const input = useRef<HTMLInputElement>(null);
  if (!writable && deletedLabel === undefined)
    return (
      <div style={labelStyle}>
        <span>{label}</span>
        <div>{value}</div>
      </div>
    );
  return (
    <label style={labelStyle}>
      <span>{label}</span>
      <input
        ref={input}
        data-blanco-inspector-field={`pose:${field}`}
        readOnly={deletedLabel !== undefined}
        aria-describedby={deletedLabel}
        aria-label={label}
        type="number"
        step="any"
        value={value}
        style={fieldStyle}
        onChange={(event) => {
          edit(event.currentTarget.value);
        }}
      />
      {deletedLabel !== undefined && (
        <CopyDraftText read={() => value} select={() => input.current?.select()} />
      )}
    </label>
  );
}

function PoseEditor({
  editor,
  node,
  writable,
  deletedField,
  deletedLabel,
  readOnlyReason,
}: {
  readonly editor: Editor;
  readonly node: SceneNode;
  readonly writable: boolean;
  readonly deletedField: string | undefined;
  readonly deletedLabel: string;
  readonly readOnlyReason: string | undefined;
}): ReactNode {
  const [draft, setDraft] = useState<Partial<Record<PoseKey, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const dirty = Object.keys(draft).length > 0;
  const valueOf = (key: PoseKey): string =>
    draft[key] ??
    (key === "r"
      ? String(Number(((node.pose.r * 180) / Math.PI).toFixed(6)))
      : String(node.pose[key]));

  const apply = (): void => {
    if (!writable || !dirty) return;
    const current = editor.session.snapshot().scene.nodes.find(({ id }) => id === node.id);
    if (!current) return;
    const pose = { ...current.pose };
    for (const [key] of poseFields) {
      const raw = draft[key];
      if (raw === undefined) continue;
      const number = Number(raw);
      const value = key === "r" ? (number * Math.PI) / 180 : number;
      if (
        raw.trim() === "" ||
        !Number.isFinite(value) ||
        ((key === "w" || key === "h") && value <= 0)
      ) {
        setError("Invalid number");
        return;
      }
      pose[key] = value;
    }
    if (poseFields.every(([key]) => pose[key] === current.pose[key])) {
      setDraft({});
      setError(null);
      return;
    }
    const result = editor.execute("core.node.setPose", { id: current.id, pose }, "host");
    if (!result.ok) {
      setError(problemMessage(result.problem));
      return;
    }
    setDraft({});
    setError(null);
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) setError(problemMessage(settled.problem));
    });
  };

  return (
    <form
      aria-label="Object pose"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: size.space["2"] }}>
        {poseFields.map(([field, label]) => (
          <PoseInput
            key={field}
            field={field}
            label={label}
            value={valueOf(field)}
            writable={writable}
            deletedLabel={deletedField === `pose:${field}` ? deletedLabel : undefined}
            edit={(value) => {
              setDraft((previous) => ({ ...previous, [field]: value }));
              setError(null);
            }}
          />
        ))}
      </div>
      {readOnlyReason && <span role="status">{readOnlyReason}</span>}
      {writable && (
        <button type="submit" style={fieldStyle} disabled={!dirty}>
          Apply
        </button>
      )}
      {error && (
        <span role="status" style={{ color: color["text.danger"] }}>
          {error}
        </span>
      )}
    </form>
  );
}

function TextField({
  editor,
  node,
  textKeyName,
  label,
  writable,
  deletedLabel,
}: {
  editor: Editor;
  node: SceneNode;
  textKeyName: string;
  label: string;
  writable: boolean;
  deletedLabel: string | undefined;
}) {
  const deleted = deletedLabel !== undefined;
  const value = node.texts[textKeyName] ?? "";
  const { presence } = useBoardContext();
  const readonlyField = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement | HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const address: NodeTextAddress | null = useMemo(() => {
    try {
      const parsed = parseTextKey(node.id, textKeyName, "node");
      return "nodeId" in parsed ? parsed : null;
    } catch {
      return null;
    }
  }, [node.id, textKeyName]);
  useLayoutEffect(() => {
    const el = input.current;
    if (!el || !writable || !address || focused) return;
    if (el.value !== value) el.value = value;
  }, [address, focused, value, writable]);
  useLayoutEffect(() => {
    const el = input.current;
    if (!address || deleted) return;
    if (!writable) {
      const target = readonlyField.current;
      return target && presence ? bindRemoteField(target, address, presence) : undefined;
    }
    if (!el) return;
    const binding = editor.session.text(address);
    return bindTextInput(
      el,
      binding,
      () => {
        setFocused(false);
      },
      () => undefined,
      {
        autofocus: false,
        ...(presence ? { presence } : {}),
        isDeleted: () => !!editor.session.drafts && !nodeExists(editor, node.id),
      },
    );
  }, [address, deleted, editor, node.id, presence, writable]);

  if (!writable && !deleted)
    return (
      <div style={labelStyle}>
        <span>{label}</span>
        <div ref={readonlyField}>{value}</div>
      </div>
    );
  if (!address)
    return (
      <div style={labelStyle}>
        <span>{label}</span>
        <div>{value}</div>
      </div>
    );
  return (
    <>
      <label style={labelStyle}>
        <span>{label}</span>
        <textarea
          ref={input as React.RefObject<HTMLTextAreaElement>}
          aria-label={label}
          data-blanco-inspector-field={`text:${textKeyName}`}
          readOnly={deleted}
          aria-describedby={deletedLabel}
          defaultValue={value}
          style={{ ...fieldStyle, minHeight: size["header.height"] }}
          onFocus={() => {
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
        />
      </label>
      {deleted && (
        <CopyDraftText
          read={() => input.current?.value ?? ""}
          select={() => input.current?.select()}
        />
      )}
    </>
  );
}

function UnknownPlaceholder({ node }: { node: SceneNode }) {
  return (
    <div style={sectionStyle}>
      <div role="status">Unknown object type: {node.type}. Raw data preserved read-only.</div>
      <pre
        aria-label="Raw data"
        style={{ ...fieldStyle, minHeight: 0, whiteSpace: "pre-wrap", margin: 0 }}
      >
        {JSON.stringify(node, null, 2)}
      </pre>
    </div>
  );
}

function ScalarPropField({
  editor,
  node,
  propKey,
  value,
  writable,
  deletedLabel,
}: {
  editor: Editor;
  node: SceneNode;
  propKey: string;
  value: string | number | boolean | null;
  writable: boolean;
  deletedLabel: string | undefined;
}) {
  const [error, setError] = useState<string | null>(null);
  const deleted = deletedLabel !== undefined;
  const input = useRef<HTMLInputElement>(null);
  const source = value === null ? "" : String(value);
  if (!writable && !deleted)
    return (
      <div style={labelStyle}>
        <span>{propKey}</span>
        <div>{value === null ? "null" : source}</div>
      </div>
    );
  return (
    <>
      <label style={labelStyle}>
        <span>{propKey}</span>
        <input
          ref={input}
          data-blanco-inspector-field={`prop:${propKey}`}
          readOnly={deleted}
          aria-describedby={deletedLabel}
          aria-label={propKey}
          style={fieldStyle}
          defaultValue={source}
          onChange={() => {
            if (error) setError(null);
          }}
          onBlur={(e) => {
            if (deleted || !nodeExists(editor, node.id)) return;
            const raw = e.currentTarget.value;
            let next: JsonValue;
            if (typeof value === "number") {
              if (raw.trim() === "" || !Number.isFinite(Number(raw))) {
                setError("Invalid number");
                return;
              }
              next = Number(raw);
            } else if (typeof value === "boolean") {
              if (raw !== "true" && raw !== "false") {
                setError("Invalid value");
                return;
              }
              next = raw === "true";
            } else if (value === null) {
              next = raw === "" ? null : raw;
            } else {
              next = raw;
            }
            if (Object.is(next, value)) {
              setError(null);
              return;
            }
            const result = editor.execute(
              "core.field.set",
              { target: "node", id: node.id, path: [propKey], value: next },
              "host",
            );
            if (!result.ok) {
              setError(problemMessage(result.problem));
              return;
            }
            const receipt = result.value.receipt;
            if (receipt) {
              void receipt.settled.then((settled) => {
                if (!settled.ok) setError(problemMessage(settled.problem));
              });
            }
            setError(null);
          }}
        />
        {error ? (
          <span role="status" style={{ color: color["text.danger"] }}>
            {error}
          </span>
        ) : null}
      </label>
      {deleted && (
        <CopyDraftText
          read={() => input.current?.value ?? ""}
          select={() => input.current?.select()}
        />
      )}
    </>
  );
}

function DefaultInspector({
  editor,
  selection,
  role,
  retained,
  dismissDeleted,
}: {
  editor: Editor;
  selection: readonly Id[];
  role: "owner" | "editor" | "commenter" | "viewer";
  retained: { readonly node: SceneNode; readonly field: string } | undefined;
  dismissDeleted: (() => void) | undefined;
}) {
  const scene = useScene(editor);
  const deletedLabel = useId();
  const canWrite = writableView(editor, role);
  const nodes = retained
    ? [retained.node]
    : selection
        .map((id) => scene.nodes.find((n) => n.id === id))
        .filter((n): n is SceneNode => n !== undefined);
  if (nodes.length === 0 && selection.length === 1) {
    const edge = scene.edges.find(({ id }) => id === selection[0]);
    if (edge)
      return (
        <ConnectionInspector
          key={edge.id}
          editor={editor}
          scene={scene}
          edge={edge}
          writable={canWrite}
        />
      );
  }
  if (nodes.length === 0)
    return (
      <div style={{ padding: size.space["4"], color: color["text.secondary"] }}>
        Select an object to inspect
      </div>
    );
  return (
    <div style={{ display: "grid", gap: size.space["4"], padding: size.space["4"] }}>
      {nodes.map((node) => {
        const shape = editor.shape(node.type);
        const title = shape ? shape.accessibleName(node) : node.type;
        const lockedAncestor = hasLockedAncestor(scene, node);
        const nodeWritable = canWrite && !lockedAncestor && !retained;
        return (
          <section
            key={node.id}
            aria-label={`Inspector ${node.id}`}
            data-blanco-inspector-node={node.id}
            style={retained ? { ...sectionStyle, outline: rejectedOutline } : sectionStyle}
          >
            <div style={{ fontWeight: typography.heading.weight }}>{title}</div>
            {retained && <p id={deletedLabel}>Deleted</p>}
            {!shape ? (
              <UnknownPlaceholder node={node} />
            ) : (
              <>
                <PoseEditor
                  editor={editor}
                  node={node}
                  writable={nodeWritable}
                  deletedField={retained?.field}
                  deletedLabel={deletedLabel}
                  readOnlyReason={
                    lockedAncestor ? "Locked by ancestor; unlock ancestor to edit pose." : undefined
                  }
                />
                {Object.keys(node.texts).map((tk) => (
                  <TextField
                    key={tk}
                    editor={editor}
                    node={node}
                    textKeyName={tk}
                    label={tk}
                    writable={nodeWritable}
                    deletedLabel={retained?.field === `text:${tk}` ? deletedLabel : undefined}
                  />
                ))}
                {Object.entries(node.props).map(([k, v]) => {
                  const access = shape.fieldAccess([k]);
                  const scalar =
                    typeof v === "string" ||
                    typeof v === "number" ||
                    typeof v === "boolean" ||
                    v === null;
                  if (scalar) {
                    return (
                      <ScalarPropField
                        key={k}
                        editor={editor}
                        node={node}
                        propKey={k}
                        value={v}
                        writable={nodeWritable && access === "writable"}
                        deletedLabel={retained?.field === `prop:${k}` ? deletedLabel : undefined}
                      />
                    );
                  }
                  return (
                    <div key={k} style={labelStyle}>
                      <span>{k}</span>
                      <div>
                        {access === "command-only" ? "Command-only field" : "Read-only field"}
                      </div>
                    </div>
                  );
                })}
                {canWrite && !retained ? (
                  <button
                    type="button"
                    style={{ ...fieldStyle, cursor: "pointer" }}
                    onClick={() => {
                      editor.execute(
                        "core.lock.set",
                        { ids: [node.id], locked: !node.locked },
                        "host",
                      );
                    }}
                  >
                    {node.locked ? "Unlock" : "Lock"}
                  </button>
                ) : (
                  <div style={labelStyle}>
                    <span>Lock</span>
                    <div>{node.locked ? "Locked" : "Unlocked"}</div>
                  </div>
                )}
              </>
            )}
            {retained && dismissDeleted && (
              <button type="button" onClick={dismissDeleted}>
                Done
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Share the same inspector fields and registered plugin panels across surfaces. */
export function InspectorContent({
  selection,
  surface,
  missingContent,
}: {
  readonly selection: readonly Id[];
  readonly surface: PanelProps["surface"];
  readonly missingContent?: ReactNode;
}): ReactNode {
  const { editor, role, panelStore, attribution } = useBoardContext();
  const scene = useScene(editor);
  const panels = usePanelStore(panelStore);
  const selectedNodes = selection
    .map((id) => scene.nodes.find((n) => n.id === id))
    .filter((n): n is SceneNode => n !== undefined);
  const [focused, setFocused] = useState<{ readonly node: SceneNode; readonly field: string }>();
  const retained =
    focused && !scene.nodes.some(({ id }) => id === focused.node.id) ? focused : undefined;
  const canWrite = writableView(editor, role);
  const match =
    canWrite && !retained && !missingContent
      ? panels.find((p) => p.appliesTo(selectedNodes))
      : undefined;
  const Panel = match?.[surface];
  return (
    <div
      onFocusCapture={(event) => {
        const input = event.target;
        if (
          !editor.session.drafts ||
          retained ||
          !(input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement)
        )
          return;
        const field = input.dataset["blancoInspectorField"];
        const id = input.closest<HTMLElement>("[data-blanco-inspector-node]")?.dataset[
          "blancoInspectorNode"
        ];
        const node = selectedNodes.find((n) => n.id === id);
        if (node && field !== undefined) setFocused({ node, field });
      }}
      onBlurCapture={() => {
        if (focused && nodeExists(editor, focused.node.id)) setFocused(undefined);
      }}
    >
      {surface === "sidebar" && (
        <AttributionLine editor={editor} nodes={selectedNodes} store={attribution} />
      )}
      {Panel ? (
        <Panel editor={editor} selection={selection} surface={surface} />
      ) : missingContent && !retained ? (
        missingContent
      ) : (
        <DefaultInspector
          editor={editor}
          selection={selection}
          role={role}
          retained={retained}
          dismissDeleted={
            surface === "sidebar"
              ? () => {
                  setFocused(undefined);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

export function Inspector({ className }: { readonly className?: string }): ReactNode {
  const { editor } = useBoardContext();
  const { selection } = useView(editor);
  if (usePhoneLayout()) return null;
  return (
    <aside
      className={["blanco-desktop-inspector", className].filter(Boolean).join(" ")}
      aria-label="Inspector"
      style={{
        width: size["inspector.width"],
        borderInlineStart: `1px solid ${color["border.default"]}`,
        background: color["surface.panel"],
        overflow: "auto",
      }}
    >
      <InspectorContent selection={selection} surface="sidebar" />
    </aside>
  );
}
