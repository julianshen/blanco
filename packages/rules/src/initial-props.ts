import type { JsonValue, SceneNode } from "@blanco/model";
import type { ShapeDefinition } from "./contracts";
import { reject } from "./failure";

function object(value: unknown): value is Readonly<Record<string, JsonValue>> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((value: unknown, index) => equal(value, b[index]));
  if (!object(a) || !object(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && equal(a[key], b[key]))
  );
}

/** Initial props obey field access too. Arrays are atomic property values, as in field.set;
 * empty objects are terminal values. Missing props stay absent. [hard rule 10, TASK-04 ruling 2]
 */
export function checkInitialProps(
  shape: ShapeDefinition,
  node: SceneNode,
  planned: boolean,
  requestId: string,
): void {
  const defaults = shape.defaults().props;
  const visit = (value: JsonValue, expected: unknown, path: readonly string[]): void => {
    if (object(value) && Object.keys(value).length) {
      for (const [key, child] of Object.entries(value))
        visit(child, object(expected) && Object.hasOwn(expected, key) ? expected[key] : undefined, [
          ...path,
          key,
        ]);
      return;
    }
    const access = shape.fieldAccess(path);
    if (access !== "writable" && !(planned && access === "command-only") && !equal(value, expected))
      reject(
        "RULE_VIOLATION",
        "Initial protected property must equal its default",
        requestId,
        node.id,
      );
  };
  for (const [key, value] of Object.entries(node.props))
    visit(value, Object.hasOwn(defaults, key) ? defaults[key] : undefined, [key]);
}
