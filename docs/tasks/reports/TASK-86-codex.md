# TASK-86 shared undo history proposal

Drafted the [proposal](../../proposals/undo-history.md) and added
[proposed R-25](../../specs/revisions.md#r-25-shared-undo-history) to the revision index.
The draft awaits the owner's decision.

## Sources read

- Architecture p15 and p18 in both repository language editions, the sync draft's **Personal
  undo** and **TR-46 T4**, R-13, R-18 and R-19, **Local store**, the open review disposition,
  and the acceptance cases for C-04, C-05, A-04, T-03, T-06 and U-02.
- TASK-56’s implementation and verification reports for the same-epoch reset ruling and
  deferred private inverse work. TASK-65’s report for the session-observed history ruling.
- The model wire and HTTP declarations, client and server schema boundaries, shared adapter
  history and pending store, server submit/inverse/storage paths, and Workshop vote rules.

## Recommendation

1. Read authoritative undo and redo heads for the signed-in actor and current board epoch.
2. Submit the observed revision and target through the existing acknowledged history command.
3. Stream authorized deletion restores as ordered commits, with verified reset fallback.
4. Compensate Workshop votes through current rules and update the private budget atomically.
5. Clear active history on a named restore and explain epoch changes and retention expiry.

## Open questions for the owner

- How long should inverse data and head metadata stay available? Should the first deployment
  begin with empty stacks at cutover, or is importing earlier history required?
- Can the reference service and clients switch to protocol 2 together, or must older clients
  stay connected during rollout?
- Should Workshop compensation close with the voting round, or should the product define a
  distinct reopening or correction action?
- Which text editing-intent and inverse capabilities must ship with the cursor? The draft
  separates standalone text inverse work so unsupported entries stay out of the stack.
- Should a later undo that restores an older value also restore that edit's logical
  last-writer status? The draft keeps the current strict writer check.

## Verification

```text
$ VITEST_MAX_WORKERS=3 npm run check
All matched files use Prettier code style!
eslint . --max-warnings 0
npm run typecheck --workspaces --if-present
Checkpoint verification failed
Test Files  106 passed (106)
Tests       1274 passed (1274)
Duration    33.14s
exit 0
```

The checkpoint diagnostic came from the recovery tests. A final repository formatting check
included the completed proposal, R-25, and this report. Relative proposal and report links
resolve. The contract diffs are illustrative and the checks exercise the existing implementation.
