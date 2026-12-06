const coreTypes: Readonly<Record<string, string>> = {
  "core.sticky": "Sticky note",
  "core.section": "Frame",
  "core.text": "Text",
  "core.connector": "Connector",
  "core.rect": "Rectangle",
  "core.ellipse": "Ellipse",
  "core.freehand": "Freehand",
  "core.group": "Group",
  "core.image": "Image",
};
export function objectTypeLabel(type: string): string {
  const name = type.replace(/^(?:core|blanco)\./u, "").replace(/[._-]/gu, " ");
  return coreTypes[type] ?? name.charAt(0).toUpperCase() + name.slice(1);
}
