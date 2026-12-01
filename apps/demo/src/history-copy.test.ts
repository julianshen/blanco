import { HISTORY_STACK_LIMIT } from "@blanco/model";
import { describe, expect, it } from "vitest";
import { historyUnavailableCopy } from "./history-copy";

describe("R-25 R-15 undo-unavailable copy", () => {
  it("uses the shared history cap in the expired message", () => {
    expect(historyUnavailableCopy(["expired"])).toBe(
      `Only your last ${String(HISTORY_STACK_LIMIT)} changes can be undone.`,
    );
  });

  it("names the restore state", () => {
    expect(historyUnavailableCopy(["new-epoch"])).toBe(
      "Undo starts fresh after a version is restored.",
    );
    expect(historyUnavailableCopy(["empty"])).toBe("");
  });
});
