# TASK-35 PaintPort verification

## Verdict

**Fail.** The PaintPort mappings, primary registry checks and asset rendering work on the tested paths. The normal React canvas does not report a painter failure to its host, and the Kanban and Org canvas fixtures overlap their objects, so they do not demonstrate usable board and chart rendering. All supplied checks passed. Both supplied canvas tests also passed with custom painting disabled.

## Done-check output

Commands ran in a temporary checkout copy. Playwright used localhost port 4189 and wrote screenshots outside the working tree.

| Command                                                                                                                                                | Observed output                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| `npx vitest run packages/editor/src packages/konva/src plugins/kanban/src plugins/org/src`                                                             | 23 files passed, 130 tests passed         |
| `npm run typecheck -w @blanco/editor -w @blanco/konva -w @blanco/plugin-kanban -w @blanco/plugin-org`                                                  | All four workspaces exited 0              |
| `npx eslint packages/editor/src packages/konva/src plugins/kanban/src plugins/org/src apps/demo/e2e/{kanban,org}{-page.tsx,.test.ts} --max-warnings 0` | Exit 0                                    |
| `npx prettier --check packages/editor/src packages/konva/src plugins/kanban/src plugins/org/src apps/demo/e2e/{kanban,org}{-page.tsx,.test.ts}`        | All matched files use Prettier code style |
| `npm run e2e -w @blanco/demo -- e2e/kanban.test.ts e2e/org.test.ts`                                                                                    | 12 passed (6.1s)                          |

The current checkout includes TASK-36's bound input and drag changes. Its Kanban and Org interaction tests passed alongside the canvas tests. For an isolation check I restored the pre-TASK-36 interaction source files in the temporary copy only, retaining TASK-35's registry, renderers, plugin registrations and Canvas fixtures. The two supplied canvas tests and the two independent domain-label probes all passed again (4 passed). No TASK-36 interference was observed. The issues below are at the PaintPort, host wiring or fixture layers.

## Invariant coverage

| Invariant                                                                           | Test or evidence                                                                                                                                                                                                                                                                                      | Can it fail?                                                                                                                                                               |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manifest declaration and namespace are independent requirements                     | The supplied `TASK-35: registerPainter enforces manifest/namespace/CONFLICT, safe double cleanup, and rollback on failure` exercises both paths inside activation.                                                                                                                                    | Removing either independent predicate survived. The wrong-prefix case also lacks a manifest declaration, and assertions thrown inside activation are caught by the editor. |
| Duplicate painter returns CONFLICT and leaves the original                          | Same supplied registry test.                                                                                                                                                                                                                                                                          | Duplicate guard mutant killed. The test should also record results outside the activation callback to observe the precise error code.                                      |
| Cleanup is idempotent and failed activation unloads the painter                     | Same supplied registry test. It calls one cleanup twice and checks removal after a failed activation.                                                                                                                                                                                                 | Removing painter cleanup killed. No supplied case calls a retained registry after disposal or registers a painter without its shape.                                       |
| Registered painter wins over core fallback; full/summary use the normal render plan | Supplied stage test observes a healthy custom label. Unknown placeholder and core painting have existing unit tests.                                                                                                                                                                                  | Healthy custom label distinguishes this path. Browser opacity probes alone cannot tell custom painters from placeholders. No supplied custom summary assertion.            |
| Geometry and tokens map to Konva paint items                                        | Supplied `TASK-35: paintItemToPaint resolves theme tokens and falls back to text.primary and body` checks a rectangle and text.                                                                                                                                                                       | Valid-colour and unknown-type-token mutants killed. No supplied ellipse or path/arrow integration case.                                                                    |
| A throwing painter produces a named placeholder and the next object still draws     | Supplied `renders custom painter items, draws placeholder when a painter throws, reports once, and draws subsequent nodes`. Independent Chromium trace also recorded `probe.bad` and `Healthy after bad`.                                                                                             | Placeholder removal killed. Throws from the host reporter and partial mapping were uncovered.                                                                              |
| Failure is reported once and identifies the object                                  | The supplied stage test checks one invocation after the initial draw. An independent test forced more than one draw through image decode and observed exactly `["a-bad"]` from a direct stage.                                                                                                        | Removing dedup survived the supplied test. The normal `Board.Canvas` path delivered zero reports to its provider.                                                          |
| Custom images use the asset port at the right local and world positions             | No supplied custom image test. In Chromium, an 8 × 4 opaque green PNG drawn from a custom image item nested in a 90° parent painted the expected pixel `[23,197,41,255]` at (184, 127). The neighboring missing image produced a fallback and the read log contained `green` and `missing` once each. | Disabling custom image loads survived the supplied stage test. Exact pixel and port-read checks distinguish the independent case.                                          |
| Kanban and Org render through Canvas and have usable scene layouts                  | Supplied canvas tests count alpha in the top-left 200 × 200 pixels and save screenshots. Independent `fillText` probes observed the actual `Map legend` and `Engineering director` strings.                                                                                                           | Both supplied tests survived forcing placeholders everywhere. Actual screenshots show overlapping geometry.                                                                |

## Mutants

Each mutation ran independently in the temporary copy and was reverted there.

| Change                                                  | Outcome                                                                                                                             |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Remove the painter namespace guard                      | **Survived.** The supplied wrong-prefix case still fails the manifest-membership check.                                             |
| Remove the painter manifest-membership guard            | **Survived.** Test assertions inside activation can be swallowed while the expected painter remains in the other plugin's registry. |
| Allow duplicate painters to overwrite                   | **Killed.** The original painter did not survive the duplicate plugin's rollback.                                                   |
| Keep the painter entry in its cleanup                   | **Killed.** Registry test expected lookup to return undefined.                                                                      |
| Return `text.primary` for every recognized colour       | **Killed.** Portable paint test expected the named fill's resolved colour.                                                          |
| Fall back to caption typography for unknown size tokens | **Killed.** Text fallback assertion failed.                                                                                         |
| Skip the placeholder in the painter exception handler   | **Killed.** Stage test could not find `custom.bad`.                                                                                 |
| Call the reporter every draw                            | **Survived.** Supplied stage test observes only one draw.                                                                           |
| Always mark custom image items missing                  | **Survived.** Supplied PaintPort test has no image item.                                                                            |
| Disable custom painter lookup in the stage              | **Survived.** Both supplied canvas tests passed on fallback pixels.                                                                 |

## Defects

### RV35-01 — High — The standard React canvas drops painter error reports

`packages/konva/src/stage.ts` reports an object ID through `StageOptions.onProblem`. The normal `Board.Canvas` call in `packages/react/src/board.tsx` supplies no stage options, even when its `BoardProvider` has an `onProblem` handler. P-05 requires identifying the failing object while keeping its neighbors usable.

**Reproduction.** Mount `Board.Canvas` under a provider with an `onProblem` recorder. Register a painter that throws for object `a-bad` and a healthy painter for a second object. Chromium recorded both the named placeholder and the healthy label, with zero provider problem callbacks. A direct stage with a handler received precisely `a-bad` once across several draws.

**Suggested fix.** Wire the stage callback through the React host and include the node ID in the structured problem. Exercise the normal `Board.Canvas` path across at least two frames. This requires a small React host change beyond the implementation directories listed in the brief.

### RV35-02 — High — Canvas fixtures collapse the board and chart into an overlapping stack

**Reproduction.** Open `/e2e/kanban.html?canvas=1` or `/e2e/org.html?canvas=1`. In the Kanban screenshot, only the topmost “TR-38 Map legend” card and portions of its containers are visible. All columns and cards have local x/y zero. In Org, all positions and departments have x/y zero, the Applications team card is on top, and the Canvas has no reporting connectors. The current `.claude/evidence/TASK-35/` screenshots show both outcomes. Independent instrumentation confirmed some domain labels were actually drawn, including labels underneath the top card.

**Suggested fix.** Lay out the Canvas fixtures with meaningful local poses, and render the Org reporting relationships from manager IDs. Replace the alpha-only test with assertions that distinct columns/cards and multiple org positions and links are visible in their expected regions. The alternate HTML view is reasonable for accessible interactions. Mounting it by default and proving only an optional overlapping Canvas does not complete the brief's requested surface migration.

### RV35-03 — Medium — A declared type can acquire an orphan painter

The applied declaration describes `registerPainter` as painting a shape type the plugin registered. The runtime checks only the manifest declaration and namespace. The renderer requires a registered shape before invoking its painter, so the registry can publish a painter the stage will never use.

**Reproduction.** Activate a plugin declaring `probe.box` that calls only `registerPainter("probe.box", () => [])`. The call returns success and `editor.painter("probe.box")` returns the callback, though `editor.shape("probe.box")` is undefined. Removing a shape through its individual cleanup also has no painter cleanup coupling.

**Suggested fix.** Enforce the backing registered shape and its ownership, or validate the association once activation completes if registration order is intentionally flexible. Keep the painter from surviving independent removal of the backing shape.

### RV35-04 — Medium — A saved registry can register a painter after disposal

**Reproduction.** Save a closure calling `reg.registerPainter("probe.box", painter)` during activation, with a valid shape and painter. Call `editor.dispose()`, then invoke the saved closure. `editor.painter("probe.box")` returns the new callback after disposal. Registry cleanup empties the map while leaving the scoped registration object writable.

**Suggested fix.** Seal the scoped registry when its plugin fails or disposes and reject late registrations. The lifetime check belongs in the common scoped registry because saved registries also expose other registration methods.

### RV35-05 — Medium — Exceptions from the report handler escape the renderer

**Reproduction.** Use a direct stage with a throwing painter followed by a healthy node, and make its `onProblem` callback throw “Host reporter failed”. Chromium emitted an uncaught page error from inside `draw`. The report call occurs before creating the placeholder or processing the remaining groups for that frame.

**Suggested fix.** Keep diagnostics outside the render control flow or isolate exceptions from the report callback. Assert that both placeholder and healthy pixels remain present when reporting itself fails.

### RV35-06 — Medium — Failed item mapping leaves partial content in the placeholder group

**Reproduction.** Return a valid text item labeled “Partial item”, then an item whose property accessor throws during mapping. The Canvas draw trace contained “Partial item”, the placeholder and the healthy neighbor. The catch path appends the placeholder without clearing the group built so far.

**Suggested fix.** Stage a painter's output before publishing its group. On any exception replace the entire failed output with one placeholder. Cover a failure after the first item as well as a callback that throws before returning.

## Rule violations

- The editor declarations match the coordinator's patch. This verification found no new dependency, module-level mutable application state, identity based on an array index, or renderer imports in the pure plugin rules. Scene data and painter description types remain free of Konva types.
- The PaintPort implementation changes are in the named directories and test fixtures. Other working-tree changes include TASK-36's React and plugin interactions and ongoing Sequence work. The scope comparison above retained those unrelated changes in the shared checkout.
- The retained HTML views are the implementer's explicit `[draft]` choice. They preserve the interaction paths, but the existing screenshots and fixture assertions do not establish the required Canvas board and chart. The new plugin painters also use literal layout sizes where the repository normally derives UI sizes from theme tokens.
- Registration tests should use outcomes observed outside `activate` and distinguish namespace, manifest and backing shape independently. The supplied browser tests should fail when known plugin painters are replaced by placeholders.

## Not checked

Physical phone use, non-Chromium engines, all path/arrow combinations and stress-sized painter output. The independent image probe used real browser decoding on bytes served by an injected asset port. Durable image storage and network asset delivery were outside this render-path review. Only this report was written in the shared checkout.
