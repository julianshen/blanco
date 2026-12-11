# TASK-149 — Board commands and keyboard navigation

The implementation was tested at `17cb5f500f92331ff2cdc4f058d0b415846678b1` against the R3-A base `ea6f5ec`. Logs, mutation diffs and captures are in [/tmp/blanco-task149-evidence](/tmp/blanco-task149-evidence/).

| Item | Commit               | Behaviour                                                                                                                                                                                                                                                                                                                                    |
| ---- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| X-02 | `baf6cf1`            | Ctrl/Cmd+K, Board actions and phone More open the command palette. Unavailable rows are hidden. Exact, prefix and subsequence matches use the label and aliases. The fixed last row sends the original query to board Search. Escape returns focus to the opener, including the Board actions trigger after its menu closes.                 |
| X-14 | `61327f2`            | A right-click selects the target if necessary. Shift+F10 or Menu uses the selection anchor. Empty canvas offers paste at pointer, Select all, Fit board and the palette. Copy as PNG writes the existing 1× selection export to the clipboard. Viewers get Copy and Export selection.                                                        |
| X-05 | `cbf6fcf`            | Modified arrows choose a sibling within a 90° cone by forward distance plus twice the sideways distance. Ties use the object ID. With no selection, distance is measured from the viewport centre. Entering and leaving a frame or group reuse the canvas object focus and announcement.                                                     |
| X-06 | `3ae61d7`, `17cb5f5` | The first commit adds the missing editor size command and its unit test. The second binds the four bracket shortcuts and both size shortcuts and lists them in the palette and shortcuts sheet. A size step preserves each centre and rotation, scales freehand points, and leaves text font size unchanged. One Undo reverses one keypress. |

Phone long press already starts multi-selection in `phone-interaction.ts` after 500 ms. X-14 explicitly gives that gesture precedence. The phone capture therefore covers the palette sheet. Modifier and text-field checks used Chromium on Linux with both Control and Meta input. Native Windows and macOS shortcut dispatch was not independently exercised.

## Browser regressions and mutation checks

Each of these new cases failed on `ea6f5ec`. Each passed on the implementation. The shared viewer case uses two checks in the same session: palette availability and the reduced menu. Existing test inputs and assertions were preserved. The shared server suite gained the viewer case, and the editor object-command suite gained a size-step case. All other TASK-149 tests live in new files.

| Case                                       | Baseline observation                                                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| X-02 keyboard palette aligns the selection | No combobox after Ctrl+K.                                                                                                            |
| X-02 phone More                            | More had no Command palette action.                                                                                                  |
| X-14 context menu selects its target       | Right-click exposed no Canvas actions menu.                                                                                          |
| X-05 directional selection                 | Ctrl+Right did not select the right-hand sibling.                                                                                    |
| X-06 layer and size shortcuts              | Ctrl+] did not move the object forward.                                                                                              |
| X-02 Board actions and sticky editor       | Board actions had no Command palette entry.                                                                                          |
| X-14 paint order and lock                  | The menu command to bring the object to the front was absent. The implementation checks the overlap with a polled canvas pixel read. |
| X-14 viewer                                | The viewer could not open the palette or selection menu.                                                                             |

Each mutation was applied individually to the tested revision. The [diffs and logs](/tmp/blanco-task149-evidence/mutations/) record these failures.

| Mutation                                  | Failing browser assertion                                             |
| ----------------------------------------- | --------------------------------------------------------------------- |
| X02 — leave the palette closed            | The keyboard alignment case could not fill the palette.               |
| X14 — discard the pointer context         | The context-menu case could not find the visible Canvas actions menu. |
| X05 — bypass spatial navigation           | The expected right-hand object was not selected after Control+Right.  |
| X06 — bypass layer/size shortcut dispatch | Control+BracketRight did not change the object's stacking position.   |

## Screenshot inventory

Desktop captures are 1440 × 900. The phone capture is 390 × 844. On the baseline both palette queries show the same board because the keyboard shortcut opened no input.

| State            | Base                                                               | Implementation                                                   |
| ---------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| palette-results  | [Before](/tmp/blanco-task149-evidence/before/palette-results.png)  | [After](/tmp/blanco-task149-evidence/after/palette-results.png)  |
| palette-no-match | [Before](/tmp/blanco-task149-evidence/before/palette-no-match.png) | [After](/tmp/blanco-task149-evidence/after/palette-no-match.png) |
| context-object   | [Before](/tmp/blanco-task149-evidence/before/context-object.png)   | [After](/tmp/blanco-task149-evidence/after/context-object.png)   |
| context-blank    | [Before](/tmp/blanco-task149-evidence/before/context-blank.png)    | [After](/tmp/blanco-task149-evidence/after/context-blank.png)    |
| context-viewer   | [Before](/tmp/blanco-task149-evidence/before/context-viewer.png)   | [After](/tmp/blanco-task149-evidence/after/context-viewer.png)   |
| shortcut-sheet   | [Before](/tmp/blanco-task149-evidence/before/shortcut-sheet.png)   | [After](/tmp/blanco-task149-evidence/after/shortcut-sheet.png)   |
| phone-palette    | [Before](/tmp/blanco-task149-evidence/before/phone-palette.png)    | [After](/tmp/blanco-task149-evidence/after/phone-palette.png)    |

## Gates

On 2026-12-11 the Linux host ran the following commands with the configured browser workers and zero retries. Each [gate log](/tmp/blanco-task149-evidence/logs/) starts with the tested SHA.

| Command                              | Passed |
| ------------------------------------ | ------ |
| `VITEST_MAX_WORKERS=3 npm run check` | 1659   |
| `npm run e2e -w apps/demo`           | 512    |
| `npm run e2e:shared -w apps/demo`    | 34     |
| `npm run e2e:offline -w apps/demo`   | 4      |

## Files

- `.claude/feature-map.yaml`
- `apps/demo/e2e/palette-menu-task149.test.ts`
- `apps/demo/e2e/shared-server.test.ts`
- `apps/demo/src/board-files.tsx`
- `apps/demo/src/export-dialog.tsx`
- `apps/demo/src/index.tsx`
- `apps/demo/src/shared-board.tsx`
- `docs/design/design-system.md`
- `docs/tasks/reports/TASK-149-codex.md`
- `packages/editor/src/object-commands.test.ts`
- `packages/editor/src/object-commands.ts`
- `packages/editor/src/select-transform.ts`
- `packages/react/src/board-chrome.tsx`
- `packages/react/src/board-search.tsx`
- `packages/react/src/board-shortcuts.ts`
- `packages/react/src/canvas-keyboard.tsx`
- `packages/react/src/canvas-menu.tsx`
- `packages/react/src/command-palette.tsx`
- `packages/react/src/palette-commands.ts`
- `packages/react/src/palette-ranking.test.ts`
- `packages/react/src/palette-ranking.ts`
- `packages/react/src/phone-toolbar.tsx`
- `packages/react/src/selection-bar.tsx`
- `packages/react/src/shortcut-sheet.tsx`
- `packages/react/src/spatial-navigation.test.ts`
- `packages/react/src/spatial-navigation.ts`

## Review round 1

The palette input uses the phone touch target or desktop control height. Plugin insert entries have a single owner per layout. Frame names appear in the destination picker only. The object context menu puts image actions after Duplicate and right-aligns shortcut hints. Copy as PNG preserves export errors, reports clipboard refusal, and decodes to a 192 × 192 image for a 160 × 160 sticky with the standard export margin.

The board-chrome availability helper also blocks sticky, shape and section creation when the board is non-writable. Ctrl/Cmd+K respects an open modal. Tab and plain arrows use document centres again, while spatial navigation uses geometry centres. Both orders are cached by editor and scene. The regression cases exercise the Menu key, corner placement, synonym search, text-field isolation, offscreen reveal and painted text size.

Cmd+[ and Cmd+Left can navigate Back on macOS. The browser test sends the Meta chords in Chromium, observes the cancelled keydown at the document, and checks that the current history entry remains active. Native macOS browser dispatch was not exercised.

The exact implementation under test was `8dcbe74f542f8486f155b66d71960eb8ddaf4fa8`. With the configured browser workers and zero retries the gate passed (check 1659, default 522, shared 34, offline 4). All 17 focused cases passed. The same committed test file overlaid on pre-review `82a24e7` produced 8 failed, 9 passed. The four isolated mutations still failed the corresponding X-02, X-14, X-05 and X-06 cases listed above. [SHA-stamped logs](/tmp/blanco-task149-evidence/review-1/logs/) · [Mutation diffs and logs](/tmp/blanco-task149-evidence/review-1/mutations/) · [Pre-review screenshots](/tmp/blanco-task149-evidence/review-1/before/) · [Updated screenshots](/tmp/blanco-task149-evidence/review-1/after/).
