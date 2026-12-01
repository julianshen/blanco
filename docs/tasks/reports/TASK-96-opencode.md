# TASK-96 report: conformance rules 7–12

Status: re-audited and closed. Codex's TASK-95 is committed, so I applied the replacement text
for sections 7–12 and the new mutation records directly to `docs/specs/conformance.md`. No
production code or public type changed.

## Audit and verdicts

| Rule                                                       | Old verdict                                  | New verdict                            | Closing evidence                                                                                                                                                                                                                   |
| ---------------------------------------------------------- | -------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 7. IME drafts and input identity                           | covered for application behavior             | covered                                | Existing synthetic composition tests at `packages/react/src/canvas.test.tsx:115,133`, `packages/react/src/inspector.test.tsx:67`, `plugins/kanban/src/kanban-ui.test.tsx:224`; current paths and line numbers applied.             |
| 8. Durability before Saved or Synced                       | covered; S2/S3 covered                       | covered                                | Existing IDB, shared-adapter, header, server ACK and S3 recovery tests; current paths applied (`submit.ts:315,361,697`, `recovery.test.ts:289,357,859,1126,1412,1535`).                                                            |
| 9. Retry deduplication and board scoping                   | client partial; server board scoping partial | covered                                | New `packages/shared-client/src/conformance-rule-9.test.ts:47` and new `apps/server/src/conformance-rule-9.test.ts:61`; existing local/server/recovery tests updated.                                                              |
| 10. Trusted revalidation and confirmation                  | client partial                               | covered                                | Existing rules and server tests plus new `apps/demo/e2e/conformance-rule-10.test.ts:51` with the real shared adapter.                                                                                                              |
| 11. Preserve unknown plugin data                           | covered                                      | covered                                | Existing model, native export/import, file and object-command tests; current paths applied.                                                                                                                                        |
| 12. Non-drag alternatives and 44 × 44 CSS px phone targets | partial                                      | covered for the shipped phone surfaces | Existing Rack, Org, Workshop, Flow-lane, Architecture, Sequence, Kanban, Fab, lifeline and core phone checks plus new `apps/demo/e2e/conformance-rule-12.test.ts:40` for Flow branch creation. Physical devices were not verified. |

No row needed a spec decision or production change.

## New tests

- **Rule 9, client retry and digest:** `packages/shared-client/src/conformance-rule-9.test.ts`
  retries changed operations and changed `dependsOn` under the same ID, requires `ID_REUSE`, and
  checks that the adapter sends no second frame.
- **Rule 9, server board scoping:** `apps/server/src/conformance-rule-9.test.ts` commits the same
  `(txnId, payload)` independently on two boards and finds a receipt on each board.
- **Rule 10, shared confirmation:** `apps/demo/e2e/conformance-rule-10.test.ts` holds an ACK for
  an online optimistic write, observes the commit, requires the header to stay
  `Pending sync · 1 changes`, then releases the ACK and requires `Synced`.
- **Rule 12, Flow branch:** `apps/demo/e2e/conformance-rule-12.test.ts` measures the phone
  branch destination, condition and confirmation controls, creates the branch through the
  non-drag panel with condition `Copy ready`, and compares its persisted endpoints with a port
  gesture. The port gesture has no condition field. Native select options are exercised through
  the measured combobox target.

The existing Rule 12 phone workflows remain the inventory for the other plugin gestures; the
new test closes the previously named Flow branch gap.

## Mutations

All mutations ran in disposable copies outside the repository. The unmodified targeted tests
passed before each mutation; each copy was deleted afterwards.

- **M09c — reuse a shared-client receipt for changed content.** Removed the payload comparison in
  `shared-adapter.ts`. `npx vitest run packages/shared-client/src/conformance-rule-9.test.ts`
  failed: expected `ok: false` with `ID_REUSE`, received `ok: true`.
- **M09d — look up a receipt without the board.** Changed `getReceipt` to ignore `board_id`.
  `npx vitest run apps/server/src/conformance-rule-9.test.ts` failed: the second board received
  `reject` where the test requires its own `ack`.
- **M10c — mark a held commit Synced.** Made `saveLabel` return `Synced` while pending.
  `npx playwright test -c playwright.config.mjs e2e/conformance-rule-10.test.ts` failed:
  expected `Pending sync · 1 changes`, received `Synced`.
- **M12b — drop the Flow branch condition.** Changed the branch plan to `texts: {}`.
  `npx playwright test -c playwright.config.mjs e2e/conformance-rule-12.test.ts` failed:
  expected condition `Copy ready`, received `""`.

The four records are now in the Mutation evidence section of
`docs/specs/conformance.md` as M09c, M09d, M10c and M12b.

## Verification

```text
npm run check
Test Files  112 passed (112)
     Tests  1327 passed (1327)
```

Port 4173 was occupied, so the browser suite ran in a disposable copy on port 4287:

```text
npm run e2e -w apps/demo
185 passed (1.9m)
```

The new Rule 10 and Rule 12 files were also run directly in that copy and passed. The shared
suite was not changed; the new Rule 10 test starts the real shared service from the default
suite. The disposable run and mutation copies were deleted.
