# TASK-25 Inspector & ObjectList Re-verification Report

## Verdict

**pass with fixes** — All previously reported defects (`RV25-01` to `RV25-03` and `RV25-06` to `RV25-16`) and the `RV25-04` ruling (read-only pose for locked-ancestor nodes, single `submitPose` path) are fixed, all 42 tests in `packages/react/src` pass, and all 6 tested mutants are killed. One minor cross-package TypeScript defect remains: `PoseField`'s `readOnlyReason?: string` in `packages/react/src/panels.tsx:180` causes `TS2375` under `exactOptionalPropertyTypes: true` when downstream packages such as `@blanco/plugin-kanban` typecheck against `@blanco/react`.

## Done-check output

- `npx vitest run packages/react/src`: Exit 0 — `Test Files  5 passed (5)`, `Tests  42 passed (42)` (`react.test.tsx`: 10, `object-list.test.tsx`: 2, `canvas.test.tsx`: 11, `inspector.test.tsx`: 14, `chrome.test.tsx`: 5; `848ms`).
- `npm run typecheck -w @blanco/react`: Exit 0 (`tsc --noEmit -p tsconfig.json`).
- `npx eslint packages/react/src --max-warnings 0`: Exit 0.
- `npx prettier --check packages/react/src`: Exit 0 (`All matched files use Prettier code style!`).

## Invariant coverage

| Defect / Ruling (`TASK-25-verify-codex.md` / `TASK-25-inspector.md`)                                                                                           | Implementation & Test                                              | Can it fail?           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------- |
| RV25-01: invalid numeric draft and error preserved on blur                                                                                                     | `panels.tsx:190-196,248-262`; `inspector.test.tsx`                 | Yes                    |
| RV25-02: untouched fractional rotation does not quantize/submit on blur                                                                                        | `panels.tsx:184,189,250`; `inspector.test.tsx`                     | Yes (killed by `R-M1`) |
| RV25-03: immediate submit & async settlement rejections shown next to field                                                                                    | `panels.tsx:212-218,451-460`; `inspector.test.tsx`                 | Yes                    |
| RV25-04 ruling: locked-ancestor node shows pose/fields read-only with reason, lock/unlock stays available, pose writes route through one `submitPose` function | `panels.tsx:129-138,198-219,498-559,599-618`; `inspector.test.tsx` | Yes (killed by `R-M2`) |
| RV25-06: viewer/read-only never mounts editable custom panel                                                                                                   | `panels.tsx:640`; `inspector.test.tsx`                             | Yes (killed by `R-M3`) |
| RV25-07: Inspector text binding uses `{ autofocus: false }` so remote mounts don't steal focus                                                                 | `panels.tsx:339`, `text-input.ts:34,277`                           | Yes                    |
| RV25-08: Unknown placeholder shows full portable node JSON read-only                                                                                           | `panels.tsx:376-387`; `inspector.test.tsx`                         | Yes                    |
| RV25-09: `ObjectList` sorts sibling groups by `compareOrder`                                                                                                   | `panels.tsx:678`; `object-list.test.tsx`                           | Yes (killed by `R-M4`) |
| RV25-10: `ObjectList` tracks focus and DOM refs by `Id`, never array index                                                                                     | `panels.tsx:703-778`                                               | Yes                    |
| RV25-11: failing presentation cleanup does not block remaining cleanups or editor/shapeStore disposal                                                          | `board-provider.tsx:162-186`; `inspector.test.tsx`                 | Yes (killed by `R-M5`) |
| RV25-12: Inspector text fields decode canonical keys via `parseTextKey`                                                                                        | `panels.tsx:315-322,350-356`                                       | Yes                    |
| RV25-13: writable scalar props include `null`; non-scalar/command-only/read-only show status text                                                              | `panels.tsx:571-598`                                               | Yes                    |
| RV25-14: blank numeric prop and invalid boolean spelling rejected without writing `0` or `false`                                                               | `panels.tsx:425-436`; `inspector.test.tsx`                         | Yes (killed by `R-M6`) |
| RV25-15: `ObjectList` exposes section/type `aria-label`, `aria-description` position, and `outlineOffset`                                                      | `panels.tsx:745-746,757-760`                                       | Yes                    |
| RV25-16: `present()` called only after active plugin status                                                                                                    | `board-provider.tsx:147-154`                                       | Yes                    |

## Mutants

Mutated temporary copies of `packages/react/src/panels.tsx` and `board-provider.tsx` in `/tmp/react-verify`:

| Mutant | Change                                                                       | Result     |
| ------ | ---------------------------------------------------------------------------- | ---------- |
| R-M1   | `panels.tsx`: drop `if (!dirty) return;` in `PoseField` `onBlur`             | **Killed** |
| R-M2   | `panels.tsx`: force `lockedAncestor = false`                                 | **Killed** |
| R-M3   | `panels.tsx`: remove `canWrite ? ... : undefined` guard on custom panels     | **Killed** |
| R-M4   | `panels.tsx`: skip `arr.sort(compareOrder)` in `buildList`                   | **Killed** |
| R-M5   | `board-provider.tsx`: remove `try/catch` around presentation cleanup         | **Killed** |
| R-M6   | `panels.tsx`: remove `raw.trim() === ""` check for numeric `ScalarPropField` | **Killed** |

## Defects

### D25-01 (Minor): `PoseField` `readOnlyReason` prop breaks `exactOptionalPropertyTypes: true` consumers

- **Location:** `packages/react/src/panels.tsx:180` (and call sites at lines `510`, `522`, etc.)
- **Reproduction:** Run `npm run typecheck -w @blanco/plugin-kanban` (which extends `tsconfig.dom.json` with `exactOptionalPropertyTypes: true`). `tsc` fails with `TS2375` at `packages/react/src/panels.tsx:510,522` because `{...(lockedAncestor ? { readOnlyReason: "..." } : {})}` has `readOnlyReason?: string | undefined`, which is not assignable to `readOnlyReason?: string`.
- **Suggested fix:** Change `readOnlyReason?: string;` at `packages/react/src/panels.tsx:180` to `readOnlyReason?: string | undefined;`.

## Rule violations

None in `packages/react/src/` (`contracts.ts` unchanged; no array index used as focus identity; presentation cleanups isolated; `submitPose` ready for `core.node.setPose`).

## Not checked

- Live desktop/phone browser rendering and physical IME candidate windows.
- Root-level repo checks (`npm run format`, `npm run check`) per `VERIFY.md`.

## Fixes

Fixed **D25-01** in `packages/react/src/panels.tsx:180` by changing `readOnlyReason?: string;` to `readOnlyReason?: string | undefined;`.

- `npx vitest run packages/react/src`: Exit 0 (`5 files`, `42 tests` passed, `722ms`).
- `npm run typecheck -w @blanco/react`: Exit 0.
- `npm run typecheck -w @blanco/plugin-kanban`: Exit 0 (all `TS2375` errors resolved).
- `npx eslint packages/react/src --max-warnings 0`: Exit 0.
- `npx prettier --check packages/react/src`: Exit 0.
