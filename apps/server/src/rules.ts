import { coreRules, coreShapes, createRuleSet } from "@blanco/rules";
import type { RuleSet } from "@blanco/rules";
import type { DomainRules, ShapeDefinition } from "@blanco/rules";
import { architectureShapes, createArchitectureRules } from "@blanco/plugin-architecture/rules";
import { createFabRules, fabShapes } from "@blanco/plugin-fab/rules";
import { createFlowRules, flowShapes } from "@blanco/plugin-flow/rules";
import { createKanbanRules, kanbanShapes } from "@blanco/plugin-kanban/rules";
import { createOrgRules, orgShapes } from "@blanco/plugin-org/rules";
import { createRackRules, rackShapes } from "@blanco/plugin-rack/rules";
import { createSequenceRules, sequenceShapes } from "@blanco/plugin-sequence/rules";
import { createWorkshopRules, workshopShapes } from "@blanco/plugin-workshop/rules";

/** The trusted rule set shared with the demo: core plus every plugin's ./rules export. */
export function createServerRuleSet(): RuleSet {
  const shapes: ShapeDefinition[] = [
    ...coreShapes,
    ...architectureShapes,
    ...fabShapes,
    ...flowShapes,
    ...kanbanShapes,
    ...orgShapes,
    ...rackShapes,
    ...sequenceShapes,
    ...workshopShapes,
  ];
  const rules: DomainRules[] = [
    coreRules,
    createArchitectureRules(),
    createFabRules(),
    createFlowRules(),
    createKanbanRules({ hardWip: true }),
    createOrgRules(),
    createRackRules(),
    createSequenceRules(),
    createWorkshopRules(),
  ];
  const created = createRuleSet({ shapes, rules });
  if (!created.ok) throw new Error(created.problem.message);
  return created.value;
}
