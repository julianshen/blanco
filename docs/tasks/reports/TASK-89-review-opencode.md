# TASK-89 review: Workshop vote undo by compensation

Status: three code findings and two test-coverage findings. I found no reachable path where the
private budget, writer or intent appears in a checkpoint, HTTP response, socket frame, activity
entry or production log. I found no double-spend path in the reviewed submit, history, writer and
budget code. Budget, public vote map, intent, writer, receipt and history heads are written in one
`PgliteStorage.commit` transaction, and the crash tests pass.

## Findings, ranked

### 1. High: a closed shared round can be reopened through `localPractice`

**Where:** `plugins/workshop/src/rules/rules.ts:356`. The closed-round guard skips any round whose
_previous_ state had `localPractice: true`. It does not check the next state. `localPractice` is a
writable round field.

**Scenario:** close a shared round, then submit these normal field changes:

1. `localPractice: true` (the round stays closed);
2. `closed: false` (accepted because line 356 skipped the previous local-practice state);
3. `localPractice: false`.

A subsequent `blanco.workshop.vote` is accepted instead of rejected with “Voting round is closed”.
This reopens a round that was shared when it closed, so U-02's freeze and the closed-round
undo/redo skip can be bypassed. The final vote ack in the probe was `applied` at seq 6.

**Confirmed:** yes, in a disposable copy, with a test that closes a shared round, performs the
three field changes, then votes. Expected `reject`; received `{ t: "ack", outcome: "applied" }`.

**Suggested fix:** do not exempt the reopen merely because the previous round was local practice.
Either reject every transition from closed to open, or allow it only while the round remains local
practice (and test that path). A closed local-practice round must not become an open shared round.

### 2. Medium: a local-practice vote gets an Undo target that can never apply

**Where:** `plugins/workshop/src/rules/rules.ts:83` requires exactly one private budget write in
`acceptedWorkshopVote`; `plugins/workshop/src/rules/rules.ts:346` emits no private write for a
local-practice round. The vote therefore has no compensation intent. At
`apps/server/src/submit.ts:748` the generic history path pushes it because the transaction has no
private writes and its inverse is a `field.set` on `votes`. The inverse is later rejected by
`packages/rules/src/pipeline.ts:91`, because `votes` is `command-only`; `planned` is false in
`planInverse`.

**Scenario:** set a round to `localPractice: true`, vote for a candidate, then Undo. GET
`/history/me` returns `undo: { kind: "target", txnId: "local-vote" }`. The Undo ack is `noop` with
`{ id: "candidate-a", field: "votes", reason: "Field cannot be written by this operation" }`; the
vote remains. A local-practice vote is still a `blanco.workshop.vote`, so this conflicts with
“only vote and retract becomes undoable” unless local practice is explicitly excluded in the
contract.

**Confirmed:** yes, in a disposable copy. The vote ack was applied, the history target was the
local vote, and the Undo ack was `noop` with the field-access reason.

**Suggested fix:** either treat a local-practice vote as an accepted effect with no budget write
and record a normal compensation intent, or deliberately exclude local-practice votes from Undo
and do not create a history target for them.

### 3. Medium/low: closing a round creates an Undo target whose inverse is always rejected

**Where:** closing a round is a normal `field.set` on `closed`; `apps/server/src/submit.ts:748`
records it as an ordinary undoable edit. The inverse reopens the round, but
`plugins/workshop/src/rules/rules.ts:356`-`:363` rejects that reopen.

**Scenario:** close a round as its author, fetch history, and Undo the close transaction. The
history target is `close`; the Undo ack is `noop` with
`{ id: "round", field: "closed", reason: "A closed voting round cannot be reopened" }`; the round
stays closed. The noop consumes the close target. If closure is intentionally irreversible, this
target should not be advertised as undoable; if it is undoable, the guard must allow the inverse.

**Confirmed:** yes, in a disposable copy with the owner as the closing actor.

**Suggested fix:** choose one policy. Exclude `closed` transitions from the undo stack, or allow a
history undo of that specific transition while still preventing raw reopen.

## Test claims that are not actually asserted

### Mixed private-writing transaction clears Redo

**Claim:** `docs/tasks/reports/TASK-89-codex.md:15`-`:17` says a mixed private-writing transaction
“clears Redo without entering Undo”. The mixed fixture at
`apps/server/src/recovery.test.ts:2021`-`:2023` runs when the actor's Redo stack is empty. It
checks that the mixed transaction does not replace the Undo head and that its vote writer protects
a later target, but it never creates a Redo and therefore cannot catch a regression that leaves
Redo intact. Add: vote A, Undo A, then a mixed vote B + structural edit; assert Redo is empty and
the mixed contribution writer is B's txn.

### Intent retention beyond source consumption

**Claim:** `docs/tasks/reports/TASK-89-codex.md:18` says intent records follow current Undo and Redo
stack retention. The privacy test at `apps/server/src/recovery.test.ts:2314`-`:2321` checks only
that an Undo consumes/deletes its source intent and creates the inverse intent. There is no test
for an intent dropped by the 100-entry cap or for a Redo-stack intent cleared by a later edit. A
bug in `apps/server/src/workshop-history.ts:184` for either case would be private-only but would
not fail the suite.

## Areas with no finding

- **Privacy:** `privateWrites`, the `blanco.workshop.budget:*` ledger, the
  `blanco.workshop.history.*` writer/intent rows and effects are confined to
  `plugin_private_state`. Checkpoints use `buildCheckpoint`, which has only scene, tombstones and
  engine state; frames and HTTP bodies use normalized public ops and public skipped reasons. No
  production logger prints private state. The existing privacy test's key/value scans pass.
  The test does not exercise logs or export output; there is no production logging or server export
  path for private state, so this is a residual test gap rather than a found leak.
- **Double spend:** submit, vote, compensation, budget write, writer update, intent update,
  receipt and history head are under the same board lock and commit. Budget checks use the
  private ledger with the public-vote fallback; a later same-actor vote/retraction updates the
  writer, and a newer writer or spent budget skips before applying. The two-tab race test and the
  spent-budget Redo test pass. I did not find a separate cross-tab path that spends the same point
  twice; a same-actor new vote clears Redo before a later Redo can use it.
- **Atomicity:** `PgliteStorage.commit` writes the public vote map, budget, intent/writer,
  receipt, history heads and outbox in one transaction. The `before-commit` and `after-commit`
  SIGKILL cases pass and inspect the durable vote map, ledger, receipt and heads.
- **Newer writer:** the writer key is updated for pure votes, mixed votes, Undo and Redo;
  candidate identity, round local-practice and removal clear it; a later writer skips the whole
  group. The tests pass for mixed, independent and rebound cases. The closed-round bypass in
  finding 1 is the exception to closure correctness.

## Evidence

Disposable copy outside the repo, current uncommitted tree, deleted afterwards:

```text
npx vitest run apps/server/src/recovery.test.ts -t 'R-25'              -> 14 passed
npx vitest run apps/server/src/crash.test.ts -t 'keeps vote compensation' -> 2 passed
npx vitest run plugins/workshop/src/rules/rules.test.ts                -> 12 passed
```

The three review probes were appended only to the copy. All three failed as described above; the
local-practice vote and closed-round probes asserted the expected applied/rejected result, and the
close probe reached the noop. No file in the repository was modified except this report.

## Re-check

Re-ran the three probes against the current working tree in a fresh disposable copy
(`/tmp/blanco-task89-recheck`), outside the repository, and deleted the copy afterwards:

1. **Closed-round reopen:** close the round, set `localPractice: true`, then set
   `closed: false`. The reopen is now rejected with `RULE_VIOLATION`: “A closed voting round
   cannot be reopened”, and the round remains closed.
2. **Local-practice Undo/Redo:** vote in a local-practice round, Undo, then Redo. Both acks are
   `applied`; the public vote is `{}` after Undo and `{ yuki: 1 }` after Redo.
3. **Close is not an Undo target:** after closing, `GET /history/me` still targets the earlier
   `setup-workshop` edit, not `close`; neither Undo nor Redo targets the close transaction.

The current tree also contains five regression tests (`TASK89 review 1`–`5`) covering the three
probes plus mixed-Redo clearing and intent retention. All five pass in the disposable copy. The
three code findings and both test-coverage findings above are therefore resolved.
