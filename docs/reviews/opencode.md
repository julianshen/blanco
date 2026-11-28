# Review by OpenCode: Implementability and completeness

## Summary
The working spec is directionally coherent, but a developer cannot build Blanco from `docs/specs/` and `CLAUDE.md` alone. The blocking gap is the missing engineering package (`contracts/`, schemas, fixtures, `verify.py`) called out by F-01; without it, core type shapes, operation/frame schemas, HTTP/WS payloads, SQL/IndexedDB record schemas, and executable acceptance fixtures are absent. Most hard rules in `CLAUDE.md` are actionable, but several depend on undefined contracts or on proposed/provisional revisions that are not pinned as normative implementation targets. Acceptance IDs A-01..A-10, T-01..T-07, D-01..D-05, and U-01..U-08 are named, but many lack enough concrete setup, data, and pass/fail mechanics to become deterministic tests.

## Findings

### OC-01 Missing contract package blocks contract-first implementation
- Severity: blocker
- Where: `CLAUDE.md` > `Read before writing code`; `docs/review.md` > `F-01`; `docs/specs/sync-and-server.md` > `HTTP`, `WebSocket frames`, `Storage`, `Test groups`
- Source: "contracts/sdk.d.ts, react.d.ts, model.d.ts, http.d.ts, openapi.json, storage.sql, model.schema.json..." (arch p26) / "None of them is here... The prose describes these files but does not reproduce them." (docs/review.md F-01)
- Problem: Developers must guess exact TypeScript interfaces, JSON Schemas, OpenAPI operations, SQL DDL, and fixture bytes. This prevents deterministic API/model implementation, contract tests, and cross-package compatibility.
- Fix: Add `contracts/` as the normative artifact set or explicitly publish generated-from-prose draft contracts with version/status and a review gate; mark all code depending on drafts as provisional in one place.

### OC-02 Core SDK/session contracts are underspecified
- Severity: blocker
- Where: `docs/specs/architecture.md` > `SDK contract`; `CLAUDE.md` > `Layout` (`packages/session`)
- Source: "Adapter.open Resolve board identity, role and initial state. Return Session on success or Problem on error... Session.submit A synchronous Result<Receipt> admits the request into local processing. receipt.local distinguishes local persistence from volatile state. settled resolves to authoritative seq and outcome or rejection..." (arch p8) / "Problem contains code, requestId, retryable and a display message." (arch p17)
- Problem: No complete shapes for `Session`, `Adapter`, `Receipt`, `Result`, `Problem`, `Editor`, subscription payloads, `resources.call`, `text` binding API, `assets` port, or `presence` port. Developers must guess method signatures, error/result unions, receipt fields, unsubscribe semantics beyond prose, and capability-gating behavior.
- Fix: Specify normative interfaces in `@blanco/session` (or contracts): method params/returns, `Result` union, `Receipt` fields (`local`, `settled`, ids/seq/outcome?), `Problem.code` enum, subscription event shape (`affectedIds`, snapshot type), and capability-driven optional methods.

### OC-03 Command/operation schema is incomplete
- Severity: blocker
- Where: `docs/specs/architecture.md` > `Commands`; `docs/specs/sync-and-server.md` > `Submission`, `WebSocket frames`; `docs/specs/domains.md`
- Source: "Operation names seen in the spec: `node.add`, `node.place`, `node.assets`, `edge.put`, `asset.attach`, `field.set`, `field.unset`, `text.edit`, `text.replaceIf`, `domain.run`. The full list is in the missing contracts..." (architecture.md, arch p9) / "txn includes boardId, epoch, baseSeq, id, ops and optional dependsOn..." (arch p18)
- Problem: No per-op payload schema, required/optional fields, normalization rules, idempotency semantics per op, or mapping from `core.*` commands to ops. Developers cannot implement command expansion, validation, replay, or deterministic receipts.
- Fix: Publish an operation catalog with JSON Schema per op, command-to-op expansion examples, normalization/canonicalization rules, and validation errors. Include `domain.run` envelope and plugin command payload schemas.

### OC-04 WebSocket/HTTP protocol fields and error codes are not fully enumerable
- Severity: major
- Where: `docs/specs/sync-and-server.md` > `HTTP`, `WebSocket frames`, `Submission`
- Source: "Frames are UTF-8 JSON with discriminator t... hello is the first handshake frame... welcome... reset... ready... submit... commit, ack, reject..." (arch p18) / "Problem has `code`, `requestId`, `retryable` and a display message." (arch p17) / "Return the original result for the same request and ID_REUSE for changed content..." (arch p14)
- Problem: Frame field lists are partial; no exhaustive schema for `welcome/reset/ready/commit/ack/reject/presence/resource.changed/error`. Error codes are only exemplified (`ID_REUSE`, `CONFLICT`, `QUOTA`, `UNAVAILABLE`) with no registry. HTTP operation IDs/request/response bodies are delegated to missing OpenAPI.
- Fix: Provide frame JSON Schemas, a `Problem.code` registry with retryability/HTTP/WS mapping, and explicit examples for ack-before-commit, duplicate seq, gap buffering, and reset buffer overflow.

### OC-05 Persistence schemas are not implementable as written
- Severity: blocker
- Where: `docs/specs/architecture.md` > `Local storage`; `docs/specs/sync-and-server.md` > `Storage`
- Source: "IndexedDB partitions... boards, nodes, edges... journal, outbox... assets, drafts... leases, settings..." (arch p12) / "storage.sql contains the reference PostgreSQL DDL..." (arch p19) / "Commit primary key is (board_id, epoch, seq). txn_id is unique per board..." (arch p19)
- Problem: IndexedDB object stores, key paths, indexes, transaction boundaries, lease/fencing record format, draft isolation keys, and crash-recovery replay algorithm are unspecified. PostgreSQL columns/constraints/indexes/migrations are missing. Developers will diverge on dedup, compaction, tombstones, and private plugin state.
- Fix: Define IndexedDB schema (store names, keys, indexes, value shapes, atomic write groups) and ship reference SQL DDL/migrations with invariants for receipts, outbox, checkpoints, tombstones, and `plugin_private_state`.

### OC-06 Plugin contract lacks concrete signatures and packaging rules
- Severity: major
- Where: `docs/specs/architecture.md` > `Plugins`; `docs/specs/revisions.md` > `R-06`, `R-08`, `R-10`; `CLAUDE.md` > `Layout`
- Source: "ShapeDefinition exposes defaults, validate, migrateOne, geometry, accessibleName and optional exportSvg... DomainRules... authorizeAndExpand converts domain.run into replayable operations. validateFinal checks the resulting state. RulePlan may contain room-private writes..." (arch p10) / "manifest id, version, sdkMajor, shapeTypes, commands, requires and optional..." (arch p10)
- Problem: No TypeScript signatures for `ShapeDefinition`, `DomainRules`, `RulePlan`, `Registry`, `PresentationRegistry`, `PaintPort`, port/geometry return types, migration context, or activation lifecycle. Manifest field types/capability names/collision behavior are prose-only. R-06/R-08/R-10 are proposed/provisional, leaving package/export boundaries ambiguous.
- Fix: Add normative plugin interfaces and manifest schema; make R-06/R-08/R-10 explicitly accepted or provisional-with-owner, and pin command IDs/capability names in constants shared by tests.

### OC-07 Capability model is named but not behaviorally specified
- Severity: major
- Where: `docs/specs/README.md` > `Vocabulary`; `docs/specs/architecture.md` > `Adapters`; `docs/specs/sync-and-server.md` > `WebSocket frames`
- Source: "Capability A feature an adapter declares: `presence`, `history`, `comments`, `assets`, `offlineQueue`, `sharedVoting`, `export`, `richTextMerge`" (README/arch p11) / "Disable unsupported features through capability declarations... Panels explain unavailable actions." (arch p11)
- Problem: No capability discovery shape, required/optional per adapter type, feature-to-capability mapping, or fallback behavior matrix beyond examples. `export` and `comments` also appear as host policy/resources, creating ambiguity.
- Fix: Define capability schema and a matrix: capability -> affected commands/UI/resources -> required fallback/error -> local/shared requirements. Separate adapter capabilities from room export policy.

### OC-08 Acceptance tests lack deterministic fixtures and assertions
- Severity: major
- Where: `docs/specs/product.md` > `Acceptance matrix`; `docs/specs/sync-and-server.md` > `Test groups`, `TR-46`; `docs/specs/product.md` > `Single-user demo`
- Source: "A-02... One TR-46 keeps its status and criteria..." (product p27) / "Matching fixtures examples/scene.json and examples/move-card.ndjson..." but missing (arch p16, review F-01) / "T-01... Positive and negative schema fixtures..." (arch p25)
- Problem: Most A/T/D/U IDs state outcomes but not fixture files, initial state, exact inputs, timing/network/device setup, or machine-checkable assertions. Developers cannot write stable tests or know when a criterion is met.
- Fix: For each acceptance ID, add: preconditions, fixture/data, steps, expected observable state, allowed nondeterminism, and environment (desktop/phone/browser/backend). Provide the missing fixture files.

### OC-09 Text/IME/Yjs semantics are underconstrained for implementation
- Severity: major
- Where: `docs/specs/sync-and-server.md` > `Conflicts`, `TR-46`; `docs/specs/architecture.md` > `Rendering and input`; `docs/specs/revisions.md` > `R-12`
- Source: "Yjs uses an isolated shared document/named text per named field..." (arch p15) / "Only confirmed text syncs. Remote updates must not disturb local candidate selection." (product p5, arch p7) / R-12 is provisional.
- Problem: Field addressing, base/data encoding, anchor semantics, conflict with deletion, checkpoint encoding of engine state, and IME-safe DOM reconciliation are not fully specified. R-12 changes granularity but is provisional, risking incompatible checkpoints.
- Fix: Make text-field engine contract normative: field key, Yjs doc/text naming, base64/state-vector/update formats, anchor serialization, deletion/tombstone behavior, and IME integration tests on physical devices marked required.

### OC-10 Hard rules contain actionable intent but some are not testably pinned
- Severity: minor
- Where: `CLAUDE.md` > `Hard rules`; `docs/review.md` > open decisions; `docs/specs/revisions.md`
- Source: "Every `subscribe` and every `register*` returns a cleanup function. `dispose` and `close` are safe to call twice..." (CLAUDE.md, arch p4/p10) / "Unknown plugin data is preserved untouched..." (CLAUDE.md, P-05) / R-05/R-06/R-08/R-09/R-14-R-16 proposed, R-10-R-13 provisional.
- Problem: Most rules are clear, but implementation evidence depends on undefined APIs (Receipt, Session, register* signatures) and on revisions whose status may change. "Saved/Synced mean durable" is testable only with explicit durability definitions per adapter/storage.
- Fix: Add a conformance checklist mapping each hard rule to required API signatures and tests; label code paths that depend on proposed/provisional revisions and isolate them behind constants/modules.

## Checked and found correct
- **ID coverage/indexing**: `docs/specs/README.md` indexes E/C/P/D/B/Q/A/U/ADR/T/R IDs and package-to-spec mapping; source texts contain A-01..A-10, T-01..T-07, D-01..D-05, U-01..U-08.
- **Core architectural invariants are clear**: ordered structural transactions + Yjs-for-text scope (ADR-03/R-02), no Konva/Yjs in public types, stable IDs, drag preview not history, IME local composition, durable save/sync wording, txn dedupe by `(boardId, txnId)`, server revalidation, unknown plugin data preservation.
- **TR-46 narrative is detailed**: arch p16 gives a concrete two-device sequence and three failure reruns; useful as a scenario anchor once fixture files/schemas exist.
- **Package boundary intent is explicit**: `CLAUDE.md` layout and `tools/eslint/policy.js` reference give an enforceable dependency direction, with deviations documented as proposed revisions.

## Not checked
- Rendered mockup fidelity in `docs/design/*.png` beyond what specs/review already summarize; no pixel/UI inspection performed.
- Chinese source prose equivalence beyond existing review note; not sentence-compared.
- `Blanco_Software_Architecture_v1.docx` contents (not read, per review).
- Runtime feasibility/performance claims (p95 targets) because no implementation/benchmarks exist.
