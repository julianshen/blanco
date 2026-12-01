import { collectRuleSet } from "@blanco/editor";
import { createWorkshopPlugin, WorkshopBoardSurface } from "@blanco/plugin-workshop";
import { Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { createRoot } from "react-dom/client";
import { openSharedBoard, sharedRoute, type DemoIdentity } from "../src/shared-server-api";

function Workshop({ actorId }: { readonly actorId: DemoIdentity }) {
  return <WorkshopBoardSurface editor={useEditor()} actorId={actorId} />;
}

async function mount(): Promise<void> {
  const route = sharedRoute(new URL(location.href));
  const { room, identity } = route;
  if (!room) throw new Error("A shared board is required");
  const plugins = [createWorkshopPlugin({ actorId: identity })];
  const rules = collectRuleSet(plugins);
  if (!rules.ok) throw new Error(rules.problem.message);
  const opened = await openSharedBoard(route, room, rules.value, new AbortController().signal);
  if (!opened.ok) throw new Error(opened.problem.message);
  const live = opened.value;
  if (live.status().kind !== "online") {
    await new Promise<void>((resolve) => {
      const stop = live.subscribeStatus((status) => {
        if (status.kind === "online") {
          stop();
          resolve();
        }
      });
    });
  }
  const { history } = live;
  if (!history) throw new Error("The authority did not negotiate history");
  // The demo host does not surface shared Workshop voting. Enable the existing plugin UI
  // hint in this fixture while retaining the real shared session for all reads and submits.
  const workshopSession: Session = {
    boardId: live.boardId,
    get role() {
      return live.role;
    },
    get capabilities(): Session["capabilities"] {
      return [...live.capabilities, "sharedVoting"];
    },
    snapshot: () => live.snapshot(),
    subscribe: (listener) => live.subscribe(listener),
    status: () => live.status(),
    subscribeStatus: (listener) => live.subscribeStatus(listener),
    submit: (ops, options) => live.submit(ops, options),
    text: (at) => live.text(at),
    assets: live.assets,
    history,
    close: () => live.close(),
  };
  const root = document.getElementById("root");
  if (!root) throw new Error("Missing workshop root");
  createRoot(root).render(
    <div style={{ height: "100dvh" }}>
      <BoardProvider session={workshopSession} plugins={plugins}>
        <Board.Header />
        <main style={{ padding: "12px 12px 90px 64px" }}>
          <Workshop actorId={identity} />
        </main>
        <Board.Toolbar followSelection />
      </BoardProvider>
    </div>,
  );
}

void mount().catch((error: unknown) => {
  document.body.textContent = error instanceof Error ? error.message : String(error);
});
