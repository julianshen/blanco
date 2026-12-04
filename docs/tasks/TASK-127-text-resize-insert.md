# TASK-127: desktop Text tool, resize and rotate handles, sensible inserts (bug round 1; G-17, guide p6)

Read `docs/tasks/BUG-ROUND-1.md` (the test rule), guide page 6, `docs/specs/guide-backlog.md`
row G-17, and hard rules 6 and 12 (every drag has a non-drag alternative: the inspector's
Position and size fields already are one).

Repros (build `5245901`, 1440 × 900): (a) choose Text, click or drag on the canvas: nothing is
created, and while the tool is active clicks on objects are swallowed (works on phone);
(b) select any object and drag a corner: it moves instead of resizing (Konva reports no
Transformer); (c) dock Sticky and Shape insert at an automatic position that can overlap an
existing object; (d) a new section is 800 × 600, covers content and shows no title on canvas.

## Work

1. Text tool: click places a text block sized to content with the caret ready; drag sets the
   wrapping width (guide p6); Enter on a selected text block edits it; after committing, return
   to Select (G-05 single-use); IME keeps Enter and Escape (hard rule 7).
2. Resize and rotate handles on the selected object(s): corner and edge handles at fixed screen
   size (8 × 8 visual, 12 px mouse hit, 44 touch), a rotate handle; Shift keeps aspect ratio; one
   gesture is one transaction and previews stay out of history (hard rule 6); snapping (TASK-117)
   applies; locked objects show no handles.
3. Inserts from the dock: place at the view centre, offset to the first free spot so a new object
   never fully covers an existing one; duplicates offset by 24 units. New section: a sensible
   default (for example 480 × 320) with its title shown on canvas.

Write: `packages/editor`, `packages/konva`, `packages/react` (canvas text tool and handles only;
not the selection bar, outline or phone sheet), `packages/rules` (section default only), new tests
named `text-tool-*.test.ts(x)`, `resize-*.test.ts(x)`, `insert-*.test.ts` and matching
`apps/demo/e2e/` files. Codex works on connectors (TASK-126) in `packages/konva` and
`packages/editor` too: keep to the text tool, transformer and insert-placement code paths and
name the functions you changed. Never check out, restore or stash any file.

## Tests (pointer driven; cite G-17, hard rules 6, 7, 12)

- Text: click on canvas creates a text block with focus; type; Escape selects it; tool returns to
  Select; drag sets the width.
- Drag a corner handle: the object resizes in one transaction; Shift keeps aspect; rotate handle
  rotates; handles keep screen size at 50% and 200% zoom.
- Insert a sticky when one is at the view centre: the new one does not overlap it.
- New section shows its title on canvas.
- Each fails on `5245901` (say so). Mutations: scale handles with zoom; commit on every move.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: a text block being typed, a selected sticky with handles mid-resize, two inserted
stickies side by side.

## Report

`docs/tasks/reports/TASK-127-opencode.md`, Prettier-formatted, with the file list.
