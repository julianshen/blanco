# TASK-182: Reload barrier follow-ups (R7-C)

Follow-ups from the reviews of TASK-181 (#67). The rule is unchanged (owner decision, 2026-12-24): Update and Reload never discard work, and if work cannot be saved the page stays open and says why. This task removes the cases where Update stays refused with no way out, and fixes two small buttons. The missing tests are TASK-183.

- **Base:** `origin/main` at `17a0ea4` or later. **Branch:** `task/182`. **Report:** `docs/tasks/reports/TASK-182-<agent>.md`. **Evidence:** `/tmp/blanco-task182-evidence/`.

## Part A: insertion buttons

"Retry insertion" and "Dismiss insertion" in `apps/demo/src/insert-image.tsx` use the browser's default button style. At 390 × 844 they measured 21 px tall with 13.3 px text.

1. Both follow the design system, like the other actions in the same feedback area, and are at least `target.min` on phones (hard rule 12).
2. Check "Retry upload" and "Retry reservation" in the same file at 320, 360 and 390 px, and fix them if they fall short.
3. The feedback area must not sit under the Fit button or the dock. No clipped text or horizontal scroll at 320 px.
4. A browser test forces a refused insertion on a shared board and runs the whole path: the refusal appears, Update keeps the page open and the board is usable again, Dismiss clears it, and Update then reloads. It also measures the buttons and fails on the base. Nobody has run this path in a browser yet. Screenshots before and after at 390 × 844 and 1440 × 900.

## Part B: no dead ends

Reproduce each case before changing it. If one cannot be reproduced, say so in the report and add no code for it.

1. **Insertion never acknowledged.** Online, with the server holding the acknowledgement of an image insertion, Update shows only "Still waiting for a save or image upload…" and the waiting insertion is invisible. Change it so that:
   - the waiting insertion is shown with its file name;
   - the message names what is being waited for;

   Do not change when Update goes ahead. Find out and test what happens today to an insertion that is in the IndexedDB outbox when the page reloads and that the server then refuses: is the image kept as a draft the user can see and recover, or is it gone? Put the answer and the test in the report, with the options for letting Update proceed after the limit. The owner decides that.

2. **Local board, refused Rack or Fab photo.** A refused attach leaves the staged bytes with no discard path, so Update stays refused with "Image insertion is incomplete". After a refused attach the user must be able to retry or dismiss it, and dismissing releases the bytes through `discardStaged`.
3. **Re-pick race** in `stage()` in `insert-image.tsx`: the user re-picks a file while its first upload is pending, and that upload fails permanently during hashing. The early return then leaves the new upload untracked and never inserted. Return early only when the earlier notification really inserted the image.
4. List every state in which Update or Reload is refused, with the message shown and the way out on that board. Put the table in the report. A refused insertion can show two notices at once, the draft banner ("Your draft is kept here", Review, Dismiss) and the insertion row. Say how they relate and whether dismissing one leaves the other blocking Update. A state with no way out is a bug to fix here, except the sticky local write failure, which is deliberate.

5. **Rack and Fab photo marker.** The marker sits on an input that unmounts when the object is deselected. Test deselecting during staging on a shared board. If Update can fence the session before the attach is submitted, fix it. If not, the test documents why.
6. Screenshots before and after of the waiting insertion row and of the Rack or Fab retry and dismiss, at 390 × 844 and 1440 × 900.

## Not in this task

- A plain browser refresh or tab close.
- The sticky local write failure.
- Section trimming for connector hits in `exitPath`.
- The missing unit tests listed in TASK-183, except tests for what this task changes.
- New draft methods on `Session` or `AssetPort`. If one seems necessary, stop and reply `PARTIAL`.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off. The hard rules in `CLAUDE.md` apply.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t182 -b task/182 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- One commit per part. Each behaviour change has a test that fails on the base; show that run. Commit on `task/182` only, and never push.
- Before the gate, review your own diff for regressions next to each change. In TASK-181 each fix round added a new bug beside the fix.
- **Gate:** `npm run check`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. Report every failure you saw, including ones that passed on a rerun.
- New user-facing strings go in the Copy table in `docs/design/design-system.md`, marked `[draft]`.
- Say "not verified" for physical phones and screen readers.

Reply `DONE task/182 <sha>` or `PARTIAL task/182 <sha>` with the reason.
