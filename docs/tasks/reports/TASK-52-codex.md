# TASK-52: client conformance gaps

## Result

The new checks cover rules 3, 4 and 5 and eight representative rule 12 phone workflows. Two gaps remain. The demo refuses to duplicate an imported unknown type, and Sequence's phone sheet has no horizontal placement control for lifelines. Both failing reproductions stayed in the scratch copy and are included below.

## Files

- `tools/client-state/module-state.js` and `tools/client-state/module-state.test.js`
- `packages/react/src/presence.test.tsx`
- `packages/konva/src/scene-index.test.ts`
- `apps/demo/e2e/plugin-phone-conformance.test.ts`
- `apps/demo/e2e/rack-fab-regressions.test.ts`
- `apps/demo/e2e/architecture-page.tsx`, `apps/demo/e2e/flow-page.tsx`, and `apps/demo/e2e/sequence-page.tsx` mount the existing phone chrome in the test fixtures.
- `docs/tasks/reports/TASK-52-codex.md`

The existing `npm test` discovery includes the new tools test. The browser cases use the existing demo Playwright configuration. Production source, `apps/server`, `tools/types` and the conformance checklist were unchanged.

## Coverage

| Rule              | Check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Result                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 3                 | The TypeScript pass checks module-scope writable bindings and retained mutable Map, Set, WeakMap and WeakSet in editor, Konva, React, export, local, shared-client and all plugin sources. Fixtures exercise an editor-keyed map, a collection returned by a factory, nested collections and freezing a mutable collection. The acceptance fixture covers constants, immutable tables, explicitly read-only lookup collections, type declarations and per-instance state.                                             | Zero workspace findings. No allowlist.                                           |
| 4                 | Two Follow subscriptions first receive the same event on a mounted provider. Calling the first cleanup twice leaves the second listener subscribed for the stop-follow event.                                                                                                                                                                                                                                                                                                                                         | Passed.                                                                          |
| 5                 | An edge is attached by ID to the second of two ports. Reversing the port list leaves its edge ID and both indexed world endpoints intact through an affected-node update.                                                                                                                                                                                                                                                                                                                                             | Passed.                                                                          |
| 11                | Import opaque node, part and edge records, duplicate through the actual editor command, save, reopen and export. Compare the copied records to the originals up to new IDs, order, placement and remapped endpoints.                                                                                                                                                                                                                                                                                                  | Baseline stops at Duplicate. See TASK52-01.                                      |
| 12, Fab           | The 390 × 844 sheet edits X from 380 to 450 mm, opens clearance review without submitting, then confirms one placement. The entire resulting pose equals that of an equivalent canvas drag in a fresh desktop fixture. The X, Y, rotation, snap, rotate, apply, confirm and cancel controls all measure at least 44 × 44 CSS px.                                                                                                                                                                                      | Passed.                                                                          |
| 12, other plugins | Rack sets the same X/Y as the existing floor-plan drag while preserving a mounted record. Org confirms the same manager as its drag. Workshop selects the same theme. Kanban moves to Backlog through Move to. Flow selects the drag destination and its responsible role. Architecture moves the worker into the same boundary and preserves links. Sequence reorders the same event relative to its neighbour and preserves the event properties. The exercised phone controls all measure at least 44 × 44 CSS px. | Seven workflows passed. Sequence lifeline placement remains open. See TASK52-02. |

The Architecture, Flow and Sequence phone tests use the full presentation plugins on their test pages. The corresponding start-page examples in the generic demo mount shapes and rules, so they show the generic inspector. Those examples did not expose the domain-specific Boundary, Lane or Move up controls in an exploratory 390 × 844 run.

## Mutation proofs

Each mutation ran independently under `/tmp` and was reverted there. The three unit mutations and the Fab mutation changed a passing test to failing. The rule 11 mutation failed the import assertion, which passed on the baseline before the later Duplicate failure.

| Mutation                                                                                            | Target and failing output                                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M52-03. Add `const sharedViews = new Map<Editor, unknown>()` at module scope in `create-editor.ts`. | `npx vitest run tools/client-state/module-state.test.js -t 'client sources have no module-scope'` exited 1. “packages/editor/src/create-editor.ts:93:7: sharedViews: mutable module Map”.                                               |
| M52-04. Remove `followListeners.delete(listener)` from the cleanup.                                 | `npx vitest run packages/react/src/presence.test.tsx -t 'removing one Follow listener twice'` exited 1. “expected \"vi.fn()\" to be called 1 times, but got 2 times”.                                                                   |
| M52-05. Replace lookup by port ID with `[1]` in `endpointPoint`.                                    | `npx vitest run packages/konva/src/scene-index.test.ts -t "reordering a shape's ports"` exited 1. The second update returned `{ x: 20, y: 33 }` where it expected `{ x: 30, y: 37 }`.                                                   |
| M52-11. Strip `portableEdge` in the native writer's JSON replacer.                                  | `npm run e2e -w @blanco/demo -- e2e/files.test.ts -g 'hard rule 11: duplicate imported'` exited 1 at the original-edge comparison. “Expected − 7, Received + 0” showed the missing `portableEdge: { source: "foreign", keep: [4, 8] }`. |
| M52-12. Set `--phone-target: 32px` instead of the theme value.                                      | `npm run e2e -w @blanco/demo -- e2e/rack-fab-regressions.test.ts -g 'hard rule 12: Fab'` exited 1. “X (mm) height in CSS px. Expected: >= 44. Received: 32”.                                                                            |

## Findings

### TASK52-01 — Rule 11 — Duplicate rejects an imported unknown node

The imported node and edge compare equal to the fixture, including the nested part payload, its whitespace-preserving text, and the opaque edge field. Executing `core.node.duplicate` leaves the board with one node and no copy. Returning the real `editor.execute` result through the test hook in the scratch copy identified the rejection:

```text
RULE_VIOLATION: Missing shape outside.widget
Expected: 2 nodes
Received: 1 node
```

The editor's copy plan emits a new `node.add`. The [shared rules pipeline](../../../packages/rules/src/pipeline.ts#L55) requires a registered shape for that operation. The rest of the copy, reopen and re-export assertions are blocked by this first rejection.

<details>
<summary>Failing Playwright reproduction kept out of the tree</summary>

Append this to a scratch copy of `apps/demo/e2e/files.test.ts`. It uses the file's existing imports and download helpers.

```ts
test("hard rule 11: duplicate imported unknown records, reopen and re-export losslessly", async ({
  page,
}) => {
  const scene = {
    format: "blanco",
    version: 1,
    id: "unknown-copy",
    title: "Unknown plugin copy",
    plugins: [{ id: "outside", version: "1.0.0" }],
    assets: [],
    nodes: [
      {
        id: "plugin-node",
        type: "outside.widget",
        v: 3,
        parentId: null,
        order: "a2",
        pose: { x: 200, y: 100, w: 80, h: 60, r: 0 },
        props: {
          unknown: { label: "preserve", weight: 7 },
          parts: { "part-a": { partId: "part-a", detail: [true, null, { width: 7 }] } },
        },
        assetIds: [],
        texts: { "part-a/title": "  Opaque part · 部品  " },
        boardId: "portable-node-extra",
      },
    ],
    edges: [
      {
        id: "plugin-edge",
        type: "outside.link",
        v: 4,
        order: "a3",
        a: {
          kind: "bound",
          target: "plugin-node",
          portId: "plugin-port",
          fallback: { x: 240, y: 130 },
        },
        b: { kind: "point", x: 360, y: 130 },
        props: { unknown: { style: "curved", weight: 3 } },
        texts: { label: "  opaque relationship  " },
        portableEdge: { source: "foreign", keep: [4, 8] },
      },
    ],
  } as const;
  const archive = writeNativeFile(scene, new Map());
  if (!archive.ok) throw new Error(archive.problem.message);
  await page.goto("/");
  await page.getByLabel("Import file").setInputFiles({
    name: "unknown-copy.blanco",
    mimeType: "application/zip",
    buffer: Buffer.from(archive.value),
  });
  await expect(page.getByRole("heading", { name: scene.title })).toBeVisible();
  const snapshot = () => page.evaluate(() => window.__blancoTest!.snapshot());
  expect((await snapshot()).nodes).toEqual(scene.nodes);
  expect((await snapshot()).edges).toEqual(scene.edges);

  await page.evaluate(() =>
    window.__blancoTest!.execute("core.node.duplicate", { ids: ["plugin-node"] }),
  );
  await expect.poll(async () => (await snapshot()).nodes.length).toBe(2);
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const copied = await snapshot();
  await page.reload();
  await expect(page.getByRole("heading", { name: scene.title })).toBeVisible();
  await expect(page.getByRole("status", { name: "Save state" })).toHaveText("Saved locally");
  const reopened = await snapshot();
  const exported = readNativeFile(
    await readDownload(await downloadAs(page, "Editable file (.blanco)")),
  );
  if (!exported.ok) throw new Error(exported.problem.message);

  expect(canonicalJson(reopened)).toBe(canonicalJson(copied));
  expect(canonicalJson(exported.value.scene)).toBe(canonicalJson(reopened));
  const originalNode = scene.nodes[0];
  const originalEdge = scene.edges[0];
  const newNode = reopened.nodes.find(({ id }) => id !== originalNode.id);
  const newEdge = reopened.edges.find(({ id }) => id !== originalEdge.id);
  if (!newNode || !newEdge) throw new Error("Duplicate must copy both the node and its bound edge");
  expect(reopened.nodes.find(({ id }) => id === originalNode.id)).toEqual(originalNode);
  expect(reopened.edges.find(({ id }) => id === originalEdge.id)).toEqual(originalEdge);
  expect(newNode).toEqual({
    ...originalNode,
    id: newNode.id,
    order: newNode.order,
    pose: { ...originalNode.pose, x: 216, y: 116 },
  });
  expect(newEdge).toEqual({
    ...originalEdge,
    id: newEdge.id,
    order: newEdge.order,
    a: { ...originalEdge.a, target: newNode.id, fallback: { x: 256, y: 146 } },
    b: { ...originalEdge.b, x: 376, y: 146 },
  });
});
```

</details>

### TASK52-02 — Rule 12 — Sequence has no non-drag horizontal lifeline placement

The [timeline tool](../../../plugins/sequence/src/timeline-tool.ts#L67) implements horizontal lifeline drag. At 390 × 844, opening the actual Sequence plugin sheet for DB exposed the Participant name and event controls. No X, horizontal position, or move-left/right control was present. Event Move up covers the separate vertical message gesture and passed the phone check.

```text
Expected: visible
Timeout: 1500ms
Error: element(s) not found
```

<details>
<summary>Failing Playwright reproduction kept out of the tree</summary>

The test uses the viewport configured in `apps/demo/e2e/plugin-phone-conformance.test.ts`.

```ts
test("hard rule 12: Sequence lifeline has a non-drag horizontal placement control", async ({
  page,
}) => {
  await page.goto("/e2e/sequence.html");
  await page.locator("canvas").first().waitFor();
  await page.evaluate(() => window.__sequence?.select("p-db"));
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("textbox", { name: "Participant" })).toHaveValue("DB");
  const position = sheet
    .getByLabel(/^(X|Position|Horizontal position)$/)
    .or(sheet.getByRole("button", { name: /Move (left|right)|Apply position/ }));
  await expect(position.first()).toBeVisible({ timeout: 1500 });
});
```

</details>

## Done-check output

| Command                                                                                                                                                                                                                              | Result                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| `npm test -- tools/client-state packages/react/src packages/konva/src --no-color`                                                                                                                                                    | 22 files, 133 tests passed in 2.03 s.      |
| `npm run typecheck -w @blanco/react -w @blanco/konva -w @blanco/demo`                                                                                                                                                                | All three workspaces exited 0.             |
| `npx eslint tools/client-state packages/react packages/konva apps/demo --max-warnings 0`                                                                                                                                             | Exit 0, no diagnostics.                    |
| `npx prettier --check tools/client-state packages/react packages/konva apps/demo docs/tasks/reports/TASK-52-codex.md`                                                                                                                | All matched files use Prettier code style. |
| `npm run e2e -w @blanco/demo -- e2e/plugin-phone-conformance.test.ts e2e/rack-fab-regressions.test.ts e2e/architecture.test.ts e2e/flow.test.ts e2e/sequence.test.ts e2e/files.test.ts --timeout=15000` in the restored scratch copy | 61 Chromium tests passed in 18.6 s.        |

## Not verified

The module-scope rule is a static check of bindings and inferred collection types. It does not trace arbitrary runtime state hidden by casts or inside opaque returned closures. Phone tests measure Chromium CSS boxes in mobile emulation. Physical touch hardware, OS-rendered select options and native browser keyboard behavior were outside this check.

## TASK-53

### TASK52-01 — Placeholder copy ruling

Duplicate and object-fragment paste (`core.template.insert`) check the registered shape for every
node in the copy plan, including descendants. A mixed selection is **unavailable as a whole** if it
contains a placeholder. The reason identifies the first missing type in traversal order. Selecting
only installed types remains available. The tests assert that the unavailable commands make zero
submit calls. The authoritative rules pipeline and public contracts were unchanged.

The passing browser reproduction imports the unknown node, part and edge fixture, exports and
reimports a native copy, then reloads and exports it again. The canonical scene matches at each
boundary with only the imported board ID replaced. The phone Duplicate button is disabled and
has the accessible description `outside.widget is not installed`.

### TASK52-02 — Sequence lifeline placement

**[draft]** Move left and Move right occupy the adjacent lifeline's existing horizontal slot
and shift intervening lifelines into the vacated slots. The timeline drag uses the same placement
plan as soon as it crosses another lifeline. A drag within the current slot retains free
positioning. The plan addresses lifelines by stable ID and preserves call endpoint references and
event records. Coincident slots use order keys to resolve the new order. A locked lifeline
required by the plan makes that move unavailable.

The phone sheet and desktop sidebar use the same buttons. One press uses one transaction. A
desktop crossing drag previews the move without submitting and releases one transaction.
The browser test compares both the final persisted scene and the operations with a phone press,
checks the accessible reasons at both ends, and measures each target at 44 × 44 CSS px or more
at 390 × 844.

### Tests and mutations

Before implementation, the Duplicate and paste availability tests received `{ available: true }`.
Both Sequence surface tests could find no Move left button. The crossing-drag test previewed only
the dragged lifeline at free X=30, where the new shared plan expected positions 40 and 240.

| Scratch mutation                                                                                              | Failing output                                                                                                          |
| ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| M53-01. Remove the missing-shape preflight in `copyPlan`.                                                     | Both `TASK52-01` editor unit tests exited 1. “expected { available: true } to deeply equal { available: false, …(1) }”. |
| M53-02. Make the button move only the selected lifeline to its neighbour's X, leaving the neighbour in place. | The Sequence sheet unit test exited 1. “expected [ 40, 40 ] to deeply equal [ 40, 240 ]”.                               |

### New strings

- **{type} is not installed**
- **Move left** and **Move right**
- **Already the leftmost lifeline** and **Already the rightmost lifeline**
- **A lifeline in the move is locked**
- **Lifeline is unavailable** and **Lifeline order is unavailable**

The placement uses the existing **Move participant** transaction description and **Session is read-only** reason.

### Scoped done-check

| Command                                                                                                                                                                                                                              | Result                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| `npm test -- packages/editor/src packages/react/src packages/konva/src plugins/sequence/src tools/client-state tools/types --no-color`                                                                                               | 33 files, 263 tests passed.                |
| `npm run typecheck -w @blanco/editor -w @blanco/plugin-sequence -w @blanco/demo`                                                                                                                                                     | All three workspaces exited 0.             |
| `npx eslint packages/editor plugins/sequence apps/demo tools/types --max-warnings 0`                                                                                                                                                 | Exit 0, no diagnostics.                    |
| `npx prettier --check packages/editor plugins/sequence apps/demo tools/types docs/tasks/reports/TASK-50-codex.md docs/tasks/reports/TASK-52-codex.md`                                                                                | All matched files use Prettier code style. |
| `npm run e2e -w @blanco/demo -- e2e/plugin-phone-conformance.test.ts e2e/rack-fab-regressions.test.ts e2e/architecture.test.ts e2e/flow.test.ts e2e/sequence.test.ts e2e/files.test.ts --timeout=15000` in the restored scratch copy | 63 Chromium tests passed in 20.0 s.        |

The original TASK-52 test sources were kept as written. TASK-53 adds two browser
regressions and changes only the scoped editor and Sequence source and tests. Physical devices
were outside the browser verification.

## Fixes (TASK52-10..13)

The expanded rule 3 check found **zero production hits** across the six client packages and all
plugin sources. There were no findings to allowlist. The changes are confined to
`tools/client-state`, `packages/react/src/presence.test.tsx` and this report.

| Finding   | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TASK52-10 | Track module bindings by TypeScript symbol and look for writes anywhere in the source file, including callbacks. The check detects array and typed-array mutators, index and property assignments, compound assignments, increments, deletes, and `Object.assign` and related object and reflection mutators. It resolves simple const aliases back to the shared object. An unmodified literal table remains allowed. A bare mutable default-exported object or array exposes a shared writable value. |
| TASK52-11 | Inspect module-owned class static fields, retained singleton fields and inherited collection types. A `readonly` static binding that still exposes a mutable collection is reported. Writes rooted at the actual `globalThis` or `window` are reported, including from a function. A global listener registered at module load is reported. A per-instance listener installed by a mount function is allowed.                                                                                           |
| TASK52-12 | A top-level loop index and lexical bindings inside a block or try/catch are allowed. A block's `var` still has module scope and is reported. Runtime namespaces are inspected and ambient declarations are skipped.                                                                                                                                                                                                                                                                                     |
| TASK52-13 | The first Follow subscriber removes the second during notification. The second must receive zero calls and a third subscriber must still receive that dispatch and the next one while the provider remains mounted.                                                                                                                                                                                                                                                                                     |

Antigravity's original script was deleted with its scratch checkout. The 32 fixtures reconstruct
the cases from its report. Ten additional fixtures cover nearby cases, including a const alias,
a static block, a default-exported singleton, and a shadowed `window`. With the old check,
21 assertions in the first run failed, including both block-scope false positives. A later
default-singleton fixture also failed before its coverage was added. The final checker has
45 tests, including the original fixtures and the whole-tree check.

### Scratch proofs

I planted the following three violations in a copy outside the repository. The root workspace
test exited 1 and printed the following diagnostics. The loop index and try-block local in
the same fixture were absent from the result.

```text
packages/react/src/zz-client-state-probe.ts:3:3: callbacks: module state mutated
packages/react/src/zz-client-state-probe.ts:6:3: globalThis: global state write
plugins/sequence/src/zz-client-state-probe.ts:2:3: Registry.bindings: mutable module Map
```

Removing the `followListeners.has(listener)` filter in the scratch `presence.ts` made
`npx vitest run packages/react/src/presence.test.tsx -t TASK52-13` fail with
`expected "vi.fn()" to not be called at all, but actually been called 1 times`.

### Scoped done-check

| Command                                                                                                            | Result                                            |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `npm test -- tools/client-state packages/react/src packages/konva/src --no-color`                                  | 22 files, 176 tests passed.                       |
| `npx vitest run packages/react/src/presence.test.tsx --no-color`                                                   | All 14 tests passed after the final lint cleanup. |
| `npm run typecheck -w @blanco/react`                                                                               | Exit 0.                                           |
| `npx eslint tools/client-state packages/react/src/presence.test.tsx --max-warnings 0`                              | Exit 0, no diagnostics.                           |
| `npx prettier --check tools/client-state packages/react/src/presence.test.tsx docs/tasks/reports/TASK-52-codex.md` | All matched files use Prettier code style.        |
| Direct `clientModuleState` scan of the live tree                                                                   | 0 client-state findings in 1528 ms.               |

The check follows explicit local writes and const aliases. It does not infer arbitrary helper
effects, track dynamically constructed references across modules, or evaluate opaque closures.

## Fixes (TASK53-01)

The rule 3 scan now collects bindings from all scanned modules before checking writes. The
TypeScript checker resolves import and re-export aliases to the declaring symbol. Findings keep
the mutation site's path and line while naming the original binding.

The direct import, renamed re-export and namespace import fixtures each failed on the old
checker with `expected [] to deeply equal [ Array(1) ]`. The fourth fixture confirms that reading
an imported array and mutating a local copy is allowed.

| Check                                                                         | Result                                                                      |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `npx vitest run tools/client-state --no-color`                                | 49 tests passed, including the whole-tree check.                            |
| Direct `clientModuleState(process.cwd())` scan                                | 0 findings in 683 ms across the six client packages and all plugin sources. |
| `npx eslint tools/client-state --max-warnings 0`                              | Exit 0.                                                                     |
| `npx prettier --check tools/client-state docs/tasks/reports/TASK-52-codex.md` | All matched files use Prettier code style.                                  |

The live scan had no hits to list. No production code or allowlist changed.

## Fixes (closure capture)

The scanner now follows a callable value retained by a module initializer. It identifies
captured factory locals and parameters, then reports writes made by a retained closure or
a directly resolved helper that the closure calls. It follows aliases, including an
imported factory reached through a re-export. Construction-only mutation and a factory
that creates a fresh closure per invocation stay allowed.

The first red run reported `5 failed | 5 passed | 49 skipped`. The five misses were an
IIFE's listener array, its writable local counter, an exported singleton's object state,
a captured parameter, and a named helper that mutated captured state. The cross-module
fixture subsequently failed on the file-local implementation with `expected [] to deeply
equal [ Array(1) ]`. Both runs included guards for ordinary and nested per-instance
factories. The exported closure that only reads an IIFE-built table also stays clean.

| Check                                                                                      | Result                                              |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `npx --no-install vitest run tools/client-state --no-color`                                | 61 tests passed, including the whole-tree test.     |
| Direct `clientModuleState(process.cwd())` scan                                             | 0 findings across the scanned packages and plugins. |
| `npx --no-install eslint tools/client-state --max-warnings 0`                              | Exit 0, no diagnostics.                             |
| `npx --no-install prettier --check tools/client-state docs/tasks/reports/TASK-52-codex.md` | All matched files use Prettier code style.          |

The analysis follows statically identifiable factory returns and calls. Dynamic closure
escape through arbitrary assignments, external higher-order helpers, or computed calls
still needs separate analysis. No real hits to list. Production code and allowlists
were untouched for this fix.
