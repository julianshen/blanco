/** One pending browser frame per mount; reentrant notifications are rendered by that frame. [arch p7; draft] */
export function createFrameLoop(
  draw: () => void,
  requestFrame: (callback: FrameRequestCallback) => number = requestAnimationFrame,
  cancelFrame: (id: number) => void = cancelAnimationFrame,
): { request(): void; dispose(): void } {
  let frame: number | undefined,
    disposed = false,
    drawing = false;
  return {
    request() {
      if (disposed || drawing || frame !== undefined) return;
      frame = requestFrame(() => {
        frame = undefined;
        if (disposed) return;
        drawing = true;
        try {
          draw();
        } finally {
          drawing = false;
        }
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (frame !== undefined) cancelFrame(frame);
      frame = undefined;
    },
  };
}
