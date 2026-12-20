# TASK-176: Group and Ungroup on desktop (R6-A, B06)

Review 7 ballot item B06, scored 8 by all four reviewers. Grouping works on the phone, under Arrange in the selection sheet, but desktop has no way to group or ungroup.

- **Base:** `main` at `5deec4e`. **Branch:** `task/176`. **Report:** `docs/tasks/reports/TASK-176-<agent>.md`.
- **Spec:** E-02 in `docs/specs/product.md` ("Group, ungroup … Enter nested groups one level at a time"). Read the editor spec and `docs/specs/acceptance.md` for E-02 before starting.
- **Existing pieces:**
  - commands `core.group.create` and `core.group.dissolve` (`packages/editor/src/object-commands.ts`), with their availability checks;
  - enter and leave group, `Ctrl/Cmd+Shift+↓` and `Ctrl/Cmd+Shift+↑` (`packages/react/src/board-shortcuts.ts`);
  - the phone Group action (`packages/react/src/phone-toolbar.tsx`), which shows how availability and reasons are used.

## What to do

1. **Shortcuts.** `Ctrl/Cmd+G` groups the selection. `Shift+Ctrl/Cmd+G` ungroups a selected group. Add both to the shortcut list, so they appear in the shortcuts sheet. Neither may fire while a text field or the text editor has focus, and the browser default must not run when they do.
2. **Selection actions, the context menu and the command palette.**
   - Show "Group" when two or more objects are selected and the command is available, and "Ungroup" when a group is selected.
   - When the command is unavailable (for example a locked object, or read-only access), hide it or show it disabled with the reason, following how the existing entries do it. Say which you chose and why.
   - Use the labels from the Copy table in `docs/design/design-system.md`. If they are not listed, add them to the table.
3. **Click and double-click.**
   - A click on any member of a group selects the whole group.
   - Double-clicking a group enters it and selects the member under the pointer. This must be the same "enter" as `Ctrl/Cmd+Shift+↓`, one level at a time for nested groups.
   - Check first what happens today. Phone grouping may already produce this, so change only what is missing, and say what already worked.
   - Double-clicking a sticky or text inside a group should still reach text editing one level down. Describe what you implemented.
4. **Undo.** Group and Ungroup are one history entry each, and undo restores the previous selection.
5. **Phone unchanged.** The phone Arrange entries must keep working, and the phone must show no new controls.

## Tests and evidence

- Browser tests that drive real input for each item:
  - group by shortcut, by Selection actions, by the context menu and by the palette;
  - ungroup;
  - click selects the group;
  - double-click enters it, and enters nested groups one level at a time;
  - undo and redo;
  - the shortcut does nothing while typing.
- Each test must fail on the base commit. Mutation-check the shortcut and the double-click entry.
- Screenshots at 1440 × 900 of Selection actions and the context menu with Group, and of a selected group. Take them before and after.
- Add or update the entry in `.claude/feature-map.yaml`.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts. Inline lint and type overrides are switched off. The hard rules in `CLAUDE.md` apply, especially 3 (no shared state between editors), 5 (stable IDs) and 6 (one gesture, one transaction).
- Read colours and sizes from `@blanco/theme`.
- **Work on the Mac in your own worktree:**
  - create it with `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t176 -b task/176 origin/main`, then `npm ci` inside it;
  - never edit or switch branches in `~/prj/blanco`;
  - delete only your own worktree.
- **Full gate:** `npm run check` and all three browser suites, with no retries.
  - Run a browser suite only when port 4173 is free. Another agent's gate may be running, so wait for it.
  - Stop your own servers afterwards.
  - Put the tested SHA at the top of each log.
- Commit on `task/176` only, and never push.

Reply `DONE task/176 <sha>` or `PARTIAL task/176 <sha>`.
