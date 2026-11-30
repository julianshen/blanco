# TASK-70: text engine, presence relay and assets on the reference server (S4)

Starts after TASK-68 is committed. Write directories: `apps/server/` (adding `yjs` to
`@blanco/server`'s dependencies is allowed: the boundary policy forbids only UI packages there) and
the shared-server Playwright suite in `apps/demo/e2e/` for the end-to-end cases. Do not edit
`packages/*`; report client or contract gaps with frames. No test-only hooks in production
handlers. Delete your scratch copies when the report is written. Never check out, restore or stash
any file.

Read: `docs/tasks/PLAN-server.md` (S4 row); `docs/specs/revisions.md` R-12 (one Yjs document per
text field, addressed by node, part and field or by edge and field; field confinement checked on the
server; tombstones outside Yjs; checkpoint engine state as a map from field address to encoded
document); `docs/specs/sync-and-server.md` "Conflicts" (concurrent text, engine boundary, rejected
text), "WebSocket frames" (`presence.set`, server adds `actor` and `sessionId`, disconnect or expiry
sends `value=null`), "Reference limits" (presence 4 KiB, 15 updates/s, about 30 s offline removal,
drop obsolete presence first), the `assets` rows in "HTTP" and "Storage" and T-01/T-04 asset cases;
`packages/model/src/wire.ts` (`TextEditOp`, presence frames, `Checkpoint.engineState`);
`packages/shared-client/src/text.ts` and `presence.ts` (what the client sends when `richTextMerge`
and `presence` are declared); `contracts-draft/openapi.json` `reserveAsset`, `putAssetContent`,
`getAsset`. CLAUDE.md hard rules 1, 7, 8, 9, 10.

## Behaviour

- **Text (`richTextMerge`):** `text.edit` integrates the update into an isolated copy of that field's
  Yjs document, rejects anything that touches another field or a deleted node, commits with the
  transaction, and broadcasts the normalized update. Checkpoints carry the field documents; restart
  and catch-up rebuild them. Structure never goes into Yjs (hard rule 1). Advertise `richTextMerge`.
- **Presence:** relay `presence.set` to the other sockets of the same room only, adding `actor` and
  `sessionId`; enforce 4 KiB and 15 updates/s by dropping obsolete values first; send `value=null` on
  disconnect and after about 30 s without updates. Presence never advances `seq` or version.
  Advertise `presence`.
- **Assets:** reserve (201), `PUT` bytes with room scope, permission and digest checks (safe retry),
  `GET` rechecking the effective role; files stored under a directory from the environment;
  `pending` until bytes verify, then `ready`; an object store that is down leaves assets pending
  while text and structure continue. Advertise the asset capability the client expects.

## Tests

Server Vitest: two editors typing in the same field converge; an update aimed at another field or a
deleted node is rejected; checkpoint and restart keep text; a viewer's text edit is refused;
presence relayed in-room only, limits enforced, null on disconnect and expiry, no seq change; asset
reserve, upload, digest mismatch, retry, cross-room and removed-member reads denied. Shared-server
Playwright: two browsers type in one sticky title concurrently and converge; each sees the other's
cursor and selection; an image uploads and appears for both. One mutation per guarantee in a copy.

## Report

`docs/tasks/reports/TASK-70-<agent>.md`, Prettier-formatted, with `npm run check` output and the
shared-server suite result. State that physical devices and hardware IME are not verified.

## Rulings on verification (TASK70-V01 to V04, `reports/TASK-70-verify-codex.md`)

- **V01 (hard rule 1, R-12):** after integrating a `text.edit` update into the isolated copy, the
  document must hold exactly one root, the field's, and that root must be text with string content
  only. Anything else (a map or array under the field's name, another root, embedded types) rejects
  the transaction with `VALIDATION` and commits nothing. Checkpoint and restart can then never
  recover non-text state. Keep the codex probe as a regression test.
- **V02:** the server's field-document key must be injective over `TextAddress`. Build it from the
  structured parts (for example `JSON.stringify([kind, ownerId, partId ?? null, field])`), not by
  joining with `:`. Owner ids and fields may contain `:`. The wire shape is unchanged; this is
  server-internal. Test with `{nodeId: "a:b", field: "c"}` against `{nodeId: "a", field: "b:c"}`.
- **V03 (drop obsolete presence first):** over 15 values per second from one sender, keep the
  latest and deliver it when the window allows; never leave peers on an older value than the
  sender's last. A sender's explicit `null` goes through the same coalescing and is never lost as
  the final state. For a receiver whose socket is backed up, replace that sender's undelivered
  presence instead of queueing more. Tests: a 20-value burst ends with peers holding value 20; a
  stalled receiver gets only the latest value after it drains.
- **V04:** reuse a stored object only when digest, byte size and media type all match the new
  reservation; otherwise the reservation stays `pending` and goes through the normal upload. `PUT`
  rejects bytes whose length differs from the declared size. `GET` serves the media type that was
  verified with the bytes. Test the PNG-then-JPEG probe.

Rework by Codex (the verifier) in `apps/server/` only, test first; OpenCode or the coordinator
re-verifies.
