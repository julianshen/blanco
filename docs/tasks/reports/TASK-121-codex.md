# TASK-121: sticky defaults and creator footer

## Implementation

- New sticky notes default to 160 × 160 board units. The canvas and in-place editor use 16 units of padding. The editor keeps the original width and fill. A shared, deterministic sticky layout drives visible height, hit testing, ports and the canvas and SVG body. Height grows downward with wrapped text and keeps the stored pose intact.
- Normal local and shared creations, including domain-expanded additions, record the actor ID. The server replaces any submitted ID with the authenticated actor. Retry returns the existing receipt. Edits, moves and history preserve recorded attribution. The proposed R-28 note makes the paster or duplicator the author of new copies.
- The board resolves the local creator to “You” and shared creators through the authenticated actor and the demo identity directory. The metadata footer stays inside the sticky, scales with the canvas and is omitted if the creator or display name is absent. Display names are resolved at render and export time and are never written into scene data.
- Local and shared picture exports use that same display-name resolver. The shared action is in Board actions and requires a negotiated `export` capability and an admitting `exportPolicy.image`. The capability is advertised by the reference server and accepted by shared-client when its host supplies the board policy. Native file downloads and original asset reads continue to use the native policy. PNG rasterizes the same SVG.
- The sticky layout dimensions live as portable model constants. A Konva test compares all five values with the theme tokens, keeping the rules dependency boundary and lint policy intact.

## Contract changes

- `packages/model/src/scene.ts` defines optional `SceneNode.createdBy: Id`. `apply-shape.ts` accepts an optional valid ID on `node.add`.
- `contracts-draft/schemas/model.schema.json` declares the field once. Scene nodes, checkpoints, submits and commits use that definition. The protocol and native file version remain unchanged.
- `contracts-draft/examples/creator-scene.json` includes one attributed and one legacy note. `contracts-draft/verify.test.ts` checks optionality and rejects a non-ID value. Native archive validation preserves older records and unknown plugin data. The legacy fixture loads and re-saves byte for byte.
- The optional draft `Session.creatorName` resolver is an ID-to-string lookup with no dependency on canvas or CRDT types. No member names were added to the wire or scene schema.

## Verification

The gate used a disposable checkout based on `c93baee` with the TASK-121 files below. It excluded TASK-122, including the general text-wrapping changes and the Close-button changes in the shared Playwright files. I copied the generated `tools/perf/fixtures/board-39.blanco` into the checkout and verified the copy byte for byte. Default and offline ran on ports 4420 and 4421. Shared allocated local ports dynamically.

| Command                                                                           | Result                                                                          |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `VITEST_MAX_WORKERS=3 npm run check`                                              | Exit 0. Format, lint and typecheck passed. 1,437 tests passed across 140 files. |
| `npm run e2e -w apps/demo -- --output test-results/task121-model-default`         | Exit 0. 242 passed (4.2m).                                                      |
| `npm run e2e:shared -w apps/demo -- --output test-results/task121-model-shared`   | Exit 0. 31 passed (3.3m).                                                       |
| `npm run e2e:offline -w apps/demo -- --output test-results/task121-model-offline` | Exit 0. 4 passed (8.7s).                                                        |

The three focused Chromium cases passed. They verified creator footers on the shared canvas, both shared names in SVG, footer pixels in shared PNG, the local creator in SVG and PNG, and growth while typing with width, fill and stored pose preserved. Before wiring, these cases failed at the missing canvas footer, missing SVG name and old textarea padding. The four prior size and camera assertions now use the new expected dimensions. A focused run with TASK-122's canvas and SVG wrapping tests also passed all seven tests.

### Mutations

Both mutations ran outside the repository with `npm test -- apps/server/src/creator-authority.test.ts`.

- Prefer the submitted `createdBy` on creation. The test failed because the commit carried `yuki` where the authenticated creator was `ian`.
- Overwrite the creator with the fixture's peer actor on text apply. Creation, retry and edit passed, then the test failed because the durable checkpoint carried `yuki` where it expected `ian`.

### Screenshots

The Chromium captures are both 1100 × 760.

- `/private/tmp/blanco-task121-evidence/sticky-creators-1100.png` shows Ian and Yuki's footers on a shared board.
- `/private/tmp/blanco-task121-evidence/sticky-long-text-1100.png` shows the green sticky after editing and returning to Select.

Logs are in `/private/tmp/blanco-task121-evidence/`.

## File list

- `apps/demo/e2e/creator-sticky.test.ts`
- `apps/demo/e2e/files.test.ts`
- `apps/demo/e2e/phone-layout-guide.test.ts`
- `apps/demo/e2e/sections.test.ts`
- `apps/demo/e2e/sticky-default-edit.test.ts`
- `apps/demo/src/board-files.tsx`
- `apps/demo/src/index.tsx`
- `apps/demo/src/shared-board.tsx`
- `apps/demo/src/shared-server-api.ts`
- `apps/server/src/capabilities.ts`
- `apps/server/src/creator-authority.test.ts`
- `apps/server/src/regressions.test.ts`
- `apps/server/src/submit.test.ts`
- `apps/server/src/submit.ts`
- `contracts-draft/examples/creator-scene.json`
- `contracts-draft/schemas/model.schema.json`
- `contracts-draft/verify.test.ts`
- `docs/specs/revisions.md`
- `docs/tasks/reports/TASK-121-codex.md`
- `packages/editor/src/object-commands.test.ts`
- `packages/export/src/creator-export.test.ts`
- `packages/export/src/native-scene.ts`
- `packages/export/src/svg.ts`
- `packages/konva/src/creator-footer.test.ts`
- `packages/konva/src/painters.ts`
- `packages/konva/src/stage.ts`
- `packages/local/src/adapter.ts`
- `packages/local/src/creator-local.test.ts`
- `packages/local/src/undo-limit.test.ts`
- `packages/local/src/undo.test.ts`
- `packages/model/src/apply-shape.ts`
- `packages/model/src/index.ts`
- `packages/model/src/scene.ts`
- `packages/model/src/sticky-layout.ts`
- `packages/react/src/board.tsx`
- `packages/rules/src/core/core.test.ts`
- `packages/rules/src/core/defaults.ts`
- `packages/rules/src/core/shapes.ts`
- `packages/rules/src/core/sticky-default-size.test.ts`
- `packages/rules/src/pipeline.ts`
- `packages/session/src/contracts.ts`
- `packages/shared-client/src/phase2-contracts.ts`
- `packages/shared-client/src/shared-adapter.ts`

In `packages/konva/src/painters.ts`, TASK-121 owns the sticky layout and footer wrapper. In `packages/export/src/svg.ts`, it owns the name resolver, the footer renderer and its call. TASK-122 owns the general wrapping helpers and their calls. In `phone-layout-guide.test.ts` and `sections.test.ts`, TASK-121 changes only the centered placement expectation and the visible 96-unit sticky height, respectively.
