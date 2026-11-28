import { expect, it } from "vitest";
import { sha256Hex, sha256Utf8 } from "./sha256";
import { encodeUtf8 } from "./utf8";

it.each([
  ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
  ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
  [
    "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
    "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
  ],
  ["a".repeat(1000000), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0"],
])("FIPS 180-4: SHA-256 known vector of length %s", (input, expected) => {
  expect(sha256Utf8(input)).toBe(expected);
  expect(sha256Hex(encodeUtf8(input))).toBe(expected);
});

it("R-24: UTF-8 replaces lone surrogates with U+FFFD and preserves pairs", () => {
  expect(Array.from(encodeUtf8("\ud800x\udfff"))).toEqual([
    0xef, 0xbf, 0xbd, 120, 0xef, 0xbf, 0xbd,
  ]);
  expect(Array.from(encodeUtf8("😀"))).toEqual([0xf0, 0x9f, 0x98, 0x80]);
  expect(sha256Utf8("\ud800")).toBe(sha256Utf8("\ufffd"));
});

it("FIPS 180-4: hashes only the supplied byte view without mutating it", () => {
  const bytes = new Uint8Array([0, 97, 98, 99, 255]);
  expect(sha256Hex(bytes.subarray(1, 4))).toBe(
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  expect(Array.from(bytes)).toEqual([0, 97, 98, 99, 255]);
});
