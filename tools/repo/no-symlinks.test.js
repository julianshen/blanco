import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const scanned = ["packages", "plugins", "apps", "tools", "contracts-draft", "docs"];

function symlinks(dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) found.push(path.relative(root, full));
    else if (entry.isDirectory()) found.push(...symlinks(full));
  }
  return found;
}

describe("repository hygiene", () => {
  it("has no symlinks in source directories (agents must use a temporary directory)", () => {
    const found = scanned
      .map((dir) => path.join(root, dir))
      .filter((dir) => fs.existsSync(dir))
      .flatMap(symlinks);
    expect(found).toEqual([]);
  });
});
