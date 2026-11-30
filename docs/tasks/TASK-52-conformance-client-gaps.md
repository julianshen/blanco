# TASK-52: close the client conformance gaps for hard rules 3, 4, 5, 11 and 12 (OC-10)

Write scope: new or extended **tests** only, plus a new check under `tools/` for rule 3. Tests may
go in `packages/react`, `packages/konva`, `apps/demo/e2e` and `tools/`. Do not change any
production source. If a new test or check finds a real violation, stop on that item, keep the
failing test out of the tree (leave it in your report with its output) and report it as a
finding; the coordinator will brief the fix. Never check out, restore or stash any file.
OpenCode is editing `apps/server` and verifying `tools/types`; leave both alone.

Read: `docs/specs/conformance.md` sections 3, 4, 5, 11 and 12, each "Smallest closing check";
CLAUDE.md hard rules 3, 4, 5, 11, 12; `tools/eslint/` and `tools/types/` for how root checks are
wired into `npm test`.

## Items

1. **Rule 3:** a root check (AST, TypeScript compiler API or an ESLint rule with tests in both
   directions) that rejects module-scope writable bindings and module-scope mutable `Map`, `Set`,
   `WeakMap` and `WeakSet` used as instance state in client packages (`editor`, `konva`, `react`,
   `export`, `local`, `shared-client`, plugins). Constants, frozen tables and type-only
   declarations are allowed. Include the editor-keyed module map fixture the checklist names. Run
   it over the tree: list anything it finds rather than allowlisting it.
2. **Rule 4:** the `subscribeFollow` partial-cleanup test in `packages/react` as described.
3. **Rule 5:** the port-reorder edge binding test in `packages/konva` as described.
4. **Rule 11:** the demo copy, save, reopen and native re-export of the unknown-type fixture, as
   described, allowing only intended id, endpoint and placement changes.
5. **Rule 12:** at 390 × 844, the Fab phone sheet form changes X and lands on the same pose as the
   equivalent drag, with the form and confirmation targets measured at 44 × 44 CSS px. Extend the
   same pattern to each remaining plugin's phone sheet or list which ones lack a non-drag form.

## Proof

For each item, one mutation in a copy outside the repo that the new test or check catches, with
the output quoted.

## Report

`docs/tasks/reports/TASK-52-codex.md`, Prettier-formatted, with the scoped done-check output, the
mutations, and findings (real violations) if any. Do not edit `docs/specs/conformance.md`.
