# TASK-28: demo start page and example boards (D-01, D-04)

Write directories: `apps/demo/` and new example data in `apps/demo/src/examples/`. Read-only use of
every plugin's `./rules` export to build example scenes.

Read: `docs/specs/product.md` "Single-user demo" (D-01 to D-05); `docs/specs/acceptance.md` D-01
and D-04; `docs/design/screens.md` `start` and "State coverage"; `docs/design/design-system.md`
Copy table; `packages/local` (boards are stored per `boardId`; add a board list read through the
backend's `boards` store if no API exists, and report it); `packages/export/src/native.ts`.

- Start page: "Blank board" plus eight example cards, one per reference plugin (U-01 to U-08),
  each a valid scene built from that plugin's shapes, passing `validateScene` and the plugin's
  `validateFinal` (test this for all eight). Plugins without a UI yet render with the placeholder;
  say so on the card `[draft]`.
- Opening an example creates a **copy** as a new local board; the example itself never changes
  (D-04). Reopening the example later gives a fresh unedited copy.
- "Your boards" list with open, rename and clear. Clear shows a dialog with the name, the impact and
  an export option (D-04 wording from the Copy table), and removes only that board.
- Routing by URL hash `[draft]` so reload returns to the open board (D-03).
- No simulated collaborators or sync status anywhere (D-04).

Tests: a unit test that all eight example scenes validate; Playwright: blank board opens; an example
opens as a copy, edit it, return, reopen the example → unedited; clear a board → others remain;
screenshot of the start page to `.claude/evidence/TASK-28/`.
