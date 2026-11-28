# Review brief

You are one of three independent reviewers of the Blanco working specification. Another agent is
editing the repository at the same time, so follow the write rule exactly.

## Write rule

Create and edit exactly one file: the output file named in your task message. Do not modify,
format, move or delete any other file. Do not run `npm run format`, `git add` or `git commit`.

## What exists

| Path | What it is |
| --- | --- |
| `docs/source/text/*.txt` | Per-page text of the source PDFs. Search for `===== PAGE n =====`. These are the authority. |
| `docs/design/*.png` | Rendered source pages with UI mockups and diagrams. |
| `docs/specs/README.md` | Index, vocabulary, precedence rule. |
| `docs/specs/product.md`, `architecture.md`, `sync-and-server.md`, `domains.md` | Digests of the source, with page citations. |
| `docs/specs/revisions.md` | R-01..R-16: where the working draft departs from the source. |
| `docs/review.md` | First-pass findings (F-xx) and open decisions (OD-xx). |
| `docs/design/design-system.md`, `screens.md`, `tokens.json` | Proposed design system and undrawn screens. |
| `tools/eslint/policy.js` | Enforced package dependency table. |
| `CLAUDE.md` | Rules for coding agents. |

"product pN" means page N of `Blanco_Product_and_UX_Specification_EN`. "arch pN" means page N of
`Blanco_Software_Architecture_and_Interfaces_EN`.

## What a useful finding looks like

- It is checked against the source text, not assumed. Quote the source words and give the page.
- It names the file and heading in the working spec that is wrong, missing or unclear.
- It says what a developer would get wrong because of it.
- It proposes the corrected wording.

Do not report style preferences, and do not restate findings already in `docs/review.md` unless
you disagree with how they were handled.

## Output format

```
# Review by <agent name>: <focus>

## Summary
Three to six sentences. Overall verdict and the most serious problem.

## Findings
### <ID>-01 <one-line title>
- Severity: blocker | major | minor
- Where: <file> > <heading>
- Source: "<quoted words>" (<product|arch> pN)
- Problem: ...
- Fix: ...

## Checked and found correct
Short list of the areas you verified with no problem, so coverage is visible.

## Not checked
What you did not get to.
```
