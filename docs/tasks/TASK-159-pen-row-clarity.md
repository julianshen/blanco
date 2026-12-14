# TASK-159: A pen row people can read (R4-C)

Polish round 4, ballot item B04, voted 11/12 (`reports/review7/TALLY.md`). The owner said the pen style row is "not easy to understand" (review 7, D3; screenshot `reports/review7/review7-pen-row.jpg`). Every reviewer agreed.

- **Base:** `main` at `9253867`. **Branch:** `task/159`. **Report:** `docs/tasks/reports/TASK-159-<agent>.md`.

## The problem (`packages/react/src/pen-panel.tsx`, `board-chrome.tsx`)

- The three presets are line glyphs with no visible label. Their names ("Thin · Ink", "Medium · Red", "Thick · Blue") exist only in `title` and `aria-label` ("Pen: preset 1/2/3").
- The "Thin · Ink" chip that opens Pen settings does not look like a button. Users can't tell that the presets recall a style while the chip edits the current one.
- The pressed preset can go stale after the style is edited.
- On the phone, the 44 × 44 presets touch each other, with no gap.
- Opening the pen row widens the desktop toolbar by about 114 px, so tools move under the cursor.

## What to do

- **Presets:** show each as a chip with a sample, the stroke in its colour and at its width. Add a short visible label or a group label ("Presets"), and put gaps between chips.
- **Style button:** make it a clearly labelled button, for example "Style" with a swatch and a chevron, with `aria-haspopup="dialog"`. Its popover shows width and colour.
- **Pressed state:** a preset shows as pressed only while the current style equals it. When the user edits the style, no preset is pressed, or the edited one is marked as changed.
- **Fixed toolbar width:** opening the pen row must not move other tools. The row may overlay, or the toolbar may reserve the width.
- **Esc** closes the popover only, not the pen tool.
- **Phone:** the same clarity in the phone Pen style sheet, with gaps between targets of at least 44 × 44.
- **Highlighter** follows the same pattern where it shares the row.

Do not add new colours, opacity or dash. That is B05, for a later round.

## Tests

Browser tests with real input at 1440 × 900 and 390 × 844. Each must fail on `9253867` and be mutation-tested.

- The preset labels are visible text.
- Choose preset 2, then edit the width: preset 2 is no longer shown as pressed.
- The toolbar's other buttons keep their x positions when the pen row opens; compare bounding boxes.
- Esc closes the popover and the pen tool stays active.
- The phone presets have a gap of at least 4 px between them and are each at least 44 × 44.

## Evidence

- Desktop and phone screenshots before and after, with the row closed, open, and with the popover open.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t159a`, and delete only that. Put the tested SHA at the top of each log.

## Rules

- Only the pen and highlighter row files (`pen-panel.tsx`, the pen part of `board-chrome.tsx`, their styles and tests). Do not touch `phone-toolbar.tsx`, which TASK-158 is changing at the same time. If you must, say why in the report.
- Colours and sizes come only from `@blanco/theme`. The hard rules in `CLAUDE.md` apply.
- Commit on `task/159` only, and never push.

Reply `DONE task/159 <sha>` or `PARTIAL task/159 <sha>`.
