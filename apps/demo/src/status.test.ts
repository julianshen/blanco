import { expect, it } from "vitest";
import { statusLabel } from "./status";
it("hard rule 8: Saved is exclusively durable; tab-only wins over pending state", () => {
  expect(statusLabel({ kind: "local", durable: true })).toBe("Saved");
  expect(statusLabel({ kind: "local", durable: false })).toBe("Saving…");
  expect(statusLabel({ kind: "local", durable: false, tabOnly: true })).toBe("This tab only");
  expect(statusLabel({ kind: "read-only", reason: "lease" })).not.toBe("Saved");
});
