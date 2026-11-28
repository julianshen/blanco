# TASK-15 BoardProvider and hooks report

## Files

- `packages/react/package.json`: added devDependencies `@testing-library/react`, `jsdom`, `react`, `react-dom` (package-local only).
- `packages/react/src/board-provider.tsx`: `BoardProvider`, `ShapeStore`/shape subscription store, role narrowing helper, problem reporting helpers.
- `packages/react/src/hooks.ts`: `useEditor`, `useSelection`, `useShape`, `useCommand` hooks.
- `packages/react/src/index.ts`: exports new public hooks/provider helpers.
- `packages/react/src/react.test.tsx`: jsdom tests for D-05, arch p4/p8/p11, role narrowing.
- `packages/react/src/test-fake-session.ts`: local test fake session/node/scene helpers for react package tests (avoids cross-package test import boundary).

## Exports

- `BoardProvider` (`board-provider.tsx`): creates one editor per mount via `createEditor(session,{plugins,newId})`, default `newId=crypto.randomUUID()`, disposes editor+shape store on unmount/recreate; never closes session (arch p4, D-05).
- `useEditor` (`hooks.ts`): returns nearest provider editor (product p13/arch p8).
- `useSelection` (`hooks.ts`): subscribes to view selection via `useSyncExternalStore`, rerenders only when selection content changes (arch p8).
- `useShape` (`hooks.ts`): subscribes to one node by id through per-id `ShapeStore`; stable reference while unchanged and isolated from unrelated node changes (arch p8).
- `useCommand` (`hooks.ts`, `[draft]`): returns `(input,source)=>Result<CommandOutcome>`; reports failures to `onProblem`; enforces provider role narrowing (arch p11).
- `canWriteWithRole` (`board-provider.tsx`, `[draft]`): computes effective role as min(session role, provider role) and never raises permissions.

## Commands

- `npm install` (repo root, after package-local devDependency add): PASS; added 50 packages, 0 vulnerabilities.
- `npx vitest run packages/react/src`: PASS; 1 file / 7 tests passed.
- `npm run typecheck -w @blanco/react`: PASS (`tsc --noEmit -p tsconfig.json`).
- `npx eslint packages/react/src --max-warnings 0`: PASS after fixes.
- `npx prettier --check packages/react/src`: PASS; ran `npx prettier --write packages/react/src` during fixes.

## Guesses

- `[draft] useCommand` view-command detection uses core view/select/group/tool command id prefixes/names to allow view commands when provider narrows editor session to viewer. Settled by explicit editor command classification or a dedicated editor API for "write vs view" command metadata.
- `[draft] ShapeStore` change handling caches node references and emits per-id listeners when node identity changes; for `affected` missing ids it falls back to scanning nodes. Settled by explicit session change contract for removed ids/affected semantics.
- `[draft] Role narrowing for `useCommand`returns`PERMISSION_DENIED`with requestId`react` before execute for narrowed write commands. Settled by editor/provider contract for narrowed-role command availability/problem shape.
- Recreate strategy: provider recreates editor when `session`, `plugins`, or `newId` identity changes; `theme/locale/strings/role/shortcuts/onProblem` updates do not recreate editor. Settled by product/SDK contract.

## Contract problems

- `packages/react/src/contracts.ts` includes `BoardComponents`/`Whiteboard`/presentation contracts not needed by TASK-15; no changes made per task rule.
- Editor has no public "is view command" / role-narrowed availability API. `useCommand` role narrowing needed a local view-command heuristic; a contract-level classification would avoid drift.
- No session/editor subscription gives removed node ids directly in all cases; shape store defensively checks cached ids.

## Not verified

- `Board.Canvas`, Toolbar, Inspector, ObjectList, `Whiteboard`, presentation registry (out of scope).
- Real browser/Playwright behavior, IME/touch/safe-area, keyboard/focus behavior (OD-11, desktop-only jsdom tests).
- Strict Mode single-live-editor invariant is covered indirectly (no leaked subscription/crash, session not closed, behavior stable) but not instrumented with internal editor instance counting.
- `useCommand` behavior for plugin-defined view-like commands under narrowed role; currently only core view/select/group/tool ids treated as view commands.

## Fixes

### 1. Editor role narrowing (arch p11)

- **Change**: `packages/editor/src/create-editor.ts` now accepts `options.role?: Role`, computes effective role as `min(session.role, options.role)`, and treats view as read-only based on effective role (or session read-only status). Availability and tool commit both use this narrowed read-only check, so provider role cannot raise permissions and write commands become unavailable.
- **Test**: Added `arch p11: role option narrows editor session and never raises it` in `packages/editor/src/commands.test.ts`.

### 2. BoardProvider passes role, drops heuristic

- **Change**: `packages/react/src/board-provider.tsx` passes `role` to `createEditor` and recreates editor when `role` identity changes. `packages/react/src/hooks.ts` `useCommand` now delegates to editor availability/execution and problem reporting; removed local view-command heuristic and role narrowing logic.
- **Regression**: Existing `packages/react/src/react.test.tsx` arch p11 case still passes with narrowed viewer blocking write command and owner-on-viewer-session not raising.

### Scoped done-checks

- `npx vitest run packages/react/src` — PASS, 1 file / 7 tests.
- `npm run typecheck -w @blanco/react` — PASS.
- `npx eslint packages/react/src --max-warnings 0` — PASS.
- `npx prettier --check packages/react/src` — PASS.
- `npx vitest run packages/editor/src/commands.test.ts` — PASS, 1 file / 4 tests.
- `npm run typecheck -w @blanco/editor` — PASS.
- `npx eslint packages/editor/src/create-editor.ts packages/editor/src/commands.test.ts --max-warnings 0` — PASS.
- `npx prettier --check packages/editor/src/create-editor.ts packages/editor/src/commands.test.ts` — PASS.

### Not verified

- No full `packages/editor` or repo-wide checks run; only scoped commands above.
- Symlink-rejection suite mentioned (`tools/repo/no-symlinks.test.js`) not run; no symlinks were created in repo during fixes.
