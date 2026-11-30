import { AttributionLine } from "./change-attribution";
import {
  createElement,
  useCallback,
  useEffect,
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
  compareOrder,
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
function writableView(
  editor: Editor,
  role: "owner" | "editor" | "commenter" | "viewer" | undefined,
): boolean {
  const status = editor.session.status().kind;
  return (
    canWriteWithRole(editor.session.role, role) &&
    status !== "read-only" &&
    status !== "opening" &&
    status !== "closed"
  );
}

function nodeExists(editor: Editor, id: Id): boolean {
  return editor.session.snapshot().scene.nodes.some((node) => node.id === id);
}

function PoseField({
  node,
  field,
  label,
  writable,
  deletedLabel,
  editor,
  readOnlyReason,
}: {
  node: SceneNode;
  field: "x" | "y" | "w" | "h" | "r";
  label: string;
  writable: boolean;
  deletedLabel: string | undefined;
  editor: Editor;
  readOnlyReason?: string | undefined;
}) {
  const deleted = deletedLabel !== undefined;
  const input = useRef<HTMLInputElement>(null);
  const source =
    field === "r"
      ? String(Number(((node.pose.r * 180) / Math.PI).toFixed(6)))
      : String(node.pose[field]);
  const [draft, setDraft] = useState(source);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!focused && !deleted) {
      setDraft(source);
      setDirty(false);
      if (!error) setError(null);
    }
  }, [source, focused, error, deleted]);

  const submitPose = (nextPose: SceneNode["pose"]) => {
    // [draft] TASK-27 will add core.node.setPose; keep pose write path behind one function.
    const result = editor.session.submit(
      [
        {
          op: "node.place",
          id: node.id,
          parentId: node.parentId,
          order: node.order,
          pose: nextPose,
        },
      ],
      { description: "Inspector pose" },
    );
    if (!result.ok) {
      setError(problemMessage(result.problem));
      return;
    }
    void result.value.settled.then((settled) => {
      if (!settled.ok) setError(problemMessage(settled.problem));
    });
  };

  if (!writable && !deleted)
    return (
      <div style={labelStyle}>
        <span>{label}</span>
        <div>{source}</div>
        {readOnlyReason ? (
          <span role="status" style={{ color: color["text.secondary"] }}>
            {readOnlyReason}
          </span>
        ) : null}
      </div>
    );
  return (
    <>
      <label style={labelStyle}>
        <span>{label}</span>
        <input
          ref={input}
          data-blanco-inspector-field={`pose:${field}`}
          readOnly={deleted}
          aria-describedby={deletedLabel}
          aria-label={label}
          type="number"
          value={draft}
          style={fieldStyle}
          onFocus={() => {
            setFocused(true);
          }}
          onChange={(e) => {
            setDraft(e.currentTarget.value);
            setDirty(true);
          }}
          onBlur={() => {
            setFocused(false);
            if (!dirty || deleted || !nodeExists(editor, node.id)) return;
            if (draft.trim() === "") {
              setError("Invalid number");
              return;
            }
            const n = Number(draft);
            if (
              !Number.isFinite(n) ||
              (field === "r" ? false : n <= 0 && (field === "w" || field === "h"))
            ) {
              setError("Invalid number");
              return;
            }
            const pose = { ...node.pose, [field]: field === "r" ? (n * Math.PI) / 180 : n };
            if (
              pose.w <= 0 ||
              pose.h <= 0 ||
              !Number.isFinite(pose.x) ||
              !Number.isFinite(pose.y) ||
              !Number.isFinite(pose.r)
            ) {
              setError("Invalid number");
              return;
            }
            if (
              pose.x === node.pose.x &&
              pose.y === node.pose.y &&
              pose.w === node.pose.w &&
              pose.h === node.pose.h &&
              pose.r === node.pose.r
            ) {
              setError(null);
              setDirty(false);
              return;
            }
            setError(null);
            setDirty(false);
            submitPose(pose);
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
  role: "owner" | "editor" | "commenter" | "viewer" | undefined;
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
                <div
                  style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: size.space["2"] }}
                >
                  <PoseField
                    editor={editor}
                    node={node}
                    field="x"
                    label="X"
                    writable={nodeWritable}
                    deletedLabel={retained?.field === "pose:x" ? deletedLabel : undefined}
                    {...(lockedAncestor
                      ? { readOnlyReason: "Locked by ancestor; unlock ancestor to edit pose." }
                      : {})}
                  />
                  <PoseField
                    editor={editor}
                    node={node}
                    field="y"
                    label="Y"
                    writable={nodeWritable}
                    deletedLabel={retained?.field === "pose:y" ? deletedLabel : undefined}
                    {...(lockedAncestor
                      ? { readOnlyReason: "Locked by ancestor; unlock ancestor to edit pose." }
                      : {})}
                  />
                  <PoseField
                    editor={editor}
                    node={node}
                    field="w"
                    label="W"
                    writable={nodeWritable}
                    deletedLabel={retained?.field === "pose:w" ? deletedLabel : undefined}
                    {...(lockedAncestor
                      ? { readOnlyReason: "Locked by ancestor; unlock ancestor to edit pose." }
                      : {})}
                  />
                  <PoseField
                    editor={editor}
                    node={node}
                    field="h"
                    label="H"
                    writable={nodeWritable}
                    deletedLabel={retained?.field === "pose:h" ? deletedLabel : undefined}
                    {...(lockedAncestor
                      ? { readOnlyReason: "Locked by ancestor; unlock ancestor to edit pose." }
                      : {})}
                  />
                  <PoseField
                    editor={editor}
                    node={node}
                    field="r"
                    label="Rotation"
                    writable={nodeWritable}
                    deletedLabel={retained?.field === "pose:r" ? deletedLabel : undefined}
                    {...(lockedAncestor
                      ? { readOnlyReason: "Locked by ancestor; unlock ancestor to edit pose." }
                      : {})}
                  />
                </div>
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

interface ListItem {
  id: Id;
  label: string;
  depth: number;
  kind: "section" | "object";
  type: string;
}

function buildList(nodes: readonly SceneNode[], editor: Editor): ListItem[] {
  const byParent = new Map<string | null, SceneNode[]>();
  for (const n of nodes) {
    const k = n.parentId;
    const arr = byParent.get(k) ?? [];
    arr.push(n);
    byParent.set(k, arr);
  }
  for (const arr of byParent.values()) arr.sort(compareOrder);
  const walk = (parentId: string | null, depth: number, out: ListItem[]) => {
    for (const n of byParent.get(parentId) ?? []) {
      const shape = editor.shape(n.type);
      const label = shape ? shape.accessibleName(n) : n.type;
      out.push({
        id: n.id,
        label,
        depth,
        kind: n.type === "core.section" ? "section" : "object",
        type: n.type,
      });
      walk(n.id, depth + 1, out);
    }
  };
  const out: ListItem[] = [];
  walk(null, 0, out);
  return out;
}

export function ObjectList({ className }: { readonly className?: string }): ReactNode {
  const { editor } = useBoardContext();
  const scene = useScene(editor);
  const view = useView(editor);
  const items = useMemo(() => buildList(scene.nodes, editor), [scene.nodes, editor]);
  const [focusId, setFocusId] = useState<Id | null>(null);
  const refs = useRef(new Map<Id, HTMLButtonElement>());

  useEffect(() => {
    if (items.length === 0) {
      if (focusId !== null) setFocusId(null);
      return;
    }
    if (focusId && items.some((i) => i.id === focusId)) return;
    const selected = items.find((i) => view.selection.includes(i.id));
    setFocusId(selected?.id ?? items[0]?.id ?? null);
  }, [focusId, items, view.selection]);

  const focusIndex = Math.max(
    0,
    items.findIndex((i) => i.id === focusId),
  );

  return (
    <nav
      className={className}
      aria-label="Objects"
      style={{
        width: size["inspector.width"],
        borderInlineStart: `1px solid ${color["border.default"]}`,
        background: color["surface.panel"],
        overflow: "auto",
      }}
    >
      <div role="listbox" aria-label="Object list" style={{ display: "grid" }}>
        {items.map((item, i) => {
          const selected = view.selection.includes(item.id);
          const isFocus = item.id === (focusId ?? items[focusIndex]?.id);
          return (
            <button
              key={item.id}
              ref={(el) => {
                if (el) refs.current.set(item.id, el);
                else refs.current.delete(item.id);
              }}
              role="option"
              aria-selected={selected}
              aria-label={`${item.kind === "section" ? "Section" : item.type}: ${item.label}`}
              aria-description={`Item ${String(i + 1)} of ${String(items.length)}`}
              tabIndex={isFocus ? 0 : -1}
              style={{
                textAlign: "start",
                padding: `${String(size.space["2"])}px ${String(size.space["3"])}px`,
                paddingInlineStart: size.space["3"] + item.depth * size.space["4"],
                border: 0,
                background: selected ? color["surface.primarySubtle"] : "transparent",
                color: color["text.primary"],
                font: "inherit",
                cursor: "pointer",
                outline: isFocus
                  ? `${String(size.space["1"])}px solid ${color["focus.ring"]}`
                  : "none",
                outlineOffset: `-${String(size.space["1"])}px`,
              }}
              onFocus={() => {
                setFocusId(item.id);
              }}
              onClick={() => {
                editor.execute("core.select.set", { ids: [item.id] }, "host");
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const nextIndex =
                    e.key === "ArrowDown" ? Math.min(items.length - 1, i + 1) : Math.max(0, i - 1);
                  const next = items[nextIndex];
                  if (next) {
                    setFocusId(next.id);
                    refs.current.get(next.id)?.focus();
                  }
                } else if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  editor.execute("core.select.set", { ids: [item.id] }, "host");
                }
              }}
            >
              {item.kind === "section" ? <strong>{item.label}</strong> : item.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
