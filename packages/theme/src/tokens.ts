// Generated from docs/design/tokens.json by tools/design/generate-theme.mjs. Do not edit.

export const color = {
  "text.primary": "#292735",
  "text.secondary": "#676478",
  "text.onPrimary": "#ffffff",
  "text.link": "#6650c7",
  "text.success": "#167465",
  "text.warning": "#8a5a14",
  "text.danger": "#b3261e",
  "surface.canvas": "#f8f7fb",
  "canvas.dot": "#d4d2df",
  "canvas.grid.line": "#e0dee9",
  "surface.panel": "#ffffff",
  "surface.sunken": "#eeeef3",
  "surface.primarySubtle": "#eee9ff",
  "surface.successSubtle": "#dff3eb",
  "surface.warningSubtle": "#fbf0dc",
  "surface.dangerSubtle": "#fbeae9",
  "border.default": "#d9d7e4",
  "border.subtle": "#e0dee9",
  "border.strong": "#78778c",
  "action.primary": "#6650c7",
  "action.primaryHover": "#5843b3",
  "action.ghostHover": "#eeeef3",
  "focus.ring": "#6650c7",
  "status.success": "#167465",
  "status.warning": "#c47f1d",
  "outline.warning": "#8a5a14",
  "status.danger": "#b3261e",
  "sticky.yellow": "#fff0b3",
  "sticky.purple": "#eadbfa",
  "sticky.green": "#cdebdc",
  "sticky.orange": "#ffad61",
  "sticky.pink": "#ffb3dc",
  "sticky.coral": "#ff9695",
  "sticky.blue": "#8fc9ff",
  "sticky.teal": "#7de4d3",
  "sticky.lime": "#c6ef7c",
  "sticky.violet": "#c6a5ff",
  "sticky.grey": "#d1d5e2",
  "accent.purple": "#ddd9ee",
  "accent.blue": "#b6d8ed",
  "accent.green": "#c4e5d3",
  "presence.1": "#6650c7",
  "presence.2": "#167465",
  "presence.3": "#a8431f",
  "presence.4": "#1f5fa8",
  "presence.5": "#8a2f7a",
  "presence.6": "#5c6417",
} as const;

export const size = {
  space: {
    "1": 4,
    "2": 8,
    "3": 12,
    "4": 16,
    "5": 24,
    "6": 32,
  },
  radius: {
    sm: 4,
    md: 8,
    lg: 12,
    xl: 16,
    pill: 999,
  },
  "icon.size": 20,
  "icon.stroke": 1.75,
  "icon.sizeLarge": 24,
  "canvas.dotSize": 1,
  "canvas.dotSpacing": 20,
  "canvas.grid.spacing": 16,
  "canvas.grid.dotSize": 1.5,
  "canvas.grid.lineWidth": 1,
  "sticky.size": 160,
  "sticky.padding": 16,
  "target.min": 44,
  "target.desktop": 40,
  "target.chip": 36,
  "handle.size": 8,
  "handle.hit": 12,
  "handle.rotateGap": 24,
  "header.height": 48,
  "toolRail.width": 48,
  "inspector.width": 320,
  "hitTolerance.touch": 12,
  "hitTolerance.mouse": 4,
  "overlayInspector.width": 320,
} as const;

export const type = {
  label: {
    size: 11,
    weight: 500,
    lineHeight: 1.3,
    transform: "uppercase",
    tracking: 0.04,
  },
  caption: {
    size: 12,
    weight: 400,
    lineHeight: 1.4,
  },
  body: {
    size: 14,
    weight: 400,
    lineHeight: 1.45,
  },
  bodyStrong: {
    size: 14,
    weight: 500,
    lineHeight: 1.45,
  },
  title: {
    size: 18,
    weight: 600,
    lineHeight: 1.3333333333333333,
  },
  boardName: {
    size: 16,
    weight: 500,
    lineHeight: 1.5,
  },
  button: {
    size: 14,
    weight: 500,
    lineHeight: 1.4285714285714286,
  },
  note: {
    size: 16,
    weight: 400,
    lineHeight: 1.5,
  },
  metadata: {
    size: 12,
    weight: 400,
    lineHeight: 1.3333333333333333,
  },
  heading: {
    size: 20,
    weight: 600,
    lineHeight: 1.3,
  },
  "input.phone": {
    size: 16,
    weight: 400,
    lineHeight: 1.45,
  },
} as const;

export const font = {
  ui: '"Inter", "Noto Sans TC", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang TC", sans-serif',
} as const;

export const shadow = {
  raised: "0 1px 3px rgba(41,39,53,0.08)",
  float: "0 4px 16px rgba(41,39,53,0.10)",
  overlay: "0 12px 32px rgba(41,39,53,0.16)",
} as const;

export const breakpoint = {
  phone: {
    max: 599,
    layout: "sheet",
    verifyAt: [360, 390],
  },
  tablet: {
    min: 600,
    max: 1023,
    layout: "sheet-or-overlay-inspector",
    verifyAt: [768],
  },
  desktop: {
    min: 1024,
    layout: "sidebar",
    verifyAt: [1440],
  },
} as const;

export const motion = {
  fast: 120,
  standard: 200,
  sheet: 240,
} as const;
