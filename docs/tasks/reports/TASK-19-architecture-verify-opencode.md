# TASK-19 U-04 Architecture verification (Antigravity)

## Verdict

**fail** — Scoped done-check passes (7/7), but hard rule 10 raw `edge.put` compatibility enforcement is not effectively proven. Mutants removing bound-bound endpoint compatibility validation in `validateFinal` survived, and a command-level compatibility mutant also survived.

## Done-check output

Ran in `/Users/julianshen/prj/blanco`:

`npx vitest run plugins/architecture/src && npm run typecheck -w @blanco/plugin-architecture && npx eslint plugins/architecture/src --max-warnings 0 && npx prettier --check plugins/architecture/src`

```text
 RUN  v5.1.2 /Users/julianshen/prj/blanco
 ✓ plugins/architecture/src/rules/rules.test.ts (7 tests) 5ms
 Test Files  1 passed (1)
      Tests  7 passed (7)

> @blanco/plugin-architecture@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json

Checking formatting...
All matched files use Prettier code style!
```

## Invariant coverage

| Invariant                                                                                                           | Test                                                                                                                                | Can it fail?                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| U-04 connect identifies compatible endpoints and carries protocol/event/description (product p17 / arch p20)        | `U-04 product p17 / arch p20: blanco.architecture.connect identifies compatible endpoints and carries protocol, event, description` | **Partly.** It rejects incompatible cases, but M1 (removed `authorizeAndExpand` compatibility check) survived, so command-level rejection is not independently proven.                                               |
| U-04 acceptance: moving a service between boundaries leaves edges bound to the same ports                           | `U-04 acceptance: moving a service between boundaries leaves its edges bound to the same ports`                                     | **Yes** for covered `node.place` boundary move.                                                                                                                                                                      |
| U-04 acceptance: deleting a service applies the recorded disposition to each edge                                   | `U-04 acceptance: deleting a service applies the recorded disposition to each edge`                                                 | **Yes.** M3 (`onTargetRemoved` always `free-endpoint`) was killed.                                                                                                                                                   |
| U-04 rename/icon/event preserves identity and direction                                                             | `U-04 product p17: renaming node, changing icon, and renaming event preserve identity and direction`                                | **Yes** for covered text/field updates.                                                                                                                                                                              |
| Hard rule 10: raw `edge.put` cannot create incompatible endpoints or invalid edge metadata                          | `hard rule 10: raw edge.put cannot create incompatible endpoints or invalid edge metadata`                                          | **No.** M2 and M4 (removing bound-bound compatibility validation in `validateFinal`) survived. The suite still passed in temp mutant copy, so raw bound-bound incompatibility enforcement is not effectively proven. |
| Hard rule 11: unknown props survive `blanco.architecture.connect`                                                   | `hard rule 11: unknown props survive blanco.architecture.connect`                                                                   | **Yes.**                                                                                                                                                                                                             |
| Hard rule 5 / manifest / role/input guards                                                                          | `hard rule 5 & permissions: shapes, manifest, and role/input guards behave as specified`                                            | **Partial.** Covers manifest count/command, shape validate/hit/accessible name, viewer denied, empty edgeId rejected; not exhaustive for all invalid inputs/ports.                                                   |
| src/rules imports only model/geometry/rules; no DOM/Konva/Yjs/Node API; no module mutable state; no array-index IDs | Inspection                                                                                                                          | **Yes by inspection.** `rules.ts` imports `@blanco/model`, `@blanco/rules`, local; `shapes.ts` imports `@blanco/model`, `@blanco/rules`; no disallowed imports/APIs/module state observed in `src/rules`.            |

## Mutants

Mutations run in temporary copy `/tmp/task19-arch-verify` (outside repo; symlinked `node_modules` only in temp dir). Command: `npx vitest run plugins/architecture/src`.

| Mutant | Change                                                                            | Result                                                       |
| ------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| M1     | Removed `authorizeAndExpand` endpoint compatibility check                         | **Survived** (7/7 passed)                                    |
| M2     | Removed `validateFinal` bound-bound compatibility issue branch                    | **Survived** (7/7 passed)                                    |
| M3     | `onTargetRemoved` always returns `free-endpoint`                                  | **Killed** (1 failed, 6 passed)                              |
| M4     | Removed entire bound-bound `validateFinal` validation block (ports+compatibility) | **Survived** (7/7 passed) — critical hard rule 10 gap signal |

## Defects

- **D19-ARCH-01 (Major, hard rule 10).** Raw `edge.put` bound-bound incompatibility is not effectively guarded by tests; `validateFinal` compatibility path can be removed without failing suite.
  - **Reproduction:** In `/tmp/task19-arch-verify`, apply M4 (remove bound-bound `validateFinal` validation block in `plugins/architecture/src/rules/rules.ts`), run `npx vitest run plugins/architecture/src`. Result: 7/7 pass.
  - **Suggested fix:** Add failing-first tests for raw `edge.put` with incompatible bound-bound ports (`in->in`, `out->out`, `in->out`, same node/port, missing/unknown port) asserting rejection/problem. Also cover raw `edge.put` path through `runTransaction` so `validateFinal` is exercised.

- **D19-ARCH-02 (Medium, test weakness).** Command-level connect incompatibility not independently proven.
  - **Reproduction:** In temp copy, apply M1 (remove `authorizeAndExpand` compatibility check), run full architecture rules tests. Result: 7/7 pass.
  - **Suggested fix:** Assert `authorizeAndExpand`/command result rejects incompatible endpoints with `RULE_VIOLATION` and affected ids/message, or add a test that would fail if command accepted and only later stages rejected.

## Rule violations

None observed in reviewed implementation scope. `plugins/architecture/src/rules` non-test files import only `@blanco/model`, `@blanco/rules`, and local modules; no DOM/Konva/Yjs/Node APIs/module-level mutable state/array-index identity observed.

Verification process: wrote only this report file; no symlinks created in repo; mutant probes run in `/tmp/task19-arch-verify`.

## Not checked

- Desktop/phone UI flows, SVG export, editor integration.
- Full repo checks / `tools/repo/no-symlinks.test.js`.
- Concurrency/race behavior (not named by U-04 spec).
- Point-bound endpoint behavior and every port/direction combination beyond tests.
- Existing declaration drift outside `plugins/architecture` (no changes observed by status, but not exhaustively audited).
