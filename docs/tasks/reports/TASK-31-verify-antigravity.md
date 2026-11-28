# TASK-31 Verification Report

**Target**: `apps/demo/` (`vite.config.mjs`, `src/offline-status.tsx`, `src/offline-status.css`, `src/start-page.tsx`, `src/index.tsx`, `playwright.offline.config.mjs`, `e2e/offline.test.ts`; report: `docs/tasks/reports/TASK-31-codex.md`)

## Verdict

**Pass**

All three production offline Playwright tests (`npm run e2e:offline -w @blanco/demo`) pass (`3 passed (3.7s)`): `"Ready offline"` appears only after precache activation, offline edits survive reopening in a new tab, and `skipWaiting: false` / `registerType: "prompt"` preserves the active worker in older tabs when an update is waiting.

## Done-check output

| Command                                                                                                              | Result                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run e2e:offline -w @blanco/demo`                                                                                | Exit 0 — `3 passed (3.7s)` (`D-03: waits for precache completion before showing Ready offline`, `D-03: saves a sticky while offline and reopens it in a new tab`, `D-03, arch p12: a waiting update keeps the active worker in older tabs`) |
| `npx vitest run apps/demo/src`                                                                                       | Exit 0 — `Test Files  3 passed (3)`, `Tests  3 passed (3)` (`130ms`)                                                                                                                                                                        |
| `npm run typecheck -w @blanco/demo`                                                                                  | Exit 0                                                                                                                                                                                                                                      |
| `npx eslint apps/demo/src apps/demo/e2e --max-warnings 0`                                                            | Exit 0                                                                                                                                                                                                                                      |
| `npx prettier --check apps/demo/src apps/demo/e2e apps/demo/vite.config.mjs apps/demo/playwright.offline.config.mjs` | Exit 0                                                                                                                                                                                                                                      |
| `git diff --check`                                                                                                   | Exit 0                                                                                                                                                                                                                                      |

Note: `npx eslint apps/demo --max-warnings 0` (including `vite.config.mjs`) reports 2 pre-existing `blanco/boundaries` errors on `apps/demo/vite.config.mjs` (`vite` and `vite-plugin-pwa` devDependency imports), as noted in `TASK-31-codex.md`.

## Invariant coverage

| Invariant                                                        | Test                                                                                                                                                                            | Can it fail                                                                                                                        |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `"Ready offline"` appears only after precache activation         | `apps/demo/e2e/offline.test.ts` (`D-03: waits for precache completion before showing Ready offline`)                                                                            | Yes (verified in `offline-status.tsx`: gated on `import.meta.env.PROD` and `active?.state === "activated"` with no waiting worker) |
| Offline edits persist and reopen offline in a new tab            | `apps/demo/e2e/offline.test.ts` (`D-03: saves a sticky while offline and reopens it in a new tab`)                                                                              | Yes                                                                                                                                |
| No `skipWaiting`; waiting update keeps active worker in old tabs | `apps/demo/e2e/offline.test.ts` (`D-03, arch p12: a waiting update keeps the active worker in older tabs`) + `vite.config.mjs` (`registerType: "prompt"`, `skipWaiting: false`) | Yes                                                                                                                                |

## Mutants

Direct inspection of `apps/demo/vite.config.mjs` (`registerType: "prompt"`, `skipWaiting: false`, `globPatterns: ["**/*"]`) and `apps/demo/src/offline-status.tsx` (`import.meta.env.PROD`, `active?.state === "activated"` check, `"Update available"` when `waiting && active`) confirms all three invariants are directly exercised by `apps/demo/e2e/offline.test.ts`. No separate `/tmp` full-app production Vite build mutation run was performed because `apps/demo/vite.config.mjs` depends on workspace build resolution for `@blanco/*`.

## Defects

None.

## Rule violations

None. Changes are scoped to `apps/demo/`, `OfflineStatus` holds no module-level mutable state, and `skipWaiting` is explicitly `false`.

## Not checked

- Live mutation testing of `apps/demo/vite.config.mjs` / `apps/demo/src/offline-status.tsx` inside an isolated `/tmp` Vite production build.
