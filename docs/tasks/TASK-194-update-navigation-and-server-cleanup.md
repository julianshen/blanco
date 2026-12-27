# TASK-194: block a page opened during an Update, and clean up server test folders (R8-K)

Approved by the owner on 2026-12-28. Hard rules 3, 4 and 8; D-03.

- **Base:** `origin/main` at `e82c55b` or later. **Branch:** `task/194`. **Report:** `docs/tasks/reports/TASK-194-<agent>.md`. **Evidence:** `/tmp/blanco-task194-evidence/`.
- Use one commit for each item. Item 1 changes production code; item 2 is tests only.

## 1. A page opened during an Update stays editable

Owner decision, 2026-12-24: Update and Reload stop edits, wait for saves, then reload. A failed save keeps the page open with an error.

By reading, `apps/demo/src/offline-status.tsx` makes `.blanco-root` and `.gallery` inert once, when the Update becomes busy. The coordinator survives hash navigation (TASK-189 round 3), so a page mounted later is not in `frozen`. The user can still get there with the browser's Back and Forward buttons or by editing the address, and an edit made there may not be covered by the save the Update is waiting for.

**Measure first,** in a real browser with the save held open. Cover board to start page, start page to board, board to another board, and local and shared boards. For each, record whether the new page accepts an edit, whether the reload still happens, and whether that edit is there after the reload. Say plainly if any edit is lost.

**Required behaviour:**

- While an Update is busy, any page that appears is blocked from pointer and keyboard edits until the Update reloads or ends.
- The Update continues. It still waits for the page it started on and never reloads before that save is confirmed. If leaving that page makes the save impossible to confirm, it is refused with the existing error.
- The new page shows the existing saving message, announced once. Add no new copy.
- When the Update ends without a reload, every page on screen becomes usable again, and nothing that was inert for another reason is released.
- Focus is not left on a removed element. No module-level mutable state, and every listener or observer is cleaned up.
- Navigating with no Update running behaves as it does today.

**Tests, red first:** unit tests for a page mounted during the busy period and for its release after a refusal; browser tests for board to start page and start page to board with the save held, one of them on a shared board. Keep the existing D-03 navigation tests green.

## 2. Server test folders on a Mac

`apps/server/src/crash.test.ts` failed once in TASK-193 with `ENOTEMPTY`, because macOS wrote a `.DS_Store` file while the folder was being deleted. #96 fixed the same race for the browser tests.

- Give the server tests one helper with the options #96 uses: `recursive: true, force: true, maxRetries: 3, retryDelay: 50`. Use it for every recursive temporary-folder removal in `apps/server/src/*.test.ts` (crash, submit, text, recovery and server tests). `test-support.test.ts` looks like the right place; say why if you choose another. Do not import from `apps/demo`.
- Do not change `apps/server/src/reset.ts` or any other production code for this item.
- Show the race red with the old options and green with the helper, using a file planted during deletion. A folder that cannot be deleted must still fail.

## Stop and reply `PARTIAL` if

- item 1 needs a change to a public type, `packages/`, the protocol or the service worker;
- it needs a different result from the one above, such as cancelling the Update on navigation, or new wording: those are owner decisions;
- you find an edit that is lost in a way this change would not fix.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t194 -b task/194 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/194` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to each change.
- In the report, mark each claim as observed or inferred, and say which tests were red before the change.
- Say "not verified" for physical phones, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/194 <sha>` or `PARTIAL task/194 <sha>` with the reason.
