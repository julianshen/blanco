# TASK-75: committed native file with one image (A-01, D-02, T-01)

Found by the TASK-72 audit (gap 8): the acceptance fixture table lists "Native file with one image,
to be created with the `.blanco` writer", and today tests only build such an archive in memory.

Write directories: `apps/demo/e2e/fixtures/`, one new test file in `apps/demo/e2e/` (do not edit
existing e2e files: TASK-74 is being committed and Codex is in `shared-server*.ts`), and
`tools/fixtures/` for the generator and its test. Do not edit `packages/*`; report writer or reader
defects with a reproduction. Never check out, restore or stash any file.

Read: `docs/specs/acceptance.md` A-01, D-02, T-01 and the fixture table; `packages/export/src/native*.ts`
and `native.test.ts` (the writer and what is tested in memory); `tools/perf/generate-board.mjs` (how
a generated fixture is made reproducibly); `apps/demo/e2e/files.test.ts` (import and export in the
demo); CLAUDE.md hard rule 11.

## Behaviour

- A small generator in `tools/fixtures/` writes `apps/demo/e2e/fixtures/one-image.blanco` with the
  real `.blanco` writer: one image node with its asset bytes, a sticky with text, one edge, a group,
  one unknown plugin node with arbitrary props, and a defined stacking order. Running it twice gives
  byte-identical output; a test checks the committed file matches a fresh run.
- A demo Playwright case (A-01): backend off, fresh profile, import the fixture; the image is drawn
  from its attachment, text, relationships and stacking order are as written; export as `.blanco`,
  import that in a second fresh profile, and the scene (including the unknown node and the asset
  bytes by digest) is unchanged.

## Report

`docs/tasks/reports/TASK-75-opencode.md`, Prettier-formatted, with `npm run check` and the new
case's output. One mutation (for example, drop the asset from the export) shown to fail.
