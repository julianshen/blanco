# TASK-142: chrome fixes (M7, M9, N16, N19 toolbar)

## Baseline reproduction (`2e9d64d`)

Added real pointer and keyboard regression tests in `apps/demo/e2e/chrome-task142.test.ts` and
ran them on `2e9d64d` in `/tmp/blanco-t142` (ports `4530`/`4531`):

- **M7:** Choosing `Duplicate` from the selection bar's `More` menu left focus on `More` instead
  of `[data-blanco-stage]`.
- **M9:** Typing in the Inspector `body` field left `snapshot().nodes[0]?.texts["body"]` empty
  before the 500 ms idle timer or blur.
- **N16:** Opening `Search` while `Inspector` was open left `Inspector` mounted in the top-right
  zone.
- **N19 toolbar:** At `390 × 844` on a local board (no `Comment` button), `More.x - Sticky.right`
  was `94 px` (`>= Sticky.width / 2`) due to the hardcoded 4-column grid.

## Fixes

1. **M7 (`packages/react/src/ui/menu.tsx`, `packages/react/src/selection-bar.tsx`):**
   - Added optional `onCloseAutoFocus` prop to `Menu` and returned focus to `[data-blanco-stage]`
     after choosing an item from `Fill`, `Align`, or `More` (`Duplicate`, `Move to frame`, `Lock`,
     `Delete`), while leaving `Escape`-dismissed menus and nested dialogs (`Custom`, `Connect to…`)
     unchanged.
2. **M9 (`packages/local/src/text.ts`, `packages/local/src/adapter.ts`, `packages/react/src/panels.tsx`):**
   - Added a per-binding `undoGroup` in `createTextBindings` (`packages/local/src/text.ts`) passed
     through `adapter.ts` to `submit(...)`.
   - In `packages/react/src/panels.tsx` (`TextField`), passed `idleMs: 16` to `bindTextInput` so
     typing updates the live canvas within one frame, and incremented `editSession` on `onBlur` so
     each focus→blur edit session gets a fresh `TextBinding` (and one `undoGroup`).
3. **N16 (`packages/react/src/board-chrome.tsx`):**
   - Closed `Inspector` (`setInspectorMode("closed")`) in `search.open()`, and dismissed `Search`
     when `InspectorContext.show()` opens the Inspector, keeping the top-right zone collision-free.
4. **N19 toolbar (`packages/react/src/phone-styles.ts`, `apps/demo/e2e/phone-layout-guide.test.ts`):**
   - Replaced the hardcoded 4-column phone dock grid with `grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr);`
     so `More` sits directly adjacent to `Sticky` when `Comment` is absent.
   - Updated `apps/demo/e2e/phone-layout-guide.test.ts:127` to assert the no-empty-slot behaviour.

## Mutation testing

All 4 targeted mutations were killed by `apps/demo/e2e/chrome-task142.test.ts`:

- **M7:** Skipping `focusStage()` in `closeMenuToStage` → killed by `M7:` test.
- **M9:** Reverting `idleMs: 16` to `idleMs: 500` in `panels.tsx` → killed by `M9:` test.
- **N16:** Removing `setInspectorMode("closed")` in `search.open()` → killed by `N16:` test.
- **N19 toolbar:** Restoring `repeat(4, minmax(0, 1fr))` / `grid-column: 4` → killed by `N19 toolbar:` test.

## Verification (in `/tmp/blanco-t142`, ports `4530`/`4531`, no `--retries`)

| Check                                | Result                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check` | Passed (`format:check`, `lint` 0 warnings, `typecheck`, `156` files / `1521` tests) |
| `npm run e2e -w apps/demo`           | `306 passed`                                                                        |
| `npm run e2e:shared -w apps/demo`    | `31 passed`                                                                         |
| `npm run e2e:offline -w apps/demo`   | `4 passed (5.0s)`                                                                   |

Patch against `2e9d64d`: `/tmp/blanco-task142-evidence/task142.patch`.
