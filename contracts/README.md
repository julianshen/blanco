# contracts

This directory is reserved for the engineering package that the architecture spec refers to
(arch p26). **The package was not supplied with the PDFs.** See `docs/review.md` F-01.

Expected contents, from arch p8, p16, p17, p18, p19, p25 and p26:

| File                          | Purpose                                                                |
| ----------------------------- | ---------------------------------------------------------------------- |
| `sdk.d.ts`                    | SDK declarations: `Adapter`, `Session`, `Editor`, registry             |
| `react.d.ts`                  | React host declarations: `BoardProvider`, `Board.*`, hooks             |
| `model.d.ts`                  | Portable model: `Scene`, `SceneNode`, edges, assets                    |
| `http.d.ts`                   | Operation IDs for comments, versions, invitations and other resources  |
| `openapi.json`                | Reference service, OpenAPI 3.1, paths relative to `/api/v1`            |
| `storage.sql`                 | Reference PostgreSQL DDL                                               |
| `model.schema.json`           | Shared JSON Schema definitions (Draft 2020-12)                         |
| `scene.schema.json`           | Entry schema for `scene.json` inside a `.blanco` archive               |
| manifest schema               | Entry schema for a plugin manifest                                     |
| `client-frame.schema.json`    | Client to server WebSocket frames                                      |
| `server-frame.schema.json`    | Server to client WebSocket frames                                      |
| checkpoint schema             | Entry schema for a collaboration checkpoint                            |
| `domains.schema.json`         | Typed inputs for the eight domain commands                             |
| `examples/scene.json`         | TR-46 initial state                                                    |
| `examples/move-card.ndjson`   | Six frames from `hello` to `ack`                                       |
| `examples/` `.blanco` fixture | A directly extractable native file                                     |
| `examples/` Kanban manifest   | Reference plugin manifest                                              |
| `verify.py`                   | Checks schemas, examples, HTTP consistency, scene semantics, packaging |
| `README.md`                   | Usage and dependencies of the package (replaces this file)             |

Three file names above are descriptions, because the spec names the schema but not the file.

Rules for this directory:

- Files here are the source of truth for public types and wire formats. Code in `packages/` follows
  them. A change here is a contract change and needs review.
- Do not write these files from the prose and present them as the originals. A draft written from
  the prose lives in `contracts-draft/` (see `docs/specs/contracts.md`). When the original package
  arrives, compare the two, keep the original and delete the draft.
- ESLint and Prettier ignore this directory so the originals stay byte-identical.
