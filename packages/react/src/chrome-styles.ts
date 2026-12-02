import { breakpoint, color, font, shadow, size, type } from "@blanco/theme";

const thin = size.space["1"] / 4;
const focus = size.space["1"] / 2;

export const chromeCss = `
.blanco-root {
  --header-action: ${color["action.primary"]};
  --header-on-action: ${color["text.onPrimary"]};
  --header-action-radius: ${String(size.radius.sm)}px;
  position: relative;
  width: 100%;
  height: 100%;
  color: ${color["text.primary"]};
  font: ${String(type.body.size)}px / ${String(type.body.lineHeight)} ${font.ui};
}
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
@media (min-width: ${String(breakpoint.desktop.min)}px) {
  .blanco-header { block-size: ${String(size["header.height"])}px; flex-wrap: nowrap; }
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
  font-weight: ${String(type.heading.weight)};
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
  flex-wrap: nowrap;
  padding-block: 0;
  min-block-size: calc(${String(size["header.height"])}px + env(safe-area-inset-top, 0px));
  padding-block-start: env(safe-area-inset-top, 0px);
}
[data-blanco-phone] .blanco-header-logo {
  block-size: ${String(size["target.min"])}px;
  inline-size: ${String(size["target.min"])}px;
}
[data-blanco-phone] .blanco-header-title > :is(button, span) { white-space: nowrap; }
[data-blanco-phone] .blanco-header-identity { flex: 1; gap: ${String(size.space["1"])}px; }
[data-blanco-phone] .blanco-header-actions {
  max-inline-size: calc(100% - var(--blanco-ui-target) - ${String(size.space["4"])}px);
  min-inline-size: 0;
  gap: ${String(size.space["1"])}px;
  font-size: ${String(type.caption.size)}px;
}
[data-blanco-phone] .blanco-header-actions .blanco-save { min-inline-size: 0; }
.blanco-save > span { overflow: hidden; text-overflow: ellipsis; }
.blanco-phone-presence {
  position: absolute;
  inset-block-start: calc(${String(size["header.height"])}px + env(safe-area-inset-top, 0px) + ${String(size.space["2"])}px);
  inset-inline-end: ${String(size.space["3"])}px;
  z-index: 3;
}
.blanco-phone-presence:empty { display: none; }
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
.blanco-history-tools {
  position: absolute;
  z-index: 2;
  inset-block-end: ${String(size.space["3"])}px;
  inset-inline-start: ${String(size.space["3"])}px;
  display: flex;
  gap: ${String(size.space["1"])}px;
  padding: ${String(size.space["1"])}px;
  border: thin solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.pill)}px;
  background: ${color["surface.panel"]};
  box-shadow: ${shadow.float};
}
.blanco-header h1 {
  margin: 0;
  font-size: ${String(type.title.size)}px;
  font-weight: ${String(type.title.weight)};
}
.blanco-brand {
  color: ${color["text.link"]};
  font-weight: ${String(type.heading.weight)};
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
.blanco-save[data-state="confirmed"] { background: ${color["surface.successSubtle"]}; color: ${color["text.success"]}; }
.blanco-save[data-state="warning"] { background: ${color["surface.warningSubtle"]}; color: ${color["text.warning"]}; }
.blanco-save[data-state="error"] { background: ${color["surface.dangerSubtle"]}; color: ${color["text.danger"]}; }
.blanco-rail {
  position: absolute;
  z-index: 1;
  inset-inline-start: ${String(size.space["3"])}px;
  top: 50%;
  transform: translateY(-50%);
}
.blanco-rail [role="toolbar"], .blanco-shapes {
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: ${String(size.space["1"])}px;
  box-sizing: border-box;
  width: ${String(size["toolRail.width"])}px;
  padding: ${String(size.space["1"])}px;
  border: thin solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.lg)}px;
  box-shadow: ${shadow.float};
  background: ${color["surface.panel"]};
}
.blanco-tool { position: relative; }
.blanco-rail-divider {
  align-self: stretch;
  border-block-start: thin solid ${color["border.subtle"]};
}
.blanco-rail button {
  display: grid;
  place-items: center;
  border: ${String(thin)}px solid transparent;
  border-radius: ${String(size.radius.sm)}px;
  min-height: ${String(size["target.desktop"])}px;
  min-width: ${String(size["target.desktop"])}px;
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
  font: inherit;
  cursor: pointer;
}
.blanco-tool > button { font-size: ${String(type.title.size)}px; }
.blanco-rail button:hover { background: ${color["surface.sunken"]}; }
.blanco-rail button[aria-pressed="true"] {
  background: ${color["surface.primarySubtle"]};
  border-color: ${color["action.primary"]};
  color: ${color["text.link"]};
}
.blanco-rail button[aria-disabled="true"] {
  color: ${color["text.secondary"]};
  background: ${color["surface.sunken"]};
  cursor: default;
}
.blanco-rail button:focus-visible, .blanco-root [data-blanco-stage]:focus-visible {
  outline: ${String(focus)}px solid ${color["focus.ring"]};
  outline-offset: ${String(focus)}px;
}
.blanco-tooltip, .blanco-shapes, .blanco-feedback {
  position: absolute;
  inset-inline-start: calc(100% + ${String(size.space["2"])}px);
  top: 0;
  width: max-content;
  border: ${String(thin)}px solid ${color["border.default"]};
  border-radius: ${String(size.radius.sm)}px;
  background: ${color["surface.panel"]};
  padding: ${String(size.space["1"])}px ${String(size.space["2"])}px;
}
.blanco-shapes { align-items: stretch; }
.blanco-shapes button { width: 100%; font: inherit; }
.blanco-tooltip { visibility: hidden; pointer-events: none; }
.blanco-tool > button:not([aria-expanded="true"]):is(:hover,:focus-visible) + .blanco-tooltip {
  visibility: visible;
}
.blanco-feedback {
  top: auto;
  bottom: 0;
  max-width: ${String(size["inspector.width"])}px;
}
.blanco-feedback:empty { visibility: hidden; }
@media (pointer: coarse) {
  .blanco-rail button { min-height: ${String(size["target.min"])}px; min-width: ${String(size["target.min"])}px; }
  .blanco-rail [role="toolbar"] { width: max-content; }
}
`;
