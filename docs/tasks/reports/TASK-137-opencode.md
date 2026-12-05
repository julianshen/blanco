# TASK-137 select gesture, transforms and sections

Bug round 2 (owner ruling 2026-12-04), review IDs N2, N3, N5, N6, N7 and N13 from
`/private/tmp/blanco-rereview-evidence/REPORT.md`. Every regression test drives real Playwright
pointer and keyboard input on the rendered canvas and was shown failing on `8bcbeb7` before the
fix; each fix is mutation-tested. Connector code (TASK-138) and keyboard shortcut handling
(TASK-136) were left alone.

## Work

- **N2, multi-select.** The desktop select gesture (`createSelectTransformTool`, the tool the
  main board runs as `demo.drag`) gained: an empty-canvas drag that previews a marquee and
  selects what it touches (non-section objects on touch; a section joins only when the marquee
  fully encloses it, so grazing a frame does not grab it — FigJam's rule); Shift+click that adds
  or removes the pressed object; Shift+marquee that unions with the selection; and a
  multi-selection that moves as one gesture in one transaction — each node's pose is updated in
  its own parent space and committed as one `node.place` per object, one write, previews outside
  history. Clicking an object that is already part of a multi-selection keeps the selection and
  moves it; clicking a fresh object selects it alone.
- **N3, section members.** The root-only restriction on the move gesture is gone: members drag
  like any object, including out of their section (the drop releases them to the board).
- **N5, rotated shapes.** Root cause of the doubled-angle frame: the overlay computed handle
  positions in the node's parent frame (`poseCorners(localPose)` keeps the rotation) and then
  mapped them through `NodeRecord.world`, which already carries the node's own rotation — the
  frame rotated twice (45° → axis-aligned). The overlay now computes the outline and handles in
  the node's unrotated local frame and applies `rec.world` once, so the frame, the eight handles
  and the rotate handle match the shape at every angle, and the drawn handles hit and work
  (resize keeps the rotated opposite corner anchored; screen-fixed sizes verified at 50 %, 100 %
  and 200 % zoom by measuring the drawn handle's opaque overlay run and its white interior).
- **N6, adoption on drop.** Dropping a dragged object adopts it (G-19): the topmost unlocked
  section whose bounds contain the dropped centre takes it, with the world position preserved
  (`reparentPose` into the new parent's space, appended after the section's last child, one
  transaction). Dropping outside releases to the board the same way. The outline, search and
  section lists derive membership from `parentId`, so they agree with the canvas; the e2e test
  verifies the outline groups the adopted object. `adoptionTarget` never adopts into the dragged
  subtree, so dragging a section onto another cannot create a cycle.
- **N7, Move to frame free space.** `place()` in `frame-placement.ts` returned `{0,0}` whenever
  the converted position already fit the frame rectangle — even when it covered members. It now
  keeps the position only when it fits and intersects nothing; otherwise the row scan runs (and
  may still report "No free space inside this frame" through the command's availability).
- **N13, section titles.** Single-line `title` fields commit on Enter: the canvas text editor
  passes `enterCommits` for `field === "title"`, Enter (plain, not Ctrl/Cmd, not during IME)
  strips a trailing newline (from `insertText` or paste), flushes and closes. Ordinary multiline
  fields (sticky body, text body) keep their Enter behaviour, and IME composition still wins
  during composition (hard rule 7).

## Functions changed

- `packages/editor/src/select-transform.ts`: `createSelectTransformTool` — `onPointerDown`
  (shift toggle, marquee start, multi-move items), `onPointerMove` (marquee and multi previews),
  `onPointerUp` (marquee hit selection, multi-item commit, adoption and release), `movedItem`,
  `boundsLookup`; new pure helpers `marqueeSelection`, `adoptionTarget`,
  `worldTransformOfParent`; imports `key`/`siblings` from `object-command-data`.
- `packages/konva/src/stage.ts`: `draw()` — the transform overlay computes the outline and
  handles in the node's unrotated local frame (`localPose` with `r: 0`) so a rotated shape's
  frame matches the shape.
- `packages/editor/src/frame-placement.ts`: `place()` — the keep-position fast path now requires
  no intersection with the frame's members.
- `packages/react/src/text-input.ts`: `bindTextInput` — new `enterCommits` option; the Enter
  handler strips a trailing newline, flushes and closes.
- `packages/react/src/board.tsx`: `FieldEditor` passes `enterCommits: field === "title"`.

## Tests

New browser tests (`apps/demo/e2e`, real pointer/keyboard input): `multiselect.test.ts` (marquee
touch selection, partial-touch, Shift+click add/remove, Shift+marquee, multi-selection move as
one write), `section-gestures.test.ts` (member drag within, drag out releases, drop adopts with
world position preserved and the outline groups the adopted object), `rotated-transform.test.ts`
(outline matches a 20° and a 45° rotated shape by canvas-pixel sampling, drawn corner handle
resizes with the rotated projection, handle screen size at 50 %/100 %/200 % zoom),
`outline-move-to-frame.test.ts` (Move to frame lands free inside the frame via the outline menu),
`section-title.test.ts` (Enter commits, `insertText` newline is stripped).

New unit tests: `packages/editor/src/select-gesture.test.ts` (marquee touch/enclose rule,
adoption topmost/unlocked/subtree rules, parent-chain transform) and a `frames-panels-placement`
case for the covered-member re-placement. Updated: none of the existing assertions changed; the
new tests were shown failing on `8bcbeb7` (14 of 14 browser tests; failure log
`/tmp/blanco-task137-evidence/base-8bcbeb7-failures.txt`).

**Mutations, each killed by the tests:** marquee selects fully-enclosed objects only → the
partial-touch test fails; the move gesture restricted to root nodes → both member-drag tests
fail; the overlay frame drawn at the doubled angle (the original bug) → the 45° outline test
fails; adoption disabled → the drop-adopts test fails; `place()` keeping any inside position →
the N7 unit test fails; the trailing-newline strip removed → the title test fails (a newline
reaches the field through `insertText`).

## Re-review fix (rebased onto 4de51b8)

Every overlay/canvas pixel read in `rotated-transform.test.ts` now polls the observable
condition with `expect.poll` — the outline presence per corner, and the drawn handle's
white-interior run (poll presence first, then assert the 4–9 px range on the settled value) —
following the TASK-139 pattern; the absence checks run after the positive polls have passed, so
a redraw can no longer race a one-shot read. `rotated-transform.test.ts` passes 120/120 with
`--repeat-each=30 --workers=6`, and the doubled-angle mutation (dropping `r: 0` in `stage.ts`)
is still killed (both 45° outline repeats fail).

## Verification

`VITEST_MAX_WORKERS=3 npm run check` passed (156 files / 1,513 tests) and the browser suites on
ports 4520/4521 in a disposable copy of `4de51b8` (no retries): `e2e` 302 passed, `e2e:shared` 31,
`e2e:offline` 4. Screenshots in `/tmp/blanco-task137-evidence/`: `n2-marquee-mid-drag.png`,
`n2-multiselected.png`, `n3-member-mid-drag.png`, `n5-rotated-frame.png`, `n6-adopted.png`,
`n13-title-committed.png`. Not verified on physical devices; Chromium desktop only.

## Notes for the coordinator

- Marquee rule: non-section objects join on touch, sections only when fully enclosed. If the
  owner wants sections on touch, it is one condition in `marqueeSelection`.
- Multi-selection moves keep each node's parent (no bulk adoption); single-object drags adopt or
  release on drop.
- Adoption uses the dropped object's world centre and full section bounds (the section's canvas
  hit area stays the title strip, unchanged).
- `core.node.create` takes its parent from the view's group path, not from `input.parentId`; the
  new tests seed membership with `core.node.moveToFrame` for that reason.

## File list

New:

- `packages/editor/src/select-gesture.test.ts`
- `apps/demo/e2e/multiselect.test.ts`
- `apps/demo/e2e/section-gestures.test.ts`
- `apps/demo/e2e/rotated-transform.test.ts`
- `apps/demo/e2e/outline-move-to-frame.test.ts`
- `apps/demo/e2e/section-title.test.ts`

Modified:

- `packages/editor/src/select-transform.ts`
- `packages/editor/src/frame-placement.ts`
- `packages/editor/src/frames-panels-placement.test.ts`
- `packages/konva/src/stage.ts`
- `packages/react/src/text-input.ts`
- `packages/react/src/board.tsx`

No commit was made.
