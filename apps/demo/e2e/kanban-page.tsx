import { collectRuleSet } from "@blanco/editor";
import { createLocalAdapter, createMemoryBackend } from "@blanco/local";
import type { Op, SceneNode } from "@blanco/model";
import { KanbanBoardSurface, createKanbanPlugin } from "@blanco/plugin-kanban";
import { Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, size, type as typography } from "@blanco/theme";
import { createRoot } from "react-dom/client";
import { StrictMode, type ReactNode } from "react";

interface KanbanProbe {
  scene: () => ReturnType<Session["snapshot"]>;
  submitted: () => readonly (readonly Op[])[];
}
declare global {
  interface Window {
    __kanban?: KanbanProbe;
  }
}

const boardId = "delivery";
const canvasMode = new URLSearchParams(location.search).get("surface") !== "dom";
const columnIds = ["backlog", "progress", "review"];
const plugin = createKanbanPlugin();
const plugins = [plugin];
const board: SceneNode = {
  id: boardId,
  type: "blanco.kanban.board",
  v: 1,
  parentId: null,
  order: "a1",
  pose: { x: 0, y: 0, w: 690, h: 395, r: 0 },
  props: {},
  texts: { title: "Delivery board" },
  assetIds: [],
};
function column(id: string, title: string, order: string, limit: number): SceneNode {
  return {
    id,
    type: "blanco.kanban.column",
    v: 1,
    parentId: boardId,
    order,
    pose: { x: 12 + 228 * columnIds.indexOf(id), y: 54, w: 210, h: 322, r: 0 },
    props: { wipLimit: limit },
    texts: { title },
    assetIds: [],
  };
}
function card(
  id: string,
  title: string,
  columnId: string,
  order: string,
  assignee: string,
): SceneNode {
  return {
    id,
    type: "blanco.kanban.card",
    v: 1,
    parentId: columnId,
    order,
    pose: { x: 12, y: order === "a1" ? 44 : 124, w: 186, h: 64, r: 0 },
    texts: { title, acceptance: id === "TR-46" ? "Shows the walking time for the route." : "" },
    props: {
      taskId: id,
      assignee,
      deadline: "2026-12-01",
      tags: id === "TR-46" ? ["Mobile", "Maps"] : ["Maps"],
      checklist:
        id === "TR-46"
          ? { verify: { text: "Verify the estimated time", done: false, order: "a1" } }
          : {},
    },
    assetIds: [],
  };
}

function Demo(): ReactNode {
  const editor = useEditor();
  return (
    <div
      style={{
        minHeight: "100vh",
        background: color["surface.canvas"],
        color: color["text.primary"],
        fontFamily: "system-ui",
      }}
    >
      <header
        style={{
          display: "flex",
          alignItems: "center",
          gap: size.space["3"],
          minHeight: size["header.height"],
          paddingInline: size.space["4"],
          background: color["surface.panel"],
        }}
      >
        <strong style={{ color: color["text.link"] }}>Blanco</strong>
        <span style={{ fontSize: typography.title.size, fontWeight: typography.title.weight }}>
          City Guide Launch
        </span>
      </header>
      <main
        style={{
          display: "grid",
          gridTemplateColumns: `minmax(0, 1fr) ${String(size["inspector.width"])}px`,
          gap: size.space["4"],
          padding: size.space["4"],
          alignItems: "start",
        }}
      >
        {canvasMode ? (
          <div style={{ height: 480, width: "100%" }}>
            <Board.Canvas />
          </div>
        ) : (
          <KanbanBoardSurface editor={editor} boardId={boardId} />
        )}
        <Board.Inspector />
      </main>
    </div>
  );
}

async function boot(): Promise<void> {
  const rules = collectRuleSet(plugins);
  if (!rules.ok) throw new Error(rules.problem.message);
  const opened = await createLocalAdapter({
    backend: createMemoryBackend(),
    rules: rules.value,
    actorId: "demo",
    tabId: "tab",
    clock: { now: () => Date.now(), every: () => () => undefined },
  }).open({ boardId: "fixture" });
  if (!opened.ok) throw new Error(opened.problem.message);
  const local = opened.value;
  const setup = local.submit(
    [
      board,
      column("backlog", "Backlog", "a1", 4),
      column("progress", "In Progress", "a2", 3),
      column("review", "In Review", "a3", 1),
      card("TR-41", "Offline route map", "backlog", "a1", "Ian"),
      card("TR-46", "Walking time", "backlog", "a2", "Yuki"),
      card("TR-43", "Route preview", "progress", "a1", "Ian"),
      card("TR-38", "Map legend", "review", "a1", "Yuki"),
    ].map((node) => ({ op: "node.add", node })),
  );
  if (!setup.ok) throw new Error(setup.problem.message);
  const ready = await setup.value.settled;
  if (!ready.ok) throw new Error(ready.problem.message);
  const submitted: Op[][] = [];
  const session: Session = {
    ...local,
    submit(ops, options) {
      submitted.push([...ops]);
      return local.submit(ops, options);
    },
  };
  window.__kanban = { scene: () => session.snapshot(), submitted: () => submitted };
  const mount = document.querySelector("#root");
  if (!mount) throw new Error("Missing Kanban fixture mount");
  createRoot(mount).render(
    <StrictMode>
      <BoardProvider session={session} plugins={plugins}>
        <Demo />
      </BoardProvider>
    </StrictMode>,
  );
}

void boot().catch((error: unknown) => {
  document.body.textContent = error instanceof Error ? error.message : "Kanban fixture failed";
});
