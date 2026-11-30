// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { collectRuleSet, createEditor } from "@blanco/editor";
import type { Op, Scene, SceneNode } from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import {
  WorkshopBoardSurface,
  WorkshopRoundInspector,
  WorkshopStickyInspector,
  createWorkshopPlugin,
} from "./index";

afterEach(cleanup);

type TestSession = Parameters<typeof createEditor>[0];
type TestChange = Parameters<Parameters<TestSession["subscribe"]>[0]>[0];

function makeNodes(): readonly SceneNode[] {
  return [
    {
      id: "theme-1",
      type: "blanco.workshop.theme",
      v: 1,
      parentId: null,
      order: "a1",
      pose: { x: 0, y: 0, w: 300, h: 160, r: 0 },
      props: {},
      texts: { title: "Before the trip" },
      assetIds: [],
    },
    {
      id: "theme-2",
      type: "blanco.workshop.theme",
      v: 1,
      parentId: null,
      order: "a2",
      pose: { x: 320, y: 0, w: 300, h: 160, r: 0 },
      props: {},
      texts: { title: "On the street" },
      assetIds: [],
    },
    {
      id: "sticky-1",
      type: "blanco.workshop.sticky",
      v: 1,
      parentId: null,
      order: "b1",
      pose: { x: 10, y: 10, w: 180, h: 120, r: 0 },
      props: { themeId: "theme-1" },
      texts: { body: "Offline checklist" },
      assetIds: [],
    },
    {
      id: "round-1",
      type: "blanco.workshop.round",
      v: 1,
      parentId: null,
      order: "c1",
      pose: { x: 0, y: 200, w: 260, h: 120, r: 0 },
      props: { budgetPerMember: 2, deadline: null, closed: false, localPractice: false },
      texts: { title: "Which idea to test?" },
      assetIds: [],
    },
    {
      id: "cand-1",
      type: "blanco.workshop.candidate",
      v: 1,
      parentId: null,
      order: "d1",
      pose: { x: 0, y: 0, w: 180, h: 72, r: 0 },
      props: { roundId: "round-1", ideaId: "sticky-1", votes: {} },
      texts: {},
      assetIds: [],
    },
  ];
}

function openWorkshopFixture(capabilities: readonly ("sharedVoting" | "history")[] = []) {
  const plugin = createWorkshopPlugin({ actorId: "u1" });
  const rules = collectRuleSet([plugin]);
  if (!rules.ok) throw new Error(rules.problem.message);
  let seq = 1;
  let scene: Scene = {
    format: "blanco",
    version: 1,
    id: "ws-1",
    title: "Workshop",
    nodes: [...makeNodes()],
    edges: [],
    assets: [],
  };
  let currentSnapshot = { seq: 1, epoch: 0, pendingIds: [] as const, scene };
  const localStatus = { kind: "local", durable: true } as const;
  const listeners = new Set<(change: TestChange) => void>();
  const textContent = (nodeId: string, field: string): string =>
    scene.nodes.find((n) => n.id === nodeId)?.texts[field] ?? "";

  const session: TestSession = {
    boardId: "ws-1",
    role: "owner",
    capabilities: [...capabilities],
    snapshot: () => currentSnapshot,
    status: () => localStatus,
    submit(ops: readonly Op[]) {
      const outcome = runTransaction(rules.value, {
        context: { actorId: "u1", role: "owner", scene, now: 100, readPrivate: () => null },
        ops,
        env: { requestId: "t" },
      });
      if (!outcome.ok) return outcome;
      seq += 1;
      scene = outcome.value.applied.scene;
      currentSnapshot = { seq, epoch: 0, pendingIds: [] as const, scene };
      const change: TestChange = {
        source: "local",
        affected: outcome.value.applied.affected,
        snapshot: currentSnapshot,
      };
      for (const listener of listeners) listener(change);
      return {
        ok: true as const,
        value: {
          txnId: `tx-${String(seq)}`,
          affected: outcome.value.applied.affected,
          local: "persisted" as const,
          settled: Promise.resolve({
            ok: true as const,
            value: { seq, epoch: 0, outcome: "applied" as const, skipped: [] },
          }),
        },
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    subscribeStatus: () => () => undefined,
    text({ nodeId, field }: { readonly nodeId: string; readonly field: string }) {
      return {
        at: { nodeId, field },
        read: () => textContent(nodeId, field),
        anchorAt: (index: number) => String(index),
        indexOf: (anchor: string) => Number(anchor),
        replace(from: string, to: string, insert: string) {
          const cur = textContent(nodeId, field);
          const next = `${cur.slice(0, Number(from))}${insert}${cur.slice(Number(to))}`;
          return session.submit([
            { op: "field.set", target: "node", id: nodeId, path: ["texts", field], value: next },
          ]);
        },
        subscribe: () => () => undefined,
        release: () => undefined,
      };
    },
    assets: {
      stage: () => Promise.reject(new Error("unused")),
      status: () => "unavailable",
      retry: () => Promise.reject(new Error("unused")),
      read: () => Promise.reject(new Error("unused")),
    },
    close: () => Promise.resolve(),
  };

  const editor = createEditor(session, { plugins: [plugin], newId: () => "id" });
  return { session, editor };
}

describe("TASK-34 U-02 workshop & dot voting UI", () => {
  it("TASK-58: inline vote and retract names start with their visible labels", async () => {
    const { session, editor } = openWorkshopFixture();
    expect(
      session.submit([
        { op: "field.set", target: "node", id: "round-1", path: ["localPractice"], value: true },
      ]).ok,
    ).toBe(true);
    const view = render(<WorkshopBoardSurface editor={editor} actorId="u1" />);
    try {
      const vote = screen.getByRole("button", { name: "+1, vote for Offline checklist" });
      const retract = screen.getByRole("button", {
        name: "-1, retract vote for Offline checklist",
      });
      expect(vote.textContent).toBe("+1");
      expect(retract.textContent).toBe("-1");
      fireEvent.click(vote);
      expect(screen.getByLabelText("Votes for Offline checklist").textContent).toBe("1 vote");
      fireEvent.click(retract);
      expect(screen.getByLabelText("Votes for Offline checklist").textContent).toBe("0 votes");
    } finally {
      view.unmount();
      editor.dispose();
      await session.close();
    }
  });

  it("requires local practice round when sharedVoting is absent, updates remaining points on vote/retract, and ends round", async () => {
    const { session, editor } = openWorkshopFixture([]);
    render(
      <>
        <WorkshopBoardSurface editor={editor} actorId="u1" />
        <WorkshopStickyInspector
          editor={editor}
          selection={["sticky-1"]}
          surface="sidebar"
          actorId="u1"
        />
        <WorkshopRoundInspector
          editor={editor}
          selection={["round-1"]}
          surface="sidebar"
          actorId="u1"
        />
      </>,
    );

    // Without sharedVoting and before localPractice, surface +1 vote is disabled and Start local practice round is offered
    const surfaceVoteBtn = screen.getByRole<HTMLButtonElement>("button", {
      name: "+1, vote for Offline checklist",
    });
    expect(surfaceVoteBtn.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Start local practice round" }));
    await waitFor(() => {
      expect(screen.getAllByText(/Local practice round/).length).toBeGreaterThanOrEqual(1);
    });

    // Vote twice (budget is 2) and watch remaining points drop 2 -> 1 -> 0
    expect(screen.getAllByLabelText("Points remaining")[0]?.textContent).toContain("2");
    fireEvent.click(screen.getByRole("button", { name: "+1 vote" }));
    await waitFor(() => {
      expect(screen.getAllByLabelText("Points remaining")[0]?.textContent).toContain("1");
    });
    fireEvent.click(screen.getByRole("button", { name: "+1 vote" }));
    await waitFor(() => {
      expect(screen.getAllByLabelText("Points remaining")[0]?.textContent).toContain("0");
    });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "+1 vote" }).disabled).toBe(true);

    // Retract once -> remaining points returns to 1
    fireEvent.click(screen.getByRole("button", { name: "Retract vote" }));
    await waitFor(() => {
      expect(screen.getAllByLabelText("Points remaining")[0]?.textContent).toContain("1");
    });

    // Non-drag theme change in inspector
    fireEvent.change(screen.getByLabelText("Theme"), { target: { value: "theme-2" } });
    await waitFor(() => {
      const s = session.snapshot().scene.nodes.find((n) => n.id === "sticky-1");
      expect(s?.props["themeId"]).toBe("theme-2");
    });

    // Facilitator ends round
    fireEvent.click(screen.getAllByRole("button", { name: "End round" })[0]!);
    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "Round closed" }).length).toBeGreaterThanOrEqual(
        1,
      );
    });

    editor.dispose();
    await session.close();
  });
});
