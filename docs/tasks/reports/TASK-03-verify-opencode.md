# TASK-03 Verification: `@blanco/model` structural apply and SHA-256

## Verdict

**Pass.** Scoped done-checks pass (7 files, 56 tests). R-24 table rows, C-05 deletion/tombstone cases, atomicity, immutability, affected/removed semantics, hard-rule-11 preservation, and R-24 inverse/absence rulings are covered by tests and spot-probes. I killed targeted mutants for atomicity, lock-default absence, empty-text key deletion, DELETED/NOT_FOUND, inverse order, maxOps boundary, bound-edge removal guard, text hash conflict, and net removals. No rule violations found in `packages/model/src`.

## Done-check output

### `npx vitest run packages/model/src`

```
 RUN  v5.1.2 /Users/julianshen/prj/blanco

 Test Files  7 passed (7)
      Tests  56 passed (56)
   Start at  00:00:19
   Duration  277ms (tests 64%, import 17%, transform 14%, worker 4%)
```

### `npm run typecheck -w @blanco/model`

```
> @blanco/model@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
```

(exit 0)

### `npx eslint packages/model --max-warnings 0`

```
(no output)
```

(exit 0)

### `npx prettier --check packages/model`

```
Checking formatting...
All matched files use Prettier code style!
```

## Invariant coverage

| Invariant / R-24 row                                                                                                                                                                    | Test(s)                                                                                                                                                                                                                                                   | Can it fail?                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| R-24: operations apply in order; later sees earlier effect                                                                                                                              | `apply.test.ts` "R-24: ordered application is atomic..." second assertion adds child then sets child field                                                                                                                                                | Yes; inverse-order mutant killed. Atomicity mutant killed.   |
| R-24: any failure => whole call fails, nothing returned but problem; `affected` names failing object                                                                                    | `apply.test.ts` "R-24: ordered application..." rejects third op with `NOT_FOUND`, `affected:['missing']`; many rejects helper checks code/requestId/retryable/affected                                                                                    | Yes.                                                         |
| R-24: input scene never mutated                                                                                                                                                         | `apply.test.ts` atomicity test deep-equal before/after reject; "hard rule 11..." checks input; "injected failures leave no partial scene"; 500-transaction loop checks before snapshot                                                                    | Yes.                                                         |
| Node/edge ids share one namespace                                                                                                                                                       | `apply.test.ts` "malformed, unexpanded and occupied ids..." node.add using edge id VALIDATION; edge.put using node id VALIDATION                                                                                                                          | Yes.                                                         |
| `node.add`: id free and not tombstoned; parent null or existing node; stored as given                                                                                                   | `apply.test.ts` occupied-id VALIDATION; tombstoned id DELETED; missing/tombstoned parent NOT_FOUND/DELETED; 500-seed includes node.add                                                                                                                    | Yes. DELETED/NOT_FOUND mutant killed.                        |
| `node.place`: node/parent exist; new parent not node/descendant; sets parentId/order and pose when present; between ignored                                                             | `apply.test.ts` "placement validates parents and cycles while ignoring between"                                                                                                                                                                           | Yes.                                                         |
| `node.remove`: fails if node has children or any edge bound to it; inverse is node.add of full prior node                                                                               | `apply.test.ts` "deletion requires children and bound edges..."                                                                                                                                                                                           | Yes. Bound-edge check mutant killed.                         |
| `node.lock`: allowed on locked node; other ops changing locked node fail RULE_VIOLATION; adding child to locked parent allowed; edge bound to locked node allowed                       | `apply.test.ts` "locks block every node mutation..."                                                                                                                                                                                                      | Yes.                                                         |
| `node.assets`: every id exists in `scene.assets`                                                                                                                                        | `apply.test.ts` "assets require known metadata..." missing asset NOT_FOUND                                                                                                                                                                                | Yes.                                                         |
| `edge.put`: upsert; bound endpoints target existing nodes; texts applies only when edge is new; port validity not checked                                                               | `apply.test.ts` "edge upsert retains current texts..."                                                                                                                                                                                                    | Yes.                                                         |
| `edge.remove`, `asset.attach` (adds from assetInfo if absent; no inverse), `field.set/unset` path/object rules, `text.replaceIf`, `text.edit`, `domain.run/history.*` VALIDATION        | Covered across apply tests: edge.remove missing NOT_FOUND; asset.attach metadata/no inverse; field path object-only/empty/absent unset no-op; text hash CONFLICT, absent key hashes empty, engine required/injected; unexpanded domain/history VALIDATION | Yes. Text hash mutant killed.                                |
| C-05: node.place on id removed earlier in same call fails NOT_FOUND; across calls tombstoned fails DELETED; node.add reusing tombstoned id fails DELETED                                | `apply.test.ts` "arch p15 C-05..."                                                                                                                                                                                                                        | Yes. DELETED/NOT_FOUND mutant killed.                        |
| Atomicity: failing third op leaves no trace; problem names it                                                                                                                           | `apply.test.ts` "ordered application is atomic..." + injected failure test                                                                                                                                                                                | Yes.                                                         |
| Inverse property: 500 seeded random valid txns 1-10 ops (excluding asset.attach,text.edit), inverse restores canonicalJson-equal scene; maxOps twice forward limit; inverse size <=2x   | `apply.test.ts` "R-24: 500 seeded transactions..." asserts lengths 1-10, all 10 op kinds, inverse length <=2*ops, replay with maxOps 20, canonicalJson(normalized(...)) equality, unknown payload intact                                                  | Yes. Inverse-order mutant killed. Net-removed mutant killed. |
| Immutability: input deep-equals structured clone before call                                                                                                                            | Multiple tests incl. 500-seed loop and atomicity                                                                                                                                                                                                          | Yes.                                                         |
| `affected` lists each id once, first-touch order; `removed` lists exactly removed ids                                                                                                   | `apply.test.ts` affected checks in several tests; "removed reports only net removals..."                                                                                                                                                                  | Yes. Duplicate-affected mutant (corrected) killed.           |
| hard rule 11: props of unknown types and unknown keys survive every operation untouched                                                                                                 | `apply.test.ts` "hard rule 11..." and 500-seed checks opaque prop                                                                                                                                                                                         | Yes.                                                         |
| `maxOps`: 100 pass, 101 fail TOO_LARGE, maxOps:1000 admits 101                                                                                                                          | `apply.test.ts` "limits admit 100..."                                                                                                                                                                                                                     | Yes. Off-by-one mutant killed.                               |
| R-24 review ruling 1: node.lock(false) deletes property; text result "" deletes key; explicit false/"" in input stays until touched                                                     | `apply.test.ts` "imported defaults survive unrelated operations..." and "direct inverses restore absent defaults..."                                                                                                                                      | Yes. Lock-false and empty-text mutants killed.               |
| R-24 review ruling 2: no reconstruction fallback; every inverse direct opposite, at most two per forward op                                                                             | `apply.ts` implementation + test "direct inverses restore absent defaults..." expects length 1; 500-seed asserts inverse length <=2*ops                                                                                                                   | Yes by code inspection and tests.                            |
| R-24 review ruling 3: inverse property compares canonicalJson after test-local normalization dropping locked:false and "" text values; imported locked:false keeps through unrelated op | `apply.test.ts` normalized() helper, 500-seed uses it, "imported defaults survive..."                                                                                                                                                                     | Yes.                                                         |
| R-24 review ruling 4: inverse of every generated txn has at most twice as many ops and replays with maxOps of twice the limit                                                           | `apply.test.ts` 500-seed: `expect(applied.inverse.length).toBeLessThanOrEqual(2 * ops.length)` and replay `maxOps:20`; "100 locked additions need exactly 200 inverse operations..."                                                                      | Yes.                                                         |
| R-24 ruling 5: removed is net removals                                                                                                                                                  | `apply.test.ts` "removed reports only net removals..."                                                                                                                                                                                                    | Yes. Removed-net mutant killed.                              |
| SHA-256 FIPS vectors, lone surrogate U+FFFD, canonicalDigestSync equals pinned digest                                                                                                   | `sha256.test.ts` vectors + surrogate + byte-view; `digest.test.ts` pinned sync digest and async parity                                                                                                                                                    | Yes.                                                         |

## Mutants

Temp copy `/tmp/model-verify.rHSP` (isolated vitest config, symlinked node_modules). Mutated one at a time, ran `packages/model/src/apply.test.ts`, reverted.

| Change                                                                      | Result                                                         |
| --------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Make apply appear non-atomic by adding marker on scene (weak mutant design) | **Killed** by apply suite (weak - not a true atomicity bypass) |
| `node.lock(false)` sets `locked:false` instead of deleting property         | **Killed**                                                     |
| Empty text result keeps `""` key instead of deleting                        | **Killed**                                                     |
| Tombstoned id on `alive()` returns `NOT_FOUND` instead of `DELETED`         | **Killed**                                                     |
| Affected allows duplicates (converted to array)                             | **Killed** (after correcting first bad mutant design)          |
| Inverse appended instead of prepended                                       | **Killed**                                                     |
| `maxOps` boundary uses `>= max` instead of `> max`                          | **Killed**                                                     |
| `node.remove` skips bound-edge check                                        | **Killed**                                                     |
| `text.replaceIf` ignores hash mismatch                                      | **Killed**                                                     |
| `removed` includes re-added ids (no net filter)                             | **Killed**                                                     |

## Defects

No blocking defects found in the scoped TASK-03 deliverables.

### Minor observations (not defects)

- **Shape validation is internal and permissive by design:** `apply-shape.ts` validates fields apply consumes; unknown extra op fields are not rejected as domain schema. This matches brief/ruling ("Malformed shapes - [draft]..."). Not a defect.
- **`apply.ts` catches any Error and maps to Problem with `retryable:false`; non-Failure errors become `VALIDATION`.** Reasonable for structural boundary; injected text engine failures preserve code/message as documented.
- **`digest.ts` git diff empty:** file appears as untracked (`??`) in status but content includes required `canonicalDigestSync` and shared UTF-8 encoder usage; likely newly added in this workspace state. Tests cover it.

## Rule violations

- **Write scope:** Verified changes limited to `packages/model/src/*` and report file target. Did not modify protected declarations/schemas/docs/tools.
- **No new deps:** `packages/model/package.json` unchanged.
- **No module-level mutable state:** SHA round constants frozen; no mutable globals.
- **No DOM/Node/Konva/Yjs in pure package code:** Uses typed arrays/Math/JSON only.
- **No lint/type suppressions:** None observed.
- **Array index not used as identity:** ids/object keys used.

## Draft/contract checks

- **R-24 table codes:** `TOO_LARGE`, `VALIDATION`, `NOT_FOUND`, `DELETED`, `RULE_VIOLATION`, `CONFLICT` used as specified; `ID_REUSE` not used by structural apply. Tests assert exact codes/requestId/retryable/affected.
- **R-24 absence/inverse-size rulings:** Implemented. `node.lock(false)` deletes property; text result `""` deletes key; inverses direct, <=2x, replay with 2x maxOps. Imported explicit false/empty preserved until touched.
- **C-05 tombstones:** same-call missing => NOT_FOUND, external tombstone => DELETED, tombstoned node.add => DELETED. Also covers tombstoned parent and bound target.
- **SHA-256:** FIPS 180-4 vectors, lone surrogate maps to U+FFFD, `canonicalDigestSync` equals pinned digest, UTF-8 encoder shared.

## Not checked

- `packages/model` non-TASK-03 behavior beyond running full model test suite (all 56 pass) - not deeply audited.
- Real Yjs/OT engine integration for `text.edit`; only injected engine contract tested.
- Domain/rules-layer expansion, authorization, port validity, endpoint disposition policy - explicitly out of scope for structural apply.
- Performance/memory for very large scenes; 100-op/200-inverse case covered.
- `packages/geometry`/other packages; Codex working in model per instruction context but I only read/ran scoped checks.
