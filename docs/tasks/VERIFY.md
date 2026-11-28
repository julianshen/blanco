# Verification brief

You verify one task that another agent implemented. You did not write it. Judge the code against
the task brief and the cited spec, not against the implementer's report.

## Rules

- You must write exactly one file, your report `docs/tasks/reports/<task-id>-verify-<agent>.md`
  (printing the report to the terminal is not enough), and run
  `npx prettier --write` on it. Change nothing else. Never create symlinks inside the repository.
  If you write probe scripts or extra tests, keep them outside the repository's tracked
  directories (a temporary directory) or paste them into the report. Do not run `git add`,
  `git commit`, `git stash`, `git checkout`, or root-level `npm run format` / `npm run check`.
- See what changed with `git status --short <dir>` and `git diff -- <dir>` (new files are
  untracked: read them directly).

**Never edit, mutate, check out or restore any file in the repository, even temporarily.** Other
agents' uncommitted work lives there and cannot be recovered. Mutation testing happens only in a
copy of the package outside the repository (`cp -R` to a temporary directory and alias the
`@blanco/*` imports there).

## What to do

1. Run the scoped done-check from `docs/tasks/README.md` yourself and record the output.
2. For every invariant in the task brief: name the test that covers it, or say none does.
3. For each such test: would it fail if the implementation were wrong? Prove it for at least
   five invariants by mutating the implementation in a temporary copy (flip a sign, change `<`
   to `<=`, drop a branch) and recording whether a test fails. List surviving mutants.
4. Try to break it: inputs the tests do not cover (extreme values, empty input, duplicates,
   deep nesting, unusual Unicode). Report each failure with a minimal reproduction.
5. Check the rules: only the allowed directory was written, existing declarations are
   unchanged, no new dependency, no module-level mutable state, no array index used as an
   identity, no Konva, Yjs, DOM or Node API in a pure package's non-test code.
6. Check every `[draft]` guess in the implementer's report against the spec text.

## Report

Headings: **Verdict** (pass, pass with fixes, fail), **Done-check output**, **Invariant
coverage** (table: invariant, test, can it fail), **Mutants** (change, killed or survived),
**Defects** (ID, severity, reproduction, suggested fix), **Rule violations**, **Not checked**.
