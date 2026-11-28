import { createEditor, collectRuleSet } from "@blanco/editor";
import { createLocalAdapter, createIndexedDbBackend, LEASE } from "@blanco/local";
import { createStage } from "@blanco/konva";
import { color } from "@blanco/theme";
import { statusLabel } from "./status";
import { demoPlugin } from "./drag-tool";
import "./style.css";
import type { Scene } from "@blanco/model";
import type { Camera, ToolPointer, Preview } from "@blanco/editor";

export interface DemoTestHook {
  snapshot(): Scene;
  camera(): Camera;
  writes(): number;
  frames(): number;
  pointers(): readonly { phase: string; pointer: ToolPointer }[];
  preview(): Preview | null;
  disposeStage(): void;
  delayWrites(): void;
  releaseWrites(): void;
  close(): Promise<void>;
}
declare global {
  interface Window {
    __blancoTest?: DemoTestHook;
  }
}

async function mount(): Promise<void> {
  const container = document.querySelector<HTMLElement>("#board"),
    status = document.querySelector<HTMLOutputElement>("#status");
  if (!container || !status) throw new Error("Missing demo shell");
  const style = document.documentElement.style;
  for (const [name, value] of Object.entries({
    panel: color["surface.panel"],
    ink: color["text.primary"],
    border: color["border.default"],
    focus: color["focus.ring"],
  }))
    style.setProperty(`--${name}`, value);
  container.style.background = color["surface.canvas"];
  const rules = collectRuleSet([]);
  if (!rules.ok) throw new Error(rules.problem.message);
  const backend = createIndexedDbBackend({ factory: indexedDB });
  let writes = 0,
    gate: Promise<void> | null = null,
    release: (() => void) | undefined;
  const e2e = import.meta.env.MODE === "e2e";
  const sessionResult = await createLocalAdapter({
    backend: e2e
      ? {
          ...backend,
          async applyTransaction(write, lease) {
            writes++;
            if (gate) await gate;
            return backend.applyTransaction(write, lease);
          },
        }
      : backend,
    rules: rules.value,
    actorId: "demo-user",
    tabId: crypto.randomUUID(),
    clock: {
      now: () => Date.now(),
      every(ms, run) {
        const id = setInterval(run, ms);
        return () => {
          clearInterval(id);
        };
      },
    },
  }).open({ boardId: "demo-board" });
  if (!sessionResult.ok) throw new Error(sessionResult.problem.message);
  const session = sessionResult.value;
  const editor = createEditor(session, {
    plugins: [demoPlugin()],
    newId: () => crypto.randomUUID(),
  });
  editor.execute("core.tool.set", { tool: "demo.drag" }, "host");
  let frameCount = 0;
  const pointers: { phase: string; pointer: ToolPointer }[] = [];
  const binding = createStage(
    container,
    e2e
      ? {
          ...editor,
          pointer(phase, pointer) {
            pointers.push({ phase, pointer });
            editor.pointer(phase, pointer);
          },
        }
      : editor,
    {
      onFrame() {
        frameCount++;
      },
    },
  );
  const showStatus = (): void => {
    status.value = statusLabel(session.status());
  };
  showStatus();
  const unsubscribe = session.subscribeStatus(showStatus);
  const create = (type: string): void => {
    const n = session.snapshot().scene.nodes.length;
    editor.execute(
      "core.node.create",
      {
        type,
        pose: { x: 120 + (n % 3) * 240, y: 150 + Math.floor(n / 3) * 210 },
        texts:
          type === "core.sticky"
            ? { body: n === 0 ? "Ideas start here" : "Make space to think" }
            : { label: "Next steps" },
      },
      "toolbar",
    );
  };
  const sticky = (): void => {
      create("core.sticky");
    },
    rectangle = (): void => {
      create("core.rect");
    },
    fit = (): void => {
      editor.execute("core.view.fit", { target: "board" }, "toolbar");
    };
  document.querySelector("#sticky")?.addEventListener("click", sticky);
  document.querySelector("#rectangle")?.addEventListener("click", rectangle);
  document.querySelector("#fit")?.addEventListener("click", fit);
  let closed = false;
  let reopenTimer: ReturnType<typeof setTimeout> | undefined;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    clearTimeout(reopenTimer);
    window.removeEventListener("pagehide", onPageHide);
    document.querySelector("#sticky")?.removeEventListener("click", sticky);
    document.querySelector("#rectangle")?.removeEventListener("click", rectangle);
    document.querySelector("#fit")?.removeEventListener("click", fit);
    release?.();
    binding.dispose();
    editor.dispose();
    unsubscribe();
    await session.close();
  };
  const onPageHide = (): void => {
    void close();
  };
  window.addEventListener("pagehide", onPageHide, { once: true });
  // [draft] An unloaded document may not finish its asynchronous lease release. Reopen
  // after the declared expiry; the backend still decides whether another writer holds it.
  const currentStatus = session.status();
  if (currentStatus.kind === "read-only" && currentStatus.reason === "lease") {
    reopenTimer = setTimeout(() => {
      void close().then(mount).catch(showError);
    }, LEASE.expiresAfter);
  }
  if (e2e)
    window.__blancoTest = {
      snapshot: () => session.snapshot().scene,
      camera: () => editor.view().camera,
      writes: () => writes,
      frames: () => frameCount,
      pointers: () => pointers,
      preview: () => editor.preview(),
      disposeStage() {
        binding.dispose();
      },
      delayWrites() {
        gate = new Promise<void>((resolve) => {
          release = resolve;
        });
      },
      releaseWrites() {
        release?.();
        gate = null;
      },
      close,
    };
}
function showError(error: unknown): void {
  const status = document.querySelector("#status");
  if (status) status.textContent = error instanceof Error ? error.message : "Could not open board";
}
void mount().catch(showError);
