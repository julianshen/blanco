import type { Id, Scene } from "@blanco/model";
import type { DomainRules, FieldIssue, RuleSet } from "@blanco/rules";

type DomainCheck = (scene: Scene, affected: readonly Id[]) => readonly FieldIssue[];

/** Keep the trusted planning and field checks in the shared pipeline. Run its final
 * domain checks against the authority's actual, order-normalized result. */
export function deferDomainValidation(rules: RuleSet): {
  readonly staged: RuleSet;
  readonly checks: readonly DomainCheck[];
} {
  const checks: DomainCheck[] = [];
  const deferred = new Map<DomainRules, DomainRules>();
  const staged: RuleSet = {
    shape: (type) => rules.shape(type),
    rulesFor(name) {
      const owner = rules.rulesFor(name);
      if (!owner) return undefined;
      const cached = deferred.get(owner);
      if (cached) return cached;
      const wrapper: DomainRules = {
        pluginId: owner.pluginId,
        version: owner.version,
        authorizeAndExpand: (context, command, input) =>
          owner.authorizeAndExpand(context, command, input),
        onTargetRemoved: (edge, id) => owner.onTargetRemoved(edge, id),
        validateFinal(context) {
          checks.push((scene, affected) => owner.validateFinal(context, scene, affected));
          return [];
        },
      };
      deferred.set(owner, wrapper);
      return wrapper;
    },
  };
  return { staged, checks };
}
