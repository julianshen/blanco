import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));
const tokens = JSON.parse(fs.readFileSync(path.join(root, "docs/design/tokens.json"), "utf8"));

function* chromeSources() {
  for (const base of ["packages/react/src", "plugins", "apps/demo/src"]) {
    for (const entry of fs.readdirSync(path.join(root, base), { recursive: true })) {
      if (!/\.(?:css|tsx?)$/u.test(entry) || /(?:\.test\.|node_modules\/|dist\/)/u.test(entry))
        continue;
      const file = path.join(base, entry);
      yield { file, source: fs.readFileSync(path.join(root, file), "utf8") };
    }
  }
}

it("R-29 P6: chrome uses shared form controls", () => {
  const offenders = [];
  for (const { file, source } of chromeSources()) {
    if (!file.startsWith("packages/react/src/ui/") && /<(?:input|select)\b/u.test(source))
      offenders.push(file);
  }
  expect(offenders).toEqual([]);
});

// Interpolated theme tokens can appear in a CSS declaration or a React style object.
function declarations(source) {
  return source
    .replace(/\$\{String\((?:type|typography)\.(\w+)\.(weight|size)\)\}/gu, (match, name, field) =>
      String(tokens.type[name]?.[field] ?? match),
    )
    .replace(/\b(?:type|typography)\.(\w+)\.(weight|size)\b/gu, (match, name, field) =>
      String(tokens.type[name]?.[field] ?? match),
    );
}

it("R-29 P3: weights above 500 require an explicit title size of at least 18 px, and max out at 600", () => {
  const offenders = [];
  const sources = [...chromeSources()].map(({ file, source }) => ({
    file,
    styles: declarations(source),
  }));
  const variables = new Map();
  for (const { styles } of sources) {
    // CSS custom properties are assigned in stylesheets and React style objects.
    for (const [, name, value] of styles.matchAll(
      /["']?(--[\w-]+)["']?\s*:\s*[`"']?(?:String\()?(\d+(?:\.\d+)?)(?:px)?\)?[`"']?\s*[,;]/gu,
    )) {
      variables.set(name, value);
    }
  }
  for (const item of sources) {
    const { file } = item;
    const styles = item.styles.replace(
      /var\((--[\w-]+)\)/gu,
      (match, name) => variables.get(name) ?? match,
    );
    for (const weight of styles.matchAll(
      /\b(?:font-weight|fontWeight)\s*:\s*["']?(\d+|bold|bolder)\b/gu,
    )) {
      const value = Number(weight[1]);
      if (value <= 500) continue;
      const blockStart = styles.lastIndexOf("{", weight.index);
      const blockEnd = styles.indexOf("}", weight.index);
      const size = /\b(?:font-size|fontSize)\s*:\s*["']?(\d+(?:\.\d+)?)(?:px)?\b/u.exec(
        styles.slice(blockStart, blockEnd),
      );
      if (value === 600 && size && Number(size[1]) >= 18) continue;
      offenders.push(`${file}:${styles.slice(0, weight.index).split("\n").length} ${weight[0]}`);
    }
  }
  expect(offenders).toEqual([]);
});
