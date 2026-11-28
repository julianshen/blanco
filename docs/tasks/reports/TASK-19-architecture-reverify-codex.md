# TASK-19 U-04 Architecture re-verification

## Verdict

**Fail.** The fixes close both previously reported test gaps. All seven supplied tests pass, and the strengthened suite kills all four original mutants. New probes reproduce hard-rule-10 bypasses through a different edge type in the owned namespace and through retyping an existing architecture dependency.

## Done-check output

| Command                                            | Result                              |
| -------------------------------------------------- | ----------------------------------- |
| `npx vitest run plugins/architecture`              | Exit 0, 1 file, 7 tests passed      |
| `npm run typecheck -w @blanco/plugin-architecture` | Exit 0, no diagnostics              |
| `npx eslint plugins/architecture --max-warnings 0` | Exit 0, no diagnostics              |
| `npx prettier --check plugins/architecture`        | Exit 0, all matched files formatted |

External probes yielded **3 passes and 9 failures**. The source snapshot, tests and logs are under `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task19-arch-recheck-j6zl6mlc`. After restoring mutations I compared the copied source and supplied tests byte for byte with the workspace.

```sh
p=/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task19-arch-recheck-j6zl6mlc
node node_modules/vitest/vitest.mjs run --root "$p" --config "$p/vitest.config.mjs" architecture/probe.test.ts
```

## Invariant coverage

| Invariant                                                                                    | Coverage and result                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connect validates compatibility before expansion and carries protocol, event and description | Supplied U-04 connect test now directly checks command rejection. M1 is killed. Nested fallback and input shape gaps remain.                                                                                                                                                                                               |
| Raw bound-bound writes obey owner-specific compatibility                                     | Supplied hard-rule-10 test rejects in/in, out/out, in/out, missing port and same-node same-port io/io. M2 and M4 are killed by the same-port case. Independent canonical io/io probe confirms RULE_VIOLATION from Architecture, beyond the generic port-direction check. D19-ARCH-01 is fixed for the canonical edge type. |
| Raw metadata writes are validated                                                            | Supplied raw edge.put test kills M5. Independent canonical field-set probes reject malformed protocol, event, description, disposition and nested disposition entries. An alternate owned edge type bypasses those checks.                                                                                                 |
| Single-sided binding remains usable                                                          | Independent probe accepts out → point and point → in, and rejects in → point and point → out.                                                                                                                                                                                                                              |
| Boundary move retains port IDs and direction                                                 | Supplied boundary-move acceptance test passes. The independent nested-connect fallback test fails on the world-coordinate requirement.                                                                                                                                                                                     |
| Deletion applies the recorded disposition                                                    | Supplied deletion acceptance test passes and kills M3. Retyping the edge before deletion removes the original domain behavior.                                                                                                                                                                                             |
| Identity survives rename and icon change                                                     | Supplied rename/icon/event test passes. Port IDs are fixed literals and independent of label or layout by inspection.                                                                                                                                                                                                      |
| Unknown properties survive, with plugin version intact                                       | Supplied unknown-props test kills M6. A separate newer-version edge retains opaque props but has its version rewritten.                                                                                                                                                                                                    |
| Manifest, shape versions, role and input guards                                              | Supplied hard-rule-5/permissions test passes. Five v1 shapes, namespaced command, and viewer gate present. Additional command and endpoint keys still pass the runtime boundary.                                                                                                                                           |

## Mutants

Each mutation ran separately against the supplied suite in the external copy. All six were killed by assertions.

| ID  | Temporary change                                  | Detecting assertion                                     |
| --- | ------------------------------------------------- | ------------------------------------------------------- |
| M1  | Remove command compatibility guard                | Direct authorizeAndExpand rejection in the connect test |
| M2  | Remove the bound-bound incompatibility check      | Raw canonical same-node same-port io/io                 |
| M3  | Always free a removed endpoint                    | Recorded remove-edge disposition                        |
| M4  | Remove the entire bound-bound validation block    | Raw canonical same-node same-port io/io                 |
| M5  | Accept all protocol/event/description value types | Raw edge put with numeric protocol                      |
| M6  | Drop existing opaque props during connect         | Existing custom prop remains on reconnect               |

## Defects

1. **D19-ARCH-03 (P1, hard rule 10) — An owned type suffix bypasses compatibility and metadata checks.** Change only the type of the canonical rejected same-node io/io raw put to `blanco.architecture.unchecked`. It commits. Separately, a raw put of that type with valid endpoints and `props.event = 42` commits, and raw `field.set` to `["dispositions", "s"] = "bogus"` commits on an existing record of that type. The dispatcher assigns the namespace to Architecture, but `validateFinal` filters by exact type. Reject unsupported newly written edge types owned by the plugin, or apply the invariant to every supported owned edge type. Preserve unfamiliar stored data without treating it as editable v1 data.
2. **D19-ARCH-04 (P1, hard rule 10) — Retyping an existing edge escapes its owner.** Register core and Architecture. Seed canonical edge E with valid endpoints and `disposition: "remove-edge"`. Raw-put E as `core.connector` with empty props and the same node's io port at both ends. It commits. Both owners are scheduled, but the Architecture validator no longer sees a canonical final edge with that ID. Conversely, the connect command accepts an existing core connector ID and rewrites it as an Architecture link. Check type continuity for existing IDs on raw writes and reject foreign IDs during command expansion, or define an explicit conversion with checked semantics.
3. **D19-ARCH-05 (P2) — Nested connect writes a local fallback into a world-coordinate field.** Put a default-width service at local origin under a boundary at (300,200). Connect from its out port. Expected fallback is (500,248), but the command adds only the service's local translation and records (200,48). Compose the full ancestor transform with the port point, including rotations. Bound endpoints look up their targets while attached, so the error becomes visible when a consumer needs the fallback.
4. **D19-ARCH-06 (P2, hard rule 11) — Reconnect downgrades an unfamiliar plugin version.** Seed a canonical link with v=7 and an opaque prop, then reconnect its ID with a new event. The command commits v=1 while retaining the opaque prop. Preserve the existing version where supported or refuse to edit the unknown version. Writing a v1 tag onto a record with newer semantics makes later readers interpret it incorrectly.
5. **D19-ARCH-07 (P3) — Runtime input accepts undeclared keys.** A valid connect request with `extra: true` at the root commits. Supplying the same extra inside `from` also commits. Both objects are closed in the draft schema. Check permitted fields at both levels or resolve the schema/runtime discrepancy explicitly.

## Rule violations

Production rules use model/rules and relative imports. No renderer, CRDT, DOM or Node API imports, array-index identities, or module-level mutable state were found. No protected declaration change or new third-party dependency was attributable to Architecture.

The draft in/out/io vocabulary and default free-endpoint disposition are consistent with the spec. Same-node same-port io/io is an explicit rule in the implementation and the regression suite, independently of direction. The directed link type is a reasonable draft representation, but ownership must cover writes using that representation and prevent IDs from escaping it. Per-target disposition works on supported links. The fallback calculation does not conform to the existing world-coordinate contract.

## Not checked

Browser editor integration, delete confirmation UI, phone interactions, reopen/rendered SVG parity and live sessions. U-04 names no contention outcome to simulate. Only this report was written in the workspace.
