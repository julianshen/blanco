import { createTestId } from "./test-fake-session";
import { describe, expect, it } from "vitest";
import type { DomainRules, ShapeDefinition } from "@blanco/rules";
import type { Plugin } from "./contracts";
import { createEditor } from "./create-editor";
import { collectRuleSet } from "./registry";
import { createFakeSession, makeNode } from "./test-fake-session";

function makeShape(type: string): ShapeDefinition {
  return {
    type,
    v: 1,
    defaults: () => ({ pose: { x: 0, y: 0, w: 10, h: 10, r: 0 }, props: {}, texts: {} }),
    validate: () => [],
    migrateOne: (n) => ({ ok: true, value: n }),
    geometry: {
      bounds: (n) => ({ x: 0, y: 0, w: n.pose.w, h: n.pose.h, r: 0 }),
      hitTest: () => true,
      ports: () => [],
    },
    accessibleName: (n) => n.id,
    fieldAccess: () => "writable",
  };
}

function makeRules(pluginId: string): DomainRules {
  return {
    pluginId,
    version: "1.0.0",
    authorizeAndExpand: () => ({ ok: true, value: { ops: [], privateWrites: [], warnings: [] } }),
    validateFinal: () => [],
    onTargetRemoved: () => "free-endpoint",
  };
}

describe("registry, plugin lifecycle, and collectRuleSet", () => {
  it("product p13: a duplicate registration returns CONFLICT; a failing plugin is failed, its partial registrations are gone, and the next plugin is active", () => {
    const fake = createFakeSession();
    let partialCleanupCalled = 0;

    const firstPlugin: Plugin = {
      manifest: {
        id: "alpha",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: ["alpha.card"],
        commands: ["alpha.move"],
        requires: [],
        optional: [],
      },
      activate(reg) {
        const s = reg.registerShape(makeShape("alpha.card"));
        expect(s.ok).toBe(true);
        const dup = reg.registerShape(makeShape("alpha.card"));
        expect(dup.ok).toBe(false);
        if (!dup.ok) expect(dup.problem.code).toBe("CONFLICT");

        return {
          ok: true,
          value: () => {
            partialCleanupCalled += 1;
          },
        };
      },
    };

    const secondPlugin: Plugin = {
      manifest: {
        id: "beta",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: ["beta.note"],
        commands: ["beta.add"],
        requires: [],
        optional: [],
      },
      activate(reg) {
        const s = reg.registerShape(makeShape("beta.note"));
        const c = reg.registerCommand({
          id: "beta.add",
          describe: () => "Add note",
          availability: () => ({ available: true }),
          run: () => ({ ok: true, value: { affected: [] } }),
        });
        expect(s.ok && c.ok).toBe(true);
        return { ok: true, value: () => undefined };
      },
    };

    const editor = createEditor(fake.session, {
      newId: createTestId(),
      plugins: [firstPlugin, secondPlugin],
    });
    const statuses = editor.pluginStatus();
    expect(statuses).toHaveLength(2);
    expect(statuses[0]?.id).toBe("alpha");
    expect(statuses[0]?.state).toBe("failed");
    expect(statuses[0]?.problem?.code).toBe("CONFLICT");
    expect(statuses[1]).toEqual({ id: "beta", state: "active" });
    expect(partialCleanupCalled).toBe(1);

    // Rolled-back shape from alpha is gone; beta's command works.
    expect(editor.execute("beta.add", {}, "toolbar").ok).toBe(true);
  });

  it("arch p10: a plugin requiring an undeclared capability is inactive with the reason", () => {
    const fake = createFakeSession({ capabilities: ["history"] });
    let activated = false;
    const plugin: Plugin = {
      manifest: {
        id: "vote",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: [],
        commands: [],
        requires: ["sharedVoting"],
        optional: [],
      },
      activate() {
        activated = true;
        return { ok: true, value: () => undefined };
      },
    };

    const editor = createEditor(fake.session, { newId: createTestId(), plugins: [plugin] });
    expect(activated).toBe(false);
    const statuses = editor.pluginStatus();
    expect(statuses).toHaveLength(1);
    expect(statuses[0]?.id).toBe("vote");
    expect(statuses[0]?.state).toBe("inactive");
    expect(statuses[0]?.problem?.code).toBe("UNAVAILABLE");
  });

  it("T-02: unloading the plugin whose tool is active leaves core.select active and no preview", () => {
    const fake = createFakeSession();
    let unloadTool: (() => void) | undefined;

    const plugin: Plugin = {
      manifest: {
        id: "draw",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: [],
        commands: [],
        requires: [],
        optional: [],
      },
      activate(reg) {
        const res = reg.registerTool({
          id: "draw.pen",
          onPointerDown: (ctx) => {
            ctx.setPreview({ nodes: [makeNode("stroke")], edges: [] });
          },
          onPointerMove: () => undefined,
          onPointerUp: () => undefined,
          cancel: () => undefined,
        });
        if (res.ok) unloadTool = res.value;
        return { ok: true, value: () => undefined };
      },
    };

    const editor = createEditor(fake.session, { newId: createTestId(), plugins: [plugin] });
    editor.execute("core.tool.set", { tool: "draw.pen" }, "toolbar");
    editor.pointer("down", {
      world: { x: 1, y: 1 },
      targets: [],
      pointerType: "mouse",
      buttons: 1,
      modifiers: { shift: false, alt: false, meta: false },
    });
    expect(editor.view().tool).toBe("draw.pen");
    expect(editor.preview()).not.toBeNull();

    unloadTool?.();
    expect(editor.view().tool).toBe("core.select");
    expect(editor.preview()).toBeNull();
  });

  it("collectRuleSet returns the shapes and rules of every plugin and CONFLICT for duplicates", () => {
    const p1: Plugin = {
      manifest: {
        id: "kanban",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: ["kanban.card"],
        commands: ["kanban.move"],
        requires: ["comments"],
        optional: [],
      },
      activate(reg) {
        reg.registerShape(makeShape("kanban.card"));
        reg.registerRules(makeRules("kanban"));
        return { ok: true, value: () => undefined };
      },
    };
    const p2: Plugin = {
      manifest: {
        id: "org",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: ["org.pos"],
        commands: [],
        requires: [],
        optional: [],
      },
      activate(reg) {
        reg.registerShape(makeShape("org.pos"));
        reg.registerRules(makeRules("org"));
        return { ok: true, value: () => undefined };
      },
    };

    const okSet = collectRuleSet([p1, p2]);
    expect(okSet.ok).toBe(true);
    if (okSet.ok) {
      expect(okSet.value.shape("kanban.card")?.type).toBe("kanban.card");
      expect(okSet.value.rulesFor("org.reparent")?.pluginId).toBe("org");
    }

    const dupSet = collectRuleSet([p1, p1]);
    expect(dupSet.ok).toBe(false);
    if (!dupSet.ok) expect(dupSet.problem.code).toBe("CONFLICT");
  });

  it("TASK-35: registerPainter enforces manifest/namespace/CONFLICT, safe double cleanup, and rollback on failure", () => {
    const painter = () => [{ kind: "rect" as const, x: 0, y: 0, w: 10, h: 10 }];
    let unloadPainter: (() => void) | undefined;
    const good: Plugin = {
      manifest: {
        id: "alpha",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: ["alpha.card"],
        commands: [],
        requires: [],
        optional: [],
      },
      activate(reg) {
        reg.registerShape(makeShape("alpha.card"));
        const res = reg.registerPainter("alpha.card", painter);
        expect(res.ok).toBe(true);
        if (res.ok) unloadPainter = res.value;
        return { ok: true, value: () => unloadPainter?.() };
      },
    };
    const conflictPlugin: Plugin = {
      manifest: {
        id: "alpha",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: ["alpha.card"],
        commands: [],
        requires: [],
        optional: [],
      },
      activate(reg) {
        const undeclared = reg.registerPainter("alpha.other", painter);
        expect(undeclared.ok).toBe(false);
        if (!undeclared.ok) expect(undeclared.problem.code).toBe("VALIDATION");
        const wrongPrefix = reg.registerPainter("beta.card", painter);
        expect(wrongPrefix.ok).toBe(false);
        const dup = reg.registerPainter("alpha.card", painter);
        expect(dup.ok).toBe(false);
        if (!dup.ok) expect(dup.problem.code).toBe("CONFLICT");
        return dup;
      },
    };
    const editor = createEditor(createFakeSession().session, {
      plugins: [good, conflictPlugin],
      newId: () => "id",
    });
    expect(editor.painter("alpha.card")).toBe(painter);

    // Cleanup is safe twice and removes painter
    unloadPainter?.();
    unloadPainter?.();
    expect(editor.painter("alpha.card")).toBeUndefined();
    editor.dispose();

    // Failing plugin activation rolls back its registered painter
    const failing: Plugin = {
      manifest: {
        id: "gamma",
        version: "1.0.0",
        sdkMajor: 1,
        shapeTypes: ["gamma.box"],
        commands: [],
        requires: [],
        optional: [],
      },
      activate(reg) {
        reg.registerShape(makeShape("gamma.box"));
        reg.registerPainter("gamma.box", painter);
        return {
          ok: false,
          problem: { code: "VALIDATION", message: "boom", requestId: "r", retryable: false },
        };
      },
    };
    const editor2 = createEditor(createFakeSession().session, {
      plugins: [failing],
      newId: () => "id",
    });
    expect(editor2.painter("gamma.box")).toBeUndefined();
    editor2.dispose();
  });
});

it("RV35-03: a painter for a declared but unregistered shape is rejected", () => {
  let accepted: boolean | undefined;
  const painter = () => [];
  const editor = createEditor(createFakeSession().session, {
    plugins: [
      {
        manifest: {
          id: "probe",
          version: "1.0.0",
          sdkMajor: 1,
          shapeTypes: ["probe.box"],
          commands: [],
          requires: [],
          optional: [],
        },
        activate(reg) {
          const result = reg.registerPainter("probe.box", painter);
          accepted = result.ok;
          return { ok: true, value: () => undefined };
        },
      },
    ],
    newId: () => "probe",
  });
  expect(accepted).toBe(false);
  expect(editor.painter("probe.box")).toBeUndefined();
  editor.dispose();
});

it("RV35-04: a saved plugin registration cannot resurrect a painter after disposal", () => {
  let register: (() => unknown) | undefined;
  const editor = createEditor(createFakeSession().session, {
    plugins: [
      {
        manifest: {
          id: "probe",
          version: "1.0.0",
          sdkMajor: 1,
          shapeTypes: ["probe.box"],
          commands: [],
          requires: [],
          optional: [],
        },
        activate(reg) {
          reg.registerShape(makeShape("probe.box"));
          reg.registerPainter("probe.box", () => []);
          register = () => reg.registerPainter("probe.box", () => []);
          return { ok: true, value: () => undefined };
        },
      },
    ],
    newId: () => "probe",
  });
  editor.dispose();
  register?.();
  expect(editor.painter("probe.box")).toBeUndefined();
});
