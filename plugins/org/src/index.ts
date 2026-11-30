import type { CommandDefinition } from "@blanco/editor";
import type { Cleanup, Result } from "@blanco/model";
import type { PresentationPlugin } from "@blanco/react";
import { ORG_MANIFEST, createOrgRules, orgShapes } from "./rules";
import { DEPARTMENT, PERSON, POSITION, REPARENT } from "./org-data";
import { OrgPositionInspector } from "./inspector";
import { OrgDepartmentInspector, OrgPersonInspector } from "./record-inspectors";
import { OrgDepartmentView, OrgPersonView, OrgPositionView } from "./views";
import { paintOrgDepartment, paintOrgPerson, paintOrgPosition } from "./painters";

export { OrgChartSurface } from "./org-surface";
export { OrgPositionInspector } from "./inspector";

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

const reparent: CommandDefinition = {
  id: REPARENT,
  describe: () => "Change manager",
  availability({ session }, input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return { available: false, reason: "Choose a position and manager" };
    }
    const nodes = session.snapshot().scene.nodes;
    const positionId = input["positionId"];
    const managerId = input["managerId"];
    if (!nodes.some((node) => node.id === positionId && node.type === POSITION)) {
      return { available: false, reason: "The position is unavailable" };
    }
    if (
      managerId !== null &&
      !nodes.some((node) => node.id === managerId && node.type === POSITION)
    ) {
      return { available: false, reason: "The manager is unavailable" };
    }
    return { available: true };
  },
  run({ session }, input) {
    const result = session.submit([{ op: "domain.run", command: REPARENT, input }], {
      description: "Change manager",
    });
    return result.ok
      ? { ok: true, value: { affected: result.value.affected, receipt: result.value } }
      : result;
  },
};

/** U-01 Organization chart with domain rules and presentation panels. */
export function createOrgPlugin(): PresentationPlugin {
  const rules = createOrgRules();
  return {
    manifest: ORG_MANIFEST,
    activate(registry) {
      return register([
        ...orgShapes.map((shape) => () => registry.registerShape(shape)),
        () => registry.registerRules(rules),
        () => registry.registerCommand(reparent),
        () => registry.registerPainter(DEPARTMENT, paintOrgDepartment),
        () => registry.registerPainter(PERSON, paintOrgPerson),
        () => registry.registerPainter(POSITION, paintOrgPosition),
      ]);
    },
    present(registry) {
      return register([
        () => registry.registerView(DEPARTMENT, OrgDepartmentView),
        () => registry.registerView(PERSON, OrgPersonView),
        () => registry.registerView(POSITION, OrgPositionView),
        () =>
          registry.registerPanel("blanco.org.department-details", {
            title: "Department details",
            appliesTo: (selection) => selection.length === 1 && selection[0]?.type === DEPARTMENT,
            sidebar: OrgDepartmentInspector,
            sheet: OrgDepartmentInspector,
          }),
        () =>
          registry.registerPanel("blanco.org.person-details", {
            title: "Person details",
            appliesTo: (selection) => selection.length === 1 && selection[0]?.type === PERSON,
            sidebar: OrgPersonInspector,
            sheet: OrgPersonInspector,
          }),
        () =>
          registry.registerPanel("blanco.org.position-details", {
            title: "Position details",
            appliesTo: (selection) => selection.length === 1 && selection[0]?.type === POSITION,
            sidebar: OrgPositionInspector,
            sheet: OrgPositionInspector,
          }),
      ]);
    },
  };
}

export const orgPlugin: PresentationPlugin = createOrgPlugin();
