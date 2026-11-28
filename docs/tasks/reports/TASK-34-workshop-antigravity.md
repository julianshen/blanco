# TASK-34 U-02 Workshop & dot voting UI report

## Files

- `plugins/workshop/package.json`: declared `@blanco/theme`, `react` peerDependency, and React/dom devDependencies matching `@blanco/plugin-kanban`.
- `plugins/workshop/src/index.ts`: exported `createWorkshopPlugin`, `workshopPlugin` (`PresentationPlugin`), `WorkshopBoardSurface`, `WorkshopStickyInspector`, and `WorkshopRoundInspector`; registered `workshopShapes`, `createWorkshopRules()`, `blanco.workshop.vote` command, shape views, and inspector/sheet panels (`blanco.workshop.sticky-panel`, `blanco.workshop.round-panel`).
- `plugins/workshop/src/workshop-data.ts`: pure helpers for themes, stickies, voting rounds, candidates, actor vote counts, remaining points, local practice status, and command inputs.
- `plugins/workshop/src/scene-hooks.ts`: React `useSyncExternalStore` hooks (`useScene`, `useView`, `useStatus`).
- `plugins/workshop/src/views.tsx`: shape views (`WorkshopThemeView`, `WorkshopStickyView`, `WorkshopRoundView`, `WorkshopCandidateView`) pairing vote/status/local-practice indicators with text labels.
- `plugins/workshop/src/styles.ts`: accessible target sizes and `:focus-visible` ring styles.
- `plugins/workshop/src/inspector.tsx`: `WorkshopStickyInspector` and `WorkshopRoundInspector` (shared by desktop sidebar and phone sheet) editing writable `body`, `themeId`, `budgetPerMember`, `localPractice`, candidate membership, `End round`, and `+1 vote` / `Retract vote` with `Points remaining` display and explicit `Local practice round` prompt when `sharedVoting` is absent.
- `plugins/workshop/src/workshop-surface.tsx`: `WorkshopBoardSurface` rendering themes, idea cards with vote badges and `+1`/`-1` vote controls, the voting round header with `Points remaining` and `Local practice round` badge, facilitator `End round` button, and drag-between-themes preview (`Escape` cancels, release commits one `core.field.set` transaction).
- `plugins/workshop/src/workshop-ui.test.tsx`: jsdom unit tests covering missing `sharedVoting` -> `Start local practice round`, `+1 vote` / `Retract vote` remaining-points updates, budget exhaustion disabling `+1`, non-drag `Theme` edit, and `End round`.
- `apps/demo/e2e/workshop.html`, `apps/demo/e2e/workshop-page.tsx`, `apps/demo/e2e/workshop.test.ts`: Playwright E2E page and test covering local practice round voting, remaining points, theme drag, and `End round`; screenshot saved to `.claude/evidence/TASK-34-workshop/workshop-board.png`.

## Exports

- `createWorkshopPlugin()`, `workshopPlugin` (`plugins/workshop/src/index.ts`)
- `WorkshopBoardSurface` (`plugins/workshop/src/workshop-surface.tsx`)
- `WorkshopStickyInspector`, `WorkshopRoundInspector` (`plugins/workshop/src/inspector.tsx`)

## Commands

- `npx vitest run plugins/workshop/src` — `3` test files, `16` tests passed (`namespace.test.ts`: 5, `rules.test.ts`: 10, `workshop-ui.test.tsx`: 1).
- `npm run typecheck -w @blanco/plugin-workshop` — Exit 0.
- `npx eslint plugins/workshop/src apps/demo/e2e/workshop-page.tsx apps/demo/e2e/workshop.test.ts --max-warnings 0` — Exit 0.
- `npx prettier --check plugins/workshop/src apps/demo/e2e/workshop-page.tsx apps/demo/e2e/workshop.test.ts apps/demo/e2e/workshop.html docs/tasks/reports/TASK-34-workshop-antigravity.md` — Exit 0.
- `npm run e2e -w @blanco/demo -- e2e/workshop.test.ts` — `1 passed (1.4s)` in Chromium.

## Guesses

- `[draft]` `WorkshopBoardSurface` renders themes and idea cards using HTML/CSS grid layout (mirroring `KanbanBoardSurface`) while registering `WorkshopThemeView`, `WorkshopStickyView`, `WorkshopRoundView`, and `WorkshopCandidateView` on `registry.registerView`.

## Contract problems

- None.

## Not verified

- Multi-device concurrent voting with `sharedVoting` capability and non-Chromium browsers.
