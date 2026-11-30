import type { CommandDefinition } from "@blanco/editor";
import type { Cleanup, Result, SceneNode } from "@blanco/model";
import type { PresentationPlugin } from "@blanco/react";
import { color } from "@blanco/theme";
import { ARCHITECTURE_MANIFEST, architectureShapes, createArchitectureRules } from "./rules";
import {
  ALL_ARCH_TYPES,
  BOUNDARY,
  COMPONENT_TYPES,
  CONNECT,
  DATABASE,
  QUEUE,
  SERVICE,
  WORKER,
} from "./arch-data";
import { ArchitectureNodeInspector } from "./inspector";
import { ArchBoundaryView, ArchComponentView } from "./views";

export { ArchitectureBoardSurface } from "./arch-surface";
export { ArchitectureNodeInspector } from "./inspector";

const pictureShapes = architectureShapes.map((shape) => ({
  ...shape,
  exportSvg(node: SceneNode) {
    const name = (node.texts["name"] ?? "").replace(/[&<>]/gu, (char) => {
      if (char === "&") return "&amp;";
      return char === "<" ? "&lt;" : "&gt;";
    });
    const boundary = node.type === BOUNDARY;
    return (
      `<rect width="${String(node.pose.w)}" height="${String(node.pose.h)}" rx="6" fill="${color[boundary ? "surface.canvas" : "surface.panel"]}" stroke="${color["border.strong"]}"/>` +
      `<text x="12" y="23" font-size="14" fill="${color["text.primary"]}">${name}</text>`
    );
  },
}));

function register(operations: readonly (() => Result<Cleanup>)[]): Result<Cleanup> {
  const cleanups: Cleanup[] = [];
  const dispose = (): void => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  };
  for (const operation of operations) {
    const result = operation();
    if (!result.ok) {
      dispose();
      return result;
    }
    cleanups.push(result.value);
  }
  return { ok: true, value: dispose };
}

const connect: CommandDefinition = {
  id: CONNECT,
  describe: () => "Connect endpoints",
  availability({ session }, input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return { available: false, reason: "Choose source and target endpoints" };
    }
    const from = input["from"];
    const to = input["to"];
    if (
      !from ||
      typeof from !== "object" ||
      Array.isArray(from) ||
      !to ||
      typeof to !== "object" ||
      Array.isArray(to)
    ) {
      return { available: false, reason: "Choose source and target endpoints" };
    }
    const nodes = session.snapshot().scene.nodes;
    if (!nodes.some((n) => n.id === from["nodeId"] && COMPONENT_TYPES.includes(n.type))) {
      return { available: false, reason: "Source component is unavailable" };
    }
    if (!nodes.some((n) => n.id === to["nodeId"] && COMPONENT_TYPES.includes(n.type))) {
      return { available: false, reason: "Target component is unavailable" };
    }
    return { available: true };
  },
  run(context, input) {
    const { session } = context;
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return {
        ok: false,
        problem: {
          code: "VALIDATION",
          message: "Choose source and target endpoints",
          requestId: "architecture-connect",
          retryable: false,
        },
      };
    }
    const commandInput = "edgeId" in input ? input : { ...input, edgeId: context.newId() };
    const result = session.submit([{ op: "domain.run", command: CONNECT, input: commandInput }], {
      description: "Connect endpoints",
    });
    return result.ok
      ? { ok: true, value: { affected: result.value.affected, receipt: result.value } }
      : result;
  },
};

/** U-04 Software architecture diagram with domain rules and presentation panels. */
export function createArchitecturePlugin(): PresentationPlugin {
  const rules = createArchitectureRules();
  return {
    manifest: ARCHITECTURE_MANIFEST,
    activate(registry) {
      return register([
        ...pictureShapes.map((shape) => () => registry.registerShape(shape)),
        () => registry.registerRules(rules),
        () => registry.registerCommand(connect),
      ]);
    },
    present(registry) {
      return register([
        () => registry.registerView(SERVICE, ArchComponentView),
        () => registry.registerView(DATABASE, ArchComponentView),
        () => registry.registerView(QUEUE, ArchComponentView),
        () => registry.registerView(WORKER, ArchComponentView),
        () => registry.registerView(BOUNDARY, ArchBoundaryView),
        () =>
          registry.registerPanel("blanco.architecture.properties", {
            title: "Service properties",
            appliesTo: (selection) =>
              selection.length === 1 &&
              selection[0] !== undefined &&
              ALL_ARCH_TYPES.includes(selection[0].type),
            sidebar: ArchitectureNodeInspector,
            sheet: ArchitectureNodeInspector,
          }),
      ]);
    },
  };
}

export const architecturePlugin: PresentationPlugin = createArchitecturePlugin();
