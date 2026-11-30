import type { Editor } from "@blanco/editor";
import { createSceneIndex, hitTest } from "@blanco/konva";
import type { Id, Point, ThreadAnchor, ThreadDescription } from "@blanco/model";
import { useEditor } from "@blanco/react";
import { size } from "@blanco/theme";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useDiscussion } from "./shared-comments";

type Discussion = NonNullable<ReturnType<typeof useDiscussion>>;

function Pin({
  thread,
  position,
  open,
}: {
  readonly thread: ThreadDescription;
  readonly position: Point;
  readonly open: (id: Id) => void;
}): ReactNode {
  const body = thread.comments[0]?.body.trim().slice(0, 80);
  const description = [body, thread.targetMissing ? "Object deleted" : null].filter(Boolean);
  return (
    <button
      className="demo-comment-pin"
      type="button"
      aria-label={["Open thread", ...description].join(" · ")}
      data-resolved={thread.resolvedAt !== null || undefined}
      style={{ left: position.x, top: position.y }}
      onClick={() => {
        open(thread.id);
      }}
    >
      <span aria-hidden="true">⋯</span>
    </button>
  );
}

function anchorAt(editor: Editor, world: Point, toleranceCss: number): ThreadAnchor {
  const scene = editor.session.snapshot().scene;
  const zoom = editor.view().camera.zoom;
  const lookup = (type: string) => editor.shape(type);
  const index = createSceneIndex(lookup);
  try {
    index.update(scene);
    const hits = hitTest({ scene, index, lookup, world, toleranceCss, zoom });
    for (const id of hits) {
      const record = index.get(id);
      if (record?.kind !== "node") continue;
      const [a, b, c, d, x, y] = record.world;
      let nearest = toleranceCss / zoom;
      let partId: Id | undefined;
      for (const port of lookup(record.node.type)?.geometry.ports(record.node) ?? []) {
        if (!port.partId) continue;
        const portX = a * port.at.x + c * port.at.y + x;
        const portY = b * port.at.x + d * port.at.y + y;
        const distance = Math.hypot(world.x - portX, world.y - portY);
        if (distance <= nearest) {
          nearest = distance;
          partId = port.partId;
        }
      }
      return partId ? { kind: "part", nodeId: id, partId } : { kind: "node", nodeId: id };
    }
    return { kind: "point", at: world };
  } finally {
    index.dispose();
  }
}

function CanvasPins({ discussion }: { readonly discussion: Discussion }): ReactNode {
  const editor = useEditor();
  const camera = useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    useCallback(() => editor.view().camera, [editor]),
  );
  const placement = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (discussion.picking) placement.current?.focus({ preventScroll: true });
  }, [discussion.picking]);
  return (
    <div className="demo-comment-layer">
      {discussion.threads.map((thread) => (
        <Pin
          key={thread.id}
          thread={thread}
          position={{
            x: thread.lastWorld.x * camera.zoom + camera.offsetX,
            y: thread.lastWorld.y * camera.zoom + camera.offsetY,
          }}
          open={discussion.open}
        />
      ))}
      {discussion.picking && (
        <button
          ref={placement}
          className="demo-comment-placement"
          type="button"
          aria-label="Place comment on canvas"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              discussion.cancelPicking();
            }
          }}
          onClick={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            const x = event.detail === 0 ? bounds.width / 2 : event.clientX - bounds.left;
            const y = event.detail === 0 ? bounds.height / 2 : event.clientY - bounds.top;
            const tolerance =
              event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === "touch"
                ? size["hitTolerance.touch"]
                : size["hitTolerance.mouse"];
            discussion.place(
              anchorAt(
                editor,
                {
                  x: (x - camera.offsetX) / camera.zoom,
                  y: (y - camera.offsetY) / camera.zoom,
                },
                tolerance,
              ),
            );
          }}
        />
      )}
    </div>
  );
}

export function CommentCanvasLayer(): ReactNode {
  const discussion = useDiscussion();
  return discussion ? <CanvasPins discussion={discussion} /> : null;
}

function cardId(target: EventTarget | null): Id | undefined {
  if (!(target instanceof Element)) return undefined;
  return target.closest<HTMLElement>("[data-kanban-card]")?.dataset["kanbanCard"];
}

function DiagramPins({
  discussion,
  children,
}: {
  readonly discussion: Discussion;
  readonly children: ReactNode;
}): ReactNode {
  const editor = useEditor();
  const scene = useSyncExternalStore(
    useCallback((listener) => editor.session.subscribe(listener), [editor]),
    useCallback(() => editor.session.snapshot().scene, [editor]),
  );
  const surface = useRef<HTMLDivElement>(null);
  const [locations, setLocations] = useState<ReadonlyMap<Id, Point>>(() => new Map());

  useLayoutEffect(() => {
    const container = surface.current;
    if (!container) return;
    const cards = container.querySelectorAll<HTMLElement>("[data-kanban-card]");
    const measure = (): void => {
      const box = container.getBoundingClientRect();
      const next = new Map<Id, Point>();
      for (const card of cards) {
        const id = card.dataset["kanbanCard"];
        if (!id) continue;
        const bounds = card.getBoundingClientRect();
        next.set(id, {
          x: bounds.right - box.left - size["target.min"] / 2,
          y: bounds.top - box.top + bounds.height / 2,
        });
      }
      setLocations((prior) => {
        for (const thread of discussion.threads) {
          if (thread.anchor.kind === "point") continue;
          const id = thread.anchor.nodeId;
          const last = prior.get(id);
          if (last && !next.has(id)) next.set(id, last);
        }
        return next;
      });
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(container);
    cards.forEach((card) => {
      resize.observe(card);
    });
    container.addEventListener("scroll", measure, true);
    return () => {
      resize.disconnect();
      container.removeEventListener("scroll", measure, true);
    };
  }, [discussion.threads, scene]);

  return (
    <div
      className="demo-comment-diagram"
      ref={surface}
      data-comment-picking={discussion.picking || undefined}
      onPointerDownCapture={(event) => {
        if (!discussion.picking || !cardId(event.target)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      onClickCapture={(event) => {
        if (!discussion.picking) return;
        const nodeId = cardId(event.target);
        if (!nodeId) return;
        event.preventDefault();
        event.stopPropagation();
        discussion.place({ kind: "node", nodeId });
      }}
    >
      {children}
      <div className="demo-comment-layer">
        {discussion.threads.map((thread) => {
          if (thread.anchor.kind === "point") return null;
          const position = locations.get(thread.anchor.nodeId);
          return position ? (
            <Pin key={thread.id} thread={thread} position={position} open={discussion.open} />
          ) : null;
        })}
      </div>
    </div>
  );
}

export function CommentDiagramSurface({ children }: { readonly children: ReactNode }): ReactNode {
  const discussion = useDiscussion();
  return discussion ? <DiagramPins discussion={discussion}>{children}</DiagramPins> : children;
}
