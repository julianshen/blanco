# TASK-07: editor core in `packages/editor`

Write directory: `packages/editor/src/`. Depends on `@blanco/model`, `@blanco/geometry`,
`@blanco/rules`, `@blanco/session`. No DOM, no Konva, no React.

Read: `CLAUDE.md` hard rules 2 to 6; `docs/specs/architecture.md` "Modules", "Instance
lifecycle", "Rendering and input", "SDK contract", "Plugins"; `docs/specs/product.md` "Editing"
(E-01, E-02), "Plugin contract" and "Embedding"; `packages/editor/src/contracts.ts` (note the
coordinator's new `[draft]` additions: `ToolContext`, `Preview`, `PluginStatus`,
`CommandContext.shape` and `viewport`, `Editor.pointer`, `preview`, `pluginStatus`,
`setViewport`); `packages/geometry/src/index.ts`; `packages/session/src/contracts.ts`.

Use any `Session` in tests through a small in-test fake, or through
`defineAdapterContract`'s fake pattern. Do not import `@blanco/local`.

Not in this task: object commands (add, delete, group, connect, text), keyboard shortcuts,
rendering, undo and redo, the spatial index.

## 1. `create-editor.ts`

`createEditor: CreateEditor`. Every editor owns its own view state, registry, tools, listeners
and preview (hard rule 3). Two editors on one session share only the session.

- Initial view: zoom 1, offset 0, empty selection, no focus, tool `core.select`, empty
  `groupPath`, not following.
- `dispose`: cancels the active tool, clears the preview, runs every plugin cleanup in reverse
  activation order, drops listeners. Never closes the session. Twice is safe.
- Every `subscribe*` returns a cleanup that is safe to call twice (hard rule 4).

## 2. Registry and plugin lifecycle (arch p10, product p13)

Activate the plugins in order. For each, before `activate`:

- `sdkMajor` other than `1`: `INCOMPATIBLE_VERSION`.
- A capability in `requires` that the session does not declare: the plugin is not activated,
  status `inactive`, with a problem naming the capability (`UNAVAILABLE`).
- During `activate`, registering an id already registered: that call returns `CONFLICT`
  (product p13). Registering a shape type or command id that is not in the manifest, or not
  prefixed by the manifest `id` plus `.`: `VALIDATION`. Built-ins are registered the same way
  under a built-in manifest with id `core`.
- If `activate` returns a problem or a registration fails, everything that plugin registered so
  far is unregistered and its status is `failed`. Other plugins are unaffected (P-05).
- Unregistering a tool that is active cancels it and switches to `core.select` (T-02:
  "Unloading a plugin leaves no tool").

Also export `collectRuleSet(plugins): Result<RuleSet>`: activates each plugin against a registry
that records only `registerShape` and `registerRules`, and builds a `RuleSet` with
`createRuleSet`. Hosts pass this to an adapter, so client and server run the same rules.

## 3. Commands

`execute(id, input, source)`: unknown id is `NOT_FOUND`. If `availability` says unavailable,
return `RULE_VIOLATION` with the reason as the message and do not run. A write command in a
session whose role is `viewer` or `commenter`, or whose status is `read-only`, is unavailable with
a reason; view commands stay available (arch p9 "Available to read-only users").

Built-in view commands (`[draft]` ids). Inputs are JSON objects; validate them and return
`VALIDATION` for bad input.

| Id                   | Input                                | Effect                                                                                                               |
| -------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `core.view.pan`      | `{ dx, dy }` CSS px                  | Moves the offset                                                                                                     |
| `core.view.zoom`     | `{ factor, at: { x, y } }` CSS px    | Zooms keeping the world point under `at` fixed (E-01). Clamp to the geometry zoom range.                             |
| `core.view.fit`      | `{ target: "board" \| "selection" }` | Fits the union of shape bounds with a 32 px margin `[draft]`. Unavailable without a viewport or with nothing to fit. |
| `core.view.previous` | `{}`                                 | Returns to the camera before the last pan, zoom or fit. Unavailable when there is none.                              |
| `core.select.set`    | `{ ids }`                            | Replaces the selection. Unknown ids are dropped.                                                                     |
| `core.select.clear`  | `{}`                                 | Empties the selection                                                                                                |
| `core.tool.set`      | `{ tool }`                           | Cancels the active tool, then switches. Unknown tool is `NOT_FOUND`.                                                 |
| `core.group.enter`   | `{ id }`                             | Pushes a group onto `groupPath`. Only a child of the current group (E-02 "one level at a time").                     |
| `core.group.exit`    | `{}`                                 | Pops one level (`Esc exit one level`)                                                                                |

Selection drops ids that the session's subscription reports removed.

## 4. Tool host

- `pointer(phase, pointer)` routes to the active tool with a `ToolContext`.
- `cancel` (phase `cancel`, tool switch, dispose, plugin unload): calls `tool.cancel` and then
  clears the preview even if the tool did not (arch p7 "Must leave no preview").
- `ToolContext.setPreview` notifies `subscribePreview`. Nothing reaches the session.
- `ToolContext.commit(ops, description)`: one `session.submit` with the description, then clears
  the preview. In a read-only view it returns `PERMISSION_DENIED` without submitting.

## Invariants and tests

- hard rule 3, D-05: two editors on one session have independent view, preview, tools and
  registrations; disposing one leaves the other working.
- hard rule 4: double cleanup and double dispose are safe; after dispose no listener fires.
- hard rule 6: a tool that previews for 50 moves and then commits causes exactly one submit; a
  tool cancelled after 50 moves causes none and leaves `preview()` null.
- product p13: a duplicate registration returns `CONFLICT`; a failing plugin is `failed`, its
  partial registrations are gone, and the next plugin is `active`.
- arch p10: a plugin requiring an undeclared capability is `inactive` with the reason.
- T-02: unloading the plugin whose tool is active leaves `core.select` active and no preview.
- E-01: zoom at a screen point keeps the world point under it within 1e-9 for zoom in and out,
  and clamps at the range limits.
- arch p9: view commands run for a viewer; write commands are unavailable with a reason.
- `collectRuleSet` returns the shapes and rules of every plugin and `CONFLICT` for duplicates.

## Review ruling (after verification)

From `reports/TASK-07-verify-codex.md`, EV7-01 to EV7-08. Fix all eight, each with a test that
fails on the current code.

- **Plugin throws are isolated in the editor (EV7-03, EV7-04).** R-24 "Callback errors" governs
  the transaction pipeline, where a throw is a bug that must surface. In the editor, P-05
  requires a failing plugin to be identified while the rest stays editable. So: an `activate`
  that throws marks that plugin `failed` with a `VALIDATION` problem whose message names the
  plugin, unregisters what it registered, and activation continues. During `dispose`, every
  cleanup runs even if one throws; after all of them ran, the collected errors are re-thrown
  as one `AggregateError`. A second `dispose` does nothing.
- **EV7-01:** unloading the active tool calls its `cancel`, then switches to `core.select`.
- **EV7-02:** a denied `commit` clears the preview.
- **EV7-05:** a `ToolContext` kept after dispose or after its tool was cancelled is inert:
  `setPreview` and `commit` do nothing and `commit` returns `UNAVAILABLE`.
- **EV7-06:** selection accepts edge ids as well as node ids.
- **EV7-07:** malformed command input is `VALIDATION`.
- **EV7-08:** camera commands reject non-finite input with `VALIDATION`, and a camera that would
  leave the geometry domain (`GEOMETRY_MAX_MAGNITUDE`, zoom range) is clamped or refused, never
  stored with `Infinity` or `NaN`.
