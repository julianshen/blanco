# TASK-73 report: concurrent text merge in the shared client

Status: implemented and verified. `TextBinding.replace` now sends `text.edit` when the welcome
declares `richTextMerge`, with one Yjs document per field and relative-position anchors. Without the
capability it keeps `text.replaceIf` unchanged.

No edits were made to `apps/server/`; Codex's TASK-70 rework was used as read-only input. The only
changes outside `packages/shared-client/` are the two S4 cases in
`apps/demo/e2e/shared-server.test.ts`.

## What changed

`packages/shared-client/`:

- `text-engine.ts` (new): per-field Yjs documents keyed injectively by the full address tuple
  (`TASK70-V02`), one plain string `text` root (`TASK70-V01`), base64 state vectors and updates, and
  encoded relative positions for anchors. Confinement checks reject extra roots, non-string
  content, non-base64 input and mismatched engines.
- `text.ts`: `TextBinding.replace` delegates to a merge port when present, otherwise submits
  `text.replaceIf` exactly as before. `writtenTexts` captures `text.edit` results, and
  `journalTexts` recovers a pending edit's text from the inverse seed plus the normalized update so
  a reloaded draft keeps its text.
- `shared-adapter.ts`: negotiates `richTextMerge`; keeps the confirmed field documents and a
  projection rebuilt from confirmed state plus pending transactions; applies remote `text.edit`
  commits and checkpoint `engineState`; replaces a rejected edit by replaying from the baseline.
  Structure never enters Yjs, no Yjs type is exported, and all state is per session.
- `testing/authority.ts`: advertises `richTextMerge` with `yjs-v1`, includes `engineState` in
  checkpoints, and applies/normalizes/broadcasts `text.edit` with the same field rules.
- `packages/shared-client/package.json`: adds `yjs`.

`apps/demo/e2e/shared-server.test.ts`:

- The existing "two browsers edit one sticky title" case now requires `text.edit` and rejects
  `text.replaceIf`.
- New case: one browser goes offline, both insert into the same title while the other is online,
  then reconnect; both cards show both insertions and both headers read "Synced".

## Tests

Shared-client Vitest (`packages/shared-client/src/shared-adapter.test.ts`):

- `:223` "two adapters from one baseline merge text in either commit order" (both orders).
- `:255` "an anchor keeps its place across a remote insert before it".
- `:279` "a reload with pending text.edit resends one transaction".
- `:310` "a rejected edit restores the baseline and keeps the typed text as a draft".
- `:338` "without richTextMerge the binding still submits text.replaceIf".

Shared-server Playwright (all 18 pass, including the S4 cases):

- `:753` "two browsers edit one sticky title and converge" now sends `text.edit`.
- `:792` "an offline insert and a concurrent online insert merge after reconnect".

## Verification

`npm run check` in a copy of the working tree with TASK-74's in-progress files restored to `HEAD`
and the TASK-73 changes applied:

```text
$ npm run check
> npm run format:check && npm run lint && npm run typecheck && npm run test
...
 Test Files  98 passed (98)
      Tests  1232 passed (1232)
```

In the shared working tree, `npm run check` currently stops in lint on TASK-74 files
(`apps/demo/e2e/demo-example.ts`, `plugins/sequence/src/sequence-svg.ts`) and its test run includes
TASK-74's changing `apps/demo/src/examples/index.ts` and `plugins/sequence/src/index.ts`. Those files
are outside TASK-73's write directories; scoped checks pass:

```text
$ npx vitest run packages/shared-client/src
 Test Files  2 passed (2)
      Tests  70 passed (70)
$ npm run typecheck
# all workspaces pass
$ npm run e2e:shared -w @blanco/demo
 18 passed
```

## Mutation evidence

Each mutation was applied in a disposable copy outside the repository; the command above passed on
the unmutated copy and failed as shown.

| Guarantee                    | Mutation                                                          | Failing test                                                   |
| ---------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------- |
| `text.edit` when declared    | never take the merge branch in `TextBinding.replace`              | two adapters from one baseline merge text                      |
| Relative anchors             | encode the index byte instead of `Y.encodeRelativePosition`       | an anchor keeps its place across a remote insert               |
| Pending reload resends once  | skip pending `text.edit` records in `restorePending`              | a reload with pending text.edit resends one transaction        |
| Rejected edit leaves a draft | isolate with `texts: []` instead of the captured field text       | a rejected edit restores the baseline and keeps the typed text |
| Fallback uses `replaceIf`    | always add `richTextMerge` in `negotiate`                         | without richTextMerge the binding still submits text.replaceIf |
| Authority accepts the edit   | remove `textEngine` from the testing authority's `runTransaction` | two adapters from one baseline merge text                      |

## Not verified

Physical devices and hardware IME composition were not exercised. The IME and focus checks use
synthetic composition events on desktop, as before.

## Scratch files

No scratch copies remain in the repository. The mutation and clean-check copies and their
temporary paths were removed after this report.
