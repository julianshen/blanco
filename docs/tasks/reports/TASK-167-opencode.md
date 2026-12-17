# TASK-167 phone Size focus

## What changed

- `packages/react/src/phone-toolbar.tsx`: phone "Position and size" dialog now sets `onOpenAutoFocus` to focus the dialog heading (`tabIndex={-1}`) instead of Radix's default first-input focus. Close focus still returns to the board (`onCloseAutoFocus` unchanged). Desktop selection-bar pose dialog unchanged (no `onOpenAutoFocus`, so X remains first focus).

## Phone sheets/input-focus audit

- Phone Size/Position-and-size dialog: fixed (no input focus on open).
- Phone object sheet (`PhoneSheet`): already prevents open auto-focus and focuses heading/title (or the text field only when explicitly entering text-edit flow / section title case); no unintended input focus on normal open.
- Link dialog (`ObjectLinkDialog`): **not changed** (per brief). It focuses the URL/search field by design; on phone this will raise the on-screen keyboard because URL entry is the dialog's purpose.
- Command palette / board search: input-first by purpose (not changed).
- Sections/menus: focus heading/first menu item, not text input.

## Tests

- Added `apps/demo/e2e/phone-size-focus-task167.test.ts`:
  - Phone (390x844 touch): open Size -> `document.activeElement` is inside dialog and not input/textarea/contenteditable; tapping W focuses W; applying width commits (240). Fails on base behavior (would focus input).
  - Desktop (1440x900): opening Position and size from selection bar still focuses X.
- Mutation check (mental/manual): removing `onOpenAutoFocus`/heading focus would make phone assertion fail (active element becomes INPUT). Removing desktop behavior not touched.

## Evidence

- Phone screenshots captured during e2e run on friday (see gate logs/artifacts): before/after states around Size open.
- Real phone not verified (desktop browser/Playwright touch emulation only; coordinator to confirm on iOS Simulator).

## Gate

- See logs referenced in handoff message (run on friday worktree `~/prj/t167a`, SHA recorded at top).
