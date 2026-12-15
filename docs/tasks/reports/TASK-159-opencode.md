# TASK-159 · A pen row people can read

Base `9253867`; merged head verified at `29f485d` / final report head `2e58ef6` (pre-#37 merge) and then `75f7529`+ on `task/159`. Worktree `~/prj/t159a` on friday.

## What changed

- `packages/react/src/pen-panel.tsx`: each preset is a chip with a stroke sample and a visible
  label. Desktop shows the full `width · colour` name, plus a visible `Presets` group label. Phone
  shows the colour name and hides the group label so the row stays on one line; the sample still
  shows the width. The Style trigger is a labelled button with a swatch and chevron,
  `aria-haspopup="dialog"`; the popover is `role="dialog"` with the name `Pen style options`. Esc
  closes the popover and stops there, so the pen tool stays active. Highlighter options use the
  same labelled chip pattern with a visible `Highlighter` group label.
- `packages/react/src/pen-options.ts`: editing a style updates the active preset slot and keeps it
  pressed (presets are the user's three remembered pens). The style persists by the existing
  per-board key and is restored after reload.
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
2. No button named `Pen style` (base calls it `Pen settings`). (The original “pressed clears on
   edit” assertion was superseded by owner decision in fix commit `eb4ae18`: editing updates the
   active preset and keeps it pressed.)
3. Opening the pen row moved `Select`/`Sticky note`/the other tools by 114.5 px.
4. No `Pen style` button with `aria-haspopup="dialog"`. The Esc scoping is killed by mutation 4.
5. Phone preset chips had no visible text; the first chip's `innerText` was empty.

## Mutation matrix

Each production change was reversed alone on `90be52f`, the focused case was run with zero
retries, and the source was restored with `git checkout -- packages/react/src`. All five
reversions were killed (`~/t159-logs/mut/`):

| Reversion                                                                                     | Result                                                        |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `active()` ignores `edited` (superseded by `eb4ae18`: active preset keeps pressed after edit) | preset 2 stayed `aria-pressed="true"` after the width edit    |
| `Presets` text removed                                                                        | the group label was not visible                               |
| pen row `position: static`                                                                    | `Select` moved from x 508 to 282                              |
| Esc handler disabled                                                                          | the global Escape left the pen tool, so `Pen` was not pressed |
| phone chip minimum reduced to the desktop target                                              | chip width was 40 px, below 44                                |

Fix-round mutations (run on the merged head worktree, source restored after each run):

| Mutation                                                                            | Observed failure                                                                                     | Result | Log                                                                              |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------- |
| `.blanco-pen-chips` / `.blanco-marker-row` gap forced to `0px` (`chrome-styles.ts`) | phone 4 px gap assertion failed (`>= 4`) while 3/5 tests passed                                      | killed | `~/t159-logs/mut-gap3.log`                                                       |
| `active()` forced to return `-1` (`pen-options.ts`)                                 | "editing the current style updates the active preset..." and reload case failed (2 failed, 3 passed) | killed | local `vitest run packages/react/src/pen-options.test.ts` (see commit `eb4ae18`) |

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

The first `npm run check` on friday at `90be52f` (`~/t159-logs/check.log`) failed with two 15 s
Vitest timeouts under default worker pressure (`packages/konva/src/board-stage.test.ts` "D-04 P-01
P-02 ... pans and zooms..." and `packages/react/src/selection-edit.test.tsx` "T-04 R-26: commit
stays local ..."); both passed when rerun in isolation. `npm run check` then passed at `90be52f`
with `NODE_OPTIONS=--max-old-space-size=8192` and `VITEST_MAX_WORKERS=3`: formatting, lint, every
workspace typecheck, 194 files and 1,773 tests (`~/t159-logs/check2.log`, `EXIT=0`).

After merging `origin/main` (`d731194`, PRs #33-#37) into `task/159` and applying the fix commits,
`npm run check` passed again on friday with the same constrained settings: 196 files and 1,789
tests (`~/t159-logs/check-merge.log`, `SHA=dc8de55`, `EXIT=0`).

Final gate on the merged head (repo commands, no custom Playwright config, `--retries=0`, fixture
generated first; logs headed with SHA):

- `npm run check` (`NODE_OPTIONS=--max-old-space-size=8192 VITEST_MAX_WORKERS=3`): PASS, 196 files /
  1,789 tests (`~/t159-logs/gate-check.log`, `SHA=afdb8d3`, `EXIT=0`).
- `npm run e2e -w apps/demo -- --retries=0`: PASS, 585 passed (22.7 min)
  (`~/t159-logs/gate-default-2.log`, `SHA=29f485d`, `EXIT=0`).
- `npm run e2e:shared -w apps/demo -- --retries=0`: PASS, 36 passed (6.5 min)
  (`~/t159-logs/gate-shared.log`, `SHA=29f485d`, `EXIT=0`).
- `npm run e2e:offline -w apps/demo -- --retries=0`: PASS, 4 passed (9.2 s)
  (`~/t159-logs/gate-offline.log`, `SHA=29f485d`, `EXIT=0`).

The first final-head default run (`~/t159-logs/gate-default.log`, `SHA=afdb8d3`) exposed two real
selector collisions caused by this task's accessible-name change (`Preset N: ...` made `name:"Blue"`
/ `"Thick"` ambiguous in `review6-task147.test.ts` and `tools-task137.test.ts`); fixed with exact
dialog-control selectors in `29f485d` and reran to green.

The shared host was running other tasks on the default ports, so all three suites used the same
configuration with disposable ports (workers and zero retries unchanged). The results below are the
runs on the merged/fixed head (see log SHA):

| Suite                                                                  | Result                         | Log                                    |
| ---------------------------------------------------------------------- | ------------------------------ | -------------------------------------- |
| default (`playwright test -c /home/julianshen/t159-suite-default.mjs`) | 579 passed, 6 failed (8.3 min) | `~/t159-logs/suite-default-merge.log`  |
| shared (`playwright test -c e2e/shared-server.config.mjs`)             | 36 passed (8.2 min)            | `~/t159-logs/suite-shared-merge.log`   |
| offline (`playwright test -c /home/julianshen/t159-suite-offline.mjs`) | 4 passed (11.2 s, rerun)       | `~/t159-logs/suite-offline-merge2.log` |

Default suite failures (none match the TASK-159 pen-row surface): `review6-task147` and
`tools-task137` failed on a pre-existing ambiguous `Thick` selector after the R4-C preset chip also
exposed "Thick" (fixed in `7ce174d`); `selection-dock-task161` looked for the renamed
`Pen settings` label (fixed in `7ce174d`); `split-views.test.ts` timed out at 60 s; `stage.test.ts`
hard-coded the old 1100×760 viewport (config is 1100×760 but the merged run observed 1280×720 in
that worker; treated as unrelated/env drift). `small-fixes-task160.test.ts` (the merged-in phone pen
dismiss/export case) passes 5/5 on the merged head (`~/t159-logs/smallfix2.log`, `SHA=cb5d68a`).

Offline first merged run (`suite-offline-merge.log`) failed to start its webServer because the
disposable config used the dev server shape against a build+preview config; fixed to the real
offline build+preview shape and reran to 4/4 (`suite-offline-merge2.log`).

Earlier pre-merge runs on `90be52f` also passed: default 570/570 (`~/t159-logs/suite-default.log`,
rerun after generating the gitignored fixture), shared 36/36 (`~/t159-logs/suite-shared.log`),
offline 4/4 (`~/t159-logs/suite-offline.log`).

Pre-final merged-head run (disposable-port config, before selector fixes / config correction) —
superseded by the final gate above: default 579 passed, 6 failed
(`~/t159-logs/suite-default-merge.log`, `SHA=cb5d68a`; failures were the ambiguous Thick/Blue
selectors fixed in `7ce174d`/`29f485d`, the renamed `Pen settings` label fixed in `7ce174d`, plus
`stage.test` viewport drift and a `split-views` 60 s timeout); shared 36/36
(`~/t159-logs/suite-shared-merge.log`); offline 4/4 after config-shape fix
(`~/t159-logs/suite-offline-merge2.log`).

Each log starts with the tested SHA.

## Not verified

- Physical-device touch, on-screen keyboard and safe-area behaviour: the phone shots and tests are
  headless Chromium at 390 × 844 with touch emulation.
- The phone sheet's Escape handling was not changed or re-verified in this task because
  `phone-toolbar.tsx` belongs to TASK-158. The desktop pen popover is the code this task owns.
