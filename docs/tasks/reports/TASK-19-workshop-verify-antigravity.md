# TASK-19 U-02 (workshop) Verification Report

## Verdict

**pass with fixes** — The pure rules implementation (`rules.ts`, `shapes.ts`) enforces all U-02 invariants (single-point race, resend no-op/reject, server deadline, room-private budget key, `context.actorId`, retraction >= 0, `localPractice`, and `command-only` `votes`). However, `rules.test.ts` has test-effectiveness gaps: `fieldAccess` (`command-only`) cannot fail under the current test (M6 survived), retraction (`delta: -1`) and `actorId` isolation are untested, `readPrivate` is never exercised independently of `actorSpent`, and `hard rule 11` checks an untouched `round` node rather than the mutated `candidate` node.

## Done-check output

Ran `npx vitest run plugins/workshop/src && npm run typecheck -w @blanco/plugin-workshop && npx eslint plugins/workshop/src --max-warnings 0 && npx prettier --check plugins/workshop/src`:

- `npx vitest run plugins/workshop/src`: `Test Files  1 passed (1)`, `Tests  5 passed (5)`, `Duration  157ms` (`plugins/workshop/src/rules/rules.test.ts`: 5 passed)
- `npm run typecheck -w @blanco/plugin-workshop`: `tsc --noEmit -p tsconfig.json` exited 0
- `npx eslint plugins/workshop/src --max-warnings 0`: exited 0
- `npx prettier --check plugins/workshop/src`: `All matched files use Prettier code style!`

## Invariant coverage

| Invariant (brief / `domains.md` U-02 / `acceptance.md` U-02)                                                                                        | Test in `plugins/workshop/src/rules/rules.test.ts`                                                                                                | Can it fail?                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| With one point left, two `vote` transactions from two sessions of one actor commit one; resend changes nothing; vote after server deadline rejected | `U-02 acceptance: with one point left, two votes from two sessions of one actor commit one; resend changes nothing; late after deadline rejected` | Yes, if deadline check (`M2`), budget check, or private write is broken (though `M5` shows `readPrivate` is masked by `actorSpent` in this setup)                                |
| Budgets kept in room-private state (`readPrivate` / `privateWrites`)                                                                                | `U-02 acceptance...`, `budget is shared across candidates in same round (uses context.now/readPrivate)`                                           | **Partially**: `privateWrites` is checked, but `readPrivate` is masked by `actorSpent` (`M5` survived)                                                                           |
| Actor taken from `context.actorId` and never from `input`                                                                                           | **None** explicitly (tests pass `actor` to `context.actorId` without testing spoofed `input.actorId`)                                             | N/A                                                                                                                                                                              |
| Retracting below zero impossible (`delta: -1`)                                                                                                      | **None**                                                                                                                                          | N/A                                                                                                                                                                              |
| Local practice round expressible (`localPractice: true`, no shared private writes)                                                                  | `local practice round is expressible without shared private budget writes [draft]`                                                                | Yes (killed by `M7`)                                                                                                                                                             |
| Hard rule 10: raw `field.set` cannot change vote counts (`votes` is `command-only`)                                                                 | `hard rule 10: raw votes field.set is command-only and cannot bypass budget/deadline/closed`                                                      | **No** for `fieldAccess`: test sets `{ actor: 2 }` when `budgetPerMember` is `1`, so `validateFinal` still rejects it even if `fieldAccess` returns `"writable"` (`M6` survived) |
| Hard rule 11: unknown props survive `blanco.workshop.vote`                                                                                          | `hard rule 11: unknown props survive vote command`                                                                                                | **No** for `candidate`: test puts `mystery` on `round` (`r1`), which is never mutated by `vote`                                                                                  |

## Mutants

Mutated temporary copies of `plugins/workshop/src/rules/rules.ts` and `plugins/workshop/src/rules/shapes.ts` in `/tmp/workshop-verify` and ran `rules.test.ts` (5 tests):

| Mutant | Change                                                                       | Result                                                                                                                   |
| ------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| M1     | `rules.ts`: deadline `context.now > deadline` changed to `>=`                | **Survived** (no boundary test at `now === deadline`)                                                                    |
| M2     | `rules.ts`: disable `if (deadline !== null && context.now > deadline)`       | **Killed** (`U-02 acceptance...`)                                                                                        |
| M3     | `rules.ts`: disable `if (roundClosed(round))`                                | **Killed** (`hard rule 10: raw votes field.set...`)                                                                      |
| M4     | `rules.ts`: disable `if (nextCount < 0)` retraction guard                    | **Survived** (no test runs `delta: -1`)                                                                                  |
| M5     | `rules.ts`: ignore `context.readPrivate`, always use `actorSpent(scene)`     | **Survived** (every test scene already contains the visible vote in `candidate.props.votes`)                             |
| M6     | `shapes.ts`: `candidateShape.fieldAccess` returns `"writable"` for all paths | **Survived** (the raw `field.set` test uses `{ actor: 2 }` > `budgetPerMember: 1`, which `validateFinal` rejects anyway) |
| M7     | `rules.ts`: `localPractice` still emits `privateWrites`                      | **Killed** (`local practice round is expressible...`)                                                                    |

## Defects

### D19-WORKSHOP-01 (Minor): Test-suite gaps allow 4 of 7 mutants to survive and leave retraction / `actorId` isolation untested

- **Location:** `plugins/workshop/src/rules/rules.test.ts`
- **Details:**
  1. `hard rule 10: raw votes field.set is command-only...` uses `{ actor: 2 }` with `budgetPerMember: 1`, so `fieldAccess` returning `"writable"` is not caught (`M6`). Testing `{ actor: 1 }` with `budgetPerMember: 1` (plus raw `node.add` with `{ a1: 1 }`) fixes this.
  2. No test exercises `delta: -1` (retraction or retracting below zero) (`M4`).
  3. No test checks that `input.actorId` is ignored in favor of `context.actorId`.
  4. `hard rule 11` places `mystery` on `r1` (`round`) instead of `c1` (`candidate`), which is the node `blanco.workshop.vote` actually mutates.
  5. No test exercises `readPrivate` when it differs from visible `candidate.props.votes` (`M5`).

### D19-WORKSHOP-02 (Minor): Dead negative-count check in `validateFinal`

- **Location:** `plugins/workshop/src/rules/rules.ts:251-258`
- **Details:** `asVotes(n.props["votes"])` filters out non-integer and `< 0` entries, so `if (count < 0)` in `validateFinal` is unreachable. (`candidateShape.validate` still catches negative/invalid `votes` on added/mutated nodes.)

## Rule violations

None observed:

- `plugins/workshop/src/rules/*.ts` (non-test code) imports only `@blanco/model` and `@blanco/rules`.
- `plugins/workshop/package.json` matches `plugins/kanban/package.json` dependencies.
- No module-level mutable state, no array index used as identity, no changes to existing shared declarations.
- `[draft]` guesses in `docs/tasks/reports/TASK-19-workshop-opencode.md` match `docs/specs/domains.md` U-02 and `contracts-draft/src/domains.ts`.

## Not checked

- Live multi-session adapter concurrency, anonymous-round commit metadata / presence privacy, offline UI flows, and version-restore closing behavior (out of scope for pure rules).
- Root-level repo checks (`npm run format`, `npm run check`) per `VERIFY.md`.

## Fixes

Closed both defects in `plugins/workshop/src/rules/`:

- **D19-WORKSHOP-01 (`plugins/workshop/src/rules/rules.test.ts`):**
  - Added boundary test at `now === deadline` (`ok: true`, kills `M1`).
  - Tested within-budget raw `field.set` (`{ actor: 1 }` with `budgetPerMember: 1`) and raw `node.add` with forged `votes` (kills `M6`).
  - Added `U-02: retracting below zero is rejected and valid retraction decrements private budget` covering empty retraction, retracting on a zero-vote candidate while holding a vote on another candidate (kills `M4`), and valid `1 -> 0` retraction.
  - Added `U-02: actor is taken from context.actorId and ignores spoofed input actorId`.
  - Added `U-02: readPrivate budget blocks voting even when visible candidate votes are absent` (kills `M5`).
  - Updated `hard rule 11: unknown props survive vote command` to also verify unknown props on the mutated `candidate` node (`c1`).
- **D19-WORKSHOP-02 (`plugins/workshop/src/rules/rules.ts`):**
  - Removed the unreachable `if (count < 0)` loop in `validateFinal` (all values returned by `asVotes` are already non-negative integers).
- **Re-verification:**
  - `npx vitest run plugins/workshop/src`: `Test Files  1 passed (1)`, `Tests  8 passed (8)` (`120ms`).
  - `npm run typecheck -w @blanco/plugin-workshop`: passed.
  - `npx eslint plugins/workshop/src --max-warnings 0`: passed.
  - `npx prettier --check plugins/workshop/src`: passed.
  - Mutation re-check: all 7 mutants (`M1`–`M7`) **KILLED**.
