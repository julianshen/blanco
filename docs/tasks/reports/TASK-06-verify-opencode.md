# TASK-06 Verification — local session core (`@blanco/local`)

## Scope

- **Task**: `docs/tasks/TASK-06-local-core.md` + coordinator review ruling (items 1-4)
- **Implementer report**: `docs/tasks/reports/TASK-06-codex.md` (Fixes section read)
- **Code reviewed**: `packages/local/src/{adapter.ts,backend.ts,memory-backend.ts,text.ts,json.ts,local.test.ts,index.ts,store.ts}`; `store.ts` treated as coordinator-owned declaration (not modified)
- **Constraints observed**: no implementation changes; no git add/commit/stash/checkout; no root format/check; probes in `/tmp/local-verify-*` outside repo; no repo symlinks

## Scoped done-checks (repo, packages/local)

| Command                                      | Result                  |
| -------------------------------------------- | ----------------------- |
| `npx vitest run packages/local`              | PASS — 1 file, 25 tests |
| `npm run typecheck -w @blanco/local`         | PASS                    |
| `npx eslint packages/local --max-warnings 0` | PASS                    |
| `npx prettier --check packages/local`        | PASS                    |

## Ruling / Codex fixes verification

1. **Private state declared store**: `store.ts` declares `privateState` key `[boardId,key]`, in `WRITE_GROUPS.applyTransaction` and `REOPEN_ORDER`. `TransactionWrite.privateWrites` uses `RulePlan["privateWrites"]`; `memory-backend.applyTransaction` applies/deletes private records atomically with board/scene/journal; adapter reconstructs optimistic private state from `LoadedBoard.privateState`. Tests cover rollback, commit, reopen, null deletion. **Addressed.**
2. **JournalRecord submitted/digest**: `JournalRecord` has `submitted`, `digest`; adapter writes canonical SHA-256 of submitted ops, stores normalized ops in `ops`. No custom `submittedOps/affected/removed` fields. Reopen affected IDs/tombstones derived from normalized journal ops. **Addressed.**
3. **No history capability until implemented**: `capabilities` are `["export"]`; `history.undo/redo` rejected `VALIDATION`; assets unavailable. **Addressed.**
4. **Receipts immutable observations**: receipts remain volatile/local observation; durable completion exposed via `settled`, `snapshot.seq/pendingIds`, status. Loaded committed receipts reconstructed as `local:"persisted"`. **Addressed as accepted.**

## Focused probes (temp dir outside repo, copied src + symlinked node_modules/packages)

| Focus                  | Probe                                                                                                           | Result                                                                                                                                                                               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hard rule 8            | Hold backend write; check receipt volatile, seq unchanged, status not durable, pendingId present; release write | PASS — seq/status advanced only after commit                                                                                                                                         |
| Write-failure rollback | 3 txns queued; fail 2nd backend write with `QUOTA`; capture correction change                                   | PASS — first committed (`n=1`), 2nd/3rd settled `QUOTA`, one correction with affected including `a`, pending cleared, scene restored to after-first; reopen saw only committed state |
| Lease fencing          | Hold tab A write, advance fake clock past expiry, tab B takes lease; release A write                            | PASS — A write settled error, A became `read-only/lease`, pending optimistic state rolled back                                                                                       |
| Lease before expiry    | Open tab B while A lease active                                                                                 | PASS — B opened `read-only/lease`, submit refused `PERMISSION_DENIED`                                                                                                                |
| Hard rule 9 reopen     | Existing tests/probes reviewed                                                                                  | PASS in suite — same txnId+digest returns original receipt; different digest after reopen rejected `ID_REUSE`; loaded committed receipt preserves settlement/seq                     |

## Findings

### RV6-01 (Minor): `adapter.ts` has unused `copy` import

- **Evidence**: `packages/local/src/adapter.ts:22` imports `copy` from `./json` but it is not used.
- **Impact**: Scoped eslint currently passes; may become lint debt if unused-import rule tightens. No behavior impact.
- **Fix**: remove unused import.

### RV6-02 (Note): Lease-loss rollback reason may be masked as generic UNAVAILABLE

- **Evidence**: on write failure with `UNAVAILABLE`, adapter checks lease and rolls back with original failure (`adapter.ts` drain/rollback path). A fenced write can settle `UNAVAILABLE` rather than a lease-specific problem. Task requires rollback/fencing/read-only behavior; it does not require a specific problem code for the fenced write.
- **Impact**: Behavior meets stated task/rule intent; callers get read-only status + rolled-back pending receipts. No change requested unless product wants a distinct code.

## Not verified / residual risk

- Real IndexedDB durability/crash/quota/browser tab locking (memory backend only).
- Asset flows, shared adapter, history undo/redo, publication, epoch/reset behavior.
- Cancellation of in-flight backend operation beyond abort checks around awaits; backend interface has no abort signal.
- Adversarial subscriber/callback mutation/throwing behavior outside current contract assumptions.

## Verdict

**Pass with minor cleanup.** Hard rule 8, write-failure rollback of later pending transactions, lease fencing/read-only behavior, and hard rule 9 across reopen are covered by scoped tests and targeted probes; coordinator ruling items 1-4 are implemented. Only RV6-01 minor unused import observed.
