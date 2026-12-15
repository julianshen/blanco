# TASK-166: Round 4 housekeeping (R5-D)

Polish round 5. These are the follow-ups listed in the round 4 pull requests (#33–#38). There is no change in behaviour.

- **Base:** `main` at `42de27f`. **Branch:** `task/166`. **Report:** `docs/tasks/reports/TASK-166-<agent>.md`.

## What to do

1. **Copy table** (`docs/design/design-system.md`):
   - replace the stale "Pen: preset N" and "Pen settings" entries (around lines 403 and 430) with the strings the app now uses: "Preset N: …", "Pen style", "Pen style options";
   - add the two plain-language errors from TASK-160 (`apps/demo/src/index.tsx`, `apps/demo/src/start-page.tsx`).

   Cite the source for each string.

2. **Tokens** (`docs/design/tokens.json`, then `node tools/design/generate-theme.mjs`):
   - add `pen.chipGap`, and use it where the pen chips borrow `objectLink.handleGap` (#38);
   - add named tokens for the phone add-dot glyph and the phone resize-handle glyph, which currently reuse `size.space` (#37).

   Rendered values must not change. Prove it with before and after screenshots.

3. **README:** the Canvas container must not create its own stacking context: no `position: fixed`, `z-index` or `transform` (#36). Put this in the package README section that documents occupied surfaces.
4. **`apps/demo/e2e/table-page.tsx:181`** switches from `crypto.randomUUID()` to `newId()` from `@blanco/model` (#35).
5. **Test follow-ups:**
   - #33: mutation-test the "inside the bar" and "clear of Fit" assertions in `phone-selection-bar-task158.test.ts`, add a left-edge check, and read the gap from the token with a sub-pixel tolerance;
   - #38: add a test that the highlighter row also leaves the other tools in place.

## Evidence

- The token change renders the same: desktop and phone screenshots of the pen row and of a selected sticky with dots and handles, before and after.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t166a`, and delete only that. Put the tested SHA at the top of each log.

## Rules

- Don't change behaviour. Don't touch `quick-add.tsx` logic (TASK-163), phone placement (TASK-164), or the export dialog, "Actions" button, offline status or pen panels (TASK-165). Swapping a token reference inside those files is fine. Say in the report which lines you touched, because they may conflict.
- The hard rules in `CLAUDE.md` apply.
- Commit on `task/166` only, and never push.

Reply `DONE task/166 <sha>` or `PARTIAL task/166 <sha>`.
