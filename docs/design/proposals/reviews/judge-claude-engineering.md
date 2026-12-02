# Engineering verdict: guideline X vs Y

| Criterion (weight)       | X      | Y      |
| ------------------------ | ------ | ------ |
| Implementability (×2)    | 7      | 8      |
| Correctness (×2)         | 8      | 7      |
| Testability              | 6      | 9      |
| Completeness             | 8      | 9      |
| Risk                     | 7      | 6      |
| **Weighted total (/70)** | **51** | **54** |

**Winner: Y**, by a small margin. Its values are concrete enough to implement directly, it has 14 small steps, and it names regression checks: contrast pairs added to `contrast.test.js`, a fontWeight test, and a test that rejects raw `<input>`/`<select>`. X is more careful about behaviour and hard rules, but much of it is prose that cannot be turned into a check.

## Verified

- Every file either entry names exists (painters, grid-layer, text-wrap, fill-style, stage, hit-test, presence-overlay, svg/png, selection-bar, panels, notify, board-chrome, phone-_, ui/_, kanban inspector/styles/views, board-files, phone.css, contrast.test.js, generate-theme.mjs).
- Every contrast ratio in both entries is correct to 2 dp. I recomputed X's 1.13, 11.84, 4.63, 3.53 and 4.81, and Y's 14.62, 8.11, 3.69, 3.46, 3.19, 5.94, 5.57, 2.46, 5.36, 5.01, 2.74 (coral), 2.79 (violet) and 5.64 (min presence). X's black-fallback claim (≥4.66) holds: the computed minimum is about 4.67.
- `generate-theme.mjs` unwraps any nesting, so Y's object-valued `shadow.canvas.*` and X's or Y's string easings both generate.

## Factual errors and conflicts

**X**

- The grid change to `#ebe9f2` leaves the provenance note in `tokens.json` ("using Blanco border.subtle") out of date. Minor.
- `shadow.sticky` is a CSS string, with "use cu for shadow geometry", but Konva needs blur, offset and opacity as numbers. No canvas form is given.
- It proposes no lint or tests beyond the contrast test.

**Y**

- §8 step 12 puts the export panel in `apps/demo/src/index.tsx`. That file holds only the menu entry (line 541, plus `shared-board.tsx:379`). The panel, including its native `<select>` at line 265, is `apps/demo/src/board-files.tsx`.
- §5 makes More-tools tiles "transparent, no border". `design-system.md:197` (TASK-124a) says they use `surface.sunken`.
- §3.3 sets the frame title to 13/18·500, at screen size, outside the frame. `design-system.md:126` already assigns `heading` 20/600 to canvas section names. Exporting the title "as at 100%" means the export will not match the board at other zooms.
- §4.3 removes the active-tool underline, leaving the selected state as tint plus icon colour. The tint is about 1.1:1 against the white dock, so the state relies on colour alone (WCAG 1.4.1 risk). The "5.01:1" it cites is icon contrast, not the difference between states.
- P2 says the save indicator "stops being green", but §4.2 keeps a `status.success` dot.
- `dock.heightTouch` and `port.hit` drop the `size.` prefix, so the token names are ambiguous.

**Both**

- A Konva shadow on every sticky (Y adds images and a drag-lift tween) with no gate on `DetailLevel` (`painters.ts:140,156` already has full/placeholder). This is the main risk at 10,000 objects.

## Three strongest ideas

**X**

1. A custom-fill ink rule that composites over the backing, plus contrast patches carried into canvas, DOM and SVG/PNG. This protects export fidelity and Q-05.
2. A "Placement order" algorithm: reserve chrome, measure, try candidates, fall back to a sheet. It also covers Escape order, focus return, and the smallest camera shift to keep the selection visible.
3. Input parity and IME: drafts kept through composition and keyboard changes, a full-height editor below 480 px, a "Add stroke by points" alternative, and a grid interval that doubles when the projected gap is under 12 px (good for performance).

**Y**

1. A measured-failure rationale. `text.secondary` and purple fail on several stickies, which leads to a halo-backed outside selection ring and a creator footer in `text.primary`.
2. Regression checks: a fontWeight cap, no raw form controls outside `ui/`, and a contrast pair for every new colour.
3. Exact component specs: the zones table, toast lane, `surface.inverse` toasts with `linkOnInverse`, the motion table (selection never animated), the export segmented controls and the shortcut sheet from `tools` and `activeShortcut`.

## Would a merge beat Y? Yes.

Take from **Y**: §1 principles (keep the underline cue against P2), §2 tokens and contrast pairs, §3.1, 3.4–3.7, §4 component tables, §6 motion, §7, §8 order and checks, and §9.

Take from **X**:

- §3 custom-fill contrast and export paragraph.
- §3 grid interval doubling.
- §3 frame row (title inside a 36 cu band at 20/26·600, consistent with `heading`).
- §4 active tool: keep the 2 px underline.
- §4 Placement order paragraph, to replace Y §4.1's lighter zone rule or extend it.
- §5 "Editing on phone" and "Input parity" bullets.
- Its More tile spec (`surface.sunken`).
- Its export file mapping (`board-files.tsx`).

Add to the merge: gate sticky and image shadows to `detail === "full"`, and run a 10k-object frame-time check.
