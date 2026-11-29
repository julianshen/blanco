# TASK-45 presence UI

Implemented the presence UI supported by the current public contracts. Each provider publishes its device, committed selection, world cursor, and focused field using an opaque binding anchor. It deduplicates unchanged values, suppresses drag-preview updates, freezes the advertised anchor at composition start, and clears presence on unmount.

Header avatars show names or initials and use the theme palette in join order. Desktop shows four avatars and phone shows two, followed by the overflow count. Selecting a member shows their name and device. Remote cursors, selection outlines and canvas text-edit indicators use a separate non-listening Konva layer. Presence-only frames bypass scene planning and index preparation. Bound DOM fields show the remote name and device without replacing or refocusing the input.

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
- `docs/tasks/reports/TASK-45-codex.md`

## Exports

- `StagePresence`, `StagePresenceMember`, and `PresenceColor` add an optional renderer input to `StageOptions`. The input contains plain model values and semantic theme tokens. Its subscription schedules the presence layer alone.
- Internal React helpers provide per-view publishing, member presentation, avatars and field markers. Internal Konva drawing consumes the existing scene index.

## Commands

| Command                                                                                                                   | Observed result                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| First focused Vitest run for publishing, avatars, IME and the Konva layer                                                 | Five failing tests before implementation.                                                                                                                                                                                                                                            |
| `npx vitest run packages/react/src packages/konva/src`                                                                    | 20 files passed, 99 tests passed.                                                                                                                                                                                                                                                    |
| `npm run typecheck -w @blanco/react -w @blanco/konva -w @blanco/demo`                                                     | Exit 0 in all three workspaces.                                                                                                                                                                                                                                                      |
| `npx eslint packages/react packages/konva --max-warnings 0`                                                               | Exit 0, no output.                                                                                                                                                                                                                                                                   |
| `npx prettier --check packages/react packages/konva`                                                                      | All matched files use Prettier code style.                                                                                                                                                                                                                                           |
| `npm run e2e -w @blanco/demo -- --config playwright.presence.config.mjs e2e/presence-smoke.test.ts` in the temporary copy | 2 passed. This UI-only probe connected two local sessions with a test-local presence port. It verified overlay painting and clearing on unmount, byte-identical SVG and PNG before and during remote presence, two 44 px avatar targets at 390 × 844, and an axe scan of the header. |

## Guesses

- **[draft] Device** follows the existing phone/tablet viewport breakpoints. An active member's colour remains stable as other members leave, and a later rejoin takes the next join-order colour.
- **[draft] Shared field indicators** use the earliest active editor's colour when several people edit the same DOM field and list all names and devices. The canvas marks the owning object because the renderer's spatial index has object bounds rather than individual field bounds.

## Contract problems

- **TASK45-C01 — Follow needs remote camera data.** `PresenceValue` exposes a world cursor and an ID for the member being followed. It has no camera zoom or offset. Cursor position cannot identify another member's view, and the declared browser transport carries the existing presence value. Follow, the Following indicator, and the pan/Esc Follow tests are pending a declared camera signal. [PresenceValue](../../../packages/model/src/wire.ts) · [Follow screen behavior](../../design/screens.md#collabpresence)
- **TASK45-C02 — The requested Playwright fixture needs a public fake authority.** The package exports only its root entry, and that entry does not export `createAuthority` from testing support. The requested `apps/demo/e2e/presence.html` fixture and real shared-adapter replay are pending that export. The temporary UI-only probe used a presence-port double. [Shared package exports](../../../packages/shared-client/package.json) · [Shared entry point](../../../packages/shared-client/src/index.ts)
- **TASK45-C03 — Late subscribers have no current member snapshot.** The port exposes only `subscribe`. The current shared implementation registers a callback without replaying members already received. A provider attached after initial presence delivery therefore waits for another update. An initial subscription emission or a read port would make the initial member list reliable. [PresencePort](../../../packages/session/src/contracts.ts)

## Not verified

Touch, real IME and physical devices were not verified. The IME test used synthetic composition events. The browser smoke fixture used a test-local presence port and separate sessions. Follow and the requested shared-authority browser fixture remain pending the contracts above.
