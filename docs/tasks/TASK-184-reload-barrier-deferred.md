# TASK-184: Deferred reload barrier bugs and test gaps from #71 (R8-A)

TASK-183 (#71) left two bugs the owner deferred on 2026-12-25, and its review left a few test gaps. Part A fixes one and establishes the facts for the other. Part B adds the tests. Product code changes only in Part A. If a Part B test exposes a bug where work can be lost, stop and reply `PARTIAL` with the failing case. If no work is lost (a stale message or display only), save the failing test as a patch under `docs/tasks/reports/TASK-184-deferred/`, list it in the report and continue.

- **Base:** `origin/main` at `c178810` or later. **Branch:** `task/184`. **Report:** `docs/tasks/reports/TASK-184-<agent>.md`. **Evidence:** `/tmp/blanco-task184-evidence/`.

## Part A: fixes

The two failing tests are in `docs/tasks/reports/TASK-183-deferred/`. They were cut before #71's last test commits and no longer apply cleanly: add each test by hand at the end of its file and confirm it fails on the base before changing anything.

1. **Stale file name in the Update message** (`stale-name.patch`, `apps/demo/src/offline-status.tsx`, `pendingInsertion` in `apps/demo/src/offline-reload.ts`). With two image insertions waiting, the message keeps naming the first after it finishes. It must name an insertion that is still waiting. When none is waiting any more, the message must not name a finished file. Delete `stale-name.patch` in the commit that adds its test.
2. **Plain value field after a refused save: find out, change nothing** (`scalar-refused.patch`, the scalar property field in `packages/react`). With a mocked submit, the field keeps showing the typed value while the board has the old one, and it stops counting as unapplied. Whether to keep the field blocking Update or to reset it to the board's value is the owner's decision. Reproduce it in a browser on a real local board and on a real shared board, and record for each: what the field shows, what the board holds, whether the error is visible, whether Update is refused, and where the refused edit ends up (for example the isolated draft). Screenshots for both. Do not change product code for this item and do not commit the failing test; leave `scalar-refused.patch` in place.
3. **Docs.** The "Photo attachment recovery [draft]" section in `docs/specs/contracts.md` sits under "Local store". Move it next to the other `@blanco/react` material. Update the Copy table only if item 1 changes a string.

Not in Part A: a Dismiss for a shared photo upload that keeps failing (it needs a new `AssetPort` method, an owner decision), the brief "Waiting for image insertion" row on every insertion, the leftovers from TASK-178 and TASK-180, and two nits from the #71 review (a Fab Apply with nothing to change keeps its draft; the photo queue does not ignore a second registration of one editor).

## Part B: tests

Each test must fail when the line it guards is removed. Show the mutation runs.

1. Photo queue, as unit tests in `packages/react/src/photo-attachments.test.tsx`: a failed photo shows only on its originating pane (must fail when the origin filter is removed); when the originating pane unmounts, one remaining pane shows it and Retry runs on that pane; two scopes with different asset ports keep separate queues.
2. Fab placement through the inspector drag gesture (`plugins/fab/src/inspector.tsx`) keeps an unapplied X.
3. The existing canvas-path test in `plugins/fab/src/fab-ui.test.tsx` passes with the #71 fix reverted. Make it fail without that fix (request a pose whose rotation is not a fixed point of the degree round trip), or rename it to say what it does guard.
4. A browser test that Update is refused while a Fab placement edit is unapplied, as `photo-reload.test.ts` has for Rack.
5. Fab: a kept edit when the rotation or placement is later refused by the save. Establish what happens today with a test. If the edit is discarded with a message, that is acceptable: record it. If it is discarded silently or applied against the wrong pose, that is lost work: stop and reply `PARTIAL`.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t184 -b task/184 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- One commit per product change in Part A, one or more for Part B. Commit on `task/184` only, and never push.
- Each Part A change has a test that fails on the base. Show that run.
- Before the gate, review your own diff for regressions next to each change.
- In the report, say plainly which tests were red before their fix and which only document behaviour.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/184 <sha>` or `PARTIAL task/184 <sha>` with the reason.
