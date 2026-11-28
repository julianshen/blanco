# TASK-30 Re-verification Report

**Target**: `packages/local/src/assets.ts`, `packages/local/src/index.ts`, `packages/local/src/assets.test.ts`, `packages/konva/src/stage.ts`, `apps/demo/src/imported-boards.ts`, `apps/demo/src/index.tsx`, `apps/demo/e2e/asset-regressions.test.ts`, `apps/demo/e2e/assets.test.ts`, `apps/demo/e2e/files.test.ts` (fix report: `docs/tasks/reports/TASK-30-fixes-codex.md`; re-verification criteria: `Re-verification` in `docs/tasks/reports/TASK-30-verify-codex.md`)

## Verdict

**Pass (with 1 pre-existing test timing flake noted in `e2e/files.test.ts`)**

All four remaining TASK-30 cases (`RV30-01`, `RV30-02`, `RV30-03`, `RV30-06`) pass in `apps/demo/e2e/asset-regressions.test.ts` and `apps/demo/e2e/assets.test.ts`. All scoped unit tests (`24` files, `162` tests), typechecks, ESLint (`--max-warnings 0`), Prettier checks, `git diff --check`, and `npm run e2e:offline -w @blanco/demo` (`3 passed`) pass. In the full `npm run e2e -w @blanco/demo` run, `30` of `31` tests pass (`files.test.ts:95` passed `4/4` standalone, but flaked in the full suite due to a hash-only `page.goto(originalUrl)` race before `window.__blancoTest.snapshot().id` switched back to `original.id`).

## Done-check output

| Command                                                                                          | Result                                                                                          |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `npx vitest run packages/local/src packages/editor/src packages/konva/src apps/demo/src`         | Exit 0 — `Test Files  24 passed (24)`, `Tests  162 passed (162)`                                |
| `npm run typecheck -w @blanco/local && -w @blanco/editor && -w @blanco/konva && -w @blanco/demo` | Exit 0                                                                                          |
| `npx eslint packages/local packages/editor packages/konva apps/demo --max-warnings 0`            | Exit 0                                                                                          |
| `npx prettier --check packages/local packages/editor packages/konva apps/demo`                   | Exit 0                                                                                          |
| `git diff --check -- packages/local packages/editor packages/konva apps/demo`                    | Exit 0                                                                                          |
| `npm run e2e:offline -w @blanco/demo`                                                            | Exit 0 — `3 passed (3.8s)`                                                                      |
| `npm run e2e -w @blanco/demo -- e2e/files.test.ts`                                               | Exit 0 — `4 passed (3.2s)`                                                                      |
| `npm run e2e -w @blanco/demo`                                                                    | `30 passed`, `1 failed` (`e2e/files.test.ts:95` hash-navigation race; all TASK-30 tests passed) |

## Invariant coverage

| Finding | Re-verification case                                                                      | Test                                                                                                                        | Can it fail |
| ------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------- |
| RV30-01 | 24-byte header-only PNG rejected; real PNG/JPEG/WebP decoded before staging               | `apps/demo/e2e/asset-regressions.test.ts` (`RV30-01: a valid PNG signature and dimensions without pixel data cannot stage`) | Yes         |
| RV30-02 | Two `.blanco` imports sharing `shared-portable-id` for different digests get distinct IDs | `apps/demo/e2e/asset-regressions.test.ts` (`RV30-02: two native imports cannot assign one ID to different bytes`)           | Yes         |
| RV30-03 | Delayed IndexedDB commit invalidates missing cache entry and paints green after confirm   | `apps/demo/e2e/asset-regressions.test.ts` (`RV30-03: same-stage recovery renders after a delayed IndexedDB commit`)         | Yes         |
| RV30-06 | Stage disposal while HTML Image fallback decode is pending revokes the blob URL           | `apps/demo/e2e/asset-regressions.test.ts` (`RV30-06: dispose revokes the URL of an in-flight fallback decode`)              | Yes         |

## Mutants

No separate `/tmp` mutation run was executed during this re-verification; `RV30-01`, `RV30-02`, `RV30-03`, and `RV30-06` were verified directly against Codex's reproduction tests in `apps/demo/e2e/asset-regressions.test.ts` (observed failing before fixes and passing after).

## Defects

- **Pre-existing test race (Low, `apps/demo/e2e/files.test.ts:115-117`):** `D-02, A-01: native import opens a new board, survives reload, and keeps the original` calls `await page.goto(originalUrl)` (a hash-only navigation from `#board/<importedId>` to `#board/<originalId>`) and immediately asserts `toHaveText("Saved locally")` without first waiting for `window.__blancoTest.snapshot().id === original.id`. It passed `4/4` when `e2e/files.test.ts` ran standalone, and failed at line 117 (`Received` imported board ID) in the full 31-test run.

## Rule violations

None. No repository files were modified during re-verification.

## Not checked

- Live `/tmp` mutation testing on the newly added `assetIdForDigest` / `normalizeImportedAssetIds` helpers.
- Physical file pickers and non-Chromium browsers.
