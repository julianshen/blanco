# TASK-19 U-06 Sequence verification

## Verdict

**Fail.** Both supplied acceptance assertions pass. Branch membership can still become invalid through the reorder command and raw writes. A top-level first move can also leave an event after a fragment that the plugin's own timeline includes.

## Done-check output

| Command                                        | Result                                            |
| ---------------------------------------------- | ------------------------------------------------- |
| `npx vitest run plugins/sequence`              | Exit 0, 1 file, 6 tests passed                    |
| `npm run typecheck -w @blanco/plugin-sequence` | Exit 0, no diagnostics                            |
| `npx eslint plugins/sequence --max-warnings 0` | Exit 0, no diagnostics                            |
| `npx prettier --check plugins/sequence`        | Exit 0, all matched files use Prettier code style |

External probes in `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task19-flow-seq-z2cn1b_5/sequence/probe.test.ts` produced **3 passes and 6 failures**. The enclosing directory contains the Vitest config and logs. Run the repository's `node_modules/vitest/vitest.mjs run --root <enclosing directory> --config <enclosing directory>/vitest.config.mjs sequence/probe.test.ts` with Node.

## Invariant coverage

| Invariant                                        | Test                                                                                                                          | Can it fail?                                                                                                                                                                                |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linked return follows its call across containers | Supplied `U-06 acceptance: a return cannot be ordered before its call` and raw-op rejection test                              | Yes. S1 fails both and S4 fails raw missing-call validation. Independently moving the enclosing fragment before the call rejects.                                                           |
| Participant layout preserves direction           | Supplied `U-06 acceptance: reordering participants changes no message's source or target`                                     | Checks actual position change and unchanged App → API IDs and label.                                                                                                                        |
| Vertical event order and anchors                 | Supplied `U-06: OrderAnchor variants (first, last, before, after, key) and permissions/input validation` and acceptance tests | S7 fails the no-op assertion. The named test exercises valid before and first, plus rejection paths. Explicit-key success lacks coverage. First with a preceding fragment fails externally. |
| Branch exit impact and membership                | Supplied `U-06 product p19: moving an event out of a fragment branch warns while committing`                                  | S3 fails it. It asserts the new parent and warning without checking the stale branch reference or the raw placement path.                                                                   |
| Raw writes preserve references                   | Supplied hard-rule-10 test and external branch/activation/port attempts                                                       | S2 and S4 fail the supplied test. Bad raw port rejects externally. Dangling branch and activation references commit.                                                                        |
| Stable IDs and branch representation             | Inspection and external `branch labels keyed by IDs reject arrays and port IDs survive pose changes`                          | External test passes. S5 and S6 survive the supplied suite.                                                                                                                                 |
| Opaque props, registration, disposition          | Supplied `hard rule 11: unknown props survive blanco.sequence.reorder`, manifest/defaults assertions, inspection              | Checks unfamiliar prop on the moved event. Four v1 shapes and default `free-endpoint` present.                                                                                              |

## Mutants

Each ran against the supplied suite in a temporary copy. Every change was restored, and the copied source was compared byte for byte against the workspace afterward.

| ID  | Change                                        | Result   |
| --- | --------------------------------------------- | -------- |
| S1  | Reverse linked-return order rejection         | Killed   |
| S2  | Skip source participant reference validation  | Killed   |
| S3  | Disable branch-exit command warning           | Killed   |
| S4  | Accept missing linked-call target             | Killed   |
| S5  | Allow a branch array with valid label entries | Survived |
| S6  | Rename participant port `lifeline` to `0`     | Survived |
| S7  | Remove positional no-op                       | Killed   |

## Defects

1. **S06-01 (P2) — Branch references can dangle and survive a branch exit.** Seed fragment F with branches `{ branch: { label: "new" } }` and a valid child event E with `branchId: "branch"`. Raw `field.set E.props.branchId = "ghost"` commits. Separately, reorder E to top level. The command changes `parentId` to null and warns, but leaves `branchId: "branch"`. Raw `node.place` does the same with no warning. Validate that branch references belong to the current fragment and clear the old branch atomically on exit. For a transfer, resolve a valid destination branch or require the caller to specify one under a clarified contract. Surface branch impact before host submission and reject or report equivalent raw branch exits. The command's existing `RulePlan.warnings` can provide preflight data, while the committed pipeline result alone cannot prove that the UI showed the impact first.
2. **S06-02 (P2) — Placement and validation disagree about timeline siblings.** Seed a root fragment at order `a` with an event inside it and a root event R at `z`. Reorder R to top-level `first`. It remains at `z`, after the fragment's event. `containerEvents` filters out fragments, so the planner decides R is already first. `timelineCompare` includes ancestor fragment keys. Include fragment entries when calculating boundaries for the effective timeline, or explicitly define and consistently apply separate anchor semantics.
3. **S06-03 (P2) — Activation reference validation stops at primitive types.** Add participant P and an activation whose `participantId` is P. Raw-set it to `ghost`. The commit succeeds because shape validation accepts any string and final rules check only event nodes. Validate nonempty activation references against the proper participant/event types, with an explicit draft policy for incomplete activations and start/end ordering.
4. **S06-04 (P3) — Runtime input accepts keys the draft schema forbids.** Add `extra: 1` to a valid `sequence.reorder` payload. The pipeline accepts it although the schema sets `additionalProperties: false`. Validate command payload shape at the runtime boundary, including the chosen anchor variant.

## Rule violations

Production rules use model/rules and relative imports. Workspace dependencies match Kanban. No browser/Node API, Konva/CRDT imports, module-level mutable state, or array-index identity was found. References use stable IDs, branch labels use a map, and the participant/activation port IDs are literals. The defect is relational integrity of the IDs rather than their generation. No protected declaration change was attributable to this plugin.

The draft path ordering is compatible with cross-fragment call/return checking. The placement mismatch above undermines its use for anchors. The layout-only participant choice is verified. Branch impact as a warning fits the nonblocking preview design, but container-only command input leaves specific destination-branch selection open. No branch is chosen implicitly in this verdict.

## Not checked

Desktop/phone interaction, warning timing in the UI, 201/200 rendering or SVG parity, and large diagram performance. U-06 specifies no simultaneous-claim result to simulate. Only the requested reports were written in the workspace.
