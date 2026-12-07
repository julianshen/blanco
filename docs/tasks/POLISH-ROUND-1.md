# Polish round 1: apply Design guideline v2 (R-29)

Starts after bug round 1 passes its hands-on re-review (`docs/tasks/BUG-ROUND-1.md`). The
source of truth is `docs/design/proposals/guideline-v2-merged.md` (accepted 2026-12-03, R-29,
including its three section-9 relaxations). Follow its section 8 implementation order and its
acceptance gates; each step is one task, one commit, with desktop and phone screenshots and a
browser test that drives real input.

| Task     | Guideline sections                                                                                                                                                                                                                                   | Replaces  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| TASK-130 | §2 tokens and contrast pairs into `tokens.json` and `design-system.md`, regression checks (font weight cap, raw form-control ban, contrast pair per new colour)                                                                                      | —         |
| TASK-131 | §3 canvas objects: paper stickies with shadows gated to full detail, selection halo, flanks and handles, frames with outside titles and `border.strong`, connectors and pen hit bands, grid major/minor with thinning, 10,000-object frame-time gate | TASK-125  |
| TASK-132 | §4 chrome: zones and placement order, board pill, dock with underline, selection bar, colour picker grid, inspector (cards only, Details, stays closed), outline, dark toasts, empty state, export dialog, shortcut sheet, 36 px desktop menu rows   | TASK-124b |
| TASK-133 | §5 phone and tablet, §6 motion with reduced motion, presence colours from `presence.2`                                                                                                                                                               | —         |
| Review   | A fresh hands-on reviewer re-scores against Miro and FigJam                                                                                                                                                                                          | —         |

## Run plan (2026-12-06)

Starts on `1d5e412` (bug round 4 done, review 4 at 7/10). Three agents work in parallel, split by
package so their files rarely overlap. The coordinator gates and commits each task in turn; a
later task rebases onto the earlier commits. TASK-133 is split: its small half (motion and
presence colours) runs now, the phone half after TASK-132, because both edit the phone chrome.

| Task      | Guideline v2                                                                                       | Also fixes (review 4 polish list)                                                                                                                                                                                                                                                                                                                                                                                                         | Main packages                  | Agent                 |
| --------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | --------------------- |
| TASK-131  | §3 canvas objects; §8 steps 2, 3, 8 (canvas parts)                                                 | Sections rotate; section titles small and faint; no section drop-target highlight; new section title not opened for editing; no multi-select union box; lock badge; default text small                                                                                                                                                                                                                                                    | `konva`, `export`, `editor`    | OpenCode              |
| TASK-132  | §4 chrome; §8 steps 4, 5, 6, 7, 9, 11; N17, N18 colour picker                                      | Toolbar buttons stay grey after insert; selection bar covers neighbours or sits mid-line on connectors; More menu covers the selection; Fit menu at the window edge; copy consistency ("Sticky note", "Colour", "Search board", "Close board files"); Search closes on pick and Back chip stays; two buttons named "More"; recent colours shared across boards; imported boards keep the source title; phone tap opens the full inspector | `react`, `apps/demo`           | Codex                 |
| TASK-133a | §6 motion and reduced motion; §9.1 presence from `presence.2`; §3.6 presence clamping and stacking | —                                                                                                                                                                                                                                                                                                                                                                                                                                         | `react/ui/styles.ts`, presence | Antigravity           |
| TASK-133b | §5 phone and tablet; §8 step 10                                                                    | —                                                                                                                                                                                                                                                                                                                                                                                                                                         | phone chrome                   | Codex, after TASK-132 |
| Later     | N15 obstacle-avoiding connector routing                                                            | —                                                                                                                                                                                                                                                                                                                                                                                                                                         | `editor`                       | polish round 2        |

Rules: each change follows its §8 acceptance gate; desktop (1440 × 900) and phone (390 × 844)
screenshots before and after; a browser test that drives real input for every behaviour change;
canvas pixel reads poll (`expect.poll`); mutation-test each behaviour; full gate with no
`--retries`; colours and sizes only from `@blanco/theme`. TASK-131 also passes the 10,000-object
frame-time check (`tools/perf`, A-09). Deliver a patch against current `main` plus a report in
`docs/tasks/reports/`. No commits.

## Status (2026-12-08)

All four tasks are on `main`: TASK-132 (`b78f7fc`), TASK-133a (`c503b47`), TASK-133b (`daf1d4a`) and
TASK-131 (`fa703a2`, PR #4). TASK-131 moved to the pull request flow: OpenCode implemented it,
Codex integrated it after OpenCode ran out of quota, and it passed two fix rounds. The hands-on
review below closes the round.

## Hands-on reviewer checklist

The review that closes this round re-scores Blanco against Miro and FigJam (Chromium, 1440 × 900
and 390 × 844, real mouse, keyboard and touch emulation). In addition to the guideline v2 §8
gates and the open review 4 items, it checks:

- **Long pen stroke.** Draw a stroke of several seconds on the 10,000-object fixture: the live
  stroke keeps up with the pointer, and pan stays smooth after it is committed. Record the
  stroke's stored point count.
- **Pen tap.** A single tap with Pen active leaves a dot (Miro and FigJam do), or the report
  states that it creates nothing.
- **Large PNG export.** Export a board whose PNG is wide but under 16,384 px per side, at the
  largest scale offered. Safari and iOS limit a canvas by area (about 16.7 million pixels; not
  verified here), so note whether the export succeeds or names the limit. Physical Safari is not
  verified on Chromium.
- **Remote drag in progress.** With two editors on a shared board, one drags a sticky without
  releasing: say whether the other sees the object move, a presence hint, or nothing until
  release. Only the release may create a transaction (hard rule 6).
- **Sticky shadows at full detail.** Pan a dense area of stickies at 100% and compare smoothness
  with compact detail.
- **Frame-time budget (A-09) on real hardware.** On friday's headless Chromium both `main` and
  TASK-131 miss the p95 budgets (desktop 83 ms against 20 ms, phone 83 ms against 33 ms), and
  the frame intervals come in whole 16.7 ms steps. Pan the 10,000-object fixture on a machine
  with a GPU and record p50 and p95 per viewport.
- **TASK-131 leftovers.** Frame titles are painted on the overlay, so they show above objects
  that overlap the title band. The §3.3 hover title colour (`text.primary`) is missing. The top
  32 px of an empty frame interior still selects the frame instead of starting a marquee (same as
  before TASK-131).
- **TASK-133b leftovers.** In phone More tools, the Undo tile touches the "Snap to grid" row, and
  the disabled Redo has no tile fill, so the history row looks uneven.

## Polish round 2 (planned)

Starts after the hands-on review. Same rules as round 1.

| Item                | Change                                                                                                                                                                                                                                                                                                                                                                             | Packages                         |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| N15                 | Obstacle-avoiding connector routing                                                                                                                                                                                                                                                                                                                                                | `editor`                         |
| Pen point thinning  | The pen stores every pointer-move point (`packages/react/src/chrome-actions.ts`, `penTool`). Thin the stroke once on commit with a pure, unit-tested function in `packages/geometry` (distance threshold or Ramer–Douglas–Peucker in canvas units, independent of zoom), so one gesture is still one transaction with fewer points. Canvas and SVG output must still match (§3.2). | `geometry`, `react`              |
| Pen live preview    | The preview rebuilds the whole point list on every move, so a long stroke costs quadratic time. Append to the preview incrementally.                                                                                                                                                                                                                                               | `react`, `konva`                 |
| Pen tap             | A tap with Pen creates nothing today (a stroke needs two distinct points). A tap leaves a round dot, as in Miro and FigJam; exported as the dot path TASK-131 added.                                                                                                                                                                                                               | `react`, `export`                |
| PNG area limit      | `packages/export/src/png.ts` checks 16,384 px per side only. Also check total area against the strictest supported browser, or render in tiles, and name the limit in the export dialog before the user exports.                                                                                                                                                                   | `export`, `apps/demo`            |
| Camera-timed tests  | `motion-presence-task133a.test.ts:81` samples pixels 50 ms into the Fit animation and failed once on CI (PR #4; passes 40/40 on friday). Wait on the camera's animation progress instead of a fixed clock step. Add a shared e2e helper that projects an object through the camera, so tests click objects rather than fixed coordinates.                                          | `apps/demo` e2e                  |
| Remote drag preview | Depending on the reviewer's finding: show another member's in-progress drag through presence (never the transaction stream), throttled and expiring, so collaborators see motion before the commit.                                                                                                                                                                                | `shared-client`, `konva`, server |

Source for the pen, export and drag items: the Konva sandbox examples (Free Drawing, Canvas
Editor, Multiplayer Whiteboard, Infinite Canvas, Window Frame Designer; `konvajs/site`,
`content/docs/sandbox/`), reviewed 2026-12-07. Blanco's wheel zoom, grid layers and transaction
model already go beyond those examples; nothing there replaces them.
