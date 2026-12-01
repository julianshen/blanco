# TASK-100 report: singular pending sync

Status: implemented and verified. The pending count now reads “1 change” and every other count
keeps “changes”. Codex's TASK-99 files were not touched.

## Change

`packages/react/src/board-chrome.tsx` builds the pending text with a local expression:

```ts
`Pending sync · ${String(pending)} ${pending === 1 ? "change" : "changes"}`;
```

The Workshop `countLabel` helper was not reused; `packages/react` does not import plugins. The
offline form composes the same text, so it reads `Offline · Pending sync · 1 change`.

Updated the existing quoted assertions in:

- `packages/react/src/chrome.test.tsx`
- `apps/demo/e2e/shared-server.test.ts`
- `apps/demo/e2e/conformance-rule-10.test.ts`
- `docs/specs/conformance.md` (only the quoted expected text in M10c)

Added a note under the Copy table in `docs/design/design-system.md`: n = 1 uses the singular
(owner, 2026-12-01); every other count keeps “changes”. The table row itself is unchanged.

## Tests

New `packages/react/src/pending-sync-copy.test.tsx`, citing C-06 and product p10:

- online, 0 pending: `Synced` (both with and without the explicit zero override);
- online, 1 pending: `Pending sync · 1 change`;
- online, 2 pending: `Pending sync · 2 changes`;
- offline, 1 pending: `Offline · Pending sync · 1 change`;
- online, status pending but an explicit zero count: `Syncing`.

## Mutations

Both ran against the new test in a disposable copy:

- **Always plural:** replaced the conditional with `changes`. The test failed:
  `expected 'Pending sync · 1 changes' to be 'Pending sync · 1 change'`.
- **Always singular:** replaced the conditional with `change`. The test failed:
  `expected 'Pending sync · 2 change' to be 'Pending sync · 2 changes'`.

## Verification

```text
npm run check
Test Files  116 passed (116)
     Tests  1332 passed (1332)
```

Ports 4173 and 4174 were occupied, so both browser suites ran in a disposable copy on port 4290:

```text
npm run e2e -w apps/demo
187 passed (2.3m)

npm run e2e:shared -w apps/demo
31 passed (2.3m)
```

Screenshots of the header with one pending change:

- `/tmp/blanco-task100-evidence/desktop-pending-one.png`
- `/tmp/blanco-task100-evidence/phone-pending-one.png`

Physical devices were not verified; these are Chromium desktop and phone-viewport screenshots.
The disposable run and mutation copies were deleted.
