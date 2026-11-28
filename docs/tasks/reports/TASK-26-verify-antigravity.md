# TASK-26 Kanban UI Verification Report

## Verdict

**pass** (with external typecheck blocker noted) — All Kanban UI tests (`kanban-ui.test.tsx`: 5 tests, `kanban.test.ts`: 2 Playwright Chromium tests), ESLint, Prettier, `@blanco/demo` typecheck, and 4 tested UI mutants pass. `npm run typecheck -w @blanco/plugin-kanban` currently fails on `../../packages/react/src/panels.tsx:510,522` (`TS2375` with `exactOptionalPropertyTypes: true` on `readOnlyReason`), which is outside `plugins/kanban/`.

## Done-check output

- `npx vitest run plugins/kanban/src`: Exit 0 — `Test Files  3 passed (3)`, `Tests  18 passed (18)` (`namespace.test.ts`: 5, `rules.test.ts`: 8, `kanban-ui.test.tsx`: 5, `737ms`).
- `npm run typecheck -w @blanco/plugin-kanban`: Exit 2 — 2 `TS2375` errors in `../../packages/react/src/panels.tsx:510,522` (`readOnlyReason: string | undefined` vs `readOnlyReason?: string`). Zero errors inside `plugins/kanban/`.
- `npm run typecheck -w @blanco/demo`: Exit 0.
- `npx eslint plugins/kanban/src apps/demo --max-warnings 0`: Exit 0.
- `npx prettier --check plugins/kanban apps/demo/e2e/kanban.html apps/demo/e2e/kanban-page.tsx apps/demo/e2e/kanban.test.ts`: Exit 0 (`All matched files use Prettier code style!`).
- `npm run e2e -w @blanco/demo -- kanban.test.ts` (run with Vite port binding permission): Exit 0 — `2 passed (2.5s)`; updated `.claude/evidence/TASK-26/kanban-board.png` (`64,799` bytes).

## Invariant coverage

| Invariant (`TASK-26-kanban-ui.md` / `domains.md` U-03)                                                                         | Test / evidence                                                                                                                         | Can it fail?                   |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `PresentationPlugin` activation & presentation (shapes, rules, `blanco.kanban.move`, views, inspector panel)                   | `plugins/kanban/src/index.ts`, `kanban-ui.test.tsx`                                                                                     | Yes (killed by `K-M5`)         |
| Board, column (`n / limit` + `WIP limit exceeded` warning colour + text label), card (taskId, title, assignee, deadline, tags) | `plugins/kanban/src/views.tsx`, `kanban-ui.test.tsx`, `kanban.test.ts`                                                                  | Yes (killed by `K-M1`, `K-M4`) |
| Desktop drag previews insertion line with 0 ops, commits one `blanco.kanban.move` on release, Escape cancels                   | `apps/demo/e2e/kanban.test.ts` (2 Playwright tests)                                                                                     | Yes                            |
| Non-drag "Move to" (column + First/Last) on desktop/phone                                                                      | `plugins/kanban/src/inspector.tsx`, `kanban-ui.test.tsx`, `kanban.test.ts`                                                              | Yes (killed by `K-M2`)         |
| Card inspector (title/acceptance IME text, assignee, deadline, tags, stable-ID checklist)                                      | `plugins/kanban/src/inspector.tsx`, `plugins/kanban/src/card-text.tsx`, `kanban-ui.test.tsx`                                            | Yes                            |
| Colours/tokens only from `@blanco/theme`; `rules/` untouched by TASK-26                                                        | `rg` for hex/`rgb(` in `plugins/kanban/src/` returned 0 matches; `git diff -- plugins/kanban/src/rules/` shows only the namespace sweep | Verified by inspection         |

## Mutants

Mutated temporary copies of `plugins/kanban/src/` in `/tmp/kanban-verify` against `src/kanban-ui.test.tsx`:

| Mutant | Change                                                        | Result     |
| ------ | ------------------------------------------------------------- | ---------- |
| K-M1   | `views.tsx`: force `exceeded = false` for WIP warning         | **Killed** |
| K-M2   | `inspector.tsx`: skip `editor.execute(MOVE, ...)` in `MoveTo` | **Killed** |
| K-M4   | `views.tsx`: omit `assignee` rendering in `KanbanCardView`    | **Killed** |
| K-M5   | `index.ts`: omit `registry.registerCommand(move)`             | **Killed** |

## Defects

None in `plugins/kanban/` or `apps/demo/e2e/kanban*`. (Pre-existing `TS2375` in `packages/react/src/panels.tsx:510,522` blocks `tsc --noEmit` for `@blanco/plugin-kanban` when resolving `@blanco/react`.)

## Rule violations

None in `plugins/kanban/` (`src/rules/` untouched by TASK-26; no hardcoded colours; no Konva/Yjs/Node APIs in non-test code; contract problem `PaintPort` reported as required).

## Not checked

- Touch/physical IME candidate windows and root-level repo checks (`npm run format`, `npm run check`) per `VERIFY.md`.
