# TASK-28 Start page and example boards

## Files

- `apps/demo/src/start-page.tsx` and `apps/demo/src/start.css` implement the gallery and board management dialogs.
- `apps/demo/src/examples/index.ts` builds eight static scenes from the corresponding public plugin rule exports and supplies the shape and rule registrations.
- `apps/demo/src/examples/examples.test.ts` validates each scene, its shape fields, its domain rules and its native round trip.
- `apps/demo/src/index.tsx` connects the gallery, router, local sessions, example copies and import.
- `apps/demo/src/board-route.ts` and `apps/demo/src/board-route.test.ts` implement and test the hash format.
- `apps/demo/src/board-catalog.ts` lists, publishes, renames and clears boards in the local IndexedDB schema.
- `apps/demo/src/imported-boards.ts` reads legacy archives for migration and loads the seed of a catalog board before its first edit.
- `apps/demo/src/native-download.ts` shares editable-file downloads between the workspace and clear dialog.
- `apps/demo/src/board-files.tsx` calls the shared native download helper.
- `apps/demo/src/style.css` positions board navigation and the Kanban workspace.
- `apps/demo/package.json` declares the seven additional first-party plugin workspace dependencies.
- `apps/demo/e2e/start.test.ts` exercises the gallery, fresh copies, backup, clear, writer ownership, storage refusal and migration.
- `apps/demo/e2e/stage.test.ts` and `apps/demo/e2e/files.test.ts` open boards through the gallery and preserve their existing coverage.
- `.claude/evidence/TASK-28/start-page.png` captures the desktop gallery.
- `docs/tasks/reports/TASK-28-codex.md` records implementation and verification.

## Exports

- `examples` holds one scene for each of U-01 through U-08. Copies share the original's internal object relationships and get fresh document IDs. Kanban mounts the plugin surface and inspector. The other seven examples use the existing renderer placeholders, disclosed on the gallery cards.
- `StartPage` opens and imports boards, shows local records, and offers rename and clear with a named dialog and “Save editable file” before deletion.
- `createBoardCatalog` uses the published IndexedDB store definitions. It publishes metadata and a seed in one transaction. Rename and clear use the board's lease and verify the fencing token in the write transaction. Clear deletes records for the selected board ID.
- `boardLink` and `boardIdFromHash` keep links stable across reload and support encoded identifiers. Existing native imports migrate into the catalog, and legacy query links redirect to the hash route.
- `saveEditableFile` downloads the selected document and verified original asset bytes through the existing native codec.

## Commands

The example validation test first failed on the missing module. It then detected a lane-role mismatch and missing decision conditions in the initial Flow fixture. All eight pass against their current published validators and survive a native round trip.

| Command                                 | Result                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------ |
| `npx vitest run apps/demo`              | 3 files, 3 tests passed                                                                    |
| `npm run typecheck -w @blanco/demo`     | Exit 0                                                                                     |
| `npx prettier --check apps/demo`        | All matched files use Prettier code style                                                  |
| `npm run e2e -w @blanco/demo`           | 17 Chromium tests passed                                                                   |
| `npm run build -w @blanco/demo`         | Built successfully. Vite reported a 683.90 kB JS chunk above its 500 kB warning threshold. |
| `npx eslint apps/demo --max-warnings 0` | 8 boundary errors for the required public plugin `./rules` imports                         |
| `git diff --check`                      | Exit 0                                                                                     |

The browser suite verifies static-origin requests, blank creation and reload, Kanban edits confined to the selected copy, a fresh example, a native backup before clear, another board remaining after clear, refusal to delete a board with a live writer, tab-only operation after storage refusal, and migration of a legacy native import.

The proposed lint fix was tested in a temporary copy. Adding `PLUGIN_RULES` to the demo's allowlist in `tools/eslint/policy.js` made the exact lint command pass with zero diagnostics. The live policy file is outside the authorized write scope.

## Guesses

- **[draft] Gallery cards.** Seven rules-only examples display “Placeholder view”. Each card identifies the supported concepts and opens its own copy.
- **[draft] Routing.** A board uses `#board/<id>`. An unknown or cleared ID displays “This board is not in this browser” above the gallery.
- **[draft] Local catalog.** Metadata comes from the adapter's `boards` store. Initial files are stored under board-specific settings keys. A legacy migration marker prevents an old source record from reviving a deleted board. When browser storage is refused, temporary boards remain available within the active tab and their status is “This tab only”.
- **[draft] Board management.** Rename and clear require the exclusive writer lease. The clear dialog offers export of the last durable document before confirmation. Recent dates use the board record's existing `openedAt` field.

## Contract problems

- The local adapter lacks list, rename, create-from-scene and clear APIs. The demo owns the thin catalog bridge and uses the published storage schema and fencing contract.
- The demo's dependency allowlist accepts plugin roots and rejects their public `./rules` entry points. TASK-28 explicitly requires those entry points. The narrow allowlist change is required for the live lint gate. The root lockfile also needs to record the demo's new workspace declarations.
- Kanban exposes its own React surface. The other reference plugins currently have rule packages and use the generic workspace placeholder.

## Not verified

Verification used desktop Chromium. Native mobile file pickers and cross-browser IndexedDB behavior remain unverified. Offline-cache installation and “Ready offline” remain outside this task.
