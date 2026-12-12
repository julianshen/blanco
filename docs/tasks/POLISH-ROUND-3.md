# Polish round 3 (done): Miro and FigJam gaps

Status: **done** (2026-12-12). R3-0 to R3-E merged as PRs #18 to #24; the "Later" row stays open for a later round. Round 2 closed on hands-on review 6 (7.5/10, `reports/REVIEW-6-hands-on.md`).
Round 3 starts with that review's findings (R3-0) and then takes the competitor gaps.

The sources are the Miro walk-through and the FigJam hands-on pass of 2026-12-10, recorded in the
"Competitor gaps" section of `docs/specs/guide-backlog.md` (X-01 to X-16). Round 2's leftovers, N15 connector routing and the
remote drag preview, stay in their own row.

## Tasks

The tasks are split by package so that tasks running in parallel rarely touch the same files.

| Task  | Covers                                                                                                                                                                                                                                                                                             | Main packages                  | Phase |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ----- |
| R3-0  | Review 6 fixes, before any new feature. [TASK-146](TASK-146-review6-blockers.md): R1 to R4, merged (#18). Then [TASK-147](TASK-147-review6-polish.md): R5 to R17, P9, P14, P17 and the TASK-146 follow-ups; its "Not in this task" table says where the rest goes (`reports/REVIEW-6-hands-on.md`) | react, editor, konva, export   | 0     |
| R3-A  | [TASK-148](TASK-148-guides-quick-add.md): X-01 smart alignment guides; X-11 quick-add handles; X-12 next sticky from the keyboard; X-13 tidy handles                                                                                                                                               | geometry, editor, konva, react | 1     |
| R3-B  | [TASK-149](TASK-149-palette-menu-keys.md): X-02 command palette; X-14 canvas context menu; X-05 spatial keyboard navigation; X-06 layer and size shortcuts                                                                                                                                         | editor, react                  | 1     |
| R3-C  | [TASK-150](TASK-150-pen-tools-colour.md): X-04 eraser, highlighter and pen presets; X-15 colour before placing; R7 pen colours; R16 last colour used                                                                                                                                               | rules, react, konva, export    | 2     |
| R3-D  | [TASK-151](TASK-151-minimap-wheel-dimensions.md): X-03 minimap; X-07 mouse or trackpad setting; X-10 object dimensions                                                                                                                                                                             | konva, react, local            | 2     |
| R3-E  | [TASK-152](TASK-152-shapes-lines-links.md): X-08 more shapes and line tools; X-09 links on objects                                                                                                                                                                                                 | model, rules, konva, export    | 3     |
| Later | N15 connector routing (G-23); remote drag preview (needs the shared server); X-16 text formatting (needs a design first)                                                                                                                                                                           | editor, shared-client, model   | 3     |

Agents are assigned when each phase starts, according to quota at that time.

## Rules (same as rounds 1 and 2)

- **Screenshots:** desktop (1440 × 900) and phone (390 × 844), before and after.
- **Browser tests:**
  - every behaviour change gets a browser test that drives real input;
  - the test fails on the round's base commit;
  - it is mutation-tested;
  - canvas pixel reads poll.
- **The full gate runs all three browser suites** (default, shared, offline), with no `--retries`.
- **Theme values:** colours and sizes come only from `@blanco/theme` or the generated canvas metrics.
- **Non-drag alternative (hard rule 12):** every new drag has one. For X-01 it is a nudge that respects the guides; for X-03 it is keyboard panning of the minimap viewport.

## Owner decisions (2026-12-10)

- **X-01: alignment guides are on by default, following Miro.** The personal switch turns them
  off. Snap to grid stays off by default (K-06). When both are on, guides win over the grid for
  the axis they snap.
- **X-02: the palette lists commands and tools only.** The last row is always "Search board for
  '…'", which opens Search with the typed text. Board content keeps a single search surface, and
  the palette never duplicates it. This was the coordinator's recommendation, accepted.
- **X-09: links cover URLs, and sections or objects on the same board, in round 3.** Links to
  other boards wait until there is a shared board list, because a local-only board has no stable
  address another device can open. This was the coordinator's recommendation, accepted.
- **X-11 to X-16 (FigJam): accepted as the coordinator recommended.** Quick-add handles, the next
  sticky from the keyboard and tidy handles join the alignment guides in R3-A. The context menu
  joins the command palette in R3-B. Colour before placing joins the pen work in R3-C. Text
  formatting waits for a later round and its own design.
- **R3-A and R3-B both touch `react`.** R3-A owns canvas handles and gestures; R3-B owns menus and
  shortcuts. Their briefs name the files each may edit.

## Owner decisions after the round (2026-12-12)

All five were the coordinator's recommendations, accepted. [TASK-153](TASK-153-round3-followups.md) carries out the first four.

- **Phone pen width (#22):** keep width in the sheet behind the pen row, and rename its button "Pen style".
- **Freehand validation (#22):** `core.freehand` gets an allowed-key list again, like every other core shape. A new property comes with a version bump.
- **Link icon (#24):** a smaller icon just outside the object's top-right corner, always shown, never covering the object or taking its clicks.
- **Scroll wheel setting (#23):** one personal setting for all boards, not per board.
- **Phone Open link (#24):** stays in "More selection actions".
- **Move to frame from the selection bar (#25):** two clicks, "Move to frame…" then the frame. Destinations are no longer listed inline in "Selection actions". Accepted on 2026-12-12.
- **Done:** TASK-153 merged as #25, together with the CI lint heap (#26) and the settings-write fix found while hardening two flaky tests (TASK-154, #27). [TASK-155](TASK-155-followups-153-154.md) cleared the follow-ups from #25 and #27 (#28). [TASK-156](TASK-156-ci-flakes-2.md) fixed the two product causes behind #28's CI failures: the Export button's contrast while it becomes enabled, and focus after a menu insert (#29).
- **Next:** hands-on review 7 by the owner on real devices, then round 4 planning.
