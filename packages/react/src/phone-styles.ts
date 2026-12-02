import { color, motion, shadow, size, type } from "@blanco/theme";

export const phoneCss = `
[data-blanco-phone] {
  --phone-target: ${String(size["target.min"])}px;
  --phone-space: ${String(size.space["2"])}px;
  --phone-pad: ${String(size.space["3"])}px;
  --phone-radius: ${String(size.radius.xl)}px;
  --phone-bar-height: calc(
    var(--phone-target) + 4 * var(--phone-space) + env(safe-area-inset-bottom, 0px)
  );
}
[data-blanco-phone] .blanco-header {
  flex-wrap: wrap;
  gap: var(--phone-space);
  padding-block-start: max(var(--phone-space), env(safe-area-inset-top, 0px));
  padding-inline-start: max(var(--phone-pad), env(safe-area-inset-left, 0px));
  padding-inline-end: max(var(--phone-pad), env(safe-area-inset-right, 0px));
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
.blanco-phone :is(button, a, input, textarea, select, [role="button"], [role="option"]) {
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
.blanco-phone button:disabled {
  color: ${color["text.secondary"]};
  background: ${color["surface.sunken"]};
}
.blanco-phone :focus-visible {
  outline: 2px solid ${color["focus.ring"]};
  outline-offset: -2px;
}
.blanco-phone-sheet {
  display: flex;
  flex-direction: column;
  inset-block-end: var(--phone-bar-height);
  max-height: min(51%, calc(var(--phone-visual-height) - var(--phone-bar-height)));
  border: 1px solid ${color["border.subtle"]};
  border-start-start-radius: var(--phone-radius);
  border-start-end-radius: var(--phone-radius);
  box-shadow: ${shadow.overlay};
  transition: max-height ${String(motion.sheet)}ms ease;
}
.blanco-phone-sheet[data-height="full"] {
  max-height: min(82%, calc(var(--phone-visual-height) - var(--phone-bar-height)));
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
  width: var(--phone-target);
  height: ${String(size.space["1"])}px;
}
.blanco-phone-sheet-title {
  display: flex;
  align-items: center;
  gap: var(--phone-space);
  padding: 0 var(--phone-pad) var(--phone-space);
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
.blanco-phone-menu {
  display: grid;
  gap: var(--phone-space);
  padding: var(--phone-pad);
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
.blanco-phone[data-keyboard="true"] .blanco-phone-bar,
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
`;
