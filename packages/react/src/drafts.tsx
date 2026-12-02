import type { ChangeAttributionStore } from "./change-attribution";
import type { Editor } from "@blanco/editor";
import type { Id, Scene } from "@blanco/model";
import type { Draft, DraftPort } from "@blanco/session";
import { color, size } from "@blanco/theme";
import { X } from "lucide-react";
import { Button, Icon } from "./ui/button";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";

const emptyDrafts: readonly Draft[] = [];
const actionStyle = {
  minWidth: size["target.min"],
  minHeight: size["target.min"],
  font: "inherit",
} satisfies CSSProperties;
export const rejectedOutline = `${String(size.space["3"] / 8)}px solid ${color["status.danger"]}`;

/** Read the newest-first order provided by the draft port. */
export function useDrafts(port: DraftPort | undefined): readonly Draft[] {
  const [snapshot, setSnapshot] = useState<{
    readonly port: DraftPort;
    readonly drafts: readonly Draft[];
  }>();
  useLayoutEffect(() => {
    if (!port) return;
    const stop = port.subscribe((drafts) => {
      setSnapshot({ port, drafts });
    });
    setSnapshot({ port, drafts: port.list() });
    return stop;
  }, [port]);
  return snapshot?.port === port ? (snapshot?.drafts ?? emptyDrafts) : emptyDrafts;
}

function nonempty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === "" ? undefined : trimmed;
}

export function draftReason(draft: Draft): string {
  const { code, message } = draft.problem;
  if (code === "STALE_EPOCH") return "A version was restored";
  if (code === "DELETED") return "Deleted";
  if (code === "PERMISSION_DENIED") return "Your access changed";
  return nonempty(message) ?? "The board refused the change";
}

function description(draft: Draft): string {
  return nonempty(draft.description) ?? "Edit";
}

function objectName(editor: Editor, scene: Scene, ids: readonly Id[]): string {
  for (const id of ids) {
    const node = scene.nodes.find((candidate) => candidate.id === id);
    if (node) {
      return (
        nonempty(node.texts["title"]) ??
        nonempty(editor.shape(node.type)?.accessibleName(node)) ??
        id
      );
    }
    const edge = scene.edges.find((candidate) => candidate.id === id);
    if (edge) return nonempty(edge.texts["label"]) ?? id;
  }
  return ids[0] ?? "";
}

export function CopyDraftText({
  read,
  select,
}: {
  readonly read: () => string;
  readonly select: () => void;
}): ReactNode {
  const [message, setMessage] = useState("");
  return (
    <>
      <button
        type="button"
        style={actionStyle}
        onClick={() => {
          const text = read();
          void (async () => {
            try {
              await navigator.clipboard.writeText(text);
              setMessage("Text copied.");
            } catch {
              select();
              setMessage(
                "Clipboard is unavailable. Your text is still here. Copy the selection manually.",
              );
            }
          })();
        }}
      >
        Copy
      </button>
      {message && <span role="status">{message}</span>}
    </>
  );
}

function DraftText({
  item,
  create,
}: {
  readonly item: Draft["texts"][number];
  readonly create: ((text: string) => void) | undefined;
}): ReactNode {
  const preview = useRef<HTMLTextAreaElement>(null);
  return (
    <div>
      <label style={{ display: "grid", gap: size.space["1"] }}>
        {item.at.field}
        <textarea
          ref={preview}
          readOnly
          value={item.text}
          style={{ minHeight: size["target.min"], width: "100%", boxSizing: "border-box" }}
        />
      </label>
      <CopyDraftText read={() => item.text} select={() => preview.current?.select()} />
      {create && (
        <button
          type="button"
          style={actionStyle}
          onClick={() => {
            create(item.text);
          }}
        >
          Create new
        </button>
      )}
    </div>
  );
}

const relativeTime = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const minuteMs = 60_000;
const minutesPerHour = 60;
const minutesPerDay = 24 * minutesPerHour;

function elapsed(when: number, now: number): string {
  const minutes = Math.floor((now - when) / minuteMs);
  if (minutes <= 0) return relativeTime.format(0, "second");
  if (minutes < minutesPerHour) return relativeTime.format(-minutes, "minute");
  if (minutes < minutesPerDay)
    return relativeTime.format(-Math.floor(minutes / minutesPerHour), "hour");
  return relativeTime.format(-Math.floor(minutes / minutesPerDay), "day");
}

function DraftRow({
  draft,
  now,
  port,
  create,
}: {
  readonly draft: Draft;
  readonly now: number;
  readonly port: DraftPort;
  readonly create: ((text: string) => void) | undefined;
}): ReactNode {
  const requested = useRef(false);
  const [discarding, setDiscarding] = useState(false);
  return (
    <li style={{ paddingBlock: size.space["2"] }}>
      <h3>{description(draft)}</h3>
      <p>
        {draftReason(draft)} ({draft.problem.code})
      </p>
      <time dateTime={new Date(draft.isolatedAt).toISOString()}>
        {elapsed(draft.isolatedAt, now)}
      </time>
      {draft.texts.map((item) => (
        <DraftText key={JSON.stringify(item.at)} item={item} create={create} />
      ))}
      <button
        type="button"
        style={actionStyle}
        disabled={discarding}
        onClick={() => {
          if (requested.current) return;
          requested.current = true;
          setDiscarding(true);
          port.discard(draft.id);
        }}
      >
        Discard
      </button>
    </li>
  );
}

/** [draft] Isolated work is reviewed outside the editor's mutation and history paths. */
export function DraftsReview({
  editor,
  attribution,
  port,
  writable,
  phone,
}: {
  readonly editor: Editor;
  readonly attribution: ChangeAttributionStore;
  readonly port: DraftPort;
  readonly writable: boolean;
  readonly phone: boolean;
}): ReactNode {
  const drafts = useDrafts(port);
  const deletions = useSyncExternalStore(attribution.subscribe, attribution.deletions);
  const session = editor.session;
  const scene = useSyncExternalStore(
    useCallback((listener) => session.subscribe(listener), [session]),
    useCallback(() => session.snapshot().scene, [session]),
  );
  const [dismissed, dismiss] = useState<readonly string[]>([]);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [message, setMessage] = useState("");
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useId();
  const details = useId();
  useLayoutEffect(() => {
    if (open) heading.current?.focus();
  }, [open]);
  useLayoutEffect(() => {
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    trigger.current?.focus();
  }, [dismissed]);
  const close = (): void => {
    const target =
      trigger.current ??
      container.current
        ?.closest("[data-blanco-board]")
        ?.querySelector<HTMLElement>("[data-blanco-stage]");
    setOpen(false);
    target?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, minuteMs);
    return () => {
      clearInterval(timer);
    };
  }, [open]);
  const banner = drafts.find((draft) => !dismissed.includes(draft.id));
  const show = (): void => {
    setNow(Date.now());
    setMessage("");
    setOpen(true);
  };
  if (drafts.length === 0 && !open) return null;
  const create = (text: string): void => {
    setMessage("");
    const result = editor.execute(
      "core.node.create",
      { type: "core.sticky", texts: { body: text } },
      "toolbar",
    );
    const fail = (reason: string): void => {
      setMessage(`${reason} Your draft is still here. Copy it or try again.`);
    };
    if (!result.ok) fail(result.problem.message);
    else
      void result.value.receipt?.settled.then((settled) => {
        if (!settled.ok) fail(settled.problem.message);
      });
  };
  const deletion =
    banner?.problem.code === "DELETED"
      ? banner.affected.map((id) => deletions.get(id)).find((item) => item?.epoch === banner.epoch)
      : undefined;
  const target = banner && !deletion ? objectName(editor, scene, banner.affected) : "";
  const Surface = phone ? "section" : "aside";
  return (
    <div
      data-blanco-drafts=""
      ref={container}
      style={{
        position: "absolute",
        zIndex: 4,
        insetInlineEnd: size.space["2"],
        ...(phone
          ? {
              insetInlineStart: size.space["2"],
              insetBlockEnd: 0,
              display: "grid",
              gridTemplateRows: "auto minmax(0, 1fr)",
              pointerEvents: "none",
            }
          : {
              width: size["inspector.width"],
              maxWidth: "100%",
              maxHeight: `calc(100% - ${String(size["header.height"])}px)`,
              overflow: "auto",
              background: color["surface.panel"],
            }),
        insetBlockStart: size["header.height"],
      }}
    >
      {banner ? (
        <div
          role="alert"
          style={{
            outline: rejectedOutline,
            outlineOffset: -1,
            padding: size.space["2"],
            background: color["surface.panel"],
            pointerEvents: "auto",
            overflowWrap: "anywhere",
          }}
        >
          <p>
            {description(banner)}
            {target ? ` · ${target}` : ""}.{" "}
            {deletion ? `${deletion.name} deleted ${deletion.object}` : draftReason(banner)}. Your
            draft is kept here. Review the draft to keep your work. ({banner.problem.code})
          </p>
          <button
            ref={trigger}
            type="button"
            style={actionStyle}
            onClick={show}
            aria-expanded={open}
            aria-controls={open ? details : undefined}
          >
            Review
          </button>
          <button
            type="button"
            style={actionStyle}
            onClick={() => {
              restoreFocus.current = true;
              dismiss([...dismissed, banner.id]);
            }}
          >
            Dismiss
          </button>
        </div>
      ) : drafts.length > 0 ? (
        <button
          ref={trigger}
          type="button"
          style={{ ...actionStyle, pointerEvents: "auto", justifySelf: "end" }}
          onClick={show}
          aria-expanded={open}
          aria-controls={open ? details : undefined}
        >
          Drafts
        </button>
      ) : null}
      {open && (
        <Surface
          id={details}
          role={phone ? "dialog" : undefined}
          aria-labelledby={title}
          style={{
            padding: size.space["2"],
            overflowWrap: "anywhere",
            background: color["surface.panel"],
            ...(phone
              ? {
                  gridRow: 2,
                  alignSelf: "end",
                  maxHeight: "100%",
                  boxSizing: "border-box",
                  overflowY: "auto",
                  pointerEvents: "auto",
                  border: `${String(size.space["1"] / 4)}px solid ${color["border.default"]}`,
                  borderStartStartRadius: size.radius.lg,
                  borderStartEndRadius: size.radius.lg,
                }
              : {}),
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              close();
            }
          }}
        >
          <h2 ref={heading} tabIndex={-1} id={title}>
            Drafts
          </h2>
          <Button
            variant="ghost"
            className="blanco-ui-icon-button"
            aria-label="Close"
            onClick={close}
          >
            <Icon icon={X} />
          </Button>
          {message && <p role="status">{message}</p>}
          {drafts.length ? (
            <ul style={{ paddingInlineStart: size.space["4"] }}>
              {drafts.map((draft) => (
                <DraftRow
                  key={draft.id}
                  draft={draft}
                  now={now}
                  port={port}
                  create={writable ? create : undefined}
                />
              ))}
            </ul>
          ) : (
            <p>No drafts</p>
          )}
        </Surface>
      )}
    </div>
  );
}
