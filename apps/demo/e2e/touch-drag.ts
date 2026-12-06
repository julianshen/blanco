/** End a drag at rest. Chromium clears move velocity after 80 ms of stationary contact. */
export async function stationaryTouchEnd(): Promise<{ type: "touchEnd"; touchPoints: [] }> {
  await new Promise<void>((resolve) => setTimeout(resolve, 100));
  return { type: "touchEnd", touchPoints: [] };
}
