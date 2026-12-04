# TASK-136: keyboard editing (N1, N8, N9, N10, N14)

## Baseline reproduction (`8bcbeb7`)

Added real mouse and keyboard regression tests in `apps/demo/e2e/keyboard-editing-task136.test.ts`
and ran them against `8bcbeb7` in a detached worktree (`/tmp/blanco-t136`, ports `4500`/`4501`):

- **N1:** `Delete` on a selected sticky left `["left", "right"]` instead of `["right"]`.
- **N8:** `ControlOrMeta+d` on a selected rectangle left node count at `2` instead of `3`.
- **N9:** Clicking `Sticky note` in the toolbar did not open `Edit text`.
- **N10:** Holding `Space` and dragging with `Text` selected did not change `camera().offsetX`/`offsetY`.
- **N14:** Pressing `Escape` after closing `FieldEditor` left `["left"]` selected instead of `[]`.

## Fixes

1. **N1 (`Delete` / `Backspace`):**
   - Added `deleteSelection(editor)` in `packages/react/src/board-clipboard.ts` and wired `Delete` and
     `Backspace` in `packages/react/src/board-chrome.tsx` (`BoardRoot` `onKeyDown`) when `writable`,
     focus is on `[data-blanco-stage]` (including `[data-blanco-keyboard-object]`), and
     `isTextInput(target)` is `false`. One press executes one undoable `core.node.delete` (or
     `core.edge.delete` when only edges are selected) and clears the keyboard object focus ring
     when deleting from `[data-blanco-keyboard-object]`.
   - **Shared handler note for TASK-138 (Codex):** `deleteSelection(editor)` in
     `packages/react/src/board-clipboard.ts` owns the `Delete` / `Backspace` handler and already
     dispatches `core.edge.delete` when only edges are selected; TASK-138 can extend
     `deleteSelection` if mixed node+edge selection or connector-cascade adjustments are needed.
2. **N8 (`Cmd/Ctrl+D`, `Cmd/Ctrl+C`, `Cmd/Ctrl+X`, `Cmd/Ctrl+V`):**
   - Wired `Cmd/Ctrl+D` (`core.node.duplicate`) and `Cmd/Ctrl+C` / `X` / `V` in
     `packages/react/src/board-chrome.tsx` via `copySelectionToClipboard` and `pasteFromClipboard`
     in `packages/react/src/board-clipboard.ts`.
   - Copy serializes the selected subgraph (selected nodes + descendants with root-normalized world
     poses for copied children whose parent is unselected, plus bound/selected edges) as a
     `blanco-fragment` JSON payload to `navigator.clipboard.writeText` (with a per-board `useRef`
     fallback). Paste reads `navigator.clipboard.readText()`, computes non-overlapping placement via
     `freeInsertPose`, and inserts via `core.template.insert` (or `core.paste.stickies` for plain
     text), preserving subgraph ID remapping without covering originals.
3. **N9 (Sticky toolbar insert opens editor; shortcuts blocked in editor):**
   - In `packages/react/src/board-chrome.tsx` (`run`), creating a `core.sticky` on desktop
     (`!phoneLayout`) immediately executes `EDIT_TEXT_ID` on the created node ID, moving focus into
     `FieldEditor`. Single-key tool shortcuts remain blocked while `isTextInput(target)` is true.
   - Updated 6 pre-existing e2e tests (`a11y.test.ts`, `connector-gestures.test.ts`,
     `inspector-card.test.ts`, `layout-guide.test.ts`, `stage.test.ts`, `ui-font.test.ts`) to press
     `Escape` after clicking `Sticky note` when the test expects the sticky editor to be closed
     before dragging, tabbing, or opening `Selection style`.
4. **N10 (`Space` + drag pan):**
   - Pressing `Space` while focus is on `[data-blanco-stage]` (`!phoneLayout`, `!isTextInput`)
     switches temporarily to `core.pan` and restores the previous tool on `window` `keyup` (`Space`)
     or `blur`. Inside a text editor, `Space` types a space normally.
5. **N14 (`Escape` hierarchy) and `?` shortcut sheet:**
   - Updated `actionCommand` for `"escape"` in `packages/react/src/chrome-actions.ts`: exits a
     non-select tool first, then clears non-empty selection (`core.select.set({ ids: [] })`), then
     exits an active group (`core.group.exit`). (`text-input.ts` already closes `FieldEditor` first
     without clearing selection.)
   - Added `Delete selection`, `Duplicate selection`, `Copy selection`, `Cut selection`, `Paste`,
     and `Pan temporarily` to `packages/react/src/shortcut-sheet.tsx`.

## Mutation testing

All 5 targeted mutations were killed by `apps/demo/e2e/keyboard-editing-task136.test.ts`:

- **N1:** `deleteSelection` returning `null` early → killed by `N1:` test.
- **N8:** `pasteFromClipboard` placing at `{ x: bounds.minX, y: bounds.minY }` instead of
  `freeInsertPose` → killed by `N8:` test.
- **N9:** Skipping `EDIT_TEXT_ID` after `sticky` insert → killed by `N9:` test.
- **N10:** Skipping tool restore on `Space` `keyup` → killed by `N10:` test.
- **N14:** Removing `core.select.set({ ids: [] })` from `escape` → killed by `N14` test.

## Verification

| Check                                                                    | Result                                                                                                   |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check`                                     | Passed (`format:check`, `lint` 0 warnings, `typecheck`, `155` test files / `1507` tests)                 |
| `npx playwright test ... apps/demo/e2e/keyboard-editing-task136.test.ts` | `5 passed (3.5s)`                                                                                        |
| `npm run e2e -w apps/demo` (port `4500`)                                 | `283 passed, 1 failed` (`e2e/resize-transform.test.ts:234` overlay-canvas check at 200% zoom, unrelated) |
| `npm run e2e:shared -w apps/demo`                                        | `31 passed`                                                                                              |
| `npm run e2e:offline -w apps/demo` (port `4501`)                         | `4 passed (4.2s)`                                                                                        |

Evidence screenshots in `/tmp/blanco-task136-evidence/`: `N1-delete-backspace.png`,
`N8-copy-paste.png`, `N9-sticky-edit-focus.png`, `N10-space-pan.png`, `N14-shortcut-sheet.png`.
Patch against `8bcbeb7`: `/tmp/blanco-task136-evidence/task136.patch`.
