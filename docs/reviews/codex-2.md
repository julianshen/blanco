# Round two review by Codex: sync and data correctness of draft contracts

## Summary

The draft captures the core transaction, receipt, checkpoint and storage concepts, and R-18 now addresses the recovery races identified in round one. It is not yet ready to serve as an interoperable wire contract: the server presence discriminator differs from the source, and the operation model cannot faithfully create or edit the edge labels that the scene model stores. Additional schema inconsistencies affect text addressing and reset URLs; R-11's server-expanded rebalance can exceed the unchanged frame limit. All seven schemas compiled under the installed workspace Ajv 2020 validator, and the supplied scene and six move frames validated; targeted counterexamples exposed the findings below. R-22 relaxes an appropriate amount for a demo backend provided database recreation means an explicit destructive demo reset, not ordinary restart or reconnect; none of these findings asks for production hardening.

## Findings

### CY-01 The server presence discriminator contradicts the sourced wire protocol

- Severity: major
- Where: contracts-draft/src/wire.ts > PresenceFrame and SERVER_FRAME_TYPES; contracts-draft/schemas/server-frame.schema.json > presence branch
- Source: "Bidirectional presence" and "presence.set includes device, selection and optional coordinates and text anchors. The service adds actor and sessionId before broadcast" (arch p18).
- Problem: The draft uses `presence.set` for client input but changes the server discriminator to `presence`, tagging it `[arch p18]` without a revision authorizing that change. A source-compatible service broadcasting `presence.set` is rejected by this client schema. In-memory validation confirmed that `{t:"presence.set", actor:{id:"ian",name:"Ian"}, sessionId:"s", value:null}` fails while the same frame with `t:"presence"` passes. The mismatch affects normal presence and disconnect/expiry removal. The developer must guess whether to follow the page or the new enum.
- Fix: Use `t: "presence.set"` in the server frame declaration, server enum, schema and samples, retaining the server-only actor and sessionId fields. Alternatively, explicitly propose a wire-protocol departure and document compatibility consequences; do not label the changed discriminator as sourced. Add a source-shaped broadcast/removal fixture to the verification suite.

### CY-02 Labeled edges are representable in snapshots but not in the operation contract

- Severity: major
- Where: contracts-draft/src/model.ts > SceneEdge.texts and TextAddress; contracts-draft/src/wire.ts > EdgePutOp, TextEditOp, TextReplaceIfOp; contracts-draft/schemas/model.schema.json > $defs/edge, $defs/op and $defs/textAddress
- Source: "Remap references when copying a subgraph" and "field.set and field.unset modify plugin-permitted props fields only" (arch p9). The conflicting draft shapes are SceneEdge's required `texts` member and EdgePutOp's lack of that member; the guide maps duplication to `node.add` and `edge.put`.
- Problem: SceneEdge requires label text in `texts`, but EdgePutOp cannot carry it and its schema rejects an added `texts` property. The text-edit operations only accept TextAddress, which identifies a node with `nodeId`; there is no declared edge address. `field.set` is restricted to props, so it is not an alternative. A valid labeled edge therefore cannot be copied faithfully through the declared duplicate operations or have its label edited without inventing an undocumented interpretation of nodeId. Direct validation confirmed that a SceneEdge with `texts:{label:"yes"}` passes, while an `edge.put` carrying the same fields fails. The developer must first guess where edge labels belong and how their engine state is addressed.
- Fix: Choose and document one consistent representation. If labels remain in SceneEdge.texts, extend text addresses with an explicit node/edge target and permit initial text when creating an edge. Define how an update to an existing edge preserves its text rather than overwriting concurrent edits. Carry the same address shape into text deltas, presence and checkpoint engineState. Alternatively, model labels as explicitly linked text nodes and remove the unwriteable edge-text field. Add labeled-edge create, edit and duplicate fixtures.

### CY-03 A valid part text address cannot always be serialized into the portable model

- Severity: major
- Where: contracts-draft/src/model.ts > TextKey and TextAddress; contracts-draft/schemas/model.schema.json > $defs/textAddress/properties/partId and $defs/texts/propertyNames
- Source: "Address fields by nodeId, partId and field" and "UTF-8 plain text is portable" (arch p11). The draft TextKey comment specifies `partId/field` and says "Neither segment may contain `/`."
- Problem: The schema enforces the slash restriction for field but uses unrestricted `$defs/id` for partId. Thus `{nodeId:"n",partId:"p/q",field:"label"}` validates, while its specified portable key `p/q/label` fails the texts schema. Both results were checked with Ajv. A server accepting such an address must either reject the resulting scene, lose the field on export, or invent an escaping scheme. The disagreement also affects field-addressed engine checkpoints; this is independent of the previously acknowledged Yjs naming/anchor-serialization decisions.
- Fix: Define a shared text-address segment schema and apply it to both partId and field, and state that editable part IDs use that restricted representation. If arbitrary stable part IDs must be retained, define an unambiguous escaped key encoding instead and use it consistently in declarations, schemas, import/export and checkpoint lookup. Add a round-trip test asserting that every accepted address produces an accepted, uniquely decodable TextKey.

### CY-04 The reset URL schema accepts cross-origin snapshot locations

- Severity: major
- Where: contracts-draft/schemas/server-frame.schema.json > reset.properties.stateUrl; contracts-draft/src/wire.ts > ResetFrame
- Source: "reset points to an authorized same-origin snapshot" (arch p18).
- Problem: The schema describes a same-origin URL but checks only `pattern: "^/"`. A protocol-relative URL such as `//outside.example/checkpoint` passes. Direct validation accepted it, and resolving it against `https://board.example/` produced origin `https://outside.example`. A client treating schema success as satisfaction of the contract would fetch a checkpoint from the wrong origin. No runtime fetch implementation was assessed, so this establishes a validation/contract gap rather than an observed credential disclosure. The developer must guess what additional URL validation is mandatory.
- Fix: Specify an origin-relative path form that excludes authority references and backslash variants, and require a runtime origin comparison using the actual URL parser before fetching. Require any followed redirect to satisfy the same origin rule as well. Document that schema validation alone cannot establish origin or authorization. Add negative fixtures for `//host/path` and parser-equivalent backslash forms, plus a valid board-state URL.

### CY-05 Server-expanded rebalances can become impossible to deliver within the frame limit

- Severity: major
- Where: docs/specs/revisions.md > R-11; contracts-draft/src/model.ts > LIMITS.frameBytes; contracts-draft/src/wire.ts > CommitFrame; contracts-draft/schemas/server-frame.schema.json > commit.ops
- Source: "Reference defaults limit decoded frames to 512 KiB" and "Use HTTP snapshots for larger documents" (arch p18). R-11 now says: "A rebalance is expanded by the server, so it is not bound by the 100-operation limit on client transactions."
- Problem: The amendment resolves the earlier client operation-count problem, but does not resolve the separate delivery limit. A small submitted move can expand into thousands of normalized `node.place` operations. An in-memory commit containing 10,000 such operations, with distinct short keys, validated against the server schema and serialized to 717,661 UTF-8 bytes, exceeding 524,288 bytes. The draft gives no atomic delivery path for this result. Sending it violates the frame limit; repeatedly disconnecting and replaying the same oversized commit cannot recover; splitting it into separately applied commits changes the promised atomic rebalance. This is a new consequence of the R-11 amendment, not a repetition of the round-one equal-key finding.
- Fix: Define how an oversized normalized result is delivered before admitting the transaction. For example, durably publish a checkpoint covering the atomic commit and use reset/ready plus the original receipt to advance clients past it, including clients reconnecting from an older watermark. Alternatively, specify a bounded replayable rebalance operation or explicit atomic chunk protocol. Keep the same outcome for live delivery, outbox retry and reconnect. Add a test where a small client transaction produces a result larger than frameBytes.

### CY-06 The handshake schema permits a contradictory no-baseline watermark

- Severity: minor
- Where: contracts-draft/schemas/client-frame.schema.json > hello; contracts-draft/src/wire.ts > HelloFrame; docs/specs/revisions.md > R-13
- Source: "On first open, epoch=0 and since=0 request a baseline" (arch p18). R-13 reserves epoch 0 for "no baseline" and says real room epochs start at 1.
- Problem: The schema validates epoch and since independently, so `{t:"hello",ticket:"t",protocol:1,epoch:0,since:41}` passes. This combines a nonexistent epoch with a claimed contiguous watermark. The behavior is not specified: one service may ignore since, another may reject the request, and another may try incremental recovery. The source baseline fixture passes correctly, but the contradictory pair is missing from the negative tests.
- Fix: Require `since: 0` whenever `epoch: 0` using a conditional schema or explicit union; retain nonnegative since for real epochs. State that a contradictory pair is invalid rather than silently normalized. Add the negative fixture and document the invariant alongside HelloFrame.

### CY-07 The TR-46 initial text does not support the source's stated insertion result

- Severity: minor
- Where: contracts-draft/examples/scene.json > nodes[id=TR-46].texts.acceptance; contracts-draft/verify.test.ts > TR-46 fixtures
- Source: T3 describes Yuki's confirmed insertion as "步行時間" and the resulting text as "卡片顯示步行時間"; "examples/scene.json contains the initial state" (arch p16).
- Problem: The draft initial acceptance field is empty. Replaying the stated insertion against that initial text yields `步行時間`, not the specified final sentence. The six-frame fixture intentionally validates only the move, so its successful validation does not catch this mismatch. To extend the fixture into the source's text scenario, a developer would have to invent an extra edit or silently change the stated insertion. This is an inconsistency in the initial test data, not a claim that text-engine convergence has been tested.
- Fix: Seed TR-46's acceptance text with `卡片顯示` and make the subsequent engine fixture insert `步行時間` at its end, or explicitly supply a preceding edit that establishes the prefix. Assert both the initial text and the expected final text when building the T3 fixture. Keep the move-only scope of the six existing frames explicit.

## Checked and found correct

- Read BRIEF-2.md and DISPOSITION.md. Did not re-report the already recorded general gaps in normalization, retry-code defaults, close codes, HTTP bodies or Yjs anchor naming.
- Compiled all seven schemas using the workspace's Ajv 2020 implementation. Validated examples/scene.json and all six move-card.ndjson frames in their respective directions. The fixture correctly uses board-city, epoch 3, baseline 41, txn-ian-17, commit/ACK 42 and placement in review with order h. It is an incremental handshake from an existing baseline, not a first-open reset fixture.
- R-18 specifies an in-lock receipt recheck, paired epoch/sequence watermarks, handshake generations, isolation of old pending work, readiness gating and checkpoint receipt reconciliation. These address the earlier CX-01 through CX-03 prose findings.
- R-19 keeps pose and parentId/order groups indivisible and subjects eligible undo to authorization and final-state rules. Its WIP example is consistent with arch p15's conditional undo and the ordinary validation pipeline.
- R-13 is reflected by epoch minima of 1 for transactions, server baselines and checkpoints, sequence zero for checkpoints, and commit sequences starting at 1. The exceptional hello pair needs CY-06.
- SQL has the source's composite commit key, per-board transaction uniqueness, independent permanent receipts, independent epoch-scoped tombstones, room/epoch/plugin/key private state, immutable-checkpoint references for versions, outbox and audit tables, and scoped HTTP idempotency keys. These shapes can represent the stated durability requirements; transaction execution was not tested. Board/first-owner atomicity and the at-least-one-owner invariant are documented as application obligations rather than enforced by these declarations alone.
- R-22 preserves wire compatibility, authorization, revalidation, idempotency, durable confirmation and restart/reconnect. Excluding production scaling, migrations, retention jobs, backup drills and observability is appropriate for this review's demo scope. Explicit database recreation must remain distinguishable from the restart that is required to preserve confirmed data.
- Targeted probes were executed entirely in memory. Only this review report was written.

## Not checked

- No running service, PostgreSQL execution, crash/restart drill, outbox delivery, live Yjs/OT integration or physical-device IME behavior was tested. In particular, schema validation does not establish engine-state correctness or canonical-digest correctness.
- The full repository test/build suite was not run. The schema compilation, supplied-fixture checks and counterexamples described above were run directly; they do not prove TypeScript/schema equivalence for every possible value.
- Domain-specific correctness on arch p20–p21, product/UI coverage, HTTP body design and production operational hardening were outside the assigned scope. The domains and manifest schemas were read and compiled, but their full domain behavior was not adjudicated.
