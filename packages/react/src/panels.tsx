import { placementKind } from "./placement-colours";
import { nextSticky, EDIT_TEXT_ID } from "./canvas-editing";
import { noColour } from "./colour-picker-styles";
import { Input } from "./ui/fields";
import { useInspectorState } from "./inspector-state";
import { ChevronDown, ChevronRight, X } from "lucide-react";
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
import { tidyLine, type Editor } from "@blanco/editor";
import {
  parseTextKey,
  type Id,
  type JsonValue,
  type NodeTextAddress,
  type Problem,
  type Scene,
  type SceneNode,
} from "@blanco/model";
import { breakpoint, color, shadow, size, type as typography } from "@blanco/theme";
import { canWriteWithRole, useBoardContext } from "./board-provider";
import { ConnectionInspector, connectionName } from "./connection-inspector";
import { CopyDraftText, rejectedOutline } from "./drafts";
import { bindTextInput } from "./text-input";
import { bindRemoteField } from "./remote-field";
import { usePhoneLayout } from "./phone-layout";
import { Button, Icon, IconButton } from "./ui/button";
import {
  colorChoice,
  ColorPicker,
  closedShape,
  styleValue,
  type FillProperty,
} from "./color-picker";
import type { PanelProps, PresentationRegistry } from "./contracts";
import { DEFAULT_PEN_STYLE } from "./pen-options";
import { PenWidthControl } from "./pen-panel";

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
  minHeight: "var(--blanco-inspector-field-height)",
  padding: `${String(size.space["1"])}px ${String(size.space["2"])}px`,
  border: `1px solid ${color["border.control"]}`,
  borderRadius: size.radius.sm,
  font: "inherit",
  color: color["text.primary"],
  background: color["surface.panel"],
};
const labelStyle: CSSProperties = {
  display: "grid",
  gap: size.space["1"],
  fontSize: typography.label.size,
  lineHeight: typography.label.lineHeight,
  fontWeight: typography.label.weight,
  color: color["text.secondary"],
};
const sectionStyle: CSSProperties = { display: "grid", gap: size.space["2"] };
const cardStyle: CSSProperties = {
  boxSizing: "border-box",
  width: size["inspector.width"],
  maxHeight: `calc(100% - ${String(size.space["3"] * 2)}px)`,
  margin: size.space["3"],
  overflow: "auto",
  background: color["surface.panel"],
  border: `1px solid ${color["border.subtle"]}`,
  borderRadius: size.radius.lg,
  boxShadow: shadow.float,
};
const headerStyle: CSSProperties = {
  display: "flex",
  alignItems: "start",
  justifyContent: "space-between",
  gap: size.space["2"],
};
const headerTitleStyle: CSSProperties = {
  minWidth: 0,
  overflowWrap: "anywhere",
  fontSize: typography.title.size,
  fontWeight: typography.title.weight,
  lineHeight: typography.title.lineHeight,
};
const disclosureStyle: CSSProperties = { display: "grid", gap: size.space["2"] };
const disclosureButtonStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  width: "100%",
  minHeight: size["target.desktop"],
  padding: `${String(size.space["1"])}px ${String(size.space["2"])}px`,
  border: `1px solid ${color["border.subtle"]}`,
  borderRadius: size.radius.sm,
  background: color["surface.sunken"],
  color: color["text.primary"],
  font: "inherit",
  fontSize: typography.label.size,
  fontWeight: typography.label.weight,
  cursor: "pointer",
};
const inspectorCss = `
.blanco-inspector-panel { --blanco-inspector-field-height: ${String(size["target.min"])}px; }
@media (min-width: ${String(breakpoint.desktop.min)}px) and (pointer:fine) {
 .blanco-inspector-panel { --blanco-inspector-field-height:${String(size["target.chip"])}px; }
}

.blanco-desktop-inspector :is(input, textarea, select):focus-visible,
.blanco-phone-sheet :is(input, textarea, select):focus-visible,
.blanco-inspector-disclosure > button:focus-visible {
  outline: 2px solid ${color["focus.ring"]};
  outline-offset: 1px;
}
[data-blanco-board] :is(.blanco-desktop-inspector,.blanco-phone-sheet) .blanco-color-picker p:not(.blanco-color-header),
.blanco-desktop-inspector .blanco-inspector-panel label,
.blanco-phone-sheet .blanco-inspector-panel label {
  font-size: ${String(typography.label.size)}px;
  font-weight: ${String(typography.label.weight)};
  line-height: ${String(typography.label.lineHeight)};
  color: ${color["text.secondary"]};
}
.blanco-desktop-inspector .blanco-inspector-panel :is(input:not([type="checkbox"]), textarea, select),
.blanco-phone-sheet .blanco-inspector-panel :is(input:not([type="checkbox"]), textarea, select) {
  background: ${color["surface.panel"]};
  border: 1px solid ${color["border.control"]};
  border-radius: ${String(size.radius.sm)}px;
  color: ${color["text.primary"]};
  font: inherit;
}
`;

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
      <Input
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

function nodeTitle(editor: Editor, node: SceneNode): string {
  const shape = editor.shape(node.type);
  const text = Object.values(node.texts)
    .map((value) => value.trim())
    .find((value) => value.length > 0);
  const name = text ?? (shape ? shape.accessibleName(node) : node.type);
  const displayId = shape?.displayId?.(node);
  return displayId ? `${displayId} · ${name}` : name;
}

function InspectorHeader({
  title,
  onClose,
  inset = true,
}: {
  readonly title: string;
  readonly onClose: (() => void) | undefined;
  readonly inset?: boolean;
}): ReactNode {
  return (
    <header
      className="blanco-inspector-header"
      style={
        inset
          ? { ...headerStyle, paddingBlock: size.space["1"], paddingInline: size.space["4"] }
          : headerStyle
      }
    >
      <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
        <div style={headerTitleStyle}>{title}</div>
      </div>
      {onClose && <IconButton name="Close inspector" icon={X} onClick={onClose} />}
    </header>
  );
}

function PositionDisclosure({ children }: { readonly children: ReactNode }): ReactNode {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="blanco-inspector-disclosure" style={disclosureStyle}>
      <button
        data-blanco-text-action
        type="button"
        aria-controls={id}
        aria-expanded={open}
        style={disclosureButtonStyle}
        onClick={() => {
          setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          setOpen((value) => !value);
        }}
      >
        Position and size
        <Icon icon={open ? ChevronDown : ChevronRight} />
      </button>
      {open && <div id={id}>{children}</div>}
    </div>
  );
}

export function PoseEditor({
  editor,
  node,
  writable,
  deletedField,
  deletedLabel,
  readOnlyReason,
  compact = false,
  onApplied,
}: {
  readonly editor: Editor;
  readonly node: SceneNode;
  readonly writable: boolean;
  readonly compact?: boolean;
  readonly onApplied?: () => void;
  readonly deletedField?: string | undefined;
  readonly deletedLabel?: string;
  readonly readOnlyReason?: string | undefined;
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
    onApplied?.();
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) setError(problemMessage(settled.problem));
    });
  };

  return (
    <form
      data-blanco-pending-text={dirty}
      aria-label="Object pose"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: size.space["2"] }}>
        {poseFields
          .filter(([field]) => field !== "r" || (node.type !== "core.section" && !compact))
          .map(([field, label]) => (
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
  const { presence, phone, onProblem } = useBoardContext();
  const mobile = usePhoneLayout();
  const readonlyField = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement | HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [editSession, setEditSession] = useState(0);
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
        ...(node.type === "core.sticky" && textKeyName === "body"
          ? {
              nextSticky: () => {
                nextSticky(
                  editor,
                  node.id,
                  (id) => {
                    if (mobile) phone.inspect(id, true);
                    else editor.execute(EDIT_TEXT_ID, id, "keyboard");
                  },
                  onProblem,
                );
              },
            }
          : {}),
        idleMs: 16,
        ...(presence ? { presence } : {}),
        isDeleted: () => !!editor.session.drafts && !nodeExists(editor, node.id),
      },
    );
  }, [
    address,
    deleted,
    editSession,
    editor,
    node.id,
    node.type,
    textKeyName,
    mobile,
    phone,
    onProblem,
    presence,
    writable,
  ]);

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
        <span>{label.charAt(0).toUpperCase() + label.slice(1)}</span>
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
            setEditSession((n) => n + 1);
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

function AlignField({
  editor,
  nodeId,
  label,
  value,
  disabled,
}: {
  readonly editor: Editor;
  readonly nodeId: Id;
  readonly label: string;
  readonly value: JsonValue;
  readonly disabled: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const alignments = [
    ["left", "Left"],
    ["center", "Centre"],
    ["right", "Right"],
  ] as const;
  return (
    <div style={labelStyle}>
      <span>{label}</span>
      <div
        role="group"
        aria-label={label}
        style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: size.space["1"] }}
      >
        {alignments.map(([mode, text]) => (
          <Button
            key={mode}
            variant="secondary"
            aria-pressed={value === mode}
            disabled={disabled}
            onClick={() => {
              const result = editor.execute(
                "core.field.set",
                { target: "node", id: nodeId, path: ["align"], value: mode },
                "host",
              );
              if (!result.ok) {
                setError(problemMessage(result.problem));
                return;
              }
              setError(null);
              void result.value.receipt?.settled.then((settled) => {
                if (!settled.ok) setError(problemMessage(settled.problem));
              });
            }}
          >
            {text}
          </Button>
        ))}
      </div>
      {error && (
        <span role="status" style={{ color: color["text.danger"] }}>
          {error}
        </span>
      )}
    </div>
  );
}

function ColorField({
  editor,
  node,
  propKey,
  value,
  writable,
  deletedLabel,
}: {
  editor: Editor;
  node: SceneNode;
  propKey: "stroke" | "color" | "fill";
  value: string | null;
  writable: boolean;
  deletedLabel: string | undefined;
}) {
  const [error, setError] = useState<string | null>(null);
  const deleted = deletedLabel !== undefined;
  const { placementColours } = useBoardContext();
  const pattern = propKey === "fill" && closedShape(node);
  if (!writable && !deleted)
    return (
      <div style={labelStyle}>
        <span>{propKey === "color" ? "Colour" : propKey === "stroke" ? "Stroke" : "Fill"}</span>
        <div>
          <span
            aria-hidden="true"
            style={{
              display: "inline-block",
              width: size.space["4"],
              height: size.space["4"],
              background: value === null ? noColour : colorChoice(value).sample,
              borderRadius: "50%",
            }}
          />{" "}
          {colorChoice(value).name}
        </div>
      </div>
    );
  return (
    <div style={labelStyle}>
      <span>{propKey === "color" ? "Colour" : propKey === "stroke" ? "Stroke" : "Fill"}</span>
      <ColorPicker
        kind={
          propKey === "color"
            ? "sticky"
            : node.type === "core.freehand"
              ? "pen"
              : propKey === "stroke"
                ? "stroke"
                : "shape"
        }
        current={value}
        pattern={styleValue(node, "fillPattern")}
        opacity={styleValue(node, "fillOpacity")}
        supportsPattern={pattern}
        supportsCustom={pattern || (node.type === "core.sticky" && node.v === 1)}
        disabled={!writable || deleted}
        apply={(field: FillProperty, choice) => {
          const result = editor.execute(
            "core.field.set",
            { target: "node", id: node.id, path: [field], value: choice },
            "host",
          );
          if (!result.ok) {
            setError(problemMessage(result.problem));
            return;
          }
          const kind = placementKind(node.type);
          if ((kind === "sticky" && field === "color") || (kind === "shape" && field === "fill"))
            placementColours.set(kind, choice);
          setError(null);
          void result.value.receipt?.settled.then((settled) => {
            if (!settled.ok) setError(problemMessage(settled.problem));
          });
        }}
      />
      {error && (
        <span role="status" style={{ color: color["text.danger"] }}>
          {error}
        </span>
      )}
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
  const [rawDraft, setRawDraft] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const typedSinceRefusal = useRef(false);
  const latestSubmission = useRef(0);
  const label = propKey.charAt(0).toUpperCase() + propKey.slice(1);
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
        <span>{label}</span>
        <Input
          ref={input}
          data-blanco-pending-text={rawDraft !== null && (rawDraft !== source || composing)}
          data-blanco-inspector-field={`prop:${propKey}`}
          readOnly={deleted}
          aria-describedby={deletedLabel}
          aria-label={propKey}
          style={fieldStyle}
          value={rawDraft ?? source}
          onCompositionStart={(e) => {
            setComposing(true);
            setRawDraft(e.currentTarget.value);
          }}
          onCompositionEnd={() => {
            setComposing(false);
          }}
          onChange={(e) => {
            if (refusal) typedSinceRefusal.current = true;
            setRawDraft(e.currentTarget.value);
            if (error) setError(null);
          }}
          onBlur={(e) => {
            if (deleted || composing || !nodeExists(editor, node.id)) return;
            const raw = e.currentTarget.value;
            let next: string | number | boolean | null;
            if (typeof value === "number") {
              if (raw.trim() === "" || !Number.isFinite(Number(raw))) {
                setError("Invalid number");
                return;
              }
              next = Number(raw);
            } else if (typeof value === "boolean") {
              const trimmed = raw.trim();
              if (trimmed !== "true" && trimmed !== "false") {
                setError("Invalid value");
                return;
              }
              next = trimmed === "true";
            } else if (value === null) {
              next = raw === "" ? null : raw;
            } else {
              next = raw;
            }
            if (Object.is(next, value)) {
              if (typedSinceRefusal.current) setRefusal(null);
              setRawDraft(null);
              setError(null);
              return;
            }
            const refuse = (message: string) => {
              typedSinceRefusal.current = false;
              const description =
                next === null || next === ""
                  ? "cleared"
                  : "changed to " + (typeof next === "string" ? `“${next}”` : String(next));
              setRefusal(`${label} was not ${description}. ${message}`);
            };
            const submission = ++latestSubmission.current;
            const result = editor.execute(
              "core.field.set",
              { target: "node", id: node.id, path: [propKey], value: next },
              "host",
            );
            setRawDraft(null);
            if (!result.ok) {
              refuse(problemMessage(result.problem));
              setError(null);
              return;
            }
            const receipt = result.value.receipt;
            if (receipt) {
              void receipt.settled.then((settled) => {
                if (submission !== latestSubmission.current) return;
                if (settled.ok) setRefusal(null);
                else refuse(problemMessage(settled.problem));
              });
            } else setRefusal(null);
            setError(null);
          }}
        />
        {refusal && (
          <span role="status" style={{ color: color["text.danger"] }}>
            {refusal}
          </span>
        )}
        {error && (
          <span role="status" style={{ color: color["text.danger"] }}>
            {error}
          </span>
        )}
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

function SelectionInspector({
  editor,
  scene,
  selection,
  canWrite,
  close,
}: {
  editor: Editor;
  scene: Scene;
  selection: readonly Id[];
  canWrite: boolean;
  close: (() => void) | undefined;
}): ReactNode {
  const { onProblem, placementColours } = useBoardContext();
  const mobile = usePhoneLayout();
  const ids = new Set(selection);
  const items = [...scene.nodes, ...scene.edges].filter((item) => ids.has(item.id));
  const first = items[0];
  if (!first) return null;
  const shared = <T,>(values: readonly T[]) =>
    values.every((value) => value === values[0]) ? values[0] : undefined;
  const commonProps = (["color", "fill", "stroke"] as const).filter((key) =>
    items.every((item) => Object.hasOwn(item.props, key)),
  );
  const textFields = [
    ["title", "Title"],
    ["label", "Label"],
  ] as const;
  const allNodes = items.every((item) => "pose" in item);
  const field = (label: string, value: string | number | boolean | null | undefined) => (
    <div key={label} style={labelStyle}>
      <span>{label}</span>
      <span>{value === undefined ? "Mixed" : String(value ?? "None")}</span>
    </div>
  );
  return (
    <section
      aria-label="Selection properties"
      style={{ ...sectionStyle, padding: size.space["4"] }}
    >
      <InspectorHeader title={String(items.length) + " objects"} onClose={close} inset={false} />
      {!mobile &&
        allNodes &&
        (() => {
          const line = tidyLine(items);
          if (!line) return null;
          const apply = (el: HTMLInputElement) => {
            const gap = el.valueAsNumber;
            if (
              !canWrite ||
              !el.validity.valid ||
              !Number.isFinite(gap) ||
              (gap === line.gap &&
                line.members.every(
                  (m, i) => !i || m.start - (line.members[i - 1]?.end ?? 0) === gap,
                ))
            )
              return;
            const result = editor.execute(
              "core.arrange.tidy",
              { ids: [...selection], gap },
              "host",
            );
            if (!result.ok) onProblem?.(result.problem);
          };
          return (
            <label style={labelStyle}>
              Spacing
              <Input
                key={JSON.stringify([selection, line.gap])}
                type="number"
                min={0}
                step="any"
                disabled={!canWrite}
                defaultValue={line.gap}
                onBlur={(e) => {
                  apply(e.currentTarget);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
              />
            </label>
          );
        })()}
      {textFields.map(([key, label]) =>
        items.every((item) => Object.hasOwn(item.texts, key))
          ? field(label, shared(items.map((item) => item.texts[key])))
          : null,
      )}
      {commonProps.map((key) => {
        const values = items.map((item) => item.props[key]);
        if (!values.every((value) => typeof value !== "object" || value === null)) return null;
        if (!allNodes) return null;
        const nodes = items;
        const permitted = (prop: string, value: JsonValue) =>
          canWrite &&
          nodes.every(
            (node) =>
              editor.availability("core.field.set", {
                target: "node",
                id: node.id,
                path: [prop],
                value,
              }).available,
          );
        const patterned = key === "fill" && nodes.every(closedShape);
        return (
          <div key={key} style={labelStyle}>
            <span>{key === "color" ? "Colour" : key === "fill" ? "Fill" : "Stroke"}</span>
            <ColorPicker
              kind={key === "color" ? "sticky" : key === "stroke" ? "stroke" : "shape"}
              current={shared(values)}
              supportsPattern={patterned}
              pattern={shared(nodes.map((n) => styleValue(n, "fillPattern")))}
              opacity={shared(nodes.map((n) => styleValue(n, "fillOpacity")))}
              supportsCustom={patterned || nodes.every((n) => n.type === "core.sticky")}
              disabled={!permitted(key, values[0] ?? null)}
              apply={(prop, value) => {
                if (!permitted(prop, value)) return;
                const result = editor.session.submit(
                  nodes.map((n) => ({
                    op: "field.set",
                    target: "node",
                    id: n.id,
                    path: [prop],
                    value,
                  })),
                  { description: "Change selection properties" },
                );
                if (result.ok && (prop === "color" || prop === "fill")) {
                  const kind = prop === "color" ? "sticky" : "shape";
                  if (nodes.some((node) => placementKind(node.type) === kind))
                    placementColours.set(kind, value);
                }
                if (!result.ok) onProblem?.(result.problem);
                else
                  void result.value.settled.then((done) => {
                    if (!done.ok) onProblem?.(done.problem);
                  });
              }}
            />
          </div>
        );
      })}
      {allNodes && field("Lock", shared(items.map((n) => (n.locked ? "Locked" : "Unlocked"))))}
    </section>
  );
}

function DefaultInspector({
  editor,
  selection,
  role,
  retained,
  dismissDeleted,
  onClose,
  showHeader = true,
}: {
  editor: Editor;
  selection: readonly Id[];
  role: "owner" | "editor" | "commenter" | "viewer";
  retained: { readonly node: SceneNode; readonly field: string } | undefined;
  dismissDeleted: (() => void) | undefined;
  onClose?: () => void;
  showHeader?: boolean;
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
        <div style={sectionStyle}>
          {showHeader && <InspectorHeader title={connectionName(edge)} onClose={onClose} />}
          <ConnectionInspector
            key={edge.id}
            editor={editor}
            scene={scene}
            edge={edge}
            writable={canWrite}
          />
        </div>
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
        const title = nodeTitle(editor, node);
        const lockedAncestor = hasLockedAncestor(scene, node);
        const nodeWritable = canWrite && !lockedAncestor && !retained;
        return (
          <section
            key={node.id}
            aria-label={`Inspector ${node.id}`}
            data-blanco-inspector-node={node.id}
            style={retained ? { ...sectionStyle, outline: rejectedOutline } : sectionStyle}
          >
            {showHeader && <InspectorHeader title={title} onClose={onClose} inset={false} />}
            {retained && <p id={deletedLabel}>Deleted</p>}
            {!shape ? (
              <UnknownPlaceholder node={node} />
            ) : (
              <>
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
                {node.type === "core.freehand" && (
                  <>
                    <div style={labelStyle}>
                      <span>Width</span>
                      <PenWidthControl
                        value={
                          typeof node.props["width"] === "number"
                            ? node.props["width"]
                            : DEFAULT_PEN_STYLE.width
                        }
                        disabled={!nodeWritable || shape.fieldAccess(["width"]) !== "writable"}
                        onChange={(width) => {
                          editor.execute(
                            "core.field.set",
                            { target: "node", id: node.id, path: ["width"], value: width },
                            "host",
                          );
                        }}
                      />
                    </div>
                    <ColorField
                      editor={editor}
                      node={node}
                      propKey="stroke"
                      value={
                        typeof node.props["stroke"] === "string" || node.props["stroke"] === null
                          ? node.props["stroke"]
                          : DEFAULT_PEN_STYLE.stroke
                      }
                      writable={nodeWritable && shape.fieldAccess(["stroke"]) === "writable"}
                      deletedLabel={retained?.field === "prop:stroke" ? deletedLabel : undefined}
                    />
                  </>
                )}
                {Object.entries(node.props).map(([k, v]) => {
                  if ((k === "fillPattern" || k === "fillOpacity") && closedShape(node))
                    return null;
                  if (
                    node.type === "core.freehand" &&
                    (k === "points" || k === "width" || k === "stroke")
                  )
                    return null;
                  const access = shape.fieldAccess([k]);
                  const propLabel = k.charAt(0).toUpperCase() + k.slice(1);
                  if (node.type === "core.text" && k === "align") {
                    return (
                      <AlignField
                        key={k}
                        editor={editor}
                        nodeId={node.id}
                        label={propLabel}
                        value={v}
                        disabled={!nodeWritable || access !== "writable"}
                      />
                    );
                  }
                  const scalar =
                    typeof v === "string" ||
                    typeof v === "number" ||
                    typeof v === "boolean" ||
                    v === null;
                  if (scalar) {
                    if (
                      (k === "color" || k === "fill" || k === "stroke") &&
                      (v === null || typeof v === "string")
                    )
                      return (
                        <ColorField
                          key={k}
                          editor={editor}
                          node={node}
                          propKey={k}
                          value={v}
                          writable={nodeWritable && access === "writable"}
                          deletedLabel={retained?.field === `prop:${k}` ? deletedLabel : undefined}
                        />
                      );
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
                      <span>{propLabel}</span>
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
                <PositionDisclosure>
                  <PoseEditor
                    editor={editor}
                    node={node}
                    writable={nodeWritable}
                    deletedField={retained?.field}
                    deletedLabel={deletedLabel}
                    readOnlyReason={
                      lockedAncestor
                        ? "Locked by ancestor; unlock ancestor to edit pose."
                        : undefined
                    }
                  />
                </PositionDisclosure>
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
  onClose,
  onRetainChange,
}: {
  readonly selection: readonly Id[];
  readonly surface: PanelProps["surface"];
  readonly missingContent?: ReactNode;
  readonly onClose?: () => void;
  readonly onRetainChange?: (retained: boolean) => void;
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
  useEffect(() => {
    onRetainChange?.(focused !== undefined);
  }, [focused, onRetainChange]);
  const canWrite = writableView(editor, role);
  const match =
    canWrite && !retained && !missingContent
      ? panels.find((p) => p.appliesTo(selectedNodes))
      : undefined;
  const Panel = match?.[surface];
  const panelNode = selectedNodes.length === 1 ? selectedNodes[0] : undefined;
  const panelTitle = panelNode
    ? nodeTitle(editor, panelNode)
    : `${String(selectedNodes.length)} objects`;
  const close = onClose
    ? () => {
        setFocused(undefined);
        onClose();
      }
    : undefined;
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
      <style>{inspectorCss}</style>
      {surface === "sidebar" && (
        <AttributionLine editor={editor} nodes={selectedNodes} store={attribution} />
      )}
      {selection.length > 1 && !retained ? (
        <SelectionInspector
          editor={editor}
          scene={scene}
          selection={selection}
          canWrite={canWrite}
          close={close}
        />
      ) : Panel ? (
        <>
          {close && selectedNodes.length > 0 && (
            <InspectorHeader title={panelTitle} onClose={close} />
          )}
          <div className="blanco-inspector-panel">
            <Panel editor={editor} selection={selection} surface={surface} />
          </div>
        </>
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
          {...(close ? { onClose: close } : {})}
          showHeader={surface === "sidebar"}
        />
      )}
    </div>
  );
}

export function Inspector({ className }: { readonly className?: string }): ReactNode {
  const { editor } = useBoardContext();
  const { selection } = useView(editor);
  const visibility = useInspectorState();
  const scene = useScene(editor);
  const [retained, setRetained] = useState(false);
  const phone = usePhoneLayout();
  const pluginSelection = scene.nodes.some(
    (node) =>
      selection.includes(node.id) &&
      !node.type.startsWith("core.") &&
      editor.shape(node.type)?.v === node.v,
  );
  if (phone || (!selection.length && !retained)) return null;
  if (
    visibility?.mode === "closed" ||
    (visibility?.mode === "auto" && !pluginSelection && !retained)
  )
    return selection.length > 0 ? (
      <div className="blanco-host-details" role="toolbar" aria-label="Selection style">
        <Button variant="ghost" aria-label="Details" onClick={visibility.show}>
          Details
        </Button>
      </div>
    ) : null;
  return (
    <aside
      className={["blanco-desktop-inspector", className].filter(Boolean).join(" ")}
      aria-label="Inspector"
      style={cardStyle}
    >
      <InspectorContent
        selection={selection}
        surface="sidebar"
        onRetainChange={setRetained}
        onClose={() => {
          if (visibility) {
            setRetained(false);
            visibility.close();
          } else editor.execute("core.select.clear", {}, "host");
        }}
      />
    </aside>
  );
}
