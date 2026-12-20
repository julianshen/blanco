# TASK-174 report: test follow-ups from TASK-172

Status: PARTIAL. All three test changes are in place. `npm run check` passes, but the three full browser-suite commands cannot launch Chromium in this worktree's macOS shell (`bootstrap_check_in ... unknown error code (141)`). Focused browser evidence for item 1 was obtained with a temporary `--single-process` launch config outside the repository, and the mutation check failed as required.

Tested SHA: `efc39e752ea11fd2de37e4099ca9290929a94fc6`.

## Changes

- `apps/demo/e2e/offline.test.ts:310` asserts the R5-H start-page gap with `size.space["2"]` from `@blanco/theme`.
- The same test now names the viewport in its title (`start page at 390 × 844`) and sets it explicitly.
- `apps/demo/src/vitest-setup.config.ts` owns the shared `scrollIntoView` mock; `apps/demo/src/export-dialog.test.tsx` imports it and no longer defines a local copy.
- `apps/demo/vitest.config.mjs` creates the demo Vitest project, `vitest.config.js` wires it and excludes `apps/demo/**` from the workspace project, and `apps/demo/package.json` declares `vitest`.

No app behaviour or rendering changed. No production source file was modified; no screenshot or visual comparison is required for these test-only changes.

## Evidence

### Item 1: theme gap assertion

Focused browser pass with the temporary single-process launch config:

```text
1 passed (4.3s)
```

Log: `/tmp/blanco-task174-evidence/offline-focus-single-process2.log`

Mutation: changed `marginInlineStart: size.space["2"]` to `size.space["3"]` in `apps/demo/src/offline-status.tsx`, then reverted it. The focused test failed:

```text
Expected: 8
Received: 12
```

Log: `/tmp/blanco-task174-evidence/mutant-gap.log`

### Item 2: explicit viewport

The focused pass above ran the test titled `R5-H: apply a waiting update from the start page at 390 × 844` with the viewport set to 390 × 844. The title and setup are visible in `apps/demo/e2e/offline.test.ts:277`.

### Item 3: shared scroll stub

Focused demo unit run:

```text
Test Files  1 passed (1)
Tests       3 passed (3)
```

Log: `/tmp/blanco-task174-evidence/units-focused.log`

All demo unit tests and the full gate pass:

```text
Test Files  199 passed (199)
Tests       1797 passed (1797)
```

Log: `/tmp/blanco-task174-evidence/check.log`

`npm run check` needed `NODE_OPTIONS=--max-old-space-size=8192` on this host because plain ESLint hit V8's default heap limit while other agents were using the machine. No timeout, retry, skip, or fixme was added.

## Full browser suites

Ports 4173 and 4174 were free before each suite. No retries were used. The exact required commands all failed before any app assertion because Chromium could not register its Mach port in this sandbox:

- `npm run e2e -w apps/demo`: `633 failed`, `1 passed` — `/tmp/blanco-task174-evidence/e2e-default.log`
- `npm run e2e:shared -w apps/demo`: `37 failed` — `/tmp/blanco-task174-evidence/e2e-shared.log`
- `npm run e2e:offline -w apps/demo`: `11 failed` — `/tmp/blanco-task174-evidence/e2e-offline-exact.log`

Representative error:

```text
FATAL:base/apple/mach_port_rendezvous_mac.cc:159 Check failed: kr == KERN_SUCCESS.
bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer.<pid>: unknown error code (141)
```

The temporary single-process workaround was used only outside the repository. It was unstable for a whole suite (`6 passed`, `5 failed` from browser crashes), so it is not presented as a full-suite pass. WebKit, system Chrome, headed Chromium, and a nested Seatbelt profile also failed to launch in this shell; their logs are in `/tmp/blanco-task174-evidence/`.
