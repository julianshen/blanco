# TASK-179: Line and arrow styling (R6-D, B08)

Review 7 ballot item B08, scored 8 (claude-P3, opencode-P7; findings claude-03, opencode-03). Today a selected line or connector offers only Details and Delete in its bar. Details shows only endpoint type and x/y. There is no way to set stroke colour, width, dash or arrowheads.

- **Base:** `main` at `9a847a4`. **Branch:** `task/179`. **Report:** `docs/tasks/reports/TASK-179-<agent>.md`.

## What exists

- Connectors are `core.connector` edges. `props` already holds `route` (`straight` | `elbow`), `startArrow` and `endArrow` (`none` | `arrow`), `autoStart` and `autoEnd`.
- `packages/rules/src/core/rules.ts` accepts only those keys (`CONNECTOR_KEYS`) and rejects anything else. The server revalidates with the same rules (hard rule 10).
- Painting: `edgePaint` in `packages/konva/src/painters.ts` (always `border.strong`, width `space.1 / 2`), SVG export in `packages/export/src/svg.ts`, and the drag preview (`Preview.connector` in `packages/editor/src/contracts.ts`).
- Presets: `line-choices.ts` and `connector-gesture.ts` (Line, Arrow, Elbow arrow).
- The bar: `packages/react/src/selection-bar.tsx` (desktop) and the phone selection bar in `phone-toolbar.tsx`.

## Part A: model and rules

1. Add connector props for **stroke colour**, **stroke width** and **dash**. Pick names and value sets, and keep them small and closed:
   - colour from the same palette as shapes (`colour-field.tsx` and `shape-choices.ts`), stored the way shape fill is stored;
   - width as three named steps (for example thin, medium, thick), with pixel values from `@blanco/theme`. If you add tokens, edit `docs/design/tokens.json` and run `node tools/design/generate-theme.mjs`;
   - dash as `solid`, `dashed` or `dotted`.
2. A missing prop means today's look, so existing boards render unchanged and need no migration.
3. Extend `CONNECTOR_KEYS` and the validation in `rules.ts` with tests that reject bad values. Update the matching schema in `contracts-draft/` in the same commit (`verify.test.ts` must pass). Hard rule 11 still applies to unknown plugin edge types.
4. Changes go through `field.set` and `field.unset` on the edge, or a command that wraps them. One choice is one transaction.

## Part B: rendering and export

1. Konva painting, SVG export and PNG export all draw colour, width, dash and both arrowheads. The arrowhead scales with the stroke width and takes the stroke colour.
2. The drag and reattach preview shows the edge's current style.
3. The hit area stays usable for the thinnest width (`hitTolerance.mouse` and `hitTolerance.touch`).

## Part C: the bar

1. **Desktop.** When exactly one connector is selected, the bar shows: Colour, Width, Dash, Start arrow and End arrow, then Details and Delete. Use the existing popover and swatch patterns. Each control has an accessible name and shows the current value. With several connectors selected, show the shared value or a mixed state, and apply to all in one transaction.
2. **Placement.** The bar sits beside the line, not on top of it. Use the existing `useSelectionPlacement` obstacles so it doesn't cover the line's path, its endpoints or the dock. Measure that it doesn't overlap the line's bounding box for horizontal, vertical and diagonal lines.
3. **Phone.** Put the same choices in the connector's selection surface, as a sheet if the bar has no room. Every target is at least 44 × 44 (hard rule 12).
4. **Keyboard.** Every control works from the keyboard. Hard rule 12 (non-drag alternative) holds.
5. Read-only viewers don't see the style controls.
6. The command palette gets entries for the arrowhead toggles at least. List what you added.

## Tests and evidence

- Unit tests: rules validation, `edgePaint` output for each style, and SVG export output.
- Browser tests at 1440 × 900 and 390 × 844 that drive real input: draw a connector between two stickies, set colour, width, dash and both arrowheads, then check the painted result (Konva node attributes or the exported SVG) and that one undo reverts one choice. Check that the bar doesn't overlap the line's bounds. Each must fail on `9a847a4`.
- Screenshots: a styled straight arrow, a styled elbow arrow, the bar open beside a horizontal and a diagonal line, the phone sheet, and an exported PNG.
- Add a `.claude/feature-map.yaml` entry (or extend `board.connect`), and add the new strings to the Copy table in `docs/design/design-system.md`.

## Out of scope

Line labels, routing beyond straight and elbow, opacity, the phone "Cancel" wording in connector mode (B12) and marquee selection of lines.

## Rules

- No `--retries`, `test.skip` or `test.fixme`, and no larger timeouts. Inline lint and type overrides are switched off. The hard rules in `CLAUDE.md` apply.
- Read colours and sizes from `@blanco/theme`. Never copy a colour or size into a component.
- **Work on the Mac in your own worktree:**
  - create it with `git -C ~/prj/blanco fetch origin && git -C ~/prj/blanco worktree add ~/prj/blanco-t179 -b task/179 origin/main`, then `npm ci` inside it;
  - never edit or switch branches in `~/prj/blanco`;
  - delete only your own worktree.
- **Gate:**
  - Run `npm run check`.
  - If your shell cannot launch Chromium, write the browser tests, say so in the report, and reply `DONE`. The coordinator will have the browser suites run separately.
  - If you can launch it, run all three browser suites with no retries, only when port 4173 is free.
  - Put the tested SHA at the top of each log.
- Commit on `task/179` only, and never push.

Reply `DONE task/179 <sha>` or `PARTIAL task/179 <sha>`.
