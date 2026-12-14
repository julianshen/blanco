interface WebCryptoLike {
  readonly randomUUID?: (() => string) | undefined;
  readonly getRandomValues?: ((array: Uint8Array) => Uint8Array) | undefined;
}

/**
 * Generate a globally unique RFC 4122 version 4 UUID.
 * Uses `crypto.randomUUID()` in secure contexts and falls back to
 * `crypto.getRandomValues()` on plain HTTP or older runtimes.
 */
export function newId(): string {
  const cryptoObj = (globalThis as { readonly crypto?: WebCryptoLike }).crypto;
  if (typeof cryptoObj?.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof cryptoObj?.getRandomValues === "function") {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const b6 = bytes[6] ?? 0;
  const b8 = bytes[8] ?? 0;
  bytes[6] = (b6 & 0x0f) | 0x40;
  bytes[8] = (b8 & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
