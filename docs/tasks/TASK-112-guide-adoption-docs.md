# TASK-112: adopt the Whiteboard UI Design Guide in the design docs (new R-28)

On 2026-12-02 the owner supplied `docs/design/guide/` (the "Whiteboard UI Design Guide", 20
pages, with extracted text `whiteboard-ui-guide.txt`, page images `guide-pNN.png`, and the
source list `references.txt`) and ruled:

- **Palette:** keep Blanco's measured colours (purple `action.primary`, the measured stickies).
  Do not adopt the guide's green palette. Use the guide for structure, components, states,
  spacing and type sizes.
- **Layout:** adopt the guide's workspace layout (guide p1, p7, p8): no full-width header; a
  floating board pill top-left (board outline button, board name, save state); people and Share
  floating top-right; a horizontal creation dock at bottom centre (Select and Sticky in fixed
  positions, less frequent tools and Hand in More); Undo and Redo bottom-left; zoom (−, %, +,
  Fit) bottom-right; a style bar anchored to the selection (fill, type, align, More). **Keep the
  right inspector** for card and plugin fields (product p7 "Select a card to open the sidebar").
  This supersedes R-27 A's header layout; R-27 B, C and D stand.
- **Font:** keep Inter and Noto Sans TC (R-27 C). Use the guide's type sizes.
- **Scope:** everything in the guide, delivered over several rounds.

The guide's measurements are proposed defaults (guide p18); the spec PDFs still govern behaviour
except where an accepted revision says otherwise. Where the guide conflicts with the spec or a
hard rule in `CLAUDE.md`, the spec or rule wins: list each conflict.

## Work

1. `docs/specs/revisions.md`: add `R-28 Whiteboard guide adoption`, status `accepted` (owner,
   2026-12-02), with the four rulings above, citing guide pages; mark R-27 A as superseded by
   R-28 in R-27's entry and the index table.
2. `docs/design/design-system.md` and `docs/design/screens.md`: rewrite Shell, Tool rail (now the
   creation dock, R-16 grouping updated: dock order Select, Sticky, Text, Shape, Pen, Connector,
   Comment, More; Hand in More), Breakpoints (desktop ≥ 1024 dock bottom centre; tablet 600–1023
   avatar stack collapses to a People button, one panel at a time, 44 px controls; phone < 600:
   header with outline, title and Share; bottom dock Select, Sticky, Comment, More; Fit above the
   dock; More opens one labelled "More tools" sheet with tools and View settings), Components
   (tool button 20 px glyph in a 40 × 40 target with Default, Hover, Pressed, Selected, Keyboard
   focus, Unavailable states; primary and secondary buttons 40 px tall with 12 px side padding;
   menu rows 40 px; colour picker swatches with names and a check; status and notification
   messages with Undo), Spacing (4 px increments; 8 between related controls, 16 inside panels,
   24 between groups), Shape and elevation (8 px controls, 12 px panels, floating controls with a
   thin border and soft shadow, frames flat), Screen versus canvas (objects scale with zoom;
   toolbars, focus rings, handles and hit areas stay at screen size), and Canvas grid (guide p4).
   Keep each rule's spec, measured or proposed marker and cite the guide page.
3. `docs/design/tokens.json` (then `node tools/design/generate-theme.mjs`): `target.desktop`
   32 → 40; type roles `title` 18/24 semibold, `button` 14/20 semibold, `note` 16/24, `metadata`
   12/16 (keep existing roles that code uses; add or adjust, do not break); `canvas.grid` spacing
   16 canvas units, dot 1.5 px, line 1 px (use Blanco-palette neutrals, not the guide's greens,
   and record the choice); `sticky.size` 160, `sticky.padding` 16. Update contrast pairs if a
   colour changes.
4. A backlog: new `docs/specs/guide-backlog.md` listing every behaviour in the guide that Blanco
   does not have yet, one row each with an ID `G-01`…, guide page, the existing requirement IDs
   it touches (from `docs/specs/README.md`), the packages it changes (model, server, react,
   plugins), whether it changes a wire or storage contract, a size (S, M, L), and conflicts with
   the spec or hard rules. Cover at least: grid Dots/Lines/None and Snap to grid with per-person
   view preference and export behaviour (p4); board outline panel (p1, p7, p9); zoom menu with Fit
   board and Fit selection (p7); creation dock and single-use tools returning to Select (p1, p2,
   p5); selection style bar with fill, type, align and More (Duplicate, Move to frame, Connect
   to…) (p1, p5, p13); sticky 160 × 160 with creator footer and remote named carets (p6, p14);
   text block sizing (p6); shape defaults, fill None/Solid/Hatch and opacity (p6, p13); pen widths
   and colours (p6); connector click-to-click, ports, elbow routing, bends, labels, reverse,
   patterns, weights and markers (p10–p12); frames with Move to frame (p6); people menu, cursor
   fade, hide cursors, follow mode (p7, p16); numbered comment pins, Resolved filter and unread
   state (p7, p15); phone layouts and interactions (p8, p9); status notifications with Undo (p5);
   acceptance checks (p17). Mark what already exists, with evidence, instead of listing it.
5. `docs/specs/README.md`: add the guide and the backlog to the reading list.

Write only those files, `packages/theme/src` (generated) and `tools/design` if the generator
needs a new group. No component code. Never check out, restore or stash any file.

## Report

`docs/tasks/reports/TASK-112-codex.md`, Prettier-formatted: the conflicts found, the backlog
size by S/M/L, and `VITEST_MAX_WORKERS=3 npm run check`.
