# TASK-38 re-verification of RV38-03 and RV38-06

## Verdict

**Pass with fixes (targeted defects pass).** RV38-03 and RV38-06 are fixed. The only outstanding
fix is the pre-existing hard-rule-3 `WeakMap` below; it is outside those two defects but prevents a
clean pass.

- RV38-03: the permanent Kanban placement case now chooses the column with native keyboard
  type-ahead (`i` on the focused `<select>`) and the position with `Tab` + `Enter`. It asserts
  `TR-46.parentId === "progress"` and that TR-46 is last among the `progress` cards by
  `compareOrder`. A mutant that submits First when Last is activated is now killed by that order
  assertion (the previous re-verification recorded it as surviving), as is a mutant that submits
  the wrong column. An independent probe repeated the whole sequence pointer-free and counted zero
  `pointerdown`, `mousedown` or `touchstart` events.
- RV38-06: the unit regression now focuses the checklist checkbox before the move settles and
  asserts it remains focused. Removing the `expectedActive` guard makes that test fail with the
  moved card button focused instead, which reproduces the old focus steal. Recording
  `expectedActive` as `null` instead of the trigger also fails the shipped E2E focus assertion.

One outstanding hard-rule-3 violation remains outside these two fixes: `focus-targets.ts` uses a
module-level mutable `WeakMap`. It is editor-keyed and preserves D-05 isolation, but the rule
forbids module-level mutable state.

## Done-check output

The shared tree was copied to `/tmp/blanco-task38-reverify3.u5mrvl`; mutations ran in
`/tmp/blanco-task38-remutants3.fR686X`. No repository file was edited; this report is the only
repository write. Relevant file hashes in the shared checkout matched the copy at 17:06 CST. The
independent probes exist only in the temporary copy.

| Command                                                                                                                                | Observed output                           |
| -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `npx vitest run packages/react/src plugins/kanban/src`                                                                                 | 10 files passed, 75 tests passed          |
| `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban -w @blanco/demo`                                                          | all three workspaces exited 0             |
| `npx eslint packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts --max-warnings 0`                                         | exit 0, no warnings                       |
| `npx prettier --check packages/react/src plugins/kanban/src apps/demo/e2e/a11y.test.ts apps/demo/src/start.css apps/demo/package.json` | all matched files use Prettier code style |
| `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts e2e/kanban.test.ts e2e/phone.test.ts e2e/start.test.ts`                               | 17 passed (16.5s)                         |
| `npx vitest run plugins/kanban/src/kanban-ui.test.tsx -t "RV38-06"`                                                                    | 1 passed, 6 skipped                       |
| `npm run e2e -w @blanco/demo -- e2e/a11y.test.ts --grep "RV38-02"`                                                                     | 1 passed (1.6s)                           |
| Independent `task38-reverify-probe.test.ts`: pointer-free keyboard column and position, exact parent and order                         | 1 passed (1.5s)                           |
| Independent `task38-reverify-edge.test.ts`: same-column reorder by keyboard keeps focus off BODY; exact first order                    | 1 passed (1.3s)                           |

## Invariant coverage

| Invariant                                                 | Test or evidence                                                                                                                                                                                                           | Can it fail?                                                                                                                                       |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| RV38-03 chooses the column with keys only                 | `a11y.test.ts` lines 218-224 focus the real native `<select>` and press `i`; it asserts the value is `progress`. There is no `selectOption` in this path. The independent probe repeats it after a pointer-free page load. | Yes. A no-op `onChange` mutant fails at `toHaveValue("progress")`; a wrong-column mutant fails at the moved-card focus.                            |
| RV38-03 chooses the position with keys only               | `a11y.test.ts` lines 224-225 use `tabTo(..., "Last")` and `Enter`. The independent Last probe and the separate same-column First edge probe do the same.                                                                   | Yes. A mutant that submits First when Last is activated fails the last-order assertion in both the shipped test and the independent probe.         |
| RV38-03 asserts the exact parent                          | `a11y.test.ts` line 241 asserts `placement.parentId === "progress"`. The independent probe does the same.                                                                                                                  | Yes. A mutant that always submits `review` fails the moved-card focus and would fail the parent assertion.                                         |
| RV38-03 asserts the exact order                           | `a11y.test.ts` lines 242-243 sort the `progress` peers with `compareOrder` and assert TR-46 is last. The independent Last probe and the separate same-column First edge probe do the same.                                 | Yes. The Last→First mutant fails with TR-43 last instead of TR-46.                                                                                 |
| RV38-03 runs without a pointer                            | The independent probe installs capture listeners for `pointerdown`, `mousedown` and `touchstart`, opens the board with `Tab` + `Enter`, and asserts the count is 0 after the move.                                         | Yes. A pointer-driven setup in that probe would increment the counter.                                                                             |
| RV38-06 does not steal focus after the user moves it away | `kanban-ui.test.tsx` `RV38-06` focuses the checklist checkbox before `moveCard` settles and asserts it is still `document.activeElement`.                                                                                  | Yes. Removing the `expectedActive` guard fails the test with the moved card button focused, the original failure.                                  |
| RV38-06 restores focus when the trigger still owns it     | `a11y.test.ts` `RV38-02` asserts the moved card is focused; `kanban-ui.test.tsx` `RV38-04, RV38-05` asserts the moved card in the initiating editor and the phone-sheet trigger.                                           | Yes. Recording `expectedActive` as `null` fails the E2E moved-card focus assertion.                                                                |
| The rest of the TASK-38 suite still passes                | The full 17-test demo run covers axe, exact labels, 44 × 44 targets and the blank-board keyboard walk.                                                                                                                     | The earlier reports established failing mutants for the label markup, CSS target size, focus ring and Undo. They were not re-mutated in this pass. |

## Mutants

Each mutation was applied independently in the temporary mutation copy.

| Change                                                                                      | Outcome                                                                                                                                               |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Submit First when the keyboard activates Last (`move(at === "last" ? "first" : at)`)        | **Killed.** Shipped `RV38-02` fails at line 243: expected TR-46 last, received TR-43. The independent probe fails at the same order assertion.        |
| Ignore the chosen column and submit `review`                                                | **Killed.** Shipped `RV38-02` cannot find the focused TR-46 button in `In Progress`.                                                                  |
| Make the column `<select>` `onChange` a no-op                                               | **Killed.** Shipped `RV38-02` fails at line 223: the value stays `""` instead of `progress`.                                                          |
| Remove the `expectedActive` check from `restoreIfUnchanged`                                 | **Killed.** `RV38-06` unit test fails: the moved card button is active instead of the checklist checkbox.                                             |
| Record `expectedActive: null` instead of the trigger                                        | **Killed.** Shipped `RV38-02` fails at line 228: the moved card is not focused.                                                                       |
| Drop the `card.parentId === pending.targetColumnId` check                                   | **Survived.** Shipped `RV38-02` still passes; the focus lands correctly in this path.                                                                 |
| Remove the `surface === "sheet"` early return in the effect                                 | **Survived.** `RV38-04` still passes because `move()` does not set the pending entry for the sheet surface; the effect guard is redundant.            |
| Old-shape RV38-03 probe against Last→First (test-shape check, not an implementation mutant) | **Passed.** The old shape passes the wrong-position implementation, reproducing the previous blind spot; the updated `RV38-02` fails the same mutant. |

The RV38-03 gap was reproduced directly. In the mutation copy with Last→First, a probe in the old
shape (`selectOption("progress")`, click Last, assert only that the moved card is focused) passed.
The current shipped `RV38-02` fails the same mutant at the exact order assertion, and the
independent pointer-free probe fails it too. The old shape is therefore a real reproduction of the
previous blind spot, not just an inference from the earlier report.

The two surviving guards are redundant or unexercised, not observed behavior regressions.
The same-column reorder probe checks a case the shipped placement test does not cover: the card
moves to first in the same column, focus remains on the `Move to` trigger (not `BODY`), and the
order assertion passes. That is one of the two acceptable outcomes in the earlier suggested fix.

## Defects

No remaining defects for RV38-03 or RV38-06.

RV38-03 is fixed by the updated permanent test and the independent pointer-free probe. The
original gap was that the test used `selectOption` and checked only focus; the updated test uses
keyboard type-ahead and Tab+Enter, and asserts the exact parent and last position. The previously
surviving Last→First mutant is now killed. Reproducing the old shape in the mutation copy confirmed
that it passes the wrong-position implementation while the updated test fails it.

RV38-06 is fixed by the `expectedActive` guard and the post-move `useLayoutEffect`. The original
failure path is reproduced by the mutant that removes the guard: when the checkbox owns focus
before the move settles, the old behavior focuses the moved card; the current code leaves the
checkbox focused. The unit regression catches this deterministically. A real-browser reproduction
of the deferred race was not performed because the fix moved restoration into the commit phase;
the normal browser focus path is covered by the E2E test.

## Rule violations

- **Hard rule 3, medium-low:** `plugins/kanban/src/focus-targets.ts` keeps
  `const cardButtonsByEditor = new WeakMap<Editor, Map<Id, HTMLButtonElement>>()` at module level.
  The map is keyed by editor, so the two-editor test passes, but the rule says no module-level
  mutable state in client packages. Suggested fix: create the registry per mounted view (for
  example a context or a ref owned by `KanbanBoardSurface`) and pass the focus function to the
  inspector instead of importing a module singleton.

No shared declarations, schemas or rules-package dependencies changed. The axe dependency is the
one authorized by the TASK-38 brief. No array index is used as an identity.

## Not checked

- Screen readers, speech control, physical touch, hardware IME and system large fonts.
- Browsers other than Chromium 159 (Playwright 1.65.1) at 390 × 844 to 1440 × 900.
- The deferred RV38-06 race under real browser timing. The unit test simulates the focus change in
  jsdom; the E2E suite covers the normal path but does not force the pre-fix timing window.
- Same-column reorder focus behavior beyond the probe above: focus stays on the trigger and the
  pending entry is not cleared, so a later remote move that changes the parent to the stored target
  could still run the guarded restoration if the trigger still owns focus. No failure was
  reproduced; this is a residual low-risk behavior, not a confirmed defect.
- Empty destination columns, duplicate `order` keys, and quoted card IDs through the keyboard
  path. The quoted-ID path is covered by the shipped unit test with pointer activation.
- The other TASK-38 invariants (axe, label prefixes, target sizes, blank-board Undo walk) passed
  this run but were not independently re-mutated in this pass; the earlier reports hold the mutant
  evidence for them.
- The shared checkout was a snapshot taken while Codex was editing `packages/shared-client`; the
  files under review matched the copy by SHA-256 at 17:06 CST.
