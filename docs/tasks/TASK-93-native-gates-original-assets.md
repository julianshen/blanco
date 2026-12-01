# TASK-93: the `native` export key gates original-resolution asset downloads (R-09, TASK76-C02)

The owner ruled on 2026-12-01: original-resolution asset downloads are gated by the `native` key,
as R-09 states ("The server enforces `native` and original-resolution asset downloads"). The
`image` key covers PNG and SVG export only. Read R-09 in `docs/specs/revisions.md`, TASK76-C02 in
`docs/tasks/reports/TASK-76-codex.md`, and the "Parked with the backend" bullet in
`docs/reviews/DISPOSITION.md`.

Write: `apps/server/src`, `packages/shared-client/src` and `apps/demo` only where the asset read
or its message depends on the key, their tests, `docs/specs/revisions.md` (R-09) and
`docs/reviews/DISPOSITION.md`. No wire or HTTP shape change: `variant=preview|original` stays.
Never check out, restore or stash any file.

## Behaviour

1. `GET` of an asset with `variant=original` checks `exportPolicy.native` against the caller's
   role. Denied is the existing 403 problem.
2. `variant=preview` (the default) still serves the stored original bytes, because no downscaled
   rendition exists. It must not become a way round rule 1, so it also checks `native` until a
   distinct preview exists. Keep this decision in one place in the server with a comment-free,
   named function, and list it in the report.
3. Asset reads no longer consult `exportPolicy.image`. PNG and SVG export keep using `image`.
4. The board message for a denied image stays "Image unavailable: Export policy denies this
   image". "Save editable file" and native export keep their existing `native` checks.
5. Record the ruling: R-09 gains a Ruling line (the owner, 2026-12-01); DISPOSITION moves the
   export-key bullet out of "Parked" and keeps "a distinct downscaled preview" open.

## Tests (cite R-09, TASK76-C02, hard rule 10)

Server: with `native` at owner and `image` at viewer, a viewer gets 403 for original and preview;
with `native` at viewer and `image` at owner, a viewer gets 200 for both; the owner gets 200 in
both cases. Update the TASK76-C02 browser case to tighten `native` instead of `image`, with the
same visible message. Mutation-test the original check and the preview check separately.

Desktop and phone screenshots of the denied image. Physical devices not verified.

## Report

`docs/tasks/reports/TASK-93-codex.md`, Prettier-formatted, with `npm run check`, all three demo
suites and mutation results. If ports 4173 and 4174 are busy, run the default and offline suites
in a disposable copy on other ports and say so. OpenCode may have TASK-92 files in
`plugins/workshop/src` uncommitted; do not touch them.
