# TASK-125: canvas objects visual quality (design review 2026-12-02; R-28; guide p6)

From the independent design review (see TASK-124 for context). Canvas objects are where Blanco
looks least like Miro and FigJam. Values are design values; add tokens with `source: proposed`
and regenerate the theme where needed. Canvas and SVG/PNG export must match.

1. Stickies look like paper: no border; a new `shadow.sticky` (about
   `0 1px 2px rgba(41,39,53,.10), 0 6px 12px -4px rgba(41,39,53,.12)`); `radius.sm`; text in the
   `note` role (16/24) with `sticky.padding` 16 (TASK-121 layout). Export draws the same shadow
   or a faithful SVG filter.
2. Selection: a 1.5 screen-px outline in `action.primary`, offset 1 to 2 px outward from the
   object; four 8 × 8 corner handles, white fill, 1.5 px `action.primary` stroke, radius 2, at
   fixed screen size (guide p3 "Screen vs. canvas", p6); hit areas stay at screen size (44 on
   touch). Multi-selection keeps one bounding outline plus thin per-object outlines.
3. Frames: fill `surface.panel` with a 1 px `border.subtle`; the title outside, 6 to 8 px above
   the top-left corner, 12/500 in `text.secondary`, at screen size, never covered by content.
4. Lines grid: minor lines every 16 units at reduced opacity and a stronger major line every 5
   cells; the thinning rule from TASK-117 still applies.

Write: `packages/konva`, `packages/export`, `docs/design/tokens.json` and generated theme,
`docs/design/design-system.md`, new tests named `canvas-quality-*.test.ts`, existing pixel or
geometry assertions only where the look legitimately changed (list them). Never check out,
restore or stash any file.

## Tests

- A sticky renders with no border stroke and with the shadow on canvas and in SVG.
- Selection handles are 8 × 8 screen px at 50%, 100% and 200% zoom.
- A frame title sits above the frame and is not covered by a sticky placed at its corner.
- Lines grid draws a major line every 5 cells.
- Perf: the existing pan budgets still pass on the 10,000-object fixture (report numbers).
- Mutations: scale handles with zoom; draw the frame title inside. Each must fail.

`VITEST_MAX_WORKERS=3 npm run check`, all browser suites and the pan perf case (disposable copy on
other ports). Screenshots at 1100: stickies in several colours, a selected sticky with handles, a
frame with its title, the lines grid.

## Report

`docs/tasks/reports/TASK-125-<agent>.md`, Prettier-formatted, with the file list.
