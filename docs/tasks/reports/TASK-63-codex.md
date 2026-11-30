# TASK-63 Attribution and phone trigger checks

## Files

- `packages/react/src/change-attribution.tsx` clears remote captions for locally edited IDs.
- `packages/react/src/drafts.test.tsx` forces the second board to re-render after the first
  board receives attribution.
- `packages/react/src/inspector.test.tsx` checks that a same-object local edit clears the remote
  caption while an unrelated local edit leaves it visible.
- `apps/demo/e2e/plugin-phone-conformance.test.ts` tests the actual Workshop theme and Flow
  lane triggers at 390 × 844.
- `docs/tasks/reports/TASK-63-codex.md` records the red tests and scoped checks.

## Findings

| Finding   | Result                                                                                                                                                                                | Red evidence                                                                                                                                                                                    |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TASK60-02 | Board B receives its own attribution-free scene update. The change in B's visible dialog name proves it re-rendered. The remote caption remains on A only, and A retains input focus. | Moved the caption map to module scope in a scratch copy. The strengthened test failed at `expect(second.queryByText(/Ian just updated/)).toBeNull()` with `expected <p …(1)></p> to be null`.   |
| TASK60-03 | A local change clears pending captions for affected objects. Other captions retain their original timeout.                                                                            | Before the change, the inspector showed Ian's caption after a local edit to the same object. `AssertionError: expected <p …(1)></p> to be null`.                                                |
| TASK62-01 | Both triggers show the expected visible text, have an accessible name starting with it, have both dimensions at least 44 CSS px, and open a phone dialog.                             | In separate scratch runs, overriding both names caused two `toHaveAccessibleName` failures. Forcing both targets to 32 × 32 caused two size failures with `Expected: >= 44` and `Received: 32`. |

## Commands

```text
$ npx --no-install vitest run packages/react plugins/workshop plugins/flow tools/client-state --no-color
Test Files  16 passed (16)
     Tests  211 passed (211)

$ npm run typecheck -w @blanco/react -w @blanco/demo
(exit 0 in both workspaces)

$ npx --no-install eslint packages/react apps/demo --max-warnings 0
(exit 0, no diagnostics)

$ npx --no-install prettier --check packages/react apps/demo docs/tasks/reports/TASK-63-codex.md
Checking formatting...
All matched files use Prettier code style!

$ npm run e2e -w @blanco/demo -- e2e/plugin-phone-conformance.test.ts --reporter=line
9 passed (3.3s)
```

## Contract problems and limits

No new exports, strings or contract changes. The phone tests used Chromium touch and viewport
emulation in a scratch copy. Physical device behavior remains unverified.
