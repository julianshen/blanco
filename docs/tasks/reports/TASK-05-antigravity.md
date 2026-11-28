# TASK-05 Report: `@blanco/session` adapter contract suite

## Files

- `packages/session/src/contract.ts`
- `packages/session/src/contract.test.ts`
- `packages/session/src/index.ts` (re-exported `./contract`)

## Exports

- `ContractTest` (`contract.ts`, `[draft]`): Minimal runner-agnostic test interface (`describe`, `it`, `expect` with `toBe` and `toEqual`) so the package has no runtime dependency on Vitest.
- `ContractHarness` (`contract.ts`, `[draft]`): Adapter-supplied harness (`open`, `validOps`, `rejectedOps`, `seed`, `settle`) for running the shared session contract.
- `defineAdapterContract` (`contract.ts`, `[draft]`): Shared session contract suite covering all 9 invariants from `TASK-05-session-contract.md` (arch p8, arch p11, hard rule 4, hard rule 9), with a doc comment noting that hard rule 8 requires store-level durability tests in each adapter.

## Commands

- `npx vitest run packages/session/src`: `Test Files  1 passed (1) / Tests  13 passed (13)` (9 contract cases on the fake session + 4 deliberately broken fake sessions failing their targeted cases)
- `npm run typecheck -w @blanco/session`: `> @blanco/session@0.0.0 typecheck / > tsc --noEmit -p tsconfig.json` (exit 0)
- `npx eslint packages/session/src --max-warnings 0`: exit 0 (0 errors, 0 warnings)
- `npx prettier --check packages/session/src`: `All matched files use Prettier code style!` (exit 0)

## Guesses

- `ContractTest`, `ContractHarness`, and `defineAdapterContract` signatures follow `docs/tasks/TASK-05-session-contract.md` and are tagged `[draft]`.
- `text(at).replace` selects the first node-level (slash-free) key in `seed().nodes[0].texts` or falls back to `"title"`, assuming `seed().nodes[0]` is a node whose `texts` field is writable by `TextBinding.replace`.
- For `hard rule 9` `ID_REUSE`, the suite accepts either synchronous rejection from `session.submit` or asynchronous rejection via `receipt.settled`, since local and shared adapters may detect `ID_REUSE` at different stages.

## Contract problems

None. `packages/session/src/contracts.ts` expresses all 9 contract cases without modification. (As noted in `TASK-05-session-contract.md`, hard rule 8 durability cannot be tested through `Session` alone without the adapter's backing store.)

## Not verified

- Real `@blanco/local` and `@blanco/shared-client` adapters (not yet implemented).
- Root `npm run check` (prohibited by `docs/tasks/README.md` while other agents share the working tree).

## Fixes

Implemented items 1 to 3 from `docs/tasks/TASK-05-session-contract.md` ("Review ruling (coordinator)"):

1. **Hard rule 9 effect & dropped-ack checks (`contract.ts`):**
   - Updated `"hard rule 9: resubmitting same txnId with same ops has one effect; different ops settle with ID_REUSE"` to verify `session.snapshot().seq` and `session.snapshot().scene` remain unchanged after the retry settles.
   - Added `"hard rule 9: retrying same txnId before first settles uses one settlement seq"` to test resubmitting the same `txnId` before the first submission settles (dropped-ack case), asserting both receipts settle with the same `seq`, `session.snapshot().seq` matches that `seq`, and `pendingIds` is empty.
2. **Explicit `textAddress(scene)` on `ContractHarness` (`contract.ts`, `contract.test.ts`):**
   - Added `textAddress(scene: Scene): TextAddress` to `ContractHarness` and removed the `firstTextAddress` heuristic.
   - Updated `"arch p8: text(at).replace over the whole field changes read() and snapshot text"` to call `harness.textAddress(scene)`.
3. **Broken fakes for the two new hard rule 9 checks (`contract.test.ts`):**
   - `"detects settled retry advancing snapshot().seq even when receipt seq matches"` (`reapplySettledRetry`).
   - `"detects in-flight retry assigning a second settlement seq before first settles"` (`newSeqOnInflightRetry`).

### Done-check output after fixes

- `npx vitest run packages/session/src`: `Test Files  1 passed (1) / Tests  16 passed (16)` (10 contract cases + 6 broken-fake tests)
- `npm run typecheck -w @blanco/session`: `> @blanco/session@0.0.0 typecheck / > tsc --noEmit -p tsconfig.json` (exit 0)
- `npx eslint packages/session/src --max-warnings 0`: exit 0 (0 errors, 0 warnings)
- `npx prettier --check packages/session/src`: `All matched files use Prettier code style!` (exit 0)

## Fixes 2

Implemented `TSV-01` and `TSV-02` from `docs/tasks/TASK-05-session-contract.md` ("Review ruling 2 (after verification)"):

- **TSV-01 (`contract.ts`, `contract.test.ts`):**
  - Replaced `validOps(scene)` with `validChange(scene): ValidChange` (`{ readonly ops: readonly Op[]; applied(after: Scene): boolean }`).
  - Updated every valid-change case in `defineAdapterContract` to assert `change.applied(beforeScene)` is `false` before submitting and `change.applied(snapshot().scene)` is `true` once settled.
  - Added broken fake `ackWithoutApplying` (`"detects acknowledging a valid change without applying it"`).
- **TSV-02 (`contract.ts`, `contract.test.ts`):**
  - Updated `"arch p11: rejected transaction leaves snapshot unchanged and settles ok false with problem"` to assert `session.snapshot().seq` is unchanged as well as the final scene and empty `pendingIds`.
  - Added broken fake `advanceSeqOnReject` (`"detects a rejected transaction advancing snapshot().seq"`).

### Done-check output after Fixes 2

- `npx vitest run packages/session/src`: `Test Files  1 passed (1) / Tests  18 passed (18)` (10 contract cases + 8 broken-fake tests)
- `npm run typecheck -w @blanco/session`: `> @blanco/session@0.0.0 typecheck / > tsc --noEmit -p tsconfig.json` (exit 0)
- `npx eslint packages/session/src --max-warnings 0`: exit 0 (0 errors, 0 warnings)
- `npx prettier --check packages/session/src`: `All matched files use Prettier code style!` (exit 0)
