import type { Cleanup, TextAddress } from "@blanco/model";
import { color, size, type as typography } from "@blanco/theme";
import type { ViewPresence } from "./presence";

function matches(a: TextAddress, b: TextAddress): boolean {
  if ("nodeId" in a)
    return "nodeId" in b && a.nodeId === b.nodeId && a.field === b.field && a.partId === b.partId;
  return "edgeId" in b && a.edgeId === b.edgeId && a.field === b.field;
}

/** Marks the existing field without changing its identity or its authored label. */
export function bindRemoteField(
  element: HTMLElement,
  at: TextAddress,
  presence: ViewPresence,
): Cleanup {
  const label = element.ownerDocument.createElement("span");
  label.dataset["blancoRemoteField"] = "";
  label.style.fontSize = `${String(typography.caption.size)}px`;
  label.style.color = color["text.primary"];
  const original = element.style.boxShadow;
  const update = (): void => {
    const editors = presence
      .read()
      .filter((member) => member.value.text && matches(at, member.value.text.at));
    const first = editors[0];
    if (!first) {
      label.remove();
      element.style.boxShadow = original;
      return;
    }
    const ring = `inset 0 0 0 ${String(size.space["1"] / 4)}px ${color[first.color]}`;
    const shadow = original && original !== "none" ? `${ring}, ${original}` : ring;
    if (element.style.boxShadow !== shadow) element.style.boxShadow = shadow;
    const names = editors.map(({ name, value }) => `${name} · ${value.device}`).join(", ");
    if (label.textContent !== names) label.textContent = names;
    if (!label.isConnected) (element.closest("label") ?? element).after(label);
  };
  const stop = presence.subscribe(update);
  update();
  return () => {
    stop();
    label.remove();
    element.style.boxShadow = original;
  };
}
