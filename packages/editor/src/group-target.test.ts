import { describe, expect, it } from "vitest";
import type { Endpoint, SceneEdge, SceneNode } from "@blanco/model";
import { enterPath, exitGroupPath, exitPath, groupTarget } from "./group-target";

function makeNode(
  id: string,
  type: SceneNode["type"],
  parentId: string | null = null,
  locked = false,
): SceneNode {
  return {
    id,
    type,
    parentId,
    pose: { x: 0, y: 0, w: 100, h: 100, r: 0 },
    props: {},
    texts: {},
    locked,
    v: 1,
    order: "a0",
    assetIds: [],
  };
}

describe("TASK-176 / TASK-178 group-target", () => {
  const sec = makeNode("sec", "core.section");
  const outer = makeNode("outer", "core.group", "sec");
  const inner = makeNode("inner", "core.group", "outer");
  const lockedGroup = makeNode("locked-g", "core.group", null, true);
  const s1 = makeNode("s1", "core.sticky", "inner");
  const s2 = makeNode("s2", "core.sticky", "outer");
  const sInSec = makeNode("s-sec", "core.sticky", "sec");
  const sInLocked = makeNode("s-locked", "core.sticky", "locked-g");
  const rootSticky = makeNode("s-root", "core.sticky", null);
  const nodes: readonly SceneNode[] = [
    sec,
    outer,
    inner,
    lockedGroup,
    s1,
    makeNode("inner-peer", "core.sticky", "inner"),
    s2,
    sInSec,
    sInLocked,
    rootSticky,
  ];

  it("resolves nested groups and ignores sections in groupTarget", () => {
    expect(groupTarget(nodes, "s1", [])).toBe("outer");
    expect(groupTarget(nodes, "s1", ["sec", "outer"])).toBe("inner");
    expect(groupTarget(nodes, "s1", ["sec", "outer", "inner"])).toBe("s1");
    expect(groupTarget(nodes, "s-sec", [])).toBe("s-sec");
  });

  it("selects a locked group as a unit and handles stale entered paths", () => {
    expect(groupTarget(nodes, "s-locked", [])).toBe("locked-g");
    expect(groupTarget(nodes, "s1", ["deleted-group"])).toBe("outer");
    expect(groupTarget(nodes, "s2", ["sec", "outer", "deleted-child"])).toBe("s2");
  });

  it("enters a group inside a section with full ancestry and rejects invalid targets", () => {
    expect(enterPath(nodes, "outer", [])).toEqual(["sec", "outer"]);
    expect(enterPath(nodes, "inner", ["sec", "outer"])).toEqual(["sec", "outer", "inner"]);
    expect(enterPath(nodes, "missing", [])).toBeUndefined();
    expect(enterPath(nodes, "s1", [])).toBeUndefined();
  });

  it("exitPath returns to the deepest entered group containing hit, trimming trailing sections", () => {
    expect(exitPath(nodes, [], undefined, ["sec", "outer", "inner"])).toEqual([]);
    expect(exitPath(nodes, [], "s-root", ["sec", "outer", "inner"])).toEqual([]);
    expect(exitPath(nodes, [], "s-sec", ["sec", "outer", "inner"])).toEqual([]);
    expect(exitPath(nodes, [], "s2", ["sec", "outer", "inner"])).toEqual(["sec", "outer"]);
    expect(exitPath(nodes, [], "s1", ["sec", "outer", "inner"])).toEqual(["sec", "outer", "inner"]);
  });

  it.each([
    ["s1", "inner-peer", ["sec", "outer", "inner"]],
    ["s1", "s-root", []],
    ["s1", null, []],
    ["s1", "s2", ["sec", "outer"]],
    ["s1", "deleted", []],
  ] as const)("retains common entered containers for endpoints %s and %s", (a, b, expected) => {
    const endpoint = (target: string | null): Endpoint =>
      target === null
        ? { kind: "point", x: 0, y: 0 }
        : { kind: "bound", target, portId: "n", fallback: { x: 0, y: 0 } };
    const edge: SceneEdge = {
      id: "edge",
      type: "core.connector",
      v: 1,
      order: "a0",
      a: endpoint(a),
      b: endpoint(b),
      props: {},
      texts: {},
    };
    expect(exitPath(nodes, [edge], edge.id, ["sec", "outer", "inner"])).toEqual(expected);
  });
  it("exitGroupPath leaves one group level and pops crossed sections with it", () => {
    expect(exitGroupPath(nodes, ["sec", "outer", "inner"])).toEqual(["sec", "outer"]);
    expect(exitGroupPath(nodes, ["sec", "outer"])).toEqual([]);
    expect(exitGroupPath(nodes, [])).toEqual([]);
  });
});
