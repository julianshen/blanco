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

## Fix round (Codex)

The original handoff above describes the reviewed header implementation at `121e384`. The fix round moved Undo and Redo to the end of the phone dock. Select, Sticky, the optional Comment action, and More retain their order. Undo and Redo each have a visible label, the matching accessible name, and a disabled reason when unavailable. The phone header uses the same implementation and styles as `91046c4`.

The dock and the More sheet’s History group use the same command handler. Both report immediate problems and the eventual skipped, partial or rejected outcome. The regular dock and More subscribe to history availability while mounted. The desktop header and the replacement Pen dock need no history subscription.

The phone journey uses touch input at both verification widths, checks the restored object IDs, and measures the dock targets directly while More owns the accessibility tree. The Link tests check the saved URL after Enter and the original URL after Escape. The X-09 editor journey resumes the browser clock before editing. The shared-form tests compare computed colours with theme colours in RGB, move the pointer away before sampling, and check focus width against the theme token used by the gallery.

At 360 px a signed-in board has six dock entries. Equal-width columns gave Comment a 51 px cell with 57 px of content. The shared dock now reserves the intrinsic width of each label before distributing the remaining space. The N19 browser test checks all six target widths, every label's scroll width, and the last button's right edge against the 360 px viewport. Its existing checks still cover the local board and the viewer role.

### Evidence

Logs and screenshots are in `/tmp/blanco-task177-fix-evidence/`. The first line of each test log identifies the product revision. The base uses `91046c4` with the fix-round tests copied over. Both phone history journeys failed on base because the dock had no Undo button. The other six browser cases passed on base: they verify existing Link and form behaviour. The mutations below establish which regressions those assertions catch.

| Mutation                                                   | Observed failure                                                                                   |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Enable Undo or Redo regardless of availability, separately | The touch journey found the corresponding button enabled on an empty board.                        |
| Bypass the shared handler in the dock                      | The dock feedback test missed the skipped-field message. The More sheet control case still passed. |
| Remove Link's stage-focus restoration                      | Both the Enter and Escape cases found the stage inactive.                                          |
| Reduce shared-form control or link height                  | The phone test measured 32 px or 24 px respectively against a 44 px minimum.                       |
| Remove the enabled primary hover colour                    | The enabled button retained its original RGB value.                                                |

The gate ran on `16c84a59b1c8269c099647e34a16b6846d412672`. `npm run check` passed, including 1,798 tests across 199 files. The default, shared and offline browser suites passed 646, 37 and 11 tests respectively, with zero retries. All eight focused cases passed. The SHA-stamped logs are `check-final.log`, `default-final.log`, `shared.log`, `offline.log`, and `focused-final.log`.

Paired screenshots and geometry measurements are under `captures/before/` and `captures/after/` for the empty board, selected sticky and open More sheet. At 390 × 844 the blank title used 109 px on both revisions. The 533 px long title had 208 px available on both. Each dock button measured 68 × 52 px. The selection bar and More sheet each ended 8 px above the dock in their respective captures. The three 1440 × 900 screenshot pairs were byte-identical.
