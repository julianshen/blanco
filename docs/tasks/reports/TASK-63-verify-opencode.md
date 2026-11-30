# TASK-52 closure capture and TASK-63 verification (OpenCode)

Verifier: OpenCode. Both changes are Codex's; this is an independent reproduction.

Base: `a74a00a` (S3 committed) plus the uncommitted TASK-52 closure-capture and TASK-63 changes.
Codex's TASK-61 edits in `packages/model`, `contracts-draft`, `packages/shared-client` and
`apps/server` appeared in the working tree during this run; they were left untouched. The closure
probes ran on a snapshot taken before those edits, and a second read-only whole-tree scan on the
current tree also returned no findings. All mutations were made in a scratch copy outside the
repository (`/var/folders/.../opencode/t63-verify`); the repository was not modified except this
report.

## Verdicts

| Item                                                       | Verdict  |
| ---------------------------------------------------------- | -------- |
| 1. Rule 3 closure-capture extension (`tools/client-state`) | **Pass** |
| 2. TASK-63 attribution and phone-trigger checks            | **Pass** |

No defect was found. The closure analysis keeps its documented limit around dynamic escape.

## Checks run

```text
$ npx --no-install vitest run tools/client-state
Test Files  1 passed (1)
     Tests  61 passed (61)          (including the whole-tree test)

$ npx --no-install vitest run tools/client-state packages/react plugins/workshop plugins/flow
Test Files  16 passed (16)
     Tests  211 passed (211)

$ npm run typecheck -w @blanco/react -w @blanco/demo      (exit 0)
$ npx --no-install eslint packages/react apps/demo tools/client-state --max-warnings 0
(exit 0)
$ npx --no-install prettier --check packages/react apps/demo tools/client-state
All matched files use Prettier code style!

$ (apps/demo) npx --no-install playwright test e2e/plugin-phone-conformance.test.ts
9 passed (3.3s)

$ node --input-type=module -e "… clientModuleState(process.cwd()) …"
[]                              (whole-tree scan, current tree)
```

## Item 1: rule 3 closure-capture extension

Independent fixtures were run through `moduleStateViolations` and an independent
`clientModuleState` run, not only Codex's table cases.

| Probe                                                      | Expected             | Observed                                                          |
| ---------------------------------------------------------- | -------------------- | ----------------------------------------------------------------- |
| Module const object written by an exported closure         | flagged `box`        | `box: module state mutated`                                       |
| Module const array written through a handler-local alias   | flagged `listeners`  | `listeners: module state mutated`                                 |
| IIFE-captured `let` returned as a closure                  | flagged `count`      | `count: module state mutated`                                     |
| IIFE-captured const object returned as a method            | flagged `state`      | `state: module state mutated`                                     |
| Captured parameter in a module-initialized callback        | flagged `l`          | `l: module state mutated`                                         |
| Escaped closure calling a named helper over captured state | flagged `count`      | `count: module state mutated`                                     |
| Per-instance factory, direct method                        | **allowed**          | `[]`                                                              |
| Per-instance nested IIFE factory                           | **allowed**          | `[]`                                                              |
| Per-instance state built inside a module IIFE              | **allowed**          | `[]`                                                              |
| Cross-module re-exported retained factory                  | flagged at the write | `packages/react/src/factory.ts:2:16: count: module state mutated` |
| Cross-module factory used only per instance                | **allowed**          | no finding for the consumer                                       |
| Whole-tree scan                                            | no findings          | `[]`                                                              |

### Mutations

Applied and restored one at a time in the scratch copy; targeted runs used
`npx --no-install vitest run tools/client-state/module-state.test.js -t "closure capture"`.

| Mutation                                                                   | Result                                                                                                                                     |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Replace the closure inspector with a no-op                                 | 6 positive fixtures failed. The module-const/alias fixture still passed, because the base mutation scanner already covers module bindings. |
| Bypass `retainedWrite` (always treat a captured binding write as retained) | 1 failure: the “writes that only assemble initialization state” allowed case was wrongly flagged.                                          |
| Remove the retained closure's helper-call capture                          | 1 failure: the escaped-closure-calls-a-named-helper case lost its finding.                                                                 |

Residual limit (as Codex states): dynamic escape through arbitrary assignments, external
higher-order helpers or computed calls is not followed. Static factory returns and calls are.

## Item 2: TASK-63

### Two-provider attribution test

Baseline pass. Making the caption map module-scoped in the scratch copy failed the strengthened
test exactly where intended:

```text
expect(second.queryByText(/Ian just updated/)).toBeNull()
AssertionError: expected <p …(1)></p> to be null
```

The test now forces board B to re-render (its dialog name changes to “Second view updated”) before
asserting B has no caption, and it keeps A's caption and focus. A shared store fails; the real
per-instance store passes.

### A local edit clears the pending caption for that object only

Baseline pass. Two reverts in the scratch copy failed the committed test:

| Mutation                                           | Failure                                                                                   |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Local changes never clear captions (old behaviour) | Failed at the final `queryByText("Ian just updated this sticky note.")` → `toBeNull()`.   |
| Any local change clears every caption              | Failed at the middle assertion after the unrelated local edit: Ian's caption disappeared. |

So the test really distinguishes “same object clears” from “unrelated object keeps”.

### Phone trigger label-in-name and 44 px

The committed e2e adds two `TASK62-01` cases for the Workshop theme trigger and the Flow lane
trigger. Each asserts the visible text, an accessible name starting with that text
(`toHaveAccessibleName(/^…/)`), both bounding-box dimensions at least 44 CSS px, and that a tap
opens the phone dialog. Baseline: all 9 cases in
`apps/demo/e2e/plugin-phone-conformance.test.ts` pass (including the 2 new ones).

Mutations in the scratch copy:

| Mutation                                                      | Result                                                                                                              |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Prefix both triggers' accessible names with “Choose…/Select…” | 2 failures at `toHaveAccessibleName`; the actual names were “Choose Make walking easier” and “Select Route review”. |
| Set the shared phone target token to 32 px                    | 2 failures at the height check: `Expected: >= 44`, `Received: 32`.                                                  |

The size assertion is meaningful because the trigger height is driven by the phone target token;
lowering it reproduced the failure for both examples.

## Not verified

- Physical-device touch hardware, OS-rendered controls, native keyboards and screen readers (the
  phone run used Chromium emulation).
- Dynamic closure escape, as noted above.
- Anything under `packages/model`, `contracts-draft`, `packages/shared-client` or `apps/server`;
  TASK-61 was in progress there and was not read for behaviour or mutated.
