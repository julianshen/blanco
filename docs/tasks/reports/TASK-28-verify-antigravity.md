# TASK-28 Start Page & Example Boards Verification Report

## Verdict

**pass** — All eight example scenes validate against `validateScene`, their shape definitions, their domain `validateFinal` rules, and the native archive round-trip; opening an example creates a fresh private copy while leaving the example unchanged; clearing a board removes only that board (respecting writer leases and offering native export); hash routing restores the open board across reloads; no simulated collaborators or sync status appear anywhere; and all 17 Playwright e2e tests in `@blanco/demo` pass.

## Done-check output

- `npx vitest run apps/demo`: Exit 0 — `Test Files  3 passed (3)`, `Tests  3 passed (3)` (`board-route.test.ts`: 1, `drag-tool.test.ts`: 1, `examples.test.ts`: 1, `190ms`).
- `npm run typecheck -w @blanco/demo`: Exit 0 (`tsc --noEmit -p tsconfig.json`).
- `npx eslint apps/demo --max-warnings 0`: Exit 0 (0 errors, 0 warnings).
- `npx prettier --check apps/demo/src apps/demo/e2e apps/demo/package.json apps/demo/tsconfig.json apps/demo/index.html apps/demo/playwright.config.mjs`: Exit 0 (`All matched files use Prettier code style!`).
- `npm run e2e -w @blanco/demo` (run with Vite port binding permission): Exit 0 — `17 passed (12.6s)` (`start.test.ts`, `stage.test.ts`, `files.test.ts`, `kanban.test.ts`).

## Invariant coverage

| Invariant (`TASK-28-start-page.md` / `acceptance.md` D-01, D-03, D-04)                                                               | Test / evidence                                                                                                        | Can it fail?                                  |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Blank board + all eight example scenes (U-01 to U-08) pass `validateScene`, `shape.validate`, `validateFinal`, and native round-trip | `apps/demo/src/examples/examples.test.ts`, `apps/demo/e2e/start.test.ts`                                               | Yes (killed by `D-M1`, `D-M2`, `D-M3`)        |
| Opening an example creates a private copy; editing it leaves the example unedited on reopen (D-04)                                   | `D-04: edited examples are private copies and clearing one leaves another board` (`apps/demo/e2e/start.test.ts:32-77`) | Yes                                           |
| Clear dialog shows board name, impact, and export (`Save editable file`), respects active writer lease, and removes only that board  | `apps/demo/src/start-page.tsx:161-190`, `apps/demo/e2e/start.test.ts:61-101`                                           | Yes                                           |
| Hash routing (`#board/<id>`) restores open board on reload (D-03)                                                                    | `apps/demo/src/board-route.test.ts`, `apps/demo/e2e/start.test.ts:21-29`                                               | Yes (killed by `D-M4`, `D-M5`)                |
| No simulated collaborators or sync status (D-04)                                                                                     | `rg` across `apps/demo/src/` (`0` collaborator/sync/presence indicators); static-origin check in `start.test.ts:8-29`  | Verified by inspection & runtime origin check |
| Start-page screenshot artifact                                                                                                       | `.claude/evidence/TASK-28/start-page.png` captured in `start.test.ts:19`                                               | Verified                                      |

## Mutants

Mutated temporary copies of `apps/demo/src/` in `/tmp/demo-verify`:

| Mutant | Change                                                             | Result     |
| ------ | ------------------------------------------------------------------ | ---------- |
| D-M1   | `examples/index.ts`: omit `plugins` metadata on example scenes     | **Killed** |
| D-M2   | `examples/index.ts`: strip `condition` label on Flow decision edge | **Killed** |
| D-M3   | `examples/index.ts`: rename `"fab"` example ID to `"fab_broken"`   | **Killed** |
| D-M4   | `board-route.ts`: return `null` from `boardIdFromHash`             | **Killed** |
| D-M5   | `board-route.ts`: return `#wrong/...` prefix from `boardLink`      | **Killed** |

## Defects

None.

## Rule violations

None (`apps/demo` eslint, typecheck, prettier, and unit/e2e suites all pass; no simulated collaborators or sync status).

## Not checked

- Mobile file pickers, offline service-worker installation, and cross-browser IndexedDB behavior beyond Chromium.
- Root-level repo checks (`npm run format`, `npm run check`) per `VERIFY.md`.
