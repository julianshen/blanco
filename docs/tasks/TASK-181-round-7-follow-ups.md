# TASK-181: Phone button text, update notices and round 7 follow-ups (R7-B)

The owner settled the three open decisions on 2026-12-23. Parts A to C carry them out. Parts D and E fix follow-ups from #64.

- **Base:** `origin/main` after TASK-180 merges. **Branch:** `task/181`. **Report:** `docs/tasks/reports/TASK-181-<agent>.md`.

## Part A: 16 px button text in phone sheets and forms

**Decision:** 16 px in sheets and forms. The dock and the selection bar keep their current sizes.

1. On the phone layout, text buttons inside sheets, dialogs and forms use 16 px text. This covers form actions such as Cancel, Export, Create and Done.
2. These keep their size: the dock, the selection bar, the tool, connector and placement bars, icon tiles with a small label under the icon, and captions. List in the report which button groups changed and which did not.
3. Add a phone button type token to `docs/design/tokens.json`, run `node tools/design/generate-theme.mjs`, and read it from `@blanco/theme`. Document it in `docs/design/design-system.md`.
4. No clipped text, wrapped label or horizontal scroll at 320, 360 or 390 px. Targets stay at least `target.min`. Desktop is unchanged.

## Part B: Update in the command palette

**Decision:** offline entries appear in the palette only when they can be used.

1. When a new version is waiting, the board's command palette lists one entry that applies it, using the same `applyUpdate` as Board actions. Find it by typing "update".
2. "Ready offline" and "Preparing offline use…" are statuses, not commands, so they never appear in the palette.
3. It works on local, shared and split boards, and the palette shows it once on a split board. `packages/react` must not learn about service workers: pass the entry in from `apps/demo`.

## Part C: other tabs after an update

**Decision:** never reload another tab automatically.

Today, when one tab applies an update, the other tabs keep running the old code but show "Ready offline" (the `controllerchange` handler in `apps/demo/src/offline-status.tsx`).

1. A tab whose worker was replaced by an update it did not request shows "Updated in another tab" with a **Reload** action. It appears wherever the Update action appears: the start page, Board actions and the palette.
2. Only that action reloads the tab. The tab that applied the update still reloads itself, as now.
3. The first install also fires `controllerchange`, because `clientsClaim` is on. A tab that had no controller before must not show the notice.
4. The notice stays until the tab reloads. If another update starts waiting meanwhile, one Reload or Update must be enough to reach the newest version. Write the chosen behaviour in the report.
5. Reloading must not lose work. Show that a local edit made just before Reload is still there afterwards. For a shared board, show the same for an edit still waiting to sync. If a pending edit could be lost, stop and reply `PARTIAL`.
6. Add the new strings to the Copy table in `docs/design/design-system.md`, marked `[draft]`, and update `offline-update` in `.claude/feature-map.yaml`.

This has several states (installing, waiting, requested here, replaced elsewhere, redundant). Write the state table in the report and unit-test each transition.

## Part D: disabled phone tools have no name

`PhoneToolButton` in `packages/react/src/phone-toolbar.tsx` sets `aria-label` to a single space when a tool is disabled, so a screen reader announces no name. Undo and Redo in the More sheet are examples.

1. A disabled tool keeps its label as its accessible name, and the reason stays its description. The name must not include the reason.
2. Find out from `git log` or `git blame` why the space was added, and make sure that problem does not come back.
3. Test every tool that can be disabled, not only History. Replace the workaround queries in the viewer test from #64.

## Part E: clicking a connector inside an entered group

After entering a group on desktop, clicking a connector that joins two of its members leaves the group. `exitPath` in `packages/editor/src/group-target.ts` looks up the hit among nodes only, so an edge has no ancestors.

1. If both ends of a connector are inside the entered group, clicking it selects it and keeps the group entered.
2. If either end is outside the group, or is not attached to an object, leave to the deepest entered container that holds both ends.
3. Both callers of `exitPath` behave the same (`commands.ts` and `select-transform.ts`). Phone is unchanged.
4. Unit tests for: both ends inside, one end outside, a free end, a nested group, and an end attached to a deleted node. Add one browser test with a real click at 1440 × 900 that fails on the base.

## Not in this task

- A late rejection replacing newer phone feedback. Reporting every rejection is deliberate.
- Leaving a group by pointer also leaves sections entered explicitly.

## Tests and evidence

- Each behaviour change has a test that fails on the base. Show that run.
- Screenshots before and after: the Export sheet, the Board actions sheet and the shared-board form at 320 and 390 × 844; the new notice on the start page and in Board actions at 1440 × 900 and 390 × 844; the palette with the Update entry.
- Part C needs a two-tab browser test against the production preview, beside the existing ones in `apps/demo/e2e/offline.test.ts`. Those must still pass.
- Say "not verified" for physical phones and screen readers.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off. The hard rules in `CLAUDE.md` apply.
- **Work on the Mac in your own worktree:**
  - create it with `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t181 -b task/181 origin/main`, then `npm ci` inside it;
  - never edit or switch branches in `~/prj/blanco`;
  - delete only your own worktree.
- **Gate:** run `npm run check`, then all three browser suites, one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log. Report every failure you saw, including ones that passed on a rerun.
- **Evidence:** `/tmp/blanco-task181-evidence/`.
- Commit on `task/181` only, and never push.

Reply `DONE task/181 <sha>` or `PARTIAL task/181 <sha>`.
