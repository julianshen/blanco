# TASK-19 — U-07 rack domain rules

## Files

- `plugins/rack/package.json` — workspace manifest, same dependency set as Kanban, public `./rules` export and scoped typecheck script.
- `plugins/rack/tsconfig.json` — workspace TypeScript configuration.
- `plugins/rack/src/index.ts` — empty UI entry point as requested.
- `plugins/rack/src/rules/index.ts` — pure exports and `RACK_MANIFEST`.
- `plugins/rack/src/rules/data.ts` — mount data parsing, safe integer checks and face/depth conflict predicate.
- `plugins/rack/src/rules/shapes.ts` — v1 room, rack and equipment definitions, validation, stable attachment ports and field access.
- `plugins/rack/src/rules/rules.ts` — mount/unassign expansion, final-scene invariants and unique-U utilization.
- `plugins/rack/src/rules/rack.test.ts` — 15 pipeline/shape tests.
- `package-lock.json` — generated workspace-link update from the brief-authorized npm install; no manual lockfile changes.
- `docs/tasks/reports/TASK-19-rack-codex.md` — this report.

No other plugin implementation, protected declaration, schema, tool or root package manifest was edited. No manual repository symlinks were created; npm performed its normal workspace linking.

## Exports

The package root remains `export {};`. The pure `@blanco/plugin-rack/rules` entry point exports:

- `RACK_MANIFEST`: `blanco.rack`, version `1.0.0`, SDK major 1, three shape types and `blanco.rack.mount` (R-10).
- `roomShape`, `rackShape`, `equipmentShape`, `rackShapes`: v1 definitions for the U-07 objects. Photos and annotations are maps keyed by stable IDs. Every shape exposes the stable `center` attachment port. Geometry bounds are local, independent of plan position/rotation.
- `createRackRules()`: validates mounted equipment's rack reference, integer start/height and inclusive ending U, contiguous occupancy, face/depth conflicts and explicitly marked `both` occupancy. Mounting fields are command-only, including nested paths and initial nondefault props. All rack objects are checked in final validation, including raw-operation paths. Target removal defaults to `free-endpoint` for bound edges.
- `rackUtilization(scene, rackId)`: returns `{ usedU, capacityU, percent }`, merging occupied intervals across faces and depth groups. It counts unique U, so 19/42 rounds to 45%. It does not allocate an array or set for every rack unit.

Mounting writes equipment metadata only; it neither duplicates equipment for plan/elevation nor changes its pose. Moving a rack cannot rewrite startU. Rejected concurrent claims leave the accepted scene untouched and the initially unassigned contender without a rack. Unassignment sets rackId/startU to null and preserves the equipment and its other metadata.

## Commands

- Tests were written first. Initial `npx vitest run plugins/rack` failed because `./index` did not yet exist.
- A subsequent adversarial test failed when a JSON array face value was coerced to a valid token. The implementation was corrected to accept only exact `front`, `rear`, or `both` strings; the regression now passes.
- `npm install --ignore-scripts --fetch-retries=0 --fetch-timeout=30000` — one invocation; exit 0, `up to date in 202ms`. No new third-party dependency was added.
- `npx vitest run plugins/rack` — exit 0; **1 test file, 15 tests passed**.
- `npm run typecheck -w @blanco/plugin-rack` — exit 0; `tsc --noEmit -p tsconfig.json`, no diagnostics.
- `npx eslint plugins/rack --max-warnings 0` — exit 0; no diagnostics.
- `npx prettier --check plugins/rack` — exit 0; `All matched files use Prettier code style!`.
- `npx prettier --write docs/tasks/reports/TASK-19-rack-codex.md` — report formatted.

Tests cover all three U-07 rule acceptance assertions: utilization, the last-2U race in both commit orders, and unchanged slot metadata after rack plan movement. Additional coverage includes dual-face conflict in both directions, separate face/depth coexistence, occupied interior slots, out-of-bounds/fractional/unsafe numbers, atomic multi-mount rejection, raw mounting writes/unsets/nested paths/initial props, raw capacity shrink/deletion, invalid-state detection triggered by raw placement or edge creation, unknown-prop preservation, strict command input, unassignment, photos/annotations identities, missing/wrong-type targets, locked equipment and viewer rejection. Large interval utilization is tested at Number.MAX_SAFE_INTEGER.

## Guesses

Each data/layout choice is marked `[draft]` near its export or defining factory. The source specifies the concepts but not these serialized field names or layouts.

- Equipment uses flat `props.rackId`, `startU`, `heightU`, `face`, `depthGroup`, and `equipmentAssetId`. `rackId/startU = null` means Unassigned. Rack membership is independent of visual parentId; plan/elevation consumers read the same equipment record. No extra room-parent hierarchy restriction is invented.
- Equal depth-group strings conflict when face sets intersect; `both` intersects front and rear. Different depth groups do not conflict. Omitted depthGroup becomes `default`. A host-specific physical depth compatibility matrix would require a clarified contract; the current predicate is isolated in `data.ts`.
- Rack capacity defaults to 42U. Equipment defaults to 1U, front, depth `default`, unassigned. Capacity, start and height must be positive safe integers. Room/rack/equipment rectangular model dimensions, title defaults and center ports are provisional geometry, not UI design tokens.
- Photos use `props.photos[stableId] = { assetId, ... }`; annotations use `props.annotations[stableId] = { text, ... }`. Unknown properties in those records and on the node are retained. Attachment upload/retry is outside this pure-rule task.
- Unassignment retains equipment height, face and depth for future placement. A failed transfer of equipment that was already mounted leaves its previous placement intact; the specified two-claim race starts with unassigned contenders and leaves the loser unassigned. Forcing a rejected transfer to erase a prior valid mount would require an explicit additional rule.
- A rack with mounted equipment cannot be removed or shrunk below its occupied range. Unassign/remove its equipment in the same transaction first. This is the narrow behavior that prevents dangling/out-of-bounds placement without inventing a deletion cascade.
- `rackUtilization` returns null for a missing rack or an invalid rack-domain scene, rather than displaying a misleading percentage. Validating the whole rack-domain scene favors consistency over partial reporting.
- The v1 migration hook preserves all data and increments the requested version, following the worked example; no historical rack schema migration is specified.

## Contract problems

No blocking declaration problem. The draft command schema is implemented without editing it. The undefined depth-group compatibility matrix and placement/metadata serialization choices above remain provisional and should be settled before downstream UI treats them as permanent storage contracts.

## Not verified

This assignment covers pure U-07 rules only. No rack UI, renderer, live multi-client service, plan/elevation browser flow, photo upload/retry, mobile hardware or attachment persistence was implemented or verified. Both concurrency orders are simulated through ordered `runTransaction` calls, matching the authority's serialized commit model. No other workspace's done-check was run. Overlap validation compares mounted equipment pairs; large-board performance has not been benchmarked.
