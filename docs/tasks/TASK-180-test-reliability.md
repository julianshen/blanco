# TASK-180: Reliable export test and shared-server startup (R7-A)

Two known flakes. One turned `main` red after #64. The other failed three browser tests during the TASK-178 gate.

- **Base:** `origin/main`. **Branch:** `task/180`. **Report:** `docs/tasks/reports/TASK-180-<agent>.md`.
- Product behaviour does not change. If a fix needs a product change, stop and reply `PARTIAL` with the reason.

## Part A: X-14 in `apps/demo/src/export-dialog.test.tsx`

"X-14: a failed selection export sends its original problem to the board" fails now and then at line 83: `scrollIntoView` has 0 calls. It failed in CI run 50968827880 on `main` and once in the TASK-178 gate.

The test finds the notice text, then immediately expects the call. The dialog makes that call in a `useEffect` on `notice` (`export-dialog.tsx:244`), so the text can be in the DOM before the effect has run. Treat this as the likely cause, not a proven one.

1. Reproduce the failure, or force the ordering that causes it, and record how.
2. Fix the test so that it waits for the condition it checks. It must still fail if the `scrollIntoView` call is removed from the dialog. Show that mutation.
3. Look for the same pattern (text found, then an immediate assertion on an effect) in the other tests in `apps/demo/src` and `packages/react/src`. Fix clear cases and list the rest in the report.

## Part B: "Process startup timed out"

`launchSharedServer` in `apps/demo/e2e/shared-server-process.test.ts` starts a backend and usually a Vite server, and allows each 20 s. In the TASK-178 gate it timed out three times (`shared-server.test.ts:1585` and `:1730`, `offline.test.ts:163`), always with no output. The offline case uses `previewOrigin`, so it starts no Vite server: there, at least, the backend was the slow process.

**Lead to check first.** `docs/tasks/reports/CI-server-flake-codex.md` measured a blank PGlite database taking 12 s to become ready under CPU contention, because it runs `initdb` in WebAssembly. That fix gave the Vitest server tests a prepared empty image (`emptyPostgresImage`, `emptyTestStorage` in `apps/server/src/test-support.ts`). This fixture still points `DATABASE_URL` at an empty directory, so each launch probably pays the full cost again.

1. **Measure before changing anything.** Time the startup phases for the backend and for Vite, idle and under CPU load. Put the table in the report. If the lead is wrong, say so and follow the measurements.
2. **Fix the cause.** If the lead holds, prepare one empty database image per suite run and unpack a private copy into each fixture's directory before the backend starts. Requirements:
   - Every fixture still has its own database, and the server still applies its real schema to it.
   - The restart tests still reopen the same directory from disk (hard rules 8 and 9 depend on them).
   - Production startup code is unchanged, and no package or app imports test code.
3. **Make a failure readable.** The timeout error names the process that was late (backend or demo) and how long it waited. Keep its captured output.
4. **No leftovers.** Check that a failed or interrupted launch leaves no child process or temporary directory. Fix it if it does.

## Tests and evidence

- **Part A:** 50 consecutive passes of that test file under CPU load.
- **Part B:**
  - the slowest and median backend startup, before and after, over at least 20 launches under the same load;
  - three consecutive full `e2e:shared` runs, and three of `e2e:offline`, with no retries. If any launch fails, report it and do not count that series.
- A test showing that a child that never becomes ready is reported by name and is stopped. Use a short injected limit in that test only. Do not change the 20 s limit.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off. The hard rules in `CLAUDE.md` apply.
- **Work on the Mac in your own worktree:**
  - create it with `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t180 -b task/180 origin/main`, then `npm ci` inside it;
  - never edit or switch branches in `~/prj/blanco`;
  - delete only your own worktree.
- **Gate:** run `npm run check`, then all three browser suites, one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log. Report every failure you saw, including ones that passed on a rerun.
- **Evidence:** `/tmp/blanco-task180-evidence/`.
- Commit on `task/180` only, and never push.

Reply `DONE task/180 <sha>` or `PARTIAL task/180 <sha>`.
