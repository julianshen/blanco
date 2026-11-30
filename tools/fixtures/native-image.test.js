import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { canonicalJson, sha256Hex } from "@blanco/model";
import { readNativeFile } from "@blanco/export";
import { buildFixture, FIXTURE_PATH } from "./generate-native-image.mjs";

it("A-01, D-02, T-01: the committed native fixture matches a fresh writer run", async () => {
  const first = buildFixture();
  const second = buildFixture();
  expect(first.bytes).toEqual(second.bytes);
  expect(new Uint8Array(await readFile(FIXTURE_PATH))).toEqual(first.bytes);

  const decoded = readNativeFile(first.bytes);
  if (!decoded.ok) throw new Error(decoded.problem.message);
  expect(decoded.value.scene).toEqual(first.scene);
  expect(canonicalJson(decoded.value.scene)).toBe(canonicalJson(first.scene));
  const data = first.assets.get(decoded.value.scene.assets[0]?.sha256 ?? "");
  if (!data) throw new Error("Missing fixture asset");
  expect(sha256Hex(data)).toBe(decoded.value.scene.assets[0]?.sha256);
  expect(decoded.value.assets.get(decoded.value.scene.assets[0]?.sha256 ?? "")).toEqual(data);
});
