# TASK-34 U-06 UML Sequence Diagram UI — Implementation Report

## Summary

Implemented the U-06 UML sequence diagram presentation plugin in `plugins/sequence/` (outside `src/rules/`) using PaintPort (`ShapePainter` via `registry.registerPainter` on `<Board.Canvas />`), along with a shared desktop/phone `SequenceInspector` panel, jsdom unit tests, and a Playwright E2E page and test under `apps/demo/e2e/`.

## Changes

- [package.json](file:///Users/julianshen/prj/blanco/plugins/sequence/package.json): Added `@blanco/theme` dependency, `react` peerDependency, and React devDependencies for UI components and jsdom tests.
- [seq-data.ts](file:///Users/julianshen/prj/blanco/plugins/sequence/src/seq-data.ts): Pure helpers for U-06 type constants, timeline-ordered event sorting (`eventsOf`), participant/fragment sorting, label/kind formatting, `core.field.set` / `blanco.sequence.reorder` command inputs, and editability checks (`canEdit`).
- [scene-hooks.ts](file:///Users/julianshen/prj/blanco/plugins/sequence/src/scene-hooks.ts): Reactive subscriptions to `editor.session` (`useScene`, `useView`, `useStatus`).
- [styles.ts](file:///Users/julianshen/prj/blanco/plugins/sequence/src/styles.ts): Shared control styles enforcing 44 px minimum touch targets and `:focus-visible` ring styling.
- [painters.ts](file:///Users/julianshen/prj/blanco/plugins/sequence/src/painters.ts): PaintPort `ShapePainter` implementations (`paintParticipant`, `paintActivation`, `paintFragment`, `paintEvent`) rendered directly on `<Board.Canvas />` without any React overlay.
- [inspector.tsx](file:///Users/julianshen/prj/blanco/plugins/sequence/src/inspector.tsx): Shared `SequenceInspector` (`sidebar` + `sheet`) for editing `Participant`, `Fragment`, and `Event` (`Call`, `Kind`, `Source`, `Target`, `Fragment`), `Move up` / `Move down` reordering via `blanco.sequence.reorder`, object-bound `Confirm branch impact` confirmation when moving an event out of a fragment branch, keyed text inputs (`${node.id}:${field}`), and the phone/sidebar `Events` list with `Add event`.
- [index.ts](file:///Users/julianshen/prj/blanco/plugins/sequence/src/index.ts): `createSequencePlugin` and `sequencePlugin` registering `sequenceShapes`, `createSequenceRules()`, `blanco.sequence.reorder`, all four `ShapePainter`s via `registry.registerPainter`, and the `blanco.sequence.details` panel (`sidebar` + `sheet`).
- [sequence-ui.test.tsx](file:///Users/julianshen/prj/blanco/plugins/sequence/src/sequence-ui.test.tsx): Jsdom tests verifying PaintPort painter registration, rejecting a linked return ordered before its call, branch-exit impact confirmation, keyed `Call` input switching across selections, and `Add event`.
- [sequence.html](file:///Users/julianshen/prj/blanco/apps/demo/e2e/sequence.html), [sequence-page.tsx](file:///Users/julianshen/prj/blanco/apps/demo/e2e/sequence-page.tsx), [sequence.test.ts](file:///Users/julianshen/prj/blanco/apps/demo/e2e/sequence.test.ts): Playwright E2E harness mounting `<Board.Canvas />` + `<Board.Inspector />` on the `Saved Routes` fixture, verifying canvas PaintPort rendering, participant drag preserving `POST /favorites` source (`App`) and target (`API`), branch-exit confirmation, and linked-return ordering rejection.

## Verification

- `npx prettier --check` on all touched files
- `npx vitest run plugins/sequence/src`
- `npm run typecheck -w @blanco/plugin-sequence`
- `npx eslint plugins/sequence/src apps/demo/e2e/sequence-page.tsx apps/demo/e2e/sequence.test.ts --max-warnings 0`
- `npm run e2e -w @blanco/demo -- e2e/sequence.test.ts`
- Screenshot evidence: `.claude/evidence/TASK-34-sequence/sequence-board.png`
