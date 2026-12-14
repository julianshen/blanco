# Hands-on review 7: agent design panel

The owner wants every agent to use Blanco by itself, review it, and then vote on design improvements. The owner decides after the vote. This is a review, not an implementation task.

- **App:** https://julianshen.github.io/blanco/ (main, deployed on every merge). Local boards only; Shared board needs a server and is out of scope.
- **Your report:** `docs/tasks/reports/review7/<you>.md` in this worktree (`/Users/julianshen/prj/blanco-r7`), where `<you>` is `codex`, `antigravity`, `opencode` or `claude`. Write only that file.
- **Rules:** do not edit code, commit, push, open PRs, or change any setting. Do not read the other agents' reports until phase 2.

## Phase 1: use it yourself, then review (independent)

1. **Use the app as a new user would**, with real input, at desktop 1440 × 900 and phone 390 × 844 (touch emulation). The Mac cannot run Chromium; use friday, which has Playwright's Chromium: `hc exec --on friday -- …` or a script under `/tmp` on friday run with `hc run --on friday`. Use Playwright's real mouse, keyboard and touchscreen, not `dispatchEvent`.
   Do at least these:
   - start a blank board; add stickies, shapes, text, lines and arrows; edit labels; move, resize, group, align;
   - draw with the pen, highlighter and eraser; change pen style and colour;
   - link an object to a URL and to another object; open the link;
   - pan and zoom with wheel and trackpad-like input; use the minimap;
   - the command palette, the right-click menu, keyboard shortcuts, undo and redo;
   - export to PNG and SVG; open one or two examples;
   - on the phone size: the same core flows by touch.
2. **Measure cursor following.** The owner says objects and pen strokes trail the moving cursor, and the app feels slow overall. Measure input-to-paint latency for dragging a sticky, drawing a pen stroke and panning. Example method: during a Playwright `mouse.move` with many steps, sample the object's rendered position each animation frame (or use a CDP performance trace) and report how many frames it lags behind the pointer. Note friday has no GPU, so report frame counts as well as milliseconds.
3. **Then read the owner's notes** in `owner-notes.md` (and `review7-pen-row.jpg`). Say where you agree, disagree, or found the cause.
4. **Write your report** with these sections:
   - **Summary:** an overall score out of 10 and three sentences.
   - **Findings:** a table. Columns: ID (`<you>-01` and so on), area, what happened (steps), severity (blocker, major, minor), evidence (screenshot path on friday, or a measurement).
   - **Latency:** your numbers and method.
   - **Design proposals:** up to 8. Each has an ID (`<you>-P1` and so on), the problem, the proposed change, the effort (S, M, L), and which competitor does it well, if any (Miro, FigJam, tldraw, Excalidraw).

Reply `DONE review7-phase1 <you>` when the report is written.

## Phase 2: vote (after the coordinator sends the ballot)

The coordinator merges duplicate proposals into one ballot, `docs/tasks/reports/review7/BALLOT.md`. Each agent then:

- gives each ballot item a score from 0 to 3: 0 is "don't do", 3 is "do first";
- marks at most 3 items as "must be in round 4";
- adds one sentence per item it scored 0 or 3.

Write the vote at the end of your own report under "## Vote". Reply `DONE review7-vote <you>`.
