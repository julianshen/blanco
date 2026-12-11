import { createSceneIndex } from "@blanco/konva";
import { spatialNearest } from "./spatial-navigation";
import { revealAxis, workspace } from "./workspace-camera";
import { searchTargetCenter, type Editor } from "@blanco/editor";
import type { Id } from "@blanco/model";
import { color, size } from "@blanco/theme";
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { revealPoint } from "./floating-placement";
import { EDIT_TEXT_ID } from "./canvas-editing";

interface ObjectFocus {
  readonly id: Id;
  readonly name: string;
  readonly stage: HTMLElement;
  readonly x: number;
  readonly y: number;
}

function FocusRing({ focus }: { readonly focus: ObjectFocus }): ReactNode {
  const element = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    element.current?.focus({ preventScroll: true });
  }, [focus]);
  return createPortal(
    <button
      type="button"
      tabIndex={-1}
      ref={element}
      data-blanco-keyboard-object={focus.id}
      aria-label={focus.name}
      style={{
        position: "absolute",
        left: focus.x,
        top: focus.y,
        translate: "-50% -50%",
        width: size["target.min"],
        height: size["target.min"],
        padding: 0,
        pointerEvents: "none",
        background: "transparent",
        border: `2px solid ${color["focus.ring"]}`,
        borderRadius: size.radius.sm,
      }}
      onClick={() => {
        focus.stage.focus({ preventScroll: true });
      }}
    />,
    focus.stage,
  );
}

function readingOrder(editor: Editor, spatial: boolean) {
  const { scene } = editor.session.snapshot();
  const index = spatial ? createSceneIndex((type) => editor.shape(type)) : null;
  try {
    index?.update(scene);
    return [...scene.nodes, ...scene.edges]
      .flatMap((item) => {
        const bounds = index?.get(item.id)?.worldBounds;
        const point = bounds
          ? { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 }
          : searchTargetCenter(scene, item.id, (type) => editor.shape(type));
        if (!point) return [];
        const name =
          "pose" in item
            ? (editor.shape(item.type)?.accessibleName(item) ?? "Board object")
            : item.texts["label"]
              ? "Connector: " + item.texts["label"]
              : "Connector";
        return [{ id: item.id, name, point, parent: "parentId" in item ? item.parentId : null }];
      })
      .sort((a, b) => a.point.y - b.point.y || a.point.x - b.point.x || a.id.localeCompare(b.id));
  } finally {
    index?.dispose();
  }
}

interface CanvasKeyboard {
  readonly ring: ReactNode;
  clear(): void;
  handle(event: KeyboardEvent<HTMLElement>, target: Element, writable: boolean): boolean;
}

export function keyboardStage(target: Element): HTMLElement | null {
  if (target.hasAttribute("data-blanco-confirmed-connector"))
    return (
      target.closest("[data-blanco-board]")?.querySelector<HTMLElement>("[data-blanco-stage]") ??
      null
    );
  return target.closest<HTMLElement>("[data-blanco-stage]");
}

export function useCanvasKeyboard(editor: Editor, selectTool: string): CanvasKeyboard {
  const [focus, setFocus] = useState<ObjectFocus>();
  const pointerSelection = useRef(false);
  const cache = useRef<{
    editor: Editor;
    scene: ReturnType<Editor["session"]["snapshot"]>["scene"];
    spatial?: ReturnType<typeof readingOrder>;
    plain?: ReturnType<typeof readingOrder>;
  }>(undefined);
  return {
    ring: focus ? <FocusRing focus={focus} /> : null,
    clear() {
      pointerSelection.current = true;
      if (focus) setFocus(undefined);
    },
    handle(event, target, writable) {
      if (event.key === "Tab") {
        const fromPointer = pointerSelection.current;
        pointerSelection.current = false;
        // A pointer-selected shape exposes its adjacent-add controls next in DOM order.
        if (
          fromPointer &&
          !event.shiftKey &&
          target.hasAttribute("data-blanco-stage") &&
          target.parentElement?.querySelector("[data-blanco-quick-add]")
        )
          return false;
      }
      const stage = keyboardStage(target);
      if (!stage) return false;
      const object = target.getAttribute("data-blanco-keyboard-object");
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "a"
      ) {
        const { scene } = editor.session.snapshot();
        event.preventDefault();
        setFocus(undefined);
        stage.focus({ preventScroll: true });
        editor.execute(
          "core.select.set",
          { ids: [...scene.nodes, ...scene.edges].map(({ id }) => id) },
          "keyboard",
        );
        return true;
      }
      const spatial =
        event.ctrlKey !== event.metaKey &&
        !event.altKey &&
        ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(event.key) &&
        (!event.shiftKey || event.key === "ArrowUp" || event.key === "ArrowDown");
      if (!spatial && (event.ctrlKey || event.metaKey || event.altKey)) return false;
      if (object && event.key === "Escape") {
        event.preventDefault();
        stage.focus({ preventScroll: true });
        setFocus(undefined);
        return true;
      }
      if (object && event.key === "Enter") {
        event.preventDefault();
        if (writable) {
          const result = editor.execute(EDIT_TEXT_ID, object, "keyboard");
          if (result.ok) setFocus(undefined);
        }
        return true;
      }
      const tab = event.key === "Tab";
      const arrow = ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(event.key);
      if (
        !spatial &&
        !tab &&
        (!arrow ||
          event.shiftKey ||
          editor.view().tool !== selectTool ||
          (!object && pointerSelection.current && editor.view().selection.length > 0))
      )
        return false;
      if (tab && event.shiftKey && !object) return false;
      const scene = editor.session.snapshot().scene;
      if (cache.current?.editor !== editor || cache.current.scene !== scene)
        cache.current = { editor, scene };
      const mode = spatial ? "spatial" : "plain";
      const choices = (cache.current[mode] ??= readingOrder(editor, spatial));
      if (!choices.length) return false;
      const reverse = event.shiftKey || event.key === "ArrowUp" || event.key === "ArrowLeft";
      const index = object
        ? choices.findIndex(({ id }) => id === object)
        : reverse
          ? choices.length
          : -1;
      let chosen = choices[index + (reverse ? -1 : 1)];
      if (spatial) {
        event.preventDefault();
        const view = editor.view(),
          parent = view.groupPath.at(-1) ?? null;
        if (event.shiftKey) {
          const id = view.selection.length === 1 ? view.selection[0] : undefined;
          if (event.key === "ArrowDown") {
            const node = editor.session.snapshot().scene.nodes.find((n) => n.id === id);
            if (!node || !(node.type === "core.section" || node.type === "core.group")) return true;
            chosen = choices.find((c) => c.parent === id);
            if (!chosen || !editor.execute("core.group.enter", { id: node.id }, "keyboard").ok)
              return true;
          } else {
            if (!parent || !editor.execute("core.group.exit", {}, "keyboard").ok) return true;
            chosen = choices.find((c) => c.id === parent);
          }
        } else {
          const centre = {
            x: (stage.clientWidth / 2 - view.camera.offsetX) / view.camera.zoom,
            y: (stage.clientHeight / 2 - view.camera.offsetY) / view.camera.zoom,
          };
          const match = spatialNearest(
            choices,
            view.selection,
            centre,
            {
              x: Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft"),
              y: Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp"),
            },
            parent,
          );
          chosen = choices.find((c) => c.id === match?.id);
        }
      }
      if (!chosen) {
        if (tab && reverse && object) {
          event.preventDefault();
          stage.focus({ preventScroll: true });
          setFocus(undefined);
          return true;
        }
        return false;
      }
      event.preventDefault();
      const { camera } = editor.view();
      const point = {
        x: chosen.point.x * camera.zoom + camera.offsetX,
        y: chosen.point.y * camera.zoom + camera.offsetY,
      };
      if (spatial) {
        const area = workspace(stage.closest("[data-blanco-board]"));
        if (area) {
          point.x += revealAxis(point.x, point.x, 0, area.right);
          point.y += revealAxis(point.y, point.y, area.top, area.bottom);
        }
      }
      const safe = revealPoint(stage, point.x, point.y, size["target.min"] / 2);
      const result = editor.execute(
        "core.view.set",
        {
          camera: {
            ...camera,
            offsetX: safe.x - chosen.point.x * camera.zoom,
            offsetY: safe.y - chosen.point.y * camera.zoom,
          },
          selection: [chosen.id],
        },
        "keyboard",
      );
      if (result.ok) setFocus({ id: chosen.id, name: chosen.name, stage, ...safe });
      return true;
    },
  };
}
