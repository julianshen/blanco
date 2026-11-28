import { expect, it } from "vitest";
import { createEditor, collectRuleSet } from "@blanco/editor";
import { createLocalAdapter, createMemoryBackend } from "@blanco/local";
import type { ToolPointer } from "@blanco/editor";
import { demoPlugin } from "./drag-tool";
it("arch p7: demo drag previews without writes, cancels, commits once and ignores zero motion", async () => {
  const rules = collectRuleSet([]);
  if (!rules.ok) throw new Error("rules");
  const backend = createMemoryBackend();
  let writes = 0;
  const result = await createLocalAdapter({
    backend: {
      ...backend,
      applyTransaction(write, claim) {
        writes++;
        return backend.applyTransaction(write, claim);
      },
    },
    rules: rules.value,
    actorId: "user",
    tabId: "tab",
    clock: { now: () => 0, every: () => () => undefined },
  }).open({ boardId: "board" });
  if (!result.ok) throw new Error("session");
  const session = result.value;
  const editor = createEditor(session, { plugins: [demoPlugin()], newId: () => "sticky" });
  editor.execute("core.tool.set", { tool: "demo.drag" }, "host");
  const created = editor.execute("core.node.create", { type: "core.sticky" }, "host");
  if (!created.ok) throw new Error("create");
  await created.value.receipt?.settled;
  const original = session.snapshot().scene.nodes[0]!;
  const pointer = (x: number): ToolPointer => ({
    world: { x, y: 0 },
    buttons: 1,
    pointerType: "mouse",
    modifiers: { shift: false, alt: false, meta: false },
    targets: [original.id],
  });
  editor.pointer("down", pointer(0));
  editor.pointer("move", pointer(30));
  expect(editor.preview()?.nodes[0]?.pose.x).toBe(original.pose.x + 30);
  expect(writes).toBe(1);
  editor.pointer("cancel", pointer(30));
  expect(editor.preview()).toBeNull();
  expect(session.snapshot().scene.nodes[0]?.pose).toEqual(original.pose);
  editor.pointer("down", pointer(0));
  editor.pointer("up", pointer(0));
  expect(writes).toBe(1);
  editor.pointer("down", pointer(0));
  editor.pointer("move", pointer(15));
  editor.pointer("up", pointer(30));
  await expect.poll(() => writes).toBe(2);
  expect(editor.preview()).toBeNull();
  expect(session.snapshot().scene.nodes[0]?.pose.x).toBe(original.pose.x + 30);
  editor.dispose();
  await session.close();
});
