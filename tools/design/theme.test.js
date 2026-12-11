import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CORE_SHAPE_DEFAULTS } from "../../packages/rules/src/core/defaults.ts";
import { color } from "../../packages/theme/src/tokens.ts";
import * as theme from "../../packages/theme/src/index.ts";
import { renderCanvasMetrics, renderFrameMetrics, renderTheme } from "./generate-theme.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("theme generation", () => {
  it("R-27: the public theme includes chrome and UI font tokens", () => {
    expect(theme).toMatchObject({
      color: { "action.ghostHover": "#eeeef3", "canvas.dot": "#d4d2df" },
      size: {
        radius: { xl: 16 },
        "icon.size": 20,
        "icon.stroke": 1.75,
        "canvas.dotSize": 1,
        "canvas.dotSpacing": 20,
        "canvas.guide.lineWidth": 1,
        "selection.previewOutline": 1,
      },
      shadow: {
        raised: "0 1px 3px rgba(41,39,53,0.08)",
        float: "0 4px 16px rgba(41,39,53,0.10)",
        overlay: "0 12px 32px rgba(41,39,53,0.16)",
      },
      font: {
        ui: '"Inter", "Noto Sans TC", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang TC", sans-serif',
      },
    });
  });

  it("packages/theme/src/tokens.ts matches generate-theme.mjs output byte for byte", async () => {
    const raw = JSON.parse(fs.readFileSync(path.join(root, "docs/design/tokens.json"), "utf8"));
    expect(
      fs.readFileSync(path.join(root, "packages/editor/src/frame-metrics.generated.ts"), "utf8"),
    ).toBe(await renderFrameMetrics(raw));
    expect(
      fs.readFileSync(path.join(root, "packages/model/src/canvas-metrics.generated.ts"), "utf8"),
    ).toBe(await renderCanvasMetrics(raw));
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
