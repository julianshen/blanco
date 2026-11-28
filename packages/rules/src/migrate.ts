import { validateScene } from "@blanco/model";
import type { Id, Result, Scene } from "@blanco/model";
import type { RuleSet } from "./rule-set";
import { failure, reject, RuleFailure } from "./failure";

/** Stages one-version migrations and validates before publishing. [arch p10]
 * [draft] Failures use requestId "migration"; migrations must preserve node identity/type.
 * Registered callbacks are pure, as required by the shared rule contracts.
 */
export function migrateScene(
  scene: Scene,
  rules: RuleSet,
): Result<{ scene: Scene; migrated: readonly Id[] }> {
  try {
    const migrated: Id[] = [];
    const nodes = scene.nodes.map((original) => {
      const shape = rules.shape(original.type);
      if (!shape) return original;
      if (!Number.isInteger(shape.v) || shape.v < 1)
        reject("VALIDATION", "Invalid shape version", "migration", original.id);
      if (original.v > shape.v)
        reject(
          "INCOMPATIBLE_VERSION",
          "Node version is newer than its shape",
          "migration",
          original.id,
        );
      let node = original;
      while (node.v < shape.v) {
        const from = node.v,
          result = shape.migrateOne(node, from);
        if (!result.ok) throw new RuleFailure(result.problem);
        node = result.value;
        if (node.v !== from + 1 || node.id !== original.id || node.type !== original.type)
          reject(
            "VALIDATION",
            "Migration must advance one version and preserve identity/type",
            "migration",
            original.id,
          );
      }
      if (node !== original) migrated.push(original.id);
      return node;
    });
    const next = { ...scene, nodes };
    const issues = validateScene(next);
    if (issues.length)
      reject(
        "VALIDATION",
        issues.map((issue) => issue.detail).join("; "),
        "migration",
        issues[0]?.id,
      );
    for (const node of nodes) {
      const issues = rules.shape(node.type)?.validate(node) ?? [];
      if (issues.length)
        reject("VALIDATION", issues.map((issue) => issue.message).join("; "), "migration", node.id);
    }
    return { ok: true, value: { scene: next, migrated } };
  } catch (error) {
    return failure(error, "migration");
  }
}
