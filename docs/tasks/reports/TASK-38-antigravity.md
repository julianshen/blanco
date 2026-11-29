# TASK-38 Accessibility Pass Report (Q-01 to Q-06)

## Summary

Added [a11y.test.ts](file:///Users/julianshen/prj/blanco/apps/demo/e2e/a11y.test.ts) with `@axe-core/playwright` (WCAG 2.1 AA), a keyboard-only walk, and a `390 × 844` phone target-size audit across the start page, blank board, all 8 example boards, the inspector with a selection, the export format group, the clear dialog, and the phone sheet. Fixed one `apps/demo/` target-size defect (`start.css`) and documented two out-of-scope WCAG 2.5.3 (`label-content-name-mismatch`) violations in `plugins/kanban` and `packages/react`.

## Changes (inside `apps/demo/`)

- [package.json](file:///Users/julianshen/prj/blanco/apps/demo/package.json): Added `@axe-core/playwright` to `devDependencies`.
- [start.css](file:///Users/julianshen/prj/blanco/apps/demo/src/start.css): Updated `.gallery-import input` (`inset: -1px; width: calc(100% + 2px); height: calc(100% + 2px); min-height: var(--gallery-target);`) so the `Import file` `<input>` reaches `44 px` height at `390 × 844` (previously `90 × 42` CSS px due to the parent 1 px border).
- [a11y.test.ts](file:///Users/julianshen/prj/blanco/apps/demo/e2e/a11y.test.ts): Added axe WCAG 2.1 AA scan across all required states, keyboard-only walk (creating/editing a sticky note, undoing, and toggling Export without pointer input and without losing focus to `body`), and `390 × 844` interactive target-size check (`>= 44 × 44` CSS px).

## Violations & Defects Found

| ID                                   | Page / State                                                    | Element                                                                                                                               | Rule                                               | Owner / Suggested Fix                                                                                                                                                                                                                                                                                                         |
| ------------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `A11Y-38-01` (Fixed in `apps/demo/`) | Start page (`/` at `390 × 844`)                                 | `input[aria-label="Import file"]`                                                                                                     | Q-02 Target size (`90 × 42` CSS px < `44 × 44`)    | **Fixed** in [start.css](file:///Users/julianshen/prj/blanco/apps/demo/src/start.css).                                                                                                                                                                                                                                        |
| `A11Y-38-02` (Out of scope)          | `example:Kanban task board`, `inspector-selected`               | `button[aria-label="TR-41 Offline route map"]`, `button[aria-label="TR-43 Route preview"]`, `button[aria-label="TR-46 Walking time"]` | WCAG 2.5.3 `label-content-name-mismatch` (serious) | **Plugin `plugins/kanban`**: `board-surface.tsx` sets `aria-label` to `"<key> <title>"` while the visible card button text contains additional text/newlines or omits the exact substring sequence. Remove redundant `aria-label` or include all visible card text in `aria-label` in the same order.                         |
| `A11Y-38-03` (Out of scope)          | `phone-sheet-open` (`Blank board` at `390 × 844`, `More` sheet) | `button[aria-label="Text"]`                                                                                                           | WCAG 2.5.3 `label-content-name-mismatch` (serious) | **Package `packages/react`**: In the phone `More` sheet, the `Text` tool button has `aria-label="Text"` while its visible text includes a shortcut/glyph or extra label that does not match `aria-label` verbatim. Omit `aria-label` when visible text already names the button, or start `aria-label` with the visible text. |

## Keyboard Walk & Target Size

- **Keyboard-only walk**: Verified opening `Blank board`, tabbing across toolbar tools without dropping focus to `document.body`, creating a sticky note via `Enter`, editing text in `Whiteboard` via `Enter` and committing via `Escape`, undoing via `Undo`, and opening/closing `Export` via keyboard. Note: `apps/demo/src/index.tsx` mounts `<Board.Inspector />` only on the Kanban example (`kanban` prop), not on a blank board.
- **Phone target size (`390 × 844`)**: After fixing `.gallery-import input`, zero visible interactive elements on `start-page`, `phone-board`, or `phone-more-sheet` are smaller than `44 × 44` CSS px.

## Verification

- `npx prettier --check apps/demo/package.json apps/demo/src/start.css apps/demo/e2e/a11y.test.ts docs/tasks/reports/TASK-38-antigravity.md`
- `npx eslint apps/demo/e2e/a11y.test.ts --max-warnings 0`
- `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts`

## Not Verified

- Screen readers on real devices (e.g. VoiceOver on iOS/macOS, TalkBack on Android) and physical touch/large-text testing are **not verified**.

## Fixes

- **`A11Y-38-02` (`plugins/kanban/src/board-surface.tsx`, `plugins/kanban/src/views.tsx`)**: Moved card border/background onto the `role="listitem"` container and rendered `KanbanCardMeta` (`assignee`, `deadline`, `tags`) as a sibling below the card's `<button>`. Removed the overriding `aria-label` from `<button>` and kept a space between `taskId` and `title` so the button's accessible name equals its visible text (`"<taskId> <title>"`), satisfying WCAG 2.5.3 `label-content-name-mismatch` while keeping `kanban.test.ts` exact accessible name assertions intact.
- **`A11Y-38-03` (`packages/react/src/phone-toolbar.tsx`)**: Removed redundant `aria-label="Sticky"` and `aria-label="Text"` from the phone toolbar buttons (matching `Pan`/`Select` and `Insert`) because their visible icon spans (`aria-hidden="true"`) caused `label-content-name-mismatch`.
- **`apps/demo/e2e/a11y.test.ts`**: Removed all `label-content-name-mismatch` exclusions so `expect(violations).toEqual([])` fails on any WCAG 2.1 AA violation across all states.
- **Verification**:
  - `npx vitest run packages/react/src plugins/kanban/src`: **10 test files, 73 tests passed**.
  - `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban`: **exited 0**.
  - `npx eslint packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts --max-warnings 0`: **exited 0, zero warnings**.
  - `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts e2e/kanban.test.ts e2e/phone.test.ts e2e/start.test.ts`: **14 passed (12.7s)**.

## Fixes 2

- **`RV38-01` (`plugins/kanban/src/board-surface.tsx`, `plugins/kanban/src/views.tsx`)**: When both `taskId.trim()` and `title.trim()` are empty, render `"Untitled card"` inside the card button and `KanbanCardView` (the Copy table in `docs/design/design-system.md` has no card-untitled string, so `"Untitled card"` was used).
- **`RV38-02` (`plugins/kanban/src/inspector.tsx`)**: Added `triggerRef` on the `Move to` trigger button and an explicit `Cancel` button inside `Move to`. Confirming a move focuses the moved card button in its new column (`[data-kanban-card="<id>"] button`, falling back to `triggerRef` if unmounted); cancelling or toggling `Move to` closed returns focus to the `Move to` trigger.
- **`RV38-03` (`apps/demo/e2e/a11y.test.ts`)**: Replaced direct `.focus()` calls with real `Tab` / `Shift+Tab` traversal (`tabTo`), verified a visible focus ring (`outline` or `boxShadow`) on every focused step, asserted `Undo` against the settled scene (`texts.body === ""`), and added failing-first E2E regressions for `RV38-01` and `RV38-02`.
- **Verification**:
  - `npx prettier --check` on all touched files: **passed**.
  - `npx vitest run packages/react/src plugins/kanban/src`: **10 test files, 73 tests passed**.
  - `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban`: **exited 0**.
  - `npx eslint packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts --max-warnings 0`: **exited 0, zero warnings**.
  - `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts e2e/kanban.test.ts e2e/phone.test.ts e2e/start.test.ts`: **16 passed**.

## Fixes 3

- **`RV38-04` (`plugins/kanban/src/inspector.tsx`, `plugins/kanban/src/board-surface.tsx`, `plugins/kanban/src/focus-targets.ts`)**: Scoped card focus restoration to the initiating `editor` instance via a `WeakMap<Editor, Map<Id, HTMLButtonElement>>` instead of any document-wide lookup (`D-05`, hard rule 3). When `surface === "sheet"`, confirming `Move to` keeps focus on `triggerRef.current` inside the open phone sheet rather than moving focus out to the background board; cancelling focuses `triggerRef.current` before closing the confirmation.
- **`RV38-05` (`plugins/kanban/src/focus-targets.ts`, `plugins/kanban/src/board-surface.tsx`)**: Replaced `[data-kanban-card="<id>"]` CSS selector interpolation with direct element refs registered in `registerCardButton(editor, card.id, el)` and focused via `focusCardButton(editor, card.id)` so arbitrary IDs (including quotes like `TR-"46`) work without selector escaping.
- **`RV38-03` (`apps/demo/e2e/a11y.test.ts`)**: Strengthened the `Blank board` keyboard walk to commit `"First"` before capturing `beforeEdit`, edit to `"Keyboard sticky"`, `Shift+Tab` to `Undo` + `Enter`, and assert `canonicalJson(snapshot) === canonicalJson(beforeEdit)` (so an `Undo` that deletes the sticky fails). Note: in `apps/demo/src/index.tsx`, `<Board.Inspector />` is only mounted on Kanban boards (not on the blank canvas), so keyboard-only `Inspector` traversal and move is covered on `Kanban task board` (`RV38-02`) and phone sheet focus retention is covered by `RV38-04` at `390x844`.
- **Tests added & verified**:
  - `plugins/kanban/src/kanban-ui.test.tsx`: added `RV38-04, RV38-05` unit test covering dual-editor focus isolation, phone `surface="sheet"` keeping focus on the `Move to` trigger, and quoted card ID `TR-"46`.
  - `apps/demo/e2e/a11y.test.ts`: added `RV38-04` phone sheet test (`390x844`) and exact `canonicalJson` `Undo` assertion.
  - `npx prettier --check` on all touched files: **passed**.
  - `npx vitest run packages/react/src plugins/kanban/src`: **10 test files, 74 tests passed**.
  - `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban`: **exited 0**.
  - `npx eslint packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts --max-warnings 0`: **exited 0, zero warnings**.
  - `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts e2e/kanban.test.ts e2e/phone.test.ts e2e/start.test.ts`: **17 passed (13.2s)**.

## Fixes 4

- **`RV38-06` (`plugins/kanban/src/inspector.tsx`)**: Replaced the unconditional `requestAnimationFrame` focus restoration in `MoveTo` with a `useLayoutEffect` that runs after the moved card renders (`card.id === pending.cardId && card.parentId === pending.targetColumnId`), recording `document.activeElement` when scheduling and moving focus only if `document.activeElement` is unchanged (`=== pending.expectedActive`), `document.body`, or `null` (with an `rAF` fallback guarded by the same check and cancelled on cleanup). If the user `Shift+Tab`s away before restoration runs, focus remains where the user put it.
- **`RV38-03` & `RV38-04` (`apps/demo/e2e/a11y.test.ts`)**:
  - Updated `RV38-02` to choose `In Progress` via keyboard (`page.keyboard.press("i")`, no `selectOption`) and `Last` via `Tab` + `Enter`, then assert `TR-46`'s `parentId === "progress"` and that `TR-46` sorts last among `progress` cards by `compareOrder`.
  - Updated `RV38-04` phone sheet check to re-assert `moveToTrigger` focus after two animation frames.
- **Tests added & verified**:
  - `plugins/kanban/src/kanban-ui.test.tsx`: added failing-first `RV38-06` unit test (`Shift+Tab` before restoration runs keeps focus on the checklist checkbox).
  - `npx prettier --check` on all touched files: **passed**.
  - `npx vitest run packages/react/src plugins/kanban/src`: **10 test files, 75 tests passed**.
  - `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban -w @blanco/demo`: **exited 0**.
  - `npx eslint packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts --max-warnings 0`: **exited 0, zero warnings**.
  - `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts e2e/kanban.test.ts e2e/phone.test.ts e2e/start.test.ts`: **17 passed (13.5s)**.

## Fixes 5

- **Hard rule 3 (`plugins/kanban/src/focus-targets.ts`, `plugins/kanban/src/board-surface.tsx`, `plugins/kanban/src/inspector.tsx`, `plugins/kanban/src/index.ts`, `packages/react/src/board-provider.tsx`, `packages/react/src/index.ts`)**:
  - Deleted the module-level `WeakMap` (`cardButtonsByEditor`) from `plugins/kanban/src/focus-targets.ts`.
  - Replaced it with `createCardFocusRegistry()` (a per-view `Map<Id, HTMLButtonElement>` factory) and `KanbanFocusProvider` / `useKanbanFocus()`.
  - `KanbanBoardSurface` owns a view-scoped `CardFocusRegistry` (or uses the `focusRegistry` / `KanbanFocusProvider` handed to it) and registers its `focus` function with `BoardProvider`'s per-mount `registerFocusTarget` when mounted inside `BoardProvider`.
  - `KanbanCardInspector` resolves `focusCard` from `props.focusCard`, `useKanbanFocus()?.focus`, or `useOptionalBoardContext()?.focusTarget`, with no module-level state.
- **Tests added & verified**:
  - `plugins/kanban/src/kanban-ui.test.tsx`: kept the `RV38-04` two-editor test (scoped via `KanbanFocusProvider`) and added `hard rule 3: two surfaces on one page cannot reach each other's buttons`.
  - `npx prettier --check` on all touched files: **passed**.
  - `npx vitest run packages/react/src plugins/kanban/src`: **10 test files, 76 tests passed**.
  - `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban -w @blanco/demo`: **exited 0**.
  - `npx eslint packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts --max-warnings 0`: **exited 0, zero warnings**.
  - `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts e2e/kanban.test.ts e2e/phone.test.ts e2e/start.test.ts`: **17 passed (19.6s)**.

## Fixes 6 (Codex)

- **RV38-07:** Each `useFocusTargets().register(editor, callback)` call creates an independent registration. Its cleanup removes only that registration, even when the same callback has been added again or registered twice.
- **RV38-08:** BoardProvider disposal clears its focus targets. A retained port can neither register nor dispatch after disposal. Its cleanups remain safe to call.
- **RV38-09:** Kanban card registration returns a cleanup for that specific registration. React's callback ref returns it, so the element is removed from the registry while it is still connected. A superseded cleanup preserves a replacement for the same card ID.
- **RV38-10:** Provider registration and lookup require that provider's exact editor. A surface and inspector hosted with a different explicit editor can still share their own `KanbanFocusProvider`. The only new React package export is `useFocusTargets()`, which returns the narrow focus port or null outside a BoardProvider. The general context and its type are internal.

### Verification

The initial focused run against Fixes 5 produced five failing assertions across RV38-07 through RV38-10. The final suite tests those reproductions through the new API, plus production ref cleanup on unmount and focus restoration through an embedded editor's own Kanban provider.

| Check                                                                                          | Result                                                                                                                        |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run packages/react/src plugins/kanban/src`                                         | 10 files, 83 tests passed.                                                                                                    |
| `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban -w @blanco/demo`                  | Exit 0 in all three workspaces.                                                                                               |
| `npx eslint packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts --max-warnings 0` | Exit 0, no warnings.                                                                                                          |
| `npx prettier --check packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts`        | All matched files passed.                                                                                                     |
| Demo Playwright accessibility, Kanban, phone and start suites plus prior independent probes    | 28 passed in 21.9 s. The fixture extensions and the loopback configuration on port 4178 were used only in the temporary copy. |

The browser replays included the keyboard move and Cancel focus, a shared session mounted in two views with either view initiating a move, phone-sheet focus after two animation frames, and the deferred desktop handoff after a real Shift+Tab.
