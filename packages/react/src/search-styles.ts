import { color, size, type } from "@blanco/theme";

const thin = size.space["1"] / 4;
const focus = size.space["1"] / 2;
const gap = size.space["3"];
const targets = size["target.min"];

export const searchCss = `
.blanco-search-trigger, .blanco-search-panel button, .blanco-search-result button {
  background: ${color["surface.panel"]};
  border: ${String(thin)}px solid ${color["border.strong"]};
  border-radius: ${String(size.radius.md)}px;
  box-sizing: border-box;
  color: ${color["text.primary"]};
  cursor: pointer;
  font: inherit;
  min-block-size: ${String(targets)}px;
  min-inline-size: ${String(targets)}px;
  padding-inline: ${String(gap)}px;
}
[data-blanco-board]:not([data-blanco-phone]) .blanco-search-trigger {
  min-block-size: ${String(size["target.desktop"])}px;
}
.blanco-search-trigger:focus-visible, .blanco-search-panel :focus-visible, .blanco-search-result :focus-visible {
  outline: ${String(focus)}px solid ${color["focus.ring"]};
  outline-offset: ${String(focus)}px;
}
.blanco-search-panel, .blanco-search-result {
  background: ${color["surface.panel"]};
  border: ${String(thin)}px solid ${color["border.default"]};
  border-radius: ${String(size.radius.lg)}px;
  box-sizing: border-box;
  color: ${color["text.primary"]};
  gap: ${String(gap)}px;
  --search-top: calc(var(--search-header-bottom) + ${String(gap)}px);
  inset-block-start: var(--search-top);
  inset-inline-end: ${String(gap)}px;
  max-inline-size: calc(100% - ${String(gap * 2)}px);
  padding: ${String(gap)}px;
  position: absolute;
  overflow-wrap: anywhere;
  z-index: 8;
}
.blanco-search-panel {
  display: flex;
  flex-direction: column;
  inline-size: ${String(size["inspector.width"] + size.space["6"] * 4)}px;
  max-block-size: min(80dvh, calc(100% - var(--search-top) - ${String(gap)}px));
  overflow: auto;
}
[data-blanco-board]:not([data-blanco-phone]) .blanco-search-result {
  inset-inline-start: 50%;
  inset-inline-end: auto;
  translate: -50% 0;
  max-inline-size: min(48%, calc(100% - ${String(gap * 2)}px));
}
.blanco-search-heading, .blanco-search-result {
  display: flex;
  align-items: center;
  gap: ${String(gap)}px;
}
.blanco-search-heading {
  justify-content: space-between;
}
.blanco-search-panel :is(h2, p, ul) {
  margin: 0;
}
.blanco-search-panel h2 {
  font-size: ${String(type.heading.size)}px;
}
.blanco-search-panel input {
  min-block-size: ${String(targets)}px;
  padding-inline: ${String(gap)}px;
  border: ${String(thin)}px solid ${color["border.strong"]};
  border-radius: ${String(size.radius.md)}px;
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
  font: inherit;
  font-size: ${String(type["input.phone"].size)}px;
}
.blanco-search-panel [role="status"]:empty {
  position: absolute;
}
.blanco-search-panel [role="listbox"] {
  min-block-size: 0;
  overflow: auto;
  padding: 0;
  overscroll-behavior: contain;
}
.blanco-search-panel [role="option"] {
  align-content: center;
  border-block-start: ${String(thin)}px solid ${color["border.default"]};
  box-sizing: border-box;
  cursor: pointer;
  display: grid;
  min-block-size: ${String(targets)}px;
  min-inline-size: ${String(targets)}px;
  padding: ${String(size.space["2"])}px ${String(gap)}px;
}
.blanco-search-panel [role="option"]:is(:hover, [aria-selected="true"]) {
  background: ${color["surface.primarySubtle"]};
}
.blanco-search-panel [role="option"] span, .blanco-search-result span {
  color: ${color["text.secondary"]};
  font-size: ${String(type.caption.size)}px;
}
.blanco-search-result span {
  display: block;
}
[data-blanco-phone] .blanco-header {
  padding-block-start: max(${String(size.space["1"])}px, env(safe-area-inset-top, 0px));
  padding-block-end: ${String(size.space["1"])}px;
  row-gap: ${String(size.space["1"])}px;
}
[data-blanco-phone] .blanco-search-panel {
  inset-inline: 0;
  inset-block-start: auto;
  inset-block-end: var(--search-keyboard);
  inline-size: 100%;
  max-inline-size: none;
  max-block-size: min(80dvh, calc(var(--search-visible-height) - ${String(gap)}px));
  border-end-start-radius: 0;
  border-end-end-radius: 0;
  padding-block-end: max(${String(gap)}px, env(safe-area-inset-bottom, 0px));
}
[data-blanco-phone] .blanco-search-result {
  inset-block-start: auto;
  inset-block-end: calc(${String(gap)}px + var(--phone-bar-height, ${String(targets)}px));
}
`;
