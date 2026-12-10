import { fitCamera, sectionGroups, type Editor } from "@blanco/editor";
import { createSceneIndex } from "@blanco/konva";
import { unionBounds } from "@blanco/geometry";
import { keyboardStage } from "./canvas-keyboard";
import { workspace } from "./workspace-camera";
import type { Scene, SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { connectorNodeName } from "./connector-gesture";
import { sectionName } from "./section-list";
import { Button } from "./ui/button";

/** A keyboard focus stop for a newly created connector painted on the canvas. */
export function SelectedConnectorFocus({
  name,
  editor,
}: {
  readonly name: string;
  readonly editor: Editor;
}): ReactNode {
  const element = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    element.current?.focus({ preventScroll: true });
  }, [name]);
  return (
    <div
      ref={element}
      data-blanco-confirmed-connector=""
      role="img"
      aria-label={name}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        keyboardStage(event.currentTarget)?.focus({ preventScroll: true });
        editor.execute("core.select.set", { ids: [] }, "keyboard");
      }}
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
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = list.current;
    const dialog = host?.closest<HTMLElement>("[role=dialog]");
    if (!dialog || !host || host.closest("[data-blanco-phone]")) return;
    const area = workspace(dialog);
    if (!area) return;
    const index = createSceneIndex((t) => editor.shape(t));
    index.update(scene);
    const targets = scene.nodes
      .filter(
        (n) =>
          n.id === source.id ||
          editor
            .shape(n.type)
            ?.geometry.ports(n)
            .some((p) => p.accepts !== "out"),
      )
      .flatMap((n) => index.get(n.id)?.worldBounds ?? []);
    index.dispose();
    const gap = size.space["3"];
    const place = () => {
      const width = dialog.offsetWidth,
        height = dialog.offsetHeight;
      const { zoom, offsetX, offsetY } = editor.view().camera;
      const right = area.right - width - gap,
        top = area.top + gap;
      for (const x of [gap, right])
        for (const y of [top, area.bottom - height - gap]) {
          if (
            y < top ||
            targets.some(
              (b) =>
                b.minX * zoom + offsetX < x + width + gap &&
                b.maxX * zoom + offsetX > x - gap &&
                b.minY * zoom + offsetY < y + height + gap &&
                b.maxY * zoom + offsetY > y - gap,
            )
          )
            continue;
          Object.assign(dialog.style, { left: `${String(x)}px`, top: `${String(y)}px` });
          return;
        }
      // A crowded canvas has no clear corner. Reserve the left column for the picker.
      Object.assign(dialog.style, { left: `${String(gap)}px`, top: `${String(top)}px` });
      const left = width + 2 * gap,
        bounds = unionBounds(targets);
      if (!bounds || area.right <= left) return;
      const camera = fitCamera(
        bounds,
        { width: area.right - left, height: area.bottom - area.top },
        zoom,
      );
      editor.execute(
        "core.view.set",
        {
          camera: { ...camera, offsetX: camera.offsetX + left, offsetY: camera.offsetY + area.top },
          selection: [...editor.view().selection],
        },
        "menu",
      );
    };
    place();
  }, [editor, scene, source.id]);
  const names = new Map<string, string>();
  const matching = new Map<string, SceneNode[]>();
  for (const { choices } of groups)
    for (const node of choices) {
      const name = connectorNodeName(editor, node);
      const same = matching.get(name) ?? [];
      same.push(node);
      matching.set(name, same);
    }
  for (const [name, same] of matching)
    same.forEach((node, i) =>
      names.set(
        node.id,
        same.length === 1 ? name : `${name} (${String(i + 1)} of ${String(same.length)})`,
      ),
    );
  if (!groups.length) return <p>No available targets</p>;
  return (
    <div ref={list}>
      {groups.map(({ section, choices }) => {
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
                style={{
                  width: "100%",
                  minHeight: size["target.min"],
                  justifyContent: "flex-start",
                  textAlign: "start",
                }}
                onClick={() => {
                  choose(node);
                }}
              >
                {names.get(node.id)}
              </Button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
