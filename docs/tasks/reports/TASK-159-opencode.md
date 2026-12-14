# TASK-159 · A pen row people can read

Base `9253867`; tested `90be52f` on `task/159`. Worktree `~/prj/t159a` on friday.

## What changed

- `packages/react/src/pen-panel.tsx`: each preset is a chip with a stroke sample and a visible
  label. Desktop shows the full `width · colour` name, plus a visible `Presets` group label. Phone
  shows the colour name and hides the group label so the row stays on one line; the sample still
  shows the width. The Style trigger is a labelled button with a swatch and chevron,
  `aria-haspopup="dialog"`; the popover is `role="dialog"` with the name `Pen style options`. Esc
  closes the popover and stops there, so the pen tool stays active. Highlighter options use the
  same labelled chip pattern with a visible `Highlighter` group label.
- `packages/react/src/pen-options.ts`: an internal `edited` flag makes `active()` return `-1`
  after the current style is edited, so no preset is pressed. Choosing a preset clears the flag,
  including choosing the same slot again.
- `packages/react/src/chrome-styles.ts`: the desktop pen row and highlighter row sit above the
  tool as overlays, so the dock width and the other buttons do not move. Chips get a 4 px gap,
  column layout and caption labels. Phone-only rule hides the group labels.
- Tests: renamed the existing pen trigger to `Pen style`; updated the highlighter placement
  assertions to the overlay; added `apps/demo/e2e/pen-row-task159.test.ts`.

No new colours, opacity or dash were added; all colours and sizes come from `@blanco/theme`.
`phone-toolbar.tsx` was not touched (TASK-158 owns it).

## Base failures

All five new browser cases failed on `9253867` with only the test file overlaid
(`~/t159-logs/base.log`):

1. No `Presets` text in the pen row.
2. No button named `Pen style` (base calls it `Pen settings`). The stale pressed state itself is
   killed by mutation 1 below.
3. Opening the pen row moved `Select`/`Sticky note`/the other tools by 114.5 px.
4. No `Pen style` button with `aria-haspopup="dialog"`. The Esc scoping is killed by mutation 4.
5. Phone preset chips had no visible text; the first chip's `innerText` was empty.

## Mutation matrix

Each production change was reversed alone on `90be52f`, the focused case was run with zero
retries, and the source was restored with `git checkout -- packages/react/src`. All five
reversions were killed (`~/t159-logs/mut/`):

| Reversion                                        | Result                                                        |
| ------------------------------------------------ | ------------------------------------------------------------- |
| `active()` ignores `edited`                      | preset 2 stayed `aria-pressed="true"` after the width edit    |
| `Presets` text removed                           | the group label was not visible                               |
| pen row `position: static`                       | `Select` moved from x 508 to 282                              |
| Esc handler disabled                             | the global Escape left the pen tool, so `Pen` was not pressed |
| phone chip minimum reduced to the desktop target | chip width was 40 px, below 44                                |

The focused file then passed 5/5 at `90be52f` (`~/t159-logs/targeted.log`).

## Screenshots

Desktop is 1440 × 900; phone is 390 × 844 with touch and `isMobile`. Each revision has closed,
open, popover and highlighter states.

- Before: `/home/julianshen/t159-shots/before/desktop-{closed,open,popover,highlighter}.png`,
  `/home/julianshen/t159-shots/before/phone-{closed,open,popover,highlighter}.png`
- After: `/home/julianshen/t159-shots/after/desktop-{closed,open,popover,highlighter}.png`,
  `/home/julianshen/t159-shots/after/phone-{closed,open,popover,highlighter}.png`

The phone row measured one line at 390 px: the bar was 62 px high, the three chips were 44 × 44
with 4 px gaps, and the status, presets, Style and Done controls shared y = 783. The new phone
test also asserts that the status and the first chip share a y position, so a wrap fails the test.
The phone Pen style sheet is the existing `phone-toolbar.tsx` sheet; its own Esc and popover code
were left to TASK-158.

## Setup

The worktree used the repository's Node 26 (`.nvmrc`) and `npm ci`. The default browser suite needs
the gitignored `tools/perf/fixtures/board-39.blanco`, generated exactly as CI does:

```
node tools/perf/generate-board.mjs --preset board --seed 39 --out tools/perf/fixtures/board-39.blanco
```

The first default run failed only `fixtures-10000.test.ts` because that file was missing. After
generating it (2,150,989 bytes, 8,000 nodes and 2,000 edges), the default suite was rerun from the
start; the result below is the rerun.

## Verification

`npm run check` passed at `90be52f` on friday with Node 26.14.0, `NODE_OPTIONS=--max-old-space-size=8192`
and `VITEST_MAX_WORKERS=3`: formatting, lint, every workspace typecheck, 194 files and 1,773 tests
(`~/t159-logs/check2.log`, `EXIT=0`).

The shared host was running other tasks on the default ports, so all three suites used the same
configuration with disposable ports (workers and zero retries unchanged):

| Suite                                                                  | Result                 | Log                             |
| ---------------------------------------------------------------------- | ---------------------- | ------------------------------- |
| default (`playwright test -c /home/julianshen/t159-suite-default.mjs`) | 570 passed in 25.8 min | `~/t159-logs/suite-default.log` |
| shared (`playwright test -c e2e/shared-server.config.mjs`)             | 36 passed in 9.1 min   | `~/t159-logs/suite-shared.log`  |
| offline (`playwright test -c /home/julianshen/t159-suite-offline.mjs`) | 4 passed in 17.2 s     | `~/t159-logs/suite-offline.log` |

Each log starts with the tested SHA.

## Not verified

- Physical-device touch, on-screen keyboard and safe-area behaviour: the phone shots and tests are
  headless Chromium at 390 × 844 with touch emulation.
- The phone sheet's Escape handling was not changed or re-verified in this task because
  `phone-toolbar.tsx` belongs to TASK-158. The desktop pen popover is the code this task owns.
