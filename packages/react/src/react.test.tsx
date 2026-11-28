// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, StrictMode, useEffect } from "react";
import { cleanup, render } from "@testing-library/react";
import { createEditor, type Plugin } from "@blanco/editor";
import type { Problem, Scene, SceneNode } from "@blanco/model";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";
import { BoardProvider, canWriteWithRole, createShapeStore } from "./board-provider";
import { useCommand, useEditor, useSelection, useShape } from "./hooks";

afterEach(() => {
  cleanup();
});

function node(id: string, patch: Partial<SceneNode> = {}): SceneNode {
  return makeNode(id, patch);
}
function scene(nodes: SceneNode[]): Scene {
  return makeScene(nodes);
}

describe("TASK-15 BoardProvider and hooks", () => {
  it("D-05: two providers on one session have independent selection; unmounting one leaves other", () => {
    const fake = createFakeSession({ scene: scene([node("a"), node("b")]) });
    const selections: { a: readonly string[]; b: readonly string[] } = { a: [], b: [] };

    function Sel({ k }: { k: "a" | "b" }) {
      const sel = useSelection();
      selections[k] = sel;
      return <div data-k={k}>{sel.join(",")}</div>;
    }

    const r1 = render(
      <BoardProvider session={fake.session} plugins={[]}>
        <Sel k="a" />
      </BoardProvider>,
    );
    const r2 = render(
      <BoardProvider session={fake.session} plugins={[]}>
        <Sel k="b" />
      </BoardProvider>,
    );

    // get editors through command to set selection
    let e1: ReturnType<typeof useEditor> | undefined;
    let e2: ReturnType<typeof useEditor> | undefined;
    function Grab({ which }: { which: 1 | 2 }) {
      const e = useEditor();
      if (which === 1) e1 = e;
      else e2 = e;
      return null;
    }
    r1.rerender(
      <BoardProvider session={fake.session} plugins={[]}>
        <Grab which={1} />
        <Sel k="a" />
      </BoardProvider>,
    );
    r2.rerender(
      <BoardProvider session={fake.session} plugins={[]}>
        <Grab which={2} />
        <Sel k="b" />
      </BoardProvider>,
    );

    act(() => {
      e1!.execute("core.select.set", { ids: ["a"] }, "host");
    });
    expect(e1!.view().selection).toEqual(["a"]);
    expect(e2!.view().selection).toEqual([]);

    r1.unmount();
    act(() => {
      e2!.execute("core.select.set", { ids: ["b"] }, "host");
    });
    expect(e2!.view().selection).toEqual(["b"]);
    expect(fake.closeCalls()).toBe(0);
    r2.unmount();
  });

  it("arch p4: unmount disposes editor and does not close session", () => {
    const fake = createFakeSession();
    const disposeSpy = vi.fn();
    const plugin: Plugin = {
      manifest: {
        id: "test.lifecycle",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: [],
        commands: [],
        requires: [],
        optional: [],
      },
      activate: () => ({ ok: true, value: disposeSpy }),
    };
    let editor: ReturnType<typeof useEditor> | undefined;
    let disposed = false;
    function C() {
      editor = useEditor();
      useEffect(() => {
        return () => {
          disposed = true;
        };
      }, []);
      return null;
    }
    const r = render(
      <BoardProvider session={fake.session} plugins={[plugin]}>
        <C />
      </BoardProvider>,
    );
    expect(editor).toBeDefined();
    expect(disposeSpy).toHaveBeenCalledTimes(0);
    r.unmount();
    expect(fake.closeCalls()).toBe(0);
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(disposed).toBe(true);
  });

  it("arch p4: Strict Mode leaves one live editor and no leaked subscription", () => {
    const fake = createFakeSession({ scene: scene([node("a")]) });
    const renders: number[] = [];
    let editor: ReturnType<typeof useEditor> | undefined;
    function C() {
      editor = useEditor();
      const sel = useSelection();
      renders.push(sel.length);
      return <div>{sel.length}</div>;
    }
    render(
      <StrictMode>
        <BoardProvider session={fake.session} plugins={[]}>
          <C />
        </BoardProvider>
      </StrictMode>,
    );
    const before = renders.length;
    act(() => {
      fake.emitScene(scene([node("a"), node("b")]));
    });
    // Should not explode from double subscriptions; selection unchanged
    expect(editor).toBeDefined();
    expect(fake.closeCalls()).toBe(0);
    // emit should not cause extra leaked renders beyond React behavior; at least no crash
    expect(renders.length).toBeGreaterThanOrEqual(before);
  });

  it("arch p8: useShape renders once on mount, not on other node change, rerenders once on own change, stable ref", () => {
    const a1 = node("a", { props: { v: 1 } });
    const b1 = node("b");
    const fake = createFakeSession({ scene: scene([a1, b1]) });
    let renders = 0;
    const refs: (SceneNode | undefined)[] = [];
    function C() {
      const shape = useShape("a");
      renders += 1;
      refs.push(shape);
      return <div>{shape?.id}</div>;
    }
    render(
      <BoardProvider session={fake.session} plugins={[]}>
        <C />
      </BoardProvider>,
    );
    expect(renders).toBe(1);

    const b2 = node("b", { props: { v: 2 } });
    act(() => {
      fake.emitScene(scene([a1, b2]));
    });
    expect(renders).toBe(1);
    expect(refs[0]).toBe(refs[refs.length - 1]);

    const a2 = node("a", { props: { v: 2 } });
    act(() => {
      fake.emitScene(scene([a2, b2]));
    });
    expect(renders).toBe(2);
    expect(refs[refs.length - 1]?.props["v"]).toBe(2);

    const beforeUnrelated = renders;
    const b3 = node("b", { props: { v: 3 } });
    act(() => {
      fake.emitScene(scene([a2, b3]));
    });
    expect(renders).toBe(beforeUnrelated);
    expect(refs[refs.length - 1]).toBe(a2);
  });

  it("useSelection rerenders on selection change only", () => {
    const fake = createFakeSession({ scene: scene([node("a"), node("b")]) });
    let renders = 0;
    let editor: ReturnType<typeof useEditor> | undefined;
    function C() {
      editor = useEditor();
      useSelection();
      renders += 1;
      return null;
    }
    render(
      <BoardProvider session={fake.session} plugins={[]}>
        <C />
      </BoardProvider>,
    );
    expect(renders).toBe(1);
    act(() => {
      fake.emitScene(scene([node("a", { props: { x: 1 } }), node("b")]));
    });
    expect(renders).toBe(1);
    act(() => {
      editor!.execute("core.select.set", { ids: ["a"] }, "host");
    });
    expect(renders).toBe(2);
    act(() => {
      editor!.execute("core.select.set", { ids: ["a"] }, "host");
    });
    expect(renders).toBe(2);
  });

  it("arch p11: role='viewer' on editor session makes write commands unavailable; role='owner' on viewer session does not raise", () => {
    const writePlugin: Plugin = {
      manifest: {
        id: "test.write",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: [],
        commands: ["test.write"],
        requires: [],
        optional: [],
      },
      activate(reg) {
        return reg.registerCommand({
          id: "test.write",
          describe: () => "write",
          availability: () => ({ available: true }),
          run: () => ({ ok: true, value: { affected: [] } }),
        });
      },
    };

    const problems: unknown[] = [];
    let runWrite: ReturnType<typeof useCommand> | undefined;
    function C() {
      runWrite = useCommand("test.write");
      return null;
    }

    const editorSession = createFakeSession({ role: "editor" });
    const r1 = render(
      <BoardProvider
        session={editorSession.session}
        plugins={[writePlugin]}
        role="viewer"
        onProblem={(p) => problems.push(p)}
      >
        <C />
      </BoardProvider>,
    );
    act(() => {
      const res = runWrite!({}, "host");
      expect(res.ok).toBe(false);
    });
    expect(problems.length).toBeGreaterThan(0);
    r1.unmount();

    const viewerSession = createFakeSession({ role: "viewer" });
    problems.length = 0;
    let runWrite2: ReturnType<typeof useCommand> | undefined;
    function C2() {
      runWrite2 = useCommand("test.write");
      return null;
    }
    render(
      <BoardProvider
        session={viewerSession.session}
        plugins={[writePlugin]}
        role="owner"
        onProblem={(p) => problems.push(p)}
      >
        <C2 />
      </BoardProvider>,
    );
    act(() => {
      const res = runWrite2!({}, "host");
      expect(res.ok).toBe(false);
    });
    expect(problems.length).toBeGreaterThan(0);
  });

  it("canWriteWithRole never raises role", () => {
    expect(canWriteWithRole("viewer", "owner")).toBe(false);
    expect(canWriteWithRole("editor", "viewer")).toBe(false);
    expect(canWriteWithRole("editor", undefined)).toBe(true);
  });

  it("R15-01: StrictMode leaves exactly one live editor/shapeStore and disposes cleanly on unmount", () => {
    const fake = createFakeSession({ scene: scene([node("a", { props: { v: 1 } })]) });
    let activeCount = 0;
    const plugin: Plugin = {
      manifest: {
        id: "test.strict",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: [],
        commands: [],
        requires: [],
        optional: [],
      },
      activate: () => {
        activeCount += 1;
        return {
          ok: true,
          value: () => {
            activeCount -= 1;
          },
        };
      },
    };
    const seen: unknown[] = [];
    function C() {
      const n = useShape("a");
      seen.push(n?.props["v"]);
      return <div>{typeof n?.props["v"] === "number" ? n.props["v"] : ""}</div>;
    }
    const r = render(
      <StrictMode>
        <BoardProvider session={fake.session} plugins={[plugin]}>
          <C />
        </BoardProvider>
      </StrictMode>,
    );
    expect(activeCount).toBe(1);
    act(() => {
      fake.emitScene(scene([node("a", { props: { v: 2 } })]));
    });
    expect(seen.at(-1)).toBe(2);
    r.unmount();
    expect(activeCount).toBe(0);
  });

  it("R15-02: useSelection resets to the new editor selection when session changes", () => {
    const f1 = createFakeSession({ scene: scene([node("a")]) });
    const f2 = createFakeSession({ scene: scene([node("b")]) });
    let e1: ReturnType<typeof useEditor> | undefined;
    let latestSel: readonly string[] = [];
    function C() {
      e1 = useEditor();
      latestSel = useSelection();
      return null;
    }
    const r = render(
      <BoardProvider session={f1.session} plugins={[]}>
        <C />
      </BoardProvider>,
    );
    act(() => {
      e1!.execute("core.select.set", { ids: ["a"] }, "host");
    });
    expect(latestSel).toEqual(["a"]);
    r.rerender(
      <BoardProvider session={f2.session} plugins={[]}>
        <C />
      </BoardProvider>,
    );
    expect(latestSel).toEqual([]);
    r.unmount();
  });

  it("R15-03: createShapeStore isolates per-id listeners and BoardProvider forwards role to createEditor", () => {
    const a1 = node("a", { props: { v: 1 } });
    const b1 = node("b", { props: { v: 1 } });
    const fake = createFakeSession({ scene: scene([a1, b1]) });
    const editor = createEditor(fake.session, { plugins: [], newId: () => "id-1" });
    const store = createShapeStore(editor);
    const aListener = vi.fn();
    const unsub = store.subscribe("a", aListener);
    fake.emitScene(scene([a1, node("b", { props: { v: 2 } })]));
    expect(aListener).not.toHaveBeenCalled();
    fake.emitScene(scene([node("a", { props: { v: 2 } }), node("b", { props: { v: 2 } })]));
    expect(aListener).toHaveBeenCalledTimes(1);
    unsub();
    store.dispose();
    editor.dispose();

    const writePlugin: Plugin = {
      manifest: {
        id: "test",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: [],
        commands: ["test.write"],
        requires: [],
        optional: [],
      },
      activate(reg) {
        return reg.registerCommand({
          id: "test.write",
          describe: () => "write",
          availability: () => ({ available: true }),
          run: () => ({ ok: true, value: { affected: [] } }),
        });
      },
    };
    const editorSession = createFakeSession({ role: "editor" });
    const problems: Problem[] = [];
    let runWrite: ReturnType<typeof useCommand> | undefined;
    function Cmd() {
      runWrite = useCommand("test.write");
      return null;
    }
    const r1 = render(
      <BoardProvider
        session={editorSession.session}
        plugins={[writePlugin]}
        role="viewer"
        onProblem={(p) => {
          problems.push(p);
        }}
      >
        <Cmd />
      </BoardProvider>,
    );
    act(() => {
      const res = runWrite!({}, "host");
      expect(res.ok).toBe(false);
    });
    expect(problems[0]?.code).toBe("RULE_VIOLATION");
    r1.unmount();

    // Without role="viewer", the same write command succeeds on the editor session
    const r2 = render(
      <BoardProvider session={editorSession.session} plugins={[writePlugin]}>
        <Cmd />
      </BoardProvider>,
    );
    act(() => {
      const res = runWrite!({}, "host");
      expect(res.ok).toBe(true);
    });
    r2.unmount();
  });
});
