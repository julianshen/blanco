import { afterEach, describe, expect, it, vi } from "vitest";
import { newId } from "./id";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

interface WebCryptoLike {
  readonly getRandomValues: (array: Uint8Array) => Uint8Array;
}

function realGetRandomValues(): (array: Uint8Array) => Uint8Array {
  const source = (globalThis as { readonly crypto?: WebCryptoLike }).crypto;
  if (!source) throw new Error("crypto is unavailable in test environment");
  return (array: Uint8Array): Uint8Array => source.getRandomValues(array);
}

describe("newId", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("produces valid RFC 4122 v4 UUIDs when crypto.randomUUID is missing", () => {
    vi.stubGlobal("crypto", { getRandomValues: realGetRandomValues() });

    for (let i = 0; i < 20; i++) {
      expect(newId()).toMatch(UUID_V4);
    }
  });

  it("produces 10,000 unique UUIDs without duplicates", () => {
    vi.stubGlobal("crypto", { getRandomValues: realGetRandomValues() });

    const seen = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      seen.add(newId());
    }
    expect(seen.size).toBe(10_000);
  });

  it("uses crypto.randomUUID when available", () => {
    const randomUUID = vi.fn(() => "11111111-2222-4333-8444-555555555555");
    vi.stubGlobal("crypto", { randomUUID });

    expect(newId()).toBe("11111111-2222-4333-8444-555555555555");
    expect(randomUUID).toHaveBeenCalledTimes(1);
  });

  it("throws when neither crypto.randomUUID nor crypto.getRandomValues is available", () => {
    vi.stubGlobal("crypto", undefined);

    expect(() => newId()).toThrow(/unavailable/i);
  });
});
