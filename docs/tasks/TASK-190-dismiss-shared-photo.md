# TASK-190: Dismiss a shared photo upload that keeps failing (R8-G)

Owner decision of 2026-12-25, option 1 in Part B of `docs/tasks/reports/TASK-189-codex.md`: a client-only Dismiss. The coordinator asked two questions and the owner answered "A" once; the coordinator read that as option A for both, and told the owner so.

- **Base:** `origin/main` at the merge of TASK-189 or later, so the report above is present. **Branch:** `task/190`. **Report:** `docs/tasks/reports/TASK-190-<agent>.md`. **Evidence:** `/tmp/blanco-task190-evidence/`.
- "Dismiss photo" already exists as a string. No new user-visible strings; if one seems needed, stop and reply `PARTIAL`.

## Behaviour

Today, on a shared board, a Rack or Fab photo whose upload keeps failing shows only "Retry photo", and Update stays refused with "An image upload failed…" until a retry succeeds.

1. **`discardStaged` on shared boards.** Implement the existing optional `[draft]` method `AssetPort.discardStaged(assetId)` in `packages/shared-client`. It abandons a failed or unattached upload on the client: the retry queue entry, the retained file and preview, and the entry the reload barrier sees. It makes no server request and works offline. The server reservation and any stored bytes are left to the server's own cleanup; say so in the doc comment and in `docs/specs/contracts.md`.
2. **It never touches an asset that is in use.** If the asset is attached to a node on the board, is referenced by a pending transaction in the outbox, or is still wanted by another consumer in the same page (a second photo row or an image insertion using the same asset id), `discardStaged` leaves it alone. Establish how the local adapter's `discardStaged` guards this (`packages/local/src/assets.ts`) and match it.
3. **"Dismiss photo" appears for a failed shared upload**, through the existing check in `packages/react/src/photo-attachments.tsx`. After Dismiss the row is gone, the form's unapplied state is what it would be had the photo never been picked, and Update is no longer refused by that upload.
4. **Image insertion on shared boards** (`apps/demo/src/insert-image.tsx`) already calls `discardStaged?.()` from "Dismiss insertion". Establish what changes there now that the method exists on shared boards, and check it is correct: the dismissed insertion must not appear later, and an upload shared with another row must survive.
5. Hard rules 3, 4 and 8 apply: no module-level state, no claim that anything was saved, cleanup functions unchanged. A dismissed upload that later finishes on the wire must not resurrect the row or attach anything.

`AssetPort`'s declaration does not change, so no schema change is expected. If you find one is needed, stop and reply `PARTIAL`.

## Tests and evidence

- Unit tests in `packages/shared-client` for items 1 and 2, including: dismiss while offline, dismiss then the in-flight PUT completes, dismiss with a second consumer of the same asset id, and dismiss of an attached asset (no effect). Each fails on the base or under a named mutation; show the runs.
- Unit tests in `packages/react` for item 3.
- Browser, shared Rack board: two refused uploads, Dismiss photo, the row is gone and Update proceeds. One more for Fab if it can share the setup; otherwise say Fab is inferred. Screenshots at 390 × 844 and 1440 × 900 of the failed row with both actions, and after Dismiss. The Dismiss target is at least 44 × 44 CSS px on the phone (hard rule 12); assert it.
- Add or update the feature entry in `.claude/feature-map.yaml` if the photo recovery entry lists its actions.

Not in this task: releasing the reservation on the server, a new port method, and anything in `apps/server` or `contracts-draft/`.

If a test exposes a bug where work can be lost, stop and reply `PARTIAL`.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t190 -b task/190 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/190` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change.
- In the report, mark each claim as observed or inferred, and say which tests were red before the change.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/190 <sha>` or `PARTIAL task/190 <sha>` with the reason.
