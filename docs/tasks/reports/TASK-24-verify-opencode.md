# TASK-24 Verify Report (opencode)

## Verdict

**Pass with fixes**

Core TASK-24 behaviors pass scoped checks and demo e2e, but test coverage misses two size/default invariants and the demo added undeclared dependencies.

## Done-check output

### `git status --short -- packages/export apps/demo/src/board-files.tsx apps/demo/src/imported-boards.ts apps/demo/e2e/files.test.ts apps/demo/src/index.tsx docs/tasks/reports/TASK-24-codex.md`

```text
 M packages/export/src/index.ts
 M packages/export/src/svg.ts
?? apps/demo/e2e/files.test.ts
?? apps/demo/src/board-files.tsx
?? apps/demo/src/imported-boards.ts
?? apps/demo/src/index.tsx
?? docs/tasks/reports/TASK-24-codex.md
?? packages/export/src/png.test.ts
?? packages/export/src/png.ts
```

### `npx vitest run packages/export`

```text
 Test Files  3 passed (3)
      Tests  30 passed (30)
```

### `npx vitest run apps/demo`

```text
 Test Files  1 passed (1)
      Tests  1 passed (1)
```

### `npm run typecheck -w @blanco/export`

```text
> @blanco/export@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
```

### `npm run typecheck -w @blanco/demo`

```text
> @blanco/demo@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
```

### `npx eslint apps/demo packages/export --max-warnings 0`

Exit 0, no diagnostics.

### `npx prettier --check packages/export apps/demo/src apps/demo/e2e apps/demo/index.html apps/demo/package.json apps/demo/tsconfig.json apps/demo/playwright.config.mjs`

```text
All matched files use Prettier code style!
```

### `npm run e2e -w @blanco/demo`

```text
Running 11 tests using 1 worker
...
  11 passed (8.9s)
```

## Invariant coverage

| Invariant                                                                                                                | Test                                                                                                                                                 | Can it fail?                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| PNG has no cursors, handles or overlays; image is document only (arch p6)                                                | `apps/demo/e2e/files.test.ts` "D-02: PNG is 2×..." checks margin transparent and sticky pixels; `png.ts` rasterizes SVG export, not stage overlay    | **Partly**. Pixel checks catch obvious overlay bleed in sampled areas, but no test asserts absence of selection/cursor/handles. |
| Size limits give `TOO_LARGE`; default scale 2 `[draft]`; refuse sizes above 16384 px per side                            | `packages/export/src/png.test.ts` "D-02: PNG rejects scaled dimensions..." and "nonfinite..."                                                        | **Partly**. Rejects >16384 and invalid inputs, but boundary/equality and default-scale behavior not proven by failing mutants.  |
| Import opens a new board and corrupt file leaves current board untouched (D-02)                                          | `apps/demo/e2e/files.test.ts` "D-02, A-01: native import opens..." and "D-02: corrupt import reports..."                                             | **Yes**. Mutating import save/id/corrupt notice handling broke tests.                                                           |
| `.blanco` export then import gives same `canonicalJson` (D-02, A-01)                                                     | `apps/demo/e2e/files.test.ts` "D-02, A-01..." compares `canonicalJson` after import/reload/original; image case compares exported archive scene      | **Yes**. Import persistence/id mutations broke the e2e flow.                                                                    |
| `png.ts` is the only DOM code in `packages/export` non-test code                                                         | Manual inspection + `rg` over `packages/export/src --glob '!*.test.ts'`                                                                              | **Yes** (static check). DOM/browser APIs found only in `packages/export/src/png.ts`.                                            |
| Assets: core.image embedded as data URLs when available; unavailable images listed and fallback choice applied (arch p6) | `packages/export/src/png.test.ts` SVG image embed/fallback cases; `apps/demo/e2e/files.test.ts` image+unknown plugin case exercises omit/placeholder | **Yes**. Omit fallback mutation caused svg/png tests to fail.                                                                   |
| [Draft] whole-board export fallback UX: retry/placeholders/omit/cancel; editable files require exact originals           | `apps/demo/e2e/files.test.ts` image case uses fallback dialog buttons; `BoardFiles.native` reports missing original read error                       | **Partly**. UI paths exercised in e2e, but no isolated unit test for every control/state.                                       |

## Mutants

| Change (temp copy)                                                  | Invariant                            | Result                                                              |
| ------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------- |
| `png.ts`: `w > 16384                                                |                                      | h > 16384`->`w >= 16384                                             |     | h > 16384` | 16384 px limit | **Survived** (`packages/export/src/png.test.ts` still passed). |
| `png.ts`: `scale = 2` -> `scale = 1`                                | Default PNG scale 2                  | **Survived** (`files.test.ts -g "PNG is 2×..."` still passed).      |
| `svg.ts`: removed `if (request.fallback === "omit") continue;` body | Fallback omit/remove missing objects | **Killed** (2 failures in `svg.test.ts`/`png.test.ts` run).         |
| `imported-boards.ts`: `saveArchive` became no-op returning ok       | Import durability/new board reload   | **Killed** (`files.test.ts -g "native import opens..."` failed).    |
| `board-files.tsx`: dropped corrupt import notice on `!result.ok`    | Corrupt import shows error           | **Killed** (`files.test.ts -g "corrupt import reports..."` failed). |
| `index.tsx`: imported board id forced to `"demo-board"`             | Import opens a new board             | **Killed** (`files.test.ts -g "native import opens..."` failed).    |

## Defects

| ID      | Severity | Reproduction                                                                                                                                          | Suggested fix                                                                                                                               |
| ------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| D24V-01 | Minor    | `png.test.ts` still passes when `exportPng` rejects exactly-16384 outputs (`>=` instead of `>`), and e2e still passes when default `scale` becomes 1. | Add unit tests: 16384 accepted when valid, 16385 rejected; default scale produces 2× for a known SVG/canvas path or mock `exportPng` scale. |
| D24V-02 | Minor    | No test asserts exported PNG contains no selection handles/cursors/overlay UI. Current PNG e2e samples only a few pixels.                             | Add an e2e that selects an object before export and asserts sampled pixels/decoded image has no handle/focus colors outside document.       |

## Rule violations

| Rule / Check                                   | Finding                                                                                                                                                                                   |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No new dependencies unless brief names one     | `apps/demo/package.json` adds `react`, `react-dom`, `@types/react-dom`. User clarified these are allowed by TASK-22 demo React move; no action taken.                                     |
| Only allowed dirs / report formatting          | Code changes are in allowed areas (`packages/export/src`, `apps/demo`). This report is the only verification file written; formatted with Prettier. No git add/commit/stash/checkout run. |
| DOM in export package                          | DOM/browser APIs are confined to `packages/export/src/png.ts`; `svg.ts` and `native.ts` remain pure.                                                                                      |
| Module-level mutable state / identity / purity | No obvious module-level mutable state in changed export/demo files; component refs/state are instance-scoped. No array index used as identity observed in reviewed changes.               |

## Fixes

- **D24V-01 closed (tests only):** Added `packages/export/src/png.test.ts` cases for 16384-px side accepted / 16385 rejected at explicit scale, and default scale 2 `[draft]` boundary behavior (8192 accepted, 8193 rejected before browser rasterization). `npx vitest run packages/export/src/png.test.ts` passes (6 tests).
- **D24V-02 closed (tests + minimal e2e hook):** Strengthened `apps/demo/e2e/files.test.ts` PNG test to select an object before export and assert exported PNG has no handle-blue overlay samples; added minimal e2e-only `window.__blancoTest.execute/selection` hooks in `apps/demo/src/index.tsx` to make selection deterministic. No production export behavior changed.
- **Scoped checks after fixes:** `npx vitest run packages/export` (3 files, 32 tests), `npx vitest run apps/demo` (1 file, 1 test), `npm run typecheck -w @blanco/export`, `npm run typecheck -w @blanco/demo`, `npx eslint apps/demo packages/export --max-warnings 0`, `npx prettier --check packages/export apps/demo/src apps/demo/e2e apps/demo/index.html apps/demo/package.json apps/demo/tsconfig.json apps/demo/playwright.config.mjs`, `npm run e2e -w @blanco/demo` (12 passed).

## Not checked

- Safari/Firefox canvas encoding, max-size allocation behavior at accepted limit, and browser storage failures during import (also noted by Codex).
- Visual correctness of PNG beyond sampled pixel assertions; no pixel-diff/golden image.
- Accessibility/keyboard behavior of new Export/Import UI beyond existing e2e coverage.
