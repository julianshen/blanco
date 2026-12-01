# Spec review

Reviewed 2026-11-28 against the four documents in `docs/source/`.

- **Product** = `Blanco_Product_and_UX_Specification_EN.pdf` (v1.0, 28 pages)
- **Arch** = `Blanco_Software_Architecture_and_Interfaces_EN.pdf` (v1.0, 26 pages)
- The two Traditional Chinese editions carry the same 53 product IDs and 25 architecture IDs as
  the English editions (checked by script). A script comparison of numeric values found no value
  present in one language and absent in the other once line wraps and unit spelling were accounted
  for; 300 MiB, 100 ms and 30 s were spot-checked by hand. The Chinese prose was not compared
  sentence by sentence.
- `Blanco_Software_Architecture_v1.docx` was not read. Its archive holds only the document body
  and styles, with no embedded files, and it is assumed to be the source of the Chinese PDF.
- Text was extracted with `tools/spec/extract_pages.py` into `docs/source/text/`. Diagrams and
  mockups do not survive text extraction. The three architecture figures (arch p2, p13, p14) and
  five of the ten product mockups (product p7, p8, p15, p16, p20) were viewed as images. Product
  p14, p17, p18, p19 and p21 were rendered to `docs/design/` but not inspected.

Page references look like `product p9` or `arch p15`.

## Verdict

The two documents are consistent with each other on almost every testable point: roles, limits,
performance targets, conflict outcomes and the TR-46 walkthrough all agree. The design is
buildable. One input is missing (F-01) and it blocks contract-first work. Four points need an
owner's ruling before the code that depends on them is written (F-02 to F-05). The rest are
decisions the spec leaves to the implementer.

## Status of every finding and decision

Updated 2026-11-28 after the working-draft revision. Revision IDs refer to
`docs/specs/revisions.md`.

| Item  | Status                | Where                                                                                                                        |
| ----- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| F-01  | open, mitigated       | Original package still missing. Stand-in drafted in `contracts-draft/` (R-17).                                               |
| F-02  | accepted              | R-02                                                                                                                         |
| F-03  | proposed              | R-06                                                                                                                         |
| F-04  | proposed              | R-05                                                                                                                         |
| F-05  | accepted              | R-01                                                                                                                         |
| F-06  | proposed              | R-09                                                                                                                         |
| F-07  | mixed                 | a, f, g, h unchanged. b: R-13. c: R-12. d: R-04. e: R-03.                                                                    |
| F-08  | provisional           | R-10                                                                                                                         |
| F-09  | proposed              | R-14, R-15, R-16                                                                                                             |
| OD-01 | decided in scaffold   | npm workspaces                                                                                                               |
| OD-02 | decided in scaffold   | Vitest                                                                                                                       |
| OD-03 | proposed              | R-08. Not yet confirmed by an owner.                                                                                         |
| OD-04 | provisional           | R-11                                                                                                                         |
| OD-05 | provisional           | R-12                                                                                                                         |
| OD-06 | decided               | Vite for `apps/demo` (coordinator, 2026-11-29, TASK-16).                                                                     |
| OD-07 | decided               | Owner, 2026-11-30: `node:http` with `ws`, and embedded PGlite behind a storage port. No migration tool (R-22).               |
| OD-08 | decided for the draft | Ajv 8, used by `contracts-draft/verify.test.ts`. Revisit when packages need runtime validation.                              |
| OD-09 | decided               | `vite-plugin-pwa` with Workbox `generateSW` (coordinator, TASK-31, `0c7a2ca`). See `apps/demo/vite.config.mjs` (`b7f9256`).  |
| OD-10 | decided               | `rbush` for the spatial index (TASK-12, `e32eeef`) and `fflate` for native ZIP files (TASK-21, `35086c4`).                   |
| OD-11 | decided in part       | `fake-indexeddb` for unit tests (owner), Playwright for browser tests (coordinator, TASK-16). Physical devices still needed. |
| OD-12 | decided               | `@blanco/theme`, generated from `docs/design/tokens.json` with a sync test (TASK-09).                                        |
| OD-13 | decided               | Moved into the packages on the owner's instruction, 2026-11-28. Placement in R-23.                                           |

The text of each finding below is as first written. Its "Resolution" line is the reviewer's
suggestion; the table above says what was done with it.

## Second-pass review by other agents

On 2026-11-28 three agents reviewed the working spec independently: Codex (sync and data
correctness), Antigravity (product and design fidelity) and OpenCode (implementability). Their
reports and what was done with each finding are in `docs/reviews/`. Start with
`docs/reviews/DISPOSITION.md`.

## Findings

### F-01 The engineering package is not in this folder (blocking)

Arch p8, p16, p17, p18, p19, p25 and p26 all point at a companion package: `contracts/sdk.d.ts`,
`react.d.ts`, `model.d.ts`, `http.d.ts`, `openapi.json`, `storage.sql`, `model.schema.json` plus
five entry schemas, `domains.schema.json`, `examples/scene.json`, `examples/move-card.ndjson`, a
`.blanco` fixture, a Kanban manifest and `verify.py`. None of them is here. The PDFs have no
attachments and the `.docx` has no embedded objects.

The prose describes these files but does not reproduce them. Field names, operation IDs, the SQL
DDL and the six TR-46 frames cannot be reconstructed exactly.

**Resolution:** obtain the package and drop it into `contracts/` (see `contracts/README.md`). If
it does not exist, the first milestone is to write it from the prose and treat the result as a new
v1 contract that needs review, not as a copy of an original.

### F-02 The product spec describes Yjs as the collaboration engine; the architecture narrows it to text

- Product p3: "The reference implementation uses Yjs."
- Product p9: personal undo "must meet this contract [2][3]", citing Yjs undo by transaction origin.
- Product p23 (B-03): "Use the Yjs reference adapter."
- Arch p3 (ADR-03): ordered semantic transactions for structure, Yjs for concurrent text only.
- Arch p15: personal undo is recorded by the server at commit (actor, prior values, last writer).
  Yjs origins apply to text undo only.

Someone who reads only the product spec will build the whole document as a `Y.Doc`. That design
cannot enforce WIP limits, vote budgets or rack slots on the server, which is the reason ADR-03
exists.

**Resolution:** the architecture governs (arch p3, "Specification baseline"). Structure, placement
and fields go through ordered transactions with a single room committer. Yjs handles one named
text field at a time. Recorded as a hard rule in `CLAUDE.md`.

### F-03 Where plugin domain rules live is not stated

Arch p4 restricts `plugins` to "public registry, commands and panel API only" and says the server
"never execute[s] plugin code supplied by clients". Arch p3 (ADR-05) and p10 require a trusted,
pinned `DomainRules` version of each plugin on the server. Arch p20 says "share pure rules across
clients". The package table has one `rules` module and does not say whether it holds the framework
or the eight rule sets.

**Proposed resolution (implemented in the lint policy):** `@blanco/rules` is the framework. Each
plugin keeps its rule set in `src/rules/` and exposes it as a `./rules` subpath export. That
subtree is pure: it may import only `model`, `geometry` and `rules`, and may not reach into the
plugin's UI. The server and worker may import `@blanco/plugin-*/rules` and nothing else from a
plugin. Rule code reaches the server through the build, never from a client.

### F-04 The package that owns the `Session` interface is not named

Arch p4 lets `editor` depend on "the Session interface" and has `local` and `shared-client`
implement it without depending on React. The interface therefore cannot live in `editor` (the
adapters would import the editor) or in an adapter. Arch p26 puts it in `sdk.d.ts`, separate from
`model.d.ts`.

**Proposed resolution (implemented):** a types-only `@blanco/session` package that holds
`Adapter`, `Session`, `Receipt`, `Problem` and the capability names. It depends on `model` only.
This is one package more than the arch p4 table lists.

### F-05 Solo demo range is cited two ways

Product p2 lists the single-user acceptance path as D-01 to D-04. Product p22, product p27 (A-01)
and arch p12 all use D-01 to D-05. The Chinese edition has the same mismatch.

**Resolution:** D-01 to D-05. D-05 (two boards on one page) needs no backend.

### F-06 Export policy has no defined shape

Product p10 marks download, copy and export as "by policy" for every role. Arch p17 and p22 check
"export policy" during authorization and withhold downloads when export is denied. Neither says
what a policy contains, who sets it, or whether it applies per room or per tenant.

**Resolution needed from product.** Until then, treat it as a per-room capability flag supplied by
the host at session open, default allow.

### F-07 Smaller points to keep in mind

| #   | Point                                                                                                                                                                               | Source                     | Handling                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------- |
| a   | `richTextMerge` means concurrent merge of plain UTF-8 text in one field. There is no rich text in v1.                                                                               | arch p11, p15              | Do not build formatting marks.                              |
| b   | `hello` with `epoch=0, since=0` means "no baseline". Restore creates a checkpoint at `seq=0` in a new epoch. Real epochs therefore start at 1 and `seq=0` is the checkpoint itself. | arch p18, p19              | Encode as an invariant in the model.                        |
| c   | "An isolated shared document/named text per named field" can mean one `Y.Doc` per field or one named `Y.Text` per field inside a per-room doc.                                      | arch p15                   | See OD-05.                                                  |
| d   | Reference wire v1 names `yjs-v1` and `ot-v1`. A full OT service is optional, but an OT test double is required by T-06.                                                             | arch p11, p25; product p24 | Build the test double, not the service.                     |
| e   | Product p24 writes paths as `/boards/...`. Arch p17 puts them under `/api/v1`.                                                                                                      | product p24, arch p17      | Use `/api/v1`.                                              |
| f   | Presence expiry is "about 30 s".                                                                                                                                                    | arch p18                   | Make it a named constant, not a contract.                   |
| g   | Performance figures are "design targets awaiting implementation measurements".                                                                                                      | arch p24, product p26      | Do not gate CI on them until a baseline dataset exists.     |
| h   | Votes need a connection, but the solo demo offers a "local practice round".                                                                                                         | product p15, arch p20      | The local adapter implements voting without `sharedVoting`. |

### F-08 Domain command namespacing is inconsistent

Arch p10 requires plugin types and commands to be namespaced, and arch p9 uses `core.*` for
built-ins. Arch p20 names the Kanban command `blanco.kanban.move`. The other seven are written
without the `blanco.` prefix: `org.reparent`, `workshop.vote`, `architecture.connect`,
`flow.insertStep`, `sequence.reorder`, `rack.mount`, `fab.placeEquipment` (arch p20, p21).

**Resolution needed.** `domains.schema.json` would settle it (F-01). Until then use
`blanco.<plugin>.<verb>` for reference plugins and keep the IDs in one constant per plugin so a
rename is one edit.

### F-09 The design is specified by example, not by system

What the five inspected mockups show, and where they stop:

- **Shell, consistent across p7, p15, p16, p20:** a header with logo, board title, a "Synced" dot,
  member avatars and a purple Share button. A vertical tool rail on the left with seven icons. A
  dotted canvas. A right inspector with small uppercase field labels.
- **Phone, p8:** header, canvas strip, bottom sheet with status chip, field, attribution line
  ("Ian just moved this card") and Done above the keyboard. This matches the text on p8.
- **Tool rail versus E-03:** the rail has seven icons. E-03 lists nine object types. Ellipse,
  diamond, image and section have no visible entry point, so shape grouping is undrawn.
- **Fixture arithmetic is illustrative.** The p15 board shows 16 votes with a budget of three per
  member and two members present. The p20 elevation draws 12U of a 42U rack. Product p28 says the
  written requirements govern, so tests must take numbers from the text.
- **The p8 keyboard is Latin** although the scenario is Chinese IME input.
- **Not drawn anywhere:** start screen, share dialog, versions, comment threads, search, export
  dialog, empty, error, read-only, offline and missing-plugin states, tablet layout, dark theme.
- **No tokens.** Q-01 gives "neutral dotted workspace and purple primary actions" and nothing more:
  no colour values, type scale, spacing or icon set.

**Resolution:** treat the mockups as the reference for layout and tone. Before building
`packages/react`, define design tokens and draw the undrawn states, or accept that an agent will
invent them.

## Where the lint policy goes beyond arch p4

`tools/eslint/policy.js` encodes the arch p4 table. Four entries are interpretations and should be
confirmed:

| Policy entry                                                  | Why it was added                                 | Spec basis                                                         |
| ------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------ |
| `@blanco/session` exists                                      | F-04                                             | arch p4, p26                                                       |
| Plugin `./rules` subtree, importable by server and worker     | F-03                                             | arch p3, p10, p20                                                  |
| `local` and `shared-client` may import `rules` and `geometry` | "Local writes also validate before confirmation" | arch p20. Arch p4 lists only "model, storage and transport ports". |
| `react` may import `konva`                                    | `Board.Canvas` has to mount the Konva stage      | arch p4 groups the three without ordering them                     |

## Open decisions the spec leaves to the implementer

These are not spec facts. Each has a default so work can start. Changing one later is cheap unless
noted.

| ID    | Decision                                    | Default taken in this scaffold                                                                                                                                                                                                                                  | Cost of changing later                  |
| ----- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| OD-01 | Package manager                             | npm workspaces (pnpm is not installed on this machine)                                                                                                                                                                                                          | Low                                     |
| OD-02 | Test runner                                 | Vitest                                                                                                                                                                                                                                                          | Low                                     |
| OD-03 | Which packages plugin authors may import    | `model`, `geometry`, `rules`, `editor`, `react` (`tools/eslint/policy.js`)                                                                                                                                                                                      | **High once third-party plugins exist** |
| OD-04 | Order-key algorithm                         | Not chosen. Spec requires ASCII-sortable string keys with id tie-break and a rebalance transaction (arch p5). Fractional indexing fits.                                                                                                                         | Medium (file format)                    |
| OD-05 | Yjs granularity per text field              | Not chosen. See F-07c.                                                                                                                                                                                                                                          | Medium (checkpoint format)              |
| OD-06 | Bundler and dev server for `apps/demo`      | Not installed. Vite is the natural fit with Vitest.                                                                                                                                                                                                             | Low                                     |
| OD-07 | Server framework, DB access and migrations  | Not installed. Spec fixes Node.js/TypeScript, PostgreSQL and S3-compatible storage only (arch p2).                                                                                                                                                              | Medium                                  |
| OD-08 | JSON Schema validator                       | Not installed. Schemas are Draft 2020-12 (arch p26).                                                                                                                                                                                                            | Low                                     |
| OD-09 | Service worker tooling for "Ready offline"  | Not chosen (arch p12).                                                                                                                                                                                                                                          | Low                                     |
| OD-10 | Spatial index and ZIP libraries             | Not chosen (arch p5, p6).                                                                                                                                                                                                                                       | Low                                     |
| OD-11 | End-to-end and device testing               | Not installed. Spec requires physical devices for IME and keyboard checks (arch p24, product p25).                                                                                                                                                              | Low                                     |
| OD-12 | How design tokens reach code                | Not chosen. `docs/design/tokens.json` is documentation only. A package cannot import it: the boundary rule rejects relative imports that leave a package. Options are a `@blanco/tokens` package or generated CSS variables in `packages/react`.                | Low                                     |
| OD-13 | How draft contract types move into packages | Decided: moved (R-23). Before that, `contracts-draft/` was a separate workspace that no package may import. Options: move `model.ts` into `packages/model` and `sdk.ts` into `packages/session` and `packages/editor`, or allow type-only imports of the draft. | Low                                     |

OD-03 is the one worth deciding deliberately. A narrow surface keeps the SDK free to refactor. A
wide one makes plugins easier to write and freezes more of the internals.

## Suggested build order

Each step ends at a test group from arch p25 so there is something to verify.

1. **Contracts.** Resolve F-01. Wire `verify.py` or its equivalent into `npm run check`.
2. **Model and native file.** `model`, `geometry`, `.blanco` import and export. Ends at T-01.
3. **Editor and local adapter.** `session`, `editor`, `local`, `konva`, `react`, `apps/demo`.
   Ends at D-01 to D-05 and the SDK half of T-02.
4. **Kanban plugin, local.** First plugin through public APIs, including `src/rules`. Ends at the
   local half of U-03.
5. **Server and shared client.** Commit pipeline, receipts, outbox, WebSocket handshake. Ends at
   T-03 and T-04 and the TR-46 walkthrough (arch p16).
6. **Text merge and personal undo.** Yjs per field, IME handling. Ends at A-02 and A-04.
7. **Remaining seven plugins.** Ends at T-05 and A-07.
8. **Alternative engine, operations, performance.** Ends at T-06, T-07 and A-09.
