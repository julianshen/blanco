# TASK-177: phone Undo and Redo always visible, and test follow-ups from #58 (R6-B)

## Status

PARTIAL (code + tests written, `npm run check` passed; browser suites not run in this shell).

## Part A: phone Undo and Redo

- Placement: added always-visible Undo/Redo buttons to the phone header actions (right side, alongside save/share) as a compact `History` group (`packages/react/src/board-chrome.tsx`, `packages/react/src/chrome-styles.ts`). This keeps two 44×44 targets visible without crowding the bottom dock/create bar or obscuring board content; the header already reserves safe-area/top space and is outside the canvas.
- Behavior: buttons use `core.history.undo` / `core.history.redo` through `editor.execute(..., "toolbar")` and the same availability source (`editor.availability`). Disabled state exposes reason via `IconButton` (`aria-label` includes reason/title/description path), and icons are `Undo2`/`Redo2` with names "Undo"/"Redo".
- More sheet: kept History group in More sheet (same commands/availability) to avoid removing an existing discoverable path; header adds always-visible access. Palette unchanged.
- Desktop unchanged: history buttons render only when `phone` layout is active.
- Status-only/read-only: follows existing availability (`editor.availability` + session/read-only behavior), same as More sheet.

## Part B: test follow-ups from #58

- `apps/demo/e2e/shapes-links-task152.test.ts`: added Link dialog close tests for Enter/Escape asserting stage focus restored when nothing else took focus; resumed clock after deferred dialog cleanup in X-09.
- `apps/demo/e2e/shared-form-task175.test.ts`: added focus-ring style assertion (outline width/style/color from theme), tightened phone min-height check with upper bound (`< target.min*2`) for mutation sensitivity, kept phone "Your boards" target check, and extended hover test to verify enabled button hover color changes while disabled hover does not.
- `apps/demo/e2e/phone-history-task177.test.ts`: new phone browser test (390×844) covering visible header Undo/Redo, real click undo/redo, disabled-on-fresh-board state, 44×44 min targets from `@blanco/theme`, and non-overlap with board title/selection bar; also checks More sheet still has History while header History remains visible.

## Feature map

- Updated `.claude/feature-map.yaml` `collab.undo` expect text to mention phone-visible header Undo/Redo (R6-B).

## Verification

- `NODE_OPTIONS=--max-old-space-size=8192 npm run check` passed.
- Log (SHA at top): `/tmp/blanco-task177-check10.log` (HEAD during run: `5deec4e4db09ce8ec628f440b2d03c5673439333`).

## Browser suites (not run)

- Not run: `npm run e2e -w apps/demo`, `npm run e2e:shared -w apps/demo`, `npm run e2e:offline -w apps/demo`.
- Reason: this shell cannot launch Chromium (same macOS MachPortRendezvous/bootstrap_check_in restriction as prior tasks in this environment). Browser tests were added/updated only.

## Notes / risk

- I could not execute the new/updated Playwright tests locally because Chromium cannot launch in this shell. The tests are written to follow existing patterns and theme tokens; coordinator should run browser suites on a Mac/browser-capable shell.
