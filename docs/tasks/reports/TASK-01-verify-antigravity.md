# TASK-01 Verification Report — Antigravity

## Verdict

**pass**

All 29 tests, TypeScript typecheck, ESLint (`--max-warnings 0`), and Prettier checks pass on `packages/model`. Every invariant in `docs/tasks/TASK-01-model.md` and the settled `R-11` midpoint rule in `docs/specs/revisions.md` (`ai`, `q`, `0i`, `a0i`, and `h` for an empty parent) is covered by non-tautological tests, and all 9 mutants tested in a temporary copy were killed.

## Done-check output

```text
$ npx vitest run packages/model
 ✓ packages/model/src/text-key.test.ts (2 tests) 3ms
 ✓ packages/model/src/indexes.test.ts (2 tests) 3ms
 ✓ packages/model/src/order.test.ts (12 tests) 56ms
 ✓ packages/model/src/digest.test.ts (7 tests) 13ms
 ✓ packages/model/src/validate.test.ts (6 tests) 41ms
 Test Files  5 passed (5)
      Tests  29 passed (29)

$ npm run typecheck -w @blanco/model
> @blanco/model@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
(exit 0)

$ npx eslint packages/model --max-warnings 0
(exit 0)

$ npx prettier --check packages/model
Checking formatting...
All matched files use Prettier code style!
(exit 0)
```

## Invariant coverage

| Invariant                                                                             | Test                                                                                                       | Can it fail                               |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| R-11: valid key non-empty, `0-9a-z`, no trailing `0`                                  | `order.test.ts`: `"R-11: accepts only nonempty lowercase base36 keys not ending in zero"`                  | Yes (M1 killed)                           |
| R-11: `keyBetween(null, null)` is `"h"`                                               | `order.test.ts`: `"R-11: shortest midpoint key between null and null is h"`                                | Yes                                       |
| R-11: `lo < k < hi` bytewise and valid                                                | `order.test.ts`: `"R-11: 2000 seeded insertions stay valid and strictly sorted"`                           | Yes                                       |
| R-11: shortest key & midpoint rounding down (`ai`, `q`, `0i`, `a0i`)                  | `order.test.ts`: `"R-11: shortest midpoint key between ..."` & `"no shorter valid key exists..."`          | Yes (M8 killed)                           |
| R-11: `keyBetween(k, k)` and `lo > hi` report no key                                  | `order.test.ts`: `"R-11: rejects equal, reversed and invalid bounds explicitly"`                           | Yes (M2 killed)                           |
| arch p5: bytewise comparison (no `localeCompare`), `id` tie-break                     | `order.test.ts`: `"arch p5: compares raw keys and tie-breaking ids bytewise"`                              | Yes (M3 killed)                           |
| R-11: 2,000 seeded random insertions                                                  | `order.test.ts`: `"R-11: 2000 seeded insertions stay valid and strictly sorted"`                           | Yes                                       |
| scene.ts `TextKey`: node, part, edge mapping & round-trip                             | `text-key.test.ts`: `"arch p11: node, part and edge text addresses round trip"`                            | Yes                                       |
| Reject empty or `/` segments, not escaped                                             | `text-key.test.ts`: `"arch p11: rejects empty and slash-containing segments instead of escaping"`          | Yes (M4 killed)                           |
| arch p5: `indexScene` maps, sorted children, deduplicated bound edges & assets        | `indexes.test.ts`: `"arch p5: indexes ids, sorted root/parent children, bound edges and asset references"` | Yes (M5 killed)                           |
| arch p5: no input mutation/freezing, repeatable, no array-index identity              | `indexes.test.ts`: `"arch p5: immutable indexes do not mutate or freeze input and are repeatable"`         | Yes                                       |
| arch p5: `duplicate-id` across nodes, edges, shared namespace                         | `validate.test.ts`: `"arch p5: reports duplicate ids across nodes, edges and the shared namespace"`        | Yes                                       |
| arch p5: `unknown-reference` for parent, bound target, asset                          | `validate.test.ts`: `"arch p5: reports all missing parents, bound targets and asset references"`           | Yes                                       |
| arch p5: `parent-cycle` terminates, reports cycle members once                        | `validate.test.ts`: `"arch p5: reports every cycle member once, excluding descendants, and terminates"`    | Yes                                       |
| arch p5: `nonfinite-coordinate` including `w <= 0` / `h <= 0`                         | `validate.test.ts`: `"arch p5: rejects all nonfinite pose coordinates and nonpositive dimensions"`         | Yes (M6b killed)                          |
| hard rule 11 & no `invalid-port` check                                                | `validate.test.ts`: `"hard rule 11: unknown plugins and arbitrary props survive without port validation"`  | Yes                                       |
| arch p5: all defects accumulated                                                      | `validate.test.ts`: `"arch p5: checks both endpoint kinds and accumulates independent defects"`            | Yes                                       |
| arch p24: collections sorted by ASCII id, keys by UTF-16 code unit                    | `digest.test.ts`: `"arch p24: sorts collections and nested keys..."` & `"sorts UTF-16 keys..."`            | Yes (M7, M9 killed)                       |
| arch p24: JSON number spelling, array order, `undefined` omitted, non-finite rejected | `digest.test.ts`: `"uses JSON number spelling..."`, `"omits undefined..."`, `"rejects nonfinite..."`       | Yes                                       |
| arch p24: UTF-8 encoding & pinned digest via injected `sha256`                        | `digest.test.ts`: `"passes canonical bytes..."` & `"encodes non-ASCII titles as UTF-8..."`                 | Yes (checks exact byte array & hash stub) |

## Mutants

Tested in `/tmp/model-verify` (deleted after run):

| Mutant              | Change                                                            | Result     |
| ------------------- | ----------------------------------------------------------------- | ---------- |
| M1 (`order.ts`)     | Remove `&& !value.endsWith("0")` in `isOrderKey`                  | **killed** |
| M2 (`order.ts`)     | Change `lo >= hi` to `lo > hi` in `keyBetween`                    | **killed** |
| M3 (`order.ts`)     | Replace `<` / `>` with `localeCompare` in `compareOrder`          | **killed** |
| M4 (`text-key.ts`)  | Remove `\|\| value.includes("/")` in `segment`                    | **killed** |
| M5 (`indexes.ts`)   | Remove `Set` deduplication on bound endpoints in `indexScene`     | **killed** |
| M6b (`validate.ts`) | Remove `node.pose.w <= 0 \|\| node.pose.h <= 0` check             | **killed** |
| M7 (`digest.ts`)    | Sort object keys with `localeCompare` instead of UTF-16 code unit | **killed** |
| M8 (`order.ts`)     | Round midpoint up `(minimum + maximum + 1n) / 2n`                 | **killed** |
| M9 (`digest.ts`)    | Sort object keys by `codePointAt(0)` instead of UTF-16 code unit  | **killed** |

## Defects

None.

## Rule violations

None. `git status --short packages/model` and `git diff` on protected declarations (`scene.ts`, `wire.ts`, `http.ts`, `result.ts`, `package.json`) show no unauthorized edits, no new dependencies, no module-level mutable state, no array-index identities, and no DOM/Node/Konva/Yjs APIs in non-test code. All `[draft]` choices in `TASK-01-codex.md` are tagged `[draft]` in doc comments, and the `R-11` midpoint logic matches the settled worked cases in `docs/specs/revisions.md`.

## Not checked

- Running `node:crypto` inside `digest.test.ts` itself (blocked by `tsconfig.pure.json` having `types: []`, as documented in `TASK-01-codex.md`; `digest.test.ts` verifies the exact UTF-8 byte sequence passed to the injected `sha256` callback).
- Other workspaces outside `packages/model`.
