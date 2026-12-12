# TASK-156 — Export contrast and canvas keyboard focus

Tested commit `74b70bc6a7acdc141d4727fd004c498a0a757b51`. The comparison used product base `56fc176` and PR #28 at `8ca972f`. [CI run 48979577780](https://github.com/julianshen/blanco/actions/runs/48979577780) reported the primary Export button and a rectangle count of three after Delete.

## Causes and fixes

- **Export.** A blank board has no exportable content. Its asynchronous preview completes with “Export scope is empty”. On the base, Download stays disabled. PR #28 enables Download once the preview error is known so the user can request the original problem. Holding its real transition at 25% made axe report the exact CI selector at 1.5:1. The identical probe with the fix returned no violations. See `contrast-axe-before.log` and `contrast-axe-after.log`. An enabled primary button has white text on purple. Its disabled state has secondary text on the panel. Chromium interpolated both colours. Sampling the actual transition by choosing an editable file on the base yielded 5.72:1 when disabled, 1.51:1 a quarter of the way through, 3.91:1 halfway through and 5.94:1 when enabled. The button now switches the colour pair together and retains its shadow transition. The scan waits for the blank-board error and for the dialog and its descendants to finish animating. It still includes Download and every original WCAG rule.
- **Keyboard.** Choosing Rectangle returns focus to the stage immediately. Radix also dispatches a deferred menu-unmount autofocus event. When that event landed after Enter opened the rectangle’s label editor, it focused the stage again. The textarea’s blur handler closed the editor. Escape then cleared the selection, and Delete correctly had no target. Holding just that unmount callback until the textarea received focus reproduced the sequence. The original test also failed naturally at line 94 on the base. PR #28’s selection-bar layout effect resets its action menu and does not control keyboard focus. The close handler now restores the stage only if focus has fallen back to the document body. The browser test waits for the editor before Escape, and for the rectangle’s ID and stage focus before Delete. Both original node-count assertions remain.
- Both new unit cases failed before the product changes. The focus test waits for the actual deferred event and checks that the next editor retains focus. The contrast test exercises the enabled transition of a real primary button. The CI artifact captured the final state and rule violation, without a timestamped focus or computed-colour trace.

## Repeated browser checks

Both tests ran with `--repeat-each=30 --retries=0`. The loaded runs used one Playwright worker pinned to CPUs 0–3, sharing those CPUs with a busy process. The normal baseline used three workers. The other normal runs used two workers on CPUs 4–15. The PR-fixed runs applied the tested source and test delta over the PR code. Each log begins with the checkout SHA and the PR-fixed logs also identify the applied commit.

| Revision | Load   |   axe | Keyboard | Log                   |
| -------- | ------ | ----: | -------: | --------------------- |
| base     | normal | 30/30 |    29/30 | `base-normal.log`     |
| base     | cpu    | 30/30 |    30/30 | `base-cpu.log`        |
| pr       | normal | 30/30 |    30/30 | `pr-normal.log`       |
| pr       | cpu    | 30/30 |    30/30 | `pr-cpu.log`          |
| pr-fixed | normal | 30/30 |    30/30 | `pr-fixed-normal.log` |
| pr-fixed | cpu    | 30/30 |    30/30 | `pr-fixed-cpu.log`    |
| fixed    | normal | 30/30 |    30/30 | `fixed-normal.log`    |
| fixed    | cpu    | 30/30 |    30/30 | `fixed-cpu.log`       |

## Full gate on friday

The full suites used configured workers and zero retries. [Logs and diagnostic probes](/tmp/blanco-task156-evidence/final/).

| Command                              | Tests passed | Log               |
| ------------------------------------ | -----------: | ----------------- |
| `VITEST_MAX_WORKERS=3 npm run check` |         1758 | `check.log`       |
| `npm run e2e -w apps/demo`           |          557 | `e2e.log`         |
| `npm run e2e:shared -w apps/demo`    |           36 | `e2e-shared.log`  |
| `npm run e2e:offline -w apps/demo`   |            4 | `e2e-offline.log` |
