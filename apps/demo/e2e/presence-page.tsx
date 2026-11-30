import { useCallback, useState, useSyncExternalStore, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { collectRuleSet } from "@blanco/editor";
import { exportPng, exportSvg } from "@blanco/export";
import type { Result, Scene } from "@blanco/model";
import { Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { createSharedAdapter } from "@blanco/shared-client";
import { createAuthority } from "@blanco/shared-client/testing";

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

const plugins = [] as const;
const rules = must(collectRuleSet(plugins));
const defaults = rules.shape("core.sticky")?.defaults();
if (!defaults) throw new Error("Missing sticky shape");
const scene: Scene = {
  format: "blanco",
  version: 1,
  id: "presence",
  title: "Presence",
  edges: [],
  assets: [],
  nodes: [
    {
      ...defaults,
      id: "card",
      type: "core.sticky",
      order: "h",
      v: 1,
      parentId: null,
      assetIds: [],
      pose: { ...defaults.pose, x: 20, y: 20, w: 90, h: 65 },
      texts: { body: "Local content" },
    },
  ],
};
const authority = createAuthority(scene, rules);
const open = async (name: string): Promise<Session> =>
  must(await createSharedAdapter(authority.options(name)).open({ boardId: scene.id }));
function tick(previous: number): void {
  const now = performance.now();
  void authority.advance(now - previous).then(() => {
    window.setTimeout(() => {
      tick(now);
    }, 17);
  });
}

declare global {
  interface Window {
    readonly __presenceProbe?: () => Promise<{
      readonly svg: string;
      readonly png: readonly number[];
    }>;
  }
}

function Actions(): ReactNode {
  const editor = useEditor();
  const camera = useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    () => editor.view().camera,
  );
  return (
    <>
      <button
        type="button"
        onClick={() => {
          editor.execute("core.view.pan", { dx: 48, dy: 12 }, "toolbar");
        }}
      >
        Pan view
      </button>
      <output hidden data-presence-camera="">
        {JSON.stringify(camera)}
      </output>
    </>
  );
}

function View({ name, session }: { readonly name: string; readonly session: Session }): ReactNode {
  return (
    <section aria-label={`${name} view`} style={{ width: name === "Bob" ? "80%" : "100%" }}>
      <BoardProvider session={session} plugins={plugins}>
        <Board.Header />
        <Actions />
        <div style={{ height: 180 }}>
          <Board.Canvas />
        </div>
      </BoardProvider>
    </section>
  );
}

function Fixture({ alice, bob }: { readonly alice: Session; readonly bob: Session }): ReactNode {
  const [shown, show] = useState(true);
  const [joining, setJoining] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          show(false);
          void alice.close();
        }}
      >
        Close Alice
      </button>
      <button
        type="button"
        disabled={joining}
        onClick={() => {
          setJoining(true);
          void open("Yuki").then((yuki) => {
            yuki.presence?.set({ device: "phone", selection: [] });
          });
        }}
      >
        Join Yuki
      </button>
      {shown && <View name="Alice" session={alice} />}
      <View name="Bob" session={bob} />
    </>
  );
}

async function main(): Promise<void> {
  const [alice, bob] = await Promise.all([open("Alice"), open("Bob")]);
  await authority.flush();
  Object.defineProperty(window, "__presenceProbe", {
    value: async () => {
      const svg = must(
        exportSvg({
          scene: bob.snapshot().scene,
          shape: (type) => rules.shape(type),
          scope: { kind: "board" },
          fallback: "placeholder",
        }),
      );
      const png = must(await exportPng(svg));
      return { svg: svg.svg, png: Array.from(new Uint8Array(await png.arrayBuffer())) };
    },
  });
  const root = document.getElementById("root");
  if (!root) throw new Error("Missing presence fixture mount");
  createRoot(root).render(<Fixture alice={alice} bob={bob} />);
  tick(performance.now());
}
void main();
