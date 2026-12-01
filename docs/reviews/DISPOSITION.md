# Disposition of the second-pass review

2026-11-28. Three agents reviewed the working spec. This file records what was done with each
finding. Reports: [codex.md](codex.md), [antigravity.md](antigravity.md), [opencode.md](opencode.md).

- File names in the tables are those at the time. The declarations in `contracts-draft/src/` have
  since moved into the packages: see the file table in `docs/specs/contracts.md`.
- Codex ran in a read-only sandbox and could not write its file. Its report was captured from its
  terminal, so `codex.md` has terminal line wrapping.
- A quoted source passage was checked against `docs/source/text/` before a finding was acted on.
  Findings marked "quote checked" had their quotation found verbatim. The others were accepted on
  the reviewer's reasoning and a reading of the cited page.

| Status | Meaning |
| --- | --- |
| fixed | The working spec or code was changed as proposed |
| fixed as revision | Goes beyond the source, so it is recorded as a proposed revision |
| partly | Some of it done. The rest is listed under "Still open". |
| open | Not done |

## Codex: sync and data correctness

| ID | Finding | Status | Where |
| --- | --- | --- | --- |
| CX-01 | Receipt must be rechecked inside the room lock | fixed as revision | R-18 item 1 |
| CX-02 | Epoch change needs a barrier for pending work and late frames | fixed as revision | R-18 items 2 to 4. Source clause restored in `sync-and-server.md`. |
| CX-03 | Checkpoint may already contain a pending transaction | fixed as revision | R-18 item 5 |
| CX-04 | Tombstones and receipts must survive compaction | fixed | R-12 reworded. Retention clause restored in `sync-and-server.md` (quote checked). |
| CX-05 | Order keys: equal keys, large rebalance, tie-break | fixed as revision | R-11 amended. `node.place` gained an optional `between`. The authority may replace the key in the commit. Still provisional. |
| CX-06 | Text undo omitted replayable inverses and the server check | fixed | Clause restored (quote checked). Rule-validated undo added as R-19. |
| CX-07 | Private rule state on restore and backup | fixed | Clause restored in `sync-and-server.md` (quote checked) |
| CX-08 | HTTP idempotency receipts stored with the resource | fixed | Clause restored in `sync-and-server.md` |
| CX-09 | Plugin rules could import plugin UI by package name | fixed | `tools/eslint/boundaries.js`, with five new tests |

## Antigravity: product and design fidelity

| ID | Finding | Status | Where |
| --- | --- | --- | --- |
| AG-01 | U-02 desktop and phone flows missing | fixed | `domains.md`, `screens.md` |
| AG-02 | Commenters edit or delete own comments. Phone thread flow. | fixed | `product.md` (quote checked), `screens.md` |
| AG-03 | Phone bottom bar, Select/Pan toggle, "Select multiple", phone header state | fixed | `design-system.md` |
| AG-04 | Q-03 readable content views | fixed | `product.md` (quote checked), `design-system.md` |
| AG-05 | Commenter header chip. Unselected locked object. | fixed | `design-system.md`, `screens.md` |
| AG-06 | "Include discussions" export option | fixed | `screens.md` |
| AG-07 | Missing local file. Lease takeover. | fixed | `product.md` (quote checked), `screens.md` |
| AG-08 | Tablet targets, overlay size, sheet scrolling | fixed | `tokens.json`, `design-system.md` |
| AG-09 | Untested contrast pairs | fixed | `tokens.json`, five pairs added and passing |
| AG-10 | Smaller omitted clauses. Activity row placement. | fixed | `product.md` (quotes checked), `screens.md` |

## OpenCode: implementability

| ID | Finding | Status | Where |
| --- | --- | --- | --- |
| OC-01 | Contract package missing | partly | `contracts-draft/` (R-17). The original is still missing. |
| OC-02 | Session and SDK shapes | fixed as revision | `contracts-draft/src/sdk.ts` |
| OC-03 | Operation schemas and command mapping | partly | `wire.ts`, `model.schema.json`, command table in `contracts.md`. Server normalization rules are open. |
| OC-04 | Frame schemas and error registry | partly | Frame schemas and problem codes with HTTP status. Default retryability per code, close codes and worked examples of ack-before-commit are open. |
| OC-05 | Persistence schemas | partly | `storage.sql`, `local-store.ts` (R-20). Migrations and the replay algorithm in detail are open. |
| OC-06 | Plugin signatures | partly | `sdk.ts`, `react.ts`, manifest schema. `PaintPort` is open. R-06, R-08 and R-10 still await an owner. |
| OC-07 | Capability behaviour | fixed as revision | Matrix in `contracts.md` (R-21) |
| OC-08 | Acceptance fixtures and assertions | partly | `acceptance.md` gives level, fixture, steps and assertion per ID. Only the TR-46 fixtures exist. |
| OC-09 | Text, IME and Yjs semantics | partly | `TextBinding`, `TextEditOp`, checkpoint `engineState`. Anchor serialization and Yjs naming stay provisional (R-12). |
| OC-10 | Hard rules not pinned to tests | partly | `docs/specs/conformance.md`. Server parts of rules 1, 8, 9 and 10 are uncovered until `apps/server` exists; client gaps are listed there. |

## Round two

Brief: `BRIEF-2.md`. Reports: `codex-2.md`, `antigravity-2.md`, `opencode-2.md`. The reviewers read
the draft contracts, the contracts guide, the test plan and R-17 to R-22. A hash snapshot of
every file except the three reports, taken before dispatch, was unchanged when they finished.

### Codex: sync and data correctness of the draft

| ID | Finding | Status | Where |
| --- | --- | --- | --- |
| CY-01 | Server presence frame was `presence`; the source says `presence.set` | fixed | `wire.ts`, `server-frame.schema.json` (quote checked) |
| CY-02 | Edge labels could be stored and not created or edited | fixed | `TextAddress` gained an edge form, `edge.put` gained initial `texts`. Both draft. |
| CY-03 | A part id with a slash gave an undecodable text key | fixed | `textSegment` in `model.schema.json`, with a test |
| CY-04 | `reset.stateUrl` accepted `//host/path` | fixed | Stricter pattern, three negative fixtures, origin check stated on `ResetFrame` (quote checked) |
| CY-05 | A server rebalance could exceed the 512 KiB frame limit | fixed as revision | R-11 amended: one parent only, checkpoint and `reset` when too large. Mid-session `reset` is new draft behaviour. Still provisional. |
| CY-06 | `hello` allowed epoch 0 with a watermark | fixed | Conditional in `client-frame.schema.json`, with a negative fixture |
| CY-07 | TR-46 started empty, so the T3 insertion could not give the stated text | fixed | `scene.json` seeds the prefix (quote checked). The prefix is inferred from the stated result. |

### Antigravity: product fidelity of the test plan

| ID | Finding | Status | Where |
| --- | --- | --- | --- |
| AH-01 | B-01 to B-05 missing from the test plan and from R-22 | fixed | `acceptance.md` Reference backend section, R-22 (quote checked) |
| AH-02 | A-05 asserts UI state at service level only | fixed | `acceptance.md` |
| AH-03 | `insertStep` required a lane | fixed | `domains.ts`, `domains.schema.json` (quote checked) |
| AH-04 | Unmounting required a slot | fixed | `rack.mount` is now a union |
| AH-05 | Two-tab lease case listed under service tests | fixed as reading | Moved to T-02. Reading of "stale-lease double writers" (arch p25) as the client lease is ours. |
| AH-06 | D-02 omitted SVG, D-04 omitted "no simulated collaborators" | fixed | `acceptance.md` (quotes checked) |
| AH-07 | Imported threads and activity list without their capability | fixed | Capability matrix |
| AH-08 | Template insertion command and edge `description` missing | fixed | `contracts.md`, `domains.ts` (quotes checked) |

### OpenCode: implementability of the SDK surface

| ID | Finding | Status | Where |
| --- | --- | --- | --- |
| OD2-01 | Command identity, discovery and history API | partly | `CommandDefinition` already has `id` and `describe`. Undo and redo as commands is now stated on `Editor.execute`. No command listing API added: the source does not ask for one. |
| OD2-02 | Receipt should echo the transaction and define `settled` | declined | `settled` is already defined on `Receipt`. The echo fields are not in the source. Behavioural tests belong with the implementation (T-03, T-06). |
| OD2-03 | Editor creation and session ownership | fixed | `CreateEditor` in `sdk.ts`, ownership stated on `BoardProviderProps.session` |
| OD2-04 | Which text operation a binding emits | fixed | Stated on `TextBinding.replace`. Matrix says the merge is plain text. |
| OD2-05 | HTTP request and response bodies | partly | Product p24 gives the board and session contents, which the first pass missed. Bodies drafted for board, session, state, import, asset reservation and restore in `http.schema.json`. Invites, members, threads, versions lists and activity stay open. |
| OD2-06 | Local store recovery fields | partly | `baseSeq` added to the outbox record. `nodes` and `edges` are the projection, so no snapshot store is needed. Undo metadata, reopen order and crash outcomes drafted later in `contracts.md` under "Local store"; unreviewed. |
| OD2-07 | Export policy not reachable from the SDK | fixed | `Session.exportPolicy`, draft, follows R-09 |
| OD2-08 | Packages cannot import the draft | fixed | The owner chose to move the declarations into the packages. Placement in R-23. |
| OD2-09 | No behavioural SDK tests | declined for now | Nothing is implemented. The cases are listed in `acceptance.md` T-02, T-03 and T-06. |

All three reviewers judged R-22 about right. Their corrections are in it: B-01 and B-05 stand,
the HTTP contract is not relaxed, and recreating the database is an explicit reset.

Checked outside the review: `storage.sql` parses with the PostgreSQL parser (19 statements) and
`openapi.json` validates as OpenAPI 3.1. Neither was executed against a server.

## Closed after both rounds

- Plugin panels for Org departments and people (TASK-59, `1013c79`) and Workshop themes,
  candidates and Flow lanes (TASK-62, `603a2e9`) (TASK57-C03, P-04).
- History descriptions on the wire (TASK60-01): TASK-61, `302bb6f`.
- The owner ruled on 2026-12-01 that `native` gates original-resolution asset downloads.
  Both asset variants enforce it while they serve the stored original (R-09, TASK-93).

## Undo items ruled after both rounds

- Shared-board undo history across reloads and tabs (TASK65-03): ruled, R-25.
- Undo of private rule writes for `blanco.workshop.vote` only (TASK56-CP-04, R-19): ruled, R-25.
  The Workshop ledger stays on the server.

## Still open after both rounds

The owner put the frontend first on 2026-11-28 (R-22). "Frontend" is every workspace except
`apps/server` and `apps/worker`.

Needed before or during frontend work:

- `PaintPort`.
- Local store: how many journal records are kept for undo, and what a tab does when an older tab
  holds the database open during a layout change. The reopen order, crash outcomes and undo
  metadata of OD2-06 are now drafted in `contracts.md` under "Local store".
- Fixtures other than TR-46: native file with an image, ER table board, eight example boards, the
  10,000-object board.
- How design tokens reach code (OD-12), and an owner ruling on the design values (R-14).
- Phone mockups of the eight plugins.
- Bundler, service worker tooling, spatial index and ZIP libraries, end-to-end and device testing
  (OD-06, OD-09, OD-10, OD-11).
- Closing the client gaps in `docs/specs/conformance.md` (OC-10).
- A dedicated authority-only deletion restore operation on the wire: deferred under R-25.
  Deletion undo continues to use the verified same-epoch reset (TASK-56).
- Theme grouping (product p15, “A facilitator groups ideas into themes”) and moving a step across
  lanes (U-05) already work through the sticky's `themeId` and `blanco.flow.setLane`. The
  coordinator ruled on 2026-12-01 that lane-wide role edits, candidate reassignment and department
  nesting are absent from the source and outside the planned scope.

Parked with the backend:

- A distinct downscaled preview for viewing images on the board. The preview shares the
  original-resolution `native` gate until that rendition exists (R-09, TASK76-C02).
- HTTP bodies for invites, members, threads, version lists and activity (OD2-05).
- Server normalization rules for operations and WebSocket close codes. Default retryability per
  problem code is needed by `packages/shared-client` and moves up when that package starts.
- Server framework and database client (OD-07).

Not tied to either:

- The original engineering package (F-01).
- Owner rulings on every `proposed` revision.
