import { expect, it } from "vitest";
import { LINKABLE_TYPES, type JsonValue, type Op, type Role, type SceneNode } from "@blanco/model";
import { createRuleSet, runTransaction } from "../index";
import { definitions, node, plugin, scene } from "../test-plugin";
import { coreRules, coreShapes } from "./index";

function run(
  nodes: readonly SceneNode[],
  ops: readonly Op[],
  role: Role = "editor",
  restoredIds = new Set<string>(),
) {
  const rules = createRuleSet({
    shapes: [...coreShapes, ...definitions()],
    rules: [coreRules, plugin()],
  });
  if (!rules.ok) throw new Error(rules.problem.message);
  return runTransaction(rules.value, {
    context: {
      scene: scene({ nodes }),
      actorId: "actor",
      role,
      now: 1,
      readPrivate: () => undefined,
    },
    ops,
    restoredIds,
    env: { requestId: "link" },
  });
}
const sticky = node("source", { type: "core.sticky", props: { color: "yellow" } });
const target = node("target", { type: "core.section" });
const set = (value: JsonValue, path = ["link"]): Extract<Op, { op: "field.set" }> => ({
  op: "field.set",
  target: "node",
  id: sticky.id,
  path,
  value,
});
const clear: Op = { op: "field.unset", target: "node", id: sticky.id, path: ["link"] };
const url = { kind: "url", href: "https://example.org/a" };
const ref = { kind: "node", id: target.id };

it.each(LINKABLE_TYPES)("allows validated links on %s", (type) => {
  const shape = coreShapes.find((s) => s.type === type);
  if (!shape) throw new Error(type);
  const source = node("source", { type, ...shape.defaults() });
  expect(run([source, target], [set(url)]).ok).toBe(true);
  expect(run([source, target], [set(ref)]).ok).toBe(true);
  expect(run([source, target], [set({ kind: "node", id: "source" })]).ok).toBe(false);
  expect(run([source, target], [set({ kind: "node", id: "missing" })]).ok).toBe(false);
});

it("resolves forward references, preserves a deleted target's ID and permits clearing it", () => {
  const linked = { ...sticky, props: { ...sticky.props, link: ref } };
  expect(
    run(
      [],
      [
        { op: "node.add", node: linked },
        { op: "node.add", node: target },
      ],
    ).ok,
  ).toBe(true);
  expect(run([], [{ op: "node.add", node: linked }]).ok).toBe(false);
  const deleted = run([linked, target], [{ op: "node.remove", id: target.id }]);
  if (!deleted.ok) throw new Error(deleted.problem.message);
  const nodes = deleted.value.applied.scene.nodes;
  expect(nodes[0]?.props["link"]).toEqual(ref);
  expect(run(nodes, [set("pink", ["color"])]).ok).toBe(true);
  expect(run(nodes, [set(ref)]).ok).toBe(false);
  const removed = run(nodes, [clear]);
  if (!removed.ok) throw new Error(removed.problem.message);
  expect(removed.value.applied.scene.nodes[0]?.props).toEqual({ color: "yellow" });
});

it("validates raw URL writes including nested changes and new nodes", () => {
  const bad = { kind: "url", href: "javascript:alert(1)" };
  expect(run([sticky], [set(bad)]).ok).toBe(false);
  expect(run([sticky], [set(bad), clear]).ok).toBe(false);
  expect(
    run([{ ...sticky, props: { ...sticky.props, link: url } }], [set(bad.href, ["link", "href"])])
      .ok,
  ).toBe(false);
  expect(
    run([], [{ op: "node.add", node: { ...sticky, props: { ...sticky.props, link: bad } } }]).ok,
  ).toBe(false);
  expect(run([sticky], [set(url)], "viewer").ok).toBe(false);
});

it("rejects links on plugin types but retains unrelated opaque properties", () => {
  const card = node(sticky.id, { props: { opaque: [1, 2] } });
  expect(run([card], [set(url)]).ok).toBe(false);
  expect(run([card], [clear]).ok).toBe(false);
  expect(run([], [{ op: "node.add", node: { ...card, props: { link: ref } } }]).ok).toBe(false);
  const result = run([card, target], [{ ...set({ kind: "node", id: card.id }), id: target.id }]);
  if (!result.ok) throw new Error(result.problem.message);
  expect(result.value.applied.scene.nodes[0]).toEqual(card);
});

it("allows only a restored node record to retain a missing link target", () => {
  const restore = (link: JsonValue, type = sticky.type, rest: readonly Op[] = []) =>
    run(
      [],
      [{ op: "node.add", node: { ...sticky, type, props: { ...sticky.props, link } } }, ...rest],
      "editor",
      new Set([sticky.id]),
    );
  expect(restore(ref).ok).toBe(true);
  expect(restore({ kind: "node", id: sticky.id }).ok).toBe(false);
  expect(restore({ kind: "url", href: "javascript:alert(1)" }).ok).toBe(false);
  expect(restore(ref, node("card").type).ok).toBe(false);
  expect(restore(ref, sticky.type, [set(ref)]).ok).toBe(false);
});
