# Merge brief: Blanco Design Guideline v2 (final)

Four blind judges (two Claude, one Gemini via Antigravity, one DeepSeek) all picked
`version-claude.md` (labelled Y) over `version-codex.md` (X), and all four recommended a merge
with Y as the base. Their verdicts are in `docs/design/proposals/reviews/`. The owner asked
(2026-12-02) that every review comment be applied where needed.

Write `docs/design/proposals/guideline-v2-merged.md`. Start from `version-claude.md`; keep its
structure (sections 1 to 9). Keep it as close to the brief's length (about 2,500 words plus
tables) as the added material allows. Do not edit any other file and do not commit.

## Take from `version-codex.md` (X)

1. Popup placement order: reserve safe insets, top groups, dock, history, zoom and the open
   panel; measure after reflow; try above, below and opposite positions with 8 px clearance;
   then fall back to one sheet or dialog; smallest camera move to keep the selection visible;
   focus return. Merge it into Y's zone model (section 4).
2. The custom-fill ink rules: composite opacity over the real backing, pick the stronger of
   `text.primary` and `text.onPrimary` when it passes, otherwise `text.onCustomLight`
   (#000000); opaque contrast patches behind labels over hatch or transparent export; the same
   rules in canvas, DOM editing and SVG/PNG. Add a concrete `contrast.text` pair for
   `text.onCustomLight` so `tools/design/contrast.test.js` still passes, and a unit test for the
   fallback.
3. Selection with white flanks on both sides (keep Y's halo and outside ring).
4. Hit bands of 24 px (mouse) and 44 px (touch) for connectors and pen strokes, replacing Y's
   4/12 px; overlapping hit targets are scoped to the object's own box and ambiguous cases go to
   Position and size or a named port list.
5. Presence label rules: edge clamping, stacking and overflow.
6. Phone "Editing on phone" and "Input parity": a full-height editor below 480 px viewport
   height, Done pinned above the keyboard, drafts, object ID, selection and zoom kept through IME
   composition, keyboard dismissal and rotation; text inputs and IME consume their keys before
   the shortcut sheet.
7. Grid density: double the displayed interval when the projected gap drops below 12 px, for
   both Y's minor and major lines.
8. Empty state collapses while a tool menu or sheet is open.
9. The acceptance-gate column in the implementation order (section 8).

## Fix in Y (the base)

1. Keep the 2 px underline (or another non-colour cue) on the active dock tool; the tint alone
   is about 1.1:1 and would show state by colour only (WCAG 1.4.1).
2. Frame boundary: use `border.strong` (or another value at ≥ 3:1 against `surface.canvas`);
   `border.default` is about 1.3:1. Frame titles stay **outside** the frame at screen size
   (majority of judges); state that export draws them at 100% and that they never scale below
   readable size.
3. Export panel location: `apps/demo/src/board-files.tsx` holds the panel (and its native
   `<select>`); `apps/demo/src/index.tsx` and `shared-board.tsx` hold menu entries. Fix step 12.
4. Phone More tools tiles are `surface.sunken`, no border (as shipped in TASK-124a, commit
   `5d4a068`), not transparent.
5. Token names: `dock.heightTouch` and `port.hit` take the `size.` prefix; every new colour token
   is six-digit hex or, if `rgba()` is kept, say which test changes and how.
6. P2 and section 4.9: make "Add a sticky" an explicit exception to "one filled purple button";
   reconcile P2 with the save-state dot in section 4.2.
7. Performance at 10,000 objects: draw sticky and image shadows only at the full detail level
   (`packages/konva/src/painters.ts` already distinguishes full and placeholder detail), set
   `shadowForStrokeEnabled: false`, consider caching, and add a frame-time acceptance check on
   the 10,000-object fixture to the implementation order.
8. Pen smoothing: either drop `tension: 0.35` or specify the matching curve for SVG export so
   canvas and export agree.
9. Correct the green-sticky claim and the frame screenshot description the DeepSeek judge
   flagged (see its verdict).
10. Inspector: keep Y's main rule (do not reopen for the same object; cards and plugin objects
    auto-open per product p7) and leave the session-wide suppression in section 9 as a proposed
    relaxation.

## Also

- Keep section 9 (proposed relaxations) separate and add any new relaxation there.
- End with a short "Review changes applied" list mapping each item above to where it landed.
- Mark touch, safe-area, on-screen keyboard and IME behaviour on phones as not verified.
