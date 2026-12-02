# Design guideline competition: brief for both authors

The owner wants Blanco to look and feel as good as Miro and FigJam. Two authors each write a
complete, implementable **Blanco Design Guideline v2** from this same brief, independently. Other
agents then review them blind and pick the stronger one, or merge the best of both. Do not read
the other author's file.

## Inputs (read them; screenshots are images, open them)

- Current build screenshots: `/tmp/blanco-task120-evidence/*.png`,
  `/private/tmp/blanco-task119-evidence/outline-1440.png`,
  `/private/tmp/blanco-task117-evidence/grid-lines-1100.png`,
  `/private/tmp/blanco-task113-evidence/layout-tablet-800.png`,
  `/tmp/blanco-task116-evidence/*.png`, `/tmp/blanco-task122-evidence/*.png`,
  `/private/tmp/blanco-task123-evidence/*.png` (if present).
- The adopted Whiteboard UI Design Guide: `docs/design/guide/` (text in
  `whiteboard-ui-guide.txt`, pages `guide-pNN.png`).
- Current rules and values: `docs/design/design-system.md`, `docs/design/tokens.json`,
  `docs/design/screens.md`; spec mockups `docs/design/Blanco_Product_and_UX_Specification_EN-p07.png`
  and `-p08.png`; revisions R-14, R-15, R-16, R-27, R-28 in `docs/specs/revisions.md`.
- Two independent reviews of the current build (summarised here):
  - Design review: chrome layout is at Miro/FigJam level; canvas objects and panels are not.
    Stickies look like flat bordered boxes; selection has no handles; the inspector reads like an
    admin form; type weights are too heavy (600–700 everywhere); frames look like wireframes;
    purple overused; empty state looks like a modal; phone tiles boxy; Lines grid busy.
  - Hands-on review (4/10): plus panel collisions, no shortcut help, inspector reopening on every
    selection, export panel with browser-default controls.
- UX rules you may consult: run
  `python3 ~/.claude/skills/ui-ux-pro-max/scripts/search.py "<query>" --domain ux` (local, no
  network) for WCAG-backed guidance; ignore its generated palettes and fonts.

## Fixed constraints (owner decisions; do not change)

- Primary and selection colour stays Blanco purple (`action.primary` #6650c7); measured spec
  colours stay; Inter for Latin and Noto Sans TC for Traditional Chinese.
- Layout per R-28: floating board pill top-left, people and Share top-right, bottom-centre
  creation dock, undo bottom-left, zoom bottom-right, selection style bar; the right inspector
  auto-opens only for cards and plugin objects.
- Sticky palette: the 3 measured fills plus the 8 brighter fills added in TASK-123; custom colours
  allowed; swatch grid with the current colour named.
- Accessibility: WCAG 2.2 AA (4.5:1 text, 3:1 graphics, visible focus, focus not obscured, 44 px
  touch targets, a non-drag alternative for every drag), product spec Q-01 to Q-06.
- You may propose relaxing a constraint, but only in a separate clearly marked section with the
  reason; the main guideline must work within the constraints.

## Deliverable

One Markdown file, at most about 2,500 words plus tables:

- Claude: `docs/design/proposals/version-claude.md`
- Codex: `docs/design/proposals/version-codex.md`

It must contain:

1. Design principles (5 to 7), each with what it changes in Blanco.
2. A token table: every new or changed token (name, value, use), compatible with `tokens.json`
   naming; contrast pairs for any new colour.
3. Canvas objects: sticky, shape, text, frame, connector, pen, image, selection (outline,
   handles, hover, multi-select), presence cursors and remote selection: exact values.
4. Chrome components: board pill, dock, tool button states, menus, selection bar, inspector
   (property panel), outline, toasts, empty state, dialogs, export panel, shortcut sheet.
5. Phone and tablet specifics.
6. Motion: durations, easing, what animates, reduced-motion behaviour.
7. Five before/after descriptions tied to the current screenshots.
8. An implementation order (which changes give the biggest visual gain first) mapped to files or
   packages in this repo.

Write only your one file. Do not edit any other file and do not commit.
