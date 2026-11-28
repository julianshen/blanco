# Round two review by Antigravity: Product fidelity of the test plan and capabilities

## Summary

The round-two artifacts (`docs/specs/acceptance.md`, `docs/specs/contracts.md`, `contracts-draft/src/domains.ts`, `contracts-draft/examples/kanban.manifest.json`, `R-21`, and `R-22`) align well with the source overall, and all 85 checks in `contracts-draft/verify.test.ts` pass. The most serious product-fidelity gap is that `docs/specs/acceptance.md` omits `B-01`–`B-05` (the reference demo backend's own acceptance criteria on product p23), and `A-05` is assigned to `service` level only despite asserting both-UI behaviour. In `contracts-draft/src/domains.ts` and `domains.schema.json`, `blanco.flow.insertStep` (`U-05`) and `blanco.rack.mount` (`U-07`) are stricter than the product rules (`laneId` cannot be `null`, and `rackId: null` still requires `startU >= 1` and `face`). On `R-22`, the operational relaxations are well-calibrated for a demo backend without breaking the adapter contract, **except** that `R-22` should explicitly list `B-01` and `B-05` as **not** relaxed because they define the demo-backend deliverable itself.

## Findings

### AH-01 `acceptance.md` omits `B-01`–`B-05`, and `R-22` omits `B-01` and `B-05` from "Not relaxed"
- Severity: major
- Where: `docs/specs/acceptance.md` (missing section); `docs/specs/revisions.md` > `R-22 Reference backend is demo-grade`
- Source: "Provide independent startup instructions, endpoint configuration and health status. A user chooses a demo identity, creates a room and a role link. A phone joins by reachable URL or QR code." (`B-01`, product p23); "Expose connection state, unconfirmed count and error codes. Supply reset instructions, sample data and contract tests. Point the same frontend at another compatible service." (`B-05`, product p23)
- Problem: `docs/specs/acceptance.md` covers `D-01`–`D-05`, `A-01`–`A-10`, `T-01`–`T-07`, and `U-01`–`U-08`, but has no rows for `B-01`–`B-05`. While `B-02`–`B-04` overlap with `A-03`, `A-05`, and `T-04`, nothing in `acceptance.md` tests `B-01` (startup instructions, endpoint config, `/health`, choosing a demo identity, creating a room + role link, phone join by URL or QR code) or `B-05` (diagnostics exposing connection state, unconfirmed count, error codes, reset instructions, and pointing the same frontend at another compatible service over HTTP/WS). Meanwhile, `R-22` lists `B-02`, `B-03`, and `B-04` under `Not relaxed` without naming `B-01` and `B-05`, which could lead a developer to skip them as "production" features.
- Fix: Add a `Reference backend` section (`B-01`–`B-05`, noting overlap with `A-03`/`A-05`/`T-04` where applicable) to `docs/specs/acceptance.md`, and add `B-01` and `B-05` to the `Not relaxed` list in `R-22`.

### AH-02 `A-05` is marked `Level: service` only, which cannot prove its UI assertion
- Severity: major
- Where: `docs/specs/acceptance.md` > `Acceptance matrix` (`A-05`) and `Test levels`
- Source: "The server denies access. Both UIs reflect current permissions and disclose no restricted data." (`A-05`, product p27); "service | Vitest against the server with PostgreSQL and object storage | ... | Cannot prove: Client behaviour" (`docs/specs/acceptance.md` > `Test levels`)
- Problem: `A-05` in `acceptance.md` has `Level: service`, yet its `Assert` column states `"Both UIs show the current role."` By `acceptance.md`'s own `Test levels` definition, `service` tests cannot prove client behaviour. A developer following the table will test HTTP/WS authorization in Vitest and never verify that desktop and phone UIs update their role state and hide/withhold restricted content.
- Fix: Change `A-05` `Level` from `service` to `service and browser` (consistent with `A-02` and `A-06` pairing backend/contract tests with UI verification).

### AH-03 `blanco.flow.insertStep` (`U-05`) makes `laneId` non-nullable, contradicting "at most one lane"
- Severity: major
- Where: `contracts-draft/src/domains.ts` > `DomainInputs["blanco.flow.insertStep"]`; `contracts-draft/schemas/domains.schema.json` > `$defs.inputs["blanco.flow.insertStep"]`
- Source: "Swimlanes, activities, decisions, end nodes, directed edges and condition labels. An activity belongs to at most one lane." (`U-05`, product p18); "An activity belongs to at most one lane." (`docs/specs/domains.md` > `U-05`)
- Problem: Both `domains.ts` (`readonly laneId: Id`) and `domains.schema.json` (`"laneId"` required with `$ref: "model.schema.json#/$defs/id"`) disallow `null`. Because `"at most one lane"` means zero or one lane, inserting a step onto an edge outside any swimlane cannot be represented or validated by this contract.
- Fix: Change `laneId` to `readonly laneId: Id | null` in `contracts-draft/src/domains.ts` and allow `null` (via `anyOf` with `{"type": "null"}`) in `contracts-draft/schemas/domains.schema.json`.

### AH-04 `blanco.rack.mount` (`U-07`) requires `startU >= 1` and `face` when `rackId` is `null`
- Severity: major
- Where: `contracts-draft/src/domains.ts` > `DomainInputs["blanco.rack.mount"]`; `contracts-draft/schemas/domains.schema.json` > `$defs.inputs["blanco.rack.mount"]`
- Source: "If two users claim the same conflicting slot, accept one placement and return the other to Unassigned." (`U-07`, product p20); "Null returns the equipment to Unassigned. [product p20]" (`contracts-draft/src/domains.ts` line 71)
- Problem: `domains.ts` allows `rackId: null` to return equipment to `Unassigned`, but `domains.schema.json` unconditionally requires `startU` (`integer`, `minimum: 1`), `heightU` (`integer`, `minimum: 1`), and `face` (`"front" | "rear" | "both"`). A caller unmounting equipment has no meaningful `startU` or `face` and must supply dummy values to pass schema validation.
- Fix: Split `blanco.rack.mount` into a union (`oneOf` in `domains.schema.json`) so `{ equipmentId, rackId: null }` does not require `startU`, `heightU`, or `face`, while `{ equipmentId, rackId: Id, startU, heightU, face, depthGroup? }` requires them.

### AH-05 `T-07` in `acceptance.md` mixes a browser two-tab test into `Level: service`
- Severity: major
- Where: `docs/specs/acceptance.md` > `Engineering test groups` (`T-07`)
- Source: "Replay, compaction, backup restore, upgrade and rollback, stale-lease double writers, throttling and offline queue overflow." (`T-07`, arch p25); "Opening the same local file in another tab defaults to read-only and offers “Create copy.” A second tab can take over after the first releases its write lease. Detect stale leases following crashes." (`product p22`)
- Problem: `T-07` in `acceptance.md` is marked `Level: service`, yet its `Cases to write` includes `"Two tabs with a stale lease."` Two browser tabs sharing IndexedDB (`product p22`, `local-store.ts` `leases`) cannot be executed at `Level: service` (Vitest against PostgreSQL and object storage). Conversely, `arch p25`'s `"stale-lease double writers"` refers to server-side room-writer leases, which `R-22` relaxes by using a single server process.
- Fix: Move `"Two tabs with a stale lease"` to a `browser` test (under `D-04`/`D-05` or `T-02`), and note in `T-07` that multi-writer server lease contention is relaxed under `R-22`.

### AH-06 `D-02` and `D-04` in `acceptance.md` omit SVG export and local-only status assertions
- Severity: minor
- Where: `docs/specs/acceptance.md` > `Single-user demo` (`D-02`, `D-04`)
- Source: "PNG is readable. SVG follows available capabilities." (`D-02`, product p22); "Display real local state without simulated collaborators or sync status." (`D-04`, product p22)
- Problem: `D-02` in `acceptance.md` checks PNG and `.blanco` export but omits SVG export. `D-04` omits asserting that the local demo displays real local state with no simulated collaborators or sync status.
- Fix: Add `"and SVG"` to `D-02` `Steps`/`Assert` (checking capability/fallback), and add `"No simulated collaborators or sync status is shown"` to `D-04` `Assert`.

### AH-07 `contracts.md` > `Capabilities` (`R-21`) leaves imported-thread preservation and activity-list fallback implicit
- Severity: minor
- Where: `docs/specs/contracts.md` > `Capabilities` (`history`, `comments`)
- Source: "Reimport restores relationships, order and original data belonging to unknown plugins." (product p6); "The local adapter supports local saves, history and attachments." (product p12)
- Problem: For `comments`, `contracts.md` says `"Without it: Tool hidden. Imported threads are not shown."` Without stating that imported threads are still retained in the document, an implementer could drop them on import into the local adapter, breaking `.blanco` round-trips (`A-01`). For `history`, `Gates` lists `"Undo, redo and the activity list"`, while `Without it` only mentions `"Undo and redo are disabled with the reason"`, leaving the activity list's behaviour unspecified.
- Fix: Add `"Imported threads are preserved in the document for round-trip export."` to `comments`, and `"Activity list is hidden or states that history is unavailable."` to `history`.

### AH-08 `contracts.md` command table omits template insertion, and `blanco.architecture.connect` omits `description`
- Severity: minor
- Where: `docs/specs/contracts.md` > `Commands and the operations they produce`; `contracts-draft/src/domains.ts` > `DomainInputs["blanco.architecture.connect"]`
- Source: "Insert a template into an existing or new board." (`E-06`, product p5) and "One drag, alignment or template insertion is one action." (`C-04`, product p9); "Directed edges carry protocol, event name and description." (`U-04`, product p17)
- Problem: The command table in `contracts.md` lists every `C-04` single-action command except template/library insertion (which also needs the >100-operation split rule from `arch p24`). In `domains.ts`, `blanco.architecture.connect` includes `protocol` and `event` but omits `description`.
- Fix: Add `core.template.insert` (expanding to `node.add` + `edge.put` with remapped IDs, split at 100 ops with one undo group) to `contracts.md`, and add optional `readonly description?: string` to `blanco.architecture.connect` in `domains.ts` and `domains.schema.json`.

## Checked and found correct

- `docs/specs/acceptance.md`: `D-01`, `D-03`, `D-05`, `A-01`–`A-04`, `A-06`–`A-10` (with `R-22` reduction on `A-09`), `T-01`–`T-06`, and `U-01`–`U-08` rule-level assertions match `product.md`, `domains.md`, and `arch p20–p21, p25`.
- `docs/specs/contracts.md`: Capability matrix (`R-21`) separates adapter capabilities from `exportPolicy` (`R-09`) and matches `arch p11` and `product p12` on `presence`, `assets`, `offlineQueue`, `sharedVoting`, `export`, and `richTextMerge`; command-to-operation mappings for `core.node.*`, `core.group.*`, `core.arrange.*`, `core.lock.set`, `core.edge.*`, `core.asset.insert`, `core.field.*`, `core.text.edit`, `core.paste.stickies`, `core.history.*`, and `core.view.*` match `E-01`–`E-06` and `arch p9, p24`.
- `contracts-draft/src/domains.ts` and `contracts-draft/schemas/domains.schema.json`: `blanco.org.reparent`, `blanco.workshop.vote`, `blanco.kanban.move`, `blanco.sequence.reorder`, and `blanco.fab.placeEquipment` align with `domains.md` and `arch p20–p21`.
- `contracts-draft/examples/kanban.manifest.json`: `id`, `shapeTypes`, `commands`, `requires`, and `optional` match `manifest.schema.json`, `domains.md` (`U-03`), and `examples/scene.json`.
- `contracts-draft/verify.test.ts`: Ran `npx vitest run contracts-draft/verify.test.ts`; all 85 tests passed.

## Not checked

- `contracts-draft/src/model.ts`, `wire.ts`, `sdk.ts`, `react.ts`, `http.ts`, `local-store.ts`, `storage.sql`, and `openapi.json` beyond cross-referencing `CAPABILITIES`, `OP_TYPES`, and `CommandDefinition` against `contracts.md`.
- Traditional Chinese source editions (`docs/source/text/*ZH-TW*`).
