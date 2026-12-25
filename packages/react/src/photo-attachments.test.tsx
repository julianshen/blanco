// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
