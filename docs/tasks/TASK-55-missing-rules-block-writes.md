# TASK-55: missing rules block creation and mutation of a node type (TASK54-C01, arch p10)

Write directories: `packages/rules/src/` (`pipeline.ts`, `rule-set.ts` and their tests). Do not
edit `packages/rules/src/contracts.ts` unless the fix cannot be expressed without it; if so, stop
and report. Never check out, restore or stash any file. OpenCode is editing `apps/server`.

Read: `docs/tasks/reports/TASK-54-codex.md` "Contract problems" (TASK54-C01); arch p10 "Missing UI
yields a raw-data placeholder. Missing rules block creation and mutation of that type"; the edge
branch of `runTransaction` (`pipeline.ts` around line 60), which already rejects an edge type with
no owning rules; `createRuleSet` in `rule-set.ts`. CLAUDE.md hard rules 10 and 11.

## Behaviour

- **Pipeline:** a node operation (`node.add`, `node.place`, `field.set`, `node.remove` and any other
  op that writes a node) on a type with no owning `DomainRules` is rejected with `RULE_VIOLATION`
  naming the type, exactly as the edge branch does. Core types stay owned by the core rules.
  Unknown types with neither shape nor rules keep today's behaviour (they are placeholders: reads,
  save and export preserve them; writes are refused).
- **Registration:** `createRuleSet` fails with `VALIDATION` when a registered shape's type has no
  owning rules in the same set, so a misconfigured host fails at startup on both client and server.
- Nothing weakens: no fake owner, no allowlist of types.

## Tests

First reproduce Codex's probe (shape registered, rules omitted): raw `node.add` and raw `field.set`
succeed today; after the fix both fail with the named problem, and `createRuleSet` refuses the
set. Existing plugin and demo tests stay green (all eight plugins plus table register shapes with
their rules). One mutation per change in a copy outside the repo.

## Report

Append `## TASK-55` to `docs/tasks/reports/TASK-54-codex.md`, Prettier-formatted, with scoped and
full `npm test` output.
