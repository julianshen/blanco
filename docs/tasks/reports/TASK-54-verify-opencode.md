# TASK-54 and TASK-55 verification: ER table plugin and missing-rules guard

Verifier: opencode (not the author). Subject: TASK-54 and its report, then TASK-55 and its
`## TASK-55` section. Reproductions ran before the diffs were read. All adversarial work ran in a
copy at `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t54-verify`; every mutation was
restored and checked with `cmp`. Port 4173 was free and Playwright used it. No repository file was
edited except this report; `apps/server` was not touched.

## TASK-54: reference ER table plugin

### Verdict: **Pass with TASK54-01 (Medium)**

The required fixture, port stability, rule rejection, A-06, A-10, phone connection and 44 px sheet
targets all pass. One preservation edge case remains for a `table.*` record whose type the installed
plugin version does not know (TASK54-01).

### Reproduction

| Command                                                                                              | Result                                                                                   |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `npx vitest run plugins/table packages/rules apps/demo/src/examples/examples.test.ts --no-color`     | 6 files, 54 tests passed (550 ms).                                                       |
| `npm run e2e -w @blanco/demo -- e2e/table.test.ts e2e/start.test.ts --timeout=15000 --reporter=line` | 10 passed (5.3 s), including catalog, field walk, phone, A-06 and A-10.                  |
| `npx vitest run --no-color --exclude 'apps/server/**'`                                               | 91 files, 1042 tests passed (5.5 s).                                                     |
| `shasum -a 256 apps/demo/e2e/fixtures/table.blanco`                                                  | `e8b9da892cff5fcd62822b52045469926adea92d6bd2bcd5c1910c9d83bfcd9d`, matching the report. |

### Probes

I added a scratch-only rules probe (not in the tree) and ran it beside the shipped tests.

| Probe                                                                                                                           | Result                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add two fields, bind an edge, rename and move the connected field, remove a different field; compare all port IDs and the edge. | **Pass.** The edge record is unchanged; the connected port keeps `partId:side`; removing an unrelated field leaves the remaining port set unchanged.                                                                 |
| Remove the connected field through the command and through raw `field.set` of the whole `fields` map.                           | **Pass.** Command: `Remove the connected relationships first`. Raw write: `A relationship targets a removed table field`.                                                                                            |
| Duplicate a field name through raw `field.set` of one name and of the whole map.                                                | **Pass.** Both fail with `Field name … already exists`.                                                                                                                                                              |
| Migrate v1 to v2 successfully, then run a throwing migration and a migration that returns a failure.                            | **Pass.** Migration adds `nullable: false` and keeps ports; both failures leave the original canonical scene unchanged and `validateScene` clean.                                                                    |
| A-06: open with the plugin off, see the placeholder and raw data, edit a sticky, save, reopen with the plugin, then re-export.  | **Pass.** The test compares canonical scene values (table nodes plus every edge) and each original node's `props`, `v` and ports. The catalog test separately proves `writeNativeFile` reproduces the fixture bytes. |
| Two taps at 390 x 844 connect the named field ports; every sheet input/button measures at least 44 px.                          | **Pass.** The connection lands on the intended ports and the measured sheet controls are >= 44 CSS px.                                                                                                               |
| A-10: IndexedDB editor plus shared adapter over the same native data; independent selections, focus and listeners.              | **Pass.** Fields added on both; closing the local view leaves the shared input focused and its listeners unchanged.                                                                                                  |

The shipped UI test also confirms one submission per add/rename/move/remove press, the four history
descriptions, and that the same input element survives a rename (IME focus identity).

### TASK54-01: Medium: an unknown `table.*` record blocks edits to known tables

A record in the table namespace whose type this plugin version does not know is a placeholder the
plugin should preserve. `createTableRules.validateFinal` nevertheless rejects any record whose type
starts with `table.` unless it is exactly `table.entity`, even when the record was already present
and unchanged (`plugins/table/src/rules/rules.ts:184-199`).

**Reproduction.** With a ruleset containing core and table rules, a scene with a valid
`table.entity` `a` and an unknown sibling node of type `table.widget` is edited by adding a field to
`a`:

```text
{ ok: false, problem: { code: "RULE_VIOLATION", message: "Unsupported table type change" } }
```

The same result occurs with an unknown `table.futureLink` edge present. The failing object is the
unknown record, but the known table becomes uneditable, which conflicts with P-05 ("the failing
object is identified and the rest stay editable") and hard rule 11's placeholder intent. The current
v1 fixture contains only `table.entity`, so the shipped suite stays green.

**Closing step.** Reject only records that are new in this transaction or whose type changed; skip
unchanged pre-existing unknown records. Add the unknown-node and unknown-edge fixtures.

### Mutations

Each ran separately in the scratch copy and was restored.

| Mutation                                                    | Result                                                                                                                                   |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Derive port IDs from the field index instead of `partId`.   | `plugins/table/src/rules/table.test.ts -t 'connected ports keep'` fails with `Invalid port or endpoint direction` (1 failed, 5 skipped). |
| Remove the duplicate-name issue from `shape.validate`.      | The duplicate-name test fails on raw `field.set` (1 failed, 5 skipped).                                                                  |
| Remove the edge-to-removed-field loop from `validateFinal`. | The connected-port test fails on raw `field.unset` (1 failed, 5 skipped).                                                                |

## TASK-55: missing rules block node writes

### Verdict: **Pass**

### Probes

| Probe                                                                                                                                        | Result                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `createRuleSet` with `tableEntity` but only core rules.                                                                                      | **Pass.** `{ ok: false, code: "VALIDATION", message: "Missing node rules for table.entity" }`; a similar `tabletop` namespace is also rejected. |
| A shape-only ruleset that bypasses registration: raw `node.add`, `field.set` at `["fields",…]`, `node.place` and `node.remove` on the table. | **Pass.** Every operation returns `RULE_VIOLATION` `Missing node rules for table.entity`; the input scene remains canonical-equal.              |
| Core writes on the same ruleset.                                                                                                             | **Pass.** A `core.sticky` placement succeeds.                                                                                                   |
| Unknown placeholder (`missing.card`) plus a core sticky, then an unrelated sticky edit.                                                      | **Pass.** The unknown record is unchanged; creating another unknown node is rejected.                                                           |
| Shipped pipeline tests for `field.unset`, `node.lock`, `node.assets` and `text.replaceIf`.                                                   | **Pass.** The eight node-write cases are covered and rejected.                                                                                  |

### Mutations

| Mutation                                        | Result                                                                                                     |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Revert `knownNode` to the old shape-only guard. | `packages/rules/src/{pipeline,helpers}.test.ts -t 'without owning rules'`: 8 failed, 1 passed, 25 skipped. |
| Remove the ownership loop from `createRuleSet`. | The same command: 1 failed, 4 skipped.                                                                     |

Both match the report's mutation evidence.

### Scoped checks

| Command                                                                                                         | Result                       |
| --------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `npm run typecheck -w @blanco/plugin-table -w @blanco/demo -w @blanco/rules`                                    | All three exited 0.          |
| `npx eslint plugins/table apps/demo packages/rules --max-warnings 0`                                            | Exit 0, no diagnostics.      |
| `npx prettier --check plugins/table apps/demo/package.json apps/demo/src … apps/demo/e2e/table* packages/rules` | All matched files formatted. |

## Not verified

- Full `npm test` including `apps/server`: excluded because another author is editing it. The
  non-server suite is 91 files and 1042 tests.
- Physical devices, real touch hardware, IME, safe area and native keyboard behaviour; the phone
  checks were Chromium mobile emulation.
- S2 server registration, transport and database behaviour for the table rules; `apps/server` was
  out of scope.
- The failing v2 migration was exercised at the rules layer. `migrateScene` is not called by the
  local adapter in the shipped demo, so the failure path was not run through a browser open.
- The 44 px checks measure the sheet's DOM controls. Canvas port hit size is supplied by shared
  phone geometry (`max(hitTolerance.touch, target.min / 2)` = 22 px radius); the table test taps
  exact port centres and does not separately measure a port hit box.
- Unrelated working-tree changes for TASK-51 and TASK53-01 (`apps/server`, `tools/client-state`) were
  not assessed.

## Findings

- **TASK54-01: Medium.** An unknown `table.*` node or edge blocks edits to known `table.entity`
  nodes; see the reproduction and closing step above.
- TASK-55: no findings.

## Re-verify

**Verdict: TASK54-01 is closed. Pass.**

The reproduction ran before the fixed `validateFinal` was read. Work was in a scratch copy at
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t54b-verify`; the mutation was restored
and checked with `cmp`. Only this report was written.

The original probe, an unknown `table.widget` node and an unknown `table.futureLink` edge beside a
known table, now behaves as required:

| Probe                                                                                             | Result                                                                                                                                        |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Add a field to the known table beside the unknown `table.widget` node.                            | **Pass.** The field is added to the known table; the unknown node's canonical record, including `v: 9`, opaque props and texts, is unchanged. |
| Add a field to the known table beside the unknown `table.futureLink` edge.                        | **Pass.** The field is added; the unknown edge's canonical record, including its opaque payload, is unchanged.                                |
| Add a new unknown node (`node.add` of `table.widget`).                                            | **Rejected** because the type has no shape.                                                                                                   |
| Add a new unknown edge (`edge.put` of `table.futureLink`).                                        | **Rejected** with `RULE_VIOLATION` `Unsupported table type change`.                                                                           |
| Retype a `core.connector` edge into the table namespace, and a `table.futureLink` edge out of it. | **Rejected** with `RULE_VIOLATION` `Unsupported table type change` in both directions.                                                        |

Shipped and probe checks:

| Command                                                                                                                                      | Result                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `npx vitest run plugins/table/src/rules/table.test.ts -t 'TASK54-01' --no-color`                                                             | 2 passed, 6 skipped.                           |
| `npx vitest run plugins/table packages/rules apps/demo/src/examples/examples.test.ts --exclude 'plugins/table/src/rules/probe-*' --no-color` | 6 files, 56 tests passed, matching the report. |
| My scratch probe (`probe-reverify.test.ts`)                                                                                                  | 3 passed.                                      |
| `npm run typecheck -w @blanco/plugin-table`, `npx eslint plugins/table tools/client-state --max-warnings 0`, Prettier                        | All passed.                                    |

Re-read after the probe: `validateFinal` now skips a record whose type is unchanged
(`plugins/table/src/rules/rules.ts:191`) while still rejecting a new or changed type in the table
namespace; relationship/port validation below it is unchanged. That matches the fix description.

Revert check: removing `if (old === type) continue;` makes both shipped `TASK54-01` tests fail
(2 failed, 6 skipped) and all three of my probes fail, because a known `table.entity` record is then
rejected too. Restored. No new findings.
