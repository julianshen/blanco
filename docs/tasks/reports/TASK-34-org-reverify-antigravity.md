# TASK-34 U-01 Org UI Re-verification Report

**Target**: `plugins/org/src/` (`delete-position.tsx`, `inspector.tsx`, `org-surface.tsx`) and `apps/demo/e2e/` (`org.html`, `org-page.tsx`, `org.test.ts`; fix report: `docs/tasks/reports/TASK-34-org-fixes-codex.md`; findings: `RV34-ORG-01` to `RV34-ORG-06` in `docs/tasks/reports/TASK-34-org-verify-codex.md`)

## Verdict

**Pass (for RV34-ORG-01, 02, 03, 04, 06; RV34-ORG-05 remains open as a shared renderer contract item)**

All five fixable defects (`RV34-ORG-01`, `RV34-ORG-02`, `RV34-ORG-03`, `RV34-ORG-04`, and `RV34-ORG-06`) now pass in `apps/demo/e2e/org.test.ts` (`8 passed (4.6s)`), alongside `plugins/org/src` unit tests (`3` files, `17` tests), `typecheck`, `eslint --max-warnings 0`, `prettier --check`, and `git diff --check`. `RV34-ORG-05` (wiring `registry.registerView` into `Konva` stage painting) remains open in the shared `@blanco/react` / `@blanco/konva` boundary as documented in `docs/tasks/reports/TASK-34-org-fixes-codex.md`.

## Done-check output

| Command                                                                                                            | Result                                                       |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `npx vitest run plugins/org/src`                                                                                   | Exit 0 — `Test Files  3 passed (3)`, `Tests  17 passed (17)` |
| `npm run typecheck -w @blanco/plugin-org`                                                                          | Exit 0                                                       |
| `npx eslint plugins/org/src apps/demo/e2e/org-page.tsx apps/demo/e2e/org.test.ts --max-warnings 0`                 | Exit 0                                                       |
| `npx prettier --check plugins/org/src apps/demo/e2e/org-page.tsx apps/demo/e2e/org.test.ts apps/demo/e2e/org.html` | Exit 0                                                       |
| `git diff --check -- plugins/org apps/demo/e2e/org*`                                                               | Exit 0                                                       |
| `npm run e2e -w @blanco/demo -- e2e/org.test.ts`                                                                   | Exit 0 — `8 passed (4.6s)`                                   |

## Invariant coverage

| Finding     | Verification case                                                                                | Test                                                                                                                                           | Can it fail |
| ----------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| RV34-ORG-01 | Manager deletion offers successor, promoted direct report, or root reassignment in one atomic tx | `apps/demo/e2e/org.test.ts` (`RV34-ORG-01: successor and root resolve manager deletion atomically`)                                            | Yes         |
| RV34-ORG-02 | Selection change dismisses pending confirmation; intervening manager change requires reconfirm   | `apps/demo/e2e/org.test.ts` (`RV34-ORG-02: selection changes dismiss a pending manager move` & `...a changed manager requires reconfirmation`) | Yes         |
| RV34-ORG-03 | Inspector subtree keyed by position ID; active composition cannot write to next selected node    | `apps/demo/e2e/org.test.ts` (`RV34-ORG-03: a composition cannot edit the next selected position`)                                              | Yes         |
| RV34-ORG-04 | Phone fixture (`390×844` touch) mounts `Board.Phone`, searches, confirms cross-dept move in 1 tx | `apps/demo/e2e/org.test.ts` (`RV34-ORG-04: phone sheet confirms a manager change in one transaction`)                                          | Yes         |
| RV34-ORG-05 | Org views paint through Konva stage extension point                                              | **Open** (shared `packages/react/src/panels.tsx` `registerView` is a no-op; outside `plugins/org/` write scope)                                | N/A         |
| RV34-ORG-06 | Lost pointer capture mid-drag clears preview and submits zero transactions on release outside    | `apps/demo/e2e/org.test.ts` (`RV34-ORG-06: losing pointer capture cancels a tree drag`)                                                        | Yes         |

## Mutants

No separate `/tmp` mutation run was executed during this re-verification; each of `RV34-ORG-01`, `02`, `03`, `04`, and `06` has a dedicated regression test in `apps/demo/e2e/org.test.ts` that failed against the prior implementation and passes now.

## Defects

- **RV34-ORG-05 (Medium, Open — shared contract):** `registerView` in `packages/react/src/panels.tsx` still does not dispatch to `Konva` stage painting; resolving this requires a shared `@blanco/react` / `@blanco/konva` change outside `plugins/org/`.

## Rule violations

None. No repository files were modified during re-verification, `plugins/org/src/rules/` is untouched, and no module-level mutable state was introduced.

## Not checked

- `RV34-ORG-07` and `RV34-ORG-08` (outside the `RV34-ORG-01` to `06` scope).
- Physical phone touch/IME and non-Chromium browsers.
