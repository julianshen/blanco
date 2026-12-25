// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createEditor, type Editor } from "@blanco/editor";
import {
  PhotoAttachmentFeedback,
  PhotoAttachmentScope,
  usePhotoAttachment,
} from "./photo-attachments";
import { createFakeSession } from "./test-fake-session";

afterEach(cleanup);
function Picker({ editor, target, command }: { editor: Editor; target: string; command: string }) {
  const action = usePhotoAttachment(editor, target, command, () => undefined);
  return (
    <button
      onClick={() => {
        action.pick(new File(["photo"], "rack.png"));
      }}
    >
      Pick
    </button>
  );
}
const refused = {
  ok: false,
  problem: { code: "QUOTA", message: "Store refused photo", requestId: "test", retryable: true },
} as const;
it.each(["attach", "upload", "invalid"] as const)(
  "R7-D: photo recovery after inspector unmount (%s)",
  async (phase) => {
    const { session } = createFakeSession();
    const editor = createEditor(session, { plugins: [], newId: () => "unused" });
    type StageResult = Awaited<ReturnType<typeof session.assets.stage>>;
    let resolve!: (result: StageResult) => void;
    vi.spyOn(session.assets, "stage").mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    vi.spyOn(session.assets, "status").mockReturnValue(phase === "upload" ? "failed" : "ready");
    vi.spyOn(session.assets, "retry").mockResolvedValue(refused);
    const execute = vi.spyOn(editor, "execute").mockReturnValue(refused);
    const discard = vi.fn();
    if (phase === "attach") Object.assign(session.assets, { discardStaged: discard });
    const view = (target?: string, command = "rack.photo") => (
      <PhotoAttachmentScope assets={session.assets}>
        {target && <Picker editor={editor} target={target} command={command} />}
        <PhotoAttachmentFeedback editor={editor} />
      </PhotoAttachmentScope>
    );
    try {
      const host = render(view("rack-a"));
      fireEvent.click(screen.getByText("Pick"));
      host.rerender(view());
      expect(host.container.querySelector('[data-blanco-upload="pending"]')).toBeTruthy();
      resolve(
        phase === "invalid"
          ? { ...refused, problem: { ...refused.problem, retryable: false } }
          : { ok: true, value: { assetId: "asset" } },
      );
      const alert = await screen.findByRole("alert");
      expect(alert.parentElement?.getAttribute("data-blanco-upload")).toBe(
        phase === "attach" ? "photo-failed" : phase === "upload" ? "failed" : null,
      );
      expect(Boolean(screen.queryByRole("button", { name: "Retry photo" }))).toBe(
        phase !== "invalid",
      );
      expect(Boolean(screen.queryByRole("button", { name: "Dismiss photo" }))).toBe(
        phase !== "upload",
      );
      if (phase === "attach") {
        host.rerender(view("rack-b", "fab.photo"));
        fireEvent.click(screen.getByText("Retry photo"));
        await waitFor(() => {
          expect(execute).toHaveBeenCalledTimes(2);
        });
        expect(execute.mock.calls[1]).toEqual([
          "rack.photo",
          { id: "rack-a", value: "asset" },
          "toolbar",
        ]);
        fireEvent.click(await screen.findByText("Dismiss photo"));
        expect(discard).toHaveBeenCalledWith("asset");
        expect(screen.queryByRole("alert")).toBeNull();
      }
    } finally {
      editor.dispose();
    }
  },
);

it("R8-A: the originating pane shows the failure and hands Retry to one remaining pane on unmount", async () => {
  const { session } = createFakeSession();
  const editors = ["first", "origin", "third"].map((id) =>
    createEditor(session, { plugins: [], newId: () => id }),
  );
  const [first, origin, third] = editors as [Editor, Editor, Editor];
  vi.spyOn(session.assets, "stage").mockResolvedValue({ ok: true, value: { assetId: "asset" } });
  vi.spyOn(session.assets, "status").mockReturnValue("ready");
  const initial = vi.spyOn(origin, "execute").mockReturnValue(refused);
  const retry = vi.spyOn(first, "execute").mockReturnValue(refused);
  const view = (open: boolean) => (
    <PhotoAttachmentScope assets={session.assets}>
      <section aria-label="First">
        <PhotoAttachmentFeedback editor={first} />
      </section>
      {open && (
        <section aria-label="Origin">
          <Picker editor={origin} target="rack-a" command="rack.photo" />
          <PhotoAttachmentFeedback editor={origin} />
        </section>
      )}
      <section aria-label="Third">
        <PhotoAttachmentFeedback editor={third} />
      </section>
    </PhotoAttachmentScope>
  );
  try {
    const host = render(view(true));
    fireEvent.click(screen.getByText("Pick"));
    const notice = await screen.findByRole("alert");
    expect(screen.getByLabelText("Origin").contains(notice)).toBe(true);
    host.rerender(view(false));
    const button = screen.getByRole("button", { name: "Retry photo" });
    expect(screen.getByLabelText("First").contains(button)).toBe(true);
    fireEvent.click(button);
    expect(retry).toHaveBeenCalledExactlyOnceWith(
      "rack.photo",
      { id: "rack-a", value: "asset" },
      "toolbar",
    );
    expect(initial).toHaveBeenCalledOnce();
  } finally {
    for (const editor of editors) editor.dispose();
  }
});

it("R8-B: sibling boards with different asset ports recover only their own failed photo", async () => {
  const board = (name: string) => {
    const editor = createEditor(createFakeSession().session, { plugins: [], newId: () => name });
    vi.spyOn(editor.session.assets, "stage").mockResolvedValue({
      ok: true,
      value: { assetId: name },
    });
    vi.spyOn(editor.session.assets, "status").mockReturnValue("ready");
    vi.spyOn(editor, "execute").mockReturnValue({
      ...refused,
      problem: { ...refused.problem, message: name + " attachment refused" },
    });
    return editor;
  };
  const left = board("Left"),
    right = board("Right");
  const pane = (editor: Editor, name: string) => (
    <PhotoAttachmentScope assets={editor.session.assets}>
      <section aria-label={name}>
        <Picker editor={editor} target={name} command="rack.photo" />
        <PhotoAttachmentFeedback editor={editor} />
      </section>
    </PhotoAttachmentScope>
  );
  const view = (showRight: boolean) => (
    <>
      {pane(left, "Left")}
      {showRight && pane(right, "Right")}
    </>
  );
  try {
    const host = render(view(true));
    for (const name of ["Left", "Right"]) {
      const region = within(screen.getByRole("region", { name }));
      fireEvent.click(region.getByText("Pick"));
      await region.findByText(name + " attachment refused");
    }
    for (const name of ["Left", "Right"]) {
      const region = within(screen.getByRole("region", { name }));
      expect(region.getByRole("alert").textContent).toContain(name + " attachment refused");
    }
    host.rerender(view(false));
    expect(screen.getByRole("alert").textContent).toContain("Left attachment refused");
  } finally {
    left.dispose();
    right.dispose();
  }
});

it("R8-G: dismissing a refused upload releases its stage and clears the photo marker", async () => {
  const { session } = createFakeSession();
  const editor = createEditor(session, { plugins: [], newId: () => "unused" });
  const discard = vi.fn();
  Object.assign(session.assets, { discardStaged: discard });
  vi.spyOn(session.assets, "stage").mockResolvedValue({
    ok: true,
    value: { assetId: "shared-photo" },
  });
  vi.spyOn(session.assets, "status").mockReturnValue("failed");
  vi.spyOn(session.assets, "retry").mockResolvedValue(refused);
  const execute = vi.spyOn(editor, "execute");
  try {
    const host = render(
      <PhotoAttachmentScope assets={session.assets}>
        <Picker editor={editor} target="rack" command="rack.photo" />
        <PhotoAttachmentFeedback editor={editor} />
      </PhotoAttachmentScope>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Pick" }));
    const dismiss = await screen.findByRole("button", { name: "Dismiss photo" });
    expect(dismiss.closest('[data-blanco-upload="failed"]')).toBeTruthy();
    fireEvent.click(dismiss);
    expect(discard).toHaveBeenCalledExactlyOnceWith("shared-photo");
    expect(host.container.querySelector("[data-blanco-upload]")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(execute).not.toHaveBeenCalled();
  } finally {
    editor.dispose();
  }
});
