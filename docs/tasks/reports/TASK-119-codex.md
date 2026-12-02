# TASK-119: Board outline and Move to frame

## Implementation

- The board pill opens Board outline as a left panel on desktop and a bottom sheet on phone. Frames are ordered by world Y and X, and member objects follow in the same reading order within each frame. Overlapping objects remain independent rows. Each row exposes its name, type, frame membership, position and action to assistive technology. A frame inside another frame also displays its parent by name.
- Arrow keys move through rows. Enter or Space jumps to a frame or selects and brings an object into view. Search uses the editor's scene search and keeps the matching rows in reading order. Closing returns focus to the board pill. Present is available in the outline and continues to use the existing presentation controls.
- The outline row menu and desktop and phone selection bars use the same existing `core.node.reparent` command and availability check. Session subscription updates containment after the command and after Undo. The browser tests check a single write per action, a single Undo, and that moving a frame carries its contents once.
- Tablet still uses the one-panel-at-a-time controller. The separate Q-03 Object list, public Sections component and standalone board Search remain available. The wider G-02 backlog also mentions comment-thread entries. TASK-119 implements the frame and object outline described in its Work and Tests. Threads remain accessible through Comments.

## Verification

The disposable overlay starts from `f21af42` and applies the implementation and test files listed below. The only extra edits in the copy are port changes in the default and offline Playwright configs. The final run used ports 4412 and 4413. Shared allocated its local ports dynamically. The copy excludes all concurrent TASK-120 work, including notifications and first-sticky code.

| Command                                                                     | Result                                                                          |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check`                                        | Exit 0. Format, lint and typecheck passed. 1,419 tests passed across 133 files. |
| `npm run e2e -w apps/demo -- --output test-results/task119-default`         | Exit 0. 239 passed (4.1m).                                                      |
| `npm run e2e:shared -w apps/demo -- --output test-results/task119-shared`   | Exit 0. 31 passed (3.1m).                                                       |
| `npm run e2e:offline -w apps/demo -- --output test-results/task119-offline` | Exit 0. 4 passed (7.8s).                                                        |

The command logs are in `/private/tmp/blanco-task119-evidence/`.

The desktop and phone journeys exercise reading order, focus, frame and object selection, overlapping items, search, containment, and Present. The existing tablet journey switches between the outline, people, Search, Versions and Comments to check panel exclusivity. The existing desktop Sections journey still runs its axe checks against the new outline and presentation.

### Regression and mutation results

| Scenario                                                            | Targeted command in the disposable copy                                            | Observed result                                                                        |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Base `f21af42` with the new keyboard test and before implementation | `npm run e2e -w apps/demo -- outline-board.test.ts -g 'keyboard outline'`          | Exit 1. After opening the board pill's panel, the Board outline searchbox was missing. |
| Add a second transaction after a successful outline Move to frame   | `npm run e2e -w apps/demo -- outline-board.test.ts -g 'outline and selection bar'` | Exit 1. The write count was 8 and the expected count was 7 after one Move to frame.    |
| Remove both branches of opener focus restoration                    | `npm run e2e -w apps/demo -- outline-board.test.ts -g 'keyboard outline'`          | Exit 1. The Board outline trigger was unfocused after the dialog closed.               |

## Screenshots

Chromium screenshots from the clean outline journeys are in `/private/tmp/blanco-task119-evidence/`.

| File               | View                             |
| ------------------ | -------------------------------- |
| `outline-1100.png` | Desktop left panel at 1100 × 760 |
| `outline-1440.png` | Desktop left panel at 1440 × 900 |
| `outline-390.png`  | Phone bottom sheet at 390 × 844  |

## File list

- `apps/demo/e2e/grid-canvas.test.ts`
- `apps/demo/e2e/header-rebuild.test.ts`
- `apps/demo/e2e/layout-guide.test.ts`
- `apps/demo/e2e/outline-board.test.ts`
- `apps/demo/e2e/phone-layout-guide.test.ts`
- `apps/demo/e2e/sections.test.ts`
- `docs/tasks/reports/TASK-119-codex.md`
- `packages/react/src/board-chrome.tsx`
- `packages/react/src/board-sections.tsx`
- `packages/react/src/frame-move.ts`
- `packages/react/src/phone-toolbar.tsx`
- `packages/react/src/section-list.tsx`
- `packages/react/src/sections-styles.ts`
- `packages/react/src/selection-bar.tsx`
- `packages/react/src/ui/menu.tsx`

In `board-chrome.tsx`, TASK-119 owns the outline and Object list controller wrappers, the board pill trigger, and removal of the old Sections menu item and its focus ref. In `selection-bar.tsx`, TASK-119 owns the frame helper and section-name imports, removal of the local section-label helper, the frame candidate list and the Move to frame item's command invocation. TASK-120's `announce` wrapper and other notification wiring were excluded from the overlay. In `phone-toolbar.tsx`, the TASK-119 changes are the frame helper import, the Object list delegate, the Frames menu and the frame-availability guard.
