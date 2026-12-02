# TASK-121: sticky defaults and creator footer (R-28; G-14, G-15; guide p6, p14)

R-28 (owner, 2026-12-02). Read `docs/specs/guide-backlog.md` rows G-14 and G-15 and conflicts
K-05 and K-11, guide pages 6 and 14 (`docs/design/guide/`), and the tokens `sticky.size` 160 and
`sticky.padding` 16 (TASK-112). Hard rules 1, 5, 9, 10 and 11 apply.

## Work

1. G-14: a new sticky defaults to 160 × 160 board units with 16 units of padding; text wraps and
   the note grows downward as needed; editing keeps the note's width and fill. Existing saved
   poses are never changed.
2. G-15: each node records its creator. Add an optional `createdBy` (member ID) to the scene node
   in `packages/model` (`[draft]`), with the matching change in `contracts-draft` (schema,
   fixtures, `verify.test.ts`) in the same commit (CLAUDE.md). The authority sets it on
   `node.add` from the authenticated actor and ignores any client-supplied value (hard rule 10);
   later edits and moves by others never change it. The local adapter sets it to the local actor.
   Existing files and nodes without it load unchanged and show no footer (missing-author default);
   unknown plugin data stays untouched (hard rule 11). Copy and paste keep the creator of the
   pasted object? Decide per product spec; if the spec is silent, the paster becomes the creator
   of the copies, and record that choice in `docs/specs/revisions.md` as a proposed note under
   R-28.
3. Display: the sticky shows a small footer with the creator's display name (from members or the
   local identity) at the `metadata` type role, inside the note, scaling with the note (it is
   board content, not chrome). Also export it in SVG and PNG so export matches the canvas.

Write: `packages/model`, `contracts-draft`, `apps/server/src` (authority), `packages/local`,
`packages/shared-client` if it must carry the field, `packages/konva` and `packages/export`
(footer), `packages/rules` or `plugins/*/src/rules` only where the sticky shape lives, new tests
named `creator-*.test.ts` and `sticky-default-*.test.ts`, `docs/specs/revisions.md` (the note).
Do not touch `packages/react/src/phone-*`, `selection-bar.tsx`, `section-list.tsx` or
`ui/` (OpenCode polishes those in TASK-122). Never check out, restore or stash any file.

## Tests (cite R-28, G-14, G-15, hard rules 9, 10, 11)

- A new sticky is 160 × 160; long text grows it downward; width unchanged after editing.
- Server: a `node.add` with a forged `createdBy` stores the actor instead; a later edit by another
  member keeps the original creator; a retried transaction has one effect.
- Local: the local actor is recorded; a file without `createdBy` loads and saves unchanged.
- Footer renders with the creator's name and appears in SVG export; no footer without a creator.
- Mutations: trust the client's `createdBy`; overwrite the creator on edit. Each must fail.

`VITEST_MAX_WORKERS=3 npm run check` and all browser suites (disposable copy on other ports).
Screenshots: stickies with footers by two members at 1100, a long-text sticky.

## Report

`docs/tasks/reports/TASK-121-codex.md`, Prettier-formatted, with the file list and the contract
changes listed under their own heading.
