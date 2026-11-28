# TASK-16 Verification Report (Antigravity)

## Verdict

**pass**

All unit checks (`vitest`: 10 files, 23 tests), TypeScript typechecks (`@blanco/konva` and `@blanco/demo`), ESLint (`--max-warnings 0`), Prettier, production build (with e2e hook absent), and Playwright e2e tests (`npm run e2e -w @blanco/demo`, 2/2 passed) pass.

## Done-check output

```text
$ git status --short packages/konva apps/demo
 M apps/demo/package.json
 M apps/demo/src/index.ts
 M apps/demo/tsconfig.json
 M packages/konva/package.json
 M packages/konva/src/index.ts
?? apps/demo/.gitignore
?? apps/demo/e2e/
?? apps/demo/index.html
?? apps/demo/playwright.config.mjs
?? apps/demo/src/drag-tool.test.ts
?? apps/demo/src/drag-tool.ts
?? apps/demo/src/env.d.ts
?? apps/demo/src/status.test.ts
?? apps/demo/src/status.ts
?? apps/demo/src/style.css
?? packages/konva/src/frame-loop.test.ts
?? packages/konva/src/frame-loop.ts
?? packages/konva/src/painters.test.ts
?? packages/konva/src/painters.ts
?? packages/konva/src/stage.ts

$ npx vitest run packages/konva/src apps/demo/src
 ✓ apps/demo/src/status.test.ts (1 test) 2ms
 ✓ packages/konva/src/frame-loop.test.ts (1 test) 1ms
 ✓ packages/konva/src/painters.test.ts (3 tests) 2ms
 ✓ packages/konva/src/scene-index.test.ts (3 tests) 3ms
 ✓ packages/konva/src/render-plan.test.ts (3 tests) 3ms
 ✓ packages/konva/src/fixes.test.ts (3 tests) 4ms
 ✓ packages/konva/src/hit-test.test.ts (5 tests) 3ms
 ✓ packages/konva/src/perf.test.ts (1 test) 27ms
 ✓ packages/konva/src/index.test.ts (2 tests) 59ms
 ✓ apps/demo/src/drag-tool.test.ts (1 test) 6ms
 Test Files  10 passed (10)
      Tests  23 passed (23)

$ npm run typecheck -w @blanco/konva && npm run typecheck -w @blanco/demo
(both exit 0)

$ npx eslint packages/konva apps/demo --max-warnings 0
(exit 0)

$ npx prettier --check packages/konva/src apps/demo/src
All matched files use Prettier code style!

$ npm run build -w @blanco/demo && rg -n "__blancoTest|delayWrites" apps/demo/dist/ || echo "NO_E2E_HOOK_IN_PROD_BUILD"
✓ built in 76ms
NO_E2E_HOOK_IN_PROD_BUILD

$ npm run e2e -w @blanco/demo   # run outside sandbox for port 4173 binding
 ✓  1 arch p7, D-03, E-01, hard rule 8: canvas, atomic drag, persistence, anchored zoom and durability (16.2s)
 ✓  2 arch p7: offset coordinates, coalescing, cancellation, resize and disposal (391ms)
 2 passed (17.5s)
```

## Invariant coverage

| Invariant                                                                                             | Test                                                                                                                | Can it fail         |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Pointer to world conversion with container offset (arch p5, p7)                                       | `apps/demo/e2e/stage.test.ts` test 2 (offset `{ left: 50, top: 60 }`, pointer `(210, 250)` -> `{ x: 160, y: 190 }`) | Yes                 |
| One transaction per drag and durable reload persistence (D-03)                                        | `apps/demo/e2e/stage.test.ts` test 1; `apps/demo/src/drag-tool.test.ts`                                             | Yes (killed M5)     |
| Move coalescing to one per animation frame (arch p7)                                                  | `apps/demo/e2e/stage.test.ts` test 2 (20 `pointermove` events -> 1 move); `packages/konva/src/frame-loop.test.ts`   | Yes                 |
| `pointercancel` and `lostpointercapture` cancel cleanly                                               | `apps/demo/e2e/stage.test.ts` test 2                                                                                | Yes                 |
| `dispose()` removes all listeners, observer, subscriptions, and stage; repeat-safe                    | `apps/demo/e2e/stage.test.ts` test 2; `packages/konva/src/stage.ts:315-333`                                         | Yes                 |
| "Saved" shown only when durable; "Saving…" while pending; "This tab only" for `tabOnly` (hard rule 8) | `apps/demo/src/status.test.ts`; `apps/demo/e2e/stage.test.ts` test 1 (`delayWrites` / `releaseWrites`)              | Yes (killed M1, M2) |
| Ctrl+wheel zooms anchored at cursor (E-01)                                                            | `apps/demo/e2e/stage.test.ts` test 1                                                                                | Yes                 |
| Colours only from `@blanco/theme`                                                                     | `packages/konva/src/painters.test.ts`; ESLint token policy (`--max-warnings 0`)                                     | Yes (killed M3)     |
| e2e hook absent from production build                                                                 | `npm run build -w @blanco/demo` + `rg -n "__blancoTest\|delayWrites" apps/demo/dist/`                               | Yes                 |

## Mutants

Tested against a temporary copy of `packages/konva/src/` and `apps/demo/src/` outside the workspace:

- `M1`: `apps/demo/src/status.ts` returned `"Saved"` even when `durable=false` -> **KILLED**
- `M2`: `apps/demo/src/status.ts` ignored `status.tabOnly` -> **KILLED**
- `M3`: `packages/konva/src/painters.ts` replaced `color["sticky.yellow"]` with `color["surface.panel"]` -> **KILLED**
- `M5`: `apps/demo/src/drag-tool.ts` committed on move instead of up -> **KILLED**

## Defects

None. (Lease-expiry reload workaround in `apps/demo/src/index.ts` excluded per verification instructions.)

## Rule violations

None. No raw hex colour literals, no module-level mutable state, `listening: false` on Konva stage/layers, and no repository symlinks created.

## Not checked

- Touch/pen hardware, Firefox/WebKit, and storage-quota errors in browser.
