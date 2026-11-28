# TASK-11 — Core object commands

## Files

- `packages/editor/src/object-commands.ts`: all 17 requested write commands, availability, input checks, estimates, dependency/undo-group batching, and partial-submission diagnostics.
- `packages/editor/src/object-command-data.ts`: input readers, order keys, parent/world transforms, bounds, lock and ancestor handling.
- `packages/editor/src/object-commands.test.ts`: 20 tests using a session that applies every submitted transaction through `runTransaction` with `coreShapes` and `coreRules`.
- `packages/editor/src/commands.ts`: register object commands, core shapes and rules through the built-in plugin; renderer-target selection in `coreSelectTool`.
- `packages/editor/src/create-editor.ts`: host `newId` forwarding, `Editor.shape`, object-input validation before availability.
- `packages/editor/src/registry.ts`: include built-in shapes/rules in `collectRuleSet`, matching those exposed by the editor.
- `packages/editor/src/index.ts`: export command definitions for estimates and the supplemental object outcome type.
- `packages/editor/src/test-fake-session.ts`: isolated test ID generator.
- `packages/editor/src/commands.test.ts`: supply `newId`.
- `packages/editor/src/create-editor.test.ts`: supply `newId` and renderer targets.
- `packages/editor/src/registry.test.ts`: supply `newId` and renderer targets.
- `packages/editor/src/fixes.test.ts`: supply `newId` and renderer targets.
- `docs/tasks/reports/TASK-11-codex.md`: this report.

The coordinator's `contracts.ts` changes were read, not edited. Other agents' files and existing workspace changes were left alone. No staging or commits.

## Exports

- `createObjectCommands()`: fresh command definitions, including their `estimate` methods. Registered by the built-in plugin; also exported from the package for hosts to preview counts.
- `ObjectCommandOutcome`: supplements `CommandOutcome` with `skipped: readonly string[]` so moves name locked nodes without incorrectly calling them affected.
- `Editor.shape(type)`: implements the coordinator's declaration and returns the registered definition. Core shapes are available without a host plugin.
- `CommandContext.newId()`: forwards the host's generator. Executed object/edge IDs and batch undo-group IDs come from it. Estimates and availability use disposable placeholders and do not consume host IDs or submit transactions.
- Internal-module helpers in `object-command-data.ts` and `validateObjectInput` in `object-commands.ts` are not re-exported by the package.
- `createTestId()` is a test-only helper, not a package export.

Implemented: create, move, reparent, delete, duplicate, group/create/dissolve, align, distribute, order, lock, edge/connect/delete, field/set/unset, sticky paste, and template insertion. Descriptions accompany every submission. Assets, text editing, and history commands remain excluded as instructed.

## Commands

Tests were written and observed failing before implementation. Additional failing regressions caught missing rule collection, unreported partial batch acceptance, and a deletion batch exceeding the normalized-operation limit.

- `npx vitest run packages/editor`
  - `Test Files 5 passed (5)`
  - `Tests 48 passed (48)`
- `npm run typecheck -w @blanco/editor`
  - `tsc --noEmit -p tsconfig.json`, exit 0.
- `npx eslint packages/editor --max-warnings 0`
  - No diagnostics, exit 0.
- `npx prettier --check packages/editor`
  - `All matched files use Prettier code style!`

New checks cover all requested commands and invariants: one transaction per ordinary action; four-corner preservation at 1e-9 under a rotated parent through group/dissolve and reparent; internal/external edge copying; ID permutation; locked-node skipping; world-delta conversion; avoiding double movement of selected descendants; all four order directions; six align modes; two distribution modes; read-only availability; property paths; endpoint validation; child-first deletion and pipeline endpoint disposition; estimates without ID allocation; 250-line paste with three chained receipts and one undo group; parent-first template batches; large-group dissolve boundaries; failed-batch diagnostics; and selection using renderer targets at unrelated pointer coordinates.

## Guesses

All supplemental command-input/behavior choices are `[draft]`; named command schemas or coordinator rulings would settle them.

- `node.create` accepts `{type, pose?, props?, texts?}`. Pose and the two property maps merge with defaults at their immediate keys. Input pose coordinates are parent-local, consistent with `SceneNode.pose`.
- `node.reparent` accepts `{id, parent, neighbours?: {after, before}}`; `between` is accepted as an alias. Omitted neighbours mean two null bounds. It preserves world placement and includes the neighbour intent in the operation.
- `field.set/unset` accepts `{target: "node" | "edge", id, path, value?}`. Paths are relative to `props`, as the operation declaration requires. Shape permissions are checked for node fields; the pipeline remains authoritative for all operations, including protected initial props.
- `edge.connect` accepts `{endpoints: {a,b}, type?, props?, texts?}`; top-level `a/b` also work. New edges use version 1. Only the default `core.connector` gets `route: "straight"` automatically.
- Sticky paste accepts either newline-delimited `lines` or an array of strings, plus optional world `position` (default origin). Blank lines are omitted; nonblank text is preserved. Grid: five columns, 24 world units between default-sized stickies.
- Template input can be `{nodes, edges, position}`, or `{fragment: {nodes, edges}, position}` (`template` also accepted). Node geometry bounds determine placement; an edge-only fragment uses endpoint/fallback bounds. Asset references must already exist in the destination scene.
- Duplicate includes descendants and edges incident to the copied nodes, plus explicitly selected edges. Roots move by `(16,16)` in world coordinates; descendants retain local poses. Copied edge points/fallbacks receive the same offset. Opaque props/texts are preserved rather than rewriting arbitrary strings that might resemble IDs.
- Duplicate roots append within their existing parents; template roots append in the current group. Group creation occupies the first selected sibling's position, with a fresh key. Dissolved children occupy the former group's position. Equal-key gaps that cannot be represented are unavailable pending authoritative rebalancing.
- Move skips nodes locked directly or through an ancestor. Selecting both a movable ancestor and descendant moves only the ancestor. Arrange rejects ancestor/descendant combinations; distribute uses equal gaps between world bounding boxes and requires three objects.
- Selection chooses the first existing renderer target, shift toggles it, and blank canvas clears selection unless shift is held. It performs no geometry hit testing or persistence. This addition does not implement marquee or drag gestures.
- Batching budgets one additional operation per incident edge on deletion, conservatively assuming free-endpoint disposition. A domain that removes an edge may need fewer actual operations. Estimates report submitted operation count and the conservatively planned transaction count.
- Every batch boundary preserves nonempty core groups. Synchronous failure stops later submissions and names earlier accepted transaction IDs, undo group, and affected IDs in the returned problem. It does not claim earlier receipts are durably settled or roll them back.

## Contract problems

1. `CommandOutcome` has no skipped-ID field although TASK-11 explicitly requires locked nodes to be named. The additive exported `ObjectCommandOutcome` carries `skipped` at runtime without modifying the protected declaration. `Editor.execute` still has the declared base return type; a coordinator declaration update would make skipped IDs directly discoverable to typed callers.
2. `Editor` exposes neither a command-definition lookup nor an estimate method. `createObjectCommands()` is exported so hosts can access the requested estimates without a declaration edit. A generic editor estimate API would also support plugin commands.
3. `Result<CommandOutcome>` cannot return accepted receipts alongside a later synchronous batch failure. The problem message/affected IDs preserve the acceptance evidence, but callers do not receive those receipt settlement promises on this path. A structured partial-batch failure declaration would be preferable.
4. Some oversized actions cannot have a valid split under the existing rules. Examples: deleting one node with 100 incident edges requires 101 normalized operations in one pipeline call; a copied chain of 100 otherwise-empty groups needs its first non-group child before any intermediate scene is valid. Such actions are rejected before submission rather than publishing invalid partial state. A coordinator policy or different operation/transaction contract is needed to support them.
5. There is no plugin reference-remapping callback for opaque props, nor a rule path allowing raw copies of unregistered types or nondefault command-only initial properties. Generic copying remaps structural parents and edge targets and preserves opaque data; the shared pipeline can reject unsupported plugin copies. No bypass was added.

## Not verified

- Real adapter durability, eventual rejection of a receipt, and actual grouped undo. Tests prove receipt wiring, `dependsOn`, and `undoGroup` submission metadata through a synchronous fake using the real rule pipeline.
- Browser/renderer integration, real pointer delivery, touch/pen devices, marquee selection, and drag previews. Pointer selection here consumes the coordinator's renderer targets only.
- Arbitrary plugin-private reference remapping, plugin migrations, or copies requiring domain-authorized expansion.
- Root/workspace checks and other packages were deliberately not run under the task's scoped done-check rule.

## Fixes

Implemented coordinator review items 1–3 using the new protected declarations, without editing `contracts.ts`.

- `object-commands.ts`: dropped `ObjectCommandOutcome`. Commands return the declared `CommandOutcome`, with `skipped` entries containing an ID and a lock reason. A failure after accepted batches now returns `ok: true`, the accepted receipts in `batch`, the last accepted `receipt`, the original failure in `incomplete`, and only accepted affected IDs. Submission stops at the failure. Failure of the first submission remains `ok: false`.
- `create-editor.ts`: implements `Editor.estimate` by invoking the registered command's estimate with the current command context. Commands without an estimate and unknown command IDs return `null`.
- `index.ts`: removed the supplemental outcome type and object-command factory from the package exports. `createObjectCommands` remains internal to editor implementation modules.
- `object-commands.test.ts`: checks typed skipped entries and reasons; uses `Editor.estimate` for the 250-line paste; tests plugin estimates with current view and viewport, missing estimates, failures at batch two and three, accessible settlement promises for every accepted receipt, and failure before any acceptance. Five regression cases were observed failing before implementation.

Scoped done-check:

- `npx vitest run packages/editor`: `Test Files 5 passed (5)`; `Tests 51 passed (51)`.
- `npm run typecheck -w @blanco/editor`: `tsc --noEmit -p tsconfig.json`, exit 0.
- `npx eslint packages/editor --max-warnings 0`: no diagnostics, exit 0.
- `npx prettier --check packages/editor`: `All matched files use Prettier code style!`.

The original report's contract problems 1–3 and corresponding workarounds are superseded by these fixes. Problems 4–5 retain the coordinator-accepted behavior. The existing limitations concerning real durability, grouped undo, renderer/device integration, and plugin-private references still apply. No additional declaration changes or dependencies were needed.
