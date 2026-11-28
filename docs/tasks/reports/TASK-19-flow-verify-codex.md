# TASK-19 U-05 Flow verification

## Verdict

**Fail.** The supplied acceptance tests pass for the edge split and missing-label warning. A raw labelled branch with a free destination passes silently, lane reassignment has no responsible-role behavior, and the mixed core/Flow pipeline skips decision warnings when a core connector is added.

## Done-check output

| Command                                    | Result                                            |
| ------------------------------------------ | ------------------------------------------------- |
| `npx vitest run plugins/flow`              | Exit 0, 1 file, 5 tests passed                    |
| `npm run typecheck -w @blanco/plugin-flow` | Exit 0, no diagnostics                            |
| `npx eslint plugins/flow --max-warnings 0` | Exit 0, no diagnostics                            |
| `npx prettier --check plugins/flow`        | Exit 0, all matched files use Prettier code style |

External probes in `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task19-flow-seq-z2cn1b_5/flow/probe.test.ts` produced **4 passes and 5 failures**. The enclosing directory contains the Vitest config and logs. Run the repository's `node_modules/vitest/vitest.mjs run --root <enclosing directory> --config <enclosing directory>/vitest.config.mjs flow/probe.test.ts` with Node.

## Invariant coverage

| Invariant                                                                | Test                                                                                                                    | Can it fail?                                                                                                                                                                     |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Split one edge atomically and keep the condition on the source side      | Supplied `U-05 acceptance: insertStep replaces one edge with two in a single commit and condition stays on source side` | Yes. F1, F2 and F8 fail this test. External duplicate-ID case confirms the original input remains intact.                                                                        |
| Decision missing-label warning is nonblocking                            | Supplied `U-05 acceptance: unlabelled decision branch is flagged (warning) not rejected`                                | Yes. F3 fails it. Core-owned edge writes escape it in F05-03.                                                                                                                    |
| Unconnected decision branches warn                                       | No supplied test                                                                                                        | F7 survives. External labelled free-endpoint case fails.                                                                                                                         |
| Single valid lane or null                                                | Supplied lane assignment and at-most-one-lane tests                                                                     | F4 fails the invalid-reference test. The cardinality test submits no ops and F5 survives. External raw list, missing ID, self-reference and referenced-lane deletion all reject. |
| Loops allowed, lane motion retains references, reassignment updates role | External cycle, raw lane placement and role reassignment probes                                                         | Cycle and lane placement pass. Role change fails.                                                                                                                                |
| Stable IDs and port direction                                            | Split acceptance and external duplicate-ID and wrong-direction port probes                                              | F8 fails the split. Raw source port `in` rejects.                                                                                                                                |
| Unknown props survive                                                    | Supplied `hard rule 11: unknown props survive insertStep` and external opaque-edge probe                                | Supplied test checks an untouched destination node only. F6 survives. External probe confirms opaque edge props survive and a fallback props condition stays on the source.      |
| Shape/manifest, input contract and deletion disposition                  | Inspection and external schema/bounds cases                                                                             | Four v1 node shapes and Flow manifest present. `free-endpoint` matches the default. Extra command keys and local bounds fail externally.                                         |

## Mutants

Each ran against the supplied suite in a temporary copy. Every change was restored, and the copied source was compared byte for byte against the workspace afterward.

| ID  | Change                                   | Result   |
| --- | ---------------------------------------- | -------- |
| F1  | Omit right edge put                      | Killed   |
| F2  | Retain right-side text condition         | Killed   |
| F3  | Disable missing-label warning            | Killed   |
| F4  | Disable invalid lane reference rejection | Killed   |
| F5  | Disable lane value type validation       | Survived |
| F6  | Drop right edge props                    | Survived |
| F7  | Disable disconnected-decision warning    | Survived |
| F8  | Rename source port `out` to `0`          | Killed   |

## Defects

1. **F05-01 (P2) — Reassignment lacks responsible-role behavior.** Product p18 requires a step moved across lanes to update its responsible role. With lanes L1 and L2 carrying different responsibilities, a raw `field.set` of the activity's `laneId` from L1 to L2 succeeds and changes only that field. The probe supplied a representative draft `responsibleRole` on each lane and the activity and observed the old activity role. The exact field name is open. The source requirement is unmet because this plugin neither models nor derives a role. Define lane responsibility and derive it from the stable lane reference, or update and validate the role with the lane assignment.
2. **F05-02 (P2) — A labelled branch ending at a free point is considered connected.** Give decision D a bound incoming edge, then raw-put an outgoing Flow edge labelled Yes from D to a point. The commit succeeds with an empty warning list. The detector checks whether any outgoing edge starts at D and ignores whether its destination is connected. Warn on each disconnected branch and retain nonblocking behavior. `rules.ts`, `validateFinal`.
3. **F05-03 (P2, integration) — Core connector writes skip Flow warnings.** Register core and Flow rules together. With A → D already present, raw-put an unlabelled `core.connector` from D to B using the valid Flow ports. The commit succeeds with no warning. The shared pipeline schedules final validation for the edge owner and does not schedule the bound endpoint owners on this write. If core connectors are supported, arrange for endpoint-domain validation. If Flow edges alone are supported, specify and enforce that boundary so a core connector cannot silently bypass the warning. The implementer's report identifies core connector ownership as provisional.
4. **F05-04 (P3) — Runtime input accepts keys the draft schema forbids.** Add `extra: 1` to a valid `insertStep` payload. `runTransaction` succeeds although the schema sets `additionalProperties: false`. Reject unexpected keys at the runtime command boundary or explicitly revise the schema contract.
5. **F05-05 (P2) — Shape bounds use plan pose in a local coordinate contract.** An activity at x=30, y=20, r=45 returns those values from `geometry.bounds`. Moving the node changes its reported local bounds. Both step and lane geometry return `node.pose`, and the Konva scene index applies the world transform to those bounds. Return a local rectangle at the origin with zero rotation.

## Rule violations

Production rules use only relative imports and types from model/rules. The workspace dependencies match Kanban. No module-level mutable state, browser/Node API, renderer/CRDT imports, or array-index identities were found. Stable `in`/`out` IDs and a nullable lane reference fit the text. The extra `flowEdgeShape` is unused by the registered shape list and is unnecessary for edge ownership. No protected declaration change was attributable to this plugin.

Default pose/label, Flow edge type, and condition storage remain draft choices. Directional ports serve the split correctly. Source-side condition preservation works for both text and legacy props. Warning-only behavior agrees with acceptance, subject to the missing paths above.

## Not checked

Desktop/mobile tools, export visuals, and live shared sessions. U-05 names no simultaneous-claim outcome. The probe covers collision rejection and intentional loops in the pure pipeline. Only the requested reports were written in the workspace.

## Re-verification

**Fail.** Three of the five original defects are fixed. The lane command handles the reported move, but raw writes still bypass the lane-role invariant. The core wrapper works when explicitly installed, but the original registration still misses the warning, and a mixed transaction can emit it twice.

All scoped checks passed independently. `npx vitest run plugins/flow` reported one file and **10 tests passed**. `npm run typecheck -w @blanco/plugin-flow` and `npx eslint plugins/flow --max-warnings 0` returned no diagnostics. `npx prettier --check plugins/flow` reported all matched files formatted.

The nine original external cases were rerun unchanged, with **7 passed and 2 failed**. The seven new cases produced **2 passed and 5 failed**. One original failure expected raw lane reassignment to synchronize the role. Its new rejection is acceptable for that input because the supported command now performs the update. The new bypass findings establish why the overall role fix remains incomplete.

| Finding | Result                                                                                                                                                                                                                                                                                                                                                                                   |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F05-01  | **Incomplete.** The exact raw lane write between a Review lane and a Publish lane now rejects. The same move via `setLane` commits both the new lane and Publish role, and the input scene stays unchanged. The command also clears the old role on a move to a roleless lane or to null. Raw operations can still reach inconsistent states, as described below.                        |
| F05-02  | **Fixed.** A labelled decision branch ending at a free point commits with a disconnected-branch warning. The intentional cycle remains accepted.                                                                                                                                                                                                                                         |
| F05-03  | **Conditional fix.** The original core connector test still commits with no warning under `[coreRules, createFlowRules()]`. Replacing the core rules with `createFlowAwareCoreRules(coreRules)` produces the warning. The wrapper is opt-in, and `collectRuleSet` currently starts with built-in core rules, so it does not apply this replacement through ordinary plugin registration. |
| F05-04  | **Fixed.** The original `insertStep` request with an extra key now rejects.                                                                                                                                                                                                                                                                                                              |
| F05-05  | **Fixed.** The original translated and rotated activity returns unchanged local bounds. Confirmed by inspection that lane geometry uses the same local convention.                                                                                                                                                                                                                       |

### Remaining and new findings

- **F05-06 (P2, hard rule 10) — Raw role writes bypass lane responsibility.** Use lane L with `responsibleRole: "Review"` and a step in L with that role. Raw `field.set responsibleRole = null` and raw `field.unset responsibleRole` both commit and remove the projected role. A raw `node.add` in L with `responsibleRole: ["Review"]` also commits. Separately, moving a Review step into a valid roleless lane using only a raw `field.set laneId` leaves Review in place, whereas `setLane` clears it. The final check compares only when both values are strings. Shape field access remains writable. Define the optional field's valid values and enforce a consistent lane-linked invariant for raw writes and creation, including missing, null, and roleless transitions. A read-time derivation from lane identity would remove the redundant value if the domain does not need to store it.
- **F05-07 (P3) — The wrapper duplicates warnings in mixed transactions.** With wrapped core and Flow rules registered, seed a bound incoming edge to decision D. Raw-put one unlabelled outgoing core connector and add a raw prop write to D in the same transaction. One warning for that edge becomes two identical missing-label warnings. The connector alone produces one. Both owners independently scan the same final scene. Give the diagnostic one authoritative owner per transaction or deduplicate by issue identity at the aggregation boundary. Separately, ensure F05-03's replacement is actually used in the composed host rules before declaring that integration fixed.

The original probes also still pass for invalid lane IDs and types, deletion of a referenced lane, raw port direction, duplicate IDs with no partial change, and preservation of opaque edge props.

Reproduction files and logs are in `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task19-flow-fixes-z45apgbz`. The Flow implementation in the temporary copy was byte-compared with the workspace before reporting.

```sh
p=/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task19-flow-fixes-z45apgbz
node node_modules/vitest/vitest.mjs run --root "$p" --config "$p/vitest.config.mjs" flow/original-probes.test.ts flow/new-probes.test.ts
```

Only this section was appended in the workspace. No browser or full host plugin integration was exercised.
