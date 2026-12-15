# Polish round 5: hands-on review 8

Status: **draft** (2026-12-16), waiting for the owner's approval and for part 2 of review 8. The source is `reports/REVIEW-8-hands-on.md`, part 1, together with the follow-ups listed in the round 4 pull requests (#33–#38).

## Tasks

| Task  | Covers                                                                                                                                                                                                                                                                                                                                                                                                                        | Source                    | Effort    | Phase                                      |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | --------- | ------------------------------------------ |
| R5-0  | Owner checks: the R4-0 recording, the iPhone retest, and a Safari drag and resize on the Mac. The results decide R5-E and whether B02 (pointer path one frame earlier) joins this round.                                                                                                                                                                                                                                      | Review 8 part 2           | S (owner) | 0                                          |
| R5-A  | Phone add dots stay on their own side. When a side has no room, the dot is hidden rather than moved to another side.                                                                                                                                                                                                                                                                                                          | F1                        | S         | 1                                          |
| R5-B  | Phone placement of new objects: place clear of the header, and keep the new object visible above the sheet that opens with it.                                                                                                                                                                                                                                                                                                | F3                        | S–M       | 1                                          |
| R5-C  | Phone sheets and small visual fixes:<br>• Export footer pinned (F4).<br>• No automatic focus in the Size sheet on touch (F5, after the owner's check).<br>• "Actions" styled like the other bar buttons (F6).<br>• "Preparing offline use…" kept out of the header area (F7).<br>• Pen style sizes on one row (F8).<br>• The phone Pen style sheet made as clear as the desktop one: dialog role, `aria-haspopup`, Esc (#38). | F4–F8, #38                | S–M       | 1                                          |
| R5-D  | Housekeeping (no behaviour change):<br>• Copy table: "Pen: preset N", "Pen settings" and the TASK-160 error strings (#35, #38).<br>• Tokens: `pen.chipGap`, and the add-dot and phone-handle sizes (#37, #38).<br>• README: the Canvas container must not create a stacking context (#36).<br>• `table-page.tsx` switches to `newId()` (#35).<br>• The test follow-ups from #33, #36 and #38.                                 | Round 4 follow-ups        | S         | 1                                          |
| R5-E  | WebKit drag and resize cost: profile the 0.6 s first-resize stall and the 30 fps drag. Also stop the desktop toolbar re-rendering on each zoom step, and measure zoom-out recapture on its own (#34).                                                                                                                                                                                                                         | F2, #34                   | M         | 2, only if R5-0 confirms it in real Safari |
| Later | Group and Ungroup on desktop (B06), line and arrow styling (B08), phone Undo and Redo always visible (B11), B02 unless R5-0 brings it forward. Also the remaining #36 and #37 follow-ups: fallback sheet distance, editor reveal when the textarea grows, `workspace()` null fallback.                                                                                                                                        | Review 7 ballot, #36, #37 |           |                                            |

Task numbers (TASK-163 onwards) are given when each brief is written. Agents are assigned when each phase starts, according to quota at that time.

## Rules (same as round 4)

- **Screenshots:** desktop (1440 × 900) and phone (390 × 844), before and after.
- **Browser tests:**
  - every behaviour change gets a browser test that drives real input;
  - the test fails on the round's base commit;
  - it is mutation-tested;
  - canvas pixel reads poll.
- **The full gate runs all three browser suites** (default, shared, offline), with no `--retries`.
- **Theme values:** colours and sizes come only from `@blanco/theme` or the generated canvas metrics.
- **Non-drag alternative (hard rule 12):** every new drag has one.
- **Phone behaviour** is "not verified" until the owner checks it on the iPhone.
- **New for round 5:** a phone change also runs once under WebKit with the iPhone 15 preset, the same setup as review 8 part 1, and its screenshots go in the pull request.
