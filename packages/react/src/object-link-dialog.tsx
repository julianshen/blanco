import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import {
  isLinkableType,
  parseObjectLink,
  type ObjectLink,
  type Scene,
  type SceneNode,
} from "@blanco/model";
import { sectionGroups, type Editor } from "@blanco/editor";
import { color, shadow, size, type as typography } from "@blanco/theme";
import { canWriteWithRole, useBoardContext } from "./board-provider";
import { editableNode } from "./canvas-editing";
import { invalidLinkURL, linkTargetName, nodeLink } from "./object-links";
import { objectTypeLabel } from "./object-type-label";
import { useNotify } from "./notify";
import { Button } from "./ui/button";
import { useKeyboardDialog } from "./phone-layout";
import { Dialog, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/fields";

const styles = `
.blanco-object-link { position:absolute; z-index:15; left:50%; top:50%; transform:translate(-50%,-50%); box-sizing:border-box; width:min(${String(size["inspector.width"])}px,calc(100% - ${String(size.space["5"])}px)); max-height:80%; overflow:auto; display:grid; gap:${String(size.space["2"])}px; padding:${String(size.space["3"])}px; background:${color["surface.panel"]}; color:${color["text.primary"]}; border:${String(size["selection.outlineMember"])}px solid ${color["border.default"]}; border-radius:${String(size.radius.lg)}px; box-shadow:${shadow.overlay}; }
.blanco-object-link h2,.blanco-object-link p { margin:0; font:inherit; }
.blanco-object-link h2 {font-weight:${String(typography.bodyStrong.weight)};}
.blanco-object-link form,.blanco-object-link label,.blanco-link-targets {display:grid; gap:${String(size.space["1"])}px;}
.blanco-link-targets {overflow:auto; max-height:35vh;}
.blanco-object-link[data-keyboard-dialog] {
  top:calc(var(--dialog-top) + var(--dialog-height) / 2);
  max-height:var(--dialog-height);
}
.blanco-object-link[data-keyboard-dialog] .blanco-link-targets:not(:empty) {min-height:var(--phone-target);}
.blanco-object-link [role="alert"] {color:${color["text.danger"]};}
[data-blanco-phone] .blanco-object-link :is(button,input) {min-height:${String(size["target.min"])}px;}
`;

export function ObjectLinkDialog(): ReactNode {
  const { editor, objectLinks, role } = useBoardContext();
  const host = useRef<HTMLSpanElement>(null);
  const root = useRef<HTMLElement>(null);
  const id = useSyncExternalStore(objectLinks.subscribe, objectLinks.read);
  useLayoutEffect(() => {
    root.current = host.current?.closest("[data-blanco-board]") ?? null;
  }, []);
  return (
    <>
      <span hidden ref={host} />
      {id && (
        <LinkEditor
          key={id}
          id={id}
          editor={editor}
          root={root}
          authorized={canWriteWithRole(role, undefined)}
          close={() => {
            objectLinks.edit(null);
          }}
        />
      )}
    </>
  );
}

function LinkEditor({
  id,
  editor,
  root,
  authorized,
  close,
}: {
  id: string;
  editor: Editor;
  root: RefObject<HTMLElement | null>;
  authorized: boolean;
  close: () => void;
}) {
  const scene = useSyncExternalStore(
    (listener) => editor.session.subscribe(listener),
    () => editor.session.snapshot().scene,
  );
  const status = useSyncExternalStore(
    (listener) => editor.session.subscribeStatus(listener),
    () => editor.session.status().kind,
  );
  const node = scene.nodes.find((n) => n.id === id);
  const existing = node && nodeLink(node);
  const writable =
    authorized &&
    status !== "closed" &&
    status !== "opening" &&
    status !== "read-only" &&
    !!node &&
    node.v === 1 &&
    isLinkableType(node.type) &&
    !!editableNode(scene.nodes, id);
  const [url, setUrl] = useState(existing?.kind === "url" ? existing.href : "");
  const [picker, setPicker] = useState(existing?.kind === "node");
  const [query, setQuery] = useState("");
  const errorId = useId();
  // A repeated submission can need another reveal even with the same reason.
  const [error, setError] = useState<{ message: string } | null>(null);
  const alert = error && (
    <p id={errorId} role="alert">
      {error.message}
    </p>
  );
  const search = useRef<HTMLInputElement>(null);
  const dialog = useKeyboardDialog(error);
  const notify = useNotify();
  useEffect(() => {
    if (!writable) close();
  }, [writable, close]);
  useEffect(() => {
    if (picker) search.current?.focus();
  }, [picker]);
  const save = (value: ObjectLink | null) => {
    if (!writable) return;
    const address = { target: "node", id, path: ["link"] };
    const result = value
      ? editor.execute("core.field.set", { ...address, value: { ...value } }, "menu")
      : editor.execute("core.field.unset", address, "menu");
    if (!result.ok) {
      setError({ message: result.problem.message });
      return;
    }
    void result.value.receipt?.settled.then((s) => {
      if (!s.ok) notify(s.problem.message);
    });
    close();
  };
  if (!writable) return null;
  const targets = picker ? linkTargets(editor, scene, id, query) : [];
  return (
    <Dialog
      container={root}
      open
      outsideDismiss
      onOpenChange={(v) => {
        if (!v) close();
      }}
      onCloseAutoFocus={(e) => {
        e.preventDefault();
        const stage = root.current?.querySelector<HTMLElement>("[data-blanco-stage]");
        if (!stage) return;
        const { activeElement, body } = stage.ownerDocument;
        // A newer interaction may have taken focus before the dialog cleanup runs.
        if (!activeElement || activeElement === body) stage.focus({ preventScroll: true });
      }}
    >
      <div
        ref={dialog}
        className="blanco-object-link"
        data-blanco-pending-text={url !== (existing?.kind === "url" ? existing.href : "")}
      >
        <style>{styles}</style>
        <DialogTitle>
          <h2>Link…</h2>
        </DialogTitle>
        {picker ? (
          <>
            <label>
              Search objects
              <Input
                ref={search}
                value={query}
                aria-describedby={error ? errorId : undefined}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && targets.length === 1 && targets[0]) {
                    e.preventDefault();
                    save({ kind: "node", id: targets[0].node.id });
                  }
                }}
              />
            </label>
            {alert}
            <div className="blanco-link-targets">
              {targets.map(({ node, label }) => (
                <Button
                  key={node.id}
                  aria-current={
                    existing?.kind === "node" && existing.id === node.id ? "true" : undefined
                  }
                  onClick={() => {
                    save({ kind: "node", id: node.id });
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
            {!targets.length && <p>No matching objects</p>}
            <Button
              variant="ghost"
              onClick={() => {
                setPicker(false);
                setError(null);
              }}
            >
              Link to URL…
            </Button>
          </>
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const value = parseObjectLink({ kind: "url", href: url.trim() });
              if (!value) setError({ message: invalidLinkURL });
              else save(value);
            }}
          >
            <label>
              URL
              <Input
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setError(null);
                }}
                aria-invalid={!!error}
                aria-describedby={error ? errorId : undefined}
              />
            </label>
            {alert}
            <Button type="submit">Save</Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setPicker(true);
                setError(null);
              }}
            >
              Link to object…
            </Button>
          </form>
        )}
        {existing && (
          <Button
            variant="ghost"
            onClick={() => {
              save(null);
            }}
          >
            Remove link
          </Button>
        )}
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
      </div>
    </Dialog>
  );
}

function linkTargets(editor: Editor, scene: Scene, source: string, query: string) {
  const lower = query.toLocaleLowerCase().trim();
  return sectionGroups(scene).flatMap(({ section, objects }) => {
    const nodes: SceneNode[] = [
      ...(section ? [section] : []),
      ...objects.filter((obj): obj is SceneNode => "pose" in obj),
    ];
    return nodes
      .filter((node) => node.id !== source)
      .map((node) => ({ node, label: linkTargetName(editor, node) }))
      .filter(({ label, node }) =>
        [label, node.id, node.type, objectTypeLabel(node.type)].some((value) =>
          value.toLocaleLowerCase().includes(lower),
        ),
      );
  });
}
