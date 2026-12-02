# TASK-122: polish pass 2 (R-28; G-09, G-10) and canvas text wrapping

Screenshots from TASK-116, TASK-119 and TASK-120 show these remaining issues. Keep every
accessible name and behaviour unless listed.

1. Canvas text breaks inside words ("Overlappin / g note" on a 100-unit sticky). Wrap at word
   boundaries; break a single word only when it alone is wider than the line (then hyphenless
   break is fine). Chinese text wraps per character as today. Check Konva text settings in
   `packages/konva` and the SVG export in `packages/export` so both wrap the same way.
2. Board outline header: "Present" is a secondary button and "Close" a ghost icon button with a
   Lucide X and the accessible name "Close". Rows show name and type; move the raw "X 630, Y 120"
   coordinates out of the visible row (keep them in the accessible description if tests need them,
   or drop them).
3. The outline panel covers objects on the canvas: when it opens, pan the camera so the current
   selection (or the board's content when nothing is selected) is not hidden behind it, without
   recording history.
4. Phone More tools: "Insert image" gets an icon like the other entries.
5. Kanban board surface: the board title sits too close under the board pill; give the plugin
   surface top spacing that clears the floating groups. "Move to" uses the secondary button. The
   checklist uses a styled group (legend in the `label` role, no browser default fieldset frame).

Write: `packages/konva`, `packages/export` (text wrapping only), `packages/react/src`
(`section-list.tsx`, `board-sections.tsx`, `sections-styles.ts`, `phone-toolbar.tsx`,
`phone-styles.ts`, `ui/`), `plugins/kanban/src` (UI only), new tests named `polish2-*.test.ts(x)`,
existing assertions only where a name or role changed (list them). Codex changes the sticky
footer and defaults in TASK-121 in `packages/konva` and `packages/export` too: keep your edits to
the text-wrapping code path and say exactly which functions you changed. Never check out,
restore or stash any file.

## Tests (cite R-28, G-09, G-10, Q-03)

- A two-word label on a narrow sticky wraps between the words on canvas and in SVG export; a
  single long word still breaks; Chinese text wraps per character.
- Outline Close is an icon button named "Close"; rows do not show raw coordinates.
- Opening the outline keeps the selected object visible.
- Mutations: break mid-word again; leave the selection under the panel. Each must fail.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: the outline at 1440, the kanban board at 1100, phone More tools at 390, and the
wrapped two-word sticky.

## Report

`docs/tasks/reports/TASK-122-opencode.md`, Prettier-formatted, with the file list.
