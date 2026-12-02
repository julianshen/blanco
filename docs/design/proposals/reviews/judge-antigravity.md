# Blind Judging Verdict: Blanco Design Guideline v2

**Winner: Guideline Y** (78 / 90 weighted vs. 72 / 90 for Guideline X).

---

## 1. Score Table

| Criterion                              | Weight | Guideline X | Guideline Y | Notes                                                                                                                                                                                                                                                          |
| -------------------------------------- | ------ | ----------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visual ambition (Miro/FigJam quality)  | ×2     | 7 (14)      | 9 (18)      | Y eliminates purple/green noise, adds inverse dark toasts, outside frame titles, major/minor grid, icon-only selection bar, and a 2-column Export preview dialog. X keeps white toasts, 2 px dock underlines, and inside-band frame titles.                    |
| Fit to screenshot defects              | ×2     | 8 (16)      | 9 (18)      | Both fix stickies, handles, empty state, inspector wells, and phone tiles. Y also explicitly catches the `More` mouse-click focus ring, purple local `Export` button, green save pill, phone toast covering the action row, and `<fieldset>` checklist border. |
| Respect for fixed constraints          | ×1     | 9           | 9           | Both preserve `#6650c7`, measured colours, Inter/Noto Sans TC, R-28 layout, 3+8 sticky palette, and WCAG 2.2 AA. Y cleanly isolates 3 proposed relaxations in Section 9.                                                                                       |
| Implementability in this repo          | ×1     | 8           | 9           | All named files exist in both. Y gives separate Konva vs. CSS shadow tokens, exact `tokens.json` group structure, and a 14-step file-mapped rollout.                                                                                                           |
| Correctness                            | ×1     | 9           | 8           | All 5 tested X ratios and 14 tested Y ratios match the WCAG formula to 0.00. Y loses points for `1 screen px border.default` on Frames (~1.3:1 on canvas) and missing zoom-out minor-grid thinning.                                                            |
| Testability                            | ×1     | 8           | 9           | Y adds concrete `correction-to-check` regression gates (`fontWeight`, shared `ui/` form controls, contrast pairs) alongside exact numeric states.                                                                                                              |
| Risk (10k objects, export, IME, phone) | ×1     | 8           | 7           | X handles IME draft retention, overlapping hit-target routing, and export contrast patches better. Y introduces unmitigated Konva `shadowBlur` cost at 10k objects and Konva `tension: 0.35` without SVG spline parity.                                        |
| **Weighted Total**                     | **90** | **72**      | **78**      | **Guideline Y wins by 6 points.**                                                                                                                                                                                                                              |

---

## 2. Guideline X: Strongest Ideas & Biggest Weaknesses

### 3 Strongest Ideas

1. **Overlapping hit-target & port fallback rule (Section 3):** Gives resize/connector hit priority only within its own box, keeps visible selection on overlap, and routes ambiguous operations to `Position and size` or a named port list.
2. **Export & custom-fill contrast parity (Section 3):** Explicitly mandates `text.onCustomLight` (`#000000`) fallback for mid-tone custom fills, opaque 4 cu contrast patches behind labels over hatching or transparent exports, and identical wrapping across Konva, DOM, and SVG/PNG.
3. **IME & draft preservation (Sections 3, 4, 5):** Explicitly keeps drafts, object ID, selection, and zoom intact through IME composition, keyboard dismissal, and viewport rotation, and ensures text inputs/IME consume their own keys before the shortcut sheet.

### 3 Biggest Weaknesses

1. **Leaves several screenshot defects intact:** Does not remove the purple fill from local `Export`, leaves the green pill/underline ambiguity on dock tools, keeps neutral/white toasts that blend into chrome, and does not ban post-click mouse focus rings.
2. **Incomplete Konva shadow & token mapping:** Defines `shadow.sticky` only as a CSS string (`0 2px 5px rgba(41,39,53,0.12)`) with "Use cu for shadow geometry," without specifying Konva's `shadowBlur`/`shadowOffsetY`/`shadowOpacity` fields.
3. **Dense uniform Lines grid & conservative frame/selection-bar polish:** Keeps a single-tier 16 cu grid (`#ebe9f2`) rather than major/minor lines, puts frame titles inside a 36 cu band (less FigJam-like than outside labels), and omits a live preview in Export.

---

## 3. Guideline Y: Strongest Ideas & Biggest Weaknesses

### 3 Strongest Ideas

1. **Purple & weight discipline (P2, P3, Sections 2 & 4):** Removes the green save pill fill, turns local `Export` into a ghost button, drops the dock underline bar, restricts focus rings to `:focus-visible`, and enforces `400/500` weights below 18 px—directly transforming `notification-undo-1100.png` and `outline-1440.png`.
2. **Dark inverse toasts & phone zone discipline (2.1, 4.1, 4.9, 5):** Introduces `surface.inverse` (`#292735`) + `text.linkOnInverse` (`#c4b8ff`) for toasts/tooltips and defines non-overlapping zones so toasts sit 8 px above the dock/action bar instead of covering controls (`notification-undo-390.png`).
3. **Catching the live `text.secondary` sticky contrast bug (2.1, 3.1):** Proves `text.secondary` (`#676478`) fails 4.5:1 on `sticky.coral` (`2.74:1`) and `sticky.violet` (`2.79:1`) in current `packages/konva/src/painters.ts` (line 192) and switches the creator footer to `text.primary`, paired with `selection.halo` (`#ffffff`) for selection contrast.

### 3 Biggest Weaknesses

1. **Faint frame border (`1 screen px border.default` in 3.3):** `border.default` (`#d9d7e4`) against `surface.canvas` (`#f8f7fb`) is ~1.3:1, failing 3:1 for a functional/selectable boundary.
2. **Performance & export gaps on canvas objects:** Applying Konva `shadowBlur: 8` (`shadow.canvas.sticky`) and `20` (`shadow.canvas.stickyLift`) across up to 10,000 stickies/images without caching or `shadowForStrokeEnabled: false` is a major frame-rate risk; `tension: 0.35` on Pen strokes (3.5) has no matching spline specification for `packages/export/src/svg.ts`.
3. **Missing zoom-out thinning on `canvas.grid.lineMinor`:** Adds 16 cu minor lines (`#ecebf2`) and 64 cu major lines (`#e0dee9`), but omits interval doubling when zoomed out, risking moiré/aliasing at low zoom.

---

## 4. Contrast & Factual Verification

### Contrast Ratio Re-computation (WCAG 2.1/2.2 relative luminance)

All sampled pairs in both entries were recomputed from `docs/design/tokens.json` hex values and matched to `0.00`:

- **Guideline X:** `#ebe9f2` / `#f8f7fb` = **1.13:1**; `#292735` / `#e8e6ef` = **11.84:1**; `#676478` / `#e8e6ef` = **4.63:1**; `#78778c` / `#e8e6ef` = **3.53:1**; `#6650c7` / `#e8e6ef` = **4.81:1**.
- **Guideline Y:** `#ffffff` / `#292735` = **14.62:1**; `#c4b8ff` / `#292735` = **8.11:1**; `#858398` / `#ffffff` = **3.69:1**; `#858398` / `#f8f7fb` = **3.46:1**; `#858398` / `#eeeef3` = **3.19:1**; `#6650c7` / `#ffffff` = **5.94:1**; `#292735` / `#ff9695` = **7.00:1**; `#292735` / `#fff0b3` = **12.79:1**; `#676478` / `#ff9695` = **2.74:1**; `#676478` / `#c6a5ff` = **2.79:1**; `#6650c7` / `#ff9695` = **2.84:1**; `#6650c7` / `#c6a5ff` = **2.89:1**; `#6650c7` / `#292735` = **2.46:1**; `#6650c7` / `#eee9ff` = **5.01:1**.

### Factual Errors & Discrepancies with Evidence

1. **Both entries — file checks:** Every named repo file (`packages/konva/src/painters.ts`, `grid-layer.ts`, `text-wrap.ts`, `fill-style.ts`, `presence-overlay.ts`, `stage.ts`, `hit-test.ts`, `packages/react/src/ui/{button,menu,tooltip,popover,dialog}.tsx`, `chrome-actions.ts`, `board-shortcuts.ts`, `apps/demo/src/board-files.tsx`, `apps/demo/src/index.tsx`, etc.) exists in the repo.
2. **Guideline Y — Export dialog file location (Section 8, step 12):** Names `apps/demo/src/index.tsx` as the export entry, omitting `apps/demo/src/board-files.tsx` (which holds the export dialog UI) and `apps/demo/src/shared-board.tsx` (line 379, which also has `"Export PNG or SVG"`).
3. **Guideline Y — Minor P2 vs. 4.9 contradiction:** P2 states `"Share (or a dialog's confirm) is the only filled purple button"`, while Section 4.9 specifies **Add a sticky** in the Empty state as `filled action.primary`.
4. **Guideline X — Token key naming & existing grid token (Section 2):** Lists `color.canvas.grid.line` without noting `canvas.grid.line` already exists in `docs/design/tokens.json` (line 46, `#e0dee9`), and lists `"Mixed"` inside the Fill swatch palette list (Section 4) as if it were a colour alongside the 11 fills.
5. **Guideline X — Screenshot detail (`phone-more-390.png`):** Claims phone More shows outlined tiles; `phone-more-390.png` confirms outlined tool tiles, clipped Undo/Redo buttons behind the dock, and the empty-state card sitting above the sheet.

---

## 5. Would a Merge Beat the Winner?

**Yes.** Guideline Y is the clear base winner, and folding in 5 targeted pieces from Guideline X resolves Y's main correctness and risk gaps:

- **Take from Guideline Y (base):**
  - Section 1 (Principles P1–P7, clarifying Empty state CTA as an explicit exception to P2), Section 2 (full token & contrast table), Section 3 (Stickies, Text blocks, outside Frame titles, Selection/Halo/Handles, Presence), Section 4 (Zones, Board pill, Dock, Selection bar, Colour picker, Inspector, Outline, Inverse Toasts, Empty state, Export preview dialog, Shortcut sheet), Section 5 (Phone/Tablet), Section 6 (Motion), Section 8 (14-step order + regression checks, adding `apps/demo/src/board-files.tsx` and `shared-board.tsx` to step 12), and Section 9 (Proposed relaxations).
- **Merge from Guideline X:**
  1. **Frame border contrast (Section 3):** Use X's `1 cu border.strong` (`#78778c`, ≥ 3:1) instead of Y's `border.default` (`#d9d7e4`) on Frames.
  2. **Zoom-out grid thinning (Section 3):** Double the displayed interval when the projected gap drops below 12 px so Y's minor lines do not alias when zoomed out.
  3. **Custom-fill fallback & export contrast patches (Sections 2 & 3):** Add `color.text.onCustomLight` (`#000000`) for mid-tone custom fills and X's 4 cu solid contrast patch behind labels over hatching or transparent exports.
  4. **Overlapping hit-target routing (Section 3):** Keep Y's handle/port hit sizes, and adopt X's rule to scope hit priority to the object's own box and route overlapping targets to `Position and size` / named port lists.
  5. **Explicit IME & draft retention + 10k shadow guard (Sections 3, 5, 8):** Adopt X's explicit IME composition/keyboard-dismissal retention rules, and gate Y's Konva sticky shadows on `perf.test.ts` / caching at 10,000 objects plus SVG spline parity for `tension: 0.35`.
