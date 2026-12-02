# Verdict: Design Guideline v2 competition

## Scores (1 and 2 count double; maximum 80)

| Criterion                   | X      | Y      |
| --------------------------- | ------ | ------ |
| 1 Visual ambition (×2)      | 6      | 9      |
| 2 Fit to screenshots (×2)   | 6      | 9      |
| 3 Fixed constraints         | 8      | 8      |
| 4 Completeness (8 sections) | 8      | 9      |
| 5 Clarity and specificity   | 6      | 9      |
| 6 Accessibility rigour      | 8      | 8      |
| **Weighted total**          | **54** | **70** |

**Winner: Y.**

## Y: three strongest ideas

1. A coherent visual language that closes the Miro/FigJam gap: sticky shadow with no outline plus a lift shadow on drag, frames drawn flat and white with the title outside at screen size, a dark `surface.inverse` toast and tooltip system with `kbd` chips, and segmented controls in the export dialog.
2. Strict rules on purple and type weight (P2, P3), each tied to a visible defect, with regression tests: font weight above 600 fails, and so does a browser-default `<input>` outside `ui/`.
3. Accurate diagnosis of the screenshots: the inspector opens for stickies, two inspectors stack, "YELLOW" is uppercase, the focus ring appears after a mouse click, and Export has no inset on phone. It also has a fixed six-zone layout model (P5) that resolves the collisions.

## Y: three biggest weaknesses

1. It removes the underline from the active tool. Selected is then shown only by a `primarySubtle` fill and a purple icon, both colour cues; the fill is about 1.1:1 against white.
2. The connector hit band reuses `hitTolerance` 4 px (12 px on touch) on each side, which is much thinner than Miro or FigJam. Behaviour on phones with the keyboard open or a short viewport is thin.
3. It runs well over the length limit (about 5,800 words including tables). The grab handle and the position fields rely on a general touch rule, not on explicit sizes.

## X: three strongest ideas

1. A placement-order algorithm: reserve the chrome first, then try placements with 8 px clearance, fall back to a sheet, make the smallest camera shift, and restore focus. This is the most rigorous answer to the collisions.
2. Ink resolution for custom fills: a black last-resort ink and opaque contrast patches, applied the same way in canvas, DOM and export. Selection uses white flanks on both sides, so it stays visible on dark fills.
3. A full input-parity list and phone editing rules: a full-height editor below 480 px of viewport height, a pinned Done, and a draft that survives rotation.

## X: three biggest weaknesses

1. It is mostly behaviour, with little visual change. There is no toast or tooltip styling, no dock height, no export layout beyond "radio rows", and only a thin motion section with no sticky placement animation. Following it would leave Blanco tidy, not delightful.
2. Frame titles sit inside a 36 cu band at 20/26 · 600. They scale with zoom, so they become illegible when zoomed out, and the 600 weight works against the "too heavy" finding.
3. The prose is dense and hard to implement from. It misses defects the screenshots show: stacked inspectors and browser-default custom-colour controls.

## Factual checks

I computed every contrast claim from the hex values. All of X's are correct (1.13, 11.84, 4.63, 3.53, 4.81), and the black-ink fallback claim is about right (grey minimum 4.69). All of Y's are correct (14.62, 8.11, 3.69/3.46/3.19, 5.94, 5.57, 2.46, 5.01, 5.36). Its sticky findings are also correct: `text.secondary` gives 2.74 on coral and 2.79 on violet, `action.primary` gives 2.84 on coral and 2.89 on violet, and `text.primary` runs from 7.00 on coral to 12.79 on yellow. White on every `presence.n` is 5.64:1 or better. All referenced files exist in both entries.

Departures from the brief and product p7:

- X suppresses inspector auto-open after Close for the whole board view, which departs from product p7 without marking it as a relaxation.
- X adds Comment to the dock. This is minor.
- Y keeps relaxations properly separate (section 9).
- Y relabels `canvas.grid.line` as the major line. The hex is unchanged and the meaning changes, which is acceptable.

## Would a merge beat Y? Yes, modestly.

Use Y as the base for sections 1–4, 6, 7, 9 and the implementation order. Bring in from X:

- **4 Chrome:** X's "Placement order" paragraph, added to Y 4.1 Zones.
- **3 Canvas:**
  - X's custom-fill ink and contrast-patch paragraph, including transparent export.
  - X's local selection with white flanks on both sides of the purple stroke, instead of Y's inner halo only.
  - X's 24 px / 44 px connector and pen hit bands, instead of Y's 4 / 12.
  - X's rules for presence edge inset, tag stacking and overflow count.
- **4.3 Dock:** keep X's 2 px underline on the active tool as the cue that is not colour alone.
- **5 Phone:** X's "Editing on phone" bullet (the full-height editor below 480 px, Done pinned above the keyboard, and draft preserved through rotation) and its "Input parity" bullet, appended to Y section 5.
- **8 Implementation:** add X's acceptance-gate column to Y's table.
