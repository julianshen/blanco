# Blanco working specs

Condensed, searchable requirements extracted from the PDFs in `docs/source/`. Every item keeps the
ID the PDFs use and cites its page, so a requirement can be traced back and re-read in full.

**Precedence:**

1. An `accepted` entry in [revisions.md](revisions.md) overrides the source passage it names.
2. Otherwise the PDFs govern. Where the product and architecture specs differ, the architecture
   spec fixes the v1 contract (arch p3).
3. `proposed` and `provisional` entries in revisions.md are working defaults. They override
   nothing and may change.

The digests in this directory restate the source. They carry pointers to revisions, not the
revised text. Findings behind each revision are in `docs/review.md`.

For UI work, read the [Whiteboard UI Design Guide](../design/guide/whiteboard-ui-guide.txt)
([illustrated PDF](../design/guide/whiteboard-ui-guide.pdf)), the
[R-28 ruling](revisions.md#r-28-whiteboard-guide-adoption) and the
[guide backlog](guide-backlog.md). The design system and screen states record the adopted
defaults. The backlog maps remaining work to existing requirements and records conflicts.

## Find a requirement by ID

| Prefix             | Meaning                                                     | File                                                 |
| ------------------ | ----------------------------------------------------------- | ---------------------------------------------------- |
| `E-01`..`E-06`     | Canvas editing features                                     | [product.md](product.md#editing)                     |
| `C-01`..`C-08`     | Collaboration and conflict outcomes                         | [product.md](product.md#collaboration)               |
| `P-01`..`P-05`     | Plugin contract                                             | [product.md](product.md#plugin-contract)             |
| `D-01`..`D-05`     | Single-user demo checkpoints                                | [product.md](product.md#single-user-demo)            |
| `B-01`..`B-05`     | Reference backend experience                                | [product.md](product.md#reference-backend)           |
| `Q-01`..`Q-06`     | Accessibility and interface quality                         | [product.md](product.md#quality)                     |
| `A-01`..`A-10`     | Product acceptance matrix                                   | [product.md](product.md#acceptance-matrix)           |
| `U-01`..`U-08`     | Domain plugins                                              | [domains.md](domains.md)                             |
| `ADR-01`..`ADR-05` | Architecture decisions                                      | [architecture.md](architecture.md#decisions)         |
| `T-01`..`T-07`     | Engineering test groups                                     | [sync-and-server.md](sync-and-server.md#test-groups) |
| `R-01`..`R-28`     | Working-draft revisions to the source                       | [revisions.md](revisions.md)                         |
| draft contracts    | Types, schemas, fixtures, command and capability tables     | [contracts.md](contracts.md)                         |
| test plan          | Level, fixture, steps and assertion for every acceptance ID | [acceptance.md](acceptance.md)                       |

## Find a requirement by package

| Package                                 | Read first                                                   |
| --------------------------------------- | ------------------------------------------------------------ |
| `packages/model`, `packages/geometry`   | architecture.md: Document model, Native file                 |
| `packages/rules`, `plugins/*/src/rules` | architecture.md: Plugins. domains.md                         |
| `packages/session`                      | architecture.md: SDK contract, Adapters                      |
| `packages/editor`                       | architecture.md: Input, Commands. product.md: Editing        |
| `packages/konva`, `packages/export`     | architecture.md: Rendering, Native file (export)             |
| `packages/react`                        | architecture.md: SDK contract. product.md: Quality           |
| `packages/local`, `apps/demo`           | architecture.md: Local storage. product.md: Single-user demo |
| `packages/shared-client`                | sync-and-server.md: Session states, Submission, Conflicts    |
| `apps/server`, `apps/worker`            | sync-and-server.md: all of it                                |

## Vocabulary

| Term               | Meaning                                                                                                                               | Source        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Scene              | The portable document: nodes, edges, assets                                                                                           | arch p5       |
| Node               | One object on the board. Has `id`, `type`, `v`, `parentId`, `order`, `pose`, `props`, `texts`, `assetIds`                             | arch p5       |
| Part               | An addressable piece inside a node (a table field, a card, a sequence message) with a stable `partId`                                 | arch p5       |
| Port               | A connection point on a node or part, identified by a stable ID, never an array index                                                 | arch p5       |
| Edge               | A relationship. Endpoints are world points or `bound(target, portId, fallback)`                                                       | arch p5       |
| Session            | One open document through an adapter. Several editors can share one                                                                   | arch p4, p8   |
| Editor / ViewState | One mounted view: its camera, selection, focus and tool                                                                               | arch p4       |
| Adapter            | Implements `Adapter.open` and returns a Session. Local or shared                                                                      | arch p8, p11  |
| Transaction (txn)  | One user intent, at most 100 ops, atomic, identified by a client `txnId`                                                              | arch p18      |
| Receipt            | Result of `Session.submit`: local status now, `settled` later                                                                         | arch p8       |
| Commit             | An accepted transaction with an authoritative `seq`                                                                                   | arch p14, p18 |
| Epoch              | A room's causal baseline. Restore and engine or rules upgrades start a new one                                                        | arch p11, p19 |
| Head / seq         | Head is the room's latest `seq`. A client's `seq` is its last contiguous one                                                          | arch p8, p14  |
| Checkpoint         | Portable scene plus private engine state, frozen at an epoch and seq                                                                  | arch p5, p19  |
| Pending overlay    | Unconfirmed local transactions drawn over confirmed state                                                                             | arch p3, p8   |
| Presence           | Cursors, selection, active field. Disposable, never authoritative                                                                     | arch p8, p18  |
| Capability         | A feature an adapter declares: `presence`, `history`, `comments`, `assets`, `offlineQueue`, `sharedVoting`, `export`, `richTextMerge` | arch p11      |
| Problem            | Error shape: `code`, `requestId`, `retryable`, display message                                                                        | arch p17      |
| TR-46              | The reference case: Ian moves a card on desktop while Yuki types Chinese on a phone                                                   | arch p16      |

## Roles

Owner, Editor, Commenter, Viewer. Full table in [product.md](product.md#roles).
