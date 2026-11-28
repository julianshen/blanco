# TASK-07 Report: `@blanco/editor` core

## Files

- `packages/editor/src/registry.ts`
- `packages/editor/src/commands.ts`
- `packages/editor/src/create-editor.ts`
- `packages/editor/src/index.ts` (re-exported `./create-editor`, `collectRuleSet` from `./registry`, `VIEW_COMMAND_IDS` from `./commands`)
- `packages/editor/src/test-fake-session.ts` (test helper, not exported from `index.ts`)
- `packages/editor/src/create-editor.test.ts`
- `packages/editor/src/commands.test.ts`
- `packages/editor/src/registry.test.ts`

## Exports

- `createEditor` (`create-editor.ts`, `[draft]`): `CreateEditor` implementation owning isolated per-view `ViewState`, `viewport`, `preview`, `pluginStatus`, `cameraHistory`, session-removal filtering, tool routing (`pointer`, `setPreview`, `commit`), command execution/availability, and reverse-order `dispose` (hard rule 3, hard rule 4, hard rule 6, D-05, T-02).
- `collectRuleSet` (`registry.ts`, `[draft]`): Activates plugins against a rule-only registry (`registerShape`, `registerRules`), validates `sdkMajor` and manifest prefix/membership, and returns `Result<RuleSet>` via `createRuleSet` from `@blanco/rules`.
- `VIEW_COMMAND_IDS` (`commands.ts`, `[draft]`): Set of built-in view command IDs (`core.view.*`, `core.select.*`, `core.tool.set`, `core.group.*`) that stay available in read-only sessions (arch p9).
- Internal helpers (`EditorRegistry`, `createEditorRegistry`, `CoreCommandHost`, `coreSelectTool`, `createCorePlugin`) are exported from their modules for internal composition and not re-exported from `index.ts`.

## Commands

- `npx vitest run packages/editor/src`: `Test Files  3 passed (3) / Tests  12 passed (12)`
- `npm run typecheck -w @blanco/editor`: `> @blanco/editor@0.0.0 typecheck / > tsc --noEmit -p tsconfig.json` (exit 0)
- `npx eslint packages/editor/src --max-warnings 0`: exit 0 (0 errors, 0 warnings)
- `npx prettier --check packages/editor/src`: `All matched files use Prettier code style!` (exit 0)

## Guesses

- `VIEW_COMMAND_IDS` and `coreSelectTool` are tagged `[draft]`.
- `core.view.fit` centres the union of node world bounds inside `viewport` with a 32 CSS px margin (`FIT_MARGIN_CSS = 32`), clamped to `[GEOMETRY_MIN_ZOOM, GEOMETRY_MAX_ZOOM]` from `@blanco/geometry`.
- `core.view.previous` stores a single previous camera snapshot before the last `pan`, `zoom`, or `fit` and clears it once restored.
- `core.group.enter` checks that the target node's `parentId` matches the top of `view.groupPath` (`null` when at root), and `session.subscribe` truncates `groupPath` if an entered group is removed remotely.
- `registerRules` validates `rules.pluginId === manifest.id` (`VALIDATION`) and `registerTool` validates `definition.id.startsWith(`${manifest.id}.`)` (`VALIDATION`), since `Manifest` lists `shapeTypes` and `commands` but not `tools`.
- `isReadOnlySession` treats `role === "viewer" | "commenter"` or `status().kind === "read-only"` as read-only for write commands and `ToolContext.commit` (`PERMISSION_DENIED`).

## Contract problems

None. The coordinator-added `[draft]` declarations in `packages/editor/src/contracts.ts` (`ToolContext`, `Preview`, `PluginStatus`, `CommandContext.shape` and `viewport`, `Editor.pointer`, `preview`, `pluginStatus`, `setViewport`) and `createRuleSet` in `@blanco/rules` fit together cleanly without modification.

## Not verified

- Integration with `@blanco/konva`, `@blanco/react`, `@blanco/local`, or real domain plugins (not yet implemented).
- Root `npm run check` (prohibited by `docs/tasks/README.md` while other agents share the working tree).
