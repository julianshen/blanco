import { breakpoint, color, motion, shadow, size, type } from "@blanco/theme";

export const phoneCss = `
[data-blanco-phone] {
  --dialog-safe-top: env(safe-area-inset-top, 0px);
  --dialog-safe-bottom: env(safe-area-inset-bottom, 0px);
  --phone-target: ${String(size["target.min"])}px;
  --phone-space: ${String(size.space["2"])}px;
  --phone-pad: ${String(size.space["3"])}px;
  --phone-radius: ${String(size.radius.xl)}px;
  --phone-fit-width: ${String(size["dock.heightPhone"])}px;
  --phone-bar-height: calc(${String(size["dock.heightPhone"])}px + 2 * var(--phone-space) + env(safe-area-inset-bottom, 0px));
}
[data-blanco-phone] :is(button, a[href], summary, [role="button"], [role="switch"]) {
  -webkit-tap-highlight-color: ${color["action.primary"]}33;
}
[data-blanco-phone] .blanco-header {
  flex-wrap: nowrap;
  gap: 4px;
  padding-inline-start: max(4px, env(safe-area-inset-left, 0px));
  padding-inline-end: max(4px, env(safe-area-inset-right, 0px));
}
[data-blanco-phone] .blanco-header h1 {
  overflow-wrap: anywhere;
}
[data-blanco-phone] .blanco-desktop-inspector,
[data-blanco-phone] .blanco-rail {
  display: none;
}
.blanco-phone {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 3;
  color: ${color["text.primary"]};
}
.blanco-phone-bar,
.blanco-phone-sheet,
.blanco-phone-message {
  position: absolute;
  inset-inline-start: env(safe-area-inset-left, 0px);
  inset-inline-end: env(safe-area-inset-right, 0px);
  box-sizing: border-box;
  background: ${color["surface.panel"]};
  pointer-events: auto;
}
.blanco-phone-bar {
  inset-inline-start: max(var(--phone-space), env(safe-area-inset-left, 0px));
  inset-inline-end: max(var(--phone-space), env(safe-area-inset-right, 0px));
  inset-block-end: max(var(--phone-space), env(safe-area-inset-bottom, 0px));
  display: flex;
  align-items: stretch;
  justify-content: space-evenly;
  flex-wrap: wrap;
  gap: ${String(size.space["1"])}px;
  padding: var(--phone-space);
  border: 1px solid ${color["border.subtle"]};
  border-radius: var(--phone-radius);
  box-shadow: ${shadow.float};
}
.blanco-phone-bar button {
  display: inline-grid;
  justify-items: center;
  align-content: center;
  gap: 2px;
  flex: 1 0 auto;
  padding-inline: var(--phone-space);
  border-radius: ${String(size.radius.md)}px;
  font-size: ${String(type.caption.size)}px;
  line-height: ${String(type.caption.lineHeight)};
}
.blanco-phone-bar button span {
  font-size: ${String(type.title.size)}px;
}
.blanco-phone .blanco-phone-dock {
  inset-inline-start: calc(var(--phone-space) + env(safe-area-inset-left, 0px));
  inset-inline-end: calc(var(--phone-space) + env(safe-area-inset-right, 0px));
  inset-block-end: calc(var(--phone-space) + env(safe-area-inset-bottom, 0px));
  block-size: ${String(size["dock.heightPhone"])}px;
  padding-block: 0;
  align-items: center;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
}
.blanco-phone .blanco-phone-dock:has(.blanco-phone-comment) {
  grid-auto-columns: minmax(max-content, 1fr);
}
.blanco-phone .blanco-phone-dock > button {
  position: relative;
  block-size: ${String(size["dock.heightTouch"])}px;
  display: grid;
  padding-block: 0;
  padding-inline: 2px;
}
.blanco-phone .blanco-phone-dock .blanco-phone-dock-label { font-size: inherit; }
@media (width < ${String(breakpoint.phone.compactBelow)}px) {
  .blanco-phone .blanco-phone-dock {
    padding-inline: ${String(size.space["1"])}px;
    gap: ${String(size.space["1"] / 2)}px;
  }
  .blanco-phone .blanco-phone-dock .blanco-phone-dock-label {
    display: none;
  }
}
.blanco-phone-fit, .blanco-phone-selection, .blanco-phone-tool-hint {
  position: absolute;
  inset-block-end: var(--phone-bar-height);
  pointer-events: auto;
  box-shadow: ${shadow.float};
  background: ${color["surface.panel"]};
}
.blanco-phone-fit {
  inset-inline-end: calc(var(--phone-space) + env(safe-area-inset-right, 0px));
  inline-size: var(--phone-fit-width);
  justify-content: center;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding-inline: 8px;
}
.blanco-phone-tool-hint {
  inset-inline-start: max(var(--phone-pad), env(safe-area-inset-left, 0px));
  padding: var(--phone-space);
  border-radius: var(--phone-radius);
}
.blanco-phone-selection {
  inset-inline: calc(var(--phone-space) + env(safe-area-inset-left, 0px)) calc(var(--phone-space) + env(safe-area-inset-right, 0px));
  box-sizing: border-box;
  block-size: ${String(size["dock.heightTouch"])}px;
  display: flex;
  gap: ${String(size.space["1"])}px;
  padding: ${String(size.space["1"])}px;
  border-radius: var(--phone-radius);
}
/* Allocate space from each label's width before sharing the space left beside Fit. */
.blanco-phone .blanco-phone-selection > button {
  flex: 1 1 auto;
  white-space: nowrap;
  padding-inline: ${String(size.space["1"])}px;
}
.blanco-phone:has(.blanco-phone-fit) .blanco-phone-selection {
  inset-inline-end: calc(2 * var(--phone-space) + var(--phone-fit-width) + env(safe-area-inset-right, 0px));
}
.blanco-phone .blanco-line-style-sheet,
.blanco-phone .blanco-pose-dialog { z-index: 10; }
.blanco-phone[data-selection-bar="true"] .blanco-phone-message {
  bottom: calc(var(--phone-bar-height) + ${String(size["dock.heightTouch"])}px + var(--phone-space));
}
.blanco-command-palette[data-keyboard-dialog] {
  overflow: auto;
}
.blanco-command-palette[data-keyboard-dialog] [role="listbox"] {
  min-height: var(--phone-target);
}
/* Leave room for the input and a result in a very short pane. */
.blanco-command-palette[data-keyboard-dialog="compact"] {
  --palette-padding: 0px;
  --palette-gap: 0px;
}
.blanco-command-palette[data-keyboard-dialog="compact"] :is(h2, [role="status"]) {
  position: absolute;
  clip-path: inset(50%);
  width: 1px;
  height: 1px;
  overflow: hidden;
}
.blanco-phone .blanco-pose-dialog {
  --blanco-inspector-field-height: ${String(size["target.min"])}px;
  --dialog-top: 0px;
  --dialog-height: 100%;
  --pose-padding: ${String(size.space["4"])}px;
  position: absolute;
  top: calc(var(--dialog-top) + var(--dialog-height) / 2);
  left: 50%;
  transform: translate(-50%, -50%);
  width: min(calc(100% - ${String(size.space["5"])}px), ${String(size["inspector.width"])}px);
  padding: var(--pose-padding);
  max-height: calc(var(--dialog-height) - 2 * var(--pose-padding));
  overflow: auto;
  background: ${color["surface.panel"]};
  border-radius: ${String(size.radius.xl)}px;
  box-shadow: ${shadow.overlay};
  pointer-events: auto;
}
.blanco-phone[data-selection-bar="true"] .blanco-phone-sheet:is([data-height="half"], [data-height="peek"]):not(:has(.blanco-phone-menu), [data-short-editor]) {
  inset-block-end: calc(var(--phone-bar-height) + 2 * var(--phone-target) + 16px);
}
.blanco-phone :is(button, a, input, textarea, select, summary, [role="button"], [role="option"]) {
  min-width: var(--phone-target);
  min-height: var(--phone-target) !important;
  box-sizing: border-box;
}
.blanco-phone :is(input, textarea, select) {
  font-size: ${String(type["input.phone"].size)}px !important;
}
.blanco-phone button {
  border: 1px solid ${color["border.default"]};
  border-radius: ${String(size.radius.md)}px;
  color: ${color["text.primary"]};
  background: ${color["surface.panel"]};
  font-family: inherit;
}
.blanco-phone button:not(:disabled):is([aria-pressed="true"], [aria-expanded="true"]) {
  border-color: ${color["action.primary"]};
  color: ${color["text.link"]};
  background: ${color["surface.primarySubtle"]};
}
.blanco-phone button:is(:disabled, [aria-disabled="true"]) {
  color: ${color["text.secondary"]};
  background: transparent;
  border-color: ${color["border.subtle"]};
}
.blanco-phone button:is(:disabled, [aria-disabled="true"]) .blanco-ui-icon {
  color: ${color["text.secondary"]};
}
.blanco-phone :focus-visible {
  outline: 2px solid ${color["focus.ring"]};
  outline-offset: -2px;
}
.blanco-phone-sheet {
  display: flex;
  flex-direction: column;
  inset-block-end: var(--phone-bar-height);
  max-height: min(var(--phone-creation-sheet-limit, 100%), 51%, calc(var(--phone-visual-height) - var(--phone-bar-height)));
  border: 1px solid ${color["border.subtle"]};
  border-start-start-radius: var(--phone-radius);
  border-start-end-radius: var(--phone-radius);
  box-shadow: ${shadow.overlay};
  transition: max-height ${String(motion.sheet)}ms ease;
}
.blanco-phone-sheet[data-height="full"] {
  max-height: min(var(--phone-creation-sheet-limit, 100%), 82%, calc(var(--phone-visual-height) - var(--phone-bar-height)));
}
.blanco-phone [hidden] {
  display: none;
}
.blanco-phone-handle {
  align-self: center;
  display: grid;
  place-items: center;
  touch-action: none;
  width: calc(2 * var(--phone-target));
  border: 0 !important;
}
.blanco-phone-handle span {
  display: block;
  border-radius: ${String(size.radius.pill)}px;
  background: ${color["text.secondary"]};
  width: ${String(size["sheet.handleWidth"])}px;
  height: ${String(size.space["1"])}px;
}
.blanco-phone-sheet-title {
  display: flex;
  align-items: center;
  gap: var(--phone-space);
  padding: 0 var(--phone-pad) var(--phone-space);
}
.blanco-phone-back {
  inline-size: var(--phone-target);
  padding: 0;
}
.blanco-phone-sheet h2 {
  min-width: 0;
  margin: 0;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
  font-size: ${String(type.title.size)}px;
}
.blanco-phone-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  border-block-start: 1px solid ${color["border.subtle"]};
}
.blanco-phone-body nav {
  max-width: 100%;
}
.blanco-phone-sheet[data-editing-sticky="true"] .blanco-phone-handle,
.blanco-phone-sheet[data-editing-sticky="true"] [data-blanco-inspector-node] > :is(label:not(:has(textarea)), .blanco-inspector-disclosure) {
  display: none !important;
}
.blanco-phone-sheet[data-editing-sticky="true"] footer {
  align-items: center;
  justify-content: space-between;
}
.blanco-phone-menu {
  display: grid;
  gap: var(--phone-space);
  padding: var(--phone-pad);
}
.blanco-phone[data-moving] :is(.blanco-phone-bar, .blanco-phone-fit, .blanco-phone-selection) {
  display: none;
}
.blanco-phone[data-moving] .blanco-phone-sheet {
  inset-block-end: max(var(--phone-space), env(safe-area-inset-bottom, 0px));
}
.blanco-phone-offsets {
  display: grid;
  gap: var(--phone-space);
}
.blanco-phone-offsets > label {
  display: grid;
  gap: var(--phone-space);
}
.blanco-phone-offsets input { min-width: 0; width: 100%; }
.blanco-phone-nudges {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--phone-space);
  border: 0;
  padding: 0;
  margin: 0;
}
.blanco-phone-nudges legend { margin-block-end: var(--phone-space); }
.blanco-phone-menu-group {
  display: grid;
  gap: var(--phone-space);
}
.blanco-phone-tool-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: var(--phone-space);
}
.blanco-phone .blanco-ui-button[data-variant="secondary"] {
  border: 1px solid ${color["border.default"]};
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
}
.blanco-phone .blanco-ui-button[data-variant="danger"] {
  border: 1px solid ${color["border.subtle"]};
  background: ${color["surface.dangerSubtle"]};
  color: ${color["text.danger"]};
}
.blanco-phone .blanco-ui-button:is(:disabled, [aria-disabled="true"]) {
  border-color: ${color["border.subtle"]};
  background: transparent;
  color: ${color["text.secondary"]};
}
.blanco-phone-insert-action {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  box-sizing: border-box;
  min-height: var(--phone-target);
  padding: var(--phone-space);
  border: 0;
  border-radius: ${String(size.radius.lg)}px;
  background: ${color["surface.sunken"]};
  color: ${color["text.primary"]};
}
.blanco-phone-insert-action > .blanco-ui-icon {
  inline-size: ${String(size["icon.sizeLarge"])}px;
  block-size: ${String(size["icon.sizeLarge"])}px;
}
.blanco-phone-insert-action > button {
  min-width: 0;
  min-height: var(--phone-target) !important;
  padding: 0;
  border: 0 !important;
  background: transparent !important;
  color: inherit;
  font: inherit;
  font-size: ${String(type.caption.size)}px;
  line-height: ${String(type.caption.lineHeight)};
  text-align: center;
}
.blanco-phone .blanco-phone-tool {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: center;
  align-content: center;
  gap: 4px;
  min-height: var(--phone-target);
  padding: var(--phone-space);
  border: 0;
  border-radius: ${String(size.radius.lg)}px;
  background: ${color["surface.sunken"]};
  color: ${color["text.primary"]};
  font-size: ${String(type.caption.size)}px;
  line-height: ${String(type.caption.lineHeight)};
  text-align: center;
}
.blanco-phone .blanco-phone-tool > .blanco-ui-icon {
  inline-size: ${String(size["icon.sizeLarge"])}px;
  block-size: ${String(size["icon.sizeLarge"])}px;
}
.blanco-phone .blanco-phone-tool[aria-pressed="true"] {
  background: ${color["surface.primarySubtle"]};
  color: ${color["text.link"]};
}
.blanco-phone-tool[aria-disabled="true"] {
  color: ${color["text.secondary"]};
}
.blanco-phone-tool[aria-disabled="true"] .blanco-ui-icon {
  color: ${color["text.secondary"]};
}
.blanco-phone-tool-label {
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: ${String(type.caption.size)}px;
  line-height: ${String(type.caption.lineHeight)};
}
.blanco-phone-tool-indicator {
  position: absolute;
  inset-block-start: 4px;
  inset-inline-end: 4px;
  color: ${color["text.link"]};
  font-size: ${String(type.caption.size)}px;
}
.blanco-phone-reason {
  display: block;
  font-size: ${String(type.caption.size)}px;
  color: ${color["text.secondary"]};
}
.blanco-phone-tool-reason {
  grid-column: 1 / -1;
  color: ${color["text.secondary"]};
  font-size: ${String(type.metadata.size)}px;
  letter-spacing: normal;
  text-transform: none;
}
.blanco-phone-segmented {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2px;
  padding: 2px;
  border: 1px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.md)}px;
  background: ${color["surface.sunken"]};
}
.blanco-phone-segment {
  min-height: var(--phone-target);
  border: 0;
  border-radius: ${String(size.radius.sm)}px;
  background: transparent;
  color: ${color["text.primary"]};
  font-size: ${String(type.caption.size)}px;
}
.blanco-phone-segment[aria-pressed="true"] {
  background: ${color["surface.primarySubtle"]};
  color: ${color["text.link"]};
}
.blanco-phone-segment[aria-disabled="true"] {
  color: ${color["text.secondary"]};
  background: transparent;
}
.blanco-phone-switch {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  min-height: var(--phone-target);
  padding-inline: var(--phone-space);
  border: 1px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.md)}px;
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
  font-size: ${String(type.caption.size)}px;
}
.blanco-phone-switch[aria-disabled="true"] {
  background: transparent;
  color: ${color["text.secondary"]};
}
.blanco-phone .blanco-phone-dock > button {
  font-size: ${String(type.caption.size)}px;
  line-height: ${String(type.caption.lineHeight)};
}
.blanco-phone-shapes > summary {
  cursor: pointer;
}
.blanco-phone-shapes { display: grid; gap: var(--phone-space); }
.blanco-phone-shapes[open] > .blanco-phone-tool-grid { grid-column: 1 / -1; }
.blanco-phone-create > .blanco-phone-tool-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.blanco-phone-create > .blanco-phone-tool-grid > .blanco-phone-tool,
.blanco-phone-create > .blanco-phone-tool-grid > .blanco-phone-insert-action,
.blanco-phone-create .blanco-phone-shapes > summary {
  box-sizing: border-box;
  block-size: ${String(size["sheet.createTile"])}px;
  padding-inline: ${String(size.space["1"])}px;
}
.blanco-phone-described-tool {
  display: grid;
  text-align: center;
  overflow-wrap: anywhere;
}
.blanco-phone-create .blanco-phone-described-tool {
  min-block-size: ${String(size["sheet.createTile"])}px;
}
.blanco-phone-create .blanco-phone-tool-label, .blanco-phone-create .blanco-phone-insert-action > button {
  font-size: ${String(type.dockLabel.size)}px; line-height: ${String(type.dockLabel.lineHeight)};
  font-weight: ${String(type.dockLabel.weight)};
}
.blanco-phone-create .blanco-phone-shapes[open] { grid-column: 1 / -1; }
.blanco-phone-create .blanco-phone-shapes[open] > .blanco-phone-tool-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.blanco-phone-create h3, .blanco-phone-view h3 { font-size: ${String(type.bodyStrong.size)}px; margin: 0; }
.blanco-phone-view {
  display: grid;
  gap: var(--phone-space);
}
.blanco-phone-view .blanco-phone-grid-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2px;
  margin-block: 4px;
  padding: 2px;
  border: 1px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.md)}px;
  background: ${color["surface.sunken"]};
}
.blanco-phone-view .blanco-phone-grid-options > button {
  min-height: var(--phone-target);
  border: 0;
  border-radius: ${String(size.radius.sm)}px;
  background: transparent;
  color: ${color["text.primary"]};
  font-size: ${String(type.caption.size)}px;
}
.blanco-phone-view [role="switch"] {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: var(--phone-target);
  padding-inline: var(--phone-space);
  border: 1px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.md)}px;
  background: ${color["surface.panel"]};
  color: ${color["text.primary"]};
  font-size: ${String(type.caption.size)}px;
}
.blanco-phone-view [role="switch"][aria-checked="true"] {
  border-color: ${color["action.primary"]};
  background: ${color["surface.primarySubtle"]};
  color: ${color["text.link"]};
}
.blanco-phone-grid-current {
  display: inline-grid;
  place-items: center;
  padding-inline: var(--phone-space);
  border-radius: ${String(size.radius.sm)}px;
  color: ${color["text.link"]};
  background: ${color["surface.primarySubtle"]};
}
.blanco-phone-camera {
  display: flex;
  flex-wrap: wrap;
  gap: var(--phone-space);
}
.blanco-phone-sheet footer {
  display: flex;
  flex: none;
  justify-content: flex-end;
  padding: var(--phone-space) var(--phone-pad);
  border-block-start: 1px solid ${color["border.subtle"]};
  background: ${color["surface.panel"]};
}
.blanco-phone .blanco-phone-primary {
  padding-inline: var(--phone-pad);
  color: ${color["text.onPrimary"]};
  background: ${color["action.primary"]};
}
.blanco-phone-message {
  bottom: var(--phone-bar-height);
  z-index: 1;
  padding: var(--phone-space) var(--phone-pad);
  color: ${color["text.danger"]};
  background: ${color["surface.dangerSubtle"]};
}
.blanco-phone[data-keyboard="true"] :is(.blanco-phone-bar, .blanco-phone-fit, .blanco-phone-selection),
.blanco-phone[data-keyboard="true"] .blanco-phone-handle {
  display: none;
}
.blanco-phone[data-keyboard="true"] .blanco-phone-sheet {
  inset-block-end: var(--phone-keyboard);
  max-height: min(100%, var(--phone-visual-height));
  padding-block-end: env(safe-area-inset-bottom, 0px);
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  .blanco-phone-sheet { transition: none; }
}
.blanco-phone .blanco-phone-dock > button,
.blanco-phone .blanco-phone-dock > .blanco-ui-button {
  border: 0;
  background: transparent;
}
.blanco-phone .blanco-phone-dock > button:is([aria-pressed="true"], [aria-expanded="true"]) {
  border: 0;
  background: ${color["surface.primarySubtle"]};
  color: ${color["action.primary"]};
}
.blanco-phone .blanco-phone-dock > button:is([aria-pressed="true"], [aria-expanded="true"]) .blanco-ui-icon { color: ${color["action.primary"]}; }
.blanco-phone .blanco-phone-dock > button:is([aria-pressed="true"], [aria-expanded="true"])::after {
  content: "";
  position: absolute;
  inset-block-end: ${String(size.space["1"])}px;
  inset-inline: 0;
  margin-inline: auto;
  inline-size: ${String(size.space["5"])}px;
  block-size: ${String(size["selection.outline"])}px;
  border-radius: ${String(size.radius.pill)}px;
  background: ${color["action.primary"]};
}
@media (height < 500px) and (orientation: landscape) {
  .blanco-phone-bar { padding: 4px; }
  .blanco-phone-sheet:not([data-height="peek"]) {
    max-height: calc(var(--phone-visual-height) - var(--phone-bar-height));
  }
  .blanco-phone[data-keyboard="true"] .blanco-phone-sheet {
    max-height: var(--phone-visual-height);
  }
}
.blanco-phone .blanco-phone-sheet[data-phone-menu="more"] {
  max-height: calc(min(100%, var(--phone-visual-height)) - var(--phone-bar-height) - ${String(size["header.height"])}px - 2 * var(--phone-space) - env(safe-area-inset-top, 0px) - var(--phone-notice-clearance, 0px));
}
.blanco-phone .blanco-phone-sheet[data-short-editor] {
  height: min(100%, var(--phone-visual-height));
  max-height: min(100%, var(--phone-visual-height));
  inset-block-end: var(--phone-keyboard);
  padding-block-end: env(safe-area-inset-bottom, 0px);
}
[data-blanco-phone] :is([role="dialog"], [role="alertdialog"], .blanco-ui-menu, .blanco-phone-sheet, dialog, form)
  button:is(:not(:empty):not(:has(*)), [data-blanco-text-action]):not([role="switch"], .blanco-phone-insert-action > button) {
  font-size: ${String(type["button.phone"].size)}px;
  min-inline-size: var(--phone-target);
  min-block-size: var(--phone-target);
}
`;
