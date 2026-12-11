import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import prettier from "prettier";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TOKENS_PATH = path.join(root, "docs/design/tokens.json");
const OUTPUT_PATH = path.join(root, "packages/theme/src/tokens.ts");
const GROUPS = ["color", "size", "type", "font", "shadow", "breakpoint", "motion"];

function unwrap(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(unwrap);
  if ("value" in value && "source" in value) return value.value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === "$comment") continue;
    out[k] = unwrap(v);
  }
  return out;
}

export async function renderTheme(rawTokens) {
  const lines = [
    "// Generated from docs/design/tokens.json by tools/design/generate-theme.mjs. Do not edit.",
    "",
  ];
  for (const group of GROUPS) {
    const data = unwrap(rawTokens[group]);
    lines.push(`export const ${group} = ${JSON.stringify(data, null, 2)} as const;`);
    lines.push("");
  }
  return prettier.format(lines.join("\n"), { parser: "typescript" });
}

export async function renderFrameMetrics(tokens) {
  const metrics = Object.fromEntries(
    ["inset", "gap", "titleBand"].map((key) => [key, tokens.size["frame." + key].value]),
  );
  return prettier.format(
    "// Generated from docs/design/tokens.json. Do not edit.\nexport const frameMetrics = " +
      JSON.stringify(metrics) +
      " as const;",
    { parser: "typescript" },
  );
}

export async function renderCanvasMetrics(tokens) {
  const metrics = {
    guideThreshold: tokens.size["guides.threshold"].value,
    guideSearch: tokens.size["guides.search"].value,
    penTension: tokens.size["pen.tension"].value,
    smallSelectionThreshold: tokens.size["selection.smallThreshold"].value,
    zoomMin: tokens.size["camera.zoomMin"].value,
    zoomMax: tokens.size["camera.zoomMax"].value,
  };
  return prettier.format(
    "// Generated from docs/design/tokens.json. Do not edit.\nexport const canvasMetrics = " +
      JSON.stringify(metrics) +
      " as const;",
    { parser: "typescript" },
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const raw = JSON.parse(fs.readFileSync(TOKENS_PATH, "utf8"));
  fs.writeFileSync(
    path.join(root, "packages/editor/src/frame-metrics.generated.ts"),
    await renderFrameMetrics(raw),
  );
  fs.writeFileSync(
    path.join(root, "packages/model/src/canvas-metrics.generated.ts"),
    await renderCanvasMetrics(raw),
  );
  const output = await renderTheme(raw);
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, output, "utf8");
}
