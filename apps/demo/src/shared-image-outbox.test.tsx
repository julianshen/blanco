// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, expect, it } from "vitest";
import { collectRuleSet } from "@blanco/editor";
import { createIndexedDbPendingStore } from "@blanco/local";
import type { ClientFrame, Result, Scene } from "@blanco/model";
import { Board, BoardProvider } from "@blanco/react";
import { createSharedAdapter, type SharedClientSession } from "@blanco/shared-client";
import { createAuthority } from "@blanco/shared-client/testing";
import { InsertImage } from "./insert-image";

afterEach(cleanup);
const plugins = [] as const;

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

function mount(session: SharedClientSession) {
  return render(
    <BoardProvider session={session} plugins={plugins}>
      <Board.Header />
      <InsertImage shared={session}>{() => null}</InsertImage>
    </BoardProvider>,
  );
}

it.each(["reopened", "still mounted"] as const)(
  "D-03 C-05 TASK-182: an image insertion refused while %s",
  async (lifetime) => {
    const scene: Scene = {
      format: "blanco",
      version: 1,
      id: "room",
      title: "Room",
      nodes: [],
      edges: [],
      assets: [],
    };
    const authority = createAuthority(scene, must(collectRuleSet(plugins)), { assets: {} });
    const scope = { boardId: scene.id, actorId: "alice" };
    const factory = new IDBFactory();
    const store = () => createIndexedDbPendingStore({ factory, name: "image-outbox" });
    let held: Extract<ClientFrame, { t: "submit" }> | undefined;
    const open = async (hold: boolean) => {
      const options = authority.options(scope.actorId);
      return must(
        await createSharedAdapter({
          ...options,
          pendingStore: store(),
          transport: {
            connect(url) {
              const link = options.transport.connect(url);
              return {
                ...link,
                send(frame) {
                  if (!held && frame.t === "submit") {
                    held = frame;
                    authority.deny(frame.txn.id);
                    if (hold) return;
                  }
                  link.send(frame);
                },
              };
            },
          },
        }).open({ boardId: scene.id }),
      );
    };
    let session = await open(lifetime === "reopened");
    try {
      await authority.flush();
      let view = mount(session);
      const bytes = new Uint8Array([1, 2, 3]);
      const file = Object.assign(new File([bytes], "photo.png", { type: "image/png" }), {
        arrayBuffer: () => Promise.resolve(bytes.buffer),
      });
      fireEvent.change(screen.getByLabelText("Insert image file"), { target: { files: [file] } });
      await waitFor(() => {
        expect(held).toBeDefined();
      });
      if (!held) throw new Error("Image insertion was never sent");
      const { txn } = held;
      expect(txn.ops.map(({ op }) => op)).toEqual(["asset.attach", "node.add", "node.assets"]);
      expect(must(await store().load(scope)).pending).toMatchObject([
        { txn: { id: txn.id, ops: txn.ops }, description: "Insert image", sent: true },
      ]);
      if (lifetime === "reopened") {
        expect(authority.sent).toHaveLength(0);
        view.unmount();
        await session.close();
        session = await open(false);
        expect(session.outboxStatus().pending).toBe(1);
        view = mount(session);
      }
      await waitFor(async () => {
        await act(async () => {
          await authority.flush();
        });
        expect(screen.getByRole("button", { name: "Review" })).toBeTruthy();
      });
      expect(authority.sent.map((item) => item.txn)).toMatchObject([
        { id: txn.id, ops: txn.ops, epoch: txn.epoch, boardId: txn.boardId, baseSeq: txn.baseSeq },
      ]);
      expect(session.snapshot().scene).toMatchObject({ nodes: [], assets: [] });
      const saved = must(await store().load(scope));
      expect(saved.pending).toEqual([]);
      expect(saved.drafts).toMatchObject([
        {
          id: txn.id,
          ops: txn.ops,
          texts: [{ at: { field: "alt" }, text: "" }],
          description: "Insert image",
          problem: { code: "RULE_VIOLATION", retryable: false },
        },
      ]);
      expect(session.outboxStatus().pending).toBe(0);
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(session.drafts?.list()).toEqual(saved.drafts);
      const insertion = screen.queryByRole("button", { name: "Dismiss insertion" });
      if (lifetime === "still mounted") {
        expect(insertion?.closest('[data-blanco-upload="insert-failed"]')).toBeTruthy();
        if (!insertion) throw new Error("Missing refused insertion");
        fireEvent.click(insertion);
        expect(session.drafts?.list()).toEqual(saved.drafts);
      } else {
        expect(insertion).toBeNull();
        expect(screen.queryByRole("button", { name: "Retry insertion" })).toBeNull();
      }
      expect(view.container.querySelector("[data-blanco-upload]")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Drafts" }));
      const panel = within(screen.getByRole("complementary", { name: "Drafts" }));
      expect(panel.getByRole<HTMLTextAreaElement>("textbox", { name: "alt" }).value).toBe("");
      expect(panel.getByRole("button", { name: "Copy" })).toBeTruthy();
      fireEvent.click(panel.getByRole("button", { name: "Create new" }));
      await waitFor(async () => {
        await act(async () => {
          await authority.flush();
        });
        expect(authority.scene().nodes.map(({ type, texts }) => [type, texts["body"]])).toEqual([
          ["core.sticky", ""],
        ]);
      });
      expect(authority.scene().assets).toEqual([]);
      expect(session.drafts?.list()).toEqual(saved.drafts);
      view.unmount();
    } finally {
      cleanup();
      await session.close();
    }
  },
);

it("R8-G: a successful image insertion survives a concurrent pick of the same photo", async () => {
  const uploads: ((r: Result<void>) => void)[] = [];
  const scene: Scene = {
    format: "blanco", version: 1, id: "room", title: "Room", nodes: [], edges: [], assets: [],
  };
  const authority = createAuthority(scene, must(collectRuleSet(plugins)), {
    assets: { put: () => new Promise<Result<void>>((done) => uploads.push(done)) },
  });
  const session = must(await createSharedAdapter(authority.options("alice")).open({boardId: "room"}));
  try {
    await authority.flush();
    const view = mount(session);
    const bytes = new Uint8Array([1, 2, 3]);
    const file = Object.assign(new File([bytes], "photo.png", { type: "image/png" }), {
      arrayBuffer: () => Promise.resolve(bytes.buffer),
    });
    let assetId = "";
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Insert image file"), {target: {files: [file]}});
      // A second consumer uses the same shared asset port, as a photo picker does.
      assetId = must(await session.assets.stage(file, file.name)).assetId;
    });
    expect(screen.getByText(/Upload pending/)).toBeTruthy();
    await act(async () => {
      uploads[0]!({ok: true, value: undefined});
      await authority.flush();
      // If a redundant PUT was issued, it has its own response.
      uploads[1]?.({ok: false, problem: {code:"PERMISSION_DENIED", message:"Role cannot upload assets", requestId:"second", retryable:false}});
      await authority.flush();
    });
    expect((await session.assets.read(assetId, "original")).ok).toBe(true);
    console.info("same-file result", {puts:uploads.length, status:session.assets.status(assetId), nodes:authority.scene().nodes.length, outbox:session.outboxStatus().pending, drafts:session.drafts?.list().length, marker:!!view.container.querySelector("[data-blanco-upload]"), reload:(await session.prepareReload!(new AbortController().signal)).ok});
    expect(authority.scene().nodes.map(n=>n.type)).toContain("core.image");
  } finally {
    cleanup();
    await session.close();
  }
});
