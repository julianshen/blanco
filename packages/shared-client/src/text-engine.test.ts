import * as Y from "yjs";
import { expect, it } from "vitest";
import { encodeBase64, TextFields } from "./text-engine";

it("TASK73-V03: a rejected map update preserves the field document and exported state", () => {
  const fields = new TextFields();
  const at = { nodeId: "n", field: "title" };
  expect(fields.text(at, "before")).toBe("before");
  const safe = fields.exportState();
  const map = new Y.Doc();
  map.getMap("text").set("shape", "not text");
  const rejected = fields.apply("before", {
    op: "text.edit",
    at,
    engine: "yjs-v1",
    base: encodeBase64(Y.encodeStateVector(new Y.Doc())),
    data: encodeBase64(Y.encodeStateAsUpdate(map)),
  });
  expect(rejected).toMatchObject({ ok: false, problem: { code: "VALIDATION" } });
  expect(fields.exportState()).toEqual(safe);
  expect(fields.edit(at, 6, 6, "!", "before")).toMatchObject({
    ok: true,
    value: { text: "before!" },
  });
});
