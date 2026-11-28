# Round two review by OpenCode: SDK surface implementability

## Summary
The draft contracts make the SDK surface much more concrete than round one, but a developer still cannot implement the public SDK without guessing in several contract-critical areas. The most serious problem is that `sdk.ts`/`react.ts` define plausible shapes, but key behaviors and types required by arch p4-p12/p17 are either missing, under-specified, or inconsistent across TypeScript, schemas, HTTP/OpenAPI, and the contracts guide (notably command/result/receipt semantics, undo/history operations, text engine/capability mapping, and local-store write boundaries). R-22 is appropriate in scope for demo backend operations, but its "not relaxed" contract obligations are not fully reflected in the draft SDK/API contracts. OD-13 remains a real implementability blocker because packages cannot import `contracts-draft` yet no promotion path is specified.

## Findings

### OD2-01 `Editor.execute`/command model drops required command identity and undo/history semantics
- Severity: blocker
- Where: `contracts-draft/src/sdk.ts` > `CommandDefinition`, `Editor.execute`, `CommandOutcome`; `docs/specs/contracts.md` > `Commands and the operations they produce`
- Source: "Run a named command with JSON input... Writes return Receipt..." (arch p8) / "Each intent produces an undo entry a user can understand." (arch p9) / "Personal undo and whole-board restore are distinct..." (product p12) / "Record actor, prior values, last writer and inverse description at commit. Only an author's own transaction is eligible..." (arch p15)
- Problem: `CommandDefinition` has no stable id field and `Editor.execute` takes `(commandId,input,source)` but `CommandOutcome` omits command identity and human undo label; there is no command discovery/listing API on `Editor`. The draft adds `history.undo/history.redo` ops and `core.history.*` commands, but the SDK has no typed history/undo API or receipt linkage for partial/noop/skipped reasons. A developer must guess command registration/discovery, undo-entry naming/grouping, and how redo/undo is invoked through the public SDK.
- Fix: Add explicit command identity/discovery (`CommandDefinition.id` or `editor.commands()`/`getCommand`), include `commandId`, `description`, and `source` in receipt/outcome/submission metadata, and define typed history commands/API (`core.history.undo/redo` or methods) with settlement fields for `applied/partial/noop` and skipped reasons as per arch p15/p18.

### OD2-02 `Session.submit`/receipt model does not carry required transaction identity and local/settled semantics fully
- Severity: blocker
- Where: `contracts-draft/src/sdk.ts` > `Receipt`, `Session.submit`, `SubmitOptions`; `contracts-draft/src/wire.ts` > `Txn`, `AckFrame`; `contracts-draft/verify.test.ts`
- Source: "A synchronous Result<Receipt> admits the request into local processing. receipt.local distinguishes local persistence from volatile state. settled resolves to authoritative seq and outcome or rejection. Offline it can remain pending." (arch p8) / "txn includes boardId, epoch, baseSeq, id, ops and optional dependsOn" (arch p18)
- Problem: `Receipt` lacks `boardId/epoch/baseSeq/ops/dependsOn` echo or submission handle needed for dedupe/debug/replay; `settled` resolves `Result<Settlement>` but rejection path also described as "resolves to... rejection" in prose - ambiguous. `Session.submit` accepts raw ops, bypassing command intent/undo label. `verify.test.ts` validates frame/op schemas but does not type-check SDK receipt/settlement behavior or idempotent reuse semantics.
- Fix: Specify `Receipt` as the admitted submission record: include `txnId`, `boardId`, submitted `epoch/baseSeq`, `dependsOn`, normalized/op count or hash; define `settled` resolution contract precisely (always `ok` with outcome `applied/partial/noop/rejected` or `ok=false` problem) and align with R-18/R-22. Add SDK-level tests for dedupe, ack-before-commit, close->UNAVAILABLE, and offline pending.

### OD2-03 Adapter/session lifecycle and multi-editor isolation are underspecified
- Severity: major
- Where: `contracts-draft/src/sdk.ts` > `Adapter`, `Session`, `Editor`; `contracts-draft/src/react.ts` > `BoardProviderProps`
- Source: "Adapter.open Resolve board identity, role and initial state. Return Session on success or Problem on error. AbortSignal cancels opening and releases resources." (arch p8) / "Each mount creates an Editor and ViewState. Several editors can share one Session. On unmount... provider disposes... session owner closes the Session. Repeated close calls must be safe." (arch p4)
- Problem: No `Editor` factory/create contract; no ownership signal for who closes shared session; no `dispose`/`close` idempotency/error behavior beyond comments. `Session.status` includes read-only/closed but no transition rules. React provider takes `session` but does not define whether it creates editor, disposes editor only, or closes session. Developers will guess lifecycle ownership and leak listeners across two mounted boards.
- Fix: Add `createEditor(session, options): Editor` (or `Session.createEditor`) and explicit lifecycle rules: provider disposes editor it created, never closes externally owned session unless opted in; `close/dispose` idempotent and settle pending receipts as `UNAVAILABLE`; document status transitions per arch p13/R-18.

### OD2-04 Public SDK leaks no-Konva/Yjs rule through unclear boundaries and missing text/engine abstractions
- Severity: major
- Where: `contracts-draft/src/sdk.ts` > `TextBinding`, `TextEditOp` exposure path; `contracts-draft/src/wire.ts` > `TextEditOp`, `Engine`; `docs/specs/contracts.md` > `Capabilities`
- Source: "Public types never mention Konva or Yjs. `model`, `session`, `editor` and `react` exports must be expressible without them..." (arch p4/p26, CLAUDE hard rule 2) / "Text bindings expose relative anchors and replace... Yjs uses an isolated shared document/named text per named field..." (arch p8, p15)
- Problem: SDK `TextBinding.replace` returns `Result<Receipt>` but does not specify whether it emits `text.edit` or `text.replaceIf`, how engine is selected, or how anchors map to wire `base/data`. `wire.ts` exposes `Engine`, `TextEditOp.engine/base/data` - fine internally, but `sdk.ts` imports wire types and command authors may need to construct ops; public boundary for "no Yjs types" is unstated. Capability `richTextMerge` means plain-text merge in v1 (arch p11), but draft names and matrix can mislead implementers into rich-text/CRDT-specific APIs.
- Fix: Define SDK text contract explicitly: `TextBinding` is engine-agnostic; adapter chooses `text.edit` when `richTextMerge` and engine available else `text.replaceIf`; anchor encoding is opaque string. Add note in `sdk.ts`/`react.ts` that wire op types are transport contracts, not app-facing rich-text engine APIs; rename or annotate `richTextMerge` in docs as "concurrent plain-text merge (v1)".

### OD2-05 HTTP/ResourcePort contract is not implementable for host replacement services
- Severity: major
- Where: `contracts-draft/src/http.ts`; `contracts-draft/src/openapi.ts`; `contracts-draft/src/sdk.ts` > `ResourcePort`; `docs/specs/contracts.md`
- Source: "Use http.d.ts operation IDs for comments, versions, invitations and other resources. Custom backends can choose their transport. Notifications carry type and ID. Refetch the resource after notification." (arch p8) / "contracts/openapi.json defines the reference service..." (arch p17) / R-22 "frames, idempotency, revalidation, authorization, durable 'Synced', recovery" not relaxed.
- Problem: `http.ts` gives operation ids/paths/roles but no request/response schemas, no error body schema binding beyond `Problem`, no pagination/cursor format, no ticket/session/state payloads, no asset upload/download headers. `openapi.ts` emits `2XX` with "Body not specified..." for every operation, making it unusable for SDK `ResourcePort.call` or host service implementation. `getAsset` minRole is `viewer` but also says export policy rechecked - policy interaction undefined.
- Fix: Add minimal typed request/response schemas for SDK-used operations (board/session/state/assets/versions/comments/activity/invites) in draft TS and OpenAPI components; define cursor format, idempotency key behavior, `Problem` response for 4xx/5xx, and asset content negotiation. Mark intentionally demo-only omissions separately.

### OD2-06 Local store draft does not fully support arch p12 recovery/durability requirements
- Severity: major
- Where: `contracts-draft/src/local-store.ts`; `docs/specs/contracts.md` > `Local store`
- Source: "Local data and attachments save together... Reopen from the latest snapshot and replay local records and drafts in order... If browser storage is unavailable, show 'This tab only'..." (arch p12) / "Pending work is bound to actor, room and epoch..." (arch p22)
- Problem: Store layout omits explicit snapshot/projection records (boards has head/localSeq but no checkpoint blob/scene snapshot), no write group for durable local save before "Saved locally" that includes asset blob+node+board atomically in all required cases, no index for outbox by state, no lease read-check rule encoded in type contract. `OutboxRecord.actorId` is good, but no `baseSeq`/payload digest; `JournalRecord.undo` stores ops only, insufficient for personal undo metadata described on arch p15. Reopen algorithm in guide is incomplete for crash mid-transaction and shared replay.
- Fix: Extend local-store draft with snapshot/checkpoint store or explicit board projection encoding; add required indexes/fields (`baseSeq`, `payloadDigest`, `undo metadata`, `blockedReason`); define normative write groups and lease-guard rule; add recovery sequence covering partial writes, lease takeover, and outbox isolation after role/epoch change.

### OD2-07 Capability/export-policy separation is stated but not wired into SDK types
- Severity: major
- Where: `contracts-draft/src/sdk.ts` > `Session.capabilities`; `contracts-draft/src/react.ts`; `docs/specs/contracts.md` > `Capabilities`; `docs/specs/revisions.md` > `R-09`, `R-21`
- Source: "Unsupported features are disabled through capability declarations... Panels explain unavailable actions." (arch p11) / "Download, copy, export... By policy" (product p10) / R-21 "Adapter capabilities are separate from the room's export policy (R-09)".
- Problem: No type for room export policy/capability evaluation in Session or Editor; `capabilities` is flat list only. Developers must guess how `export` capability interacts with `exportPolicy.native/image/clipboard`, how to query "can I export PNG now?", and how host-provided permissions affect command availability. This risks UI enabling actions the server will deny or hiding allowed actions.
- Fix: Add `permissions`/`policy` query surface (e.g., `session.permissions()` or `editor.availability` takes policy context) with explicit export-policy shape per R-09; define capability checks as adapter-level and policy checks as room/role-level, both required before enabling commands.

### OD2-08 Draft contract package boundary blocks implementation (OD-13 unresolved)
- Severity: blocker
- Where: `docs/review.md` > `OD-13`; `docs/specs/contracts.md` > intro; `contracts-draft/src/*`
- Source: "Packages cannot import it yet: the boundary rule rejects `@blanco/contracts-draft` everywhere..." (CLAUDE) / OD-13 "Options: move `model.ts` into `packages/model` and `sdk.ts` into `packages/session` and `packages/editor`, or allow type-only imports of the draft."
- Problem: The draft defines the only concrete SDK shapes, but workspace packages cannot consume them. Implementers must duplicate types or violate boundaries, causing drift immediately. `contracts-draft/verify.test.ts` is outside package build/lint flow.
- Fix: Make an explicit decision: either promote draft files into target packages as source-of-truth with generated schema checks, or add a narrowly-scoped type-only alias/package allowed by boundary policy; update policy/tests and `npm run check` to include contract verification.

### OD2-09 Verification coverage is strong on schema enums but weak on SDK behavioral contracts
- Severity: minor
- Where: `contracts-draft/verify.test.ts`; `docs/specs/contracts.md` > Files
- Source: "validate fixtures and negative cases... one typed sample of every operation and frame... Compares enumerations by name. It does not prove the two descriptions are equivalent field by field." (contracts.md) / arch p8/p4/p10 require behavioral lifecycle/cleanup/receipt semantics.
- Problem: Tests prove schema discriminators and some samples, but not SDK invariants developers must implement: `subscribe` cleanup idempotency, `close/dispose` idempotency, receipt settlement on close, command availability stability, adapter abort releasing resources, presence optionality, or `useShape` stable reference behavior. This leaves high-risk SDK behavior to interpretation.
- Fix: Add behavioral contract tests (node/unit with fake adapters) for Session/Editor/Registry/React hooks semantics; keep schema tests but label them as wire-shape only.

## R-22 assessment
R-22 is mostly right: relaxing demo-backend ops (scaling, migrations, backup drills, heavy observability, load SLO) is reasonable given "backend implementation is just for demo purpose". It correctly preserves non-relaxable contract obligations that host replacement services and SDK adapters depend on (frames, idempotency, revalidation, authorization, durable "Synced", recovery, hard rules 9/10). It is slightly too implicit in one place: it should explicitly state that OpenAPI/request-response schemas and problem/receipt semantics are part of the non-relaxed adapter contract surface, otherwise "demo-grade backend" may be misread as allowing underspecified HTTP contracts.

## Checked and found correct
- **Cited SDK method names exist in source**: `Adapter.open`, `Editor.execute`, `Session.submit`, `snapshot/subscribe`, `text/assets/presence`, `resources.call/subscribe`, `close/dispose` are present on arch p8; React entry points listed on product p13 match draft intent.
- **Wire frame discriminator sets align with draft schemas/TS enums**: client/server frame `t` values in `contracts-draft/src/wire.ts`, corresponding schemas, and `verify.test.ts` enum comparisons match.
- **R-17/R-20/R-21 are represented in draft artifacts**: `contracts-draft/` exists with schemas/examples/SQL/OpenAPI/verify (R-17); `local-store.ts` and contracts guide local-store section present (R-20); capability matrix documented in contracts guide (R-21).
- **No-Konva/Yjs type leakage in sdk/react declarations**: scanned `contracts-draft/src/sdk.ts` and `react.ts` exports/imports; no Konva/Yjs type names.
- **Basic HTTP/OpenAPI consistency checks exist**: `verify.test.ts` asserts unique operation ids, unique method+path, and generated OpenAPI equals `openapi.json`.

## Not checked
- Full field-by-field equivalence of TypeScript declarations vs JSON Schemas vs SQL vs OpenAPI (verify test explicitly does not prove this).
- Runtime behavior of any SDK implementation (no packages implemented).
- Visual/design implications of React component contracts.
- Full arch p1-p3, p13-p16, p18-p26 protocol/storage semantics except where needed for SDK surface; deep server/storage correctness beyond SDK-facing contract impact.
- `contracts-draft/node_modules` contents (vendor files; irrelevant to spec correctness).
