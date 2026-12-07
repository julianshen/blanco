import { expect, it, vi } from "vitest";
import { emptyTestStorage, testServerFixture, withRetainedStorage } from "./test-support.ts";

it("closes a server that starts after teardown begins and preserves a startup rejection", async () => {
  const base = emptyTestStorage();
  const storage = withRetainedStorage(base);
  const fixture = testServerFixture();
  try {
    const starting = fixture.start({ storage });
    const closing = fixture.close();
    const server = await starting;
    await closing;
    expect(server.server.listening).toBe(false);

    const error = new Error("storage unavailable");
    const close = vi.fn(() => Promise.resolve());
    const failed = fixture.start({
      storage: { ...storage, init: () => Promise.reject(error), close },
    });
    const cleanup = fixture.close();
    await expect(failed).rejects.toBe(error);
    await expect(cleanup).resolves.toBeUndefined();
    expect(close).toHaveBeenCalledOnce();
  } finally {
    await fixture.close();
    await base.close();
  }
});
