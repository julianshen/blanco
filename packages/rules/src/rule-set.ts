import type { Result } from "@blanco/model";
import type { DomainRules, ShapeDefinition } from "./contracts";

/** Exact shape lookup and longest dot-delimited plugin ownership. [R-10] */
export interface RuleSet {
  shape(type: string): ShapeDefinition | undefined;
  rulesFor(typeOrCommand: string): DomainRules | undefined;
}
/** [R-10, arch p10] Rejects duplicate and unowned shape registrations. [draft] Registry failures use requestId "rules". */
export function createRuleSet(input: {
  readonly shapes: readonly ShapeDefinition[];
  readonly rules: readonly DomainRules[];
}): Result<RuleSet> {
  const shapes = new Map<string, ShapeDefinition>(),
    plugins = new Map<string, DomainRules>();
  for (const shape of input.shapes) {
    if (shapes.has(shape.type))
      return {
        ok: false,
        problem: {
          code: "VALIDATION",
          message: `Duplicate shape ${shape.type}`,
          requestId: "rules",
          retryable: false,
        },
      };
    shapes.set(shape.type, shape);
  }
  for (const rules of input.rules) {
    if (plugins.has(rules.pluginId))
      return {
        ok: false,
        problem: {
          code: "VALIDATION",
          message: `Duplicate plugin ${rules.pluginId}`,
          requestId: "rules",
          retryable: false,
        },
      };
    plugins.set(rules.pluginId, rules);
  }
  const ordered = [...plugins.values()].sort((a, b) => b.pluginId.length - a.pluginId.length);
  const rulesFor = (name: string): DomainRules | undefined =>
    ordered.find((rules) => name.startsWith(`${rules.pluginId}.`));
  for (const type of shapes.keys()) {
    if (!rulesFor(type))
      return {
        ok: false,
        problem: {
          code: "VALIDATION",
          message: `Missing node rules for ${type}`,
          requestId: "rules",
          retryable: false,
        },
      };
  }
  return {
    ok: true,
    value: {
      shape: (type) => shapes.get(type),
      rulesFor,
    },
  };
}
