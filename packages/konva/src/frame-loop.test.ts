import { expect, it } from "vitest";
import { createFrameLoop } from "./frame-loop";
it("arch p7: repeated requests coalesce; dispose cancels and is idempotent", () => {
  const pending = new Map<number, FrameRequestCallback>();
  let serial = 0,
    draws = 0;
  const loop = createFrameLoop(
    () => {
      draws++;
    },
    (fn) => {
      pending.set(++serial, fn);
      return serial;
    },
    (id) => {
      pending.delete(id);
    },
  );
  loop.request();
  loop.request();
  expect(pending.size).toBe(1);
  const cb = pending.get(1);
  pending.delete(1);
  cb?.(0);
  expect(draws).toBe(1);
  loop.request();
  loop.dispose();
  loop.dispose();
  expect(pending.size).toBe(0);
  loop.request();
  expect(pending.size).toBe(0);
});
