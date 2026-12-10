# TASK-146 — Review 6 blockers

Base `584eefe`. R2, R1, R3 and R4 are implemented in order on `task/146`.

| Item                 | Cause, change and verification                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R2, E-06 (`be7ad55`) | Both pointer placement paths created objects in the active group or at the root. Enter also treated the frame as an obstacle during its free-space search. The creation command now uses the drag gesture's `adoptionTarget`, converts the pose to parent space, and searches among the chosen parent's children for Enter. One submission adds the object with its parent. A newly placed section does not adopt a containing section. Keep placing calls the same creation command on each placement. Desktop click, drag-to-size and Enter produced three null parents before the fix. On the branch, all three objects move with the frame and appear in the section's exported preview. One Undo removes one placement. The phone tap changed from a null parent to the tapped frame. |
| R2 paste             | Both clipboard paths had the gap. Fragment paste used the current group, and plain-text paste searched for a free spot outside the frame. Unit tests paste a sticky and a native fragment at different points in a translated frame, then check parent, local position and submission count.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| R1 (`a195e3d`)       | When the object was taller than the workspace above the phone sheet, `revealWorkspace` fell through to `fitCamera`. Placing and editing a rectangle each dropped zoom from 1 to 0.01. The phone sheet now pans while retaining zoom and exposes the top edge of an oversized object. Both browser cases check the projected rectangle against the header and sheet, and verify zoom again after Done.                                                                                                                                                                                                                                                                                                                                                                                      |
| R3, G-21 (`b08b47f`) | The accessible confirmation target is a sibling of the stage. Select all brought that target back because the multi-selection included the connector, and Delete was stage-scoped. The confirmation now belongs to the single selected connector and delegates keyboard handling to its board's stage. Both Delete and Backspace pass the review sequence, including initial connector focus and restoration of all three IDs with one Undo.                                                                                                                                                                                                                                                                                                                                               |

## R4 opening focus and R2 repeat placement

Commit `b9d0a78` adds opt-in `Board.Canvas autoFocus`. Only the demo's primary view opts in. It claims focus when the document body still holds it. A focused rename field or another mounted canvas keeps focus. The first forward Tab after opening goes to the board's first visible tabbable control. Clicking the stage or using a shortcut ends that special first-Tab handling.

On the base, pressing N immediately after Blank board, a saved home-page link, Import file or a direct board URL left Sticky unarmed. On the branch, each route focuses the stage and arms Sticky. With Keep placing enabled, three clicks inside, outside and back inside a frame produced the expected parent IDs. The base produced three root objects.

## Checks and evidence

All eleven browser cases in `apps/demo/e2e/review6-task146.test.ts` failed against `584eefe` (six at the checkpoint and five on continuation). The complete file and the six existing stage tests then passed together. The SDK unit test also verified default opt-out and that an opted-in canvas preserves focus in a host field or sibling board. Raw logs and screenshots are in `/tmp/blanco-task146-evidence/`.

| Before / after directories             | Screenshots                                                                       |
| -------------------------------------- | --------------------------------------------------------------------------------- |
| `t146-r2-red` / `t146-r2-green`        | `r2-placement.png` (1440 × 900), `r2-phone.png` (390 × 844)                       |
| `t146-r1-red` / `t146-r1-green`        | `r1-place.png` and `r1-edit.png` (390 × 844)                                      |
| `t146-r3-red` / `t146-r3-id`           | `r3-delete.png` (1440 × 900), in separate Delete and Backspace result directories |
| `t146-final-base` / `t146-route-green` | `r4-first-shortcut.png` (1440 × 900)                                              |

## Mutation checks

Each mutation ran in the designated friday checkout and was reverted before the next. The final gate used a checksum-verified copy of the committed sources.

| Change removed or reverted                         | Failing assertion                                                      |
| -------------------------------------------------- | ---------------------------------------------------------------------- |
| Choose the root instead of the containing frame    | Keep placing loses both inside memberships.                            |
| Skip conversion to parent-local coordinates        | The translated-frame command test sees the original world coordinates. |
| Disable section choice for native fragment paste   | The fragment root misses its destination frame.                        |
| Disable section choice for plain-text paste        | The pasted sticky misses its frame.                                    |
| Omit placement adoption on the phone               | The tapped sticky has a null parent.                                   |
| Omit placement adoption for Enter                  | The keyboard-placed text has a null parent.                            |
| Let oversized phone reveals fit the selected shape | Both phone sheet cases report 0.01 zoom instead of 1.                  |
| Revert the R3 focus and key handling               | Both Delete and Backspace leave objects after Select all.              |
| Disable primary canvas opening focus               | All four opening-route tests leave Sticky unarmed.                     |
| Disable initial Tab handoff                        | The existing stage keyboard test fails to focus Your boards.           |
| Remove the unclaimed-focus guard                   | The SDK test loses focus from the host rename field.                   |

## Full gate

`VITEST_MAX_WORKERS=3 npm run check` passed formatting, lint, typechecking and 1,637 tests in 171 files.

The first full default suite exposed a fixture dependency in the TASK-128 export test. Its frame overlapped the later shapes. With R2 adoption, those shapes had parent-local coordinates, while the test sampled them as world coordinates. Commit `dea4bca` places the frame clear of the shapes and preserves the SVG, PNG, canvas and transparency assertions. The focused export file passed all three cases.

On friday, `npm run e2e:shared -w apps/demo` passed 33 tests (8.1 min) and `npm run e2e:offline -w apps/demo` passed four (16.2 s). Both used zero retries.

A four-worker default run after the fixture fix hit two test deadlines. The axe scan exceeded 30 s, and the inspector text case saw “Hell” while waiting 200 ms for “Hello ”. I stopped that run and returned to the repository's configured single worker. The four-worker log is `default-four-workers.log`.

The full default gate on friday, `npm run e2e -w apps/demo` with the configured single worker and zero retries, passed all 464 tests in 18.6 min. This includes the axe scan, inspector text deadline and corrected export comparison. The final suite logs are `default.log`, `shared.log` and `offline.log`. The assigned friday worktree was removed after the logs were collected.
