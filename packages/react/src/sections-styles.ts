import { breakpoint, color, size, type } from "@blanco/theme";

const gap = size.space["3"];
const inset = size.space["4"];
const target = size["target.min"];
const thin = size.space["1"] / 4;
const focus = size.space["1"] / 2;

export const sectionsCss = `
.blanco-sections-trigger, .blanco-sections-panel button,
.blanco-sections-present button, .blanco-sections-focused button {
  background: ${color["surface.panel"]};
  border: ${String(thin)}px solid ${color["border.strong"]};
  border-radius: ${String(size.radius.md)}px;
  color: ${color["text.primary"]};
  cursor: pointer;
  font: inherit;
  min-block-size: ${String(target)}px;
  min-inline-size: ${String(target)}px;
  padding: ${String(size.space["2"])}px ${String(gap)}px;
}
.blanco-sections-trigger:focus-visible, .blanco-sections-panel :focus-visible,
.blanco-sections-present :focus-visible, .blanco-sections-focused :focus-visible,
.blanco-section-list :focus-visible {
  outline: ${String(focus)}px solid ${color["focus.ring"]};
  outline-offset: -${String(focus)}px;
}
.blanco-sections-trigger {
  position: absolute;
  z-index: 2;
  inset-inline-start: ${String(inset)}px;
  inset-block-end: ${String(inset)}px;
}
.blanco-sections-panel, .blanco-sections-present, .blanco-sections-focused {
  position: absolute;
  z-index: 8;
  box-sizing: border-box;
  border: ${String(thin)}px solid ${color["border.default"]};
  border-radius: ${String(size.radius.lg)}px;
  background: ${color["surface.panel"]};
  padding: ${String(gap)}px;
}
.blanco-sections-panel {
  display: flex;
  flex-direction: column;
  inline-size: ${String(size["inspector.width"] + size.space["6"])}px;
  max-inline-size: calc(100% - ${String(2 * inset)}px);
  max-block-size: calc(100% - ${String(size["header.height"] + target + 3 * inset)}px);
  inset-inline-start: ${String(inset)}px;
  inset-block-end: ${String(target + 2 * inset)}px;
}
.blanco-board-outline {
  inset-block-start: calc(var(--blanco-outline-clearance, ${String(size["header.height"])}px) + ${String(gap)}px);
  inset-block-end: auto;
  max-block-size: calc(100% - var(--blanco-outline-clearance, ${String(size["header.height"])}px) - ${String(target + 3 * inset)}px);
}
.blanco-outline-search {
  display: grid;
  margin-block-end: ${String(gap)}px;
}
.blanco-outline-search-label {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.blanco-outline-search input {
  box-sizing: border-box;
  min-block-size: ${String(target)}px;
  padding-inline: ${String(gap)}px;
  border: ${String(thin)}px solid ${color["border.strong"]};
  border-radius: ${String(size.radius.md)}px;
  background: ${color["surface.sunken"]};
  color: ${color["text.primary"]};
  font: inherit;
}
.blanco-board-outline [data-blanco-outline-row] {
  display: flex;
  align-items: center;
  border-block-start: ${String(thin)}px solid ${color["border.default"]};
}
.blanco-board-outline [data-blanco-outline-row] > button:first-child {
  flex: 1;
  min-inline-size: 0;
  border-block-start: 0;
}
.blanco-board-outline [data-blanco-outline-row][data-frame] > button:first-child {
  font-weight: ${String(type.bodyStrong.weight)};
}
.blanco-board-outline [data-section="true"] > [data-blanco-outline-row]:not([data-frame]) {
  margin-inline-start: ${String(gap)}px;
  border-inline-start: ${String(thin)}px solid ${color["border.default"]};
}
.blanco-board-outline [data-blanco-outline-row] > button + button {
  flex: none;
  inline-size: ${String(target)}px;
  border: 0;
  padding: 0;
}
.blanco-outline-move > span { display: none; }
[data-blanco-phone] .blanco-board-outline [data-blanco-outline-row] > .blanco-outline-move {
  display: inline-flex;
  align-items: center;
  gap: ${String(size.space["1"])}px;
  inline-size: auto;
  padding-inline: ${String(size.space["2"])}px;
}
[data-blanco-phone] .blanco-outline-move > span { display: inline; }
.blanco-board-outline button[aria-pressed="true"] {
  background: ${color["surface.primarySubtle"]};
}
.blanco-outline-problem { color: ${color["text.danger"]}; }
.blanco-sections-panel header, .blanco-sections-present [role="group"] {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${String(size.space["2"])}px;
}
.blanco-sections-panel header { padding-block-end: ${String(gap)}px; }
.blanco-sections-panel h2 { margin-inline-end: auto; }
.blanco-sections-panel h2, .blanco-sections-present h2 {
  margin-block: 0;
  font-size: ${String(type.heading.size)}px;
  font-weight: ${String(type.title.weight)};
  line-height: ${String(type.title.lineHeight)};
}
.blanco-section-list {
  overflow: auto;
  overscroll-behavior: contain;
}
.blanco-section-group-name {
  margin: ${String(gap)}px ${String(size.space["2"])}px ${String(size.space["1"])}px;
  font-weight: ${String(type.bodyStrong.weight)};
}
.blanco-section-list button {
  display: block;
  inline-size: 100%;
  min-block-size: ${String(target)}px;
  min-inline-size: ${String(target)}px;
  border: 0;
  border-block-start: ${String(thin)}px solid ${color["border.default"]};
  background: ${color["surface.panel"]};
  color: inherit;
  padding: ${String(size.space["2"])}px ${String(gap)}px;
  font: inherit;
  text-align: start;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.blanco-section-list button:is(:hover, [aria-selected="true"]) {
  background: ${color["surface.primarySubtle"]};
}
.blanco-section-position, .blanco-sections-present h2 span {
  display: block;
  color: ${color["text.secondary"]};
  font-size: ${String(type.caption.size)}px;
}
.blanco-sections-present, .blanco-sections-focused {
  inset-inline-start: 50%;
  translate: -50% 0;
  inset-block-end: ${String(inset)}px;
  max-inline-size: calc(100% - ${String(2 * inset)}px);
}
.blanco-sections-present {
  display: grid;
  gap: ${String(gap)}px;
  inline-size: max-content;
}
.blanco-sections-present strong { overflow-wrap: anywhere; }
.blanco-sections-present button[aria-disabled="true"], .blanco-sections-panel button:disabled {
  background: ${color["surface.sunken"]};
  color: ${color["text.secondary"]};
  cursor: default;
}
[data-blanco-phone] .blanco-sections-trigger { display: none; }
[data-blanco-phone] .blanco-sections-panel {
  inset: 0;
  max-block-size: none;
  max-inline-size: none;
  inline-size: auto;
  border-radius: 0;
  padding-block-start: max(${String(gap)}px, env(safe-area-inset-top, 0px));
  padding-block-end: max(${String(gap)}px, env(safe-area-inset-bottom, 0px));
}
[data-blanco-phone] .blanco-board-outline {
  inset-block-start: auto;
  inset-block-end: var(--blanco-outline-keyboard, 0px);
  max-block-size: min(82%, calc(var(--blanco-outline-viewport-height, 100%) - ${String(gap)}px));
  border-start-start-radius: ${String(size.radius.lg)}px;
  border-start-end-radius: ${String(size.radius.lg)}px;
}
[data-blanco-phone] .blanco-outline-search input {
  font-size: ${String(type["input.phone"].size)}px;
}
[data-blanco-board]:not([data-blanco-phone]) .blanco-sections-focused {
  inset-block-start: calc(var(--blanco-outline-clearance) + ${String(gap)}px);
  inset-block-end: auto;
}
[data-blanco-phone] .blanco-sections-focused {
  inset-block-end: calc(${String(gap)}px + var(--phone-bar-height, ${String(target)}px));
}
[data-blanco-sections="present"] :is(.blanco-rail, .blanco-phone-bar) { visibility: hidden; }
[data-blanco-phone] .blanco-sections-present {
  inset-block-end: max(${String(gap)}px, env(safe-area-inset-bottom, 0px));
}

.blanco-board-outline { width:min(${String(size["outline.width"])}px,calc(100% - ${String(2 * inset)}px)); }
.blanco-board-outline [data-blanco-outline-row] > button:first-child { display:flex; align-items:center; gap:${String(size.space["2"])}px; }
.blanco-outline-name { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.blanco-board-outline .blanco-section-position { position:absolute; clip-path:inset(50%); width:1px; height:1px; overflow:hidden; }
.blanco-outline-type,.blanco-outline-jump { width:${String(size.space["4"])}px; height:${String(size.space["4"])}px; flex:none; }
.blanco-outline-jump { margin-inline-start:auto; opacity:0; }
.blanco-board-outline button:is(:hover,:focus-visible) .blanco-outline-jump { opacity:1; }
.blanco-board-outline [aria-expanded="false"] svg { transform:rotate(-90deg); }
@media (min-width:${String(breakpoint.desktop.min)}px) and (pointer:fine) {
 .blanco-board-outline [data-blanco-outline-row] > button,.blanco-board-outline .blanco-outline-search input { box-sizing:border-box; min-block-size:${String(size["target.chip"])}px; height:${String(size["target.chip"])}px; padding-block:0; }
}
`;
