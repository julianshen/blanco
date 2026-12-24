# TASK-183: Reload barrier tests and photo queue follow-ups (R7-D)

The reviews of TASK-181 (#67) and TASK-182 (#69) found behaviour that works today but that no test guards, and a few small gaps in the photo queue added by #69. Part A fixes the gaps. Part B adds the tests. Product code changes only in Part A. If a Part B test exposes a bug, stop and reply `PARTIAL` with the failing case.

- **Base:** `origin/main` at `b198826` or later. **Branch:** `task/183`. **Report:** `docs/tasks/reports/TASK-183-<agent>.md`. **Evidence:** `/tmp/blanco-task183-evidence/`.

## Part A: photo queue follow-ups

On 2026-12-24 the owner accepted the photo queue in `@blanco/react` as a draft surface.

1. Tag `PhotoAttachmentScope` and `usePhotoAttachment` `[draft]` where they are declared, and describe them in `docs/specs/contracts.md` the way other draft names are.
2. **Split view** shows a failed photo's notice twice, once per pane, because both `BoardProvider`s render the feedback from one shared queue (`apps/demo/src/board-views.tsx`, `packages/react/src/board-provider.tsx`). Reproduce it in a browser first. Show the notice once, keep exactly one `data-blanco-upload` marker for it, and make Retry act on the object's own pane. Two separate boards on one page must still keep separate queues (hard rule 3).
3. Add "Could not stage photo" and the Retry photo and Dismiss photo strings to the Copy table in `docs/design/design-system.md`, marked `[draft]`, if they are missing. Add a photo recovery entry to `.claude/feature-map.yaml`.
4. Run Fab photo recovery in a browser on a local board, as `photo-reload.test.ts` does for Rack. Screenshots at 390 × 844 and 1440 × 900, and of split view before and after.

Not in Part A: a Dismiss for a shared photo upload that keeps failing (it needs a new `AssetPort` method, an owner decision), and the brief "Waiting for image insertion" row on every insertion.

## Part B: tests

Each test must fail when the line it guards is removed. Show the mutation runs.

1. `discardStaged` in `packages/local/src/assets.ts`: an asset already in the scene is kept and stays readable. An unattached one is released, and `prepareReload` then succeeds. Use the real local adapter.
2. Dismiss on a real local board, without a mocked session.
3. The re-pick guard, as a unit test.
4. The tab-only refusal from inside a board (`protectTemporaryBoards` in `apps/demo/src/index.tsx`).
5. One test for each unapplied-input marker that has none: connector endpoints, custom colour, link dialog, Move by, board title, comment reply, bound fields, the scalar property field and the Rack mount fields.
6. The photo queue in `packages/react/src/photo-attachments.tsx`, as unit tests in `packages/react`: staging shows the pending marker, each failure phase shows the right marker and buttons, Retry keeps the original target and command, Dismiss calls `discardStaged`, and an unmounted inspector keeps its queue entry.
7. The Update message that names a waiting insertion (`pendingInsertion` in `apps/demo/src/offline-reload.ts`) and the photo refusal in `apps/demo/src/offline-status.tsx`.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t183 -b task/183 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- One commit per part. Commit on `task/183` only, and never push.
- Part A changes behaviour, so each change has a test that fails on the base. Show that run.
- Before the gate, review your own diff for regressions next to each change.
- Say "not verified" for physical phones and screen readers.
- **Gate:** `npm run check`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/183 <sha>` or `PARTIAL task/183 <sha>` with the reason.
