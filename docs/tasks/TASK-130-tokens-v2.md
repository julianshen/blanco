# TASK-130: guideline v2 tokens and contrast pairs (polish round 1, step 1)

Agent: Codex. Source of truth: `docs/design/proposals/guideline-v2-merged.md` (R-29,
accepted 2026-12-03), sections 2.1 and 2.2 and section 8 row 1. Read section 9 too: its three
relaxations are adopted.

## Scope

1. Add every token in guideline sections 2.1 and 2.2 to `docs/design/tokens.json`, with the
   names and values given there. Keep all new `color.*` values six-digit hex. `canvas.grid.line`
   keeps its hex and becomes the major line; add `canvas.grid.lineMinor`. Where a token in 2.2
   already exists with a different value, stop and list it in the report instead of changing it.
2. Run `node tools/design/generate-theme.mjs` so `packages/theme/src/tokens.ts` matches.
3. Add every contrast pair in the 2.1 table to `contrast.text` or `contrast.graphic`, including
   `text.primary` on each of the eleven `sticky.*` colours. `tools/design/contrast.test.js` must
   pass with each listed ratio (check your computed ratios against the table; report any that
   differ by more than 0.01).
4. New check: every `color.*` token added from now on must appear in at least one contrast pair
   or be listed as decorative (grid lines, marquee fill, scrim) with a reason. Put this in
   `contrast.test.js` and show it failing for an unpaired test token before you add the pairs.
5. Document the new tokens in `docs/design/design-system.md` (token tables and, for
   `surface.inverse` and `text.linkOnInverse`, what they are for).

## Out of scope

Using the tokens. No component, painter or export changes: those are TASK-131 to TASK-133. The
font-weight cap and the raw form-control ban move to TASK-132, which fixes the code they would
flag. Do not touch `packages/editor`, `packages/konva` or `packages/react` source.

## Done means

- `VITEST_MAX_WORKERS=3 npm run check` passes, and the three browser suites pass with no
  `--retries` (use ports other than 4173/4174 and 4193/4194).
- One mutation per new check, each shown failing: an unpaired colour token, and one pair below
  its threshold.
- Patch against current `main` at `/tmp/blanco-task130-evidence/task130.patch`, report in
  `docs/tasks/reports/TASK-130-codex.md`. No commits.
