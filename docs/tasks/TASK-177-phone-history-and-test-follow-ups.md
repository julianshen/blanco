# TASK-177: Phone Undo and Redo always visible, and test follow-ups from #58 (R6-B)

Part A is review 7 ballot item B11, scored 8 by all four reviewers. On the phone, Undo and Redo are only in the More sheet (`packages/react/src/phone-toolbar.tsx`, the "History" group). Part B tightens the tests added in #58.

- **Base:** `main` at `5deec4e`. **Branch:** `task/177`. **Report:** `docs/tasks/reports/TASK-177-<agent>.md`.

## Part A: phone Undo and Redo

1. **Placement.**
   - Put Undo and Redo where they stay visible on a board at phone width: in the phone header or the bottom bar.
   - Look at both, and at the Figma phone screens (`docs/design/screens.md`, "Figma" section) if they help. Choose the place with room for two 44 × 44 targets without crowding the existing controls. Explain the choice in the report.
   - They must not cover the board name, the selection bar, sheets or the safe areas.
2. **Behaviour.**
   - Each button uses the same commands and availability as the More sheet: `core.history.undo` and `core.history.redo`.
   - A button is disabled, with its reason, when there is nothing to undo or redo.
   - Use the icons `Undo2` and `Redo2`, with accessible names "Undo" and "Redo".
   - Targets are at least `target.min` × `target.min`. Hard rule 12 applies.
3. **More sheet.** Remove the duplicate History group from the More sheet, or keep it; say which and why. The palette is unchanged.
4. **Desktop unchanged.** At 1440 × 900 nothing changes.
5. **Status-only views.** On views where history does not apply, such as read-only shared access, the buttons should follow what the More sheet does today.

## Part B: test follow-ups from #58

1. Add a browser test: closing the Link… dialog with Enter, and with Escape, leaves `[data-blanco-stage]` focused when nothing else took focus. Mutation-check it by making `onCloseAutoFocus` never focus the stage.
2. In `apps/demo/e2e/shared-form-task175.test.ts`:
   - show the phone minimum-height check and the "Your boards" target check failing on a mutation;
   - make the hover test also check that an enabled "Create shared board" changes colour on hover, so that deleting the hover rule fails it;
   - assert the select's focus-ring style (outline width and colour from `@blanco/theme`), not only that it is focused.
3. In X-09 (`apps/demo/e2e/shapes-links-task152.test.ts`), resume the clock after the dialog cleanup runs, so later assertions run on real time.

## Tests and evidence

- Part A needs browser tests at 390 × 844 that drive real input:
  - make a change and undo it with the header or bar button;
  - redo it;
  - check the disabled state on a fresh board;
  - check that both targets are at least `target.min`, with sizes read from `@blanco/theme`;
  - check that the board name and the selection bar are not covered (bounding boxes).
- Each test must fail on the base commit. Mutation-check the disabled state.
- Screenshots at 390 × 844 and 1440 × 900, before and after: an empty board, a board with a selection, and the More sheet open.
- Update `.claude/feature-map.yaml`.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts. Inline lint and type overrides are switched off. The hard rules in `CLAUDE.md` apply.
- Read colours and sizes from `@blanco/theme`.
- **Work on the Mac in your own worktree:**
  - create it with `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t177 -b task/177 origin/main`, then `npm ci` inside it;
  - never edit or switch branches in `~/prj/blanco`;
  - delete only your own worktree.
- **Gate:**
  - Run `npm run check`.
  - If your shell cannot launch Chromium, write the browser tests, say so in the report, and reply `DONE`. The coordinator will have the browser suites run separately.
  - If you can launch it, run all three browser suites with no retries, only when port 4173 is free.
  - Put the tested SHA at the top of each log.
- Commit on `task/177` only, and never push.

Reply `DONE task/177 <sha>` or `PARTIAL task/177 <sha>`.
