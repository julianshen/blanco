# TASK-129 — Frames, panels, and canvas keyboard navigation

## Behavior

- **G-19, E-02.** Move to frame uses one placement operation for the parent, local pose, and sibling order. A pose that fits is preserved in world coordinates. Otherwise the command scans for a free location in the destination. If the object cannot fit, the command reports the reason. Outline, selection bar, and phone use the same command.
- **Q-04, R-29.** The selection bar measures the stage and floating board chrome before choosing a position. The Search and Outline Back chips sit below the desktop header in the center. Search and Outline switch directly with focus handed to the incoming surface. The Outline trigger toggles the panel and regains focus when it closes.
- **E-02, R-29.** The desktop inspector initially opens for cards and registered plugin objects. Core objects and connectors use Details. Closing the inspector persists across selections until Details is chosen. Hosts without a canvas also offer Details for selected objects.
- **Q-04, E-02.** Canvas keyboard focus visits selectable objects in visual reading order, with a named focus ring and a view adjustment when chrome would hide it. Enter uses the object's text editor and Escape returns to the canvas. Ctrl/Cmd+A selects the board's objects. The existing arrow nudge remains available after pointer selection. The shortcut sheet is available through `?` and Board actions and lists current shortcut bindings.

## Test-first browser results

Baseline `5245901`, port 4490, with only the new browser tests and fixture added. The tests import a fixture through the file input, drive pointer and keyboard input for the journeys, and read state only for assertions.

```sh
npm run e2e -w apps/demo -- frames-panels-task129 keyboard-canvas-task129 --timeout 9000
```

| Case                                                           | Failure on `5245901`                        | Overlay |
| -------------------------------------------------------------- | ------------------------------------------- | ------- |
| Move to frame from Outline                                     | Local X remained −270 after reparenting     | Pass    |
| Move to frame from the selection bar                           | Local X remained −270 after reparenting     | Pass    |
| Right-edge selection controls                                  | The selection bar intersected the inspector | Pass    |
| Sticky Details, card auto-open, and explicit close             | Selecting a sticky opened the inspector     | Pass    |
| Outline toggle, Search switch, and Back chips                  | Search was disabled while Outline was open  | Pass    |
| WCAG 2.2 AA 2.4.11 keyboard focus with both panels open        | Tab did not reach either canvas object      | Pass    |
| Canvas keyboard traversal, edit, Select all, and shortcut help | ArrowRight produced no focused object       | Pass    |

Both mutations ran in a separate copy on port 4494, with a single behavior changed per run.

| Mutation                                   | Target                                | Output                                                                |
| ------------------------------------------ | ------------------------------------- | --------------------------------------------------------------------- |
| Keep the old pose during reparenting       | `--grep 'Move to frame from outline'` | 1 failed. Local X was −270 and the test required ≥ 0.                 |
| Omit the inspector from floating obstacles | `--grep 'right-edge'`                 | 1 failed. The intersection assertion received `false` for separation. |

The editor tests also cover fits-in-place and first-free positioning, including one placement transaction.

## Screenshots

Chromium at 1440 × 900, under `/private/tmp/blanco-task129-evidence/`.

- `frame-after-outline.png` shows the note inside Planning after the outline move.
- `right-edge-tools.png` shows Fill, More, and Details clear of the open inspector.
- `keyboard-shortcuts.png` shows the shortcut sheet opened from the canvas with the keyboard.

## Gate and patch

The overlay is based on `8e5c49c`, which includes the committed TASK-126 work and R-29 from
`ea267e1`. Baseline and mutation runs used separate copies. The patch excludes the scratch
Playwright ports, generated perf fixture, TASK-127, and TASK-128.

| Command                                                                   | Result                                                            |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check`                                      | Format, lint, typecheck, and 1,477 tests across 150 files passed. |
| `npm run e2e -w apps/demo -- --workers=3 --retries=1`                     | 260 passed, 1 failed. The failure reproduced on retry.            |
| `npm run e2e:shared -w apps/demo`                                         | 31 passed.                                                        |
| `npm run e2e:offline -w apps/demo`                                        | 4 passed.                                                         |
| Existing panel, frame, and inspector compatibility cases (targeted rerun) | 7 passed.                                                         |

Default used port 4492, offline used 4493, and shared allocated its own loopback ports.

The default failure is `apps/demo/e2e/connector-gestures.test.ts:342`. The connector is created
and saved, then the test clicks a rectangle and waits for the inspector's Position and size
button. R-29 requires a Details click for rectangles. The TASK-129 brief excludes TASK-126
connector files, so the failing test's existing interaction is outside this overlay's file list.
Both mutations and the seven TASK-129 browser cases reached their expected outcomes.

The full logs and patch are under `/private/tmp/blanco-task129-evidence/`. The patch was
checked by applying it to a separate clean export of the base and comparing the files with the
gate overlay.

## File list

```text
apps/demo/e2e/drag-alternatives.test.ts
apps/demo/e2e/example-plugin-ui.test.ts
apps/demo/e2e/frames-panels-fixture.config.ts
apps/demo/e2e/frames-panels-task129.test.ts
apps/demo/e2e/grid-canvas.test.ts
apps/demo/e2e/inspector-card.test.ts
apps/demo/e2e/keyboard-canvas-task129.test.ts
apps/demo/e2e/layout-guide.test.ts
apps/demo/e2e/outline-board.test.ts
apps/demo/e2e/phone-layout-guide.test.ts
apps/demo/e2e/table.test.ts
apps/demo/e2e/ui-font.test.ts
docs/tasks/reports/TASK-129-codex.md
package-lock.json
packages/editor/src/commands.ts
packages/editor/src/frame-placement.ts
packages/editor/src/frames-panels-placement.test.ts
packages/react/package.json
packages/react/src/board-chrome.tsx
packages/react/src/board-search.tsx
packages/react/src/board-sections.tsx
packages/react/src/canvas-keyboard.tsx
packages/react/src/chrome-styles.ts
packages/react/src/drafts.test.tsx
packages/react/src/floating-placement.ts
packages/react/src/frame-move.ts
packages/react/src/inspector-card.test.tsx
packages/react/src/inspector-state.ts
packages/react/src/inspector.test.tsx
packages/react/src/panels.tsx
packages/react/src/polish-controls.test.tsx
packages/react/src/search-styles.ts
packages/react/src/sections-styles.ts
packages/react/src/selection-bar.tsx
packages/react/src/shortcut-sheet.tsx
```
