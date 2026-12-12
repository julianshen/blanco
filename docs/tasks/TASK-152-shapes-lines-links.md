# TASK-152: More shapes and line tools, links on objects (R3-E)

Polish round 3 (`POLISH-ROUND-3.md`), task R3-E, phase 3.

- **Base:** `main` at `6c90d3b` (R3-D merged). **Branch:** `task/152`. **Report:** `docs/tasks/reports/TASK-152-codex.md`.
- **Agent:** Codex.
- **Order:** do the items in the order below; they are ordered by priority. Commit each numbered item on its own, with its tests, once it passes. If your quota is about to run out, stop at a commit boundary and reply `PARTIAL`. Do not stop at a checkpoint for any other reason.

Read first:

- X-08 and X-09 in the "Competitor gaps" section of `docs/specs/guide-backlog.md`;
- the owner decision on X-09 in `POLISH-ROUND-3.md` (links cover URLs and sections or objects on the same board; links to other boards wait for a shared board list);
- E-02, E-03, E-04 and E-06 in `docs/specs/product.md`; P-05 and the export requirements; Q-03 and Q-06 in the quality spec;
- `CLAUDE.md` on `contracts-draft` (a declaration change needs the matching schema change in the same commit) and hard rules 10 and 11;
- `packages/rules/src/core/shapes.ts` (how `core.rect`, `core.ellipse` and `core.diamond` are declared, validated, defaulted and exported), `packages/rules/src/core/rules.ts` (connector `route` and arrows), the Shapes menu in `packages/react/src/`, the connector tool, `selection-bar.tsx`, `docs/design/design-system.md` (toolbar, selection bar, Copy table) and `docs/design/tokens.json`.

## Scope fence

This is the last task in round 3 and nothing runs in parallel. Keep to shapes, the connector tool's presets and links. Every board change goes through `editor.execute` with an existing or new `core.*` command; a new command lands in `packages/editor` with unit tests first, in its own commit. The server must revalidate every new property (hard rule 10). Any new node type or property gets its `contracts-draft` schema change in the same commit, and `verify.test.ts` must pass.

## Work, in this order

### 1. X-08: four new shapes

- **Shapes:** triangle, star (5 points), callout (a rounded speech bubble with a tail at the bottom left `[draft]`) and block arrow (pointing right; rotation turns it). Add them as `core.*` node types beside `core.rect`, `core.ellipse` and `core.diamond`, with the same props (fill, stroke, fill opacity and pattern, label text), the same defaults, the same validation (including an allowed-key list like the other shapes), migration stub, and the same label editing.
- **Geometry.** Hit testing, selection bounds, connector ports and label boxes follow each outline: a click in a triangle's empty corner does not hit it; connectors attach to the visible edge; the label sits inside the shape's usable area (for the callout, above the tail; for the arrow, inside the shaft and head). Put the outline math in `geometry` with unit tests, and use it for the canvas, hit testing and export so they cannot disagree.
- **Everywhere a shape appears:** the Shapes menu (desktop and phone, 44 px targets on phone), the palette rows, quick-add (X-11), placement colours (X-15), the inspector, copy and paste, SVG and PNG export (extend the export fidelity tests), the section outline's type icons, and the 10k fixture's type list if it enumerates shapes.

### 2. X-08: line tools

- The Shapes menu gains three line entries that arm the connector tool with a preset: **Line** (straight, no arrowheads), **Arrow** (straight, end arrow) and **Elbow arrow** (elbow route, end arrow), using the existing `route`, `startArrow` and `endArrow` props. No new edge type.
- A line can start and end on empty canvas (free endpoints) as well as on objects, as connectors already allow. The preset stays armed for the next line until Escape or another tool, like the connector tool today.
- Each entry has a palette row; the plain connector shortcut (C) is unchanged.

### 3. X-09: links on objects

- **Model.** A `link` property on the core object types (sticky, text, the seven shapes, section, image) `[draft name]`, either a URL (`{ kind: "url", href }`) or a same-board target (`{ kind: "node", id }`). Plugins' own types are not linkable in this task. Validate in `rules` (so the server revalidates): URLs must be `http:`, `https:` or `mailto:` and at most 2,048 characters `[draft]`; `javascript:`, `data:` and anything else is rejected. A node target must be another node on the same board.
- **Set and remove.** Alt+Ctrl/Cmd+K (check it is free on Windows, Linux and macOS and not taken by the browser), a "Link…" button in the selection bar, a context-menu item and a palette row open a small link popover: a URL field, or "Link to object…" which lets the user pick a section or object from a searchable list (reuse the section outline or the "Connect to…" picker; no pointer-only path). "Remove link" clears it. One change is one transaction. Viewers cannot set links.
- **Show.** A linked object shows a small link icon at its top-right corner on the canvas (theme token sizes and colours, readable at every zoom; not on the phone canvas if it crowds small objects, but the selection bar still shows the link). Hovering the icon or the selection bar's link shows the destination: the URL's host and path, or the target object's label.
- **Open.** Clicking the icon, or "Open link" in the selection bar or context menu, opens a URL in a new tab with `noopener,noreferrer`, and for a node target selects the target and reveals it with `revealAxis`. Enter on a focused linked object does not open the link (Enter still edits); the keyboard path is the selection bar's "Open link". A link to a deleted object shows "Linked object was removed" and does nothing else.
- **Copy and paste, duplicate, templates.** Duplicating or pasting a set of objects that contains both the source and the target remaps the node link to the copy (as E-06 remaps internal IDs). A node link whose target is outside the copied set keeps pointing at the original if it is on this board; on another board it is dropped `[draft; write it down]`.
- **Export.** SVG export wraps a URL-linked object in an `<a href>` with the same URL; node links and the icon are not exported `[draft]`. PNG has no link. Unknown props survive as before (hard rule 11).

## Tests

- **Unit tests** for the pure parts: each new outline (contains, bounds, ports, label box, rotation); the line presets; link validation (allowed and rejected schemes, length, node targets, plugin types rejected); link remapping on duplicate and paste; SVG export of a URL link and escaping of the `href`.
- **Browser tests** in `apps/demo/e2e/shapes-links-task152.test.ts`, driving real mouse, keyboard and touch input:
  - each new shape from the Shapes menu by click and by drag; a click in a triangle's empty corner selects nothing; a connector attaches to a star's point; label editing in the callout;
  - Line, Arrow and Elbow arrow from the menu draw the right route and arrowheads, between two objects and from empty canvas;
  - Alt+Ctrl/Cmd+K on a sticky, type a URL, Enter: the icon appears; clicking it opens a new tab with that URL (catch the popup; do not leave the test origin); a `javascript:` URL is refused with the message from the Copy table;
  - link a sticky to a section through "Link to object…" with the keyboard only; "Open link" selects and reveals the section; delete the section and the link reports it was removed;
  - duplicate a sticky and its linked target together: the copy links to the copy; one undo step for setting a link;
  - phone 390 × 844: the new shapes in the Shapes sheet with 44 px rows, and Open link from the selection bar;
  - shared suite: a link set by one client reaches the second, and the server rejects a `javascript:` link sent directly.
- **Each new browser test fails on `6c90d3b`.** Say so per test.
- **Mutations:** for each item, revert it alone and name the test that fails. Save each diff next to its log.
- **Run all three browser suites on friday** with their configured workers and no retries (worktree `~/prj/t152a`, delete only that). Record the tested SHA at the top of each log, including the `npm run check` log.
- If you change an existing test, list it with the reason, and keep its assertions and inputs; add a new case rather than changing a gesture.

## Rules

- Colours and sizes come only from `@blanco/theme`. New copy goes in the Copy table. Shortcut labels come from one place (`chrome-actions.ts` / `board-shortcuts.ts`).
- No module-level mutable state (hard rule 3); every listener returns a cleanup (hard rule 4). Public types never mention Konva (hard rule 2). Identity is a stable ID (hard rule 5); a node link stores the target's ID.
- Add feature entries to `.claude/feature-map.yaml` for the new shapes, the line tools and links.
- Commit on `task/152` only. Never push.

## Done when

- `npm run check` passes, including `contracts-draft/verify.test.ts`.
- The new tests pass on the branch and fail on `6c90d3b`.
- All three browser suites pass.
- The report has before and after screenshots, desktop 1440 × 900: the Shapes menu with the new shapes and lines, one of each new shape with a label on the canvas, the three line kinds, the link popover with a URL and with "Link to object…", a linked sticky with its icon and hover destination, the selection bar with Open link, an exported SVG opened in the browser with the link; phone 390 × 844: the Shapes sheet and the selection bar with Open link.

Reply `DONE task/152 <sha>`, or `PARTIAL task/152 <sha>` with the items left.
