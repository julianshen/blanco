# TASK-61 and TASK-65 verification (OpenCode)

Verifier: OpenCode. Codex authored both changes; this is an independent reproduction.

Base: `a928728` plus the uncommitted TASK-61 and TASK-65 changes. Codex's in-progress TASK-66 HTTP
contract work (`packages/model/src/http.ts`, `http.schema.json`, `openapi.json`, `verify.test.ts`)
was left untouched; the TASK-61 contract tests were selected with `-t "TASK-61"` so that
in-progress TASK-66 cases did not affect the result. All probes ran in a scratch copy outside the
repository (`/var/folders/.../opencode/t61-65-verify`); mutations were applied only there.

## Verdicts

| Task    | Verdict                                                                                |
| ------- | -------------------------------------------------------------------------------------- |
| TASK-61 | **Pass.**                                                                              |
| TASK-65 | **Fail.** One new high-severity defect (TASK65-05) blocks the README two-browser step. |

TASK65-01 to TASK65-04 are the already-ruled findings and are not re-reported.

## Checks run

```text
$ npx vitest run contracts-draft/verify.test.ts -t "TASK-61" --no-color
Test Files  1 passed (1)
     Tests  10 passed | 119 skipped (129)

$ npx vitest run apps/server/src/submit.test.ts -t "TASK-61" --no-color
Test Files  1 passed (1)
     Tests  3 passed | 25 skipped (28)

$ npx vitest run packages/shared-client -t "TASK-61" --no-color
Test Files  2 passed (2)
     Tests  8 passed | 53 skipped (61)

$ npx vitest run packages/react/src/inspector.test.tsx -t "TASK-60" --no-color
Test Files  1 passed (1)
     Tests  1 passed | 15 skipped (16)

$ npx vitest run packages/shared-client apps/server --no-color
Test Files  6 passed (6)
     Tests  136 passed (136)

$ npm run typecheck -w @blanco/model -w @blanco/shared-client -w @blanco/server -w @blanco/demo
(all exit 0)

$ npm run e2e:shared -w @blanco/demo -- --reporter=line
7 passed (20.1s)   (fresh temporary database)

$ (apps/demo) npx playwright test e2e/start.test.ts --reporter=line
5 passed (3.8s)
```

## TASK-61: history descriptions on the wire

### Probe results

| Probe                                                  | Result                                                                                                                                                                                                     |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema and type agree                                  | Pass. `Txn.description?` and `CommitFrame.description?` are optional strings in `wire.ts`; both frame schemas reference the same `historyDescription` definition.                                          |
| 200 code point limit on both frames                    | Pass. An independent Ajv check of both frame schemas: 200 emoji valid, 201 emoji invalid, 201 BMP characters invalid, markup/comment/NUL/unpaired surrogate invalid, non-string invalid.                   |
| Stored, broadcast, replayed after restart and catch-up | Pass. `TASK-61: a described commit broadcasts, persists, and replays…` checks sender and observer, `findCommit`, restart catch-up (`seq 2`), and the absent description on the plain commit.               |
| Changed description under the same id gives `ID_REUSE` | Pass. The server test changes only the description after restart and receives `ID_REUSE`; the shared-client test returns the same local receipt for an identical payload and `ID_REUSE` for a changed one. |
| Local and own commits                                  | Pass. The TASK-60 shared-client tests (own submit with `description: "Move object"` asserts no attribution; local notifications carry none) still pass.                                                    |
| React caption uses the real verb                       | Pass. The existing TASK-60 inspector test turns a `Move object` description into “Ian just moved this sticky note.”                                                                                        |

### Mutations (scratch copy only)

| Mutation                                                   | Observed failure                                                                        |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Schema `maxLength: 200` → `201`                            | `verify.test.ts` TASK-61 201-emoji case failed; server invalid-description test failed. |
| Live commit frame drops `description`                      | Server described-commit test failed at the sender/observer broadcast.                   |
| Storage `INSERT` writes `null` instead of the description  | Server described-commit test failed at `findCommit` persistence.                        |
| Adapter omits the description from the wire `Txn`          | 2 shared-client TASK-61 tests failed (peer attribution / described retry).              |
| Transaction payload fingerprint omits the description      | Changed-description `ID_REUSE` test failed.                                             |
| `historyVerb` always returns “updated”                     | React caption test failed (expected “moved”).                                           |
| Transport drops the incoming commit description validation | 3 websocket TASK-61 tests failed.                                                       |

## TASK-65: demo on the reference server

### Probe results (the six requested behaviours)

All six requested behaviours are covered by the shared-server suite, which passed 7/7 from a clean
temporary database:

- **Synced only after ack.** The offline/lost-ack test holds the first ack: the header shows
  `Pending sync · 1 changes` and `Syncing`, then only after forwarding the ack and restarting does
  it show `Synced`.
- **Offline retry has one effect.** The captured submits are the same frame twice; one commit, one
  ack value, and the authoritative head is 2.
- **Restart converges.** Both browsers return to `Synced` after the same-database restart with one
  commit.
- **Viewer writes refused by the server.** A raw `text.replaceIf` from the viewer identity returns
  `reject` with `PERMISSION_DENIED`; no ack or commit.
- **Restore turns offline work into a draft.** The restored epoch-2 reset reaches both sockets, the
  editor sends zero further submits, and Yuki's old text is in Drafts.
- **Local demo default unchanged.** `start.test.ts` passes 5/5; a blank local board still saves
  locally with the server stopped (no shared connection state).

### README two-browser flow

I ran the README steps against a disposable on-disk database: start the service with
`DEMO_IDENTITY_ENABLED=1` and `ALLOWED_ORIGINS`, start Vite on the same origin with its `/api/v1`
proxy, create a board as Ian, stop the service, insert Yuki/viewer/commenter with the README PGlite
SQL, restart, and open the Yuki link. Port 5173 was already held by an unrelated local process, so
the demo used 5180 with `ALLOWED_ORIGINS` set to that origin; the proxy target remained 8787.

The board itself opened **Synced / Online**, and the Yuki link opened the same board. However, the
owner's fresh board is **read-only**, so the README's next step, “Insert a sticky note in Ian's
browser”, cannot be performed. The toolbar shows only **Select / Pan** and the header shows
**View only**, while the captured welcome frame says `"role":"owner"`.

### TASK65-05 · High · A fresh shared board is read-only for its owner/editor

Controlled reproduction with the same real server and Vite fixture (no manual-port involvement):

```text
empty board created by Ian, opened as ian:
  welcome ~ "role":"owner"
  header  ~ "Shared document · View only · Synced"
  toolbar ~ ["Select","Pan"]                    (no "Sticky note")
empty board opened as yuki (editor): same read-only header and toolbar
Kanban-seeded board opened as ian:   no "View only"; Kanban cards are present
Kanban-seeded board opened as yuki:  no "View only"; Kanban cards are present
Kanban-seeded board opened as viewer:"View only"; "Your access changed"
```

Cause: `BoardProvider` is handed `role={undefined}` and computes the effective role from
`session.role` at render time. The shared session starts at the adapter's default role, `viewer`
(`packages/shared-client/src/shared-adapter.ts`), and the welcome later sets the real role. The
demo's `Room` only re-renders when its `example` state changes
(`apps/demo/src/shared-board.tsx`, the `session.subscribe(update)` effect). On an empty board
`exampleView` stays `{ kind: undefined, kanban: undefined }`, so `setExample` returns the same
object and the `BoardProvider` never re-renders after the welcome. The toolbar and header therefore
keep the stale `viewer` role. A Kanban board changes `example.kanban`, re-rendering the provider and
showing the correct owner/editor role.

Why the suite missed it: the shared-server tests seed a Kanban scene first, which triggers the
`example` change. The inspector uses the context's raw (undefined) role and therefore the live
session role, so the Kanban drag and inspector edits in T-03 succeed even when the toolbar role is
stale. `B-01` only checks the save/connection labels, and the restore/offline tests do not create a
first object on an empty board.

Impact: the README's primary collaboration step cannot be completed on a newly created shared
board; the owner is shown as view-only and cannot reach the creation tools. The fix belongs in the
demo's shared role wiring (make the role reactive to the session, e.g. pass a state-backed role or
re-render on session/role changes); `packages/react`'s inspector path already reads the live session
role.

### Not re-reported

TASK65-01 (membership/invites), TASK65-02 (browser CORS/preflight), TASK65-03 (capability
mismatch) and TASK65-04 (old Kanban fixture) remain as ruled in `docs/tasks/PLAN-server.md`.

## Re-verify (TASK-65 fixes)

Codex's `## Fixes` in `docs/tasks/reports/TASK-65-codex.md` was checked against the current tree,
which also carries TASK-69 drag-alternative work. The focus here is TASK65-05 and TASK65-03. Probes
ran in a scratch copy of that tree; only the two TASK-65 fixes were reverted there.

| Finding   | Verdict   |
| --------- | --------- |
| TASK65-05 | **Fixed** |
| TASK65-03 | **Fixed** |

### TASK65-05: live role on every host

- Chrome unit test `packages/react/src/chrome.test.tsx -t TASK65-05` passes both cases: a role
  notification on the status channel or on the scene channel updates the chrome when the scene and
  status are otherwise unchanged.
- The shared-server e2e `TASK65-05 and TASK65-03: the owner can add, undo and redo the first
sticky` passes. On a **fresh empty** shared board it received `welcome(role=owner)`, showed no
  “View only”, found the **Sticky note** tool, and produced one `node.add` commit at seq 1 with an
  applied ack.
- Independent reproduction in the scratch (`verify-task65-05.ts`, real fixture plus browser):

  ```text
  {"ok":true,"header":"Blanco\nFresh empty\nShared document\nSynced",
   "welcomeRole":"owner","stickyCount":1,
   "commit":{"seq":1,"ops":["node.add"]},
   "ack":{"seq":1,"outcome":"applied"},"viewOnly":false}
  ```

- Revert in the scratch: removing the `BoardProvider` live-role subscription and restoring the
  stale render path made both chrome tests fail and the e2e fail at
  `expect(page.getByText("View only", { exact: true })).toHaveCount(0)`.
- The adapter also emits a status snapshot on a same-kind/same-reason role change; the unit test
  `TASK65-03: peer role changes notify status even when its kind and reason stay equal` passes.

### TASK65-03: negotiated capabilities and session-observed history

- The session starts with no negotiated capabilities, intersects each `welcome` with the
  implemented `offlineQueue`, `presence` and `history`, and exposes `HistoryPort` only when the
  welcome advertises history. `TASK65-03: welcome advertises only implemented capabilities and
carries their changes across reconnect` and `TASK65-03: history offers confirmed own targets and
sends undo and redo as authority-only transactions` pass.
- The e2e undo/redo passes: Undo commits `node.remove` at seq 2, Redo’s seq-3 ack is accompanied by
  a reset, and the checkpoint contains the restored sticky with its original ID.
- Revert in the scratch: making `negotiate` ignore the welcome and fixing capabilities to
  `["offlineQueue", "presence"]` with no history made two shared-adapter TASK65-03 tests fail and
  the e2e fail at `expect(undo).toBeEnabled()`.
- The coordinator’s session-observed ruling is in `docs/reviews/DISPOSITION.md`: there are no
  history links in commit frames, so the port covers only this session’s confirmed submissions.

### Shared-server suite against the TASK-68 server

`npm run e2e:shared` in the scratch reported **7 passed, 1 failed**. The combined TASK65-05/03 test
passed. The failure is B-05, which still asserts the pre-fix preflight
(`expected 404, received 204`, no `Access-Control-Allow-Origin`). That is the intended TASK-68 CORS
behaviour; the demo owner needs to update B-05 to expect the allowed preflight and headers. It is
not a TASK-65 regression. The fixture already supplies `INVITE_SECRET_KEY`.

### Not verified

- Physical devices and touch; the runs used desktop Chromium.
- TASK-69 drag alternatives; the tree includes that work, but only the TASK-65 fixes were reverted.
