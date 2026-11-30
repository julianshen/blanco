import { createRoot } from "react-dom/client";
import { collectRuleSet } from "@blanco/editor";
import { createIndexedDbPendingStore } from "@blanco/local";
import type { Result, Scene } from "@blanco/model";
import { Board, BoardProvider, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { createSharedAdapter } from "@blanco/shared-client";
import { createAuthority } from "@blanco/shared-client/testing";
import { size } from "@blanco/theme";

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

const plugins = [] as const;
const rules = must(collectRuleSet(plugins));
const defaults = rules.shape("core.section")?.defaults();
if (!defaults) throw new Error("Missing section shape");
const scene: Scene = {
  format: "blanco",
  version: 1,
  id: "drafts",
  title: "Drafts fixture",
  edges: [],
  assets: [],
  nodes: [
    {
      ...defaults,
      id: "card",
      type: "core.section",
      v: 1,
      parentId: null,
      order: "h",
      assetIds: [],
      pose: { ...defaults.pose, x: 20, y: 25 },
      texts: { title: "Walking time" },
    },
  ],
};
const authority = createAuthority(scene, rules);
const store = createIndexedDbPendingStore({ factory: indexedDB, name: "drafts-fixture" });
const open = async (actor: string): Promise<Session> => {
  let id = 0;
  const options = authority.options(actor);
  return must(
    await createSharedAdapter({
      ...options,
      clock: { ...options.clock, now: Date.now },
      newId: () => `${actor}-txn-${String(++id)}`,
      pendingStore: store,
    }).open({ boardId: scene.id }),
  );
};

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
    readonly __drafts?: {
      readonly deny: () => void;
      readonly delay: () => void;
      readonly remove: () => void;
      readonly restore: () => void;
      readonly sent: () => number;
      readonly accepted: () => number;
      readonly resent: () => readonly string[];
      readonly scene: () => Scene;
    };
  }
}

function SelectCard() {
  const editor = useEditor();
  return (
    <button
      type="button"
      style={{ minHeight: size["target.min"], minWidth: size["target.min"] }}
      onClick={() => {
        editor.execute("core.select.set", { ids: ["card"] }, "host");
      }}
    >
      Select card
    </button>
  );
}

function View({ name, session }: { readonly name: string; readonly session: Session }) {
  return (
    <section aria-label={`${name} view`} style={{ height: 420 }}>
      <BoardProvider session={session} plugins={plugins}>
        <Board.Header />
        <SelectCard />
        <div style={{ height: 275 }}>
          <Board.Canvas />
        </div>
        <Board.Phone followSelection />
        <Board.Inspector />
      </BoardProvider>
    </section>
  );
}

async function main(): Promise<void> {
  const [alice, bob] = await Promise.all([open("Alice"), open("Bob")]);
  await authority.flush();
  const trackDrafts = (): void => {
    for (const draft of alice.drafts?.list() ?? []) authority.recordDraft("Alice", draft.txnId);
  };
  const stop = alice.drafts?.subscribe(trackDrafts);
  trackDrafts();
  window.addEventListener(
    "pagehide",
    () => {
      stop?.();
      void alice.close();
      void bob.close();
    },
    { once: true },
  );
  Object.defineProperty(window, "__drafts", {
    value: {
      deny: () => {
        authority.deny("Alice-txn-1");
      },
      delay: () => {
        authority.delayAcceptance("Alice-txn-1", 1000);
      },
      remove: () => {
        authority.remote([{ op: "node.remove", id: "card" }]);
      },
      restore: () => {
        authority.restore({ ...scene, title: "Restored" });
      },
      sent: () => authority.sent.filter(({ actor }) => actor === "Alice").length,
      accepted: () => authority.accepted.length,
      resent: () => authority.resentDrafts,
      scene: () => bob.snapshot().scene,
    },
  });
  const root = document.getElementById("root");
  if (!root) throw new Error("Missing drafts fixture mount");
  createRoot(root).render(
    <>
      <View name="Alice" session={alice} />
      <View name="Bob" session={bob} />
    </>,
  );
  tick(performance.now());
}
void main();
