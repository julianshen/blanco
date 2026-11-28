# Blanco

An embeddable infinite canvas with cross-device collaboration and domain plugins.

**Status:** scaffold only. Package entry points are empty.

## Start here

| You want                                    | Read                   |
| ------------------------------------------- | ---------------------- |
| The original specifications                 | `docs/source/`         |
| A searchable digest keyed by requirement ID | `docs/specs/README.md` |
| Gaps, contradictions and open decisions     | `docs/review.md`       |
| Rules for coding agents                     | `CLAUDE.md`            |
| What is missing from the handoff            | `contracts/README.md`  |

## Develop

```sh
npm install
npm run check   # format check, lint, typecheck, tests
```

The dependency rules between packages come from the architecture spec (p4) and are enforced by a
local ESLint rule in `tools/eslint/`.

## Reading the source specs

Per-page text of each PDF is checked in under `docs/source/text/`. To regenerate it, or to render a
page with its figures:

```sh
uv run --with pypdf --with pymupdf python tools/spec/extract_pages.py text
uv run --with pypdf --with pymupdf python tools/spec/extract_pages.py render Blanco_Product_and_UX_Specification_EN 16
```
