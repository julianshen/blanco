# TASK-57: the demo's example boards use each plugin's own UI (D-01, A-07)

Write directories: `apps/demo/src/` and `apps/demo/e2e/` (new or extended demo tests), plus
`apps/demo/package.json` if a plugin dependency is missing. Do not edit plugins or packages; if a
plugin's presentation export cannot be mounted by the demo as is, report it as a contract problem.
Never check out, restore or stash any file. OpenCode is verifying `apps/server`, `plugins/table`
and `tools/client-state`; leave them alone.

Read: `docs/specs/product.md` D-01 and the eight plugin sections (U-01 to U-08);
`docs/specs/acceptance.md` A-07 and T-05; `apps/demo/src/index.tsx` (plugin list: only Kanban and
Table use their presentation plugin, the rest use `example.plugin` from
`apps/demo/src/examples/index.ts`, which registers shapes and rules only); each plugin's
`src/index.ts` (`createArchitecturePlugin`, `createFabPlugin`, `createFlowPlugin`,
`createOrgPlugin`, `createRackPlugin`, `createSequencePlugin`, `createWorkshopPlugin`); your TASK-52
note that the Architecture, Flow and Sequence examples show the generic inspector. CLAUDE.md hard
rules 3, 4, 12.

## Behaviour

- The demo registers every plugin's presentation plugin, so each example board shows that
  plugin's tools, desktop panels, phone sheets and views, the same ones its `apps/demo/e2e/*-page`
  fixtures use. The shapes and rules come from the plugin, never duplicated in the demo.
- `Board.Inspector` shows the plugin's panel for a selected plugin object, and the generic
  inspector only for core objects and unknown placeholders.
- One registration per plugin per editor; every registration is cleaned up on unmount (hard rules
  3, 4); two boards on one page stay independent.

## Tests

Playwright on the real demo start page (not the per-plugin e2e pages): open each of the nine
examples, select a plugin object, and see that plugin's panel on desktop and its sheet at
390 × 844, with one domain command per plugin committing one transaction. Axe scan per example.
Unit tests for the registration and cleanup if you add code beyond wiring.

## Report

`docs/tasks/reports/TASK-57-codex.md`, Prettier-formatted, with scoped done-check output and what
is not verified (physical devices, IME, touch).
