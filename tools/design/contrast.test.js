import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectorStyles } from "@blanco/model";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tokens = JSON.parse(fs.readFileSync(path.join(root, "docs/design/tokens.json"), "utf8"));

function luminance(hex) {
  const channels = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(foreground, background) {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function value(name) {
  const token = tokens.color[name];
  if (!token) throw new Error(`Unknown colour token: ${name}`);
  return token.value;
}

describe("design tokens", () => {
  it.each(connectorStyles.stroke)("B08: %s has 3:1 line contrast on canvas and panel", (stroke) => {
    for (const background of ["surface.canvas", "surface.panel"]) {
      expect.soft(ratio(value(stroke), value(background)), background).toBeGreaterThanOrEqual(3);
    }
  });

  it("every colour is a six-digit hex with a declared source", () => {
    for (const [name, token] of Object.entries(tokens.color)) {
      expect(token.value, name).toMatch(/^#[0-9a-f]{6}$/);
      expect(["measured", "proposed"], name).toContain(token.source);
      if (token.source === "measured") expect(token.page, name).toBeTruthy();
    }
  });

  it.each(tokens.contrast.text)("Q-05 text contrast: %s on %s is at least 4.5:1", (fg, bg) => {
    expect(ratio(value(fg), value(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(tokens.contrast.graphic)("graphic contrast: %s on %s is at least 3:1", (fg, bg) => {
    expect(ratio(value(fg), value(bg))).toBeGreaterThanOrEqual(3);
  });

  it("every colour has a contrast pair or a decorative reason", () => {
    const { text, graphic, decorative } = tokens.contrast;
    const covered = new Set([...text.flat(), ...graphic.flat()]);
    for (const [name, reason] of Object.entries(decorative)) {
      expect(tokens.color, name).toHaveProperty([name]);
      expect(typeof reason, name).toBe("string");
      expect(reason.trim(), name).not.toBe("");
      covered.add(name);
    }
    expect(Object.keys(tokens.color).filter((name) => !covered.has(name))).toEqual([]);
  });

  it("Q-02: the minimum touch target is 44 CSS px", () => {
    expect(tokens.size["target.min"].value).toBe(44);
  });

  it("every text token is checked against at least one surface", () => {
    const checked = new Set(tokens.contrast.text.map(([fg]) => fg));
    const textTokens = Object.keys(tokens.color).filter((name) => name.startsWith("text."));
    expect(textTokens.filter((name) => !checked.has(name))).toEqual([]);
  });
});
