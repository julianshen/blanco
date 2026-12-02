import { breakpoint, color, shadow, size, type } from "@blanco/theme";

export const uiCss = `
[data-blanco-board] {
  --blanco-ui-target: ${String(size["target.min"])}px;
}
@media (min-width: ${String(breakpoint.desktop.min)}px) and (pointer: fine) {
  [data-blanco-board] { --blanco-ui-target: ${String(size["target.desktop"])}px; }
}
[data-blanco-board] .blanco-ui-button {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: ${String(size.space["2"])}px;
  min-block-size: var(--blanco-ui-target);
  padding-inline: ${String(size.space["2"])}px;
  border: 0;
  border-radius: ${String(size.radius.sm)}px;
  font: inherit;
  cursor: pointer;
}
[data-blanco-board] .blanco-ui-button[data-variant="primary"] {
  background: ${color["action.primary"]};
  color: ${color["text.onPrimary"]};
}
[data-blanco-board] .blanco-ui-button[data-variant="primary"]:hover {
  background: ${color["action.primaryHover"]};
}
[data-blanco-board] .blanco-ui-button[data-variant="secondary"] {
  background: ${color["surface.sunken"]};
  color: ${color["text.primary"]};
}
[data-blanco-board] .blanco-ui-button[data-variant="danger"] {
  background: ${color["surface.dangerSubtle"]};
  color: ${color["text.danger"]};
}
[data-blanco-board] .blanco-ui-button[data-variant="ghost"] {
  background: transparent;
  color: ${color["text.primary"]};
}
[data-blanco-board] .blanco-ui-button[data-variant="ghost"]:is(:hover, :active, [data-state="open"], [data-highlighted]) {
  background: ${color["action.ghostHover"]};
}
[data-blanco-board] .blanco-ui-button[aria-pressed="true"] {
  background: ${color["surface.primarySubtle"]};
  color: ${color["text.link"]};
}
[data-blanco-board] .blanco-ui-button:is(:disabled, [aria-disabled="true"]) {
  color: ${color["text.secondary"]};
  background: ${color["surface.sunken"]};
  cursor: default;
}
[data-blanco-board] .blanco-ui-button:focus-visible {
  outline: thin solid ${color["focus.ring"]};
  outline-offset: 0;
}
[data-blanco-board] .blanco-ui-icon-button {
  inline-size: var(--blanco-ui-target);
  block-size: var(--blanco-ui-target);
  min-inline-size: var(--blanco-ui-target);
  padding: 0;
}
[data-blanco-board] .blanco-rail [role="toolbar"] { width: max-content; }
[data-blanco-board] .blanco-ui-icon { flex: none; color: ${color["border.strong"]}; }
[data-blanco-board] .blanco-ui-tooltip,
[data-blanco-board] .blanco-ui-menu {
  z-index: 8;
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
  border: thin solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.md)}px;
  box-shadow: ${shadow.float};
  padding: ${String(size.space["1"])}px ${String(size.space["2"])}px;
}
[data-blanco-board] .blanco-ui-tooltip { font-size: ${String(type.caption.size)}px; }
[data-blanco-board] .blanco-ui-menu { display: grid; gap: ${String(size.space["1"])}px; }
[data-blanco-board] .blanco-ui-menu button { justify-content: flex-start; }
[data-blanco-board] .blanco-phone { --phone-radius: ${String(size.radius.xl)}px; }
[data-blanco-board] .blanco-phone-bar {
  border-start-start-radius: var(--phone-radius);
  border-start-end-radius: var(--phone-radius);
}
[data-blanco-board] .blanco-ui-dialog {
  border-color: ${color["border.subtle"]};
  box-shadow: ${shadow.overlay};
}
[data-blanco-board] [data-radix-popper-content-wrapper]:has(> .blanco-ui-positioned-popover) {
  display: contents;
}
`;
