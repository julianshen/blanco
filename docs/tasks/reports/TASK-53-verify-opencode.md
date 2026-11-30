# TASK-53 verification: TASK-52 items 4-5, TASK52-10..13, and TASK-53 fixes

Verifier: opencode (not the author). Subject: TASK-52 items 4 and 5 and the TASK52-10..13 fixes,
then TASK-53. Reproductions ran before the diffs were read. All adversarial work ran in a copy at
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t53-verify`; every mutation was restored
and checked with `cmp`. Port 4173 was free and Playwright used it. No repository file was edited
except this report.

## Item 2: TASK-52 items 4 and 5, TASK52-10..13

### Verdicts

| Item                                             | Verdict                       |
| ------------------------------------------------ | ----------------------------- |
| TASK-52 item 4 (rule 11 browser test)            | **Pass**                      |
| TASK-52 item 5 (rule 12 browser tests)           | **Pass**                      |
| TASK52-10, TASK52-11, TASK52-12 (rule 3 checker) | **Pass with TASK53-01 (Low)** |
| TASK52-13 (removal during dispatch)              | **Pass**                      |

### Rule 11 and rule 12 tests

- `npx playwright test e2e/files.test.ts e2e/plugin-phone-conformance.test.ts --reporter=line`
  passed 12 tests in 6.2 s. This includes
  `TASK52-01: native copy keeps opaque records and Duplicate explains why it is unavailable` and
  the seven rule 12 phone workflows (Rack, Org, Workshop, Kanban, Flow, Architecture, Sequence
  Move up).
- `npx playwright test e2e/sequence.test.ts --reporter=line` passed 15 tests in 4.8 s, including
  `TASK52-02: phone lifeline placement matches a timeline drag and explains the ends`.
- `npx playwright test e2e/rack-fab-regressions.test.ts -g 'hard rule 12: Fab' --reporter=line`
  passed the 390 x 844 Fab sheet test.

### TASK52-10..13

`npx vitest run tools/client-state packages/react/src/presence.test.tsx packages/konva/src/scene-index.test.ts`
passed 3 files and 63 tests.

I reconstructed Antigravity's rule 3 matrix from its report as 35 separate fixtures (the report's
grouped rows expand to 35 cases) in `/tmp/probe53.mjs` and ran it against `moduleStateViolations`.
All 35 agree with the corrected expectation: **35/35, zero disagreements**.

- The 13 former misses are now caught: static counter and static `Map`, a listener array mutated by
  an exported function, a mutated object literal, a dictionary and an `Object.create(null)` cache,
  a `Map` subclass, a singleton holding a `Map`, a typed array, a namespace-local array, a default
  object export, and top-level `globalThis` and `window` writes/listeners.
- The two former false positives are now clean: the module-scope `for (let index …)` loop and
  `let` inside a top-level `try`/`catch`.
- The originally caught cases and the allowed cases (frozen and `as const` tables, constants,
  `ReadonlyMap`, type-only or ambient declarations, factories and per-instance fields, and a
  `static readonly` frozen table) are unchanged.

TASK52-13: deleting the `followListeners.has(listener)` guard at `packages/react/src/presence.ts:92`
in the copy makes
`npx vitest run packages/react/src/presence.test.tsx -t TASK52-13` fail at
`expect(removed).not.toHaveBeenCalled()` with one recorded call. The baseline test passes and also
checks that a third subscriber still receives the next dispatch.

### TASK53-01: Low: a mutable export mutated from another module is still missed

`clientModuleState` returned `[]` for a client tree with
`packages/react/src/a.ts` = `export const listeners: Array<() => void> = [];` and
`packages/react/src/b.ts` = `import { listeners } from "./a"; export function subscribe(l: () => void) { listeners.push(l); }`.
The write tracker keeps its resolved bindings per source file, so the write in `b.ts` cannot resolve
the symbol declared in `a.ts`; a bare mutable export with no local write is also allowed. This is the
cross-module form of the listener-array case named in TASK52-10, and it is the shape hard rule 3
calls out (listeners). Codex's report discloses that it does not track references across modules,
and the live-tree scan is still zero findings, so I do not count it as a production violation.
Smallest closing step: resolve imported binding symbols back to their declaring module, or flag
non-readonly exported mutable array/object/`Record` types, and add the two-file fixture.

## Item 3: TASK-53 fixes

### Verdict: **Pass**

The two browser reproductions now pass: `TASK52-01` in `apps/demo/e2e/files.test.ts` and
`TASK52-02` in `apps/demo/e2e/sequence.test.ts` (both included in the runs above).

| Requirement                                                 | Evidence                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Duplicate an unknown-type node is unavailable with a reason | `copyPlan` preflights every copied node, including descendants, before emitting ids or ops (`packages/editor/src/object-commands.ts:194-195`). Availability returns `outside.widget is not installed`; the browser test sees a disabled Duplicate button with that accessible description. |
| Paste of an unknown-type node is unavailable with a reason  | `core.template.insert` uses the same `copyPlan`; the unit test asserts availability false, execute false, and zero `session.submit` calls.                                                                                                                                                 |
| No fake shape and no weakened pipeline                      | The only core change is the placeholder error string; no shape is registered for the fixture type. TASK-53 did not change `packages/rules`, `packages/session` or the editor contracts.                                                                                                    |
| Mixed selection is unavailable as a whole                   | Tested with `[known, placeholder]`, a placeholder alone, and a group whose descendant is a placeholder. The reason names the first missing type in traversal order.                                                                                                                        |
| Move left/right reorder by stable id                        | `lifeline-placement.ts` computes slots and emits `node.place` ops keyed by `node.id`; the tied-slot test reorders by order key without changing X.                                                                                                                                         |
| One transaction per action                                  | One `session.submit` per button press and one `context.commit` per drag; snapshot `seq` rises by one per action, and the phone `submitted()` log grows by one per press.                                                                                                                   |
| Button result equals the timeline drag                      | Both surfaces call the same `reorder` plan. The browser test compares the full persisted scene and the submitted operations after a phone press with the same values after the crossing drag.                                                                                              |
| Disabled with a reason at both ends                         | Browser test asserts `Already the rightmost lifeline` then `Already the leftmost lifeline`; both sheet and sidebar unit tests assert the same. The locked-neighbour test asserts `A lifeline in the move is locked` with no submit.                                                        |
| Targets at least 44 x 44 CSS px on phone                    | The browser test measures the rendered `Move left` and `Move right` boxes at 390 x 844 and requires both dimensions >= 44. The phone chrome also enforces `--phone-target` on every control (`packages/react/src/phone-styles.ts:68`).                                                     |

### Mutations

| Mutation                                                                   | Result                                                                                                     |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| M53-01. Remove the missing-shape preflight from `copyPlan`.                | `vitest … object-commands.test.ts -t TASK52-01` fails both availability tests (2 failed, 30 skipped).      |
| M53-02. Move only the selected lifeline to its neighbour's X in `reorder`. | `vitest … sequence-ui.test.tsx -t 'TASK52-02: sheet'` fails with `[40, 40]` where `[40, 240]` is expected. |

Lowering the Sequence component's own `min-height` did not fail the phone test because the phone
shell's `!important` target sizing still produced 44 px boxes; the measured requirement is met, so I
do not record a finding.

### Scoped done-check

| Command                                                                                                                                                                               | Result                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `npx vitest run tools/client-state tools/types packages/editor/src/object-commands.test.ts packages/react/src/presence.test.tsx plugins/sequence/src/sequence-ui.test.tsx --no-color` | 5 files, 121 tests passed.   |
| `npm run typecheck -w @blanco/editor -w @blanco/plugin-sequence -w @blanco/demo -w @blanco/react -w @blanco/konva`                                                                    | All five exited 0.           |
| `npx eslint tools/client-state tools/types packages/editor packages/react packages/konva plugins/sequence apps/demo --max-warnings 0`                                                 | Exit 0, no diagnostics.      |
| `npx prettier --check` over the same source trees and the touched reports                                                                                                             | All matched files formatted. |

## Not verified

Physical devices (touch, on-screen keyboard, IME, safe area) were not exercised; the phone checks
ran in Chromium mobile emulation. I did not run the full `npm run check` because `apps/server` is
being verified by another author; scoped workspace checks were used instead. The unrelated
working-tree changes in `packages/rules` and `apps/server` were not assessed, and `apps/server` was
not touched.

## Findings

- TASK53-01: Low, item 2, description above. No findings for item 3.

## Re-verify

**Verdict: TASK53-01 is closed. Pass.**

The probe matrix ran before the fixed scanner was read. Work was in a scratch copy at
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t54b-verify`; the mutations were
restored and checked with `cmp`. Only this report was written.

The original two-file probe and the requested variants now detect the shared mutable binding:

| Case                                                                 | Result                                                                       |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Direct import, `listeners.push` in the second file.                  | **Caught.** `packages/react/src/b.ts:2:44: listeners: module state mutated`. |
| Renamed re-export through a barrel (`export { listeners as … }`).    | **Caught** in the importing file, naming the original binding.               |
| Namespace import (`import * as state`, then `state.listeners.push`). | **Caught** in the importing file.                                            |
| Default export of the mutable array, imported and pushed.            | **Caught** in the importing file.                                            |
| Export assignment (`export = listeners`, `import = require`).        | **Caught** in the importing file.                                            |
| Read-only import (`length`, iteration).                              | **Clean.**                                                                   |
| Read-only renamed re-export, default import and export assignment.   | **Clean.**                                                                   |
| Spread copy and push a local copy.                                   | **Clean.**                                                                   |
| Function parameter shadowing the imported name.                      | **Clean.**                                                                   |
| Block-local array with the same name.                                | **Clean.**                                                                   |

**12/12** probe cases agree with the expectation.

| Command                                                       | Result                                          |
| ------------------------------------------------------------- | ----------------------------------------------- |
| `npx vitest run tools/client-state --no-color`                | 49 tests passed, including the whole-tree scan. |
| `npx vitest run tools/client-state -t 'TASK53-01' --no-color` | 4 passed, 45 skipped.                           |
| `npx eslint tools/client-state --max-warnings 0` and Prettier | Both passed.                                    |

Re-read after the probe: `inspectModules` collects bindings from every scanned module before
checking writes (`tools/client-state/module-state.js:146-160`), and `bindingOrigin` resolves
TypeScript alias symbols to the declaring binding (`tools/client-state/module-mutations.js:110-111`).
That matches the fix description; no production source or allowlist changed.

Revert checks, each restored:

- Removing the `checker.getAliasedSymbol` resolution makes the direct, renamed re-export, default
  and export-assignment probes clean; the namespace case still resolves directly.
- Reverting `clientModuleState` to the old per-file `moduleStateViolations` map makes all five
  cross-module cases clean (7/12 agree) and fails the shipped `TASK53-01` tests (3 failed, 1 passed).
  The read-only and local-copy cases stay clean in both reverts.
- No new findings.
