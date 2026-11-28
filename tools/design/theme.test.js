import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CORE_SHAPE_DEFAULTS } from "../../packages/rules/src/core/defaults.ts";
import { color } from "../../packages/theme/src/tokens.ts";
import { renderTheme } from "./generate-theme.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("theme generation", () => {
  it("packages/theme/src/tokens.ts matches generate-theme.mjs output byte for byte", async () => {
    const raw = JSON.parse(fs.readFileSync(path.join(root, "docs/design/tokens.json"), "utf8"));
    const expected = await renderTheme(raw);
    const actual = fs.readFileSync(path.join(root, "packages/theme/src/tokens.ts"), "utf8");
    expect(actual, "Run node tools/design/generate-theme.mjs").toBe(expected);
  });

  it("every sticky.* color name used by core defaults exists in color", () => {
    const stickyColor = CORE_SHAPE_DEFAULTS["core.sticky"]().props["color"];
    expect(typeof stickyColor).toBe("string");
    expect(Object.hasOwn(color, `sticky.${String(stickyColor)}`)).toBe(true);
  });
});
