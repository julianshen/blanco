# TASK-52 verification: items 1 to 3 (hard rules 3, 4 and 5)

Verifier: Antigravity (not the author). Subject: Codex's [TASK-52 report](TASK-52-codex.md), items 1 to 3 only. Items 4 and 5 (rules 11 and 12, TASK52-01 and TASK52-02) were out of scope and are not judged here.

## Verdicts

| Item                                   | Verdict                | Summary                                                                                                                                                                                                                       |
| -------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Rule 3 check (`tools/client-state`) | **Pass with findings** | It does what its fixtures and report claim and finds nothing in the tree. It misses most mutable module state that is not a `let` or a `Map`/`Set`/`WeakMap`/`WeakSet` (TASK52-10, 11) and flags two valid forms (TASK52-12). |
| 2. Rule 4 `subscribeFollow` test       | **Pass**               | Fails for four independent breakages of the cleanup. One adjacent guard is untested (TASK52-13, low).                                                                                                                         |
| 3. Rule 5 port-reorder test            | **Pass**               | Fails for four independent breakages, including index-by-position and a cached index.                                                                                                                                         |

## Method

I made an rsync copy of the main checkout without `.git` at `/tmp/blanco-rv52`, linked the root `node_modules`, and copied each workspace's own `node_modules`. All probes and mutations ran there and each mutation was restored; I confirmed `presence.ts` and `scene-index.ts` in the copy equal the main checkout afterwards. Nothing in the main checkout was edited. The only repository write is this report.

## Reproduction

`npx vitest run tools/client-state packages/react/src/presence.test.tsx packages/konva/src/scene-index.test.ts` in the copy: 3 files, 20 tests passed (the three rule 3 tests, the 13 presence tests, the 4 scene-index tests). The root `vitest.config.js` includes `tools/**/*.test.js`, so `npm test` runs the new check. The tree-wide test reports zero findings; I also grepped the six client packages and all plugins for top-level `[]`, `{}` and `new X` bindings, `static` members, and top-level writes to `window`, `document` and `globalThis`. The only hits are `VIEW_COMMAND_IDS` (a `ReadonlySet` constant), `emptyDrafts` (a frozen-by-convention empty `readonly` array) and one `Intl.RelativeTimeFormat`. I found no real violation, so "zero findings" is accurate today.

## Item 1: rule 3 check, adversarial probes

I called `moduleStateViolations` on 32 fixtures (script `probe52.mjs`, deleted with the copy). Result: 17 agree with the expectation, **13 misses** and **2 false positives**. Items below are the ones the brief named, then extras.

| Probe                                                                                                           | Result                                            |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Module-level `let` mutated by an exported function                                                              | Caught (`writable module binding`)                |
| Module `Map` keyed by editor                                                                                    | Caught                                            |
| Lazily initialised singleton (`let instance; instance ??= ...`)                                                 | Caught (it is a `let`)                            |
| `Set` built by an IIFE, `Object.freeze(new Map())`, nested `{ cache: new WeakMap() }`                           | Caught                                            |
| Destructured `export let [a, b]`, `let` in a `.js` file                                                         | Caught                                            |
| **Class static mutable field** (`static count = 0`, `static items = new Map()`)                                 | **Missed**                                        |
| **Module array mutated by an exported function** (`const listeners: Array<() => void> = []; listeners.push(l)`) | **Missed**                                        |
| **Mutable object literal `const` mutated** (`export const state = { camera: 0 }; state.camera += 1`)            | **Missed**                                        |
| Plain object used as a dictionary (`const cache: Record<...> = {}; cache[k] = 1`), `Object.create(null)`        | Missed                                            |
| Subclass of `Map` (`class Reg extends Map`)                                                                     | Missed                                            |
| Singleton instance of an own class holding a `Map` (`export const bus = new Bus()`)                             | Missed                                            |
| Typed array, `namespace` with a mutable array, `export default { count: 0 }`                                    | Missed                                            |
| Top-level `globalThis.x = ...` and `window.addEventListener(...)`                                               | Missed                                            |
| Frozen table, `as const` table, constants, `ReadonlyMap` constant, `ReadonlyMap`-typed lookup                   | Allowed (correct)                                 |
| Type-only `Map` alias and interface members, `declare let`, `declare const`                                     | Allowed (correct)                                 |
| Factory function holding `let` and `Map`, per-instance class fields, `static readonly` frozen table             | Allowed (correct)                                 |
| Module-scope `for (let i = 0; ...)` loop index                                                                  | **False positive** (`i: writable module binding`) |
| `let` inside a module-scope `try { }` block                                                                     | **False positive**                                |

I also ran `clientModuleState` over the whole tree with two planted files. A `let` in `packages/react/src` was reported (`packages/react/src/zz-let.ts:1:12: leaked: writable module binding`). A plugin file containing a module `Array` of listeners plus `static items = new Map()` produced **no finding**. So the misses are real at tree level, not only in fixtures.

### TASK52-10 — Medium — A module array of listeners or any other mutable plain object passes the check

Hard rule 3 names listeners and shortcuts explicitly, and the commonest way to leak them is `const listeners: Array<() => void> = []` mutated by `subscribe`. The check only reports `let`/`var` and four collection classes (`Map`, `Set`, `WeakMap`, `WeakSet`, by lib symbol name). Arrays, plain `{}` objects (`state`, `cache`), typed arrays, `export default {...}` and subclasses of `Map` are invisible. The report's own wording ("module-scope mutable `Map`, `Set`, `WeakMap` and `WeakSet`") matches the implementation, but the brief's goal is "module-scope writable bindings and mutable state"; this leaves the usual violation uncovered.

Smallest closing step: also report a module-level `const` whose type is a mutable array, an object-literal type with a writable property, or a `Record` without `readonly`, unless it is `as const`, `Object.freeze`d or a `readonly`/`Readonly`-typed table. Add the array-of-listeners and mutable-object fixtures to the "detects" test and keep the frozen and `as const` fixtures in the "allows" test. Whole-tree run: I found no existing hit by grep, so the tree should stay clean.

### TASK52-11 — Medium — Class `static` mutable fields, module-singleton instances and global writes are not inspected

`visit` returns at every class-like node, so `static count = 0` and `static items = new Map()` are never examined (the report's fixtures only check instance fields). A singleton `export const bus = new Bus()` where `Bus` owns a `Map` is not flagged because the check only looks at the declared type's symbol name. Top-level `globalThis.x = ...` and `window.addEventListener(...)` statements are not variable declarations and are skipped.

Fix: visit class members and report any non-`readonly` `static` property, and report non-`readonly` static `Map`/`Set` regardless of type; add a fixture for each. The singleton and global-write cases can be left to a separate lint rule, but the report should list them under "Not verified"; today its limitation paragraph mentions only casts and opaque closures.

### TASK52-12 — Low — False positives on module-scope loop indices and block-scoped `let`

`for (let i = 0; i < n; i++) table.push(i)` at module scope, and `let` in a top-level `try`/`catch` or `if` block, are reported as `writable module binding`, because `visit` descends into statements and treats every non-`const` list as module state. These are block-scoped, not retained after load. The tree has none today, but a first such loop would fail `npm test` with a misleading message and tempt an allowlist the brief forbids.

Fix: only report a `var`/`let` whose declaration list is a direct child of the source file (or `export`), not one nested in a block, loop initialiser or `catch`. Add the loop fixture to the "allows" test.

## Item 2: rule 4 test, `packages/react/src/presence.test.tsx`

Test: "hard rule 4: removing one Follow listener twice leaves the other subscribed". It passes on the baseline. I broke `packages/react/src/presence.ts` (`subscribeFollow` cleanup at line 198) in the copy, one mutation at a time, and ran only this test:

| Mutation                                                                                                    | Result                                                                 |
| ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Cleanup calls `followListeners.clear()`                                                                     | **Caught**, `expected "vi.fn()" to be called 2 times, but got 1 times` |
| Second call removes a neighbour (`delete(listener)` fails, then delete the last one, as `splice(-1)` would) | **Caught**, same message                                               |
| Cleanup is a no-op                                                                                          | **Caught**, `expected "vi.fn()" to be called 1 times, but got 2 times` |
| Cleanup always removes the oldest listener instead of its own                                               | **Caught**, same as the first                                          |
| Drop the `followListeners.has(listener)` guard in the dispatch loop (`presence.ts:92`)                      | **Survived** (see TASK52-13)                                           |

The "twice" and "other subscribed" parts both matter: the two assertions on `second` (1 call, then 2 calls) and on `first` (stays at 1) separate "removes too much" from "removes too little".

### TASK52-13 — Low — Removal during dispatch is not covered

The dispatch loop skips a listener that was unsubscribed by an earlier listener in the same notification (`if (followListeners.has(listener)) listener()`). No test removes a listener from inside another listener, so deleting the guard survives. This is outside the item's stated scope (partial cleanup), but it is the same rule 4 surface.

Smallest closing test (owner `packages/react`): subscribe A and B, have A call B's cleanup, trigger one follow change, assert B was not called.

## Item 3: rule 5 test, `packages/konva/src/scene-index.test.ts`

Test: "hard rule 5: reordering a shape's ports preserves its bound edge ID and endpoint". It passes on the baseline. I broke `endpointPoint` in `packages/konva/src/scene-index.ts` (port lookup at line 79 to 80):

| Mutation                                                                         | Result                                                                                |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Port by position `.at(1)` (right before the reorder, wrong after)                | **Caught** at the final `toEqual(before)` (record deep-equality failed after reorder) |
| Port by position `.at(0)`                                                        | **Caught** at the first `toMatchObject` (wrong endpoint before the reorder)           |
| Index of the port cached on first sight and reused after the reorder             | **Caught** at the final `toEqual(before)`                                             |
| Stop looking the port up after the first build (second update uses the fallback) | **Caught** at the final `toEqual(before)`                                             |

The test covers the incremental path (`update(board, [target.id])`) that the reorder actually exercises, and asserts the edge ID list as well as both endpoints, so a re-keying to an index would fail on `edgeIds()`.

## Done-check output

| Command (in the copy)                                                                                           | Result                                                      |
| --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `npx vitest run tools/client-state packages/react/src/presence.test.tsx packages/konva/src/scene-index.test.ts` | 3 files, 20 tests passed.                                   |
| `node probe52.mjs` (32 rule 3 fixtures)                                                                         | 13 misses, 2 false positives (listed above).                |
| `node mutate52.mjs` (9 mutations on rules 4 and 5)                                                              | 8 caught, 1 survived (TASK52-13, outside the item's claim). |
| `clientModuleState` over the tree with a planted `let`, a module array of listeners and a `static Map`          | `let` reported; array and static `Map` not reported.        |

## Not verified

Full `npm run check`, `typecheck`, `eslint` and `prettier` for the touched files (Codex is editing other areas). I did not run the browser tests. I read `tools/client-state` but did not change it.
