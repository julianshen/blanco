# Polish round 3 (planned): Miro gaps

Status: **planned**. It starts after hands-on review 6 closes round 2. Review 6 also scores each
item below as missing or present, so this plan can be revised before any brief is written.

The source is the Miro walk-through of 2026-12-10, recorded in the "Competitor gaps" section of
`docs/specs/guide-backlog.md` (X-01 to X-10). Round 2's leftovers, N15 connector routing and the
remote drag preview, stay in their own row.

## Tasks

The tasks are split by package so that tasks running in parallel rarely touch the same files.

| Task  | Covers                                                                                | Main packages               | Phase |
| ----- | ------------------------------------------------------------------------------------- | --------------------------- | ----- |
| R3-A  | X-01 smart alignment guides                                                           | geometry, editor, konva     | 1     |
| R3-B  | X-02 command palette; X-05 spatial keyboard navigation; X-06 layer and size shortcuts | editor, react               | 1     |
| R3-C  | X-04 eraser, highlighter and pen presets                                              | rules, react, konva, export | 2     |
| R3-D  | X-03 minimap; X-07 mouse or trackpad setting; X-10 object dimensions                  | konva, react, local         | 2     |
| R3-E  | X-08 more shapes and line tools; X-09 links on objects                                | model, rules, konva, export | 3     |
| Later | N15 connector routing (G-23); remote drag preview (needs the shared server)           | editor, shared-client       | 3     |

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

## Open questions for the owner

- **X-01:** are guides on by default, as in Miro, or off, as Snap to grid is today (K-06)?
- **X-02:** does the command palette also search board content, or only commands? Search already covers board content.
- **X-09:** do links to other boards wait for a shared board list?
