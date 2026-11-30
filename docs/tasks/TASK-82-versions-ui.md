# TASK-82: named versions and restore in the shared board (collab.versions, A-03)

The reference server has the versions routes (TASK-56): list, create, preview and restore with
`expectedEpoch` and `expectedSeq`. Their bodies stayed server-local `[draft]` until a client needed
them (TASK56-CP-02). This task drafts them into the contract and gives users the versions panel.
Feature `collab.versions` in `.claude/feature-map.yaml`.

Write directories: `packages/model/src/http.ts` (bodies for `listVersions`, `createVersion`,
`previewRestore`, `restoreVersion` as the server already serves them; no behaviour change),
`contracts-draft/` (schemas, generated `openapi.json`, `verify.test.ts`), `apps/server/src/` only
to import the moved types instead of its local copies, `apps/demo/src/`, and a new
`apps/demo/e2e/shared-versions.test.ts` added to the shared-server config's `testMatch` (and to the
default config's `testIgnore`). OpenCode is in `tools/perf/`: stay out. Never check out, restore or
stash any file. Delete scratch copies when done.

Read: `docs/design/screens.md` `collab.versions` and the "Version restored by an owner" row;
`docs/specs/product.md` "Roles" (create named versions: owner and editor; restore: owner) and the
restore bullet (previewed first, creates a new current version, keeps the previous snapshot);
`docs/specs/sync-and-server.md` "Storage" (named restore steps) and `docs/specs/revisions.md` R-18
(epoch barrier: pending work from the old baseline becomes drafts); `apps/server/src/versions.ts`
and its routes in `http.ts`; `packages/shared-client/src/shared-adapter.ts` (`reset` handling and
drafts) and the drafts UI (TASK-48). CLAUDE.md hard rules 8, 9, 12.

## Behaviour

- Versions panel on a shared board: named versions with author and time, newest first; "Create
  version" with a name for owners and editors.
- Restore, owner only, in two steps: a preview listing changed objects and assets, then confirm.
  The confirm sends the preview's `expectedEpoch` and `expectedSeq`; if the board changed since the
  preview the server refuses, and the UI says so and offers a fresh preview.
- After a restore every connected member sees "A version was restored", the board at the restored
  state, and any of their pending work from the old baseline in Drafts (R-18), never applied.
- Phone: the panel under More as a bottom sheet; 44 × 44 targets; accessible names start with the
  visible text.

## Tests

Shared-server Playwright, real server, desktop and phone: an editor creates a version and the
other member sees it; an editor has no Restore; the owner previews and restores, and the other
member sees the notice, the restored board and their offline edit in Drafts; a stale preview is
refused and a fresh one succeeds; axe passes on the panel. Schema-valid bodies in `verify.test.ts`.
One mutation per guarantee. Runtime-verify with desktop and phone screenshots.

## Report

`docs/tasks/reports/TASK-82-codex.md`, Prettier-formatted, with `npm run check`, both browser
suites' output and screenshot paths. State that physical devices are not verified.
