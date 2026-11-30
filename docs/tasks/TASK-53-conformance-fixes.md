# TASK-53: fixes for TASK52-01 and TASK52-02

Write directories: `packages/editor/src/` (`object-commands.ts` and its tests),
`plugins/sequence/src/`, and the two failing reproductions from your TASK-52 report, added to
`apps/demo/e2e/` now that they will pass. Do not edit `packages/editor/src/contracts.ts`,
`packages/rules`, `packages/session` or `packages/model`; report a missing declaration as a contract
problem. Never check out, restore or stash any file. OpenCode is editing `apps/server`; leave it
alone.

Read: your `docs/tasks/reports/TASK-52-codex.md` findings; `docs/specs/product.md` P-05 ("A missing
plugin shows a named placeholder and preserves raw data. The failing object is identified and the
rest stay editable"); arch p6 (source text around "bounds placeholder for unknown plugin data and
retain all original fields") in `docs/source/text/Blanco_Software_Architecture_and_Interfaces_EN.txt`;
CLAUDE.md hard rules 5, 10, 11, 12; the Sequence plugin's inspector and timeline tool.

## TASK52-01 ruling (arch p10: "Missing rules block creation and mutation of that type")

A node whose shape is not registered is a placeholder. Commands that would create a new object of
that type through the rules pipeline (Duplicate, and paste of such a node into a board without the
plugin) are **unavailable with a reason**, never attempted and refused afterwards. The reason names
the missing plugin type ("{type} is not installed" pattern; list the new string in your report).
When a selection mixes known and unknown nodes, Duplicate copies the known ones and reports which
were left out, or is unavailable as a whole; choose one, say which, and test it. Native save,
reopen and export keep the unknown records byte for byte (already covered). Never register a fake
shape to get past the rule, and never weaken the pipeline's shape check (hard rule 10).

Change your rule 11 demo test accordingly: copy flow through native export and reimport preserves
the opaque node, part and edge payloads; Duplicate on the placeholder is unavailable with the reason.

## TASK52-02

Sequence lifelines get a non-drag horizontal placement on the phone sheet and desktop inspector:
"Move left" and "Move right" (reordering lifelines by stable id, hard rule 5) that land on the same
result as the timeline drag between those neighbours, each one transaction (hard rule 6), disabled
with a reason at either end, targets at least 44 × 44 CSS px on phone (hard rule 12). Reuse the
Copy table and the existing Sequence strings where they fit; list new strings.

## Tests

Unit tests first for both, then the two Playwright reproductions from your report turned into
passing tests. One mutation per fix in a copy outside the repo.

## Report

Append `## TASK-53` to `docs/tasks/reports/TASK-52-codex.md`, Prettier-formatted, with scoped
done-check output and new strings.
