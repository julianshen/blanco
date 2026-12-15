# Polish round 4: hands-on review 7

Status: **done** (2026-12-15). Planned 2026-12-14 from hands-on review 7 (`reports/REVIEW-7-hands-on.md`); the owner accepted the coordinator's recommendation, which is based on the panel vote (`reports/review7/TALLY.md`). Merged: R4-A TASK-157 (#34), R4-B TASK-158 (#33), R4-C TASK-159 (#38), R4-D TASK-160 (#35), R4-E TASK-161 (#36), R4-F TASK-162 (#37). R4-0, the owner's recording, is still open and moves to round 5 as R5-0. Review 8 (`reports/REVIEW-8-hands-on.md`) checks the result.

## Tasks

| Task  | Covers                                                                                                                                                                                                                                    | Ballot items | Vote /12 | Effort                    | Phase |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | -------- | ------------------------- | ----- |
| R4-0  | Measure cursor lag on the owner's Mac: drag, pen and pan on a sparse and a 128-object board, with a screen recording that includes the hardware cursor. The result decides whether B02 (pointer path one frame earlier) joins this round. | B03          | 10       | S (owner and coordinator) | 0     |
| R4-A  | Pan and zoom keep the Konva nodes on a camera-only change. Add a 200-object pan and zoom frame-time test.                                                                                                                                 | B01          | 12       | M                         | 1     |
| R4-B  | Phone selection bar: Link and size on the first surface. Hide controls that can't act, such as Move to frame with no frames.                                                                                                              | B10          | 12       | S                         | 1     |
| R4-C  | Pen row clarity: labelled swatch presets with gaps, a labelled Style button, the edited preset marked, a fixed toolbar width.                                                                                                             | B04          | 11       | S                         | 1     |
| R4-D  | Small fixes: phone export 1×/2× buttons at 44 × 44 (Q-06); a Pen tap leaves no zero-length dot; board creation works or explains itself on plain http.                                                                                    | B21, B16     | 10, 9    | S                         | 1     |
| R4-E  | The selection bar never sits under the dock.                                                                                                                                                                                              | B13          | 10       | M                         | 2     |
| R4-F  | Phone direct manipulation: drag an unselected object, double-tap to edit in place, corner resize handles with 44 px hit areas, larger add dots kept on screen.                                                                            | B09          | 11       | L                         | 3     |
| Later | Group and Ungroup on desktop (B06), line and arrow styling (B08), phone Undo/Redo always visible (B11), and items scoring 7 or less.                                                                                                      |              | ≤ 8      |                           |       |

Task numbers (TASK-157 onwards) are given when each brief is written. Agents are assigned when each phase starts, according to quota at that time.

## Rules (same as round 3)

- **Screenshots:** desktop (1440 × 900) and phone (390 × 844), before and after.
- **Browser tests:**
  - every behaviour change gets a browser test that drives real input;
  - the test fails on the round's base commit;
  - it is mutation-tested;
  - canvas pixel reads poll.
- **The full gate runs all three browser suites** (default, shared, offline), with no `--retries`.
- **Theme values:** colours and sizes come only from `@blanco/theme` or the generated canvas metrics.
- **Non-drag alternative (hard rule 12):** every new drag has one. For R4-F, the existing Position and size inspector stays.
- **Phone behaviour (R4-B, R4-D, R4-F)** is "not verified" until the owner checks it on the iPhone.
