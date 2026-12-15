# TASK-163: Phone add dots stay on their own side (R5-A)

Polish round 5, finding F1 of hands-on review 8 (`reports/REVIEW-8-hands-on.md`). In that review, WebKit with the iPhone 15 preset resized a sticky near the right edge of the screen. Afterwards, "Add sticky to the right" sat above the sticky and "Add sticky below" sat to its left. A dot's position should tell the user where the new sticky will go.

- **Base:** `main` at `42de27f`. **Branch:** `task/163`. **Report:** `docs/tasks/reports/TASK-163-<agent>.md`.

## The problem

In `packages/react/src/quick-add.tsx:173-182` (phone only), when a dot's preferred rectangle is blocked, `freePlace(area, preferred, occupied)` returns the nearest free rectangle in any direction. A dot whose own side is off screen, or covered by the selection bar, therefore moves to a different side.

Reproduce at 393 × 659 with touch:

1. Add a sticky.
2. Drag it so it covers about x 115–332 and y 283–518.
3. Read the four `data-blanco-quick-add` buttons' rectangles.

## What to do

- **Keep each dot on its own side.** A dot may slide along its side, or move further out from the object on that side. It must never sit beyond a different edge of the object. Concretely:
  - "right" stays entirely right of the object's right edge, and "left" entirely left of the left edge;
  - "above" stays entirely above the top edge, and "below" entirely below the bottom edge.
- **Hide a dot that has no legal place** on its own side inside the workspace (`usePhoneWorkspace`), clear of the occupied areas. Don't move it elsewhere. The other ways to add an object stay as they are.
- **Desktop does not change.** On desktop, the ¾-along-the-side position (`SIDE_FRACTION`) is by design and is not part of this task.
- Keep the existing guarantees from TASK-162:
  - 44 px targets;
  - clear of the corner handles and the link marker;
  - inside the workspace.

## Tests

Write a browser test at 390 × 844 with touch input. It must fail on `42de27f` and be mutation-tested.

- With the sticky near the right edge, as in the reproduction, no dot sits on the wrong side. A dot that can't fit on its side is absent.
- With a sticky in the middle of the screen, all four dots are present, each on its own side, with 44 px targets.
- Tapping each visible dot adds a sticky on that dot's side, as the existing behaviour does.

## Evidence

- Phone screenshots (390 × 844) of the reproduction case, before and after.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t163a`, and delete only that. Put the tested SHA at the top of each log.
- State plainly that touch on a real phone is not verified. The coordinator will also run it under WebKit.

## Rules

- Only `packages/react/src/quick-add.tsx` and its tests. If you need `phone-workspace.ts` or another file, say why in the report.
- Colours and sizes come only from `@blanco/theme`. The hard rules in `CLAUDE.md` apply.
- Commit on `task/163` only, and never push.

Reply `DONE task/163 <sha>` or `PARTIAL task/163 <sha>`.
