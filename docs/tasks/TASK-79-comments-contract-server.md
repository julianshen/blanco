# TASK-79: comment threads, contract bodies and reference server (B-02, A-05, OD2-05)

Found by the TASK-72 audit (gap 7): the operation table lists the thread and comment routes and
`contracts-draft/storage.sql` has `threads` and `comments`, but there are no bodies (OD2-05) and no
server routes, so comment authorization (B-02) is untested. The client and UI are a later task.

Write directories: `packages/model/src/http.ts` (bodies and the operation table entries for
threads and comments), `contracts-draft/` (schemas, generated `openapi.json` via the generator,
never by hand, `verify.test.ts`, `storage.sql` if a column is missing) and `apps/server/`.
OpenCode is writing `tools/perf/`: stay out. Never check out, restore or stash any file. No
test-only hooks in production handlers. Delete scratch copies when done.

Read: `docs/specs/product.md` "Roles" (comment and reply; resolve or reopen: all for owner and
editor, own threads for commenter, none for viewer) and the bullets under it (anchors to world
coordinates, an object or a plugin part; pins follow the object; a thread survives deletion of its
target and says it is missing; commenters edit or delete their own comments); B-02 and A-05;
`docs/specs/sync-and-server.md` "HTTP" (threads and comments row, check order: minimum role first,
then ownership, membership, comment authorship), "Storage" (thread anchors keep the last world
position; restoring the canvas does not rewind comments), "WebSocket frames" (`resource.changed`
carries kind and id only; clients refetch); the existing thread routes in
`packages/model/src/http.ts`; `contracts-draft/storage.sql` `threads` and `comments`; the TASK-66
and TASK-68 invite and member work as the pattern for drafting bodies and then serving them.
CLAUDE.md hard rules 5, 9, 10.

## Behaviour

- Bodies `[draft]` for list, create, update (resolve or reopen) threads and create, edit, delete
  comments. An anchor is one of world point, node, or node part; the server stores the last world
  position with it. Ids are stable (hard rule 5).
- Server routes enforce the role table and authorship exactly: viewer read only; commenter creates
  threads and comments, resolves or reopens only threads they started, edits or deletes only their
  own comments; owner and editor resolve or reopen any thread. Removed members lose access at once.
  Cross-room ids return not found. Create is idempotent with the `Idempotency-Key` (hard rule 9).
- A thread whose anchored node is deleted stays listed, keeps its last world position and reports
  the target as missing. Restoring a version does not change threads or comments.
- Every change sends `resource.changed` with kind and id to the room's sockets.

## Tests

Server Vitest with real PGlite: each cell of the role table for threads and comments, authorship
(edit or delete another's comment refused), removed member and cross-room denial, idempotent
create, deleted target reported missing with its last position, restore leaves comments alone,
`resource.changed` sent and only in-room. Schema-valid bodies in `verify.test.ts`. One mutation
per guarantee in a copy outside the repo.

## Report

`docs/tasks/reports/TASK-79-codex.md`, Prettier-formatted, with `npm run check` output and the
bodies drafted (they are `[draft]`).
