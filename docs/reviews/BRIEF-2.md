# Review brief, round two

You are one of three independent reviewers. Round one reviewed the digests and the design. This
round reviews what was written afterwards. Nobody else is editing the repository during this
round.

## Write rule

Create and edit exactly one file: the output file named in your task message. Do not modify,
format, move or delete any other file. Do not run `npm run format`, `git add` or `git commit`.
If you cannot write files, print the whole report between a line `BEGIN REPORT` and a line
`END REPORT`.

## What is new since round one

| Path | What it is |
| --- | --- |
| `contracts-draft/src/*.ts` | Draft TypeScript declarations: model, wire, sdk, react, http, domains, local-store, openapi |
| `contracts-draft/schemas/*.schema.json` | Seven JSON Schemas (2020-12) |
| `contracts-draft/examples/` | TR-46 scene, six-frame move exchange, Kanban manifest |
| `contracts-draft/storage.sql`, `openapi.json` | PostgreSQL DDL and a generated OpenAPI document |
| `contracts-draft/verify.test.ts` | Checks fixtures, negative cases and one typed sample per operation and frame |
| `docs/specs/contracts.md` | Guide: file map, command-to-operation table, capability matrix, local store |
| `docs/specs/acceptance.md` | Test level, fixture, steps and assertion for every acceptance ID |
| `docs/specs/revisions.md` | R-17 to R-22 are new. R-11 and R-12 were amended. |
| `docs/reviews/DISPOSITION.md` | What was done with every round-one finding. Do not re-report those. |

Unchanged reference material: `docs/source/text/*.txt` is the authority (search for
`===== PAGE n =====`). "product pN" is `Blanco_Product_and_UX_Specification_EN`, "arch pN" is
`Blanco_Software_Architecture_and_Interfaces_EN`.

## Owner ruling to apply: R-22

The project owner has ruled that the backend implementation is for demonstration only. Read R-22
in `docs/specs/revisions.md`. Do not report missing production hardening of the server: scaling,
migrations, partitioning, backup, rate limiting, observability. Do report anything that would
break the adapter contract a host's own service must meet: frames, idempotency, revalidation,
authorization, durable "Synced", recovery. Also say if you think R-22 relaxes too much or too
little.

## What to check first

1. Every declaration tagged `[arch pN]` or `[product pN]`: is that name or rule really on that
   page? Quote the source words.
2. Every declaration tagged `[draft]`: does it contradict the source, or a different file in the
   draft?
3. Do the TypeScript declarations, the JSON Schemas, the examples, the SQL and the guide agree
   with one another?
4. Could a developer implement from this without guessing? Name the first thing they would have
   to guess.

## What a useful finding looks like

- It is checked against the source text or the named file, not assumed. Quote and cite.
- It names the file and the declaration, schema path or heading.
- It says what a developer would get wrong because of it.
- It proposes the corrected text or shape.

No style preferences.

## Output format

```
# Round two review by <agent name>: <focus>

## Summary
Three to six sentences. Overall verdict and the most serious problem.

## Findings
### <ID>-01 <one-line title>
- Severity: blocker | major | minor
- Where: <file> > <declaration or heading>
- Source: "<quoted words>" (<product|arch> pN), or the conflicting file and line
- Problem: ...
- Fix: ...

## Checked and found correct
## Not checked
```

Finding IDs: Codex `CY-`, Antigravity `AH-`, OpenCode `OD2-`.
