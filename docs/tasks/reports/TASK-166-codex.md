# TASK-166 · Round 4 housekeeping

The implementation and tests were gated at `fcb2fb13b143758d982fc03f1184a44b05e42c03` against base `42de27f`. SHA-tagged logs and PNGs are in `/tmp/blanco-task166-evidence/`.

## Changes and overlap

- `docs/design/design-system.md` links the preset names, style controls, ink names and both TASK-160 error messages to their source files.
- `docs/design/tokens.json` defines the three semantic sizes. `node tools/design/generate-theme.mjs` regenerated `packages/theme/src/tokens.ts`.
- The production UI edits are token substitutions at `packages/react/src/chrome-styles.ts:315` (2 px inside a preset chip), `packages/react/src/quick-add.tsx:259–260` (16 px phone add glyph) and `packages/react/src/phone-resize-handles.tsx:45–46` (12 px corner glyph). These are the overlap points for concurrent work.
- `README.md` documents the Canvas stacking-context constraint alongside host occupied surfaces. `apps/demo/e2e/table-page.tsx` uses the model's `newId()` for its tab ID.
- `apps/demo/e2e/phone-selection-bar-task158.test.ts` checks both button edges, Fit clearance and the 4 px token gap with 0.5 px tolerance for gap rounding. `apps/demo/e2e/pen-row-task159.test.ts` compares the positions and sizes of the other eight tools after opening either Pen or Highlighter.

## Render comparison

Chromium on Linux opened a blank board and activated Pen or selected a sticky via pointer input. Each before/after pair compares the entire RGB image at the same viewport. The phone captures used touch emulation.

| File in `before/` and `after/` | Viewport   | Different pixels |
| ------------------------------ | ---------- | ---------------: |
| `desktop-pen.png`              | 1440 × 900 |                0 |
| `desktop-sticky.png`           | 1440 × 900 |                0 |
| `phone-pen.png`                | 390 × 844  |                0 |
| `phone-sticky.png`             | 390 × 844  |                0 |

## Mutation evidence

The B10 phone journey passed on the clean checkout. Each independent CSS mutation failed in the sticky case.

| Log                  | Mutation                              | Failing observation                                    |
| -------------------- | ------------------------------------- | ------------------------------------------------------ |
| `mutation-left.log`  | Translate the first button 30 px left | Left edge −18 px, bar starts at 8 px                   |
| `mutation-right.log` | Translate the last button 90 px right | Right edge 396 px, bar ends at 310 px                  |
| `mutation-fit.log`   | Translate Fit 90 px left              | A button overlaps Fit while still inside the bar       |
| `mutation-gap.log`   | Remove the gap                        | 0 px between buttons, minimum with tolerance is 3.5 px |

## Gate

On Linux host `friday`, `npm run check` passed with 1,792 tests in 196 files. Playwright passed with `--retries=0`: 601 default, 37 shared and 4 offline. The two focused files passed all seven cases. The generated seed-39 fixture was present for the 10,000-object test. The disposable `~/prj/t166a` worktree was removed after the logs and captures were copied.
