# TASK-45 presence UI

Each BoardProvider publishes its device, committed selection, world cursor, focused field using an opaque binding anchor, and the centre and zoom of its mounted canvas. It deduplicates unchanged values, suppresses drag-preview updates, freezes the advertised anchor at composition start, and clears presence on unmount.

Header avatars use the theme palette in join order and show names or initials. Desktop shows four avatars and phone shows two, followed by the overflow count. Selecting a member offers Follow when the member advertises a view. The follower keeps the same world centre and zoom in its own viewport, including after a resize. A local camera change, Escape, Stop, or the followed member leaving ends Follow.

Remote cursors, selection outlines and canvas text-edit indicators use a separate non-listening Konva layer. Ordinary presence-only changes bypass scene planning and availability. An active Follow change moves the camera and redraws the local view. Bound DOM fields show the remote name and device without replacing or refocusing the input.

The real shared-session browser fixture also exposed a Canvas integration bug. The old display wrapper spread the session object, dropping prototype methods from the class-based shared session. It now delegates to the original session, preserving those methods while masking only the painted text during local editing.

## Files

- `packages/react/src/board-provider.tsx`
- `packages/react/src/board-chrome.tsx`
- `packages/react/src/board.tsx`
- `packages/react/src/bound-text.ts`
- `packages/react/src/panels.tsx`
- `packages/react/src/text-input.ts`
- `packages/react/src/presence.ts`
- `packages/react/src/presence-ui.tsx`
- `packages/react/src/remote-field.ts`
- `packages/react/src/presence.test.tsx`
- `packages/konva/src/index.ts`
- `packages/konva/src/presence-overlay.ts`
- `packages/konva/src/stage.ts`
- `packages/konva/src/stage-cache.test.ts`
- `packages/shared-client/package.json`
- `packages/shared-client/src/presence.ts`
- `packages/shared-client/src/shared-adapter.test.ts`
- `packages/shared-client/src/testing/authority.ts`
- `packages/shared-client/src/websocket.ts`
- `packages/shared-client/src/websocket.test.ts`
- `apps/demo/e2e/presence.html`
- `apps/demo/e2e/presence-page.tsx`
- `apps/demo/e2e/presence.test.ts`
- `docs/tasks/reports/TASK-45-codex.md`

## Exports

- `StagePresence`, `StagePresenceMember`, and `PresenceColor` add an optional renderer input that contains model values and semantic theme tokens. Its subscription schedules only the presence layer.
- `StageOptions.onViewport` reports the actual canvas size to its owning view so outgoing centres and incoming Follow transforms use the right viewport.
- The public `@blanco/shared-client/testing` subpath exports `createAuthority`. It provides an in-memory transport that relays presence, replays current peer values on join, and clears them on disconnect. The new import is confined to the demo e2e fixture.
- The existing presence port now synchronously emits the current member list to new subscribers.

## Commands

| Command                                                                                                                           | Observed result                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First targeted tests for presence UI, then camera geometry and late subscription after the rulings                                | Five failures before the first implementation and three failures before the follow-up.                                                                                                                                                                               |
| `npx vitest run packages/react/src packages/konva/src packages/shared-client/src`                                                 | 22 files passed, 149 tests passed.                                                                                                                                                                                                                                   |
| `npm run typecheck -w @blanco/react -w @blanco/konva -w @blanco/shared-client -w @blanco/demo`                                    | Exit 0 in all four workspaces.                                                                                                                                                                                                                                       |
| `npx eslint packages/react packages/konva packages/shared-client --max-warnings 0`                                                | Exit 0, no output.                                                                                                                                                                                                                                                   |
| `npx eslint apps/demo/e2e/presence-page.tsx apps/demo/e2e/presence.test.ts --max-warnings 0`                                      | One `blanco/boundaries` error on the public testing import. The same command passed in a temporary copy with the exact demo allowlist entry added.                                                                                                                   |
| `npx prettier --check packages/react packages/konva packages/shared-client apps/demo/e2e/presence*`                               | All matched files use Prettier code style.                                                                                                                                                                                                                           |
| `npm run e2e -w @blanco/demo -- --config playwright.presence.config.mjs e2e/presence.test.ts --timeout=12000` in a temporary copy | 3 passed in 4.3 s. The config copy used free port 4178. Tests covered shared-session overlays and cleanup, byte-identical SVG and PNG, two 44 px targets and header axe at 390 × 844, and Follow between different viewport widths with pan and Escape cancellation. |

## Guesses

- **[draft] Device and palette.** Device follows the existing viewport breakpoints. An active member keeps their colour when others leave. A later rejoin takes the next join-order colour.
- **[draft] Shared field indicators.** A DOM field edited by several people uses the earliest active editor's colour and lists all names and devices. The canvas marks the owning object because the renderer's spatial index has object bounds.
- **[draft] Follow application.** The provider owns the follow target and publishes it on the wire. It uses the existing view-only pan and zoom commands, so viewers can follow. `Editor.view().following` itself is unchanged, and the underlying pan and zoom commands retain their existing Previous view bookkeeping. An editor-owned follow command would require additional editor write scope.

## Contract problems

- **TASK45-C01 implemented.** View bounds are published as the declared centre and zoom. The browser transport ignores malformed view geometry, and local viewport differences are accounted for in the Follow transform.
- **TASK45-C02 implemented at runtime.** The public testing export resolves and the browser fixture runs. The cross-package lint rule still requires an exact demo allowlist entry for this subpath, even though the export is declared. Adding `${SHARED}/testing` in the demo's allowlist was verified in the temporary copy. The workspace policy was left untouched pending scope approval. [Boundary implementation](../../../tools/eslint/boundaries.js) · [Demo allowlist](../../../tools/eslint/policy.js)
- **TASK45-C03 implemented.** Each new subscriber receives exactly one synchronous snapshot of the current other members and then gets the following changes.

## Not verified

Touch, real IME and physical devices were not verified. Unit composition tests used synthetic events. Browser tests used Chromium and the public in-memory authority with the real shared adapter. They did not exercise a production authority.

## Fixes

- **TASK45-01.** The React presence receiver trims each incoming display name and falls back to the actor ID for an empty result. Avatars, canvas tags, and remote field labels share that value. The regression cases cover empty, whitespace-only, and padded names. They assert a visible avatar initial, its accessible name and title, the field label, and the member name supplied to the stage.
- **TASK45-02.** Removing the Canvas publishes presence without a view even when Follow is active. The provider retains the follow target. Further peer updates leave the view absent until a Canvas reports its viewport again, at which point it follows the peer's latest view. The regression removes and remounts the Canvas while keeping the provider alive.
- **Failing tests first.** All four parameterized cases failed before the fixes. The name cases found missing accessible names or a padded title, and the Canvas case found the old centre and zoom in the last publication.

| Command                                                                                                                                           | Result                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `npx vitest run packages/react/src packages/konva/src packages/shared-client/src`                                                                 | 22 files and 153 tests passed on rerun. The first run missed the existing Konva image test's second frame within its 50 ms wait. |
| `npm run typecheck -w @blanco/react -w @blanco/konva -w @blanco/shared-client -w @blanco/demo`                                                    | All four projects exited 0.                                                                                                      |
| `npx eslint packages/react packages/konva packages/shared-client apps/demo/e2e/presence-page.tsx apps/demo/e2e/presence.test.ts --max-warnings 0` | Exit 0, no diagnostics.                                                                                                          |
| `npx prettier --check packages/react packages/konva packages/shared-client apps/demo/e2e/presence* docs/tasks/reports/TASK-45-codex.md`           | All matched files use Prettier code style.                                                                                       |
| `npm run e2e -w @blanco/demo -- e2e/presence.test.ts --timeout=12000`                                                                             | 3 passed in 4.5 seconds in Chromium from a temporary copy. The demo's testing import used the committed allowlist entry.         |

Physical devices, touch, and real IME were outside these checks.
