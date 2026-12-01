# TASK-90 offline queue overflow

The shared-client transaction cap is `MAX_PENDING_TRANSACTIONS = 1_000` in
`packages/shared-client/src/outbox-limit.ts`. Each shared adapter session counts the pending
transactions it has loaded or admitted, including entries whose acknowledgment is waiting
for durable cleanup. Admission happens before projection or journaling. Once full, the queue
keeps all entries and preserves their order. Reopening can load an existing queue above the
cap and drain it without truncation.

The demo save label shows that same transaction count. An upload occupies its separate asset
pending state and still keeps the board from showing “Synced”. Undo and Redo use the same
transaction admission path. Presence and draft text outside the outbox use no slots.

At the cap, the board displays “Too many unsent changes. Save an editable file to keep them.”
The action uses the existing native archive writer with the board's currently projected
scene and checks its native export policy. The banner clears when acknowledgments have
durably removed enough entries. A refused input can show “This edit was not queued.” alongside
the field. That field-level copy is undrawn (R-15). The banner copy is in the design-system
Copy table.

## Verification

- C-06, T-07 and hard rules 8 and 9. A unit test fills the queue offline and checks that the next
  structural and text edits leave both the scene and pending store intact. A held write keeps
  the queue full even after its acknowledgment. Completing that write publishes the lower
  count and allows a new edit while one older transaction remains. The authority receives the
  admitted IDs in their original order.
- A reopened pending store contains every original transaction even when its saved count is
  above the new configured limit. Unit tests also check the Undo and Redo slots, presence,
  duplicate submission of an already queued transaction, and upload-only save state.
- The shared Playwright fixture overrides the limit to two in its test Vite server. Desktop
  and emulated phone go offline, fill the queue, refuse the third edit, and download a
  `.blanco` archive that contains the second edit. The phone action measures at least
  44 × 44 CSS px. The desktop reconnects for reload while acknowledgments are held and
  sees the restored notice and pending edits. Both journeys reach “Synced” and edit again.

The existing shared-room bootstrap uses the authenticated HTTP routes to open a board.
The reload case exercises persisted outbox recovery with those routes available. The native
archive writer requires the original bytes for any attached image, so an unavailable
original can prevent the archive download while offline. The banner reports the asset read
error and the persisted work remains queued.

Before implementation, the admission test accepted the extra edit and the reopen test
had no outbox status to read. On both desktop and phone, the browser test reached two pending
edits and failed because the banner was absent.

### Mutation tests

Each mutation ran alone in a disposable copy. The targeted test passed with the original code.
Each mutation produced one assertion failure and exit code 1.

| Mutation                                           | Failing assertion                                                                                                             |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Bypass the outbox admission check                  | The third submit returned `ok: true` instead of `QUOTA`.                                                                      |
| Publish count increases only                       | After durable cleanup, the observable outbox stayed at `{ pending: 2, full: true }` instead of `{ pending: 1, full: false }`. |
| Retain the completed entry in the finalizing count | The acknowledgment cleanup did not free the slot. The outbox still showed two pending changes and stayed full.                |

```text
$ npm run test -- packages/shared-client/src/shared-adapter.test.ts -t 'refuses overflow'
Unmodified: 1 passed | 79 skipped (80)
Refusal mutation: 1 failed | 79 skipped (80), exit code 1
Resume mutation:  1 failed | 79 skipped (80), exit code 1
Cleanup mutation: 1 failed | 79 skipped (80), exit code 1
```

### Browser evidence

- Desktop at 1100 × 760 CSS px — `/private/tmp/blanco-task90-evidence/overflow-desktop.png`
- Emulated phone at 390 × 844 CSS px — `/private/tmp/blanco-task90-evidence/overflow-phone.png`

Physical devices were not verified.

### Gate output

The integration gates ran in a disposable copy of `501def4` with the TASK-90 files
overlaid. This isolated the concurrent TASK-91 work. The usual demo ports 4173 and 4174
were in use. Only the copy's Playwright configs used ports 4213 and 4214 for the default and
offline runs.

```text
$ npm run test -- packages/shared-client/src/shared-adapter.test.ts packages/react/src/chrome.test.tsx
Test Files  2 passed (2)
     Tests  89 passed (89)

$ VITEST_MAX_WORKERS=3 npm run check
Prettier, ESLint and workspace typecheck passed.
Test Files  106 passed (106)
     Tests  1311 passed (1311)

$ npm run e2e:shared -w apps/demo -- --output /tmp/blanco-task90-shared-results
31 passed (2.8m)

$ npm run e2e:shared -w apps/demo -- -g TASK-90 --output /tmp/blanco-task90-final-browser
2 passed (9.6s)

$ npm run e2e -w apps/demo -- --output /tmp/blanco-task90-default-results
183 passed (2.7m)

$ npm run e2e:offline -w apps/demo -- --output /tmp/blanco-task90-offline-results
3 passed (6.0s)
```
