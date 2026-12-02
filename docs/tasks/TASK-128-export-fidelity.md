# TASK-128: export fidelity, canvas and export match (bug round 1; E-06, D-02)

Read `docs/tasks/BUG-ROUND-1.md` (the test rule; here the "real" check is rendering the exported
file and comparing pixels), the export requirements in `docs/specs/` (E-06, D-02; search the
index), and `packages/export`.

Repro (build `5245901`): a board with a rectangle, a section and stickies; Export → SVG first
shows "core.section (aebd64b9-…) · No vector exporter" with a raw ID; after "Export with
placeholders" the rectangle is solid black (its `<rect>` has no `fill`, so SVG paints black) with
its label invisible, and the grey section placeholder covers a sticky; PNG fails the same way and
no file downloads.

## Work

1. Every core shape has a faithful vector exporter (rectangle, ellipse, diamond, text, sticky,
   section, connector, freehand, image): explicit `fill` and `stroke` from the same values the
   canvas uses (including `null` fill as transparent, and TASK-123's custom colours, patterns and
   opacity if landed), labels visible and positioned as on canvas, z-order as on canvas (sections
   behind their contents).
2. Placeholders only for plugin objects without an exporter; messages name the object by its
   display name and type, never an internal ID.
3. PNG export downloads a file and matches the SVG.
4. The export panel uses the component vocabulary (buttons, labels), not browser defaults.

Write: `packages/export`, `packages/konva` only if a shared paint value must move to a common
place, `packages/react` and `apps/demo/src` only for the export panel UI and messages, new tests
named `export-fidelity-*.test.ts` and `apps/demo/e2e/export-fidelity.test.ts`. Never check out,
restore or stash any file.

## Tests

- Render the exported SVG (in the browser) and the canvas for the same board and compare sampled
  pixels for each core shape's fill, stroke and label; a rectangle with no fill is transparent,
  not black.
- A board with a section and a sticky inside: the sticky is visible in the export.
- PNG export downloads a non-empty image with the same content.
- No raw ID in any export message.
- Each fails on `5245901` (say so). Mutations: drop the explicit fill; draw sections after
  contents. Each must fail.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: the canvas and the rendered SVG side by side for the review's board.

## Report

`docs/tasks/reports/TASK-128-codex.md`, Prettier-formatted, with the file list.
