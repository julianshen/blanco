// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { Session, SessionStatus } from "@blanco/session";
import { Board } from "./board";
import { BoardProvider } from "./board-provider";
import { createFakeSession } from "./test-fake-session";

afterEach(cleanup);

function label(status: SessionStatus, pendingTransactions?: number): string {
  const { session } = createFakeSession();
  const patched: Session = { ...session, status: () => status };
  const rendered = render(
    <BoardProvider session={patched} plugins={[]}>
      <Board.Header {...(pendingTransactions === undefined ? {} : { pendingTransactions })} />
    </BoardProvider>,
  );
  const text = screen.getByRole("status", { name: "Save state" }).textContent;
  rendered.unmount();
  return text;
}

it("C-06 product p10: pending sync uses the singular for one change", () => {
  expect(label({ kind: "online", pending: 0 })).toBe("Synced");
  expect(label({ kind: "online", pending: 0 }, 0)).toBe("Synced");
  expect(label({ kind: "online", pending: 1 })).toBe("Pending sync · 1 change");
  expect(label({ kind: "online", pending: 2 })).toBe("Pending sync · 2 changes");
  expect(label({ kind: "offline", pending: 1 })).toBe("Offline · Pending sync · 1 change");
  expect(label({ kind: "online", pending: 2 }, 0)).toBe("Syncing");
});
