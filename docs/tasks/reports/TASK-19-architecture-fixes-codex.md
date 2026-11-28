# TASK-19 U-04 Architecture fixes

## Files

- `plugins/architecture/src/rules/rules.ts` enforces supported types and edge identity in final validation, validates connect input, and composes endpoint fallbacks in world coordinates.
- `plugins/architecture/src/rules/rules.test.ts` ports the re-verification probes and adds cases for unsupported nodes, raw version changes, remove-and-readd, and rotated ancestors.
- `docs/tasks/reports/TASK-19-architecture-fixes-codex.md` records the implementation and checks.

## Exports

Existing signatures are preserved. `createArchitectureRules` rejects unsupported node and edge types in the plugin namespace whenever its final validator runs. It checks initial and final objects by stable ID, including when a raw write changes a link's type to a different owner's type. The shared pipeline already rejects removing and re-adding an ID within one transaction. A regression exercises that path with a canonical link and a core connector.

`blanco.architecture.connect` checks permitted keys at the command and endpoint levels. It refuses an occupied ID belonging to another edge type and refuses unfamiliar versions. Both fallbacks come from the full ancestor transform and each port's local point. Unsupported ancestry and nonfinite points produce a validation problem.

## Commands

The reproduction run before production edits yielded **12 failed and 11 passed**. The failures covered the namespace and type bypasses, nested coordinates, version downgrades, closed payloads and namespace validation of stored nodes. Existing canonical direction, single-sided endpoints, metadata validation and remove-and-readd checks already passed.

| Scoped command                                     | Result                                            |
| -------------------------------------------------- | ------------------------------------------------- |
| `npx vitest run plugins/architecture`              | Exit 0, 1 file, **23 tests passed**               |
| `npm run typecheck -w @blanco/plugin-architecture` | Exit 0, no diagnostics                            |
| `npx eslint plugins/architecture --max-warnings 0` | Exit 0, no diagnostics                            |
| `npx prettier --check plugins/architecture`        | Exit 0, all matched files use Prettier code style |

## Guesses

- **[draft] Type continuity.** Architecture provides no conversion command. A transaction that leaves an existing ID live with a different type is rejected when either type belongs to Architecture. The old representation retains its deletion behavior. To support conversion later, specify the mapping and validate separate creation and removal effects.
- **[draft] Version continuity.** Reconnect edits v1 only and returns INCOMPATIBLE_VERSION for an unfamiliar link version. Raw writes cannot rewrite the version of an existing Architecture link in place. Stored unknown data can still be preserved through the portable file codec. A future migration needs an explicit version transition.
- Fallback coordinates use the existing shared model transform convention. Root and nested ports use the same transform logic.

## Contract problems

Final validation runs when the transaction pipeline schedules the Architecture owner. Legacy scenes containing unknown Architecture types can load as preserved data, but an Architecture-validated edit rejects while those types remain in the final scene, as required by the new plugin rule. Cross-transaction reuse of a deleted ID depends on the authority's tombstone environment.

## Not verified

Browser editor integration, rendered fallback appearance after deletion, SVG export parity, and cross-transaction tombstone handling by host adapters. Verification here exercised the pure-rule path through the shared transaction pipeline.
