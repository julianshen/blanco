// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { collectRuleSet, createEditor } from "@blanco/editor";
import { sha256Utf8, type Op, type Scene, type SceneNode } from "@blanco/model";
import type { PanelProps, PresentationPlugin, PresentationRegistry } from "@blanco/react";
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

  const ruleSet = rules.value;
  const submitted: (readonly Op[])[] = [];
  function apply(
    ops: readonly Op[],
    source: TestChange["source"],
  ): ReturnType<TestSession["submit"]> {
    const outcome = runTransaction(ruleSet, {
      context: { actorId: "u1", role: "owner", scene, now: 100, readPrivate: () => null },
      ops,
      env: { requestId: "t" },
    });
    if (!outcome.ok) return outcome;
    seq += 1;
    scene = outcome.value.applied.scene;
    currentSnapshot = { seq, epoch: 0, pendingIds: [] as const, scene };
    const change: TestChange = {
      source,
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
  }
  const session: TestSession = {
    boardId: "ws-1",
    role: "owner",
    capabilities: [...capabilities],
    snapshot: () => currentSnapshot,
    status: () => localStatus,
    submit(ops) {
      submitted.push(ops);
      return apply(ops, "local");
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
            {
              op: "text.replaceIf",
              at: { nodeId, field },
              expectedHash: sha256Utf8(cur),
              text: next,
            },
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
  return {
    session,
    editor,
    plugin,
    submitted,
    remote: (ops: readonly Op[]) => apply(ops, "remote"),
  };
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

  it.each([
    [1, "1 point per member · 1 idea · No deadline"],
    [3, "3 points per member · 1 idea · No deadline"],
  ])("U-02: round summary uses %s point(s) and idea(s)", async (budget, summary) => {
    const { session, editor } = openWorkshopFixture();
    const changed = session.submit([
      { op: "field.set", target: "node", id: "round-1", path: ["budgetPerMember"], value: budget },
    ]);
    if (!changed.ok) throw new Error(changed.problem.message);
    const view = render(<WorkshopBoardSurface editor={editor} actorId="u1" />);
    try {
      expect(screen.getByText(summary)).toBeTruthy();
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

function getPanel(plugin: PresentationPlugin, node: SceneNode, surface: PanelProps["surface"]) {
  const panels: Parameters<PresentationRegistry["registerPanel"]>[1][] = [];
  const registration = plugin.present({
    registerView: () => ({ ok: true, value: () => undefined }),
    registerPanel(_id, panel) {
      if (panel.appliesTo([node])) panels.push(panel);
      return { ok: true, value: () => undefined };
    },
  });
  if (!registration.ok) throw new Error(registration.problem.message);
  registration.value();
  expect(panels).toHaveLength(1);
  const Panel = panels[0]?.[surface];
  if (!Panel) throw new Error("Missing registered panel");
  return Panel;
}

it.each(["sidebar", "sheet"] as const)(
  "TASK-62: theme %s preserves title composition and lists its ideas",
  async (surface) => {
    const { session, editor, plugin, submitted, remote } = openWorkshopFixture();
    const theme = session.snapshot().scene.nodes.find(({ id }) => id === "theme-1")!;
    try {
      const Panel = getPanel(plugin, theme, surface);
      render(<Panel editor={editor} selection={[theme.id]} surface={surface} />);
      const title = screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });
      expect(title.value).toBe("Before the trip");
      expect(screen.getByText("Offline checklist")).toBeTruthy();
      title.focus();
      title.setSelectionRange(title.value.length, title.value.length);
      fireEvent.compositionStart(title);
      fireEvent.input(title, { target: { value: "Before the trip 部" } });
      act(() => {
        expect(
          remote([
            {
              op: "node.place",
              id: theme.id,
              parentId: null,
              order: theme.order,
              pose: { ...theme.pose, x: 80 },
            },
          ]).ok,
        ).toBe(true);
      });
      expect(screen.getByRole("textbox", { name: "Title" })).toBe(title);
      expect(document.activeElement).toBe(title);
      expect(title.value).toBe("Before the trip 部");
      expect(submitted).toEqual([]);
      fireEvent.compositionEnd(title, { data: " 部" });
      expect(submitted).toEqual([
        [
          {
            op: "text.replaceIf",
            at: { nodeId: theme.id, field: "title" },
            expectedHash: sha256Utf8("Before the trip"),
            text: "Before the trip 部",
          },
        ],
      ]);
      fireEvent.input(title, { target: { value: "" } });
      fireEvent.blur(title);
      await waitFor(() => {
        expect(screen.getByRole("alert").textContent).toContain("title must be string");
      });
      expect(session.snapshot().scene.nodes.find(({ id }) => id === theme.id)?.texts["title"]).toBe(
        "Before the trip 部",
      );
    } finally {
      cleanup();
      editor.dispose();
      await session.close();
    }
  },
);

it.each(["sidebar", "sheet"] as const)(
  "TASK-62: candidate %s votes only for its own round and explains a rule refusal",
  async (surface) => {
    const { session, editor, plugin, submitted, remote } = openWorkshopFixture();
    const round = session.snapshot().scene.nodes.find(({ id }) => id === "round-1")!;
    const candidate = session.snapshot().scene.nodes.find(({ id }) => id === "cand-1")!;
    const other = {
      ...candidate,
      id: "cand-2",
      order: "d2",
      props: { ...candidate.props, roundId: "round-2" },
    };
    expect(
      remote([
        {
          op: "node.add",
          node: {
            ...round,
            id: "round-2",
            order: "c2",
            texts: { title: "Second round" },
            props: { ...round.props, localPractice: true },
          },
        },
        { op: "node.add", node: other },
      ]).ok,
    ).toBe(true);
    try {
      const Panel = getPanel(plugin, other, surface);
      render(<Panel editor={editor} selection={[other.id]} surface={surface} />);
      expect(screen.getByText("Offline checklist")).toBeTruthy();
      expect(screen.getByText("Second round")).toBeTruthy();
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(screen.queryByRole("combobox")).toBeNull();
      const vote = screen.getByRole<HTMLButtonElement>("button", { name: "+1 vote" });
      expect(vote.disabled).toBe(false);
      fireEvent.click(vote);
      if (surface === "sheet") {
        expect(submitted).toEqual([]);
        expect(vote.closest('[data-blanco-pending-text="true"]')).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Submit" }));
        expect(vote.closest('[data-blanco-pending-text="true"]')).toBeNull();
      }
      expect(submitted).toEqual([
        [
          {
            op: "domain.run",
            command: "blanco.workshop.vote",
            input: { roundId: "round-2", ideaId: "sticky-1", delta: 1 },
          },
        ],
      ]);
      expect(screen.getByText(/Your votes: 1/)).toBeTruthy();
      expect(
        session.snapshot().scene.nodes.find(({ id }) => id === candidate.id)?.props["votes"],
      ).toEqual({});
      act(() => {
        expect(
          remote([
            { op: "field.set", target: "node", id: "round-2", path: ["deadline"], value: 99 },
          ]).ok,
        ).toBe(true);
      });
      fireEvent.click(vote);
      if (surface === "sheet") fireEvent.click(screen.getByRole("button", { name: "Submit" }));
      await waitFor(() => {
        expect(screen.getByRole("alert").textContent).toContain("Voting deadline has passed");
      });
      expect(submitted).toHaveLength(2);
      expect(
        session.snapshot().scene.nodes.find(({ id }) => id === other.id)?.props["votes"],
      ).toEqual({ u1: 1 });
    } finally {
      cleanup();
      editor.dispose();
      await session.close();
    }
  },
);

it("TASK-62: theme and candidate controls select stable IDs without writing", async () => {
  const { session, editor, submitted } = openWorkshopFixture();
  try {
    render(<WorkshopBoardSurface editor={editor} />);
    fireEvent.click(screen.getByRole("button", { name: "Before the trip" }));
    expect(editor.view().selection).toEqual(["theme-1"]);
    const details = screen.getByRole("button", { name: "Candidate details for Offline checklist" });
    expect(details.textContent).toBe("Candidate details");
    fireEvent.click(details);
    expect(editor.view().selection).toEqual(["cand-1"]);
    expect(submitted).toEqual([]);
  } finally {
    cleanup();
    editor.dispose();
    await session.close();
  }
});

it("TASK-62: the shared phone vote review invalidates a switch to a different active round", async () => {
  const { session, editor, submitted, remote } = openWorkshopFixture();
  const round = session.snapshot().scene.nodes.find(({ id }) => id === "round-1")!;
  const candidate = session.snapshot().scene.nodes.find(({ id }) => id === "cand-1")!;
  expect(
    remote([
      { op: "field.set", target: "node", id: round.id, path: ["localPractice"], value: true },
      {
        op: "node.add",
        node: {
          ...round,
          id: "round-2",
          order: "c2",
          props: { ...round.props, localPractice: true },
        },
      },
      {
        op: "node.add",
        node: {
          ...candidate,
          id: "cand-2",
          order: "d2",
          props: { ...candidate.props, roundId: "round-2" },
        },
      },
    ]).ok,
  ).toBe(true);
  try {
    render(
      <WorkshopStickyInspector
        editor={editor}
        selection={["sticky-1"]}
        surface="sheet"
        actorId="u1"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "+1 vote" }));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Submit" }).disabled).toBe(false);
    act(() => {
      expect(
        remote([{ op: "field.set", target: "node", id: round.id, path: ["closed"], value: true }])
          .ok,
      ).toBe(true);
    });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Submit" }).disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("Review the action again");
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(submitted).toEqual([]);
  } finally {
    cleanup();
    editor.dispose();
    await session.close();
  }
});
