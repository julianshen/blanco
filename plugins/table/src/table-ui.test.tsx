// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { collectRuleSet, createEditor } from "@blanco/editor";
import type { Op, Scene } from "@blanco/model";
import { runTransaction } from "@blanco/rules";
import { afterEach, expect, it } from "vitest";
import { tablePlugin } from "./index";
import { TableInspector } from "./inspector";
import { TABLE_COMMANDS, tableEntity, tableFields } from "./rules";

afterEach(cleanup);

type Session = Parameters<typeof createEditor>[0];
type Change = Parameters<Parameters<Session["subscribe"]>[0]>[0];

function fixture(secondTable = false) {
  const rules = collectRuleSet([tablePlugin]);
  if (!rules.ok) throw new Error(rules.problem.message);
  const scene: Scene = {
    format: "blanco",
    version: 1,
    id: "table-test",
    title: "Tables",
    assets: [],
    edges: [],
    nodes: [
      {
        ...tableEntity.defaults(),
        id: "customers",
        parentId: null,
        order: "h",
        type: tableEntity.type,
        v: 1,
        assetIds: [],
      },
    ],
  };
  const nodes = secondTable
    ? [...scene.nodes, { ...scene.nodes[0]!, id: "orders", order: "m" }]
    : scene.nodes;
  let state = { scene: { ...scene, nodes }, seq: 0, epoch: 0, pendingIds: [] };
  const submissions: { readonly ops: readonly Op[]; readonly description: string | undefined }[] =
    [];
  const listeners = new Set<(change: Change) => void>();
  const session: Session = {
    boardId: scene.id,
    role: "owner",
    capabilities: [],
    snapshot: () => state,
    status: () => ({ kind: "local", durable: false }),
    submit(ops, options) {
      submissions.push({ ops, description: options?.description });
      const result = runTransaction(rules.value, {
        context: {
          scene: state.scene,
          actorId: "owner",
          role: "owner",
          now: 0,
          readPrivate: () => undefined,
        },
        env: { requestId: "test" },
        ops,
      });
      if (!result.ok) return result;
      state = { ...state, scene: result.value.applied.scene, seq: state.seq + 1 };
      const affected = result.value.applied.affected;
      for (const listener of listeners) listener({ source: "local", snapshot: state, affected });
      return {
        ok: true,
        value: {
          txnId: String(state.seq),
          affected,
          local: "persisted",
          settled: Promise.resolve({
            ok: true,
            value: { seq: state.seq, epoch: state.epoch, outcome: "applied", skipped: [] },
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
    text() {
      throw new Error("Not used");
    },
    assets: {
      stage() {
        throw new Error("Not used");
      },
      status: () => "unavailable",
      read() {
        throw new Error("Not used");
      },
      retry() {
        throw new Error("Not used");
      },
    },
    close: () => Promise.resolve(),
  };
  let count = 0;
  const editor = createEditor(session, {
    plugins: [tablePlugin],
    newId: () => `field-${String(++count)}`,
  });
  return { editor, session, submissions, listeners };
}

it.each(["sidebar", "sheet"] as const)(
  "P-03, P-04: %s field actions each submit one transaction",
  (surface) => {
    const { editor, session, submissions, listeners } = fixture();
    const view = render(
      <TableInspector editor={editor} selection={["customers"]} surface={surface} />,
    );
    function add(name: string) {
      const form = screen.getByRole("form", { name: "Add field" });
      fireEvent.change(within(form).getByRole("textbox", { name: "Field name" }), {
        target: { value: name },
      });
      fireEvent.click(within(form).getByRole("button", { name: "Add field" }));
    }
    add("email");
    add("customer_id");
    const row = within(screen.getByRole("group", { name: "customer_id" }));
    const input = row.getByRole("textbox", { name: "Field name" });
    fireEvent.change(input, { target: { value: "id" } });
    expect(input.getAttribute("data-blanco-pending-text")).toBe("true");
    fireEvent.click(row.getByRole("button", { name: "Rename field" }));
    expect(input.getAttribute("data-blanco-pending-text")).toBe("false");
    const renamed = within(screen.getByRole("group", { name: "id" }));
    expect(renamed.getByRole("textbox", { name: "Field name" })).toBe(input);
    fireEvent.click(renamed.getByRole("button", { name: "Move up" }));
    fireEvent.click(renamed.getByRole("button", { name: "Remove field" }));
    expect(
      submissions.map(({ ops, description }) => [
        ops.length,
        ops[0]?.op === "domain.run" ? ops[0].command : null,
        description,
      ]),
    ).toEqual([
      [1, TABLE_COMMANDS.add, "Add table field"],
      [1, TABLE_COMMANDS.add, "Add table field"],
      [1, TABLE_COMMANDS.rename, "Rename table field"],
      [1, TABLE_COMMANDS.move, "Reorder table field"],
      [1, TABLE_COMMANDS.remove, "Remove table field"],
    ]);
    const node = session.snapshot().scene.nodes[0];
    expect(node && tableFields(node).map((field) => field.name)).toEqual(["email"]);
    view.unmount();
    editor.dispose();
    expect(listeners.size).toBe(0);
  },
);

it("R7-B: a primary-key draft belongs to its selected table", () => {
  const { editor, session } = fixture(true);
  const view = (id: string) => (
    <TableInspector editor={editor} selection={[id]} surface="sidebar" />
  );
  const host = render(view("customers"));
  fireEvent.click(screen.getByRole("checkbox", { name: "Primary key" }));
  expect(screen.getByRole("checkbox").getAttribute("data-blanco-pending-text")).toBe("true");
  host.rerender(view("orders"));
  const form = within(screen.getByRole("form", { name: "Add field" }));
  fireEvent.change(form.getByLabelText("Field name"), { target: { value: "total" } });
  fireEvent.click(form.getByRole("button", { name: "Add field" }));
  expect(tableFields(session.snapshot().scene.nodes.find((n) => n.id === "orders")!)).toMatchObject(
    [{ name: "total", key: false }],
  );
});
