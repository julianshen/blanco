# TASK-100: "Pending sync · 1 change" in the singular (C-06, product p10)

The header shows "Pending sync · 1 changes". The spec literal is "Pending sync · n changes"
(product p10, `docs/design/design-system.md` Copy table); the owner ruled on 2026-12-01 that
n = 1 reads "1 change". Every other count keeps "changes".

Write: `packages/react/src/board-chrome.tsx` (the pending text only), a new test file
`packages/react/src/pending-sync-copy.test.tsx`, the existing assertions that quote
"1 changes" (`packages/react/src/chrome.test.tsx`, `apps/demo/e2e/shared-server.test.ts`,
`apps/demo/e2e/conformance-rule-10.test.ts`), `docs/specs/conformance.md` only for the quoted
expected text, and `docs/design/design-system.md` only to add a note under the Copy table row
that n = 1 uses the singular (owner, 2026-12-01). Never check out, restore or stash any file.

`packages/react` cannot import plugins, so do not reuse the Workshop `countLabel`; a local
expression is fine.

## Tests (cite C-06)

- 0 pending online shows "Synced" or "Syncing" as today; 1 shows "Pending sync · 1 change";
  2 shows "Pending sync · 2 changes"; offline with 1 shows "Offline · Pending sync · 1 change".
- Mutation: always plural, and always singular; both must fail.

`npm run check`, the shared suite and the default suite. Ports 4173 and 4174 are busy: run
browser suites in a disposable copy on other ports and say so.

Desktop and phone screenshots of the header with one pending change. Physical devices not
verified.

## Report

`docs/tasks/reports/TASK-100-opencode.md`, Prettier-formatted.
