// @vitest-environment jsdom
import { expect, it } from "vitest";
import { createEditor } from "@blanco/editor";
import { copySelectionToClipboard, pasteFromClipboard } from "./board-clipboard";
import { createFakeSession, makeNode, makeScene } from "./test-fake-session";

it("X-09: clipboard paste keeps external links only on their source board, even when IDs collide", async () => {
  const link = { kind: "node", id: "target" };
  const source = makeNode("source", {
    type: "core.rect",
    props: { fill: "#123456", stroke: null, link },
  });
  const target = makeNode("target", { type: "core.rect", props: { fill: null, stroke: null } });
  let serial = 0;
  const board = (id: string) => {
    const fake = createFakeSession({ scene: { ...makeScene([source, target]), id } });
    return {
      fake,
      editor: createEditor(fake.session, { plugins: [], newId: () => "copy-" + String(++serial) }),
    };
  };
  const first = board("first");
  const second = board("second");
  try {
    expect(first.editor.execute("core.select.set", { ids: ["source"] }, "host").ok).toBe(true);
    const clipboard: { current: string | null } = { current: null };
    expect(await copySelectionToClipboard(first.editor, clipboard)).toBe(true);
    for (const current of [first, second]) {
      await pasteFromClipboard(current.editor, clipboard);
      const op = current.fake.submitted.at(-1)?.ops[0];
      expect(op?.op).toBe("node.add");
      if (op?.op !== "node.add") throw Error("missing pasted node");
      expect(op.node.props["link"]).toEqual(current === first ? link : undefined);
      expect(op.node.props["fill"]).toBe("#123456");
    }
  } finally {
    first.editor.dispose();
    second.editor.dispose();
  }
});
