import { expect, test as base, type Page } from "@playwright/test";
import type { ClientFrame, HttpBodies, ServerFrame } from "@blanco/model";
import { identity, request } from "./shared-server-wire.test";
import { launchSharedServer } from "./shared-server-process.test";

const test = base.extend<{ service: Awaited<ReturnType<typeof launchSharedServer>> }>({
  service: async ({ browserName: _browserName }, run) => {
    const service = await launchSharedServer();
    try {
      await run(service);
    } finally {
      await service.close();
    }
  },
});

async function heldRoom(page: Page) {
  const sent: ClientFrame[] = [];
  const received: ServerFrame[] = [];
  const held: string[] = [];
  let hold = false;
  let socket: { send(data: string): void } | undefined;
  await page.routeWebSocket(/\/api\/v1\/boards\/[^/]+\/ws$/, (ws) => {
    const server = ws.connectToServer();
    socket = ws;
    ws.onMessage((data) => {
      const frame = JSON.parse(String(data)) as ClientFrame;
      sent.push(frame);
      server.send(data);
    });
    server.onMessage((data) => {
      const frame = JSON.parse(String(data)) as ServerFrame;
      received.push(frame);
      if (hold && frame.t === "ack") held.push(String(data));
      else ws.send(data);
    });
  });
  return {
    sent,
    received,
    holdAcks() {
      hold = true;
    },
    forwardAcks() {
      hold = false;
      for (const frame of held.splice(0)) socket?.send(frame);
    },
  };
}

test("hard rule 10: a commit without its ack leaves the header pending until confirmation", async ({
  page,
  service,
}) => {
  const { token } = await identity(service.server, "ian");
  const { boardId } = await request<HttpBodies["board"]>(service.server, "/boards", {
    token,
    key: "conformance-rule-10",
    body: { title: "Conformance rule 10" },
  });
  const wire = await heldRoom(page);
  try {
    await page.goto(`${service.origin}/?shared=1&room=${encodeURIComponent(boardId)}&identity=ian`);
    const state = page.getByLabel("Save state", { exact: true });
    await expect(state).toHaveText("Synced");
    wire.holdAcks();
    await page.getByRole("button", { name: "Sticky note", exact: true }).click();
    await page.keyboard.press("Enter");
    await expect.poll(() => wire.received.some((frame) => frame.t === "commit")).toBe(true);
    await expect(state).toHaveText("Pending sync · 1 change");
    wire.forwardAcks();
    await expect(state).toHaveText("Synced");
    await expect(state).toHaveCount(1);
  } finally {
    await page.close();
  }
});
