import { breakpoint, color, motion, shadow, size, type } from "@blanco/theme";

export const uiCss = `
.blanco-menu-reason {
  display: block;
  font-size: ${String(type.label.size)}px;
  color: ${color["text.secondary"]};
}
[data-blanco-board] {
  --blanco-ui-target: ${String(size["target.min"])}px;
  --blanco-button-size: ${String(type.button.size)}px;
  --blanco-button-line: ${String(type.button.lineHeight)};
  --blanco-button-weight: ${String(type.button.weight)};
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
  transition:
    background-color ${String(motion.fast)}ms ${motion["easing.standard"]},
    color ${String(motion.fast)}ms ${motion["easing.standard"]},
    box-shadow ${String(motion.fast)}ms ${motion["easing.standard"]};
}
[data-blanco-board] .blanco-ui-button[data-variant="primary"] {
  background: ${color["action.primary"]};
  color: ${color["text.onPrimary"]};
  /* Cross-fading both colours loses text contrast when the button becomes enabled. */
  transition-property: box-shadow;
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
[data-blanco-board] .blanco-ui-button[data-variant="ghost"]:not([aria-disabled="true"], :disabled, [data-disabled]):is(:hover, :active, [data-state="open"], [data-highlighted]) {
  background: ${color["action.ghostHover"]};
}
[data-blanco-board] .blanco-ui-button[aria-pressed="true"] {
  background: ${color["surface.primarySubtle"]};
  color: ${color["text.link"]};
}
[data-blanco-board] .blanco-ui-button:is(:disabled, [aria-disabled="true"], [data-disabled]) {
  color: ${color["text.secondary"]};
  background: transparent;
  cursor: default;
}
[data-blanco-board] .blanco-ui-button:is(:disabled, [aria-disabled="true"], [data-disabled]) .blanco-ui-icon {
  color: ${color["text.secondary"]};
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
[data-blanco-board]:not([data-blanco-phone]) .blanco-ui-button {
  border-radius: ${String(size.radius.md)}px;
  font-size: ${String(type.button.size)}px;
  line-height: ${String(type.button.lineHeight)};
  font-weight: ${String(type.button.weight)};
}
[data-blanco-board]:not([data-blanco-phone]) .blanco-ui-button:not(.blanco-ui-icon-button) {
  padding-inline: ${String(size.space["3"])}px;
}
[data-blanco-board]:not([data-blanco-phone]) .blanco-ui-button[data-variant="secondary"] {
  background: ${color["surface.panel"]};
  border: thin solid ${color["border.default"]};
}
[data-blanco-board]:not([data-blanco-phone]) .blanco-ui-button:active:not([aria-disabled="true"], :disabled) {
  box-shadow: inset 0 0 0 2px ${color["border.strong"]};
}
[data-blanco-board]:not([data-blanco-phone]) .blanco-ui-button[aria-pressed="true"] {
  box-shadow: inset 0 -2px ${color["action.primary"]};
}
[data-blanco-board]:not([data-blanco-phone]) .blanco-ui-button:focus-visible {
  outline-width: 2px;
  outline-offset: ${String(size.space["1"] / 2)}px;
}
[data-blanco-board] .blanco-ui-icon { flex: none; color: ${color["text.primary"]}; }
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
[data-blanco-board] .blanco-dock .blanco-ui-button[aria-pressed="true"] .blanco-ui-icon { color:${color["action.primary"]}; }
[data-blanco-board] .blanco-ui-tooltip {
 background:${color["surface.inverse"]}; color:${color["text.onInverse"]};
 border-radius:${String(size.radius.md)}px; font-size:${String(type.tooltip.size)}px;
}
.blanco-ui-tooltip kbd { color:inherit; border:thin solid currentColor; border-radius:${String(size.radius.sm)}px; padding-inline:${String(size.space["1"])}px; font:inherit; }
[data-blanco-board] .blanco-ui-menu { min-inline-size:min(${String(size["menu.width"])}px, 100%); box-sizing:border-box; box-shadow:${shadow.overlay}; }
@media (min-width: ${String(breakpoint.desktop.min)}px) and (pointer:fine) {
 [data-blanco-board] .blanco-ui-menu :is(button,[role="menuitem"]) { min-block-size:${String(size["target.chip"])}px; padding-block:0; }
}
:where(.blanco-ui-select, .blanco-ui-input:not([type="file"],[type="checkbox"],[type="radio"],[type="range"],[type="color"])) {
 background:${color["surface.panel"]}; color:${color["text.primary"]}; border:thin solid ${color["border.control"]}; border-radius:${String(size.radius.sm)}px; font:inherit;
}
[data-blanco-board] .blanco-ui-menu { display: grid; gap: ${String(size.space["1"])}px; }
[data-blanco-board] .blanco-ui-menu button { justify-content: flex-start; }
[data-blanco-board] .blanco-ui-tooltip,
[data-blanco-board] .blanco-ui-menu {
  transition:
    opacity ${String(motion.fast)}ms ${motion["easing.enter"]} ,
    transform ${String(motion.fast)}ms ${motion["easing.enter"]};
}
[data-blanco-board] .blanco-ui-tooltip[data-state="closed"],
[data-blanco-board] .blanco-ui-menu[data-state="closed"] {
  transition-duration: ${String(Math.round((motion.fast * 2) / 3))}ms;
  transition-timing-function: ${motion["easing.exit"]};
}
[data-blanco-board] .blanco-phone { --phone-radius: ${String(size.radius.xl)}px; }
[data-blanco-board] .blanco-phone-bar {
  border-start-start-radius: var(--phone-radius);
  border-start-end-radius: var(--phone-radius);
}
[data-blanco-board] .blanco-ui-dialog {
  border-color: ${color["border.subtle"]};
  box-shadow: ${shadow.overlay};
  transition:
    opacity ${String(motion.standard)}ms ${motion["easing.standard"]},
    transform ${String(motion.standard)}ms ${motion["easing.standard"]};
}
[data-blanco-board] [data-radix-popper-content-wrapper]:has(> .blanco-ui-positioned-popover) {
  display: contents;
}
@media (prefers-reduced-motion: reduce) {
  [data-blanco-board],
  [data-blanco-board] * {
    transition-duration: 0ms !important;
    animation-duration: 0ms !important;
  }
}
`;
