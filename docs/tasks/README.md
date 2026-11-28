# Implementation tasks

Implementation is done by agents working from the briefs in this directory. The coordinator
writes the briefs, decides contract questions and reviews the result. A separate agent verifies
each task. Frontend comes first (R-22): every workspace except `apps/server` and `apps/worker`.

## Rules for every task

Read `CLAUDE.md` first. Then:

1. **Write only inside the directory your brief names.** Several agents share this working tree.
   Do not edit, format, move or delete anything else. Do not run `npm run format` or `npm run
check` at the root. Do not run `git add`, `git commit`, `git stash` or `git checkout`.
2. **Do not change a declaration that already exists** in `packages/*/src/contracts.ts`,
   `packages/model/src/{scene,wire,http,result}.ts` or `packages/local/src/store.ts`, and do not
   change schemas, docs or `tools/`. If a declaration looks wrong or is missing something you
   need, write that under "Contract problems" in your report and work around it without guessing.
   You may add new exports in new files of your package.
3. **No new dependencies** unless the brief names one.
4. **Test first.** Every invariant listed in the brief becomes at least one test whose name
   starts with the requirement ID given, for example `it("arch p5: ...")`. Tests live next to the
   code as `src/*.test.ts`. A test must be able to fail: no assertion that only repeats the
   implementation.
5. **Never guess a requirement.** If the brief and the cited spec do not settle something, pick
   the narrowest behaviour, tag the export `[draft]` in its doc comment, and list it under
   "Guesses".
6. **No module-level mutable state.** No comments that excuse a shortcut. Lint and type
   suppressions are switched off and have no effect.
7. **Done-check, scoped to your package:**
   `npx vitest run <dir>`, `npm run typecheck -w <package>`, `npx eslint <dir> --max-warnings 0`,
   `npx prettier --check <dir>` (use `npx prettier --write <dir>` on your directory only).

## Report

Write `docs/tasks/reports/<task-id>-<agent>.md` (the one file you may write outside your
directory) and run `npx prettier --write` on it. Use these headings:

- **Files:** each file written, one line each.
- **Exports:** each new export and the invariant it serves.
- **Commands:** each done-check command and its last lines of output.
- **Guesses:** each `[draft]` choice and what would settle it.
- **Contract problems:** declarations you think are wrong or incomplete.
- **Not verified:** anything the tests do not prove.

## Tasks

| ID      | Package               | Brief                                                      | Status      |
| ------- | --------------------- | ---------------------------------------------------------- | ----------- |
| TASK-01 | `packages/model`      | [TASK-01-model.md](TASK-01-model.md)                       | committed   |
| TASK-02 | `packages/geometry`   | [TASK-02-geometry.md](TASK-02-geometry.md)                 | committed   |
| TASK-03 | `packages/model`      | [TASK-03-apply.md](TASK-03-apply.md)                       | committed   |
| TASK-04 | `packages/rules`      | [TASK-04-rules.md](TASK-04-rules.md)                       | committed   |
| TASK-05 | `packages/session`    | [TASK-05-session-contract.md](TASK-05-session-contract.md) | committed   |
| TASK-06 | `packages/local`      | [TASK-06-local-core.md](TASK-06-local-core.md)             | committed   |
| TASK-07 | `packages/editor`     | [TASK-07-editor-core.md](TASK-07-editor-core.md)           | committed   |
| TASK-08 | `packages/rules/core` | [TASK-08-core-shapes.md](TASK-08-core-shapes.md)           | committed   |
| TASK-09 | `packages/theme`      | [TASK-09-theme.md](TASK-09-theme.md)                       | committed   |
| TASK-10 | `packages/local`      | [TASK-10-indexeddb.md](TASK-10-indexeddb.md)               | fixing      |
| TASK-11 | `packages/editor`     | [TASK-11-core-commands.md](TASK-11-core-commands.md)       | in progress |
