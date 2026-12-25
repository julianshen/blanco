# TASK-183 · Photo recovery and reload barrier tests

## Part A

On base `b198826`, one failed local photo produced two notices and two reload blockers after opening split view. Both Fab tests passed on the same base. The shared queue now routes each operation to its originating editor. If the originating pane closes, one remaining pane on the same board takes over. Queue registration is scoped to its asset port. Standalone inspectors retain local recovery.

Evidence in `/tmp/blanco-task183-evidence/`: `red.log` contains the two-versus-one assertion; `green.log` records the focused verification. Both screenshot directories include split view at 1440 × 900 and Fab recovery at 390 × 844 and 1440 × 900. Physical phones and screen readers: not verified.

## Rack mount correction

The failing browser case in `b-rack.log` typed Start U 31, dragged the spare switch to U20 and observed a navigation on Update. Only the form Mount button now records its submitted parameters after a successful command. The same browser case passed in `b-rack-green.log`.

## Shared submit-handler audit

Fab placement had the same defect. Confirming a rotation changed the angle but also reset a pending X value from 410 to 400. A rotation or canvas placement now keeps unapplied form values and advances their baseline only when it matches the pose the operation changed. Applying the form clears its draft. The regression failed in `fab-red.log` and all seven Fab UI tests passed in `fab-green.log`.

The sweep covered the Rack equipment inspector and position editor, the Architecture, Flow, Kanban, Org, Sequence, Table and Workshop inspectors, and the SDK position, endpoint, Move by, colour, link, title and scalar fields. I found no other case where a separate drag or command marks unapplied form values as submitted.

## Follow-ups

The owner deferred the stale filename in the Update alert on 2026-12-25. With two image insertions pending, the alert continues to name the first file after it finishes while the second is still pending. The regression test is saved at `/tmp/blanco-task183-evidence/stale-name.patch`.

The owner also deferred the scalar inspector refusal. The reproduction is saved at `/tmp/blanco-task183-evidence/scalar-refused.patch`. Code inspection shows that both real adapters correct the optimistic snapshot. Local rollback applies the inverse, emits a correction and remembers the write failure, which independently refuses reload. On permanent rejection the shared adapter isolates the failed transaction as a draft and replays the scene without it. For a mounted, writable scalar input, React receives the corrected prop as `defaultValue`; the same field key and uncontrolled input keep the user's dirty DOM value. The settled callback displays the problem but does not restore the marker. Thus the field and snapshot can disagree with a real session. Shared reload can proceed once storage is durable, with the rejected operation in the isolated draft. The exact DOM outcome on either adapter was inferred from code, not measured in a browser.

## Part B

All seven test items are covered. The focused run passed 72 unit tests (`final-focus.log`) and eight browser cases (`markers-green.log`). The mutations ran against the Part B tests before their final commit. Product changes used for mutations were restored before the release gate.

| Item | What the tests establish                                                                                                                                                                                                                                             | Mutation evidence                                                                                                                                                                        |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1   | The local adapter can read an attached image before its IndexedDB write settles. Discarding an unattached image releases its bytes and allows reload.                                                                                                                | `mut-keep.log`, `mut-release.log`                                                                                                                                                        |
| B2   | A real local session refuses an insertion while fenced. Before dismissal its staged bytes block reload, and after clicking Dismiss insertion reload succeeds.                                                                                                        | `mut-dismiss.log`                                                                                                                                                                        |
| B3   | A ready notification racing with re-pick submits exactly one insert command for the same asset.                                                                                                                                                                      | `mut-repick.log`                                                                                                                                                                         |
| B4   | A temporary board's own Update entry refuses with the export and removal instructions.                                                                                                                                                                               | `mut-browser.log`                                                                                                                                                                        |
| B5   | Dirty endpoint, custom colour, URL, Move by, title, comment reply, bound field, scalar and Rack mount inputs expose their blockers. Successful scalar and equipment submissions clear theirs.                                                                        | `mut-browser.log`, `mut-bound.log`, `mut-scalar.log`, `mut-equip.log`                                                                                                                    |
| B6   | Unmounting the picker preserves staging and recovery. Retry uses the original command and target. An attach refusal, a retryable upload failure and an outright file rejection expose distinct markers and actions. Dismiss passes the asset ID back to the adapter. | `mut-stage-marker.log`, `mut-unmounted.log`, `mut-photo-marker.log`, `mut-upload-marker.log`, `mut-notice.log`, `mut-retry-command.log`, `mut-retry-target.log`, `mut-photo-dismiss.log` |
| B7   | Update names the pending insertion at the start of the wait. A failed photo attachment prevents activation and gives the photo-specific recovery instructions.                                                                                                       | `mut-name.log`, `mut-refusal.log`                                                                                                                                                        |

All 17 targeted unit mutations and all eight browser mutations failed their corresponding checks. An initial focused lint run flagged five issues in new test code, including async callbacks without awaits. The changed-file lint check passed after correction. The two deferred focused failures are in `b-waiting-insertion.log` and `b-scalar-refused.log`.

## Release verification

The first gate at `585ca9d` exhausted the default Node heap during ESLint (`check.log`). All three browser suites passed on that commit. A check-only rerun with the CI lint heap exposed two lint errors (`check-ci.log`). The cleanup callback needed a block body, and the placement check needed optional chaining. Commit `7dcc327` corrects both.

The final gate ran once on committed tree `7dcc327ece41ce2b48c5e0d2eacce603373ccb10`. Formatting, lint, typecheck and all 1,881 unit tests in 203 files passed. The browser suites ran serially without retries after checking port 4173. All 662 default, 40 shared and 33 offline cases passed. Each log under `/tmp/blanco-task183-evidence/final/` starts with the tested SHA. The subsequent commit updates this report only.

## Fix round 1

At `1ab2bb6`, rotating equipment from 46° to 136° left the draft baseline one floating-point step away from the committed angle. Applying the pending X value of 410 then left X at 400 (`fix1/red-final.log`). After a successful non-form placement, Fab now reads the committed pose from the live node for its baseline. The rotation and canvas `placement.request` tests both verify that Apply commits X = 410 while preserving the other placement changes.

At `72fec95`, `npm run check` passed once with the CI lint heap, including 1,883 tests in 203 files. All 26 focused Fab browser cases and both offline Fab photo cases passed without retries. Logs are in `/tmp/blanco-task183-evidence/fix1/`.
