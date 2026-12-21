import { breakpoint, color, font, shadow, size, type } from "@blanco/theme";

const thin = size.space["1"] / 4;
const focus = size.space["1"] / 2;

export const chromeCss = `
[data-blanco-board] style { display: none !important; }
[data-blanco-keyboard-object]:not(:focus) { border-color: transparent !important; }
[data-blanco-board] [data-radix-popper-content-wrapper]:has(> .blanco-positioned-menu) { display: contents; }
[data-blanco-board] .blanco-positioned-menu { position:absolute; width:max-content; }
[data-blanco-board]:has([data-blanco-stage]) .blanco-host-details { display: none; }
.blanco-host-details { justify-self: end; align-self: start; padding: var(--blanco-shell-inset); }

.blanco-root {
  --header-action: ${color["action.primary"]};
  --header-on-action: ${color["text.onPrimary"]};
  --header-action-radius: ${String(size.radius.sm)}px;
  --blanco-shell-inset: ${String(size.space["3"])}px;
  --blanco-shell-gap: ${String(size.space["2"])}px;
  position: relative;
  width: 100%;
  height: 100%;
  color: ${color["text.primary"]};
  font: ${String(type.body.size)}px / ${String(type.body.lineHeight)} ${font.ui};
}
.blanco-root :where(b,strong) { font-weight: ${String(type.bodyStrong.weight)}; }
.blanco-header {
  position: relative;
  z-index: 3;
  box-sizing: border-box;
  min-height: ${String(size["header.height"])}px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${String(size.space["2"])}px;
  padding: 0 ${String(size.space["3"])}px;
  background: ${color["surface.panel"]};
  border-bottom: ${String(thin)}px solid ${color["border.default"]};
}
.blanco-header--floating {
  --header-action-radius: ${String(size.radius.md)}px;
  position: absolute;
  inset: var(--blanco-shell-inset) var(--blanco-shell-inset) auto;
  padding: 0;
  border: 0;
  min-height: 0;
  align-items: flex-start;
  gap: ${String(size.space["5"])}px;
  background: transparent;
  pointer-events: none;
}
.blanco-header--floating :is(.blanco-header-identity, .blanco-header-actions) {
  pointer-events: auto;
  padding: ${String(size.space["1"])}px;
}
.blanco-header--floating .blanco-header-identity { max-inline-size: 67%; }
.blanco-header--floating .blanco-header-logo { inline-size: var(--blanco-ui-target); block-size: var(--blanco-ui-target); }
.blanco-header--floating :is(.blanco-brand, .blanco-document-kind) {
  position: absolute;
  clip-path: inset(50%);
}
.blanco-header--floating .blanco-save { min-inline-size: 0; }
.blanco-header--floating .blanco-role { flex: none; }
.blanco-tablet-follow {
  position: absolute;
  inset-block-start: calc(100% + var(--blanco-shell-gap));
  inset-inline-end: 0;
  display: flex;
  gap: var(--blanco-shell-gap);
  align-items: center;
  padding: ${String(size.space["1"])}px ${String(size.space["2"])}px;
  border-radius: ${String(size.radius.md)}px;
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
}
@media (width < ${String(breakpoint.tablet.min + 100)}px) {
  .blanco-header--floating { gap: var(--blanco-shell-gap); }
  .blanco-header--floating .blanco-role { position: absolute; clip-path: inset(50%); }
}
.blanco-header-identity, .blanco-header-actions {
  display: flex;
  align-items: center;
  gap: ${String(size.space["2"])}px;
  white-space: nowrap;
}
.blanco-header-identity { min-inline-size: 0; }
.blanco-header-actions { flex: none; }
.blanco-header-logo {
  display: inline-grid;
  place-items: center;
  flex: none;
  block-size: ${String(size["target.desktop"])}px;
  inline-size: ${String(size["target.desktop"])}px;
  border-radius: ${String(size.radius.sm)}px;
  background: ${color["action.primary"]};
  color: ${color["text.onPrimary"]};
  text-decoration: none;
  font-weight: ${String(type.bodyStrong.weight)};
}
.blanco-header-logo { position:relative; isolation:isolate; background:transparent; }
.blanco-header-logo::before {
  content:""; position:absolute; z-index:-1;
  width:${String(size["logo.tile"])}px; height:${String(size["logo.tile"])}px;
  background:${color["action.primary"]}; border-radius:${String(size.radius.sm)}px;
}
.blanco-header-title { min-inline-size: 0; }
.blanco-header-title > :is(button, span) {
  display: block;
  box-sizing: border-box;
  max-inline-size: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}
.blanco-header-title button {
  min-block-size: var(--blanco-ui-target);
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.blanco-header-title input {
  box-sizing: border-box;
  inline-size: 100%;
  max-inline-size: ${String(size["inspector.width"])}px;
  min-block-size: var(--blanco-ui-target);
  font: inherit;
}
.blanco-title-error { position: absolute; top: 100%; background: ${color["surface.dangerSubtle"]}; }
.blanco-document-kind { color: ${color["text.secondary"]}; font-size: ${String(type.caption.size)}px; }
.blanco-header-actions .blanco-header-search { padding: 0; }
[data-blanco-board][data-blanco-phone] .blanco-header {
  /* Keep space for host content in normal flow. Full-board canvases can extend beneath the pill. */
  position: relative;
  inset-block-start: calc(${String(size.space["2"])}px + env(safe-area-inset-top, 0px));
  margin-block-end: calc(${String(size.space["2"] * 2)}px + env(safe-area-inset-top, 0px));
  margin-inline-start: calc(${String(size.space["2"])}px + env(safe-area-inset-left, 0px));
  margin-inline-end: calc(${String(size.space["2"])}px + env(safe-area-inset-right, 0px));
  flex-wrap: nowrap;
  padding: 0 ${String(size.space["1"])}px;
  min-block-size: ${String(size["header.height"])}px;
  border: ${String(thin)}px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.pill)}px;
  box-shadow: ${shadow.float};
}
[data-blanco-phone] .blanco-header-logo {
  block-size: ${String(size["target.min"])}px;
  inline-size: ${String(size["target.min"])}px;
}
[data-blanco-phone] .blanco-header-title > :is(button, span) { white-space: nowrap; }
[data-blanco-phone] .blanco-header-title:has(> button, > input),
[data-blanco-phone] .blanco-header-title > :is(button, input) {
  min-inline-size: var(--blanco-ui-target);
}
[data-blanco-phone] .blanco-header-identity { flex: 1; gap: ${String(size.space["1"])}px; }
[data-blanco-phone] .blanco-header-actions {
  max-inline-size: calc(100% - var(--blanco-ui-target) - ${String(size.space["4"])}px);
  min-inline-size: 0;
  gap: ${String(size.space["1"])}px;
  font-size: ${String(type.caption.size)}px;
}
[data-blanco-phone] .blanco-header-actions .blanco-save { min-inline-size: 0; }
[data-blanco-phone] .blanco-header-actions .blanco-save {
  inline-size: ${String(size.space["2"])}px;
  padding: 0;
  justify-content: center;
  background: transparent;
}
[data-blanco-phone] .blanco-header-actions .blanco-save > span {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
[data-blanco-phone] .blanco-header-actions .blanco-save::before {
  inline-size: ${String(size.space["2"])}px;
  block-size: ${String(size.space["2"])}px;
}
.blanco-save > span { overflow: hidden; text-overflow: ellipsis; }
.blanco-phone-presence {
  position: absolute;
  inset-block-start: calc(${String(size["header.height"])}px + env(safe-area-inset-top, 0px) + ${String(size.space["2"] * 2)}px);
  inset-inline-end: ${String(size.space["3"])}px;
  z-index: 3;
}
.blanco-phone-presence:empty { display: none; }
.blanco-phone-history {
  display: inline-flex;
  align-items: center;
  gap: ${String(size.space["1"])}px;
}
[data-blanco-phone] .blanco-phone-history .blanco-ui-button {
  min-block-size: ${String(size["target.min"])}px;
  min-inline-size: ${String(size["target.min"])}px;
}
[data-blanco-phone] .blanco-header :is(.blanco-brand, .blanco-document-kind, .blanco-role) {
  position: absolute;
  clip-path: inset(50%);
}
.blanco-access-notice {
  position: absolute;
  display: flex;
  align-items: center;
  gap: ${String(size.space["2"])}px;
  padding: ${String(size.space["2"])}px;
  background: ${color["surface.panel"]};
  border: thin solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.lg)}px;
  box-shadow: ${shadow.float};
  z-index: 5;
  inset-block-start: calc(${String(size["header.height"])}px + ${String(size.space["4"])}px);
  inset-inline-start: 50%;
  transform: translateX(-50%);
  color: ${color["text.warning"]};
  background: ${color["surface.warningSubtle"]};
}
.blanco-header--floating :is(.blanco-header-identity, .blanco-header-actions),
.blanco-dock, .blanco-history-tools, .blanco-zoom-tools {
  display: flex;
  align-items: center;
  gap: var(--blanco-shell-gap);
  border: ${String(thin)}px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.lg)}px;
  background: ${color["surface.panel"]};
  box-shadow: ${shadow.float};
}
.blanco-dock, .blanco-history-tools, .blanco-zoom-tools {
  position: absolute;
  z-index: 2;
  inset-block-end: var(--blanco-shell-inset);
  padding: ${String(size.space["1"])}px;
}
.blanco-history-tools { inset-inline-start: var(--blanco-shell-inset); }
.blanco-history-tools[hidden] { display: none; }
.blanco-zoom-tools {
  inset-inline-end: var(--blanco-shell-inset);
  font-size: ${String(type.metadata.size)}px;
  line-height: ${String(type.metadata.lineHeight)};
  font-variant-numeric: tabular-nums;
}
.blanco-zoom-tools [aria-label="Zoom level"] {
  min-inline-size: ${String(size.space["6"])}px;
  text-align: center;
}
.blanco-dock {
  inset-inline-start: 50%;
  transform: translateX(-50%);
}
[data-blanco-tablet] .blanco-dock {
  box-sizing: border-box;
  block-size: ${String(size["dock.heightTouch"])}px;
  padding-block: 0;
}
@media (${String(breakpoint.tablet.min)}px <= width < ${String(breakpoint.tablet.min + 240)}px) {
  .blanco-dock {
    inset-block-end: calc(var(--blanco-shell-inset) + var(--blanco-ui-target) + ${String(size.space["4"])}px);
  }
}
.blanco-header h1 {
  margin: 0;
  font-size: ${String(type.boardName.size)}px;
  font-weight: ${String(type.boardName.weight)};
  line-height: ${String(type.boardName.lineHeight)};
}
.blanco-brand {
  color: ${color["text.link"]};
  font-weight: ${String(type.bodyStrong.weight)};
}
.blanco-role, .blanco-save {
  border-radius: ${String(size.radius.pill)}px;
  padding: 0 ${String(size.space["2"])}px;
  background: ${color["surface.sunken"]};
  color: ${color["text.secondary"]};
}
.blanco-save {
  margin-inline-start: auto;
  display: inline-flex;
  align-items: center;
  gap: ${String(size.space["2"])}px;
}
.blanco-save::before {
  content: "";
  display: inline-block;
  width: ${String(size.space["2"])}px;
  height: ${String(size.space["2"])}px;
  border-radius: ${String(size.radius.pill)}px;
  background: currentColor;
  flex: none;
}
.blanco-save[data-state] { background: transparent; color: ${color["text.secondary"]}; font-size:${String(type.caption.size)}px; }
.blanco-save[data-state="confirmed"]::before { background: ${color["status.success"]}; }
.blanco-save[data-state="warning"]::before { background: ${color["status.warning"]}; }
.blanco-save[data-state="error"]::before { background: ${color["status.danger"]}; }
.blanco-tool { position: relative; }
.blanco-tool:has([aria-label="Pen options"], [aria-label="Highlighter colour"]) { display: flex; align-items: center; }
.blanco-pen-row,
[data-blanco-board]:not([data-blanco-phone]) .blanco-marker-row {
  position: absolute;
  inset-block-end: calc(100% + var(--blanco-shell-gap));
  inset-inline-start: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: ${String(size.space["2"])}px;
  padding: ${String(size.space["1"])}px ${String(size.space["2"])}px;
  border: ${String(thin)}px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.lg)}px;
  background: ${color["surface.panel"]};
  box-shadow: ${shadow.raised};
  white-space: nowrap;
  z-index: 3;
}
.blanco-pen-chips,
.blanco-marker-row {
  display: flex;
  align-items: center;
  gap: ${String(size.space["1"])}px;
}
[data-blanco-board] .blanco-pen-chip {
  flex-direction: column;
  gap: ${String(size["pen.chipGap"])}px;
  padding-inline: ${String(size.space["1"])}px;
}
.blanco-pen-chip-sample { display: block; flex: none; }
[data-blanco-board] .blanco-pen-chip .blanco-pen-chip-label,
.blanco-pen-group-label {
  font-size: ${String(type.caption.size)}px;
  line-height: ${String(type.caption.lineHeight)};
  white-space: nowrap;
}
.blanco-pen-group-label { color: ${color["text.secondary"]}; }
[data-blanco-phone] .blanco-pen-group-label { display: none; }
.blanco-pen-style-swatch {
  display: inline-block;
  flex: none;
  inline-size: ${String(size.space["4"])}px;
  block-size: ${String(size.space["4"])}px;
  border-radius: ${String(size.radius.pill)}px;
}
.blanco-pen-panel {
  position: absolute;
  inset-block-end: calc(100% + var(--blanco-shell-gap));
  inset-inline-start: 50%;
  transform: translateX(-50%);
  display: grid;
  gap: ${String(size.space["2"])}px;
  padding: ${String(size.space["3"])}px;
  border: ${String(thin)}px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.lg)}px;
  background: ${color["surface.panel"]};
  box-shadow: ${shadow.float};
  width: max-content;
  min-width: ${String(size["colourPicker.width"])}px;
  max-width: calc(100vw - 2 * ${String(size["chrome.inset"])}px);
  box-sizing: border-box;
  z-index: 3;
}
.blanco-pen-widths {
  display: flex;
  gap: ${String(size.space["1"])}px;
  flex-wrap: nowrap;
}
[data-blanco-board] .blanco-pen-widths button {
  flex: 1 0 auto;
  padding-inline: ${String(size.space["2"])}px;
}
[data-blanco-board] .blanco-pen-widths button[aria-pressed="true"] {
  background: ${color["action.primary"]};
  color: ${color["text.onPrimary"]};
}
.blanco-place-hint {
  width:max-content;
  position: absolute;
  inset-block-end: calc(100% + var(--blanco-shell-gap));
  inset-inline-start: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: ${String(size.space["2"])}px;
  padding: ${String(size.space["1"])}px ${String(size.space["3"])}px;
  border: ${String(thin)}px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.pill)}px;
  background: ${color["surface.panel"]};
  box-shadow: ${shadow.raised};
  white-space: nowrap;
  font-size: ${String(type.caption.size)}px;
  z-index: 3;
}
.blanco-place-hint [role="switch"] {
  min-height: ${String(size.space["6"])}px;
  padding: ${String(size.space["1"] / 2)}px ${String(size.space["2"])}px;
  border-radius: ${String(size.radius.pill)}px;
  border: ${String(thin)}px solid ${color["border.default"]};
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
  cursor: pointer;
}
.blanco-place-hint [role="switch"][aria-checked="true"] {
  background: ${color["action.primary"]};
  color: ${color["text.onPrimary"]};
  border-color: ${color["action.primary"]};
}
.blanco-root [data-blanco-stage]:focus-visible {
  outline: ${String(focus)}px solid ${color["focus.ring"]};
  outline-offset: ${String(focus)}px;
}
.blanco-feedback {
  position: absolute;
  inset-inline-start: 0;
  inset-block-end: calc(100% + var(--blanco-shell-gap));
  width: max-content;
  max-width: ${String(size["inspector.width"])}px;
  border: ${String(thin)}px solid ${color["border.default"]};
  border-radius: ${String(size.radius.md)}px;
  background: ${color["surface.panel"]};
  padding: ${String(size.space["1"])}px ${String(size.space["2"])}px;
}
.blanco-feedback:empty { visibility: hidden; }
[data-blanco-sections="present"] :is(.blanco-dock, .blanco-history-tools, .blanco-zoom-tools) {
  visibility: hidden;
}
[data-blanco-tablet]:is(:not([data-blanco-sections="closed"]), :has(.blanco-search-panel, .blanco-search-result)) .blanco-desktop-inspector {
  display: none;
}
.blanco-desktop-inspector .blanco-inspector-panel label:has(input[type="checkbox"]) {
  letter-spacing: normal;
  text-transform: none;
  font-size: ${String(type.body.size)}px;
  font-weight: ${String(type.body.weight)};
}
`;
