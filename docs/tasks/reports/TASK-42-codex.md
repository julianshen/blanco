# TASK-42 shared client phase 1

Implementation stopped at contract review. The epoch barrier and deletion recovery require copyable drafts, but a caller holding the declared `Session` has no way to retrieve them.

## Files

- `docs/tasks/reports/TASK-42-codex.md`

## Exports

None.

## Commands

- `npx prettier --write docs/tasks/reports/TASK-42-codex.md`
- `npx prettier --check docs/tasks/reports/TASK-42-codex.md`
- `git diff --check`

The package test, typecheck, lint and formatting gates were not run because implementation stopped before any package or test file changed.

## Guesses

None.

## Contract problems

**TASK42-C01 — The public session contract cannot deliver recoverable drafts.** The task's epoch barrier requires old pending transactions to be retained for copying and never resent automatically. R-18 item 3 also isolates old text bindings. The rejection flow and TR-46 failure path 3 require the user to be able to copy their draft after the projected object no longer exists. [TASK-42 epoch barrier](../TASK-42-shared-client-core.md#design-coordinator-decisions-draft) · [R-18 recovery transitions](../../specs/revisions.md#r-18-recovery-transitions) · [TR-46 failure paths](../../specs/sync-and-server.md#tr-46)

`Adapter.open()` returns `Result<Session>`. `Session.snapshot()` exposes the current scene, epoch, sequence and projected pending IDs. `Change` delivers a snapshot and affected IDs. A failed receipt carries a `Problem`. None exposes the isolated transaction or text once it has been removed from the projection. `TextBinding.read()` serves the bound field, including after rebase, and there is no draft access declaration on the session or binding. Storing an internal list would let the adapter avoid resending drafts, while leaving the copy path unavailable to callers. [Session and Adapter declarations](../../../packages/session/src/contracts.ts) · [Wire Problem declaration](../../../packages/model/src/wire.ts)

**Decision needed.** Declare the SDK access path for isolated drafts. A session-level read API with a change notification would let hosts retrieve drafts while keeping them separate from the authoritative projection. The declaration should identify the old epoch and transaction or text address and carry the recoverable payload. Please also specify whether phase 1 captures only submitted text, or whether the input layer must hand off an unsubmitted IME draft when a binding is invalidated.

## Not verified

The shared adapter, fake authority, contract suite and random schedules were not implemented or run.
