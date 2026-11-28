import { color, size, type } from "@blanco/theme";

const thin = size.space["1"] / 4;
const focus = size.space["1"] / 2;

export const chromeCss = `
.blanco-root {
  position: relative;
  width: 100%;
  height: 100%;
  color: ${color["text.primary"]};
  font: ${String(type.body.size)}px / ${String(type.body.lineHeight)} system-ui, sans-serif;
}
.blanco-header {
  position: relative;
  z-index: 1;
  box-sizing: border-box;
  min-height: ${String(size["header.height"])}px;
  display: flex;
  align-items: center;
  gap: ${String(size.space["4"])}px;
  padding: ${String(size.space["2"])}px ${String(size.space["4"])}px;
  background: ${color["surface.panel"]};
  border-bottom: ${String(thin)}px solid ${color["border.default"]};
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
  border: ${String(thin)}px solid ${color["border.default"]};
  border-radius: ${String(size.radius.md)}px;
  background: ${color["surface.panel"]};
}
.blanco-tool { position: relative; }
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
