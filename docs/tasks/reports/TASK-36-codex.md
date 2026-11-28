# TASK-36 shared bound interactions

## Files

- `packages/react/src/bound-field.ts` stages scalar edits, checks the original field value and epoch before submission, and reports conflicts and rejected writes.
- `packages/react/src/bound-text.ts` owns a session text binding for each keyed input and cleans it up on identity changes and unmount.
- `packages/react/src/bound-confirmation.ts` captures the selected object and any reviewed dependencies, invalidates a changed review, and consumes confirmation at most once.
- `packages/react/src/bound-gesture.ts` owns drag state, capture, preview cancellation, and release against the current scene.
- `packages/react/src/bound-scene.ts` provides scene observation, record comparisons, and exact target lookup.
- `packages/react/src/bound-interactions.test.tsx` covers focus/blur without edits, scalar conflicts and select-away during composition, text conflicts and cleanup, changed and removed review targets, dependent record changes, stale handlers, duplicate confirms, exact target lookup, and drag release/cancellation.
- `packages/react/src/text-input.ts` extends the TASK-22 binder to single-line text inputs and adds explicit field/range conflict policies for plugin consumers.
- `packages/react/src/panels.tsx` removes the type assertion made redundant by single-line input support.
- `packages/react/src/index.ts` exports the new hooks and exact target helper.
- `plugins/kanban/src/card-text.tsx` uses the shared binder for title and acceptance text.
- `plugins/kanban/src/inspector.tsx` binds scalar fields and captures the card and column for Move to.
- `plugins/kanban/src/board-surface.tsx` uses the shared release and cancellation lifecycle.
- `plugins/org/src/inspector.tsx` binds title and captures the chosen manager for cross-department confirmation.
- `plugins/org/src/delete-position.tsx` binds deletion review to the position and its direct reports.
- `plugins/org/src/org-surface.tsx` computes reparenting from IDs and the current tree on release.
- `plugins/workshop/src/inspector.tsx` binds idea text and budget and captures the idea, round and candidate for the phone vote confirmation.
- `plugins/workshop/src/workshop-surface.tsx` uses the shared gesture for theme entry.
- `plugins/architecture/src/inspector.tsx` binds name and event fields, reviews deletion against current dependencies, and refuses to substitute a vanished connect target.
- `plugins/architecture/src/arch-surface.tsx` computes boundary moves from the current placement and uses the shared gesture for both drags.
- `plugins/architecture/src/index.ts` allocates new link IDs with the editor host allocator.
- `plugins/architecture/src/arch-data.ts` builds UI connection requests without a caller-generated ID.
- `plugins/flow/src/inspector.tsx` binds step labels and captures exact connection endpoints.
- `plugins/flow/src/flow-surface.tsx` uses shared gestures and the core allocator for newly drawn links.
- `apps/demo/e2e/architecture-page.tsx` exposes a separate committed-write probe for intervening updates.
- `apps/demo/e2e/architecture.test.ts` adds six regressions and compares the exact queue and storage bindings before and after a move.

## Exports

- `useBoundField` binds the input to an object ID and property path. An untouched blur sends no operation. A dirty blur checks the current scene before writing.
- `useBoundText` binds the input to a text address and uses the existing session text adapter and TASK-22 composition handling. The returned key belongs on the input so React only replaces it when the binding identity changes.
- `useBoundConfirmation` captures the selected record, epoch, and optional related records. Confirmation checks the live revision before passing the captured ID and fresh scene to the action.
- `useGesture` tracks one pointer per mount. It clears preview on cancellation, Escape, capture loss, release outside the surface, or unmount. It consumes a valid release before invoking the commit callback with the latest scene.
- `resolveBoundTarget` resolves the exact selected ID with an optional kind predicate. A missing target yields no substitute.

## Architecture findings

- **RV34-ARCH-01.** Selection change closes dependency confirmation with an explanation. Changes to any incident dependency also invalidate the review.
- **RV34-ARCH-02.** Untouched event inputs observe updated values. Only a dirty, matching-baseline edit submits.
- **RV34-ARCH-03.** Name uses an ID-keyed binding with composition and cleanup handled by the shared input.
- **RV34-ARCH-04.** The connect panel captures its initial choice, shows a missing target error, and disables submission until another choice is made.
- **RV34-ARCH-05.** Boundary release uses the current node's pose and order. The regression verifies that the drop still happens and preserves the intervening pose change.
- **RV34-ARCH-06.** New links from both UI entry points use the host ID allocator. Two Create link actions under one timestamp preserve both edges.

## Commands

- Fail-first Architecture run on the original implementation returned six failures, one for each finding. The stale confirmation callback unit regression also failed before its lifecycle fix.
- `npx vitest run packages/react/src plugins/kanban/src plugins/org/src plugins/workshop/src plugins/architecture/src plugins/flow/src` passed 159 tests in 21 files.
- `npm run typecheck -w @blanco/react -w @blanco/plugin-kanban -w @blanco/plugin-org -w @blanco/plugin-workshop -w @blanco/plugin-architecture -w @blanco/plugin-flow -w @blanco/demo` exited 0.
- Scoped ESLint with zero warnings and Prettier passed over React, all five plugins and their demo fixtures. `git diff --check` exited 0.
- `npm run e2e -w @blanco/demo -- e2e/{kanban,org,workshop,architecture,flow}.test.ts` passed all 27 Chromium tests in a temporary checkout with an independent localhost port.

## Guesses

- [draft] A confirmation revision is the object and reviewed dependencies' structural JSON values plus the epoch. An observed invalidation stays invalid even if a subsequent change restores the original values. Unrelated scene edits can proceed.
- [draft] Scalar editing starts on user input or composition start. Returning to the initial text leaves no dirty edit to submit.
- [draft] The default bound text policy compares the full field. Kanban retains its existing anchor-based merging for disjoint edits, comparing the current anchored range with the original before replacement.
- [draft] A successful Architecture boundary drop preserves the latest node-local pose and order while applying the new parent. This keeps the fixture's existing placement semantics.

## Contract problems

Scalar conflict checking and confirmation review read the latest scene available at the UI boundary. The current ordinary `field.set` operation has no expected-value precondition. A server write the client has yet to observe can still race the check. Closing that gap requires a storage/protocol change outside this task's declarations.

## Not verified

Physical touch and IME, non-Chromium engines, and truly concurrent shared-adapter writes. The six requested Architecture findings were exercised on the real local adapter. Other Architecture findings outside the requested range were outside this assignment. Sequence, plugin rules, and shared contract declarations were outside the write scope.
