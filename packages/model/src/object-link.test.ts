import { expect, it } from "vitest";
import { parseObjectLink } from "./object-link";

it("preserves valid absolute URLs, including the 2048 character limit", () => {
  const start = "https://example.org/";
  for (const href of [
    "http://localhost",
    "HtTpS://example.org/a?x=1&y=2",
    "mailto:team@example.org",
    start + "x".repeat(2048 - start.length),
  ]) {
    expect(parseObjectLink({ kind: "url", href })).toEqual({ kind: "url", href });
  }
  expect(
    parseObjectLink({ kind: "url", href: start + "x".repeat(2049 - start.length) }),
  ).toBeUndefined();
});

it("rejects other schemes, relative and malformed URLs, controls and invalid discriminated shapes", () => {
  for (const href of [
    "javascript:void(0)",
    "data:text/plain,hi",
    "file:///tmp/foo",
    "//example.org",
    "/home",
    "https://",
    "https://ex ample.org",
    "h\nttps://site",
    "https://example.org/a\nb",
  ]) {
    expect(parseObjectLink({ kind: "url", href })).toBeUndefined();
  }
  for (const link of [
    null,
    [],
    {},
    { kind: "node", id: "" },
    { kind: "node", id: 1 },
    { kind: "node", id: "target", href: "x" },
    { kind: "other", id: "a" },
  ]) {
    expect(parseObjectLink(link)).toBeUndefined();
  }
  expect(parseObjectLink({ kind: "node", id: "target" })).toEqual({ kind: "node", id: "target" });
});
