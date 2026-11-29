# TASK-43: no command-availability work on camera-only frames (A-09 pan)

Work in the separate git worktree you are given, on its branch, never in the main checkout. Write
directories: `packages/react/src/` and `packages/editor/src/` (not `contracts.ts`). Never check out,
restore or stash any file outside your worktree.

Read: `docs/tasks/reports/TASK-40-pan-diagnosis-codex.md` (candidate 2, and the React and
availability rows of "Where the frame goes"); `packages/react/src/phone-toolbar.tsx` around the
toolbar subscription; `packages/editor/src/object-commands.ts` around `availability`;
`packages/editor/src/contracts.ts` (`subscribeAvailability`, `setView`); `tools/perf/`.

## Problem

A camera-only `setView` queues an availability notification. The phone toolbar re-renders and
calls sticky-create availability six times per frame (about 24 ms at the phone proxy), although
nothing it depends on changed.

## Change

- Availability notifications fire only when an input that availability can depend on changes:
  role, lease or status, scene, selection, history, registrations, and view geometry only for
  commands that declare they read it. A pure translation does not notify. Keep this decision in one
  place in the editor.
- Toolbars subscribe to what they display. `PhoneTools` (and the desktop toolbar if it does the
  same) reads availability once per notification, not once per render per button.
- Command execution still runs full validation; this change only affects advisory availability.

## Tests (first)

- A camera-only `setView` does not notify availability listeners; each listed input does.
- A command whose availability depends on the view still updates when the view changes.
- The phone toolbar does not re-render on a pan (count renders through a test seam).
- Disabled-state correctness: a viewer still sees every write tool disabled with a reason, and a
  lease loss still disables them (product p10, Q-05).

## Measure

Run `npx playwright test -c tools/perf/playwright.config.ts pan.perf.ts` before and after in your
worktree and report both p95 values. TASK-41 (index reuse, `packages/konva`) is landing separately,
so your phone-proxy number reflects only this change.

## Report

`docs/tasks/reports/TASK-43-antigravity.md` in your worktree, Prettier-formatted, with the scoped
done-check output and the before/after numbers. Commit your work on the worktree branch; the
coordinator merges it.
