# TASK-178: Leave a group on an outside click, and round 6 follow-ups (R6-C)

Follow-ups from #60 (TASK-176, desktop group) and #61 (TASK-177, phone Undo and Redo). Part A is the one users notice. The rest tightens tests and docs.

- **Base:** `main` at `9a847a4`. **Branch:** `task/178`. **Report:** `docs/tasks/reports/TASK-178-<agent>.md`.

## Part A: leaving an entered group

Today, after double-clicking into a group (`view.groupPath`), clicking empty canvas keeps the group entered, so later clicks and new objects still resolve inside it until Escape. Leaving a group nested in a section takes two Escapes.

1. A click or tap on empty canvas, or on an object outside the entered group, leaves the group: `groupPath` returns to the path that contains the clicked point (empty canvas: the root). The click then behaves as it would with no group entered, so it selects the outside object, or clears the selection.
2. One Escape leaves one group level. Section levels that `enterPath` crossed don't need their own Escape. Decide whether a section counts as a level, write the rule in the report, and test it.
3. `enterPath` only crosses `core.section` today. Say whether frames (`core.frame`) should also be crossed. If they should, change it and test it.
4. Undo and redo of group and ungroup still restore the selection (the `groupSelections` map in `create-editor.ts`). Hard rules 3 and 6 apply: the state lives in the view, not in module state, and nothing new enters history.
5. Phone (`selectGroups: false`) is unchanged.

## Part B: tests and docs from #60

1. Add unit tests for `groupTarget` and `enterPath` in `packages/editor/src/group-target.test.ts`: nested groups, a group inside a section, a locked group, and a stale `entered` path pointing at a deleted node.
2. The Ctrl/Cmd+G typing-guard test in `apps/demo/e2e/desktop-group-task176.test.ts` can't fail as written. Rewrite it so that removing the `isTextInput` early return in `board-chrome.tsx` fails it, and show that mutation in the report.
3. Move the probe-only checks from the TASK-176 report into that committed test.

## Part C: tests and docs from #61

1. **320 px dock overflow.** On a signed-in shared board at 320 px, the six-button phone dock (Select, Sticky, Comment, More, Undo, Redo) runs 4 px past the dock's inner edge. Make all six fit at 320 with 44 × 44 targets. For example, use icon-only Undo and Redo below 360 px, keeping the accessible names. Explain the choice.
2. **Dock layout test.** N19 in `apps/demo/e2e/phone-layout-guide.test.ts` should loop over every width in `verifyAt` (320, 360, 390, 768), cover both the local dock and the shared dock with Comment, and compare each button to the dock's inner edge (padding included). Read 44 and the widths from `@blanco/theme` and the existing constants, not literals. It must fail on `main` at 320.
3. **Viewer test.** For read-only shared access at 390 × 844, Undo and Redo follow what the More sheet does. Add a browser test for that.
4. **`run()` stale guard.** In `phone-toolbar.tsx`, the stale-result guard covers only history results. Make it cover every result the dock and sheet report, or explain in the report why it shouldn't.
5. **Docs.** `docs/design/screens.md` (the `board.toolbar` Phone bullet and the "< 600 CSS px" row) and `docs/design/design-system.md` still describe a four-item phone dock. Update them to the shipped dock. Update the stale status header in `docs/tasks/reports/TASK-177-opencode.md`.

## Part D: flaky test

`apps/demo/e2e/phone-polish-editor.test.ts` lines 71 and 86 (the sheet scrolling checks, R-29 §5) fail about 3 runs in 12 on `main`. Find the cause, and fix the test or the code. Don't add waits or retries. Show 12 consecutive passes, run with `--repeat-each=12` and no retries, before and after.

## Tests and evidence

- Part A needs browser tests at 1440 × 900 that drive real pointer input: enter a group, click empty canvas, then click a sibling outside the group and check that it is selected; enter a group in a section and leave it with one Escape. Each must fail on `9a847a4`.
- Screenshots: Part A before and after at 1440 × 900; the phone dock at 320, 360 and 390, local and shared, before and after.
- Update `.claude/feature-map.yaml` if a feature's expectation changes.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts. Inline lint and type overrides are switched off. The hard rules in `CLAUDE.md` apply.
- Read colours and sizes from `@blanco/theme`.
- **Work on the Mac in your own worktree:**
  - create it with `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t178 -b task/178 origin/main`, then `npm ci` inside it;
  - never edit or switch branches in `~/prj/blanco`;
  - delete only your own worktree.
- **Gate:**
  - Run `npm run check`.
  - If your shell cannot launch Chromium, write the browser tests, say so in the report, and reply `DONE`. The coordinator will have the browser suites run separately.
  - If you can launch it, run all three browser suites with no retries, only when port 4173 is free.
  - Put the tested SHA at the top of each log.
- Commit on `task/178` only, and never push.

Reply `DONE task/178 <sha>` or `PARTIAL task/178 <sha>`.
