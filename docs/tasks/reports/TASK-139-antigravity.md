# TASK-139: chrome polish (polish round 2)

## Files

- `packages/react/src/floating-placement.ts`
- `packages/react/src/board-search.tsx`
- `packages/react/src/board-chrome.tsx`
- `packages/react/src/board-sections.tsx`
- `packages/react/src/section-list.tsx`
- `packages/react/src/selection-bar.tsx`
- `packages/react/src/ui/styles.ts`
- `packages/react/src/chrome-actions.ts`
- `packages/react/src/shortcut-sheet.tsx`
- `packages/react/src/panels.tsx`
- `packages/react/src/color-picker.tsx`
- `packages/react/src/colour-picker-styles.ts`
- `packages/react/src/empty-board.tsx`
- `packages/react/src/phone-styles.ts`
- `packages/react/src/phone-toolbar.tsx`
- `packages/react/src/search.test.tsx`
- `packages/react/src/object-list.test.tsx`
- `packages/react/src/selection-bar.test.tsx`
- `packages/react/src/polish-controls.test.tsx`
- `packages/react/src/chrome.test.tsx`
- `packages/react/src/inspector.test.tsx`
- `packages/react/src/quality-phone.test.tsx`
- `apps/demo/src/start-page.tsx`
- `apps/demo/src/export-dialog.tsx`
- `apps/demo/src/index.tsx`
- `apps/demo/e2e/a11y.test.ts`
- `apps/demo/e2e/start.test.ts`
- `apps/demo/e2e/chrome-polish-task139.test.ts`
- `docs/tasks/reports/TASK-139-antigravity.md`

## Exports

- `packages/react/src/floating-placement.ts`: `placeClearChip` and `useClearChipPlacement` position `.blanco-search-result` (P5) and `.blanco-sections-focused` (P18) across bounded candidates using `index.query` and a view-settle timer.
- `packages/react/src/board-shortcuts.ts` / `shortcut-sheet.tsx`: `BOARD_KEYMAP`, `matchBoardKey`, and `boardShortcutRows` drive both keyboard dispatch and the shortcut sheet rows (P24).

## Commands

- `VITEST_MAX_WORKERS=3 npm run check` (run on Mac after final edit):
  - `prettier --check .`: `All matched files use Prettier code style!`
  - `eslint . --max-warnings 0`: passed (0 errors, 0 warnings)
  - `npm run typecheck`: all workspaces passed
  - `vitest run`: `Test Files  162 passed (162)`, `Tests  1567 passed (1567)`
- Mutation checks (each run via `npx vitest run` and reverted):
  - `Enter` edits again (`board-chrome.tsx`): `search.test.tsx` failed (`expected '...1 of 2...' to contain '2 of 2'`).
  - Drop `"Zoom to 100%"` from `BOARD_KEYMAP` (`shortcut-sheet.tsx`): `chrome.test.tsx` failed (`Unable to find an element with the text: Zoom to 100%`).
  - Remove disabled `color` from `.blanco-ui-button:is(:disabled, [aria-disabled="true"], [data-disabled])` (`ui/styles.ts`): `polish-controls.test.tsx` failed.

## Guesses

- `[draft]` `Fit` shortcut assigned to `Shift+1` and `Zoom to 100%` assigned to `0`, alongside `Frame` (`F`).
- Inspector field labels use `charAt(0).toUpperCase()` on raw field keys to keep sentence case without changing `aria-label` contracts.

## Contract problems

None.

## Verified E2E Role/Name Selectors

- `"Blank board"` (`button`): `apps/demo/src/start-page.tsx:255-263`
- `"Save state"` (`status`): `apps/demo/e2e/demo-example.config.ts:9` (`packages/react/src/board-chrome.tsx`)
- `"Search"` (`button`), `"Search board"` (`combobox`), `"Search result"` (`region`): `packages/react/src/board-search.tsx:119-135,218-221,314-322` (note: activating `Export` invokes `beforePanel("primary", dismissPrimaryPanel)` in `packages/react/src/board-chrome.tsx`, which clears the search result bar by design)
- `/^Redo/` (`button`, `aria-disabled="true"`): `packages/react/src/chrome-actions.ts:44`, `packages/react/src/board-chrome.tsx:1318-1325`, `packages/react/src/ui/button.tsx:76-78`
- `"Fit"`, `"Zoom to 100%"`, `"Frame"`, `"Close"` (`dialog`): `packages/react/src/board-shortcuts.ts:106-126`, `packages/react/src/shortcut-sheet.tsx:16-100`
- `"Unlock"` (`button`): `packages/react/src/selection-bar.tsx:432-447`
- Phone `"More"` (`button`), `"More tools"` (`dialog`), `"Snap to grid"` (`switch`), `/Undo/` (`button`): `packages/react/src/phone-toolbar.tsx:177-190,206,362-368,1049-1057`, `packages/react/src/board-grid.tsx:99-101`
- Phone `"More selection actions"` (`button`), `"Selection actions"` (`dialog`), `"Delete"` (`button`): `packages/react/src/phone-toolbar.tsx:207,615-624,1090-1100`
- `"Your boards"` (`heading`): `apps/demo/src/start-page.tsx:294`

## Not verified

- Follow-up (minor): `packages/react/src/color-picker.tsx` hides recent custom hexes matching palette samples, while swatch active state still compares the stored value.
- The three Playwright browser suites (`e2e`, `e2e:offline`, `e2e:shared`), `apps/demo/e2e/chrome-polish-task139.test.ts`, and desktop/phone before-and-after screenshots could not be run from this Mac runner: `ssh friday` failed with `No user exists for uid 501` (`hc` unavailable), and local Chromium failed to launch with `FATAL:base/apple/mach_port_rendezvous_mac.cc:159 Check failed: kr == KERN_SUCCESS. bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer: unknown error code (141)`.
