import { exportPng, exportSvg, readSvgImages, type SvgExport } from "@blanco/export";
import { ROLES } from "@blanco/model";
import type { Result, Scene } from "@blanco/model";
import { ARCHITECTURE_EDGE_TYPE } from "@blanco/plugin-architecture/rules";
import { layoutSequence } from "@blanco/plugin-sequence";
import { Button, useEditor } from "@blanco/react";
import type { Session } from "@blanco/session";
import { color, shadow, size, type as typography } from "@blanco/theme";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { canSaveSessionEditableFile, download, saveSessionEditableFile } from "./native-download";

type Picture = "PNG" | "SVG";
interface PendingExport {
  readonly format: Picture;
  readonly image: SvgExport;
  readonly omitted: SvgExport;
  readonly filename: string;
  readonly scene: Scene;
}

function missingObjectLabel(
  scene: Scene,
  editor: ReturnType<typeof useEditor>,
  id: string,
  type: string,
): string {
  const node = scene.nodes.find((n) => n.id === id);
  const text = node
    ? [node.texts["title"], node.texts["label"], node.texts["body"], node.texts["alt"]]
        .find((value): value is string => typeof value === "string" && value.trim().length > 0)
        ?.trim()
    : undefined;
  const accessible = node ? editor.shape(type)?.accessibleName(node).trim() : undefined;
  const display = text ?? accessible;
  return display && display !== type ? `${display} (${type})` : type;
}

function pictureScene(scene: Scene): Scene {
  const layout = scene.nodes.some(({ type }) => type.startsWith("blanco.sequence."))
    ? layoutSequence(scene)
    : scene;
  if (!layout.edges.some(({ type }) => type === ARCHITECTURE_EDGE_TYPE)) return layout;
  return {
    ...layout,
    edges: layout.edges.map((edge) => {
      if (edge.type !== ARCHITECTURE_EDGE_TYPE) return edge;
      const label = [edge.props["event"], edge.props["protocol"], edge.props["description"]].find(
        (value): value is string => typeof value === "string" && value !== "",
      );
      return {
        ...edge,
        texts: { ...edge.texts, label: label ?? edge.texts["label"] ?? "" },
        props: { ...edge.props, endArrow: "arrow" },
      };
    }),
  };
}

export function canExportBoardPicture(source: Session): boolean {
  const minimum = source.exportPolicy?.image;
  return (
    source.capabilities.includes("export") &&
    source.status().kind !== "closed" &&
    minimum !== "none" &&
    (minimum === undefined || ROLES.indexOf(source.role) <= ROLES.indexOf(minimum))
  );
}

/** [draft] Whole-board downloads with an explicit choice when objects need fallback. */
export function BoardFiles({
  importFile,
  source,
  title,
  desktop,
}: {
  readonly importFile?: (file: File) => Promise<Result<void>>;
  readonly source: Session;
  readonly title?: string;
  readonly desktop?: {
    readonly action: "picture" | "import";
    readonly close: () => void;
  };
}): ReactNode {
  const editor = useEditor();
  const [menu, setMenu] = useState(false);
  const [includeGrid, setIncludeGrid] = useState(false);
  const pictureOpen = desktop ? desktop.action === "picture" : menu;
  const close = useCallback(() => {
    setIncludeGrid(false);
    if (desktop) desktop.close();
    else setMenu(false);
  }, [desktop]);
  useEffect(() => {
    if (!desktop && !menu) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [close, desktop, menu]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [scale, setScale] = useState(2);
  const [pending, setPending] = useState<PendingExport | null>(null);
  const running = useRef(false);
  const work = (operation: () => Promise<void>): void => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNotice("");
    void operation()
      .catch((error: unknown) => {
        setNotice(error instanceof Error ? error.message : "The file operation failed");
      })
      .finally(() => {
        running.current = false;
        setBusy(false);
      });
  };

  const writePicture = async (
    format: Picture,
    image: SvgExport,
    filename: string,
  ): Promise<void> => {
    if (!canExportBoardPicture(source)) {
      setNotice("Export policy denies this picture");
      return;
    }
    if (format === "SVG") {
      download(new Blob([image.svg], { type: "image/svg+xml" }), `${filename}.svg`);
    } else {
      const result = await exportPng({
        svg: image.svg,
        width: image.width,
        height: image.height,
        scale,
      });
      if (!result.ok) {
        setNotice(result.problem.message);
        return;
      }
      if (!canExportBoardPicture(source)) {
        setNotice("Export policy denies this picture");
        return;
      }
      download(result.value, `${filename}.png`);
    }
    setPending(null);
    close();
  };
  const picture = async (format: Picture): Promise<void> => {
    setPending(null);
    if (!canExportBoardPicture(source)) {
      setNotice("Export policy denies this picture");
      return;
    }
    const snapshot = source.snapshot().scene;
    const scene = pictureScene(title === undefined ? snapshot : { ...snapshot, title });
    const filename = scene.title.trim() || "board";
    const imageSources = await readSvgImages(scene, (id) => source.assets.read(id, "original"));
    const grid = editor.view().grid?.mode === "lines" ? "lines" : "dots";
    const request = {
      scene,
      shape: (type: string) => editor.shape(type),
      scope: { kind: "board" },
      imageSources,
      ...(source.creatorName ? { creatorName: source.creatorName } : {}),
      ...(includeGrid ? ({ includeGrid: grid } as const) : {}),
    } as const;
    const result = exportSvg({ ...request, fallback: "placeholder" });
    if (!result.ok) {
      setNotice(result.problem.message);
      return;
    }
    if (result.value.missing.length) {
      const omitted = exportSvg({ ...request, fallback: "omit" });
      if (!omitted.ok) {
        setNotice(omitted.problem.message);
        return;
      }
      setPending({ format, image: result.value, omitted: omitted.value, filename, scene });
    } else await writePicture(format, result.value, filename);
  };
  const native = async (): Promise<void> => {
    const result = await saveSessionEditableFile(source, title);
    if (!result.ok) {
      setNotice(result.problem.message);
      return;
    }
    close();
  };

  return (
    <section
      aria-label="Board files"
      style={
        desktop
          ? undefined
          : {
              position: "absolute",
              zIndex: 2,
              top: size["header.height"] + size.space["2"],
              insetInlineEnd: size.space["3"],
              background: color["surface.panel"],
              borderRadius: size.radius.md,
              padding: size.space["2"],
            }
      }
    >
      {desktop?.action === "picture" && <h2 className="demo-file-heading">Export</h2>}
      {!desktop && (
        <>
          <Button
            variant="ghost"
            aria-expanded={menu}
            onClick={() => {
              setMenu(!menu);
              setIncludeGrid(false);
              setPending(null);
            }}
            disabled={busy}
          >
            Export
          </Button>{" "}
        </>
      )}
      {importFile && (!desktop || desktop.action === "import") && (
        <label>
          Import .blanco{" "}
          <input
            type="file"
            accept=".blanco"
            aria-label="Import .blanco"
            disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file)
                work(async () => {
                  const result = await importFile(file);
                  if (!result.ok) setNotice(result.problem.message);
                });
            }}
          />
        </label>
      )}
      {pictureOpen && (
        <div
          role="group"
          aria-label="Export format"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: size.space["2"],
            padding: size.space["2"],
            borderRadius: size.radius.md,
            background: color["surface.panel"],
            border: `thin solid ${color["border.subtle"]}`,
            boxShadow: shadow.raised,
            fontSize: typography.body.size,
            color: color["text.primary"],
          }}
        >
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              work(() => picture("PNG"));
            }}
          >
            PNG
          </Button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              work(() => picture("SVG"));
            }}
          >
            SVG
          </Button>
          {canSaveSessionEditableFile(source) && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                work(native);
              }}
            >
              Editable file (.blanco)
            </Button>
          )}
          <label style={{ display: "inline-flex", alignItems: "center", gap: size.space["1"] }}>
            <input
              type="checkbox"
              checked={includeGrid}
              disabled={busy}
              style={{ accentColor: color["action.primary"] }}
              onChange={(event) => {
                setIncludeGrid(event.currentTarget.checked);
              }}
            />
            Include grid
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: size.space["1"] }}>
            PNG scale
            <select
              value={scale}
              disabled={busy}
              style={{
                minHeight: size["target.desktop"],
                paddingInline: size.space["2"],
                borderRadius: size.radius.md,
                border: `thin solid ${color["border.strong"]}`,
                background: color["surface.panel"],
                color: color["text.primary"],
                font: "inherit",
              }}
              onChange={(event) => {
                setScale(Number(event.currentTarget.value));
              }}
            >
              <option value={2}>2×</option>
              <option value={1}>1×</option>
              <option value={0.5}>0.5×</option>
            </select>
          </label>
        </div>
      )}
      {pending && (
        <div
          role="group"
          aria-label="Export fallback"
          style={{
            display: "grid",
            gap: size.space["2"],
            padding: size.space["3"],
            borderRadius: size.radius.md,
            background: color["surface.panel"],
            border: `thin solid ${color["border.subtle"]}`,
            boxShadow: shadow.float,
            fontSize: typography.body.size,
            color: color["text.primary"],
          }}
        >
          <p style={{ margin: 0 }}>Some objects cannot be exported as drawn.</p>
          <ul style={{ margin: 0, paddingInlineStart: size.space["4"] }}>
            {pending.image.missing.map(({ id, type, reason }) => (
              <li key={id}>
                {missingObjectLabel(pending.scene, editor, id, type)} ·{" "}
                {reason === "asset" ? "Asset unavailable" : "No vector exporter"}
              </li>
            ))}
          </ul>
          <div style={{ display: "flex", flexWrap: "wrap", gap: size.space["2"] }}>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                work(() => picture(pending.format));
              }}
            >
              Retry
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => {
                work(() => writePicture(pending.format, pending.image, pending.filename));
              }}
            >
              Export with placeholders
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                work(() => writePicture(pending.format, pending.omitted, pending.filename));
              }}
            >
              Omit unavailable objects
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setPending(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
      {desktop && (
        <Button variant="secondary" onClick={close}>
          Close board files
        </Button>
      )}
      {notice && (
        <p role="alert" style={{ color: color["text.danger"] }}>
          {notice}
        </p>
      )}
    </section>
  );
}
