# TASK-19 U-04 Software architecture diagram (architecture) report

## Files

- `plugins/architecture/package.json`: workspace manifest (`@blanco/plugin-architecture`, `./rules` export, same dependency set as `plugins/kanban/package.json`).
- `plugins/architecture/tsconfig.json`: extends `../../tsconfig.dom.json`.
- `plugins/architecture/src/index.ts`: `export {};` placeholder.
- `plugins/architecture/src/rules/shapes.ts`: `blanco.architecture.service`, `blanco.architecture.database`, `blanco.architecture.queue`, `blanco.architecture.worker`, `blanco.architecture.boundary` (`v: 1`).
- `plugins/architecture/src/rules/rules.ts`: `createArchitectureRules()` and `ARCHITECTURE_EDGE_TYPE` (`blanco.architecture.link`).
- `plugins/architecture/src/rules/index.ts`: pure exports and `ARCHITECTURE_MANIFEST`.
- `plugins/architecture/src/rules/rules.test.ts`: U-04 acceptance, hard rule 5, hard rule 10, hard rule 11, and permission/input tests.

## Exports

- `architectureShapes` (`serviceShape`, `databaseShape`, `queueShape`, `workerShape`, `boundaryShape`): `v: 1` shapes for all U-04 objects with stable port IDs (`in`, `out`, `io`) on connectable components and `[]` on `boundary`.
- `createArchitectureRules()`: `pluginId: "blanco.architecture"`, handles `blanco.architecture.connect` (checks compatible `out`/`both` -> `in`/`both` endpoints and emits `edge.put` for `blanco.architecture.link` with `protocol`, `event`, `description`), enforces endpoint compatibility and edge metadata in `validateFinal`, and resolves recorded `dispositions[removed]` / `disposition` (`"remove-edge" | "free-endpoint"`, default `"free-endpoint"`) in `onTargetRemoved`.
- `ARCHITECTURE_EDGE_TYPE`: `"blanco.architecture.link"`.
- `ARCHITECTURE_MANIFEST`: manifest with all 5 shape types and `blanco.architecture.connect`.

## Commands

- `npm install --ignore-scripts --fetch-retries=0 --fetch-timeout=30000` — PASS (`added 1 package in 227ms`).
- `npx vitest run plugins/architecture/src` — PASS (`Test Files 1 passed (1)`, `Tests 7 passed (7)`, `135ms`).
- `npm run typecheck -w @blanco/plugin-architecture` — PASS (`tsc --noEmit -p tsconfig.json`, 0 errors).
- `npx eslint plugins/architecture/src --max-warnings 0` — PASS (0 errors, 0 warnings).
- `npx prettier --check plugins/architecture/src` — PASS (`All matched files use Prettier code style!`).

## Guesses

- `[draft]` Directed dependency edge type is `blanco.architecture.link`, carrying `protocol`, `event`, `description` as strings in `edge.props`, and per-target removal disposition in `edge.props.dispositions[nodeId]` (with `edge.props.disposition` fallback and `"free-endpoint"` default).
- `[draft]` Connectable architecture components (`service`, `database`, `queue`, `worker`) expose three stable ports: `in` (`accepts: "in"`), `out` (`accepts: "out"`), and `io` (`accepts: "both"`); `boundary` exposes no ports.
- `[draft]` Node `texts.name` and `props.icon` are `writable` so renaming or changing an icon preserves node identity and bound edges; edge `protocol`, `event`, `description`, and `dispositions` are `writable` via `field.set` for inspector edits.
- `[draft]` `blanco.architecture.connect` preserves unknown `props` and `texts` when updating an existing edge, and omits unchanged optional fields in favor of existing values (defaulting to `""` on creation).

## Contract problems

- None blocking. `contracts-draft/src/domains.ts` defines `blanco.architecture.connect` without a dedicated service-deletion command; recording per-target dispositions on `edge.props.dispositions` lets `runTransaction`'s `node.remove` -> `onTargetRemoved` pipeline apply each recorded disposition atomically.

## Not verified

- Desktop boundary drawing / drag-between-ports UI, phone service search / tap-source-then-target UI, and SVG export legibility (out of scope for pure rules).
- Root-level repo checks.
