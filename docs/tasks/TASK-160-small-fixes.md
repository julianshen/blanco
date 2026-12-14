# TASK-160: Phone target sizes, the pen tap dot, and plain http (R4-D)

Polish round 4, ballot items B21 (10/12) and B16 (9/12), from `reports/review7/TALLY.md`.

- **Base:** `main` at `9253867`. **Branch:** `task/160`. **Report:** `docs/tasks/reports/TASK-160-<agent>.md`.

## The problems

1. **Export scale buttons are too small on the phone.**
   - The 1× and 2× buttons in `apps/demo/src/export-dialog.tsx` measure 31 × 44 and 34 × 44 at 390 × 844 (OpenCode finding 07).
   - Hard rule 12 (Q-06) requires every phone target to be at least 44 × 44.
2. **Dismissing pen settings can leave a dot.**
   - A single tap in Pen mode creates a zero-length `core.freehand` node with `points: [0,0]` (OpenCode finding 10).
   - Clicking or tapping the canvas only to close the Pen settings popover leaves an unintended dot.
   - An intentional tap with the Pen should still draw a dot, as in other whiteboards (Codex's vote note).
3. **Plain http breaks Start a board.**
   - On the owner's iPhone, over plain http from a non-localhost origin, Start a board showed `crypto.randomUUID is not a function` (review 7, P0).
   - `crypto.randomUUID` exists only in secure contexts.
   - Call sites: `packages/react/src/board-provider.tsx:101` (the default id factory, documented in `contracts.ts:34`), `apps/demo/src/index.tsx:222, 244, 387`, `board-catalog.ts:185`, and the shared-board files.

## What to do

1. Make the export scale buttons at least 44 × 44 at phone width. Check every other control in that dialog too.
2. A pointer-down that only closes the Pen settings popover does not start a stroke. A deliberate tap on the canvas, with no popover open, still draws a dot.
3. Add one id helper that uses `crypto.randomUUID` when it exists. Otherwise it builds an RFC 4122 version 4 UUID from `crypto.getRandomValues`, which works on plain http. Use it at every call site listed above. Keep it in one place; for a package-level home, `packages/model` holds pure functions.
   - The raw error text must never reach the user. If board creation still fails for another reason, show a plain-language message.

## Tests

- **Unit:**
  - the fallback produces valid v4 UUIDs (format, version and variant bits) when `randomUUID` is missing;
  - 10,000 calls produce no duplicates.
- **Browser, each failing on `9253867` and mutation-tested:**
  - At 390 × 844, every button in the Export dialog is at least 44 × 44.
  - Open Pen settings, then tap the canvas once: the popover closes and the node count is unchanged.
  - Close the popover first, then tap: one dot is added.
  - With `crypto.randomUUID` deleted before the app loads (Playwright `addInitScript`), Start a board creates a board with no error.

## Evidence

- A phone screenshot of the Export dialog before and after.
- Full gate on friday: `npm run check` and all three browser suites, with no retries. Use worktree `~/prj/t160a`, and delete only that. Put the tested SHA at the top of each log.
- State plainly that the iPhone over plain http is not verified until the owner retries it.

## Rules

- Only the files named above, the new id helper, and tests. Do not touch `pen-panel.tsx` or `phone-toolbar.tsx`, which TASK-158 and TASK-159 are changing at the same time. Fix the pen dot in the pointer path, not in the panel.
- If you add a dependency between packages, it must follow `tools/eslint/policy.js`.
- The hard rules in `CLAUDE.md` apply. Commit on `task/160` only, and never push.

Reply `DONE task/160 <sha>` or `PARTIAL task/160 <sha>`.
