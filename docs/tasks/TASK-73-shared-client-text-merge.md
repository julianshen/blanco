# TASK-73: concurrent text merge in the shared client (C-07, A-04, B-03, T-03, T-06)

Found by the TASK-72 audit (gap 1): the reference server merges `text.edit` (TASK-70), but the shared
client always sends `text.replaceIf`, so two people typing in one field conflict instead of merging.

Write directories: `packages/shared-client/` (including `src/testing/`; adding `yjs` to its
`dependencies` is allowed, the boundary policy forbids only UI packages there) and, for the
end-to-end cases only, the S4 tests at the end of `apps/demo/e2e/shared-server.test.ts`. Codex is
reworking TASK-70 in `apps/server/`: do not edit it. Do not edit other `packages/*`; report contract
gaps with frames. Never check out, restore or stash any file. Delete scratch copies when done.

Read: `docs/specs/revisions.md` R-02 and R-12; `docs/specs/sync-and-server.md` "Conflicts" (concurrent
text, engine boundary, rejected text) and "Submission"; `packages/model/src/wire.ts` (`TextEditOp`,
`Checkpoint.engineState`, `TextAddress`); `packages/session/src/contracts.ts` (`TextBinding`,
`Draft.texts`); `packages/shared-client/src/text.ts`, `shared-adapter.ts`, `pending-store.ts` and
`testing/authority.ts`; `apps/server/src/text-engine.ts` (what the server accepts, including the
TASK70-V01 rule: one text root, string content only); `packages/react/src/bound-text.ts` (the
caller). CLAUDE.md hard rules 1, 2, 3, 7, 8, 9.

## Behaviour

- When the session's `welcome` declares `richTextMerge`, `TextBinding.replace` sends one `text.edit`
  with `engine` Yjs, `base` the field document's state vector and `data` the update, both base64.
  Without it, keep `text.replaceIf` exactly as now.
- One Yjs document per text field, keyed injectively by address (see TASK70-V02), holding one text
  root with string content only. Structure never goes into Yjs (hard rule 1). No Yjs type in any
  public export (hard rule 2). No module-level state (hard rule 3).
- Anchors from `anchorAt` are encoded Yjs relative positions, so they survive concurrent edits.
- Remote `text.edit` commits and checkpoint `engineState` update the field documents; a focused
  input with an unconfirmed IME composition is never remounted (hard rule 7).
- Pending `text.edit` survives reload and reconnect through the pending store and is resent with
  the same `txnId` (hard rule 9). On reject, rebuild the binding from the confirmed baseline and
  keep the user's text as a draft (`Draft.texts`), never by applying an inverse delete.
- Teach `testing/authority.ts` to accept and broadcast `text.edit` so the adapter's own tests and
  the demo's in-memory browser tests can run it.

## Tests

Shared-client Vitest, test first: two adapters on the testing authority type into one field from the
same baseline and converge in either delivery order; an anchor keeps its place across a remote
insert before it; a reload with a pending `text.edit` resends one transaction; a rejected edit
restores the baseline and leaves a draft; `replaceIf` is still used without `richTextMerge`.
Shared-server Playwright: change "C-07 S4: two browsers edit one sticky title and converge" to
expect `text.edit`, and add a truly concurrent case (one page offline with `context.setOffline`
types while the other types online; after reconnect both show both insertions and "Synced").
One mutation per guarantee in a copy outside the repo.

## Report

`docs/tasks/reports/TASK-73-opencode.md`, Prettier-formatted, with `npm run check` output and the
shared-server suite result. State that physical devices and hardware IME are not verified.

## Rulings on verification (TASK73-V01 to V04, `reports/TASK-73-verify-codex.md`)

- **V01 (seed contract):** a field with text but no engine state is seeded identically on both
  sides, so this is a contract, not an implementation detail. Add one pure function to
  `@blanco/model` (no dependencies, for example `textSeedClientId(at: TextAddress): number` next to
  `textKey`) and use it from both `packages/shared-client` and `apps/server`; delete both local
  copies. A seeded document is a fresh `Y.Doc` with that client ID and one insert of the whole text
  at index 0 in one transaction. Pin a test vector in the model test, and add a client-plus-server
  test: a card added by live `node.add` is edited first by a browser and the edit is acked. The
  demo database has no migrations (R-22), so changing the server's seed is allowed; say so in the
  report. `[draft]`, recorded in R-12.
- **V02:** a draft recovered after reload must carry the user's text. Recover it from the
  persisted pending field state (store what is needed with the pending entry), never from a
  re-seeded plain-text inverse; an empty fallback is a defect. Test: Codex's held-rejection probe
  ends with `base history typed` in `Draft.texts`.
- **V03:** integrating an update validates on a copy and swaps only on success; on failure the
  engine's document and exported state are unchanged. Test with the map-under-root probe.
- **V04:** the offline concurrent browser case types incrementally (`pressSequentially` or key
  presses at a caret, not `fill`) on both peers and asserts the exact merged title once, with both
  insertions and no duplication.

Rework by Codex in `packages/model/src` (the seed function and its test only),
`packages/shared-client/`, `apps/server/src/text-engine.ts` and its tests, and the S4 cases in
`apps/demo/e2e/shared-server.test.ts`; the coordinator re-verifies.
