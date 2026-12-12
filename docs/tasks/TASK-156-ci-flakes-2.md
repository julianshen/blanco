# TASK-156: Harden two more browser tests that failed only on CI

Two existing browser tests failed in the CI run of PR #28 (TASK-155), [run 48979577780](https://github.com/julianshen/blanco/actions/runs/48979577780). On friday neither fails: they passed every repeat on PR #28's branch (`8ca972f`) and on `main` (`56fc176`), with the accessibility scan at 60/60 and the focus test at 40/40. The owner chose to harden them before merging #28, as with TASK-154.

- **Base:** `main` at `56fc176`. **Branch:** `task/156`. **Report:** `docs/tasks/reports/TASK-156-codex.md`.
- **Agent:** Codex.

## The failures

1. **`apps/demo/e2e/a11y.test.ts:28`, "TASK-38 Q-01..Q-06: axe WCAG 2.1 AA…"**
   - axe reported `color-contrast` (serious) in state `export-dialog` on `div:nth-child(8) > .blanco-ui-button[data-variant="primary"]`, the Export dialog's primary button.
   - A likely cause is that the scan ran while the dialog or the button was still mid-transition (opacity or colour), or while the button was briefly disabled during the preview.
   - TASK-155 (#28) changes the Export dialog's problem reporting (`apps/demo/src/export-dialog.tsx`). Check whether the button's state during a preview build differs on that branch.
2. **`apps/demo/e2e/focus-transient-task143.test.ts:18`, "K1: toolbar clicks and menu inserts return focus to canvas…"**
   - At `:94`, after clicking Text, then Select, then pressing Delete, the node count stayed above 2 for 5 s.
   - A likely cause is that Delete was pressed before the selection or canvas focus had settled on the slow runner.
   - TASK-155 changes the selection menu reset to a layout effect (`selection-bar.tsx`), so check that too.

## What to do

- **Find the cause first.** Work out each real cause from the code, then make each test wait on the condition it depends on, not on time:
  - **Scan:** wait until the dialog's open transition and any preview build have finished, and the primary button is in its resting state, before scanning. Do not exclude the button or the rule.
  - **Focus test:** wait until the expected object is selected and the canvas has focus before pressing Delete.
- **Fix the product if it is at fault.** If the cause is a product bug, fix it and add a unit test. Examples: the primary button really has low contrast in some reachable state, such as disabled or busy (Q-01 requires 4.5:1 for text), or Delete is ignored in some reachable state.
- **Keep every assertion.** Add waits; do not remove checks.
- **Reproduce under load.** Run each test on friday with `--repeat-each=30 --retries=0`, both normally and under CPU contention (`taskset -c 0`, or CPU throttling via CDP). Run it against this branch and against PR #28's code (`git fetch origin task/155`) to check that #28's export and selection changes are not the cause. Show a failure before the fix if you can reproduce one, and 30/30 after.
- **Full gates.** Run `npm run check` and all three browser suites on friday with no retries (worktree `~/prj/t156a`, and delete only that). Put the tested SHA at the top of each log.

## Rules

Only these two tests and any product cause behind them. The hard rules in `CLAUDE.md` apply. Colours come only from `@blanco/theme`. Commit on `task/156` only, and never push.

Reply `DONE task/156 <sha>` or `PARTIAL task/156 <sha>`.
