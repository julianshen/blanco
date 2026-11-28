# TASK-25 Fixes Report (opencode)

## Scope

- Fixed TASK-25 inspector/object list defects in `packages/react/src/` only (no `contracts.ts` changes).
- Followed `docs/tasks/TASK-25-inspector.md` review ruling and addressed RV25-01..03, RV25-06..16.

## Fixes

- **RV25-01:** Pose fields keep invalid draft/error on blur; validation only on edited blur; no submit on invalid input. (`panels.tsx`, test in `inspector.test.tsx`)
- **RV25-02:** Untouched fractional rotation blur does not quantize/submit; rotation display precision increased; dirty tracking added. (`panels.tsx`, test)
- **RV25-03:** Pose submit now surfaces immediate submit rejection and async settlement failure next to field; prop field settlement errors also surfaced. (`panels.tsx`, test)
- **RV25-04 ruling:** Nodes with locked ancestors are shown read-only for pose edits with reason; lock/unlock remains available. Pose write path isolated behind `submitPose` `[draft]` for future switch to `core.node.setPose`. (`panels.tsx`, test)
- **RV25-06:** Custom presentation panels are not applied in read-only/viewer mode; default read-only inspector shown. (`panels.tsx`, test)
- **RV25-07:** Inspector text binding no longer auto-focuses on bind (`bindTextInput` `autofocus:false` option); preserves DOM identity and avoids focus stealing on remote field mount. (`text-input.ts`, `panels.tsx`)
- **RV25-08:** Unknown placeholder shows full raw node object (portable preserved data) read-only. (`panels.tsx`, test)
- **RV25-09:** Object list siblings sorted by `compareOrder` before traversal. (`panels.tsx`, test)
- **RV25-10:** Object list focus tracked by object id, not index; refs keyed by id; deterministic fallback when focused item removed. (`panels.tsx`)
- **RV25-11:** Presentation cleanups run with isolation; provider dispose always cleans shape store/editor even if cleanup throws. (`board-provider.tsx`, test)
- **RV25-12:** Inspector text fields use `parseTextKey` for stable node/part text addresses; malformed keys fall back to read-only. (`panels.tsx`)
- **RV25-13:** Writable scalar props include null; unsupported/command-only/computed/read-only non-scalar props shown as read-only status text. (`panels.tsx`)
- **RV25-14:** Empty numeric prop input rejected (no zero write); invalid boolean spelling rejected; field/settlement errors shown. (`panels.tsx`, test)
- **RV25-15:** Object list adds accessible labels/descriptions (`Section`/type, item position) and focus outline offset styling. (`panels.tsx`)
- **RV25-16:** `present()` called only for plugins whose editor activation status is active; failures isolated by existing result checks. (`board-provider.tsx`)

## Tests Added/Updated

- `packages/react/src/inspector.test.tsx`: RV25-01/02/03/04-ruling/06/08/11/14 regressions; updated existing assertions for new behavior.
- `packages/react/src/object-list.test.tsx`: RV25-09 paint-order regression; stabilized fixture order keys.

## Draft Decisions

- Pose writes remain a direct `node.place` submit behind `submitPose` until TASK-27 lands `core.node.setPose`; locked-ancestor nodes are rendered read-only now per ruling.
- `registerView` remains inert cleanup `[draft]` (not required by TASK-25).
- Complex prop widgets remain read-only except supported scalar/null values; command-only/computed indicated as read-only.

## Done Check

- `npx vitest run packages/react` — pass (5 files, 42 tests)
- `npm run typecheck -w @blanco/react` — pass
- `npx eslint packages/react --max-warnings 0` — pass
- `npx prettier --check packages/react` — pass
