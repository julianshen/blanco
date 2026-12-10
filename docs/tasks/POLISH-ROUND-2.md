# Polish round 2: review 5 findings (R-29)

Starts on `5c4f076`. Hands-on review 5 (`docs/tasks/reports/REVIEW-5-hands-on.md`) rated Blanco
7/10 against Miro and FigJam, unchanged from review 4: 17 of the review-4 items are fixed, K6 and
M10 are partly fixed, and N15 is still broken. The new findings are P1–P24. This round fixes them
along with the items already planned at the end of `POLISH-ROUND-1.md`. Every task follows the
pull request flow in `README.md`.

## Owner decision (2026-12-08): arm, then place

Every insert tool arms first and the user then places the object, as in Miro and FigJam. A click
places the object at its default size, and a drag sizes it. This follows G-05 and G-17
(`docs/specs/guide-backlog.md`) and replaces today's three models:

- R, Shapes and the Sticky note button insert at a free spot at once.
- Text and the phone Sticky tile wait for a click.

The rules that come with it:

- **One object per use, then back to Select (G-05).** The exceptions are Pen, and stickies when
  the repeat mode from K-04 is on.
- **A new sticky or text opens its editor.** While the editor is open, typing never reaches the
  shortcuts (P2, P4).
- **Keyboard and phone keep a non-drag path (hard rule 12, K-10).**
  - With a tool armed, Enter places the object at the centre of the view, moved to the nearest
    free spot.
  - On the phone, a tap places the object.
- **Escape disarms the tool.**
- **The placement preview never enters history (hard rule 6).** Placing an object is one
  transaction.

## Tasks

The tasks are split by package so that parallel tasks rarely touch the same files. The phase is
the order the tasks start in. Codex keeps its quota (14% until 10 Dec) for the second reviews that
the work of OpenCode and Antigravity needs.

| Task     | Covers                                                                                                                                                                                                                                                                        | Main packages                       | Agent       | Phase                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------- | ------------------------- |
| TASK-136 | Camera and placement:<br>• P1 zoom range<br>• P3 paste at the pointer<br>• P7 camera follows Move to frame<br>• P11 the fallback camera is not saved<br>• P19 a new section's placement                                                                                       | `editor`, `react` camera            | OpenCode    | 1                         |
| TASK-139 | Chrome polish:<br>• P5 search<br>• P10, P12, P14, P16, P17, P18, P21, P22, P24<br>• the TASK-133b leftovers<br>• copy: "Close board files", imported boards keep the source title                                                                                             | `react` panels, `apps/demo`         | Antigravity | 1                         |
| TASK-138 | Frames and canvas:<br>• P6 frame title order, hover colour, the top band starts a marquee<br>• a pasted frame's title drawn below the frame<br>• P9 export clips text the way the canvas does<br>• P13 label editor alignment<br>• P15 short connectors<br>• M10 label at Fit | `konva`, `export`                   | Codex       | 2 (after 10 Dec)          |
| TASK-137 | Tools:<br>• the arm-then-place decision above (P2, P4)<br>• Pen: a tap leaves a dot, point thinning, live preview, colour and width (P20)                                                                                                                                     | `react` tools, `editor`, `geometry` | OpenCode    | 2 (after TASK-136 merges) |
| TASK-140 | Export, performance, tests:<br>• PNG area limit and size warning (P23)<br>• 10k-board input cost (P8, after a GPU measurement)<br>• camera-timed tests and a shared projection helper                                                                                         | `export`, `konva`, e2e              | Antigravity | 2                         |
| Later    | N15 connector routing; remote drag preview (needs the shared server)                                                                                                                                                                                                          | `editor`, `shared-client`           | —           | 3                         |

Briefs: [TASK-136](TASK-136-camera-placement.md), [TASK-139](TASK-139-chrome-polish.md),
[TASK-137](TASK-137-tools.md), [TASK-140](TASK-140-export-perf-tests.md). The coordinator writes the other phase 2 briefs when their agents
are free, so the briefs start from the `main` of that time.

**Status (2026-12-10): round 2 is closed.**

- TASK-139: merged in #7 (`3d146a4`).
- TASK-136: OpenCode ran out of quota mid-task; Antigravity finished it. Merged in #8 (`5c3d89e`).
- CI fix for `sections.test.ts:108`: merged in #11 (`1b6e178`).
- TASK-137: Antigravity, four fix rounds. Merged in #10 (`5b877c9`).
- TASK-138: Codex. Merged in #15 (`85ca282`).
- TASK-140: Antigravity, two fix rounds after a Codex review. Merged in #16 (`07db2cb`).
- Hands-on review 6 (`reports/REVIEW-6-hands-on.md`) on `07db2cb`: **7.5/10** (was 7/10). Of P1 to
  P24, 20 are fixed and 4 are partly fixed (P8, P9, P14, P17). It found 17 new items (R1 to R17).
  The partly fixed items and the new findings are deferred to round 3.

**Owner decisions (2026-12-09).**

- **Present** fits a frame up to 400% (TASK-136). Jumps to an object still stop at 100%.
- **Keep placing** stays: a switch that keeps the Sticky tool armed, off by default and not saved
  (TASK-137, K-04).
- **Pen colour:** palette tokens plus a custom `#rrggbb`, as for other shapes (TASK-137). This was
  the coordinator's recommendation; the owner can still ask for palette only.
- **PNG export limits** (TASK-140, P23): warn above 16,777,216 output pixels (4096², the iOS
  Safari canvas limit); refuse above 268,435,456 pixels or 16,384 px per side.

## Rules (same as round 1)

- **Screenshots.** Desktop (1440 × 900) and phone (390 × 844), before and after.
- **Tests.**
  - Every behaviour change gets a browser test that drives real input.
  - Each test fails on `5c4f076`.
  - Each test is mutation-tested.
  - Canvas pixel reads poll (`expect.poll`).
- **Gate.** The full gate, with no `--retries`.
- **Theme.** Colours and sizes come only from `@blanco/theme` or the generated canvas metrics.

## Hands-on review 6 checklist

The review that closes this round re-scores Blanco against Miro and FigJam. It also checks:

- **Every P1–P24 item.** Check each one, and also N15 if it was taken.
- **Arm, then place.** Do it with every tool: click, drag, Enter, Escape, the phone tap, and the
  sticky repeat mode.
- **A-09 on a machine with a GPU.** Pan the 10,000-object fixture and record p50 and p95 for each
  viewport (friday has no GPU).
- **Pen on the 10k board.** Draw a long pen stroke and record the stored point count and the
  per-move cost.
