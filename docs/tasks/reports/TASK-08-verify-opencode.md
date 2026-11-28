# TASK-08 Verification — built-in shapes and core rules

## Scope

- **Task**: `docs/tasks/TASK-08-core-shapes.md`
- **Implementer report**: `docs/tasks/reports/TASK-08-antigravity.md`
- **Code reviewed**: `packages/rules/src/core/{defaults.ts,shapes.ts,rules.ts,index.ts,core.test.ts}`, `packages/rules/src/index.ts`
- **Constraints observed**: no implementation changes; no git add/commit/stash/checkout; no root format/check; probes in `/tmp/core-verify-*` outside repo; no repo symlinks

## Scoped done-checks (repo)

| Command                                                                           | Result                 |
| --------------------------------------------------------------------------------- | ---------------------- |
| `npx vitest run packages/rules/src/core`                                          | PASS — 1 file, 7 tests |
| `npm run typecheck -w @blanco/rules`                                              | PASS                   |
| `npx eslint packages/rules/src/core packages/rules/src/index.ts --max-warnings 0` | PASS                   |
| `npx prettier --check packages/rules/src/core packages/rules/src/index.ts`        | PASS                   |

## Task contract spot-check

- Exports present: `coreShapes`, `coreRules`, `CORE_SHAPE_DEFAULTS`; `packages/rules/src/index.ts` exports `./core`.
- 9 shapes, all `v:1`: text/sticky/rect/ellipse/diamond/freehand/image/section/group. `defaults()` in one file `core/defaults.ts`.
- Ports: cardinal `n/e/s/w` for sticky/rect/ellipse/image; diamond uses four vertices; `accepts:"both"`; IDs stable. Text/freehand/section/group have no ports.
- `fieldAccess` returns `writable` for all core props paths. `migrateOne` returns `INCOMPATIBLE_VERSION`.
- `coreRules`: plugin `core`, owns `core.connector`, `onTargetRemoved` returns `free-endpoint`, unknown command refused `NOT_FOUND`, `validateFinal` flags empty `core.group` and validates connector props.
- E-04 endpoint freeing on sticky removal covered by existing test.

## Coverage matrix (existing 7 tests)

| Shape         |                      hitTest |                       ports |  bounds |                validate |       exportSvg/escaping |       defaults/runTransaction |
| ------------- | ---------------------------: | --------------------------: | ------: | ----------------------: | -----------------------: | ----------------------------: |
| core.text     |    partial (analytic sample) |                  yes (none) |     yes | partial (defaults only) |      partial (undefined) |                           yes |
| core.sticky   |                      partial |                     partial |     yes |                 partial | **yes** (escape checked) |                           yes |
| core.rect     |                      partial |                     partial |     yes |                 partial |         no escaping case |                           yes |
| core.ellipse  |        partial + corner miss |                     partial |     yes |                 partial |         no escaping case |                           yes |
| core.diamond  |                      partial | partial (ids/scale implied) |     yes |                 partial |         no escaping case |                           yes |
| core.freehand |                      partial |                  yes (none) | **yes** |                 partial |         no escaping case |                           yes |
| core.image    |                      partial |                     partial |     yes |                 partial |      partial (undefined) |                           yes |
| core.section  | partial (strip not explicit) |                  yes (none) |     yes |                 partial |          n/a (undefined) |                           yes |
| core.group    |          partial (never hit) |                  yes (none) |     yes |                 partial |          n/a (undefined) | skipped in txn add (expected) |

"Partial" = covered by a shared/generic assertion, not shape-specific edge cases named by the task.

## Focused probes (temp dir, outside repo)

Added shape-by-shape probes in `/tmp/core-verify-*` (34 tests) for defaults-validate, migrateOne, fieldAccess, validate negative cases, port ids/accepts/scaling/diamond vertices, section title-strip hit boundary, group never-hit, freehand bounds/validate, exportSvg presence/escaping, coreRules connector validation/unknown command. All passed against current implementation.

## Findings

### RV8-01 (Major): Test coverage is too thin for the task’s per-shape contract

- **Evidence**: `core.test.ts` has 7 tests total for 9 shapes. It checks generic analytic samples, but does not explicitly exercise per-shape `validate` rejection cases, per-shape `ports` ids/coordinates/accepts (diamond vertices, cardinal midpoints), per-shape `bounds` expectations beyond generic enclosure, section title-strip-only hit behavior, or `exportSvg` escaping for every shape that returns SVG.
- **Impact**: Regressions in shape-specific contracts can slip through while the suite stays green; task explicitly asked to check these areas because only 7 tests exist.
- **Fix**: Add explicit per-shape (or table-driven per-shape) tests for hitTest, ports, bounds, validate positive/negative, and exportSvg/escaping where applicable.

### RV8-02 (Minor): `exportSvg` escaping is incomplete for XML text/attribute safety

- **Evidence**: `escapeXml` in `shapes.ts` escapes `& < > "` but not `'` (apostrophe). Current SVG output places text in text nodes (not single-quoted attrs), so risk is low; attributes like `points`/dimensions are numeric strings.
- **Impact**: Low today; becomes an XSS/XML-injection footgun if SVG generation later uses single-quoted attributes or untrusted attrs.
- **Fix**: Escape `'` as `&apos;` (or document text-node-only invariant) and add escaping regression including apostrophe.

### RV8-03 (Minor): No explicit test for `core.connector` being owned/validated through rule pipeline edge operations

- **Evidence**: Core rules validate connector props and E-04 removal disposition is tested; there is no explicit test that `edge.put`/change of `core.connector` is accepted as a known owned edge type and bad connector props are rejected through `runTransaction`/final validation path.
- **Impact**: Ownership wiring regressions could be missed; R-24 known-edge-types behavior is relevant.
- **Fix**: Add pipeline test: valid `core.connector` edge.put accepted; invalid route/arrow/unknown prop rejected with expected code.

## Not verified / residual risk

- Visual/Konva/export rendering behavior; SVG string is structural only.
- Accessibility copy exactness beyond code inspection against design copy table (labels look plausible; marked `[draft]` where needed).
- Full rules package behavior outside core folder except shared done-checks/typecheck.

## Verdict

**Pass with test gaps to close.** Implementation appears to satisfy TASK-08 shape/rule contracts in scoped checks and targeted probes, but RV8-01 is a major coverage gap given the task’s explicit concern; RV8-02/RV8-03 are minor hardening/test additions.

## Fixes (post-verification)

Applied `Review ruling (after verification)` from `docs/tasks/TASK-08-core-shapes.md` in `packages/rules/src/core/` only (no other package files changed; `packages/rules/src/index.ts` unchanged).

- **RV8-01**: Reworked `core.test.ts` into one `describe` per shape (`core.text/sticky/rect/ellipse/diamond/freehand/image/section/group`) covering hit test inside/edge/outside+tolerance, ports (ids/positions at two sizes; diamond vertices; none where required), bounds, validate (valid + invalid), and `accessibleName`.
- **RV8-02**: Updated `escapeXml` in `shapes.ts` to escape `& < > " '` and drop disallowed XML 1.0 control chars/surrogates/noncharacters. Added exportSvg escaping regression covering all five escaped chars and disallowed control chars for sticky/rect/ellipse/diamond; asserted no exportSvg for text/image/section/group.
- **RV8-03**: Added pipeline test creating, changing, and removing `core.connector` through `runTransaction` with `createRuleSet({ shapes: coreShapes, rules: [coreRules] })`, and rejecting invalid connector props.

### Scoped done-check

| Command                                      | Result                   |
| -------------------------------------------- | ------------------------ |
| `npx vitest run packages/rules`              | PASS — 3 files, 34 tests |
| `npm run typecheck -w @blanco/rules`         | PASS                     |
| `npx eslint packages/rules --max-warnings 0` | PASS                     |
| `npx prettier --check packages/rules`        | PASS                     |
