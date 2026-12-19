// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OfflineProvider, OfflineStatus } from "./offline-status";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("D-03: a redundant requested worker releases Update for the next waiting worker", async () => {
  vi.stubEnv("PROD", true);
  const worker = () =>
    Object.assign(new EventTarget(), { state: "installed", postMessage: vi.fn() });
  const first = worker();
  const next = worker();
  class Registration extends EventTarget {
    readonly active = Object.assign(new EventTarget(), { state: "activated" });
    waiting: typeof first | null = first;
  }
  const registration = new Registration();
  vi.stubGlobal("navigator", {
    serviceWorker: Object.assign(new EventTarget(), {
      register: () => Promise.resolve(registration),
    }),
  });
  render(
    <OfflineProvider board={false}>
      <OfflineStatus />
    </OfflineProvider>,
  );
  const update = await screen.findByRole("button", { name: "Update" });
  fireEvent.click(update);
  fireEvent.click(update);
  expect(first.postMessage).toHaveBeenCalledTimes(1);
  act(() => {
    first.state = "redundant";
    registration.waiting = null;
    first.dispatchEvent(new Event("statechange"));
  });
  expect(screen.getByRole("status").textContent).toBe("Ready offline");
  act(() => {
    registration.waiting = next;
    registration.dispatchEvent(new Event("updatefound"));
  });
  fireEvent.click(screen.getByRole("button", { name: "Update" }));
  expect(next.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
});
