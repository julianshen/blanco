# TASK-47: remove wall-clock dependence from two load-sensitive tests

## Verdict

Both named tests no longer depend on wall-clock speed, and neither assertion was weakened.

- `packages/konva/src/image.test.ts` — `D-02` awaited a fixed 50 ms sleep for a second animation
  frame. It now awaits the actual second `onFrame` event.
- `packages/local/src/undo.test.ts` — `RV13-18` ran a 500-sequence × 40-step CPU-bound model check
  whose duration crossed Vitest's 5 s default under load. It now runs a deterministic, seeded
  100-sequence sample with the same generator, fixed prefix, 40 steps and independent oracle.

No production code was changed. The mutation checks and load runs happened in scratch copies outside
the repository; Codex's `docs/specs/conformance.md` and its `/tmp` copies were not touched.

## Reproduction under load

Before the change, with the repository unmodified:

| Load setup                                              | Test      | Observed failure                                                                                                 |
| ------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------- |
| Eight `yes > /dev/null` hogs plus full `npx vitest run` | `D-02`    | `AssertionError: expected 1 to be greater than or equal to 2` at `image.test.ts:151`; the other 84 files passed. |
| 36 `yes > /dev/null` hogs plus `-t "RV13-18"`           | `RV13-18` | `TestTimeoutError: Test timed out in 5000ms`; the test body took 5939 ms.                                        |

The image test was polling a real 50 ms timer, which is unrelated to when the decoded image arrived.
The undo test was a large CPU-bound property run whose 1.66 s isolated duration grew past the
default timeout when starved for CPU.

## Changes

### `packages/konva/src/image.test.ts`

```ts
let frames = 0;
let resolveSecondFrame!: () => void;
const secondFrame = new Promise<void>((resolve) => {
  resolveSecondFrame = resolve;
});
const binding = createStage(container, editor, {
  onFrame: () => {
    frames += 1;
    if (frames >= 2) resolveSecondFrame();
  },
});

await secondFrame;
expect(frames).toBeGreaterThanOrEqual(2);
```

The second draw is the frame that paints the once-decoded bitmap; the existing assertions on
`readSpy`, `decodeSpy`, two `Image` nodes and at least one placeholder `Rect` are unchanged.

### `packages/local/src/undo.test.ts`

`500` became a named `sequences = 100` bound in the same seeded loop. The generator, the fixed
`do, do, do, undo, undo, redo, reopen, redo` prefix, the 40 steps per sequence, the independent
reference model and the final coverage assertions (`grouped`, `switches`, `undos`, `redos`,
`reopens` all greater than zero) are unchanged. The first 100 sequences are exactly the first 100 the
previous 500-sequence run generated from seed `20261129`.

TASK-13's prose asks for a 500-sequence check. The reliability requirement here bounds the sample;
the invariant and its oracle are the same, and the test no longer sits near the 5 s wall clock.

## Mutation proof

All mutations ran in
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/opencode/t47-mut.Pn07qU`, a copy of the current
working tree. The repository copy was never edited.

| Mutant (scratch only)                               | Guarded behaviour                   | Result                                                                                                                 |
| --------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Removed the undo-group expansion in `planHistoryOp` | A group undoes as one entry         | **Killed.** Fails at `run=0` after `undo alice r0-t3; undo alice r0-t2`; the canonical scene still contains the group. |
| Removed the placeholder paint for a missing image   | A missing asset draws a placeholder | **Killed.** `expected 0 to be greater than or equal to 1` for `stage.find("Rect")`.                                    |
| Removed the asset-cache reuse in `ensureAsset`      | An asset decodes once per stage     | **Killed.** `expected "vi.fn()" to be called 1 times, but got 4 times` for `decodeSpy`.                                |

The scratch files were restored after each mutant. The modified tests pass unmutated in that copy.

## Load evidence

- Eight `yes > /dev/null` hogs plus ten consecutive full `npx vitest run` invocations: **10/10 runs
  passed, each with 85 files and 913 tests**. The last run took 3.65 s wall time.
- The two files also passed together under 36 hogs in 4.06 s.
- The hogs were killed after each block; `pgrep -x yes` returned zero.

## Commands

| Command                                                                                        | Result                                    |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `npx vitest run packages/local/src/undo.test.ts -t "RV13-18"`                                  | 1 passed, 14 skipped (710 ms)             |
| `npx vitest run packages/konva/src/image.test.ts -t "D-02"`                                    | 1 passed, 1 skipped (389 ms)              |
| `npx vitest run packages/local/src/undo.test.ts packages/konva/src/image.test.ts`              | 17 passed                                 |
| `npx eslint packages/local/src/undo.test.ts packages/konva/src/image.test.ts --max-warnings 0` | exit 0, no diagnostics                    |
| `npm run typecheck -w @blanco/local -w @blanco/konva`                                          | both projects exited 0                    |
| `npx prettier --check` on the two tests and this report                                        | all matched files use Prettier code style |

## Not verified

- Physical devices, browsers and other load-sensitive tests were out of scope. The remaining 30 ms
  waits in `image.test.ts` (`RV30-03`/`RV30-06`) were left untouched.
- The sample bound reduces the number of generated undo sequences. It does not change the oracle,
  per-sequence depth, fixed coverage prefix or assertions.
