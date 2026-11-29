# TASK-42 shared client verification

## Verdict

**Pass.** The shared adapter passes its ten-case adapter contract suite, the scoped checks, and every
focus invariant in the request. No defect was found in `packages/shared-client/src`.

The verification used a copy of the current working tree at
`/tmp/blanco-task42-verify.V5SSIK`; mutations ran in
`/tmp/blanco-task42-mutants.dQtphI`. The shared checkout was not written. The reviewed files matched
the shared checkout by SHA-256 at 17:40 CST on 2026-11-29.

## Done-check output

| Command                                                                                                         | Observed output                            |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `npx vitest run packages/shared-client`                                                                         | 2 files passed, 38 tests passed            |
| `npm run typecheck -w @blanco/shared-client`                                                                    | `tsc --noEmit` exited 0                    |
| `npx eslint packages/shared-client --max-warnings 0`                                                            | exit 0, no output                          |
| `npx prettier --check packages/shared-client`                                                                   | all matched files use Prettier code style  |
| `git diff --check -- packages/shared-client docs/tasks/reports/TASK-42-codex.md`                                | exit 0, no output                          |
| `npx vitest run packages/shared-client/src/task42-probe.test.ts packages/shared-client/src/task42-fuzz.test.ts` | 2 files passed, 9 independent tests passed |

The independent probe and fuzz files exist only in the temporary copy; they are not part of the
shipped suite. With them present, the copy ran 47 tests in 4 files and all passed.

## Invariant coverage

| Invariant                                                         | Test or evidence                                                                                                                                                                                                                                                                                                                                                                                                    | Can it fail?                                                                                                                                                                                  |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hard rule 8: a receipt settles only on `ack`                      | `arch p14: ack first cannot settle alone` and `commit first cannot settle alone` deliver one signal, assert `settled` is still false, then deliver the other. `replay` at `shared-adapter.ts:412` settles only in the `ack` branch.                                                                                                                                                                                 | Yes. A mutant that settles in `installCommit` makes the commit-first case fail because `settled` becomes true before `ack`.                                                                   |
| Hard rule 9, resend uses the original id and one effect           | `TR-46 failure 1` loses the ack after the commit, reconnects, and asserts the two submissions are the identical `txn`, the two tickets differ, and the authority accepted one transaction. `sendPending` at `shared-adapter.ts:625` sends `entry.txn` unchanged.                                                                                                                                                    | Yes. A mutant that substitutes a new id on send fails `TR-46 failure 1` at the pending status, and the one-accepted assertion would fail too.                                                 |
| Watermarks compare `(epoch, seq)` pairs                           | `R-13` delivers a live commit gap, duplicates the later commit, and reconnects from the contiguous watermark. `R-18 item 3` restores an epoch. The independent old-epoch probe delivers a captured epoch-1 `ack` and `commit` after the client has installed the epoch-2 checkpoint.                                                                                                                                | Yes. Removing the `frame.epoch < observedEpoch` guard in `receive` makes that probe fail: the new epoch's `seq` becomes 1 and the old node reappears.                                         |
| Drafts are never resent                                           | `R-18 item 3` asserts `h.sent` is empty after the epoch barrier; the 500-schedule check subscribes to every draft and asserts `h.resentDrafts` is empty; the final-reject test drafts both the parent and dependent and preserves unrelated work.                                                                                                                                                                   | Yes. A mutant that leaves an isolated entry in `pending` produces duplicate drafts and makes the 500-schedule model check diverge at schedule 1.                                              |
| Online only after `ready`                                         | `R-18 item 4: reset checkpoint alone does not enter online before ready` installs a checkpoint, withholds `ready`, and asserts `opening`. `drain` at `shared-adapter.ts:889` is the only place that sets `link.live`.                                                                                                                                                                                               | Yes. Setting `link.live = true` during `installCheckpoint` makes the status transition test fail.                                                                                             |
| R-18 item 5 checkpoint reconciliation                             | `R-18 item 5: frozen checkpoint includes own op, ack already known = true/false`; `R-18 item 5: receipt discovery holds the whole chain behind an uncertain checkpoint entry`; the independent unrelated-pending probe checks that an unrelated pending transaction is sent before the child of an uncertain root.                                                                                                  | Yes. Removing `entry.uncertain = true` at `shared-adapter.ts:847` makes the known=false case settle with `VALIDATION` instead of `applied`, because the checkpoint entry is applied twice.    |
| Model check expected state comes from the fake authority          | The 500-schedule case compares both clients to `h.scene()`, derives expected node ids from `h.accepted`, and checks `h.resentDrafts`; it does not read a private adapter projection. The independent 500 mixed-schedule fuzz adds place, remove and text operations and also compares to `h.scene()`.                                                                                                               | Yes. A mutant that skips `this.confirmed = copy(result.value.scene)` in `installCommit` makes the 500-schedule model check fail at schedule 0, because the client scene lacks accepted nodes. |
| TASK42-C01: drafts carry the submitted work                       | `TASK42-C01` checks epoch drafts and submitted text before checkpoint install; the reject test checks `id`, `txnId`, `problem`, `description`, `affected`; the deletion test checks `DELETED` and the submitted text; the independent draft-shape probe compares `ops` exactly, checks `epoch`, `affected`, `description`, and `discard("missing")`/`discard(id)`. `local/src/adapter.ts` has no `drafts` property. | Yes. The assertions name each field; a draft missing `ops`, `affected` or `texts` fails directly.                                                                                             |
| Phase 1 capabilities and absent ports                             | `TASK-42: phase 1 asset port returns unavailable and omitted features have no capability` asserts only `offlineQueue`, absent `presence`, `resources`, `history`, and `UNAVAILABLE` asset methods.                                                                                                                                                                                                                  | Yes. The exact capability array and undefined properties are asserted.                                                                                                                        |
| Limits, rejection chain, backoff, checkpoint origin, text binding | `arch p18: op and UTF-8 frame limits`; `arch p14: a final reject drafts its chain`; `arch p14: repeated retryable rejects back off`; the checkpoint URL cases; the text-binding contract case.                                                                                                                                                                                                                      | Yes. Each asserts a specific code, scheduled delay, fetch count or resulting text.                                                                                                            |
| WebSocket envelope validation                                     | `websocket.test.ts` buffers the hello until open, parses valid frames, closes exactly once on malformed JSON, non-integer seq and epoch 0, and cleanup is idempotent.                                                                                                                                                                                                                                               | Yes. The malformed-frame cases close the connection; removing the validator would leave the socket open.                                                                                      |

## Mutants

Each mutation was applied independently in the mutation copy and restored from the clean copy
afterward.

| Change                                                                | Outcome                                                                                                                                                         |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settle a pending receipt when its commit is installed                 | **Killed.** `arch p14: commit first cannot settle alone` fails: `settled` is true before `ack`.                                                                 |
| Send a new id instead of the stored transaction                       | **Killed.** `TR-46 failure 1` fails at the pending status; the identical-id and one-accepted assertions are then unreachable.                                   |
| Remove the old-epoch guard before buffering `ready`/`commit`          | **Killed.** The independent old-epoch probe fails: the epoch-2 snapshot advances to seq 1 and contains the epoch-1 node.                                        |
| Leave an isolated entry in `pending`                                  | **Killed.** `arch p14: a final reject drafts its chain` gets a duplicate draft; the 500-schedule model check diverges at schedule 1.                            |
| Mark the link live during `installCheckpoint`                         | **Killed.** `R-18 item 4: reset checkpoint alone does not enter online before ready` fails.                                                                     |
| Stop marking unknown transmitted entries as uncertain at a checkpoint | **Killed.** `R-18 item 5: frozen checkpoint includes own op, ack already known = false` settles with `VALIDATION` instead of `applied`.                         |
| Skip updating the confirmed scene in `installCommit`                  | **Killed.** The 500-schedule model check fails at schedule 0 with accepted nodes missing from the client scene, confirming the expected state is the authority. |

No mutant survived.

## Defects

No defects found.

The test double has limits, not product defects. `createAuthority` does not enforce that a
submitted `baseSeq` cannot lead `head`, and its synthetic frames bypass the WebSocket envelope
validator. The adapter never submits a leading `baseSeq` (it uses its own `seq`), and the shipped
transport performs the envelope validation, so neither limit is reachable through the public
adapter path exercised here.

## Rule violations

None found.

- The only workspace change is `packages/shared-client/src/index.ts` plus new files under
  `packages/shared-client/src/`; no `package.json` dependency was added. The new `Draft`,
  `DraftPort` and `Session.drafts` declarations came from coordinator commit `9f98471`.
- No module-level mutable state in the production files: the adapter state is per
  `SharedSession`; `websocket.ts` creates listeners and buffers per connection; `values.ts` has
  only per-instance `Listeners`; `text.ts` has only per-binding anchors.
- No React, Konva, Yjs or Node-only import appears in `packages/shared-client/src`. The injected
  `random` and `clock` are the only time/jitter sources; production code uses no `Math.random` or
  `Date.now`.
- Stable ids are used throughout; no array index is used as an identity.
- `subscribe`, `onMessage`, `onClose`, `text().subscribe` and `drafts.subscribe` return cleanup
  functions, and `close` is idempotent.

## Independent schedules the shipped tests do not generate

These ran in `/tmp/blanco-task42-verify.V5SSIK/packages/shared-client/src/` and all passed:

| Probe                                                                 | Result                                                                                                                               |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Old epoch `ack` and `commit` delivered after the new checkpoint       | Pass. The receipt ends `STALE_EPOCH`, the draft appears, `h.sent` stays at one submission, and the new scene is unchanged.           |
| Unrelated pending work while a checkpoint root is uncertain           | Pass. The authority sends `root`, `root`, `other`, `child` in that order; all settle and the scene matches the authority.            |
| Receipt watchdog after both `ack` and `commit` are lost               | Pass. Clock advances reconnect (the probe allows three), resend the original id, and settle `applied` with one accepted transaction. |
| Handshake watchdog with `ready` withheld                              | Pass. The client requests a fresh ticket and reaches online; the stale ready is ignored.                                             |
| Welcome lowers the role while work is pending                         | Pass. The pending layer is revalidated under `viewer`, becomes a `PERMISSION_DENIED` draft, and the session is read-only role.       |
| Unapplicable confirmed commit                                         | Pass. The client fetches a fresh checkpoint (the probe counts more than one fetch), recovers the authority scene and returns online. |
| Concurrent text, place and delete                                     | Pass. The losing text becomes a `CONFLICT` draft with text `B`; both clients converge to the authority; no draft is resent.          |
| Draft shape (`ops`, `epoch`, `affected`, `description`, discard)      | Pass. The draft fields are exact and `discard("missing")` is ignored.                                                                |
| 500 mixed two-client schedules with add, place, remove, text, restore | Pass. Both snapshots match `h.scene()`, pending ids are empty, statuses are online, accepted ids are unique, no draft is resent.     |

## Guesses checked against the spec

- **Recovery budgets.** The 15-second handshake and receipt watchdog and the 1,024-frame buffer are
  working values, not spec numbers. R-18 and arch p13 require a timeout/overflow restart and
  exponential backoff; the 500 ms–30 s full-jitter ceiling matches the brief. The exact thresholds
  remain unverified for production.
- **Checkpoint receipt discovery.** The guess matches R-18 item 5: unknown transmitted work waits
  outside the projection and is resent under its original id; dependents follow; unrelated work can
  proceed. The independent probe confirms the order.
- **Text positions.** The prefix/suffix anchor shift is a working default. The spec requires
  relative anchors and engine-specific merge; it does not prescribe this algorithm. The contract
  text case and the concurrent-text probe pass.
- **Unsupported confirmed operations.** Asking for a fresh checkpoint is consistent with the
  reset/catch-up path in arch p13 and R-18. The independent structural probe confirms recovery.
- **HTTP boundary.** The adapter resolves the checkpoint URL to the socket origin, rejects `//` and
  `\` paths, passes an absolute URL and an abort signal to `fetchState`, and independently checks
  board, epoch, seq, engine, rules version, tombstones, scene validity and digest. Redirect-origin
  enforcement is the host port's responsibility; it is not verified here.

## Not checked

- A production authority, real browser WebSocket networking, HTTP redirect handling and production
  timeouts. The tests use the deterministic in-memory authority and WebSocket fake.
- Physical-device IME and text composition. Phase 1 uses `text.replaceIf`; engine-specific text
  merge, Yjs and `richTextMerge` are out of scope.
- Durable pending work across a page reload, durable drafts, presence, resources, history, assets
  beyond `UNAVAILABLE`, and private per-actor resources. They are out of phase 1.
- Early-frame buffer overflow (the catch-up buffer overflow and the two watchdogs were checked), a
  checkpoint fetch that hangs until its handshake timer, and the 30 s backoff ceiling under
  repeated retries.
- Edge-address drafts, `text.edit` drafts, empty transactions, very deep scenes and unusual Unicode
  in a frame beyond the existing UTF-8/frame-limit case.
- The shipped model check generates only `node.add`; the independent 500 mixed schedules add
  place, remove and text, but the shipped test remains narrower than the independent one.
- The shared checkout was a snapshot while Codex was editing `packages/shared-client`; the files
  under review matched the temporary copy by SHA-256 at 17:40 CST.
