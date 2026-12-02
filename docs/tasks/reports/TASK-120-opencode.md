# TASK-120 completion notifications and the first sticky

R-28 (G-12, G-34; guide pp5, 17; product pp4, 10). Notifications now confirm completed actions
with Undo only while the person's history still targets that exact transaction. Save failures
wait for settlement and never become a transient success toast. The empty board keeps “Add
object” and “Choose example” and adds the first-sticky path from guide p17.

## Work

### Notifications (G-12, K-09, hard rule 8)

- Added a board-level `Notifications` provider and `useNotify` hook. The visible notice carries a
  polite `role="status"` live region, so the message is announced once per action.
- A notice dismisses after five seconds or on Escape. It never takes focus, and the Escape handler
  leaves composed input to the input method.
- `notifyAfterCommand` waits for the receipt to settle. Only a confirmed transaction notifies, so a
  failed save stays in the existing persistent failure banner instead of appearing as a toast.
- Undo is shown only when the session history's current undo target equals the action's
  transaction id. The button rechecks that target before executing `core.history.undo`.
- Wired Duplicate, Delete, Lock/Unlock and Move to frame on both the desktop selection bar and the
  phone selection surfaces. Messages use the completion copy from the task: “Duplicated 1 object”,
  “Deleted 2 objects”, “Moved to Feedback”, “Locked 2 objects”.
- On desktop the notice sits above the dock; on phone it sits above the dock and moves clear of an
  open sheet.

### First sticky (G-34, product p4, K-14)

- Added `Board.Empty` / `EmptyBoard`. It appears only while the board has no nodes or edges.
- “Add object”, “Add a sticky” and “Choose example” are present. A host can replace Add object and
  supply Choose example; otherwise Add object creates a rectangle and the demo supplies navigation
  to the examples start page.
- “Add a sticky” places a sticky in the visible centre. Desktop focuses its text overlay. Phone
  uses the existing phone creation and full editing sheet, so typing focus is the same as other
  phone sticks. Escape returns focus to the stage with the note selected; IME composition keeps
  Escape. The prompt disappears as soon as the note enters the scene.
- The prompt is anchored high in the canvas so it does not block panning, connector taps or tool
  clicks at the centre. It also stays out of the way while a phone tool is active.

## Tests

New unit coverage in `packages/react/src`:

- `notify-completion.test.tsx`: duplicate announces once and Undo reverts; a non-undoable action
  has no Undo; a failed save keeps its banner and produces no toast; a notice never steals focus and
  Escape dismisses it.
- `first-sticky.test.tsx`: all three empty-board choices; Add a sticky creates a note in view with
  typing focus and clears the prompt; Escape selects the note; IME composition keeps Escape;
  Choose example remains a host action.

Two mutation checks were run and reverted:

| Mutation                                                | Failing test                                          |
| ------------------------------------------------------- | ----------------------------------------------------- |
| Offer Undo even when history does not target the action | `R-28, G-12, K-09: an action history cannot reverse…` |
| Focus the live region when a notice appears             | `R-28, G-12, Q-04: a notice never steals focus…`      |

## Verification

`VITEST_MAX_WORKERS=3 npm run check` exited 0 after the latest TASK-119 commit. Formatting, ESLint
with zero warnings, all workspace type checks and Vitest passed: 135 test files, 1,428 tests.

Browser suites ran against the current tree in a disposable copy at
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/blanco-task120` using ports 4273 and
4274 because 4173 and 4174 were busy:

- `e2e`: 242 passed
- `e2e:shared`: 31 passed
- `e2e:offline`: 4 passed

Screenshots in `/tmp/blanco-task120-evidence/`:

- `notification-undo-1100.png` — Duplicate notice with Undo at 1100 × 760
- `notification-undo-390.png` — Duplicate notice with Undo at 390 × 844, above the phone dock
- `empty-board-1100.png` — empty board with Add object, Add a sticky and Choose example

Physical-device IME, safe-area and on-screen keyboard behaviour was not verified; the browser
checks above are Chromium desktop and phone-viewport runs only.

## File list

New:

- `packages/react/src/notify.tsx`
- `packages/react/src/empty-board.tsx`
- `packages/react/src/notify-completion.test.tsx`
- `packages/react/src/first-sticky.test.tsx`
- `docs/tasks/reports/TASK-120-opencode.md`

Modified:

- `packages/react/src/board-chrome.tsx` — mount the notice provider inside the board root
- `packages/react/src/board.tsx` — expose `Board.Empty`
- `packages/react/src/contracts.ts` — `EmptyBoardProps` and `BoardComponents.Empty`
- `packages/react/src/index.ts` — export the empty board, notification provider and hook
- `packages/react/src/selection-bar.tsx` — desktop completion notices with guarded Undo
- `packages/react/src/phone-toolbar.tsx` — phone completion notices with guarded Undo
- `apps/demo/src/example-view.tsx` — mount `Board.Empty` and route Choose example to the start page

No commit was made.
