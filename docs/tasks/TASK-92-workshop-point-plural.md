# TASK-92: Workshop round summary says "1 points per member" (U-02)

Seen in the TASK-89 screenshots: a round with a budget of one reads "1 points per member · 2
ideas". The same pattern is in `plugins/workshop/src/views.tsx` (around line 58) and
`plugins/workshop/src/workshop-surface.tsx` (around line 150).

Write: `plugins/workshop/src` (UI files, not `src/rules`) and its tests, plus `apps/demo/e2e`
only if an existing assertion quotes the old text. Never check out, restore or stash any file.

## Behaviour

1. Singular and plural in one helper used by both places: "1 point per member", "n points per
   member"; "1 idea", "n ideas"; "1 vote", "n votes" if the same pattern exists for votes. Search
   the plugin for any other count-plus-noun string and fix it with the same helper.
2. Zero uses the plural ("0 points", "0 ideas", "0 votes").
3. No other copy changes.

## Tests (cite U-02)

Unit tests for the helper at 0, 1 and 2, and a component test for the round summary with a budget
of 1 and of 3. Desktop and phone screenshots of a round with a budget of 1. Physical devices not
verified.

## Report

`docs/tasks/reports/TASK-92-opencode.md`, Prettier-formatted, with `npm run check` and the
browser suite that covers the Workshop surface. Codex's TASK-90 work may be uncommitted in the
tree; if the full check fails only in its files, verify in a disposable copy at `HEAD` with only
your files and say so.
