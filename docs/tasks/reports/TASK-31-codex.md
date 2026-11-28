# TASK-31 Ready offline and offline reopen

## Files

- `apps/demo/package.json` declares the PWA build dependency and the production Playwright command.
- `apps/demo/vite.config.mjs` generates a Workbox worker and precaches the build output.
- `apps/demo/src/offline-status.tsx` watches worker installation, activation and waiting updates.
- `apps/demo/src/offline-status.css` places the status alongside the demo header content.
- `apps/demo/src/start-page.tsx` mounts the status in the gallery header.
- `apps/demo/src/index.tsx` mounts the status beside the board header.
- `apps/demo/playwright.config.mjs` keeps the production tests out of the development suite.
- `apps/demo/playwright.offline.config.mjs` builds and serves the Playwright fixture via Vite preview.
- `apps/demo/e2e/offline.test.ts` verifies readiness, offline editing and reopen, and update activation.
- `docs/tasks/reports/TASK-31-codex.md` records the implementation and checks.

## Exports

- `OfflineStatus` registers the generated worker in production. It shows “Ready offline” when the
  registration has an activated worker, which follows completion of Workbox's precache installation.
  When another worker is waiting, it shows “Update available.” The current worker stays active
  until its last tab closes.
- `npm run e2e:offline -w @blanco/demo` runs the production browser tests. The preview build
  enables the demo's existing E2E board snapshot hook.

The production build precaches the HTML, styles and application JavaScript containing the demo
plugins. The glob also includes emitted font files. The demo currently uses system fonts.

## Commands

| Command                                                                                               | Result                                                                                  |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `npx vitest run apps/demo`                                                                            | 3 files, 3 tests passed                                                                 |
| `npm run typecheck -w @blanco/demo`                                                                   | Exit 0                                                                                  |
| `npx eslint apps/demo --max-warnings 0`                                                               | 2 `blanco/boundaries` errors on declared dev dependency imports in `vite.config.mjs`    |
| `npx prettier --check apps/demo`                                                                      | All matched files use Prettier code style                                               |
| `npm run build -w @blanco/demo`                                                                       | Workbox generated `dist/sw.js` with 3 precache entries                                  |
| `npm run e2e:offline -w @blanco/demo -- --repeat-each 3`                                              | 9 passed in Chromium                                                                    |
| `npm run e2e -w @blanco/demo -- --grep 'canvas, atomic drag\|reload stays writable\|storage refusal'` | 3 passed in a temporary copy on port 4176                                               |
| `npm ci --ignore-scripts --no-audit --no-fund` and `npm run build -w @blanco/demo`                    | Clean install and production build passed in a temporary copy with a refreshed lockfile |
| `git diff --check -- apps/demo`                                                                       | Exit 0                                                                                  |

The offline reopen test confirms that the second page's navigation response came from the service
worker. It compares the reopened sticky's full scene record with the record saved before closing
the first page. The waiting-update test holds two controlled tabs open, closes them in sequence,
and observes activation only after the second closes.

In a temporary copy, reporting readiness during installation failed the precache test. Enabling
`skipWaiting` failed the waiting-update test. Both mutations were confined to that copy.

## Guesses

- **[draft] Update notice.** “Update available” is informational. The browser activates the waiting
  worker after its older clients close.

## Contract problems

The repository's import boundary checks runtime and peer dependencies in build config files, so
ESLint rejects both `vite` and `vite-plugin-pwa` even though the demo declares them as dev
dependencies. A narrowly scoped build-config allowance requires a change outside `apps/demo/`.

The workspace install also requires a refresh of the root `package-lock.json`. The root
lockfile was outside the write scope. The verified lockfile candidate is in
`/tmp/blanco-task31-lock.nq9yuL/package-lock.json`.

## Not verified

The production browser checks ran in Chromium. The offline reopen case exercised a sticky in
IndexedDB. Image blobs were outside that case.
