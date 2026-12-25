# TASK-189: Update message placement on phones (R8-F)

The owner agreed to both parts on 2026-12-25. Part A fixes a layout defect. Part B establishes facts for a decision and changes no product code.

- **Base:** `origin/main` at `a704e9d` or later. **Branch:** `task/189`. **Report:** `docs/tasks/reports/TASK-189-<agent>.md`. **Evidence:** `/tmp/blanco-task189-evidence/`.
- No new user-visible strings.

## Part A: the Update message must not cover other controls

The message is the `.demo-reload-message` element in `apps/demo/src/offline-status.tsx` (role `alert`, or "Saving before reload…" while busy). It is fixed at the top of the viewport.

Observed in existing screenshots at 390 × 844: it covers the board menu button in the phone header (`/tmp/blanco-task188-evidence/added-390.png`), and it covers the first line of the "Your access changed…" notice below the header (`/tmp/blanco-task187-evidence/dismiss-before-390.png`). Both predate TASK-187.

1. **Establish the extent first.** At 320, 360 and 390 px wide on a board, and at 1440 × 900, with a one-line and a two-line message: record what the message overlaps (phone header controls, canvas banners and notices, image feedback rows, the dock, the Fit button). Also check the start page, where the same message can show. Screenshots before any change.
2. **Fix on phones.** The message overlaps no header control, banner, notice, feedback row, dock or other control at 320, 360 and 390 px, with one-line and two-line text, including when a banner or notice is also showing. It stays visible without scrolling and stays an `alert`. Spacing, colours and layers come from `@blanco/theme`; no copied values.
3. **Desktop:** if step 1 finds an overlap at 1440 × 900, fix it the same way. If not, leave desktop unchanged and say so.
4. If the only way to meet item 2 changes where a banner, the header or the dock sits, stop and reply `PARTIAL` with the options. Moving the message itself is in scope; moving other elements is not.

Tests: a browser test at 320 and 390 px that fails on the base, asserting by bounding boxes that the message does not intersect the header controls or a showing notice. Screenshots after the change at 320, 360, 390 and 1440 px, one-line and two-line. Hard rule 12 is unchanged: the message has no controls and must not block any 44 px target (it has `pointer-events: none` today; visible overlap is the defect).

## Part B: establish, no product change

A Rack or Fab photo upload on a shared board that keeps failing has no Dismiss, so Update stays refused until the tab is refreshed by hand. `AssetPort.discardStaged` (TASK-181) is the existing optional `[draft]` method for staged bytes.

Record, as observed in a test or a browser run where possible:

1. What the user sees and can do today when a shared photo upload fails repeatedly: the row, its actions, and what Update says.
2. Why `discardStaged` is not enough for this case on a shared board: what state holds the failed upload (client queue, reservation on the server, staged bytes), and what would have to be released.
3. One or two candidate shapes for the port (for example extending `discardStaged`, or a new optional method), each with: the declaration, the schema change in `contracts-draft/` it would need, what the server must do, what happens to the reservation, and the string the Dismiss action would use. Say which you would choose and why.

Write this in the report. Do not change `packages/`, `plugins/`, `apps/server` or `contracts-draft/` for Part B.

Not in this task: the wording follow-ups from #85, the "Waiting for image insertion" row, a late refusal of an older edit, a Fab Apply with nothing to change, the photo queue's second registration, and the TASK-178 and TASK-180 leftovers.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts or added sleeps. Inline lint and type overrides are switched off.
- Work on the Mac in your own worktree: `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t189 -b task/189 origin/main`, then `npm ci` inside it. Never edit or switch branches in `~/prj/blanco`.
- Commit on `task/189` only, and never push.
- Run focused lint on new test files before the gate.
- Before the gate, review your own diff for regressions next to the change: other fixed or floating elements on the phone board (header, dock, selection bar, sheets, palette) at the three widths.
- In the report, mark each claim as observed or inferred.
- Say "not verified" for physical phones, safe-area insets, real IME and screen readers.
- **Gate:** `npm run check` with the CI lint heap setting from `.github/workflows/ci.yml`, then the three browser suites one at a time, with no retries and only when port 4173 is free. Put the tested SHA on the first line of each log, and run them on the committed tree. If a fix follows the gate, rerun the full gate, or say in the report exactly which suites were not rerun. Report every failure you saw, including ones that passed on a rerun.

Reply `DONE task/189 <sha>` or `PARTIAL task/189 <sha>` with the reason.

## Owner decision, 2026-12-25 (added after the Part A stop)

Codex stopped at Part A step 4: on the start page with the example gallery scrolled at 320 px, no free space fits the message. The owner chose:

- **On a board**, the message floats below the header and below any notice or banner that is showing, over the canvas. The canvas and board root keep their full height, and nothing else moves.
- **On the start page**, the message is a strip that stays at the top of the viewport and takes space in the page flow while it shows, so the content moves down. Moving start page content for this strip is permitted; moving board elements is not.

Part B stays report-only. The Dismiss is TASK-190.

## Later owner decisions (added after the merge, #89)

The board half of the decision above was superseded. Both reviewers rejected the first approach, which measured the board's floating controls from the demo with a hand-kept list.

- **2026-12-25:** on a board the message uses the board's notification lane in `@blanco/react`. The start page strip stays as decided above.
- **2026-12-25:** the lane takes the message through a new optional `[draft]` prop on `BoardProvider`, `assertiveNotice?: string | null`.
- **2026-12-26:** review rounds 3 and 4 approved. Round 3 fixed a regression that rebuilt the Update logic on navigation. Round 4 stopped the brief "Waiting for image insertion" row from panning the desktop camera; the message may overlap that row on a narrow phone.
- **2026-12-26:** navigating from a board to the start page during an Update (not aborted, new page not blocked) is a follow-up. `main` behaved the same way before this task.
