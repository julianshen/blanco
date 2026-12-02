import { sectionGroups, type Editor } from "@blanco/editor";
import type { Scene, SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { connectorNodeName } from "./connector-gesture";
import { sectionName } from "./section-list";
import { Button } from "./ui/button";

/** A keyboard focus stop for a newly created connector painted on the canvas. */
export function SelectedConnectorFocus({ name }: { readonly name: string }): ReactNode {
  const element = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    element.current?.focus({ preventScroll: true });
  }, [name]);
  return (
    <div
      ref={element}
      role="img"
      aria-label={name}
      tabIndex={-1}
      style={{ position: "absolute", width: 1, height: 1, clipPath: "inset(50%)" }}
    />
  );
}

export function ConnectTargetList({
  editor,
  scene,
  source,
  choose,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly source: SceneNode;
  readonly choose: (target: SceneNode) => void;
}): ReactNode {
  const groups = sectionGroups(scene).flatMap(({ section, objects }) => {
    const choices = objects.filter((object): object is SceneNode => {
      if (!("pose" in object) || object.id === source.id) return false;
      const shape = editor.shape(object.type);
      return (
        shape?.v === object.v &&
        shape.geometry.ports(object).some(({ accepts }) => accepts !== "out")
      );
    });
    return choices.length ? [{ section, choices }] : [];
  });
  if (!groups.length) return <p>No available targets</p>;
  return groups.map(({ section, choices }) => {
    const label = section ? sectionName(section) : "Outside frames";
    return (
      <div key={section?.id ?? ""} role="group" aria-label={label}>
        <p style={{ marginBottom: size.space["1"] }}>{label}</p>
        {choices.map((node) => (
          <Button
            key={node.id}
            type="button"
            variant="ghost"
            data-blanco-connect-target=""
            style={{ width: "100%", minHeight: size["target.min"] }}
            onClick={() => {
              choose(node);
            }}
          >
            {connectorNodeName(editor, node)}
          </Button>
        ))}
      </div>
    );
  });
}
